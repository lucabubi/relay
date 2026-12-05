import { AppError } from './errors.js'

export const FEATURE_DEFS = [
  {
    id: 'status',
    label: 'Public console',
    description: "Let people see the bot's channel, track and queue.",
  },
  {
    id: 'move',
    label: 'Move the bot',
    description: 'Let people move relay between voice channels.',
  },
  {
    id: 'play',
    label: 'Play a link',
    description: 'Let people start a song immediately.',
  },
  {
    id: 'queue',
    label: 'Manage the queue',
    description: 'Let people add, reorder and remove queued songs.',
  },
  {
    id: 'playback',
    label: 'Playback controls',
    description: 'Let people pause, resume, stop and skip audio.',
  },
  {
    id: 'volume',
    label: 'Volume and mute',
    description: 'Let people change the output level.',
  },
  {
    id: 'disconnect',
    label: 'Disconnect the bot',
    description: 'Let people make relay leave the voice channel.',
  },
]

export const DEFAULT_CONTROLS = Object.fromEntries(
  FEATURE_DEFS.map((feature) => [feature.id, feature.id === 'status']),
)

export const PASSWORD_MIN_LENGTH = 4
export const PASSWORD_MAX_LENGTH = 128

export const PUBLIC_SLUG_MIN_LENGTH = 3
export const PUBLIC_SLUG_MAX_LENGTH = 40
export const PUBLIC_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/

// Names that would clash with a top-level page, an API route or a generated
// asset if they ever became path segments. Keep this list lowercase.
export const RESERVED_PUBLIC_SLUGS = new Set([
  'admin',
  'administrator',
  'api',
  'app',
  'assets',
  'auth',
  'console',
  'cookies',
  'dashboard',
  'error',
  'favicon',
  'install-count',
  'landing',
  'manifest',
  'privacy',
  'public',
  'robots',
  'servers',
  'sitemap',
  'socket',
  'socket.io',
  'terms',
])

export function validatePublicSlug(input) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new AppError('Choose a name for the permanent link.', 400, 'SLUG_INVALID')
  }
  const slug = input.trim().toLowerCase()
  if (slug.length < PUBLIC_SLUG_MIN_LENGTH) {
    throw new AppError(
      `Use at least ${PUBLIC_SLUG_MIN_LENGTH} characters for the link name.`,
      400,
      'SLUG_INVALID',
    )
  }
  if (slug.length > PUBLIC_SLUG_MAX_LENGTH) {
    throw new AppError(
      `Use no more than ${PUBLIC_SLUG_MAX_LENGTH} characters for the link name.`,
      400,
      'SLUG_INVALID',
    )
  }
  if (!PUBLIC_SLUG_PATTERN.test(slug) || slug.includes('--')) {
    throw new AppError(
      'Use only lowercase letters, numbers and single dashes, starting and ending with a letter or number.',
      400,
      'SLUG_INVALID',
    )
  }
  if (RESERVED_PUBLIC_SLUGS.has(slug)) {
    throw new AppError('That name is reserved. Choose another one.', 400, 'SLUG_RESERVED')
  }
  return slug
}

export function validatePassword(input) {
  if (typeof input !== 'string') throw new AppError('Enter a password to continue.', 400)
  const password = input.trim()
  if (password.length < PASSWORD_MIN_LENGTH) {
    throw new AppError(`Use at least ${PASSWORD_MIN_LENGTH} characters for the password.`, 400)
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    throw new AppError(`Use no more than ${PASSWORD_MAX_LENGTH} characters for the password.`, 400)
  }
  return password
}

const knownIds = new Set(FEATURE_DEFS.map((feature) => feature.id))

export function validateControls(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new AppError('Feature controls must be an object.', 400)
  }
  const controls = { ...DEFAULT_CONTROLS }
  for (const [id, value] of Object.entries(input)) {
    if (!knownIds.has(id)) throw new AppError(`Unknown control: ${id}.`, 400)
    if (typeof value !== 'boolean') {
      throw new AppError(`Control ${id} must be on or off.`, 400)
    }
    controls[id] = value
  }
  if (!controls.status) disablePublicControls(controls)
  return controls
}

export function disablePublicControls(controls) {
  for (const id of knownIds) {
    if (id !== 'status') controls[id] = false
  }
  return controls
}
