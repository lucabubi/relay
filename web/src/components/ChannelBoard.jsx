import React, { useId } from 'react'
import Icon from './Icon.jsx'

function Avatar({ user }) {
  return (
    <span
      className="listener"
      title={user.name}
      aria-label={user.name}
      style={{ '--listener-color': user.color || '#6f7a8a' }}
    >
      {user.name.slice(0, 1).toUpperCase()}
    </span>
  )
}

export default function ChannelBoard({
  channels,
  session,
  busy,
  onJoin,
  onLeave,
  canMove = true,
  canDisconnect = true,
  disabledReason = 'Moving the bot is turned off.',
}) {
  const connected = Boolean(session?.connected)
  const moveEnabled = canMove !== false
  const disconnectEnabled = canDisconnect !== false
  const disconnectHintId = useId()
  const moveHintId = useId()
  const currentChannel = channels.find((channel) => channel.id === session?.channelId)

  return (
    <section className="panel channels-panel" aria-labelledby="channels-title">
      <header className="panel-head">
        <div>
          <h2 id="channels-title">Voice channels</h2>
          <p>
            {connected
              ? `Bot is in ${currentChannel?.name || 'a voice channel'}`
              : 'Choose a voice channel for the bot.'}
          </p>
        </div>
        <div className="panel-head-right">
          <span className="mono count-chip">
            <Icon name="users" size={13} /> {channels.length}
          </span>
          {connected && (
            <div className="disconnect-group">
              <button
                type="button"
                className="button button-quiet disconnect-button"
                onClick={onLeave}
                disabled={busy || !disconnectEnabled}
                aria-label={`Disconnect the bot from ${currentChannel?.name || 'the voice channel'}`}
                aria-describedby={disconnectEnabled ? undefined : disconnectHintId}
              >
                <Icon name="logout" size={15} />
                <span>Disconnect</span>
              </button>
              {!disconnectEnabled && (
                <span className="control-hint" id={disconnectHintId}>
                  Turned off by the server owner.
                </span>
              )}
            </div>
          )}
        </div>
      </header>

      {!moveEnabled && <p className="disabled-note" id={moveHintId} role="note">{disabledReason}</p>}

      {channels.length === 0 ? (
        <div className="empty-panel">
          <Icon name="headphones" size={22} />
          <p>No voice channels here yet.</p>
        </div>
      ) : (
        <div className="channel-list">
          {channels.map((channel) => {
            const here = channel.id === session?.channelId
            const title = here
              ? `Bot is in ${channel.name}`
              : moveEnabled
                ? `Move bot to ${channel.name}`
                : disabledReason
            return (
              <button
                key={channel.id}
                type="button"
                className={`channel-row ${here ? 'is-here' : ''}`}
                onClick={() => onJoin(channel.id)}
                disabled={busy || here || !moveEnabled}
                title={title}
                aria-describedby={!moveEnabled ? moveHintId : undefined}
              >
                <span className="channel-glyph">
                  <Icon name={here && session.playback === 'playing' ? 'wave' : 'headphones'} size={17} />
                </span>
                <span className="channel-name">{channel.name}</span>
                <span className="channel-listeners">
                  <span className="sr-only">{channel.users.length} listening</span>
                  {channel.users.map((user) => <Avatar key={user.id} user={user} />)}
                  {channel.users.length === 0 && <span className="mono quiet">Empty</span>}
                </span>
                <span className="channel-action">
                  {here ? (
                    <><Icon name="check" size={14} /> Here</>
                  ) : moveEnabled ? (
                    <><Icon name="move" size={14} /> Move here</>
                  ) : (
                    <span className="mono">Locked</span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
