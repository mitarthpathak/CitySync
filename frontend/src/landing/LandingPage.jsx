import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useScroll, useTransform } from 'framer-motion'
import { ArrowRight, ArrowUpRight, Globe2, HeartPulse, Menu, X } from 'lucide-react'
import Logo from '../app/Logo.jsx'
import { LEVELS } from '../app/PulseWhy.jsx'
import { Waiting } from '../app/Connection.jsx'
import { useArea, useSeriousEvents } from '../app/useEvents.js'
import { DEFAULT_RADIUS_KM, LOCATIONS } from '../config/locations.config.js'
import { useConnection } from '../lib/connection.js'
import { tick } from '../lib/haptics.js'
import { LAYER_BY_ID, headline, layerOf } from '../lib/layers.js'
import { nameOf, colorOf } from '../lib/severity.js'
import { formatAgo } from '../lib/time.js'
import { useDialog } from '../lib/useDialog.js'
import { MOBILE, useMediaQuery } from '../lib/useMediaQuery.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'
import PulseOrb from '../scene/PulseOrb.jsx'
import Starfield from '../scene/Starfield.jsx'
import { useThemeColor } from '../scene/useThemeColor.js'
import AboutUs from './AboutUs.jsx'
import DotGlobe from './DotGlobe.jsx'
import { CountUp, EASE, Reveal } from './motion.jsx'

const CAPTION_MS = 4600
const SHOWN = 7

/** A few serious, real events of different kinds. Until the server answers the globe simply keeps turning. */
function useHeadlines() {
  const all = useSeriousEvents()
  return useMemo(() => {
    const perLayer = new Map()
    return all
      .filter((e) => !e.isSimulated && LAYER_BY_ID[layerOf(e)])
      .sort((a, b) => b.severity - a.severity || Date.parse(b.timestamp) - Date.parse(a.timestamp))
      .filter((e) => {
        const n = perLayer.get(layerOf(e)) ?? 0
        perLayer.set(layerOf(e), n + 1)
        return n < 2
      })
      .slice(0, SHOWN)
  }, [all])
}

function Header({ onAbout }) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const ref = useDialog(open, close)
  const jump = (id) => {
    close()
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())
  }
  return (
    <>
      <header className="ml-header">
        <a href="#top" className="mb-brand" aria-label="CitySync">
          <Logo />
          <span>CitySync</span>
        </a>
        <nav className="ml-links" aria-label="Main">
          <button type="button" onClick={() => jump('how-it-works')}>
            How it works
          </button>
          <button type="button" onClick={() => jump('trust')}>
            Honest data
          </button>
          <button type="button" onClick={onAbout}>
            About us
          </button>
          <Link to="/app">
            Enter the live app <ArrowRight />
          </Link>
        </nav>
        <button
          type="button"
          className="ml-burger"
          onClick={() => {
            tick()
            setOpen(true)
          }}
          aria-label="Open menu"
          aria-expanded={open}
        >
          <Menu />
        </button>
      </header>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={ref}
            className="ml-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
          >
            <button type="button" className="ml-menu-close" onClick={close} aria-label="Close menu">
              <X />
            </button>
            <nav>
              {[
                <Link key="w" to="/app">
                  The world <ArrowUpRight />
                </Link>,
                <Link key="a" to="/app/local">
                  My area <ArrowUpRight />
                </Link>,
                <button key="h" type="button" onClick={() => jump('how-it-works')}>
                  How it works
                </button>,
                <button
                  key="u"
                  type="button"
                  onClick={() => {
                    close()
                    onAbout()
                  }}
                >
                  About us
                </button>,
              ].map((item, i) => (
                <motion.div
                  key={item.key}
                  initial={{ opacity: 0, y: 40 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 + i * 0.055, duration: 0.6, ease: EASE }}
                >
                  {item}
                </motion.div>
              ))}
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

function Hero() {
  const reduced = useReducedMotion()
  const events = useHeadlines()
  const [index, setIndex] = useState(0)
  useEffect(() => {
    if (events.length < 2) return undefined
    const timer = setInterval(() => setIndex((i) => (i + 1) % events.length), CAPTION_MS)
    return () => clearInterval(timer)
  }, [events.length])
  const event = events[index]
  const layer = event && LAYER_BY_ID[layerOf(event)]
  const { scrollY } = useScroll()
  const lift = useTransform(scrollY, [0, 700], [0, -120])
  const fade = useTransform(scrollY, [0, 420], [1, 0])
  const grow = useTransform(scrollY, [0, 700], [1, 1.35])
  return (
    <section className="ml-hero">
      <Starfield active />
      <motion.div className="ml-hero-copy" style={reduced ? undefined : { y: lift, opacity: fade }}>
        <motion.h1
          initial={reduced ? false : { opacity: 0, y: 34 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.1, ease: EASE }}
        >
          Know your city.
          <br />
          <em>In a heartbeat.</em>
        </motion.h1>
        <motion.p
          initial={reduced ? false : { opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.1, delay: 0.15, ease: EASE }}
        >
          CitySync turns the noise of a living city into one clear, human pulse.
        </motion.p>
      </motion.div>
      <motion.div className="ml-planet" style={reduced ? undefined : { scale: grow }}>
        <motion.div
          initial={reduced ? false : { opacity: 0, scale: 0.7, y: 120 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 1.7, ease: EASE }}
        >
          <DotGlobe events={events} index={index} />
        </motion.div>
      </motion.div>
      <div className="ml-hero-foot">
        <div className="ml-caption" data-ready={Boolean(event)}>
          <AnimatePresence mode="wait">
            {event && (
              <motion.div
                key={event.id}
                initial={reduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -12 }}
                transition={{ duration: 0.28 }}
                style={{ '--sev': colorOf(event.severity) }}
              >
                <i>
                  <layer.Icon />
                </i>
                <span>
                  <strong>{headline(event)}</strong>
                  <small>
                    {nameOf(event.severity)} · {formatAgo(event.timestamp)} · {event.source}
                  </small>
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <Link to="/app" className="ml-cta" onClick={tick}>
          Enter the live app <ArrowRight />
        </Link>
      </div>
    </section>
  )
}

/** The product itself, not a picture of it: the live pulse of a real place. */
function RightNow() {
  const [place, setPlace] = useState(LOCATIONS[0])
  const phase = useConnection()
  const { area, error } = useArea(place, DEFAULT_RADIUS_KM)
  const pulse = area?.pulse
  const known = Boolean(pulse?.hasData)
  const { weather, air } = area?.conditions ?? {}
  const waiting = area ? area.pending : !error || phase === 'waking'
  return (
    <section className="ml-section ml-now" id="features">
      <Reveal blur={0}>
        <h2>
          One glance.
          <br />
          <em>The whole neighbourhood.</em>
        </h2>
      </Reveal>
      <div className="ml-places" role="group" aria-label="Place">
        {LOCATIONS.map((l) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={l.id === place.id}
            onClick={() => {
              tick()
              setPlace(l)
            }}
          >
            {l.label.split(/ \/ |,/)[0]}
          </button>
        ))}
      </div>
      <PulseOrb pulse={pulse} waiting={waiting} />
      <p className="ml-now-says">
        {known ? (
          <>
            {place.label} <b>{LEVELS[pulse.level].says}</b>
          </>
        ) : waiting ? (
          <Waiting>Reading {place.label}…</Waiting>
        ) : (
          `No live reading for ${place.label} right now.`
        )}
      </p>
      <p className="mb-now">
        {weather?.current && (
          <span>
            {Math.round(weather.current.tempC)}° {weather.current.label}
          </span>
        )}
        {air?.current && <span>AQI {Math.round(air.current.aqi)}</span>}
      </p>
      <p className="ml-note">{known ? 'A live reading. Tap the pulse.' : ' '}</p>
      <Link to="/app/local" className="ml-link">
        Open my area <ArrowRight />
      </Link>
    </section>
  )
}

// Computed here rather than given to framer as a range: as a range it hands opacity to the browser's
// own scroll timeline, which left these stuck at their first value.
const useFade = (progress, from, to) =>
  useTransform(progress, (v) => Math.min(1, Math.max(0, (v - from) / (to - from))))

const SCATTER = [
  ['Weather', -96, -190, -9],
  ['Traffic', 84, -138, 7],
  ['Alerts', -112, -28, 5],
  ['Air', 118, -12, -12],
  ['Events', -66, 128, 11],
  ['Quakes', 92, 160, -6],
  ['Rivers', 6, 214, 4],
]
function Chip({ progress, label, x, y, turn, spread }) {
  const at = [0.08, 0.72]
  const tx = useTransform(progress, at, [x * spread, 0])
  const ty = useTransform(progress, at, [y, 0])
  const rotate = useTransform(progress, at, [turn, 0])
  const scale = useTransform(progress, at, [1, 0.35])
  const opacity = useFade(progress, 0.74, 0.55)
  return <motion.span style={{ x: tx, y: ty, rotate, scale, opacity }}>{label}</motion.span>
}

/** Scrolling pulls the scattered feeds into one. */
function Problem() {
  const reduced = useReducedMotion()
  const wide = !useMediaQuery(MOBILE)
  const ref = useRef(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] })
  const before = useFade(scrollYProgress, 0.66, 0.5)
  const after = useFade(scrollYProgress, 0.7, 0.86)
  const core = useTransform(scrollYProgress, [0.12, 0.8], [0.25, 1])
  if (reduced) {
    return (
      <section className="ml-section">
        <h2>
          A city is speaking.
          <br />
          <em>It&apos;s just speaking everywhere.</em>
        </h2>
        <p className="ml-lead">CitySync brings weather, traffic, alerts and air into one clear pulse.</p>
      </section>
    )
  }
  return (
    <section ref={ref} className="ml-problem">
      <div>
        <motion.h2 style={{ opacity: before }}>
          A city is speaking.
          <br />
          <em>It&apos;s just speaking everywhere.</em>
        </motion.h2>
        <motion.h2 style={{ opacity: after }} className="is-after">
          Now it speaks
          <br />
          <em>with one voice.</em>
        </motion.h2>
        <div className="ml-merge">
          <motion.i style={{ scale: core }}>
            <HeartPulse />
          </motion.i>
          {SCATTER.map(([label, x, y, turn]) => (
            <Chip
              key={`${label}${wide}`}
              spread={wide ? 4.2 : 1}
              progress={scrollYProgress}
              label={label}
              x={x}
              y={y}
              turn={turn}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

const STEPS = [
  ['Ingest', 'We gather the signals that shape daily life, continuously and quietly.', '#c7e648', '#18200a'],
  ['Fuse', 'We normalize and connect them, so the important patterns can surface.', '#8fb4ff', '#0b1838'],
  ['Understand', 'We translate complexity into a plain-language read of what is happening now.', '#ffd07a', '#2b1c02'],
]
function Steps() {
  return (
    <section className="ml-section ml-steps" id="how-it-works">
      <Reveal blur={0}>
        <h2>
          From signal to
          <br />
          <em>shared sense.</em>
        </h2>
      </Reveal>
      {STEPS.map(([title, text, bg, ink], i) => (
        <article key={title} style={{ '--n': i, background: bg, color: ink }}>
          <b aria-hidden="true">{i + 1}</b>
          <h3>{title}</h3>
          <p>{text}</p>
        </article>
      ))}
    </section>
  )
}

const LABELS = [
  ['Live', '#7ef0ab', 'Measured, right now'],
  ['Media', '#ffc65c', 'News mentions, not confirmed'],
  ['Estimated', '#8fb4ff', 'Worked out, not measured'],
  ['Static', '#c5cbdb', 'Real, but not live'],
]
function Trust() {
  return (
    <section className="ml-section ml-trust" id="trust">
      <Reveal blur={0}>
        <h2>
          Useful context.
          <br />
          <em>Honest signals.</em>
        </h2>
      </Reveal>
      <p className="ml-lead">
        Every reading says how far you can trust it. You should never have to guess what you&apos;re looking at.
      </p>
      <ul className="ml-labels">
        {LABELS.map(([name, color, says], i) => (
          <Reveal as="li" key={name} y={24} blur={0} delay={i * 0.05}>
            <i style={{ background: color }} />
            <strong>{name}</strong>
            <span>{says}</span>
          </Reveal>
        ))}
      </ul>
      {/* Checkable facts only: lib/sources.js (open providers), config/world-cities.js, lib/envelope.js (tags; the fifth, SIMULATED, only exists in the offline demo). */}
      <div className="ml-stats">
        {[
          [10, 'open data providers'],
          [49, 'world cities watched'],
          [4, 'trust labels'],
        ].map(([value, label]) => (
          <div key={label}>
            <strong>
              <CountUp value={value} duration={1.4} />
            </strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

/** The front page: one dark, continuous scene from the planet down to a street. */
export default function LandingPage() {
  const [aboutOpen, setAboutOpen] = useState(false)
  const openAbout = useCallback(() => setAboutOpen(true), [])
  const closeAbout = useCallback(() => setAboutOpen(false), [])
  useThemeColor('#04060e')
  // On a phone, the action stays under the thumb once the hero's own button has scrolled away.
  const [docked, setDocked] = useState(false)
  const endRef = useRef(null)
  useEffect(() => {
    const onScroll = () =>
      setDocked(
        window.scrollY > window.innerHeight * 0.9 &&
          endRef.current.getBoundingClientRect().top > window.innerHeight * 0.8,
      )
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  const year = useMemo(() => new Date().getFullYear(), [])
  return (
    <div className="mb ml" id="top">
      <Header onAbout={openAbout} />
      <main>
        <Hero />
        <Problem />
        <RightNow />
        <Steps />
        <Trust />
        <section ref={endRef} className="ml-section ml-end">
          <Reveal as="h2" blur={0}>
            Take a better pulse
            <br />
            <em>on where you live.</em>
          </Reveal>
          <Link to="/app" className="ml-cta" onClick={tick}>
            <Globe2 />
            Enter the live app
          </Link>
        </section>
      </main>
      <footer className="ml-footer">
        <Logo />
        <p>Clarity for living cities.</p>
        <button type="button" onClick={openAbout}>
          About us
        </button>
        <small>© {year} CitySync</small>
      </footer>
      <div className="ml-dock" data-on={docked} inert={!docked}>
        <Link to="/app" onClick={tick}>
          <Globe2 />
          World
        </Link>
        <Link to="/app/local" onClick={tick}>
          <HeartPulse />
          My area
        </Link>
      </div>
      <AboutUs open={aboutOpen} onClose={closeAbout} />
    </div>
  )
}
