import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import FeatureSwitch from './FeatureSwitch.jsx'
import QrDialog from './QrDialog.jsx'

const REVEAL_EXIT_MS = 120
const SLUG_MAX_LENGTH = 40

export default function ConsolePanel({
  on,
  passwordProtected = false,
  publicUrl,
  slug = null,
  slugBase = '',
  guildId = null,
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
  const linkLabelId = `${id}-link-label`
  const urlId = `${id}-url`
  const slugFieldId = `${id}-slug`
  const slugHelpId = `${id}-slug-help`
  const slugErrorId = `${id}-slug-error`
  const showLink = Boolean(on && publicUrl)
  const [linkMounted, setLinkMounted] = useState(showLink)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [slugError, setSlugError] = useState('')
  const [actionsHeight, setActionsHeight] = useState(0)
  const [editorHeight, setEditorHeight] = useState(0)
  const [swapHold, setSwapHold] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const inputRef = useRef(null)
  const actionsRef = useRef(null)
  const editorRef = useRef(null)
  const swapTimerRef = useRef(null)

  // The link's visibility follows the props immediately: never wait for an
  // animation frame, which can be delayed while the tab is in the background.
  // The wrapper stays mounted briefly after closing only to play the exit
  // transition.
  useEffect(() => {
    if (showLink) {
      setLinkMounted(true)
      return undefined
    }
    const timer = setTimeout(() => setLinkMounted(false), REVEAL_EXIT_MS)
    return () => clearTimeout(timer)
  }, [showLink])

  // Both layers stay mounted so the swap can animate in either direction. Their
  // heights drive the shared cell height; measuring them keeps the animation
  // smooth when the help text wraps or an error line appears.
  useLayoutEffect(() => {
    if (!linkMounted) return undefined
    const actions = actionsRef.current
    const editor = editorRef.current
    if (!actions || !editor) return undefined

    const measure = () => {
      setActionsHeight(actions.offsetHeight)
      setEditorHeight(editor.offsetHeight)
    }
    measure()

    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(measure)
      observer.observe(actions)
      observer.observe(editor)
      return () => observer.disconnect()
    }
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [linkMounted])

  useEffect(() => {
    if (!editing) return undefined
    const frame = requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [editing])

  useEffect(() => () => clearTimeout(swapTimerRef.current), [])

  // The inner swap animates its own height, so the reveal wrapper must not run
  // its own height transition at the same time: that double easing is what made
  // the section jump on the first frames. Keep the wrapper's height transition
  // off until the swap settles, then let it animate normally again.
  function holdRevealHeight() {
    setSwapHold(true)
    clearTimeout(swapTimerRef.current)
    swapTimerRef.current = setTimeout(() => setSwapHold(false), 260)
  }

  function handleSurfaceClick(event) {
    if (!(event.target instanceof Element)) return
    // Only the header row is a toggle surface. Clicks inside the link/editor
    // block, or in the panel padding around it, must not switch the console.
    if (!event.target.closest('.console-main')) return
    if (event.target.closest('a, button, input, label, [role="switch"]')) return
    onToggle(!on)
  }

  function startEditing() {
    setDraft(slug || '')
    setSlugError('')
    setEditing(true)
  }

  function cancelEditing() {
    if (saving) return
    holdRevealHeight()
    setEditing(false)
    setDraft('')
    setSlugError('')
  }

  function handleDraftChange(event) {
    setDraft(event.target.value.toLowerCase())
    if (slugError) setSlugError('')
  }

  async function handleSlugSubmit(event) {
    event.preventDefault()
    if (saving) return
    const next = draft.trim().replace(/\s+/g, '-')
    if (!next) {
      setSlugError('Choose a name for the permanent link.')
      return
    }
    setSaving(true)
    setSlugError('')
    try {
      await onSaveSlug(next)
      holdRevealHeight()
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
  const qrTitle = qrAvailable
    ? 'Show QR code'
    : 'Create a permanent link to enable the QR code'

  return (
    <section
      className={`panel console-panel${on ? ' is-on' : ''}`}
      aria-labelledby={titleId}
      onClick={handleSurfaceClick}
    >
      <div className="console-main">
        <span className="console-glyph">
          <Icon name="headphones" size={17} />
        </span>
        <div className="console-copy">
          <div className="console-title-row">
            <span className="console-title" id={titleId}>Public console</span>
            <span className="state-chip">{on ? 'On' : 'Off'}</span>
            {passwordProtected && (
              <span className="access-lock-badge" title="Password protected">
                <Icon name="lock" size={13} />
                <span className="sr-only">Password protected</span>
              </span>
            )}
          </div>
          <span className="console-description" id={descriptionId}>
            {on
              ? 'Visitors with the link can see the channel, track and queue.'
              : 'The public link is paused. Turn it on to share the console.'}
          </span>
        </div>
        <div className="console-actions">
          <FeatureSwitch
            checked={on}
            onChange={onToggle}
            labelledBy={titleId}
            describedBy={descriptionId}
          />
        </div>
      </div>

      {linkMounted && (
        <div
          className={`console-reveal${showLink ? ' is-visible' : ''}${editing || swapHold ? ' is-swapping' : ''}`}
          aria-hidden={!showLink}
          inert={!showLink}
        >
          <div className="console-link">
            <div className="console-link-content">
              <div className="access-link-head">
                <span id={linkLabelId} className="link-label">
                  {slug ? 'Permanent link' : 'Public link'}
                </span>
                <span>
                  {slug
                    ? 'A fixed address that keeps working after a restart.'
                    : 'Share this link with anyone on the server.'}
                </span>
              </div>
              <div className="link-field">
                <div className="link-input-wrap">
                  <button
                    id={urlId}
                    type="button"
                    className="link-field-input"
                    onClick={onCopy}
                    aria-label="Copy public link"
                    title="Copy public link"
                  >
                    {publicUrl}
                  </button>
                  <button
                    type="button"
                    className={`link-open link-qr${qrAvailable ? '' : ' is-disabled'}`}
                    onClick={() => qrAvailable && setQrOpen(true)}
                    aria-label={qrAvailable ? 'Show QR code' : 'QR code available after creating a permanent link'}
                    title={qrTitle}
                    aria-disabled={!qrAvailable}
                    disabled={!qrAvailable}
                  >
                    <Icon name="qr" size={15} />
                  </button>
                  <a
                    className="link-open"
                    href={publicUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open the public console in a new tab"
                    title="Open in a new tab"
                  >
                    <Icon name="external" size={15} />
                  </a>
                </div>
              </div>

              <div
                className={`slug-swap${editing ? ' is-editing' : ''}`}
                style={actionsHeight && editorHeight
                  ? { height: editing ? editorHeight : actionsHeight }
                  : undefined}
              >
                <div
                  className="slug-swap-layer slug-swap-actions"
                  ref={actionsRef}
                  aria-hidden={editing}
                  inert={editing}
                >
                  <div className="link-actions">
                    {slug ? (
                      <>
                        <button type="button" className="button button-quiet" onClick={startEditing}>
                          <Icon name="link" size={14} />
                          Change name
                        </button>
                        <button
                          type="button"
                          className="button-text button-text-danger"
                          onClick={onRemoveSlug}
                        >
                          Remove permanent link
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="button button-quiet" onClick={startEditing}>
                          <Icon name="link" size={14} />
                          Customize link
                        </button>
                        <button type="button" className="button-text" onClick={onRegenerate}>
                          Regenerate link
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div
                  className="slug-swap-layer slug-swap-editor"
                  ref={editorRef}
                  aria-hidden={!editing}
                  inert={!editing}
                >
                  <form className="slug-editor" onSubmit={handleSlugSubmit}>
                    <label className="slug-editor-label" htmlFor={slugFieldId}>
                      Custom name
                    </label>
                    <div
                      className={`slug-editor-field${slugError ? ' is-invalid' : ''}`}
                      onMouseDown={(event) => {
                        if (event.target === inputRef.current) return
                        event.preventDefault()
                        inputRef.current?.focus()
                      }}
                    >
                      <span className="slug-editor-prefix mono" aria-hidden="true">
                        {slugBase}
                      </span>
                      <span className="slug-editor-divider" aria-hidden="true" />
                      <input
                        id={slugFieldId}
                        ref={inputRef}
                        className="slug-editor-input"
                        type="text"
                        value={draft}
                        onChange={handleDraftChange}
                        placeholder="midnight-lounge"
                        maxLength={SLUG_MAX_LENGTH}
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        aria-invalid={slugError ? 'true' : undefined}
                        aria-describedby={slugError ? slugErrorId : slugHelpId}
                      />
                    </div>
                    {slugError ? (
                      <p className="field-error" id={slugErrorId} role="alert">{slugError}</p>
                    ) : (
                      <p className="field-help" id={slugHelpId}>
                        3–40 lowercase letters, numbers or single dashes.{' '}
                        <span className="slug-opens-at">
                          Opens at{' '}
                          <span className="slug-editor-url mono">{slugBase}{draftPreview}</span>
                        </span>
                      </p>
                    )}
                    <div className="slug-editor-actions">
                      <button type="submit" className="button button-primary" disabled={saving}>
                        {saving ? 'Saving…' : slug ? 'Update link' : 'Save permanent link'}
                      </button>
                      <button
                        type="button"
                        className="button button-quiet"
                        onClick={cancelEditing}
                        disabled={saving}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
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
    </section>
  )
}
