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
