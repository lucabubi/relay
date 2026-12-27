import React, { useEffect, useId, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import SourceCombobox from './SourceCombobox.jsx'
import Waveform from './Waveform.jsx'

function clock(seconds) {
  const value = Math.max(0, Math.floor(seconds || 0))
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

export default function Deck({
  session,
  busy,
  onPlay,
  onQueue,
  onPlayback,
  onVolume,
  onSeek,
  onFocusChannels,
  features,
}) {
  const bodyId = useId()
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem('relay-deck-collapsed') === '1'
    } catch {
      return false
    }
  })
  // The collapse container needs overflow:hidden only while collapsed/animating.
  // When expanded it must allow overflow so the upward search-results menu
  // (absolutely positioned above the source bar) is not clipped.
  const [contentVisible, setContentVisible] = useState(() => {
    try {
      return window.localStorage.getItem('relay-deck-collapsed') !== '1'
    } catch {
      return true
    }
  })
  const [volume, setVolume] = useState(Math.round((session?.volume ?? 0.7) * 100))
  const [scrub, setScrub] = useState(null)
  const committedVolumeRef = useRef(volume)
  const collapseRef = useRef(null)
  const [collapseHeight, setCollapseHeight] = useState(null)
  const collapseHeightRef = useRef(null)

  useEffect(() => {
    const next = Math.round(((session?.muted ? 0 : session?.volume ?? 0.7) * 100))
    setVolume(next)
    committedVolumeRef.current = next
  }, [session?.volume, session?.muted])

  useEffect(() => {
    setScrub(null)
  }, [session?.track?.url, session?.guildId])

  useEffect(() => {
    const content = collapseRef.current
    if (!content) return undefined
    const measure = () => {
      const next = content.scrollHeight
      collapseHeightRef.current = next
      setCollapseHeight((current) => (current === next ? current : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(content)
    return () => observer.disconnect()
  }, [])

  const connected = Boolean(session?.connected)
  const playing = session?.playback === 'playing'
  const paused = session?.playback === 'paused'
  const track = session?.track
  const loading = Boolean(session?.loading)
  const canSkip = Boolean(session?.queue?.length)
  const duration = track?.duration || 0
  const position = scrub ?? session?.position ?? 0
  const seekPercent = duration ? Math.min(100, Math.max(0, (position / duration) * 100)) : 0
  const canPlay = features?.play !== false
  const canQueue = features?.queue !== false
  const canPlayback = features?.playback !== false
  const canVolume = features?.volume !== false
  const canMove = features?.move !== false
  const seekable = Boolean(track && duration > 0 && canPlayback && !busy)
  const volumeIcon = session?.muted || volume === 0
    ? 'mute'
    : volume <= 33
      ? 'volumeLow'
      : volume <= 66
        ? 'volume'
        : 'volumeHigh'
  const deckOpen = !collapsed

  function toggleDeck() {
    setCollapsed((current) => {
      const next = !current
      try {
        window.localStorage.setItem('relay-deck-collapsed', next ? '1' : '0')
      } catch {
        // Collapsing still works when storage is unavailable.
      }
      // Opening: wait for the height transition to finish before allowing overflow.
      // Collapsing: hide overflow immediately so content clips during the close.
      // If we have no measured pixel height yet the browser uses auto height,
      // so there is no height transition to reveal overflow after.
      setContentVisible(next ? false : collapseHeightRef.current === null)
      return next
    })
  }

  function commitVolume() {
    if (!canVolume || volume === committedVolumeRef.current) return
    committedVolumeRef.current = volume
    onVolume(volume / 100, false)
  }

  function toggleMute() {
    if (!canVolume) return
    onVolume(session?.volume ?? 0.7, !session?.muted)
  }

  function commitSeek() {
    if (scrub === null || !seekable) {
      setScrub(null)
      return
    }
    onSeek?.(scrub)
    setScrub(null)
  }

  return (
    <section className={`deck${collapsed ? ' is-collapsed' : ''}`} aria-label="Audio player" aria-busy={busy}>
      <div className="deck-inner">
        <button
          type="button"
          className="deck-toggle"
          aria-expanded={deckOpen}
          aria-controls={bodyId}
          aria-label={deckOpen ? 'Collapse player' : 'Expand player'}
          title={deckOpen ? 'Collapse player' : 'Expand player'}
          onClick={toggleDeck}
        >
          <Icon name="chevron" size={20} className="deck-chevron" />
        </button>

        <div className="deck-mini" aria-hidden={collapsed ? undefined : true}>
          <span className={`status-dot ${connected ? 'is-online' : ''}`} aria-hidden="true" />
          <span className="deck-mini-state mono">
            {playing ? 'Now playing' : paused ? 'Paused' : connected ? 'Ready' : 'Disconnected'}
          </span>
          <span
            className="deck-mini-title"
            title={track?.title || (connected ? 'Nothing playing' : 'Bot is disconnected')}
          >
            {track?.title || (connected ? 'Nothing playing' : 'Bot is disconnected')}
          </span>
        </div>

        <div
          id={bodyId}
          className={`deck-collapse${contentVisible ? ' is-open' : ''}`}
          style={{ height: collapsed ? 0 : (collapseHeight === null ? 'auto' : `${collapseHeight}px`), opacity: collapsed ? 0 : 1 }}
          aria-hidden={collapsed}
          inert={collapsed ? '' : undefined}
          onTransitionEnd={(event) => {
            if (event.target !== event.currentTarget || event.propertyName !== 'height') return
            // Only reveal overflow when fully expanded; keep clipped otherwise.
            setContentVisible(!collapsed)
          }}
        >
          <div className="deck-collapse-inner" ref={collapseRef}>
            {canPlay ? (
              <SourceCombobox
                busy={busy}
                loading={loading}
                canPlay={canPlay}
                canQueue={canQueue}
                onPlay={onPlay}
                onQueue={onQueue}
                onPlayback={onPlayback}
              />
            ) : (
              <div className="source-bar source-bar-disabled" role="note">
                <div className="source-field">
                  <Icon name="link" size={20} className="source-icon" />
                  <span>Link playback is turned off.</span>
                </div>
              </div>
            )}

            <div className="deck-body">
          <div className="track-block">
            <div className={`artwork ${playing ? 'is-live' : ''}`}>
              {track?.artwork ? (
                <img src={track.artwork} alt="" width="66" height="66" />
              ) : (
                <Icon name="disc" size={28} />
              )}
            </div>
            <div className="track-meta">
              <div className="track-eyebrow mono">{playing ? 'Now playing' : paused ? 'Paused' : 'Ready'}</div>
              <div className="track-title" title={track?.title}>
                {track?.title || (connected ? 'Nothing playing' : 'Bot is disconnected')}
              </div>
              <div className="track-sub">
                {track ? (
                  <>
                    <span>{track.author || 'Unknown artist'}</span>
                    <span className="source-chip mono">{track.source}</span>
                  </>
                ) : (
                  <span>{connected ? 'Paste a link above to start audio.' : 'Move the bot into a channel first.'}</span>
                )}
              </div>
            </div>
          </div>

          <div className="visual-block">
            <Waveform
              guildId={session?.guildId}
              seed={track?.title || 'relay-idle'}
              playing={playing}
            />
          </div>

          <div className="transport-block">
            {canPlayback ? (
              <div className="transport">
                <button
                  type="button"
                  className="transport-main"
                  onClick={() => onPlayback(playing ? 'pause' : 'resume')}
                  disabled={!track || (!playing && !paused) || busy}
                  aria-label={playing ? 'Pause' : 'Resume'}
                  title={playing ? 'Pause' : 'Resume'}
                >
                  <Icon name={playing ? 'pause' : 'play'} size={20} />
                </button>
                <button
                  type="button"
                  className="transport-secondary"
                  onClick={() => onPlayback('stop')}
                  disabled={!track || busy}
                  aria-label="Stop"
                  title="Stop"
                >
                  <Icon name="stop" size={17} />
                </button>
                <button
                  type="button"
                  className="transport-secondary"
                  onClick={() => onPlayback('skip')}
                  disabled={!canSkip || busy || loading}
                  aria-label="Skip to next"
                  title="Skip to next"
                >
                  <Icon name="skipNext" size={17} />
                </button>
              </div>
            ) : (
              <p className="disabled-note">Playback controls are turned off.</p>
            )}
          </div>

          <div className="timeline-block">
            <div className="seek-row">
              <span className="mono seek-time">{clock(position)}</span>
              <input
                id="seek-range"
                className="seek-range"
                type="range"
                min="0"
                max={duration || 0}
                step="1"
                value={Math.min(position, duration || 0)}
                disabled={!seekable}
                aria-label="Seek within the track"
                aria-valuetext={`${clock(position)} of ${duration ? clock(duration) : 'unknown duration'}`}
                aria-describedby={track && !duration && canPlayback ? 'seek-hint' : undefined}
                onChange={(event) => setScrub(Number(event.target.value))}
                onPointerUp={commitSeek}
                onPointerCancel={commitSeek}
                onKeyUp={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') commitSeek()
                }}
                onBlur={commitSeek}
                style={{ '--level': `${seekPercent}%` }}
              />
              <span className="mono seek-time">{duration ? clock(duration) : '--:--'}</span>
            </div>
            {track && !duration && canPlayback && (
              <p className="seek-note" id="seek-hint">This link does not report a duration, so seeking is unavailable.</p>
            )}
          </div>

          <div className="volume-block">
            {canVolume ? (
              <div className="volume">
                <button
                  type="button"
                  className="icon-button"
                  onClick={toggleMute}
                  disabled={busy}
                  aria-label={session?.muted ? 'Unmute' : 'Mute'}
                  aria-pressed={Boolean(session?.muted)}
                  title={session?.muted ? 'Unmute' : 'Mute'}
                >
                  <Icon name={volumeIcon} size={18} className="volume-icon" />
                </button>
                <label className="volume-label" htmlFor="volume-range">Volume</label>
                <input
                  id="volume-range"
                  className="volume-range"
                  type="range"
                  min="0"
                  max="100"
                  value={volume}
                  aria-label="Volume"
                  onChange={(event) => setVolume(Number(event.target.value))}
                  onPointerUp={commitVolume}
                  onKeyUp={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') commitVolume()
                  }}
                  onBlur={commitVolume}
                  disabled={busy}
                  aria-valuetext={session?.muted ? 'Muted' : `${volume}%`}
                  style={{ '--level': `${volume}%` }}
                />
                <span className="mono volume-value">{session?.muted ? 'muted' : `${volume}%`}</span>
              </div>
            ) : (
              <p className="disabled-note">Volume controls are turned off.</p>
            )}
          </div>
            </div>
          </div>
        </div>
      </div>

      {!connected && canMove && (
        <button type="button" className="deck-notice" onClick={onFocusChannels}>
          <Icon name="move" size={15} />
          <span className="deck-notice-full">Move the bot into a voice channel to enable playback.</span>
          <span className="deck-notice-short">Move the bot into a channel.</span>
        </button>
      )}

      {session?.error && (
        <div className="deck-error" role="alert">
          <Icon name="x" size={14} />
          <span>{session.error}</span>
        </div>
      )}
    </section>
  )
}
