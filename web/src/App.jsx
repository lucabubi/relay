import React from 'react'
import OwnerApp from './OwnerApp.jsx'
import PublicApp from './PublicApp.jsx'

export default function App() {
  return window.location.pathname.startsWith('/public') ? <PublicApp /> : <OwnerApp />
}
