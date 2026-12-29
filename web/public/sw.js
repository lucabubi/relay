const STATIC_CACHE = 'relay-static-v3'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000

const STATIC_ASSETS = [
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
]

function isFresh(response) {
  const at = Number(response.headers.get('x-sw-cached-at'))
  return Number.isFinite(at) && Date.now() - at < CACHE_TTL_MS
}

async function putWithTimestamp(cache, request, response) {
  const headers = new Headers(response.headers)
  headers.set('x-sw-cached-at', String(Date.now()))
  const stamped = new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
  await cache.put(request, stamped)
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('relay-static-') && key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Never intercept the API or the socket: live control must stay uncached.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) return

  // Navigations keep hitting the server so its auth redirect stays authoritative.
  if (request.mode === 'navigate') return

  const isStatic =
    url.pathname.startsWith('/assets/') || STATIC_ASSETS.includes(url.pathname)
  if (!isStatic) return

  event.respondWith(
    (async () => {
      const cache = await caches.open(STATIC_CACHE)
      const cached = await cache.match(request)
      if (cached && isFresh(cached)) return cached

      try {
        const response = await fetch(request)
        if (response.ok) {
          await putWithTimestamp(cache, request, response.clone())
        }
        return response
      } catch {
        // Network failed: serve stale cache if we have it.
        if (cached) return cached
        throw new Error('Network error and no cached response available')
      }
    })(),
  )
})
