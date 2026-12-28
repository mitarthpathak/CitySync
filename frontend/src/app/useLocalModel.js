import { useCallback, useEffect, useMemo, useState } from 'react'
import { useArea, useHealth, useLocalEvents, useWards } from './useEvents.js'
import { layerOf } from '../lib/layers.js'
import { scoreWards } from '../lib/scoreWards.js'
import { readStored, writeStored } from '../lib/storage.js'

const LAYERS_KEY = 'cp.localLayers'
const HIDDEN_BY_DEFAULT = ['news', 'exposure']
// Rough box around the ward dataset: elsewhere there is no point downloading 300 KB of polygons.
const nearJaipur = ({ lat, lng }) => Math.abs(lat - 26.95) < 0.9 && Math.abs(lng - 75.85) < 0.9

/** Everything the area view shows, worked out once for the desktop and the mobile layout. */
export function useLocalModel(location, radiusKm, onSelectEvent) {
  const { events, loading: asking } = useLocalEvents(location, radiusKm)
  const { area, error, lastUpdated } = useArea(location, radiusKm)
  const health = useHealth()
  // Right after the server started, "nothing here" may only mean that its sources have not answered yet.
  const loading = asking || (events.length === 0 && health.waitingSources > 0)

  const [layers, setLayers] = useState(
    () => readStored(LAYERS_KEY) ?? Object.fromEntries(HIDDEN_BY_DEFAULT.map((id) => [id, false])),
  )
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
  const openById = useCallback(
    (id) => {
      const all = [
        ...events,
        ...(area?.alerts.covering ?? []).map((a) => a.event),
        ...(area?.alerts.regional ?? []).map((a) => a.event),
      ]
      const event = all.find((e) => e.id === id)
      if (event) onSelectEvent(event)
    },
    [events, area, onSelectEvent],
  )

  return {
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
  }
}
