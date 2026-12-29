import React from 'react'
import { LogOut } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { ScrollArea } from '@/components/ui/scroll-area'
import Brand from './Brand.jsx'

function initials(name) {
  return (name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?'
}

export default function ServerRail({ guilds, selectedId, onSelect, user, onLogout }) {
  const avatarUrl = user?.avatarUrl || (user?.avatar && user?.id
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`
    : null)

  return (
    <TooltipProvider delayDuration={200}>
      <aside className="flex shrink-0 items-center gap-3 border-b bg-sidebar/80 px-3 py-2 backdrop-blur-sm md:h-full md:w-[76px] md:flex-col md:border-r md:border-b-0 md:px-3 md:py-4">
        <div className="flex h-10 items-center justify-center md:mb-1">
          <Brand compact />
        </div>
        <div className="hidden h-px w-8 bg-border md:mb-2 md:block" />
        <div className="hidden w-px h-8 bg-border md:hidden" />
        <ScrollArea className="min-h-0 min-w-0 flex-1 md:w-full">
          <div className="flex items-center gap-2 md:flex-col md:pb-2">
            {guilds.map((guild) => {
              const active = guild.id === selectedId
              const live = guild.session?.playback === 'playing'
              return (
                <Tooltip key={guild.id}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => onSelect(guild.id)}
                      aria-label={guild.name}
                      aria-pressed={active}
                      className={cn(
                        'group relative grid size-11 shrink-0 place-items-center rounded-2xl border bg-card text-muted-foreground transition-all duration-150 hover:rounded-xl hover:border-[var(--signal)]/40 hover:text-foreground active:scale-[0.97]',
                        active && 'rounded-xl border-[var(--signal)]/60 bg-[var(--signal)]/10 text-foreground shadow-[0_0_0_1px_color-mix(in_oklab,var(--signal)_20%,transparent)]',
                        !guild.botPresent && 'opacity-60',
                      )}
                    >
                      {active && <span className="absolute -bottom-2 left-1/2 h-1 w-5 -translate-x-1/2 rounded-full bg-[var(--signal)] md:-left-3 md:top-1/2 md:bottom-auto md:h-5 md:w-1 md:translate-x-0 md:-translate-y-1/2" />}
                      {guild.iconUrl ? (
                        <img src={guild.iconUrl} alt="" className="size-9 rounded-xl object-cover" />
                      ) : (
                        <span className="text-[11px] font-semibold tracking-wide">{initials(guild.name)}</span>
                      )}
                      {live && <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-sidebar bg-[var(--signal)]" />}
                      {!guild.botPresent && <span className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-sidebar bg-muted-foreground/40" />}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right" sideOffset={10} className="hidden md:block">
                    <div className="font-medium">{guild.name}</div>
                    <div className="text-background/70">{guild.botPresent ? (live ? 'Playing now' : 'Relay connected') : 'Bot not invited'}</div>
                  </TooltipContent>
                </Tooltip>
              )
            })}
          </div>
        </ScrollArea>
        <div className="flex items-center gap-2 md:mt-3 md:flex-col md:pt-3">
          <div className="hidden h-px w-8 bg-border md:block" />
          <div className="h-8 w-px bg-border md:hidden" />
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onLogout}
                className="group relative grid size-10 place-items-center overflow-hidden rounded-full border bg-card text-muted-foreground transition-colors hover:border-border hover:text-foreground"
                aria-label="Sign out"
                title="Sign out"
              >
                <Avatar className="size-10 rounded-full">
                  {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
                  <AvatarFallback className="rounded-full bg-muted text-[11px]">{(user?.username || 'you').slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="absolute inset-0 grid place-items-center bg-background/80 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <LogOut className="size-4" />
                </span>
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={10}>
              <div className="font-medium">{user?.username || 'Signed in'}</div>
              <div className="text-background/70">Sign out</div>
            </TooltipContent>
          </Tooltip>
        </div>
      </aside>
    </TooltipProvider>
  )
}
