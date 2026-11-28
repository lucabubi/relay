import React, { useCallback, useLayoutEffect, useRef } from 'react'

const TRAVEL = 16
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export default function FeatureSwitch({ checked, onChange, labelledBy, describedBy, attention = false, disabled = false }) {
  const rootRef = useRef(null)
  const fillRef = useRef(null)
  const thumbRef = useRef(null)
  const dragRef = useRef(null)
  const frameRef = useRef(0)
  const suppressClickRef = useRef(false)

  const paint = useCallback((progress) => {
    const next = clamp(progress, 0, 1)
    if (thumbRef.current) {
      thumbRef.current.style.transform = `translate3d(${next * TRAVEL}px, 0, 0)`
    }
    if (fillRef.current) {
      fillRef.current.style.transform = `scaleX(${next})`
    }
  }, [])

  useLayoutEffect(() => {
    if (!dragRef.current) paint(checked ? 1 : 0)
  }, [checked, paint])

  useLayoutEffect(() => () => window.cancelAnimationFrame(frameRef.current), [])

  function handlePointerDown(event) {
    if (disabled) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const root = rootRef.current
    if (!root) return

    suppressClickRef.current = false
    window.cancelAnimationFrame(frameRef.current)
    root.setPointerCapture?.(event.pointerId)
    root.classList.add('is-dragging')

    const progress = checked ? 1 : 0
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      startProgress: progress,
      progress,
      velocity: 0,
      moved: false,
    }
    paint(progress)
  }

  function handlePointerMove(event) {
    const drag = dragRef.current
    if (!drag || drag.id !== event.pointerId) return

    const delta = event.clientX - drag.startX
    if (Math.abs(delta) > 4) drag.moved = true

    const elapsed = event.timeStamp - drag.lastTime
    if (elapsed > 0) drag.velocity = (event.clientX - drag.lastX) / elapsed
    drag.lastX = event.clientX
    drag.lastTime = event.timeStamp
    drag.progress = clamp(drag.startProgress + delta / TRAVEL, 0, 1)

    window.cancelAnimationFrame(frameRef.current)
    frameRef.current = window.requestAnimationFrame(() => paint(drag.progress))
  }

  function handlePointerEnd(event, commit) {
    const drag = dragRef.current
    if (!drag || drag.id !== event.pointerId) return

    dragRef.current = null
    window.cancelAnimationFrame(frameRef.current)
    rootRef.current?.classList.remove('is-dragging')
    if (rootRef.current?.hasPointerCapture?.(event.pointerId)) {
      rootRef.current.releasePointerCapture(event.pointerId)
    }

    if (commit && !disabled) {
      let next = checked
      if (!drag.moved) {
        next = !checked
      } else {
        const projected = drag.progress + (drag.velocity * 72) / TRAVEL
        next = projected >= 0.5
      }
      if (next !== checked) {
        suppressClickRef.current = true
        onChange(next)
      }
    }

    // Settle to the parent's state, never to the requested one: a parent may
    // reject the change (e.g. a confirmation or password dialog), and the
    // switch must stay put until that change is actually applied.
    paint(checked ? 1 : 0)
  }

  function handleClick() {
    if (disabled) return
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    onChange(!checked)
  }

  return (
    <button
      ref={rootRef}
      type="button"
      className={`switch${attention ? ' switch--attention' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => handlePointerEnd(event, true)}
      onPointerCancel={(event) => handlePointerEnd(event, false)}
      onLostPointerCapture={(event) => handlePointerEnd(event, false)}
      onClick={handleClick}
    >
      <span className="switch-track" aria-hidden="true">
        <span ref={fillRef} className="switch-fill" />
        <span ref={thumbRef} className="switch-thumb" />
      </span>
    </button>
  )
}
