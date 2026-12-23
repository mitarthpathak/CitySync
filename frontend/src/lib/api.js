// The one place that knows where the backend lives. In development that is the Express server on
// port 3000; a production build talks to its own origin (server.js serves it) unless
// VITE_API_BASE points elsewhere.
const DEFAULT_BASE = import.meta.env.PROD ? '' : 'http://localhost:3000'
export const API_BASE = (import.meta.env.VITE_API_BASE || DEFAULT_BASE).replace(/\/$/, '')

/** "/events" + { scope, lat } -> full URL; null / undefined / NaN params are left out. */
export function apiUrl(path, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== null && v !== undefined && !Number.isNaN(v)))
  const text = query.toString()
  return `${API_BASE}${path}${text ? `?${text}` : ''}`
}

export async function getJson(url, { signal } = {}) {
  // no-cache = always revalidate; an unchanged answer costs a bodyless 304
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' }, cache: 'no-cache' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}
