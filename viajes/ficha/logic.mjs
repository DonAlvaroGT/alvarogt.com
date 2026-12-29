import { esPrivado } from '../logic.mjs?v=20261221';
import { CASA_TRAVEL_DOC, TRAVEL_DOC } from '../access.mjs?v=20261221';
import { civilInstant, clockText, localDate, MADRID, sortSchedule, timeZone } from './clock.mjs?v=20261221f';

const kinds = new Map([
  ['llegada', 'Llegada'], ['vuelta', 'Vuelta'], ['visita', 'Visita'], ['estancia', 'Estancia'],
  ['traslado', 'Traslado'], ['libre', 'Día libre']
]);
const legacyKinds = new Map([['llegada', 'Llegada'], ['centro', 'Centro'], ['belem', 'Belém'], ['vuelta', 'Vuelta']]);
const visits = new Map([['comida', 'Comida'], ['entrada', 'Entradas'], ['visita', 'Visita'], ['traslado', 'Traslado']]);
// Registry of data-only presets. Unknown keys never become markup, URLs, CSS
// selectors or imports. Only the historic Lisboa payload has a default.
const themes = new Set(['oceano', 'india', 'lisboa']);
const extras = new Map([
  ['utiles', ficha => utilDetails(ficha.util)]
]);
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

// Defensa adicional, no sustituye la revisión de la ficha antes de subirla.
const blocked = /(?:[\p{Sc}@<>]|\b(?:https?|ftps?|mailto|data|javascript|file|tel):|\/\/|[\p{L}\d-]+\.[\p{L}]{2,}|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b(?:euros?|eur|usd|gbp|d[oó]lares?|libras?|precios?|importes?|costes?|localizador(?:es)?|compras?|confirmaci[oó]n|pnr|qr|cvc|iban|contraseñas?|modelos?|matr[ií]culas?|movilidad|pmr|sillas? de ruedas|discapacidad|andador(?:es)?|muletas|minusval[ií]a)\b|\d{6,}|\b\d+[,.]\d{2}\b)/u;
const reference = /\b(?:referencia|ref\.?|c[oó]digo|id|n[uú]m(?:ero)?\.?|n[.o°]+)\s+(?:de\s+(?:la\s+)?)?reserva\b|\breservas?\s+(?:n[uú]m(?:ero)?\.?|c[oó]digo|ref(?:erencia)?\.?|id)(?=\s|:|\d|$)|\b(?:reservas?|referencia|ref\.?)\s*[:.#º°-]?\s*\d{3,}\b/u;
const identity = /\b(?:dni|nie|nif|pasaportes?|documentos?\s+de\s+identidad|fecha\s+de\s+nacimiento)\b|\b(?:identidad|participantes?|viajeros?|pasajeros?|apellidos?|nombre\s+completo)\s*[:–-]/u;
const labelledCode = /\b(?:[Rr]eservas?|RESERVAS?)\s*:?\s*[A-Z0-9]{5,8}\b/u;
// Currency/amount words can also be attached directly to the figure.
const moneyWords = 'euros?|eur|usd|gbp|d[oó]lares?|libras?|precios?|importes?|costes?|rupias?|inr|pagos?|cuesta|tarifas?';
const amount = new RegExp(String.raw`\d\s*(?:${moneyWords})\b|\b(?:${moneyWords})\s*\d`, 'u');
const plate = /(?=(\b(?:\d{4}[ -]?[a-z]{3}|[a-z]{1,2}[ -]?\d{4}[ -]?[a-z]{1,2}|[a-z]{2}[ -]?\d{2}[ -]?(?:[a-z]{2}|\d{2})|\d{2}[ -]?[a-z]{2}[ -]?\d{2}|\d{2}[ -]?\d{2}[ -]?[a-z]{2})\b))/giu;
const proseDate = /(?<![\p{L}\p{M}\d-])(?:[Ee]l (?:0?[1-9]|[12]\d|3[01]) (?:de(?= (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?![\p{L}\p{M}\d-]))|es(?= festivo(?![\p{L}\p{M}\d-])))|(?:de|en|(?<=^|[.!?] )En) [12]\d{3})(?![\p{L}\p{M}\d-])/gu;
function hasPlate(value, flights) {
  const prose = new Map(Array.from(value.matchAll(proseDate), match => [match.index, match[0]]));
  // Exime solo la coincidencia exacta: el detector sigue viendo matrículas solapadas o contiguas.
  for (const match of value.matchAll(plate)) {
    if (prose.get(match.index) !== match[1] && flights.get(match.index) !== match[1]) return true;
  }
  return false;
}
const allowed = /^[\p{L}\p{M}\d .,;:·'’()ºª–&/\-~°%→«»¡!¿?]+$/u;
const time = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value) ? value : null;
const code = (value, regex) => typeof value === 'string' && regex.test(value) ? value : null;
const flightCode = /^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/u;
const legacyTextFlight = /^IB\d{1,4}$/u;
const flightLabel = /(?<![\p{L}\p{M}\p{N}])vuelo(?:\s*[:–-]\s*|\s+)$/iu;
const sensitiveCodeContext = /\b(?:reservas?|referencias?|ref|booking|c[oó]digos?(?!\s+del?\s+vuelos?\b)|veh[ií]culos?|coches?|placas?)\b/u;
function text(value, limit = 100, inDayProse = false) {
  if (typeof value !== 'string' || value.length > limit || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
  const clean = value.normalize('NFKC').trim();
  if (!clean || clean.length > limit || !allowed.test(clean)) return null;
  const suspect = clean.toLocaleLowerCase('es');
  if ([blocked, reference, amount, identity].some(rule => rule.test(suspect)) || labelledCode.test(clean)) return null;
  const flights = new Map();
  for (const { 0: word, index } of clean.matchAll(/[\p{L}\p{M}\p{N}]+/gu)) {
    if (!flightCode.test(word)) continue;
    // Exige etiqueta incluso para los códigos demasiado cortos para el filtro alfanumérico.
    if (!legacyTextFlight.test(word) && !(inDayProse && flightLabel.test(clean.slice(0, index)))) return null;
    flights.set(index, word);
  }
  if ((flights.size && sensitiveCodeContext.test(suspect)) || hasPlate(clean, flights)) return null;
  // Lowercasing can change the length of the prefix (e.g. İ → i + dot).
  const lowerFlights = new Map(Array.from(flights, ([index, word]) =>
    [clean.slice(0, index).toLocaleLowerCase('es').length, word.toLowerCase()]));
  for (const { 0: word, index } of suspect.matchAll(/\b[a-z0-9]{5,}\b/gu)) {
    if (/[a-z]/u.test(word) && /\d/u.test(word) && lowerFlights.get(index) !== word) return null;
  }
  return clean;
}
const prose = (value, limit = PROSE_LIMIT) => text(value, limit, true);

export function address(value) {
  const clean = text(value, 160);
  return clean && /\p{L}/u.test(clean) && !/[%?]/u.test(clean) ? clean : null;
}

function city(value) {
  const clean = text(value, 40);
  return clean && /^\p{L}[\p{L}\p{M} .·'’\-–]*$/u.test(clean) ? clean.replace(/ +/gu, ' ') : null;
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
  const nombre = prose(value?.nombre, 100);
  const descripcion = prose(value?.descripcion);
  const direccion = address(value?.direccion);
  return nombre || descripcion || direccion ? { nombre, descripcion, direccion } : null;
}

function schedule(item, legacy, actividad = prose(item?.actividad)) {
  if (!object(item) || !actividad) return null;
  const { zona } = item;
  if (zona !== undefined && zona !== 'madrid' && zona !== (legacy ? 'lisboa' : 'viaje')) return null;
  const hora = time(item.hora);
  return hora ? { actividad, hora, zona: zona === 'madrid' ? 'hora de Madrid' : null } : null;
}

const MAX_IMAGE_BYTES = 96 * 1024;
const MAX_IMAGE_SIDE = 1600;

// Recorre las cabeceras, no decodifica píxeles. Limita la memoria antes de
// entregar el JPEG al navegador, que valida la decodificación definitiva.
function jpegSize(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 ||
      bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return null;
  const view = new DataView(bytes.buffer);
  const end = bytes.length - 2;
  let size;
  for (let pos = 2; pos + 4 <= end;) {
    if (bytes[pos++] !== 0xff) return null;
    while (bytes[pos] === 0xff) pos++;
    if (pos + 3 > end) return null;
    const marker = bytes[pos++];
    const length = view.getUint16(pos);
    if (length < 2 || pos + length > end) return null;
    if (marker === 0xda) return length >= 8 && pos + length < end ? size ?? null : null;
    if (marker === 0xc0 || marker === 0xc2) {
      if (size || length < 11 || bytes[pos + 2] !== 8) return null;
      const height = view.getUint16(pos + 3), width = view.getUint16(pos + 5), channels = bytes[pos + 7];
      if (![1, 3].includes(channels) || length !== 8 + 3 * channels ||
          !integer(width, 1, MAX_IMAGE_SIDE) || !integer(height, 1, MAX_IMAGE_SIDE)) return null;
      size = { width, height };
    } else if (![0xc4, 0xdb, 0xdd, 0xe0].includes(marker)) {
      // Solo tablas JPEG, intervalo de reinicio y cabecera JFIF. No EXIF,
      // comentarios ni otros perfiles (reexportar a sRGB sin metadatos).
      return null;
    } else if (marker === 0xe0 && (length !== 16 ||
        [0x4a, 0x46, 0x49, 0x46, 0].some((byte, i) => bytes[pos + 2 + i] !== byte) ||
        bytes[pos + 14] !== 0 || bytes[pos + 15] !== 0)) {
      return null;
    }
    pos += length;
  }
  return null;
}

function dayImage(value) {
  if (!object(value) || value.mime !== 'image/jpeg') return null;
  const alt = text(value.alt, 140);
  const { base64 } = value;
  if (!alt || typeof base64 !== 'string' || base64.length > 4 * Math.ceil(MAX_IMAGE_BYTES / 3) ||
      base64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/u.test(base64) || !/^[^=]+={0,2}$/u.test(base64)) return null;
  const decoded = atob(base64);
  if (decoded.length > MAX_IMAGE_BYTES || btoa(decoded) !== base64) return null;
  const bytes = Uint8Array.from(decoded, char => char.charCodeAt(0));
  const size = jpegSize(bytes);
  return size ? { alt, bytes, ...size } : null;
}

function day(value, inicio, fin, tz, legacy) {
  if (!object(value)) return null;
  const fecha = tripDate(value.fecha, inicio, fin);
  const tipo = legacy ? legacyKinds.get(value.tipo) : (kinds.get(value.tipo) ?? 'Día');
  if (!fecha || !tipo) return null;
  const legacyPlan = !Array.isArray(value.horarios);
  const horarios = list(value.horarios, 24).map(item => schedule(item, legacy)).filter(Boolean);
  const plan = list(typeof value.plan === 'string' ? [value.plan] : value.plan, 24).flatMap(item => {
    const actividad = prose(object(item) ? item.actividad : item);
    if (!actividad) return [];
    const timed = legacyPlan && schedule(item, legacy, actividad);
    if (timed) { horarios.push(timed); return []; }
    return [actividad];
  });
  const lugar = typeof value.lugar === 'string' ? prose(value.lugar) :
    list(object(value.lugar) ? [value.lugar] : value.lugar, 12).map(place).filter(Boolean);
  return { fecha, tipo, plan, horarios: sortSchedule(fecha, horarios, tz), tiempo: text(value.tiempo, 400),
    lugar: Array.isArray(lugar) && !lugar.length ? null : lugar, manana: text(value.manana, 400) };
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
  const fecha = tripDate(value.fecha, inicio, fin);
  const entrada = tripDate(value.fecha_entrada, inicio, fin), salida = tripDate(value.fecha_salida, inicio, fin);
  const horaEntrada = time(value.hora_entrada), horaSalida = time(value.hora_salida);
  if (entrada && salida && entrada > salida) return null;
  return nombre || direccion || noches || fecha || entrada || salida || horaEntrada || horaSalida ? {
    nombre, direccion, noches,
    ...(fecha ? { fecha } : {}),
    ...(entrada ? { fecha_entrada: entrada } : {}), ...(salida ? { fecha_salida: salida } : {}),
    ...(horaEntrada ? { hora_entrada: horaEntrada } : {}), ...(horaSalida ? { hora_salida: horaSalida } : {})
  } : null;
}

export function hotelCoversNight(hotel, fecha) {
  if (!hotel || !validDate(fecha)) return false;
  const { fecha_entrada: entrada, fecha_salida: salida } = hotel;
  if (salida != null) return !!validDate(entrada) && !!validDate(salida) && entrada <= fecha && fecha < salida;
  return fecha === (entrada ?? hotel.fecha);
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

const iata = value => typeof value === 'string' && /^[A-Z]{3}$/u.test(value) ? value : null;
const isoInstant = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:[0-5]\d)$/u.test(value)) return null;
  return validDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value)) ? value : null;
};
const latValue = value => typeof value === 'number' && Number.isFinite(value) && value >= -90 && value <= 90 ? value : null;
const lonValue = value => typeof value === 'number' && Number.isFinite(value) && value >= -180 && value <= 180 ? value : null;

// Coordenadas opcionales: la ficha usa lat/lon/nombre; viajes.json usa latitud/longitud/donde.
function coordinates(value) {
  const lat = latValue(value?.lat) ?? latValue(value?.latitud);
  const lon = lonValue(value?.lon) ?? lonValue(value?.longitud);
  if (lat == null || lon == null) return null;
  const nombre = text(value?.nombre ?? value?.donde ?? value?.label, 100);
  return { lat, lon, nombre };
}

// Ciudad y coordenadas usan las mismas coincidencias por fecha, pero una
// etiqueta no necesita coordenadas (ni se hereda de la ubicación general).
function sourceDayPlaces(source, fecha) {
  const day = sourceDays(source).find(entry => entry?.fecha === fecha);
  const estancia = list(source.estancias, 366).find(entry => entry?.desde <= fecha && fecha <= entry?.hasta);
  return [day, estancia];
}
function sourceDayCoords([day, estancia]) {
  return coordinates(day) ?? coordinates(estancia);
}
const sourceDayCity = places => places.map(place => city(place?.nombre) ?? city(place?.donde) ?? city(place?.label)).find(Boolean);
const sourceDays = source => list(source.dias, 366);

// Vuelo unificado: acepta la forma simple {codigo, salida:{aeropuerto,hora}, llegada:{...}}
// y la estructurada {codigo, fecha?, origen, destino, salida/llegada ISO+huso, tz_origen,
// tz_destino, antelacion_min}. Las etiquetas ajenas al vuelo no se proyectan.
function flight(value, inicio, fin, parentDate = null) {
  if (!object(value)) return null;
  const codigo = code(value.codigo, flightCode);
  if (!codigo) return null;
  const out = isoInstant(value.salida);
  const tz_origen = timeZone(value.tz_origen ?? value.salida?.tz, null);
  const tz_destino = timeZone(value.tz_destino ?? value.llegada?.tz, null);
  const date = value.fecha ?? parentDate ?? (out && (tz_origen ? localDate(tz_origen, new Date(out)) : out.slice(0, 10)));
  const fecha = tripDate(date, inicio, fin);
  if (date != null && !fecha) return null;
  const salida_local = time(value.salida?.hora), llegada_local = time(value.llegada?.hora);
  const origen = iata(value.origen) ?? text(value.origen, 60) ?? iata(value.salida?.aeropuerto);
  const destino = iata(value.destino) ?? text(value.destino, 60) ?? iata(value.llegada?.aeropuerto);
  if (!fecha && !(origen && destino && salida_local && llegada_local)) return null;
  const salida = out ?? civilInstant(tz_origen, fecha, salida_local);
  const offset = integer(value.offset_llegada, 0, 14);
  const arrivalDate = validDate(value.llegada?.fecha) ?? (fecha && offset != null ?
    new Date(Date.parse(`${fecha}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10) : null);
  const llega = isoInstant(value.llegada) ?? civilInstant(tz_destino, arrivalDate, llegada_local);
  const llegada = salida && llega && Date.parse(llega) < Date.parse(salida) ? null : llega;
  return {
    fecha, codigo, salida, llegada, tz_origen, tz_destino,
    origen, destino, salida_local, llegada_local,
    antelacion_min: integer(value.antelacion_min, 1, 720)
  };
}

function tripFlights(ficha, source, inicio, fin) {
  const result = new Map();
  function add(raw, date) {
    const item = flight(raw, inicio, fin, date);
    if (!item) return;
    const key = `${item.fecha ?? ''}/${item.codigo}`;
    const prior = result.get(key);
    if (!prior) { result.set(key, item); return; }
    for (const [field, value] of Object.entries(item)) prior[field] ??= value;
    if (prior.salida && prior.llegada && Date.parse(prior.llegada) < Date.parse(prior.salida)) prior.llegada = null;
  }
  for (const raw of list(ficha.vuelos, 12)) add(raw);
  for (const entry of sourceDays(source)) {
    const fecha = tripDate(entry?.fecha, inicio, fin);
    if (fecha) for (const raw of list(entry.vuelos, 12)) add(raw, fecha);
  }
  for (const raw of list(source.vuelos, 12)) add(raw);
  const dated = new Set([...result.values()].filter(item => item.fecha).map(item => item.codigo));
  return [...result.values()].filter(item => item.fecha || !dated.has(item.codigo));
}

function validId(value) {
  return typeof value === 'string' && value.length <= 96 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(value);
}

export function routeTrip(pathname, search) {
  const ids = new URLSearchParams(search).getAll('viaje');
  if (legacyRoute(pathname)) return ids.length ? null : 'lisboa';
  return pathname === '/viajes/ficha/' && ids.length === 1 && validId(ids[0]) ? ids[0] : null;
}

const lisboaHoy = '/viajes/lisboa/hoy/';
const isLisboaHoy = pathname => pathname === lisboaHoy || pathname === '/viajes/lisboa/hoy';

export const legacyRoute = pathname => pathname === '/viajes/lisboa/' || isLisboaHoy(pathname);

export function isTodayMode(pathname, search) {
  if (!routeTrip(pathname, search)) return false;
  if (isLisboaHoy(pathname)) return true;
  const days = new URLSearchParams(search).getAll('dia');
  return pathname === '/viajes/ficha/' && days.length === 1 && days[0] === 'hoy';
}

export function todayPath(id) {
  if (!validId(id)) return null;
  return id === 'lisboa' ? lisboaHoy : `/viajes/ficha/?viaje=${encodeURIComponent(id)}&dia=hoy`;
}

function activeFicha(source) {
  // An explicit ficha of any shape takes precedence and fails closed unless
  // active. Only the historic Lisboa payload is eligible for the adapter.
  if (Object.hasOwn(source, 'ficha')) return object(source.ficha) && source.ficha.activa === true ?
    { ficha: source.ficha, legacy: false } : null;
  if (source.id !== 'lisboa' || !object(source.ficha_lisboa)) return null;
  if (Object.hasOwn(source.ficha_lisboa, 'activa') && source.ficha_lisboa.activa !== true) return null;
  return { ficha: source.ficha_lisboa, legacy: true };
}

const validPayload = payload => payload?.schema_version === 1 && Array.isArray(payload.viajes);
const matchesId = (payload, id) => payload.viajes.filter(source => source?.id === id);

function identify(source, casa) {
  if (!validId(source?.id)) return null;
  if (!object(source) || esPrivado(source) !== casa) return null;
  const inicio = validDate(source.inicio), fin = validDate(source.fin);
  const activation = activeFicha(source);
  return inicio && fin && inicio <= fin && activation ? { source, inicio, fin, ...activation } : null;
}

export function guideLinks(shared, casa) {
  const links = new Map();
  if (!validPayload(shared)) return links;
  const byId = payload => {
    const index = new Map();
    if (validPayload(payload)) {
      for (const source of payload.viajes) {
        const id = source?.id;
        if (validId(id)) index.set(id, index.has(id) ? null : source);
      }
    }
    return index;
  };
  const familyIndex = byId(shared);
  for (const [index, privateScope] of [[familyIndex, false], [byId(casa), true]]) {
    for (const [id, source] of index) {
      if (privateScope && familyIndex.has(id)) continue;
      if (identify(source, privateScope)) links.set(source, `/viajes/ficha/?viaje=${encodeURIComponent(id)}`);
    }
  }
  return links;
}

export function selectTrip(payload, id, casa = false) {
  if (!validPayload(payload) || !validId(id)) return null;
  const matches = matchesId(payload, id);
  const result = matches.length === 1 ? identify(matches[0], casa) : null;
  return result ? projectTrip(result) : null;
}

// Only absence in a valid shared document can open the Casa branch. Never
// probe it on a denial, a collision, an inactive shared ID or a family session.
export async function resolveTrip({ read, id, casa = false, legacyRoute = false, signal }) {
  if (!validId(id) || signal?.aborted || (legacyRoute && id !== 'lisboa')) return null;
  const shared = await read(TRAVEL_DOC);
  if (signal?.aborted || !validPayload(shared)) return null;
  if (matchesId(shared, id).length) return selectTrip(shared, id);
  if (!casa || legacyRoute) return null;
  const privateDoc = await read(CASA_TRAVEL_DOC);
  return signal?.aborted ? null : selectTrip(privateDoc, id, true);
}

function utilDetails(value) {
  const util = {
    diferencia: value?.diferencia_horaria === true,
    amanecer: time(value?.amanecer), atardecer: time(value?.atardecer),
    entradas: value?.entradas_app === true
  };
  return Object.values(util).some(Boolean) ? util : null;
}

function projectTrip({ source, inicio, fin, ficha, legacy }) {
  const tz = timeZone(legacy && ficha.tz === undefined ? 'Europe/Lisbon' : ficha.tz);
  const tripCoords = coordinates(ficha) ?? coordinates(source.lugar_principal) ?? coordinates(source);
  function locate(day, explicitCity, ownCoords) {
    const places = sourceDayPlaces(source, day.fecha);
    const coords = ownCoords ?? sourceDayCoords(places) ?? tripCoords;
    const ciudad = city(explicitCity) ?? sourceDayCity(places);
    return { ...day, ...(coords ? { coords } : {}), ...(ciudad ? { ciudad } : {}) };
  }
  const seen = new Set();
  const dias = list(ficha.dias, 31).flatMap(entry => {
    const normalized = day(entry, inicio, fin, tz, legacy);
    if (!normalized || seen.has(normalized.fecha)) return [];
    seen.add(normalized.fecha);
    const imagen = dayImage(entry.imagen);
    return [locate(imagen ? { ...normalized, imagen } : normalized, entry.ciudad, coordinates(entry))];
  });
  const vuelos = tripFlights(ficha, source, inicio, fin);
  for (const { fecha } of vuelos) {
    if (!fecha || seen.has(fecha)) continue;
    seen.add(fecha);
    dias.push(locate({ fecha, tipo: 'Día', plan: [], horarios: [], tiempo: null }));
  }
  dias.sort((a, b) => a.fecha.localeCompare(b.fecha));
  const reservas = list(ficha.reservas, 24);
  const hotels = reservas.filter(item => item?.tipo === 'hotel').map(item => hotelDetails(item, inicio, fin)).filter(Boolean);
  const hotel = hotels.length === 1 ? hotels[0] : !hotels.length && legacy ? hotelDetails(ficha.hotel, inicio, fin) : null;
  const parking = reservas.filter(item => item?.tipo === 'parking');
  const enabled = {};
  for (const [key, project] of extras) {
    if ((object(ficha.extras) && Object.hasOwn(ficha.extras, key) && ficha.extras[key] === true) || (legacy && ficha.extras === undefined && key === 'utiles')) {
      const value = project(ficha);
      if (value) enabled[key] = value;
    }
  }
  return {
    inicio, fin, tz, legacy, titulo: text(ficha.titulo) ?? text(source.titulo) ?? (legacy ? 'Lisboa' : 'Guía de viaje'),
    destino: text(ficha.destino), subtitulo: text(ficha.subtitulo), grupo: text(ficha.grupo),
    personas: integer(ficha.personas, 1, 100), chips: list(ficha.chips, 8).map(item => text(item, 60)).filter(Boolean),
    tema: themes.has(ficha.tema) ? ficha.tema : (legacy ? 'lisboa' : null), extras: enabled,
    ...(tripCoords ? { coords: tripCoords } : {}),
    dias, vuelos, reservas: reservas.map(item => visit(item, inicio, fin)).filter(Boolean),
    hotel, ...(hotels.length > 1 ? { hoteles: hotels } : {}),
    parking: (parking.length === 1 ? parkingDetails(parking[0], inicio, fin) : null) ??
      (legacy ? parkingDetails(ficha.parking, inicio, fin) : null)
  };
}

export function itinerary(trip, fecha) {
  const dentro = fecha >= trip.inicio && fecha <= trip.fin;
  const activo = dentro ? trip.dias.find(day => day.fecha === fecha) ?? null : null;
  return { dentro, activo };
}

export function selectDay(trip, search, now = new Date(), pathname = '/viajes/ficha/') {
  const hoy = localDate(trip.tz, now);
  const requested = isTodayMode(pathname, search) ? null : requestedDate(search);
  const manual = requested ? itinerary(trip, requested).activo : null;
  const { dentro, activo } = itinerary(trip, hoy);
  return { hoy, dentro, manual: !!manual, dia: manual ?? activo ?? trip.dias[0] ?? null };
}

// Solo la ficha ya proyectada y los detalles de esa misma fecha.
export function eventosDia(data, { fecha, horarios = [] }, { reservas, vuelos }) {
  if (!validDate(fecha)) return [];
  const tz = timeZone(data.tz), eventos = [];
  function addCivil(titulo, hora, zona = null) {
    const instante = civilInstant(zona === 'hora de Madrid' ? MADRID : tz, fecha, time(hora));
    if (instante) eventos.push({ titulo, hora, zona, instante });
  }
  for (const { actividad, hora, zona } of horarios) addCivil(actividad, hora, zona);
  for (const { tipo, nombre, hora } of reservas) addCivil(`${tipo} · ${nombre}`, hora);
  for (const { codigo, salida, tz_origen } of vuelos) {
    const instante = isoInstant(salida);
    if (!instante) continue;
    const origen = timeZone(tz_origen, null);
    eventos.push({ titulo: `Salida del vuelo ${codigo}`, instante,
      hora: origen ? clockText(origen, new Date(instante)) : instante.slice(11, 16),
      zona: origen ?? (instante.endsWith('Z') ? 'UTC' : `UTC${instante.slice(-6)}`) });
  }
  // El orden estable conserva horarios, reservas y vuelos en los empates.
  return eventos.sort((a, b) => Date.parse(a.instante) - Date.parse(b.instante));
}

export function proximoEvento(eventos, now) {
  return eventos.find(evento => Date.parse(evento.instante) > +now) ?? null;
}

export const dayPickerLayout = days => days.length > 4 ? 'strip' : 'grid';

export function showDayCities(days) {
  return dayPickerLayout(days) === 'strip' &&
    new Set(days.flatMap(day => day.ciudad ? [day.ciudad.toLocaleLowerCase('es')] : [])).size > 1;
}

export function adjacentDays(days, fecha) {
  const index = days.findIndex(day => day.fecha === fecha);
  return index < 0 ? [null, null] : [days[index - 1]?.fecha ?? null, days[index + 1]?.fecha ?? null];
}
