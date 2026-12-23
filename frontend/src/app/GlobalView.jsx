import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronRight, Radio } from 'lucide-react'
import { SEVERITY_FILTERS, STATUS_TEXT, useGlobalModel } from './useGlobalModel.js'
import { LAYERS, LAYER_BY_ID, TAGS, layerOf, tagOf } from '../lib/layers.js'
import { SEVERITY_COLORS, SEVERITY_NAMES } from '../lib/severity.js'
import { formatAgo } from '../lib/time.js'

// The globe (react-globe.gl + three.js) is big and only this screen needs it, so it loads on demand.
const GlobeView = lazy(() => import('./GlobeView.jsx'))

/** A small CSS-drawn sample of how the layer looks on the globe (see GlobeView's textures). */
const Glyph = ({ kind }) => <span className={`cp-glyph cp-glyph--${kind}`} aria-hidden="true" />

/** Places where independent kinds of serious signal coincide; click to fly there. */
function Hotspots({ hotspots, onOpen }) {
  if (hotspots.length === 0) return null
  return (
    <>
      <p className="cp-label cp-label-coverage">Compound hotspots</p>
      <p className="cp-substat">Different kinds of signal, close together. Not a confirmed common cause.</p>
      <ol className="cp-hotspots">
        {hotspots.map((h) => (
          <li key={h.id}>
            <button type="button" onClick={() => onOpen(h)} title={h.signals.map((s) => s.title).join('\n')}>
              <strong>{h.place}{h.country && h.country !== h.place ? `, ${h.country}` : ''}</strong>
              <span>{h.signals.map((s) => s.family).join(' + ')}</span>
            </button>
          </li>
        ))}
      </ol>
    </>
  )
}

/**
 * The world view. `feed` is useGlobalEvents() (AppShell owns it, because the search palette reads
 * it too); `onFocusEvent` opens an event and flies the globe to it.
 */
export default function GlobalView({ active = true, feed, focus, onFocusEvent, onSelectEvent }) {
  const { loading, error, lastUpdated } = feed
  const { allEvents, visible, layers, toggleLayer, minSeverity, setMinSeverity, counts, statuses, ticker, stats, health, realSources, hotspots } = useGlobalModel(feed, active)

  const openHotspot = useCallback((h) => {
    const event = allEvents.find((e) => e.id === h.signals[0].eventId)
    if (event) onFocusEvent(event)
  }, [allEvents, onFocusEvent])

  // The ticker renders as a fixed footer (see app.css's .cp-feedrow), but this
  // component sits inside .cp-view-stack's framer-motion-animated layer - any
  // active transform on an ancestor becomes the containing block for
  // position:fixed descendants, which would trap it instead of the viewport. A
  // portal into the unanimated slot AppShell renders keeps position:fixed honest.
  const [feedSlot, setFeedSlot] = useState(null)
  useEffect(() => { setFeedSlot(document.getElementById('cp-feedrow-slot')) }, [])

  return (
    <>
      <div className="cp-container">
        <section className="cp-hero">
          <div>
            <p className="cp-eyebrow">Live overview / World</p>
            <h1 className="cp-h1">The world, in pulse.</h1>
          </div>
          <p className="cp-updating"><Radio />{error ? 'Reconnecting…' : 'Updating continuously'}</p>
        </section>
      </div>

      {/* Deliberately NOT inside .cp-container: it needs to span the full viewport
          width so the rails sit flush against its true edges (see app.css). */}
      <section className="cp-globe-grid" aria-label="Global overview">
        <aside className="cp-rail cp-rail-left">
          <p className="cp-label">Layers</p>
          <div className="cp-chips">
            {LAYERS.map(({ id, label, Icon, hint }) => {
              const status = statuses[id] ?? 'none'
              return (
                <button
                  key={id}
                  type="button"
                  className="cp-chip cp-chip--layer"
                  aria-pressed={layers[id]}
                  onClick={() => toggleLayer(id)}
                  title={`${hint} Source: ${STATUS_TEXT[status]}.`}
                >
                  <Icon />
                  <span className="cp-chip-label">{label}</span>
                  <span className="cp-chip-count">{counts[id]}</span>
                  <i className="cp-chip-status" data-status={status} aria-label={`source ${STATUS_TEXT[status]}`} />
                </button>
              )
            })}
          </div>

          <div className="cp-sevfilter" role="group" aria-label="Minimum severity">
            <span className="cp-label">Severity</span>
            {SEVERITY_FILTERS.map(([n, label]) => (
              <button key={n} type="button" aria-pressed={minSeverity === n} onClick={() => setMinSeverity(n)}>{label}</button>
            ))}
          </div>

          <details className="cp-legendbox">
            <summary><ChevronRight aria-hidden="true" />Legend</summary>
            <ul className="cp-legend cp-legend--glyphs">
              {LAYERS.map(({ id, label, glyph }) => (
                <li key={id}><Glyph kind={glyph} />{label}</li>
              ))}
              <li><Glyph kind="cluster" />Crowded area (zoom in)</li>
            </ul>
            <p className="cp-label cp-legend-sub">Severity</p>
            <ul className="cp-legend cp-legend--ramp">
              {[1, 2, 3, 4, 5].map((s) => (
                <li key={s}><i className="cp-dot" style={{ background: SEVERITY_COLORS[s] }} />{s} · {SEVERITY_NAMES[s]}</li>
              ))}
            </ul>
            <p className="cp-legend-note">
              <b>MEDIA</b> = news mentions, not confirmed. <b>SIMULATED</b> = generated / mock data. <b>ESTIMATED</b> = model output. <b>STATIC</b> = real but not live.
            </p>
          </details>
        </aside>

        <div className="cp-globe-panel">
          <Suspense fallback={null}>
            <GlobeView
              active={active}
              onSelectEvent={onSelectEvent}
              events={visible}
              totalCount={allEvents.length}
              loading={loading}
              error={error}
              lastUpdated={lastUpdated}
              focus={focus}
            />
          </Suspense>
        </div>

        <aside className="cp-rail cp-rail-right">
          <p className="cp-label">Live sources</p>
          <p className="cp-stat">
            <strong>{health.liveSources ?? '–'}</strong>
            <span>/ {realSources ?? '–'}</span>
          </p>
          <p className="cp-substat">real feeds reporting now</p>

          <p className="cp-label cp-label-coverage">High severity</p>
          <p className="cp-stat">
            <strong>{stats.high}</strong>
            <span>events</span>
          </p>
          <p className="cp-substat">severity 4–5 on visible layers · {stats.alerts} official alert{stats.alerts === 1 ? '' : 's'}</p>

          <p className="cp-label cp-label-coverage2">Coverage</p>
          <p className="cp-stat cp-stat--cities">
            <strong>{stats.cities}</strong>
            <span>cities</span>
          </p>
          <p className="cp-substat">with readings, in {stats.countries} countries</p>

          <Hotspots hotspots={hotspots} onOpen={openHotspot} />
        </aside>
      </section>

      {active && feedSlot && createPortal(
        <section className="cp-feedrow" aria-label="Live feed">
          <span className="cp-feed-label"><i />Live feed</span>
          <div className="cp-ticker">
            {ticker.length === 0 ? (
              <p className="cp-ticker-empty">{loading ? 'Loading events…' : 'No events on the enabled layers.'}</p>
            ) : (
              // Rendered twice for a seamless marquee loop; the copy is hidden from assistive tech.
              <div className="cp-ticker-track">
                {[0, 1].map((copy) => (
                  <ul key={copy} className="cp-feed" aria-hidden={copy === 1 || undefined}>
                    {ticker.map((e) => {
                      const badge = TAGS[tagOf(e)].badge
                      return (
                        <li key={e.id}>
                          <button type="button" className="cp-feed-item" onClick={() => onFocusEvent(e)} tabIndex={copy === 1 ? -1 : undefined}>
                            <i className="cp-dot" style={{ background: SEVERITY_COLORS[e.severity] }} />
                            <em className="cp-feed-layer">{LAYER_BY_ID[layerOf(e)]?.label}</em>
                            <strong>{e.title}</strong>
                            {badge && <b className="cp-feed-badge" data-tag={tagOf(e)}>{badge}</b>}
                            <small>{formatAgo(e.timestamp)}</small>
                            <ChevronRight />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                ))}
              </div>
            )}
          </div>
        </section>,
        feedSlot,
      )}
    </>
  )
}
