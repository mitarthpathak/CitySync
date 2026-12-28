import { Link2 } from 'lucide-react'
import { TAGS } from '../lib/layers.js'

const CONFIDENCE = { 1: 'Weak link', 2: 'Plausible link', 3: 'Strong link' }

/** "What may be connected" as cards to swipe through, each showing its evidence. */
export default function LinkCards({ insights, location, onOpenEvent }) {
  return (
    <section className="mb-links" aria-label="What may be connected">
      <h3 className="mb-section-title">What may be connected</h3>
      {insights.length === 0 ? (
        <p className="mb-card mb-hint">
          Nothing near {location.label} lines up right now. A link shows here when independent signals coincide.
        </p>
      ) : (
        <div className="mb-rail">
          {insights.map((i) => (
            <article key={i.id} className="mb-card mb-link">
              <p className="mb-link-conf">
                <Link2 />
                {CONFIDENCE[i.confidence]}
                <span aria-hidden="true">
                  {[1, 2, 3].map((n) => (
                    <i key={n} data-on={n <= i.confidence} />
                  ))}
                </span>
              </p>
              <h4>{i.title}</h4>
              <p>{i.body}</p>
              <ul>
                {i.evidence.map((ev) => (
                  <li key={ev.label}>
                    {ev.eventId ? (
                      <button type="button" title={TAGS[ev.tag]?.label} onClick={() => onOpenEvent(ev.eventId)}>
                        {ev.label}
                      </button>
                    ) : (
                      <span title={TAGS[ev.tag]?.label}>{ev.label}</span>
                    )}
                  </li>
                ))}
              </ul>
              <small>Not a confirmed cause.</small>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
