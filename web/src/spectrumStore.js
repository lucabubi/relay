import { useCallback, useSyncExternalStore } from 'react'

export const BAND_COUNT = 32
const empty = Object.freeze(Array(BAND_COUNT).fill(0))
const byGuild = new Map()
const listeners = new Set()

function notify() {
  for (const listener of listeners) listener()
}

function snapshot(guildId) {
  return byGuild.get(guildId) || empty
}

export function setSpectrum(guildId, levels) {
  if (!guildId || !Array.isArray(levels)) return
  const clean = Array.from({ length: BAND_COUNT }, (_, index) => {
    const value = Number(levels[index])
    return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
  })
  byGuild.set(guildId, Object.freeze(clean))
  notify()
}

export function clearSpectrum(guildId) {
  if (!guildId || !byGuild.delete(guildId)) return
  notify()
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSpectrum(guildId) {
  const getSnapshot = useCallback(() => snapshot(guildId), [guildId])
  return useSyncExternalStore(subscribe, getSnapshot, () => empty)
}
