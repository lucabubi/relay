import { config } from './config.js'

function baseUrl() {
  return config.clientUrl.replace(/\/+$/, '')
}

export function publicPath(guildId, session) {
  if (session?.publicSlug) {
    return `/public/${encodeURIComponent(session.publicSlug)}`
  }
  const key = session?.publicKey || ''
  return `/public?guild=${encodeURIComponent(guildId)}&key=${encodeURIComponent(key)}`
}

export function publicUrl(guildId, session) {
  return `${baseUrl()}${publicPath(guildId, session)}`
}

export function publicSlugBase() {
  return `${baseUrl()}/public/`
}
