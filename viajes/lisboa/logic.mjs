const lisbonDay = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit'
});
const kinds = new Map([
  ['llegada', 'Llegada'], ['centro', 'Centro'], ['belem', 'Belém'], ['vuelta', 'Vuelta']
]);
const zones = new Map([['lisboa', 'hora de Lisboa'], ['madrid', 'hora de Madrid']]);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value, limit) => Array.isArray(value) ? value.slice(0, limit) : [];
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max ? value : null;

export function validDate(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/u.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : null;
}

export function effectiveDate(search, now = new Date()) {
  const overrides = new URLSearchParams(search).getAll('fecha');
  const override = overrides.length === 1 && validDate(overrides[0]);
  if (override) return override;
  const parts = Object.fromEntries(lisbonDay.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// Defensa adicional, no sustituye la revisión de la ficha antes de subirla.
const blocked = /(?:[\p{Sc}@<>]|\b(?:https?|ftps?|mailto|data|javascript|file|tel):|\/\/|[\p{L}\d-]+\.[\p{L}]{2,}|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b(?:euros?|eur|usd|gbp|d[oó]lares?|libras?|precios?|importes?|costes?|localizador(?:es)?|compras?|confirmaci[oó]n|pnr|qr|cvc|iban|contraseñas?|modelos?|matr[ií]culas?|movilidad|pmr|sillas? de ruedas|discapacidad|andador(?:es)?|muletas|minusval[ií]a)\b|\d{6,}|\b\d+[,.]\d{2}\b)/u;
const reference = /\b(?:referencia|ref\.?|c[oó]digo|id|n[uú]m(?:ero)?\.?|n[.o°]+)\s+(?:de\s+(?:la\s+)?)?reserva\b|\breservas?\s+(?:n[uú]m(?:ero)?\.?|n[.o°]+|c[oó]digo|ref(?:erencia)?\.?|id)(?=\s|:|\d|$)|\b(?:reservas?|referencia|ref\.?)\s*[:.#º°-]?\s*\d{3,}\b/u;
const labelledCode = /\b(?:[Rr]eservas?|RESERVAS?)\s*:?\s*[A-Z0-9]{5,8}\b/u;
const amount = /\d\s*(?:eur|usd|gbp)\b|\b(?:eur|usd|gbp)\s*\d|\b\d{1,3}(?:[ .]\d{3})+\b/u;
const plate = /(?:\b\d{4}[ -]?[a-z]{3}\b|\b[a-z]{1,2}[ -]?\d{4}[ -]?[a-z]{1,2}\b|\b(?:[a-z]{2}[ -]?\d{2}[ -]?(?:[a-z]{2}|\d{2})|\d{2}[ -]?[a-z]{2}[ -]?\d{2}|\d{2}[ -]?\d{2}[ -]?[a-z]{2})\b)/u;
const allowed = /^[\p{L}\p{M}\d .,;:·'’()ºª–&/\-~°%→«»¡!¿?]+$/u;
const time = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value) ? value : null;
const code = (value, regex) => typeof value === 'string' && regex.test(value) ? value : null;
const flightCode = /^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/u;
const safeTextFlight = /^IB\d{1,4}$/u;
function text(value, limit = 100) {
  if (typeof value !== 'string' || value.length > limit || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
  const clean = value.normalize('NFKC').trim();
  // No confundir un código de vuelo permitido en texto con una matrícula.
  const suspect = clean.replace(/\b[A-Z0-9]+\b/gu, word => safeTextFlight.test(word) ? 'vuelo' : word).toLocaleLowerCase('es');
  const suspicious = suspect.match(/\b[a-z0-9]{5,}\b/gu)?.some(word => /[a-z]/u.test(word) && /\d/u.test(word));
  return clean && allowed.test(clean) && ![blocked, reference, amount, plate].some(rule => rule.test(suspect)) && !labelledCode.test(clean) && !suspicious ? clean : null;
}

function schedule(item, actividad = text(item?.actividad, 180)) {
  if (!object(item) || !actividad || (item.zona !== undefined && !zones.has(item.zona))) return null;
  const hora = time(item.hora);
  return hora ? { actividad, hora, zona: item.zona === 'madrid' ? zones.get('madrid') : null } : null;
}

function day(value, inicio, fin) {
  if (!object(value)) return null;
  const fecha = validDate(value.fecha);
  const tipo = kinds.get(value.tipo);
  if (!fecha || fecha < inicio || fecha > fin || !tipo) return null;
  const legacy = !Array.isArray(value.horarios);
  const horarios = list(value.horarios, 24).map(item => schedule(item)).filter(Boolean);
  const plan = list(typeof value.plan === 'string' ? [value.plan] : value.plan, 24).flatMap(item => {
    const actividad = text(object(item) ? item.actividad : item, 180);
    if (!actividad) return [];
    const timed = legacy && schedule(item, actividad);
    if (timed) { horarios.push(timed); return []; }
    return [actividad];
  });
  if (horarios.length > 1) {
    const offset = madridDifference(fecha) * 60;
    const lisbonMinutes = ({ hora, zona }) => {
      const [h, m] = hora.split(':').map(Number);
      return h * 60 + m - (zona ? offset : 0);
    };
    horarios.sort((a, b) => lisbonMinutes(a) - lisbonMinutes(b));
  }
  return { fecha, tipo, plan, horarios, tiempo: text(value.tiempo, 180), lugar: text(value.lugar, 180), manana: text(value.manana, 180) };
}

function flight(value) {
  if (!object(value)) return null;
  const codigo = code(value.codigo, flightCode);
  const leg = part => {
    const aeropuerto = code(part?.aeropuerto, /^[A-Z]{3}$/u);
    const hora = time(part?.hora);
    return aeropuerto && hora ? { aeropuerto, hora } : null;
  };
  const salida = leg(value.salida), llegada = leg(value.llegada);
  return codigo && salida && llegada ? { codigo, salida, llegada } : null;
}

export const LISBOA_HREF = '/viajes/lisboa/';

export function identifyLisboaTrip(payload) {
  if (payload?.schema_version !== 1 || !Array.isArray(payload.viajes)) return { kind: 'incompatible' };
  const matches = payload.viajes.filter(trip => trip?.id === 'lisboa');
  if (!matches.length) return { kind: 'missing' };
  if (matches.length !== 1) return { kind: 'incompatible' };
  const [source] = matches;
  const { inicio: from, fin: to } = source;
  const inicio = validDate(from), fin = validDate(to);
  if (!inicio || !fin || inicio > fin) return { kind: 'incompatible' };
  return { kind: 'ready', source, inicio, fin };
}

export function identifyLisboa(payload) {
  const match = identifyLisboaTrip(payload);
  if (match.kind !== 'ready') return match;
  const ficha = match.source.ficha_lisboa;
  if (ficha == null) return { kind: 'missing' };
  return object(ficha) ? match : { kind: 'incompatible' };
}

export function lisboaCardHref(source, card) {
  return source && source === card ? LISBOA_HREF : null;
}

export function readLisboaDocument(status, document) {
  if (status === 401) return { kind: 'session' };
  if (status === 403) return { kind: 'denied' };
  if (status === 404) return { kind: 'document' };
  if (status !== 200) return { kind: 'read' };
  const body = document?.fields?.body?.stringValue;
  if (typeof body !== 'string') return { kind: 'incompatible' };
  let payload;
  try { payload = JSON.parse(body); } catch { return { kind: 'incompatible' }; }
  const result = identifyLisboa(payload);
  return result.kind === 'ready' ? { kind: 'ready', data: projectLisboa(result) } : result;
}

export function selectLisboa(payload) {
  const result = identifyLisboa(payload);
  return result.kind === 'ready' ? projectLisboa(result) : null;
}

function projectLisboa({ source, inicio, fin }) {
  const ficha = source.ficha_lisboa;
  const seen = new Set();
  const dias = list(ficha.dias, 31).flatMap(entry => {
    const normalized = day(entry, inicio, fin);
    if (!normalized || seen.has(normalized.fecha)) return [];
    seen.add(normalized.fecha);
    return [normalized];
  }).sort((a, b) => a.fecha.localeCompare(b.fecha));
  const vuelos = list(ficha.vuelos, 12).map(flight).filter(Boolean);
  const hotel = {
    nombre: text(ficha.hotel?.nombre), direccion: text(ficha.hotel?.direccion, 160),
    noches: integer(ficha.hotel?.noches, 1, 366)
  };
  const parking = {
    ubicacion: text(ficha.parking?.ubicacion, 160),
    entrega: time(ficha.parking?.entrega), recogida: time(ficha.parking?.recogida)
  };
  const util = {
    diferencia: ficha.util?.diferencia_horaria === true,
    amanecer: time(ficha.util?.amanecer), atardecer: time(ficha.util?.atardecer),
    entradas: ficha.util?.entradas_app === true
  };
  const present = value => Object.values(value).some(Boolean) ? value : null;
  return {
    inicio, fin, grupo: text(ficha.grupo), personas: integer(ficha.personas, 1, 100),
    dias, vuelos, hotel: present(hotel), parking: present(parking), util: present(util)
  };
}

export function itinerary(trip, fecha) {
  const dentro = fecha >= trip.inicio && fecha <= trip.fin;
  const activo = dentro ? trip.dias.find(day => day.fecha === fecha) ?? null : null;
  return { dentro, activo };
}

export function madridDifference(fecha) {
  const instant = new Date(`${fecha}T12:00:00Z`);
  const hour = timeZone => Number(new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', hourCycle: 'h23'
  }).format(instant));
  return hour('Europe/Madrid') - hour('Europe/Lisbon');
}
