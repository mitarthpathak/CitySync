import { useEffect, useRef } from 'react'
import { ChevronRight, Pause, Play } from 'lucide-react'
import { Waiting } from '../app/Connection.jsx'
import { LAYER_BY_ID, TAGS, headline, layerOf, tagOf } from '../lib/layers.js'
import { deckEmptyMessage } from '../lib/deck.js'
import { nameOf, colorOf } from '../lib/severity.js'
import { formatAgo } from '../lib/time.js'
import { tick } from '../lib/haptics.js'
import { STOP_MS, useTour } from '../scene/useTour.js'

const INPUT_MS = 200 // scrolling that starts this soon after a touch, wheel or key was meant by the visitor

/**
 * Swipeable cards of what matters most right now. Settling on a card turns the globe to it, and the
 * tour does the same by itself. Returns the two pieces of UI, because the play button lives in the
 * sheet's header and the cards below it.
 */
export function useEventDeck({ events, active, focus, onFlyTo }) {
  const trackRef = useRef(null)
  const scrollTo = (i) => {
    const track = trackRef.current
    const card = track?.children[i]
    if (card) track.scrollTo({ left: card.offsetLeft - (track.clientWidth - card.clientWidth) / 2, behavior: 'smooth' })
  }

  const { current, index, touring, visit, stop, toggle } = useTour({
    events,
    active,
    focus,
    onFlyTo,
    onMoved: scrollTo,
  })

  // Settled on another card. Only scrolling by the visitor counts. When the list changes, the browser shifts the
  // row by itself to keep its place, and that must not carry the globe away from what someone is looking at.
  const settleTimer = useRef(0)
  const hand = useRef({ down: false, at: -Infinity, swiping: false })
  const touched = (down) => {
    hand.current.down = down
    hand.current.at = performance.now()
  }
  const onScroll = () => {
    if (hand.current.down || performance.now() - hand.current.at < INPUT_MS) hand.current.swiping = true
    clearTimeout(settleTimer.current)
    settleTimer.current = setTimeout(() => {
      const track = trackRef.current
      if (!track || !hand.current.swiping) return
      hand.current.swiping = false
      const middle = track.scrollLeft + track.clientWidth / 2
      const cards = [...track.children]
      const nearest = cards.reduce(
        (best, card, i) =>
          Math.abs(card.offsetLeft + card.clientWidth / 2 - middle) <
          Math.abs(cards[best].offsetLeft + cards[best].clientWidth / 2 - middle)
            ? i
            : best,
        0,
      )
      const event = events[nearest]
      if (event && event.id !== current?.id) {
        tick()
        visit(event)
      }
    }, 110)
  }
  useEffect(() => () => clearTimeout(settleTimer.current), [])

  const button = (
    <button
      type="button"
      className="mb-tour"
      data-on={touring}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={toggle}
      disabled={events.length === 0}
    >
      {touring ? <Pause /> : <Play />}
      {touring ? 'Pause' : 'World tour'}
    </button>
  )
  const progress = events.length > 0 && (
    <div className="mb-deck-progress" aria-hidden="true">
      {events.map((e, i) => (
        <i
          key={e.id}
          data-state={i < index ? 'done' : i === index ? (touring ? 'run' : 'done') : undefined}
          style={{ '--stop': `${STOP_MS}ms` }}
        />
      ))}
    </div>
  )
  const row = {
    ref: trackRef,
    onScroll,
    onTouchStart: () => {
      stop()
      touched(true)
    },
    onTouchEnd: () => touched(false),
    onTouchCancel: () => touched(false),
    onWheel: () => touched(false),
    onKeyDown: () => touched(false),
  }
  return { row, current, touring, stop, button, progress }
}

export default function EventDeck({ deck, events, loading, mode, onSelectEvent }) {
  if (events.length === 0)
    return (
      <p className="mb-deck-empty">{loading ? <Waiting>Listening to the world…</Waiting> : deckEmptyMessage(mode)}</p>
    )
  return (
    <div className="mb-deck" {...deck.row}>
      {events.map((e) => {
        const layer = LAYER_BY_ID[layerOf(e)]
        const badge = TAGS[tagOf(e)].badge
        return (
          <button
            key={e.id}
            type="button"
            className="mb-event"
            style={{ '--sev': colorOf(e.severity) }}
            data-current={deck.current?.id === e.id}
            onClick={() => onSelectEvent(e)}
          >
            <span className="mb-event-top">
              <span className="mb-event-icon">
                <layer.Icon />
              </span>
              <span>{layer.label}</span>
              {badge && (
                <b className="cp-feed-badge" data-tag={tagOf(e)}>
                  {badge}
                </b>
              )}
              <time dateTime={e.timestamp}>{formatAgo(e.timestamp)}</time>
            </span>
            <strong>{headline(e)}</strong>
            <span className="mb-event-foot">
              <i />
              {nameOf(e.severity)}
              <ChevronRight />
            </span>
          </button>
        )
      })}
    </div>
  )
}
