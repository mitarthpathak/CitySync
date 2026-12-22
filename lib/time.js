'use strict';

/**
 * Open-Meteo with `timezone=auto` returns `current.time` as LOCAL wall-clock time
 * ("2026-09-24T15:45", no zone) plus `utc_offset_seconds`. Convert to a real UTC
 * instant. Falls back to "now" if either value is unusable.
 */
function openMeteoTimeToIso(localTime, utcOffsetSeconds) {
  const asIfUtc = Date.parse(`${localTime}Z`);
  if (Number.isNaN(asIfUtc) || !Number.isFinite(utcOffsetSeconds)) {
    return new Date().toISOString();
  }
  return new Date(asIfUtc - utcOffsetSeconds * 1000).toISOString();
}

/**
 * Same conversion for an hourly `time` array: local wall-clock strings -> UTC epoch ms.
 * `Date.parse('2026-09-24T15:00')` would read them in the SERVER's zone, which shifts every
 * "next 3 hours" window by the offset between the server and the city.
 */
function openMeteoHoursToMs(localTimes, utcOffsetSeconds) {
  const offsetMs = (Number.isFinite(utcOffsetSeconds) ? utcOffsetSeconds : 0) * 1000;
  return (localTimes ?? []).map((t) => Date.parse(`${t}Z`) - offsetMs);
}

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000; // India has no DST

/** { hour, day } in India, whatever zone the server runs in. day: 0 = Sunday. */
function istClock(ms = Date.now()) {
  const d = new Date(ms + IST_OFFSET_MS);
  return { hour: d.getUTCHours(), day: d.getUTCDay() };
}

module.exports = { openMeteoTimeToIso, openMeteoHoursToMs, istClock, IST_OFFSET_MS };
