import { Activity, CircleCheck, CircleHelp, TriangleAlert } from 'lucide-react'
import { TAGS } from '../lib/layers.js'
import { formatAgo } from '../lib/time.js'

export const LEVELS = {
  Calm: { Icon: CircleCheck, tone: 'green', says: 'is calm.' },
  Active: { Icon: Activity, tone: 'amber', says: 'is active.' },
  Alert: { Icon: TriangleAlert, tone: 'crimson', says: 'is on alert.' },
}
export const UNKNOWN = { Icon: CircleHelp, tone: 'muted' }

/** One bar per factor behind the score; a factor with an event behind it opens that event. */
export function Breakdown({ pulse, onOpenEvent }) {
  return (
    <details className="cp-why">
      <summary>Why {pulse.score} / 100?</summary>
      {pulse.contributors.length === 0 ? (
        <p>No real signal near this point is strong enough to raise the score.</p>
      ) : (
        <ul>
          {pulse.contributors.map((c) => (
            <li key={c.id}>
              <span className="cp-why-label">{c.label} <small>{TAGS[c.tag]?.label}</small></span>
              <span className="cp-why-bar" aria-hidden="true"><i style={{ width: `${Math.max(2, c.points)}%` }} /></span>
              <b>{c.points}</b>
              {c.eventId ? <button type="button" onClick={() => onOpenEvent(c.eventId)}>{c.detail}</button> : <p>{c.detail}</p>}
            </li>
          ))}
        </ul>
      )}
      <p>{pulse.method}{pulse.simulatedIgnored > 0 && ` ${pulse.simulatedIgnored} simulated signal${pulse.simulatedIgnored === 1 ? ' was' : 's were'} ignored here.`}</p>
    </details>
  )
}

/** The verdict first: how the area is doing, what to expect, what to do, and why we say so. */
export default function PulseCard({ location, area, error, lastUpdated, onOpenEvent }) {
  const pulse = area?.pulse
  const known = pulse?.hasData
  const level = known ? LEVELS[pulse.level] : UNKNOWN
  const waiting = !area || area.pending
  const headline = known ? `${location.label} ${level.says}` : waiting ? `Reading ${location.label}…` : `No live data for ${location.label} right now.`
  const brief = area?.brief
  return (
    <section className="cp-card cp-pulse" aria-label="Area pulse" data-tone={level.tone} aria-busy={waiting}>
      <div className="cp-badge">
        <div className="cp-badge-core">
          <level.Icon />
          {known && <strong>{pulse.score}</strong>}
          <span>{known ? pulse.level : waiting ? 'Reading' : 'No data'}</span>
        </div>
      </div>
      <div className="cp-pulse-copy">
        <p className="cp-label">Area pulse</p>
        <h2>{headline}</h2>
        {brief && (known || !waiting) && (
          <dl className="cp-brief">
            {brief.now.length > 0 && <div><dt>Now</dt><dd>{brief.now.slice(0, 4).map((i) => i.text).join(' · ')}</dd></div>}
            {brief.next.length > 0 && <div><dt>Next</dt><dd>{brief.next.slice(0, 3).map((i) => i.text).join(' · ')}</dd></div>}
            {brief.actions.length > 0 && <div><dt>Do</dt><dd>{brief.actions.slice(0, 3).join(' · ')}</dd></div>}
          </dl>
        )}
        {error && <p role="status">Can&apos;t reach the CitySync server; retrying{area ? ' (showing the last reading)' : ''}.</p>}
        {known && <Breakdown pulse={pulse} onOpenEvent={onOpenEvent} />}
      </div>
      <p className="cp-updated" data-state={error ? 'offline' : 'live'}><i />{lastUpdated ? `updated ${formatAgo(lastUpdated.toISOString())}` : 'waiting for first update'}</p>
    </section>
  )
}
