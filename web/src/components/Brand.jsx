import React from 'react'
import { AudioWaveform } from 'lucide-react'
import { cn } from '@/lib/utils'

function GitHubMark({ className }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={className} fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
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
