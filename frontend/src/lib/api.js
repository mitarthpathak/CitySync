// The one place that knows where the backend lives. In development that is the Express server on
// port 3000; a production build talks to its own origin (server.js serves it) unless
// VITE_API_BASE points elsewhere.
const DEFAULT_BASE = import.meta.env?.PROD ? '' : 'http://localhost:3000'
export const API_BASE = (import.meta.env?.VITE_API_BASE || DEFAULT_BASE).replace(/\/$/, '')

// How long to wait for an answer to begin, and then for the rest of it. Two limits, because a big
// answer on a slow phone connection is fine as long as it keeps coming.
const ANSWER_MS = 25_000
const BODY_MS = 60_000

/** "/events" + { scope, lat } -> full URL; null / undefined / NaN params are left out. */
export function apiUrl(path, params = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== null && v !== undefined && !Number.isNaN(v)),
  )
  const text = query.toString()
  return `${API_BASE}${path}${text ? `?${text}` : ''}`
}

/** GET some JSON. An error carries `status` when the server answered, and `retryAfterMs` when it said when to ask again. */
export async function getJson(url, { signal } = {}) {
  const controller = new AbortController()
  const stop = () => controller.abort()
  signal?.addEventListener('abort', stop, { once: true })
  let timer = setTimeout(stop, ANSWER_MS)
  try {
    // no-cache = always revalidate; an unchanged answer costs a bodyless 304
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-cache',
    })
    if (!res.ok) {
      const seconds = Number(res.headers.get('Retry-After'))
      throw Object.assign(new Error(`HTTP ${res.status}`), {
        status: res.status,
        retryAfterMs: seconds > 0 ? seconds * 1000 : null,
      })
    }
    clearTimeout(timer)
    timer = setTimeout(stop, BODY_MS)
    return await res.json()
  } catch (err) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error('no answer from the server', { cause: err })
    throw err
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}
