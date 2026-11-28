import { store } from './store.js'
import { bandwidth } from './bandwidth.js'
import { spectrum, demoLevels } from './spectrum.js'

export const demoGuilds = [
  { id: 'demo-northstar', name: 'Northstar Collective', icon: null, botPresent: true },
  { id: 'demo-latenight', name: 'Late Night Engineers', icon: null, botPresent: true },
  { id: 'demo-pixel', name: 'Pixel Garden', icon: null, botPresent: true },
  { id: 'demo-archived', name: 'The Green Room', icon: null, botPresent: false },
]

const channelSets = {
  'demo-northstar': ['Lounge', 'Focus Room', 'Deep Work', 'AFK'],
  'demo-latenight': ['General Voice', 'Pair Programming', 'Standup'],
  'demo-pixel': ['Studio', 'Critique', 'Coffee Break'],
  'demo-archived': ['Main Voice'],
}

const listeners = {
  Lounge: [
    { id: 'u1', name: 'mira', color: '#9FE6C6' },
    { id: 'u2', name: 'jonas', color: '#F2B46B' },
  ],
  'Focus Room': [{ id: 'u3', name: 'ilin', color: '#A8B7F2' }],
  'Deep Work': [],
  AFK: [{ id: 'u4', name: 'sol', color: '#E7A0B8' }],
  'General Voice': [{ id: 'u5', name: 'kai', color: '#9FE6C6' }],
  'Pair Programming': [
    { id: 'u6', name: 'ren', color: '#F2B46B' },
    { id: 'u7', name: 'dev', color: '#A8B7F2' },
  ],
  Standup: [],
  Studio: [{ id: 'u8', name: 'noa', color: '#E7A0B8' }],
  Critique: [],
  'Coffee Break': [{ id: 'u9', name: 'theo', color: '#9FE6C6' }],
  'Main Voice': [],
}

const demoTracks = [
  { title: 'Low Tide', author: 'Hana Voss', duration: 214, artwork: null, source: 'YouTube' },
  { title: 'Glasshouse', author: 'Aster & The Static', duration: 187, artwork: null, source: 'SoundCloud' },
  { title: 'Nocturne in Blue', author: 'Field Notes', duration: 263, artwork: null, source: 'Direct URL' },
  { title: 'Slow Signal', author: 'Mira K.', duration: 198, artwork: null, source: 'Spotify' },
]

function hash(value) {
  let h = 0
  for (let i = 0; i < value.length; i += 1) h = (h * 31 + value.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function demoChannels(guildId) {
  const names = channelSets[guildId] || ['General']
  return names.map((name, index) => ({
    id: `${guildId}:${index}`,
    name,
    position: index,
    users: listeners[name] || [],
  }))
}

export function demoResolve(input) {
  const lower = input.toLowerCase()
  const source = lower.includes('spotify')
    ? 'Spotify'
    : lower.includes('soundcloud')
      ? 'SoundCloud'
      : lower.includes('youtube') || lower.includes('youtu.be')
        ? 'YouTube'
        : 'Direct URL'
  const track = demoTracks[hash(input) % demoTracks.length]
  return { ...track, source, url: input, requested: input, demo: true }
}

export function demoSearch(query, limit = 8) {
  const needle = String(query || '').trim().toLowerCase()
  const matches = demoTracks.filter((track) => `${track.title} ${track.author}`.toLowerCase().includes(needle))
  const source = matches.length ? matches : demoTracks
  return source.slice(0, Math.max(1, Math.min(8, Number(limit) || 8))).map((track, index) => ({
    id: `demo-${index}`,
    url: `https://www.youtube.com/watch?v=demo-${index}`,
    title: track.title,
    channel: track.author,
    duration: track.duration,
    thumbnail: null,
    source: 'YouTube',
  }))
}

export function startDemoClock() {
  const timer = setInterval(() => {
    for (const [guildId, session] of store.entries()) {
      if (!session.demo || session.playback !== 'playing') continue
      // 48 kHz, stereo, 16-bit PCM: the same byte rate ffmpeg sends to Discord.
      bandwidth.record(guildId, 192000)
      const elapsed = (Date.now() - session.positionStartedAt + session.positionBase) / 1000
      if (session.track?.duration && elapsed >= session.track.duration) {
        if (session.queue.length) {
          const [next, ...rest] = session.queue
          store.patch(guildId, {
            track: next,
            queue: rest,
            positionBase: 0,
            positionStartedAt: Date.now(),
          })
        } else {
          store.patch(guildId, {
            playback: 'stopped',
            track: null,
            positionBase: 0,
            positionStartedAt: 0,
          })
        }
      }
    }
  }, 1000)
  timer.unref()
}

export function startDemoSpectrum() {
  const timer = setInterval(() => {
    for (const [guildId, session] of store.entries()) {
      if (!session.demo || session.playback !== 'playing') continue
      const seconds = Math.max(
        0,
        (Date.now() - session.positionStartedAt + session.positionBase) / 1000,
      )
      const seed = `${session.track?.title || 'relay'}|${session.track?.author || ''}`
      spectrum.setLevels(guildId, demoLevels(seed, seconds))
    }
  }, 120)
  timer.unref()
}
