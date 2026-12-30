import { useMemo, useRef, useState } from 'react'
import { Table2, TrendingUp } from 'lucide-react'
import { chartCredit, emptyReason, isDrawable, nowIndexOf, placeTime, readingText, ticksFor } from '../lib/hours.js'
import { useElementSize } from '../lib/useElementSize.js'

const HEIGHT = 104
const M = { top: 10, right: 10, bottom: 20, left: 34 }
export const PANELS = [
  { key: 'tempC', title: 'Temperature', unit: '°C', series: 'temp', kind: 'line' },
  { key: 'precipProbPct', title: 'Rain chance', unit: '%', series: 'rain', kind: 'bar', domain: [0, 100] },
  { key: 'aqi', title: 'Air quality', unit: ' US AQI', series: 'aqi', kind: 'line', zero: true },
]
const PLOT = HEIGHT - M.top - M.bottom

function Panel({ panel, hours, nowIndex, active, width, offsetSec }) {
  const values = hours.map((h) => h[panel.key])
  const finite = values.filter(Number.isFinite)
  const reading = values[active]
  const head = (
    <figcaption>
      <i className={`cp-series cp-series--${panel.series}`} aria-hidden="true" />
      {panel.title}
      <b>{readingText(panel, hours[active]) ?? 'no data'}</b>
    </figcaption>
  )
  if (!isDrawable(hours, panel.key))
    return (
      <figure className="cp-outlook-panel">
        {head}
        <p className="cp-panel-empty">{emptyReason(panel.key, hours, nowIndex, offsetSec)}</p>
      </figure>
    )

  const [lo, hi] = panel.domain ?? [panel.zero ? 0 : Math.min(...finite), Math.max(...finite)]
  const ticks = panel.domain ? [0, 50, 100] : ticksFor(lo, hi)
  const min = ticks[0]
  const max = ticks[ticks.length - 1]
  const inner = Math.max(10, width - M.left - M.right)
  const slot = inner / (hours.length - 1)
  const x = (i) => M.left + i * slot
  const y = (v) => M.top + PLOT - ((v - min) / (max - min)) * PLOT
  const line = (from, to) => {
    let d = ''
    let pen = false
    for (let i = from; i <= to; i += 1) {
      if (!Number.isFinite(values[i])) {
        pen = false
        continue
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(values[i]).toFixed(1)}`
      pen = true
    }
    return d
  }
  const barWidth = Math.max(2, slot - 2)

  return (
    <figure className="cp-outlook-panel">
      {head}
      <svg width={width} height={HEIGHT} className={`cp-series--${panel.series}`} aria-hidden="true">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} className="cp-axis-grid" />
            <text x={M.left - 6} y={y(t) + 3} textAnchor="end">
              {t}
            </text>
          </g>
        ))}
        {hours.map((h, i) => {
          const hour = Number(placeTime(h.at, offsetSec, { hour: 'numeric', hourCycle: 'h23' }))
          if (hour % (inner < 260 ? 12 : 6) !== 0 || Math.abs(x(i) - x(nowIndex)) < 36) return null
          return (
            <text key={h.at} x={x(i)} y={HEIGHT - 5} textAnchor="middle">
              {placeTime(h.at, offsetSec, { hour: 'numeric' })}
            </text>
          )
        })}
        <line x1={x(nowIndex)} x2={x(nowIndex)} y1={M.top - 4} y2={M.top + PLOT} className="cp-axis-now" />
        <text x={x(nowIndex)} y={HEIGHT - 5} textAnchor="middle" className="cp-axis-nowlabel">
          Now
        </text>
        {panel.kind === 'line' ? (
          <>
            <path d={line(0, nowIndex)} className="cp-line" />
            <path d={line(nowIndex, hours.length - 1)} className="cp-line cp-line--forecast" />
          </>
        ) : (
          values.map(
            (v, i) =>
              Number.isFinite(v) &&
              v > 0 && (
                <path
                  key={hours[i].at}
                  className={i > nowIndex ? 'cp-bar' : 'cp-bar cp-bar--past'}
                  d={`M${x(i) - barWidth / 2} ${y(0)}V${y(v) + 1.5}q0-1.5 1.5-1.5h${barWidth - 3 > 0 ? barWidth - 3 : 0.1}q1.5 0 1.5 1.5V${y(0)}Z`}
                />
              ),
          )
        )}
        <line x1={x(active)} x2={x(active)} y1={M.top - 4} y2={M.top + PLOT} className="cp-axis-cross" />
        {Number.isFinite(reading) && <circle cx={x(active)} cy={y(reading)} r="4" className="cp-line-dot" />}
      </svg>
    </figure>
  )
}

/** Every hourly value as a table: the charts' accessible twin. */
export function HourTable({ hours, nowIndex, offsetSec }) {
  return (
    <div className="cp-outlook-table" tabIndex={0} role="region" aria-label="Hourly values">
      <table>
        <thead>
          <tr>
            <th scope="col">Local time</th>
            {PANELS.map((p) => (
              <th key={p.key} scope="col">
                {p.title} ({p.unit.trim()})
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hours.map((h, i) => (
            <tr key={h.at} className={i === nowIndex ? 'is-now' : undefined}>
              <th scope="row">
                {placeTime(h.at, offsetSec, { weekday: 'short', hour: 'numeric' })}
                {i === nowIndex ? ' (now)' : ''}
              </th>
              {PANELS.map((p) => (
                <td key={p.key}>{readingText({ key: p.key }, h) ?? '–'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Past and next 24 hours at this point: three aligned charts sharing one crosshair, or a table. */
export default function Outlook({ conditions, pending }) {
  const gridRef = useRef(null)
  const { width } = useElementSize(gridRef)
  const [hover, setHover] = useState(null)
  const [asTable, setAsTable] = useState(false)
  const hours = useMemo(() => conditions?.hours ?? [], [conditions?.hours])
  const offsetSec = conditions?.utcOffsetSeconds ?? 0

  const nowIndex = useMemo(() => nowIndexOf(hours), [hours])
  const active = Math.min(hover ?? nowIndex, Math.max(hours.length - 1, 0))

  const columns = width > 760 ? 3 : 1
  const gap = 22
  const panelWidth = Math.floor((width - gap * (columns - 1)) / columns)

  const onPointerMove = (e) => {
    const box = gridRef.current.getBoundingClientRect()
    const local = (e.clientX - box.left) % (panelWidth + gap)
    const i = Math.round(((local - M.left) / (panelWidth - M.left - M.right)) * (hours.length - 1))
    setHover(Math.min(hours.length - 1, Math.max(0, i)))
  }
  const onKeyDown = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!step) return
    e.preventDefault()
    setHover(Math.min(hours.length - 1, Math.max(0, active + step)))
  }

  const when =
    hours[active] &&
    (active === nowIndex
      ? 'Now'
      : placeTime(hours[active].at, offsetSec, { weekday: 'short', hour: 'numeric', minute: '2-digit' }))

  return (
    <section className="cp-card cp-outlook" aria-label="Past and next 24 hours">
      <header className="cp-card-head">
        <div>
          <p className="cp-label">24 hours back, 24 ahead</p>
          <h3 className="cp-card-title">Outlook at this point</h3>
        </div>
        {hours.length > 0 && (
          <button type="button" className="cp-viewall" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
            {asTable ? <TrendingUp /> : <Table2 />}
            {asTable ? 'Charts' : 'Table'}
          </button>
        )}
      </header>

      {hours.length === 0 && (
        <p className="cp-panel-empty">
          {pending || !conditions
            ? 'Fetching the forecast for this point…'
            : 'The forecast service is not answering right now. It will be retried automatically.'}
        </p>
      )}

      {hours.length > 0 && asTable && <HourTable hours={hours} nowIndex={nowIndex} offsetSec={offsetSec} />}

      <div
        ref={gridRef}
        hidden={asTable || hours.length === 0}
        className="cp-outlook-grid"
        style={{ gridTemplateColumns: `repeat(${columns}, ${panelWidth}px)`, gap }}
        tabIndex={0}
        role="group"
        aria-label="Hourly charts. Use the left and right arrow keys to read each hour."
        onPointerMove={onPointerMove}
        onPointerDown={onPointerMove}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKeyDown}
        onBlur={() => setHover(null)}
      >
        {width > 0 &&
          PANELS.map((panel) => (
            <Panel
              key={panel.key}
              panel={panel}
              hours={hours}
              nowIndex={nowIndex}
              active={active}
              width={panelWidth}
              offsetSec={offsetSec}
            />
          ))}
      </div>
      {hours.length > 0 && !asTable && (
        <p className="cp-outlook-foot">
          <span aria-live="polite">
            {hover === null ? (
              'Hover or use the arrow keys to read any hour.'
            ) : (
              <>
                <b>{when}</b>
                {active > nowIndex ? ' · forecast' : ''}
              </>
            )}
          </span>
          <span>Solid: up to now. Dashed: forecast. {chartCredit(conditions)}. Times local to the place.</span>
        </p>
      )}
    </section>
  )
}
