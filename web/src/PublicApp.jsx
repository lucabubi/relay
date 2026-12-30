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
import Brand, { GitHubLink } from './components/Brand.jsx'
import ChannelBoard from './components/ChannelBoard.jsx'
import Queue from './components/Queue.jsx'
import Deck from './components/Deck.jsx'
import Toast from './components/Toast.jsx'
import ConfirmDialog from './components/ConfirmDialog.jsx'
import PasswordDialog from './components/PasswordDialog.jsx'
import BandwidthMeter from './components/BandwidthMeter.jsx'
import PublicServerPicker from './components/PublicServerPicker.jsx'
import PublicInstallWidget from './components/PublicInstallWidget.jsx'
import { INSTALL_COUNT_RETRY_MS } from './updateCountdown.js'
import { PROJECT_VERSION } from './version.js'
import { useRequestedAction } from './hooks/useRequestedAction.js'
import ConsoleSkeleton, { DeckSkeleton } from './components/ConsoleSkeleton.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Card } from '@/components/ui/card.jsx'
import { ArrowLeft, Info, X, Radio, Link2 } from 'lucide-react'

const INSTALL_COUNT_REFRESH_MS = 1 * 60 * 60 * 1000
const NOTICE_DISMISSED_KEY = 'relay.public.noticeDismissed'

const PUBLIC_PATH = '/public'
const PUBLIC_PREFIX = `${PUBLIC_PATH}/`

function decodeSlug(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return ''
  }
}

function readRoute() {
  const params = new URLSearchParams(window.location.search)
  let slug = ''
  if (window.location.pathname.startsWith(PUBLIC_PREFIX)) {
    slug = decodeSlug(window.location.pathname.slice(PUBLIC_PREFIX.length)).replace(/\/+$/, '')
  }
  return {
    guild: params.get('guild') || '',
    key: params.get('key') || '',
    slug,
  }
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

function publicUrl({ guild = '', key = '', slug = '' } = {}) {
  const url = new URL(window.location.href)
  if (slug) {
    url.pathname = `${PUBLIC_PATH}/${encodeURIComponent(slug)}`
    url.search = ''
    return url
  }
  url.pathname = PUBLIC_PATH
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

function pushSelection(id, key, slug = '') {
  const url = publicUrl({ guild: id, key, slug })
  const same = url.pathname === window.location.pathname && url.search === window.location.search
  const state = historyState('console', true)
  if (same) window.history.replaceState(state, '', url)
  else window.history.pushState(state, '', url)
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
  const [initial] = useState(readRoute)
  const [guildId, setGuildId] = useState(initial.guild)
  const [key, setKey] = useState(initial.key)
  const [slug, setSlug] = useState(initial.slug)
  const [resolvedServer, setResolvedServer] = useState(null)
  const [resolving, setResolving] = useState(Boolean(initial.slug))
  const [routeError, setRouteError] = useState(null)
  const [access, setAccess] = useState(() => readAccess(initial.guild, initial.key))
  const [pendingServer, setPendingServer] = useState(null)
  const [passwordError, setPasswordError] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [servers, setServers] = useState([])
  const [serversLoading, setServersLoading] = useState(true)
  const [installedServerCount, setInstalledServerCount] = useState(null)
  const [view, setView] = useState({ channels: [], session: noSession })
  const channels = view.channels
  const [controls, setControls] = useState(emptyControls)
  const [controlDetails, setControlDetails] = useState({})
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [notShared, setNotShared] = useState(false)
  const [noticeDismissed, setNoticeDismissed] = useState(readNoticeDismissed)
  const [stateLoadedFor, setStateLoadedFor] = useState('')
  const boardRef = useRef(null)
  const lastErrorRef = useRef('')
  const { pending, run, cancel, isPending } = useRequestedAction({ delaySeconds: 2 })

  const applyRoute = useCallback((previousId) => {
    const route = readRoute()
    clearSpectrum(previousId)
    clearBandwidth(previousId)
    cancel()
    setStateLoadedFor('')
    setPendingServer(null)
    setPasswordError('')
    lastErrorRef.current = ''
    setView({ channels: [], session: noSession })
    setControls(emptyControls())
    setControlDetails({})
    setNotShared(false)
    setResolvedServer(null)
    setRouteError(null)
    setResolving(Boolean(route.slug))
    setGuildId(route.slug ? '' : route.guild)
    setKey(route.slug ? '' : route.key)
    setSlug(route.slug)
    setAccess(route.slug ? '' : readAccess(route.guild, route.key))
  }, [cancel])

  useEffect(() => {
    markInitialHistory(initial.slug || (initial.guild && initial.key) ? 'console' : 'list')
  }, [initial])

  useEffect(() => {
    const onPopState = () => applyRoute(guildId)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [applyRoute, guildId])

  // A permanent link carries only the slug. Resolve it to the server and its
  // current key before the normal load, socket and password flow can start.
  useEffect(() => {
    if (!slug || guildId) return undefined
    let alive = true
    setResolving(true)
    setRouteError(null)
    request(`/public/resolve/${encodeURIComponent(slug)}`)
      .then((data) => {
        if (!alive) return
        const server = data.server
        if (!server?.id || !server?.key) {
          throw new Error('This link is invalid or no longer active.')
        }
        setResolvedServer(server)
        setGuildId(server.id)
        setKey(server.key)
        setAccess(readAccess(server.id, server.key))
        setResolving(false)
      })
      .catch((error) => {
        if (!alive) return
        setResolving(false)
        setRouteError(error)
      })
    return () => {
      alive = false
    }
  }, [slug, guildId])

  const notify = useCallback((message, tone = 'error') => {
    setToast({ key: Date.now() + Math.random(), message, tone })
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

  const serverForId = useCallback((id) => (
    resolvedServer?.id === id
      ? resolvedServer
      : servers.find((item) => item.id === id) || null
  ), [resolvedServer, servers])

  const promptForPassword = useCallback((id, publicKey) => {
    if (!id || !publicKey) return
    const server = {
      ...(serverForId(id) || { id, key: publicKey, name: 'this server' }),
      passwordProtected: true,
    }
    saveAccess(id, publicKey, '')
    setAccess('')
    setPasswordError('')
    setPendingServer(server)
  }, [serverForId])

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
    setInstalledServerCount(typeof data.installedServerCount === 'number' ? data.installedServerCount : null)
    return Number.isFinite(data.nextUpdateAt) ? data.nextUpdateAt : null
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

  const restartSlug = useCallback(() => {
    cancel()
    setStateLoadedFor('')
    setResolving(true)
    setNotShared(false)
    setRouteError(null)
    setPendingServer(null)
    setPasswordError('')
    setGuildId('')
    setKey('')
    setAccess('')
    setView({ channels: [], session: noSession })
    setControls(emptyControls())
    setControlDetails({})
  }, [cancel])

  const handleLoadFailure = useCallback((error) => {
    if (error.code === 'PASSWORD_REQUIRED' && guildId && key) {
      promptForPassword(guildId, key)
      setNotShared(false)
      setView({ channels: [], session: noSession })
      clearBandwidth(guildId)
      return
    }
    // The permanent address stays the same when the owner rotates the key, so
    // re-resolve it instead of declaring the shared link dead.
    if (error.code === 'INVALID_LINK' && slug) {
      clearBandwidth(guildId)
      restartSlug()
      return
    }
    notify(error.message)
    setNotShared(error.status === 403)
    setView({ channels: [], session: noSession })
    clearBandwidth(guildId)
  }, [notify, guildId, key, slug, promptForPassword, restartSlug])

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
    const server = serverForId(guildId)
    if (server?.passwordProtected && !readAccess(guildId, key)) {
      setPasswordError('')
      setPendingServer(server)
    }
  }, [guildId, key, serverForId, serversLoading, pendingServer])

  useEffect(() => {
    if (!guildId || !key || serversLoading || pendingServer) return undefined
    const protectedServer = serverForId(guildId)?.passwordProtected
    if (protectedServer && !readAccess(guildId, key)) return undefined
    let alive = true
    const stateKey = `${guildId}:${key}:${access}`
    setNotShared(false)
    loadState(guildId, key)
      .then(() => {
        if (!alive) return
        setNotShared(false)
        setStateLoadedFor(stateKey)
      })
      .catch((error) => {
        if (!alive) return
        handleLoadFailure(error)
        setStateLoadedFor(stateKey)
      })
    return () => {
      alive = false
    }
  }, [guildId, key, access, serverForId, serversLoading, pendingServer, loadState, handleLoadFailure])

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
    if (notice?.code === 'INVALID_LINK' && slug) {
      clearBandwidth(guildId)
      restartSlug()
      return
    }
    if (notice?.code !== 'LOAD_CANCELLED') notify(message)
    if (guildId && key) loadState(guildId, key).catch(() => {})
  }, [notify, guildId, key, slug, loadState, promptForPassword, restartSlug])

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

  const act = useCallback(async (body, options = {}) => {
    if (!guildId || !key) return false
    const trackBusy = options.busy !== false
    if (trackBusy) setBusy(true)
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
    cancel()
    setStateLoadedFor('')
    pushSelection(server.id, server.key, server.slug || '')
    setGuildId(server.id)
    setKey(server.key)
    setSlug(server.slug || '')
    setResolvedServer(server)
    setRouteError(null)
    setResolving(false)
    setAccess(token)
    setView({ channels: [], session: noSession })
    setControls(emptyControls())
    setControlDetails({})
    clearBandwidth(guildId)
    setNotShared(false)
  }, [guildId, cancel])

  const showPicker = useCallback(() => {
    clearSpectrum(guildId)
    clearBandwidth(guildId)
    cancel()
    setStateLoadedFor('')
    setGuildId('')
    setKey('')
    setSlug('')
    setResolvedServer(null)
    setRouteError(null)
    setResolving(false)
    setAccess('')
    setPendingServer(null)
    setPasswordError('')
    setView({ channels: [], session: noSession })
    setControls(emptyControls())
    setControlDetails({})
    setNotShared(false)
    if (window.history.state?.fromList) window.history.back()
    else replaceList()
  }, [guildId, cancel])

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

  // Hold connect, disconnect and channel switches for a short requested ->
  // processing countdown so rapid clicks cannot hit a Discord cooldown.
  const onJoin = useCallback((channelId) => {
    if (!controls.move) return
    const name = channels.find((channel) => channel.id === channelId)?.name || 'the voice channel'
    run(`join:${channelId}`, () => act({ action: 'join', channelId }), `Moving the bot to ${name}`)
  }, [controls.move, channels, run, act])

  const onLeave = useCallback(() => {
    if (!controls.disconnect) return
    askToConfirm(
      'Disconnect the bot?',
      'Playback stops and the bot leaves the voice channel.',
      () => run('leave', () => act({ action: 'leave' }), 'Disconnecting the bot'),
      { cancelLabel: 'Keep bot here', confirmLabel: 'Disconnect', tone: 'danger' },
    )
  }, [controls.disconnect, askToConfirm, run, act])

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
    act({ action: 'volume', volume, muted }, { busy: false })
  }, [controls.volume, act])

  const onSeek = useCallback((seconds) => {
    if (!controls.playback) return
    act({ action: 'seek', seconds })
  }, [controls.playback, act])

  const onFocusChannels = useCallback(() => {
    boardRef.current?.querySelector('[data-channel-row]')?.focus()
  }, [])

  const hasSelection = Boolean(guildId && key)
  const session = view.session
  const serverName = serverForId(guildId)?.name || 'this server'
  const showLink = Boolean(hasSelection || slug)
  const unavailable = Boolean(routeError) || (hasSelection && notShared)
  const opening = Boolean(slug) && !hasSelection && resolving
  const consoleLoading = Boolean(
    hasSelection
    && !unavailable
    && !pendingServer
    && (serversLoading || stateLoadedFor !== `${guildId}:${key}:${access}`),
  )
  const enabled = useMemo(() => FEATURE_IDS.filter((id) => controls[id]), [controls])

  return (
    <>
      <a className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground" href="#main-workspace">Skip to controls</a>
      <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background">
        <main className="min-h-0 flex-1 overflow-y-auto" id="main-workspace" tabIndex={-1}>
          <h1 className="sr-only">Public audio controls</h1>
          <div className="flex min-h-full flex-col">
            <div className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-4 pt-4 md:px-6 md:pt-6">
          <header className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border bg-card/70 px-4 py-3 shadow-sm backdrop-blur">
            <div className="flex min-w-0 items-center gap-3">
              {showLink && (
                <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={showPicker} aria-label="Back to servers list">
                  <ArrowLeft className="size-4" />
                  <span className="hidden sm:inline">Servers list</span>
                </Button>
              )}
              <Brand />
              <div className="hidden h-5 w-px bg-border sm:block" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight">{showLink ? serverName : 'Public servers'}</p>
                <p className="text-xs text-muted-foreground">{showLink ? 'Shared audio console' : 'Find a server running Relay'}</p>
              </div>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Badge variant="secondary">Public console</Badge>
              <Badge variant="outline" className="font-mono text-[10px]" title="Relay project version">{PROJECT_VERSION}</Badge>
              {hasSelection && !unavailable && (
                <div className="inline-flex items-center gap-2 rounded-full border bg-background/70 px-3 py-1.5 text-xs text-muted-foreground">
                  <span className={`size-1.5 rounded-full ${!consoleLoading && session.connected ? 'bg-[var(--signal)]' : 'bg-muted-foreground/40'}`} />
                  <span className="max-w-[180px] truncate">
                    {consoleLoading ? 'Loading server…' : session.connected ? (channels.find((channel) => channel.id === session.channelId)?.name || 'connected') : 'bot idle'}
                  </span>
                </div>
              )}
              <GitHubLink />
            </div>
          </header>

          <div className="flex-1 space-y-4 pb-4 md:pb-6">
            {!noticeDismissed && (
              <div className="flex items-start gap-3 rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground" role="note">
                <Info className="mt-0.5 size-4 shrink-0" />
                <p className="flex-1">If you don't see the server you're looking for, ask the server administrator to enable the public listing.</p>
                <button type="button" className="inline-flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-muted hover:text-foreground" onClick={dismissNotice} aria-label="Dismiss notice">
                  <X className="size-4" />
                </button>
              </div>
            )}

            {!consoleLoading && hasSelection && !unavailable && enabled.length > 0 && (
              <div className="flex flex-wrap items-center gap-2" role="note" aria-label="Controls shared with you">
                <span className="text-xs font-medium text-muted-foreground">Shared with you</span>
                {enabled.map((id) => (
                  <Badge variant="secondary" className="font-mono text-[10px]" key={id}>{SHORT_LABELS[id]}</Badge>
                ))}
              </div>
            )}

            {!consoleLoading && hasSelection && !unavailable && <BandwidthMeter guildId={guildId} />}

            <div ref={boardRef} className="min-h-0 flex-1">
              {opening ? (
                <Card className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center" role="status">
                  <div className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><Radio className="size-5 animate-pulse" /></div>
                  <h2 className="text-lg font-semibold tracking-tight">Opening console?</h2>
                  <p className="text-sm text-muted-foreground">Following the permanent link.</p>
                </Card>
              ) : unavailable ? (
                <Card className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                  <div className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><Link2 className="size-5" /></div>
                  <h2 className="text-lg font-semibold tracking-tight">This link isn't active</h2>
                  <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
                    {slug
                      ? 'The owner may have turned off live sharing or changed the link. Ask them for the current address.'
                      : 'The owner may have turned off live sharing or replaced the link. Ask them for the current link.'}
                  </p>
                  <Button type="button" variant="outline" onClick={showPicker}>Choose another server</Button>
                </Card>
              ) : !hasSelection ? (
                <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)]">
                  <PublicServerPicker
                    servers={servers}
                    loading={serversLoading}
                    onSelect={selectServer}
                  />
                  <div className="space-y-4">
                    <PublicInstallWidget count={installedServerCount} />
                    <Card className="p-5">
                      <h2 className="text-sm font-semibold">How it works</h2>
                      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Relay lets server owners share a live music console. Pick a listed server to see what's playing, control playback when allowed, and queue tracks from a link or search.</p>
                    </Card>
                  </div>
                </div>
              ) : consoleLoading ? (
                <ConsoleSkeleton variant="public" />
              ) : (
                <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(340px,0.9fr)]">
                  <ChannelBoard
                    channels={channels}
                    session={session}
                    busy={busy}
                    pending={pending}
                    onJoin={onJoin}
                    onLeave={onLeave}
                    canMove={controls.move}
                    canDisconnect={controls.disconnect}
                  />
                  <Queue
                    items={session.queue || []}
                    busy={busy || isPending}
                    onRemove={onRemove}
                    onClear={onClearQueue}
                    onReorder={onRequeue}
                    canRemove={controls.queue}
                  />
                </div>
              )}
              </div>
            </div>
            </div>

            {hasSelection && !unavailable && (consoleLoading ? <DeckSkeleton /> : (
              <Deck
                session={session}
                busy={busy || isPending}
                onPlay={onPlay}
                onQueue={onQueue}
                onPlayback={onPlayback}
                onVolume={onVolume}
                onSeek={onSeek}
                onFocusChannels={onFocusChannels}
                features={controls}
              />
            ))}
          </div>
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
      <Toast toast={toast} />
      <ConfirmDialog confirm={confirm} onCancel={cancelConfirm} onConfirm={runConfirmed} />
    </>
  )
}
