import { TAGS } from '../lib/layers.js'

const CONFIDENCE = { 1: 'Weak link', 2: 'Plausible link', 3: 'Strong link' }

/** Possible links between independent signals, each with evidence the reader can open. */
export default function Insights({ insights, location, onOpenEvent }) {
  return (
    <article className="cp-card cp-corr">
      <header className="cp-card-head">
        <div>
          <p className="cp-label">Possible links</p>
          <h3 className="cp-card-title">What may be connected</h3>
        </div>
      </header>
      {insights.length === 0 ? (
        <p className="cp-corr-body">Nothing near {location.label} lines up right now. A link shows here when independent signals coincide, such as rain ahead over a spot that has flooded before.</p>
      ) : (
        <ul className="cp-links">
          {insights.map((i) => (
            <li key={i.id}>
              <h4>{i.title}</h4>
              <p className="cp-corr-body">{i.body}</p>
              <p className="cp-conf"><span aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} className={n <= i.confidence ? 'is-on' : undefined} />)}</span>{CONFIDENCE[i.confidence]}, not a confirmed cause</p>
              <p className="cp-evidence">
                {i.evidence.map((ev) => (ev.eventId
                  ? <button key={ev.label} type="button" title={TAGS[ev.tag]?.label} onClick={() => onOpenEvent(ev.eventId)}>{ev.label}</button>
                  : <span key={ev.label} title={TAGS[ev.tag]?.label}>{ev.label}</span>))}
              </p>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}
