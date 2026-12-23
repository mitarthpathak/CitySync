import { Link, NavLink } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Database, Globe2, HeartPulse, Search } from 'lucide-react'
import Logo from '../app/Logo.jsx'
import ThemeButton from '../app/ThemeButton.jsx'
import { useHealth } from '../app/useEvents.js'

function LivePill({ onOpenSources }) {
  const { status, mode, liveSources, error } = useHealth()
  const state = status === 'offline' ? 'offline' : mode === 'mock' ? 'mock' : 'live'
  const text = status === null ? 'Connecting…' : state === 'offline' ? 'Reconnecting…' : state === 'mock' ? 'Demo data' : `${liveSources ?? '–'} live sources`
  return <button type="button" className="mb-livepill dt-livepill" data-state={state} title={error || 'Where the data comes from'} onClick={onOpenSources}><i />{text}<Database aria-label="Data sources" /></button>
}

/** Floats over both screens. World is always dark (it is space), so only My area offers a theme. */
export default function TopBar({ view, solid, onOpenSearch, onOpenSources }) {
  const tab = (id, to, Icon, label) => (
    <NavLink to={to} end className="dt-tab" data-on={view === id}>
      {view === id && <motion.i layoutId="dt-tab-on" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
      <Icon />{label}
    </NavLink>
  )
  return (
    <header className="dt-top" data-solid={solid}>
      <Link to="/" className="mb-brand" aria-label="CitySync: back to the landing page"><Logo /><span>CitySync</span></Link>
      <nav className="dt-tabs" aria-label="View">
        {tab('global', '/app', Globe2, 'World')}
        {tab('local', '/app/local', HeartPulse, 'My area')}
      </nav>
      <div className="dt-top-right">
        <LivePill onOpenSources={onOpenSources} />
        <button type="button" className="dt-search" onClick={onOpenSearch} aria-label="Search places and events"><Search /><span>Search any place</span><kbd>/</kbd></button>
        {view === 'local' && <ThemeButton className="dt-round" />}
      </div>
    </header>
  )
}
