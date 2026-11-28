import { Router } from 'express'
import { isDemo } from '../config.js'
import { demoSearch } from '../demo.js'
import { searchYouTube } from '../sourceResolver.js'
import { AppError, toErrorResponse } from '../errors.js'

const router = Router()
const asyncRoute = (fn) => (req, res) => fn(req, res).catch((error) => toErrorResponse(error, res))

const WINDOW_MS = 60_000
const MAX_REQUESTS = 20
const requests = new Map()

function assertCanSearch(req) {
  const key = req.ip || req.socket?.remoteAddress || 'unknown'
  const now = Date.now()
  const entry = requests.get(key) || { count: 0, startedAt: now, blockedUntil: 0 }
  if (now < entry.blockedUntil) {
    throw new AppError('Too many searches. Try again in a minute.', 429, 'TOO_MANY_SEARCHES')
  }
  if (now - entry.startedAt > WINDOW_MS) {
    entry.count = 0
    entry.startedAt = now
  }
  entry.count += 1
  if (entry.count > MAX_REQUESTS) {
    entry.blockedUntil = now + WINDOW_MS
    requests.set(key, entry)
    throw new AppError('Too many searches. Try again in a minute.', 429, 'TOO_MANY_SEARCHES')
  }
  requests.set(key, entry)
}

function readQuery(value) {
  if (typeof value !== 'string') throw new AppError('Type a search term first.')
  const query = value.trim()
  if (query.length < 2) throw new AppError('Type at least 2 characters to search.')
  if (query.length > 120) throw new AppError('Use no more than 120 characters to search.')
  if (/[\u0000-\u001f\u007f]/.test(query)) throw new AppError('Use plain text without line breaks.')
  return query
}

router.get('/', asyncRoute(async (req, res) => {
  const query = readQuery(req.query?.q)
  const requestedLimit = Number(req.query?.limit)
  const limit = Number.isFinite(requestedLimit)
    ? Math.max(1, Math.min(8, Math.floor(requestedLimit)))
    : 8
  assertCanSearch(req)

  // A closed browser tab should not leave a yt-dlp process searching.
  const controller = new AbortController()
  res.on('close', () => controller.abort())

  const results = isDemo
    ? demoSearch(query, limit)
    : await searchYouTube(query, limit, controller.signal)
  res.json({ results })
}))

export default router
