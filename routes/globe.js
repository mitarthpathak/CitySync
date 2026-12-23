'use strict';

// GET /api/globe - compound hotspots: places where independent kinds of serious signal coincide,
// in the shared envelope (docs/CONTRACT.md). Recomputed only when the underlying data changed.

const express = require('express');
const { TAGS, envelope } = require('../lib/envelope');
const { getSnapshot } = require('../lib/normalize');
const { findHotspots } = require('../lib/hotspots');
const { hotspots: H } = require('../lib/heuristics');
const { writeCache, readCache } = require('../lib/cache');

const router = express.Router();

router.get('/', async (req, res) => {
  const { events, version } = await getSnapshot();
  let hit = readCache('globe');
  if (hit?.version !== version) {
    hit = {
      version,
      body: envelope({
        data: {
          hotspots: findHotspots(events),
          method: `Severity ${H.minSeverity}+ signals from at least ${H.minFamilies} independent kinds of source within ${H.radiusKm} km. Co-occurrence, not a confirmed common cause.`,
        },
        source: 'CitySync fusion',
        tag: TAGS.ESTIMATED,
        confidence: 0.7,
      }),
    };
    writeCache('globe', hit);
  }
  res.json(hit.body);
});

module.exports = router;
