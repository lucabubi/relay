import fs from 'node:fs'
import path from 'node:path'
import { dataDir } from './db.js'

const settingsDir = path.join(dataDir, 'settings')
fs.mkdirSync(settingsDir, { recursive: true })

// Slugs are globally unique so `/public/<slug>` always resolves to one server.
// The index is rebuilt from disk at startup and kept in sync on every write.
const slugOwners = new Map()
const guildSlugs = new Map()

function settingsPath(guildId) {
  return path.join(settingsDir, `${guildId}.json`)
}

function readSlug(value) {
  if (typeof value !== 'string') return null
  const slug = value.trim().toLowerCase()
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug)) return null
  if (slug.includes('--')) return null
  return slug
}

function readSettings(guildId) {
  const file = settingsPath(guildId)
  if (!fs.existsSync(file)) return null
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!parsed || typeof parsed !== 'object') return null
    return {
      controls: parsed.controls && typeof parsed.controls === 'object' ? parsed.controls : null,
      publicListing: Boolean(parsed.publicListing),
      publicSlug: readSlug(parsed.publicSlug),
    }
  } catch {
    return null
  }
}

function indexSlug(guildId, slug) {
  const previous = guildSlugs.get(guildId)
  if (previous && slugOwners.get(previous) === guildId) slugOwners.delete(previous)
  if (slug) {
    guildSlugs.set(guildId, slug)
    slugOwners.set(slug, guildId)
  } else {
    guildSlugs.delete(guildId)
  }
}

function buildSlugIndex() {
  for (const guildId of listPersistedGuildIds()) {
    const persisted = readSettings(guildId)
    indexSlug(guildId, persisted?.publicSlug || null)
  }
}

export function loadPersistedSettings(guildId) {
  return readSettings(guildId)
}

export function savePersistedSettings(guildId, { controls, publicListing, publicSlug }) {
  const slug = readSlug(publicSlug)
  fs.mkdirSync(settingsDir, { recursive: true })
  fs.writeFileSync(
    settingsPath(guildId),
    JSON.stringify({ controls, publicListing, publicSlug: slug }, null, 2),
  )
  indexSlug(guildId, slug)
}

export function removePersistedSettings(guildId) {
  fs.rmSync(settingsPath(guildId), { force: true })
  indexSlug(guildId, null)
}

export function listPersistedGuildIds() {
  if (!fs.existsSync(settingsDir)) return []
  return fs
    .readdirSync(settingsDir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -'.json'.length))
}

export function guildIdForSlug(slug) {
  if (typeof slug !== 'string' || !slug) return null
  return slugOwners.get(slug.trim().toLowerCase()) || null
}

export function isSlugAvailable(slug, guildId) {
  const owner = guildIdForSlug(slug)
  return !owner || owner === guildId
}

buildSlugIndex()
