// Shared, self-refreshing GET resources. Every component asking for the same URL shares one
// request and one timer. Data refreshes when the server says something changed (Server-Sent
// Events) and on a poll as a safety net; nothing is fetched while the tab is hidden.

import { useMemo, useSyncExternalStore } from 'react'
import { apiUrl, getJson } from './api.js'

const PUSH_GAP_MS = 8_000 // at most one push-triggered refetch per resource in this window
const PUSH_POLL_FACTOR = 4 // while push works, the safety-net poll can be this much slower
const FIRST_RETRY_MS = 4_000

const IDLE = Object.freeze({ data: null, loading: true, error: null, lastUpdated: null })
const running = new Set()

// ---- push channel -----------------------------------------------------------

let stream = null
let streamOpen = false

function syncStream() {
  const wanted = [...running].some((r) => r.options.push) && !document.hidden
  if (wanted && !stream && typeof EventSource !== 'undefined') {
    stream = new EventSource(apiUrl('/api/stream'))
    stream.onopen = () => { streamOpen = true }
    stream.onerror = () => { streamOpen = false } // the browser reconnects by itself
    stream.addEventListener('update', () => running.forEach((r) => r.options.push && r.nudge()))
  } else if (!wanted && stream) {
    stream.close()
    stream = null
    streamOpen = false
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    syncStream()
    if (!document.hidden) running.forEach((r) => r.nudge())
  })
  // The phone lost or regained its connection: say so now, not at the next poll.
  for (const change of ['offline', 'online']) window.addEventListener(change, () => running.forEach((r) => r.load()))
}

// ---- resources --------------------------------------------------------------

export class Resource {
  constructor(url, options) {
    this.url = url
    this.options = options // { pollMs, parse, push, retryWhile, retryMs }
    this.state = IDLE
    this.listeners = new Set()
    this.lastFetchAt = 0
    this.failures = 0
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
      clearTimeout(this.timer)
      this.controller?.abort()
      syncStream()
    }
  }

  set(patch) {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((fn) => fn())
  }

  schedule(ms) {
    clearTimeout(this.timer)
    if (this.listeners.size) this.timer = setTimeout(() => this.load(), ms)
  }

  /** Something may have changed: refetch now, or as soon as the minimum gap allows. */
  nudge() {
    this.schedule(Math.max(0, this.lastFetchAt + PUSH_GAP_MS - Date.now()))
  }

  async load() {
    if (document.hidden && this.state.data) return // visibilitychange nudges us back to life
    const { pollMs, parse = (x) => x, push, retryWhile, retryMs = FIRST_RETRY_MS } = this.options
    this.controller?.abort()
    const controller = new AbortController()
    this.controller = controller
    this.lastFetchAt = Date.now()
    clearTimeout(this.timer)
    let next = pollMs
    try {
      const data = parse(await getJson(this.url, { signal: controller.signal }))
      if (controller.signal.aborted) return
      this.failures = 0
      if (retryWhile?.(data)) next = retryMs
      else if (push && streamOpen) next = pollMs * PUSH_POLL_FACTOR
      this.set({ data, loading: false, error: null, lastUpdated: new Date() })
    } catch (err) {
      if (controller.signal.aborted) return
      this.failures += 1
      next = Math.min(pollMs, FIRST_RETRY_MS * 2 ** (this.failures - 1))
      this.set({ loading: false, error: err.message || 'request failed' }) // last good data stays
    }
    this.schedule(next)
  }
}

const noSubscription = () => () => {}

/**
 * useResource(url, options) -> { data, loading, error, lastUpdated }
 * `options` is read once per URL. `active: false` pauses it but keeps showing the last data.
 */
export function useResource(url, options, active = true) {
  const resource = useMemo(() => {
    for (const r of running) if (r.url === url) return r
    return new Resource(url, options)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])
  return useSyncExternalStore(active ? resource.subscribe : noSubscription, resource.getState)
}
