import React, { useId } from 'react'
import { Globe, Eye, EyeOff, ExternalLink } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import FeatureSwitch from './FeatureSwitch.jsx'

export default function ListingPanel({ listed, consoleOn = true, pending = null, disabled = false, onToggle }) {
  const id = useId()
  const labelId = `${id}-label`
  const descriptionId = `${id}-description`
  const enabled = Boolean(consoleOn)

  return (
    <Card
      className={cn('min-w-0 p-5 transition-colors', !enabled && 'opacity-80')}
      aria-labelledby={labelId}
    >
      <div className="flex flex-wrap items-start gap-4">
        <div className={cn('mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border bg-muted/40 text-muted-foreground', listed && enabled && 'border-[var(--signal)]/25 bg-[var(--signal)]/10 text-[var(--signal)]')}>
          <Globe className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold" id={labelId}>Public listing</span>
            <Badge variant={listed && enabled ? 'live' : 'secondary'}>{listed ? 'Visible' : 'Hidden'}</Badge>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground" id={descriptionId}>
            {!enabled
              ? 'Turn on Public console to list this server on /public.'
              : listed
                ? 'This server appears in the list on /public. The direct link still works.'
                : 'This server is hidden from the list on /public. The direct link still works.'}
          </p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2 self-start">
          <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
            <a href="/public" target="_blank" rel="noreferrer" title="Open the public server list in a new tab">
              <span className="hidden sm:inline">Open list</span>
              <ExternalLink className="size-3.5" />
            </a>
          </Button>
          <FeatureSwitch
            checked={listed}
            onChange={onToggle}
            labelledBy={labelId}
            describedBy={descriptionId}
            disabled={!enabled || disabled || Boolean(pending)}
            pending={pending}
          />
        </div>
      </div>
    </Card>
  )
}
