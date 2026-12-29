import { lazy, Suspense, useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, Flame } from 'lucide-react'
import { LivePill } from '../app/Connection.jsx'
import Logo from '../app/Logo.jsx'
import { SEVERITY_FILTERS, STATUS_TEXT, useGlobalModel } from '../app/useGlobalModel.js'
import { SEVERITY_COLORS, SEVERITY_NAMES, colorOf } from '../lib/severity.js'
import { tick } from '../lib/haptics.js'
import CountUp from '../scene/CountUp.jsx'
import EventDeck, { useEventDeck } from './EventDeck.jsx'
import SnapSheet from './SnapSheet.jsx'
import Starfield from '../scene/Starfield.jsx'

const GlobeView = lazy(() => import('../app/GlobeView.jsx'))

const PEEK_PX = 316 // handle, headline, one row of cards, and the tab bar over them

/** The world on a phone: a full-screen globe in space with everything else in a sheet below it. */
export default function MobileGlobal({ active, feed, focus, onFlyTo, onFocusEvent, onSelectEvent }) {
  const { loading, error, lastUpdated } = feed
  const {
    allEvents,
    visible,
    chips,
    layers,
    toggleLayer,
    minSeverity,
    setMinSeverity,
    counts,
    statuses,
    deck: events,
    stats,
    health,
    realSources,
    hotspots,
  } = useGlobalModel(feed, active)
  const [snap, setSnap] = useState('peek')
  const deck = useEventDeck({ focus, events, active, onFlyTo })
  const [aimed, setAimed] = useState(null) // the globe left the current card once a finger turned it
  const target = deck.current && aimed !== deck.current.id ? deck.current : null
  const touchGlobe = () => {
    deck.stop()
    setAimed(deck.current?.id ?? null)
  }

  const openHotspot = useCallback(
    (h) => {
      const event = allEvents.find((e) => e.id === h.signals[0].eventId)
      if (!event) return
      setSnap('peek')
      onFocusEvent(event)
    },
    [allEvents, onFocusEvent],
  )

  return (
    <div className="mb-space">
      <Starfield active={active} />
      <div className="mb-globe" data-snap={snap} style={{ '--peek': `${PEEK_PX}px` }} onPointerDown={touchGlobe}>
        <i className="mb-globe-ghost" aria-hidden="true" />
        <Suspense fallback={null}>
          <GlobeView
            theme="dark"
            defaultMode="satellite"
            homeAltitude={1.7}
            focusAltitude={1.5}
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
      </div>

      <header className="mb-top">
        <Link to="/" className="mb-brand" aria-label="CitySync: back to the landing page">
          <Logo />
          <span>CitySync</span>
        </Link>
        <LivePill />
      </header>
      <h1 className="mb-title" data-hidden={deck.touring || snap !== 'peek'}>
        The world,
        <br />
        in pulse.
      </h1>

      <SnapSheet
        peek={PEEK_PX}
        snap={snap}
        onSnap={setSnap}
        label="Live signals"
        header={
          <>
            <div className="mb-sheet-title">
              <div>
                <h2>
                  <CountUp value={visible.length} /> signals
                </h2>
                <p>
                  {stats.high} serious · {stats.cities} cities reporting
                </p>
              </div>
              {deck.button}
            </div>
            {deck.progress}
            <EventDeck deck={deck} events={events} loading={loading} mode={health.mode} onSelectEvent={onSelectEvent} />
          </>
        }
      >
        {hotspots.length > 0 && (
          <section className="mb-block">
            <h3>
              <Flame />
              Compound hotspots
            </h3>
            <p className="mb-hint">Different kinds of signal, close together. Not a confirmed common cause.</p>
            <ul className="mb-list">
              {hotspots.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => openHotspot(h)}>
                    <span>
                      <strong>
                        {h.place}
                        {h.country && h.country !== h.place ? `, ${h.country}` : ''}
                      </strong>
                      <small>{h.signals.map((s) => s.family).join(' + ')}</small>
                    </span>
                    <ChevronRight />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mb-block">
          <h3>Severity</h3>
          <div className="mb-segment" role="group" aria-label="Minimum severity">
            {SEVERITY_FILTERS.map(([n, label]) => (
              <button
                key={n}
                type="button"
                aria-pressed={minSeverity === n}
                onClick={() => {
                  tick()
                  setMinSeverity(n)
                }}
              >
                {n === 1 ? 'Everything' : `Level ${label}`}
              </button>
            ))}
          </div>
          <ul className="mb-ramp">
            {[1, 2, 3, 4, 5].map((s) => (
              <li key={s}>
                <i style={{ background: SEVERITY_COLORS[s] }} />
                {SEVERITY_NAMES[s]}
              </li>
            ))}
          </ul>
        </section>

        <section className="mb-block">
          <h3>Layers</h3>
          <div className="mb-layers">
            {chips.map(({ id, label, Icon }) => {
              const state = statuses[id] ?? 'none'
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={layers[id]}
                  onClick={() => {
                    tick()
                    toggleLayer(id)
                  }}
                >
                  <Icon />
                  <span>{label}</span>
                  <b>{counts[id]}</b>
                  <i className="cp-chip-status" data-status={state} aria-label={`source ${STATUS_TEXT[state]}`} />
                </button>
              )
            })}
          </div>
        </section>

        <section className="mb-block mb-stats">
          <div>
            <strong>
              {health.liveSources ?? '–'}
              <small>/{realSources ?? '–'}</small>
            </strong>
            <span>feeds live</span>
          </div>
          <div>
            <strong>{stats.alerts}</strong>
            <span>official alerts</span>
          </div>
          <div>
            <strong>{stats.countries}</strong>
            <span>countries</span>
          </div>
        </section>
        <p className="mb-hint mb-block">
          <b>MEDIA</b>: news mentions, not confirmed. <b>ESTIMATED</b>: worked out, not measured. <b>STATIC</b>: real,
          not live.
          {health.mode === 'mock' && (
            <>
              {' '}
              <b>SIMULATED</b>: demo data.
            </>
          )}
        </p>
      </SnapSheet>
    </div>
  )
}
