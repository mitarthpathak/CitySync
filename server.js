'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const express = require('express');
const cors = require('cors');
const compression = require('compression');
const config = require('./lib/config');
const { getEvents, getSourceReport, getSourcesApiReport, startScheduler, stopScheduler } = require('./lib/normalize');
const { loadMockEvents, MOCK_PATH } = require('./lib/mock');
const { AMER, LOCAL_RADIUS_KM } = require('./lib/geo');
const { wards, getWard } = require('./lib/wards');
const { buildArea } = require('./lib/area');
const { rateLimit } = require('./lib/rateLimit');
const { readJson } = require('./lib/runtimeCache');
const {
  parseCenter,
  parseRadius,
  parseScope,
  parseLayers,
  parseMinSeverity,
  parseLimit,
  parseAdmin,
} = require('./lib/params');
const { prefetchPoint } = require('./adapters/pointConditions');
const { stream, closeStreams } = require('./routes/stream');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  next();
});
app.use(
  cors({ exposedHeaders: ['Retry-After'], ...(config.corsOrigins.length ? { origin: config.corsOrigins } : {}) }),
); // default: any origin (public read-only data)
app.use(compression());
app.get('/api/stream', stream); // before the rate limit: one long connection, and refusing it only makes a client poll more
app.use(['/events', '/events.geojson', '/health', '/api'], rateLimit(config.rateLimitPerMinute), (req, res, next) => {
  res.set('Cache-Control', 'no-cache'); // always revalidate; an unchanged answer is a bodyless 304
  next();
});

async function queryEvents(query) {
  const scope = parseScope(query);
  const center = scope === 'local' ? parseCenter(query) : null;
  const events = await getEvents(scope, parseLayers(query), center, parseRadius(query));
  const minSeverity = parseMinSeverity(query);
  const limit = parseLimit(query);
  const kept = minSeverity > 1 ? events.filter((e) => e.severity >= minSeverity) : events;
  return Number.isFinite(limit) ? kept.slice(0, limit) : kept;
}

// GET /events?scope=global|local  (default global)
//            &layers=news,alerts,weather   (optional; default all layers)
//            &lat=..&lng=..&radius=..      (local scope; defaults to Amer, 15 km)
//            &minSeverity=1..5&limit=..    (optional)
// Always answered from the in-memory cache; never triggers an upstream call.
app.get('/events', async (req, res) => {
  res.json(await queryEvents(req.query));
});

// Same query, as GeoJSON: drops straight into QGIS, kepler.gl, Leaflet, geojson.io...
app.get('/events.geojson', async (req, res) => {
  const events = await queryEvents(req.query);
  res.type('application/geo+json').send(
    JSON.stringify({
      type: 'FeatureCollection',
      features: events.map(({ lat, lng, id, ...properties }) => ({
        type: 'Feature',
        id,
        geometry: { type: 'Point', coordinates: [lng, lat] },
        properties,
      })),
    }),
  );
});

// GET /health
//   feeds   { key: status }  (legacy shape, kept)
//   sources { key: { label, layer, status: waiting|live|down|disabled|mock, stale, count, lastSuccess, lastError, ... } }
//   layers  { layer: eventCount }
//   liveSources     number of real, non-static sources currently live (estimates don't count)
//   waitingSources  number of those still without a first answer since the server started
app.get('/health', async (req, res) => {
  const { events, feeds, sources, layers, liveSources, waitingSources } = await getSourceReport();
  res.json({
    status: 'ok',
    mode: config.useMock ? 'mock' : 'live',
    uptimeSec: Math.round(process.uptime()),
    feeds,
    count: events.length,
    liveSources,
    waitingSources,
    layers,
    sources,
  });
});

app.get('/api/wards', (req, res) => {
  res.set('Cache-Control', 'public, max-age=86400').json(wards);
});
app.get('/api/wards/:id', (req, res) => {
  const ward = getWard(req.params.id);
  return ward ? res.json(ward) : res.status(404).json({ error: 'ward not found' });
});

// GET /api/brief?lat=..&lng=..  (defaults to Amer)
// One-line "now + next hours + what to do" summary for a point, plus the structured items.
// The Local view reads the richer /api/local; this one is kept for simple clients.
app.get('/api/brief', async (req, res) => {
  const { brief } = await buildArea({
    center: parseCenter(req.query),
    radiusKm: parseRadius(req.query),
    admin: parseAdmin(req.query),
  });
  res.json(brief);
});

// GET /api/sources - one row per source (live and planned/disabled), for the frontend's
// "Data Sources" panel. keyConfigured is a boolean only; no key value is ever included.
app.get('/api/sources', async (req, res) => {
  res.json(await getSourcesApiReport());
});

app.use('/api/local', require('./routes/local'));
app.use('/api/globe', require('./routes/globe'));

// One-process deployment: when the frontend has been built, serve it from the same origin.
const DIST = path.join(__dirname, 'frontend', 'dist');
if (fs.existsSync(path.join(DIST, 'index.html'))) {
  app.use('/assets', express.static(path.join(DIST, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(DIST));
  // Client-side routes only: an unknown API path must stay a JSON 404.
  app.get(['/app', '/app/{*rest}', '/contract-demo'], (req, res) => res.sendFile(path.join(DIST, 'index.html')));
}

app.use((req, res) => res.status(404).json({ error: 'not found' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error('[server] request failed:', err);
  res.status(status).json({ error: status === 500 ? 'internal error' : err.message });
});

const EXPOSURE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Rebuild the OSM facility snapshot in a child process, only when it is over a week old. */
function refreshExposureIfOld() {
  try {
    if (Date.now() - Date.parse(readJson('jaipur-exposure.json').updatedAt) < EXPOSURE_MAX_AGE_MS) return;
  } catch {
    /* missing or broken: rebuild */
  }
  spawn(process.execPath, ['scripts/fetch-exposure.js', '--runtime'], {
    cwd: __dirname,
    stdio: 'ignore',
    windowsHide: true,
  }).unref();
}

if (require.main === module) {
  // Safety net: a stray rejected promise must not take the server down.
  process.on('unhandledRejection', (reason) => {
    console.error('[server] unhandled rejection:', reason);
  });

  const server = app.listen(config.port, (listenError) => {
    if (listenError) return; // Express 5 also reports it here; handled by the 'error' listener below
    console.log(`CitySync API listening on http://localhost:${config.port}`);
    console.log(
      config.useMock
        ? '[mode] USE_MOCK=true - events.json + bundled datasets, no network calls'
        : `[mode] live feeds (USGS, Open-Meteo + world city grid, GDELT, NDMA SACHET, WMO SWIC, GDACS); local scope = ${LOCAL_RADIUS_KM} km around ${AMER.lat}, ${AMER.lng}`,
    );
    if (config.useMock) {
      loadMockEvents().then((mock) => console.log(`[mock] ${MOCK_PATH} - ${mock.length} valid event(s)`));
    } else {
      refreshExposureIfOld();
      prefetchPoint(AMER.lat, AMER.lng);
    }
    // Background refresh: every source on its own timer; endpoints only read the cache.
    startScheduler().catch((err) => console.error('[server] scheduler failed to start:', err));
  });
  // Keep idle connections open longer than the proxy in front does (Render: up to 75 s). With Node's
  // own 5 s, the proxy now and then reuses a connection we have just closed, and a visitor gets a 502.
  server.keepAliveTimeout = 120 * 1000;
  server.headersTimeout = 125 * 1000;
  server.on('error', (err) => {
    console.error(
      err.code === 'EADDRINUSE'
        ? `Port ${config.port} is already in use. Set a different PORT in .env or the environment.`
        : `Server error: ${err.message}`,
    );
    process.exit(1);
  });

  const shutdown = () => {
    stopScheduler();
    closeStreams();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = app;
