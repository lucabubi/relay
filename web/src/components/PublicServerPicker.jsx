import React, { useMemo, useState } from 'react'
import { Search, Headphones, X, Lock, Radio } from 'lucide-react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'

function initials(name) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

export default function PublicServerPicker({ servers, loading, onSelect }) {
  const [query, setQuery] = useState('')
  const term = query.trim().toLocaleLowerCase()

  const visibleServers = useMemo(() => {
    if (!term) return servers
    return servers.filter((server) => server.name.toLocaleLowerCase().includes(term))
  }, [servers, term])

  const onlineCount = useMemo(() => servers.reduce((count, server) => count + (server.connected ? 1 : 0), 0), [servers])
  const hasServers = servers.length > 0
  const noun = (count, singular, plural) => (count <= 1 ? singular : plural)

  return (
    <Card className="min-w-0 overflow-hidden" aria-labelledby="picker-title">
      <CardHeader className="border-b">
        <div className="min-w-0">
          <CardTitle id="picker-title" className="text-base">Choose a server</CardTitle>
          <CardDescription className="mt-1">Open a public console for a server that shares controls.</CardDescription>
        </div>
        {hasServers && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-background/60 px-2.5 py-1">
              <span className="size-1.5 rounded-full bg-[var(--signal)]" aria-hidden="true" />
              <span className="font-mono tabular-nums text-foreground/85">{onlineCount}</span>
              <span>{noun(onlineCount, 'bot', 'bots')} online</span>
            </span>
            <span className="font-mono tabular-nums">{servers.length} listed</span>
          </div>
        )}
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
            <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground"><Headphones className="size-5" /></div>
            <p className="text-sm text-muted-foreground">Finding public consoles…</p>
          </div>
        ) : !hasServers ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
            <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground"><Headphones className="size-5" /></div>
            <p className="text-sm font-medium">No public consoles are available</p>
            <p className="text-sm text-muted-foreground">Ask a server admin to enable public listing.</p>
          </div>
        ) : (
          <>
            <div className="border-b p-4">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <label className="sr-only" htmlFor="public-server-search">Search servers by name</label>
                <Input
                  id="public-server-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search by server name"
                  autoComplete="off"
                  className="pr-9 pl-9"
                />
                {query && (
                  <button type="button" className="absolute top-1/2 right-2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setQuery('')} aria-label="Clear search">
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              <p className="mt-2 text-xs text-muted-foreground" role="status">
                {term ? `${visibleServers.length} ${visibleServers.length === 1 ? 'match' : 'matches'}` : `${servers.length} ${noun(servers.length, 'server', 'servers')} listed`}
              </p>
            </div>

            {visibleServers.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground"><Search className="size-5" /></div>
                <p className="text-sm text-muted-foreground">No servers match “{query.trim()}”.</p>
                <Button type="button" variant="ghost" size="sm" onClick={() => setQuery('')}>Clear search</Button>
              </div>
            ) : (
              <ScrollArea className="max-h-[520px]">
                <div className="divide-y">
                  {visibleServers.map((server) => (
                    <button
                      key={server.id}
                      type="button"
                      className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none"
                      onClick={() => onSelect(server)}
                    >
                      <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted/40 text-muted-foreground">
                        {server.iconUrl ? (
                          <img src={server.iconUrl} alt="" width="40" height="40" className="size-10 object-cover" />
                        ) : (
                          <span className="font-mono text-[11px] font-medium">{initials(server.name)}</span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{server.name}</span>
                          {server.passwordProtected && <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Password protected" />}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{server.playback || 'stopped'}</span>
                      </span>
                      <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium', server.connected ? 'bg-[var(--signal)]/10 text-[var(--signal)]' : 'bg-muted text-muted-foreground')}>
                        <span className={cn('size-1.5 rounded-full', server.connected ? 'bg-[var(--signal)]' : 'bg-muted-foreground/40')} aria-hidden="true" />
                        {server.connected ? 'Connected' : 'Offline'}
                      </span>
                    </button>
                  ))}
                </div>
              </ScrollArea>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
