import { AirVent, Car, CloudRain, Droplets, Sunrise, Thermometer, Wind, Zap } from 'lucide-react'
import { incidentTile, rainTile, trafficTile } from '../app/areaTiles.js'
import { placeTime } from '../lib/hours.js'
import { TAGS, tagOf } from '../lib/layers.js'
import { sunTimes } from '../lib/sky.js'

const isNum = Number.isFinite
const AQI_MAX = 300
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

function Card({ Icon, title, wide, event, onSelectEvent, children }) {
  const Tag = event ? 'button' : 'article'
  const badge = event && TAGS[tagOf(event)].badge
  return (
    <Tag
      className="mb-card mb-tile"
      data-wide={wide || undefined}
      {...(event && { type: 'button', onClick: () => onSelectEvent(event) })}
    >
      <span className="mb-tile-head">
        <Icon />
        {title}
        {badge && (
          <b className="cp-feed-badge" data-tag={tagOf(event)}>
            {badge}
          </b>
        )}
      </span>
      {children}
    </Tag>
  )
}

/** Where the sun is on its way from sunrise to sunset. Pure astronomy: works without any feed. */
function SunCard({ location, offsetSec }) {
  const now = Date.now()
  const times = sunTimes(location.lat, location.lng, now)
  if (!times || !isNum(offsetSec)) return null
  const p = (now - times.sunrise) / (times.sunset - times.sunrise)
  const up = p >= 0 && p <= 1
  const x = 20 + clamp(p, 0, 1) * 260
  const y = 78 - Math.sin(clamp(p, 0, 1) * Math.PI) * 62
  const clock = (ms) => placeTime(ms, offsetSec, { hour: 'numeric', minute: '2-digit' })
  const minutesLeft = Math.round((times.sunset - now) / 60_000)
  const note = up
    ? `${minutesLeft >= 60 ? `${Math.floor(minutesLeft / 60)} h ` : ''}${minutesLeft % 60} min of daylight left`
    : now < times.sunrise
      ? `Sun rises at ${clock(times.sunrise)}`
      : `The sun set at ${clock(times.sunset)}`
  return (
    <Card Icon={Sunrise} title="Sun" wide>
      <svg className="mb-sun" viewBox="0 0 300 92" aria-hidden="true">
        <path d="M20 78C62 -4 238 -4 280 78" pathLength="100" />
        {up && (
          <path
            d="M20 78C62 -4 238 -4 280 78"
            pathLength="100"
            className="is-done"
            style={{ strokeDasharray: `${p * 100} 100` }}
          />
        )}
        <line x1="0" x2="300" y1="78" y2="78" />
        {up && (
          <>
            <circle cx={x} cy={y} r="13" className="mb-sun-halo" />
            <circle cx={x} cy={y} r="6.5" />
          </>
        )}
      </svg>
      <span className="mb-sun-times">
        <span>{clock(times.sunrise)}</span>
        <em>{note}</em>
        <span>{clock(times.sunset)}</span>
      </span>
    </Card>
  )
}

/** The readings, each drawn the way it is thought about: a scale, a range, bars, a path. */
export default function Bento({ location, area, events, onSelectEvent, children }) {
  const { weather, air, hours = [], utcOffsetSeconds } = area?.conditions ?? {}
  const now = weather?.current
  const aqi = air?.current
  const missing = !area || area.pending ? 'Loading…' : 'Not available right now'
  const nowMs = Date.now()
  const ahead = hours.filter((h) => Date.parse(h.at) > nowMs)
  const temps = ahead.map((h) => h.tempC).filter(isNum)
  const [low, high] = temps.length
    ? [Math.min(...temps, now?.tempC ?? Infinity), Math.max(...temps, now?.tempC ?? -Infinity)]
    : [null, null]
  const rain = rainTile(ahead)
  const traffic = trafficTile(events, location)
  const incidents = incidentTile(events)
  return (
    <section className="mb-bento" aria-label="Key readings">
      <Card Icon={AirVent} title="Air quality" wide>
        {aqi ? (
          <>
            <span className="mb-tile-value">
              {Math.round(aqi.aqi)}
              <small>US AQI</small>
              <em>{aqi.band}</em>
            </span>
            <span className="mb-aqi" aria-hidden="true">
              <i style={{ left: `${clamp(aqi.aqi / AQI_MAX, 0, 1) * 100}%` }} />
            </span>
            <span className="mb-tile-note">
              {[isNum(aqi.pm25) && `PM2.5 ${Math.round(aqi.pm25)}`, isNum(aqi.pm10) && `PM10 ${Math.round(aqi.pm10)}`]
                .filter(Boolean)
                .join(' · ')}
              {isNum(aqi.pm25) && ` µg/m³ · ${air.source ? `${air.source} ` : ''}model`}
            </span>
          </>
        ) : (
          <span className="mb-tile-note">{missing}</span>
        )}
      </Card>

      <Card Icon={Thermometer} title="Temperature">
        <span className="mb-tile-value">{now ? `${Math.round(now.tempC)}°` : '–'}</span>
        {now && isNum(low) && high > low ? (
          <>
            <span className="mb-range" aria-hidden="true">
              <i style={{ left: `${((now.tempC - low) / (high - low)) * 100}%` }} />
            </span>
            <span className="mb-tile-ends">
              <span>{Math.round(low)}°</span>
              <em>next 24 h</em>
              <span>{Math.round(high)}°</span>
            </span>
          </>
        ) : (
          <span className="mb-tile-note">{now ? now.label : missing}</span>
        )}
      </Card>

      <Card Icon={CloudRain} title="Rain">
        <span className="mb-tile-value">{rain.value ?? '–'}</span>
        {!rain.bars ? (
          <span className="mb-tile-note">
            {rain.value === null
              ? missing
              : rain.wetFrom
                ? `from ${placeTime(rain.wetFrom, utcOffsetSeconds, { hour: 'numeric' })}`
                : 'No rain in the next 12 h'}
          </span>
        ) : (
          <>
            <span className="mb-rain" aria-hidden="true">
              {rain.bars.map((h) => (
                <i
                  key={h.at}
                  style={{ height: `${Math.max(6, h.precipProbPct)}%` }}
                  data-high={h.precipProbPct >= 50 || undefined}
                />
              ))}
            </span>
            <span className="mb-tile-ends">
              <span>now</span>
              <span>+12 h</span>
            </span>
          </>
        )}
      </Card>

      <Card Icon={Wind} title="Wind">
        <span className="mb-tile-value">
          {isNum(now?.windKmh) ? Math.round(now.windKmh) : '–'}
          {isNum(now?.windKmh) && <small>km/h</small>}
        </span>
        {isNum(now?.windKmh) ? (
          <>
            <span className="mb-wind" aria-hidden="true" style={{ '--blow': `${clamp(9 - now.windKmh / 8, 1.6, 9)}s` }}>
              <i />
              <i />
              <i />
            </span>
            <span className="mb-tile-note">
              {isNum(now.gustKmh) ? `Gusts to ${Math.round(now.gustKmh)}` : 'Steady'}
            </span>
          </>
        ) : (
          <span className="mb-tile-note">{missing}</span>
        )}
      </Card>

      <Card Icon={Droplets} title="Humidity">
        <span className="mb-tile-value">{isNum(now?.humidityPct) ? `${Math.round(now.humidityPct)}%` : '–'}</span>
        {isNum(now?.humidityPct) ? (
          <span className="mb-water" aria-hidden="true">
            <i style={{ height: `${now.humidityPct}%` }} />
          </span>
        ) : (
          <span className="mb-tile-note">{missing}</span>
        )}
      </Card>

      <SunCard location={location} offsetSec={hours.length ? utcOffsetSeconds : null} />

      <Card Icon={Car} title="Traffic" event={traffic.event} onSelectEvent={onSelectEvent}>
        <span className="mb-tile-value">{traffic.value}</span>
        <span className="mb-tile-note">{traffic.event ? `slowdown · ${traffic.sub}` : traffic.sub}</span>
      </Card>
      <Card Icon={Zap} title="Incidents" event={incidents.event} onSelectEvent={onSelectEvent}>
        <span className="mb-tile-value">{incidents.value}</span>
        <span className="mb-tile-note">{incidents.sub}</span>
      </Card>
      {children}
    </section>
  )
}
