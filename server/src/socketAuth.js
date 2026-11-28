import { store } from './store.js'

let io = null

function authFor(socket) {
  if (!socket.data) socket.data = {}
  if (!socket.data.guildAuth) socket.data.guildAuth = new Map()
  return socket.data.guildAuth
}

export function attachSocketServer(server) {
  io = server
}

export function rememberSubscription(socket, guildId, auth) {
  authFor(socket).set(guildId, auth)
}

export function forgetSubscription(socket, guildId) {
  authFor(socket).delete(guildId)
}

// Drop sockets whose public link was rotated or whose server turned live status off.
// Owner sockets stay connected; only the public authorization is revoked.
export async function revokeStaleGuildSockets(guildId) {
  if (!io) return
  const room = `guild:${guildId}`
  const session = store.get(guildId)
  const remotes = await io.in(room).fetchSockets()
  await Promise.all(
    remotes.map(async (remote) => {
      const socket = io.sockets.sockets.get(remote.id) || remote
      const auth = authFor(socket).get(guildId)
      if (!auth) return
      const passwordStale = Boolean(session.password)
        && (auth.passwordVersion !== session.passwordVersion
          || !store.verifyAccessToken(guildId, auth.pass))
      const stale = !auth.owner
        && (auth.key !== session.publicKey || !session.controls.status || passwordStale)
      if (!stale) return
      authFor(socket).delete(guildId)
      await socket.leave(room)
      socket.emit('notice', {
        guildId,
        error: passwordStale
          ? 'Password protection changed. Enter the current password again.'
          : 'This control link is invalid or has been replaced.',
        code: passwordStale ? 'PASSWORD_REQUIRED' : 'INVALID_LINK',
      })
    }),
  )
}
