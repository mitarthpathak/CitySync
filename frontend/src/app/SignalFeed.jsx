import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Waiting } from './Connection.jsx'
import { colorOf } from '../lib/severity.js'
import { TAGS, tagOf } from '../lib/layers.js'
import { formatAgo } from '../lib/time.js'

const SHORT = 6
const MAX = 60

const rank = (e) => (e.isSimulated ? 2 : tagOf(e) === 'ESTIMATED' ? 1 : 0)
/** A free road, a quiet monument or a dry trouble spot: on the map, but not worth a line here. */
const isQuietSpot = (e) => e.severity === 1 && ['traffic', 'crowd', 'waterlogging'].includes(e.type)

/** What is happening nearby, worst first; measured before estimated, simulated last. Static context stays on the map. */
export default function SignalFeed({ events, location, radiusKm, loading, onSelectEvent }) {
  const [expanded, setExpanded] = useState(false)
  const signals = useMemo(
    () =>
      events
        .filter((e) => tagOf(e) !== 'REAL_STATIC' && !isQuietSpot(e))
        .sort(
          (a, b) =>
            Number(a.isSimulated) - Number(b.isSimulated) ||
            b.severity - a.severity ||
            rank(a) - rank(b) ||
            Date.parse(b.timestamp) - Date.parse(a.timestamp),
        ),
    [events],
  )
  return (
    <article className="cp-card cp-incidents">
      <header className="cp-card-head">
        <div>
          <p className="cp-label">Signal feed</p>
          <h3 className="cp-card-title">Recent signals</h3>
        </div>
        {signals.length > SHORT && (
          <button type="button" className="cp-viewall" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)}>
            {expanded ? 'Show fewer' : `View all ${Math.min(signals.length, MAX)}`}
            <ChevronDown style={{ transform: expanded ? 'rotate(180deg)' : undefined }} />
          </button>
        )}
      </header>
      {signals.length === 0 ? (
        <p className="cp-panel-empty">
          {loading ? (
            <Waiting>Loading signals…</Waiting>
          ) : (
            `No recent signals within ${radiusKm} km of ${location.label}.`
          )}
        </p>
      ) : (
        <ul className="cp-incident-list">
          {signals.slice(0, expanded ? MAX : SHORT).map((e) => {
            const badge = TAGS[tagOf(e)].badge
            return (
              <li key={e.id}>
                <button type="button" onClick={() => onSelectEvent(e)}>
                  <i className="cp-dot" style={{ background: colorOf(e.severity) }} />
                  <span>
                    <strong>{e.title}</strong>
                    <small>
                      {e.source}
                      {badge && (
                        <b className="cp-feed-badge" data-tag={tagOf(e)}>
                          {badge}
                        </b>
                      )}
                    </small>
                  </span>
                  <time dateTime={e.timestamp}>{formatAgo(e.timestamp)}</time>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </article>
  )
}
