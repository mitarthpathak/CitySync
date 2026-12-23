import { useEffect, useRef, useState } from 'react'
import { LocateFixed, Search, X } from 'lucide-react'
import { LOCATIONS, RADII_KM, findLocationById, toLocation } from '../config/locations.config.js'

const NOTE_TEXT = {
  denied: 'Location permission denied. Pick or search for a place instead.',
  unavailable: "Location isn't available on this device. Pick or search for a place instead.",
  timeout: 'Location request timed out. Try again, or search for a place.',
  error: "Couldn't get your location. Pick or search for a place instead.",
}
const NOTE_AUTOHIDE_MS = 6000

/**
 * Chooses the point and radius that drive the LOCAL view: presets, a search for any place, or the
 * browser's own location. When that fails, the current place stays and a short note says why.
 */
export default function LocationSelector({ location, radiusKm, onChange, onRadiusChange, onOpenSearch }) {
  const [locating, setLocating] = useState(false)
  const [note, setNote] = useState(null) // null | 'denied' | 'unavailable' | 'timeout' | 'error'
  const noteTimer = useRef(0)

  useEffect(() => () => clearTimeout(noteTimer.current), [])

  const showNote = (reason) => {
    setNote(reason)
    clearTimeout(noteTimer.current)
    noteTimer.current = setTimeout(() => setNote(null), NOTE_AUTOHIDE_MS)
  }

  const useMyLocation = () => {
    // A truthiness check, not `'geolocation' in navigator`: some environments expose the
    // property as null/undefined rather than omitting it, and either way there's nothing to call.
    if (!navigator.geolocation) {
      showNote('unavailable')
      return
    }
    setLocating(true)
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocating(false)
          // ~100 m is plenty for a neighbourhood view, and the point ends up in a shareable link
          const round = (n) => Math.round(n * 1000) / 1000
          onChange(toLocation({ lat: round(position.coords.latitude), lng: round(position.coords.longitude), label: 'My location' }))
        },
        (error) => {
          setLocating(false)
          // 1 = PERMISSION_DENIED, 2 = POSITION_UNAVAILABLE, 3 = TIMEOUT (GeolocationPositionError)
          showNote(error.code === 1 ? 'denied' : error.code === 2 ? 'unavailable' : error.code === 3 ? 'timeout' : 'error')
        },
        { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
      )
    } catch {
      // A non-standard geolocation shim that throws synchronously instead of using the
      // error callback; still never leave the UI stuck (button disabled, no feedback).
      setLocating(false)
      showNote('error')
    }
  }

  const onPreset = (e) => {
    const preset = findLocationById(e.target.value)
    if (preset) onChange(preset)
  }

  return (
    <div className="cp-locpicker">
      <div className="cp-locpicker-row">
        <button type="button" className="cp-locbtn" onClick={useMyLocation} disabled={locating} aria-busy={locating}>
          <LocateFixed className={locating ? 'is-spinning' : undefined} />
          {locating ? 'Locating…' : 'Use my location'}
        </button>

        <select className="cp-locselect" value={location.id} onChange={onPreset} aria-label="Preset location">
          {location.id === 'custom' && <option value="custom">{location.label}</option>}
          {LOCATIONS.map((loc) => (
            <option key={loc.id} value={loc.id}>{loc.label}</option>
          ))}
        </select>

        <button type="button" className="cp-locbtn" onClick={onOpenSearch}><Search />Search any place</button>

        <label className="cp-locradius">
          Within
          <select className="cp-locselect" value={radiusKm} onChange={(e) => onRadiusChange(Number(e.target.value))}>
            {RADII_KM.map((km) => <option key={km} value={km}>{km} km</option>)}
          </select>
        </label>
      </div>

      {note && (
        <p className="cp-locnote" role="status">
          <span>{NOTE_TEXT[note]}</span>
          <button type="button" onClick={() => setNote(null)} aria-label="Dismiss"><X /></button>
        </p>
      )}
    </div>
  )
}
