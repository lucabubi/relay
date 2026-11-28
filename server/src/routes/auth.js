import { Router } from 'express'
import {
  botInviteUrl,
  oauthUrl,
  sessionFromRequest,
  signInAsDemo,
  signInWithCode,
  signOut,
  publicUser,
} from '../auth.js'
import { AppError, toErrorResponse } from '../errors.js'

const router = Router()

const asyncRoute = (fn) => (req, res) => fn(req, res).catch((error) => toErrorResponse(error, res))

router.get('/url', (req, res) => {
  res.json({ url: oauthUrl(), demo: !oauthUrl() })
})

router.get('/bot-invite', (req, res) => {
  res.json({ url: botInviteUrl() })
})

router.get('/me', (req, res) => {
  const session = sessionFromRequest(req)
  res.json({ user: session ? publicUser(session) : null })
})

router.post('/callback', asyncRoute(async (req, res) => {
  const code = req.body?.code
  if (!code) throw new AppError('No authorization code was returned by Discord.', 400)
  const user = await signInWithCode(code, res)
  res.json({ user })
}))

router.post('/demo', (req, res) => {
  res.json({ user: signInAsDemo(res) })
})

router.post('/logout', (req, res) => {
  signOut(res)
  res.json({ ok: true })
})

export default router
