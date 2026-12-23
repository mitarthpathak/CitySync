import { useCallback, useEffect, useState } from 'react'
import { X } from 'lucide-react'
import MenuSheet from './MenuSheet.jsx'
import MobileGlobal from './MobileGlobal.jsx'
import MobileLocal from './MobileLocal.jsx'
import TabBar from './TabBar.jsx'
import { useThemeColor } from './useThemeColor.js'

/**
 * The phone layout: one screen at a time, a tab bar under the thumb, details in sheets. AppShell
 * owns all state and passes the shared dialogs (event, sources, search) as `children`.
 */
export default function MobileShell({ view, feed, focus, location, radiusKm, myLocation, onLocationChange, onRadiusChange, onFlyTo, onFocusEvent, onSelectEvent, onOpenSearch, onOpenSources, children }) {
  // The globe is a big download and a WebGL context: not before someone looks at it, and then kept.
  const [globeSeen, setGlobeSeen] = useState(view === 'global')
  useEffect(() => { if (view === 'global') setGlobeSeen(true) }, [view])
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }) }, [view])
  useThemeColor(view === 'global' ? '#04060e' : null) // the area screen uses its own sky
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = useCallback(() => setMenuOpen(false), [])

  return (
    <div className="mb" data-view={view}>
      {globeSeen && (
        <main className="mb-layer" data-active={view === 'global'} inert={view !== 'global'}>
          <MobileGlobal active={view === 'global'} feed={feed} focus={focus} onFlyTo={onFlyTo} onFocusEvent={onFocusEvent} onSelectEvent={onSelectEvent} />
        </main>
      )}
      {view === 'local' && (
        <MobileLocal location={location} radiusKm={radiusKm} onLocationChange={onLocationChange} onRadiusChange={onRadiusChange} onSelectEvent={onSelectEvent} onOpenSearch={onOpenSearch} onOpenSources={onOpenSources} />
      )}
      <TabBar view={view} menuOpen={menuOpen} onSearch={onOpenSearch} onMenu={() => setMenuOpen(true)} />
      {(myLocation.locating || myLocation.note) && (
        <p className="mb-toast" role="status">
          <span>{myLocation.locating ? 'Finding you…' : myLocation.note}</span>
          {myLocation.note && <button type="button" onClick={myLocation.dismissNote} aria-label="Dismiss"><X /></button>}
        </p>
      )}
      <MenuSheet open={menuOpen} onClose={closeMenu} onLocate={myLocation.locate} onOpenSources={onOpenSources} />
      {children}
    </div>
  )
}
