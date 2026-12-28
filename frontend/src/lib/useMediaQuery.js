import { useCallback, useSyncExternalStore } from 'react'

/** Phones and upright tablets get the phone layout. Also written out in mobile.css, app.css and landing.css. */
export const MOBILE = '(max-width: 820px)'

export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onChange) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches)
}

export const useIsMobile = () => useMediaQuery(MOBILE)
