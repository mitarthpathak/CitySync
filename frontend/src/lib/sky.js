// The sky over a place, worked out rather than fetched: where the sun is (from the date and the
// coordinates) and what the weather code means for how it looks.

const RAD = Math.PI / 180
const DAY_MS = 86_400_000

/** Solar declination (rad) and equation of time (minutes): NOAA's short approximation. */
function solar(ms) {
  const date = new Date(ms)
  const start = Date.UTC(date.getUTCFullYear(), 0, 1)
  const g = ((2 * Math.PI) / 365) * ((ms - start) / DAY_MS - 0.5)
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g)
  const eot =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g))
  return { decl, eot }
}

/** The point on Earth with the sun straight overhead: which half is lit follows from it. */
export function subsolarPoint(ms = Date.now()) {
  const { decl, eot } = solar(ms)
  const lng = 180 - ((ms % DAY_MS) / 60_000 + eot) / 4
  return { lat: decl / RAD, lng: lng > 180 ? lng - 360 : lng < -180 ? lng + 360 : lng }
}

/** Height of the sun above the horizon, in degrees (negative at night). */
export function sunAltitude(lat, lng, ms = Date.now()) {
  const { decl, eot } = solar(ms)
  const minutes = (ms % DAY_MS) / 60_000
  const hourAngle = ((minutes + eot + 4 * lng) / 4 - 180) * RAD
  const sin = Math.sin(lat * RAD) * Math.sin(decl) + Math.cos(lat * RAD) * Math.cos(decl) * Math.cos(hourAngle)
  return Math.asin(Math.max(-1, Math.min(1, sin))) / RAD
}

/**
 * Sunrise and sunset around the solar day that contains `ms`, as epoch ms; good to a few minutes.
 * null where the sun does not rise or does not set that day.
 */
export function sunTimes(lat, lng, ms = Date.now()) {
  const localDay = Math.floor((ms + lng * 240_000) / DAY_MS) * DAY_MS // solar midnight, near enough
  const { decl, eot } = solar(localDay - lng * 240_000 + DAY_MS / 2)
  const cos = (Math.cos(90.833 * RAD) - Math.sin(lat * RAD) * Math.sin(decl)) / (Math.cos(lat * RAD) * Math.cos(decl))
  if (cos > 1 || cos < -1) return null
  const noon = localDay - lng * 240_000 + DAY_MS / 2 - eot * 60_000
  const half = (Math.acos(cos) / RAD) * 240_000
  return { sunrise: noon - half, sunset: noon + half }
}

/** WMO weather code -> what falls or hangs in the air. */
export function weatherKind(code) {
  if (!Number.isFinite(code)) return 'clear'
  if (code >= 95) return 'storm'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 51) return 'rain'
  if (code === 45 || code === 48) return 'fog'
  if (code >= 2) return 'cloud'
  return 'clear'
}

/** 'night' | 'dawn' | 'dusk' | 'day' */
export function phaseOf(lat, lng, ms = Date.now()) {
  const altitude = sunAltitude(lat, lng, ms)
  if (altitude > 8) return 'day'
  if (altitude < -8) return 'night'
  return sunAltitude(lat, lng, ms + 300_000) > altitude ? 'dawn' : 'dusk'
}

// Top, middle and bottom of the sky. White text sits on these, so none is lighter than a mid blue.
const CLEAR = {
  night: ['#050816', '#0f1638', '#27245c'],
  dawn: ['#1d2a5e', '#6a4a86', '#b8604f'],
  day: ['#0f4c96', '#2a6fb8', '#4a84b8'],
  dusk: ['#1a1b4b', '#6b2f72', '#b9503f'],
}
const DULL = {
  night: ['#080b14', '#141a29', '#262d40'],
  dawn: ['#272d45', '#4b4c66', '#7a6263'],
  day: ['#35506e', '#4c6884', '#61788d'],
  dusk: ['#20223b', '#46405c', '#735356'],
}

export function skyOf({ lat, lng, code, ms = Date.now() }) {
  const phase = phaseOf(lat, lng, ms)
  const kind = weatherKind(code)
  return { phase, kind, colors: (kind === 'clear' ? CLEAR : DULL)[phase] }
}
