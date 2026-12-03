import fs from 'node:fs'
import path from 'node:path'
import { dataDir } from './db.js'

const settingsDir = path.join(dataDir, 'settings')
fs.mkdirSync(settingsDir, { recursive: true })

function settingsPath(guildId) {
  return path.join(settingsDir, `${guildId}.json`)
}

export function loadPersistedSettings(guildId) {
  const file = settingsPath(guildId)
  if (!fs.existsSync(file)) return null
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!parsed || typeof parsed !== 'object') return null
    return {
      controls: parsed.controls && typeof parsed.controls === 'object' ? parsed.controls : null,
      publicListing: Boolean(parsed.publicListing),
    }
  } catch {
    return null
  }
}

export function savePersistedSettings(guildId, { controls, publicListing }) {
  fs.mkdirSync(settingsDir, { recursive: true })
  fs.writeFileSync(settingsPath(guildId), JSON.stringify({ controls, publicListing }, null, 2))
}

export function removePersistedSettings(guildId) {
  fs.rmSync(settingsPath(guildId), { force: true })
}

export function listPersistedGuildIds() {
  if (!fs.existsSync(settingsDir)) return []
  return fs
    .readdirSync(settingsDir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => name.slice(0, -'.json'.length))
}
