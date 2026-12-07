import React, { useCallback, useEffect, useRef, useState } from 'react'
import { request } from '../api.js'
import Icon from './Icon.jsx'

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
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  const [loading, setLoading] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [state, setState] = useState(null)
  const [imageNonce, setImageNonce] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const pollRef = useRef(null)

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
        // Poll until ready/error.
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
    return () => {
      cancelled = true
      stopPolling()
    }
  }, [open, guildId, slug, fetchState, stopPolling])

  useEffect(() => {
    if (!open) {
      stopPolling()
      setState(null)
      setLoading(false)
      setRegenerating(false)
    }
  }, [open, stopPolling])

  // Keep the 24h regeneration countdown live while the dialog is open.
  useEffect(() => {
    if (!open || typeof state?.nextRegenerateAt !== 'number') return undefined
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [open, state?.nextRegenerateAt])

  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement
    closeRef.current?.focus()
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
      if (event.key !== 'Tab') return
      const nodes = dialogRef.current?.querySelectorAll('button:not([disabled]), a[href]')
      const buttons = nodes ? [...nodes] : []
      if (!buttons.length) return
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [open, onClose])

  const handleDownload = useCallback(async () => {
    if (!guildId || !state?.imageAvailable) return
    try {
      const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/qr/image`, {
        credentials: 'include',
      })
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
      notify?.(error.message || 'Could not download the QR code.')
    }
  }, [guildId, slug, state?.imageAvailable, notify])

  const handleRegenerate = useCallback(async () => {
    if (!guildId || regenerating) return
    setRegenerating(true)
    try {
      const data = await request(`/guilds/${encodeURIComponent(guildId)}/qr/regenerate`, { method: 'POST' })
      setState(data)
      if (data?.imageAvailable) setImageNonce((n) => n + 1)
      notify?.('QR code regenerated.', 'success')
    } catch (error) {
      // Server may return structured error info in message; also refresh state.
      try {
        const fresh = await request(`/guilds/${encodeURIComponent(guildId)}/qr`)
        setState(fresh)
      } catch {
        // ignore
      }
      notify?.(error.message || 'Could not regenerate the QR code.')
    } finally {
      setRegenerating(false)
    }
  }, [guildId, regenerating, notify])

  if (!open) return null

  const ready = Boolean(state?.imageAvailable) && state?.status === 'ready'
  const nextAt = typeof state?.nextRegenerateAt === 'number' ? state.nextRegenerateAt : null
  const waitMs = nextAt ? Math.max(0, nextAt - now) : 0
  const cooldownActive = ready && waitMs > 0
  const canRegenerate = ready && !cooldownActive && !regenerating && !loading
  const regenWait = cooldownActive ? formatWait(waitMs) : null
  const regenNote = ready && !regenerating && !loading
    ? cooldownActive
      ? `You can regenerate this QR code again in ${regenWait}. The limit is once every 24 hours per user.`
      : 'You can regenerate this QR code once every 24 hours per user.'
    : null
  const regenTitle = cooldownActive
    ? `Next regeneration available in ${regenWait}`
    : 'Generate a new QR code design'

  const imageUrl = state?.imageAvailable
    ? `/api/guilds/${encodeURIComponent(guildId)}/qr/image?v=${imageNonce}`
    : null

  const statusMessage = (() => {
    if (loading && !state) return 'Loading QR code…'
    if (regenerating) return 'Generating a new QR code. This can take 10–20 seconds.'
    if (state?.status === 'pending') return 'Generating your QR code. This can take 10–20 seconds.'
    if (state?.status === 'error' && !state?.imageAvailable) {
      return state?.error || 'QR code generation failed. The service may be unavailable or the quota may have been exceeded.'
    }
    if (state?.status === 'unavailable') return 'Create a permanent link to generate a QR code.'
    return null
  })()

  return (
    <div
      className="confirm-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={dialogRef}
        className="confirm qr-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-dialog-title"
        aria-describedby="qr-dialog-body"
      >
        <div className="qr-dialog-head">
          <div>
            <h2 id="qr-dialog-title">QR code</h2>
            <p id="qr-dialog-body" className="qr-dialog-sub">
              Scan to open the permanent public link.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="qr-dialog-close"
            onClick={onClose}
            aria-label="Close"
            title="Close"
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="qr-dialog-body">
          <div className="qr-preview" aria-busy={loading || regenerating || state?.status === 'pending'}>
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={`QR code for ${publicUrl || 'the public link'}`}
                className="qr-image"
                width="320"
                height="320"
              />
            ) : (
              <div className="qr-placeholder">
                <div className="qr-placeholder-icon">
                  <Icon name="qr" size={28} />
                </div>
                <p className="qr-placeholder-text">
                  {statusMessage || 'QR code not available.'}
                </p>
                {(loading || regenerating || state?.status === 'pending') && (
                  <p className="qr-placeholder-note">Please keep this window open.</p>
                )}
              </div>
            )}
          </div>

          {statusMessage && imageUrl && (
            <p className="qr-status-note" role="status">{statusMessage}</p>
          )}
          {!imageUrl && state?.status === 'error' && state?.error && (
            <p className="qr-status-note is-error" role="status">{state.error}</p>
          )}

          <div className="qr-meta">
            <span className="qr-meta-label">Link</span>
            <span className="qr-meta-url mono" title={publicUrl || ''}>{publicUrl || '—'}</span>
          </div>
        </div>

        <div className="qr-dialog-actions">
          <button
            type="button"
            className="button button-quiet"
            onClick={handleDownload}
            disabled={!state?.imageAvailable || regenerating}
          >
            <Icon name="download" size={15} />
            Download
          </button>
          <button
            type="button"
            className="button button-quiet"
            onClick={handleRegenerate}
            disabled={!canRegenerate}
            title={regenTitle}
            aria-describedby={regenNote ? 'qr-regen-note' : undefined}
          >
            <Icon name="refresh" size={15} />
            {regenerating ? 'Regenerating…' : cooldownActive ? `Regenerate in ${regenWait}` : 'Regenerate'}
          </button>
        </div>
        {regenNote && (
          <p id="qr-regen-note" className="qr-regen-note">{regenNote}</p>
        )}
      </div>
    </div>
  )
}
