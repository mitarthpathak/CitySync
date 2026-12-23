import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, Pause, Play } from 'lucide-react'
import { LAYER_BY_ID, TAGS, layerOf, tagOf } from '../lib/layers.js'
import { nameOf, colorOf } from '../lib/severity.js'
import { formatAgo } from '../lib/time.js'
import { tick } from '../lib/haptics.js'

const STOP_MS = 5200 // how long the tour looks at each place
const shortTitle = (title) => title.replace(/^Official alert: /, '')

/**
 * Swipeable cards of what matters most right now. Settling on a card turns the globe to it, and the
 * tour does the same by itself. Returns the two pieces of UI, because the play button lives in the
 * sheet's header and the cards below it.
 */
export function useEventDeck({ events, active, onFlyTo }) {
  const trackRef = useRef(null)
  const [currentId, setCurrentId] = useState(null)
  const [touring, setTouring] = useState(false)
  const index = events.findIndex((e) => e.id === currentId)

  const visit = useCallback((event) => {
    setCurrentId(event.id)
    onFlyTo(event)
  }, [onFlyTo])
  const scrollTo = (i) => {
    const track = trackRef.current
    const card = track?.children[i]
    if (card) track.scrollTo({ left: card.offsetLeft - (track.clientWidth - card.clientWidth) / 2, behavior: 'smooth' })
  }

  // Settled on another card (by finger or by the tour's own scrolling, which is already there).
  const settleTimer = useRef(0)
  const onScroll = () => {
    clearTimeout(settleTimer.current)
    settleTimer.current = setTimeout(() => {
      const track = trackRef.current
      if (!track) return
      const middle = track.scrollLeft + track.clientWidth / 2
      const cards = [...track.children]
      const nearest = cards.reduce((best, card, i) => (Math.abs(card.offsetLeft + card.clientWidth / 2 - middle) < Math.abs(cards[best].offsetLeft + cards[best].clientWidth / 2 - middle) ? i : best), 0)
      const event = events[nearest]
      if (event && event.id !== currentId) { tick(); visit(event) }
    }, 110)
  }
  useEffect(() => () => clearTimeout(settleTimer.current), [])

  const step = useRef(null)
  step.current = () => {
    const next = index + 1
    if (next >= events.length) { setTouring(false); return }
    visit(events[next])
    scrollTo(next)
  }
  useEffect(() => {
    if (!touring || !active) return undefined
    const timer = setInterval(() => step.current(), STOP_MS)
    return () => clearInterval(timer)
  }, [touring, active])
  const stop = useCallback(() => setTouring(false), [])
  const toggle = () => {
    if (touring) { stop(); return }
    const first = index < 0 || index === events.length - 1 ? 0 : index
    setTouring(true)
    visit(events[first])
    scrollTo(first)
  }

  const button = (
    <button type="button" className="mb-tour" data-on={touring} onPointerDown={(e) => e.stopPropagation()} onClick={toggle} disabled={events.length === 0}>
      {touring ? <Pause /> : <Play />}{touring ? 'Pause' : 'World tour'}
    </button>
  )
  const progress = events.length > 0 && (
    <div className="mb-deck-progress" aria-hidden="true">
      {events.map((e, i) => <i key={e.id} data-state={i < index ? 'done' : i === index ? (touring ? 'run' : 'done') : undefined} style={{ '--stop': `${STOP_MS}ms` }} />)}
    </div>
  )
  return { trackRef, onScroll, current: events[index] ?? null, touring, stop, button, progress }
}

export default function EventDeck({ deck, events, loading, onSelectEvent }) {
  if (events.length === 0) return <p className="mb-deck-empty">{loading ? 'Listening to the world…' : 'Nothing matches these filters right now.'}</p>
  return (
    <div className="mb-deck" ref={deck.trackRef} onScroll={deck.onScroll} onTouchStart={deck.stop}>
      {events.map((e) => {
        const layer = LAYER_BY_ID[layerOf(e)]
        const badge = TAGS[tagOf(e)].badge
        return (
          <button key={e.id} type="button" className="mb-event" style={{ '--sev': colorOf(e.severity) }} data-current={deck.current?.id === e.id} onClick={() => onSelectEvent(e)}>
            <span className="mb-event-top">
              <span className="mb-event-icon"><layer.Icon /></span>
              <span>{layer.label}</span>
              {badge && <b className="cp-feed-badge" data-tag={tagOf(e)}>{badge}</b>}
              <time dateTime={e.timestamp}>{formatAgo(e.timestamp)}</time>
            </span>
            <strong>{shortTitle(e.title)}</strong>
            <span className="mb-event-foot"><i />{nameOf(e.severity)}<ChevronRight /></span>
          </button>
        )
      })}
    </div>
  )
}
