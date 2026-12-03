import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import express from 'express'
import cookieParser from 'cookie-parser'
import { Server as SocketServer } from 'socket.io'
import { config, isDemo } from './config.js'
import {
  setBotGuildResolver,
  assertGuildAccess,
  sessionFromCookieHeader,
  sessionFromRequest,
} from './auth.js'
import { startDiscord, botGuildIds, onVoiceUpdate } from './discordController.js'
import { store } from './store.js'
import { bandwidth } from './bandwidth.js'
import { spectrum } from './spectrum.js'
import { startDemoClock, startDemoSpectrum } from './demo.js'
import { startPlaybackClock } from './playbackClock.js'
import { AppError, toErrorResponse } from './errors.js'
import { attachSocketServer, forgetSubscription, rememberSubscription } from './socketAuth.js'
import authRoutes from './routes/auth.js'
import guildRoutes from './routes/guilds.js'
import publicRoutes from './routes/public.js'
import searchRoutes from './routes/search.js'

const app = express()
app.disable('x-powered-by')
app.use(express.json({ limit: '32kb' }))
app.use(cookieParser())

app.use((req, res, next) => {
  const origin = req.headers.origin
  if (origin && origin === config.clientUrl) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS')
  if (req.method === 'OPTIONS') return res.sendStatus(204)
  return next()
})

app.get('/robots.txt', (req, res) => {
  res
    .type('text/plain')
    .send(
      'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://relay.lucabubi.me/sitemap.xml\n',
    )
})

app.get('/api/health', (req, res) => {
  res.json({ ok: true, demo: isDemo })
})
app.use('/api/search', searchRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/guilds', guildRoutes)
app.use('/api/public', publicRoutes)

// Unknown API routes stay JSON so clients never receive the HTML error page.
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'That API endpoint does not exist.' })
})

const here = path.dirname(fileURLToPath(import.meta.url))
const webDist = path.resolve(here, '../../web/dist')
if (fs.existsSync(webDist)) {
  const errorPage = path.join(webDist, 'error.html')
  const sendErrorPage = (res) => {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(404).sendFile(errorPage)
  }

  app.get('/', (req, res) => res.sendFile(path.join(webDist, 'landing.html')))
  app.get('/error', (req, res) => sendErrorPage(res))

  // Do not serve the dashboard shell to a browser without a session: that is
  // what caused /app to load and immediately bounce back to the landing page.
  // The OAuth callback still needs to reach /app to exchange its code, so let
  // requests carrying ?code= through and let OwnerApp finish the sign-in.
  app.get(/^\/app(?:\/|$)/, (req, res, next) => {
    if (req.query.code !== undefined || sessionFromRequest(req)) return next()
    return res.redirect('/landing.html?next=app')
  })

  app.get(/^\/(app|public)(?:\/|$)/, (req, res) => res.sendFile(path.join(webDist, 'index.html')))
  app.use(express.static(webDist))
  app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => sendErrorPage(res))
}

app.use((error, req, res, next) => toErrorResponse(error, res))

const server = http.createServer(app)
const io = new SocketServer(server, {
  cors: { origin: config.clientUrl, credentials: true },
})
attachSocketServer(io)

io.on('connection', (socket) => {
  socket.on('subscribe', async (input) => {
    try {
      const payload = typeof input === 'string' ? { guildId: input } : input || {}
      const guildId = String(payload.guildId || '')
      if (!guildId) throw new AppError('Choose a server to subscribe to.', 400)
      const hasKey = payload.key !== undefined && payload.key !== null && payload.key !== ''
      let session = store.peek(guildId)
      let auth

      if (hasKey) {
        if (!session || payload.key !== session.publicKey) {
          throw new AppError('This control link is invalid or has been replaced.', 403, 'INVALID_LINK')
        }
        if (!session.controls.status) {
          throw new AppError('Live status is turned off for this server.', 403)
        }
        if (session.password && !store.verifyAccessToken(guildId, payload.pass)) {
          throw new AppError('Enter the server password to open this console.', 401, 'PASSWORD_REQUIRED')
        }
        auth = {
          key: payload.key,
          pass: payload.pass || null,
          passwordVersion: session.passwordVersion,
        }
      } else {
        const authSession = sessionFromCookieHeader(socket.handshake.headers.cookie)
        if (!authSession) throw new AppError('Sign in with Discord to continue.', 401)
        await assertGuildAccess(authSession, guildId)
        session = store.get(guildId)
        auth = { owner: true }
      }

      rememberSubscription(socket, guildId, auth)
      socket.join(`guild:${guildId}`)
      socket.emit('state', store.publicSerialize(session))
      socket.emit('controls', { guildId, controls: { ...session.controls } })
      socket.emit('bandwidth', { guildId, ...bandwidth.snapshot(guildId) })
      socket.emit('spectrum', { guildId, levels: spectrum.snapshot(guildId) })
    } catch (error) {
      const guildId = String(input && typeof input === 'object' ? input.guildId || '' : input || '')
      socket.emit('notice', {
        guildId,
        error: error.message,
        ...(error.code ? { code: error.code } : {}),
      })
    }
  })
  socket.on('unsubscribe', (input) => {
    const payload = typeof input === 'string' ? { guildId: input } : input || {}
    const guildId = String(payload.guildId || '')
    if (!guildId) return
    forgetSubscription(socket, guildId)
    socket.leave(`guild:${guildId}`)
  })
})

store.events.on('change', ({ guildId, state }) => {
  io.to(`guild:${guildId}`).emit('state', state)
})

store.events.on('controls', ({ guildId, controls }) => {
  io.to(`guild:${guildId}`).emit('controls', { guildId, controls })
})

store.events.on('notice', ({ guildId, error, code }) => {
  io.to(`guild:${guildId}`).emit('notice', {
    guildId,
    error,
    ...(code ? { code } : {}),
  })
})

bandwidth.events.on('change', ({ guildId, data }) => {
  io.to(`guild:${guildId}`).emit('bandwidth', { guildId, ...data })
})

spectrum.events.on('change', ({ guildId, levels }) => {
  io.to(`guild:${guildId}`).emit('spectrum', { guildId, levels })
})

onVoiceUpdate((guildId) => {
  if (guildId) io.to(`guild:${guildId}`).emit('voice-update', { guildId })
})

setBotGuildResolver(botGuildIds)

store.hydrate()

await startDiscord()
startPlaybackClock()
if (isDemo) {
  startDemoClock()
  startDemoSpectrum()
}

server.listen(config.port, () => {
  console.log(`[relay] server listening on http://localhost:${config.port}`)
  if (isDemo) console.log('[relay] demo mode — add Discord credentials to .env to go live')
})
