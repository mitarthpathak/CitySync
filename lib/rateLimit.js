'use strict';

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
    const bucket = buckets.get(req.ip) ?? { tokens: perMinute, at: now };
    bucket.tokens = Math.min(perMinute, bucket.tokens + (now - bucket.at) * perMs);
    bucket.at = now;
    buckets.set(req.ip, bucket);
    if (bucket.tokens < 1) {
      res.set('Retry-After', String(Math.ceil((1 - bucket.tokens) / perMs / 1000)));
      return res.status(429).json({ error: 'too many requests, slow down' });
    }
    bucket.tokens -= 1;
    next();
  };
}

module.exports = { rateLimit };
