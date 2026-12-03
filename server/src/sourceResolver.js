import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import ytdlp from 'yt-dlp-exec'
import { AppError } from './errors.js'
import dotenv from 'dotenv'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')

dotenv.config({ path: path.join(root, '.env') })

const env = process.env

const AUDIO_FILE = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|webm|mp4|m4v)(\?|#|$)/i
const SPOTIFY = /https?:\/\/(?:open\.)?spotify\.com\/(track|album|playlist)\//i

export const LOAD_TIMEOUT_MS = 60_000
export const LOAD_TIMEOUT_MESSAGE = 'Loading took too long. Try again or use a shorter link.'
const SEARCH_TIMEOUT_MS = 12_000
const SEARCH_FAILURE_MESSAGE = 'Search is unavailable right now. Try again or paste a link.'
const MAX_PLAYLIST = 200

// socketTimeout is SECONDS for yt-dlp; retries and extractor retries are kept
// low so a single stubborn link cannot eat the whole load budget.
function baseFlags() {
  return {
    noWarnings: true,
    skipDownload: true,
    socketTimeout: 5,
    retries: 0,
    extractorRetries: 0,
    jsRuntimes: 'node',
    remoteComponents: 'ejs:github',
    ...(env.YTDLP_COOKIES ? { cookies: env.YTDLP_COOKIES } : {}),
  }
}

function fileName(raw) {
  try {
    return decodeURIComponent(path.basename(new URL(raw).pathname))
  } catch {
    return path.basename(raw)
  }
}

export function killTree(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    // The process already exited.
  }
}

// ---------------------------------------------------------------------------
// YouTube playback files
//
// googlevideo.com answers ffmpeg's own requests with 403, even for URLs that
// yt-dlp itself downloads fine. So YouTube tracks are downloaded by yt-dlp into
// a temp file and ffmpeg reads that local file (which also makes seeking
// instant). The controller owns each file's lifetime and deletes it.
// ---------------------------------------------------------------------------
const YTDLP_BIN = env.YTDLP_BIN
  ? path.resolve(root, env.YTDLP_BIN)
  : path.join(
    root,
    'node_modules',
    'yt-dlp-exec',
    'bin',
    process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp',
  )

// A dedicated subfolder, and only files with our own name pattern are ever
// deleted from it, so a custom RELAY_TMP_DIR can never lose unrelated files.
const TEMP_DIR = path.resolve(env.RELAY_TMP_DIR || os.tmpdir(), 'relay-audio')
const TEMP_NAME = /^track-[\w-]+-\d+\./
const MAX_TRACK_MB = Number(env.RELAY_MAX_TRACK_MB) || 200
let downloadSeq = 0

function isGoogleVideo(raw) {
  try {
    return /(^|\.)googlevideo\.com$/i.test(new URL(raw).hostname)
  } catch {
    return false
  }
}

function removeByPrefix(prefix) {
  try {
    for (const name of fs.readdirSync(TEMP_DIR)) {
      if (name.startsWith(`${prefix}.`)) fs.rmSync(path.join(TEMP_DIR, name), { force: true })
    }
  } catch {
    // The folder does not exist yet: nothing to remove.
  }
}

// Deletes a downloaded track and any partial files yt-dlp left next to it.
export function removeTrackFile(file) {
  if (!file) return
  const name = path.basename(file)
  if (!TEMP_NAME.test(name)) return
  removeByPrefix(name.split('.')[0])
}

// Deletes our leftover files. At startup (no maxAgeMs) it removes all of them,
// which clears whatever a crash or restart left behind. Later it only removes
// old files that are not in `keep` (a Set of file names still in use).
export function sweepTempAudio({ keep = new Set(), maxAgeMs = 0 } = {}) {
  try {
    fs.mkdirSync(TEMP_DIR, { recursive: true })
    const now = Date.now()
    for (const name of fs.readdirSync(TEMP_DIR)) {
      if (!TEMP_NAME.test(name) || keep.has(name)) continue
      const full = path.join(TEMP_DIR, name)
      if (maxAgeMs && now - fs.statSync(full).mtimeMs < maxAgeMs) continue
      fs.rmSync(full, { force: true })
    }
  } catch (error) {
    console.error('[relay][tmp] cleanup failed:', error.message)
  }
}

// Downloads the best audio of a YouTube page into the temp folder and returns
// the file path. Aborting `signal` kills yt-dlp and removes the partial file.
export async function downloadAudio(pageUrl, guildId, signal) {
  fs.mkdirSync(TEMP_DIR, { recursive: true })
  const prefix = `track-${String(guildId).replace(/[^\w-]/g, '_')}-${++downloadSeq}`
  const args = [
    '--no-warnings',
    '--no-progress',
    '--no-playlist',
    '--no-simulate',
    '--no-mtime',
    '--socket-timeout', '10',
    '--js-runtimes', 'node',
    '--remote-components', 'ejs:github',
    ...(env.YTDLP_COOKIES ? ['--cookies', env.YTDLP_COOKIES] : []),
    // Live streams never end and huge files would fill the disk: skip both.
    '--match-filter', '!is_live',
    '--max-filesize', `${MAX_TRACK_MB}M`,
    '-f', 'bestaudio/best',
    '-P', TEMP_DIR,
    '-o', `${prefix}.%(ext)s`,
    '--print', 'after_move:filepath',
    pageUrl,
  ]
  const child = spawn(YTDLP_BIN, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  })
  let out = ''
  let err = ''
  child.stdout.on('data', (chunk) => { out += String(chunk) })
  child.stderr.on('data', (chunk) => { err = (err + String(chunk)).slice(-2000) })

  const onAbort = () => killTree(child)
  if (signal?.aborted) onAbort()
  else signal?.addEventListener('abort', onAbort, { once: true })

  try {
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (exitCode) => resolve(exitCode))
    })
    if (signal?.aborted) throw new AppError(LOAD_TIMEOUT_MESSAGE, 504, 'LOAD_TIMEOUT')
    if (code !== 0) {
      const lines = err.split('\n').map((line) => line.trim()).filter(Boolean)
      const detail = lines.filter((line) => line.startsWith('ERROR:')).pop() || lines.pop() || ''
      throw new AppError(
        `This link could not be opened. Check that it is public and supported. ${detail}`.trim(),
        422,
      )
    }
    let file = out.trim().split('\n').pop()?.trim()
    if (!file || !fs.existsSync(file)) {
      const found = fs.readdirSync(TEMP_DIR)
        .find((name) => name.startsWith(`${prefix}.`) && !/\.(part|ytdl)$/.test(name))
      file = found ? path.join(TEMP_DIR, found) : null
    }
    if (!file) {
      throw new AppError(
        `This track could not be downloaded. Live streams and files over ${MAX_TRACK_MB} MB are not supported.`,
        422,
      )
    }
    return file
  } catch (error) {
    removeByPrefix(prefix)
    if (error instanceof AppError) throw error
    throw new AppError(`yt-dlp could not run: ${error.message}`, 500)
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

async function runYtdlp(
  target,
  flags,
  signal,
  timeoutMs = LOAD_TIMEOUT_MS,
  failureMessage = 'This link could not be opened. Check that it is public and supported.',
) {
  const child = ytdlp.exec(target, flags, {
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
    maxBuffer: 16 * 1024 * 1024,
    detached: process.platform !== 'win32',
  })
  const onAbort = () => killTree(child)
  if (signal?.aborted) onAbort()
  else signal?.addEventListener('abort', onAbort, { once: true })

  try {
    const { stdout } = await child
    return String(stdout).startsWith('{') ? JSON.parse(stdout) : String(stdout)
  } catch (error) {
    killTree(child)
    if (
      error.timedOut
      || error.killed
      || error.signal === 'SIGKILL'
      || signal?.aborted
      || error.code === 'ABORT_ERR'
      || error.isCanceled
    ) {
      throw new AppError(
        failureMessage === SEARCH_FAILURE_MESSAGE
          ? 'Search took too long. Try again or paste a link.'
          : LOAD_TIMEOUT_MESSAGE,
        504,
        'LOAD_TIMEOUT',
      )
    }
    const text = String(error?.stderr || error?.message || '')
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
    const detail = lines.filter((l) => l.startsWith('ERROR:')).pop()
      || lines.filter((l) => l !== 'null').pop()
    throw new AppError(
      `${failureMessage} ${detail || ''}`.trim(),
      422,
      failureMessage === SEARCH_FAILURE_MESSAGE ? 'SEARCH_FAILED' : null,
    )
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

function ytdlpInfo(target, options, signal, timeoutMs = LOAD_TIMEOUT_MS, failureMessage) {
  return runYtdlp(target, { ...baseFlags(), ...options }, signal, timeoutMs, failureMessage)
}

function pickArtwork(info) {
  if (info.thumbnail) return info.thumbnail
  const thumbs = info.thumbnails
  if (Array.isArray(thumbs) && thumbs.length) return thumbs[thumbs.length - 1].url
  return null
}

function label(info, target) {
  const extractor = String(info?.extractor_key || info?.extractor || '')
  if (/youtube/i.test(extractor)) return 'YouTube'
  if (/soundcloud/i.test(extractor)) return 'SoundCloud'
  if (/spotify/i.test(extractor)) return 'Spotify'
  if (/twitch/i.test(extractor)) return 'Twitch'
  if (/vimeo/i.test(extractor)) return 'Vimeo'
  if (/bandcamp/i.test(extractor)) return 'Bandcamp'
  if (target.startsWith('ytsearch')) return 'YouTube search'
  return extractor || 'Web'
}

function playlistEntries(info, target) {
  if (info?._type !== 'playlist' || !Array.isArray(info.entries) || !info.entries.length) return []
  const entries = info.entries.filter(Boolean)
  if (entries.length > MAX_PLAYLIST) {
    throw new AppError(
      `This playlist has ${entries.length} songs. The maximum is ${MAX_PLAYLIST}.`,
      422,
      'PLAYLIST_TOO_LONG',
    )
  }
  return entries
}

function entryUrl(entry) {
  const url = entry?.webpage_url || entry?.url
  if (typeof url === 'string' && /^https?:\/\//.test(url)) return url
  const extractor = String(entry?.extractor_key || entry?.ie_key || entry?.extractor || '')
  if (entry?.id && /youtube/i.test(extractor)) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(entry.id)}`
  }
  return null
}

function entryMeta(entry, source) {
  return {
    url: entryUrl(entry),
    title: entry?.title || '',
    author: entry?.uploader || entry?.channel || entry?.artist || entry?.creator || '',
    duration: Number(entry?.duration || 0),
    source,
  }
}

// Metadata only. The fixed ytsearch prefix keeps the request on YouTube and
// never resolves a playable stream, so it is safe for an autocomplete request.
export async function searchYouTube(query, limit = 8, signal) {
  const q = String(query || '').trim()
  if (!q) throw new AppError('Type a search term first.')
  const count = Math.max(1, Math.min(8, Number(limit) || 8))
  const info = await ytdlpInfo(
    `ytsearch${count}:${q}`,
    {
      dumpSingleJson: true,
      flatPlaylist: true,
      yesPlaylist: true,
    },
    signal,
    SEARCH_TIMEOUT_MS,
    SEARCH_FAILURE_MESSAGE,
  )
  return (info?.entries || [])
    .filter(Boolean)
    .slice(0, count)
    .map((entry) => ({
      id: entry.id || null,
      url: entryUrl(entry),
      title: String(entry.title || ''),
      channel: String(entry.channel || entry.uploader || entry.artist || entry.creator || ''),
      duration: Number(entry.duration || 0),
      thumbnail: pickArtwork(entry),
      source: 'YouTube',
    }))
    .filter((item) => item.url && item.title)
}

async function extract(target, meta = {}, depth = 0, signal) {
  // A flat pass enumerates playlists cheaply, then only the first song needs a
  // full resolution. The rest keep their metadata and are resolved when played.
  const info = await ytdlpInfo(target, {
    dumpSingleJson: true,
    flatPlaylist: true,
    yesPlaylist: true,
  }, signal)
  const entries = playlistEntries(info, target)
  const source = meta.source || label(info, target)

  if (entries.length && depth < 2) {
    const firstUrl = entryUrl(entries[0])
    if (firstUrl) {
      const primary = await extract(
        firstUrl,
        {
          ...meta,
          title: entries[0].title || meta.title,
          author: entries[0].uploader || entries[0].channel || meta.author,
          duration: entries[0].duration || meta.duration,
          requested: meta.requested || target,
          source,
        },
        depth + 1,
        signal,
      )
      const playlist = entries
        .slice(1)
        .map((entry) => entryMeta(entry, source))
        .filter((entry) => entry.url)
      return { ...primary, playlist }
    }
  }

  let streamUrl
  let streamInfo = null
  try {
    streamInfo = await ytdlpInfo(target, { dumpSingleJson: true, format: 'bestaudio/best' }, signal)
    streamUrl = streamInfo?.url
    if (!streamUrl && Array.isArray(streamInfo?.requested_downloads)) {
      streamUrl = streamInfo.requested_downloads[0]?.url
    }
  } catch {
    try {
      const output = await ytdlpInfo(target, { getUrl: true, format: 'bestaudio/best' }, signal)
      streamUrl = String(output).trim().split('\n')[0]
    } catch {
      streamUrl = info?.url
    }
  }
  if (!streamUrl) {
    throw new AppError('A playable audio stream was not found for this link.', 422)
  }

  const headers = {}
  const rawHeaders = streamInfo?.http_headers || info?.http_headers || {}
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (['User-Agent', 'Referer', 'Origin', 'Cookie'].includes(key)) headers[key] = value
  }
  // YouTube/CDNs reject requests without a browser-like User-Agent. Guarantee
  // one even when yt-dlp did not provide headers (e.g. direct URLs).
  if (!headers['User-Agent']) {
    headers['User-Agent'] =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  }

  // YouTube streams (googlevideo.com) cannot be opened by ffmpeg directly, so
  // the controller downloads them from the page URL instead. This also covers
  // Spotify tracks, which are resolved through a YouTube search.
  let pageUrl = null
  if (isGoogleVideo(streamUrl)) {
    pageUrl = streamInfo?.webpage_url
      || info?.webpage_url
      || (/^https?:\/\//i.test(target) ? target : null)
  }

  return {
    url: streamUrl,
    pageUrl,
    title: meta.title || info?.title || meta.query || target,
    author:
      meta.author ||
      info?.uploader ||
      info?.channel ||
      info?.artist ||
      info?.creator ||
      '',
    duration: Number(meta.duration || info?.duration || 0),
    artwork: pickArtwork(info || {}),
    source: meta.source || label(info, target),
    requested: meta.requested || target,
    headers,
  }
}

async function spotifyInfo(url, signal) {
  let title
  let artwork
  try {
    const response = await fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`,
      { signal },
    )
    if (!response.ok) throw new Error('oEmbed failed')
    const data = await response.json()
    title = String(data.title || '').replace(/\s+by\s+/i, ' - ')
    artwork = data.thumbnail_url || null
  } catch {
    throw new AppError(
      'That Spotify link could not be read. Use a public track link, or paste a YouTube or direct audio link.',
      422,
    )
  }
  if (!title) throw new AppError('That Spotify link has no readable title.', 422)
  return { title, artwork }
}

async function fromSpotify(url, signal) {
  const { title, artwork } = await spotifyInfo(url, signal)
  const track = await extract(`ytsearch1:${title}`, {
    query: title,
    requested: url,
    source: 'Spotify',
    author: title.includes(' - ') ? title.split(' - ')[1] : '',
  }, 0, signal)
  return { ...track, artwork: track.artwork || artwork, title: title.split(' - ')[0] }
}

export async function resolveSource(input, signal) {
  const raw = String(input || '').trim()
  if (!raw) throw new AppError('Paste a link or a search term first.')

  if (signal?.aborted) throw new AppError(LOAD_TIMEOUT_MESSAGE, 504, 'LOAD_TIMEOUT')

  if (AUDIO_FILE.test(raw)) {
    return {
      url: raw,
      title: fileName(raw),
      author: '',
      duration: 0,
      artwork: null,
      source: 'Direct URL',
      requested: raw,
      headers: {},
    }
  }

  const spotifyKind = SPOTIFY.exec(raw)?.[1]?.toLowerCase()
  if (spotifyKind === 'playlist' || spotifyKind === 'album') {
    try {
      return await extract(raw, {}, 0, signal)
    } catch (error) {
      if (error.code === 'PLAYLIST_TOO_LONG' || error.code === 'LOAD_TIMEOUT') throw error
      throw new AppError(
        'Spotify playlists and albums need a public playlist link from a service Relay can read, such as YouTube, SoundCloud or Bandcamp.',
        422,
        'SPOTIFY_PLAYLIST_UNSUPPORTED',
      )
    }
  }
  if (SPOTIFY.test(raw)) return fromSpotify(raw, signal)

  if (!/^https?:\/\//i.test(raw)) {
    return extract(`ytsearch1:${raw}`, { query: raw, requested: raw }, 0, signal)
  }

  return extract(raw, {}, 0, signal)
}

// Metadata only — used for queued songs so the list shows a title without
// resolving a playable stream or waiting on ffmpeg.
export async function describeSource(input, signal) {
  const raw = String(input || '').trim()
  if (!raw) throw new AppError('Paste a link or a search term first.')

  if (AUDIO_FILE.test(raw)) {
    return {
      title: fileName(raw),
      author: '',
      duration: 0,
      artwork: null,
      source: 'Direct URL',
    }
  }

  if (SPOTIFY.test(raw)) {
    const { title, artwork } = await spotifyInfo(raw, signal)
    return {
      title: title.split(' - ')[0],
      author: title.includes(' - ') ? title.split(' - ')[1] : '',
      duration: 0,
      artwork,
      source: 'Spotify',
    }
  }

  const search = !/^https?:\/\//i.test(raw)
  const target = search ? `ytsearch1:${raw}` : raw
  try {
    const info = await ytdlpInfo(target, {
      dumpSingleJson: true,
      flatPlaylist: true,
      playlistItems: '1',
    }, signal)
    const source = label(info, target)
    const entries = info?._type === 'playlist' && Array.isArray(info.entries)
      ? info.entries.filter(Boolean)
      : []
    const primary = entries.length ? entries[0] : info || {}
    return {
      title: primary.title || (search ? raw : '') || 'Queued link',
      author: primary.uploader || primary.channel || primary.artist || primary.creator || '',
      duration: Number(primary.duration || 0),
      artwork: pickArtwork(entries.length ? primary : info || {}),
      source,
    }
  } catch {
    // A search term is already readable. An unreadable URL stays a URL in the
    // queue data, but never in the visible label.
    return {
      title: search ? raw : 'Queued link',
      author: '',
      duration: 0,
      artwork: null,
      source: search ? 'YouTube search' : 'Web',
    }
  }
}

// Metadata-only expansion for the Queue button: every song in a playlist
// becomes a queue item, including the first one. No stream is resolved here.
export async function describePlaylist(input, signal) {
  const raw = String(input || '').trim()
  if (!raw) throw new AppError('Paste a link or a search term first.')

  if (signal?.aborted) throw new AppError(LOAD_TIMEOUT_MESSAGE, 504, 'LOAD_TIMEOUT')

  if (AUDIO_FILE.test(raw)) {
    return [{ url: raw, title: fileName(raw), author: '', duration: 0, source: 'Direct URL' }]
  }

  const spotifyKind = SPOTIFY.exec(raw)?.[1]?.toLowerCase()
  if (spotifyKind === 'playlist' || spotifyKind === 'album') {
    try {
      const info = await ytdlpInfo(raw, {
        dumpSingleJson: true,
        flatPlaylist: true,
        yesPlaylist: true,
      }, signal)
      const entries = playlistEntries(info, raw)
      if (entries.length) {
        return entries.map((entry) => entryMeta(entry, 'Spotify')).filter((entry) => entry.url)
      }
    } catch (error) {
      if (error.code === 'PLAYLIST_TOO_LONG' || error.code === 'LOAD_TIMEOUT') throw error
    }
    throw new AppError(
      'Spotify playlists and albums need a public playlist link from a service Relay can read, such as YouTube, SoundCloud or Bandcamp.',
      422,
      'SPOTIFY_PLAYLIST_UNSUPPORTED',
    )
  }

  const search = !/^https?:\/\//i.test(raw)
  const target = search ? `ytsearch1:${raw}` : raw
  try {
    const info = await ytdlpInfo(target, {
      dumpSingleJson: true,
      flatPlaylist: true,
      yesPlaylist: true,
    }, signal)
    const entries = playlistEntries(info, target)
    if (entries.length) {
      const source = label(info, target)
      return entries.map((entry) => entryMeta(entry, source)).filter((entry) => entry.url)
    }
  } catch (error) {
    if (error.code === 'PLAYLIST_TOO_LONG' || error.code === 'LOAD_TIMEOUT') throw error
  }

  const meta = await describeSource(raw, signal)
  return [{
    url: raw,
    title: meta.title,
    author: meta.author,
    duration: meta.duration,
    source: meta.source,
  }]
}
