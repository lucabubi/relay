import React, { useEffect, useRef, useState } from 'react'
import { Search, Link2, ListPlus, Play, X, Loader2, Disc3 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import useSongSearch, { looksLikeLink } from '../useSongSearch.js'

const INPUT_ID = 'source-input'
const MENU_ID = 'source-menu'
const LIST_ID = 'source-results'
const HINT_ID = 'source-hint'

function durationLabel(seconds) {
  const value = Math.floor(Number(seconds) || 0)
  if (value <= 0) return ''
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`
}

export default function SourceCombobox({
  busy,
  loading,
  canPlay,
  canQueue,
  onPlay,
  onQueue,
  onPlayback,
}) {
  const [source, setSource] = useState('')
  const [selected, setSelected] = useState(null)
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const formRef = useRef(null)
  const inputRef = useRef(null)

  const { status, results, message } = useSongSearch(source, canPlay && !selected)
  const hasResults = results.length > 0
  const showMenu = canPlay && !selected && open && status !== 'idle' && status !== 'waiting'

  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (event) => {
      if (!formRef.current?.contains(event.target)) {
        setOpen(false)
        setActiveIndex(-1)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown, { passive: true })
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [open])

  useEffect(() => {
    setActiveIndex((index) => (index >= results.length ? -1 : index))
  }, [results.length])

  function clear() {
    setSource('')
    setSelected(null)
    setOpen(false)
    setActiveIndex(-1)
  }

  function pick(result) {
    setSelected(result)
    setSource(result.title || result.url)
    setOpen(false)
    setActiveIndex(-1)
    inputRef.current?.focus()
  }

  function submit(event) {
    event.preventDefault()
    if (!canPlay || busy || loading) return
    const value = selected ? selected.url : source.trim()
    if (!value) return
    onPlay(value)
    clear()
  }

  function queueIt() {
    if (!canPlay || !canQueue || busy || loading) return
    const value = selected ? selected.url : source.trim()
    if (!value) return
    onQueue(value)
    clear()
  }

  function handleChange(event) {
    setSource(event.target.value)
    setSelected(null)
    setOpen(true)
    setActiveIndex(-1)
  }

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      if (showMenu) {
        event.preventDefault()
        setOpen(false)
        setActiveIndex(-1)
      }
      return
    }
    if (!showMenu || !hasResults) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => (index + 1) % results.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(results.length - 1)
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      const result = results[activeIndex]
      if (result) {
        event.preventDefault()
        pick(result)
      }
    }
  }

  const isLink = looksLikeLink(source)

  return (
    <form className="relative flex min-w-0 items-center gap-2" onSubmit={submit} ref={formRef}>
      <div className="relative min-w-0 flex-1">
        <div className="flex h-11 items-center gap-2 rounded-xl border bg-background/70 px-3 shadow-xs transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/40">
          {isLink ? <Link2 className="size-4 shrink-0 text-muted-foreground" /> : <Search className="size-4 shrink-0 text-muted-foreground" />}
          <label className="sr-only" htmlFor={INPUT_ID}>Song link or search term</label>
          <p className="sr-only" id={HINT_ID}>Paste a link to play it directly, or type at least two characters to search YouTube.</p>
          <input
            id={INPUT_ID}
            ref={inputRef}
            name="source"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showMenu}
            aria-controls={showMenu ? MENU_ID : undefined}
            aria-activedescendant={showMenu && hasResults && activeIndex >= 0 ? `${LIST_ID}-${activeIndex}` : undefined}
            aria-describedby={HINT_ID}
            inputMode={isLink ? 'url' : 'search'}
            autoComplete="off"
            spellCheck="false"
            placeholder="Paste a link or search for a song…"
            value={source}
            onChange={handleChange}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {source ? (
            <button type="button" className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" onClick={clear} aria-label="Clear input">
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>

        {showMenu ? (
          <div className="absolute bottom-[calc(100%+8px)] left-0 z-30 w-full overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-xl" id={MENU_ID}>
            {status === 'searching' ? (
              <div className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground" role="status">
                <Loader2 className="size-4 animate-spin" />
                <span>Searching YouTube…</span>
              </div>
            ) : status === 'error' ? (
              <div className="flex items-center gap-2 px-4 py-3 text-sm text-destructive" role="alert">
                <X className="size-4" />
                <span>{message}</span>
              </div>
            ) : !hasResults ? (
              <div className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground" role="status">
                <Search className="size-4" />
                <span>No results for “{source.trim()}”. Press Enter to try it directly, or paste a link.</span>
              </div>
            ) : (
              <>
                <div className="border-b px-4 py-2 font-mono text-[10px] tracking-wide text-muted-foreground uppercase">YouTube · {results.length} results</div>
                <ul className="max-h-72 overflow-y-auto p-1" id={LIST_ID} role="listbox" aria-label="YouTube search results">
                  {results.map((result, index) => (
                    <li
                      key={result.id || result.url || index}
                      id={`${LIST_ID}-${index}`}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors',
                        index === activeIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/60',
                      )}
                      role="option"
                      aria-selected={index === activeIndex}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => pick(result)}
                    >
                      <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-muted-foreground">
                        {result.thumbnail ? (
                          <img src={result.thumbnail} alt="" width={36} height={36} loading="lazy" className="size-9 object-cover" />
                        ) : (
                          <Disc3 className="size-4" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium" title={result.title}>{result.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{result.channel || 'Unknown channel'}</span>
                      </span>
                      {durationLabel(result.duration) ? (
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{durationLabel(result.duration)}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
                <div className="border-t px-4 py-2 font-mono text-[10px] text-muted-foreground">↑↓ move · Enter add · Esc close</div>
              </>
            )}
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        {canQueue && (
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 rounded-xl sm:w-auto sm:px-3"
            onClick={queueIt}
            disabled={!source.trim() || busy || loading}
            aria-label="Add to queue"
            title="Add to queue"
          >
            <ListPlus className="size-4" />
            <span className="hidden sm:inline">Queue</span>
          </Button>
        )}
        {loading ? (
          <Button type="button" variant="destructive" className="h-11 rounded-xl px-4" onClick={() => onPlayback('cancel')} aria-busy="true" aria-label="Cancel loading" title="Cancel loading">
            <X className="size-4" />
            <span>Cancel</span>
          </Button>
        ) : (
          <Button type="submit" className="h-11 rounded-xl bg-[var(--signal)] px-4 text-[var(--signal-foreground)] hover:bg-[var(--signal)]/90" disabled={!source.trim() || busy} aria-label="Play">
            <Play className="size-4 fill-current" />
            <span>Play</span>
          </Button>
        )}
      </div>
    </form>
  )
}
