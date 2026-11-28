import React, { useEffect, useState } from 'react'
import Icon from './Icon.jsx'

export default function Toast({ toast, onDismiss }) {
  const [paused, setPaused] = useState(false)
  const isError = toast?.tone === 'error'

  useEffect(() => {
    setPaused(false)
  }, [toast])

  useEffect(() => {
    if (!toast || paused) return undefined
    const timer = setTimeout(onDismiss, 5000)
    return () => clearTimeout(timer)
  }, [toast, paused, onDismiss])

  if (!toast) return null

  return (
    <div
      className={`toast ${toast.tone}`}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false)
      }}
    >
      <Icon name={isError ? 'x' : 'check'} size={15} />
      <span>{toast.message}</span>
      <button type="button" onClick={onDismiss} aria-label="Dismiss">
        <Icon name="x" size={13} />
      </button>
    </div>
  )
}
