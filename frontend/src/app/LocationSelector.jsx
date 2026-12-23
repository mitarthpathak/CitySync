import { LocateFixed, Search, X } from 'lucide-react'
import { LOCATIONS, RADII_KM, findLocationById } from '../config/locations.config.js'
import { useMyLocation } from './useMyLocation.js'

/**
 * Chooses the point and radius that drive the LOCAL view: presets, a search for any place, or the
 * browser's own location. When that fails, the current place stays and a short note says why.
 */
export default function LocationSelector({ location, radiusKm, onChange, onRadiusChange, onOpenSearch }) {
  const { locating, note, dismissNote, locate } = useMyLocation(onChange)

  const onPreset = (e) => {
    const preset = findLocationById(e.target.value)
    if (preset) onChange(preset)
  }

  return (
    <div className="cp-locpicker">
      <div className="cp-locpicker-row">
        <button type="button" className="cp-locbtn" onClick={locate} disabled={locating} aria-busy={locating}>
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
          <span>{note}</span>
          <button type="button" onClick={dismissNote} aria-label="Dismiss"><X /></button>
        </p>
      )}
    </div>
  )
}
