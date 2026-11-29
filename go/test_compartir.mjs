import assert from 'node:assert/strict';
import test from 'node:test';
import { extraPermitido, textoHoy, compartirOImprimir } from './compartir.mjs';

test('textoHoy junta fecha, tiempo, festivo, ropa, comedor, extras y viaje', () => {
  const t = textoHoy({
    dateLine: 'domingo 29 de noviembre',
    day: { min: 8, max: 14, rain_probability: 20 },
    festivo: true,
    ropa: 'chándal',
    platos: ['sopa', 'fruta'],
    events: [{ time: '16:30', title: 'fútbol', location: 'patio' }],
    viaje: '✈️ Viaje: Ejemplo · playa',
  });
  assert.match(t, /domingo 29/);
  assert.match(t, /8–14 °C · lluvia 20%/);
  assert.match(t, /Festivo/);
  assert.match(t, /Ropa: chándal/);
  assert.match(t, /Comedor/);
  assert.match(t, /sopa/);
  assert.match(t, /fútbol/);
  assert.match(t, /Viaje: Ejemplo/);
});

test('nunca Trabajo, importes, localizadores ni cole', () => {
  assert.equal(extraPermitido({ title: 'Reunión Trabajo' }), false);
  assert.equal(extraPermitido({ title: 'Inglés', location: 'Colegio Ejemplo' }), false);
  assert.equal(extraPermitido({ title: 'pago 12 €' }), false);
  assert.equal(extraPermitido({ title: 'vuelo localizador ABC12X' }), false);
  assert.equal(extraPermitido({ title: 'natación', time: '18:30' }), true);
  const t = textoHoy({
    dateLine: 'hoy',
    events: [
      { title: 'Trabajo' },
      { title: 'Colegio Ejemplo' },
      { title: 'fútbol' },
    ],
  });
  assert.doesNotMatch(t, /Trabajo/);
  assert.doesNotMatch(t, /Colegio/);
  assert.match(t, /fútbol/);
});

test('share si existe; si no, print', async () => {
  const shared = [];
  const r1 = await compartirOImprimir('hola', {
    navigator: { share: async (p) => { shared.push(p.text); } },
    print() { throw new Error('no print'); },
  });
  assert.equal(r1, 'share');
  assert.deepEqual(shared, ['hola']);
  let printed = 0;
  const r2 = await compartirOImprimir('hola', {
    navigator: {},
    print() { printed += 1; },
  });
  assert.equal(r2, 'print');
  assert.equal(printed, 1);
});
