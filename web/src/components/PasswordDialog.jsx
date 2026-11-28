import React, { useEffect, useId, useRef, useState } from 'react'
import Icon from './Icon.jsx'

export default function PasswordDialog({
  open,
  title,
  description,
  submitLabel,
  help = 'Use at least 4 characters.',
  autoComplete = 'current-password',
  error = '',
  busy = false,
  onSubmit,
  onCancel,
}) {
  const id = useId()
  const inputId = `${id}-password`
  const descriptionId = `${id}-description`
  const helpId = `${id}-help`
  const errorId = `${id}-error`
  const dialogRef = useRef(null)
  const inputRef = useRef(null)
  const [value, setValue] = useState('')
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  useEffect(() => {
    setValue('')
    setVisible(false)
    if (open) inputRef.current?.focus()
  }, [open, title])

  if (!open) return null

  const describedBy = [descriptionId, helpId, error ? errorId : null].filter(Boolean).join(' ')

  function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    const password = value.trim()
    if (!password) {
      onSubmit('')
      return
    }
    onSubmit(password)
  }

  return (
    <dialog
      ref={dialogRef}
      className="password-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onCancel()
      }}
    >
      <div className="password-dialog-inner">
        <span className="password-dialog-glyph">
          <Icon name="lock" size={20} />
        </span>
        <h2 id={`${id}-title`}>{title}</h2>
        <p id={descriptionId} className="password-dialog-copy">{description}</p>

        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor={inputId}>Password</label>
          <div className="password-input-wrap">
            <input
              ref={inputRef}
              id={inputId}
              name="password"
              type={visible ? 'text' : 'password'}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              autoComplete={autoComplete}
              spellCheck={false}
              minLength={4}
              maxLength={128}
              required
              aria-invalid={Boolean(error)}
              aria-describedby={describedBy}
              disabled={busy}
            />
            <button
              type="button"
              className="button button-text password-toggle"
              aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => setVisible((current) => !current)}
              disabled={busy}
            >
              {visible ? 'Hide' : 'Show'}
            </button>
          </div>
          <p id={helpId} className="field-help">{help}</p>
          {error && (
            <p id={errorId} className="field-error" role="alert">{error}</p>
          )}

          <div className="password-dialog-actions">
            <button type="button" className="button button-quiet" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="button button-primary" disabled={busy}>
              {busy ? 'Checking…' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  )
}
