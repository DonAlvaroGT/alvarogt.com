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
const blocked = /(?:[\p{Sc}@<>]|\bhttps?:|\bwww\.|\b(?:euros?|eur|precios?|importes?|localizador(?:es)?|reservas?|compras?|confirmaci[oó]n|qr|cvc|iban|contraseñas?|veh[ií]culos?|coches?|modelos?|matr[ií]culas?|movilidad|silla de ruedas|discapacidad|andador|muletas|minusval[ií]a)\b|\d{5,}|\b\d+[,.]\d{2}\b)/u;
const allowed = /^[\p{L}\p{M}\d .,;:·'’()ºª–&/\-]+$/u;
function text(value, limit = 100) {
  if (typeof value !== 'string' || value.length > limit || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
  const clean = value.normalize('NFKC').trim();
  const lower = clean.toLocaleLowerCase('es');
  const suspicious = clean.match(/\b[A-Z0-9]{5,}\b/giu)?.some(word => /\d/u.test(word));
  return clean && allowed.test(clean) && !blocked.test(lower) && !suspicious ? clean : null;
}
const time = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(value) ? value : null;
const code = (value, regex) => typeof value === 'string' && regex.test(value) ? value : null;

function day(value, inicio, fin) {
  if (!object(value)) return null;
  const fecha = validDate(value.fecha);
  const tipo = kinds.get(value.tipo);
  if (!fecha || fecha < inicio || fecha > fin || !tipo) return null;
  const plan = list(value.plan, 24).flatMap(item => {
    if (!object(item)) return [];
    const actividad = text(item.actividad, 180);
    if (!actividad) return [];
    const hora = item.zona === undefined || zones.has(item.zona) ? time(item.hora) : null;
    return [{ actividad, hora, zona: hora && item.zona === 'madrid' ? zones.get('madrid') : null }];
  });
  return { fecha, tipo, plan };
}

function flight(value) {
  if (!object(value)) return null;
  const codigo = code(value.codigo, /^(?:[A-Z]{2}|[A-Z]\d|\d[A-Z])\d{1,4}[A-Z]?$/u);
  const leg = part => {
    const aeropuerto = code(part?.aeropuerto, /^[A-Z]{3}$/u);
    const hora = time(part?.hora);
    return aeropuerto && hora ? { aeropuerto, hora } : null;
  };
  const salida = leg(value.salida), llegada = leg(value.llegada);
  return codigo && salida && llegada ? { codigo, salida, llegada } : null;
}

export function selectLisboa(payload) {
  if (payload?.schema_version !== 1 || !Array.isArray(payload.viajes)) return null;
  const matches = payload.viajes.filter(trip => trip?.id === 'lisboa');
  if (matches.length !== 1) return null;
  const [{ inicio: from, fin: to, ficha_lisboa: ficha }] = matches;
  const inicio = validDate(from), fin = validDate(to);
  if (!inicio || !fin || inicio > fin || !object(ficha)) return null;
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
  return { dentro, activo, otros: trip.dias.filter(day => day !== activo) };
}

export function madridDifference(fecha) {
  const instant = new Date(`${fecha}T12:00:00Z`);
  const hour = timeZone => Number(new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', hourCycle: 'h23'
  }).format(instant));
  return hour('Europe/Madrid') - hour('Europe/Lisbon');
}
