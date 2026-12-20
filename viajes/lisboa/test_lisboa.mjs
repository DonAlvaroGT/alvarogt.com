import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveDate, itinerary, madridDifference, selectLisboa, validDate } from './logic.mjs';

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

test('dentro del viaje devuelve el día activo y los demás ordenados; fuera todos, incluidos límites', () => {
  const trip = selectLisboa(payload({ dias }));
  const middle = itinerary(trip, '2032-04-05');
  assert.equal(middle.activo.tipo, 'Belém');
  assert.deepEqual(middle.otros.map(d => d.tipo), ['Llegada', 'Vuelta']);
  assert.deepEqual(middle.activo.plan, [
    { actividad: 'Paseo', hora: '09:15', zona: null },
    { actividad: 'Llamar a casa', hora: '18:30', zona: 'hora de Madrid' },
    { actividad: 'Descanso', hora: null, zona: null }
  ]);
  for (const fecha of [trip.inicio, trip.fin]) assert.equal(itinerary(trip, fecha).activo.fecha, fecha);
  for (const fecha of ['2032-04-03', '2032-04-07']) {
    assert.deepEqual(itinerary(trip, fecha), { dentro: false, activo: null, otros: trip.dias });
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
    dias: [{ ...dias[1], plan: ['<img src=x>', 'Movilidad reducida', '¿?', 'Referencia 123456', '12,00'].map(actividad => ({ actividad })) }]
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
