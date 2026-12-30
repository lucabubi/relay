import React from 'react'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

function SwitchSkeleton() {
  return <Skeleton className="h-6 w-11 shrink-0 rounded-full" />
}

function HeaderSkeleton({ extraAction = false, withSwitch = true }) {
  return (
    <div className="flex flex-wrap items-start gap-4 p-5">
      <Skeleton className="mt-0.5 size-9 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-5 w-12 rounded-full" />
        </div>
        <Skeleton className="h-3.5 w-full max-w-sm" />
      </div>
      {(withSwitch || extraAction) && (
        <div className="ml-auto flex shrink-0 items-center gap-2 self-start">
          {extraAction && <Skeleton className="h-8 w-20 rounded-md" />}
          {withSwitch && <SwitchSkeleton />}
        </div>
      )}
    </div>
  )
}

function ConsolePanelSkeleton() {
  return (
    <Card className="min-w-0 overflow-hidden" aria-hidden="true">
      <HeaderSkeleton />
      <div className="border-t bg-muted/15 px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </div>
          <div className="flex items-center gap-1">
            <Skeleton className="size-8 rounded-md" />
            <Skeleton className="size-8 rounded-md" />
          </div>
        </div>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Skeleton className="h-9 w-full flex-1 rounded-lg" />
          <Skeleton className="h-9 w-24 shrink-0 rounded-md" />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Skeleton className="h-8 w-36 rounded-md" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>
    </Card>
  )
}

function ListingPanelSkeleton() {
  return (
    <Card className="min-w-0 p-0" aria-hidden="true">
      <HeaderSkeleton extraAction />
    </Card>
  )
}

function OwnerSettingsSkeleton() {
  return (
    <Card className="min-w-0 overflow-hidden" aria-hidden="true">
      <HeaderSkeleton withSwitch={false} extraAction />
      <div className="border-t p-5">
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="flex items-start justify-between gap-4" key={index}>
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-full max-w-[210px]" />
              </div>
              <SwitchSkeleton />
            </div>
          ))}
        </div>
        <div className="mt-5 rounded-xl border bg-muted/15 p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3 w-56 max-w-full" />
            </div>
            <SwitchSkeleton />
          </div>
        </div>
      </div>
    </Card>
  )
}

function ChannelBoardSkeleton() {
  return (
    <Card className="min-w-0 overflow-hidden" aria-hidden="true">
      <div className="flex items-start justify-between gap-3 border-b p-5">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-5 w-9 rounded-full" />
          </div>
          <Skeleton className="h-3 w-44" />
        </div>
      </div>
      <div className="divide-y">
        {Array.from({ length: 3 }, (_, index) => (
          <div className="flex items-center gap-3 px-5 py-3" key={index}>
            <Skeleton className="size-9 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-3 w-20" />
            </div>
            <div className="flex -space-x-1.5">
              <Skeleton className="size-6 rounded-full border-2 border-card" />
              <Skeleton className="size-6 rounded-full border-2 border-card" />
            </div>
            <Skeleton className="ml-2 h-3 w-16" />
          </div>
        ))}
      </div>
    </Card>
  )
}

function QueuePanelSkeleton() {
  return (
    <Card className="min-w-0 overflow-hidden" aria-hidden="true">
      <div className="flex items-center justify-between gap-3 border-b p-5">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-3 w-12" />
      </div>
      <div className="space-y-3 p-5">
        <Skeleton className="h-10 w-full rounded-lg" />
        <Skeleton className="h-10 w-full rounded-lg" />
      </div>
    </Card>
  )
}

function BandwidthPanelSkeleton() {
  return (
    <Card className="min-w-0 overflow-hidden" aria-hidden="true">
      <div className="flex items-center justify-between gap-3 border-b p-5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3 w-16" />
      </div>
      <div className="p-5">
        <Skeleton className="h-24 w-full rounded-lg" />
      </div>
    </Card>
  )
}

export function DeckSkeleton() {
  return (
    <section className="sticky bottom-0 z-20 shrink-0 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur" aria-hidden="true">
      <div className="mx-auto max-w-[1600px]">
        <div className="flex items-center gap-3 px-4 py-2 md:px-6">
          <Skeleton className="size-8 shrink-0 rounded-lg" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-48 max-w-full" />
            <Skeleton className="h-1.5 w-full rounded-full" />
          </div>
          <div className="hidden items-center gap-2 sm:flex">
            <Skeleton className="size-8 rounded-md" />
            <Skeleton className="size-8 rounded-md" />
            <Skeleton className="size-8 rounded-md" />
          </div>
        </div>
      </div>
    </section>
  )
}

export function ConsoleSkeleton({ variant = 'owner' }) {
  return (
    <div role="status" aria-label="Loading server controls" className="mx-auto grid w-full max-w-[1600px] grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(340px,0.9fr)]">
      <div className="min-w-0 space-y-4">
        {variant === 'owner' ? (
          <>
            <ConsolePanelSkeleton />
            <ListingPanelSkeleton />
            <OwnerSettingsSkeleton />
          </>
        ) : (
          <ChannelBoardSkeleton />
        )}
      </div>
      <div className="space-y-4">
        <QueuePanelSkeleton />
        {variant === 'owner' && <BandwidthPanelSkeleton />}
      </div>
    </div>
  )
}

export default ConsoleSkeleton
