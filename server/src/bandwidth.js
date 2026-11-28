import { EventEmitter } from 'node:events'
import { db } from './db.js'

const events = new EventEmitter()
events.setMaxListeners(0)

const live = new Map()
const WINDOW = 2_000

function dayKey(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10)
}

function readDay(guildId, day) {
  const row = db.prepare('SELECT bytes FROM bandwidth_daily WHERE guild_id = ? AND day = ?').get(guildId, day)
  return row ? Number(row.bytes) : 0
}

function entry(guildId) {
  if (!live.has(guildId)) {
    live.set(guildId, {
      guildId,
      sessionBytes: 0,
      dailyBytes: readDay(guildId, dayKey()),
      pending: 0,
      day: dayKey(),
      samples: [],
      lastEmit: 0,
      lastRecord: 0,
      lastRate: 0,
    })
  }
  return live.get(guildId)
}

function rateOf(state, now) {
  const cutoff = now - WINDOW
  state.samples = state.samples.filter((sample) => sample.t >= cutoff)
  const bytes = state.samples.reduce((sum, sample) => sum + sample.bytes, 0)
  state.lastRate = Math.round((bytes / WINDOW) * 1000)
  return state.lastRate
}

function flush(state) {
  if (!state.pending) return
  db.prepare(`
    INSERT INTO bandwidth_daily (guild_id, day, bytes)
    VALUES (?, ?, ?)
    ON CONFLICT(guild_id, day) DO UPDATE SET bytes = bytes + excluded.bytes
  `).run(state.guildId, state.day, state.pending)
  state.pending = 0
}

function emit(guildId, force = false) {
  const state = entry(guildId)
  const now = Date.now()
  if (!force && now - state.lastEmit < 900) return
  state.lastEmit = now
  const rate = rateOf(state, now)
  events.emit('change', {
    guildId,
    data: {
      sessionBytes: state.sessionBytes,
      sessionRate: rate,
      dailyBytes: state.dailyBytes,
      dailyRate: rate,
    },
  })
}

function rollDay(state) {
  const today = dayKey()
  if (state.day === today) return
  flush(state)
  state.day = today
  state.dailyBytes = readDay(state.guildId, today)
}

export const bandwidth = {
  events,

  record(guildId, bytes) {
    const amount = Math.max(0, Number(bytes) || 0)
    if (!amount || !guildId) return
    const state = entry(guildId)
    state.guildId = guildId
    rollDay(state)
    state.sessionBytes += amount
    state.dailyBytes += amount
    state.pending += amount
    state.lastRecord = Date.now()
    state.samples.push({ t: state.lastRecord, bytes: amount })
    emit(guildId)
  },

  resetSession(guildId) {
    if (!guildId) return
    const state = entry(guildId)
    state.guildId = guildId
    state.sessionBytes = 0
    state.samples = []
    emit(guildId, true)
  },

  snapshot(guildId) {
    if (!guildId) {
      return { sessionBytes: 0, sessionRate: 0, dailyBytes: 0, dailyRate: 0 }
    }
    const state = entry(guildId)
    rollDay(state)
    const rate = rateOf(state, Date.now())
    return {
      sessionBytes: state.sessionBytes,
      sessionRate: rate,
      dailyBytes: state.dailyBytes,
      dailyRate: rate,
    }
  },

  history(guildId, days = 7) {
    const rows = db.prepare(`
      SELECT day, bytes FROM bandwidth_daily
      WHERE guild_id = ?
      ORDER BY day DESC
      LIMIT ?
    `).all(guildId, days)
    const byDay = new Map(rows.map((row) => [row.day, Number(row.bytes)]))
    const today = dayKey()
    const out = []
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      const date = new Date(`${today}T00:00:00Z`)
      date.setUTCDate(date.getUTCDate() - offset)
      const day = date.toISOString().slice(0, 10)
      out.push({ day, bytes: byDay.get(day) || 0 })
    }
    if (out.length) out[out.length - 1].bytes = Math.max(out[out.length - 1].bytes, entry(guildId).dailyBytes)
    return out
  },

  flushAll() {
    for (const [guildId, state] of live) {
      state.guildId = guildId
      flush(state)
    }
  },
}

const ticker = setInterval(() => {
  const now = Date.now()
  for (const [guildId, state] of live) {
    state.guildId = guildId
    const previousDay = state.day
    rollDay(state)
    flush(state)
    if (state.day !== previousDay) {
      emit(guildId, true)
      continue
    }
    // Keep ticking while audio flows, then publish one zero-rate update and
    // go quiet. Idle guilds must not keep the dashboard re-rendering forever.
    const active = now - state.lastRecord < WINDOW
    if ((active || state.lastRate > 0) && now - state.lastEmit >= 900) emit(guildId, true)
  }
}, 1000)
ticker.unref()

process.on('beforeExit', () => bandwidth.flushAll())
