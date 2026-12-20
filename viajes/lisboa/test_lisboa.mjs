import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveDate, identifyLisboaTrip, itinerary, lisboaCardHref, madridDifference, readLisboaDocument, selectLisboa, validDate } from './logic.mjs';
import { mergeViajes } from '../logic.mjs';

const payload = ficha => ({ schema_version: 1, viajes: [
  { id: 'otro', inicio: '2032-04-04', fin: '2032-04-06' },
  { id: 'lisboa', inicio: '2032-04-04', fin: '2032-04-06', ficha_lisboa: ficha }
] });

const dias = [
  { fecha: '2032-04-06', tipo: 'vuelta' },
  { fecha: '2032-04-04', tipo: 'llegada' },
  { fecha: '2032-04-05', tipo: 'belem', plan: [
    { actividad: 'Paseo', hora: '09:15' },
    { actividad: 'Llamar a casa', hora: '18:30', zona: 'madrid' },
    { actividad: 'Descanso', hora: '25:01', zona: 'otra' }
  ] }
];

test('la fecha local es la de Lisboa, también al cambiar a horario de verano', () => {
  assert.equal(effectiveDate('', new Date('2032-04-03T23:10:00Z')), '2032-04-04');
  assert.equal(effectiveDate('', new Date('2032-01-03T23:10:00Z')), '2032-01-03');
  assert.equal(madridDifference('2032-04-04'), 1);
  assert.equal(madridDifference('2032-01-04'), 1);
});

test('override estricto: fecha real, formato canónico y parámetro único', () => {
  const now = new Date('2032-01-05T00:00:00Z');
  assert.equal(effectiveDate('?fecha=2032-02-29', now), '2032-02-29');
  for (const search of ['?fecha=2031-02-29', '?fecha=2032-04-31', '?fecha=2032-4-04',
    '?fecha=2032-04-04%0A', '?fecha=2032-04-04T00:00:00Z', '?fecha=2032-04-04&fecha=2032-04-05']) {
    assert.equal(effectiveDate(search, now), '2032-01-05');
  }
  assert.equal(validDate(null), null);
});

test('identidad exacta, única y compatible con el cuerpo compartido', () => {
  const body = payload({ dias });
  assert.equal(selectLisboa(body).dias.length, 3);
  assert.equal(selectLisboa({ ...body, schema_version: 2 }), null);
  assert.equal(selectLisboa({ ...body, viajes: [...body.viajes, body.viajes[1]] }), null);
  assert.equal(selectLisboa({ ...body, viajes: [{ ...body.viajes[1], id: 'lisboa-otra' }] }), null);
  assert.equal(selectLisboa(payload(null)), null);
});

test('enlace local solo para el viaje identificado en el documento compartido, con o sin ficha', () => {
  const shared = payload({ dias });
  const privateDoc = payload({ dias });
  const [other, lisboa] = shared.viajes;
  other.titulo = 'Lisboa';
  lisboa.detalle = 'https://example.test/no-usar';
  const source = identifyLisboaTrip(shared).source;
  assert.deepEqual(mergeViajes(shared, privateDoc).viajes.map(card => lisboaCardHref(source, card)), [null, '/viajes/lisboa/']);
  assert.equal(lisboaCardHref(source, privateDoc.viajes[1]), null);
  for (const ficha of [undefined, null, [], {}]) {
    const body = payload(ficha);
    assert.equal(lisboaCardHref(identifyLisboaTrip(body).source, body.viajes[1]), '/viajes/lisboa/');
  }
  for (const bad of [{ ...shared, viajes: [lisboa, lisboa] }, { ...shared, viajes: [other] },
    { ...shared, viajes: [{ ...lisboa, fin: '2032-04-31' }] }, { ...shared, schema_version: 2 }]) {
    assert.equal(identifyLisboaTrip(bad).source, undefined);
  }
  const sharedWithoutLisboa = { ...shared, viajes: [other] };
  assert.ok(mergeViajes(sharedWithoutLisboa, privateDoc).viajes.every(card =>
    lisboaCardHref(identifyLisboaTrip(sharedWithoutLisboa).source, card) === null));
});

test('lectura: distingue sesión, rechazo, documento ausente, ficha ausente y ficha incompatible', () => {
  const firestore = stringValue => ({ fields: { body: { stringValue } } });
  const read = body => readLisboaDocument(200, firestore(JSON.stringify(body)));
  for (const [status, kind] of [[401, 'session'], [403, 'denied'], [404, 'document'], [503, 'read']]) {
    assert.deepEqual(readLisboaDocument(status, null), { kind });
  }
  assert.deepEqual(readLisboaDocument(200, {}), { kind: 'incompatible' });
  assert.deepEqual(readLisboaDocument(200, firestore('{')), { kind: 'incompatible' });
  assert.deepEqual(read({ schema_version: 2, viajes: [] }), { kind: 'incompatible' });
  assert.deepEqual(read({ schema_version: 1, viajes: [] }), { kind: 'missing' });
  assert.deepEqual(read(payload(null)), { kind: 'missing' });
  assert.deepEqual(read(payload([])), { kind: 'incompatible' });
  assert.deepEqual(read(payload({ dias })), { kind: 'ready', data: selectLisboa(payload({ dias })) });
});

test('elige el día activo sin alterar el itinerario completo; incluye los límites', () => {
  const trip = selectLisboa(payload({ dias }));
  const middle = itinerary(trip, '2032-04-05');
  assert.equal(middle.activo.tipo, 'Belém');
  assert.deepEqual(trip.dias.map(d => d.tipo), ['Llegada', 'Belém', 'Vuelta']);
  assert.deepEqual(middle.activo.plan, ['Descanso']);
  assert.deepEqual(middle.activo.horarios, [
    { actividad: 'Paseo', hora: '09:15', zona: null },
    { actividad: 'Llamar a casa', hora: '18:30', zona: 'hora de Madrid' }
  ]);
  for (const fecha of [trip.inicio, trip.fin]) assert.equal(itinerary(trip, fecha).activo.fecha, fecha);
  for (const fecha of ['2032-04-03', '2032-04-07']) {
    assert.deepEqual(itinerary(trip, fecha), { dentro: false, activo: null });
  }
  assert.equal(itinerary(selectLisboa(payload({})), '2032-04-05').activo, null);
});

test('ignora días duplicados, fuera del viaje o con tipo desconocido', () => {
  const trip = selectLisboa(payload({ dias: [...dias, dias[0],
    { fecha: '2032-04-03', tipo: 'centro' }, { fecha: '2032-04-05', tipo: 'constructor' }] }));
  assert.equal(trip.dias.length, 3);
});

test('no proyecta campos no permitidos ni conserva texto con señales de datos sensibles', () => {
  const trip = selectLisboa(payload({
    grupo: 'persona@example.org', personas: '4', notas: 'solo-no-proyectar',
    hotel: { nombre: 'Precio 10 EUR', direccion: 'Rua de Exemplo 1, 1234-567', noches: 2, reserva: 'solo-no-proyectar' },
    parking: { ubicacion: 'AbC123', entrega: '08:00', recogida: '24:00', modelo: 'solo-no-proyectar' },
    util: { entradas_app: 'sí', notas: 'solo-no-proyectar', diferencia_horaria: true },
    dias: [{ ...dias[1], plan: ['<img src=x>', 'Movilidad reducida', 'Referencia 123456', '12,00'].map(actividad => ({ actividad })) }]
  }));
  assert.equal(trip.grupo, null);
  assert.equal(trip.personas, null);
  assert.deepEqual(trip.hotel, { nombre: null, direccion: 'Rua de Exemplo 1, 1234-567', noches: 2 });
  assert.deepEqual(trip.parking, { ubicacion: null, entrega: '08:00', recogida: null });
  assert.deepEqual(trip.util, { diferencia: true, amanecer: null, atardecer: null, entradas: false });
  assert.deepEqual(trip.dias[0].plan, []);
  assert.doesNotMatch(JSON.stringify(trip), /solo-no-proyectar/);
});

test('vuelos exigen código, IATA y horas en ambos extremos; descartan extras', () => {
  const flight = { codigo: 'ZZ17', salida: { aeropuerto: 'AAA', hora: '06:12' }, llegada: { aeropuerto: 'BBB', hora: '07:55' } };
  const trip = selectLisboa(payload({ vuelos: [
    { ...flight, compra: 'solo-no-proyectar' }, { ...flight, codigo: 'ABC123' },
    { ...flight, llegada: { aeropuerto: 'bbb', hora: '07:55' } }, { ...flight, llegada: { aeropuerto: 'BBB' } }
  ] }));
  assert.deepEqual(trip.vuelos, [flight]);
});

test('tarjetas opcionales sin datos válidos quedan ausentes', () => {
  const trip = selectLisboa(payload({ dias: false, vuelos: [null], hotel: {},
    parking: { ubicacion: '<script>' }, util: { amanecer: '07h' } }));
  assert.deepEqual([trip.dias, trip.vuelos, trip.hotel, trip.parking, trip.util], [[], [], null, null, null]);
});

test('Hoy proyecta los cinco campos; ordena horarios por Lisboa conservando las horas locales', () => {
  const [day] = selectLisboa(payload({ dias: [{ ...dias[1], plan: 'Paseo ~16:30',
    horarios: [
      { hora: '09:15', actividad: 'Visita', zona: 'lisboa' },
      { hora: '09:50', actividad: 'Llamada', zona: 'madrid' },
      { hora: '00:15', actividad: 'Aviso', zona: 'madrid' },
      { hora: '09:15', actividad: 'Descanso' },
      { hora: '17:00', actividad: 'No mostrar', zona: 'otra' },
      { hora: '~16:30', actividad: 'Tampoco' }
    ], tiempo: '14 °C · lluvia 20%', lugar: '¿Qué hay? Plaza → «Museo»', manana: '¡Paseo!' }] })).dias;
  assert.deepEqual(day, { fecha: '2032-04-04', tipo: 'Llegada', plan: ['Paseo ~16:30'], horarios: [
    { actividad: 'Aviso', hora: '00:15', zona: 'hora de Madrid' },
    { actividad: 'Llamada', hora: '09:50', zona: 'hora de Madrid' },
    { actividad: 'Visita', hora: '09:15', zona: null },
    { actividad: 'Descanso', hora: '09:15', zona: null }
  ], tiempo: '14 °C · lluvia 20%', lugar: '¿Qué hay? Plaza → «Museo»', manana: '¡Paseo!' });
});

test('permite CP, vuelos y notas logísticas sin códigos de reserva', () => {
  const permitidos = ['28042', 'IB535', 'IB536', 'IB535 → IB536', '~16:30', '14 °C · lluvia 20%',
    'reserva por TheFork', 'reserva: pendiente', 'COCHES', 'Zona de coches', '¡Sí! ¿Vamos a «Casa»?'];
  const [{ plan }] = selectLisboa(payload({ dias: [{ ...dias[1], plan: permitidos }] })).dias;
  assert.deepEqual(plan, permitidos);
  assert.equal(selectLisboa(payload({ hotel: { direccion: 'Calle de Ejemplo 1, 28042' } })).hotel.direccion, 'Calle de Ejemplo 1, 28042');
});

test('el filtro descarta datos privados en los cinco campos del día', () => {
  const privados = ['<b>HTML</b>', 'https://example.test', 'example.test', 'a@example.test', 'mailto:oculto',
    '34,99', '1.300', '10EUR', '£20', '20 €', 'Localizador QWERTY', 'Reserva X12345', 'Reserva: QWERTY',
    'N.º de reserva: 28042', 'reserva 28042', 'RESERVA NÚMERO ABCDEF', 'Referencia 28042',
    '1234 BCD', 'AB-12-CD', '12 AB 34', 'coche 1234BCD', 'Movilidad reducida', 'Silla de ruedas'];
  for (const privado of privados) {
    const [{ plan, horarios, tiempo, lugar, manana }] = selectLisboa(payload({ dias: [{ ...dias[1],
      plan: privado, horarios: [{ hora: '09:30', actividad: privado }], tiempo: privado, lugar: privado, manana: privado }] })).dias;
    assert.deepEqual({ plan, horarios, tiempo, lugar, manana }, { plan: [], horarios: [], tiempo: null, lugar: null, manana: null }, privado);
  }
});
