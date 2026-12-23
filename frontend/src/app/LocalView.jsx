import { useEffect, useState } from 'react'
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
import { useLocalModel } from './useLocalModel.js'
import { layerLabel } from '../lib/layers.js'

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
export function LayerChips({ layers, counts, onToggle }) {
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
  const { events, loading, area, error, lastUpdated, health, layers, toggleLayer, hasWards, scoredWards, counts, openById } = useLocalModel(location, radiusKm, onSelectEvent)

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
