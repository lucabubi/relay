import React from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

export default function ConfirmDialog({ confirm, onCancel, onConfirm }) {
  const open = Boolean(confirm)
  const danger = confirm?.tone === 'danger'
  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) onCancel?.() }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirm?.title || 'Confirm'}</AlertDialogTitle>
          {confirm?.body ? <AlertDialogDescription>{confirm.body}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>{confirm?.cancelLabel || 'Cancel'}</AlertDialogCancel>
          <AlertDialogAction
            variant={danger ? 'destructive' : 'default'}
            onClick={(e) => { e.preventDefault(); onConfirm?.() }}
          >
            {confirm?.confirmLabel || 'Continue'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
