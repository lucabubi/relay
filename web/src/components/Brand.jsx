import React from 'react'

// The landing page's upper-left mark: three stacked bars, with its word beside it.
export default function Brand({ compact = false }) {
  return (
    <span className={`brand-logo ${compact ? 'is-compact' : ''}`}>
      <svg
        className="brand-logo-mark"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="2" y="2.5" width="20" height="5.5" rx="2.75" />
        <rect x="2" y="9.25" width="14" height="5.5" rx="2.75" />
        <rect x="2" y="16" width="8" height="5.5" rx="2.75" />
      </svg>
      <span className="brand-logo-word">Relay</span>
    </span>
  )
}
