import { useCallback, useSyncExternalStore } from 'react'

const empty = Object.freeze({})
const byGuild = new Map()
const listeners = new Set()

function notify() {
  for (const listener of listeners) listener()
}

function snapshot(guildId) {
  return byGuild.get(guildId) || empty
}

function unchanged(current, next) {
  return Boolean(
    current
    && current.sessionBytes === next.sessionBytes
    && current.sessionRate === next.sessionRate
    && current.dailyBytes === next.dailyBytes
    && current.dailyRate === next.dailyRate,
  )
}

// Live bandwidth arrives about once a second. Keeping it outside React state
// means only the meter re-renders, not the whole dashboard.
export function setBandwidth(guildId, data) {
  if (!guildId || !data) return
  const current = byGuild.get(guildId)
  const next = Object.freeze({
    ...(current || {}),
    ...data,
    revision: (current?.revision || 0) + 1,
  })
  if (unchanged(current, next)) return
  byGuild.set(guildId, next)
  notify()
}

export function clearBandwidth(guildId) {
  if (!guildId || !byGuild.delete(guildId)) return
  notify()
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useBandwidth(guildId) {
  const getSnapshot = useCallback(() => snapshot(guildId), [guildId])
  return useSyncExternalStore(subscribe, getSnapshot, () => empty)
}
