import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { claimedCasaToken, parentCasa, readTravelDoc, viajeCasaToken } from '../viajes/access.mjs';
import { madridDifference, sortSchedule, timeZone } from '../viajes/ficha/clock.mjs';
import { guideLinks, mapsHref, resolveTrip, routeTrip, selectDay, selectTrip } from '../viajes/ficha/logic.mjs';
import { applyHeroTheme } from '../viajes/ficha/shell.mjs';

const inicio = '2032-04-04', fin = '2032-04-06';
const trip = (id, fields = {}) => ({ id, inicio, fin, ficha: { activa: true }, ...fields });
const doc = (...viajes) => ({ schema_version: 1, viajes });

function reader(shared, casa) {
  const calls = [];
  return { calls, read: async key => {
    calls.push(key);
    assert.ok(key === 'viajes' || key === 'viajes_casa');
    return key === 'viajes' ? shared : casa;
  } };
}

test('enlace y acceso directo exigen activa booleano; no se hace fallback de una ficha explícita', () => {
  const good = trip('bueno');
  const legacy = { id: 'lisboa', inicio, fin, ficha_lisboa: {} };
  assert.equal(guideLinks(doc(good)).get(good), '/viajes/ficha/?viaje=bueno');
  assert.ok(selectTrip(doc(legacy), 'lisboa')?.legacy);
  assert.equal(selectTrip(doc({ ...legacy, ficha: { activa: true } }), 'lisboa')?.legacy, false);
  for (const ficha of [null, [], {}, true, { activa: false }, { activa: 'true' }, { activa: 1 }]) {
    const shared = doc(trip('bueno', { ficha }), { ...legacy, ficha });
    assert.equal(guideLinks(shared).size, 0);
    assert.equal(selectTrip(shared, 'bueno'), null);
    assert.equal(selectTrip(shared, 'lisboa'), null);
  }
  assert.equal(selectTrip(doc({ ...legacy, ficha_lisboa: { activa: false } }), 'lisboa'), null);
  assert.equal(selectTrip(doc({ ...legacy, id: 'otro' }), 'otro'), null);
});

test('el selector solo acepta un id canónico; ni la ruta ni los parámetros eligen un documento', () => {
  const fiche = search => routeTrip('/viajes/ficha/', search);
  assert.equal(fiche('?viaje=plan-ejemplo&fecha=2032-04-05&doc=viajes_casa'), 'plan-ejemplo');
  for (const search of ['', '?viaje=', '?viaje=A', '?viaje=a%0A', '?viaje=a%20', '?viaje=a%2Fb', '?viaje=%252f',
    '?viaje=a&viaje=a', '?viaje=a&v%69aje=b', '?viaje=viajes_casa', '?viaje=--', `?viaje=${'a'.repeat(97)}`]) {
    assert.equal(fiche(search), null, search);
  }
  assert.equal(routeTrip('/viajes/lisboa/', '?fecha=2032-04-05'), 'lisboa');
  assert.equal(routeTrip('/viajes/lisboa/', '?viaje=casa'), null);
  assert.equal(routeTrip('/viajes/ficha/otro/', '?viaje=a'), null);
});

test('familia no lee Casa: indistinguibles el privado, el ausente y el documento denegado', async () => {
  const house = doc(trip('solo-casa', { privado: true }));
  for (const [shared, id] of [[doc(), 'solo-casa'], [doc(), 'no-existe'], [null, 'solo-casa'],
    [doc(trip('solo-casa', { privado: true })), 'solo-casa']]) {
    const mock = reader(shared, house);
    assert.equal(await resolveTrip({ read: mock.read, id }), null);
    assert.deepEqual(mock.calls, ['viajes']);
  }
  const mock = reader(doc(), house);
  assert.equal(await resolveTrip({ read: mock.read, id: 'x/y', casa: true }), null);
  assert.deepEqual(mock.calls, []);
});

test('Casa no sombrea IDs reservados; solo lee el segundo documento tras una ausencia válida', async () => {
  const shared = trip('igual', { titulo: 'Público ficticio' });
  const casa = trip('igual', { privado: true, titulo: 'Casa ficticio' });
  const privateDoc = doc(casa, trip('solo-casa', { visible: 'casa' }), trip('sin-marca'));
  let mock = reader(doc(shared), privateDoc);
  assert.equal((await resolveTrip({ read: mock.read, id: 'igual', casa: true })).titulo, 'Público ficticio');
  assert.deepEqual(mock.calls, ['viajes']);
  assert.deepEqual([...guideLinks(doc(shared), privateDoc).keys()], [shared, privateDoc.viajes[1]]);
  mock = reader(doc(shared), privateDoc);
  assert.ok(await resolveTrip({ read: mock.read, id: 'solo-casa', casa: true }));
  assert.deepEqual(mock.calls, ['viajes', 'viajes_casa']);
  for (const sharedDoc of [null, doc(shared, shared), doc({ ...shared, ficha: { activa: false } }), doc({ ...shared, inicio: 'mal' })]) {
    mock = reader(sharedDoc, privateDoc);
    assert.equal(await resolveTrip({ read: mock.read, id: 'igual', casa: true }), null);
    assert.deepEqual(mock.calls, ['viajes']);
  }
  assert.equal(selectTrip(doc(casa, casa), 'igual', true), null);
  assert.equal(selectTrip(privateDoc, 'sin-marca', true), null);
  const abort = new AbortController();
  assert.equal(await resolveTrip({ id: 'igual', casa: true, signal: abort.signal, read: which => {
    assert.equal(which, 'viajes'); abort.abort(); return doc();
  } }), null);
});

test('ámbito Casa exige token con claim vigente o padre Casa del mismo origen autorizado', async () => {
  const user = claims => ({ getIdTokenResult: async () => ({ claims, token: 'mock' }) });
  const adult = user({ casa: true, email_verified: true });
  assert.equal(await claimedCasaToken(adult), 'mock');
  for (const family of [undefined, user({ casa: 'true', email_verified: true }), user({ casa: true }),
    user({ casa: true, email_verified: true, childRole: 'supervised' })]) assert.equal(await claimedCasaToken(family), null);
  const location = new URL('http://localhost/viajes/ficha/');
  const parent = { location: new URL('/casa/', location), __casaAuth: { email: () => 'adult@example.test', ok: () => true, idToken: async () => 'casa' } };
  const frame = { parent };
  assert.equal(await viajeCasaToken(frame, location, null), 'casa');
  parent.location.pathname = '/otro/';
  assert.equal(parentCasa(frame, location), null);
  parent.location = new URL('https://example.test/casa/');
  assert.equal(parentCasa(frame, location), null);
  const service = { currentUser: adult };
  const pending = viajeCasaToken(frame, location, service);
  service.currentUser = null;
  assert.equal(await pending, null);
});

test('adaptador Firestore: rutas fijas, sin caché, ni detalla denegaciones/ausencias', async () => {
  const form = stringValue => ({ fields: { body: { stringValue } } });
  let code = 200, body = form(JSON.stringify(doc(trip('prueba')))), count = 0;
  const read = doc => readTravelDoc({ doc, project: 'demo-project', token: 'fake', request: async (url, opts) => {
    count++;
    assert.equal(url, 'https://firestore.googleapis.com/v1/projects/demo-project/databases/(default)/documents/casa_json/viajes');
    assert.deepEqual({ ...opts, signal: null }, { signal: null, cache: 'no-store', credentials: 'omit', headers: { Authorization: 'Bearer fake' } });
    return { status: code, json: async () => body };
  } });
  assert.deepEqual(await read('viajes'), doc(trip('prueba')));
  for (const status of [401, 403, 404, 500]) { code = status; assert.equal(await read('viajes'), null); }
  code = 200; body = form('{');
  assert.equal(await read('viajes'), null);
  assert.equal(await read('../viajes_casa'), null);
  assert.equal(count, 6);
});

test('Hoy y orden: Kolkata, diferencias de media hora y cruce de fecha en ambos sentidos', () => {
  const now = new Date('2032-04-03T19:00:00Z');
  const horarios = [{ hora: '00:20', actividad: 'Primero' }, { hora: '00:10', actividad: 'Segundo', zona: 'madrid' },
    { hora: '23:50', actividad: 'Cuarto', zona: 'madrid' }, { hora: '23:55', actividad: 'Tercero', zona: 'viaje' }];
  const payload = tz => doc(trip('ficcion', { ficha: { activa: true, tz, dias: [{ fecha: inicio, horarios }] } }));
  const india = selectTrip(payload('Asia/Kolkata'), 'ficcion');
  assert.equal(india.tz, 'Asia/Kolkata');
  assert.equal(selectDay(india, '', now).hoy, inicio);
  assert.equal(selectDay(india, '', now).dia.fecha, inicio);
  assert.deepEqual(india.dias[0].horarios.map(row => row.actividad), ['Primero', 'Segundo', 'Tercero', 'Cuarto']);
  assert.equal(madridDifference(inicio, india.tz), -210);
  const west = selectTrip(payload('Pacific/Honolulu'), 'ficcion');
  assert.deepEqual(west.dias[0].horarios.map(row => row.actividad), ['Segundo', 'Primero', 'Cuarto', 'Tercero']);
  for (const tz of [undefined, null, '+05:30', 'Asia/ Falso', 'Sin/Zona', {}]) {
    const fallback = selectTrip(payload(tz), 'ficcion');
    assert.equal(fallback.tz, 'Europe/Madrid');
    assert.equal(selectDay(fallback, '', now).hoy, '2032-04-03');
  }
  assert.equal(timeZone('UTC'), 'UTC');
});

test('orden en cambio de hora de Madrid: hueco detrás y primera ocurrencia en el pliegue', () => {
  const madrid = { hora: '02:30', zona: 'hora de Madrid' };
  const utc = { hora: '00:45', zona: null };
  assert.deepEqual(sortSchedule('2032-03-28', [madrid, utc], 'UTC'), [utc, madrid]);
  assert.deepEqual(sortSchedule('2032-10-31', [utc, madrid], 'UTC'), [madrid, utc]);
});

test('tema y extras son opt-in y los tipos y textos pasan por listas fijas', () => {
  const fake = '<img src=x onerror=alert(1)>';
  const source = ficha => selectTrip(doc(trip('ejemplo', { ficha: { activa: true, ...ficha } })), 'ejemplo');
  const util = { diferencia_horaria: true, atardecer: '20:30', url: fake };
  const candidate = source({ titulo: fake, grupo: 'persona@example.test', destino: 'Ciudad imaginaria', subtitulo: 'Paseo',
    chips: ['Primavera', 'Reserva ABC12X', fake], tema: 'constructor', util,
    extras: { utiles: 'true', contador: true, [fake]: true },
    dias: [{ fecha: inicio, tipo: fake, lugar: { direccion: 'https://example.test', nombre: 'Plaza de Papel' } }] });
  assert.equal(candidate.titulo, 'Guía de viaje');
  assert.equal(candidate.grupo, null);
  assert.deepEqual(candidate.chips, ['Primavera']);
  assert.equal(candidate.tema, null);
  assert.deepEqual(candidate.extras, {});
  assert.deepEqual(candidate.dias[0].lugar[0], { nombre: 'Plaza de Papel', descripcion: null, direccion: null });
  assert.equal(candidate.dias[0].tipo, 'Día');
  const enabled = source({ tema: 'oceano', extras: { utiles: true, contador: true }, util });
  assert.equal(enabled.tema, 'oceano');
  assert.deepEqual(enabled.extras, { utiles: { diferencia: true, amanecer: null, atardecer: '20:30', entradas: false } });
  assert.doesNotMatch(JSON.stringify(enabled), /contador|onerror/);
  assert.equal(mapsHref('Calle de Papel 1'), 'https://www.google.com/maps/search/?api=1&query=Calle%20de%20Papel%201');
});

function dayWithProse(value, lugar = value) {
  const dia = { fecha: inicio, plan: value, horarios: [{ hora: '09:30', actividad: value }], lugar };
  return selectTrip(doc(trip('ejemplo', { ficha: { activa: true, dias: [dia] } })), 'ejemplo').dias[0];
}

function assertDayProse(value, accepted) {
  const { plan, horarios, lugar } = dayWithProse(value);
  assert.deepEqual({ plan, horarios, lugar }, accepted ? {
    plan: [value], horarios: [{ hora: '09:30', actividad: value, zona: null }], lugar: value
  } : { plan: [], horarios: [], lugar: null }, value);
  assert.deepEqual(dayWithProse(value, { nombre: value, descripcion: value }).lugar, accepted ? [
    { nombre: value, descripcion: value, direccion: null }
  ] : null, value);
}

test('la prosa exige «Vuelo» para códigos IATA y conserva la excepción histórica de IB', () => {
  for (const value of ['Vuelo EY0018', 'Vuelo AI2475', 'Vuelo 6E2134', 'Vuelo EY0018 → Vuelo AI2475 → Vuelo 6E2134',
    'Vuelo AF1001', 'Vuelo: A7123B', 'Vuelo 6E1', 'Vuelo AA1', 'Código de vuelo ZZ1234A', 'İ · Vuelo AF1001', 'IB1', 'IB535', 'IB1234']) {
    assertDayProse(value, true);
  }
  for (const value of ['EY0018', 'AI2475', '6E2134', 'AF1001', 'A7123B', '6E1', 'AA1', 'IB1A',
    'Vuelo EY0018 → AI2475', 'Flight AF1001', 'Vuelos AF1001', 'Ávuelo AF1001']) {
    assertDayProse(value, false);
  }
});

test('la excepción de vuelo no tapa matrículas ni referencias que coinciden con el formato IATA', () => {
  for (const value of ['AB1234', 'AB1234A', 'X12345', 'AbC123', 'ey0018', 'Vuelo A123456', 'Vuelo: ey0018',
    'Reserva EY0018', 'Reserva: QWERTY', 'Reserva - vuelo AI2475', 'Reserva de vuelo: 6E2134',
    'Referencia: EY0018', 'Código: AI2475', 'Localizador del vuelo AI2475', 'PNR: 6E2134', 'Matrícula: EY0018',
    'Coche: Vuelo AI2475', 'Referencia: Vuelo EY0018', 'Localizador: Vuelo AI2475', 'Matrícula: Vuelo EY0018',
    'Vuelo EY0018 AB', 'Vuelo AB1234-CD', 'Vuelo 6E2134; 1234 BCD', 'AB-12-CD; Vuelo AI2475',
    'el 20 de diciembre; ab 12 cd', 'éEY0018', 'ABC1İ']) {
    assertDayProse(value, false);
  }
  assert.equal(mapsHref('Calle EY0018'), null);
  assert.equal(mapsHref('Calle Vuelo AA1'), null);
});

test('los miles sin importe pasan y los demás bloqueos se mantienen con o sin vuelo', () => {
  for (const value of ['Subida de 1.200 m', '3.500 km', 'Paseo de 1 200 m', '28042', 'reserva por TheFork']) {
    assertDayProse(value, true);
  }
  for (const value of ['1.200 euros', '1 200 USD', 'USD1.200', '1.200EUR', '1.200euros', 'Importe: 1.200',
    '1.200 rupias', '1.200 INR', 'Pago 1.200', '1 rupia', '12INR', 'Pagos 1.200', 'Cuesta 1.200', 'Tarifa 1.200', 'Tarifas 1.200',
    '1.200 €', '1,20', '1.20', '123456', '127.0.0.1', 'Correo: a@example.test', 'https://example.test',
    'Vuelo EY0018; 1.200 euros', 'Vuelo AI2475; Movilidad reducida', 'Vuelo 6E2134; <b>HTML</b>', 'Lugar\nprivado']) {
    assertDayProse(value, false);
  }
});

test('límites genéricos 800 y 400, sin truncar ni reintroducir datos protegidos', () => {
  const prose = n => 'A'.repeat(n);
  const day = { fecha: inicio, plan: [prose(800), prose(801), `${prose(795)} 20 €`], tiempo: prose(400), manana: prose(401),
    lugar: [{ descripcion: prose(800) }, { descripcion: prose(801) }],
    horarios: [{ hora: '10:00', actividad: prose(800) }, { hora: '11:00', actividad: prose(801) }] };
  const [clean] = selectTrip(doc(trip('ejemplo', { ficha: { activa: true, dias: [day] } })), 'ejemplo').dias;
  assert.deepEqual(clean.plan, [prose(800)]);
  assert.deepEqual(clean.horarios, [{ hora: '10:00', actividad: prose(800), zona: null }]);
  assert.deepEqual(clean.lugar, [{ nombre: null, descripcion: prose(800), direccion: null }]);
  assert.equal(clean.tiempo, prose(400));
  assert.equal(clean.manana, null);
});

test('el tema Lisboa es explícito salvo en el adaptador de la ficha histórica', () => {
  for (const [id, fields, expected] of [
    ['lisboa', { ficha_lisboa: {} }, 'lisboa'],
    ['lisboa', { ficha_lisboa: { tema: 'no-registrado' } }, 'lisboa'],
    ['lisboa', { ficha_lisboa: { tema: 'india' } }, 'india'],
    ['lisboa', { ficha_lisboa: {}, ficha: { activa: true } }, null],
    ['papel', { ficha: { activa: true, tema: 'lisboa' } }, 'lisboa'],
    ['papel', { ficha: { activa: true, tz: 'Europe/Lisbon' } }, null]
  ]) assert.equal(selectTrip(doc({ id, inicio, fin, ...fields }), id)?.tema, expected);
});

test('el tema india es explícito y añade su SVG decorativo estático', () => {
  for (const [id, tema, expected] of [['papel', 'india', 'india'], ['india', undefined, null],
    ['papel', 'oceano', 'oceano'], ['papel', 'India', null], ['papel', '<svg>', null]]) {
    const data = selectTrip(doc(trip(id, { ficha: { activa: true, tema } })), id);
    assert.equal(data.tema, expected);
    const artwork = {};
    const appended = [];
    const hero = { dataset: {}, append: child => appended.push(child), ownerDocument: {
      createElement(tag) {
        assert.equal(tag, 'template');
        return { content: { children: [artwork] }, set innerHTML(svg) { artwork.svg = svg.trim(); } };
      }
    } };
    applyHeroTheme(hero, data.tema);
    assert.equal(hero.dataset.theme, expected ?? undefined);
    assert.deepEqual(appended, expected === 'india' ? [artwork] : []);
    if (expected !== 'india') { assert.equal(artwork.svg, undefined); continue; }
    assert.match(artwork.svg, /^<svg [^>]+aria-hidden="true" focusable="false">[\s\S]+<\/svg>$/u);
    assert.doesNotMatch(artwork.svg, /\b(?:href|src)\s*=|url\(|<(?:image|use|script|foreignObject)\b/iu);
  }
});

test('el ejemplo ficticio del README conserva su proyección completa', () => {
  const readme = readFileSync(new URL('../viajes/README.md', import.meta.url), 'utf8');
  const example = JSON.parse(readme.match(/<!-- ficha-generica:inicio -->\n```json\n([\s\S]+?)\n```\n<!-- ficha-generica:fin -->/u)[1]);
  assert.deepEqual(selectTrip(example, 'ciudad-de-papel'), {
    inicio: '2032-04-04', fin: '2032-04-06', tz: 'Asia/Kolkata', legacy: false, titulo: 'Paseo de papel',
    destino: 'Ciudad de Papel', subtitulo: 'Una visita imaginaria', grupo: 'Grupo de ejemplo', personas: 3,
    chips: ['Primavera'], tema: 'india', extras: { utiles: { diferencia: true, amanecer: null, atardecer: null, entradas: false } },
    dias: [{ fecha: '2032-04-04', tipo: 'Visita', plan: ['Paseo por la plaza.'],
      horarios: [{ actividad: 'Encuentro en el museo', hora: '09:30', zona: null }, { actividad: 'Llamar a casa', hora: '08:00', zona: 'hora de Madrid' }],
      tiempo: 'Cielo cubierto', lugar: [{ nombre: 'Museo de Papel', descripcion: 'Maquetas en el patio.', direccion: 'Calle de Papel 1' }], manana: 'Visita al jardín.' }],
    vuelos: [], reservas: [], hotel: null, parking: null
  });
});
