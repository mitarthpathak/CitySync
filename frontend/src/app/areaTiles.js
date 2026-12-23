import { nameOf } from '../lib/severity.js'

const isNum = Number.isFinite
const real = (list) => list.find((e) => !e.isSimulated) ?? list[0]

/** Congestion from whichever traffic source produced `e` (they don't share a raw shape). */
export function trafficTile(events) {
  const e = real(events.filter((x) => x.type === 'traffic').sort((a, b) => b.severity - a.severity))
  if (!e) return { value: '–', sub: 'No traffic source for this area' }
  const { congestionPct, current_speed_kmh: speed, free_flow_speed_kmh: free } = e.raw
  const pct = isNum(congestionPct) ? congestionPct : isNum(speed) && free > 0 ? Math.max(0, (1 - speed / free) * 100) : null
  return { value: pct === null ? nameOf(e.severity) : `${Math.round(pct)}%`, sub: e.raw.road ?? e.title, event: e }
}

export function incidentTile(events) {
  const open = events.filter((e) => (e.type === 'civic' || e.type === 'alert' || e.type === 'earthquake') && e.severity >= 2).sort((a, b) => b.severity - a.severity)
  const confirmed = open.filter((e) => !e.isSimulated)
  const shown = confirmed.length ? confirmed : open
  if (!shown.length) return { value: '0', sub: 'No open incidents' }
  return { value: String(shown.length), sub: shown[0].title, event: shown[0] }
}
