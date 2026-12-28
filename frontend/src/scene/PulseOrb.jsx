import { useRef, useState } from 'react'
import { useInView } from 'framer-motion'
import { LEVELS, UNKNOWN } from '../app/PulseWhy.jsx'
import { heartbeat } from '../lib/haptics.js'
import CountUp from './CountUp.jsx'

const TICKS = 72
const BEAT = 'l16 0l5 -7l6 7l9 0l4 6l7 -46l8 62l6 -22l10 0l7 -9l8 9l24 0' // one heartbeat, 110 wide
const TRACE = `M0 60${BEAT.repeat(8)}`
// Position on the dial decides a tick's colour, so the ring reads calm -> alert like a gauge.
const tickTone = (i) => (i < TICKS * 0.25 ? 'green' : i < TICKS * 0.6 ? 'amber' : 'crimson')

/** The area pulse as a living dial. Touch it and it beats back (phones with vibration). */
export default function PulseOrb({ pulse, waiting }) {
  const known = Boolean(pulse?.hasData)
  const level = known ? LEVELS[pulse.level] : UNKNOWN
  const lit = known ? Math.round((pulse.score / 100) * TICKS) : 0
  const word = known ? pulse.level : waiting ? 'Reading' : 'No data'
  const ref = useRef(null)
  const inView = useInView(ref)
  const [beats, setBeats] = useState(0)
  return (
    <div ref={ref} className="mb-orb" data-paused={!inView} data-tone={level.tone} data-waiting={waiting && !known}>
      <svg className="mb-ecg" viewBox="0 0 880 120" preserveAspectRatio="none" aria-hidden="true">
        <path d={TRACE} />
        <path d={TRACE} className="is-live is-glow" pathLength="1000" />
        <path d={TRACE} className="is-live" pathLength="1000" />
      </svg>
      <button
        type="button"
        className="mb-orb-btn"
        onClick={() => {
          setBeats((n) => n + 1)
          heartbeat()
        }}
        aria-label={known ? `Area pulse ${pulse.score} out of 100, ${word}` : `Area pulse: ${word}`}
      >
        <i className="mb-orb-glow" />
        <i className="mb-orb-wave" />
        <i className="mb-orb-wave" />
        {beats > 0 && <i key={beats} className="mb-orb-tap" />}
        <svg viewBox="0 0 200 200" aria-hidden="true">
          {Array.from({ length: TICKS }, (_, i) => (
            <line
              key={i}
              x1="100"
              x2="100"
              y1="7"
              y2={i % 6 === 0 ? 20 : 16}
              transform={`rotate(${(i / TICKS) * 360} 100 100)`}
              className={i < lit ? 'is-lit' : undefined}
              data-tone={tickTone(i)}
              style={{ transitionDelay: `${i * 11}ms` }}
            />
          ))}
        </svg>
        <span className="mb-orb-core">
          {known ? (
            <strong>
              <CountUp value={pulse.score} duration={1.3} />
            </strong>
          ) : (
            <level.Icon />
          )}
          <span>
            {known && <level.Icon />}
            {word}
          </span>
        </span>
      </button>
    </div>
  )
}
