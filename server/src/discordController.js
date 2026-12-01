import { spawn } from 'node:child_process'
import { Transform } from 'node:stream'
import fs from 'node:fs'
import { ChannelType, Client, Events, GatewayIntentBits } from 'discord.js'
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
  resolveSource,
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
  client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
  })
  client.once(Events.ClientReady, () => {
    console.log(`[discord] connected as ${client.user.tag}`)
  })
  client.on('error', (error) => console.error('[discord]', error.message))
  client.on('voiceStateUpdate', (oldState, newState) => {
    voiceUpdateHandler(oldState.guild?.id || newState.guild?.id)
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

export async function voiceChannels(guildId) {
  if (isDemo) {
    const { demoChannels } = await import('./demo.js')
    return demoChannels(guildId)
  }
  const guild = client?.guilds.cache.get(guildId)
  if (!guild) throw new AppError('The bot is not in that server.', 404)

  const collection = await guild.channels.fetch()
  const channels = [...collection.values()]
    .filter((channel) => channel.type === ChannelType.GuildVoice)
    .sort((a, b) => a.rawPosition - b.rawPosition)

  return channels.map((channel) => ({
    id: channel.id,
    name: channel.name,
    position: channel.rawPosition,
    users: [...channel.members.values()].map((member) => ({
      id: member.id,
      name: member.displayName,
      color: member.displayHexColor === '#000000' ? null : member.displayHexColor,
    })),
  }))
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
  player.on(AudioPlayerStatus.Idle, async () => {
    stopStream(guildId)
    if (store.get(guildId).playback !== 'playing') return
    await playNext(guildId)
  })

  player.on('error', (error) => {
    stopStream(guildId)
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

function startStream(guildId, track, offsetSeconds = 0) {
  const session = store.get(guildId)
  const connection = getVoiceConnection(guildId)
  if (!connection) throw new AppError('The voice connection was lost. Reconnect the bot.', 409)
  const player = ensurePlayer(guildId)
  connection.subscribe(player)
  stopStream(guildId)

  const userAgent = track.headers?.['User-Agent']
  const child = spawn(ffmpegBinary(), [
    '-nostdin',
    '-loglevel',
    'error',
    ...(userAgent ? ['-user_agent', userAgent] : []),
    ...(offsetSeconds > 0 ? ['-ss', String(offsetSeconds)] : []),
    ...headerArgs(track.headers),
    '-reconnect',
    '1',
    '-reconnect_streamed',
    '1',
    '-reconnect_delay_max',
    '5',
    '-i',
    track.url,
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
  try {
    const resolved = await resolveWithTimeout(
      guildId,
      (signal) => (isDemo ? Promise.resolve(demoResolve(input)) : resolveSource(input, signal)),
    )
    const { playlist = [], ...track } = resolved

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

    if (!isDemo) startStream(guildId, track, offsetSeconds)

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
    startStream(guildId, session.track, target)
    if (wasPaused) players.get(guildId)?.pause()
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
  store.patch(guildId, {
    playback: 'paused',
    positionBase: session.positionBase + Date.now() - session.positionStartedAt,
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
