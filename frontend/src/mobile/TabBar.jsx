import { NavLink } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Globe2, HeartPulse, LayoutGrid, Search } from 'lucide-react'
import { tick } from '../lib/haptics.js'

/** Thumb-height navigation, floating over every screen. */
export default function TabBar({ view, menuOpen, onSearch, onMenu }) {
  const tab = (id, to, Icon, label, end) => (
    <NavLink to={to} end={end} onClick={tick} className="mb-tab" data-on={view === id}>
      {view === id && (
        <motion.i
          layoutId="mb-tab-on"
          className="mb-tab-pill"
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        />
      )}
      <Icon />
      <span>{label}</span>
    </NavLink>
  )
  return (
    <nav className="mb-tabbar" aria-label="Main">
      {tab('global', '/app', Globe2, 'World', true)}
      {tab('local', '/app/local', HeartPulse, 'My area')}
      <button
        type="button"
        className="mb-tab"
        onClick={() => {
          tick()
          onSearch()
        }}
      >
        <Search />
        <span>Search</span>
      </button>
      <button
        type="button"
        className="mb-tab"
        aria-haspopup="dialog"
        aria-expanded={menuOpen}
        onClick={() => {
          tick()
          onMenu()
        }}
      >
        <LayoutGrid />
        <span>More</span>
      </button>
    </nav>
  )
}
