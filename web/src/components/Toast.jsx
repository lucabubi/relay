import { useEffect } from 'react'
import { toast as sonnerToast } from 'sonner'

export default function Toast({ toast }) {
  useEffect(() => {
    if (!toast?.message) return
    const show = toast.tone === 'success' ? sonnerToast.success : sonnerToast.error
    show(toast.message)
  }, [toast?.key, toast?.message, toast?.tone])
  return null
}
