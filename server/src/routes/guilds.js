import { Router } from 'express'
import {
  assertGuildAccess,
  iconUrl,
  requireAuth,
  userGuilds,
} from '../auth.js'
import {
  voiceChannels,
  join,
  leave,
  playUrl,
  seek,
  pause,
  resume,
  stop,
  skip,
  abortLoad,
  setVolume,
} from '../discordController.js'
import { validateControls, validatePassword, validatePublicSlug } from '../features.js'
import { store } from '../store.js'
import { publicSlugBase, publicUrl } from '../publicLink.js'
import { isSlugAvailable } from '../settingsStore.js'
import { bandwidth } from '../bandwidth.js'
import { AppError, toErrorResponse } from '../errors.js'
import { revokeStaleGuildSockets } from '../socketAuth.js'
import { installCountSnapshot } from '../installCount.js'
import { createQueueItems, enrichQueueItem, isLoadingTitle, moveQueueItem } from '../queue.js'
import { generateQrForSlug, getQrState, readQrImage, triggerQrGeneration } from '../qr.js'

const router = Router()
const asyncRoute = (fn) => (req, res) => fn(req, res).catch((error) => toErrorResponse(error, res))

function settingsPayload(guildId) {
  const session = store.get(guildId)
  return {
    controls: { ...session.controls },
    passwordProtected: Boolean(session.password),
    publicListing: Boolean(session.publicListing),
    key: session.publicKey,
    publicUrl: publicUrl(guildId, session),
    slug: session.publicSlug || null,
    slugBase: publicSlugBase(),
  }
}

router.use(requireAuth)

router.get(
  '/',
  asyncRoute(async (req, res) => {
    const guilds = await userGuilds(req.auth)
    res.json({
      guilds: guilds.map((guild) => ({
        ...guild,
        iconUrl: iconUrl(guild),
        session: store.serialize(store.get(guild.id)),
      })),
    })
  }),
)

router.get('/install-count', (req, res) => {
  res.json(installCountSnapshot())
})

router.get(
  '/:guildId/state',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const channels = await voiceChannels(guildId)
    res.json({ channels, session: store.serialize(store.get(guildId)) })
  }),
)

router.get(
  '/:guildId/bandwidth',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    res.json({ session: bandwidth.snapshot(guildId), history: bandwidth.history(guildId) })
  }),
)

router.get(
  '/:guildId/settings',
  asyncRoute(async (req, res) => {
    await assertGuildAccess(req.auth, req.params.guildId)
    res.json(settingsPayload(req.params.guildId))
  }),
)

router.put(
  '/:guildId/settings',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const controls = validateControls(req.body?.controls)
    store.patch(guildId, { controls })
    store.emitControls(guildId)
    await revokeStaleGuildSockets(guildId)
    res.json(settingsPayload(guildId))
  }),
)

router.put(
  '/:guildId/listing',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const { publicListing } = req.body || {}
    if (typeof publicListing !== 'boolean') {
      throw new AppError('Choose whether this server appears in the public list.')
    }
    if (publicListing && !store.get(guildId).controls.status) {
      throw new AppError('Turn on Public console before adding this server to the public list.')
    }
    store.patch(guildId, { publicListing })
    res.json(settingsPayload(guildId))
  }),
)

router.post(
  '/:guildId/public-key',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    if (!store.get(guildId).controls.status) {
      throw new AppError('Turn on Public console before regenerating the link.')
    }
    store.regeneratePublicKey(guildId)
    store.emitControls(guildId)
    await revokeStaleGuildSockets(guildId)
    res.json(settingsPayload(guildId))
  }),
)

router.put(
  '/:guildId/slug',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const slug = validatePublicSlug(req.body?.slug)
    const session = store.get(guildId)
    if (!session.controls.status) {
      throw new AppError('Turn on Public console before setting a permanent link.')
    }
    if (session.publicSlug === slug) return res.json(settingsPayload(guildId))
    if (!isSlugAvailable(slug, guildId)) {
      throw new AppError('That link is already in use. Choose another name.', 409, 'SLUG_TAKEN')
    }
    store.setPublicSlug(guildId, slug)
    const updated = store.get(guildId)
    // Generate QR in background for the permanent link (no-op if already ready).
    triggerQrGeneration(slug, guildId, updated)
    return res.json(settingsPayload(guildId))
  }),
)

router.delete(
  '/:guildId/slug',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    if (!store.get(guildId).publicSlug) return res.json(settingsPayload(guildId))
    store.clearPublicSlug(guildId)
    store.emitControls(guildId)
    await revokeStaleGuildSockets(guildId)
    // Keep QR files on disk so recreating the same slug reuses the image.
    return res.json(settingsPayload(guildId))
  }),
)

router.get(
  '/:guildId/qr',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const session = store.get(guildId)
    if (!session.publicSlug) {
      return res.json({ status: 'unavailable', imageAvailable: false, canRegenerate: false, reason: 'no-slug' })
    }
    const userId = req.auth?.sub || req.auth?.id || null
    const state = getQrState(session.publicSlug, userId)
    // Auto-trigger only when there is no image yet and no generation in progress.
    // Do not auto-retry on error here; the user can retry from the popup (and we
    // avoid a request loop that spams the external service).
    if (!state.imageAvailable && state.status === 'missing') {
      triggerQrGeneration(session.publicSlug, guildId, session)
      return res.json(getQrState(session.publicSlug, userId))
    }
    return res.json(state)
  }),
)

router.get(
  '/:guildId/qr/image',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const session = store.get(guildId)
    if (!session.publicSlug) throw new AppError('Create a permanent link before viewing its QR code.', 404)
    const image = readQrImage(session.publicSlug)
    if (!image) throw new AppError('QR code is not ready yet.', 404, 'QR_NOT_READY')
    res.setHeader('Content-Type', 'image/png')
    res.setHeader('Cache-Control', 'no-store')
    res.send(image)
  }),
)

router.post(
  '/:guildId/qr/regenerate',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const session = store.get(guildId)
    if (!session.publicSlug) {
      throw new AppError('Create a permanent link before generating a QR code.', 400)
    }
    const userId = req.auth?.sub || req.auth?.id || null
    try {
      const state = await generateQrForSlug(session.publicSlug, guildId, session, { force: true, userId })
      res.json(state)
    } catch (error) {
      if (error?.code === 'QR_RATE_LIMIT') {
        const state = getQrState(session.publicSlug, userId)
        return res.status(429).json({
          ...state,
          error: error.message,
          code: error.code,
        })
      }
      const state = getQrState(session.publicSlug, userId)
      const status = error?.code === 'QR_QUOTA' ? 503 : 502
      return res.status(status).json({
        ...state,
        status: state.imageAvailable ? 'ready' : 'error',
        error: error?.message || 'QR code generation failed.',
        code: error?.code || 'QR_ERROR',
      })
    }
  }),
)

router.put(
  '/:guildId/password',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    store.setPassword(guildId, validatePassword(req.body?.password))
    await revokeStaleGuildSockets(guildId)
    res.json(settingsPayload(guildId))
  }),
)

router.delete(
  '/:guildId/password',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    store.clearPassword(guildId)
    await revokeStaleGuildSockets(guildId)
    res.json(settingsPayload(guildId))
  }),
)

router.post(
  '/:guildId/join',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const { channelId } = req.body || {}
    if (!channelId) throw new AppError('Pick a voice channel first.')
    const channels = await voiceChannels(guildId)
    if (!channels.some((channel) => channel.id === channelId)) {
      throw new AppError('That voice channel is no longer available.', 404)
    }
    await join(guildId, channelId)
    res.json({ session: store.serialize(store.get(guildId)) })
  }),
)

router.post(
  '/:guildId/leave',
  asyncRoute(async (req, res) => {
    await assertGuildAccess(req.auth, req.params.guildId)
    leave(req.params.guildId)
    res.json({ session: store.serialize(store.get(req.params.guildId)) })
  }),
)

router.post(
  '/:guildId/play',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const input = req.body?.url
    if (!input || typeof input !== 'string') throw new AppError('Paste a link or search term.')
    await playUrl(guildId, input)
    res.json({ session: store.serialize(store.get(guildId)) })
  }),
)

router.post(
  '/:guildId/seek',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    seek(guildId, req.body?.seconds)
    res.json({ session: store.serialize(store.get(guildId)) })
  }),
)

router.post(
  '/:guildId/playback',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const action = req.body?.action
    if (action === 'pause') pause(guildId)
    else if (action === 'resume') resume(guildId)
    else if (action === 'stop') stop(guildId)
    else if (action === 'skip') await skip(guildId)
    else throw new AppError('Unknown playback action.')
    res.json({ session: store.serialize(store.get(guildId)) })
  }),
)

router.post(
  '/:guildId/abort',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    abortLoad(guildId)
    res.json({ session: store.serialize(store.get(guildId)) })
  }),
)

router.post(
  '/:guildId/volume',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const body = req.body || {}
    setVolume(guildId, body.volume, body.muted)
    res.json({ session: store.serialize(store.get(guildId)) })
  }),
)

router.post(
  '/:guildId/queue',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const input = req.body?.url
    if (!input || typeof input !== 'string') throw new AppError('Paste a link or search term.')
    const items = await createQueueItems(input)
    const session = store.get(guildId)
    store.patch(guildId, { queue: [...session.queue, ...items] })
    for (const item of items) {
      if (isLoadingTitle(item)) void enrichQueueItem(guildId, item)
    }
    res.json({ session: store.serialize(store.get(guildId)) })
  }),
)

router.delete(
  '/:guildId/queue',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    store.patch(guildId, { queue: [] })
    res.json({ session: store.serialize(store.get(guildId)) })
  }),
)

router.put(
  '/:guildId/queue',
  asyncRoute(async (req, res) => {
    const { guildId } = req.params
    await assertGuildAccess(req.auth, guildId)
    const session = store.get(guildId)
    const from = Number(req.body?.from)
    const to = Number(req.body?.to)
    if (
      !Number.isInteger(from) || !Number.isInteger(to)
      || from < 0 || to < 0 || from >= session.queue.length || to >= session.queue.length
    ) {
      throw new AppError('Those queue items are not there anymore.', 404)
    }
    store.patch(guildId, { queue: moveQueueItem(session.queue, from, to) })
    res.json({ session: store.serialize(store.get(guildId)) })
  }),
)

router.delete(
  '/:guildId/queue/:index',
  asyncRoute(async (req, res) => {
    const { guildId, index } = req.params
    await assertGuildAccess(req.auth, guildId)
    const session = store.get(guildId)
    const at = Number(index)
    if (!Number.isInteger(at) || at < 0 || at >= session.queue.length) {
      throw new AppError('That queue item is not there anymore.', 404)
    }
    store.patch(guildId, { queue: session.queue.filter((_, i) => i !== at) })
    res.json({ session: store.serialize(store.get(guildId)) })
  }),
)

export default router
