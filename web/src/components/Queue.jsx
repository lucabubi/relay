import React, { useCallback, useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'

function reorder(items, from, to) {
  const next = [...items]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function labelFor(item) {
  if (item?.title) return item.title
  if (item?.requested && !/^https?:\/\//i.test(item.requested)) return item.requested
  return 'Queued link'
}

export default function Queue({ items, busy, onRemove, onClear, onReorder, canRemove = true }) {
  const listRef = useRef(null)
  const rowRefs = useRef([])
  const dragRef = useRef(null)
  const pointerRef = useRef(null)
  const frameRef = useRef(0)
  const pendingRef = useRef(false)
  const [drag, setDrag] = useState(null)
  const [preview, setPreview] = useState(null)
  const [pending, setPending] = useState(false)
  const [announcement, setAnnouncement] = useState('')

  const editable = canRemove && Boolean(onReorder)
  const visible = preview || items

  useEffect(() => {
    if (!dragRef.current) setPreview(null)
  }, [items])

  useEffect(() => () => {
    if (frameRef.current) cancelAnimationFrame(frameRef.current)
  }, [])

  const commit = useCallback(async (from, to) => {
    if (pendingRef.current || pending || busy || !onReorder || from === to) return
    const item = items[from]
    if (!item) return
    pendingRef.current = true
    setPending(true)
    setPreview(reorder(items, from, to))
    setAnnouncement(`Moved ${labelFor(item)} to position ${to + 1}.`)
    try {
      const ok = await onReorder(from, to)
      if (ok === false) setPreview(null)
    } finally {
      setPreview(null)
      pendingRef.current = false
      setPending(false)
    }
  }, [busy, items, onReorder, pending])

  const targetAt = useCallback((state, pointerY) => {
    let to = state.from
    for (let index = 0; index < state.centers.length; index += 1) {
      if (index === state.from) continue
      if (index > state.from && pointerY > state.centers[index]) to = Math.max(to, index)
      if (index < state.from && pointerY < state.centers[index]) to = Math.min(to, index)
    }
    return to
  }, [])

  const clearDrag = useCallback(() => {
    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current)
      frameRef.current = 0
    }
    dragRef.current = null
    pointerRef.current = null
    setDrag(null)
  }, [])

  const onHandlePointerDown = useCallback((event, index) => {
    if (!editable || pending || busy || event.button !== 0) return
    const row = rowRefs.current[index]
    const list = listRef.current
    if (!row || !list) return
    event.currentTarget.focus()
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const rowRect = row.getBoundingClientRect()
    const listRect = list.getBoundingClientRect()
    dragRef.current = {
      pointerId: event.pointerId,
      from: index,
      to: index,
      startY: event.clientY,
      rowHeight: rowRect.height,
      centers: rowRefs.current.filter(Boolean).map((element) => {
        const rect = element.getBoundingClientRect()
        return rect.top + rect.height / 2
      }),
      minDelta: listRect.top - rowRect.top,
      maxDelta: listRect.bottom - rowRect.bottom,
    }
    pointerRef.current = { y: event.clientY }
    setDrag({ from: index, to: index, delta: 0, rowHeight: rowRect.height })
  }, [busy, editable, pending])

  const onHandlePointerMove = useCallback((event) => {
    const state = dragRef.current
    if (!state || event.pointerId !== state.pointerId) return
    pointerRef.current = { y: event.clientY }
    if (frameRef.current) return
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0
      const current = dragRef.current
      const pointer = pointerRef.current
      if (!current || !pointer) return
      const raw = pointer.y - current.startY
      const delta = Math.max(current.minDelta, Math.min(current.maxDelta, raw))
      const to = targetAt(current, pointer.y)
      current.to = to
      setDrag({ from: current.from, to, delta, rowHeight: current.rowHeight })
    })
  }, [targetAt])

  const onHandlePointerUp = useCallback((event) => {
    const state = dragRef.current
    if (!state || event.pointerId !== state.pointerId) return
    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current)
      frameRef.current = 0
    }
    const to = Number.isFinite(event.clientY) ? targetAt(state, event.clientY) : state.to
    try {
      event.currentTarget.releasePointerCapture(state.pointerId)
    } catch {
      // The pointer may already have been released by the browser.
    }
    clearDrag()
    if (to !== state.from) void commit(state.from, to)
  }, [clearDrag, commit, targetAt])

  const onHandleKeyDown = useCallback((event, index) => {
    if (!editable || pending || busy) return
    let to = null
    if (event.key === 'ArrowUp') to = index - 1
    else if (event.key === 'ArrowDown') to = index + 1
    else if (event.key === 'Home') to = 0
    else if (event.key === 'End') to = visible.length - 1
    else return
    event.preventDefault()
    if (to >= 0 && to < visible.length && to !== index) void commit(index, to)
  }, [busy, commit, editable, pending, visible.length])

  const rowStyle = (index) => {
    if (!drag) return undefined
    if (index === drag.from) {
      return { transform: `translateY(${drag.delta}px)`, zIndex: 2 }
    }
    const shifted = drag.from < drag.to
      ? index > drag.from && index <= drag.to
      : index >= drag.to && index < drag.from
    if (!shifted) return undefined
    const direction = drag.from < drag.to ? -1 : 1
    return {
      transform: `translateY(${direction * drag.rowHeight}px)`,
      transition: 'transform 160ms var(--ease-out)',
    }
  }

  if (items.length) rowRefs.current.length = items.length

  return (
    <section className="panel queue-panel" aria-labelledby="queue-title">
      <header className="panel-head">
        <div>
          <h2 id="queue-title">Up next</h2>
          <p>
            {editable
              ? 'Links play in order. Drag to reorder.'
              : 'Links play in order. Editing is turned off.'}
          </p>
        </div>
        <div className="panel-head-right">
          {editable && items.length > 0 && onClear && (
            <button
              type="button"
              className="button button-text queue-clear"
              onClick={onClear}
              disabled={busy || pending}
            >
              <Icon name="trash" size={14} />
              <span>Clear all</span>
            </button>
          )}
          <span className="mono count-chip">{String(items.length).padStart(2, '0')}</span>
        </div>
      </header>

      {items.length === 0 ? (
        <div className="queue-empty">
          <Icon name="queue" size={20} />
          <p>Nothing queued.</p>
          <span>Paste a link to start the queue.</span>
        </div>
      ) : (
        <ol className={`queue-list${drag ? ' is-dragging' : ''}`} ref={listRef}>
          {visible.map((item, index) => {
            const label = labelFor(item)
            const shifted = drag
              ? (drag.from < drag.to
                ? index > drag.from && index <= drag.to
                : index >= drag.to && index < drag.from)
              : false
            return (
              <li
                key={item.id || `${item.url}-${index}`}
                ref={(element) => { rowRefs.current[index] = element }}
                className={`queue-item${drag?.from === index ? ' is-grabbed' : ''}${shifted ? ' is-shifted' : ''}`}
                style={rowStyle(index)}
              >
                {editable && (
                  <button
                    type="button"
                    className="queue-handle"
                    disabled={busy || pending}
                    aria-label={`Reorder ${label}. Use arrow keys to move it.`}
                    onPointerDown={(event) => onHandlePointerDown(event, index)}
                    onPointerMove={onHandlePointerMove}
                    onPointerUp={onHandlePointerUp}
                    onPointerCancel={clearDrag}
                    onKeyDown={(event) => onHandleKeyDown(event, index)}
                  >
                    <Icon name="grip" size={16} />
                  </button>
                )}
                <span className="mono queue-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="queue-copy">
                  <span className="queue-title" title={label}>{label}</span>
                  {(item.author || item.source) && (
                    <span className="queue-meta">
                      {[item.author, item.source].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </span>
                {canRemove && (
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => onRemove(index)}
                    disabled={busy || pending}
                    aria-label={`Remove ${label}`}
                  >
                    <Icon name="x" size={14} />
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      )}
      <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
    </section>
  )
}
