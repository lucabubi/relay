import jwt from 'jsonwebtoken'
import { config, isDemo } from './config.js'
import { demoGuilds } from './demo.js'
import { AppError } from './errors.js'

const COOKIE = 'relay_session'
const AGE = 7 * 24 * 60 * 60 * 1000
const DISCORD_ATTEMPTS = 3
const DISCORD_RETRY_BASE_MS = 300
const DISCORD_RETRY_MAX_MS = 5000

const P = {
  ADMINISTRATOR: 1n << 3n,
  MANAGE_GUILD: 1n << 5n,
  MANAGE_CHANNELS: 1n << 4n,
  CONNECT: 1n << 20n,
}

const BOT_PERMISSIONS = (1n << 10n) | (1n << 20n) | (1n << 21n)

const guildCache = new Map()
const pendingGuilds = new Map()

export function canManage(permissions) {
  try {
    const bits = BigInt(permissions || 0)
    const allowed =
      P.ADMINISTRATOR | P.MANAGE_GUILD | P.MANAGE_CHANNELS | P.CONNECT
    return (bits & allowed) !== 0n
  } catch {
    return false
  }
}

export function oauthUrl() {
  if (isDemo) return null
  const params = new URLSearchParams({
    client_id: config.discord.clientId,
    redirect_uri: config.discord.redirectUri,
    response_type: 'code',
    scope: config.discord.scopes.join(' '),
    prompt: 'consent',
  })
  return `https://discord.com/api/oauth2/authorize?${params}`
}

export function botInviteUrl() {
  if (!config.discord.clientId) return null
  const params = new URLSearchParams({
    client_id: config.discord.clientId,
    scope: 'bot applications.commands',
    permissions: String(BOT_PERMISSIONS),
  })
  return `https://discord.com/api/oauth2/authorize?${params}`
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function retryDelay(attempt, seconds) {
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, DISCORD_RETRY_MAX_MS)
  }
  return Math.min(DISCORD_RETRY_BASE_MS * 2 ** attempt, DISCORD_RETRY_MAX_MS)
}

async function discordApi(path, token) {
  let lastStatus = 0
  let detail = ''

  // Discord can briefly reject a fresh OAuth token and rate limits are common
  // right after login. Retry transient failures before notifying the UI.
  for (let attempt = 0; attempt < DISCORD_ATTEMPTS; attempt += 1) {
    let response
    try {
      response = await fetch(`https://discord.com/api/v10${path}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
    } catch {
      if (attempt === DISCORD_ATTEMPTS - 1) break
      await wait(retryDelay(attempt))
      continue
    }

    if (response.ok) return response.json()

    lastStatus = response.status
    let body = {}
    try {
      body = await response.json()
    } catch {
      // Some gateway errors return an empty or non-JSON body.
    }
    detail = body?.code ? ` code=${body.code}` : body?.message ? ` ${body.message}` : ''

    if (response.status === 401) {
      throw new AppError('Your Discord session expired. Sign in again.', 401)
    }
    const retryable = response.status === 429 || response.status >= 500
    if (!retryable || attempt === DISCORD_ATTEMPTS - 1) break

    await wait(retryDelay(attempt, Number(body?.retry_after ?? response.headers.get('retry-after'))))
  }

  console.warn(`[discord] GET ${path} failed (${lastStatus || 'network'}${detail})`)
  throw new AppError('Discord could not be reached. Try again in a moment.', 502)
}

// The dashboard asks for the guild list over HTTP while the socket subscription
// checks access at the same time. Share that in-flight request so a fresh login
// does not send the same Discord request twice and trip its rate limit.
function fetchUserGuilds(token) {
  let promise = pendingGuilds.get(token)
  if (!promise) {
    promise = discordApi('/users/@me/guilds?with_counts=true', token).finally(() => {
      pendingGuilds.delete(token)
    })
    pendingGuilds.set(token, promise)
  }
  return promise
}

export async function exchangeCode(code) {
  const body = new URLSearchParams({
    client_id: config.discord.clientId,
    client_secret: config.discord.clientSecret,
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.discord.redirectUri,
  })

  const response = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })

  if (!response.ok) {
    throw new AppError('Discord rejected the login code. Please try again.', 401)
  }
  return response.json()
}

function sessionPayload(profile, token) {
  return {
    sub: profile.id,
    username: profile.username,
    discriminator: profile.discriminator,
    avatar: profile.avatar,
    token,
    demo: false,
  }
}

export function demoPayload() {
  return {
    sub: 'demo-user',
    username: 'you',
    discriminator: '0',
    avatar: null,
    token: 'demo',
    demo: true,
  }
}

function sign(payload) {
  return jwt.sign(payload, config.sessionSecret, { expiresIn: '7d' })
}

function setCookie(res, payload) {
  res.cookie(COOKIE, sign(payload), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: AGE,
    path: '/',
  })
}

export async function signInWithCode(code, res) {
  const tokens = await exchangeCode(code)
  const profile = await discordApi('/users/@me', tokens.access_token)
  const payload = sessionPayload(profile, tokens.access_token)
  setCookie(res, payload)
  return publicUser(payload)
}

export function signInAsDemo(res) {
  const payload = demoPayload()
  setCookie(res, payload)
  return publicUser(payload)
}

export function signOut(res) {
  res.clearCookie(COOKIE, { path: '/' })
}

export function publicUser(payload) {
  return {
    id: payload.sub,
    username: payload.username,
    avatar: payload.avatar,
    demo: Boolean(payload.demo),
  }
}

function decode(token) {
  if (!token) return null
  try {
    return jwt.verify(token, config.sessionSecret)
  } catch {
    return null
  }
}

export function sessionFromRequest(req) {
  return decode(req.cookies?.[COOKIE])
}

export function sessionFromCookieHeader(header = '') {
  const match = header
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`))
  return match ? decode(decodeURIComponent(match.slice(COOKIE.length + 1))) : null
}

export function requireAuth(req, res, next) {
  const session = sessionFromRequest(req)
  if (!session) {
    return res.status(401).json({ error: 'Sign in with Discord to continue.' })
  }
  req.auth = session
  return next()
}

export async function allowedGuildIds(session) {
  if (session.demo) return demoGuilds.map((guild) => guild.id)
  const cached = guildCache.get(session.token)
  if (cached && cached.expires > Date.now()) return cached.ids

  const guilds = await fetchUserGuilds(session.token)
  const ids = guilds.filter((guild) => guild.owner === true).map((guild) => guild.id)
  guildCache.set(session.token, { ids, expires: Date.now() + 60_000 })
  return ids
}

export async function assertGuildAccess(session, guildId) {
  const ids = await allowedGuildIds(session)
  if (!ids.includes(guildId)) {
    throw new AppError('You do not have access to that server.', 403)
  }
}

export async function userGuilds(session) {
  if (session.demo) return demoGuilds
  const guilds = await fetchUserGuilds(session.token)
  return guilds
    .filter((guild) => guild.owner === true)
    .map((guild) => ({
      id: guild.id,
      name: guild.name,
      icon: guild.icon,
      permissions: guild.permissions,
      approximateMemberCount: guild.approximate_member_count,
      botPresent: botIsInGuild(guild.id),
    }))
}

let botGuildIds = () => []
export function setBotGuildResolver(fn) {
  botGuildIds = fn
}
function botIsInGuild(guildId) {
  return botGuildIds().includes(guildId)
}

export function iconUrl(guild) {
  if (!guild.icon) return null
  return `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=64`
}
