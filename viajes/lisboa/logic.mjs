const lisbonDay = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit'
});
const kinds = new Map([
  ['llegada', 'Llegada'], ['centro', 'Centro'], ['belem', 'Belém'], ['vuelta', 'Vuelta']
]);
const zones = new Map([['lisboa', 'hora de Lisboa'], ['madrid', 'hora de Madrid']]);
const visits = new Map([['comida', 'Comida'], ['entrada', 'Entradas']]);
const PROSE_LIMIT = 800;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value, limit) => Array.isArray(value) ? value.slice(0, limit) : [];
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max ? value : null;

export function validDate(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/u.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : null;
}

function requestedDate(search) {
  const overrides = new URLSearchParams(search).getAll('fecha');
  return overrides.length === 1 ? validDate(overrides[0]) : null;
}

export function effectiveDate(search, now = new Date()) {
  const override = requestedDate(search);
  if (override) return override;
  const parts = Object.fromEntries(lisbonDay.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// Defensa adicional, no sustituye la revisión de la ficha antes de subirla.
const blocked = /(?:[\p{Sc}@<>]|\b(?:https?|ftps?|mailto|data|javascript|file|tel):|\/\/|[\p{L}\d-]+\.[\p{L}]{2,}|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b(?:euros?|eur|usd|gbp|d[oó]lares?|libras?|precios?|importes?|costes?|localizador(?:es)?|compras?|confirmaci[oó]n|pnr|qr|cvc|iban|contraseñas?|modelos?|matr[ií]culas?|movilidad|pmr|sillas? de ruedas|discapacidad|andador(?:es)?|muletas|minusval[ií]a)\b|\d{6,}|\b\d+[,.]\d{2}\b)/u;
const reference = /\b(?:referencia|ref\.?|c[oó]digo|id|n[uú]m(?:ero)?\.?|n[.o°]+)\s+(?:de\s+(?:la\s+)?)?reserva\b|\breservas?\s+(?:n[uú]m(?:ero)?\.?|n[.o°]+|c[oó]digo|ref(?:erencia)?\.?|id)(?=\s|:|\d|$)|\b(?:reservas?|referencia|ref\.?)\s*[:.#º°-]?\s*\d{3,}\b/u;
const labelledCode = /\b(?:[Rr]eservas?|RESERVAS?)\s*:?\s*[A-Z0-9]{5,8}\b/u;
const amount = /\d\s*(?:eur|usd|gbp)\b|\b(?:eur|usd|gbp)\s*\d|\b\d{1,3}(?:[ .]\d{3})+\b/u;
const plate = /(?=(\b(?:\d{4}[ -]?[a-z]{3}|[a-z]{1,2}[ -]?\d{4}[ -]?[a-z]{1,2}|[a-z]{2}[ -]?\d{2}[ -]?(?:[a-z]{2}|\d{2})|\d{2}[ -]?[a-z]{2}[ -]?\d{2}|\d{2}[ -]?\d{2}[ -]?[a-z]{2})\b))/giu;
const proseDate = /(?<![\p{L}\p{M}\d-])(?:[Ee]l (?:0?[1-9]|[12]\d|3[01]) (?:de(?= (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?![\p{L}\p{M}\d-]))|es(?= festivo(?![\p{L}\p{M}\d-])))|(?:de|en|(?<=^|[.!?] )En) [12]\d{3})(?![\p{L}\p{M}\d-])/gu;
function hasPlate(value) {
  const prose = new Map(Array.from(value.matchAll(proseDate), match => [match.index, match[0]]));
  // Exime solo la coincidencia exacta: el detector sigue viendo matrículas solapadas o contiguas.
  for (const match of value.matchAll(plate)) {
    if (prose.get(match.index) !== match[1]) return true;
  }
  return false;
}
const allowed = /^[\p{L}\p{M}\d .,;:·'’()ºª–&/\-~°%→«»¡!¿?]+$/u;
const time = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value) ? value : null;
const code = (value, regex) => typeof value === 'string' && regex.test(value) ? value : null;
const flightCode = /^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/u;
const safeTextFlight = /^IB\d{1,4}$/u;
function text(value, limit = 100) {
  if (typeof value !== 'string' || value.length > limit || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
  const clean = value.normalize('NFKC').trim();
  // No confundir un código de vuelo permitido en texto con una matrícula.
  const plateText = clean.replace(/\b[A-Z0-9]+\b/gu, word => safeTextFlight.test(word) ? 'vuelo' : word);
  const suspect = plateText.toLocaleLowerCase('es');
  const suspicious = suspect.match(/\b[a-z0-9]{5,}\b/gu)?.some(word => /[a-z]/u.test(word) && /\d/u.test(word));
  return clean && clean.length <= limit && allowed.test(clean) && ![blocked, reference, amount].some(rule => rule.test(suspect)) && !hasPlate(plateText) && !labelledCode.test(clean) && !suspicious ? clean : null;
}

function address(value) {
  const clean = text(value, 160);
  return clean && /\p{L}/u.test(clean) && !/[%?]/u.test(clean) ? clean : null;
}

export function mapsHref(value) {
  const clean = address(value);
  return clean ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}` : null;
}

function tripDate(value, inicio, fin) {
  const fecha = validDate(value);
  return fecha && fecha >= inicio && fecha <= fin ? fecha : null;
}

function place(value) {
  const nombre = text(value?.nombre);
  const descripcion = text(value?.descripcion, PROSE_LIMIT);
  const direccion = address(value?.direccion);
  return nombre || descripcion || direccion ? { nombre, descripcion, direccion } : null;
}

function schedule(item, actividad = text(item?.actividad, PROSE_LIMIT)) {
  if (!object(item) || !actividad || (item.zona !== undefined && !zones.has(item.zona))) return null;
  const hora = time(item.hora);
  return hora ? { actividad, hora, zona: item.zona === 'madrid' ? zones.get('madrid') : null } : null;
}

function day(value, inicio, fin) {
  if (!object(value)) return null;
  const fecha = tripDate(value.fecha, inicio, fin);
  const tipo = kinds.get(value.tipo);
  if (!fecha || !tipo) return null;
  const legacy = !Array.isArray(value.horarios);
  const horarios = list(value.horarios, 24).map(item => schedule(item)).filter(Boolean);
  const plan = list(typeof value.plan === 'string' ? [value.plan] : value.plan, 24).flatMap(item => {
    const actividad = text(object(item) ? item.actividad : item, PROSE_LIMIT);
    if (!actividad) return [];
    const timed = legacy && schedule(item, actividad);
    if (timed) { horarios.push(timed); return []; }
    return [actividad];
  });
  const lugar = typeof value.lugar === 'string' ? text(value.lugar, PROSE_LIMIT) :
    list(object(value.lugar) ? [value.lugar] : value.lugar, 12).map(place).filter(Boolean);
  return { fecha, tipo, plan, horarios: sortSchedule(fecha, horarios), tiempo: text(value.tiempo, 400),
    lugar: Array.isArray(lugar) && !lugar.length ? null : lugar, manana: text(value.manana, 400) };
}

export function sortSchedule(fecha, entries) {
  if (entries.length < 2) return entries;
  const offset = madridDifference(fecha) * 60;
  const lisbonMinutes = ({ hora, zona }) => {
    if (!hora) return Infinity;
    const [h, m] = hora.split(':').map(Number);
    return h * 60 + m - (zona ? offset : 0);
  };
  return [...entries].sort((a, b) => lisbonMinutes(a) - lisbonMinutes(b));
}

function visit(value, inicio, fin) {
  const tipo = visits.get(value?.tipo);
  const nombre = text(value?.nombre);
  const fecha = tripDate(value?.fecha, inicio, fin);
  if (!tipo || !nombre || (value.fecha != null && !fecha)) return null;
  const hora = time(value.hora), hasta = time(value.hasta);
  return { tipo, nombre, direccion: address(value.direccion), fecha, hora, hasta: hora && hasta > hora ? hasta : null };
}

function hotelDetails(value, inicio, fin) {
  if (!object(value)) return null;
  const nombre = text(value.nombre), direccion = address(value.direccion);
  const noches = integer(value.noches, 1, 366);
  const entrada = tripDate(value.fecha_entrada, inicio, fin), salida = tripDate(value.fecha_salida, inicio, fin);
  const horaEntrada = time(value.hora_entrada), horaSalida = time(value.hora_salida);
  if (entrada && salida && entrada > salida) return null;
  return nombre || direccion || noches || entrada || salida || horaEntrada || horaSalida ? {
    nombre, direccion, noches,
    ...(entrada ? { fecha_entrada: entrada } : {}), ...(salida ? { fecha_salida: salida } : {}),
    ...(horaEntrada ? { hora_entrada: horaEntrada } : {}), ...(horaSalida ? { hora_salida: horaSalida } : {})
  } : null;
}

function parkingDetails(value, inicio, fin) {
  if (!object(value)) return null;
  const ubicacion = text(value.ubicacion, 160), direccion = address(value.direccion);
  const entrega = time(value.entrega), recogida = time(value.recogida);
  const desde = tripDate(value.fecha_entrega, inicio, fin), hasta = tripDate(value.fecha_recogida, inicio, fin);
  if (desde && hasta && desde > hasta) return null;
  return ubicacion || direccion || entrega || recogida || desde || hasta ? {
    ubicacion, entrega, recogida, ...(direccion ? { direccion } : {}),
    ...(desde ? { fecha_entrega: desde } : {}), ...(hasta ? { fecha_recogida: hasta } : {})
  } : null;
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
  const reservas = list(ficha.reservas, 24);
  const single = (tipo, project) => {
    const matches = reservas.filter(item => item?.tipo === tipo);
    return (matches.length === 1 ? project(matches[0], inicio, fin) : null) ?? project(ficha[tipo], inicio, fin);
  };
  const util = {
    diferencia: ficha.util?.diferencia_horaria === true,
    amanecer: time(ficha.util?.amanecer), atardecer: time(ficha.util?.atardecer),
    entradas: ficha.util?.entradas_app === true
  };
  const present = value => Object.values(value).some(Boolean) ? value : null;
  return {
    inicio, fin, grupo: text(ficha.grupo), personas: integer(ficha.personas, 1, 100),
    dias, vuelos, reservas: reservas.map(item => visit(item, inicio, fin)).filter(Boolean),
    hotel: single('hotel', hotelDetails), parking: single('parking', parkingDetails), util: present(util)
  };
}

export function itinerary(trip, fecha) {
  const dentro = fecha >= trip.inicio && fecha <= trip.fin;
  const activo = dentro ? trip.dias.find(day => day.fecha === fecha) ?? null : null;
  return { dentro, activo };
}

export function selectDay(trip, search, now = new Date()) {
  const hoy = effectiveDate('', now);
  const requested = requestedDate(search);
  const manual = requested ? itinerary(trip, requested).activo : null;
  const { dentro, activo } = itinerary(trip, hoy);
  return { hoy, dentro, manual: !!manual, dia: manual ?? activo ?? trip.dias[0] ?? null };
}

export function madridDifference(fecha) {
  const instant = new Date(`${fecha}T12:00:00Z`);
  const hour = timeZone => Number(new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', hourCycle: 'h23'
  }).format(instant));
  return hour('Europe/Madrid') - hour('Europe/Lisbon');
}
