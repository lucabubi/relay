import React from 'react'
import { useSpectrum } from '../spectrumStore.js'
import { cn } from '@/lib/utils'

function isActive(state) {
  return state?.playback === 'playing'
}

function isPaused(state) {
  return state?.playback === 'paused'
}

export default function Waveform({ guildId, seed, playing }) {
  const levels = useSpectrum(guildId)
  let sum = 0
  for (let i = 0; i < levels.length; i += 1) sum += levels[i]
  const energy = sum / levels.length
  const active = playing && energy > 0.01
  const paused = playing && !active

  return (
    <div
      className={cn('flex h-10 items-end gap-[3px]', paused && 'opacity-60')}
      aria-hidden="true"
      data-active={active ? 'true' : 'false'}
      data-seed={seed || ''}
    >
      {levels.map((level, index) => {
        const floor = 0.14 + (index % 5) * 0.018
        const value = active ? Math.max(floor, level) : paused ? floor : 0.1 + (index % 4) * 0.025
        return (
          <span
            key={index}
            className={cn(
              'min-w-0 flex-1 rounded-full bg-muted-foreground/25 transition-[height,background-color] duration-75',
              (active || paused) && 'bg-[var(--signal)]/70',
            )}
            style={{ height: `${Math.round(value * 100)}%` }}
          />
        )
      })}
    </div>
  )
}
