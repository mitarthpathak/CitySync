import { AnimatePresence, motion } from 'framer-motion'
import { useIsMobile } from '../lib/useMediaQuery.js'
import { useSheetDrag } from '../lib/useSheetDrag.js'
import { ExternalLink, X } from 'lucide-react'
import { apiUrl } from '../lib/api.js'
import { Waiting } from './Connection.jsx'
import { useResource } from '../lib/live.js'
import { formatAgo } from '../lib/time.js'
import { useDialog } from '../lib/useDialog.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'

const SOURCES = { pollMs: 30_000 }
const STATUS_LABEL = { waiting: 'Loading', live: 'Live', mock: 'Demo', down: 'Down', disabled: 'Disabled' }
/** "live" is reserved for feeds that really are: bundled data says static, our own estimates and the demo feed say so. */
const statusOf = (src) =>
  src.simulated
    ? 'Simulated'
    : src.stale
      ? 'Delayed'
      : src.status !== 'live'
        ? (STATUS_LABEL[src.status] ?? src.status)
        : src.static
          ? 'Static'
          : src.estimated
            ? 'Estimate'
            : 'Live'
const dotOf = (src) =>
  src.simulated || src.stale ? 'mock' : src.estimated && src.status === 'live' ? 'estimate' : src.status

/**
 * "What is this actually built on" panel: one row per backend source
 * (live and planned/disabled alike), reading GET /api/sources. Only ever shows
 * `keyConfigured` as a yes/no dot - never a key value.
 *
 *   <DataSourcesPanel open={open} onClose={() => setOpen(false)} />
 */
export default function DataSourcesPanel({ open, onClose }) {
  const reduced = useReducedMotion()
  const { data: sources, error } = useResource(apiUrl('/api/sources'), SOURCES, open)
  const panelRef = useDialog(open, onClose)
  const mobile = useIsMobile()
  const axis = mobile ? 'y' : 'x' // a bottom sheet on phones, a drawer elsewhere
  const { sheetProps, grabProps } = useSheetDrag(onClose, mobile)

  const byCategory = new Map()
  for (const src of sources ?? []) {
    const list = byCategory.get(src.category) ?? []
    list.push(src)
    byCategory.set(src.category, list)
  }

  const transition = reduced ? { duration: 0 } : { duration: 0.34, ease: [0.4, 0, 0.2, 1] }

  return (
    <AnimatePresence>
      {open && (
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
            className="cp-panel cp-sources-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cp-sources-title"
            initial={reduced ? false : { [axis]: '100%' }}
            animate={{ [axis]: 0 }}
            exit={reduced ? { [axis]: 0 } : { [axis]: '100%' }}
            transition={transition}
            {...sheetProps}
          >
            {mobile && <div className="cp-panel-grab" aria-hidden="true" {...grabProps} />}
            <header className="cp-panel-head">
              <div>
                <p className="cp-label">Architecture</p>
                <h2 id="cp-sources-title">Data sources</h2>
              </div>
              <button type="button" className="cp-iconbtn" onClick={onClose} aria-label="Close">
                <X />
              </button>
            </header>

            {error && !sources && <p className="cp-panel-empty">Couldn&apos;t reach /api/sources: {error}</p>}
            {!error && !sources && (
              <p className="cp-panel-empty">
                <Waiting>Loading…</Waiting>
              </p>
            )}

            {sources &&
              [...byCategory.entries()].map(([category, list]) => (
                <section key={category} className="cp-sources-group">
                  <p className="cp-label cp-sources-category">{category}</p>
                  <ul className="cp-sources-list">
                    {list.map((src) => (
                      <li key={src.name} className="cp-sources-row">
                        <div className="cp-sources-row-top">
                          <span className={`cp-sources-dot is-${dotOf(src)}`} aria-hidden="true" />
                          <strong>{src.name}</strong>
                          <span className="cp-sources-status">{statusOf(src)}</span>
                        </div>
                        <div className="cp-sources-row-meta">
                          <span>{src.attribution ?? 'CitySync'}</span>
                          {src.requiresKey && (
                            <span className="cp-sources-key" data-configured={src.keyConfigured}>
                              key {src.keyConfigured ? 'configured' : 'not set'}
                            </span>
                          )}
                          {src.status !== 'waiting' && (
                            <span>
                              {src.eventCount} event{src.eventCount === 1 ? '' : 's'}
                            </span>
                          )}
                          {src.lastFetch && !src.static && (
                            <span>
                              {{ waiting: 'asked', down: 'tried' }[src.status] ?? 'fetched'} {formatAgo(src.lastFetch)}
                            </span>
                          )}
                          {src.docsUrl && (
                            <a href={src.docsUrl} target="_blank" rel="noreferrer noopener" className="cp-sources-docs">
                              Docs <ExternalLink />
                            </a>
                          )}
                        </div>
                        {(src.reason || src.lastError) && (
                          <p className="cp-sources-reason">{src.reason || `Last error: ${src.lastError}`}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
