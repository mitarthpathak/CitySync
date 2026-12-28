import { useEffect, useRef, useState } from 'react'
import { animate, motion, useInView } from 'framer-motion'
import { useReducedMotion } from '../lib/useReducedMotion'

/** Calm, "expo-out" ease used across the landing page's motion — never bouncy. */
export const EASE = [0.16, 1, 0.3, 1]

function resolveTag(as) {
  return typeof as === 'string' ? motion[as] : as
}

// Only what was asked for: once framer-motion sees a `y`, even 0, it takes over the element's whole
// transform and any CSS one is lost.
function fadeTargets(y, blur) {
  const from = { opacity: 0 }
  const to = { opacity: 1 }
  if (y) {
    from.y = y
    to.y = 0
  }
  if (blur) {
    from.filter = `blur(${blur}px)`
    to.filter = 'blur(0px)'
  }
  return [from, to]
}

/** Rises out of a blur the first time a quarter of it is on screen, and never hides again. */
export function Reveal({ children, className = '', y = 46, blur = 12, delay = 0, amount = 0.25, as = 'div', ...rest }) {
  const reduced = useReducedMotion()
  const Tag = resolveTag(as)
  const [from, to] = fadeTargets(y, blur)
  return (
    <Tag
      className={className}
      initial={reduced ? false : from}
      whileInView={to}
      viewport={{ once: true, amount }}
      transition={{ duration: reduced ? 0 : 1.1, delay: reduced ? 0 : delay, ease: EASE }}
      {...rest}
    >
      {children}
    </Tag>
  )
}

/** Counts up to `value` once it scrolls into view. Reduced motion: jumps straight to the final number. */
export function CountUp({ value, decimals = 0, className, duration = 2.2 }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, amount: 0.6 })
  const reduced = useReducedMotion()
  const [text, setText] = useState((reduced ? value : 0).toFixed(decimals))
  useEffect(() => {
    if (!inView) return
    if (reduced) {
      setText(value.toFixed(decimals))
      return
    }
    const controls = animate(0, value, { duration, ease: EASE, onUpdate: (v) => setText(v.toFixed(decimals)) })
    return () => controls.stop()
  }, [inView, reduced, value, decimals, duration])
  return (
    <span ref={ref} className={className}>
      {text}
    </span>
  )
}
