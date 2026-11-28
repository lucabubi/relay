import { botGuildCount } from './discordController.js'

export const INSTALL_COUNT_REFRESH_MS = 6 * 60 * 60 * 1000

let cycleStartedAt = Date.now()

function nextUpdateAt() {
  const now = Date.now()
  if (now - cycleStartedAt >= INSTALL_COUNT_REFRESH_MS) {
    const elapsedCycles = Math.floor((now - cycleStartedAt) / INSTALL_COUNT_REFRESH_MS)
    cycleStartedAt += elapsedCycles * INSTALL_COUNT_REFRESH_MS
  }
  return cycleStartedAt + INSTALL_COUNT_REFRESH_MS
}

export function installCountSnapshot() {
  return {
    installedServerCount: botGuildCount(),
    nextUpdateAt: nextUpdateAt(),
  }
}
