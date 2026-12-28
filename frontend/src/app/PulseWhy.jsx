import { Activity, CircleCheck, CircleHelp, TriangleAlert } from 'lucide-react'
import { TAGS } from '../lib/layers.js'

export const LEVELS = {
  Calm: { Icon: CircleCheck, tone: 'green', says: 'is calm.' },
  Active: { Icon: Activity, tone: 'amber', says: 'is active.' },
  Alert: { Icon: TriangleAlert, tone: 'crimson', says: 'is on alert.' },
}
export const UNKNOWN = { Icon: CircleHelp, tone: 'muted' }

/** One bar per factor behind the score; a factor with an event behind it opens that event. */
export function Breakdown({ pulse, onOpenEvent, open }) {
  return (
    <details className="cp-why" open={open}>
      <summary>Why {pulse.score} / 100?</summary>
      {pulse.contributors.length === 0 ? (
        <p>No real signal near this point is strong enough to raise the score.</p>
      ) : (
        <ul>
          {pulse.contributors.map((c) => (
            <li key={c.id}>
              <span className="cp-why-label">
                {c.label} <small>{TAGS[c.tag]?.label}</small>
              </span>
              <span className="cp-why-bar" aria-hidden="true">
                <i style={{ width: `${Math.max(2, c.points)}%` }} />
              </span>
              <b>{c.points}</b>
              {c.eventId ? (
                <button type="button" onClick={() => onOpenEvent(c.eventId)}>
                  {c.detail}
                </button>
              ) : (
                <p>{c.detail}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <p>
        {pulse.method}
        {pulse.simulatedIgnored > 0 &&
          ` ${pulse.simulatedIgnored} simulated signal${pulse.simulatedIgnored === 1 ? ' was' : 's were'} ignored here.`}
      </p>
    </details>
  )
}
