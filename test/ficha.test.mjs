import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { claimedCasaToken, parentCasa, readTravelDoc, viajeCasaToken } from '../viajes/access.mjs';
import { civilInstant, clockText, madridDifference, sameOffset, sortSchedule, timeZone } from '../viajes/ficha/clock.mjs';
import { address, adjacentDays, dayPickerLayout, guideLinks, hotelCoversNight, mapsHref, resolveTrip, routeTrip, selectDay, selectTrip, showDayCities } from '../viajes/ficha/logic.mjs';
import { applyHeroTheme } from '../viajes/ficha/shell.mjs';
import { airportMilestone, FLIGHTAWARE, flightCountdown, flightLine, FR24, needsConfirm } from '../viajes/ficha/flight.mjs';
import { fetchForecast, forecastText, weatherResult } from '../viajes/ficha/weather.mjs';
import { compartir, detallesDia, textoDia } from '../viajes/ficha/compartir.mjs';
import { natasMessage, natasStore } from '../viajes/ficha/natas.mjs';

const inicio = '2032-04-04', fin = '2032-04-06';
const trip = (id, fields = {}) => ({ id, inicio, fin, ficha: { activa: true }, ...fields });
const doc = (...viajes) => ({ schema_version: 1, viajes });

test('ciudad por día: prioridad, límites, estancias por fecha y vuelos sin plan', () => {
  const dates = ['2032-04-04', '2032-04-05', '2032-04-06', '2032-04-07', '2032-04-08', '2032-04-09'];
  const [a, b, c, d, e, f] = dates;
  const ficha = { activa: true, dias: [
    { fecha: a, ciudad: '  São  Tomé  ' }, { fecha: b, ciudad: 'Localizador QWERTY' },
    { fecha: c, ciudad: 'Z'.repeat(41) }, { fecha: d, ciudad: 'Ciudad\u202e' }, { fecha: f, ciudad: '12 euros' }
  ], vuelos: [{ fecha: e, codigo: 'ZZ42' }] };
  const source = { fin: f, dias: [{ fecha: a, nombre: 'No prioritaria' },
    { fecha: b, nombre: 'Ref. de reserva', donde: 'Lago Verde', label: 'No prioritaria' },
    { fecha: c, label: 'Villa de Papel' }, { fecha: d, label: 'https://example.test/no' }],
  estancias: [{ desde: d, hasta: e, nombre: 'Bahía Azul' }], lugar_principal: { lat: 1, lon: 2, nombre: 'Base general' } };
  for (const [id, input] of [['papel', trip('papel', { ...source, ficha })], ['lisboa', {
    ...source, id: 'lisboa', inicio, ficha_lisboa: { ...ficha, dias: ficha.dias.map(day => ({ ...day, tipo: 'centro' })) }
  }]]) {
    const data = selectTrip(doc(input), id);
    assert.deepEqual(data.dias.map(day => day.ciudad), ['São Tomé', 'Lago Verde', 'Villa de Papel', 'Bahía Azul', 'Bahía Azul', undefined]);
    assert.equal(data.dias[4].plan.length, 0);
    assert.equal(showDayCities(data.dias), true);
    assert.equal(showDayCities(data.dias.slice(0, 4)), false);
  }
  assert.equal(showDayCities(dates.map((fecha, i) => ({ fecha, ciudad: [undefined, 'Ciudad', 'ciudad'][i % 3] }))), false);
  assert.equal(showDayCities(dates.map(fecha => ({ fecha }))), false);
});

test('noche de hotel: rangos civiles, entrada o fecha única, sin deducir por número de noches', () => {
  const next = '2032-04-05';
  const checks = [
    [{ fecha_entrada: inicio, fecha_salida: fin }, [true, true, false]],
    [{ fecha_entrada: next }, [false, true, false]],
    [{ fecha: fin }, [false, false, true]],
    [{ fecha_salida: fin }, [false, false, false]],
    [{ fecha_entrada: inicio, fecha_salida: inicio }, [false, false, false]],
    [{ fecha_entrada: fin, fecha_salida: inicio }, [false, false, false]],
    [{ fecha_entrada: inicio, fecha_salida: '2032-02-31' }, [false, false, false]],
    [{ noches: 2 }, [false, false, false]],
    [null, [false, false, false]]
  ];
  for (const [hotel, expected] of checks) {
    assert.deepEqual([inicio, next, fin].map(fecha => hotelCoversNight(hotel, fecha)), expected);
  }
  assert.equal(hotelCoversNight({ fecha: '2032-02-31' }, '2032-02-31'), false);
  const reservas = [{ tipo: 'hotel', nombre: 'Papel', fecha: inicio, direccion: ' Calle de Papel １ ' },
    { tipo: 'hotel', nombre: 'Lago', fecha_entrada: next, fecha_salida: fin, direccion: 'fake@example.test' },
    { tipo: 'hotel', fecha_entrada: fin, fecha_salida: inicio }, { tipo: 'comida', nombre: 'Comida de papel', fecha: next }];
  const data = selectTrip(doc(trip('papel', { ficha: { activa: true, reservas } })), 'papel');
  assert.equal(data.hotel, null);
  assert.deepEqual(data.hoteles.map(hotel => [hotel.nombre, hotel.direccion]), [['Papel', 'Calle de Papel 1'], ['Lago', null]]);
  assert.deepEqual(data.hoteles.filter(hotel => hotelCoversNight(hotel, next)).map(hotel => hotel.nombre), ['Lago']);
  assert.deepEqual(data.reservas.map(item => item.tipo), ['Comida']);
  const legacy = selectTrip(doc({ id: 'lisboa', inicio, fin, ficha_lisboa: { hotel: { fecha: next } } }), 'lisboa');
  assert.equal(hotelCoversNight(legacy.hotel, next), true);
});

test('dirección copiable y enlace usan la misma dirección filtrada', () => {
  assert.equal(address('  Calle de Papel １  '), 'Calle de Papel 1');
  assert.equal(new URL(mapsHref('  Calle de Papel １  ')).searchParams.get('query'), 'Calle de Papel 1');
  for (const value of ['<b>Texto</b>', 'https://example.test', 'fake@example.test', 'Localizador QWERTY', '12 €', 'Calle?']) {
    assert.equal(address(value), null);
    assert.equal(mapsHref(value), null);
  }
});

test('selector: umbral de cuatro días y vecinos sobre días disponibles, no sobre fechas consecutivas', () => {
  const dates = ['2032-04-04', '2032-04-06', '2032-04-08', '2032-04-11', '2032-04-12'];
  const days = dates.map(fecha => ({ fecha }));
  for (const size of [0, 1, 2, 3, 4, 5]) assert.equal(dayPickerLayout(days.slice(0, size)), size === 5 ? 'strip' : 'grid');
  for (const [index, fecha] of dates.entries()) {
    assert.deepEqual(adjacentDays(days, fecha), [dates[index - 1] ?? null, dates[index + 1] ?? null]);
  }
  for (const fecha of [undefined, '2032-04-05']) assert.deepEqual(adjacentDays(days, fecha), [null, null]);
  assert.deepEqual(adjacentDays([days[0]], dates[0]), [null, null]);
  assert.deepEqual(adjacentDays([], dates[0]), [null, null]);
});

test('relojes: destinos con horas distintas, iguales con otra zona, y medianoche', () => {
  const now = new Date('2032-04-03T18:30Z');
  assert.equal(clockText('Asia/Kolkata', now), '00:00');
  assert.equal(clockText('Europe/Madrid', now), '20:30');
  assert.equal(sameOffset('Asia/Kolkata', 'Europe/Madrid', now), false);
  assert.equal(sameOffset('Europe/Madrid', 'Europe/Paris', now), true);
  assert.equal(civilInstant('Europe/Madrid', '2032-10-31', '02:30'), null);
});

test('tiempo: prioridad de coordenadas, solo se envían números y huso, y vuelta al texto guardado', async () => {
  const next = '2032-04-05';
  const ficha = { activa: true, lat: 1, lon: 2, nombre: 'Zona base', dias: [
    { fecha: inicio, lat: 0, lon: 3, tiempo: 'Cielo cubierto' }, { fecha: next, lat: '4', lon: 5 }, { fecha: fin }
  ] };
  const dia = { fecha: next, latitud: 4, longitud: 5, donde: 'Ciudad ficticia' };
  const principal = { latitud: 8, longitud: 9, label: 'Área urbana' };
  const parse = ficha => selectTrip(doc(trip('papel', { ficha, dias: [dia], lugar_principal: principal })), 'papel');
  const data = parse(ficha);
  assert.deepEqual(data.dias.map(day => day.coords), [
    { lat: 0, lon: 3, nombre: null }, { lat: 4, lon: 5, nombre: 'Ciudad ficticia' }, { lat: 1, lon: 2, nombre: 'Zona base' }
  ]);
  assert.deepEqual(parse({ ...ficha, lat: 91 }).coords, { lat: 8, lon: 9, nombre: 'Área urbana' });
  assert.ok(selectTrip(doc(trip('papel', { dias: {}, ficha })), 'papel'));
  const coords = data.dias[0].coords;
  const payload = { current: { temperature_2m: 17.1, time: `${inicio}T09:00` }, daily: {
    time: [inicio, next], weather_code: [3, 80], temperature_2m_max: [20, 22], temperature_2m_min: [10, 11], precipitation_probability_max: [0, 60]
  } };
  assert.equal(await fetchForecast(coords, 'Asia/Kolkata', { request: async (url, opts) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin + parsed.pathname, 'https://api.open-meteo.com/v1/forecast');
    assert.equal(parsed.searchParams.get('latitude'), '0');
    assert.equal(parsed.searchParams.get('longitude'), '3');
    assert.equal(parsed.searchParams.get('timezone'), 'Asia/Kolkata');
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.referrerPolicy, 'no-referrer');
    return { ok: true, json: async () => payload };
  } }), payload);
  assert.equal(forecastText(payload, { fecha: inicio, hoy: inicio }), 'Ahora 17 °C · nuboso · máx 20 °C · mín 10 °C · lluvia 0%');
  assert.equal(forecastText(payload, { fecha: next, hoy: inicio }), 'chubascos · máx 22 °C · mín 11 °C · lluvia 60%');
  assert.equal(await fetchForecast(coords, 'UTC', { request: async () => { throw new Error('red'); } }), null);
  for (const [location, response, date] of [[null, payload, inicio], [coords, null, inicio], [coords, payload, fin]]) {
    assert.deepEqual(weatherResult({ coords: location, payload: response, saved: 'Cielo cubierto', fecha: date, hoy: inicio }),
      { text: 'Cielo cubierto', live: false });
  }
});

test('vuelos del día: ficha simple y JSON estructurado, horarios, enlaces y confirmación', () => {
  const next = '2032-04-05';
  const raw = { codigo: 'ZZ42', origen: 'AAA', destino: 'BBB', salida: `${inicio}T01:00+02:00`, llegada: `${inicio}T08:30+05:30`,
    tz_origen: 'Europe/Madrid', tz_destino: 'Asia/Kolkata', antelacion_min: 90, quien: 'No compartir', puerta: 'Reserva PRIVADO' };
  const ficha = { activa: true, dias: [{ fecha: inicio }, { fecha: fin }], vuelos: [
    { codigo: 'ZZ42', fecha: inicio, salida: { aeropuerto: 'AAA', hora: '01:00' } },
    { codigo: 'ZZ79', fecha: next, salida: { aeropuerto: 'BBB', hora: '12:00' }, destino: 'AAA' },
    { ...raw, codigo: 'ZZ22', fecha: '2032-02-31' }
  ] };
  const data = selectTrip(doc(trip('papel', { ficha, dias: [{ fecha: inicio, vuelos: [raw] }], vuelos: [raw] })), 'papel');
  const [vuelo] = detallesDia(data, inicio).vuelos;
  assert.deepEqual(data.vuelos.map(f => f.codigo), ['ZZ42', 'ZZ79']);
  assert.equal(needsConfirm(vuelo), false);
  assert.equal(flightCountdown(vuelo.salida, vuelo.llegada, new Date('2032-04-03T22:30Z')), 'Faltan 30 min');
  assert.match(airportMilestone(vuelo), /3 abr.*23:30.*GMT\+2/u);
  assert.match(flightLine(vuelo), /ZZ42 · AAA → BBB · Salida .*01:00.*GMT\+2.*Llegada .*08:30.*GMT\+5:30/u);
  assert.equal(FR24(vuelo.codigo), 'https://www.flightradar24.com/ZZ42');
  assert.equal(FLIGHTAWARE(vuelo.codigo), 'https://www.flightaware.com/live/flight/ZZ42');
  assert.equal(selectDay(data, `?fecha=${next}`).dia.fecha, next);
  assert.match(flightLine(detallesDia(data, next).vuelos[0]), /Confirmar en la app/u);
  assert.deepEqual(detallesDia(data, fin).vuelos, []);
  assert.doesNotMatch(JSON.stringify(data), /PRIVADO|No compartir/u);
});

test('compartir y CLI local producen el mismo texto filtrado y respetan el ámbito', async t => {
  const payload = doc(trip('papel', { privado: true, ficha: { activa: true, destino: 'Ciudad de Papel', grupo: 'No incluir',
    dias: [{ fecha: inicio, tipo: 'visita', plan: ['Paseo', 'https://example.test', 'Localizador QWERTY', '12 €'],
      horarios: [{ hora: '10:00', zona: 'madrid', actividad: 'Entrada al museo' }], tiempo: 'Cielo cubierto', manana: 'Jardín' }],
    vuelos: [{ codigo: 'ZZ42', fecha: inicio, origen: 'AAA', destino: 'BBB', quien: 'No incluir' }, { codigo: 'ZZ87', fecha: fin }],
    reservas: [{ nombre: 'Museo de Papel', tipo: 'entrada', fecha: inicio, hora: '10:15', hasta: '10:30', direccion: 'Calle de Papel 1', pnr: 'QWERTY' }]
  } }));
  const data = selectTrip(payload, 'papel', true);
  const text = textoDia(data, data.dias[0]);
  assert.match(text, /2032-04-04\nCiudad de Papel\nTiempo: Cielo cubierto\nVuelos\n- ZZ42/u);
  assert.match(text, /Paseo\nHorarios\n- 10:00 \(hora de Madrid\) Entrada al museo\nReservas\n- Entradas · Museo de Papel · 10:15–10:30\nMañana: Jardín/u);
  assert.doesNotMatch(text, /QWERTY|Calle de Papel|https|€|No incluir|ZZ87/u);
  const directory = await mkdtemp(join(tmpdir(), 'ficha-cli-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'ejemplo.json');
  await writeFile(file, JSON.stringify(payload), { mode: 0o600 });
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/ficha-compartir.mjs', import.meta.url)),
    '--file', file, '--viaje', 'papel', ...args], { encoding: 'utf8' });
  const ok = run('--casa', '--fecha', inicio);
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout, `${text}\n`);
  for (const bad of [run('--fecha', inicio), run('--casa', '--fecha', '2032-02-31')]) {
    assert.equal(bad.status, 1);
    assert.equal(bad.stdout, '');
    assert.doesNotMatch(bad.stderr, /QWERTY|ejemplo\.json/u);
  }
  const copies = [], shares = [];
  const clipboard = { writeText: async value => copies.push(value) };
  assert.equal(await compartir(text, { navigator: { share: async value => shares.push(value), clipboard } }), 'share');
  assert.equal(await compartir(text, { navigator: { share: async () => { throw { name: 'AbortError' }; }, clipboard } }), 'cancel');
  assert.equal(await compartir(text, { navigator: { clipboard } }), 'clipboard');
  assert.deepEqual(copies, [text]);
  assert.deepEqual(shares, [{ text }]);
});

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

test('natas exige la bandera booleana y el ID Lisboa; no proyecta identidades ni documentos', () => {
  const fake = '<style>body{display:none}</style>';
  const ficha = { activa: true, tema: 'lisboa', participantes: ['Nombre Ficticio'], identidad: 'Identidad ficticia',
    documentos: { pasaporte: 'Documento ficticio' }, css: fake, html: fake,
    dias: [{ fecha: inicio, plan: ['Paseo', 'Pasaporte ficticio', 'Participantes: Nombre Ficticio', 'Identidad: Nombre Ficticio', fake] }] };
  for (const id of ['lisboa', 'india', 'otro']) {
    for (const natas of [undefined, false, 'true', 1, { activo: true }, true]) {
      const data = selectTrip(doc(trip(id, { ficha: { ...ficha, extras: { natas, participantes: true, identidad: true } } })), id);
      assert.deepEqual(data.extras, id === 'lisboa' && natas === true ? { natas: true } : {});
      assert.deepEqual(data.dias[0].plan, ['Paseo']);
      assert.doesNotMatch(JSON.stringify(data), /identidad|Ficticio|ficticio|pasaporte|participantes|style/iu);
    }
  }
  const legacy = { id: 'lisboa', inicio, fin, ficha_lisboa: { extras: { natas: true } } };
  assert.deepEqual(selectTrip(doc(legacy), 'lisboa').extras, { natas: true });
  assert.deepEqual(selectTrip(doc({ ...legacy, ficha: { activa: true } }), 'lisboa').extras, {});
});

const keys = { p1: 'campo_1', p2: 'campo_2', p3: 'campo_3', p4: 'campo_4' };

test('natas: las etiquetas privadas se proyectan solo para Lisboa activa y solo por clave propia', () => {
  const defaults = { p1: 'Participante 1', p2: 'Participante 2', p3: 'Participante 3', p4: 'Participante 4' };
  function read(labels, legacy = false, natas = true, id = 'lisboa', claves_natas = keys) {
    const ficha = { activa: true, extras: { natas }, claves_natas, etiquetas_natas: labels,
      dias: [{ fecha: inicio, tipo: 'llegada', plan: 'Paseo' }] };
    return selectTrip(doc({ id, inicio, fin, [legacy ? 'ficha_lisboa' : 'ficha']: ficha }), id);
  }
  for (const legacy of [false, true]) {
    for (const value of [undefined, null, [], 'Cometa', 1]) assert.deepEqual(read(value, legacy).natasLabels, defaults);
    const labels = Object.assign(Object.create({ campo_4: 'Heredada' }), JSON.parse(
      '{"campo_1":"  Brújula  ","campo_2":"<img src=x>","campo_3":"  Cometa 2  ","__proto__":"Ignorada","sobra":"Ignorada"}'));
    const projected = read(labels, legacy);
    assert.deepEqual(projected.natasLabels, { ...defaults, p1: 'Brújula', p3: 'Cometa 2' });
    assert.deepEqual(projected.natasKeys, keys);
    assert.doesNotMatch(textoDia(projected, projected.dias[0]), /Brújula|Cometa|Participante|campo_/u);
    for (const invalid of ['', '   ', true, {}, ['Cometa'], 'A'.repeat(33), 'ﷺ'.repeat(9), 'A\n', 'A\u202e', 'A\u034f', 'https://example.test', '＜b＞']) {
      assert.deepEqual(read({ campo_1: invalid }, legacy).natasLabels, defaults);
    }
    assert.equal(read({ campo_1: 'A'.repeat(32) }, legacy).natasLabels.p1, 'A'.repeat(32));
    assert.equal(read(labels, legacy, false).natasLabels, undefined);
    assert.equal(read(labels, legacy, false).natasKeys, undefined);
    const pending = read(labels, legacy, true, 'lisboa', null);
    assert.equal(pending.natasKeys, null);
    assert.deepEqual(pending.natasLabels, defaults);
  }
  assert.equal(read({ campo_1: 'Cometa' }, false, true, 'india').natasLabels, undefined);
  assert.equal(read({ campo_1: 'Cometa' }, false, true, 'india').natasKeys, undefined);
});

test('natas: un mapa ausente, incompleto, duplicado o inseguro falla antes de abrir el SDK', () => {
  const api = { doc: () => assert.fail('No debe abrir el SDK con configuración inválida') };
  for (const invalid of [undefined, null, [], { p1: keys.p1 }, { ...keys, p5: 'campo_5' },
    { ...keys, p2: keys.p1 }, Object.assign(Object.create({ p4: keys.p4 }), { p1: keys.p1, p2: keys.p2, p3: keys.p3, otra: 'extra' }),
    ...['', 'a.b', 'a\n', ' x', 'updatedAt', '__proto__', 'constructor', 'prototype', 'a'.repeat(65), 2].map(p4 => ({ ...keys, p4 }))]) {
    assert.throws(() => natasStore(api, {}, () => true, invalid), { code: 'missing-config' });
  }
});

test('natas: suscripción solo confirmada y transacción reintentada con la versión más reciente', async () => {
  const path = 'viajes_contadores/lisboa_natas', db = {}, timestamp = Symbol('serverTimestamp');
  const zero = { campo_1: 0, campo_2: 0, campo_3: 0, campo_4: 0 };
  const snapshot = (data, metadata = {}) => ({ exists: () => !!data, data: () => data, metadata });
  const attempts = [], commits = [], events = [];
  let allowed = true, saved, notify, watchError, concurrent;
  const store = natasStore({
    doc: (instance, collection, id) => { assert.equal(instance, db); return `${collection}/${id}`; },
    onSnapshot(ref, opts, next, error) {
      assert.equal(ref, path);
      assert.deepEqual(opts, { includeMetadataChanges: true });
      notify = next; watchError = error;
      return () => events.push('unsubscribe');
    },
    async runTransaction(instance, callback) {
      assert.equal(instance, db);
      const tx = {
        get: async ref => { assert.equal(ref, path); return snapshot(saved); },
        set: (ref, next, options) => {
          assert.equal(ref, path);
          assert.deepEqual(options, saved ? { merge: true } : undefined);
          attempts.push({ ...Object.fromEntries(Object.keys(zero).map(key => [key, saved ? saved[key] + next[key].increment : next[key]])),
            updatedAt: next.updatedAt });
        }
      };
      await callback(tx);
      if (concurrent) { saved = concurrent; concurrent = null; await callback(tx); }
      saved = attempts.at(-1);
      commits.push(saved);
    }, increment: increment => ({ increment }), serverTimestamp: () => timestamp
  }, db, () => allowed, { p4: keys.p4, p2: keys.p2, p3: keys.p3, p1: keys.p1 });
  const unsubscribe = store.watch({ ready: next => events.push(next), offline: () => events.push('offline'),
    error: cause => events.push(natasMessage(cause)) });
  notify(snapshot(null, { fromCache: true }));
  notify(snapshot(zero, { hasPendingWrites: true }));
  notify(snapshot({ ...zero, campo_1: '0' }));
  notify(snapshot({ ...zero, identidad: 'no admitir' }));
  watchError({ code: 'permission-denied' });
  unsubscribe();
  assert.deepEqual(events, ['offline', 'El contador tiene datos no válidos.', { p1: 0, p2: 0, p3: 0, p4: 0 },
    'Sin permiso para el contador. Puede que la regla aún no esté publicada.', 'unsubscribe']);
  await assert.rejects(() => store.change('p1', -1), { code: 'count-limit' });
  await store.change('p1', 1);
  assert.deepEqual(saved, { ...zero, campo_1: 1, updatedAt: timestamp });
  await store.change('p1', -1);
  assert.deepEqual(saved, { ...zero, updatedAt: timestamp });
  concurrent = { ...zero, campo_2: 1 };
  await store.change('all', 1);
  assert.deepEqual(attempts.at(-2), { campo_1: 1, campo_2: 1, campo_3: 1, campo_4: 1, updatedAt: timestamp });
  assert.deepEqual(saved, { campo_1: 1, campo_2: 2, campo_3: 1, campo_4: 1, updatedAt: timestamp });
  saved = { ...zero, campo_4: 500 };
  await assert.rejects(() => store.change('all', 1), { code: 'count-limit' });
  saved = { p1: 4, p2: 3, p3: 2, p4: 1 };
  await assert.rejects(() => store.change('p1', 1), { code: 'invalid-counts' });
  assert.deepEqual(saved, { p1: 4, p2: 3, p3: 2, p4: 1 });
  assert.throws(() => store.change('campo_1', 1), { code: 'invalid-action' });
  assert.throws(() => store.change('participantes', 1), { code: 'invalid-action' });
  allowed = false;
  assert.throws(() => store.change('p2', 1), { code: 'unauthenticated' });
  assert.equal(commits.length, 3);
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
