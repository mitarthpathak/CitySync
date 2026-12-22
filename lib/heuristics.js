'use strict';

// Project heuristics, not official thresholds. Tune only here.
module.exports = Object.freeze({
  // score = rainNextWeight * (next-hours rain / rainNextHoursMm) + rain48Weight * (last
  // 48h rain / rain48HoursMm) + probabilityWeight * (avg precipitation_probability% / 100),
  // each term capped at its own weight. Weights sum to 100 (percentage points).
  waterlogging: {
    nextHours: 3, rainNextHoursMm: 4, rain48HoursMm: 12,
    rainNextWeight: 40, rain48Weight: 35, probabilityWeight: 25,
    highScore: 70, mediumScore: 35,
  },
  aqi: { lowConfidenceGap: 35, unhealthy: 150, sensitive: 100 },
  // North bound extended past the city to 27.22 so it also covers Achrol / Amity
  // University (27.13-27.18), the second local point.
  jaipurBounds: { south: 26.72, west: 75.65, north: 27.22, east: 76.02 },

  // Area pulse (lib/pulse.js): each factor contributes a strength in 0..1, scaled by how much its
  // evidence can be trusted. Factors combine as 1 - prod(1 - strength): one serious problem is
  // enough to raise the score, several small ones add up, and it can never pass 100.
  pulse: {
    levels: { active: 25, alert: 60 }, // below active = Calm
    trust: { REAL_LIVE: 1, ESTIMATED: 0.8, REAL_STATIC: 0.6, MEDIA_REPORTED: 0.5, SIMULATED: 0 },
    // event severity 1..5 -> strength
    alert: { 3: 0.3, 4: 0.5, 5: 0.75 },
    regionalAlert: { 3: 0.1, 4: 0.18, 5: 0.3 }, // issued nearby, not known to cover this point
    signal: { 3: 0.2, 4: 0.4, 5: 0.6 },
    news: { 1: 0, 2: 0.08, 3: 0.15 },
    aqi: [[300, 0.75], [200, 0.6], [150, 0.42], [100, 0.2]], // first "above" that matches
    feelsHot: [[46, 0.65], [40, 0.45], [36, 0.22]],
    feelsCold: [[-15, 0.55], [-5, 0.35], [3, 0.18]],
    gustKmh: [[90, 0.6], [62, 0.4], [45, 0.18]],
    rainMmPerHour: [[7.6, 0.45], [2.5, 0.28], [0.5, 0.12]],
    thunder: 0.42,
  },
  insights: {
    calmWindKmh: 8, // below this, pollution near the ground disperses poorly
    baselineGapC: 4,
    regionalAlertKm: 250,
  },
  hotspots: { radiusKm: 150, minSeverity: 3, minFamilies: 2, max: 8 },
});
