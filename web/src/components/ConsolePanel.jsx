import React, { useEffect, useId, useRef, useState } from 'react'
import { Radio, Link2, Copy, ExternalLink, QrCode, Pencil, Trash2, Check, X } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import FeatureSwitch from './FeatureSwitch.jsx'
import QrDialog from './QrDialog.jsx'

const SLUG_MAX_LENGTH = 40

export default function ConsolePanel({
  on,
  passwordProtected = false,
  publicUrl,
  slug = null,
  slugBase = '',
  guildId = null,
  pending = null,
  disabled = false,
  onToggle,
  onCopy,
  onRegenerate,
  onSaveSlug,
  onRemoveSlug,
  notify,
}) {
  const id = useId()
  const titleId = `${id}-title`
  const descriptionId = `${id}-description`
  const showLink = Boolean(on && publicUrl)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [slugError, setSlugError] = useState('')
  const [qrOpen, setQrOpen] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!editing) return undefined
    const frame = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [editing])

  function startEditing() { setDraft(slug || ''); setSlugError(''); setEditing(true) }
  function cancelEditing() { if (saving) return; setEditing(false); setDraft(''); setSlugError('') }
  function handleDraftChange(event) { setDraft(event.target.value.toLowerCase()); if (slugError) setSlugError('') }

  async function handleSlugSubmit(event) {
    event.preventDefault()
    if (saving) return
    const next = draft.trim().replace(/\s+/g, '-')
    if (!next) { setSlugError('Choose a name for the permanent link.'); return }
    setSaving(true)
    setSlugError('')
    try {
      await onSaveSlug(next)
      setEditing(false)
      setDraft('')
    } catch (error) {
      setSlugError(error?.message || 'Could not save this link.')
    } finally {
      setSaving(false)
    }
  }

  const draftPreview = draft.trim().replace(/\s+/g, '-') || 'your-name'
  const qrAvailable = Boolean(slug)
  const displayUrl = (() => {
    if (!publicUrl) return ''
    try {
      const parsed = new URL(publicUrl, window.location.origin)
      return `${parsed.pathname}${parsed.search}${parsed.hash}` || publicUrl
    } catch {
      return publicUrl
    }
  })()

  return (
    <Card className="min-w-0 overflow-hidden" aria-labelledby={titleId}>
      <div className="flex flex-wrap items-start gap-4 p-5">
        <div className={cn('mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border bg-muted/40 text-muted-foreground', on && 'border-[var(--signal)]/25 bg-[var(--signal)]/10 text-[var(--signal)]')}>
          <Radio className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold" id={titleId}>Public console</span>
            <Badge variant={on ? 'live' : 'secondary'}>{on ? 'On' : 'Off'}</Badge>
            {passwordProtected && <Badge variant="outline" className="gap-1"><span className="size-1.5 rounded-full bg-amber-500" />Password</Badge>}
          </div>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground" id={descriptionId}>
            {on
              ? 'Visitors with the link can see the channel, track and queue.'
              : 'The public link is paused. Turn it on to share the console.'}
          </p>
        </div>
        <div className="ml-auto shrink-0 self-start">
          <FeatureSwitch checked={on} onChange={onToggle} labelledBy={titleId} describedBy={descriptionId} pending={pending} disabled={disabled || Boolean(pending)} />
        </div>
      </div>

      {showLink && (
        <div className="border-t bg-muted/15 px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium">{slug ? 'Permanent link' : 'Public link'}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {slug ? 'A fixed address that keeps working after a restart.' : 'Share this link with anyone on the server.'}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => qrAvailable && setQrOpen(true)} disabled={!qrAvailable} aria-label={qrAvailable ? 'Show QR code' : 'Create a permanent link to enable the QR code'} title={qrAvailable ? 'Show QR code' : 'Create a permanent link to enable the QR code'}>
                <QrCode className="size-4" />
              </Button>
              <Button asChild variant="ghost" size="icon-sm">
                <a href={publicUrl} target="_blank" rel="noreferrer" aria-label="Open the public console in a new tab" title="Open in a new tab">
                  <ExternalLink className="size-4" />
                </a>
              </Button>
            </div>
          </div>

          <div className="mt-3 flex min-w-0 flex-col gap-2 sm:flex-row">
            <button
              type="button"
              className="flex w-full min-w-0 flex-1 items-center gap-2 overflow-hidden rounded-lg border bg-background px-3 py-2 text-left font-mono text-[12px] text-foreground/90 transition-colors hover:bg-accent"
              onClick={onCopy}
              aria-label="Copy public link"
              title={publicUrl || 'Copy public link'}
            >
              <Link2 className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{displayUrl}</span>
            </button>
            <Button type="button" variant="outline" onClick={onCopy} className="shrink-0">
              <Copy className="size-4" />
              Copy
            </Button>
          </div>

          <div className="mt-3">
            {!editing ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={startEditing} disabled={disabled}>
                  <Pencil className="size-3.5" />
                  {slug ? 'Change name' : 'Customize link'}
                </Button>
                {slug ? (
                  <Button type="button" variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={onRemoveSlug} disabled={disabled}>
                    <Trash2 className="size-3.5" />
                    Remove permanent link
                  </Button>
                ) : (
                  <Button type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={onRegenerate} disabled={disabled}>
                    Regenerate link
                  </Button>
                )}
              </div>
            ) : (
              <form className="grid min-w-0 gap-3 rounded-xl border bg-background p-4" onSubmit={handleSlugSubmit}>
                <label className="text-sm font-medium" htmlFor={`${id}-slug`}>Custom name</label>
                <div className={cn('flex min-w-0 overflow-hidden rounded-lg border bg-muted/20 focus-within:ring-[3px] focus-within:ring-ring/40 max-sm:flex-col sm:items-center', slugError && 'border-destructive ring-destructive/20')}>
                  <span className="min-w-0 border-b px-3 py-2 font-mono text-[11px] leading-5 text-muted-foreground max-sm:block max-sm:w-full max-sm:truncate sm:shrink-0 sm:border-b-0 sm:border-r" title={slugBase}>{slugBase}</span>
                  <input
                    id={`${id}-slug`}
                    ref={inputRef}
                    className="h-9 min-w-0 w-full bg-transparent px-3 font-mono text-sm outline-none placeholder:text-muted-foreground/60 sm:w-auto sm:flex-1"
                    type="text"
                    value={draft}
                    onChange={handleDraftChange}
                    placeholder="midnight-lounge"
                    maxLength={SLUG_MAX_LENGTH}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={slugError ? 'true' : undefined}
                  />
                </div>
                {slugError ? (
                  <p className="text-xs text-destructive" role="alert">{slugError}</p>
                ) : (
                  <p className="min-w-0 text-xs text-muted-foreground">
                    3-40 lowercase letters, numbers or single dashes. Opens at <span className="font-mono text-foreground/80 break-all">{slugBase}{draftPreview}</span>
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="sm" className="bg-[var(--signal)] text-[var(--signal-foreground)] hover:bg-[var(--signal)]/90" disabled={saving}>
                    <Check className="size-3.5" />
                    {saving ? 'Saving…' : slug ? 'Update link' : 'Save permanent link'}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={cancelEditing} disabled={saving}>
                    <X className="size-3.5" />
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <QrDialog
        open={qrOpen}
        guildId={guildId}
        slug={slug}
        publicUrl={publicUrl}
        onClose={() => setQrOpen(false)}
        notify={notify}
      />
    </Card>
  )
}
