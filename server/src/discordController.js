import { spawn } from 'node:child_process'
import path from 'node:path'
import { Transform } from 'node:stream'
import fs from 'node:fs'
import { ActivityType, ChannelType, Client, Events, GatewayIntentBits } from 'discord.js'
import { handleInteraction, registerDiscordCommands } from './discordCommands.js'
import {
  AudioPlayerStatus,
  StreamType,
  VoiceConnectionStatus,
  createAudioPlayer,
  createAudioResource,
  entersState,
  getVoiceConnection,
  joinVoiceChannel,
} from '@discordjs/voice'
import ffmpegStatic from 'ffmpeg-static'
import { config, isDemo } from './config.js'
import { store } from './store.js'
import { AppError } from './errors.js'
import {
  LOAD_TIMEOUT_MESSAGE,
  LOAD_TIMEOUT_MS,
  downloadAudio,
  removeTrackFile,
  resolveSource,
  sweepTempAudio,
} from './sourceResolver.js'
import { demoGuilds, demoResolve } from './demo.js'
import { bandwidth } from './bandwidth.js'
import { spectrum } from './spectrum.js'
import { createQueueItem, enrichQueueItem, isLoadingTitle } from './queue.js'

let client = null
let voiceUpdateHandler = () => {}
const players = new Map()
const streams = new Map()
const loads = new Map()
let loadSeq = 0

// YouTube tracks play from a file yt-dlp downloaded into the temp folder. There
// is at most one per server: it belongs to the current track and is deleted when
// the track is replaced, playback stops for good, the bot leaves, or the app
// exits. A crash is covered by the sweep at startup and the janitor below.
const trackFiles = new Map() // guildId -> { file, pageUrl }

function releaseFile(guildId) {
  const held = trackFiles.get(guildId)
  if (!held) return
  trackFiles.delete(guildId)
  removeTrackFile(held.file)
}

function adoptFile(guildId, file, pageUrl) {
  const previous = trackFiles.get(guildId)
  if (file) trackFiles.set(guildId, { file, pageUrl })
  else trackFiles.delete(guildId)
  if (previous && previous.file !== file) removeTrackFile(previous.file)
}

function fileFor(guildId, track) {
  const held = trackFiles.get(guildId)
  return held && track?.pageUrl && held.pageUrl === track.pageUrl ? held.file : null
}

process.once('exit', () => {
  for (const { file } of trackFiles.values()) removeTrackFile(file)
})

setInterval(() => {
  const keep = new Set([...trackFiles.values()].map((held) => path.basename(held.file)))
  sweepTempAudio({ keep, maxAgeMs: 2 * 60 * 60 * 1000 })
}, 10 * 60 * 1000).unref()

// Playback position. The player counts the audio it has really sent, so
// offset + playbackDuration is the true position whatever happened before
// (download, buffering, pauses). The store keeps it as positionBase plus the
// time elapsed since positionStartedAt, which is what clients render.
function playedMs(guildId) {
  const resource = players.get(guildId)?.state?.resource
  if (!resource) return null
  return (resource.metadata?.offsetMs || 0) + resource.playbackDuration
}

function anchorPosition(guildId, toleranceMs = 0) {
  const played = playedMs(guildId)
  const session = store.peek(guildId)
  if (played === null || session?.playback !== 'playing' || !session.track) return
  const expected = session.positionBase + Date.now() - session.positionStartedAt
  if (Math.abs(expected - played) <= toleranceMs) return
  store.patch(guildId, { positionBase: Math.round(played), positionStartedAt: Date.now() })
}

// Corrects any drift while a track plays.
setInterval(() => {
  for (const [guildId, player] of players) {
    if (player.state.status === AudioPlayerStatus.Playing) anchorPosition(guildId, 250)
  }
}, 5_000).unref()

// player.pause() does nothing until the player is actually playing, so a seek
// made while paused has to wait for that moment before pausing again.
function pauseWhenReady(guildId) {
  const player = players.get(guildId)
  player?.once(AudioPlayerStatus.Playing, () => {
    if (store.peek(guildId)?.playback === 'paused') player.pause()
  })
}

// Sync session when the bot's own voice state changes outside this app (e.g. a
// user drags the bot to another channel in Discord, or disconnects it).
function syncBotVoiceState(guildId, channelId) {
  const session = store.peek(guildId)
  if (!session) return
  if (channelId) {
    if (session.connected && session.channelId === channelId) return
    store.patch(guildId, { connected: true, channelId, error: null })
    return
  }
  if (!session.connected && !session.channelId) return
  cancelPendingLoad(guildId)
  stopStream(guildId)
  const player = players.get(guildId)
  if (player) player.stop()
  releaseFile(guildId)
  store.patch(guildId, {
    connected: false,
    channelId: null,
    playback: 'stopped',
    track: null,
    loading: false,
    positionBase: 0,
    positionStartedAt: 0,
  })
}

export function onVoiceUpdate(fn) {
  voiceUpdateHandler = fn
}

function ffmpegBinary() {
  if (config.ffmpegPath) return config.ffmpegPath
  if (ffmpegStatic && fs.existsSync(ffmpegStatic)) return ffmpegStatic
  return 'ffmpeg'
}

export async function startDiscord() {
  if (isDemo) return
  sweepTempAudio()
  client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  })
  client.once(Events.ClientReady, async () => {
    client.user.setPresence({
      activities: [{ name: '🔗 relay.lucabubi.me', type: ActivityType.Playing }],
      status: 'online',
    })
    console.log(`[discord] connected as ${client.user.tag}`)
    await registerDiscordCommands(client)
  })
  client.on('error', (error) => console.error('[discord]', error.message))
  client.on('voiceStateUpdate', (oldState, newState) => {
    const guildId = oldState.guild?.id || newState.guild?.id
    const userId = oldState.id || newState.id
    // Keep our session in sync when the bot itself is moved/disconnected from
    // Discord (not through this app), so "Here"/selected channel stays correct.
    if (guildId && userId && userId === client.user?.id) {
      syncBotVoiceState(guildId, newState.channelId || null)
    }
    voiceUpdateHandler(guildId)
  })
  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      await handleInteraction(interaction)
    } catch (error) {
      console.error('[discord] interaction failed:', error.message)
      if (!interaction.isRepliable()) return
      const payload = {
        content: 'An error occurred while running the command.',
        flags: 64,
      }
      try {
        if (interaction.deferred || interaction.replied) {
          await interaction.followUp(payload)
        } else {
          await interaction.reply(payload)
        }
      } catch {
        // Interaction may have expired or already been acknowledged.
      }
    }
  })
  await client.login(config.discord.botToken)
}

export function botGuildIds() {
  return client ? [...client.guilds.cache.keys()] : []
}

export function botGuilds() {
  if (isDemo) return demoGuilds
  if (!client) return []
  return [...client.guilds.cache.values()].map((guild) => ({
    id: guild.id,
    name: guild.name,
    icon: guild.icon,
  }))
}

export function botGuildCount() {
  if (isDemo) return demoGuilds.filter((guild) => guild.botPresent).length
  return client ? client.guilds.cache.size : 0
}

// Find servers (where the bot is present) where the given user is currently in a
// voice channel. Used by /dashboard in DMs to infer which server the user means.
export function voiceGuildsForUser(userId) {
  if (isDemo || !client || !userId) return []
  const matches = []
  for (const guild of client.guilds.cache.values()) {
    const voice = guild.voiceStates?.cache?.get(userId)
    if (voice?.channelId) {
      matches.push({ id: guild.id, name: guild.name })
    }
  }
  return matches
}

export async function voiceChannels(guildId) {
  if (isDemo) {
    const { demoChannels } = await import('./demo.js')
    return demoChannels(guildId)
  }
  const guild = client?.guilds.cache.get(guildId)
  if (!guild) throw new AppError('The bot is not in that server.', 404)

  const collection = await guild.channels.fetch()
  const channels = [...collection.values()]
    .filter((channel) => channel?.type === ChannelType.GuildVoice)
    .sort((a, b) => a.rawPosition - b.rawPosition)

  // Source of truth is voiceStates cache (updated by VOICE_STATE_UPDATE).
  // We avoid channel.members because it drops states whose GuildMember object
  // isn't cached (common at startup without the privileged GuildMembers intent).
  const byChannel = new Map()
  for (const state of guild.voiceStates.cache.values()) {
    if (!state.channelId) continue
    const list = byChannel.get(state.channelId) || []
    list.push(state)
    byChannel.set(state.channelId, list)
  }

  // Fetch only uncached member objects so we can show name/avatar and exclude bots.
  // Uses GET /guilds/{guild.id}/members/{user.id} (no privileged intent).
  const missingIds = []
  for (const state of guild.voiceStates.cache.values()) {
    if (state.channelId && !state.member && !guild.members.cache.has(state.id)) missingIds.push(state.id)
  }
  for (let i = 0; i < missingIds.length; i += 8) {
    await Promise.allSettled(missingIds.slice(i, i + 8).map((id) => guild.members.fetch(id).catch(() => null)))
  }

  return channels.map((channel) => {
    const states = byChannel.get(channel.id) || []
    const users = []
    for (const state of states) {
      // Exclude the bot itself even when member object is unavailable.
      if (state.id === guild.client.user?.id) continue
      const member = state.member || guild.members.cache.get(state.id)
      const user = member?.user || guild.client.users.cache.get(state.id)
      if (user?.bot) continue
      if (member) {
        users.push({
          id: member.id,
          name: member.displayName,
          color: member.displayHexColor === '#000000' ? null : member.displayHexColor,
          avatarUrl: member.displayAvatarURL({ size: 64 }),
        })
      } else {
        // Voice state exists but member couldn't be resolved; keep the count honest
        // for humans, but never invent a listener for a known bot.
        if (user?.bot === false || !user) {
          users.push({ id: state.id, name: 'Listener', color: null, avatarUrl: null })
        }
      }
    }
    return { id: channel.id, name: channel.name, position: channel.rawPosition, users }
  })
}

function headerArgs(headers = {}) {
  const lines = Object.entries(headers)
    .map(([key, value]) => `${key}: ${value}\r\n`)
    .join('')
  return lines ? ['-headers', lines] : []
}

function stopStream(guildId) {
  bandwidth.resetSession(guildId)
  spectrum.reset(guildId)
  const child = streams.get(guildId)
  if (child && !child.killed) child.kill('SIGTERM')
  streams.delete(guildId)
}

function cancelPendingLoad(guildId, {
  message = 'Loading was cancelled.',
  code = 'LOAD_CANCELLED',
  notice = false,
} = {}) {
  const load = loads.get(guildId)
  if (load) {
    clearTimeout(load.timer)
    loads.delete(guildId)
    if (notice) store.events.emit('notice', { guildId, error: message, code })
    load.controller.abort()
    load.reject(new AppError(message, 409, code))
  }
  const session = store.peek(guildId)
  if (session?.loading) store.patch(guildId, { loading: false })
  return Boolean(load)
}

export function abortLoad(guildId) {
  return cancelPendingLoad(guildId)
}

function resolveWithTimeout(guildId, start) {
  const id = ++loadSeq
  const controller = new AbortController()
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => {
      if (loads.get(guildId)?.id !== id) return
      loads.delete(guildId)
      controller.abort()
      const error = new AppError(LOAD_TIMEOUT_MESSAGE, 504, 'LOAD_TIMEOUT')
      store.events.emit('notice', { guildId, error: error.message, code: error.code })
      reject(error)
    }, LOAD_TIMEOUT_MS)
    loads.set(guildId, { id, timer, controller, reject })
    Promise.resolve().then(() => start(controller.signal)).then(
      (value) => {
        if (loads.get(guildId)?.id === id) {
          clearTimeout(timer)
          loads.delete(guildId)
        }
        resolvePromise(value)
      },
      (error) => {
        if (loads.get(guildId)?.id === id) {
          clearTimeout(timer)
          loads.delete(guildId)
        }
        reject(error)
      },
    )
  })
}

async function playNext(guildId) {
  const session = store.get(guildId)
  if (!session.queue.length) {
    store.patch(guildId, {
      playback: 'stopped',
      track: null,
      positionBase: 0,
      positionStartedAt: 0,
    })
    releaseFile(guildId)
    return null
  }
  const [next, ...rest] = session.queue
  store.patch(guildId, { queue: rest })
  try {
    return await playUrl(guildId, next.url)
  } catch (error) {
    if (error.code !== 'LOAD_CANCELLED') store.patch(guildId, { error: error.message })
    return null
  }
}

function ensurePlayer(guildId) {
  if (players.has(guildId)) return players.get(guildId)

  const player = createAudioPlayer()
  player.on(AudioPlayerStatus.Playing, () => anchorPosition(guildId))
  player.on(AudioPlayerStatus.Idle, async () => {
    stopStream(guildId)
    if (store.get(guildId).playback !== 'playing') return
    await playNext(guildId)
  })

  player.on('error', (error) => {
    stopStream(guildId)
    releaseFile(guildId)
    store.patch(guildId, {
      playback: 'stopped',
      track: null,
      loading: false,
      error: error.message || 'Audio playback failed.',
      positionBase: 0,
      positionStartedAt: 0,
    })
  })

  players.set(guildId, player)
  return player
}

export async function join(guildId, channelId) {
  if (isDemo) {
    store.patch(guildId, { connected: true, channelId, error: null })
    return
  }
  const guild = client?.guilds.cache.get(guildId)
  if (!guild) throw new AppError('The bot is not in that server.', 404)
  const channel = guild.channels.cache.get(channelId)
  if (channel?.type !== ChannelType.GuildVoice) {
    throw new AppError('Choose a voice channel that exists on this server.', 404)
  }

  getVoiceConnection(guildId)?.destroy()
  const connection = joinVoiceChannel({
    channelId,
    guildId,
    adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: false,
    selfMute: false,
  })

  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ])
    } catch {
      cancelPendingLoad(guildId)
      stopStream(guildId)
      releaseFile(guildId)
      connection.destroy()
      store.patch(guildId, {
        connected: false,
        channelId: null,
        playback: 'stopped',
        track: null,
        loading: false,
        positionBase: 0,
        positionStartedAt: 0,
      })
    }
  })

  connection.subscribe(ensurePlayer(guildId))
  store.patch(guildId, { connected: true, channelId, error: null })
}

export function leave(guildId) {
  cancelPendingLoad(guildId)
  stopStream(guildId)
  const player = players.get(guildId)
  if (player) player.stop()
  releaseFile(guildId)
  getVoiceConnection(guildId)?.destroy()
  store.patch(guildId, {
    connected: false,
    channelId: null,
    playback: 'stopped',
    track: null,
    queue: [],
    loading: false,
    positionBase: 0,
    positionStartedAt: 0,
    error: null,
  })
}

function startStream(guildId, track, offsetSeconds = 0, file = null) {
  const session = store.get(guildId)
  const connection = getVoiceConnection(guildId)
  if (!connection) throw new AppError('The voice connection was lost. Reconnect the bot.', 409)
  // YouTube tracks are read from the downloaded file; everything else by URL.
  const local = track.pageUrl ? file : null
  if (track.pageUrl && !local) {
    throw new AppError('The downloaded audio is no longer available. Play the track again.', 409)
  }
  const player = ensurePlayer(guildId)
  connection.subscribe(player)
  stopStream(guildId)

  const userAgent = track.headers?.['User-Agent']
  const child = spawn(ffmpegBinary(), [
    '-nostdin',
    '-loglevel',
    'error',
    ...(!local && userAgent ? ['-user_agent', userAgent] : []),
    ...(offsetSeconds > 0 ? ['-ss', String(offsetSeconds)] : []),
    '-i',
    local || track.url,
    '-f',
    's16le',
    '-acodec',
    'pcm_s16le',
    '-ar',
    '48000',
    '-ac',
    '2',
    'pipe:1',
  ])
  let stderr = ''
  child.stderr.on('data', (chunk) => {
    stderr += String(chunk).slice(-2000)
  })
  child.on('error', (error) => {
    console.error('[relay][ffmpeg] spawn error:', error.message)
    store.patch(guildId, { error: `Audio engine failed: ${error.message}` })
  })
  child.on('close', (code, signal) => {
    const isCurrent = streams.get(guildId) === child
    if (stderr.trim()) console.error('[relay][ffmpeg] stderr:', stderr.trim().slice(-500))
    console.error('[relay][ffmpeg] exited with code', code, 'signal', signal, 'pid', child.pid, 'current', isCurrent)
    if (code && code !== 0 && store.get(guildId).playback === 'playing') {
      const detail = stderr.trim().split('\n').pop() || `exit ${code}`
      store.patch(guildId, { error: `Playback stopped: ${detail}` })
    }
  })
  streams.set(guildId, child)

  const meter = new Transform({
    transform(chunk, _encoding, callback) {
      bandwidth.record(guildId, chunk.length)
      spectrum.ingest(guildId, chunk)
      callback(null, chunk)
    },
  })
  child.stdout.pipe(meter)

  const resource = createAudioResource(meter, {
    inputType: StreamType.Raw,
    inlineVolume: true,
    metadata: { offsetMs: Math.round(offsetSeconds * 1000) },
  })
  if (resource.volume) resource.volume.setVolume(session.muted ? 0 : session.volume)
  player.play(resource)
}

export async function playUrl(guildId, input, offsetSeconds = 0) {
  const session = store.get(guildId)
  if (!session.connected) {
    throw new AppError('Move the bot into a voice channel first.', 409)
  }

  if (loads.has(guildId)) cancelPendingLoad(guildId)
  bandwidth.resetSession(guildId)
  spectrum.reset(guildId)
  store.patch(guildId, { loading: true, error: null })
  let downloaded = null
  try {
    const resolved = await resolveWithTimeout(guildId, async (signal) => {
      if (isDemo) return demoResolve(input)
      const result = await resolveSource(input, signal)
      // YouTube tracks are downloaded inside the cancellable load, so a skip,
      // a stop or the timeout aborts the download and removes the partial file.
      if (result.pageUrl) {
        const file = await downloadAudio(result.pageUrl, guildId, signal)
        if (signal.aborted) {
          removeTrackFile(file)
          throw new AppError(LOAD_TIMEOUT_MESSAGE, 504, 'LOAD_TIMEOUT')
        }
        result.localFile = file
      }
      return result
    })
    const { playlist = [], localFile = null, ...track } = resolved
    downloaded = localFile

    if (playlist.length && !offsetSeconds) {
      const current = store.get(guildId).queue
      const queued = playlist.map((entry) => {
        const url = typeof entry === 'string' ? entry : entry?.url
        const item = createQueueItem(url)
        if (entry && typeof entry === 'object') {
          if (entry.title) item.title = entry.title
          if (entry.author) item.author = entry.author
          if (entry.duration) item.duration = entry.duration
          if (entry.source) item.source = entry.source
        }
        return item
      })
      store.patch(guildId, { queue: [...current, ...queued] })
      for (const item of queued) {
        if (isLoadingTitle(item)) void enrichQueueItem(guildId, item)
      }
    }

    if (!isDemo) {
      startStream(guildId, track, offsetSeconds, localFile)
      // The new track is playing: only now is the previous track's file deleted.
      adoptFile(guildId, localFile, track.pageUrl)
    }

    store.patch(guildId, {
      loading: false,
      playback: 'playing',
      track,
      positionBase: Math.round(offsetSeconds * 1000),
      positionStartedAt: Date.now(),
      error: null,
    })
    return track
  } catch (error) {
    if (downloaded && trackFiles.get(guildId)?.file !== downloaded) removeTrackFile(downloaded)
    const cancelled = error.code === 'LOAD_CANCELLED'
    store.patch(guildId, {
      loading: false,
      ...(cancelled ? {} : { error: error.message }),
    })
    throw error
  }
}

export async function skip(guildId) {
  const session = store.get(guildId)
  if (!session.connected) {
    throw new AppError('Move the bot into a voice channel first.', 409)
  }
  if (!session.queue.length) throw new AppError('The queue is empty.', 409)
  cancelPendingLoad(guildId)
  const [next, ...rest] = session.queue
  store.patch(guildId, { queue: rest })
  await playUrl(guildId, next.url)
  return next
}

export function seek(guildId, seconds) {
  const session = store.get(guildId)
  if (!session.track) throw new AppError('Start a track before seeking.', 409)
  const duration = Number(session.track.duration) || 0
  const target = Number(seconds)
  if (!Number.isFinite(target) || target < 0 || (duration && target > duration)) {
    throw new AppError('Choose a point inside the track.', 400)
  }

  const wasPaused = session.playback === 'paused'
  if (!isDemo) {
    // Seek by reopening the already-resolved stream at an offset, without re-resolving the link.
    startStream(guildId, session.track, target, fileFor(guildId, session.track))
    if (wasPaused) pauseWhenReady(guildId)
  }
  store.patch(guildId, {
    playback: wasPaused ? 'paused' : 'playing',
    positionBase: Math.round(target * 1000),
    positionStartedAt: wasPaused ? 0 : Date.now(),
    error: null,
  })
}

export function pause(guildId) {
  const session = store.get(guildId)
  if (session.playback !== 'playing') return
  const player = players.get(guildId)
  player?.pause()
  spectrum.reset(guildId)
  const played = playedMs(guildId)
  store.patch(guildId, {
    playback: 'paused',
    positionBase: played ?? session.positionBase + Date.now() - session.positionStartedAt,
  })
}

export function resume(guildId) {
  const session = store.get(guildId)
  if (session.playback !== 'paused') return
  players.get(guildId)?.unpause()
  store.patch(guildId, {
    playback: 'playing',
    positionStartedAt: Date.now(),
  })
}

export function stop(guildId) {
  cancelPendingLoad(guildId)
  store.patch(guildId, {
    playback: 'stopped',
    track: null,
    loading: false,
    positionBase: 0,
    positionStartedAt: 0,
  })
  players.get(guildId)?.stop()
  stopStream(guildId)
  releaseFile(guildId)
}

export function setVolume(guildId, value, muted) {
  const session = store.get(guildId)
  const volume = Math.max(0, Math.min(1, Number(value) || 0))
  const nextMuted = muted === undefined ? session.muted : Boolean(muted)
  store.patch(guildId, { volume, muted: nextMuted })
  const player = players.get(guildId)
  const resource = player?.state?.resource
  if (resource?.volume) resource.volume.setVolume(nextMuted ? 0 : volume)
}
