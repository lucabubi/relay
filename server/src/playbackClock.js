import { store } from './store.js'

const TICK_MS = 1000

// Serialized state contains a position computed from positionBase/positionStartedAt,
// but it is only sent when something else patches the session. Emit a snapshot
// every second while playing so every console advances its timeline, including
// one opened after the track had already started.
export function startPlaybackClock() {
  const timer = setInterval(() => {
    for (const [guildId, session] of store.entries()) {
      if (session.playback === 'playing') store.touch(guildId)
    }
  }, TICK_MS)
  timer.unref()
}
