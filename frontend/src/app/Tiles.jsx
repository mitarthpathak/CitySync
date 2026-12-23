import { AirVent, Car, CloudRain, Thermometer, Zap } from 'lucide-react'
import Sparkline from './Sparkline.jsx'
import { nameOf, toneOf } from '../lib/severity.js'

const isNum = Number.isFinite
/** Same band edges as the backend's AQI severity. */
const aqiTone = (aqi) => (aqi > 150 ? 'crimson' : aqi > 100 ? 'amber' : 'blue')
const real = (list) => list.find((e) => !e.isSimulated) ?? list[0]

/** Congestion from whichever traffic source produced `e` (they don't share a raw shape). */
export function trafficTile(events) {
  const e = real(events.filter((x) => x.type === 'traffic').sort((a, b) => b.severity - a.severity))
  if (!e) return { value: '–', sub: 'No traffic source for this area', tone: 'muted' }
  const { congestionPct, current_speed_kmh: speed, free_flow_speed_kmh: free } = e.raw
  const pct = isNum(congestionPct) ? congestionPct : isNum(speed) && free > 0 ? Math.max(0, (1 - speed / free) * 100) : null
  return { value: pct === null ? nameOf(e.severity) : `${Math.round(pct)}%`, sub: e.raw.road ?? e.title, tone: toneOf(e.severity), event: e }
}

export function incidentTile(events) {
  const open = events.filter((e) => (e.type === 'civic' || e.type === 'alert' || e.type === 'earthquake') && e.severity >= 2).sort((a, b) => b.severity - a.severity)
  const confirmed = open.filter((e) => !e.isSimulated)
  const shown = confirmed.length ? confirmed : open
  if (!shown.length) return { value: '0', sub: 'No open incidents', tone: 'muted' }
  return { value: String(shown.length), sub: shown[0].title, tone: toneOf(shown[0].severity), event: shown[0] }
}

/** Five readings for the point. Sparklines are the real last 24 hours, or absent. */
export default function Tiles({ area, events, onSelectEvent }) {
  const { weather, air, hours = [] } = area?.conditions ?? {}
  const now = weather?.current
  const aqi = air?.current
  const nowMs = Date.now()
  const past = (key) => hours.filter((h) => Date.parse(h.at) <= nowMs).map((h) => h[key])
  const rainAhead = hours.filter((h) => Date.parse(h.at) > nowMs).slice(0, 12).map((h) => h.precipProbPct).filter(isNum)
  const maxRain = rainAhead.length ? Math.max(...rainAhead) : null
  const missing = !area || area.pending ? 'Loading…' : 'Not available right now'

  const tiles = [
    { id: 'aqi', Icon: AirVent, label: 'Air quality', value: aqi ? Math.round(aqi.aqi) : '–', unit: aqi && 'US AQI', sub: aqi?.band ?? missing, tone: aqi ? aqiTone(aqi.aqi) : 'muted', spark: past('aqi') },
    { id: 'temp', Icon: Thermometer, label: 'Temperature', value: now ? `${Math.round(now.tempC)}°` : '–', unit: now && 'C', sub: now ? [now.label, isNum(now.feelsLikeC) && `feels ${Math.round(now.feelsLikeC)}°`].filter(Boolean).join(', ') : missing, tone: now ? 'fg' : 'muted', spark: past('tempC') },
    { id: 'rain', Icon: CloudRain, label: 'Rain, next 12 h', value: maxRain === null ? '–' : `${Math.round(maxRain)}%`, sub: maxRain === null ? missing : maxRain >= 60 ? 'Likely' : maxRain >= 30 ? 'Possible' : 'Unlikely', tone: maxRain === null ? 'muted' : maxRain >= 60 ? 'amber' : 'blue' },
    { id: 'traffic', Icon: Car, label: 'Traffic slowdown', ...trafficTile(events) },
    { id: 'incidents', Icon: Zap, label: 'Incidents', ...incidentTile(events) },
  ]
  return (
    <section className="cp-tiles" aria-label="Key readings">
      {tiles.map(({ id, Icon, label, value, unit, sub, tone, spark, event }) => {
        const Tag = event ? 'button' : 'article'
        return (
          <Tag key={id} className="cp-card cp-tile" {...(event && { type: 'button', onClick: () => onSelectEvent(event) })}>
            <span className="cp-tile-top">
              <span className={`cp-tile-icon cp-tone--${tone}`}><Icon /></span>
              {event?.isSimulated && <b className="cp-feed-badge" data-tag="SIMULATED">SIMULATED</b>}
              {spark && <Sparkline values={spark} tone={tone} label={`${label}, last 24 hours`} />}
            </span>
            <span className="cp-tile-value">{value}{unit && <small>{unit}</small>}</span>
            <span className="cp-tile-label">{label}</span>
            <span className="cp-tile-sub">{sub}</span>
          </Tag>
        )
      })}
    </section>
  )
}
