import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { effectiveDate, identifyLisboaTrip, itinerary, lisboaCardHref, madridDifference, mapsHref, readLisboaDocument, selectDay, selectLisboa, sortSchedule, validDate } from './logic.mjs';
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

test('fechas y años en prosa se conservan literalmente', () => {
  const frases = ['el 20 de diciembre', 'el 25 es festivo', 'de 1755', 'en 1389', 'en 1497', 'en 1834',
    'Abre el 20 de diciembre. El 25 es festivo.', 'La torre de 1755 quedó en ruinas. En 1834 volvió a abrir.'];
  const [{ plan, tiempo, lugar }] = selectLisboa(payload({ dias: [{ ...dias[1],
    plan: frases, tiempo: frases[6], lugar: { descripcion: frases[7] }
  }] })).dias;
  assert.deepEqual(plan, frases);
  assert.equal(tiempo, frases[6]);
  assert.equal(lugar[0].descripcion, frases[7]);
});

test('las fechas no blanquean matrículas, ni siquiera si comparten el año', () => {
  const plan = ['1234 BCD', '1234bcd', '1234-bcd', 'M 1234 AB', 'm 1234 ab', 'AB-12-CD', 'ab 12 cd',
    'AB1234', 'ab 1234', '12-AB-34', '12 34 AB', '1234-AB', 'EL 20 DE', 'el 20 de', 'el 25 es',
    'el 20 de bcd', 'el 32 de abril', 'el 20 de diciembrebcd', '12 34 el 20 de diciembre',
    'DE 1755', 'EN 1834', 'Etiqueta En 1834', 'en-1497', 'de 1755 BCD', 'de 1755 bcd', 'en 1497-ab',
    'el 20 de diciembre y ab 12 cd', 'el 25 es festivo; 1234 BCD', 'El museo reabrió en 1834. 12-AB-34'];
  const [day] = selectLisboa(payload({ dias: [{ ...dias[1], plan }] })).dias;
  assert.deepEqual(day.plan, []);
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

test('selector: fechas del documento ordenadas, Lisboa automática y enlace limitado a un día disponible', () => {
  const body = payload({ dias: [...dias, { fecha: '2032-04-07', tipo: 'centro' }] });
  body.viajes[1].fin = '2032-04-07';
  const trip = selectLisboa(body);
  const now = new Date('2032-04-04T23:15:00Z');
  assert.deepEqual(trip.dias.map(d => d.fecha), ['2032-04-04', '2032-04-05', '2032-04-06', '2032-04-07']);
  assert.deepEqual(selectDay(trip, '', now), { dia: trip.dias[1], hoy: '2032-04-05', dentro: true, manual: false });
  assert.deepEqual(selectDay(trip, '?fecha=2032-04-07&vista=dia', now),
    { dia: trip.dias[3], hoy: '2032-04-05', dentro: true, manual: true });
  for (const search of ['?fecha=2032-04-10', '?fecha=2032-04-04&fecha=2032-04-07', '?fecha=2032-4-04']) {
    assert.deepEqual(selectDay(trip, search, now), selectDay(trip, '', now));
  }
  assert.equal(selectDay(trip, '', new Date('2031-12-01T10:00Z')).dia, trip.dias[0]);
  assert.equal(selectDay(selectLisboa(payload({})), '', now).dia, null);
});

test('cuatro tipos de reserva; la hora es opcional, los intervalos son válidos y no se copian URLs', () => {
  const trip = selectLisboa(payload({
    hotel: { nombre: 'Hotel anterior de ejemplo' }, parking: { ubicacion: 'Zona anterior de ejemplo' },
    reservas: [
      { tipo: 'comida', nombre: 'Fonda de ejemplo', fecha: '2032-04-04', direccion: 'Rua Inventada 1', url: 'https://example.test/ignorar' },
      { tipo: 'entrada', nombre: 'Museo de ejemplo', fecha: '2032-04-05', hora: '09:45', hasta: '10:15', direccion: '  Praça Inventada 2  ' },
      { tipo: 'entrada', nombre: 'Galería de ejemplo', fecha: '2032-04-05', hora: '16:00', hasta: '15:45', localizador: 'IGNORAR' },
      { tipo: 'comida', nombre: 'Reserva de ejemplo', hasta: '19:50' },
      { tipo: 'hotel', nombre: 'Hotel inventado', noches: 2, fecha_entrada: '2032-04-04', fecha_salida: '2032-04-06', hora_entrada: '15:15', hora_salida: '25:30' },
      { tipo: 'parking', ubicacion: 'Zona de ejemplo', direccion: 'Calle Inventada 7', fecha_entrega: '2032-04-04', fecha_recogida: '2032-04-06', entrega: '08:05' },
      { tipo: 'entrada', nombre: 'No mostrar', fecha: '2032-02-31' },
      { tipo: 'comida', nombre: 'No mostrar', fecha: '2032-04-07' },
      { tipo: 'constructor', nombre: 'No mostrar', fecha: '2032-04-05' },
      { tipo: 'comida', nombre: '<img src=x>' }
    ]
  }));
  assert.deepEqual(trip.reservas.map(({ fecha, hora, hasta }) => [fecha, hora, hasta]), [
    ['2032-04-04', null, null], ['2032-04-05', '09:45', '10:15'], ['2032-04-05', '16:00', null], [null, null, null]
  ]);
  assert.equal(trip.reservas[1].direccion, 'Praça Inventada 2');
  assert.equal(trip.hotel.nombre, 'Hotel inventado');
  assert.equal(trip.hotel.fecha_entrada, '2032-04-04');
  assert.equal(trip.hotel.hora_entrada, '15:15');
  assert.equal(trip.hotel.hora_salida, undefined);
  assert.equal(trip.parking.fecha_recogida, '2032-04-06');
  assert.equal(trip.parking.direccion, 'Calle Inventada 7');
  assert.doesNotMatch(JSON.stringify(trip), /IGNORAR|https:|No mostrar/);
});

test('reservas, lugares y textos tienen límites; los bloques antiguos siguen siendo compatibles', () => {
  const long = 'Paseo '.repeat(60).trim();
  const trip = selectLisboa(payload({
    parking: { ubicacion: 'Zona anterior' },
    reservas: [
      { tipo: 'parking', fecha_entrega: '2032-04-06', fecha_recogida: '2032-04-04' },
      ...Array.from({ length: 25 }, () => ({ tipo: 'comida', nombre: 'Fonda de ejemplo', hora: '25:05' }))
    ],
    dias: [{ ...dias[1], tiempo: long, manana: 'a'.repeat(401),
      lugar: [{ nombre: 'Plaza de prueba', descripcion: long, direccion: 'Rua Inventada 6', mapa: 'https://example.test' },
        ...Array.from({ length: 13 }, () => ({ nombre: 'Galería de ejemplo' }))] }]
  }));
  assert.equal(trip.parking.ubicacion, 'Zona anterior');
  assert.equal(trip.reservas.length, 23);
  assert.equal(trip.reservas[0].hora, null);
  assert.equal(trip.dias[0].tiempo, long);
  assert.equal(trip.dias[0].manana, null);
  assert.equal(trip.dias[0].lugar.length, 12);
  assert.deepEqual(trip.dias[0].lugar[0], { nombre: 'Plaza de prueba', descripcion: long, direccion: 'Rua Inventada 6' });
  assert.equal(selectLisboa(payload({ dias: [{ ...dias[1], lugar: long }] })).dias[0].lugar, long);
});

const sampleProse = (length, ending = ' Fin de la visita.') =>
  'Paseo por una galería de ejemplo. '.repeat(length).slice(0, length - ending.length) + ending;
const projectDay = fields => selectLisboa(payload({ dias: [{ ...dias[1], ...fields }] })).dias[0];

test('el ejemplo ficticio del contrato de Sincro conserva todos sus campos en el lector real', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const blocks = [...readme.matchAll(/^<!-- sincro-lisboa-json:inicio -->\r?\n```json\r?\n([\s\S]*?)\r?\n```\r?\n<!-- sincro-lisboa-json:fin -->$/gmu)];
  assert.equal(blocks.length, 1, 'debe haber un solo ejemplo JSON marcado');
  const example = JSON.parse(blocks[0][1]);
  const { inicio, fin, ficha_lisboa } = example.viajes.find(trip => trip.id === 'lisboa');
  const { grupo, personas, dias, vuelos, reservas, util } = ficha_lisboa;
  const tipos = new Map([['llegada', 'Llegada'], ['centro', 'Centro'], ['belem', 'Belém'], ['vuelta', 'Vuelta']]);
  assert.deepEqual(dias.map(day => day.tipo), [...tipos.keys()]);
  assert.ok(dias.every(day => day.plan.length && day.horarios.length && day.tiempo && day.manana &&
    Array.isArray(day.lugar) && day.lugar.length && day.lugar.every(p => p.nombre && p.descripcion && p.direccion)));
  assert.deepEqual(reservas.map(r => r.tipo).sort(), ['comida', 'entrada', 'hotel', 'parking']);
  assert.equal(vuelos.length, 2);
  const [comida, entrada] = ['comida', 'entrada'].map(tipo => reservas.find(r => r.tipo === tipo));
  const detail = tipo => {
    const { tipo: _, ...fields } = reservas.find(r => r.tipo === tipo);
    return fields;
  };

  // Solo las traducciones y valores por defecto esperados; los textos se comparan literalmente.
  assert.deepEqual(selectLisboa(example), {
    inicio, fin, grupo, personas, vuelos,
    dias: dias.map(({ tipo, horarios, ...day }) => ({
      ...day, tipo: tipos.get(tipo),
      horarios: horarios.map(({ zona, ...row }) => ({ ...row, zona: zona === 'madrid' ? 'hora de Madrid' : null }))
    })),
    reservas: [{ hora: null, hasta: null, ...comida, tipo: 'Comida' }, { ...entrada, tipo: 'Entradas' }],
    hotel: detail('hotel'), parking: detail('parking'),
    util: { diferencia: util.diferencia_horaria, amanecer: util.amanecer, atardecer: util.atardecer, entradas: util.entradas_app }
  });
});

test('los ejemplos del contrato de Sincro coinciden con la puntuación y los patrones del lector', () => {
  const aceptados = ['«Visita» – patio', 'Mañana: desayuno en el hotel', 'Tarde-noche', 'Después', 'Mediodía', 'Tarde',
    '25–28 de diciembre', 'el 25 de diciembre', '28042', 'IB535', 'IB1234', 'ZZ17'];
  const rechazados = ['"Visita"', '“Visita”', 'Visita — patio', 'Visita + patio', 'Visita * patio', '[Visita]', '# Visita',
    'Visita\nPatio', 'Confirmación', 'confirmacion', 'Precio', 'alvarogt.com', '123456', 'AbC123', 'ib535',
    'del 25 al 28 de diciembre'];
  assert.deepEqual(projectDay({ plan: aceptados }).plan, aceptados);
  assert.deepEqual(projectDay({ plan: rechazados }).plan, []);
});

test('la prosa larga se conserva íntegra en plan, horarios y ambas formas de lugar', () => {
  for (const length of [181, 184, 305]) {
    const actividad = sampleProse(length);
    const horario = { actividad, hora: '09:30' };
    assert.deepEqual(projectDay({ plan: actividad }).plan, [actividad]);
    const day = projectDay({ plan: [actividad, { actividad }], horarios: [horario] });
    assert.deepEqual(day.plan, [actividad, actividad]);
    assert.deepEqual(day.horarios, [{ ...horario, zona: null }]);
    assert.deepEqual(projectDay({ plan: [horario] }).horarios, day.horarios);
  }
  for (const length of [532, 535, 697, 718]) {
    const descripcion = sampleProse(length);
    assert.equal(projectDay({ lugar: descripcion }).lugar, descripcion);
    assert.equal(projectDay({ lugar: { descripcion } }).lugar?.[0].descripcion, descripcion);
  }
});

test('plan, horarios y lugar aceptan 800 caracteres por elemento y descartan 801 sin truncar', () => {
  const max = sampleProse(800);
  const over = max + '.';
  const timed = actividad => ({ actividad, hora: '09:30' });
  assert.deepEqual(projectDay({ plan: max }).plan, [max]);
  assert.deepEqual(projectDay({ plan: over }).plan, []);
  const day = projectDay({ plan: [max, over, { actividad: over }, { actividad: max }],
    horarios: [timed(over), timed(max)] });
  assert.deepEqual(day.plan, [max, max]);
  assert.deepEqual(day.horarios, [{ ...timed(max), zona: null }]);
  const legacy = projectDay({ plan: [timed(over), timed(max)] });
  assert.deepEqual(legacy.plan, []);
  assert.deepEqual(legacy.horarios, day.horarios);
  assert.equal(projectDay({ lugar: max }).lugar, max);
  assert.equal(projectDay({ lugar: over }).lugar, null);
  assert.equal(projectDay({ lugar: [{ descripcion: over }, { descripcion: max }] }).lugar.length, 1);
  assert.equal(projectDay({ lugar: { descripcion: max } }).lugar[0].descripcion, max);
  assert.equal(projectDay({ lugar: { descripcion: over } }).lugar, null);
});

test('el filtro de privacidad revisa también el final del texto largo en todos los formatos', () => {
  for (const ending of [' https://example.test', ' Reserva X12345', ' 1234 BCD', ' Movilidad reducida', ' 20 €']) {
    const privado = sampleProse(800, ending);
    const timed = { actividad: privado, hora: '09:30' };
    const day = projectDay({ plan: [privado, { actividad: privado }], horarios: [timed], lugar: privado });
    assert.deepEqual([day.plan, day.horarios, day.lugar], [[], [], null]);
    assert.deepEqual(projectDay({ plan: [timed] }).horarios, []);
    assert.equal(projectDay({ lugar: { nombre: 'Galería', descripcion: privado } }).lugar[0].descripcion, null);
  }
});

test('Maps usa una sola dirección saneada como parámetro en un origen fijo', () => {
  assert.equal(mapsHref('  Praça Ｉnventada 3 & 4 / ala B  '),
    'https://www.google.com/maps/search/?api=1&query=Pra%C3%A7a%20Inventada%203%20%26%204%20%2F%20ala%20B');
  for (const bad of [null, {}, ' ', '28042', 'https://example.test', 'www.example.test', 'javascript:alert(1)', '//example.test',
    'Rua Inexistente 2?query=otra', 'Rua Inexistente %2F', 'Rua Inexistente\u202e', 'Rua Inexistente\n2',
    '<b>Rua</b>', 'Calle ' + 'x'.repeat(155), 'ﷺ'.repeat(12), 'Calle de Ejemplo · Reserva X12345']) {
    assert.equal(mapsHref(bad), null);
  }
  const [{ lugar }] = selectLisboa(payload({ dias: [{ ...dias[1], lugar: {
    nombre: 'Lugar de ejemplo', direccion: 'https://example.test', descripcion: 'Reserva X12345'
  } }] })).dias;
  assert.deepEqual(lugar, [{ nombre: 'Lugar de ejemplo', direccion: null, descripcion: null }]);
});

test('las horas de reservas se mezclan por hora local y la reserva sin hora va detrás', () => {
  const entries = [{ nombre: 'Sin hora', hora: null }, { nombre: 'Entrada', hora: '09:45' },
    { nombre: 'Aviso', hora: '10:15', zona: 'hora de Madrid' }];
  assert.deepEqual(sortSchedule('2032-04-05', entries).map(x => x.nombre), ['Aviso', 'Entrada', 'Sin hora']);
  assert.equal(entries[0].nombre, 'Sin hora');
});
