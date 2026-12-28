import * as React from 'react'
import { cn } from '@/lib/utils'

function Card({ className, ...props }) {
  return <div data-slot="card" className={cn('bg-card text-card-foreground flex flex-col gap-0 rounded-xl border shadow-sm', className)} {...props} />
}
function CardHeader({ className, ...props }) {
  return <div data-slot="card-header" className={cn('flex flex-row flex-wrap items-start justify-between gap-3 px-5 py-4', className)} {...props} />
}
function CardTitle({ className, ...props }) {
  return <div data-slot="card-title" className={cn('leading-none font-semibold tracking-tight', className)} {...props} />
}
function CardDescription({ className, ...props }) {
  return <div data-slot="card-description" className={cn('text-muted-foreground text-sm', className)} {...props} />
}
function CardAction({ className, ...props }) {
  return <div data-slot="card-action" className={cn('ml-auto flex shrink-0 items-center gap-2 self-start', className)} {...props} />
}
function CardContent({ className, ...props }) {
  return <div data-slot="card-content" className={cn('px-5 pb-5', className)} {...props} />
}
function CardFooter({ className, ...props }) {
  return <div data-slot="card-footer" className={cn('flex items-center px-5 pb-5', className)} {...props} />
}

export { Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent }
