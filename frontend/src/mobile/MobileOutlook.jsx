import { useMemo, useRef, useState } from 'react'
import { Table2, TrendingUp } from 'lucide-react'
import { HourTable, PANELS } from '../app/Outlook.jsx'
import { chartCredit, emptyReason, isDrawable, nowIndexOf, placeTime, readingText, ticksFor } from '../lib/hours.js'
import { tick } from '../lib/haptics.js'
import { useElementSize } from '../lib/useElementSize.js'

const H = 196
const M = { top: 26, right: 16, bottom: 26, left: 34 }

/** One reading at a time, large enough to run a thumb along. */
export default function MobileOutlook({ conditions, pending }) {
  const boxRef = useRef(null)
  const { width } = useElementSize(boxRef)
  const [key, setKey] = useState(PANELS[0].key)
  const [touched, setTouched] = useState(null)
  const [asTable, setAsTable] = useState(false)
  const hours = useMemo(() => conditions?.hours ?? [], [conditions?.hours])
  const offsetSec = conditions?.utcOffsetSeconds ?? 0
  const nowIndex = useMemo(() => nowIndexOf(hours), [hours])
  const last = hours.length - 1
  const at = Math.min(touched ?? nowIndex, Math.max(last, 0))
  const panel = PANELS.find((p) => p.key === key)
  const values = hours.map((h) => h[key])
  const finite = values.filter(Number.isFinite)
  const usable = isDrawable(hours, key)

  const [lo, hi] = panel.domain ?? [panel.zero ? 0 : Math.min(...finite), Math.max(...finite)]
  const ticks = !usable ? [0, 1] : panel.domain ? [0, 50, 100] : ticksFor(lo, hi)
  const [min, max] = [ticks[0], ticks[ticks.length - 1]]
  const plot = H - M.top - M.bottom
  const inner = Math.max(10, width - M.left - M.right)
  const x = (i) => M.left + (i / last) * inner
  const y = (v) => M.top + plot - ((v - min) / (max - min)) * plot
  const points = (from, to) =>
    values.map((v, i) => [i, v]).filter(([i, v]) => i >= from && i <= to && Number.isFinite(v))
  const line = (from, to) =>
    points(from, to)
      .map(([i, v], n) => `${n ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
      .join('')
  const all = points(0, last)
  const area =
    usable && `${line(0, last)}L${x(all[all.length - 1][0]).toFixed(1)} ${y(min)}L${x(all[0][0]).toFixed(1)} ${y(min)}Z`

  const move = (next) => {
    const i = Math.min(last, Math.max(0, next))
    if (i !== at) tick()
    setTouched(i)
  }
  const onPointer = (e) => {
    if (e.type === 'pointermove' && e.pointerType === 'mouse' && e.buttons === 0) return
    move(Math.round(((e.clientX - boxRef.current.getBoundingClientRect().left - M.left) / inner) * last))
  }
  const onKeyDown = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (step) {
      e.preventDefault()
      move(at + step)
    }
  }
  const reading = values[at]
  const when =
    hours[at] && (at === nowIndex ? 'Now' : placeTime(hours[at].at, offsetSec, { weekday: 'short', hour: 'numeric' }))

  return (
    <section className="mb-card mb-outlook" aria-label="Past and next 24 hours">
      <header>
        <h3>48 hours, one touch</h3>
        {hours.length > 0 && (
          <button type="button" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
            {asTable ? <TrendingUp /> : <Table2 />}
            {asTable ? 'Chart' : 'Table'}
          </button>
        )}
      </header>
      {hours.length === 0 && (
        <p className="mb-hint">
          {pending || !conditions
            ? 'Fetching the forecast for this point…'
            : 'The forecast service is not answering right now. It will be retried automatically.'}
        </p>
      )}
      {hours.length > 0 && asTable && <HourTable hours={hours} nowIndex={nowIndex} offsetSec={offsetSec} />}
      <div hidden={hours.length === 0 || asTable}>
        <div className="mb-segment" role="group" aria-label="Reading">
          {PANELS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={p.key === key}
              onClick={() => {
                tick()
                setKey(p.key)
              }}
            >
              {p.title.replace(' chance', '').replace(' quality', '')}
            </button>
          ))}
        </div>
        <p className="mb-outlook-reading" aria-live="polite">
          <strong>{readingText(panel, hours[at]) ?? 'No data'}</strong>
          <span>
            {when}
            {at > nowIndex ? ' · forecast' : at < nowIndex ? ' · earlier' : ''}
          </span>
        </p>
        <div
          ref={boxRef}
          className={`mb-chart cp-series--${panel.series}`}
          data-empty={!usable || undefined}
          tabIndex={0}
          role="group"
          aria-label={`${panel.title}, hourly. Use the left and right arrow keys to read each hour.`}
          onPointerDown={onPointer}
          onPointerMove={onPointer}
          onKeyDown={onKeyDown}
          onBlur={() => setTouched(null)}
        >
          {width > 0 && usable && (
            <svg key={key} width={width} height={H} aria-hidden="true">
              <defs>
                <linearGradient id="mb-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor="var(--series)" stopOpacity=".34" />
                  <stop offset="1" stopColor="var(--series)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} className="cp-axis-grid" />
                  <text x={M.left - 8} y={y(t) + 4} textAnchor="end">
                    {t}
                  </text>
                </g>
              ))}
              {hours.map((h, i) => {
                const hour = Number(placeTime(h.at, offsetSec, { hour: 'numeric', hourCycle: 'h23' }))
                if (hour % 12 !== 0 || Math.abs(x(i) - x(nowIndex)) < 40) return null
                return (
                  <text key={h.at} x={x(i)} y={H - 6} textAnchor="middle">
                    {placeTime(h.at, offsetSec, { hour: 'numeric' })}
                  </text>
                )
              })}
              <text x={x(nowIndex)} y={H - 6} textAnchor="middle" className="is-now">
                Now
              </text>
              <line
                x1={x(nowIndex)}
                x2={x(nowIndex)}
                y1={M.top}
                y2={M.top + plot}
                className="cp-axis-now"
                strokeDasharray="2 4"
              />
              <path d={area} fill="url(#mb-fill)" className="mb-chart-area" />
              <path d={line(0, nowIndex)} className="cp-line" />
              <path d={line(nowIndex, last)} className="cp-line cp-line--forecast" />
              <line x1={x(at)} x2={x(at)} y1={M.top - 14} y2={M.top + plot} className="mb-chart-cross" />
              {Number.isFinite(reading) && (
                <>
                  <circle cx={x(at)} cy={y(reading)} r="12" className="mb-chart-halo" />
                  <circle cx={x(at)} cy={y(reading)} r="5.5" className="cp-line-dot" />
                </>
              )}
            </svg>
          )}
          {width > 0 && !usable && <p className="mb-hint">{emptyReason(key, hours, nowIndex, offsetSec)}</p>}
        </div>
        <p className="mb-hint">
          Solid: up to now. Dotted: forecast. {chartCredit(conditions ?? undefined)}. Times local to the place.
        </p>
      </div>
    </section>
  )
}
