import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Share2 } from 'lucide-react'
import AreaAlerts from './AreaAlerts.jsx'
import Insights from './Insights.jsx'
import LocalMap from './LocalMap.jsx'
import LocationSelector from './LocationSelector.jsx'
import Outlook from './Outlook.jsx'
import PulseCard from './PulseCard.jsx'
import SignalFeed from './SignalFeed.jsx'
import SourceStrip from './SourceStrip.jsx'
import Tiles from './Tiles.jsx'
import { useArea, useHealth, useLocalEvents, useWards } from './useEvents.js'
import { layerLabel, layerOf } from '../lib/layers.js'
import { scoreWards } from '../lib/scoreWards.js'
import { readStored, writeStored } from '../lib/storage.js'

const LAYERS_KEY = 'cp.localLayers'
const HIDDEN_BY_DEFAULT = ['news', 'exposure']
// Rough box around the ward dataset: elsewhere there is no point downloading 300 KB of polygons.
const nearJaipur = ({ lat, lng }) => Math.abs(lat - 26.95) < 0.9 && Math.abs(lng - 75.85) < 0.9

function ShareButton() {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
    } catch {
      window.prompt('Copy this link', window.location.href) // clipboard blocked (http, permissions)
    }
  }
  return (
    <button type="button" className="cp-recenter" onClick={share}>
      {copied ? <Check /> : <Share2 />}
      <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
    </button>
  )
}

/** Chips for the layers that have something to show here. */
function LayerChips({ layers, counts, onToggle }) {
  return (
    <div className="cp-layerchips" role="group" aria-label="Map layers">
      {counts.map(([id, count]) => (
        <button key={id} type="button" className="cp-chip" aria-pressed={layers[id] !== false} onClick={() => onToggle(id)}>
          <i className={`cp-source-dot ${id === 'simulated' ? 'is-mock' : ''}`} />{id === 'wards' ? 'Wards' : layerLabel(id)} <small>{count}</small>
        </button>
      ))}
    </div>
  )
}

export default function LocalView({ location, radiusKm, onLocationChange, onRadiusChange, onSelectEvent, onOpenSearch }) {
  const { events, loading } = useLocalEvents(location, radiusKm)
  const { area, error, lastUpdated } = useArea(location, radiusKm)
  const health = useHealth()

  const [layers, setLayers] = useState(() => readStored(LAYERS_KEY) ?? Object.fromEntries(HIDDEN_BY_DEFAULT.map((id) => [id, false])))
  useEffect(() => writeStored(LAYERS_KEY, layers), [layers])
  const toggleLayer = (id) => setLayers((old) => ({ ...old, [id]: old[id] === false }))

  const hasWards = nearJaipur(location)
  const wards = useWards(hasWards)
  const scoredWards = useMemo(() => (hasWards ? scoreWards(wards, events) : null), [hasWards, wards, events])
  const counts = useMemo(() => {
    const c = new Map()
    if (scoredWards) c.set('wards', scoredWards.features.length)
    for (const e of events) c.set(layerOf(e), (c.get(layerOf(e)) ?? 0) + 1)
    return [...c]
  }, [events, scoredWards])

  /** Open the event behind a pulse factor or a piece of evidence. */
  const openById = useCallback((id) => {
    const all = [...events, ...(area?.alerts.covering ?? []).map((a) => a.event), ...(area?.alerts.regional ?? []).map((a) => a.event)]
    const event = all.find((e) => e.id === id)
    if (event) onSelectEvent(event)
  }, [events, area, onSelectEvent])

  return (
    <div className="cp-container">
      <section className="cp-hero cp-hero--local">
        <div>
          <p className="cp-eyebrow">Area pulse / {location.region}</p>
          <h1 className="cp-h1">{location.label}</h1>
        </div>
        <ShareButton />
      </section>

      <LocationSelector location={location} radiusKm={radiusKm} onChange={onLocationChange} onRadiusChange={onRadiusChange} onOpenSearch={onOpenSearch} />

      <PulseCard location={location} area={area} error={error} lastUpdated={lastUpdated} onOpenEvent={openById} />
      <AreaAlerts alerts={area?.alerts} onSelectEvent={onSelectEvent} />
      <Tiles area={area} events={events} onSelectEvent={onSelectEvent} />
      <Outlook conditions={area?.conditions} pending={area?.pending} />

      <section className="cp-local-grid">
        <article className="cp-card cp-mapcard">
          <header className="cp-card-head">
            <div>
              <p className="cp-label">Live map</p>
              <h3 className="cp-card-title">Activity around {location.label}</h3>
            </div>
          </header>
          <LayerChips layers={layers} counts={counts} onToggle={toggleLayer} />
          <LocalMap center={location} events={events} wards={scoredWards} showBusRoutes={hasWards} layers={layers} radiusKm={radiusKm} loading={loading} onSelectEvent={onSelectEvent} />
        </article>

        <div className="cp-side">
          <Insights insights={area?.insights ?? []} location={location} onOpenEvent={openById} />
          <SignalFeed events={events} location={location} radiusKm={radiusKm} loading={loading} onSelectEvent={onSelectEvent} />
        </div>
      </section>

      <SourceStrip health={health} />
    </div>
  )
}
