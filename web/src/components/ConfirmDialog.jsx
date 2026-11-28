import React, { useEffect, useRef } from 'react'

export default function ConfirmDialog({ confirm, onCancel, onConfirm }) {
  const dialogRef = useRef(null)
  const cancelRef = useRef(null)
  const open = Boolean(confirm)

  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement
    // Start on the safe action, then keep Tab inside the dialog.
    cancelRef.current?.focus()
    const onKey = (event) => {
      if (event.key === 'Escape') {
        onCancel()
        return
      }
      if (event.key !== 'Tab') return
      const buttons = [...(dialogRef.current?.querySelectorAll('button') || [])]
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
  }, [open, onCancel])

  if (!confirm) return null

  return (
    <div
      className="confirm-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onCancel()}
    >
      <div
        ref={dialogRef}
        className="confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
      >
        <h2 id="confirm-title">{confirm.title}</h2>
        <p id="confirm-body">{confirm.body}</p>
        <div className="confirm-actions">
          <button ref={cancelRef} type="button" className="button button-quiet" onClick={onCancel}>
            {confirm.cancelLabel || 'Cancel'}
          </button>
          <button
            type="button"
            className={`button ${confirm.tone === 'danger' ? 'button-danger' : 'button-primary'}`}
            onClick={onConfirm}
          >
            {confirm.confirmLabel || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  )
}
