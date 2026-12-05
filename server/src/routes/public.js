import { Router } from 'express'
import { iconUrl } from '../auth.js'
import {
  botGuilds,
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
import { FEATURE_DEFS, PASSWORD_MAX_LENGTH } from '../features.js'
import { store } from '../store.js'
import { guildIdForSlug } from '../settingsStore.js'
import { bandwidth } from '../bandwidth.js'
import { AppError, toErrorResponse } from '../errors.js'
import { installCountSnapshot } from '../installCount.js'
import { createQueueItems, enrichQueueItem, isLoadingTitle, moveQueueItem } from '../queue.js'

const router = Router()
const asyncRoute = (fn) => (req, res) => fn(req, res).catch((error) => toErrorResponse(error, res))

const ACTION_CONTROLS = {
  join: 'move',
  leave: 'disconnect',
  play: 'play',
  queue: 'queue',
  'queue-remove': 'queue',
  'queue-clear': 'queue',
  'queue-move': 'queue',
  seek: 'playback',
  pause: 'playback',
  resume: 'playback',
  stop: 'playback',
  skip: 'playback',
  abort: 'play',
  volume: 'volume',
}

const VERIFY_WINDOW = 60_000
const VERIFY_BLOCK = 60_000
const MAX_VERIFY_ATTEMPTS = 8
const verifyAttempts = new Map()

function controlLabel(id) {
  const feature = FEATURE_DEFS.find((item) => item.id === id)
  return feature ? feature.label : 'That control'
}

function publicServer(guildId, session) {
  const guild = botGuilds().find((item) => item.id === guildId)
    || { id: guildId, name: 'this server', icon: null }
  return {
    id: guildId,
    name: guild.name,
    key: session.publicKey,
    slug: session.publicSlug || null,
    iconUrl: iconUrl(guild),
    passwordProtected: Boolean(session.password),
    controls: { ...session.controls },
    playback: session.playback,
    connected: session.connected,
  }
}

function attemptKey(req) {
  return `${req.params.guildId}:${req.ip || req.socket?.remoteAddress || 'unknown'}`
}

function assertCanVerify(req) {
  const key = attemptKey(req)
  const now = Date.now()
  const entry = verifyAttempts.get(key) || { count: 0, startedAt: now, blockedUntil: 0 }
  if (now < entry.blockedUntil) {
    throw new AppError('Too many password attempts. Try again in a minute.', 429, 'TOO_MANY_ATTEMPTS')
  }
  if (now - entry.startedAt > VERIFY_WINDOW) {
    entry.count = 0
    entry.startedAt = now
  }
  entry.count += 1
  if (entry.count > MAX_VERIFY_ATTEMPTS) {
    entry.blockedUntil = now + VERIFY_BLOCK
    verifyAttempts.set(key, entry)
    throw new AppError('Too many password attempts. Try again in a minute.', 429, 'TOO_MANY_ATTEMPTS')
  }
  verifyAttempts.set(key, entry)
}

function clearVerifyAttempts(req) {
  verifyAttempts.delete(attemptKey(req))
}

function requireGuild(req) {
  const { guildId } = req.params
  const key = req.query?.key
  const session = store.peek(guildId)
  if (!session || typeof key !== 'string' || key !== session.publicKey) {
    throw new AppError('This control link is invalid or has been replaced.', 403, 'INVALID_LINK')
  }
  return { guildId, session }
}

function requireAccess(req, session) {
  if (!session.password) return
  const token = req.get('x-relay-pass')
  if (!store.verifyAccessToken(session.guildId, token)) {
    throw new AppError('Enter the server password to open this console.', 401, 'PASSWORD_REQUIRED')
  }
}

function requireControl(session, id) {
  if (!session.controls[id]) {
    throw new AppError(`${controlLabel(id)} is turned off for this server.`, 403)
  }
}

router.get('/install-count', (req, res) => {
  res.json(installCountSnapshot())
})

router.get('/servers', (req, res) => {
  const servers = []
  for (const guild of botGuilds()) {
    if (guild.botPresent === false) continue
    const session = store.get(guild.id)
    if (!session.controls.status || !session.publicListing) continue
    servers.push(publicServer(guild.id, session))
  }
  res.json({ servers })
})

router.get('/resolve/:slug', asyncRoute(async (req, res) => {
  const slug = String(req.params.slug || '').trim().toLowerCase()
  const guildId = guildIdForSlug(slug)
  const session = guildId ? store.peek(guildId) : null
  if (!guildId || !session || session.publicSlug !== slug || !session.controls.status) {
    throw new AppError('This link is invalid or no longer active.', 404, 'INVALID_LINK')
  }
  res.json({ server: publicServer(guildId, session) })
}))

router.post('/:guildId/verify', asyncRoute(async (req, res) => {
  const { guildId } = req.params
  const session = store.peek(guildId)
  const key = req.body?.key
  if (!session || typeof key !== 'string' || key !== session.publicKey) {
    throw new AppError('This control link is invalid or has been replaced.', 403, 'INVALID_LINK')
  }
  if (!session.password) {
    clearVerifyAttempts(req)
    res.json({ token: store.issueAccessToken(guildId), passwordProtected: false })
    return
  }

  assertCanVerify(req)
  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : ''
  if (!password || password.length > PASSWORD_MAX_LENGTH || !store.verifyPassword(guildId, password)) {
    throw new AppError('That password is not correct. Ask the owner for the current one.', 401, 'INVALID_PASSWORD')
  }
  clearVerifyAttempts(req)
  res.json({ token: store.issueAccessToken(guildId), passwordProtected: true })
}))

router.get('/:guildId', asyncRoute(async (req, res) => {
  const { guildId, session } = requireGuild(req)
  requireControl(session, 'status')
  requireAccess(req, session)
  const channels = await voiceChannels(guildId)
  res.json({
    channels,
    session: store.publicSerialize(session),
    bandwidth: bandwidth.snapshot(guildId),
  })
}))

router.post('/:guildId/action', asyncRoute(async (req, res) => {
  const { guildId, session } = requireGuild(req)
  requireAccess(req, session)
  const body = req.body || {}
  const action = body.action
  const control = Object.prototype.hasOwnProperty.call(ACTION_CONTROLS, action)
    ? ACTION_CONTROLS[action]
    : null
  if (!control) throw new AppError('Unknown action.', 400)
  requireControl(session, control)

  if (action === 'join') {
    const { channelId } = body
    if (!channelId) throw new AppError('Pick a voice channel first.')
    const channels = await voiceChannels(guildId)
    if (!channels.some((channel) => channel.id === channelId)) {
      throw new AppError('That voice channel is no longer available.', 404)
    }
    await join(guildId, channelId)
  } else if (action === 'leave') {
    leave(guildId)
  } else if (action === 'play') {
    const input = body.url
    if (!input || typeof input !== 'string') throw new AppError('Paste a link or search term.')
    await playUrl(guildId, input)
  } else if (action === 'queue') {
    const input = body.url
    if (!input || typeof input !== 'string') throw new AppError('Paste a link or search term.')
    const items = await createQueueItems(input)
    store.patch(guildId, { queue: [...store.get(guildId).queue, ...items] })
    for (const item of items) {
      if (isLoadingTitle(item)) void enrichQueueItem(guildId, item)
    }
  } else if (action === 'queue-remove') {
    const current = store.get(guildId)
    const at = Number(body.index)
    if (!Number.isInteger(at) || at < 0 || at >= current.queue.length) {
      throw new AppError('That queue item is not there anymore.', 404)
    }
    store.patch(guildId, { queue: current.queue.filter((_, i) => i !== at) })
  } else if (action === 'queue-clear') {
    store.patch(guildId, { queue: [] })
  } else if (action === 'queue-move') {
    const current = store.get(guildId)
    const from = Number(body.from)
    const to = Number(body.to)
    if (
      !Number.isInteger(from) || !Number.isInteger(to)
      || from < 0 || to < 0 || from >= current.queue.length || to >= current.queue.length
    ) {
      throw new AppError('Those queue items are not there anymore.', 404)
    }
    store.patch(guildId, { queue: moveQueueItem(current.queue, from, to) })
  } else if (action === 'pause') {
    pause(guildId)
  } else if (action === 'resume') {
    resume(guildId)
  } else if (action === 'stop') {
    stop(guildId)
  } else if (action === 'skip') {
    await skip(guildId)
  } else if (action === 'abort') {
    abortLoad(guildId)
  } else if (action === 'volume') {
    setVolume(guildId, body.volume, body.muted)
  } else if (action === 'seek') {
    seek(guildId, body.seconds)
  }

  res.json({
    session: store.publicSerialize(store.get(guildId)),
    bandwidth: bandwidth.snapshot(guildId),
  })
}))

export default router
