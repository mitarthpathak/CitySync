'use strict';

// GET /api/stream - Server-Sent Events. Tells clients THAT something changed and which source;
// they then re-read the endpoints they use. Cheap to fan out, and a client that misses a
// message loses nothing: every message carries the current version, and the client also polls slowly.
//
//   event: hello    data: { boot, version, heartbeatMs }
//   event: update   data: { boot, version, sources: ["usgs"], at }
//   event: ping     data: { boot, version }        every heartbeatMs
//
// `boot` changes when the server restarts. The ping is a real event, not an SSE comment, because a
// browser hides comments from the page: this way a client can tell a quiet stream from a dead one.

const { updates, getVersion } = require('../lib/normalize');

const MAX_CLIENTS = 500;
const DEBOUNCE_MS = 1000; // at startup many sources land within the same second
const HEARTBEAT_MS = 20000; // under the usual 30-60 s proxy idle timeouts
const BOOT = Date.now().toString(36);

const clients = new Set();
let pending = null;
let timer = null;

const message = (event, data) =>
  `event: ${event}\ndata: ${JSON.stringify({ boot: BOOT, version: getVersion(), ...data })}\n\n`;

function broadcast(text) {
  for (const res of clients) res.write(text);
}

updates.on('update', ({ version, source, at }) => {
  pending = { version, at, sources: [...new Set([...(pending?.sources ?? []), source])] };
  timer ??= setTimeout(() => {
    broadcast(message('update', pending));
    pending = null;
    timer = null;
  }, DEBOUNCE_MS);
  timer.unref();
});
setInterval(() => broadcast(message('ping')), HEARTBEAT_MS).unref();

function stream(req, res) {
  if (clients.size >= MAX_CLIENTS) return res.status(503).json({ error: 'too many live connections, poll instead' });
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform', // no-transform: the compressor would buffer it
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write(`retry: 5000\n${message('hello', { heartbeatMs: HEARTBEAT_MS })}`);
  clients.add(res);
  req.on('close', () => clients.delete(res));
}

/** End every open stream, so a graceful shutdown isn't held up by them. */
function closeStreams() {
  for (const res of clients) res.end();
  clients.clear();
}

module.exports = { stream, closeStreams };
