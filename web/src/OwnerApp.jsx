import React, { useCallback, useEffect, useRef, useState } from 'react'
import { request } from './api.js'
import { socket } from './socket.js'
import {
  ALL_FEATURES,
  disablePublicControls,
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
import ServerRail from './components/ServerRail.jsx'
import ChannelBoard from './components/ChannelBoard.jsx'
import Queue from './components/Queue.jsx'
import Deck from './components/Deck.jsx'
import OwnerSettings from './components/OwnerSettings.jsx'
import ConsolePanel from './components/ConsolePanel.jsx'
import ListingPanel from './components/ListingPanel.jsx'
import BandwidthMeter from './components/BandwidthMeter.jsx'
import Toast from './components/Toast.jsx'
import ConfirmDialog from './components/ConfirmDialog.jsx'
import { INSTALL_COUNT_RETRY_MS } from './updateCountdown.js'
import { PROJECT_VERSION } from './version.js'
import { useRequestedAction } from './hooks/useRequestedAction.js'
import ConsoleSkeleton, { DeckSkeleton } from './components/ConsoleSkeleton.jsx'
import { Button } from '@/components/ui/button.jsx'
import { Badge } from '@/components/ui/badge.jsx'
import { Card } from '@/components/ui/card.jsx'
import { Headphones, Disc3, Radio, Loader2 } from 'lucide-react'

function fallbackCopy(text) {
  const field = document.createElement('textarea')
  field.value = text
  field.setAttribute('readonly', '')
  field.style.position = 'fixed'
  field.style.opacity = '0'
  document.body.appendChild(field)
  field.select()
  field.setSelectionRange(0, text.length)
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    copied = false
  }
  document.body.removeChild(field)
  return copied
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Older browsers and insecure contexts use the selection fallback.
  }
  return fallbackCopy(text)
}

function noticeMessage(notice) {
  if (typeof notice === 'string') return notice
  return notice?.error || notice?.message || ''
}

// StrictMode mounts the dashboard twice in development. Both mounts must wait
// for the same boot: exchanging an OAuth code sets the session cookie, so a
// second /auth/me that runs early would look signed out and bounce to the
// landing page before the login has finished.
let bootPromise = null

const INSTALL_COUNT_REFRESH_MS = 1 * 60 * 60 * 1000

function bootOwner() {
  if (!bootPromise) {
    bootPromise = (async () => {
      const params = new URLSearchParams(window.location.search)
      const code = params.get('code')
      try {
        if (code) {
          // Clear the code before awaiting so a remount cannot exchange it twice.
          params.delete('code')
          const query = params.toString()
          window.history.replaceState(
            {},
            '',
            `${window.location.pathname}${query ? `?${query}` : ''}`,
          )
          await request('/auth/callback', { method: 'POST', body: { code } })
        }
        const data = await request('/auth/me')
        return { user: data.user || null }
      } catch (error) {
        return { user: null, error: error.message || 'Could not load the dashboard.' }
      }
    })()
  }
  return bootPromise
}

export default function OwnerApp() {
  const [user, setUser] = useState(undefined)
  const [bootError, setBootError] = useState(null)
  const [guilds, setGuilds] = useState([])
  const [guildsLoading, setGuildsLoading] = useState(true)
  const [guildDataLoading, setGuildDataLoading] = useState(true)
  const [installedServerCount, setInstalledServerCount] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [view, setView] = useState({ channels: [], session: noSession })
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const [controls, setControls] = useState(emptyControls)
  const [controlDetails, setControlDetails] = useState({})
  const [settings, setSettings] = useState({
    key: null,
    publicUrl: '',
    passwordProtected: false,
    publicListing: false,
    slug: null,
    slugBase: '',
  })
  const [bandwidthHistory, setBandwidthHistory] = useState([])
  const [inviteUrl, setInviteUrl] = useState(null)
  const controlsRef = useRef(emptyControls())
  const selectedIdRef = useRef(null)
  const settingsSeq = useRef(0)
  const boardRef = useRef(null)
  const lastErrorRef = useRef('')
  const { pending, run, cancel, pendingFor, isPending } = useRequestedAction({ delaySeconds: 2 })

  const notify = useCallback((message, tone = 'error') => {
    setToast({ key: Date.now() + Math.random(), message, tone })
  }, [])

  useEffect(() => {
    const message = view.session?.error || ''
    if (message && message !== lastErrorRef.current) notify(message)
    lastErrorRef.current = message
  }, [view.session?.error, notify])
  const askToConfirm = useCallback((title, body, action, options = {}) => {
    setConfirm({ title, body, action, ...options })
  }, [])
  const applyControls = useCallback((next) => {
    const clean = readControls(next)
    controlsRef.current = clean
    setControls(clean)
  }, [])

  const applySettings = useCallback((data) => {
    setSettings({
      key: data.key || null,
      publicUrl: data.publicUrl || '',
      passwordProtected: Boolean(data.passwordProtected),
      publicListing: Boolean(data.publicListing),
      slug: data.slug || null,
      slugBase: data.slugBase || '',
    })
  }, [])

  const clearGuildView = useCallback((guildId) => {
    if (!guildId) return
    clearSpectrum(guildId)
    controlsRef.current = emptyControls()
    setView({ channels: [], session: noSession })
    setControls(emptyControls())
    setControlDetails({})
    setSettings({
      key: null,
      publicUrl: '',
      passwordProtected: false,
      publicListing: false,
      slug: null,
      slugBase: '',
    })
    clearBandwidth(guildId)
    setBandwidthHistory([])
    setBusy(false)
    setConfirm(null)
    setGuildDataLoading(true)
  }, [])

  useEffect(() => {
    selectedIdRef.current = selectedId
  }, [selectedId])

  useEffect(() => {
    let alive = true
    bootOwner().then((data) => {
      if (!alive) return
      if (data.error) {
        setBootError(data.error)
        setUser(null)
        return
      }
      if (!data.user) {
        window.location.replace('/landing.html?next=app')
        return
      }
      setUser(data.user)
    })
    return () => {
      alive = false
    }
  }, [])

  const loadGuilds = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setGuildsLoading(true)
    try {
      const data = await request('/guilds')
      const guildList = data.guilds || []
      setGuilds(guildList)
      setSelectedId((previous) => {
        const fromUrl = new URLSearchParams(window.location.search).get('guild')
        const candidates = [previous, fromUrl]
        let next = null
        for (const candidate of candidates) {
          if (candidate && guildList.some((guild) => guild.id === candidate)) {
            next = candidate
            break
          }
        }
        if (!next) next = guildList.find((guild) => guild.botPresent)?.id || guildList[0]?.id || null
        selectedIdRef.current = next
        return next
      })
    } finally {
      if (!silent) setGuildsLoading(false)
    }
  }, [])

  const loadInstallCount = useCallback(async () => {
    const data = await request('/guilds/install-count')
    setInstalledServerCount(typeof data.installedServerCount === 'number' ? data.installedServerCount : null)
    return Number.isFinite(data.nextUpdateAt) ? data.nextUpdateAt : null
  }, [])

  const loadState = useCallback(async (guildId) => {
    if (!guildId) return
    const data = await request(`/guilds/${encodeURIComponent(guildId)}/state`)
    if (guildId !== selectedIdRef.current) return
    setView({ channels: data.channels || [], session: normalizeSession(data.session) })
  }, [])

  const loadSettings = useCallback(async (guildId) => {
    if (!guildId) return
    const data = await request(`/guilds/${encodeURIComponent(guildId)}/settings`)
    if (guildId !== selectedIdRef.current) return
    applyControls(data.controls)
    setControlDetails(readControlDetails(data.controls))
    applySettings(data)
  }, [applyControls, applySettings])

  const loadBandwidth = useCallback(async (guildId) => {
    if (!guildId) return
    const data = await request(`/guilds/${encodeURIComponent(guildId)}/bandwidth`)
    if (guildId !== selectedIdRef.current) return
    setBandwidth(guildId, data.session)
    setBandwidthHistory(data.history || [])
  }, [])

  useEffect(() => {
    if (!user) return
    loadGuilds().catch((error) => notify(error.message))
  }, [user, loadGuilds, notify])

  // Wait for state, settings and bandwidth before showing real controls so a
  // guild switch never flashes empty switches and defaults before data lands.
  useEffect(() => {
    if (!user || !selectedId || guildsLoading) return undefined
    let alive = true
    setGuildDataLoading(true)
    Promise.allSettled([
      loadState(selectedId),
      loadSettings(selectedId),
      loadBandwidth(selectedId),
    ]).then((results) => {
      if (!alive) return
      for (const result of results) {
        if (result.status === 'rejected' && result.reason?.code !== 'LOAD_CANCELLED') {
          notify(result.reason?.message)
          break
        }
      }
      setGuildDataLoading(false)
    })
    return () => {
      alive = false
    }
  }, [user, selectedId, guildsLoading, loadState, loadSettings, loadBandwidth, notify])

  useEffect(() => {
    if (!user) return undefined
    let alive = true
    request('/auth/bot-invite')
      .then((data) => alive && setInviteUrl(data.url || null))
      .catch(() => alive && setInviteUrl(null))
    return () => {
      alive = false
    }
  }, [user])

  useEffect(() => {
    if (!user) return undefined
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
          if (alive) setInstalledServerCount(null)
          schedule(Date.now() + INSTALL_COUNT_RETRY_MS)
        })
    }
    refresh()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [user, loadInstallCount])

  const guild = guilds.find((item) => item.id === selectedId) || null
  const channels = view.channels
  const statusLabel = view.session.connected
    ? channels.find((channel) => channel.id === view.session.channelId)?.name || 'connected'
    : 'bot idle'

  const handleSocketState = useCallback((state) => {
    setView((current) => ({ ...current, session: normalizeSession(state, current.session) }))
  }, [])

  const handleSocketControls = useCallback((next) => {
    applyControls(next)
    setControlDetails(readControlDetails(next))
  }, [applyControls])

  const handleSocketNotice = useCallback((notice) => {
    const message = noticeMessage(notice)
    if (!message) return
    if (notice?.code !== 'LOAD_CANCELLED') notify(message)
    const guildId = selectedIdRef.current
    if (guildId) {
      loadState(guildId).catch(() => {})
      loadSettings(guildId).catch(() => {})
    }
  }, [notify, loadState, loadSettings])

  const handleSocketVoice = useCallback(() => {
    const guildId = selectedIdRef.current
    if (!guildId) return
    loadState(guildId).catch(() => {})
    loadGuilds({ silent: true }).catch(() => {})
  }, [loadState, loadGuilds])

  const handleSocketBandwidth = useCallback((data) => {
    const guildId = selectedIdRef.current
    if (guildId) setBandwidth(guildId, data)
  }, [])

  const handleSocketSpectrum = useCallback((data) => {
    setSpectrum(data.guildId, data.levels)
  }, [])

  const handleSocketError = useCallback((error) => {
    notify(error?.message || 'Live connection failed.')
  }, [notify])

  useGuildSocket({
    guildId: user && selectedId ? selectedId : null,
    key: null,
    onState: handleSocketState,
    onControls: handleSocketControls,
    onNotice: handleSocketNotice,
    onVoice: handleSocketVoice,
    onBandwidth: handleSocketBandwidth,
    onSpectrum: handleSocketSpectrum,
    onError: handleSocketError,
  })

  const act = useCallback(async (path, body, method = 'POST', options = {}) => {
    const guildId = selectedId
    if (!guildId) return false
    const trackBusy = options.busy !== false
    if (trackBusy) setBusy(true)
    try {
      const data = await request(`/guilds/${encodeURIComponent(guildId)}${path}`, {
        method,
        body,
      })
      if (data.session && guildId === selectedIdRef.current) {
        setView((current) => ({ ...current, session: normalizeSession(data.session, current.session) }))
      }
      return true
    } catch (error) {
      if (guildId !== selectedIdRef.current) return false
      if (error.code !== 'LOAD_CANCELLED') notify(error.message)
      if (error.status === 403) {
        loadState(guildId).catch(() => {})
        loadSettings(guildId).catch(() => {})
      }
      return false
    } finally {
      if (trackBusy && guildId === selectedIdRef.current) setBusy(false)
    }
  }, [selectedId, notify, loadState, loadSettings])

  const clearQueue = useCallback(() => {
    if (!selectedId || busy) return
    askToConfirm(
      'Clear the queue?',
      'Every queued song will be removed from this server.',
      () => act('/queue', undefined, 'DELETE'),
      { cancelLabel: 'Keep queue', confirmLabel: 'Clear all', tone: 'danger' },
    )
  }, [selectedId, busy, askToConfirm, act])

  const reorderQueue = useCallback((from, to) => (
    act('/queue', { from, to }, 'PUT')
  ), [act])

  const logout = useCallback(async () => {
    try {
      await request('/auth/logout', { method: 'POST' })
    } catch {
      // Sign out locally even if the server call fails.
    }
    socket.disconnect()
    window.location.replace('/landing.html')
  }, [])

  const selectGuild = useCallback((id) => {
    if (id === selectedIdRef.current) return
    const url = new URL(window.location.href)
    clearGuildView(selectedIdRef.current)
    settingsSeq.current += 1
    cancel()
    selectedIdRef.current = id
    url.searchParams.set('guild', id)
    window.history.replaceState({}, '', url)
    setSelectedId(id)
  }, [clearGuildView, cancel])

  const cancelConfirm = useCallback(() => setConfirm(null), [])

  const runConfirmed = useCallback(() => {
    const action = confirm?.action
    setConfirm(null)
    if (action) action()
  }, [confirm])

  const handleToggle = useCallback((id, value) => {
    const guildId = selectedId
    if (!guildId) return
    let next = { ...controlsRef.current, [id]: value }
    if (!next.status) next = disablePublicControls(next)
    applyControls(next)
    if (!next.status) {
      setSettings((current) => ({ ...current, publicListing: false }))
    }
    const seq = settingsSeq.current + 1
    settingsSeq.current = seq
    return request(`/guilds/${encodeURIComponent(guildId)}/settings`, {
      method: 'PUT',
      body: { controls: next },
    })
      .then((data) => {
        if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
        applyControls(data.controls)
        setControlDetails(readControlDetails(data.controls))
        applySettings(data)
      })
      .catch((error) => {
        if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
        notify(error.message)
        loadSettings(guildId).catch(() => {})
      })
  }, [applyControls, applySettings, selectedId, notify, loadSettings])

  const handleCopy = useCallback(async () => {
    if (!controlsRef.current?.status || !settings.publicUrl) {
      notify('No public link is available yet.')
      return
    }
    const copied = await copyText(settings.publicUrl)
    if (copied) notify('Public link copied.', 'success')
    else notify('Could not copy the link. Select it from the field instead.')
  }, [settings.publicUrl, notify])

  const handleRegenerate = useCallback(() => {
    const guildId = selectedId
    if (!guildId) return
    if (!controlsRef.current?.status) {
      notify('Turn on Public console before regenerating the link.')
      return
    }
    askToConfirm(
      'Regenerate the public link?',
      'The old link stops working right away. Share the new link with anyone who needs it.',
      async () => {
        const seq = settingsSeq.current + 1
        settingsSeq.current = seq
        try {
          const data = await request(`/guilds/${encodeURIComponent(guildId)}/public-key`, {
            method: 'POST',
          })
          if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
          applyControls(data.controls)
          setControlDetails(readControlDetails(data.controls))
          applySettings(data)
          notify('Public link regenerated.', 'success')
        } catch (error) {
          if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
          notify(error.message)
          loadSettings(guildId).catch(() => {})
        }
      },
      { cancelLabel: 'Keep link', confirmLabel: 'Regenerate link', tone: 'danger' },
    )
  }, [selectedId, askToConfirm, applyControls, applySettings, notify, loadSettings])

  const handleSaveSlug = useCallback(async (slug) => {
    const guildId = selectedId
    if (!guildId) throw new Error('Choose a server first.')
    settingsSeq.current += 1
    const seq = settingsSeq.current
    try {
      const data = await request(`/guilds/${encodeURIComponent(guildId)}/slug`, {
        method: 'PUT',
        body: { slug },
      })
      if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
      applySettings(data)
      notify('Permanent link saved.', 'success')
    } catch (error) {
      if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) throw error
      if (error.status === 403) loadSettings(guildId).catch(() => {})
      throw error
    }
  }, [selectedId, applySettings, notify, loadSettings])

  const handleRemoveSlug = useCallback(() => {
    const guildId = selectedId
    if (!guildId) return
    askToConfirm(
      'Remove the permanent link?',
      'The custom address stops working right away. Relay goes back to a random public link you can copy again.',
      async () => {
        settingsSeq.current += 1
        const seq = settingsSeq.current
        try {
          const data = await request(`/guilds/${encodeURIComponent(guildId)}/slug`, {
            method: 'DELETE',
          })
          if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
          applySettings(data)
          notify('Permanent link removed.', 'success')
        } catch (error) {
          if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
          notify(error.message)
          loadSettings(guildId).catch(() => {})
        }
      },
      { cancelLabel: 'Keep link', confirmLabel: 'Remove link', tone: 'danger' },
    )
  }, [selectedId, askToConfirm, applySettings, notify, loadSettings])

  const handlePasswordEnable = useCallback(async (password) => {
    const guildId = selectedId
    if (!guildId) throw new Error('Choose a server first.')
    settingsSeq.current += 1
    const seq = settingsSeq.current
    const data = await request(`/guilds/${encodeURIComponent(guildId)}/password`, {
      method: 'PUT',
      body: { password },
    })
    if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
    applySettings(data)
    notify('Password protection enabled.', 'success')
  }, [selectedId, applySettings, notify])

  const handlePasswordUpdate = useCallback(async (password) => {
    const guildId = selectedId
    if (!guildId) throw new Error('Choose a server first.')
    settingsSeq.current += 1
    const seq = settingsSeq.current
    const data = await request(`/guilds/${encodeURIComponent(guildId)}/password`, {
      method: 'PUT',
      body: { password },
    })
    if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
    applySettings(data)
    notify('Password updated.', 'success')
  }, [selectedId, applySettings, notify])

  const handlePasswordDisable = useCallback(() => {
    const guildId = selectedId
    if (!guildId) return
    askToConfirm(
      'Turn off password protection?',
      'Anyone with the public link will be able to open the console again.',
      async () => {
        settingsSeq.current += 1
        const seq = settingsSeq.current
        try {
          const data = await request(`/guilds/${encodeURIComponent(guildId)}/password`, {
            method: 'DELETE',
          })
          if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
          applySettings(data)
          notify('Password protection turned off.', 'success')
        } catch (error) {
          if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
          notify(error.message)
          loadSettings(guildId).catch(() => {})
        }
      },
      { cancelLabel: 'Keep protection', confirmLabel: 'Turn off', tone: 'danger' },
    )
  }, [selectedId, askToConfirm, applySettings, notify, loadSettings])

  const handleListingToggle = useCallback(async (publicListing) => {
    const guildId = selectedId
    if (!guildId) return
    if (publicListing && !controlsRef.current?.status) {
      notify('Turn on Public console before listing this server.')
      return
    }
    const seq = settingsSeq.current + 1
    settingsSeq.current = seq
    try {
      const data = await request(`/guilds/${encodeURIComponent(guildId)}/listing`, {
        method: 'PUT',
        body: { publicListing },
      })
      if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
      applySettings(data)
      notify(publicListing ? 'Server added to the public list.' : 'Server hidden from the public list.', 'success')
    } catch (error) {
      if (guildId !== selectedIdRef.current || seq !== settingsSeq.current) return
      notify(error.message)
      loadSettings(guildId).catch(() => {})
    }
  }, [selectedId, applySettings, notify, loadSettings])

  // Discord rate-limits rapid voice-state changes. Hold connect/disconnect and
  // channel switches for a short requested -> processing countdown so rapid clicks
  // cannot trigger a temporary cooldown. Settings/listing toggles are local API
  // writes (no Discord call) so they stay immediate.
  const requestedJoin = useCallback((channelId) => {
    const name = channels.find((channel) => channel.id === channelId)?.name || 'the voice channel'
    return run(`join:${channelId}`, () => act('/join', { channelId }), `Moving the bot to ${name}`)
  }, [run, channels, act])

  const requestedLeave = useCallback(() => askToConfirm(
    'Disconnect the bot?',
    'Playback stops and the bot leaves the voice channel.',
    () => run('leave', () => act('/leave'), 'Disconnecting the bot'),
    { cancelLabel: 'Keep bot here', confirmLabel: 'Disconnect', tone: 'danger' },
  ), [askToConfirm, run, act])

  const onFocusChannels = useCallback(() => {
    boardRef.current?.querySelector('[data-channel-row]')?.focus()
  }, [])

  if (user === undefined) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background">
        <div className="flex items-center gap-3 text-muted-foreground">
          <Loader2 className="size-5 animate-spin text-[var(--signal)]" />
          <span className="text-sm">Loading console?</span>
        </div>
      </div>
    )
  }

  if (bootError || !user) {
    return (
      <main className="grid min-h-dvh place-items-center bg-background p-6">
        <Card className="w-full max-w-md p-8 text-center">
          <div className="mx-auto mb-5 flex justify-center"><Brand /></div>
          <h1 className="text-xl font-semibold tracking-tight">Sign in required</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{bootError || 'Open the landing page to sign in with Discord.'}</p>
          <Button asChild className="mt-6 bg-[var(--signal)] text-[var(--signal-foreground)] hover:bg-[var(--signal)]/90">
            <a href="/landing.html">Go to sign in</a>
          </Button>
        </Card>
      </main>
    )
  }

  return (
    <>
      <a className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground" href="#main-workspace">Skip to controls</a>
      <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background md:flex-row">
        <ServerRail
          guilds={guilds}
          selectedId={selectedId}
          onSelect={selectGuild}
          user={user}
          onLogout={logout}
        />

        <main className="flex min-h-0 min-w-0 flex-1 flex-col" id="main-workspace" tabIndex={-1}>
          <h1 className="sr-only">{guild ? `${guild.name} audio controls` : 'Relay audio controls'}</h1>

          <header className="flex flex-wrap items-center gap-3 border-b bg-background/80 px-4 py-3 backdrop-blur md:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="hidden md:block"><Brand /></div>
              <div className="hidden h-5 w-px bg-border md:block" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight">{guild?.name || 'No server selected'}</p>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className={`size-1.5 rounded-full ${!guildDataLoading && view.session.connected ? 'bg-[var(--signal)] shadow-[0_0_0_3px_color-mix(in_oklab,var(--signal)_20%,transparent)]' : 'bg-muted-foreground/40'}`} />
                  <span className="truncate">{guildDataLoading ? 'Loading server…' : statusLabel}</span>
                </div>
              </div>
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="hidden sm:inline-flex">Administrator</Badge>
              <Badge variant="outline" className="font-mono text-[10px]" title="Relay project version">{PROJECT_VERSION}</Badge>
              {user.demo && <Badge variant="live">Demo</Badge>}
              {typeof installedServerCount === 'number' && (
                <div className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground" title="Discord servers where Relay is registered">
                  <Disc3 className="size-3.5 text-[var(--signal)]" />
                  <span className="font-mono tabular-nums text-foreground/85">{installedServerCount}</span>
                  <span>{installedServerCount === 1 ? 'server' : 'servers'}</span>
                </div>
              )}
              <GitHubLink />
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="flex min-h-full flex-col">
              <div className="flex-1 px-4 pt-4 pb-4 md:px-6 md:pt-6 md:pb-6">
            {guildsLoading ? (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 text-center">
                <div className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><Loader2 className="size-5 animate-spin" /></div>
                <h2 className="text-lg font-semibold tracking-tight">Loading your servers?</h2>
                <p className="max-w-sm text-sm text-muted-foreground">Fetching the servers you own from Discord.</p>
              </div>
            ) : guilds.length === 0 ? (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 text-center">
                <div className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><Headphones className="size-5" /></div>
                <h2 className="text-lg font-semibold tracking-tight">No servers to control</h2>
                <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">Relay lists the servers you own where the bot is already a member. Invite the bot to get started.</p>
                {inviteUrl && (
                  <Button asChild className="mt-2 bg-[var(--signal)] text-[var(--signal-foreground)] hover:bg-[var(--signal)]/90">
                    <a href={inviteUrl} target="_blank" rel="noreferrer">Invite the bot</a>
                  </Button>
                )}
              </div>
            ) : guild && !guild.botPresent ? (
              <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 text-center">
                <div className="grid size-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><Disc3 className="size-5" /></div>
                <h2 className="text-lg font-semibold tracking-tight">Invite the bot first</h2>
                <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">Invite Relay to {guild.name} to control its audio, then reload this page.</p>
                {inviteUrl && (
                  <Button asChild className="mt-2 bg-[var(--signal)] text-[var(--signal-foreground)] hover:bg-[var(--signal)]/90">
                    <a href={inviteUrl} target="_blank" rel="noreferrer">Invite the bot</a>
                  </Button>
                )}
              </div>
            ) : guildDataLoading ? (
              <ConsoleSkeleton variant="owner" />
            ) : (
              <div className="mx-auto grid max-w-[1600px] grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(340px,0.9fr)]">
                <div className="min-w-0 space-y-4">
                  <ConsolePanel
                    key={`console-${guild?.id || 'none'}`}
                    guildId={guild?.id || null}
                    on={Boolean(controls.status)}
                    passwordProtected={Boolean(settings.passwordProtected)}
                    publicUrl={settings.publicUrl}
                    slug={settings.slug}
                    slugBase={settings.slugBase}
                    onToggle={(value) => handleToggle('status', value)}
                    onCopy={handleCopy}
                    onRegenerate={handleRegenerate}
                    onSaveSlug={handleSaveSlug}
                    onRemoveSlug={handleRemoveSlug}
                    notify={notify}
                  />
                  <ListingPanel
                    listed={Boolean(settings.publicListing)}
                    consoleOn={Boolean(controls.status)}
                    onToggle={handleListingToggle}
                  />
                  <OwnerSettings
                    key={`settings-${guild?.id || 'none'}`}
                    controls={controls}
                    details={controlDetails}
                    consoleOn={Boolean(controls.status)}
                    passwordProtected={Boolean(settings.passwordProtected)}
                    botPresent={Boolean(guild?.botPresent)}
                    inviteUrl={inviteUrl}
                    onToggle={handleToggle}
                    onPasswordEnable={handlePasswordEnable}
                    onPasswordDisable={handlePasswordDisable}
                    onPasswordUpdate={handlePasswordUpdate}
                  />
                  <ChannelBoard
                    channels={channels}
                    session={view.session}
                    busy={busy}
                    pending={pending}
                    onJoin={requestedJoin}
                    onLeave={requestedLeave}
                    canMove={ALL_FEATURES.move}
                    canDisconnect={ALL_FEATURES.disconnect}
                  />
                </div>
                <div className="space-y-4">
                  <Queue
                    items={view.session.queue || []}
                    busy={busy || isPending}
                    onRemove={(index) => act(`/queue/${index}`, undefined, 'DELETE')}
                    onClear={clearQueue}
                    onReorder={reorderQueue}
                    canRemove={ALL_FEATURES.queue}
                  />
                  <BandwidthMeter variant="owner" guildId={selectedId} history={bandwidthHistory} />
                </div>
              </div>
            )}
              </div>

              {guildDataLoading ? <DeckSkeleton /> : (
              <Deck
                session={view.session}
                busy={busy || isPending}
                onPlay={(url) => act('/play', { url })}
                onQueue={(url) => act('/queue', { url })}
                onPlayback={(action) => {
                  if (action === 'cancel') {
                    act('/abort')
                    return
                  }
                  if (action === 'stop') {
                    askToConfirm(
                      'Stop playback?',
                      'The current track stops. The bot stays in its channel.',
                      () => act('/playback', { action }),
                      { cancelLabel: 'Keep playing', confirmLabel: 'Stop playback', tone: 'danger' },
                    )
                  } else {
                    act('/playback', { action })
                  }
                }}
                onVolume={(volume, muted) => act('/volume', { volume, muted }, 'POST', { busy: false })}
                onSeek={(seconds) => act('/seek', { seconds })}
                onFocusChannels={onFocusChannels}
                features={ALL_FEATURES}
              />
              )}
            </div>
          </div>
        </main>
      </div>

      <Toast toast={toast} />
      <ConfirmDialog confirm={confirm} onCancel={cancelConfirm} onConfirm={runConfirmed} />
    </>
  )
}
