// Shared, self-refreshing GET resources. Every component asking for the same URL shares one
// request and one timer. Data refreshes when the server says something changed (Server-Sent
// Events) and on a poll as a safety net; nothing is fetched while the tab is hidden.
//
// Requests do fail now and then: a phone changes networks, the host restarts the server. A failed
// one is repeated within a second or two, the last good data stays on screen, and nobody is told
// unless it goes on for a while (PATIENCE_MS).

import { useMemo, useSyncExternalStore } from 'react'
import { apiUrl, getJson } from './api.js'
import { connection, PATIENCE_MS } from './connection.js'

const PUSH_GAP_MS = 8_000 // at most one push-triggered refetch per resource in this window
const PUSH_POLL_FACTOR = 4 // while push works, the safety-net poll can be this much slower
const FIRST_RETRY_MS = 1_000
const MAX_RETRY_MS = 15_000
const STREAM_RETRY_MS = 2_000
const MAX_STREAM_RETRY_MS = 60_000
const SILENT_BEATS = 2.5 // this many missed heartbeats mean the stream is dead
const KEEP_IDLE = 12 // remembered resources nobody is looking at, so going back shows them at once

const IDLE = Object.freeze({ data: null, loading: true, error: null, lastUpdated: null })
const resources = new Map() // url -> Resource
const running = new Set() // the ones somebody is looking at

const isHidden = () => typeof document !== 'undefined' && document.hidden

/** Doubles with every failure; the random part keeps many visitors from coming back at the same instant. */
export const retryDelay = (failures, first, max) =>
  Math.min(max, first * 2 ** (failures - 1)) * (0.75 + Math.random() / 2)

// ---- push channel -----------------------------------------------------------
// The server says "hello" on connecting, "update" when data changed, and "ping" every heartbeatMs.
// Each message carries the version of its data, so a reconnect without news costs nothing.

let stream = null
let streamOpen = false // said hello
let streamFailures = 0
let streamTimer = null // open: the silence alarm; closed: the next attempt
let silenceMs = null
let seenVersion = null

function closeStream() {
  clearTimeout(streamTimer)
  streamTimer = null
  stream?.close()
  stream = null
  if (!streamOpen) return
  streamOpen = false
  running.forEach((r) => r.pace()) // back to polling at the normal rate
}

function openStream() {
  const source = new EventSource(apiUrl('/api/stream'))
  stream = source
  const lost = () => {
    if (stream !== source) return
    closeStream()
    streamFailures += 1
    streamTimer = setTimeout(
      () => {
        streamTimer = null
        syncStream()
      },
      retryDelay(streamFailures, STREAM_RETRY_MS, MAX_STREAM_RETRY_MS),
    )
  }
  const heard = (event) => {
    if (stream !== source) return
    const { boot, version, heartbeatMs } = JSON.parse(event.data)
    if (event.type === 'hello') {
      streamOpen = true
      streamFailures = 0
      retryFailed()
      silenceMs = heartbeatMs ? heartbeatMs * SILENT_BEATS : null // a server without pings has no such alarm
    }
    clearTimeout(streamTimer)
    streamTimer = silenceMs ? setTimeout(lost, silenceMs) : null
    const current = `${boot}.${version}`
    if (current === seenVersion) return
    seenVersion = current
    running.forEach((r) => r.options.push && r.nudge())
  }
  for (const type of ['hello', 'update', 'ping']) source.addEventListener(type, heard)
  // The browser would reconnect by itself, but not after a refusal, and it never notices silence.
  source.onerror = lost
}

function syncStream() {
  const wanted = typeof EventSource !== 'undefined' && !isHidden() && [...running].some((r) => r.options.push)
  if (!wanted) {
    streamFailures = 0
    closeStream()
  } else if (!stream && !streamTimer) openStream()
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) connection.resumed()
    syncStream()
    if (!document.hidden) running.forEach((r) => r.nudge())
  })
  window.addEventListener('offline', () => connection.network(false))
  window.addEventListener('online', () => {
    connection.network(true)
    running.forEach((r) => r.load())
  })
}

// ---- resources --------------------------------------------------------------

/** The server is there again: whoever is sitting out a pause after a failure can ask right away. */
const retryFailed = () => running.forEach((r) => r.failures && !r.request && r.schedule(0))

export class Resource {
  constructor(url, options) {
    this.url = url
    this.options = options // { pollMs, parse, push, retryWhile, retryMs }
    this.state = IDLE
    this.listeners = new Set()
    this.lastFetchAt = 0
    this.dueAt = Infinity // when the next load is planned
    this.notBefore = 0 // the server asked us to wait until then
    this.request = null // AbortController of the request under way
    this.askAgain = false // something changed while it was under way
    this.failures = 0
    this.failingSince = null
    this.subscribe = this.subscribe.bind(this)
    this.getState = () => this.state
  }

  subscribe(listener) {
    this.listeners.add(listener)
    if (this.listeners.size === 1) {
      running.add(this)
      syncStream()
      this.load()
    }
    return () => {
      this.listeners.delete(listener)
      if (this.listeners.size) return
      running.delete(this)
      this.cancel()
      this.request?.abort()
      this.request = null
      this.failures = 0
      this.failingSince = null
      connection.dropped(this)
      syncStream()
      forgetIdle()
    }
  }

  set(patch) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((fn) => fn())
  }

  /** Load in `ms`; never later than already planned. */
  schedule(ms) {
    const due = Math.max(Date.now() + ms, this.notBefore)
    if (!this.listeners.size || this.dueAt <= due) return
    this.cancel()
    this.dueAt = due
    this.timer = setTimeout(() => this.load(), Math.max(0, due - Date.now()))
  }

  cancel() {
    clearTimeout(this.timer)
    this.dueAt = Infinity
  }

  /** The next routine check: a rare one while the server announces changes itself. */
  pace() {
    if (this.failures || this.request) return // a retry is already on its way
    const { pollMs, push } = this.options
    this.schedule(this.lastFetchAt + pollMs * (push && streamOpen ? PUSH_POLL_FACTOR : 1) - Date.now())
  }

  /** Something may have changed: refetch now, or as soon as the minimum gap allows. */
  nudge() {
    this.schedule(this.lastFetchAt + PUSH_GAP_MS - Date.now())
  }

  async load() {
    this.cancel()
    if (isHidden() && this.state.data) return // visibilitychange nudges us back to life
    // Never cut a request off to send the same one again: on a slow line it would never get through.
    if (this.request) {
      this.askAgain = true
      return
    }
    const { parse = (x) => x, retryWhile, retryMs = FIRST_RETRY_MS } = this.options
    const request = new AbortController()
    this.request = request
    this.askAgain = false
    this.lastFetchAt = Date.now()
    connection.asked(this)
    try {
      const data = parse(await getJson(this.url, { signal: request.signal }))
      if (this.request !== request) return
      this.request = null
      this.failures = 0
      this.failingSince = null
      connection.answered()
      retryFailed()
      this.set({ data, loading: false, error: null, lastUpdated: new Date() })
      if (this.askAgain) this.nudge()
      else if (retryWhile?.(data)) this.schedule(retryMs)
      else this.pace()
    } catch (err) {
      if (this.request !== request) return
      this.request = null
      this.failed(err)
    }
  }

  failed(err) {
    this.failures += 1
    this.failingSince ??= this.lastFetchAt
    if (err.status < 500) connection.answered() // a refusal is an answer too
    const refused = err.status >= 400 && err.status < 500 && ![408, 429].includes(err.status) // asking again won't help
    // The last good data stays; the error is only shown once it has lasted.
    if (refused || Date.now() - this.failingSince >= PATIENCE_MS)
      this.set({ loading: false, error: err.message || 'request failed' })
    if (err.retryAfterMs) this.notBefore = Date.now() + err.retryAfterMs
    this.schedule(retryDelay(this.failures, FIRST_RETRY_MS, Math.min(MAX_RETRY_MS, this.options.pollMs)))
  }
}

function resourceFor(url, options) {
  const known = resources.get(url)
  if (known) return known
  const resource = new Resource(url, options)
  resources.set(url, resource)
  return resource
}

/** Drop the resources that have been idle longest. */
function forgetIdle() {
  const idle = [...resources.values()].filter((r) => !running.has(r)).sort((a, b) => b.lastFetchAt - a.lastFetchAt)
  for (const r of idle.slice(KEEP_IDLE)) resources.delete(r.url)
}

const noSubscription = () => () => {}

/**
 * useResource(url, options) -> { data, loading, error, lastUpdated }
 * `options` is read once per URL. `active: false` pauses it but keeps showing the last data.
 */
export function useResource(url, options, active = true) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const resource = useMemo(() => resourceFor(url, options), [url])
  return useSyncExternalStore(active ? resource.subscribe : noSubscription, resource.getState)
}
