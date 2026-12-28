import { ChevronRight, Siren } from 'lucide-react'
import { colorOf } from '../lib/severity.js'

/** Official alerts for this point: those that cover it first, then others issued nearby. */
export default function AreaAlerts({ alerts, onSelectEvent }) {
  const rows = [
    ...(alerts?.covering ?? []).map((a) => ({ ...a, covers: true })),
    ...(alerts?.regional ?? []).map((a) => ({ ...a, covers: false })),
  ].slice(0, 5)
  if (rows.length === 0) return null
  return (
    <section className="cp-card cp-alerts" aria-label="Official alerts">
      <p className="cp-label">
        <Siren aria-hidden="true" />
        Official alerts
      </p>
      <ul>
        {rows.map(({ event, basis, covers }) => (
          <li key={event.id}>
            <button type="button" onClick={() => onSelectEvent(event)}>
              <i className="cp-dot" style={{ background: colorOf(event.severity) }} />
              <strong>{event.title.replace(/^Official alert: /, '')}</strong>
              <span data-covers={covers}>{basis}</span>
              <ChevronRight aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
