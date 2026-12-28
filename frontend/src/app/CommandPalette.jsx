import { useEffect, useMemo, useState } from 'react'
import { Database, Globe2, LocateFixed, MapPin, Moon, Search } from 'lucide-react'
import { LOCATIONS, toLocation } from '../config/locations.config.js'
import { layerLabel, layerOf } from '../lib/layers.js'
import { colorOf } from '../lib/severity.js'
import { useDialog } from '../lib/useDialog.js'

const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const DEBOUNCE_MS = 250
const MAX_EVENTS = 8
const fold = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Places anywhere on Earth by name (Open-Meteo geocoding, keyless). */
function usePlaces(text) {
  const [state, setState] = useState({ text: '', places: [], failed: false })
  useEffect(() => {
    if (text.length < 2) return undefined
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `${GEOCODE_URL}?${new URLSearchParams({ name: text, count: 6, language: 'en', format: 'json' })}`,
          { signal: controller.signal },
        )
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const { results = [] } = await res.json()
        setState({
          text,
          failed: false,
          places: results.map((r) =>
            toLocation({
              lat: r.latitude,
              lng: r.longitude,
              label: r.name,
              admin: r.admin1,
              region: [r.admin1, r.country].filter(Boolean).join(', '),
            }),
          ),
        })
      } catch {
        if (!controller.signal.aborted) setState({ text, places: [], failed: true })
      }
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [text])
  return text.length < 2 ? { places: [], failed: false, pending: false } : { ...state, pending: state.text !== text }
}

function Palette({ events, onClose, onPlace, onEvent, actions }) {
  const [text, setText] = useState('')
  const [cursor, setCursor] = useState(0)
  const panelRef = useDialog(true, onClose)
  const query = fold(text.trim())
  const { places, failed, pending } = usePlaces(text.trim())

  const items = useMemo(() => {
    const matches = (s) => fold(s).includes(query)
    const presets = LOCATIONS.filter((l) => !query || matches(`${l.label} ${l.region}`))
    const found = places.filter(
      (p) => !presets.some((x) => Math.abs(x.lat - p.lat) < 0.05 && Math.abs(x.lng - p.lng) < 0.05),
    )
    const hits =
      query.length < 2
        ? []
        : events
            .filter((e) => matches(`${e.title} ${layerLabel(layerOf(e))}`))
            .sort((a, b) => b.severity - a.severity)
            .slice(0, MAX_EVENTS)
    return [
      ...[...presets, ...found].map((p) => ({
        key: `place-${p.lat},${p.lng}`,
        group: 'Places',
        icon: <MapPin />,
        title: p.label,
        note: p.region,
        run: () => onPlace(p),
      })),
      ...hits.map((e) => ({
        key: e.id,
        group: 'Events',
        icon: <i className="cp-dot" style={{ background: colorOf(e.severity) }} />,
        title: e.title,
        note: layerLabel(layerOf(e)),
        run: () => onEvent(e),
      })),
      ...actions.filter((a) => !query || matches(a.title)).map((a) => ({ ...a, key: a.title, group: 'Actions' })),
    ]
  }, [query, places, events, actions, onPlace, onEvent])

  const active = Math.min(cursor, items.length - 1)
  const run = (item) => {
    if (item) {
      onClose()
      item.run()
    }
  }
  const onKeyDown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step && items.length) {
      e.preventDefault()
      setCursor((active + step + items.length) % items.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      run(items[active])
    }
  }
  useEffect(() => {
    document.getElementById(`cp-cmd-${active}`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <div className="cp-panel-layer cp-cmd-layer">
      <div className="cp-panel-backdrop" onClick={onClose} />
      <div ref={panelRef} className="cp-cmd" role="dialog" aria-modal="true" aria-label="Search">
        <div className="cp-cmd-input">
          <Search aria-hidden="true" />
          <input
            data-autofocus
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="cp-cmd-list"
            aria-activedescendant={items.length ? `cp-cmd-${active}` : undefined}
            aria-label="Search places and events"
            placeholder="Search any place, or an event on the globe"
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setCursor(0)
            }}
            onKeyDown={onKeyDown}
          />
          <kbd>Esc</kbd>
          <button type="button" className="cp-cmd-cancel" onClick={onClose}>
            Cancel
          </button>
        </div>
        <ul id="cp-cmd-list" role="listbox" aria-label="Results">
          {items.map((item, i) => (
            <li key={item.key} role="presentation">
              {item.group !== items[i - 1]?.group && (
                <p className="cp-label" role="presentation">
                  {item.group}
                </p>
              )}
              <div
                id={`cp-cmd-${i}`}
                role="option"
                aria-selected={i === active}
                onPointerMove={() => setCursor(i)}
                onClick={() => run(item)}
              >
                {item.icon}
                <strong>{item.title}</strong>
                {item.note && <span>{item.note}</span>}
              </div>
            </li>
          ))}
        </ul>
        <p className="cp-cmd-foot" role="status">
          {failed
            ? 'Place search is unavailable right now; presets and events still work.'
            : pending
              ? 'Searching…'
              : items.length === 0
                ? 'Nothing matches.'
                : 'Place names from Open-Meteo / GeoNames'}
        </p>
      </div>
    </div>
  )
}

/** Ctrl/Cmd+K or "/": jump to any place, any event, or an app action from the keyboard. */
export default function CommandPalette({
  open,
  onOpen,
  onClose,
  events,
  onPlace,
  onEvent,
  onGlobal,
  onSources,
  onToggleTheme,
  onLocate,
}) {
  useEffect(() => {
    const onKeyDown = (e) => {
      const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]')
      const shortcut =
        (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) ||
        (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey)
      if (!shortcut) return
      e.preventDefault()
      onOpen()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onOpen])

  const actions = useMemo(
    () => [
      ...(onLocate ? [{ title: 'Use my location', icon: <LocateFixed />, run: onLocate }] : []),
      { title: 'Show the globe', icon: <Globe2 />, run: onGlobal },
      { title: 'Data sources', icon: <Database />, run: onSources },
      { title: 'Switch light / dark', icon: <Moon />, run: onToggleTheme },
    ],
    [onGlobal, onSources, onToggleTheme, onLocate],
  )

  return open ? (
    <Palette events={events} onClose={onClose} onPlace={onPlace} onEvent={onEvent} actions={actions} />
  ) : null
}
