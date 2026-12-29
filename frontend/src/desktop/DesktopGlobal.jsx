import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, Flame, Info, Maximize2, Minimize2, Pause, Play } from 'lucide-react'
import { Waiting } from '../app/Connection.jsx'
import { SEVERITY_FILTERS, STATUS_TEXT, useGlobalModel } from '../app/useGlobalModel.js'
import { LAYER_BY_ID, TAGS, headline, layerOf, tagOf } from '../lib/layers.js'
import { SEVERITY_COLORS, SEVERITY_NAMES, colorOf, nameOf } from '../lib/severity.js'
import { deckEmptyMessage } from '../lib/deck.js'
import { formatAgo } from '../lib/time.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'
import CountUp from '../scene/CountUp.jsx'
import Starfield from '../scene/Starfield.jsx'
import { STOP_MS, useTour } from '../scene/useTour.js'
import { useCinema } from './useCinema.js'

const GlobeView = lazy(() => import('../app/GlobeView.jsx'))

function LayersCard({ model }) {
  const { chips, layers, toggleLayer, minSeverity, setMinSeverity, counts, statuses, health } = model
  const [legend, setLegend] = useState(false)
  return (
    <section className="dt-glass dt-layers" aria-label="Filters">
      <div className="mb-segment" role="group" aria-label="Minimum severity">
        {SEVERITY_FILTERS.map(([n, label]) => (
          <button key={n} type="button" aria-pressed={minSeverity === n} onClick={() => setMinSeverity(n)}>
            {n === 1 ? 'Everything' : `Level ${label}`}
          </button>
        ))}
      </div>
      <ul>
        {chips.map(({ id, label, Icon, hint, glyph }) => {
          const status = statuses[id] ?? 'none'
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={layers[id]}
                onClick={() => toggleLayer(id)}
                title={`${hint} Source: ${STATUS_TEXT[status]}.`}
              >
                {legend ? <span className={`cp-glyph cp-glyph--${glyph}`} aria-hidden="true" /> : <Icon />}
                <span>{label}</span>
                <b>{counts[id]}</b>
                <i className="cp-chip-status" data-status={status} aria-label={`source ${STATUS_TEXT[status]}`} />
              </button>
            </li>
          )
        })}
      </ul>
      <button type="button" className="dt-legend-btn" aria-expanded={legend} onClick={() => setLegend((v) => !v)}>
        <Info />
        {legend ? 'Hide legend' : 'Legend'}
      </button>
      {legend && (
        <div className="dt-legend">
          <ul className="mb-ramp">
            {[1, 2, 3, 4, 5].map((s) => (
              <li key={s}>
                <i style={{ background: SEVERITY_COLORS[s] }} />
                {SEVERITY_NAMES[s]}
              </li>
            ))}
          </ul>
          <p>In Satellite, the dark side is where it is night right now. City lights are a NASA composite, not live.</p>
          <p>
            <b>MEDIA</b>: news mentions, not confirmed. <b>ESTIMATED</b>: worked out, not measured. <b>STATIC</b>: real,
            not live.
            {health.mode === 'mock' && (
              <>
                {' '}
                <b>SIMULATED</b>: demo data.
              </>
            )}
          </p>
        </div>
      )}
    </section>
  )
}

function EventRail({ events, tour, loading, mode, onPick }) {
  const listRef = useRef(null)
  useEffect(() => {
    const list = listRef.current
    const row = list?.children[tour.index]
    if (row) list.scrollTo({ top: row.offsetTop - list.clientHeight / 2 + row.clientHeight / 2, behavior: 'smooth' })
  }, [tour.index])
  if (!events.length)
    return (
      <p className="mb-deck-empty">{loading ? <Waiting>Listening to the world…</Waiting> : deckEmptyMessage(mode)}</p>
    )
  return (
    <ul className="dt-rail" ref={listRef}>
      {events.map((e) => {
        const layer = LAYER_BY_ID[layerOf(e)]
        const badge = TAGS[tagOf(e)].badge
        const current = tour.current?.id === e.id
        return (
          <li
            key={e.id}
            style={{ '--sev': colorOf(e.severity), '--stop': `${STOP_MS}ms` }}
            data-current={current}
            data-run={current && tour.touring}
          >
            <button type="button" onClick={() => onPick(e)} aria-current={current || undefined}>
              <span className="mb-event-icon">
                <layer.Icon />
              </span>
              <span>
                <strong>{headline(e)}</strong>
                <small>
                  {nameOf(e.severity)} · {layer.label}
                  {badge && (
                    <b className="cp-feed-badge" data-tag={tagOf(e)}>
                      {badge}
                    </b>
                  )}
                </small>
              </span>
              <time dateTime={e.timestamp}>{formatAgo(e.timestamp).replace(' ago', '')}</time>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** What the globe is looking at, as a caption under it; in cinema mode, as a film title. */
function NowShowing({ tour, count, cinema, onOpen, onCinema }) {
  const reduced = useReducedMotion()
  const event = tour.current
  const layer = event && LAYER_BY_ID[layerOf(event)]
  const badge = event && TAGS[tagOf(event)].badge
  return (
    <div className="dt-now" data-cinema={cinema}>
      <AnimatePresence mode="wait">
        {event && (
          <motion.div
            key={event.id}
            className="dt-caption"
            style={{ '--sev': colorOf(event.severity) }}
            initial={reduced ? false : { opacity: 0, y: 26 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -14 }}
            transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
          >
            <p>
              <i />
              <b>{nameOf(event.severity)}</b>
              {layer.label}
              <span>{formatAgo(event.timestamp)}</span>
              {badge && (
                <b className="cp-feed-badge" data-tag={tagOf(event)}>
                  {badge}
                </b>
              )}
            </p>
            <h2>{headline(event)}</h2>
            <small>{event.source}</small>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="dt-controls">
        <button type="button" onClick={() => tour.step(-1)} aria-label="Previous event" disabled={!count}>
          <ChevronLeft />
        </button>
        <button type="button" className="dt-play" onClick={tour.toggle} disabled={!count}>
          {tour.touring ? <Pause /> : <Play />}
          {tour.touring ? 'Pause' : 'World tour'}
        </button>
        <button type="button" onClick={() => tour.step(1)} aria-label="Next event" disabled={!count}>
          <ChevronRight />
        </button>
        {event && (
          <button type="button" className="dt-wide" onClick={() => onOpen(event)}>
            Details
          </button>
        )}
        <button type="button" className="dt-wide" onClick={() => onCinema(!cinema)}>
          {cinema ? <Minimize2 /> : <Maximize2 />}
          {cinema ? 'Exit' : 'Cinema'}
        </button>
      </div>
    </div>
  )
}

/** The world as a control room: the planet fills the screen and the panels float over its edges. */
export default function DesktopGlobal({
  active,
  feed,
  focus,
  cinema,
  keysOff,
  onCinema,
  onFlyTo,
  onFocusEvent,
  onSelectEvent,
}) {
  const { loading, error, lastUpdated } = feed
  const model = useGlobalModel(feed, active)
  const { allEvents, visible, deck: events, stats, hotspots } = model
  const tour = useTour({ events, active: active && !keysOff, focus, loop: true, onFlyTo })
  const [released, setReleased] = useState(null) // the event whose aim a hand on the globe undid
  const target = tour.current && released !== tour.current.id ? tour.current : null
  const release = () => {
    tour.stop()
    setReleased(tour.current?.id ?? null)
  }
  const exitCinema = useCallback(() => onCinema(false), [onCinema])
  const idle = useCinema(cinema && active, exitCinema)
  const setCinema = (on) => {
    onCinema(on)
    if (on) {
      setReleased(null)
      tour.start()
    } else tour.stop()
  }
  const pick = (event) => {
    tour.stop()
    setReleased(null)
    tour.visit(event)
  }
  const openHotspot = (h) => {
    const event = allEvents.find((e) => e.id === h.signals[0].eventId)
    if (event) {
      tour.stop()
      onFocusEvent(event)
    }
  }
  const open = (event) => {
    tour.stop()
    if (cinema) onCinema(false)
    onSelectEvent(event)
  }

  const keys = useRef(null)
  keys.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('input, select, textarea')) return
    const onButton = e.target.closest?.('button, a, summary')
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      setReleased(null)
      tour.step(e.key === 'ArrowRight' ? 1 : -1)
    } else if (e.key === ' ' && !onButton) {
      setReleased(null)
      tour.toggle()
    } else if (e.key.toLowerCase() === 'f') setCinema(!cinema)
    else if (e.key === 'Escape' && cinema) setCinema(false)
    else return
    e.preventDefault()
  }
  useEffect(() => {
    if (!active || keysOff) return undefined
    const onKey = (e) => keys.current(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, keysOff])

  return (
    <div className="mb-space dt-space" data-idle={idle}>
      <Starfield active={active} />
      <div className="mb-globe" data-snap="peek" onPointerDown={release} onWheel={release}>
        <i className="mb-globe-ghost" aria-hidden="true" />
        <Suspense fallback={null}>
          <GlobeView
            theme="dark"
            defaultMode="satellite"
            homeAltitude={1.95}
            focusAltitude={cinema ? 0.85 : 1}
            active={active}
            events={visible}
            totalCount={allEvents.length}
            loading={loading}
            error={error}
            lastUpdated={lastUpdated}
            focus={focus}
            onSelectEvent={onSelectEvent}
          />
        </Suspense>
        {target && (
          <i key={target.id} className="mb-reticle" style={{ '--sev': colorOf(target.severity) }} aria-hidden="true" />
        )}
        <i className="dt-vignette" aria-hidden="true" />
      </div>

      <div className="dt-left" inert={cinema}>
        <h1>
          The world,
          <br />
          in pulse.
        </h1>
        <dl className="dt-figures">
          <div>
            <dd>
              <CountUp value={visible.length} />
            </dd>
            <dt>signals</dt>
          </div>
          <div>
            <dd>
              <CountUp value={stats.high} />
            </dd>
            <dt>serious</dt>
          </div>
          <div>
            <dd>
              <CountUp value={stats.countries} />
            </dd>
            <dt>countries</dt>
          </div>
        </dl>
        <LayersCard model={model} />
      </div>

      <aside className="dt-glass dt-right" aria-label="What matters now" inert={cinema}>
        <header>
          <h2>What matters now</h2>
          <span>
            {events.length} of {visible.length}
          </span>
        </header>
        <EventRail events={events} tour={tour} loading={loading} mode={model.health.mode} onPick={pick} />
        {hotspots.length > 0 && (
          <section className="dt-hotspots">
            <h3 title="Different kinds of signal, close together. Not a confirmed common cause.">
              <Flame />
              Compound hotspots
            </h3>
            <ul>
              {hotspots.slice(0, 3).map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => openHotspot(h)} title={h.signals.map((s) => s.title).join('\n')}>
                    <strong>
                      {h.place}
                      {h.country && h.country !== h.place ? `, ${h.country}` : ''}
                    </strong>
                    <small>{h.signals.map((s) => s.family).join(' + ')}</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </aside>

      <NowShowing
        tour={{
          ...tour,
          step: (by) => {
            setReleased(null)
            tour.step(by)
          },
          toggle: () => {
            setReleased(null)
            tour.toggle()
          },
        }}
        count={events.length}
        cinema={cinema}
        onOpen={open}
        onCinema={setCinema}
      />
      {cinema && (
        <div className="dt-reel" aria-hidden="true">
          {events.map((e, i) => (
            <i
              key={e.id}
              data-state={i < tour.index ? 'done' : i === tour.index ? (tour.touring ? 'run' : 'done') : undefined}
              style={{ '--stop': `${STOP_MS}ms` }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
