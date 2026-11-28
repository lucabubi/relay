import { useEffect, useRef, useState } from 'react'
import { request } from './api.js'

const DEBOUNCE_MS = 1000
const MIN_QUERY_LENGTH = 2
const CACHE_LIMIT = 40
const CACHE_TTL = 5 * 60_000
const cache = new Map()

export function looksLikeLink(value) {
  return /^https?:\/\//i.test(String(value || '').trim())
}

function cacheKey(value) {
  return value.trim().toLowerCase()
}

function readCache(key) {
  const hit = cache.get(key)
  if (!hit) return null
  if (Date.now() - hit.at > CACHE_TTL) {
    cache.delete(key)
    return null
  }
  return hit.results
}

function writeCache(key, results) {
  cache.delete(key)
  cache.set(key, { at: Date.now(), results })
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value)
}

// Debounces typed terms, cancels the previous request and ignores late replies.
// Links go straight to Play/Queue and never start a search.
export default function useSongSearch(value, enabled) {
  const [state, setState] = useState({ status: 'idle', results: [], message: '' })
  const requestIdRef = useRef(0)
  const controllerRef = useRef(null)

  useEffect(() => {
    const id = ++requestIdRef.current
    controllerRef.current?.abort()
    controllerRef.current = null

    const text = String(value || '').trim()
    if (!enabled || text.length < MIN_QUERY_LENGTH || looksLikeLink(text)) {
      setState({ status: 'idle', results: [], message: '' })
      return undefined
    }

    const key = cacheKey(text)
    const cached = readCache(key)
    if (cached) {
      setState({ status: 'success', results: cached, message: '' })
      return undefined
    }

    // Keep the menu closed during the debounce window; only show progress once
    // the search actually starts.
    setState({ status: 'waiting', results: [], message: '' })

    let controller = null
    const timer = setTimeout(() => {
      controller = new AbortController()
      controllerRef.current = controller
      setState({ status: 'searching', results: [], message: '' })
      request(`/search?q=${encodeURIComponent(text)}`, { signal: controller.signal })
        .then((data) => {
          if (id !== requestIdRef.current) return
          const results = Array.isArray(data?.results) ? data.results : []
          writeCache(key, results)
          setState({ status: 'success', results, message: '' })
        })
        .catch((error) => {
          if (id !== requestIdRef.current || error?.name === 'AbortError') return
          setState({
            status: 'error',
            results: [],
            message: error?.message || 'Search failed. Paste a link instead.',
          })
        })
    }, DEBOUNCE_MS)

    return () => {
      requestIdRef.current += 1
      clearTimeout(timer)
      controller?.abort()
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }, [value, enabled])

  useEffect(() => () => controllerRef.current?.abort(), [])

  return state
}
