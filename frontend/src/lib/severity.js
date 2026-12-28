// Single source of truth for severity 1-5 styling, shared by GlobeView, LocalMap and EventPanel
// so a pin on the globe, a pin on the map and the panel's chip always agree on colour.

export const SEVERITY_COLORS = { 1: '#94a3b8', 2: '#34c26f', 3: '#f2b01e', 4: '#f97316', 5: '#ef3b4a' } // slate, green, amber, orange, red
export const SEVERITY_NAMES = { 1: 'Info', 2: 'Low', 3: 'Moderate', 4: 'High', 5: 'Critical' }

export const colorOf = (severity) => SEVERITY_COLORS[severity] || SEVERITY_COLORS[1]
export const nameOf = (severity) => SEVERITY_NAMES[severity] || SEVERITY_NAMES[1]

// The LOCAL view's 3-tier palette: the accent tokens in app.css (--cp-blue / --cp-amber / --cp-crimson).
export function toneOf(severity) {
  if (severity >= 4) return 'crimson'
  if (severity === 3) return 'amber'
  return 'blue'
}

/** True when `value` has the shape of a backend event. New event types pass: the backend validates
 *  them, and dropping an unknown one here would silently hide real data. */
export function isValidEvent(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const e = value
  return (
    typeof e.id === 'string' &&
    e.id.length > 0 &&
    typeof e.type === 'string' &&
    e.type.length > 0 &&
    typeof e.title === 'string' &&
    Number.isFinite(e.lat) &&
    Math.abs(e.lat) <= 90 &&
    Number.isFinite(e.lng) &&
    Math.abs(e.lng) <= 180 &&
    typeof e.timestamp === 'string' &&
    !Number.isNaN(Date.parse(e.timestamp)) &&
    Number.isInteger(e.severity) &&
    e.severity >= 1 &&
    e.severity <= 5 &&
    typeof e.source === 'string' &&
    typeof e.isSimulated === 'boolean' &&
    !!e.raw &&
    typeof e.raw === 'object' &&
    !Array.isArray(e.raw)
  )
}
