import React from 'react'
import Icon from './Icon.jsx'
import Brand from './Brand.jsx'

function initials(name) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

export default function ServerRail({ guilds, selectedId, onSelect, user, onLogout }) {
  return (
    <aside className="rail" aria-label="Servers">
      <div className="rail-brand" title="Relay">
        <Brand compact />
      </div>

      <nav className="rail-list" aria-label="Your servers">
        {guilds.map((guild) => {
          const active = guild.id === selectedId
          const playing = guild.session?.playback === 'playing'
          return (
            <button
              key={guild.id}
              type="button"
              className={`server-tile ${active ? 'is-active' : ''} ${guild.botPresent ? '' : 'is-offline'}`}
              onClick={() => onSelect(guild.id)}
              aria-current={active ? 'true' : undefined}
              title={`${guild.name}${guild.botPresent ? '' : ' — bot not invited'}`}
            >
              {guild.iconUrl ? (
                <img src={guild.iconUrl} alt="" width="38" height="38" />
              ) : (
                <span className="server-initials">{initials(guild.name)}</span>
              )}
              {guild.botPresent && playing && <span className="tile-live" />}
              {!guild.botPresent && <span className="tile-offline" />}
            </button>
          )
        })}
      </nav>

      <div className="rail-bottom">
        <button
          type="button"
          className="rail-avatar"
          title={`${user?.username || 'you'} — sign out`}
          onClick={onLogout}
          aria-label="Sign out"
        >
          {user?.avatar ? (
            <img
              src={`https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=64`}
              alt=""
              width="36"
              height="36"
            />
          ) : (
            <span>{(user?.username || 'you').slice(0, 1).toUpperCase()}</span>
          )}
          <Icon name="logout" size={14} className="rail-logout-icon" />
        </button>
      </div>
    </aside>
  )
}
