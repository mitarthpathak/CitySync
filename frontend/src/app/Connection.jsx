import { Database } from 'lucide-react'
import { useConnection } from '../lib/connection.js'
import { useHealth } from './useEvents.js'

// Everything that tells the reader about the connection. All of it reads the same state
// (lib/connection.js), so no two places on the page can disagree.

const PHASES = {
  connecting: { pill: 'Connecting…', title: 'Asking the server for the latest data' },
  waking: {
    pill: 'Waking the server…',
    title: 'The server sleeps while nobody visits. Starting it takes about a minute.',
    note: 'The server was asleep and is starting up, which takes about a minute',
  },
  reconnecting: {
    pill: 'Reconnecting…',
    title: 'The server is not answering. The last data stays on screen while we keep trying.',
    note: 'The CitySync server is not answering; still trying',
  },
  offline: {
    pill: 'You are offline',
    title: 'This device has no network. The last data stays on screen.',
    note: 'You are offline',
  },
}

/** Is the server there, and how many real sources is it hearing from? A button when `onOpen` is given. */
export function LivePill({ onOpen }) {
  const phase = useConnection()
  const { mode, liveSources, waitingSources } = useHealth()
  let { pill, title } = PHASES[phase] ?? {}
  let state = phase === 'offline' ? 'offline' : 'wait'
  if (phase === 'live' && mode) {
    state = mode === 'mock' ? 'mock' : 'live'
    pill =
      mode === 'mock'
        ? 'Demo data'
        : liveSources === 0 && waitingSources > 0
          ? 'Loading sources…'
          : `${liveSources} live sources`
    title = waitingSources > 0 ? `${waitingSources} more on their way` : 'Where the data comes from'
  }
  const inner = (
    <>
      <i />
      {pill ?? PHASES.connecting.pill}
    </>
  )
  if (!onOpen)
    return (
      <span className="mb-livepill" data-state={state} title={title}>
        {inner}
      </span>
    )
  return (
    <button type="button" className="mb-livepill dt-livepill" data-state={state} title={title} onClick={onOpen}>
      {inner}
      <Database aria-label="Data sources" />
    </button>
  )
}

/** Why the readings below are old or missing. Nothing while all is well. */
export function ConnectionNote({ error, hasData }) {
  const phase = useConnection()
  const text = PHASES[phase]?.note ?? (error && 'This place cannot be read right now; trying again')
  return text ? (
    <p className="mb-card mb-hint" role="status">
      {text}
      {hasData && ' (showing the last reading)'}.
    </p>
  ) : null
}

/** What an empty list says while its first data is on its way. */
export function Waiting({ children }) {
  return useConnection() === 'waking' ? 'Waking the server. This takes about a minute…' : children
}
