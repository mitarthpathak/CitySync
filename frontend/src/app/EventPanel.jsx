import { AnimatePresence, motion } from 'framer-motion'
import { useSheetDrag } from '../lib/useSheetDrag.js'
import { ExternalLink, MapPin, X } from 'lucide-react'
import { colorOf, nameOf } from '../lib/severity.js'
import { TAGS, layerLabel, layerOf, safeUrl, tagOf } from '../lib/layers.js'
import { rawRows } from '../lib/rawFields.js'
import { formatAbsolute, formatAgo } from '../lib/time.js'
import { useDialog } from '../lib/useDialog.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'
import { useIsMobile } from '../lib/useMediaQuery.js'

/** A list of { title, url } items (GDELT articles) as real, safe links. */
function LinkList({ items }) {
  return (
    <ul className="cp-panel-links">
      {items.map((item, i) => {
        const href = safeUrl(item.url)
        const text = item.title || item.url
        return (
          <li key={item.url ?? i}>
            {href ? (
              <a href={href} target="_blank" rel="noreferrer noopener">
                {text}
              </a>
            ) : (
              text
            )}
            {item.domain && <span> · {item.domain}</span>}
          </li>
        )
      })}
    </ul>
  )
}

/** Plain-language rendering of an event's `raw` object: one row per field. */
function RawFields({ raw }) {
  const rows = rawRows(raw, formatAbsolute)
  if (rows.length === 0) return <p className="cp-panel-empty">No extra details for this event.</p>
  return (
    <dl className="cp-panel-raw">
      {rows.map(({ key, label, text, links }) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>{links ? <LinkList items={links} /> : text.includes('\n') ? <pre>{text}</pre> : text}</dd>
        </div>
      ))}
    </dl>
  )
}

/** 0-100 bars, for a ward's scores. */
function ScoreBars({ scores }) {
  if (!scores) return null
  return (
    <div className="cp-score-bars">
      {Object.entries(scores).map(([label, value]) => (
        <div key={label}>
          <span>
            {label} <b>{value}</b>
          </span>
          <i>
            <em style={{ width: `${value}%` }} />
          </i>
        </div>
      ))}
    </div>
  )
}

/** The event's honest trust tag. Non-live data gets a loud badge; live data a quiet one. */
function TagBadge({ event }) {
  const tag = tagOf(event)
  const { label, badge } = TAGS[tag]
  return (
    <span className={badge ? 'cp-chip-sim' : 'cp-chip-tag'} data-tag={tag} title={label}>
      {badge ?? label.toUpperCase()}
    </span>
  )
}

/**
 * Shared slide-in detail panel for both the global and local views.
 *
 *   <EventPanel event={selectedEvent} onClose={close} onOpenLocal={(event) => ...} />
 *
 * Renders nothing while `event` is null; owns its own enter/exit animation, so the parent only
 * holds the `selectedEvent` state. `onOpenLocal` is optional: it adds the "neighbourhood" button.
 */
export default function EventPanel({ event, onClose, onOpenLocal }) {
  const reduced = useReducedMotion()
  const mobile = useIsMobile()
  const panelRef = useDialog(Boolean(event), onClose)
  const { sheetProps, grabProps } = useSheetDrag(onClose, mobile)

  const sourceHref = event ? safeUrl(event.sourceUrl) : null
  const transition = reduced ? { duration: 0 } : { duration: 0.34, ease: [0.4, 0, 0.2, 1] }
  const panelMotion = mobile
    ? { initial: { y: '100%' }, animate: { y: 0 }, exit: { y: '100%' } }
    : { initial: { x: '100%' }, animate: { x: 0 }, exit: { x: '100%' } }

  return (
    <AnimatePresence>
      {event && (
        <div className="cp-panel-layer">
          <motion.div
            className="cp-panel-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={transition}
            onClick={onClose}
          />
          <motion.div
            ref={panelRef}
            className="cp-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cp-panel-title"
            style={{ '--sev': colorOf(event.severity) }}
            {...panelMotion}
            transition={transition}
            {...sheetProps}
          >
            {mobile && <div className="cp-panel-grab" aria-hidden="true" {...grabProps} />}
            <header className="cp-panel-head">
              <div>
                <p className="cp-label">{event.type.replace(/_/g, ' ')}</p>
                <h2 id="cp-panel-title">{event.title}</h2>
              </div>
              <button type="button" className="cp-iconbtn" onClick={onClose} aria-label="Close">
                <X />
              </button>
            </header>

            <div className="cp-panel-badges">
              {event.type !== 'ward' && (
                <span className="cp-chip-severity" style={{ '--chip-color': colorOf(event.severity) }}>
                  <i />
                  <span>
                    Severity {event.severity} · {nameOf(event.severity)}
                  </span>
                </span>
              )}
              <TagBadge event={event} />
            </div>
            {tagOf(event) === 'MEDIA_REPORTED' && (
              <p className="cp-panel-note">
                Media mentions only: news coverage placed by a place name in the headline. Not a confirmed incident.
              </p>
            )}
            {tagOf(event) === 'ESTIMATED' && (
              <p className="cp-panel-note">Worked out by a model or from typical figures, not measured.</p>
            )}
            {tagOf(event) === 'SIMULATED' && (
              <p className="cp-panel-note">Simulated demo data. Not a real measurement.</p>
            )}

            {onOpenLocal && (
              <button type="button" className="cp-panel-local" onClick={() => onOpenLocal(event)}>
                <MapPin />
                Open the local view here
              </button>
            )}

            <dl className="cp-panel-meta">
              <div>
                <dt>Source</dt>
                <dd>
                  {event.source}
                  {sourceHref && (
                    <a href={sourceHref} target="_blank" rel="noreferrer noopener" className="cp-panel-maplink">
                      View source <ExternalLink />
                    </a>
                  )}
                </dd>
              </div>
              <div>
                <dt>Layer</dt>
                <dd>{layerLabel(layerOf(event))}</dd>
              </div>
              {event.timestamp && (
                <div>
                  <dt>{tagOf(event) === 'REAL_STATIC' ? 'Data from' : 'When'}</dt>
                  <dd>
                    {formatAgo(event.timestamp)} <span>({formatAbsolute(event.timestamp)})</span>
                  </dd>
                </div>
              )}
              <div>
                <dt>Coordinates</dt>
                <dd>
                  {event.lat.toFixed(4)}, {event.lng.toFixed(4)}{' '}
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${event.lat}&mlon=${event.lng}#map=13/${event.lat}/${event.lng}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="cp-panel-maplink"
                  >
                    Open map <ExternalLink />
                  </a>
                </dd>
              </div>
            </dl>

            <p className="cp-label cp-panel-rawlabel">Details</p>
            <ScoreBars scores={event.raw?.scores} />
            <RawFields raw={event.raw} />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
