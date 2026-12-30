import { useCallback, useEffect, useRef, useState } from 'react'

// Discord rate-limits rapid voice-state and settings changes. Hold every action
// for a short countdown before sending it, and allow only one action at a time:
// requested (yellow, seconds dropping) -> processing (blue) -> settled.
export function useRequestedAction({ delaySeconds = 2 } = {}) {
  const [pending, setPending] = useState(null)
  const active = useRef(false)
  const mounted = useRef(true)
  const timers = useRef([])

  const clearTimers = useCallback(() => {
    for (const timer of timers.current) window.clearTimeout(timer)
    timers.current = []
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      active.current = false
      clearTimers()
    }
  }, [clearTimers])

  const run = useCallback((id, action, label = '') => {
    if (active.current) return false
    active.current = true
    let left = delaySeconds

    const tick = () => {
      if (!mounted.current) return
      if (left > 0) {
        setPending({ id, phase: 'requested', secondsLeft: left, label })
        left -= 1
        timers.current.push(window.setTimeout(tick, 1000))
        return
      }
      clearTimers()
      setPending({ id, phase: 'processing', secondsLeft: 0, label })
      Promise.resolve()
        .then(action)
        .finally(() => {
          if (!mounted.current) return
          active.current = false
          setPending(null)
        })
    }

    tick()
    return true
  }, [delaySeconds, clearTimers])

  const cancel = useCallback(() => {
    active.current = false
    clearTimers()
    setPending(null)
  }, [clearTimers])

  const pendingFor = useCallback((id) => (pending?.id === id ? pending : null), [pending])

  return { pending, run, cancel, pendingFor, isPending: Boolean(pending) }
}
