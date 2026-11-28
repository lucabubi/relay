import React, { useMemo, useState } from 'react'
import Icon from './Icon.jsx'

function initials(name) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

export default function PublicServerPicker({ servers, loading, onSelect }) {
  const [query, setQuery] = useState('')
  const term = query.trim().toLocaleLowerCase()

  const visibleServers = useMemo(() => {
    if (!term) return servers
    return servers.filter((server) => server.name.toLocaleLowerCase().includes(term))
  }, [servers, term])

  const onlineCount = useMemo(
    () => servers.reduce((count, server) => count + (server.connected ? 1 : 0), 0),
    [servers],
  )

  const clearSearch = () => setQuery('')
  const hasServers = servers.length > 0
  const noun = (count, singular, plural) => (count <= 1 ? singular : plural)

  return (
    <section className="panel public-picker" aria-labelledby="picker-title">
      <header className="panel-head">
        <div>
          <h2 id="picker-title">Choose a server</h2>
          <p>Open a public console for a server that shares controls.</p>
        </div>
        {hasServers && (
          <div className="online-widget">
            <span className="online-widget-dot" aria-hidden="true" />
            <span className="online-widget-number mono">{onlineCount}</span>
            <span className="online-widget-label">{noun(onlineCount, 'bot', 'bots')} online</span>
            <span className="online-widget-total mono">
              / {servers.length} {noun(servers.length, 'server', 'servers')} listed
            </span>
            <span className="sr-only">
              This count is a snapshot from when the list was loaded. Refresh the page to update it.
            </span>
          </div>
        )}
      </header>

      {loading ? (
        <div className="empty-panel">
          <Icon name="headphones" size={22} />
          <p>Finding public consoles…</p>
        </div>
      ) : !hasServers ? (
        <div className="empty-panel">
          <Icon name="headphones" size={22} />
          <p>No public consoles are available.</p>
        </div>
      ) : (
        <>
          <div className="public-search">
            <label className="sr-only" htmlFor="public-server-search">
              Search servers by name
            </label>
            <Icon name="search" size={16} className="public-search-icon" />
            <input
              id="public-server-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by server name"
              autoComplete="off"
              aria-describedby="public-server-count"
            />
            {query && (
              <button
                type="button"
                className="public-search-clear"
                onClick={clearSearch}
                aria-label="Clear search"
              >
                <Icon name="x" size={15} />
              </button>
            )}
          </div>

          <p className="public-search-count" id="public-server-count" role="status">
            {term
              ? `${visibleServers.length} ${visibleServers.length === 1 ? 'match' : 'matches'}`
              : `${servers.length} ${noun(servers.length, 'server', 'servers')} listed`}
          </p>

          {visibleServers.length === 0 ? (
            <div className="empty-panel">
              <Icon name="search" size={22} />
              <p>No servers match “{query.trim()}”.</p>
              <button type="button" className="button button-text" onClick={clearSearch}>
                Clear search
              </button>
            </div>
          ) : (
            <div className="public-server-list">
              {visibleServers.map((server) => (
                <button
                  key={server.id}
                  type="button"
                  className="public-server"
                  onClick={() => onSelect(server)}
                >
                  <span className="public-server-icon">
                    {server.iconUrl ? (
                      <img src={server.iconUrl} alt="" width="30" height="30" />
                    ) : (
                      <span className="mono">{initials(server.name)}</span>
                    )}
                  </span>
                  <span className="public-server-name">
                    <span className="public-server-name-text">{server.name}</span>
                    {server.passwordProtected && (
                      <span className="public-server-lock" title="Password protected">
                        <Icon name="lock" size={13} />
                        <span className="sr-only">Password protected</span>
                      </span>
                    )}
                  </span>
                  <span className={`public-server-playback mono ${server.connected ? 'is-online' : ''}`}>
                    {server.connected && (
                      <span className="public-server-online-dot" aria-hidden="true" />
                    )}
                    {server.playback || 'stopped'}
                    {server.connected && <span className="sr-only">, bot connected</span>}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
