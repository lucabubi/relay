import React, { useEffect, useId, useRef, useState } from 'react'
import { Play, Pause, Square, SkipForward, Volume2, Volume1, VolumeX, ChevronUp, Disc3, MoveRight, AlertCircle, Link2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'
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
    try { return window.localStorage.getItem('relay-deck-collapsed') === '1' } catch { return false }
  })
  const [contentVisible, setContentVisible] = useState(() => {
    try { return window.localStorage.getItem('relay-deck-collapsed') !== '1' } catch { return true }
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

  useEffect(() => { setScrub(null) }, [session?.track?.url, session?.guildId])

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
  const canPlay = features?.play !== false
  const canQueue = features?.queue !== false
  const canPlayback = features?.playback !== false
  const canVolume = features?.volume !== false
  const canMove = features?.move !== false
  const seekable = Boolean(track && duration > 0 && canPlayback && !busy)
  const VolumeIcon = session?.muted || volume === 0 ? VolumeX : volume <= 50 ? Volume1 : Volume2
  const deckOpen = !collapsed

  function toggleDeck() {
    setCollapsed((current) => {
      const next = !current
      try { window.localStorage.setItem('relay-deck-collapsed', next ? '1' : '0') } catch {}
      setContentVisible(next ? false : collapseHeightRef.current === null)
      return next
    })
  }

  function commitVolume(v) {
    const next = Array.isArray(v) ? v[0] : v
    const value = typeof next === 'number' ? next : volume
    if (!canVolume || value === committedVolumeRef.current) return
    committedVolumeRef.current = value
    onVolume(value / 100, false)
  }

  function toggleMute() {
    if (!canVolume) return
    onVolume(session?.volume ?? 0.7, !session?.muted)
  }

  function commitSeek(v) {
    const next = Array.isArray(v) ? v[0] : scrub
    if (next === null || next === undefined || !seekable) { setScrub(null); return }
    onSeek?.(next)
    setScrub(null)
  }

  return (
    <section className={cn('sticky bottom-0 z-20 shrink-0 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-card/85')} aria-label="Audio player" aria-busy={busy}>
      <div className="mx-auto max-w-[1600px]">
        <div className="flex items-center gap-3 px-4 py-2 md:px-6">
          <button
            type="button"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-expanded={deckOpen}
            aria-controls={bodyId}
            aria-label={deckOpen ? 'Collapse player' : 'Expand player'}
            title={deckOpen ? 'Collapse player' : 'Expand player'}
            onClick={toggleDeck}
          >
            <ChevronUp className={cn('size-4 transition-transform duration-200', !collapsed && 'rotate-180')} />
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className={cn('size-2 shrink-0 rounded-full', connected ? 'bg-[var(--signal)] shadow-[0_0_0_3px_color-mix(in_oklab,var(--signal)_20%,transparent)]' : 'bg-muted-foreground/40')} aria-hidden="true" />
            <span className="hidden font-mono text-[10px] tracking-wide text-muted-foreground uppercase sm:inline">
              {playing ? 'Now playing' : paused ? 'Paused' : connected ? 'Ready' : 'Disconnected'}
            </span>
            <span className="min-w-0 truncate text-sm text-foreground/90" title={track?.title || (connected ? 'Nothing playing' : 'Bot is disconnected')}>
              {track?.title || (connected ? 'Nothing playing' : 'Bot is disconnected')}
            </span>
          </div>

          {connected && track && (
            <div className="hidden items-center gap-1 md:flex">
              {canPlayback && (
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => onPlayback(playing ? 'pause' : 'resume')} disabled={!track || (!playing && !paused) || busy} aria-label={playing ? 'Pause' : 'Resume'}>
                  {playing ? <Pause className="size-4" /> : <Play className="size-4 fill-current" />}
                </Button>
              )}
            </div>
          )}
        </div>

        <div
          id={bodyId}
          className={cn('overflow-hidden transition-[height,opacity] duration-200 ease-out', contentVisible && 'overflow-visible')}
          style={{ height: collapsed ? 0 : (collapseHeight === null ? 'auto' : `${collapseHeight}px`), opacity: collapsed ? 0 : 1 }}
          aria-hidden={collapsed}
          inert={collapsed ? '' : undefined}
          onTransitionEnd={(event) => {
            if (event.target !== event.currentTarget || event.propertyName !== 'height') return
            setContentVisible(!collapsed)
          }}
        >
          <div ref={collapseRef} className="px-4 pb-4 md:px-6">
            <div className="space-y-4 border-t pt-4">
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
                <div className="flex h-11 items-center gap-2 rounded-xl border border-dashed bg-muted/20 px-3 text-sm text-muted-foreground" role="note">
                  <Link2 className="size-4" />
                  <span>Link playback is turned off.</span>
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_auto] lg:items-end">
                <div className="flex min-w-0 items-center gap-4">
                  <div className={cn('relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted/50', playing && 'ring-1 ring-[var(--signal)]/30')}>
                    {track?.artwork ? (
                      <img src={track.artwork} alt="" width="64" height="64" className="size-16 object-cover" />
                    ) : (
                      <Disc3 className={cn('size-7 text-muted-foreground', playing && 'animate-[spin_8s_linear_infinite] motion-reduce:animate-none')} />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 font-mono text-[10px] tracking-wide text-muted-foreground uppercase">{playing ? 'Now playing' : paused ? 'Paused' : 'Ready'}</div>
                    <div className="truncate text-[15px] font-semibold tracking-tight" title={track?.title}>
                      {track?.title || (connected ? 'Nothing playing' : 'Bot is disconnected')}
                    </div>
                    <div className="mt-1 flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                      {track ? (
                        <>
                          <span className="truncate">{track.author || 'Unknown artist'}</span>
                          <span className="inline-flex shrink-0 items-center rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{track.source}</span>
                        </>
                      ) : (
                        <span className="truncate">{connected ? 'Paste a link above to start audio.' : 'Move the bot into a channel first.'}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Waveform guildId={session?.guildId} seed={track?.title || 'relay-idle'} playing={playing} />
                  <div className="flex items-center gap-3">
                    <span className="w-10 font-mono text-[11px] tabular-nums text-muted-foreground">{clock(position)}</span>
                    <Slider
                      min={0}
                      max={duration || 1}
                      step={1}
                      value={[Math.min(position, duration || 0)]}
                      disabled={!seekable}
                      aria-label="Seek within the track"
                      onValueChange={(v) => setScrub(v[0])}
                      onValueCommit={commitSeek}
                      className={cn(!seekable && 'opacity-50')}
                    />
                    <span className="w-10 text-right font-mono text-[11px] tabular-nums text-muted-foreground">{duration ? clock(duration) : '--:--'}</span>
                  </div>
                  {track && !duration && canPlayback && (
                    <p className="text-xs text-muted-foreground">This link does not report a duration, so seeking is unavailable.</p>
                  )}
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-stretch">
                  {canPlayback ? (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="icon"
                        className="size-11 rounded-full bg-[var(--signal)] text-[var(--signal-foreground)] hover:bg-[var(--signal)]/90"
                        onClick={() => onPlayback(playing ? 'pause' : 'resume')}
                        disabled={!track || (!playing && !paused) || busy}
                        aria-label={playing ? 'Pause' : 'Resume'}
                        title={playing ? 'Pause' : 'Resume'}
                      >
                        {playing ? <Pause className="size-5" /> : <Play className="size-5 fill-current ml-0.5" />}
                      </Button>
                      <Button type="button" variant="outline" size="icon" className="size-10 rounded-full" onClick={() => onPlayback('stop')} disabled={!track || busy} aria-label="Stop" title="Stop">
                        <Square className="size-4 fill-current" />
                      </Button>
                      <Button type="button" variant="outline" size="icon" className="size-10 rounded-full" onClick={() => onPlayback('skip')} disabled={!canSkip || busy || loading} aria-label="Skip to next" title="Skip to next">
                        <SkipForward className="size-4 fill-current" />
                      </Button>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Playback controls are turned off.</p>
                  )}

                  {canVolume ? (
                    <div className="flex min-w-[180px] items-center gap-2">
                      <Button type="button" variant="ghost" size="icon-sm" onClick={toggleMute} disabled={busy} aria-label={session?.muted ? 'Unmute' : 'Mute'} aria-pressed={Boolean(session?.muted)} title={session?.muted ? 'Unmute' : 'Mute'}>
                        <VolumeIcon className="size-4" />
                      </Button>
                      <Slider
                        min={0}
                        max={100}
                        step={1}
                        value={[volume]}
                        disabled={busy}
                        aria-label="Volume"
                        onValueChange={(v) => setVolume(v[0])}
                        onValueCommit={commitVolume}
                        className="w-full"
                      />
                      <span className="w-10 text-right font-mono text-[11px] tabular-nums text-muted-foreground">{session?.muted ? 'muted' : `${volume}%`}</span>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Volume controls are turned off.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {!connected && canMove && (
        <button type="button" className="flex w-full items-center gap-2 border-t bg-[var(--signal)]/[0.06] px-4 py-2.5 text-left text-sm text-muted-foreground transition-colors hover:bg-[var(--signal)]/[0.1] hover:text-foreground md:px-6" onClick={onFocusChannels}>
          <MoveRight className="size-4 text-[var(--signal)]" />
          <span>Move the bot into a voice channel to enable playback.</span>
        </button>
      )}

      {session?.error && (
        <div className="flex items-center gap-2 border-t border-destructive/20 bg-destructive/5 px-4 py-2.5 text-sm text-destructive md:px-6" role="alert">
          <AlertCircle className="size-4 shrink-0" />
          <span>{session.error}</span>
        </div>
      )}
    </section>
  )
}
