import { useMemo, useRef } from 'react'
import { motion, useScroll, useTransform } from 'framer-motion'
import { ChevronRight, Database, LocateFixed, MapPin, Search } from 'lucide-react'
import AreaAlerts from '../app/AreaAlerts.jsx'
import { ConnectionNote } from '../app/Connection.jsx'
import LayerChips from '../app/LayerChips.jsx'
import LocalMap from '../app/LocalMap.jsx'
import Outlook from '../app/Outlook.jsx'
import { Breakdown, LEVELS } from '../app/PulseWhy.jsx'
import SignalFeed from '../app/SignalFeed.jsx'
import { useLocalModel } from '../app/useLocalModel.js'
import { LOCATIONS, RADII_KM } from '../config/locations.config.js'
import { placeTime } from '../lib/hours.js'
import { skyOf } from '../lib/sky.js'
import { formatAgo } from '../lib/time.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'
import Bento from '../scene/Bento.jsx'
import Brief from '../scene/Brief.jsx'
import LinkCards from '../scene/LinkCards.jsx'
import PulseOrb from '../scene/PulseOrb.jsx'
import Rise from '../scene/Rise.jsx'
import ShareButton from '../scene/ShareButton.jsx'
import Sky from '../scene/Sky.jsx'
import { useThemeColor } from '../scene/useThemeColor.js'

/** One place on a large screen: its sky edge to edge, the verdict, then the evidence. */
export default function DesktopLocal({
  location,
  radiusKm,
  myLocation,
  onLocationChange,
  onRadiusChange,
  onSelectEvent,
  onOpenSearch,
  onOpenSources,
}) {
  const reduced = useReducedMotion()
  const {
    events,
    loading,
    area,
    error,
    lastUpdated,
    health,
    layers,
    toggleLayer,
    hasWards,
    scoredWards,
    counts,
    openById,
  } = useLocalModel(location, radiusKm, onSelectEvent)
  const { weather, air, hours, utcOffsetSeconds } = area?.conditions ?? {}
  const now = weather?.current
  const sky = useMemo(
    () => skyOf({ lat: location.lat, lng: location.lng, code: now?.weatherCode }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [location.lat, location.lng, now, lastUpdated],
  )
  useThemeColor(sky.colors[0])

  const pulse = area?.pulse
  const known = Boolean(pulse?.hasData)
  const waiting = !area || area.pending
  const verdict = known ? LEVELS[pulse.level].says : waiting ? 'is being read…' : 'has no live data right now.'

  const heroRef = useRef(null)
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const drift = useTransform(scrollYProgress, (v) => v * 110)
  const fade = useTransform(scrollYProgress, (v) => 1 - Math.max(0, v - 0.25) * 1.5)
  const enter = (delay) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 30 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.8, delay, ease: [0.16, 1, 0.3, 1] },
        }

  return (
    <main className="mb-local dt-local" data-phase={sky.phase}>
      <Sky sky={sky} active />

      <motion.section
        ref={heroRef}
        className="dt-hero"
        style={reduced ? undefined : { y: drift, opacity: fade }}
        aria-label="Area pulse"
        aria-busy={waiting}
      >
        <div key={`${location.lat},${location.lng}`} className="dt-hero-copy">
          <motion.p className="dt-region" {...enter(0)}>
            <MapPin />
            {location.region}
            {hours?.length > 0 && (
              <span>
                {placeTime(Date.now(), utcOffsetSeconds, { weekday: 'long', hour: 'numeric', minute: '2-digit' })}
              </span>
            )}
          </motion.p>
          <motion.h1 {...enter(0.06)} data-long={location.label.length > 16}>
            {location.label}
          </motion.h1>
          <motion.p className="dt-verdict" {...enter(0.12)}>
            {known ? (
              <>
                This area <b data-tone={LEVELS[pulse.level].tone}>{verdict}</b>
              </>
            ) : (
              `${location.label} ${verdict}`
            )}
          </motion.p>
          <motion.p className="mb-now" {...enter(0.18)}>
            {now && (
              <span>
                {Math.round(now.tempC)}° {now.label}
              </span>
            )}
            {now && Number.isFinite(now.feelsLikeC) && <span>Feels like {Math.round(now.feelsLikeC)}°</span>}
            {air?.current && (
              <span>
                AQI {Math.round(air.current.aqi)} {air.current.band}
              </span>
            )}
            {area?.alerts.covering.length > 0 && (
              <span data-alert>
                {area.alerts.covering.length} official alert{area.alerts.covering.length === 1 ? '' : 's'}
              </span>
            )}
          </motion.p>
        </div>
        <PulseOrb pulse={pulse} waiting={waiting} />
      </motion.section>

      <div className="dt-places">
        <button type="button" className="dt-place-icon" onClick={myLocation.locate} disabled={myLocation.locating}>
          <LocateFixed />
          Near me
        </button>
        <button type="button" className="dt-place-icon" onClick={onOpenSearch}>
          <Search />
          Any place
        </button>
        <div role="group" aria-label="Saved places">
          {LOCATIONS.map((l) => (
            <button key={l.id} type="button" aria-pressed={l.id === location.id} onClick={() => onLocationChange(l)}>
              {l.label.split(' / ')[0]}
            </button>
          ))}
        </div>
        <ShareButton text={known ? `${location.label} ${verdict} Area pulse ${pulse.score}/100.` : location.label} />
      </div>

      <div className="mb-content dt-content">
        <ConnectionNote error={error} hasData={Boolean(area)} />
        <AreaAlerts alerts={area?.alerts} onSelectEvent={onSelectEvent} />
        {area?.brief && (known || !waiting) && (
          <Rise>
            <Brief brief={area.brief} />
          </Rise>
        )}
        <Rise>
          <Bento location={location} area={area} events={events} onSelectEvent={onSelectEvent}>
            {known && (
              <article className="mb-card mb-tile mb-whycard" data-wide>
                <Breakdown pulse={pulse} onOpenEvent={openById} open />
              </article>
            )}
          </Bento>
        </Rise>
        <Rise>
          <Outlook conditions={area?.conditions} pending={area?.pending} />
        </Rise>
        <Rise>
          <LinkCards insights={area?.insights ?? []} location={location} onOpenEvent={openById} />
        </Rise>
        <Rise className="dt-mapgrid">
          <section className="mb-card mb-mapcard" aria-label="Live map">
            <header>
              <h3>Around here</h3>
              <div className="mb-segment" role="group" aria-label="Radius">
                {RADII_KM.map((km) => (
                  <button key={km} type="button" aria-pressed={km === radiusKm} onClick={() => onRadiusChange(km)}>
                    {km} km
                  </button>
                ))}
              </div>
            </header>
            <LocalMap
              center={location}
              events={events}
              wards={scoredWards}
              showBusRoutes={hasWards}
              layers={layers}
              radiusKm={radiusKm}
              loading={loading}
              onSelectEvent={onSelectEvent}
            />
            <LayerChips layers={layers} counts={counts} onToggle={toggleLayer} />
          </section>
          <SignalFeed
            events={events}
            location={location}
            radiusKm={radiusKm}
            loading={loading}
            onSelectEvent={onSelectEvent}
          />
        </Rise>
        <button type="button" className="mb-card mb-sourcecard" onClick={onOpenSources}>
          <Database />
          <span>
            <strong>{health.liveSources ?? '–'} live sources behind this page</strong>
            <small>
              {lastUpdated ? `Updated ${formatAgo(lastUpdated.toISOString())}` : 'Waiting for the first update'}
            </small>
          </span>
          <ChevronRight />
        </button>
      </div>
    </main>
  )
}
