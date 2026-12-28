'use strict';

const { createHash } = require('crypto');
const { EventEmitter } = require('events');
const config = require('./config');
const { loadMockEvents } = require('./mock');
const { withDefaults, LAYERS } = require('./event');
const { AMER, LOCAL_RADIUS_KM, isWithinKm } = require('./geo');
const { SOURCES } = require('./sources');

// ---------------------------------------------------------------------------------------
// Background scheduler + per-source cache.
//
// Each source refreshes on its own interval (config.ttl) and writes into `state`.
// HTTP handlers only READ `state`: no request ever triggers an upstream call. Sources are fully
// independent: a failing / slow / hanging source never blocks or sinks the others, and a gap is
// shown as a gap: nothing is ever filled in with made-up data.
//
// Status per source (reported by /health):
//   waiting   no answer yet since the server started
//   live      last refresh succeeded (or failed a short while after a success: `stale: true`)
//   down      it keeps failing; retried with growing pauses
//   disabled  switched off / planned stub; never run
//   mock      mock mode only: serving its slice of events.json (isSimulated, tag SIMULATED)
// ---------------------------------------------------------------------------------------

const state = new Map(); // key -> { status, events, print, lastSuccess, lastAttempt, lastError, stale, refreshing, nextRefreshAt, failures, retryAt }
const timers = new Map();
let started = false;
// Bumped whenever a source's data changes; `updates` tells listeners (the /api/stream push
// channel) which one. Derived results are cached against `version`.
const updates = new EventEmitter();
updates.setMaxListeners(0);
let version = 0;
function changed(key) {
  version += 1;
  updates.emit('update', { version, source: key, at: new Date().toISOString() });
}
const getVersion = () => version;

const isEnabled = (source) => source.enabled !== false;

for (const source of SOURCES) {
  state.set(source.key, {
    status: isEnabled(source) ? 'waiting' : 'disabled',
    events: [],
    print: '',
    lastSuccess: null,
    lastAttempt: null,
    lastError: isEnabled(source) ? null : (source.reason ?? 'disabled'),
    stale: false,
    refreshing: false,
    nextRefreshAt: null,
    failures: 0,
    retryAt: null,
  });
}

const printOf = (events) => createHash('sha1').update(JSON.stringify(events)).digest('base64');

/** Run one source's adapter and update its state. Never rejects. */
async function refresh(source) {
  const s = state.get(source.key);
  if (s.refreshing) return;
  s.refreshing = true;
  s.lastAttempt = new Date().toISOString();
  const before = { status: s.status, print: s.print };
  try {
    const events = await source.run();
    if (!Array.isArray(events)) throw new Error('adapter returned a non-array');
    const normalized = events.map(withDefaults);
    Object.assign(s, {
      status: 'live',
      events: normalized,
      print: printOf(normalized),
      stale: false,
      lastSuccess: new Date().toISOString(),
      lastError: null,
      failures: 0,
      retryAt: null,
    });
  } catch (err) {
    s.lastError = err.message || String(err);
    s.failures += 1;
    s.retryAt = err.retryAt ?? null;
    const age = s.lastSuccess ? Date.now() - Date.parse(s.lastSuccess) : Infinity;
    // Daily sources get a grace period proportional to their interval, not a flat hour.
    const grace = source.graceMs ?? Math.max(config.staleGraceMs, 2 * (source.ttlMs ?? 0));
    if (s.status === 'live' && age < grace) {
      s.stale = true; // keep serving the last good data for a while, flagged
      console.warn(`[${source.key}] refresh failed (${s.lastError}) - keeping last good data`);
    } else {
      Object.assign(s, { status: 'down', events: [], print: '', stale: false });
      console.warn(`[${source.key}] refresh failed (${s.lastError}) - no data`);
    }
  } finally {
    s.refreshing = false;
  }
  // Every client re-reads its data on an announcement, so only announce news.
  if (s.status !== before.status || s.print !== before.print) changed(source.key);
}

/** Delay before the next attempt: the normal interval, or an exponential back-off after failures. */
function nextDelay(source, failures) {
  if (!failures) return source.ttlMs;
  const base = Math.min(source.ttlMs, source.retryMs ?? config.retryAfterFailureMs);
  return Math.min(base * 2 ** (failures - 1), Math.max(source.ttlMs, config.maxRetryMs));
}

function schedule(source) {
  const s = state.get(source.key);
  // An upstream that said when to come back is asked then (spread over a few seconds, because
  // several sources can share one).
  const delay = s.retryAt
    ? Math.max(s.retryAt - Date.now(), 0) + 1000 + Math.random() * 10000
    : nextDelay(source, s.failures);
  s.nextRefreshAt = new Date(Date.now() + delay).toISOString();
  const timer = setTimeout(async () => {
    await refresh(source);
    if (started) schedule(source);
  }, delay);
  timer.unref?.(); // never keep the process alive just for a refresh
  timers.set(source.key, timer);
}

let lastSummary = '';
function logSummary() {
  const summary = SOURCES.filter(isEnabled)
    .map((src) => `${src.key}=${state.get(src.key).status}`)
    .join(' ');
  if (summary !== lastSummary) {
    console.log(`[feeds] ${summary}`);
    lastSummary = summary;
  }
}

/** Mock mode: every source shows its slice of events.json; only bundled sources really run. */
async function startMock(sources) {
  const mock = await loadMockEvents();
  for (const src of sources.filter((x) => !x.bundled)) {
    const events = mock.filter((e) => src.types?.includes(e.type));
    Object.assign(state.get(src.key), {
      status: events.length ? 'mock' : 'down',
      events,
      lastError: 'mock mode: no network calls',
    });
  }
  changed('mock');
  await Promise.all(sources.filter((src) => src.bundled).map(refresh));
}

/** Start background refreshing. Resolves when the first round is done (for logging). */
async function startScheduler() {
  if (started) return;
  started = true;
  const sources = SOURCES.filter(isEnabled);
  if (config.useMock) {
    await startMock(sources);
    logSummary();
    return;
  }
  // allSettled: refresh() already never rejects, this is belt and braces.
  await Promise.allSettled(
    sources.map(async (src) => {
      await refresh(src);
      if (started) schedule(src);
      logSummary();
    }),
  );
}

function stopScheduler() {
  started = false;
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
}

/** A source's events, or none while the better source it stands in for has some. */
function eventsOf(source) {
  const better = source.standInFor && state.get(source.standInFor);
  return better?.status === 'live' && better.events.length ? [] : state.get(source.key).events;
}

let snapshot = null;

/** Every source's cached events in one list (deduped by id, newest first): { events, version }. */
function collect() {
  // Many clients poll several endpoints built on the same list; rebuild it only when it changed.
  if (snapshot?.version === version) return snapshot;
  const byId = new Map();
  for (const event of SOURCES.flatMap(eventsOf)) if (!byId.has(event.id)) byId.set(event.id, event);
  const events = [...byId.values()].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  logSummary();
  snapshot = { events, version };
  return snapshot;
}

/**
 * @param {'global'|'local'} scope
 * @param {{lat:number,lng:number}|null} center  local scope's center; defaults to Amer
 * @param {number} radiusKm  local scope's radius
 */
function applyScope(events, scope, center = null, radiusKm = LOCAL_RADIUS_KM) {
  return scope === 'local' ? events.filter((e) => isWithinKm(e, center ?? AMER, radiusKm)) : events;
}

/** @param {string[]|null} layers  keep only these layers; null = all */
function applyLayers(events, layers) {
  if (!layers) return events;
  const wanted = new Set(layers);
  return events.filter((e) => wanted.has(e.layer));
}

async function getEvents(scope = 'global', layers = null, center = null, radiusKm = LOCAL_RADIUS_KM) {
  return applyLayers(applyScope(collect().events, scope, center, radiusKm), layers);
}

async function getSnapshot() {
  return collect();
}

/** Detailed per-source report for /health. */
async function getSourceReport() {
  const { events } = collect();
  const feeds = {};
  const sources = {};
  for (const src of SOURCES) {
    const s = state.get(src.key);
    feeds[src.key] = s.status;
    sources[src.key] = {
      label: src.label,
      layer: src.layer,
      status: s.status,
      simulated: Boolean(src.simulated),
      estimated: Boolean(src.estimated),
      static: Boolean(src.isStatic),
      stale: s.stale,
      count: eventsOf(src).length,
      lastSuccess: s.lastSuccess,
      lastAttempt: s.lastAttempt,
      lastError: s.lastError,
      refreshMs: src.ttlMs ?? null,
      nextRefreshAt: s.nextRefreshAt,
      ...(src.planned ? { planned: true } : {}),
      ...(src.stats?.() ? { detail: src.stats() } : {}),
    };
  }

  const layers = Object.fromEntries(LAYERS.map((l) => [l, 0]));
  for (const e of events) layers[e.layer] = (layers[e.layer] ?? 0) + 1;

  const measured = SOURCES.filter((src) => isEnabled(src) && !src.simulated && !src.estimated && !src.isStatic);
  const count = (status) => measured.filter((src) => state.get(src.key).status === status).length;
  return { events, feeds, sources, layers, liveSources: count('live'), waitingSources: count('waiting') };
}

/**
 * GET /api/sources shape: one row per source (live AND planned/disabled), judge-readable.
 * `keyConfigured` is a boolean ONLY - never the key value itself.
 */
async function getSourcesApiReport() {
  return SOURCES.map((src) => {
    const s = state.get(src.key);
    return {
      name: src.label,
      category: src.category ?? 'Other',
      status: s.status,
      stale: s.stale,
      static: Boolean(src.isStatic),
      estimated: Boolean(src.estimated),
      simulated: Boolean(src.simulated),
      lastError: s.status === 'live' && !s.stale ? null : s.lastError,
      refreshMs: src.ttlMs ?? null,
      requiresKey: Boolean(src.requiresKey),
      keyConfigured: src.requiresKey ? Boolean(src.keyConfigured) : true,
      lastFetch: s.lastSuccess ?? s.lastAttempt ?? null,
      eventCount: eventsOf(src).length,
      attribution: src.attribution ?? null,
      docsUrl: src.docsUrl ?? null,
      ...(s.status === 'disabled' && src.reason ? { reason: src.reason } : {}), // why it is off
    };
  });
}

module.exports = {
  updates,
  getVersion,
  nextDelay,
  getEvents,
  getSnapshot,
  getSourceReport,
  getSourcesApiReport,
  applyScope,
  applyLayers,
  startScheduler,
  stopScheduler,
  refresh,
};
