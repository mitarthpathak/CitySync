// Helpers for the hourly series in /api/local (24 h back, 24 h ahead).

/** Clock at the place itself, not in the reader's own time zone. */
export const placeTime = (at, offsetSec, options) =>
  new Date((typeof at === 'number' ? at : Date.parse(at)) + offsetSec * 1000).toLocaleString(undefined, {
    timeZone: 'UTC',
    ...options,
  })

/** Index of the hour we are in now. */
export function nowIndexOf(hours, now = Date.now()) {
  const past = hours.filter((h) => Date.parse(h.at) <= now).length
  return Math.min(Math.max(past - 1, 0), Math.max(hours.length - 1, 0))
}

const USUAL = 'Open-Meteo'

/** Where the charts come from: `weather.sources` { past, ahead } and `air.source`, from /api/local. */
export function chartCredit({ weather, air } = {}) {
  const { past = USUAL, ahead = USUAL } = weather?.sources ?? {}
  const airFrom = air?.source ?? USUAL
  if ([past, ahead, airFrom].every((from) => from === USUAL)) return 'Open-Meteo model'
  return `Weather: ${past === ahead || !ahead ? past : `${past}, until now; then ${ahead}`}. Air quality: ${airFrom} model`
}

/** What falls in an hour, by its WMO weather code: 'Dry', 'Rain' or 'Snow'; null when unknown. */
export function fallingIn({ weatherCode: code }) {
  if (!Number.isFinite(code)) return null
  if (code < 51) return 'Dry'
  return (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'Snow' : 'Rain'
}

/** Enough numbers for a chart? A few scattered ones would make every gap look like a zero. */
export const isDrawable = (hours, key) => hours.filter((h) => Number.isFinite(h[key])).length > hours.length / 4

/** One reading as text, or null. The backup forecast has no rain percentages, but it does know "dry" from "rain". */
export function readingText({ key, unit = '' }, hour) {
  if (!hour) return null
  if (Number.isFinite(hour[key])) return `${Math.round(hour[key])}${unit}`
  return key === 'precipProbPct' ? fallingIn(hour) : null
}

/** What to say in place of a chart without numbers. */
export function emptyReason(key, hours, nowIndex, offsetSec) {
  const ahead = hours.slice(nowIndex)
  if (key !== 'precipProbPct' || ahead.length < 24 || !ahead.every(fallingIn)) return 'Not available right now.'
  const wet = ahead.find((h) => fallingIn(h) !== 'Dry')
  const what = !wet
    ? 'No rain in the next 24 hours'
    : wet === ahead[0]
      ? `${fallingIn(wet)} now`
      : `${fallingIn(wet)} from ${placeTime(wet.at, offsetSec, { weekday: 'short', hour: 'numeric' })}`
  return `${what}. This forecast comes without percentages.`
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
