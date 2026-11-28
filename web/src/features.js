export const FEATURE_IDS = [
  'status',
  'move',
  'play',
  'queue',
  'playback',
  'volume',
  'disconnect',
]

export const FEATURE_FALLBACKS = {
  status: {
    label: 'Public console',
    description: "Let people see the bot's channel, track and queue.",
  },
  move: {
    label: 'Move the bot',
    description: 'Let people move relay between voice channels.',
  },
  play: {
    label: 'Play a link',
    description: 'Let people start a song immediately.',
  },
  queue: {
    label: 'Manage the queue',
    description: 'Let people add, reorder and remove queued songs.',
  },
  playback: {
    label: 'Playback controls',
    description: 'Let people pause, resume, stop and skip audio.',
  },
  volume: {
    label: 'Volume and mute',
    description: 'Let people change the output level.',
  },
  disconnect: {
    label: 'Disconnect the bot',
    description: 'Let people make relay leave the voice channel.',
  },
}

export const ALL_FEATURES = Object.fromEntries(
  FEATURE_IDS.map((id) => [id, true]),
)

export const PUBLIC_CONTROL_IDS = FEATURE_IDS.filter((id) => id !== 'status')

export function disablePublicControls(controls) {
  for (const id of PUBLIC_CONTROL_IDS) controls[id] = false
  return controls
}

export function emptyControls() {
  return Object.fromEntries(FEATURE_IDS.map((id) => [id, id === 'status']))
}

function flag(value) {
  if (typeof value === 'boolean') return value
  if (value && typeof value === 'object') {
    for (const key of ['enabled', 'value', 'on']) {
      if (typeof value[key] === 'boolean') return value[key]
    }
  }
  return false
}

export function readControls(input) {
  const controls = emptyControls()
  if (!input || typeof input !== 'object' || Array.isArray(input)) return controls
  for (const id of FEATURE_IDS) {
    if (Object.prototype.hasOwnProperty.call(input, id)) controls[id] = flag(input[id])
  }
  if (!controls.status) disablePublicControls(controls)
  return controls
}

export function readControlDetails(input) {
  const details = {}
  if (!input || typeof input !== 'object' || Array.isArray(input)) return details
  for (const id of FEATURE_IDS) {
    const value = input[id]
    if (!value || typeof value !== 'object') continue
    details[id] = {
      label: typeof value.label === 'string' ? value.label : FEATURE_FALLBACKS[id].label,
      description: typeof value.description === 'string'
        ? value.description
        : FEATURE_FALLBACKS[id].description,
    }
  }
  return details
}

export function featureInfo(id, details) {
  return details?.[id] || FEATURE_FALLBACKS[id]
}

export function normalizeSession(session, fallback) {
  return {
    ...session,
    controls: readControls(session?.controls ?? fallback?.controls),
  }
}
