import React, { useCallback, useEffect, useRef, useState } from 'react'
import { GripVertical, Trash2, ListMusic, X } from 'lucide-react'
import { Card, CardHeader, CardTitle, CardDescription, CardAction, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'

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

  useEffect(() => { if (!dragRef.current) setPreview(null) }, [items])
  useEffect(() => () => { if (frameRef.current) cancelAnimationFrame(frameRef.current) }, [])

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
    if (frameRef.current) { cancelAnimationFrame(frameRef.current); frameRef.current = 0 }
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
    if (frameRef.current) { cancelAnimationFrame(frameRef.current); frameRef.current = 0 }
    const to = Number.isFinite(event.clientY) ? targetAt(state, event.clientY) : state.to
    try { event.currentTarget.releasePointerCapture(state.pointerId) } catch {}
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
    if (index === drag.from) return { transform: `translateY(${drag.delta}px)`, zIndex: 2 }
    const shifted = drag.from < drag.to ? index > drag.from && index <= drag.to : index >= drag.to && index < drag.from
    if (!shifted) return undefined
    const direction = drag.from < drag.to ? -1 : 1
    return { transform: `translateY(${direction * drag.rowHeight}px)`, transition: 'transform 160ms cubic-bezier(0.23,1,0.32,1)' }
  }

  if (items.length) rowRefs.current.length = items.length

  return (
    <Card className="min-w-0 overflow-hidden" aria-labelledby="queue-title">
      <CardHeader className="border-b">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CardTitle id="queue-title" className="text-base">Up next</CardTitle>
            <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">{String(items.length).padStart(2, '0')}</Badge>
          </div>
          <CardDescription className="mt-1">
            {editable ? 'Links play in order. Drag to reorder.' : 'Links play in order. Editing is turned off.'}
          </CardDescription>
        </div>
        <CardAction>
          {editable && items.length > 0 && onClear && (
            <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={onClear} disabled={busy || pending}>
              <Trash2 className="size-3.5" />
              <span className="hidden sm:inline">Clear all</span>
            </Button>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="p-0">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
              <ListMusic className="size-5" />
            </div>
            <p className="text-sm font-medium text-foreground">Nothing queued</p>
            <p className="text-sm text-muted-foreground">Paste a link to line up the next track.</p>
          </div>
        ) : (
          <ScrollArea className="max-h-[420px]">
            <ol className={cn('divide-y', drag && 'select-none')} ref={listRef}>
              {visible.map((item, index) => {
                const label = labelFor(item)
                const shifted = drag ? (drag.from < drag.to ? index > drag.from && index <= drag.to : index >= drag.to && index < drag.from) : false
                return (
                  <li
                    key={item.id || `${item.url}-${index}`}
                    ref={(element) => { rowRefs.current[index] = element }}
                    className={cn(
                      'group flex items-center gap-2 bg-card px-3 py-2.5 transition-colors',
                      drag?.from === index && 'relative rounded-md bg-accent shadow-lg ring-1 ring-border',
                      shifted && 'bg-muted/30',
                    )}
                    style={rowStyle(index)}
                  >
                    {editable && (
                      <button
                        type="button"
                        className="inline-flex size-8 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground/70 hover:bg-muted hover:text-foreground active:cursor-grabbing disabled:opacity-40"
                        disabled={busy || pending}
                        aria-label={`Reorder ${label}. Use arrow keys to move it.`}
                        onPointerDown={(event) => onHandlePointerDown(event, index)}
                        onPointerMove={onHandlePointerMove}
                        onPointerUp={onHandlePointerUp}
                        onPointerCancel={clearDrag}
                        onKeyDown={(event) => onHandleKeyDown(event, index)}
                      >
                        <GripVertical className="size-4" />
                      </button>
                    )}
                    <span className="w-5 shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{String(index + 1).padStart(2, '0')}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium" title={label}>{label}</span>
                      {(item.author || item.source) && (
                        <span className="block truncate text-xs text-muted-foreground">{[item.author, item.source].filter(Boolean).join(' · ')}</span>
                      )}
                    </span>
                    {canRemove && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="shrink-0 text-muted-foreground opacity-70 hover:text-foreground sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                        onClick={() => onRemove(index)}
                        disabled={busy || pending}
                        aria-label={`Remove ${label}`}
                      >
                        <X className="size-4" />
                      </Button>
                    )}
                  </li>
                )
              })}
            </ol>
          </ScrollArea>
        )}
        <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
      </CardContent>
    </Card>
  )
}
