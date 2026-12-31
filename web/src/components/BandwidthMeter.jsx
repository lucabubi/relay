import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Activity } from 'lucide-react'
import { Card, CardHeader, CardTitle, CardDescription, CardAction, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useBandwidth } from '../bandwidthStore.js'
import { appendSample, freshSamples, LIVE_WINDOW_MS } from '../bandwidthSamples.js'

export function formatBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0)
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`
  return `${(value / (1024 ** 3)).toFixed(2)} GB`
}

function formatRate(bytesPerSecond) {
  const value = Math.max(0, Number(bytesPerSecond) || 0)
  if (value < 1024) return `${Math.round(value)} B/s`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB/s`
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB/s`
  return `${(value / (1024 ** 3)).toFixed(2)} GB/s`
}

const dayFormatter = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' })
function dayLabel(day) { return dayFormatter.format(new Date(`${day}T00:00:00Z`)) }

const GRAPH_TOP = 4
const GRAPH_BOTTOM = 28

function smoothPath(points) {
  if (!points.length) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y} L 100 ${points[0].y}`
  const last = points.length - 1
  const secants = []
  for (let i = 0; i < last; i += 1) secants[i] = (points[i + 1].y - points[i].y) / (points[i + 1].x - points[i].x)
  const tangents = new Array(points.length)
  tangents[0] = secants[0]
  tangents[last] = secants[last - 1]
  for (let i = 1; i < last; i += 1) {
    const left = secants[i - 1]
    const right = secants[i]
    if (left * right <= 0) { tangents[i] = 0 } else {
      const dxPrev = points[i].x - points[i - 1].x
      const dxNext = points[i + 1].x - points[i].x
      const w1 = 2 * dxNext + dxPrev
      const w2 = dxNext + 2 * dxPrev
      tangents[i] = (w1 + w2) / (w1 / left + w2 / right)
    }
  }
  let d = `M ${points[0].x} ${points[0].y}`
  for (let i = 0; i < last; i += 1) {
    const dx = points[i + 1].x - points[i].x
    d += ` C ${(points[i].x + dx / 3).toFixed(2)} ${(points[i].y + (tangents[i] * dx) / 3).toFixed(2)}, ${(points[i + 1].x - dx / 3).toFixed(2)} ${(points[i + 1].y - (tangents[i + 1] * dx) / 3).toFixed(2)}, ${points[i + 1].x} ${points[i + 1].y}`
  }
  return d
}

function useLiveSamples(guildId, rate, revision) {
  const samplesRef = useRef(null)
  const lastRevisionRef = useRef(-1)
  const lastGuildRef = useRef(guildId)
  if (!samplesRef.current || lastGuildRef.current !== guildId) {
    samplesRef.current = freshSamples(performance.now(), rate)
    lastGuildRef.current = guildId
    lastRevisionRef.current = revision
    return samplesRef.current
  }
  if (revision === lastRevisionRef.current) return samplesRef.current
  lastRevisionRef.current = revision
  samplesRef.current = appendSample(samplesRef.current, performance.now(), rate)
  return samplesRef.current
}

function LiveGraph({ rate, samples, onPeak }) {
  const areaRef = useRef(null)
  const lineRef = useRef(null)
  const onPeakRef = useRef(onPeak)
  onPeakRef.current = onPeak

  useEffect(() => {
    let frame = 0
    let lastReport = 0
    let scale = 1
    const draw = () => {
      const now = performance.now()
      const start = now - LIVE_WINDOW_MS
      const visible = samples.filter((sample) => sample.t >= start)
      const targetScale = Math.max(1, ...visible.map((sample) => sample.value))
      scale += (targetScale - scale) * 0.08
      if (Math.abs(targetScale - scale) < 0.5) scale = targetScale
      const yFor = (value) => {
        const y = GRAPH_BOTTOM - (Math.min(value, scale) / scale) * (GRAPH_BOTTOM - GRAPH_TOP)
        return Math.max(GRAPH_TOP, Math.min(GRAPH_BOTTOM, y))
      }
      const points = visible.length
        ? [{ x: 0, y: yFor(visible[0].value) }, ...visible.map((sample) => ({ x: ((sample.t - start) / LIVE_WINDOW_MS) * 100, y: yFor(sample.value) })), { x: 100, y: yFor(visible[visible.length - 1].value) }]
        : [{ x: 0, y: GRAPH_BOTTOM }, { x: 100, y: GRAPH_BOTTOM }]
      const rounded = points.map((point) => ({ x: Math.max(0, Math.min(100, Number(point.x.toFixed(2)))), y: Number(point.y.toFixed(2)) })).filter((point, index, all) => index === 0 || point.x > all[index - 1].x)
      const d = smoothPath(rounded)
      lineRef.current?.setAttribute('d', d)
      areaRef.current?.setAttribute('d', `${d} L 100 ${GRAPH_BOTTOM} L 0 ${GRAPH_BOTTOM} Z`)
      if (now - lastReport >= 500) {
        lastReport = now
        onPeakRef.current?.(Math.round(visible.reduce((max, sample) => Math.max(max, sample.value), 0)))
      }
      frame = window.requestAnimationFrame(draw)
    }
    frame = window.requestAnimationFrame(draw)
    return () => window.cancelAnimationFrame(frame)
  }, [samples])

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Live rate</span>
        <span className="font-mono tabular-nums text-[var(--signal)]">current {formatRate(rate)}</span>
      </div>
      <div className="h-16 overflow-hidden rounded-lg border bg-[color:color-mix(in_oklab,var(--signal)_5%,transparent)]">
        <svg viewBox="0 0 100 28" preserveAspectRatio="none" role="img" aria-label="Live bandwidth rate over the last few seconds" className="block size-full">
          <path ref={areaRef} className="fill-[color:color-mix(in_oklab,var(--signal)_16%,transparent)] stroke-none" d="" />
          <path ref={lineRef} className="fill-none stroke-[var(--signal)] [stroke-width:1.5] [vector-effect:non-scaling-stroke]" d="" />
        </svg>
      </div>
    </div>
  )
}

export default function BandwidthMeter({ guildId, history: initialHistory, variant = 'compact' }) {
  const live = useBandwidth(guildId)
  const sessionBytes = live.sessionBytes || 0
  const sessionRate = live.sessionRate || 0
  const dailyBytes = live.dailyBytes || 0
  const samples = useLiveSamples(guildId, sessionRate, live.revision || 0)
  const [peak, setPeak] = useState(0)
  const handlePeak = useCallback((value) => { setPeak((current) => (current === value ? current : value)) }, [])
  const history = Array.isArray(initialHistory) ? initialHistory : []
  const max = Math.max(1, ...history.map((item) => item.bytes || 0))

  if (variant === 'owner') {
    return (
      <Card className="min-w-0 overflow-hidden" aria-labelledby="bandwidth-title">
        <CardHeader className="border-b">
          <div>
            <div className="flex items-center gap-2">
              <CardTitle id="bandwidth-title" className="text-base">Bandwidth</CardTitle>
              <Badge variant="default" className="shrink-0">beta - known bugs</Badge>
            </div>
            <CardDescription className="mt-1">Audio the bot sends, updated live.</CardDescription>
          </div>
          <CardAction>
            <Badge variant="live" className="gap-1.5">
              <span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--signal)] opacity-60 motion-reduce:hidden" /><span className="relative inline-flex size-1.5 rounded-full bg-[var(--signal)]" /></span>
              live
            </Badge>
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-4 p-5">
          <dl className="grid grid-cols-3 gap-3">
            <div>
              <dt className="text-[11px] text-muted-foreground">Today</dt>
              <dd className="mt-1 font-mono text-sm tabular-nums">{formatBytes(dailyBytes)}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">Peak rate</dt>
              <dd className="mt-1 font-mono text-sm tabular-nums">{formatRate(peak)}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted-foreground">This track</dt>
              <dd className="mt-1 font-mono text-sm tabular-nums">{formatBytes(sessionBytes)}</dd>
            </div>
          </dl>
          <LiveGraph rate={sessionRate} samples={samples} onPeak={handlePeak} />
          {history.length > 0 && (
            <div className="grid h-20 grid-cols-7 items-end gap-2" aria-label="Bandwidth over the last seven days">
              {history.map((item) => (
                <div className="flex h-full flex-col items-center justify-end gap-1.5" key={item.day} title={`${item.day}: ${formatBytes(item.bytes)}`}>
                  <span className="block w-full max-w-[22px] rounded-t-sm bg-gradient-to-t from-[var(--signal)]/40 to-[var(--signal)]" style={{ height: `${Math.max(3, ((item.bytes || 0) / max) * 100)}%` }} aria-hidden="true" />
                  <span className="text-[9px] tracking-wide text-muted-foreground uppercase">{dayLabel(item.day)}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="flex items-center gap-3 rounded-xl border bg-card/70 px-4 py-2.5 text-sm text-muted-foreground" role="status" aria-label="Live session bandwidth">
      <Activity className="size-4 shrink-0 text-[var(--signal)]" />
      <span className="font-medium text-foreground/85">Bandwidth</span>
      <Badge variant="default" className="shrink-0">beta - known bugs</Badge>
      <span className="font-mono text-xs tabular-nums text-[var(--signal)]">{formatRate(sessionRate)}</span>
      <span className="font-mono text-xs tabular-nums">{formatBytes(sessionBytes)} this track</span>
      <span className="relative ml-auto flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-[var(--signal)] opacity-50 motion-reduce:hidden" />
        <span className="relative inline-flex size-2 rounded-full bg-[var(--signal)]" />
      </span>
    </div>
  )
}
