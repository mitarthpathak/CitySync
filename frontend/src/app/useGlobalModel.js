import { useEffect, useMemo, useState } from 'react'
import { useHealth, useHotspots } from './useEvents.js'
import { LAYERS, LAYER_BY_ID, LAYER_IDS, layerOf, layerStatuses, tagOf } from '../lib/layers.js'
import { readStored, writeStored } from '../lib/storage.js'

const PREFS_KEY = 'cp.globeLayers'
const DECK_SIZE = 14
export const STATUS_TEXT = {
  live: 'live',
  estimate: 'our own estimate',
  mock: 'demo data',
  waiting: 'first data on its way',
  down: 'source down',
  none: 'no source yet',
}

export const SEVERITY_FILTERS = [
  [1, 'All'],
  [3, '3+'],
  [4, '4+'],
]

function readPrefs() {
  const stored = readStored(PREFS_KEY)
  const layers = Object.fromEntries(LAYER_IDS.map((id) => [id, stored?.[id] !== false]))
  const minSeverity = SEVERITY_FILTERS.some(([n]) => n === stored?.minSeverity) ? stored.minSeverity : 1
  return { layers, minSeverity }
}

/** The first `size` events by `order`, taken one layer at a time so no layer crowds out the rest. */
function interleave(events, order, size) {
  const byLayer = new Map()
  for (const e of [...events].sort(order)) {
    const id = layerOf(e)
    if (!byLayer.has(id)) byLayer.set(id, [])
    byLayer.get(id).push(e)
  }
  const queues = LAYER_IDS.map((id) => byLayer.get(id) ?? []).filter((q) => q.length)
  const out = []
  while (out.length < size && queues.some((q) => q.length)) {
    for (const q of queues) if (q.length && out.length < size) out.push(q.shift())
  }
  return out
}

/** Everything the world view shows, worked out once for the desktop and the mobile layout. */
export function useGlobalModel(feed, active) {
  // Neighbourhood layers (transit, wards' facilities...) belong to the Local map only.
  const allEvents = useMemo(() => feed.events.filter((e) => LAYER_BY_ID[layerOf(e)]), [feed.events])
  const health = useHealth()
  const hotspots = useHotspots(active)

  const [{ layers, minSeverity }, setPrefs] = useState(readPrefs)
  const toggleLayer = (id) => setPrefs((p) => ({ ...p, layers: { ...p.layers, [id]: !p.layers[id] } }))
  useEffect(() => writeStored(PREFS_KEY, { ...layers, minSeverity }), [layers, minSeverity])

  const counts = useMemo(() => {
    const c = Object.fromEntries(LAYER_IDS.map((id) => [id, 0]))
    for (const e of allEvents) if (e.severity >= minSeverity) c[layerOf(e)] += 1
    return c
  }, [allEvents, minSeverity])
  const statuses = useMemo(() => layerStatuses(health.sources), [health.sources])
  const visible = useMemo(
    () => allEvents.filter((e) => layers[layerOf(e)] && e.severity >= minSeverity),
    [allEvents, layers, minSeverity],
  )

  const setMinSeverity = (n) => setPrefs((p) => ({ ...p, minSeverity: n }))

  // Only the offline demo has simulated data; a chip for it anywhere else would only raise questions.
  const chips = useMemo(
    () => LAYERS.filter((l) => l.id !== 'simulated' || health.mode === 'mock' || counts.simulated > 0),
    [health.mode, counts.simulated],
  )

  // Deck: what is worth looking at first. Real signals only, the most serious of each layer. Our
  // estimate of an ordinary rush hour is no reason to travel around the world.
  const deck = useMemo(
    () =>
      interleave(
        visible.filter(
          (e) =>
            !['SIMULATED', 'REAL_STATIC'].includes(tagOf(e)) && !(e.type === 'traffic' && tagOf(e) === 'ESTIMATED'),
        ),
        (a, b) => b.severity - a.severity || Date.parse(b.timestamp) - Date.parse(a.timestamp),
        DECK_SIZE,
      ),
    [visible],
  )

  const stats = useMemo(() => {
    const cities = new Set()
    const countries = new Set()
    for (const e of allEvents) {
      if (!e.raw?.city || e.isSimulated) continue
      cities.add(e.raw.city)
      if (e.raw.country) countries.add(e.raw.country)
    }
    return {
      high: visible.filter((e) => e.severity >= 4 && tagOf(e) !== 'SIMULATED').length,
      alerts: counts.alerts,
      cities: cities.size,
      countries: countries.size,
    }
  }, [allEvents, visible, counts.alerts])
  const realSources = health.sources
    ? Object.values(health.sources).filter((s) => s.status !== 'disabled' && !s.simulated && !s.estimated && !s.static)
        .length
    : null

  return {
    allEvents,
    visible,
    chips,
    layers,
    toggleLayer,
    minSeverity,
    setMinSeverity,
    counts,
    statuses,
    deck,
    stats,
    health,
    realSources,
    hotspots,
  }
}
