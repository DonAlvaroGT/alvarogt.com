// Vuelos: enlaces, tiempos locales, cuenta atrás e hito de aeropuerto.
// Puro, sin DOM ni seguimiento en vivo. Compartido por app.mjs y compartir.mjs.

export const FR24 = code => `https://www.flightradar24.com/${encodeURIComponent(String(code).replace(/\s+/g, ''))}`;
export const FLIGHTAWARE = code => `https://www.flightaware.com/live/flight/${encodeURIComponent(String(code).replace(/\s+/g, ''))}`;

// Falta la llegada o el huso de algún extremo: la tarjeta dice «Confirmar en la app».
export function needsConfirm(flight) {
  return !flight || !flight.salida || !flight.llegada || !flight.tz_origen || !flight.tz_destino;
}

function parseISO(value) {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function fmtFlightLocal(iso, tz) {
  if (!iso) return null;
  const date = parseISO(iso);
  if (!date) return null;
  const options = { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset' };
  if (tz) options.timeZone = tz;
  else {
    const match = String(iso).match(/T(\d{2}:\d{2})/);
    return match ? match[1] : null;
  }
  try { return new Intl.DateTimeFormat('es-ES', options).format(date); } catch { return null; }
}

export function flightCountdown(iso, isoLlegada, now = new Date()) {
  const departure = parseISO(iso);
  if (!departure) return '';
  const ms = departure - now;
  if (ms > 0) {
    const min = Math.ceil(ms / 60000);
    const days = Math.floor(min / 1440);
    const hours = Math.floor((min % 1440) / 60);
    const mins = min % 60;
    if (days > 0) return `Faltan ${days} d ${hours} h`;
    if (hours > 0) return `Faltan ${hours} h ${mins} min`;
    return `Faltan ${mins} min`;
  }
  const arrival = parseISO(isoLlegada);
  if (arrival && now >= arrival) return 'Hora prevista de llegada pasada';
  return 'Hora prevista de salida pasada';
}

// Hora local (HH:MM) en la que conviene estar en el aeropuerto, según antelacion_min.
export function airportMilestone(flight) {
  if (!flight?.salida || !flight.tz_origen || flight.antelacion_min == null) return null;
  const departure = parseISO(flight.salida);
  if (!departure) return null;
  const at = new Date(departure.getTime() - flight.antelacion_min * 60000);
  try {
    return new Intl.DateTimeFormat('es-ES', { timeZone: flight.tz_origen, day: 'numeric', month: 'short',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset' }).format(at);
  } catch { return null; }
}

// Una línea para el texto compartido, sin horas/terminales inventadas.
export function flightLine(flight, { confirmation = true } = {}) {
  if (!flight) return '';
  const parts = [flight.codigo];
  const out = fmtFlightLocal(flight.salida, flight.tz_origen) ?? flight.salida_local;
  const arr = fmtFlightLocal(flight.llegada, flight.tz_destino) ?? flight.llegada_local;
  if (flight.origen || flight.destino) parts.push(`${flight.origen || '—'} → ${flight.destino || '—'}`);
  if (out) parts.push(`Salida ${out}${!flight.salida && flight.tz_origen ? ` (${flight.tz_origen})` : ''}`);
  if (arr) parts.push(`Llegada ${arr}${!flight.llegada && flight.tz_destino ? ` (${flight.tz_destino})` : ''}`);
  if (confirmation && needsConfirm(flight)) parts.push('Confirmar en la app');
  return parts.join(' · ');
}
