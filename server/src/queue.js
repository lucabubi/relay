import { randomBytes } from 'node:crypto'
import { isDemo } from './config.js'
import { demoResolve } from './demo.js'
import { describePlaylist, describeSource } from './sourceResolver.js'
import { store } from './store.js'

const LOADING_TITLE = 'Loading title…'

function newId() {
  return randomBytes(8).toString('hex')
}

export function createQueueItem(input) {
  const url = String(input || '').trim()
  if (isDemo) {
    const { title, author, source, duration } = demoResolve(url)
    return { id: newId(), url, title, author, source, duration }
  }
  return { id: newId(), url, title: LOADING_TITLE, author: '', source: '', duration: 0 }
}

export function isLoadingTitle(item) {
  return !item?.title || item.title === LOADING_TITLE
}

// Queue links can be playlists. Every song becomes an item, including the
// first one: unlike Play, Queue never replaces the current track.
export async function createQueueItems(input) {
  if (isDemo) return [createQueueItem(input)]
  const entries = await describePlaylist(input)
  return entries.map((entry) => {
    const item = createQueueItem(entry.url)
    if (entry.title) item.title = entry.title
    if (entry.author) item.author = entry.author
    if (entry.duration) item.duration = entry.duration
    if (entry.source) item.source = entry.source
    return item
  })
}

export async function enrichQueueItem(guildId, item) {
  if (isDemo || !item?.id) return
  let meta
  try {
    meta = await describeSource(item.url)
  } catch {
    return
  }
  const session = store.peek(guildId)
  if (!session?.queue.some((entry) => entry.id === item.id)) return
  store.patch(guildId, {
    queue: session.queue.map((entry) => (entry.id === item.id ? { ...entry, ...meta } : entry)),
  })
}

export function moveQueueItem(queue, from, to) {
  const next = [...queue]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}
