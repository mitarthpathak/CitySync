import { useEffect, useRef, useState } from 'react'
import { toLocation } from '../config/locations.config.js'

const NOTE_TEXT = {
  denied: 'Location permission denied. Pick or search for a place instead.',
  unavailable: "Location isn't available on this device. Pick or search for a place instead.",
  timeout: 'Location request timed out. Try again, or search for a place.',
  error: "Couldn't get your location. Pick or search for a place instead.",
}
const NOTE_AUTOHIDE_MS = 6000

/** The browser's own position, passed to `onChange` as a location; a short note when that fails. */
export function useMyLocation(onChange) {
  const [locating, setLocating] = useState(false)
  const [note, setNote] = useState(null) // null | 'denied' | 'unavailable' | 'timeout' | 'error'
  const noteTimer = useRef(0)

  useEffect(() => () => clearTimeout(noteTimer.current), [])

  const showNote = (reason) => {
    setNote(reason)
    clearTimeout(noteTimer.current)
    noteTimer.current = setTimeout(() => setNote(null), NOTE_AUTOHIDE_MS)
  }

  const locate = () => {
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
          onChange(
            toLocation({
              lat: round(position.coords.latitude),
              lng: round(position.coords.longitude),
              label: 'My location',
            }),
          )
        },
        (error) => {
          setLocating(false)
          // 1 = PERMISSION_DENIED, 2 = POSITION_UNAVAILABLE, 3 = TIMEOUT (GeolocationPositionError)
          showNote(
            error.code === 1 ? 'denied' : error.code === 2 ? 'unavailable' : error.code === 3 ? 'timeout' : 'error',
          )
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

  return { locating, note: note && NOTE_TEXT[note], dismissNote: () => setNote(null), locate }
}
