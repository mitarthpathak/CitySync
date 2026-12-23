import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, useMotionValueEvent, useScroll, useTransform } from 'framer-motion'
import { Activity, Check, ChevronDown, ChevronRight, Clock3, Database, ListChecks, MapPin, Share2 } from 'lucide-react'
import AreaAlerts from '../app/AreaAlerts.jsx'
import LocalMap from '../app/LocalMap.jsx'
import { LayerChips } from '../app/LocalView.jsx'
import { Breakdown, LEVELS } from '../app/PulseCard.jsx'
import SignalFeed from '../app/SignalFeed.jsx'
import { useLocalModel } from '../app/useLocalModel.js'
import { LOCATIONS, RADII_KM } from '../config/locations.config.js'
import { placeTime } from '../lib/hours.js'
import { skyOf } from '../lib/sky.js'
import { thump, tick } from '../lib/haptics.js'
import { formatAgo } from '../lib/time.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'
import Bento from './Bento.jsx'
import LinkCards from './LinkCards.jsx'
import MobileOutlook from './MobileOutlook.jsx'
import PulseOrb from './PulseOrb.jsx'
import Sky from './Sky.jsx'
import { useThemeColor } from './useThemeColor.js'

const SWIPE_PX = 60
const SWIPE_VELOCITY = 380

/** Rises into place the first time it is scrolled to. */
function Rise({ children, className }) {
  const reduced = useReducedMotion()
  return (
    <motion.div className={className} initial={reduced ? false : { opacity: 0, y: 34 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -8% 0px' }} transition={{ type: 'spring', stiffness: 130, damping: 20 }}>
      {children}
    </motion.div>
  )
}

function ShareButton({ text }) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return undefined
    const timer = setTimeout(() => setDone(false), 2000)
    return () => clearTimeout(timer)
  }, [done])
  const share = async () => {
    const url = window.location.href
    try {
      if (navigator.share) { await navigator.share({ title: 'CitySync', text, url }); return }
      await navigator.clipboard.writeText(url)
      setDone(true)
    } catch (err) {
      if (err?.name !== 'AbortError') window.prompt('Copy this link', url)
    }
  }
  return <button type="button" className="mb-glassbtn" onClick={share} aria-label={done ? 'Link copied' : 'Share this place'}>{done ? <Check /> : <Share2 />}</button>
}

function Brief({ brief }) {
  const rows = [
    ['Now', Activity, brief.now.slice(0, 4).map((i) => i.text)],
    ['Next', Clock3, brief.next.slice(0, 3).map((i) => i.text)],
    ['Do', ListChecks, brief.actions.slice(0, 3)],
  ].filter(([, , items]) => items.length)
  if (!rows.length) return null
  return (
    <section className="mb-card mb-brief" aria-label="Brief">
      {rows.map(([title, Icon, items]) => (
        <div key={title}>
          <i><Icon /></i>
          <div><h3>{title}</h3><ul>{items.map((text) => <li key={text}>{text}</li>)}</ul></div>
        </div>
      ))}
    </section>
  )
}

/** One place on a phone: its sky, its pulse, then everything behind that verdict. */
export default function MobileLocal({ location, radiusKm, onLocationChange, onRadiusChange, onSelectEvent, onOpenSearch, onOpenSources }) {
  const reduced = useReducedMotion()
  const { events, loading, area, error, lastUpdated, health, layers, toggleLayer, hasWards, scoredWards, counts, openById } = useLocalModel(location, radiusKm, onSelectEvent)
  const weather = area?.conditions?.weather?.current
  const offsetSec = area?.conditions?.hours?.length ? area.conditions.utcOffsetSeconds : null
  // Recomputed with every refresh, so an open page still sees the sun go down.
  const sky = useMemo(() => skyOf({ lat: location.lat, lng: location.lng, code: weather?.weatherCode }), [location.lat, location.lng, weather, lastUpdated]) // eslint-disable-line react-hooks/exhaustive-deps
  useThemeColor(sky.colors[0])

  const pulse = area?.pulse
  const known = Boolean(pulse?.hasData)
  const waiting = !area || area.pending
  const verdict = known ? LEVELS[pulse.level].says : waiting ? 'is being read…' : 'has no live data right now.'

  // ---- scrolling: the hero sinks back, a compact bar takes over ----
  const { scrollY } = useScroll()
  const heroOpacity = useTransform(scrollY, [0, 380], [1, 0])
  const heroScale = useTransform(scrollY, [0, 380], [1, 0.9])
  const [past, setPast] = useState(false)
  useMotionValueEvent(scrollY, 'change', (v) => setPast(v > 330))
  const [asleep, setAsleep] = useState(false)
  useMotionValueEvent(scrollY, 'change', (v) => setAsleep(v > window.innerHeight * 1.4))

  // ---- swiping between places ----
  const places = useMemo(() => (location.id === 'custom' ? [location, ...LOCATIONS] : LOCATIONS), [location])
  const place = places.findIndex((p) => p.id === location.id)
  const direction = useRef(0)
  const go = (step) => {
    const next = places[place + step]
    if (!next) return
    direction.current = Math.sign(step)
    thump()
    onLocationChange(next)
  }
  const onPanEnd = (_, { offset, velocity }) => {
    if (Math.abs(offset.x) < Math.abs(offset.y) * 1.3) return
    if (Math.abs(offset.x) > SWIPE_PX || Math.abs(velocity.x) > SWIPE_VELOCITY) go(offset.x < 0 ? 1 : -1)
  }

  return (
    <main className="mb-local" data-phase={sky.phase}>
      <Sky sky={sky} active={!asleep} />

      <div className="mb-bar" data-on={past} inert={!past}>
        <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' })}>
          <strong>{location.label}</strong>
          <span>{weather ? `${Math.round(weather.tempC)}° ${weather.label}` : location.region}</span>
        </button>
        {known && <b data-tone={LEVELS[pulse.level].tone}>{pulse.score}<small>{pulse.level}</small></b>}
      </div>

      <motion.section className="mb-hero" style={reduced ? undefined : { opacity: heroOpacity, scale: heroScale }} onPanEnd={onPanEnd} aria-label="Area pulse" aria-busy={waiting}>
        <header>
          <button type="button" className="mb-place" onClick={onOpenSearch} aria-label={`${location.label}. Search another place`}>
            <small><MapPin />{location.region}{Number.isFinite(offsetSec) && ` · ${placeTime(Date.now(), offsetSec, { hour: 'numeric', minute: '2-digit' })}`}</small>
            <span>{location.label}<ChevronDown /></span>
          </button>
          <ShareButton text={known ? `${location.label} ${verdict} Area pulse ${pulse.score}/100.` : location.label} />
        </header>
        <motion.div key={`${location.lat},${location.lng}`} className="mb-hero-body" initial={reduced || !direction.current ? false : { opacity: 0, x: direction.current * 90 }} animate={{ opacity: 1, x: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 26 }}>
          <PulseOrb pulse={pulse} waiting={waiting} />
          <h1>{known ? <>This area <em>{verdict}</em></> : `${location.label} ${verdict}`}</h1>
          <p className="mb-now">
            {weather && <span>{Math.round(weather.tempC)}° {weather.label}</span>}
            {area?.conditions?.air?.current && <span>AQI {Math.round(area.conditions.air.current.aqi)}</span>}
            {area?.alerts.covering.length > 0 && <span data-alert>{area.alerts.covering.length} official alert{area.alerts.covering.length === 1 ? '' : 's'}</span>}
          </p>
        </motion.div>
        <div className="mb-dots" role="group" aria-label="Saved places">
          {places.map((p, i) => <button key={p.id} type="button" aria-label={p.label} aria-current={i === place || undefined} onClick={() => i !== place && go(i - place)} />)}
        </div>
      </motion.section>

      <div className="mb-content">
        {error && <p className="mb-card mb-hint" role="status">Can&apos;t reach the CitySync server; retrying{area ? ' (showing the last reading)' : ''}.</p>}
        {area?.brief && (known || !waiting) && <Rise><Brief brief={area.brief} /></Rise>}
        <AreaAlerts alerts={area?.alerts} onSelectEvent={onSelectEvent} />
        <Rise><Bento location={location} area={area} events={events} onSelectEvent={onSelectEvent} /></Rise>
        <Rise><MobileOutlook conditions={area?.conditions} pending={area?.pending} /></Rise>
        <Rise><LinkCards insights={area?.insights ?? []} location={location} onOpenEvent={openById} /></Rise>
        <Rise>
          <section className="mb-card mb-mapcard" aria-label="Live map">
            <header><h3>Around here</h3><span>{events.length} signals</span></header>
            <LocalMap preview center={location} events={events} wards={scoredWards} showBusRoutes={hasWards} layers={layers} radiusKm={radiusKm} loading={loading} onSelectEvent={onSelectEvent} />
            <div className="mb-segment" role="group" aria-label="Radius">
              {RADII_KM.map((km) => <button key={km} type="button" aria-pressed={km === radiusKm} onClick={() => { tick(); onRadiusChange(km) }}>{km} km</button>)}
            </div>
            <LayerChips layers={layers} counts={counts} onToggle={toggleLayer} />
          </section>
        </Rise>
        <Rise><SignalFeed events={events} location={location} radiusKm={radiusKm} loading={loading} onSelectEvent={onSelectEvent} /></Rise>
        {known && <Rise><section className="mb-card mb-whycard"><Breakdown pulse={pulse} onOpenEvent={openById} /></section></Rise>}
        <button type="button" className="mb-card mb-sourcecard" onClick={onOpenSources}>
          <Database /><span><strong>{health.liveSources ?? '–'} live sources</strong><small>{lastUpdated ? `Updated ${formatAgo(lastUpdated.toISOString())}` : 'Waiting for the first update'}</small></span><ChevronRight />
        </button>
      </div>
    </main>
  )
}
