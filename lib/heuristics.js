'use strict';

// Project heuristics, not official thresholds. Tune only here.
module.exports = Object.freeze({
  // Waterlogging: water on the ground plus water on its way, in mm, against what drains can take.
  // Storm drains in Indian cities were typically built for 12-20 mm of rain an hour (NDMA guidelines
  // on urban flooding, 2010), so 20 mm scores 100. Fallen rain counts half after halfLifeHours: it
  // drains and dries.
  waterlogging: {
    nextHours: 3,
    memoryHours: 48,
    halfLifeHours: 8,
    fullMm: 20,
    highScore: 70,
    mediumScore: 35,
    lowScore: 10,
  },

  // Traffic estimate (adapters/trafficEstimate.js).
  traffic: {
    // Extra travel time (%) in each hour of a working day, midnight first. The two rush-hour peaks and
    // a daytime average near 60 are the published 2025 figures for Jaipur (TomTom Traffic Index: 74%
    // in the morning, 95% in the evening, 59% on average). The shape between them is ours.
    extraTimePct: [12, 8, 6, 5, 6, 10, 20, 38, 58, 74, 72, 66, 62, 60, 58, 60, 68, 84, 95, 92, 76, 54, 34, 20],
    // Days off, by who uses the road (ours): offices and schools are closed, the fort is not.
    dayFactor: {
      commuter: { work: 1, saturday: 0.85, off: 0.6 },
      market: { work: 1, saturday: 1, off: 0.7 },
      visitor: { work: 1, saturday: 1.05, off: 1.05 },
    },
    // Speed lost to weather. Wet city roads: 10-25%, low visibility: 10-12% (US Federal Highway
    // Administration). Heavier rain, or a road with a known waterlogging spot, takes the higher end.
    rainSlowdownPct: { light: 10, moderate: 17, heavy: 25 },
    fogSlowdownPct: 11,
    spreadPct: 8, // shown as a range: +/- this many points
  },

  // Visitor estimate (adapters/visitors.js), as a share of the busiest hour of the season.
  visitors: {
    // January first. Anchors: Amber Fort had about 3,500 visitors a day in April-June 2025 against
    // 8,000-11,000 on peak days (press reports of official counts), and winter is the high season.
    // The months in between are ours.
    monthFactor: [0.9, 0.9, 0.75, 0.45, 0.35, 0.35, 0.45, 0.55, 0.5, 0.75, 0.9, 1],
    dayFactor: { work: 0.7, saturday: 0.9, off: 1 },
    yearEnd: { from: '12-24', to: '01-02' }, // every day counts as a day off
    // How a visiting session fills and empties: [share of the session gone, share of its peak].
    sessionShape: [
      [0, 0.3],
      [0.25, 0.85],
      [0.45, 1],
      [0.7, 0.85],
      [1, 0.25],
    ],
    weatherFactor: { rain: 0.6, drizzle: 0.85, fog: 0.85, heat: 0.6 },
    heatC: 40,
    spreadPct: 15,
    veryBusyPct: 70,
    busyPct: 45,
    moderatePct: 20,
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
    aqi: [
      [300, 0.75],
      [200, 0.6],
      [150, 0.42],
      [100, 0.2],
    ], // first "above" that matches
    feelsHot: [
      [46, 0.65],
      [40, 0.45],
      [36, 0.22],
    ],
    feelsCold: [
      [-15, 0.55],
      [-5, 0.35],
      [3, 0.18],
    ],
    gustKmh: [
      [90, 0.6],
      [62, 0.4],
      [45, 0.18],
    ],
    rainMmPerHour: [
      [7.6, 0.45],
      [2.5, 0.28],
      [0.5, 0.12],
    ],
    thunder: 0.42,
  },
  insights: {
    calmWindKmh: 8, // below this, pollution near the ground disperses poorly
    baselineGapC: 4,
    regionalAlertKm: 250,
  },
  hotspots: { radiusKm: 150, minSeverity: 3, minFamilies: 2, max: 8 },
});
