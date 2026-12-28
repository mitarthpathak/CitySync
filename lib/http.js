'use strict';

const { fetchTimeoutMs } = require('./config');

// Some upstreams (SACHET's WAF, GDELT) reject requests without a browser-ish User-Agent.
const USER_AGENT = 'Mozilla/5.0 (compatible; CitySync/1.0; civic data dashboard)';
const HOUR_MS = 3600 * 1000;

/** A non-200 answer. `retryAt` (epoch ms) is set when the host said how long to stay away. */
class HttpError extends Error {
  constructor(status, message, retryAt = null) {
    super(message);
    this.status = status;
    this.retryAt = retryAt;
  }
}

// A host that answered "too many requests, come back later" is left alone until then: calls to it
// fail at once, without touching the network. That never prolongs a block, and a caller with a
// second source moves on to it immediately.
const coolDowns = new Map(); // host -> epoch ms

/** How long an HTTP 429 asks us to wait, in ms (0 when it doesn't say). */
function waitAfter429(retryAfter, body, nowMs = Date.now()) {
  let wait = 0;
  if (retryAfter)
    wait = Number.isFinite(Number(retryAfter)) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - nowMs;
  // Open-Meteo says it in words. Its quotas restart on the full minute, hour and UTC day.
  else if (/daily/i.test(body)) wait = 24 * HOUR_MS - (nowMs % (24 * HOUR_MS));
  else if (/hourly/i.test(body)) wait = HOUR_MS - (nowMs % HOUR_MS);
  else if (/minutely/i.test(body)) wait = 60 * 1000;
  // Quotas count per address, and a hosting provider's addresses are shared and change: look again
  // at least once an hour.
  return Math.min(Math.max(wait || 0, 0), HOUR_MS);
}

/**
 * GET a URL and return the body as text ('' for 204). Every failure mode (network error, timeout,
 * non-200) becomes a thrown Error with a short readable message; callers never see raw
 * fetch internals. For a non-200, a short snippet of the body is kept in the message
 * because several upstreams explain themselves there (e.g. Open-Meteo's
 * "Daily API request limit exceeded").
 */
async function fetchText(url, { timeoutMs = fetchTimeoutMs, accept = '*/*', userAgent = USER_AGENT } = {}) {
  const { host } = new URL(url);
  const until = coolDowns.get(host) ?? 0;
  if (until > Date.now()) {
    throw new HttpError(
      429,
      `request limit reached, next try at ${new Date(until).toISOString().slice(11, 16)} UTC`,
      until,
    );
  }
  let res;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: accept, 'User-Agent': userAgent },
    });
    const body = await res.text();
    if (res.status === 204) return '';
    if (res.status !== 200) {
      const wait = res.status === 429 ? waitAfter429(res.headers.get('retry-after'), body) : 0;
      if (wait) coolDowns.set(host, Date.now() + wait);
      const reason = body.replace(/\s+/g, ' ').trim().slice(0, 140);
      throw new HttpError(
        res.status,
        `HTTP ${res.status} ${res.statusText}${reason ? ` - ${reason}` : ''}`.trim(),
        wait ? Date.now() + wait : null,
      );
    }
    return body;
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      throw new Error(`timed out after ${timeoutMs}ms`);
    }
    if (err instanceof TypeError) {
      // undici wraps DNS / connection errors as TypeError("fetch failed") with a cause.
      throw new Error(`network error: ${err.cause?.code || err.cause?.message || err.message}`);
    }
    throw err;
  }
}

/** GET a URL and parse JSON. Same error contract as fetchText. */
async function fetchJson(url, options = {}) {
  const body = await fetchText(url, { ...options, accept: 'application/json' });
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`response body was not valid JSON: ${body.replace(/\s+/g, ' ').trim().slice(0, 100)}`);
  }
}

/**
 * The usual source, or its backup when that fails. When both fail it says why, but passes on no
 * "come back in an hour": the backup may answer again in a minute, and a host in its cool-down
 * isn't called anyway.
 */
async function withBackup(usual, backup) {
  try {
    return await usual();
  } catch (err) {
    return backup().catch((backupErr) => {
      throw new Error(`${err.message}; backup: ${backupErr.message}`);
    });
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Map over `items` with at most `limit` calls in flight. Never rejects: failures become null. */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length).fill(null);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next;
      next += 1;
      try {
        results[i] = await fn(items[i], i);
      } catch {
        results[i] = null;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

module.exports = { fetchJson, fetchText, waitAfter429, withBackup, sleep, mapLimit };
