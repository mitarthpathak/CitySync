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

/** The clock in India, whatever zone the server runs in. day: 0 = Sunday; date: "MM-DD". */
function istClock(ms = Date.now()) {
  const d = new Date(ms + IST_OFFSET_MS);
  return {
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    day: d.getUTCDay(),
    month: d.getUTCMonth() + 1,
    date: d.toISOString().slice(5, 10),
  };
}

// Only holidays with a fixed date: Republic Day, Independence Day, Gandhi Jayanti, Christmas.
// Diwali, Holi, Eid and the like move every year and are not in here.
const NATIONAL_HOLIDAYS = ['01-26', '08-15', '10-02', '12-25'];

/** 'work' | 'saturday' | 'off' for a clock from istClock. */
function dayTypeOf({ day, date }) {
  if (day === 0 || NATIONAL_HOLIDAYS.includes(date)) return 'off';
  return day === 6 ? 'saturday' : 'work';
}

/** 9.5 -> "9:30 AM" */
function clockLabel(decimalHour) {
  const h = Math.floor(decimalHour);
  const m = Math.round((decimalHour - h) * 60);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * Clock offset at a point, in seconds: from whichever service knows it, else a guess. The guess is
 * exact for India and at most about an hour off elsewhere (the sun's time zone).
 * @param conditions { weather: { data }, air: { data } } from getPointConditions
 */
function utcOffsetOf({ weather, air }, { lat, lng }) {
  const known = weather.data?.utcOffsetSeconds ?? air.data?.utcOffsetSeconds;
  if (Number.isFinite(known)) return known;
  const inIndia = lat > 8 && lat < 35.5 && lng > 68 && lng < 97.5;
  return inIndia ? IST_OFFSET_MS / 1000 : Math.round(lng / 15) * 3600;
}

module.exports = {
  openMeteoTimeToIso,
  openMeteoHoursToMs,
  istClock,
  dayTypeOf,
  clockLabel,
  utcOffsetOf,
  IST_OFFSET_MS,
};
