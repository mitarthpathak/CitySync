const STATE = { live: '', sim: 'is-mock', mock: 'is-mock', down: 'is-down', disabled: 'is-off' }

/** Which feeds stand behind this screen, and how each one is doing. */
export default function SourceStrip({ health }) {
  const rows = Object.entries(health.sources ?? {}).filter(([, s]) => s.status !== 'disabled')
  const off = Object.values(health.sources ?? {}).length - rows.length
  return (
    <section className="cp-source-strip" aria-label="Source status">
      <strong>Sources</strong>
      {rows.length === 0 && <span>{health.status === 'offline' ? 'server unreachable' : 'checking…'}</span>}
      {rows.map(([key, s]) => {
        const status = s.simulated ? 'simulated' : s.static && s.status === 'live' ? 'static' : s.stale ? 'delayed' : s.status
        return <span key={key} title={s.lastError ? `Last error: ${s.lastError}` : undefined}><i className={s.simulated || s.stale ? 'is-mock' : STATE[s.status]} />{s.label} · {status}</span>
      })}
      {off > 0 && <small>{off} more need a key or account</small>}
    </section>
  )
}
