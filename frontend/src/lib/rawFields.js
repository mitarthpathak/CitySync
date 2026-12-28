// Turns an event's `raw` object into readable rows: units out of the key and onto the value,
// machine-only fields left out.

const UNITS = [
  [/_(c|tempC)$/i, ' °C'],
  [/_?pct$/i, '%'],
  [/_m3s$/i, ' m³/s'],
  [/_mm$/i, ' mm'],
  [/_km$/i, ' km'],
  [/_?km_?h$/i, ' km/h'],
  [/_ugm3$/i, ' µg/m³'],
  [/^pm(2_?5|10)$/i, ' µg/m³'],
  [/_(min|minutes)$/i, ' min'],
]
// Drawn on the map, already in the panel's own rows, or internal.
const HIDDEN = new Set(['route_geometry', 'geometry', 'polygon', 'bbox', 'hazard_kind', 'scores', 'attribution'])
const MAX_JSON = 600

const humanize = (key) => {
  const words = key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase()
  return (words.charAt(0).toUpperCase() + words.slice(1))
    .replace(/\bpm ?2 ?\.?5\b/i, 'PM2.5')
    .replace(/\bpm ?10\b/i, 'PM10')
    .replace(/\baqi\b/i, 'AQI')
    .replace(/\bus aqi\b/i, 'US AQI')
}

const isIsoTime = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v) && !Number.isNaN(Date.parse(v))
const isLinkList = (v) =>
  Array.isArray(v) && v.length > 0 && v.every((x) => x && typeof x === 'object' && typeof x.url === 'string')

/** -> [{ key, label, text } | { key, label, links }], empty and hidden fields left out */
export function rawRows(raw, formatTime = (iso) => iso) {
  const rows = []
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (
      HIDDEN.has(key) ||
      value === null ||
      value === undefined ||
      value === '' ||
      (Array.isArray(value) && !value.length)
    )
      continue
    if (isLinkList(value)) {
      rows.push({ key, label: humanize(key), links: value })
      continue
    }
    const unit = typeof value === 'number' ? UNITS.find(([re]) => re.test(key)) : null
    const label = humanize(unit ? key.replace(unit[0], '') || key : key)
    let text
    if (typeof value === 'number')
      text = `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${unit?.[1] ?? ''}`
    else if (typeof value === 'boolean') text = value ? 'Yes' : 'No'
    else if (isIsoTime(value)) text = formatTime(value)
    else if (typeof value === 'string') text = value
    else if (Array.isArray(value) && value.every((v) => typeof v !== 'object')) text = value.join('; ')
    else {
      text = JSON.stringify(value, null, 2)
      if (text.length > MAX_JSON) continue // a data dump helps nobody; "View source" has it all
    }
    rows.push({ key, label, text })
  }
  return rows
}
