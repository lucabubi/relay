import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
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
import Icon from './components/Icon.jsx'
import Brand from './components/Brand.jsx'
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
import { INSTALL_COUNT_RETRY_MS, useUpdateCountdown } from './updateCountdown.js'
import { PROJECT_VERSION } from './version.js'
import useTopbarBadgeWrap from './useTopbarBadgeWrap.js'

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

function intrinsicWidth(element, display) {
  if (!element) return 0
  const probe = element.cloneNode(true)
  probe.hidden = false
  Object.assign(probe.style, {
    position: 'absolute',
    top: '0',
    left: '-9999px',
    visibility: 'hidden',
    pointerEvents: 'none',
    flex: 'none',
    width: 'max-content',
    minWidth: '0',
  })
  if (display) probe.style.display = display
  document.body.appendChild(probe)
  const width = probe.getBoundingClientRect().width
  probe.remove()
  return width
}

// StrictMode mounts the dashboard twice in development. Both mounts must wait
// for the same boot: exchanging an OAuth code sets the session cookie, so a
// second `/auth/me` that runs early would look signed out and bounce to the
// landing page before the login has finished.
let bootPromise = null

const INSTALL_COUNT_REFRESH_MS = 6 * 60 * 60 * 1000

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
  const [installedServerCount, setInstalledServerCount] = useState(null)
  const [installCountNextUpdate, setInstallCountNextUpdate] = useState(null)
  const [showInstallCount, setShowInstallCount] = useState(true)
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
  const topbarRef = useRef(null)
  const topbarTitleRef = useRef(null)
  const topbarMetaRef = useRef(null)
  const topbarStatusRef = useRef(null)
  const installCountRef = useRef(null)
  const toastRef = useRef(null)
  const lastErrorRef = useRef('')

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
    const next = Number.isFinite(data.nextUpdateAt) ? data.nextUpdateAt : null
    setInstalledServerCount(
      typeof data.installedServerCount === 'number' ? data.installedServerCount : null,
    )
    setInstallCountNextUpdate(next)
    return next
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

  useEffect(() => {
    if (!user || !selectedId) return
    loadState(selectedId).catch((error) => notify(error.message))
  }, [user, selectedId, loadState, notify])

  useEffect(() => {
    if (!user || !selectedId) return
    loadSettings(selectedId).catch((error) => notify(error.message))
  }, [user, selectedId, loadSettings, notify])

  useEffect(() => {
    if (!user || !selectedId) return
    loadBandwidth(selectedId).catch(() => {})
  }, [user, selectedId, loadBandwidth])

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
  }, [user, loadInstallCount])

  const guild = guilds.find((item) => item.id === selectedId) || null
  const channels = view.channels
  const statusLabel = view.session.connected
    ? channels.find((channel) => channel.id === view.session.channelId)?.name || 'connected'
    : 'bot idle'
  useTopbarBadgeWrap(topbarRef, `${guild?.name || ''}|${Boolean(user?.demo)}|${statusLabel}`)
  const updateLabel = useUpdateCountdown(installCountNextUpdate)
  const refreshAria = updateLabel === 'updating…'
    ? 'Refresh pending.'
    : `Next refresh ${updateLabel.replace(/^update in /, 'in ')}.`

  useLayoutEffect(() => {
    const topbar = topbarRef.current
    if (!topbar) return undefined

    const update = () => {
      const topbarStyle = window.getComputedStyle(topbar)
      const padding = parseFloat(topbarStyle.paddingLeft) + parseFloat(topbarStyle.paddingRight)
      const available = topbar.clientWidth - padding
      const titleWidth = intrinsicWidth(topbarTitleRef.current)
      const countWidth = intrinsicWidth(installCountRef.current, 'inline-flex')
      const statusWidth = intrinsicWidth(topbarStatusRef.current, 'flex')
      const topbarGap = parseFloat(topbarStyle.columnGap || topbarStyle.gap) || 0
      const metaStyle = window.getComputedStyle(topbarMetaRef.current)
      const metaGap = parseFloat(metaStyle.columnGap || metaStyle.gap) || 0
      const required = titleWidth + countWidth + statusWidth + topbarGap + metaGap

      setShowInstallCount(required <= available - 1)
    }

    update()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    observer?.observe(topbar)
    if (topbarTitleRef.current) observer?.observe(topbarTitleRef.current)
    if (topbarStatusRef.current) observer?.observe(topbarStatusRef.current)
    window.addEventListener('resize', update)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [guild?.name, user?.demo, statusLabel, installedServerCount, updateLabel])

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

  const act = useCallback(async (path, body, method = 'POST') => {
    const guildId = selectedId
    if (!guildId) return false
    setBusy(true)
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
      if (guildId === selectedIdRef.current) setBusy(false)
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
    selectedIdRef.current = id
    url.searchParams.set('guild', id)
    window.history.replaceState({}, '', url)
    setSelectedId(id)
  }, [clearGuildView])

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
    request(`/guilds/${encodeURIComponent(guildId)}/settings`, {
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

  const onFocusChannels = useCallback(() => {
    boardRef.current?.querySelector('.channel-row')?.focus()
  }, [])

  if (user === undefined) {
    return (
      <div className="boot-screen">
        <Brand />
      </div>
    )
  }

  if (bootError || !user) {
    return (
      <main className="boot-error">
        <div>
          <Brand />
          <h1>Sign in required</h1>
          <p>{bootError || 'Open the landing page to sign in with Discord.'}</p>
          <a className="button button-primary" href="/landing.html">Go to sign in</a>
        </div>
      </main>
    )
  }

  return (
    <>
      <a className="skip-link" href="#main-workspace">Skip to controls</a>
      <div className="app">
        <ServerRail
          guilds={guilds}
          selectedId={selectedId}
          onSelect={selectGuild}
          user={user}
          onLogout={logout}
        />

        <main className="workspace" id="main-workspace" tabIndex={-1}>
          <h1 className="sr-only">{guild ? `${guild.name} audio controls` : 'Relay audio controls'}</h1>
          <header className="topbar" ref={topbarRef}>
            <div className="topbar-title" ref={topbarTitleRef}>
              <div className="brand">
                <Brand />
                <span className="brand-divider" />
                <span className="topbar-guild">{guild?.name || 'No server selected'}</span>
              </div>
            </div>
            <div className="topbar-badges">
              <span className="admin-chip mono">administrator console</span>
              <span className="version-chip mono" title="Relay project version">{PROJECT_VERSION}</span>
              {user.demo && <span className="demo-chip mono">demo</span>}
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
            </div>
            <div className="topbar-meta" ref={topbarMetaRef}>
              <div
                ref={installCountRef}
                className="topbar-registrations"
                style={{ display: showInstallCount ? undefined : 'none' }}
              >
                <div
                  className="install-count"
                  role="group"
                  title={`Discord servers where Relay is registered · ${updateLabel}`}
                  aria-label={`${installedServerCount ?? 'An unknown number of'} ${installedServerCount === 1 ? 'server is' : 'servers are'} registered with Relay. ${refreshAria}`}
                >
                  <Icon name="disc" size={14} />
                  <span className="install-count-text">
                    <span className="install-count-line">
                      <span className="mono install-count-value">{installedServerCount ?? '…'}</span>
                      <span className="install-count-label">
                        {installedServerCount === 1 ? 'server registered' : 'servers registered'}
                      </span>
                    </span>
                    <span className="install-count-note">{updateLabel}</span>
                  </span>
                </div>
              </div>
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
              <div className="topbar-status" ref={topbarStatusRef}>
                <span className={`status-dot ${view.session.connected ? 'is-online' : ''}`} />
                <span className="mono">{statusLabel}</span>
              </div>
            </div>
          </header>

          <div className="content" ref={boardRef}>
            {guildsLoading ? (
              <div className="empty-workspace">
                <Icon name="headphones" size={30} />
                <h2>Loading your servers…</h2>
                <p>Fetching the servers you own from Discord.</p>
              </div>
            ) : guilds.length === 0 ? (
              <div className="empty-workspace">
                <Icon name="headphones" size={30} />
                <h2>No servers to control</h2>
                <p>Relay lists the servers you own where the bot is already a member. Invite the bot to get started.</p>
                {inviteUrl && (
                  <a className="button button-primary" href={inviteUrl} target="_blank" rel="noreferrer">
                    Invite the bot
                  </a>
                )}
              </div>
            ) : guild && !guild.botPresent ? (
              <div className="empty-workspace">
                <Icon name="disc" size={30} />
                <h2>Invite the bot first</h2>
                <p>Invite Relay to {guild.name} to control its audio, then reload this page.</p>
                {inviteUrl && (
                  <a className="button button-primary" href={inviteUrl} target="_blank" rel="noreferrer">
                    Invite the bot
                  </a>
                )}
              </div>
            ) : (
              <div className="content-grid owner-grid">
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
                  onJoin={(channelId) => act('/join', { channelId })}
                  onLeave={() => askToConfirm(
                    'Disconnect the bot?',
                    'Playback stops and the bot leaves the voice channel.',
                    () => act('/leave'),
                    { cancelLabel: 'Keep bot here', confirmLabel: 'Disconnect', tone: 'danger' },
                  )}
                  canMove={ALL_FEATURES.move}
                  canDisconnect={ALL_FEATURES.disconnect}
                />
                <div className="side-stack">
                  <Queue
                    items={view.session.queue || []}
                    busy={busy}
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

          <Deck
            session={view.session}
            busy={busy}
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
            onVolume={(volume, muted) => act('/volume', { volume, muted })}
            onSeek={(seconds) => act('/seek', { seconds })}
            onFocusChannels={onFocusChannels}
            features={ALL_FEATURES}
          />
        </main>
      </div>

      <Toast toast={toast} onDismiss={dismissToast} />
      <ConfirmDialog confirm={confirm} onCancel={cancelConfirm} onConfirm={runConfirmed} />
    </>
  )
}
