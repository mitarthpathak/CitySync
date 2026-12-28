import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import EventPanel from './EventPanel.jsx'
import DataSourcesPanel from './DataSourcesPanel.jsx'
import CommandPalette from './CommandPalette.jsx'
import { useGlobalEvents } from './useEvents.js'
import { useSelectedLocation } from './useSelectedLocation.js'
import { useTheme } from './useTheme.js'
import { toLocation } from '../config/locations.config.js'
import { useIsMobile } from '../lib/useMediaQuery.js'
import DesktopShell from '../desktop/DesktopShell.jsx'
import MobileShell from '../mobile/MobileShell.jsx'
import { useMyLocation } from './useMyLocation.js'

/** A named point for the Local view, from whatever an event knows about where it is. */
const locationOfEvent = (e) =>
  toLocation({
    lat: e.lat,
    lng: e.lng,
    label: e.raw?.city ?? e.raw?.state ?? e.raw?.place ?? e.title.replace(/^[^:]{3,24}: /, ''),
    admin: e.raw?.state,
    region: [e.raw?.state, e.raw?.country].filter(Boolean).join(', '),
  })

/**
 * Everything the app knows, whatever the screen: which view, which place, the open event, search.
 * The phone and the desktop layout only differ in how they show it.
 */
export default function AppShell() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const view = pathname.replace(/\/+$/, '').endsWith('/local') ? 'local' : 'global'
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
  const openLocal = useCallback(
    (event) => {
      setSelectedEvent(null)
      setLocation(locationOfEvent(event))
      window.scrollTo({ top: 0, behavior: 'instant' })
    },
    [setLocation],
  )
  const myLocation = useMyLocation(setLocation)
  /** Turn the globe to an event without opening it. */
  const flyTo = useCallback((event) => setFocus({ event, at: Date.now() }), [])
  /** Open an event's details and fly the globe to it. */
  const focusEvent = useCallback(
    (event) => {
      flyTo(event)
      setSelectedEvent(event)
    },
    [flyTo],
  )
  const openEventOnGlobe = useCallback(
    (event) => {
      showGlobal()
      focusEvent(event)
    },
    [showGlobal, focusEvent],
  )

  // The app has its own palette; scope it to <body> while this screen is mounted.
  useEffect(() => {
    document.body.classList.add('cp-body')
    return () => document.body.classList.remove('cp-body')
  }, [])
  const title = view === 'local' ? `${location.label} · CitySync` : 'CitySync: Live overview'
  useEffect(() => {
    const previousTitle = document.title
    document.title = title
    return () => {
      document.title = previousTitle
    }
  }, [title])

  const overlays = (
    <>
      <EventPanel event={selectedEvent} onClose={closeEvent} onOpenLocal={view === 'global' ? openLocal : undefined} />
      <DataSourcesPanel open={showSources} onClose={closeSources} />
      <CommandPalette
        open={searching}
        onOpen={openSearch}
        onClose={closeSearch}
        events={globalFeed.events}
        onPlace={setLocation}
        onEvent={openEventOnGlobe}
        onGlobal={showGlobal}
        onSources={openSources}
        onToggleTheme={toggleTheme}
        onLocate={myLocation.locate}
      />
    </>
  )

  const Shell = mobile ? MobileShell : DesktopShell
  return (
    <Shell
      view={view}
      feed={globalFeed}
      focus={focus}
      location={location}
      radiusKm={radiusKm}
      myLocation={myLocation}
      dialogOpen={Boolean(selectedEvent) || showSources || searching}
      onLocationChange={setLocation}
      onRadiusChange={setRadiusKm}
      onFlyTo={flyTo}
      onFocusEvent={focusEvent}
      onSelectEvent={setSelectedEvent}
      onOpenSearch={openSearch}
      onOpenSources={openSources}
    >
      {overlays}
    </Shell>
  )
}
