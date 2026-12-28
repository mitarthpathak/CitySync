import { haversineKm } from '../lib/geo.js'
import { fallingIn } from '../lib/hours.js'
import { tagOf } from '../lib/layers.js'
import { nameOf } from '../lib/severity.js'

const isNum = Number.isFinite
const isEstimate = (e) => tagOf(e) === 'ESTIMATED'
const trust = (e) => (e.isSimulated ? 2 : isEstimate(e) ? 1 : 0) // measured first

/**
 * Congestion from whichever traffic source there is (they don't share a raw shape): the worst
 * measured spot, or the estimate for the road nearest to `place`.
 */
export function trafficTile(events, place = null) {
  const km = (e) => (place ? haversineKm(place.lat, place.lng, e.lat, e.lng) : 0)
  const [e] = events
    .filter((x) => x.type === 'traffic')
    .sort((a, b) => trust(a) - trust(b) || (isEstimate(a) ? 0 : b.severity - a.severity) || km(a) - km(b))
  if (!e) return { value: '–', sub: 'No traffic source for this area' }
  const { congestionPct, current_speed_kmh: speed, free_flow_speed_kmh: free } = e.raw
  const pct = isNum(congestionPct)
    ? congestionPct
    : isNum(speed) && free > 0
      ? Math.max(0, (1 - speed / free) * 100)
      : null
  return {
    value: pct === null ? nameOf(e.severity) : `${isEstimate(e) ? '~' : ''}${Math.round(pct)}%`,
    sub: e.raw.road ?? e.title,
    event: e,
  }
}

const RAIN_HOURS = 12

/**
 * Rain in the next 12 hours: { value, bars } with percentages, or { value, wetFrom } from a forecast
 * that only says what falls. { value: null } when that isn't known for all of them.
 */
export function rainTile(hoursAhead) {
  const next = hoursAhead.slice(0, RAIN_HOURS)
  if (next.length < RAIN_HOURS) return { value: null }
  if (next.every((h) => isNum(h.precipProbPct)))
    return { value: `${Math.round(Math.max(...next.map((h) => h.precipProbPct)))}%`, bars: next }
  if (!next.every(fallingIn)) return { value: null }
  const wet = next.find((h) => fallingIn(h) !== 'Dry')
  return { value: wet ? fallingIn(wet) : 'Dry', wetFrom: wet?.at ?? null }
}

export function incidentTile(events) {
  const open = events
    .filter((e) => (e.type === 'civic' || e.type === 'alert' || e.type === 'earthquake') && e.severity >= 2)
    .sort((a, b) => b.severity - a.severity)
  const confirmed = open.filter((e) => !e.isSimulated)
  const shown = confirmed.length ? confirmed : open
  if (!shown.length) return { value: '0', sub: 'No open incidents' }
  return { value: String(shown.length), sub: shown[0].title, event: shown[0] }
}
