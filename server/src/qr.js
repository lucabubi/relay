import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { dataDir } from './db.js'
import { publicUrl } from './publicLink.js'
import { config } from './config.js'

const qrDir = path.join(dataDir, 'qr')
fs.mkdirSync(qrDir, { recursive: true })

const SPACE_BASE = 'https://huggingface-projects-qr-code-ai-art-generator.hf.space'
// Gradio queue API name from Space config (inference). Try both path styles.
const CALL_ENDPOINTS = [
  `${SPACE_BASE}/call/inference`,
  `${SPACE_BASE}/gradio_api/call/inference`,
]

// Fixed generation parameters. Prompt is selected randomly per generation.
const FIXED_PARAMS = {
  negativePrompt: 'ugly, disfigured, low quality, blurry, nsfw',
  guidanceScale: 7.5,
  controlnetConditioningScale: 1.2,
  strength: 0.9,
  useQrCodeAsInitImage: true,
  sampler: 'DPM++ Karras SDE',
}

// Prompts selected randomly for each QR generation.
export const QR_PROMPTS = [
  'A sky view of a colorful lakes and rivers flowing through the desert.',
  'Bright sunshine coming through the cracks of a wet, cave wall of big rocks.',
  'Sky view of highly aesthetic, ancient greek thermal baths  in beautiful nature.',
  'Aerial view of a magical turquoise ocean surrounding small tropical islands, crystal clear water and vibrant coral reefs.',
  'A beautiful enchanted forest with a small river flowing between mossy rocks, sunlight filtering through tall trees.',
  'Sky view of an ancient Mediterranean coastal village with white houses, blue rooftops and turquoise sea.',
  'A surreal landscape of golden sand dunes with a winding blue river crossing the desert under dramatic sunlight.',
  'An aerial view of beautiful Japanese gardens with koi ponds, red bridges, cherry blossom trees and peaceful pathways.',
  'Magical bioluminescent mushrooms glowing inside a mysterious dark forest, surrounded by lush green vegetation.',
  'Aerial view of spectacular Icelandic waterfalls cascading into a deep blue lagoon surrounded by volcanic rocks.',
  'Ancient Roman ruins surrounded by lush Mediterranean gardens, marble columns and warm golden sunlight.',
  'A breathtaking aerial view of a tropical rainforest with winding turquoise rivers and vibrant green vegetation.',
  'A mysterious underground crystal cave illuminated by glowing blue and purple crystals reflecting on a calm water surface.',
  'Sky view of a beautiful alpine lake surrounded by dramatic snow-covered mountains and colorful autumn forests.',
  'Sunlight illuminating a magnificent ancient temple hidden inside a dense tropical jungle, cinematic atmosphere.',
  'A surreal aerial landscape of colorful hot springs surrounded by mineral formations and steaming volcanic terrain.',
  'A beautiful underwater scene with sunlight rays penetrating crystal clear water, colorful coral formations and tropical fish.',
  'Sky view of ancient Greek thermal baths surrounded by lush gardens, turquoise pools, marble architecture and olive trees.',
  'Aerial view of a spectacular pink lake surrounded by white salt formations and golden desert landscapes, vibrant colors.',
  'A hidden paradise with a crystal clear waterfall flowing into a turquoise natural swimming pool surrounded by tropical plants.',
  'Ancient Greek architecture overlooking a beautiful Mediterranean coastline, marble columns, turquoise pools and lush vegetation.',
  'A magical forest covered in colorful autumn leaves, a small stream reflecting warm golden sunlight, cinematic atmosphere.',
  'A breathtaking aerial view of a volcanic island with black sand beaches, emerald green cliffs and bright turquoise ocean water.',
  'A magnificent ancient palace with intricate architecture surrounded by beautiful reflecting pools and colorful flower gardens.',
  'A surreal landscape with enormous floating islands covered in green forests, waterfalls cascading into the clouds, dreamy atmosphere.',
  'A breathtaking aerial view of colorful Mediterranean villages built along steep coastal cliffs overlooking a deep blue sea.',
  'A mysterious ancient underground temple illuminated by warm sunlight entering through openings in the rocky ceiling.',
  'A beautiful aerial view of winding turquoise rivers crossing a vibrant orange and red autumn forest, highly detailed landscape.',
  'A peaceful Japanese Zen garden with perfectly arranged rocks, moss, a small reflective pond and delicate cherry blossom trees.',
  'Sunbeams penetrating a dense tropical jungle canopy, illuminating giant leaves, exotic flowers and a small hidden waterfall.',
  'A surreal aerial view of a frozen lake with intricate ice patterns, surrounded by snow-covered pine forests and mountains.',
  'Beautiful ancient Roman thermal baths with turquoise water, elegant marble architecture, columns and lush green gardens.',
  'A spectacular landscape of colorful geothermal pools surrounded by mineral terraces, steam rising under warm morning sunlight.',
  'An enchanted cave filled with enormous glowing crystals, reflective underground lakes and magical blue light illuminating the walls.',
  'Aerial view of a magnificent river delta with intricate turquoise waterways flowing through lush tropical islands.',
  'A luxurious ancient Persian garden with symmetrical turquoise pools, colorful flowers, elegant fountains and intricate architecture.',
  'A breathtaking mountain landscape with a hidden alpine lake reflecting pink sunset clouds and dramatic snow-covered peaks.',
  'A magical underwater landscape with enormous coral formations, crystal clear turquoise water and beautiful sunlight rays from above.',
  'A magnificent ancient temple built on floating marble islands above a sea of clouds, enormous columns, waterfalls and golden sunlight.',
  'A surreal ancient city with enormous white marble arches, turquoise reflecting pools, intricate geometric architecture and lush hanging gardens.',
  'A breathtaking futuristic palace carved into massive sandstone cliffs, elegant bridges, waterfalls and glowing turquoise water.',
  'An impossible architectural masterpiece featuring giant circular staircases, floating marble platforms, symmetrical arches and beautiful gardens.',
  'An ancient forgotten city hidden inside a gigantic natural canyon, monumental temples, intricate stone bridges and lush vegetation.',
  'Perfect aerial view of a winding turquoise river flowing through a dense emerald green rainforest, intricate natural patterns and vibrant vegetation.',
  'Stunning aerial photography of a colorful coastline with crystal clear turquoise water, white sandy beaches and beautiful underwater coral formations.',
  'Aerial view of spectacular autumn forests surrounding a deep blue alpine lake, colorful trees reflected in perfectly calm water.',
  'Aerial view of extraordinary desert landscapes with winding emerald rivers, colorful mineral formations and enormous golden sand dunes.',
  'Spectacular aerial view of a tropical archipelago with hundreds of tiny green islands surrounded by crystal clear turquoise ocean water.',
  'An enchanted forest filled with enormous glowing mushrooms, magical blue butterflies, luminous flowers and mysterious streams of sparkling water.',
  'A magical crystal cave with enormous translucent purple and blue gemstones, glowing underground waterfalls and reflective turquoise pools.',
  'A surreal fantasy landscape with floating islands covered in colorful flowers, cascading waterfalls and luminous rivers beneath a violet sky.',
  'A mysterious magical garden with glowing turquoise ponds, giant luminous flowers, ancient stone statues and beautiful bioluminescent vegetation.',
  'A breathtaking fantasy landscape featuring a gigantic waterfall flowing through floating crystal mountains, glowing blue rivers and magical mist.',
  'A surreal landscape of winding rivers flowing through an enchanted forest, intricate organic patterns formed by giant roots, mossy rocks and colorful vegetation.',
  'A breathtaking tropical paradise featuring crystal clear turquoise lakes, emerald green forests, colorful coral formations and vibrant exotic flowers.',
  'An ancient Greek temple hidden inside a magnificent canyon, cinematic volumetric lighting illuminating marble columns, waterfalls and lush vegetation.',
  'Highly detailed aerial photography of a spectacular Mediterranean coastline, turquoise ocean water, white sandy beaches, green cliffs and natural rock formations.',
  'A magnificent symmetrical Japanese garden featuring perfectly balanced turquoise reflecting pools, ancient stone bridges, cherry blossom trees and elegant architecture.',
  'A magical underground crystal cave filled with rich environmental textures, colorful mineral formations, translucent gemstones, reflective water and glowing blue light.',
]

const DAY_MS = 24 * 60 * 60 * 1000
const GENERATION_TIMEOUT_MS = 100_000

function slugPath(slug) {
  // slug is already validated; keep it safe for filesystem.
  const safe = String(slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '')
  return path.join(qrDir, safe)
}

function metaPath(slug) { return `${slugPath(slug)}.json` }
function imagePath(slug) { return `${slugPath(slug)}.png` }

function readMeta(slug) {
  const file = metaPath(slug)
  if (!fs.existsSync(file)) return null
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

function writeMeta(slug, meta) {
  fs.mkdirSync(qrDir, { recursive: true })
  fs.writeFileSync(metaPath(slug), JSON.stringify(meta, null, 2))
}

function shouldAutoRetry(meta, hasImage) {
  const status = meta?.status
  if (status === 'pending') {
    // Stale pending (e.g. crash or server restart): allow recovery/retry.
    const startedAt = typeof meta?.startedAt === 'number' ? meta.startedAt : 0
    return !startedAt || Date.now() - startedAt > 2 * 60_000
  }
  if (hasImage) return false
  if (status === 'error') {
    const failedAt = typeof meta?.failedAt === 'number' ? meta.failedAt : 0
    // Backoff auto-retries to avoid hammering when Space is down/quota-limited.
    return Date.now() - failedAt > 60_000
  }
  return status !== 'ready'
}

function pickPrompt() {
  const index = Math.floor(Math.random() * QR_PROMPTS.length)
  return { prompt: QR_PROMPTS[index], promptIndex: index }
}

function randomSeed() {
  // Space seed slider range: -1..9999999999 (step 1). Use a random positive value.
  return crypto.randomInt(0, 10_000_000_000)
}

function lastRegenAtForUser(meta, userId) {
  if (!userId) return null
  const byUser = meta?.lastRegeneratedByUser
  if (byUser && typeof byUser === 'object' && typeof byUser[userId] === 'number') {
    return byUser[userId]
  }
  return null
}

export function getQrState(slug, userId = null) {
  const meta = readMeta(slug)
  const hasImage = fs.existsSync(imagePath(slug))
  if (!meta && !hasImage) {
    return { status: 'missing', imageAvailable: false, canRegenerate: false }
  }
  let status = meta?.status || (hasImage ? 'ready' : 'missing')
  // Recover from stale "pending" (e.g. server restart/crash during generation).
  // Keep the previous image usable if one exists.
  if (status === 'pending' && shouldAutoRetry(meta, hasImage)) {
    status = hasImage ? 'ready' : 'error'
  }
  const lastGeneratedAt = typeof meta?.lastGeneratedAt === 'number' ? meta.lastGeneratedAt : null
  const lastRegeneratedAt = lastRegenAtForUser(meta, userId)
  const nextRegenerateAt = lastRegeneratedAt ? lastRegeneratedAt + DAY_MS : null
  const cooldownActive = Boolean(nextRegenerateAt && Date.now() < nextRegenerateAt)
  // Regenerate existing QR: allowed once every 24h per user.
  // If there is no image yet (missing/error), allow generation/retry without cooldown.
  const canRegenerate = status !== 'pending'
    && ((hasImage && status === 'ready' && !cooldownActive) || (!hasImage && status !== 'pending'))
  return {
    status,
    imageAvailable: hasImage && status === 'ready',
    lastGeneratedAt,
    lastRegeneratedAt,
    nextRegenerateAt,
    canRegenerate,
    prompt: typeof meta?.prompt === 'string' ? meta.prompt : null,
    error: typeof meta?.error === 'string' ? meta.error : null,
  }
}

export function readQrImage(slug) {
  const file = imagePath(slug)
  if (!fs.existsSync(file)) return null
  return fs.readFileSync(file)
}

function hfHeaders(extra = {}) {
  const headers = { ...extra }
  const token = config.huggingFaceToken
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

async function fetchWithTimeout(url, options = {}, timeoutMs = GENERATION_TIMEOUT_MS) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function parseGradioError(payload) {
  if (!payload) return 'QR code generation failed.'
  if (typeof payload === 'string') return payload
  if (typeof payload?.error === 'string') return payload.error
  if (typeof payload?.message === 'string') return payload.message
  return 'QR code generation failed.'
}

async function generateViaGradio(content, prompt) {
  // Gradio queue flow: POST /call/inference -> {event_id}, then GET /call/inference/{event_id} (SSE)
  const body = {
    data: [
      content, // QR Code Content
      prompt, // Prompt
      FIXED_PARAMS.negativePrompt, // Negative Prompt
      FIXED_PARAMS.guidanceScale, // Guidance Scale
      FIXED_PARAMS.controlnetConditioningScale, // Controlnet Conditioning Scale
      FIXED_PARAMS.strength, // Strength
      randomSeed(), // Seed
      null, // Init Image (Optional)
      null, // QR Code Image (Optional)
      FIXED_PARAMS.useQrCodeAsInitImage, // Use QR code as init image
      FIXED_PARAMS.sampler, // Sampler
    ],
  }

  let post = null
  let callEndpoint = null
  let lastHttpError = null
  for (const endpoint of CALL_ENDPOINTS) {
    const res = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: hfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    }, 30000)
    if (res.ok) {
      post = res
      callEndpoint = endpoint
      break
    }
    const text = await res.text().catch(() => '')
    lastHttpError = { status: res.status, text }
    // Try alternate endpoint only on path mismatch.
    if (res.status !== 404) break
  }

  if (!post) {
    const status = lastHttpError?.status
    const text = lastHttpError?.text || ''
    const msg = text || `QR service returned HTTP ${status ?? 'unknown'}.`
    if (status === 429 || /quota|rate|limit/i.test(msg)) {
      const err = new Error('QR generation quota exceeded. Please try again later.')
      err.code = 'QR_QUOTA'
      throw err
    }
    if (status >= 500 || status === 503 || status === 404) {
      const err = new Error('QR generation service is currently unavailable. Please try again later.')
      err.code = 'QR_UNAVAILABLE'
      throw err
    }
    throw new Error(msg.slice(0, 200))
  }

  const postData = await post.json().catch(() => null)
  const eventId = postData?.event_id
  if (!eventId) throw new Error('QR generation service returned an invalid response.')

  // Read SSE stream for completion.
  const streamRes = await fetchWithTimeout(`${callEndpoint}/${encodeURIComponent(eventId)}`, {
    headers: hfHeaders({ Accept: 'text/event-stream' }),
  }, GENERATION_TIMEOUT_MS)

  if (!streamRes.ok) {
    throw new Error(`QR generation service is currently unavailable (HTTP ${streamRes.status}).`)
  }

  const text = await streamRes.text()
  // Parse SSE: look for "event: complete" followed by "data: ..."
  const lines = text.split(/\r?\n/)
  let currentEvent = null
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      const dataStr = line.slice(5).trim()
      if (currentEvent === 'complete') {
        let data
        try { data = JSON.parse(dataStr) } catch { data = null }
        // data is usually an array; first item is the image result
        const result = Array.isArray(data) ? data[0] : data
        // Prefer path over url: this Space sometimes returns a malformed url (e.g. /cal/file=...).
        const imageValue =
          (result && typeof result === 'object' && (result.path || result.url) ? (result.path || result.url) : null)
          || (typeof result === 'string' ? result : null)
          || (Array.isArray(result) ? (result[0]?.path || result[0]?.url || result[0]) : null)
          || (result && typeof result === 'object' && result.image ? (result.image.path || result.image.url || result.image) : null)
        const resolved = resolveImageUrl(typeof imageValue === 'string' ? imageValue : (imageValue?.path || imageValue?.url || imageValue?.name || null))
        if (!resolved) {
          console.warn('[qr] unexpected completion payload:', typeof dataStr === 'string' ? dataStr.slice(0, 500) : dataStr)
          throw new Error('QR generation completed but no image was returned.')
        }
        return { imageUrl: resolved }
      }
      if (currentEvent === 'error') {
        let data
        try { data = JSON.parse(dataStr) } catch { data = dataStr }
        const msg = parseGradioError(data)
        if (/quota|rate|limit|too many|exceeded/i.test(msg)) {
          const err = new Error('QR generation quota exceeded. Please try again later.')
          err.code = 'QR_QUOTA'
          throw err
        }
        const err = new Error(msg || 'QR code generation failed.')
        err.code = 'QR_UNAVAILABLE'
        throw err
      }
    }
  }

  // Some Gradio responses include a JSON error payload without an explicit event name.
  if (/"error"/i.test(text)) {
    console.warn('[qr] generation stream ended without complete event:', text.slice(0, 500))
  }
  throw new Error('QR generation timed out or did not complete. Please try again.')
}

function resolveImageUrl(value) {
  if (!value) return null
  if (typeof value === 'object') value = value.path || value.url || value.name || null
  if (typeof value !== 'string' || !value) return null

  // Normalize any Gradio file reference. This also repairs malformed absolute URLs
  // like ".../cal/file=/tmp/gradio/..." returned by this Space.
  const fileMatch = value.match(/(?:^|https?:\/\/[^\s]+?)(?:\/gradio_api)?\/file=(.+)$/)
    || value.match(/(?:^|\/)file=(.+)$/)
  if (fileMatch) {
    const filePath = fileMatch[1].startsWith('/') ? fileMatch[1] : `/${fileMatch[1]}`
    return `${SPACE_BASE}/gradio_api/file=${filePath}`
  }

  if (value.startsWith('http://') || value.startsWith('https://')) return value

  // Bare local path from Gradio (e.g. /tmp/gradio/...). Keep leading slash after '='.
  const filePath = value.startsWith('/') ? value : `/${value}`
  return `${SPACE_BASE}/gradio_api/file=${filePath}`
}

async function downloadImage(url) {
  // The generated file is hosted on the same Space; include token when configured.
  const attempts = []
  const push = (value) => { if (value && !attempts.includes(value)) attempts.push(value) }
  push(url)
  // Fallback for Gradio endpoint differences.
  if (typeof url === 'string' && url.includes('/gradio_api/file=')) {
    push(url.replace('/gradio_api/file=', '/file='))
  } else if (typeof url === 'string' && url.includes('/file=')) {
    push(url.replace('/file=', '/gradio_api/file='))
  }

  let lastStatus = null
  for (const candidate of attempts) {
    const res = await fetchWithTimeout(candidate, { headers: hfHeaders() }, 30000)
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer())
      if (!buf.length) throw new Error('Generated QR code image was empty.')
      return buf
    }
    lastStatus = res.status
    // Try fallback only on path mismatch / auth-gated file route variants.
    if (![401, 403, 404].includes(res.status)) break
  }
  throw new Error(`Could not download the generated QR code image (HTTP ${lastStatus ?? 'unknown'}).`)
}

const inFlight = new Map()

export async function generateQrForSlug(slug, guildId, session, { force = false, userId = null } = {}) {
  const safeSlug = String(slug || '').trim().toLowerCase()
  if (!safeSlug) throw new Error('Missing slug.')
  const existing = readMeta(safeSlug)
  const hasImage = fs.existsSync(imagePath(safeSlug))

  if (!force && hasImage && existing?.status === 'ready') {
    return getQrState(safeSlug, userId)
  }
  const lastRegeneratedAt = lastRegenAtForUser(existing, userId)
  // Enforce 24h cooldown only when regenerating an already-existing QR image.
  if (force && hasImage && lastRegeneratedAt && Date.now() - lastRegeneratedAt < DAY_MS) {
    const err = new Error('You can regenerate this QR code only once every 24 hours.')
    err.code = 'QR_RATE_LIMIT'
    err.status = 429
    throw err
  }
  if (inFlight.has(safeSlug)) {
    await inFlight.get(safeSlug).catch(() => null)
    return getQrState(safeSlug, userId)
  }

  const job = (async () => {
    const { prompt, promptIndex } = pickPrompt()
    const previousByUser = (existing?.lastRegeneratedByUser && typeof existing.lastRegeneratedByUser === 'object')
      ? { ...existing.lastRegeneratedByUser }
      : {}
    const pending = {
      status: 'pending',
      slug: safeSlug,
      guildId,
      prompt,
      promptIndex,
      startedAt: Date.now(),
      lastGeneratedAt: existing?.lastGeneratedAt || null,
      generatedAt: existing?.generatedAt || null,
      lastRegeneratedByUser: previousByUser,
      error: null,
    }
    writeMeta(safeSlug, pending)
    try {
      const targetUrl = publicUrl(guildId, session)
      const { imageUrl } = await generateViaGradio(targetUrl, prompt)
      const image = await downloadImage(imageUrl)
      fs.mkdirSync(qrDir, { recursive: true })
      fs.writeFileSync(imagePath(safeSlug), image)
      if (force && userId) {
        previousByUser[userId] = Date.now()
      }
      const ready = {
        status: 'ready',
        slug: safeSlug,
        guildId,
        prompt,
        promptIndex,
        startedAt: pending.startedAt,
        generatedAt: Date.now(),
        lastGeneratedAt: Date.now(),
        lastRegeneratedByUser: previousByUser,
        targetUrl,
        error: null,
      }
      writeMeta(safeSlug, ready)
      return getQrState(safeSlug, userId)
    } catch (error) {
      const failed = {
        ...pending,
        status: 'error',
        failedAt: Date.now(),
        error: error?.message || 'QR code generation failed.',
        errorCode: error?.code || null,
      }
      // Preserve previous ready image if any (shouldn't happen on first gen, but safe)
      if (hasImage && existing?.status === 'ready') {
        failed.status = 'ready'
        failed.lastGeneratedAt = existing.lastGeneratedAt
        failed.lastRegeneratedByUser = existing.lastRegeneratedByUser || {}
        failed.generatedAt = existing.generatedAt || null
        failed.error = error?.message || 'Could not regenerate QR code.'
        failed.keptPrevious = true
      }
      writeMeta(safeSlug, failed)
      throw error
    } finally {
      inFlight.delete(safeSlug)
    }
  })()

  inFlight.set(safeSlug, job)
  return job
}

export function triggerQrGeneration(slug, guildId, session, options) {
  const safeSlug = String(slug || '').trim().toLowerCase()
  if (!safeSlug) return
  // Fire and forget; state is persisted to disk.
  void generateQrForSlug(safeSlug, guildId, session, options).catch((error) => {
    console.warn(`[qr] generation failed for ${safeSlug}: ${error?.message || error}`)
  })
}

export function hasQrImage(slug) {
  return fs.existsSync(imagePath(String(slug || '').trim().toLowerCase()))
}
