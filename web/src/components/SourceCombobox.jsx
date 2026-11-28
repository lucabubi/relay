import React, { useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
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

  const inputIcon = looksLikeLink(source) ? 'link' : 'search'

  return (
    <form className="source-bar" onSubmit={submit} ref={formRef}>
      <div className="source-field">
        <Icon name={inputIcon} size={20} className="source-icon" />
        <label className="sr-only" htmlFor={INPUT_ID}>Song link or search term</label>
        <p className="sr-only" id={HINT_ID}>
          Paste a link to play it directly, or type at least two characters to search YouTube.
        </p>
        <div className="source-input-wrap">
          <input
            id={INPUT_ID}
            ref={inputRef}
            name="source"
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showMenu}
            aria-controls={showMenu ? MENU_ID : undefined}
            aria-activedescendant={
              showMenu && hasResults && activeIndex >= 0 ? `${LIST_ID}-${activeIndex}` : undefined
            }
            aria-describedby={HINT_ID}
            inputMode={inputIcon === 'link' ? 'url' : 'search'}
            autoComplete="off"
            spellCheck="false"
            placeholder="Paste a link or search for a song…"
            value={source}
            onChange={handleChange}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
          />
        </div>
        {showMenu ? (
          <div className="source-menu" id={MENU_ID}>
            {status === 'searching' ? (
              <div className="source-menu-status" role="status">
                <span className="source-menu-spinner" aria-hidden="true" />
                <span>Searching YouTube…</span>
              </div>
            ) : status === 'error' ? (
              <div className="source-menu-status source-menu-error" role="alert">
                <Icon name="x" size={15} />
                <span>{message}</span>
              </div>
            ) : !hasResults ? (
              <div className="source-menu-status" role="status">
                <Icon name="search" size={15} />
                <span>No results for “{source.trim()}”. Press Enter to search YouTube anyway, or paste a link.</span>
              </div>
            ) : (
              <>
                <div className="source-menu-head mono">YouTube · {results.length} results</div>
                <ul className="source-options" id={LIST_ID} role="listbox" aria-label="YouTube search results">
                  {results.map((result, index) => (
                    <li
                      key={result.id || result.url || index}
                      id={`${LIST_ID}-${index}`}
                      className="source-option"
                      role="option"
                      aria-selected={index === activeIndex}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => pick(result)}
                    >
                      <span className="source-option-art">
                        {result.thumbnail ? (
                          <img src={result.thumbnail} alt="" width={34} height={34} loading="lazy" />
                        ) : (
                          <Icon name="disc" size={16} />
                        )}
                      </span>
                      <span className="source-option-copy">
                        <span className="source-option-title" title={result.title}>{result.title}</span>
                        <span className="source-option-meta">{result.channel || 'Unknown channel'}</span>
                      </span>
                      {durationLabel(result.duration) ? (
                        <span className="source-option-time mono">{durationLabel(result.duration)}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
                <div className="source-menu-foot mono">↑↓ move · Enter add · Esc close</div>
              </>
            )}
          </div>
        ) : null}
      </div>
      <span className="source-actions">
        {canQueue && (
          <button
            type="button"
            className="button button-quiet source-queue"
            onClick={queueIt}
            disabled={!source.trim() || busy || loading}
            aria-label="Add to queue"
            title="Add to queue"
          >
            <Icon name="queue" size={16} />
            <span>Queue</span>
          </button>
        )}
        {loading ? (
          <button
            type="button"
            className="button button-danger source-cancel"
            onClick={() => onPlayback('cancel')}
            aria-busy="true"
            aria-label="Cancel loading"
            title="Cancel loading"
          >
            <span className="source-play-label">Cancel</span>
            <Icon name="x" size={14} />
          </button>
        ) : (
          <button
            type="submit"
            className="button button-primary"
            disabled={!source.trim() || busy}
            aria-label="Play"
          >
            <span className="source-play-label">Play</span>
            <Icon name="play" size={14} />
          </button>
        )}
      </span>
    </form>
  )
}
