import React, { useCallback, useEffect, useRef, useState } from 'react'
import { QrCode, Download, RefreshCw, Link2 } from 'lucide-react'
import { request } from '../api.js'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

function formatWait(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h`
  if (minutes > 0) return `${minutes}m`
  return 'less than a minute'
}

export default function QrDialog({ open, guildId, slug, publicUrl, onClose, notify }) {
  const [loading, setLoading] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [state, setState] = useState(null)
  const [imageNonce, setImageNonce] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const pollRef = useRef(null)
  const notifyRef = useRef(notify)
  notifyRef.current = notify

  const stopPolling = useCallback(() => {
    clearTimeout(pollRef.current)
    pollRef.current = null
  }, [])

  const fetchState = useCallback(async (silent = false) => {
    if (!guildId || !slug) return null
    if (!silent) setLoading(true)
    try {
      const data = await request(`/guilds/${encodeURIComponent(guildId)}/qr`)
      setState(data)
      if (data?.imageAvailable) setImageNonce((n) => n + 1)
      return data
    } catch (error) {
      setState((prev) => prev || { status: 'error', imageAvailable: false, canRegenerate: false, error: error.message })
      return null
    } finally {
      if (!silent) setLoading(false)
    }
  }, [guildId, slug])

  useEffect(() => {
    if (!open || !guildId || !slug) return undefined
    let cancelled = false
    const run = async () => {
      const data = await fetchState(false)
      if (cancelled || !data) return
      if (data.status === 'pending' || (!data.imageAvailable && data.status !== 'error' && data.status !== 'unavailable')) {
        const poll = async () => {
          if (cancelled) return
          const next = await fetchState(true)
          if (cancelled) return
          if (next?.status === 'pending') {
            pollRef.current = setTimeout(poll, 3000)
          } else if (next?.imageAvailable) {
            setImageNonce((n) => n + 1)
          }
        }
        pollRef.current = setTimeout(poll, 3000)
      }
    }
    run()
    return () => { cancelled = true; stopPolling() }
  }, [open, guildId, slug, fetchState, stopPolling])

  useEffect(() => {
    if (!open) { stopPolling(); setState(null); setLoading(false); setRegenerating(false) }
  }, [open, stopPolling])

  useEffect(() => {
    if (!open || typeof state?.nextRegenerateAt !== 'number') return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [open, state?.nextRegenerateAt])

  const handleDownload = useCallback(async () => {
    if (!guildId || !state?.imageAvailable) return
    try {
      const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/qr/image`, { credentials: 'include' })
      if (!res.ok) throw new Error('Could not download the QR code.')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `relay-qr-${slug || 'link'}.png`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (error) {
      notifyRef.current?.(error.message || 'Could not download the QR code.')
    }
  }, [guildId, slug, state?.imageAvailable])

  const handleRegenerate = useCallback(async () => {
    if (!guildId || regenerating) return
    setRegenerating(true)
    try {
      const data = await request(`/guilds/${encodeURIComponent(guildId)}/qr/regenerate`, { method: 'POST' })
      setState(data)
      if (data?.imageAvailable) setImageNonce((n) => n + 1)
      notifyRef.current?.('QR code regenerated.', 'success')
    } catch (error) {
      try { const fresh = await request(`/guilds/${encodeURIComponent(guildId)}/qr`); setState(fresh) } catch {}
      notifyRef.current?.(error.message || 'Could not regenerate the QR code.')
    } finally {
      setRegenerating(false)
    }
  }, [guildId, regenerating, notify])

  const ready = Boolean(state?.imageAvailable) && state?.status === 'ready'
  const nextAt = typeof state?.nextRegenerateAt === 'number' ? state.nextRegenerateAt : null
  const waitMs = nextAt ? Math.max(0, nextAt - now) : 0
  const cooldownActive = ready && waitMs > 0
  const canRegenerate = ready && !cooldownActive && !regenerating && !loading
  const regenWait = cooldownActive ? formatWait(waitMs) : null
  const imageUrl = state?.imageAvailable ? `/api/guilds/${encodeURIComponent(guildId)}/qr/image?v=${imageNonce}` : null

  const statusMessage = (() => {
    if (loading && !state) return 'Loading QR code…'
    if (regenerating) return 'Generating a new QR code. This can take 10–20 seconds.'
    if (state?.status === 'pending') return 'Generating your QR code. This can take 10–20 seconds.'
    if (state?.status === 'error' && !state?.imageAvailable) return state?.error || 'QR code generation failed. The service may be unavailable or the quota may have been exceeded.'
    if (state?.status === 'unavailable') return 'Create a permanent link to generate a QR code.'
    return null
  })()

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose?.() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><QrCode className="size-4 text-muted-foreground" /> QR code</DialogTitle>
          <DialogDescription>Scan to open the permanent public link.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border bg-muted/20 p-4" aria-busy={loading || regenerating || state?.status === 'pending'}>
            {imageUrl ? (
              <img src={imageUrl} alt={`QR code for ${publicUrl || 'the public link'}`} className="size-full rounded-md object-contain" width="320" height="320" />
            ) : (
              <div className="flex max-w-[260px] flex-col items-center gap-3 text-center">
                <div className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
                  <QrCode className="size-5" />
                </div>
                <p className="text-sm text-muted-foreground">{statusMessage || 'QR code not available.'}</p>
                {(loading || regenerating || state?.status === 'pending') && (
                  <p className="text-xs text-muted-foreground">Please keep this window open.</p>
                )}
              </div>
            )}
          </div>

          {statusMessage && imageUrl && <p className="text-xs text-muted-foreground" role="status">{statusMessage}</p>}
          {!imageUrl && state?.status === 'error' && state?.error && <p className="text-xs text-destructive" role="status">{state.error}</p>}

          <div className="rounded-lg border bg-muted/20 px-3 py-2">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><Link2 className="size-3" /> Link</div>
            <div className="truncate font-mono text-[11px] text-foreground/85" title={publicUrl || ''}>{publicUrl || '—'}</div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={handleDownload} disabled={!state?.imageAvailable || regenerating}>
              <Download className="size-4" /> Download
            </Button>
            <Button type="button" variant="outline" onClick={handleRegenerate} disabled={!canRegenerate} title={cooldownActive ? `Next regeneration available in ${regenWait}` : 'Generate a new QR code design'}>
              <RefreshCw className={cn('size-4', regenerating && 'animate-spin')} />
              {regenerating ? 'Regenerating…' : cooldownActive ? `Regenerate in ${regenWait}` : 'Regenerate'}
            </Button>
          </div>
          {ready && !regenerating && !loading && (
            <p className="text-[11px] text-muted-foreground">
              {cooldownActive ? `You can regenerate this QR code again in ${regenWait}. The limit is once every 24 hours.` : 'You can regenerate this QR code once every 24 hours.'}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
