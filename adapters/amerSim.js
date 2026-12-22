'use strict';

const { makeEvent } = require('../lib/event');
const { AMER, scatterAround } = require('../lib/geo');
const { IST_OFFSET_MS, istClock } = require('../lib/time');

// No free hyperlocal traffic / crowd / civic API exists, so this feed is generated.
// Every event is honestly tagged as simulated.
//
// The output is a pure function of the current time slot (seeded PRNG): two requests in the
// same slot see the same events with the same ids, so markers don't jump on every poll and
// /events, /health and /api/local always agree with each other. Levels follow a plausible
// India-time daily curve (rush hours, fort opening hours) instead of plain noise.
const SOURCE = 'Simulated (Amer)';
const SLOT_MS = 15 * 60 * 1000; // traffic / crowd
const CIVIC_SLOT_MS = 3 * 60 * 60 * 1000; // complaints stay open for a while
const DAY_MS = 24 * 60 * 60 * 1000;

const ZONES = ['Kheri Gate', 'Maota Lake side', 'Jaigarh Fort Road', 'Amer Bus Stand', 'Kunda Village', 'Chand Pol'];

const CIVIC_CATEGORIES = {
  power: (zone) => `Power outage reported in ${zone}`,
  water: (zone) => `Water supply complaint in ${zone}`,
  road: (zone) => `Road damage reported in ${zone}`,
};

/** mulberry32: tiny deterministic PRNG returning [0, 1). */
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Next 7:00 PM India time (UTC+5:30, no DST) as an ISO string. */
function nextSevenPmIst(now) {
  const clock = new Date(now.getTime() + IST_OFFSET_MS);
  clock.setUTCHours(19, 0, 0, 0);
  let startMs = clock.getTime() - IST_OFFSET_MS;
  if (startMs <= now.getTime()) startMs += DAY_MS;
  return new Date(startMs).toISOString();
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, Math.round(n)));

/** Typical congestion / crowding (%) for an India-time hour; the slot adds +/-10 of jitter. */
function typicalLevels({ hour, day }) {
  const weekend = day === 0 || day === 6;
  const rush = (hour >= 9 && hour <= 11) || (hour >= 17 && hour <= 20);
  const congestion = hour < 6 || hour >= 23 ? 12 : rush ? 74 : 48;
  const open = hour >= 8 && hour < 18; // the fort's day-visit hours
  const crowd = !open ? 4 : (hour >= 10 && hour <= 15 ? 68 : 44) + (weekend ? 16 : 0);
  return { congestion, crowd };
}

/** The simulated events for the current time slot, scattered within ~2 km of Amer. */
async function generateAmerEvents(nowMs = Date.now()) {
  const slot = Math.floor(nowMs / SLOT_MS);
  const civicSlot = Math.floor(nowMs / CIVIC_SLOT_MS);
  const now = new Date(slot * SLOT_MS);
  const levels = typicalLevels(istClock(now.getTime()));

  const build = (type, key, title, radiusKm, severity, raw, random, timestamp = now) =>
    makeEvent({
      id: `sim-${type}-${key}`,
      type,
      layer: 'simulated',
      title,
      ...scatterAround(AMER, radiusKm, random),
      timestamp: timestamp.toISOString(),
      severity,
      source: SOURCE,
      isSimulated: true,
      raw,
    });

  const events = [];
  const random = seededRandom(slot);

  const congestionPct = clamp(levels.congestion + (random() - 0.5) * 20, 5, 95);
  events.push(
    build('traffic', 'amer-fort-road', `Traffic on Amer Fort Road: ${congestionPct}% congestion`, 0,
      congestionPct >= 70 ? 4 : congestionPct >= 45 ? 3 : 2, { road: 'Amer Fort Road', congestionPct }, random),
  );

  const capacityPct = clamp(levels.crowd + (random() - 0.5) * 20, 0, 98);
  events.push(
    build('crowd', 'amer-fort', `Amer Fort crowd at ${capacityPct}% capacity`, 0,
      capacityPct >= 80 ? 4 : capacityPct >= 50 ? 3 : 2, { location: 'Amer Fort', capacityPct }, random),
  );

  const civicRandom = seededRandom(civicSlot * 7919);
  const pick = (list) => list[Math.floor(civicRandom() * list.length)];
  const zones = [...ZONES];
  const complaints = 1 + Math.floor(civicRandom() * 2);
  for (let i = 0; i < complaints; i += 1) {
    const category = pick(Object.keys(CIVIC_CATEGORIES));
    const zone = zones.splice(Math.floor(civicRandom() * zones.length), 1)[0];
    events.push(
      build('civic', `${civicSlot}-${i}`, CIVIC_CATEGORIES[category](zone), 2, 2 + Math.floor(civicRandom() * 2),
        { category, zone, status: 'open' }, civicRandom, new Date(civicSlot * CIVIC_SLOT_MS)),
    );
  }

  const startsAt = nextSevenPmIst(now);
  events.push(build('event', `light-show-${startsAt.slice(0, 10)}`, 'Light & Sound Show at Amer Fort, 7 PM', 0, 1, { venue: 'Amer Fort', startsAt }, random));

  return events;
}

module.exports = { generateAmerEvents, SOURCE };
