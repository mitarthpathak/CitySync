import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { DEFAULT_LOCATION, DEFAULT_RADIUS_KM, fromSearch, toSearch } from '../config/locations.config.js'
import { readStored, writeStored } from '../lib/storage.js'

const STORAGE_KEY = 'cp.location.v2' // the query string of the last place looked at

/**
 * The LOCAL view's chosen point and radius. The URL is the source of truth, so every view of a
 * place is a link that can be shared; the last one is remembered for the next visit.
 *   -> { location, radiusKm, setLocation, setRadiusKm }
 */
export function useSelectedLocation() {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const isLocal = pathname.startsWith('/app/local')

  const [remembered, setRemembered] = useState(() => {
    const stored = readStored(STORAGE_KEY)
    return typeof stored === 'string' && fromSearch(stored) ? stored : toSearch(DEFAULT_LOCATION, DEFAULT_RADIUS_KM)
  })
  const linked = isLocal && fromSearch(search) ? search : null
  const current = linked ?? remembered

  useEffect(() => {
    if (linked) {
      setRemembered(linked)
      writeStored(STORAGE_KEY, linked)
    } else if (isLocal) {
      navigate({ pathname: '/app/local', search: remembered }, { replace: true })
    }
  }, [linked, isLocal, remembered, navigate])

  const { location, radiusKm } = useMemo(() => fromSearch(current), [current])
  /** Opens the Local view there. From the globe that is a new history entry, so Back returns to it. */
  const go = useCallback(
    (next, radius) => navigate({ pathname: '/app/local', search: toSearch(next, radius) }, { replace: isLocal }),
    [navigate, isLocal],
  )
  const setLocation = useCallback((next) => go(next, radiusKm), [go, radiusKm])
  const setRadiusKm = useCallback((next) => go(location, next), [go, location])

  return { location, radiusKm, setLocation, setRadiusKm }
}
