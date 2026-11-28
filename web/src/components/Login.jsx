import React, { useEffect, useState } from 'react'
import { request } from '../api.js'
import Icon from './Icon.jsx'
import Brand from './Brand.jsx'
import Waveform from './Waveform.jsx'

export default function Login({ onSignedIn, notify }) {
  const [oauth, setOauth] = useState(null)

  useEffect(() => {
    let alive = true
    request('/auth/url')
      .then((data) => alive && setOauth(data))
      .catch(() => alive && setOauth({ url: null, demo: true }))
    return () => {
      alive = false
    }
  }, [])

  async function enterDemo() {
    try {
      const { user } = await request('/auth/demo', { method: 'POST' })
      onSignedIn(user)
    } catch (error) {
      notify(error.message)
    }
  }

  return (
    <main className="login-screen">
      <div className="login-grid" aria-hidden="true" />
      <div className="login-card">
        <div className="brand brand-login">
          <Brand />
        </div>

        <div className="login-wave">
          <Waveform seed="relay-control-surface" playing />
        </div>

        <h1>Control your Discord audio bot in a browser.</h1>
        <p className="login-copy">
          One page for every server you manage. Pick a voice channel, paste a link,
          and set the level.
        </p>

        <div className="login-actions">
          {oauth?.url ? (
            <a className="button button-primary" href={oauth.url}>
              <Icon name="disc" size={17} />
              Continue with Discord
            </a>
          ) : (
            <button className="button button-primary" type="button" onClick={enterDemo}>
              <Icon name="wave" size={17} />
              Open the demo
            </button>
          )}
          {oauth?.url && (
            <button className="button button-quiet" type="button" onClick={enterDemo}>
              Explore with demo data
            </button>
          )}
        </div>

        <p className="login-footnote mono">
          YouTube · Spotify · SoundCloud · direct audio · and more
        </p>
      </div>
    </main>
  )
}
