import React from 'react'
import { Clock, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export function PendingChip({ pending, className }) {
  if (!pending) return null
  const requested = pending.phase === 'requested'
  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={requested ? `Applying in ${pending.secondsLeft} seconds` : 'Applying change'}
      title={requested ? `Applying in ${pending.secondsLeft} seconds…` : 'Applying change…'}
      className={cn(
        'inline-flex h-6 min-w-11 shrink-0 items-center justify-center rounded-full border border-transparent px-1.5 font-mono text-[11px] font-semibold tabular-nums shadow-xs transition-colors',
        requested ? 'bg-amber-500 text-amber-950' : 'bg-sky-500 text-white',
        className,
      )}
    >
      {requested ? pending.secondsLeft : <Loader2 className="size-3.5 animate-spin" />}
    </span>
  )
}

export default function ActionPendingBanner({ pending, className }) {
  if (!pending) return null
  const requested = pending.phase === 'requested'

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-medium',
        requested
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
          : 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300',
        className,
      )}
    >
      {requested ? <Clock className="size-3.5 shrink-0" /> : <Loader2 className="size-3.5 shrink-0 animate-spin" />}
      <span className="min-w-0 flex-1">{pending.label || 'Applying requested change'}</span>
      <span className="shrink-0 font-mono tabular-nums">
        {requested ? `${pending.secondsLeft}s` : 'Processing…'}
      </span>
    </div>
  )
}
