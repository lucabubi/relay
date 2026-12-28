import React from 'react'
import OwnerApp from './OwnerApp.jsx'
import PublicApp from './PublicApp.jsx'
import { Toaster } from '@/components/ui/sonner.jsx'
import { TooltipProvider } from '@/components/ui/tooltip.jsx'

export default function App() {
  return (
    <TooltipProvider delayDuration={250}>
      {window.location.pathname.startsWith('/public') ? <PublicApp /> : <OwnerApp />}
      <Toaster />
    </TooltipProvider>
  )
}
