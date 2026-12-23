// Helpers for the hourly series in /api/local (24 h back, 24 h ahead).

/** Clock at the place itself, not in the reader's own time zone. */
export const placeTime = (at, offsetSec, options) =>
  new Date((typeof at === 'number' ? at : Date.parse(at)) + offsetSec * 1000).toLocaleString(undefined, { timeZone: 'UTC', ...options })

/** Index of the hour we are in now. */
export function nowIndexOf(hours, now = Date.now()) {
  const past = hours.filter((h) => Date.parse(h.at) <= now).length
  return Math.min(Math.max(past - 1, 0), Math.max(hours.length - 1, 0))
}

/** Two or three round axis values covering [min, max]. */
export function ticksFor(min, max) {
  const raw = (max - min) / 2 || 1
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw * 0.8) ?? raw
  const ticks = []
  for (let t = Math.floor(min / step) * step; t < max + step; t += step) ticks.push(Number(t.toFixed(6)))
  return ticks
}
