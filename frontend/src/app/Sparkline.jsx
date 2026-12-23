const W = 72
const H = 18
const PAD = 2

/**
 * The last 24 hours of one reading. Draws nothing without at least a few real points:
 * a decorative line would look like data.
 */
export default function Sparkline({ values, tone, label }) {
  const points = values.map((v, i) => [i, v]).filter(([, v]) => Number.isFinite(v))
  if (points.length < 4) return null
  const ys = points.map(([, v]) => v)
  const min = Math.min(...ys)
  const span = Math.max(...ys) - min || 1
  const x = (i) => PAD + (i / (values.length - 1)) * (W - 2 * PAD)
  const y = (v) => H - PAD - ((v - min) / span) * (H - 2 * PAD)
  const [lastI, lastV] = points[points.length - 1]
  return (
    <svg className={`cp-spark cp-spark--${tone}`} width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      <path d={`M${points.map(([i, v]) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}`} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(lastI)} cy={y(lastV)} r="2" fill="currentColor" />
    </svg>
  )
}
