'use strict';

const PRIVATE_ADDRESS =
  /^(::ffff:)?(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)|^(::1$|f[cd])/i;

/**
 * Who a request counts against. Behind a hosting platform the socket belongs to the platform's own
 * proxy, so without TRUST_PROXY every visitor would share one allowance and a few of them would
 * lock out the rest. Cloudflare (in front of Render and many others) names the visitor in a header.
 * It is only believed when the request really came through a proxy: a private address.
 */
function clientOf(req) {
  const named = req.headers?.['cf-connecting-ip'];
  return named && PRIVATE_ADDRESS.test(req.ip) ? String(named) : req.ip;
}

/**
 * Small in-memory token bucket per client address: `perMinute` requests on average, bursts up
 * to the same number. Enough to stop one runaway tab or script; not a DDoS shield.
 */
function rateLimit(perMinute) {
  if (!perMinute) return (req, res, next) => next();
  const buckets = new Map(); // ip -> { tokens, at }
  const perMs = perMinute / 60000;

  const sweep = setInterval(() => {
    const cutoff = Date.now() - 2 * 60000;
    for (const [ip, b] of buckets) if (b.at < cutoff) buckets.delete(ip);
  }, 60000);
  sweep.unref();

  return (req, res, next) => {
    const now = Date.now();
    const client = clientOf(req);
    const bucket = buckets.get(client) ?? { tokens: perMinute, at: now };
    bucket.tokens = Math.min(perMinute, bucket.tokens + (now - bucket.at) * perMs);
    bucket.at = now;
    buckets.set(client, bucket);
    if (bucket.tokens < 1) {
      res.set('Retry-After', String(Math.ceil((1 - bucket.tokens) / perMs / 1000)));
      return res.status(429).json({ error: 'too many requests, slow down' });
    }
    bucket.tokens -= 1;
    next();
  };
}

module.exports = { rateLimit, clientOf };
