import { useCallback, useEffect, useRef, useState } from 'react'

export const STOP_MS = 5600 // how long the tour looks at each place

/**
 * Walks the globe through `events`. `onMoved(index)` runs when the walk itself, not a pointer,
 * chose the event, so a list can scroll to it. `loop`: start over at the end instead of stopping.
 * `focus` is where the globe is turned to; search or a hotspot can move it too, so `current` is only
 * ever the event really in view. `index` is how far the walk has got.
 */
export function useTour({ events, active, focus, loop = false, onFlyTo, onMoved }) {
  const [visitedId, setVisitedId] = useState(null)
  const [touring, setTouring] = useState(false)
  const current = events.find((e) => e.id === focus?.event.id) ?? null
  const index = events.findIndex((e) => e.id === (current?.id ?? visitedId))

  const visit = useCallback(
    (event) => {
      setVisitedId(event.id)
      onFlyTo(event)
    },
    [onFlyTo],
  )
  const go = (i) => {
    if (!events[i]) return
    visit(events[i])
    onMoved?.(i)
  }
  const step = (by) => {
    if (events.length) go((Math.max(index, by > 0 ? -1 : 0) + by + events.length) % events.length)
  }

  // Read at the moment the timer fires, so new events or filters do not restart the wait.
  const next = useRef(null)
  next.current = () => {
    if (!loop && index + 1 >= events.length) setTouring(false)
    else step(1)
  }
  useEffect(() => {
    if (!touring || !active) return undefined
    const timer = setInterval(() => next.current(), STOP_MS)
    return () => clearInterval(timer)
  }, [touring, active, visitedId])

  const stop = useCallback(() => setTouring(false), [])
  const start = () => {
    if (!events.length) return
    setTouring(true)
    go(index < 0 || index === events.length - 1 ? 0 : index)
  }
  return { current, index, touring, visit, step, start, stop, toggle: touring ? stop : start }
}
