import React from 'react'
import { AudioWaveform } from 'lucide-react'
import { cn } from '@/lib/utils'

function GitHubMark({ className }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12 2C6.477 2 2 6.59 2 12.253c0 4.515 2.865 8.342 6.839 9.693.5.095.682-.221.682-.492 0-.242-.009-.885-.014-1.737-2.782.62-3.369-1.37-3.369-1.37-.455-1.185-1.11-1.5-1.11-1.5-.908-.637.069-.624.069-.624 1.004.072 1.532 1.056 1.532 1.056.892 1.566 2.341 1.114 2.91.852.091-.662.35-1.114.636-1.37-2.22-.259-4.555-1.139-4.555-5.07 0-1.12.389-2.035 1.03-2.753-.104-.26-.447-1.303.098-2.716 0 0 .84-.276 2.75 1.052A9.35 9.35 0 0 1 12 7.96c.85.004 1.705.118 2.504.346 1.909-1.328 2.748-1.052 2.748-1.052.546 1.413.203 2.456.1 2.716.64.718 1.028 1.633 1.028 2.753 0 3.941-2.339 4.809-4.566 5.062.359.318.679.944.679 1.902 0 1.373-.012 2.48-.012 2.818 0 .273.18.59.688.49C19.138 20.592 22 16.766 22 12.253 22 6.59 17.523 2 12 2Z" />
    </svg>
  )
}

export default function Brand({ compact = false, className }) {
  return (
    <div
      className={cn('inline-flex items-center gap-2.5 text-foreground', compact && 'gap-0', className)}
      aria-label="Relay"
    >
      <span className="relative grid size-9 place-items-center rounded-xl bg-[var(--signal)]/12 text-[var(--signal)] ring-1 ring-[var(--signal)]/25">
        <AudioWaveform className="size-5" strokeWidth={2.1} />
      </span>
      {!compact && (
        <span className="text-[15px] font-semibold tracking-tight">
          Relay
        </span>
      )}
    </div>
  )
}

export function GitHubLink({ className }) {
  return (
    <a
      href="https://github.com/lucabubi/relay"
      target="_blank"
      rel="noreferrer"
      className={cn(
        'inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
      aria-label="Relay on GitHub"
      title="Relay on GitHub"
    >
      <GitHubMark className="size-[18px]" />
    </a>
  )
}
