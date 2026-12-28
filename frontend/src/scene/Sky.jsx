import { useEffect, useRef } from 'react'
import { useElementSize } from '../lib/useElementSize.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'

const FRAME_MS = 33 // 30 frames a second is smooth enough here and half the battery
const rand = (a, b) => a + Math.random() * (b - a)
const list = (n, make) => Array.from({ length: n }, make)

/** A soft round blob, drawn once and then stamped: a gradient per blob per frame is far slower. */
function blobSprite(rgb) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  fill.addColorStop(0, `rgba(${rgb},0.85)`)
  fill.addColorStop(0.5, `rgba(${rgb},0.3)`)
  fill.addColorStop(1, `rgba(${rgb},0)`)
  g.fillStyle = fill
  g.fillRect(0, 0, 128, 128)
  return c
}

function createScene({ kind, phase }, w, h) {
  const dark = phase !== 'day'
  const more = Math.min(3, Math.max(1, (w * h) / 420_000)) // a desktop sky holds more than a phone's
  const clear = kind === 'clear'
  const cloudy = kind !== 'clear'
  const stars =
    phase === 'day'
      ? []
      : list(more * (clear ? (phase === 'night' ? 110 : 40) : 18), () => ({
          x: rand(0, w),
          y: rand(0, h * 0.62),
          r: rand(0.4, 1.5),
          p: rand(0, 6.3),
          s: rand(0.5, 1.8),
        }))
  const puff = blobSprite(dark ? '150,160,200' : '255,255,255')
  const clouds = cloudy
    ? list(kind === 'fog' ? 9 : 8, (_, i) => ({
        x: rand(-0.3, 1) * w,
        y: (kind === 'fog' ? rand(0.12, 0.95) : rand(-0.06, 0.34)) * h,
        w: rand(0.9, 1.7) * w,
        h: rand(0.1, 0.24) * h,
        v: rand(4, 13) * (i % 2 ? 1 : -1),
        a: kind === 'fog' ? rand(0.1, 0.2) : rand(0.12, 0.26),
      }))
    : []
  const wet = kind === 'rain' || kind === 'storm'
  const drops = wet ? list(120 * more, () => ({ x: rand(0, w * 1.2), y: rand(0, h), z: rand(0.4, 1) })) : []
  const flakes =
    kind === 'snow' ? list(80 * more, () => ({ x: rand(0, w), y: rand(0, h), z: rand(0.3, 1), p: rand(0, 6.3) })) : []
  const sun = phase === 'night' ? null : blobSprite(phase === 'day' ? '255,236,180' : '255,170,110')
  let flashAt = rand(4, 8)

  return (g, t, dt) => {
    g.clearRect(0, 0, w, h)
    if (sun) {
      const size = Math.min(w, h * 1.1) * (1.25 + 0.05 * Math.sin(t * 0.6))
      const y = phase === 'day' ? h * 0.06 : h * 0.6
      g.globalAlpha = clear ? 0.62 : 0.24
      g.drawImage(sun, w * 0.82 - size / 2, y - size / 2, size, size)
    }
    g.fillStyle = '#fff'
    for (const s of stars) {
      g.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.s + s.p))
      g.beginPath()
      g.arc(s.x, s.y, s.r, 0, 6.29)
      g.fill()
    }
    for (const c of clouds) {
      c.x += c.v * dt
      if (c.v > 0 && c.x > w) c.x = -c.w
      if (c.v < 0 && c.x < -c.w) c.x = w
      g.globalAlpha = c.a
      g.drawImage(puff, c.x, c.y - c.h / 2, c.w, c.h)
    }
    if (drops.length) {
      g.strokeStyle = '#d5e6ff'
      g.lineWidth = 1.1
      for (const d of drops) {
        d.y += 780 * d.z * dt
        d.x -= 90 * d.z * dt
        if (d.y > h) {
          d.y = -20
          d.x = rand(0, w * 1.2)
        }
        g.globalAlpha = 0.5 * d.z
        g.beginPath()
        g.moveTo(d.x, d.y)
        g.lineTo(d.x - 2.4 * d.z, d.y + 20 * d.z)
        g.stroke()
      }
    }
    for (const f of flakes) {
      f.y += 46 * f.z * dt
      if (f.y > h) f.y = -5
      g.globalAlpha = 0.8 * f.z
      g.beginPath()
      g.arc(f.x + Math.sin(t * 0.8 + f.p) * 14, f.y, 2.6 * f.z, 0, 6.29)
      g.fill()
    }
    if (kind === 'storm' && t > flashAt) {
      // One slow, faint swell every several seconds: lightning without strobing.
      const p = (t - flashAt) / 0.7
      if (p >= 1) flashAt = t + rand(7, 13)
      else {
        g.globalAlpha = 0.16 * Math.sin(p * Math.PI)
        g.fillRect(0, 0, w, h)
      }
    }
    g.globalAlpha = 1
  }
}

/** The live sky behind an area: its colours, and whatever is falling or drifting through it. */
export default function Sky({ sky, active }) {
  const ref = useRef(null)
  const reduced = useReducedMotion()
  const { kind, phase, colors } = sky
  const { width, height } = useElementSize(ref)
  useEffect(() => {
    if (!width) return undefined
    const canvas = ref.current
    const g = canvas.getContext('2d')
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    const w = width
    const h = height
    canvas.width = w * dpr
    canvas.height = h * dpr
    g.scale(dpr, dpr)
    const draw = createScene({ kind, phase }, w, h)
    draw(g, 0, 0)
    if (reduced || !active) return undefined
    let raf = 0
    let last = 0
    let t = 0
    const loop = (now) => {
      if (now - last >= FRAME_MS) {
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0
        last = now
        t += dt
        draw(g, t, dt)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [kind, phase, active, reduced, width, height])
  return (
    <div className="mb-sky" aria-hidden="true">
      <i
        key={colors.join()}
        style={{ background: `linear-gradient(180deg, ${colors[0]}, ${colors[1]} 52%, ${colors[2]})` }}
      />
      <canvas ref={ref} />
    </div>
  )
}
