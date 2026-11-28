import { useEffect, useState } from 'react'

const HOUR = 60 * 60 * 1000
const MINUTE = 60 * 1000

export const INSTALL_COUNT_RETRY_MS = 30 * 1000

export function formatUpdateCountdown(nextUpdateAt, now = Date.now()) {
  if (!Number.isFinite(nextUpdateAt)) return 'updating…'
  const remaining = nextUpdateAt - now
  if (remaining <= 0) return 'updating…'
  if (remaining >= HOUR) return `update in ${Math.ceil(remaining / HOUR)}h`
  return `update in ${Math.max(1, Math.floor(remaining / MINUTE))}m`
}

export function useUpdateCountdown(nextUpdateAt) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!Number.isFinite(nextUpdateAt)) return undefined
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [nextUpdateAt])

  return formatUpdateCountdown(nextUpdateAt, now)
}
