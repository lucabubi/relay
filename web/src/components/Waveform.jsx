import React, { useEffect, useMemo, useState } from 'react'
import { BAND_COUNT, useSpectrum } from '../spectrumStore.js'

function seededHeights(seed) {
  let state = 0
  for (let i = 0; i < seed.length; i += 1) {
    state = (state * 31 + seed.charCodeAt(i)) | 0
  }
  const values = []
  for (let i = 0; i < BAND_COUNT; i += 1) {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    const base = 0.22 + ((state % 1000) / 1000) * 0.78
    const swell = 0.55 + 0.45 * Math.sin((i / BAND_COUNT) * Math.PI * 2 + (state % 7))
    values.push(Math.max(0.14, Math.min(1, base * swell + 0.16)))
  }
  return Object.freeze(values)
}

export default function Waveform({ guildId, seed = 'relay', playing = false }) {
  const spectrum = useSpectrum(guildId)
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  )
  const baseline = useMemo(() => seededHeights(seed), [seed])

  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!query) return undefined
    const update = () => setReduced(query.matches)
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])

  const levels = useMemo(() => {
    if (reduced || !guildId || spectrum.length !== BAND_COUNT) return baseline
    return spectrum.map((value) => Math.max(0.06, value))
  }, [reduced, guildId, spectrum, baseline])

  return (
    <div className={`waveform ${playing ? 'is-playing' : ''}`} aria-hidden="true">
      {levels.map((level, index) => (
        <span
          key={index}
          className="waveform-bar"
          style={{ '--height': level }}
        />
      ))}
    </div>
  )
}
