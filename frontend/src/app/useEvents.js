import { apiUrl } from '../lib/api.js'
import { useResource } from '../lib/live.js'
import { isValidEvent } from '../lib/severity.js'

// Every read of the backend, as hooks. Fetching, sharing, retrying and live refresh are in lib/live.js.

const EMPTY = []
/** Keep only well-formed events; one bad record must not take the view down. */
const parseEvents = (data) => {
  if (!Array.isArray(data)) throw new Error('unexpected response shape')
  return data.filter(isValidEvent)
}
const unwrap = (body) => {
  if (!body?.ok) throw new Error(body?.error || 'unexpected response shape')
  return body.data
}

const EVENTS = { pollMs: 45_000, push: true, parse: parseEvents }
const AREA = { pollMs: 60_000, push: true, parse: unwrap, retryWhile: (d) => d.pending } // cold point: its forecast is being fetched
const HOTSPOTS = { pollMs: 90_000, push: true, parse: unwrap }
const HEALTH = { pollMs: 30_000, push: true }
const WARDS = { pollMs: 24 * 60 * 60 * 1000 }

/** Everything on the globe. `active: false` pauses refreshing (view hidden) but keeps the data. */
export function useGlobalEvents(active = true) {
  const { data, ...rest } = useResource(apiUrl('/events', { scope: 'global' }), EVENTS, active)
  return { events: data ?? EMPTY, ...rest }
}

/** Events within `radiusKm` of a point. */
export function useLocalEvents({ lat, lng }, radiusKm) {
  const { data, ...rest } = useResource(apiUrl('/events', { scope: 'local', lat, lng, radius: radiusKm }), EVENTS)
  return { events: data ?? EMPTY, ...rest }
}

/** Pulse, brief, possible links, conditions and official alerts for a point (GET /api/local). */
export function useArea({ lat, lng, admin }, radiusKm) {
  const { data, ...rest } = useResource(apiUrl('/api/local', { lat, lng, radius: radiusKm, admin: admin || null }), AREA)
  return { area: data, ...rest }
}

/** Places where independent kinds of serious signal coincide (GET /api/globe). */
export function useHotspots(active = true) {
  return useResource(apiUrl('/api/globe'), HOTSPOTS, active).data?.hotspots ?? EMPTY
}

/** GET /health -> { status: 'ok' | 'offline' | null, mode, count, liveSources, layers, sources, error, lastUpdated } */
export function useHealth() {
  const { data, error, lastUpdated } = useResource(apiUrl('/health'), HEALTH)
  return { ...data, status: error ? 'offline' : data?.status ?? null, error, lastUpdated }
}

/** Jaipur ward polygons, only fetched when wanted. */
export const useWards = (wanted) => useResource(apiUrl('/api/wards'), WARDS, wanted).data
