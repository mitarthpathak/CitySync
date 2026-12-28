import { X } from 'lucide-react'

/** What came of "Use my location", from useMyLocation(). */
export default function LocateToast({ locating, note, dismissNote }) {
  if (!locating && !note) return null
  return (
    <p className="mb-toast" role="status">
      <span>{locating ? 'Finding you…' : note}</span>
      {note && (
        <button type="button" onClick={dismissNote} aria-label="Dismiss">
          <X />
        </button>
      )}
    </p>
  )
}
