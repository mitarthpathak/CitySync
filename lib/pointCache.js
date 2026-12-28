'use strict';

// Per-point upstream data for wherever the visitor is looking (any lat/lng, not a fixed list).
// A request only ever READS this cache; a miss or expiry starts a background fetch and the
// caller sees `pending: true`. Points snap to a ~5 km grid so neighbours share an entry, and
// the number of new points per minute is capped: each one spends upstream quota.

const config = require('./config');

const MAX_ENTRIES = 300;
const snap = (n) => Math.round(n * 20) / 20;
const keyOf = (lat, lng) => `${snap(lat).toFixed(2)},${snap(lng).toFixed(2)}`;

let windowStart = 0;
let started = 0;
/** One shared budget across all point caches. */
function takeBudget() {
  const now = Date.now();
  if (now - windowStart > 60000) {
    windowStart = now;
    started = 0;
  }
  if (started >= config.newPointsPerMinute) return false;
  started += 1;
  return true;
}

function createPointCache({ name, fetchPoint, ttlMs, failureRetryMs = 2 * 60 * 1000 }) {
  const store = new Map(); // key -> { data, fetchedAt, error, inflight, nextTryAt }

  function start(key, lat, lng) {
    const entry = store.get(key) ?? {
      data: null,
      fetchedAt: null,
      error: null,
      inflight: null,
      nextTryAt: 0,
      failures: 0,
    };
    if (entry.inflight) return entry.inflight;
    store.delete(key); // re-insert: Map order doubles as recency for eviction
    store.set(key, entry);
    entry.inflight = Promise.resolve()
      .then(() => fetchPoint(snap(lat), snap(lng)))
      .then((data) =>
        Object.assign(entry, { data, fetchedAt: Date.now(), error: null, failures: 0, nextTryAt: Date.now() + ttlMs }),
      )
      .catch((err) => {
        const failures = entry.failures + 1;
        Object.assign(entry, {
          error: err.message || String(err),
          failures,
          nextTryAt: Date.now() + Math.min(failureRetryMs * 2 ** (failures - 1), config.maxRetryMs),
        });
        console.warn(`[${name}] ${key} failed (${entry.error})`);
      })
      .finally(() => {
        entry.inflight = null;
      });
    if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value);
    return entry.inflight;
  }

  const cache = {
    /** Cache-only read. `data` stays the last good value while a refresh runs. */
    read(lat, lng) {
      if (config.useMock) return { data: null, fetchedAt: null, error: 'mock mode: no network', pending: false };
      const key = keyOf(lat, lng);
      let entry = store.get(key);
      if (!entry || (!entry.inflight && Date.now() >= entry.nextTryAt)) {
        if (takeBudget()) {
          start(key, lat, lng);
          entry = store.get(key);
        } else if (!entry) {
          return {
            data: null,
            fetchedAt: null,
            error: 'busy: too many new places requested, try again in a minute',
            pending: true,
          };
        }
      }
      return {
        data: entry.data,
        fetchedAt: entry.fetchedAt ? new Date(entry.fetchedAt).toISOString() : null,
        error: entry.error,
        pending: Boolean(entry.inflight) && !entry.data,
      };
    },
    /** Warm one point (e.g. the default location at startup). Never rejects. */
    prefetch: (lat, lng) => start(keyOf(lat, lng), lat, lng),
    /** Wait for whatever fetch a read of this point starts or finds running. Never rejects. */
    settle(lat, lng) {
      cache.read(lat, lng);
      return store.get(keyOf(lat, lng))?.inflight;
    },
  };
  return cache;
}

module.exports = { createPointCache };
