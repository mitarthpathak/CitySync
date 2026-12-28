import { useCallback, useEffect, useRef, useState } from 'react'
import { animate, motion, useDragControls, useMotionValue } from 'framer-motion'
import { tick } from '../lib/haptics.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'

const ORDER = ['peek', 'half', 'full']
const TOP_GAP = 72 // what stays visible above a full sheet
const FLING = 0.12 // seconds of velocity added to where the finger let go

/**
 * A sheet that rests at three heights and follows the finger between them. `peek` is how many
 * pixels show at rest. Until it is full, any vertical pull on it moves the sheet; when full, its
 * body scrolls and the header moves it.
 */
export default function SnapSheet({ peek, snap, onSnap, header, children, label }) {
  const reduced = useReducedMotion()
  const controls = useDragControls()
  const [viewport, setViewport] = useState(() => window.innerHeight)
  useEffect(() => {
    const onResize = () => setViewport(window.innerHeight)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const height = viewport - TOP_GAP
  const stops = { full: 0, half: Math.min(height - peek, height * 0.42), peek: height - peek }
  const y = useMotionValue(stops[snap])
  const target = stops[snap]
  const settle = useCallback(
    (to, velocity = 0) =>
      animate(y, to, reduced ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 38, velocity }),
    [y, reduced],
  )
  useEffect(() => {
    const run = settle(target)
    return () => run.stop()
  }, [target, settle])

  const moved = useRef(false) // did this touch drag the sheet? Then its click is not a tap.
  const start = (e) => controls.start(e)
  const onDragEnd = (_, { velocity }) => {
    const aim = y.get() + velocity.y * FLING
    const next = ORDER.reduce((best, s) => (Math.abs(stops[s] - aim) < Math.abs(stops[best] - aim) ? s : best), 'peek')
    if (next === snap) settle(stops[next], velocity.y)
    else {
      tick()
      onSnap(next)
    }
  }

  return (
    <motion.section
      className="mb-sheet"
      data-snap={snap}
      aria-label={label}
      style={{ y, height }}
      drag="y"
      dragControls={controls}
      dragListener={false}
      dragMomentum={false}
      dragConstraints={{ top: 0, bottom: stops.peek }}
      dragElastic={0.06}
      onDrag={() => {
        moved.current = true
      }}
      onDragEnd={onDragEnd}
      onPointerDownCapture={() => {
        moved.current = false
      }}
      onClickCapture={(e) => {
        if (moved.current) {
          e.preventDefault()
          e.stopPropagation()
          moved.current = false
        }
      }}
    >
      <div className="mb-sheet-head" onPointerDown={start}>
        <button
          type="button"
          className="mb-grab"
          aria-label={snap === 'peek' ? 'Show more' : 'Show less'}
          aria-expanded={snap !== 'peek'}
          onClick={() => onSnap(snap === 'peek' ? 'half' : 'peek')}
        />
        {header}
      </div>
      <div className="mb-sheet-body" onPointerDown={snap === 'full' ? undefined : start} inert={snap === 'peek'}>
        {children}
      </div>
    </motion.section>
  )
}
