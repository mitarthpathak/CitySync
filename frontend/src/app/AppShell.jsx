import { useCallback, useEffect, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import Header from './Header.jsx'
import GlobalView from './GlobalView.jsx'
import LocalView from './LocalView.jsx'
import EventPanel from './EventPanel.jsx'
import DataSourcesPanel from './DataSourcesPanel.jsx'
import CommandPalette from './CommandPalette.jsx'
import { useGlobalEvents } from './useEvents.js'
import { useSelectedLocation } from './useSelectedLocation.js'
import { useTheme } from './useTheme.js'
import { toLocation } from '../config/locations.config.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'
import { useIsMobile } from './useIsMobile.js'
import MobileShell from '../mobile/MobileShell.jsx'
import { useMyLocation } from './useMyLocation.js'

const TRANSITION_MS = 0.34 // ~340ms, within the requested 300-400ms range
const EASE = [0.4, 0, 0.2, 1] // calm, no overshoot

// The Global/Local switch, floating over everything as its own fixed pill (a "dynamic
// island") instead of living inside the header row, so it never scrolls out of reach on
// the tall Local screen.
function ViewIsland() {
  const tab = ({ isActive }) => (isActive ? 'is-active' : undefined)
  return (
    <nav className="cp-island" aria-label="View">
      <NavLink to="/app" end className={tab}><span aria-hidden="true">{'\u{1F30D}'}</span> Global</NavLink>
      <NavLink to="/app/local" className={tab}><span aria-hidden="true">{'\u{1F4CD}'}</span> Local</NavLink>
    </nav>
  )
}

/** A named point for the Local view, from whatever an event knows about where it is. */
const locationOfEvent = (e) => toLocation({
  lat: e.lat,
  lng: e.lng,
  label: e.raw?.city ?? e.raw?.state ?? e.raw?.place ?? e.title.replace(/^[^:]{3,24}: /, ''),
  admin: e.raw?.state,
  region: [e.raw?.state, e.raw?.country].filter(Boolean).join(', '),
})

/**
 * Owns the Global ⇄ Local toggle, the selected-event state, the search palette and the crossfade
 * between the two views. GlobeView (expensive to re-init) is kept permanently mounted and just has
 * its render loop paused while hidden; LocalView (cheap Leaflet map) mounts and unmounts normally.
 */
export default function AppShell() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const view = pathname.replace(/\/+$/, '').endsWith('/local') ? 'local' : 'global'
  const reduced = useReducedMotion()
  const { toggle: toggleTheme } = useTheme()
  const mobile = useIsMobile()

  const { location, radiusKm, setLocation, setRadiusKm } = useSelectedLocation()
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [focus, setFocus] = useState(null) // { event, at }: where the globe should fly to
  const [showSources, setShowSources] = useState(false)
  const [searching, setSearching] = useState(false)
  // The palette searches the globe's events from either view, so it wakes the feed while open.
  const globalFeed = useGlobalEvents(view === 'global' || searching)

  const closeEvent = useCallback(() => setSelectedEvent(null), [])
  const openSources = useCallback(() => setShowSources(true), [])
  const closeSources = useCallback(() => setShowSources(false), [])
  const openSearch = useCallback(() => setSearching(true), [])
  const closeSearch = useCallback(() => setSearching(false), [])
  const showGlobal = useCallback(() => navigate('/app'), [navigate])
  const openLocal = useCallback((event) => {
    setSelectedEvent(null)
    setLocation(locationOfEvent(event))
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [setLocation])
  const myLocation = useMyLocation(setLocation)
  /** Turn the globe to an event without opening it. */
  const flyTo = useCallback((event) => setFocus({ event, at: Date.now() }), [])
  /** Open an event's details and fly the globe to it. */
  const focusEvent = useCallback((event) => {
    flyTo(event)
    setSelectedEvent(event)
  }, [flyTo])
  const openEventOnGlobe = useCallback((event) => {
    showGlobal()
    focusEvent(event)
  }, [showGlobal, focusEvent])

  // The app has its own palette; scope it to <body> while this screen is mounted.
  useEffect(() => {
    document.body.classList.add('cp-body')
    return () => document.body.classList.remove('cp-body')
  }, [])
  const title = view === 'local' ? `${location.label} · CitySync` : 'CitySync: Live overview'
  useEffect(() => {
    const previousTitle = document.title
    document.title = title
    return () => { document.title = previousTitle }
  }, [title])

  const transition = reduced ? { duration: 0 } : { duration: TRANSITION_MS, ease: EASE }
  const activeVariant = { opacity: 1, scale: 1 }
  const hiddenVariant = { opacity: 0, scale: reduced ? 1 : 0.98 }

  const overlays = (
    <>
      <EventPanel event={selectedEvent} onClose={closeEvent} onOpenLocal={view === 'global' ? openLocal : undefined} />
      <DataSourcesPanel open={showSources} onClose={closeSources} />
      <CommandPalette open={searching} onOpen={openSearch} onClose={closeSearch} events={globalFeed.events} onPlace={setLocation} onEvent={openEventOnGlobe} onGlobal={showGlobal} onSources={openSources} onToggleTheme={toggleTheme} onLocate={mobile ? myLocation.locate : undefined} />
    </>
  )

  if (mobile) {
    return (
      <MobileShell
        view={view} feed={globalFeed} focus={focus} location={location} radiusKm={radiusKm} myLocation={myLocation}
        onLocationChange={setLocation} onRadiusChange={setRadiusKm} onFlyTo={flyTo} onFocusEvent={focusEvent}
        onSelectEvent={setSelectedEvent} onOpenSearch={openSearch} onOpenSources={openSources}
      >
        {overlays}
      </MobileShell>
    )
  }

  return (
    <div className="cp-app">
      <Header onOpenSources={openSources} onOpenSearch={openSearch} />
      <ViewIsland />
      <main className="cp-main">
        <div className="cp-view-stack">
          {/* Always mounted: switching to Local must not tear down (and later re-init) the globe. */}
          <motion.div
            className="cp-view-layer cp-view-layer--global"
            data-active={view === 'global'}
            animate={view === 'global' ? activeVariant : hiddenVariant}
            initial={false}
            transition={transition}
            inert={view !== 'global'}
          >
            <GlobalView active={view === 'global'} feed={globalFeed} focus={focus} onFocusEvent={focusEvent} onSelectEvent={setSelectedEvent} />
          </motion.div>

          <AnimatePresence>
            {view === 'local' && (
              <motion.div
                key="local"
                className="cp-view-layer"
                initial={reduced ? activeVariant : hiddenVariant}
                animate={activeVariant}
                exit={reduced ? activeVariant : hiddenVariant}
                transition={transition}
              >
                <LocalView location={location} radiusKm={radiusKm} onLocationChange={setLocation} onRadiusChange={setRadiusKm} onSelectEvent={setSelectedEvent} onOpenSearch={openSearch} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {overlays}

      {/* A sibling of .cp-view-stack, not inside it: GlobalView's layer is
          transform-animated by framer-motion, and a transformed ancestor would
          become this element's containing block and break position:fixed. GlobalView
          portals its live-feed ticker into this slot whenever it's the active view. */}
      <div id="cp-feedrow-slot" />
    </div>
  )
}
