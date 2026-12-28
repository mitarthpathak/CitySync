import { Link, NavLink } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Globe2, HeartPulse, Search } from 'lucide-react'
import { LivePill } from '../app/Connection.jsx'
import Logo from '../app/Logo.jsx'
import ThemeButton from '../app/ThemeButton.jsx'

/** Floats over both screens. World is always dark (it is space), so only My area offers a theme. */
export default function TopBar({ view, solid, onOpenSearch, onOpenSources }) {
  const tab = (id, to, Icon, label) => (
    <NavLink to={to} end className="dt-tab" data-on={view === id}>
      {view === id && <motion.i layoutId="dt-tab-on" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
      <Icon />
      {label}
    </NavLink>
  )
  return (
    <header className="dt-top" data-solid={solid}>
      <Link to="/" className="mb-brand" aria-label="CitySync: back to the landing page">
        <Logo />
        <span>CitySync</span>
      </Link>
      <nav className="dt-tabs" aria-label="View">
        {tab('global', '/app', Globe2, 'World')}
        {tab('local', '/app/local', HeartPulse, 'My area')}
      </nav>
      <div className="dt-top-right">
        <LivePill onOpen={onOpenSources} />
        <button type="button" className="dt-search" onClick={onOpenSearch} aria-label="Search places and events">
          <Search />
          <span>Search any place</span>
          <kbd>/</kbd>
        </button>
        {view === 'local' && <ThemeButton className="dt-round" />}
      </div>
    </header>
  )
}
