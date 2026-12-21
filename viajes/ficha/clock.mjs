export const MADRID = 'Europe/Madrid';

export function timeZone(value, fallback = MADRID) {
  if (typeof value !== 'string' || value.length > 80 || !/^[A-Za-z][A-Za-z0-9_+/-]*$/u.test(value)) return fallback;
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return value; }
  catch { return fallback; }
}

const formatter = zone => new Intl.DateTimeFormat('en-GB', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

function wall(format, instant) {
  const { year, month, day, hour, minute } = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, value]));
  return `${year.padStart(4, '0')}-${month}-${day}T${hour}:${minute}`;
}

export const localDate = (zone, instant) => wall(formatter(zone), instant).slice(0, 10);
const asUTC = text => Date.parse(`${text}:00Z`);
const HOUR = 3600000;
const offsetAt = (format, instant) => asUTC(wall(format, instant)) - instant;

// Match a civil time against the offsets on both sides of the day. Pick the
// earlier instant in an autumn fold; a spring gap has no instant to sort by.
function wallClock(zone, date, unambiguous = false) {
  const format = formatter(zone);
  const noon = asUTC(`${date}T12:00`);
  const offsets = new Set([-36, 0, 36].map(hours => offsetAt(format, noon + hours * HOUR)));
  return hora => {
    const text = `${date}T${hora}`;
    const utc = asUTC(text);
    const matches = [...offsets].map(offset => utc - offset).filter(instant => wall(format, instant) === text);
    return matches.length && (!unambiguous || matches.length === 1) ? Math.min(...matches) : Infinity;
  };
}

export function civilInstant(zone, date, time) {
  if (!zone || !date || !time) return null;
  const instant = wallClock(zone, date, true)(time);
  return Number.isFinite(instant) ? new Date(instant).toISOString() : null;
}

export function sortSchedule(fecha, entries, tz = MADRID) {
  if (entries.length < 2) return entries;
  const local = wallClock(tz, fecha);
  const madrid = tz === MADRID ? local : wallClock(MADRID, fecha);
  return entries.map(item => ({ item, instant: !item.hora ? Infinity :
    (item.zona === 'hora de Madrid' ? madrid : local)(item.hora) }))
    .sort((a, b) => a.instant - b.instant).map(({ item }) => item);
}

export function madridDifference(fecha, tz) {
  const noon = asUTC(`${fecha}T12:00`);
  return (offsetAt(formatter(MADRID), noon) - offsetAt(formatter(tz), noon)) / 60000;
}

export function zoneOffset(zone, instant = new Date()) {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, hour: '2-digit', timeZoneName: 'shortOffset'
  });
  return format.formatToParts(instant).find(part => part.type === 'timeZoneName').value;
}

// Mismo huso (misma hora civil) entre dos zonas, sin comparar el nombre IANA.
export function sameOffset(a, b, instant = new Date()) {
  return zoneOffset(a, instant) === zoneOffset(b, instant);
}

export function clockText(zone, instant = new Date()) {
  return new Intl.DateTimeFormat('es-ES', { timeZone: zone,
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(instant);
}