import React from 'react'
import { Disc3 } from 'lucide-react'
import { Card } from '@/components/ui/card'

export default function PublicInstallWidget({ count }) {
  const label = count === 1 ? 'server running Relay' : 'servers running Relay'

  return (
    <Card className="flex items-center gap-3 p-5" aria-label="Relay registrations">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--signal)]/10 text-[var(--signal)] ring-1 ring-[var(--signal)]/20">
        <Disc3 className="size-5" />
      </div>
      <div>
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-2xl font-medium tabular-nums tracking-tight text-foreground" aria-busy={count === null}>
            {count ?? '-'}
          </span>
          <span className="text-sm text-muted-foreground">{label}</span>
        </div>
        <p className="text-xs text-muted-foreground">Total Discord servers where Relay is registered.</p>
      </div>
    </Card>
  )
}
