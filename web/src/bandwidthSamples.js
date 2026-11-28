export const LIVE_WINDOW_MS = 32_000

// The first point anchors the left edge of the graph. Every later point is a
// real reading and is never rewritten: a stop or a new track appends a zero at
// the current instant, leaving the samples that just happened intact.
export function freshSamples(now, value = 0) {
  return [
    { t: now - LIVE_WINDOW_MS, value },
    { t: now, value },
  ]
}

export function appendSample(samples, now, value) {
  const cutoff = now - LIVE_WINDOW_MS
  const kept = samples.filter((sample, index) => index === 0 || sample.t >= cutoff)
  kept.push({ t: now, value })
  return kept
}
