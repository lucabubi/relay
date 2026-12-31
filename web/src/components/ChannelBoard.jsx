import React from 'react'
import { Headphones, Radio, MoveRight, LogOut, Users, Lock, Volume2 } from 'lucide-react'
import { Card, CardHeader, CardTitle, CardDescription, CardAction, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { PendingChip } from './ActionPendingBanner.jsx'

function AvatarDot({ user }) {
  const [failedSrc, setFailedSrc] = React.useState(null)
  const showImage = Boolean(user.avatarUrl) && failedSrc !== user.avatarUrl

  return (
    <span
      className="grid size-6 place-items-center overflow-hidden rounded-full border-2 border-card text-[9px] font-semibold text-black/70"
      title={user.name}
      aria-label={user.name}
      style={{ backgroundColor: user.color || '#8a93a0' }}
    >
      {showImage ? (
        <img src={user.avatarUrl} alt="" className="size-full object-cover" onError={() => setFailedSrc(user.avatarUrl)} />
      ) : (
        user.name.slice(0, 1).toUpperCase()
      )}
    </span>
  )
}

export default function ChannelBoard({
  channels,
  session,
  busy,
  pending = null,
  onJoin,
  onLeave,
  canMove = true,
  canDisconnect = true,
  disabledReason = 'Moving the bot is turned off.',
}) {
  const connected = Boolean(session?.connected)
  const moveEnabled = canMove !== false
  const disconnectEnabled = canDisconnect !== false
  const currentChannel = channels.find((channel) => channel.id === session?.channelId)
  const leavePending = pending?.id === 'leave' ? pending : null
  const locked = busy || Boolean(pending)
  const listenerCount = channels.reduce((sum, channel) => sum + (channel.users?.length || 0), 0)

  return (
    <Card className="min-w-0 overflow-hidden" aria-labelledby="channels-title">
      <CardHeader className="border-b">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle id="channels-title" className="text-base">Voice channels</CardTitle>
              <Badge variant="secondary" className="gap-1 font-mono text-[10px] tabular-nums">
                <Users className="size-3" /> {listenerCount}
              </Badge>
            </div>
            <CardDescription className="mt-1">
              {connected
                ? `Relay is in ${currentChannel?.name || 'a voice channel'}.`
                : 'Choose a voice channel for the bot.'}
            </CardDescription>
          </div>
          {connected && (
            <div className="ml-auto flex shrink-0 flex-col items-end gap-1">
              <div className="flex items-center gap-2">
                {leavePending && <PendingChip pending={leavePending} />}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onLeave}
                  disabled={locked || !disconnectEnabled}
                  aria-label={`Disconnect the bot from ${currentChannel?.name || 'the voice channel'}`}
                >
                  <LogOut className="size-3.5" />
                  Disconnect
                </Button>
              </div>
              {!disconnectEnabled && <span className="text-[11px] text-muted-foreground">Turned off by the owner.</span>}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {!moveEnabled && (
          <p className="border-b bg-muted/30 px-5 py-2.5 text-sm text-muted-foreground" role="note">{disabledReason}</p>
        )}
        {channels.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
              <Headphones className="size-5" />
            </div>
            <p className="text-sm font-medium">No voice channels here yet</p>
            <p className="text-sm text-muted-foreground">Create a voice channel in Discord to get started.</p>
          </div>
        ) : (
          <ScrollArea className="max-h-[420px]">
            <div className="divide-y">
              {channels.map((channel) => {
                const here = channel.id === session?.channelId
                const playingHere = here && session.playback === 'playing'
                const rowPending = pending?.id === `join:${channel.id}` ? pending : null
                const title = here ? `Bot is in ${channel.name}` : moveEnabled ? `Move bot to ${channel.name}` : disabledReason
                return (
                  <button
                    key={channel.id}
                    type="button"
                    className={cn(
                      'group flex w-full items-center gap-3 px-5 py-3 text-left transition-colors outline-none',
                      'hover:bg-accent/50 focus-visible:bg-accent/50 disabled:pointer-events-none',
                      here && 'bg-[var(--signal)]/[0.06]',
                      rowPending?.phase === 'requested' && 'bg-amber-500/[0.08]',
                      rowPending?.phase === 'processing' && 'bg-sky-500/[0.08]',
                    )}
                    onClick={() => onJoin(channel.id)}
                    disabled={locked || here || !moveEnabled}
                    title={title}
                  >
                    <span className={cn(
                      'grid size-9 shrink-0 place-items-center rounded-lg border bg-background text-muted-foreground',
                      here && 'border-[var(--signal)]/30 bg-[var(--signal)]/10 text-[var(--signal)]',
                    )}>
                      {playingHere ? <Volume2 className="size-4" /> : <Headphones className="size-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{channel.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {channel.users.length === 0 ? 'Empty' : `${channel.users.length} listening`}
                      </span>
                    </span>
                    <span className="flex min-w-[72px] items-center justify-end -space-x-1.5">
                      {channel.users.slice(0, 4).map((user) => <AvatarDot key={user.id} user={user} />)}
                      {channel.users.length > 4 && (
                        <span className="grid size-6 place-items-center rounded-full border-2 border-card bg-muted text-[9px] font-medium text-muted-foreground">+{channel.users.length - 4}</span>
                      )}
                    </span>
                    <span className={cn(
                      'ml-2 inline-flex w-24 shrink-0 items-center justify-end gap-1.5 text-xs font-medium',
                      here ? 'text-[var(--signal)]' : moveEnabled ? 'text-muted-foreground group-hover:text-foreground' : 'text-muted-foreground/60',
                    )}>
                      {rowPending ? (
                        <PendingChip pending={rowPending} className="h-5 min-w-8 px-1 text-[10px]" />
                      ) : here ? (
                        <><span className="size-1.5 rounded-full bg-[var(--signal)]" /> Here</>
                      ) : moveEnabled ? (
                        <><MoveRight className="size-3.5" /> Move here</>
                      ) : (
                        <><Lock className="size-3.5" /> Locked</>
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}
