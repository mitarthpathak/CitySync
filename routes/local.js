'use strict';

// GET /api/local?lat=..&lng=..&radius=..&admin=..   (defaults to Amer, 15 km)
// One point's pulse, possible links, brief, conditions and applicable official alerts, in the
// shared envelope (docs/CONTRACT.md). Reads caches only: a place nobody has looked at yet
// starts a background fetch and answers with data.pending = true (poll again shortly).
// `admin` is the point's state / province name when the client knows it; it decides which
// state-wide alerts apply.

const express = require('express');
const { TAGS, envelope } = require('../lib/envelope');
const { buildArea } = require('../lib/area');
const { parseCenter, parseRadius, parseAdmin } = require('../lib/params');

const router = express.Router();

router.get('/', async (req, res) => {
  const data = await buildArea({
    center: parseCenter(req.query),
    radiusKm: parseRadius(req.query),
    admin: parseAdmin(req.query),
  });
  const { weather, air } = data.conditions;
  const have = [weather.current, air.current].filter(Boolean).length;
  res.json(
    envelope({
      data,
      source: 'CitySync fusion (weather, air quality, official alerts, local feeds)',
      tag: TAGS.ESTIMATED, // derived: a heuristic over real inputs, never itself a measurement
      stale: Boolean((weather.current && weather.error) || (air.current && air.error)),
      confidence: data.pending ? 0.2 : [0.3, 0.6, 0.9][have],
    }),
  );
});

module.exports = router;
