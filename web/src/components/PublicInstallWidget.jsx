import React from 'react'
import Icon from './Icon.jsx'
import { useUpdateCountdown } from '../updateCountdown.js'

export default function PublicInstallWidget({ count, nextUpdateAt }) {
  const updateLabel = useUpdateCountdown(nextUpdateAt)

  return (
    <aside className="panel install-widget" aria-label="Relay registrations">
      <div className="install-widget-main">
        <span className="install-widget-icon" aria-hidden="true">
          <Icon name="disc" size={16} />
        </span>
        <span className="install-widget-value mono" aria-busy={count === null}>
          {count ?? '…'}
        </span>
        <span className="install-widget-label">total servers where Relay is registered</span>
      </div>
      <div className="install-widget-refresh mono">
        <Icon name="clock" size={13} aria-hidden="true" />
        <span>{updateLabel}</span>
      </div>
    </aside>
  )
}
