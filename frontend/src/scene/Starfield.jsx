import { useEffect, useRef } from 'react'
import { useElementSize } from '../lib/useElementSize.js'
import { useReducedMotion } from '../lib/useReducedMotion.js'

const DENSITY = 1 / 2200 // stars per square pixel
const MAX_STARS = 520
const FRAME_MS = 50 // twinkling does not need more than 20 frames a second

/** The night around the globe: still stars that twinkle, and now and then one that falls. */
export default function Starfield({ active = true }) {
  const ref = useRef(null)
  const reduced = useReducedMotion()
  const { width, height } = useElementSize(ref)
  useEffect(() => {
    if (!width) return undefined
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = width
    const h = height
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.scale(dpr, dpr)
    const stars = Array.from({ length: Math.min(MAX_STARS, Math.round(w * h * DENSITY)) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() ** 3 * 1.3 + 0.35,
      phase: Math.random() * 6.28,
      speed: 0.4 + Math.random() * 1.4,
      warm: Math.random() < 0.18,
    }))
    let falling = null
    let nextFall = 3000
    const draw = (t) => {
      ctx.clearRect(0, 0, w, h)
      for (const s of stars) {
        ctx.globalAlpha = reduced ? 0.6 : 0.35 + 0.5 * (0.5 + 0.5 * Math.sin((t / 1000) * s.speed + s.phase))
        ctx.fillStyle = s.warm ? '#ffe2b8' : '#dbe6ff'
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.r, 0, 6.29)
        ctx.fill()
      }
      if (reduced) return
      if (!falling && t > nextFall)
        falling = { x: w * (0.3 + Math.random() * 0.7), y: h * Math.random() * 0.25, from: t }
      if (!falling) return
      const p = (t - falling.from) / 900
      if (p >= 1) {
        falling = null
        nextFall = t + 5000 + Math.random() * 9000
        return
      }
      const x = falling.x - p * 190
      const y = falling.y + p * 110
      const trail = ctx.createLinearGradient(x, y, x + 62, y - 36)
      trail.addColorStop(0, '#ffffff')
      trail.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.9
      ctx.strokeStyle = trail
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + 62, y - 36)
      ctx.stroke()
    }
    draw(0)
    if (reduced || !active) return undefined
    let raf = 0
    let last = 0
    let origin = null
    const loop = (now) => {
      origin ??= now
      if (now - last >= FRAME_MS) {
        last = now
        draw(now - origin)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [active, reduced, width, height])
  return <canvas ref={ref} className="mb-stars" aria-hidden="true" />
}
