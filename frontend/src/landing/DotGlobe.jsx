import { useEffect, useRef } from 'react'
import { isLand } from '../lib/landMask.js'
import { colorOf } from '../lib/severity.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'

const RAD = Math.PI / 180
const FRAME_MS = 24
const IDLE_SPIN = 5 // degrees a second
const HANDS_OFF_MS = 2600 // after a drag, before the globe goes back to following events

/** `count` points spread evenly over the sphere (Fibonacci), those on land kept, their trigonometry done once. */
function landDots(count) {
  const dots = []
  for (let i = 0; i < count; i++) {
    const sin = 1 - (2 * (i + 0.5)) / count
    const lng = ((i * 137.50776405) % 360) - 180
    if (isLand(Math.asin(sin) / RAD, lng))
      dots.push([sin, Math.sqrt(1 - sin * sin), Math.sin(lng * RAD), Math.cos(lng * RAD)])
  }
  return dots
}
const prepare = ({ lat, lng }) => [Math.sin(lat * RAD), Math.cos(lat * RAD), Math.sin(lng * RAD), Math.cos(lng * RAD)]
const shortestTurn = (from, to) => ((((to - from) % 360) + 540) % 360) - 180

/**
 * A planet made of dots, drawn on a plain canvas so the front page needs no 3D library. It turns to
 * `events[index]`, or drifts when there are none; a finger can spin it.
 */
export default function DotGlobe({ events, index }) {
  const ref = useRef(null)
  const reduced = useReducedMotion()
  const live = useRef({ events, index })
  live.current = { events, index }
  const redraw = useRef(null)
  useEffect(() => {
    redraw.current?.()
  }, [events, index])

  useEffect(() => {
    const canvas = ref.current
    const g = canvas.getContext('2d')
    const dpr = Math.min(window.devicePixelRatio || 1, canvas.clientWidth > 700 ? 1.5 : 2)
    const size = canvas.clientWidth
    canvas.width = canvas.height = size * dpr
    g.scale(dpr, dpr)
    const c = size / 2
    const R = size * 0.4
    const count = size > 700 ? 26000 : 7200 // a larger planet shows a finer grain
    const dots = landDots(count)
    let lng = 40
    let lat = 18
    let spin = 0 // left over from a flick, degrees a second
    let held = null
    let freeAt = 0

    const project = ([sin, cos, sinL, cosL], view) => {
      const s = sinL * view.cosL - cosL * view.sinL
      const k = cosL * view.cosL + sinL * view.sinL
      return [cos * s, sin * view.cos - cos * view.sin * k, sin * view.sin + cos * view.cos * k]
    }
    const draw = (t) => {
      const view = {
        sin: Math.sin(lat * RAD),
        cos: Math.cos(lat * RAD),
        sinL: Math.sin(lng * RAD),
        cosL: Math.cos(lng * RAD),
      }
      g.clearRect(0, 0, size, size)
      const halo = g.createRadialGradient(c, c, R * 0.86, c, c, R * 1.24)
      halo.addColorStop(0, 'rgba(96,146,255,0.5)')
      halo.addColorStop(0.36, 'rgba(76,120,255,0.17)')
      halo.addColorStop(1, 'rgba(60,100,255,0)')
      g.fillStyle = halo
      g.fillRect(0, 0, size, size)
      const body = g.createRadialGradient(c - R * 0.36, c - R * 0.46, R * 0.1, c, c, R)
      body.addColorStop(0, '#1b2c5e')
      body.addColorStop(0.62, '#0a1330')
      body.addColorStop(1, '#060b1d')
      g.fillStyle = body
      g.beginPath()
      g.arc(c, c, R, 0, 6.29)
      g.fill()
      g.strokeStyle = 'rgba(150,186,255,0.5)'
      g.lineWidth = 1
      g.stroke()

      g.fillStyle = '#a9c4ff'
      const r = R * 0.0112 * Math.sqrt(7200 / count)
      for (const dot of dots) {
        const [x, y, z] = project(dot, view)
        if (z <= 0.02) continue
        const s = r * (0.55 + z * 0.75)
        g.globalAlpha = 0.16 + z * 0.78
        g.fillRect(c + x * R - s, c - y * R - s, s * 2, s * 2)
      }
      const { events: list, index: at } = live.current
      list.forEach((event, i) => {
        const [x, y, z] = project(prepare(event), view)
        if (z <= 0) return
        const px = c + x * R
        const py = c - y * R
        const current = i === at
        const color = colorOf(event.severity)
        const beat = reduced ? 0.4 : (t / 1500 + i * 0.37) % 1
        g.strokeStyle = g.fillStyle = color
        g.globalAlpha = (1 - beat) * Math.min(1, z * 2)
        g.lineWidth = current ? 2 : 1.2
        g.beginPath()
        g.arc(px, py, (current ? 9 : 4) + beat * (current ? 27 : 11), 0, 6.29)
        g.stroke()
        g.globalAlpha = Math.min(1, z * 2.4)
        g.beginPath()
        g.arc(px, py, current ? 6 : 3.2, 0, 6.29)
        g.fill()
        if (!current) return
        g.fillStyle = '#fff'
        g.beginPath()
        g.arc(px, py, 2.6, 0, 6.29)
        g.fill()
      })
      g.globalAlpha = 1
    }

    const target = () => live.current.events[live.current.index]
    if (reduced) {
      redraw.current = () => {
        const e = target()
        if (e) {
          lng = e.lng
          lat = Math.max(-35, Math.min(35, e.lat * 0.6))
        }
        draw(0)
      }
      redraw.current()
      return () => {
        redraw.current = null
      }
    }

    const onDown = (e) => {
      held = { x: e.clientX, y: e.clientY, t: e.timeStamp }
      spin = 0
    }
    const onMove = (e) => {
      if (!held) return
      const dx = ((e.clientX - held.x) / R) * 57
      const dt = Math.max(8, e.timeStamp - held.t)
      lng -= dx
      spin = -dx * (1000 / dt)
      held = { x: e.clientX, y: e.clientY, t: e.timeStamp }
    }
    const onUp = () => {
      if (held) {
        held = null
        freeAt = performance.now() + HANDS_OFF_MS
      }
    }
    canvas.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)

    let raf = 0
    let last = 0
    const loop = (now) => {
      raf = requestAnimationFrame(loop)
      if (now - last < FRAME_MS) return
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
      last = now
      const event = target()
      if (!held && now < freeAt) {
        lng += Math.max(-240, Math.min(240, spin)) * dt
        spin *= Math.exp(-dt * 2.4)
      } else if (!held && event) {
        const ease = 1 - Math.exp(-dt * 2.6)
        lng += shortestTurn(lng, event.lng) * ease
        lat += (Math.max(-35, Math.min(35, event.lat * 0.6)) - lat) * ease
      } else if (!held) lng += IDLE_SPIN * dt
      draw(now)
    }
    // Only while it can be seen.
    const watcher = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf)
      last = 0
      if (entry.isIntersecting) raf = requestAnimationFrame(loop)
    })
    watcher.observe(canvas)
    return () => {
      watcher.disconnect()
      cancelAnimationFrame(raf)
      canvas.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [reduced])

  return <canvas ref={ref} className="ml-globe" aria-hidden="true" />
}
