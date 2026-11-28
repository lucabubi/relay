import { EventEmitter } from 'node:events'

export const BAND_COUNT = 32

const FFT_SIZE = 1024
const SAMPLE_STRIDE = 4 // 48 kHz PCM decimated to 12 kHz
const SAMPLE_RATE = 48000 / SAMPLE_STRIDE
const LOW_HZ = 45
const HIGH_HZ = 5200 // below the 6 kHz Nyquist limit after decimation
const EMIT_MS = 110

const events = new EventEmitter()
events.setMaxListeners(0)
const states = new Map()

function hash(value) {
  let result = 0
  for (let i = 0; i < value.length; i += 1) result = (result * 31 + value.charCodeAt(i)) | 0
  return Math.abs(result)
}

function entry(guildId) {
  if (!states.has(guildId)) {
    states.set(guildId, {
      samples: new Float32Array(FFT_SIZE),
      levels: new Float32Array(BAND_COUNT),
      cursor: 0,
      pending: 0,
      lastEmit: 0,
    })
  }
  return states.get(guildId)
}

// In-place iterative radix-2 FFT.
function fft(real, imag) {
  const size = real.length
  for (let i = 1, j = 0; i < size; i += 1) {
    let bit = size >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const realSwap = real[i]
      real[i] = real[j]
      real[j] = realSwap
      const imagSwap = imag[i]
      imag[i] = imag[j]
      imag[j] = imagSwap
    }
  }
  for (let width = 2; width <= size; width <<= 1) {
    const angle = (-2 * Math.PI) / width
    const stepReal = Math.cos(angle)
    const stepImag = Math.sin(angle)
    for (let start = 0; start < size; start += width) {
      let twiddleReal = 1
      let twiddleImag = 0
      for (let offset = 0; offset < width / 2; offset += 1) {
        const even = start + offset
        const odd = even + width / 2
        const oddReal = real[odd] * twiddleReal - imag[odd] * twiddleImag
        const oddImag = real[odd] * twiddleImag + imag[odd] * twiddleReal
        real[odd] = real[even] - oddReal
        imag[odd] = imag[even] - oddImag
        real[even] += oddReal
        imag[even] += oddImag
        const nextReal = twiddleReal * stepReal - twiddleImag * stepImag
        twiddleImag = twiddleReal * stepImag + twiddleImag * stepReal
        twiddleReal = nextReal
      }
    }
  }
}

const binWidth = SAMPLE_RATE / FFT_SIZE
const bands = Array.from({ length: BAND_COUNT }, (_, index) => {
  const low = LOW_HZ * (HIGH_HZ / LOW_HZ) ** (index / BAND_COUNT)
  const high = LOW_HZ * (HIGH_HZ / LOW_HZ) ** ((index + 1) / BAND_COUNT)
  const first = Math.max(1, Math.floor(low / binWidth))
  const last = Math.max(first + 1, Math.min(FFT_SIZE / 2, Math.ceil(high / binWidth)))
  return [first, last]
})

function analyse(state) {
  const real = new Float64Array(FFT_SIZE)
  const imag = new Float64Array(FFT_SIZE)
  for (let i = 0; i < FFT_SIZE; i += 1) {
    const window = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1))
    real[i] = state.samples[(state.cursor + i) % FFT_SIZE] * window
  }
  fft(real, imag)

  for (let band = 0; band < BAND_COUNT; band += 1) {
    const [first, last] = bands[band]
    let sum = 0
    for (let bin = first; bin < last; bin += 1) {
      sum += Math.hypot(real[bin], imag[bin])
    }
    const average = sum / (last - first)
    const target = Math.min(1, Math.log1p(average * 1.8) / Math.log1p(45))
    const current = state.levels[band]
    state.levels[band] = current + (target - current) * (target > current ? 0.42 : 0.14)
  }
}

function publish(guildId, force = false) {
  const state = entry(guildId)
  const now = Date.now()
  if (!force && now - state.lastEmit < EMIT_MS) return
  state.lastEmit = now
  events.emit('change', {
    guildId,
    levels: Array.from(state.levels, (value) => Math.round(value * 1000) / 1000),
  })
}

export const spectrum = {
  events,

  // Tap the s16le stereo chunks already flowing to Discord.
  ingest(guildId, chunk) {
    if (!guildId || !chunk?.length) return
    const state = entry(guildId)
    for (let offset = 0; offset + 1 < chunk.length; offset += SAMPLE_STRIDE * 2) {
      state.samples[state.cursor] = chunk.readInt16LE(offset) / 32768
      state.cursor = (state.cursor + 1) % FFT_SIZE
      state.pending += 1
      if (state.pending >= FFT_SIZE) {
        state.pending = 0
        analyse(state)
      }
    }
    publish(guildId)
  },

  // Demo playback has no PCM stream; derive bands from the track and its clock.
  setLevels(guildId, levels) {
    if (!guildId || !Array.isArray(levels)) return
    const state = entry(guildId)
    for (let index = 0; index < BAND_COUNT; index += 1) {
      const target = Math.max(0, Math.min(1, Number(levels[index]) || 0))
      const current = state.levels[index]
      state.levels[index] = current + (target - current) * (target > current ? 0.5 : 0.2)
    }
    publish(guildId)
  },

  reset(guildId) {
    if (!guildId) return
    const state = entry(guildId)
    state.samples.fill(0)
    state.levels.fill(0)
    state.cursor = 0
    state.pending = 0
    publish(guildId, true)
  },

  snapshot(guildId) {
    if (!guildId) return Array(BAND_COUNT).fill(0)
    return Array.from(entry(guildId).levels, (value) => Math.round(value * 1000) / 1000)
  },
}

export function demoLevels(seed, seconds) {
  const value = hash(String(seed || 'relay'))
  const bpm = 82 + (value % 46)
  const beat = Math.max(0, seconds || 0) * (bpm / 60)
  const pulse = Math.max(0, Math.sin(beat * Math.PI * 2)) ** 6
  const phrase = 0.58 + 0.42 * Math.sin(Math.max(0, seconds || 0) * 0.31 + (value % 100) / 20)
  return Array.from({ length: BAND_COUNT }, (_, index) => {
    const band = index / (BAND_COUNT - 1)
    const low = Math.max(0, 1 - band * 2.2)
    const presence = 0.45 + 0.55 * Math.abs(
      Math.sin(Math.max(0, seconds || 0) * (0.7 + band * 2.1) + index * 0.53 + (value % 17)),
    )
    const drift = 0.5 + 0.5 * Math.sin(Math.max(0, seconds || 0) * 0.21 + index * 0.31 + (value % 23))
    const level = (0.12 + presence * 0.42 + low * pulse * 0.55 + drift * 0.18) * phrase
    return Math.max(0, Math.min(1, level))
  })
}
