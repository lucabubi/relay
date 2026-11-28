import React, { useId } from 'react'
import Icon from './Icon.jsx'
import FeatureSwitch from './FeatureSwitch.jsx'

export default function ListingPanel({ listed, consoleOn = true, onToggle }) {
  const id = useId()
  const labelId = `${id}-label`
  const descriptionId = `${id}-description`
  const enabled = Boolean(consoleOn)

  function handleSurfaceClick(event) {
    if (!enabled || event.target.closest('a, [role="switch"]')) return
    onToggle(!listed)
  }

  return (
    <section
      className={`panel listing-panel${listed ? ' is-listed' : ''}${enabled ? '' : ' is-disabled'}`}
      aria-labelledby={labelId}
      onClick={handleSurfaceClick}
    >
      <span className="listing-glyph">
        <Icon name="users" size={17} />
      </span>
      <div className="listing-copy">
        <div className="listing-title-row">
          <span className="listing-title" id={labelId}>Public listing</span>
          <span className="state-chip">{listed ? 'Visible' : 'Hidden'}</span>
        </div>
        <span className="listing-description" id={descriptionId}>
          {!enabled
            ? 'Turn on Public console to list this server on /public.'
            : listed
              ? 'This server appears in the list on /public. The direct link still works.'
              : 'This server is hidden from the list on /public. The direct link still works.'}
        </span>
      </div>
      <div className="listing-actions">
        <FeatureSwitch
          checked={listed}
          onChange={onToggle}
          labelledBy={labelId}
          describedBy={descriptionId}
          disabled={!enabled}
        />
        <a
          className="listing-link"
          href="/public"
          target="_blank"
          rel="noreferrer"
          title="Open the public server list in a new tab"
          aria-label="Open the public server list in a new tab"
        >
          Open list
          <Icon name="external" size={13} />
        </a>
      </div>
    </section>
  )
}
