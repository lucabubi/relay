import * as React from 'react'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import { cn } from '@/lib/utils'
import { PendingChip } from './ActionPendingBanner.jsx'

// Compatible with existing FeatureSwitch API (onChange) and shadcn (onCheckedChange)
function FeatureSwitch({ checked, onChange, onCheckedChange, labelledBy, describedBy, disabled, pending, className }) {
  const handle = onCheckedChange || onChange

  if (pending) {
    return <PendingChip pending={pending} className={className} />
  }

  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      checked={checked}
      onCheckedChange={handle}
      disabled={disabled}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={cn(
        'peer inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-transparent shadow-xs transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
        'data-[state=checked]:bg-[var(--signal)] data-[state=unchecked]:bg-input dark:data-[state=unchecked]:bg-input/80',
        className,
      )}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none block size-5 rounded-full bg-background shadow-sm ring-0 transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0.5',
          'dark:data-[state=unchecked]:bg-foreground dark:data-[state=checked]:bg-[var(--signal-foreground)]',
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { FeatureSwitch }
export default FeatureSwitch
