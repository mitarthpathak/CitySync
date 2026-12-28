import { useEffect, useState } from 'react'
import LocateToast from '../scene/LocateToast.jsx'
import { useThemeColor } from '../scene/useThemeColor.js'
import DesktopGlobal from './DesktopGlobal.jsx'
import DesktopLocal from './DesktopLocal.jsx'
import TopBar from './TopBar.jsx'

/** The desktop layout: two full-screen scenes under one floating bar. Same props as MobileShell. */
export default function DesktopShell({
  view,
  feed,
  focus,
  location,
  radiusKm,
  myLocation,
  dialogOpen,
  onLocationChange,
  onRadiusChange,
  onFlyTo,
  onFocusEvent,
  onSelectEvent,
  onOpenSearch,
  onOpenSources,
  children,
}) {
  // The globe loads when it is first looked at, then stays: starting WebGL again is slow.
  const [globeSeen, setGlobeSeen] = useState(view === 'global')
  useEffect(() => {
    if (view === 'global') setGlobeSeen(true)
  }, [view])
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [view])
  useThemeColor(view === 'global' ? '#04060e' : null)
  const [cinema, setCinema] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div className="mb dt" data-view={view} data-cinema={cinema && view === 'global'}>
      {globeSeen && (
        <main className="mb-layer" data-active={view === 'global'} inert={view !== 'global'}>
          <DesktopGlobal
            active={view === 'global'}
            feed={feed}
            focus={focus}
            cinema={cinema}
            onCinema={setCinema}
            keysOff={dialogOpen}
            onFlyTo={onFlyTo}
            onFocusEvent={onFocusEvent}
            onSelectEvent={onSelectEvent}
          />
        </main>
      )}
      {view === 'local' && (
        <DesktopLocal
          location={location}
          radiusKm={radiusKm}
          myLocation={myLocation}
          onLocationChange={onLocationChange}
          onRadiusChange={onRadiusChange}
          onSelectEvent={onSelectEvent}
          onOpenSearch={onOpenSearch}
          onOpenSources={onOpenSources}
        />
      )}
      <TopBar
        view={view}
        solid={view === 'local' && scrolled}
        onOpenSearch={onOpenSearch}
        onOpenSources={onOpenSources}
      />
      <LocateToast {...myLocation} />
      {children}
    </div>
  )
}
