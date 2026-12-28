// Preset locations for the LOCAL view's location selector. Add more entries here; nothing else
// needs to change. `admin` is the state / province: it decides which state-wide alerts apply.

export const LOCATIONS = [
  {
    id: 'amer-jaipur',
    label: 'Amer, Jaipur',
    admin: 'Rajasthan',
    region: 'Rajasthan, India',
    lat: 26.9855,
    lng: 75.8513,
  },
  {
    id: 'achrol-amity',
    label: 'Achrol / Amity University',
    admin: 'Rajasthan',
    region: 'Rajasthan, India',
    lat: 27.1764,
    lng: 75.9568,
  },
  {
    id: 'jaipur-city',
    label: 'Jaipur City',
    admin: 'Rajasthan',
    region: 'Rajasthan, India',
    lat: 26.9124,
    lng: 75.7873,
  },
  { id: 'delhi', label: 'Delhi', admin: 'Delhi', region: 'Delhi, India', lat: 28.6139, lng: 77.209 },
  { id: 'mumbai', label: 'Mumbai', admin: 'Maharashtra', region: 'Maharashtra, India', lat: 19.076, lng: 72.8777 },
  { id: 'bengaluru', label: 'Bengaluru', admin: 'Karnataka', region: 'Karnataka, India', lat: 12.9716, lng: 77.5946 },
]
export const DEFAULT_LOCATION = LOCATIONS[0]
export const findLocationById = (id) => LOCATIONS.find((l) => l.id === id)

export const RADII_KM = [5, 10, 15, 25, 50]
export const DEFAULT_RADIUS_KM = 15

const clean = (text, max = 80) => (typeof text === 'string' ? text.trim().slice(0, max) : '')

/** Any point on Earth as a location (geolocation, place search, an event, a shared link). */
export function toLocation({ lat, lng, label, admin, region }) {
  const preset = LOCATIONS.find((l) => Math.abs(l.lat - lat) < 1e-4 && Math.abs(l.lng - lng) < 1e-4)
  return (
    preset ?? {
      id: 'custom',
      label: clean(label) || 'Selected point',
      admin: clean(admin) || null,
      region: clean(region) || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      lat,
      lng,
    }
  )
}

// ---- shareable links: /app/local?lat=..&lng=..&name=..&admin=..&region=..&r=.. ----

export function toSearch(location, radiusKm) {
  const q = new URLSearchParams({ lat: location.lat, lng: location.lng })
  if (location.id === 'custom') {
    q.set('name', location.label)
    if (location.admin) q.set('admin', location.admin)
    if (!/^-?\d/.test(location.region)) q.set('region', location.region)
  }
  if (radiusKm !== DEFAULT_RADIUS_KM) q.set('r', radiusKm)
  return `?${q}`
}

/** -> { location, radiusKm }, or null when the link carries no valid point. */
export function fromSearch(search) {
  const q = new URLSearchParams(search)
  if (!q.get('lat') || !q.get('lng')) return null
  const lat = Number(q.get('lat'))
  const lng = Number(q.get('lng'))
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null
  const radiusKm = RADII_KM.includes(Number(q.get('r'))) ? Number(q.get('r')) : DEFAULT_RADIUS_KM
  return {
    location: toLocation({ lat, lng, label: q.get('name'), admin: q.get('admin'), region: q.get('region') }),
    radiusKm,
  }
}
