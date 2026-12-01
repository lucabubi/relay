import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { request } from './api.js'
import {
  FEATURE_IDS,
  emptyControls,
  normalizeSession,
  readControlDetails,
  readControls,
} from './features.js'
import { noSession } from './session.js'
import { useGuildSocket } from './useGuildSocket.js'
import { clearSpectrum, setSpectrum } from './spectrumStore.js'
import { clearBandwidth, setBandwidth } from './bandwidthStore.js'
import Icon from './components/Icon.jsx'
import Brand from './components/Brand.jsx'
import ChannelBoard from './components/ChannelBoard.jsx'
import Queue from './components/Queue.jsx'
import Deck from './components/Deck.jsx'
import Toast from './components/Toast.jsx'
import ConfirmDialog from './components/ConfirmDialog.jsx'
import PasswordDialog from './components/PasswordDialog.jsx'
import BandwidthMeter from './components/BandwidthMeter.jsx'
import PublicServerPicker from './components/PublicServerPicker.jsx'
import PublicInstallWidget from './components/PublicInstallWidget.jsx'
import { INSTALL_COUNT_RETRY_MS, useUpdateCountdown } from './updateCountdown.js'
import { PROJECT_VERSION } from './version.js'
import useTopbarBadgeWrap from './useTopbarBadgeWrap.js'

const INSTALL_COUNT_REFRESH_MS = 6 * 60 * 60 * 1000
const NOTICE_DISMISSED_KEY = 'relay.public.noticeDismissed'

function readParams() {
  const params = new URLSearchParams(window.location.search)
  return { guild: params.get('guild') || '', key: params.get('key') || '' }
}

function accessStorageKey(guildId, key) {
  return `relay.public.access.${guildId}.${key}`
}

function readAccess(guildId, key) {
  if (!guildId || !key) return ''
  try {
    return window.sessionStorage.getItem(accessStorageKey(guildId, key)) || ''
  } catch {
    return ''
  }
}

function saveAccess(guildId, key, token) {
  if (!guildId || !key) return
  try {
    if (token) window.sessionStorage.setItem(accessStorageKey(guildId, key), token)
    else window.sessionStorage.removeItem(accessStorageKey(guildId, key))
  } catch {
    // Prompting still works when browser storage is unavailable.
  }
}

function readNoticeDismissed() {
  try {
    return window.sessionStorage.getItem(NOTICE_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

function saveNoticeDismissed() {
  try {
    window.sessionStorage.setItem(NOTICE_DISMISSED_KEY, '1')
  } catch {
    // The notice can still be dismissed for this render without storage.
  }
}

function publicUrl({ guild = '', key = '' } = {}) {
  const url = new URL(window.location.href)
  if (guild && key) {
    url.searchParams.set('guild', guild)
    url.searchParams.set('key', key)
  } else {
    url.searchParams.delete('guild')
    url.searchParams.delete('key')
  }
  return url
}

function historyState(view, fromList = false) {
  return { relayPublic: true, view, fromList }
}

function markInitialHistory(view) {
  const state = window.history.state
  if (state?.relayPublic) return
  window.history.replaceState({ ...(state || {}), ...historyState(view) }, '')
}

function pushSelection(id, key) {
  window.history.pushState(historyState('console', true), '', publicUrl({ guild: id, key }))
}

function replaceList() {
  window.history.replaceState(historyState('list'), '', publicUrl())
}

function noticeMessage(notice) {
  if (typeof notice === 'string') return notice
  return notice?.error || notice?.message || ''
}

const SHORT_LABELS = {
  status: 'Public console',
  move: 'Move bot',
  play: 'Play link',
  queue: 'Queue',
  playback: 'Pause / skip',
  volume: 'Volume',
  disconnect: 'Disconnect',
}

function statusFlag(input) {
  if (
    !input
    || typeof input !== 'object'
    || !Object.prototype.hasOwnProperty.call(input, 'status')
  ) return null
  return readControls(input).status
}

export default function PublicApp() {
  const [initial] = useState(readParams)
  const [guildId, setGuildId] = useState(initial.guild)
  const [key, setKey] = useState(initial.key)
  const [access, setAccess] = useState(() => readAccess(initial.guild, initial.key))
  const [pendingServer, setPendingServer] = useState(null)
  const [passwordError, setPasswordError] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [servers, setServers] = useState([])
  const [serversLoading, setServersLoading] = useState(true)
  const [installedServerCount, setInstalledServerCount] = useState(null)
  const [installCountNextUpdate, setInstallCountNextUpdate] = useState(null)
  const [view, setView] = useState({ channels: [], session: noSession })
  const [controls, setControls] = useState(emptyControls)
  const [controlDetails, setControlDetails] = useState({})
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [notShared, setNotShared] = useState(false)
  const [noticeDismissed, setNoticeDismissed] = useState(readNoticeDismissed)
  const topbarRef = useRef(null)
  const boardRef = useRef(null)
  const toastRef = useRef(null)
  const lastErrorRef = useRef('')

  const applyRoute = useCallback((previousId) => {
    const params = readParams()
    const nextId = params.guild
    const nextKey = params.key
    clearSpectrum(previousId)
    clearBandwidth(previousId)
    setPendingServer(null)
    setPasswordError('')
    lastErrorRef.current = ''
    setView({ channels: [], session: noSession })
    setControls(emptyControls())
    setControlDetails({})
    setNotShared(false)
    setGuildId(nextId)
    setKey(nextKey)
    setAccess(readAccess(nextId, nextKey))
  }, [])

  useEffect(() => {
    markInitialHistory(initial.guild && initial.key ? 'console' : 'list')
  }, [initial])

  useEffect(() => {
    const onPopState = () => applyRoute(guildId)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [applyRoute, guildId])

  const notify = useCallback((message, tone = 'error') => {
    const now = Date.now()
    const previous = toastRef.current
    if (previous?.message === message && now - previous.at < 2000) return
    toastRef.current = { message, at: now }
    setToast({ message, tone, key: now })
  }, [])

  const dismissToast = useCallback(() => {
    toastRef.current = null
    setToast(null)
  }, [])

  const dismissNotice = useCallback(() => {
    saveNoticeDismissed()
    setNoticeDismissed(true)
  }, [])

  useEffect(() => {
    const message = view.session?.error || ''
    if (message && message !== lastErrorRef.current) notify(message)
    lastErrorRef.current = message
  }, [view.session?.error, notify])
  const askToConfirm = useCallback((title, body, action, options = {}) => {
    setConfirm({ title, body, action, ...options })
  }, [])
  const cancelConfirm = useCallback(() => setConfirm(null), [])
  const runConfirmed = useCallback(() => {
    const action = confirm?.action
    setConfirm(null)
    if (action) action()
  }, [confirm])

  const promptForPassword = useCallback((id, publicKey) => {
    if (!id || !publicKey) return
    const server = {
      ...(servers.find((item) => item.id === id)
        || { id, key: publicKey, name: 'this server' }),
      passwordProtected: true,
    }
    saveAccess(id, publicKey, '')
    setAccess('')
    setPasswordError('')
    setPendingServer(server)
  }, [servers])

  const loadServers = useCallback(async () => {
    setServersLoading(true)
    try {
      const data = await request('/public/servers')
      setServers(data.servers || [])
    } finally {
      setServersLoading(false)
    }
  }, [])

  const loadInstallCount = useCallback(async () => {
    const data = await request('/public/install-count')
    const next = Number.isFinite(data.nextUpdateAt) ? data.nextUpdateAt : null
    setInstalledServerCount(
      typeof data.installedServerCount === 'number' ? data.installedServerCount : null,
    )
    setInstallCountNextUpdate(next)
    return next
  }, [])

  const loadState = useCallback(async (id, publicKey) => {
    if (!id || !publicKey) return
    const data = await request(`/public/${encodeURIComponent(id)}?key=${encodeURIComponent(publicKey)}`, {
      headers: access ? { 'x-relay-pass': access } : {},
    })
    const session = normalizeSession(data.session)
    setView({ channels: data.channels || [], session })
    setBandwidth(id, data.bandwidth || {})
    setControls(readControls(session.controls))
    setControlDetails(readControlDetails(session.controls))
  }, [access])

  const handleLoadFailure = useCallback((error) => {
    if (error.code === 'PASSWORD_REQUIRED' && guildId && key) {
      promptForPassword(guildId, key)
      setNotShared(false)
      setView({ channels: [], session: noSession })
      clearBandwidth(guildId)
      return
    }
    notify(error.message)
    setNotShared(error.status === 403)
    setView({ channels: [], session: noSession })
    clearBandwidth(guildId)
  }, [notify, guildId, key, promptForPassword])

  useEffect(() => {
    loadServers().catch((error) => notify(error.message))
  }, [loadServers, notify])

  useEffect(() => {
    let alive = true
    let timer = 0
    const schedule = (next) => {
      if (!alive) return
      const due = Number.isFinite(next) ? next : Date.now() + INSTALL_COUNT_REFRESH_MS
      timer = window.setTimeout(refresh, Math.max(1000, due - Date.now()))
    }
    const refresh = () => {
      loadInstallCount()
        .then(schedule)
        .catch(() => {
          if (alive) {
            setInstalledServerCount(null)
            setInstallCountNextUpdate(null)
          }
          schedule(Date.now() + INSTALL_COUNT_RETRY_MS)
        })
    }
    refresh()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [loadInstallCount])

  useEffect(() => {
    if (!guildId || !key || serversLoading || pendingServer) return
    const server = servers.find((item) => item.id === guildId)
    if (server?.passwordProtected && !readAccess(guildId, key)) {
      setPasswordError('')
      setPendingServer(server)
    }
  }, [guildId, key, servers, serversLoading, pendingServer])

  useEffect(() => {
    if (!guildId || !key || serversLoading || pendingServer) return undefined
    const protectedServer = servers.find((item) => item.id === guildId)?.passwordProtected
    if (protectedServer && !readAccess(guildId, key)) return undefined
    let alive = true
    setNotShared(false)
    loadState(guildId, key)
      .then(() => alive && setNotShared(false))
      .catch((error) => alive && handleLoadFailure(error))
    return () => {
      alive = false
    }
  }, [guildId, key, serversLoading, pendingServer, loadState, handleLoadFailure])

  const handleSocketState = useCallback((state) => {
    if (!state) return
    const status = statusFlag(state.controls)
    if (status !== null) setNotShared(!status)
    setView((current) => ({
      channels: state.channels || current.channels,
      session: normalizeSession(state, current.session),
    }))
    if (state.controls) {
      setControls(readControls(state.controls))
      setControlDetails(readControlDetails(state.controls))
    }
  }, [])

  const handleSocketControls = useCallback((next) => {
    const status = statusFlag(next)
    if (status !== null) setNotShared(!status)
    setControls(readControls(next))
    setControlDetails(readControlDetails(next))
    setView((current) => ({
      ...current,
      session: { ...current.session, controls: readControls(next) },
    }))
  }, [])

  const handleSocketNotice = useCallback((notice) => {
    const message = noticeMessage(notice)
    if (!message) return
    if (notice?.code === 'PASSWORD_REQUIRED' && guildId && key) {
      promptForPassword(guildId, key)
      return
    }
    if (notice?.code !== 'LOAD_CANCELLED') notify(message)
    if (guildId && key) loadState(guildId, key).catch(() => {})
  }, [notify, guildId, key, loadState, promptForPassword])

  const handleSocketVoice = useCallback(() => {
    if (guildId && key) loadState(guildId, key).catch(() => {})
  }, [guildId, key, loadState])

  const handleSocketBandwidth = useCallback((data) => {
    if (guildId) setBandwidth(guildId, data)
  }, [guildId])

  const handleSocketSpectrum = useCallback((data) => {
    setSpectrum(data.guildId, data.levels)
  }, [])

  const handleSocketError = useCallback((error) => {
    notify(error?.message || 'Live connection failed.')
  }, [notify])

  useGuildSocket({
    guildId,
    key,
    pass: access,
    onState: handleSocketState,
    onControls: handleSocketControls,
    onNotice: handleSocketNotice,
    onVoice: handleSocketVoice,
    onBandwidth: handleSocketBandwidth,
    onSpectrum: handleSocketSpectrum,
    onError: handleSocketError,
  })

  const act = useCallback(async (body) => {
    if (!guildId || !key) return false
    setBusy(true)
    try {
      const data = await request(
        `/public/${encodeURIComponent(guildId)}/action?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          body,
          headers: access ? { 'x-relay-pass': access } : {},
        },
      )
      if (data.session) {
        const session = normalizeSession(data.session)
        setView((current) => ({ ...current, session }))
        setControls(readControls(session.controls))
        if (data.bandwidth) setBandwidth(guildId, data.bandwidth)
      }
      return true
    } catch (error) {
      if (error.code === 'PASSWORD_REQUIRED' && guildId && key) {
        promptForPassword(guildId, key)
      } else {
        if (error.code !== 'LOAD_CANCELLED') notify(error.message)
        if (error.status === 403 && guildId && key) {
          loadState(guildId, key).catch(() => {})
        }
      }
      return false
    } finally {
      setBusy(false)
    }
  }, [guildId, key, access, loadState, notify, promptForPassword])

  const selectServer = useCallback((server) => {
    const token = server.passwordProtected ? readAccess(server.id, server.key) : ''
    if (server.passwordProtected && !token) {
      setPasswordError('')
      setPendingServer(server)
      return
    }
    clearSpectrum(guildId)
    pushSelection(server.id, server.key)
    setGuildId(server.id)
    setKey(server.key)
    setAccess(token)
    setView({ channels: [], session: noSession })
    setControls(emptyControls())
    setControlDetails({})
    clearBandwidth(guildId)
    setNotShared(false)
  }, [guildId])

  const showPicker = useCallback(() => {
    clearSpectrum(guildId)
    clearBandwidth(guildId)
    setGuildId('')
    setKey('')
    setAccess('')
    setPendingServer(null)
    setPasswordError('')
    setView({ channels: [], session: noSession })
    setControls(emptyControls())
    setControlDetails({})
    setNotShared(false)
    if (window.history.state?.fromList) window.history.back()
    else replaceList()
  }, [guildId])

  const submitPassword = useCallback(async (password) => {
    const server = pendingServer
    if (!server) return
    if (!password) {
      setPasswordError('Enter the password for this server.')
      return
    }
    setPasswordBusy(true)
    setPasswordError('')
    try {
      const data = await request(`/public/${encodeURIComponent(server.id)}/verify`, {
        method: 'POST',
        body: { key: server.key, password },
      })
      saveAccess(server.id, server.key, data.token)
      setAccess(data.token)
      setPendingServer(null)
      selectServer(server)
    } catch (error) {
      setPasswordError(error.message)
    } finally {
      setPasswordBusy(false)
    }
  }, [pendingServer, selectServer])

  const onJoin = useCallback((channelId) => {
    if (!controls.move) return
    act({ action: 'join', channelId })
  }, [controls.move, act])

  const onLeave = useCallback(() => {
    if (!controls.disconnect) return
    askToConfirm(
      'Disconnect the bot?',
      'Playback stops and the bot leaves the voice channel.',
      () => act({ action: 'leave' }),
      { cancelLabel: 'Keep bot here', confirmLabel: 'Disconnect', tone: 'danger' },
    )
  }, [controls.disconnect, askToConfirm, act])

  const onPlay = useCallback((url) => {
    if (!controls.play) return
    act({ action: 'play', url })
  }, [controls.play, act])

  const onQueue = useCallback((url) => {
    if (!controls.queue) return
    act({ action: 'queue', url })
  }, [controls.queue, act])

  const onRemove = useCallback((index) => {
    if (!controls.queue) return
    act({ action: 'queue-remove', index })
  }, [controls.queue, act])

  const onClearQueue = useCallback(() => {
    if (!controls.queue || busy) return
    askToConfirm(
      'Clear the queue?',
      'Every queued song will be removed for everyone with this link.',
      () => act({ action: 'queue-clear' }),
      { cancelLabel: 'Keep queue', confirmLabel: 'Clear all', tone: 'danger' },
    )
  }, [controls.queue, busy, askToConfirm, act])

  const onRequeue = useCallback((from, to) => {
    if (!controls.queue) return Promise.resolve(false)
    return act({ action: 'queue-move', from, to })
  }, [controls.queue, act])

  const onPlayback = useCallback((action) => {
    if (action === 'cancel') {
      if (!controls.play) return
      act({ action: 'abort' })
      return
    }
    if (!controls.playback) return
    if (action === 'stop') {
      askToConfirm(
        'Stop playback?',
        'The current track stops. The bot stays in its channel.',
        () => act({ action }),
        { cancelLabel: 'Keep playing', confirmLabel: 'Stop playback', tone: 'danger' },
      )
    } else {
      act({ action })
    }
  }, [controls.play, controls.playback, askToConfirm, act])

  const onVolume = useCallback((volume, muted) => {
    if (!controls.volume) return
    act({ action: 'volume', volume, muted })
  }, [controls.volume, act])

  const onSeek = useCallback((seconds) => {
    if (!controls.playback) return
    act({ action: 'seek', seconds })
  }, [controls.playback, act])

  const onFocusChannels = useCallback(() => {
    boardRef.current?.querySelector('.channel-row')?.focus()
  }, [])

  const hasSelection = Boolean(guildId && key)
  const session = view.session
  const channels = view.channels
  const serverName = servers.find((item) => item.id === guildId)?.name || 'this server'
  const enabled = useMemo(() => FEATURE_IDS.filter((id) => controls[id]), [controls])
  useTopbarBadgeWrap(topbarRef, `${serverName}|${hasSelection}|${session.connected}`)

  return (
    <>
      <a className="skip-link" href="#main-workspace">Skip to controls</a>
      <div className="app app-public">
        <main className="workspace" id="main-workspace" tabIndex={-1}>
          <h1 className="sr-only">Public audio controls</h1>
          <header className="topbar" ref={topbarRef}>
            <div className="topbar-title">
              {hasSelection && (
                <button
                  type="button"
                  className="button button-quiet topbar-back"
                  onClick={showPicker}
                  aria-label="Back to servers list"
                >
                  <Icon name="arrowLeft" size={15} />
                  <span>Servers list</span>
                </button>
              )}
              <div className="brand">
                <Brand />
                <span className="brand-divider" />
                <span className="topbar-guild">{hasSelection ? serverName : 'Servers list'}</span>
              </div>
            </div>
            <div className="topbar-badges">
              <span className="public-chip mono">public console</span>
              <span className="version-chip mono" title="Relay project version">{PROJECT_VERSION}</span>
            </div>
            {hasSelection && !notShared && (
              <div className="topbar-status">
                <span className={`status-dot ${session.connected ? 'is-online' : ''}`} />
                <span className="mono">
                  {session.connected
                    ? channels.find((channel) => channel.id === session.channelId)?.name || 'connected'
                    : 'bot idle'}
                </span>
              </div>
            )}
            <a
              className="github-link"
              href="https://github.com/lucabubi/relay"
              target="_blank"
              rel="noreferrer"
              aria-label="Relay on GitHub"
              title="Relay on GitHub"
            >
              <Icon name="github" size={18} />
            </a>
          </header>

          <div className="public-context">
            {!noticeDismissed && (
              <div className="public-banner" role="note">
                <Icon name="info" size={16} />
                <span>If you don't see the server you're looking for, ask the administrator of the server to enable the public listing.</span>
                <button
                  type="button"
                  className="public-banner-close"
                  onClick={dismissNotice}
                  aria-label="Dismiss notice"
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            )}

            {hasSelection && !notShared && (
              <div className="access-strip" role="note" aria-label="Controls shared with you">
                <span className="access-strip-label">Shared with you</span>
                {enabled.map((id) => (
                  <span className="access-chip mono" key={id}>{SHORT_LABELS[id]}</span>
                ))}
              </div>
            )}
          </div>

          {hasSelection && !notShared && <BandwidthMeter guildId={guildId} />}

          <div className="content" ref={boardRef}>
            {!hasSelection ? (
              <div className="public-home">
                <PublicInstallWidget count={installedServerCount} nextUpdateAt={installCountNextUpdate} />
                <PublicServerPicker
                  servers={servers}
                  loading={serversLoading}
                  onSelect={selectServer}
                />
              </div>
            ) : notShared ? (
              <div className="empty-workspace not-shared">
                <Icon name="disc" size={30} />
                <h2>This link isn't active</h2>
                <p>
                  The owner may have turned off live sharing or replaced the link. Ask them for
                  the current link.
                </p>
                <button type="button" className="button button-quiet" onClick={showPicker}>
                  Choose another server
                </button>
              </div>
            ) : (
              <>
                <div className="content-grid">
                  <ChannelBoard
                    channels={channels}
                    session={session}
                    busy={busy}
                    onJoin={onJoin}
                    onLeave={onLeave}
                    canMove={controls.move}
                    canDisconnect={controls.disconnect}
                  />
                  <Queue
                    items={session.queue || []}
                    busy={busy}
                    onRemove={onRemove}
                    onClear={onClearQueue}
                    onReorder={onRequeue}
                    canRemove={controls.queue}
                  />
                </div>
              </>
            )}
          </div>

          {hasSelection && !notShared && (
            <Deck
              session={session}
              busy={busy}
              onPlay={onPlay}
              onQueue={onQueue}
              onPlayback={onPlayback}
              onVolume={onVolume}
              onSeek={onSeek}
              onFocusChannels={onFocusChannels}
              features={controls}
            />
          )}
        </main>
      </div>

      <PasswordDialog
        open={Boolean(pendingServer)}
        title="Enter server password"
        description={`The owner has protected ${pendingServer?.name || 'this server'} with a password.`}
        submitLabel="Unlock console"
        error={passwordError}
        busy={passwordBusy}
        onSubmit={submitPassword}
        onCancel={showPicker}
      />
      <Toast toast={toast} onDismiss={dismissToast} />
      <ConfirmDialog confirm={confirm} onCancel={cancelConfirm} onConfirm={runConfirmed} />
    </>
  )
}
