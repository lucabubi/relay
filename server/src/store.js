import { EventEmitter } from 'node:events'
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { DEFAULT_CONTROLS, disablePublicControls } from './features.js'
import { isDemo } from './config.js'
import { loadPassword, removePassword, savePassword } from './passwordStore.js'
import { listPersistedGuildIds, loadPersistedSettings, savePersistedSettings } from './settingsStore.js'

const sessions = new Map()
const events = new EventEmitter()
const ACCESS_TOKEN_TTL = 12 * 60 * 60 * 1000
events.setMaxListeners(0)

function newPublicKey() {
  return randomBytes(12).toString('base64url')
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return { salt, hash }
}

function empty(guildId) {
  const savedPassword = loadPassword(guildId)
  return {
    guildId,
    publicKey: newPublicKey(),
    publicSlug: null,
    controls: { ...DEFAULT_CONTROLS },
    publicListing: false,
    connected: false,
    channelId: null,
    playback: 'stopped',
    track: null,
    queue: [],
    volume: 0.7,
    muted: false,
    loading: false,
    error: null,
    positionBase: 0,
    positionStartedAt: 0,
    updatedAt: Date.now(),
    demo: isDemo,
    password: savedPassword ? { salt: savedPassword.salt, hash: savedPassword.hash } : null,
    passwordVersion: savedPassword?.version || 0,
    accessTokens: new Map(),
  }
}

export const store = {
  events,

  get(guildId) {
    if (!sessions.has(guildId)) sessions.set(guildId, empty(guildId))
    return sessions.get(guildId)
  },

  peek(guildId) {
    return sessions.get(guildId)
  },

  patch(guildId, patch) {
    const next = { ...this.get(guildId), ...patch, updatedAt: Date.now() }
    // Nothing on the public side makes sense without the console, so a single
    // off switch clears every dependent control and the listing as well.
    if (!next.controls?.status) {
      next.controls = disablePublicControls({ ...next.controls })
      next.publicListing = false
    }
    sessions.set(guildId, next)
    // Only the shared public settings survive a restart; runtime playback and
    // queue state stay in memory only.
    if (
      patch.controls
      || patch.publicListing !== undefined
      || patch.publicSlug !== undefined
    ) {
      savePersistedSettings(guildId, {
        controls: next.controls,
        publicListing: Boolean(next.publicListing),
        publicSlug: next.publicSlug || null,
      })
    }
    events.emit('change', { guildId, state: this.publicSerialize(next) })
    return next
  },

  hydrate() {
    for (const guildId of listPersistedGuildIds()) {
      const persisted = loadPersistedSettings(guildId)
      if (!persisted) continue
      const session = this.get(guildId)
      session.publicSlug = persisted.publicSlug || null
      const controls = { ...(persisted.controls || DEFAULT_CONTROLS) }
      if (!controls.status) {
        session.controls = disablePublicControls(controls)
        session.publicListing = false
      } else {
        session.controls = controls
        session.publicListing = Boolean(persisted.publicListing)
      }
    }
  },

  touch(guildId) {
    events.emit('change', { guildId, state: this.publicSerialize(this.get(guildId)) })
  },

  entries() {
    return sessions.entries()
  },

  serialize(session) {
    const {
      positionBase,
      positionStartedAt,
      demo,
      publicKey,
      password,
      accessTokens,
      ...rest
    } = session
    let position = Math.round(positionBase / 1000)
    if (session.playback === 'playing') {
      position = Math.round((positionBase + Date.now() - positionStartedAt) / 1000)
    }
    if (session.track?.duration) {
      position = Math.min(position, session.track.duration)
    }
    return { ...rest, position, passwordProtected: Boolean(password) }
  },

  publicSerialize(session) {
    return this.serialize(session)
  },

  regeneratePublicKey(guildId) {
    const key = newPublicKey()
    this.patch(guildId, { publicKey: key, accessTokens: new Map() })
    return key
  },

  setPublicSlug(guildId, slug) {
    this.patch(guildId, { publicSlug: slug || null })
  },

  // Removing the permanent link returns the server to the random key link.
  // Rotate the key too so the old custom address and every open session stop.
  clearPublicSlug(guildId) {
    const key = newPublicKey()
    this.patch(guildId, { publicSlug: null, publicKey: key, accessTokens: new Map() })
    return key
  },

  verifyPassword(guildId, password) {
    const session = this.peek(guildId)
    if (!session?.password || typeof password !== 'string') return false
    const expected = Buffer.from(session.password.hash, 'hex')
    const actual = scryptSync(password, session.password.salt, expected.length)
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  },

  setPassword(guildId, password) {
    const version = this.get(guildId).passwordVersion + 1
    const record = { ...hashPassword(password), version }
    savePassword(guildId, record)
    this.patch(guildId, {
      password: { salt: record.salt, hash: record.hash },
      passwordVersion: version,
      accessTokens: new Map(),
    })
  },

  clearPassword(guildId) {
    const version = this.get(guildId).passwordVersion + 1
    removePassword(guildId)
    this.patch(guildId, {
      password: null,
      passwordVersion: version,
      accessTokens: new Map(),
    })
  },

  issueAccessToken(guildId) {
    const token = randomBytes(32).toString('base64url')
    const tokens = new Map(this.get(guildId).accessTokens)
    tokens.set(hashToken(token), Date.now() + ACCESS_TOKEN_TTL)
    this.patch(guildId, { accessTokens: tokens })
    return token
  },

  verifyAccessToken(guildId, token) {
    const session = this.peek(guildId)
    if (!session || typeof token !== 'string' || !token) return false
    const tokens = new Map(session.accessTokens)
    const digest = hashToken(token)
    let changed = false
    for (const [key, expiresAt] of tokens) {
      if (expiresAt > Date.now()) continue
      tokens.delete(key)
      changed = true
    }
    const valid = tokens.has(digest)
    if (changed) sessions.set(guildId, { ...session, accessTokens: tokens })
    return valid
  },

  emitControls(guildId) {
    events.emit('controls', { guildId, controls: this.get(guildId).controls })
  },
}
