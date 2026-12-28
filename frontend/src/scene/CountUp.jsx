import { useEffect, useRef, useState } from 'react'
import { animate } from 'framer-motion'
import { useReducedMotion } from '../lib/useReducedMotion.js'

/** A number that rolls from what it was to what it is. */
export default function CountUp({ value, duration = 0.9 }) {
  const reduced = useReducedMotion()
  const shown = useRef(0)
  const [text, setText] = useState(reduced ? value : 0)
  useEffect(() => {
    if (reduced) {
      shown.current = value
      setText(value)
      return undefined
    }
    const run = animate(shown.current, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        shown.current = v
        setText(Math.round(v))
      },
    })
    return () => run.stop()
  }, [value, duration, reduced])
  return <span aria-label={String(value)}>{text}</span>
}
