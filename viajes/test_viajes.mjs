import assert from 'node:assert/strict';
import test from 'node:test';
import {
  covers,
  daysBetween,
  countdown,
  esPrivado,
  mergeQuien,
  mergeViajes,
  parseViajes,
  viajesFiltrados,
  tripChrono,
  tripsCovering,
} from './logic.mjs';

test('parseViajes exige schema 1 y lista', () => {
  assert.throws(() => parseViajes(null));
  assert.throws(() => parseViajes({ schema_version: 2, viajes: [] }));
  const p = parseViajes({ schema_version: 1, viajes: [] });
  assert.equal(p.schema_version, 1);
});

test('mergeViajes nunca muestra registros privados mal ubicados en Familia', () => {
  const pub = {
    schema_version: 1,
    viajes: [
      { id: 'abierto', titulo: 'Playa' },
      { id: 'oculto', titulo: 'Casa', privado: true },
    ],
  };
  const solo = mergeViajes(pub, null);
  assert.deepEqual(solo.viajes.map((v) => v.id), ['abierto']);
  const casa = { schema_version: 1, viajes: [{ id: 'casa-1', titulo: 'Norte', privado: true }] };
  const both = mergeViajes(pub, casa);
  assert.equal(both.viajes.some((v) => v.id === 'oculto'), false);
  assert.equal(both.viajes.some((v) => v.id === 'casa-1'), true);
});

test('countdown de tarjetas', () => {
  assert.equal(countdown({ inicio: '2026-12-02', fin: '2026-12-05' }, '2026-12-01').text, 'Mañana');
  assert.equal(countdown({ inicio: '2026-12-10', fin: '2026-12-12' }, '2026-12-01').text, '9 días');
  assert.equal(countdown({ inicio: '2026-12-01', fin: '2026-12-05' }, '2026-12-02').text, 'En curso');
  assert.equal(countdown({ inicio: '2026-11-01', fin: '2026-11-03' }, '2026-12-01').text, 'Terminado');
  assert.equal(daysBetween('2026-12-01', '2026-12-10'), 9);
  assert.equal(covers('2026-12-01', '2026-12-05', '2026-12-03'), true);
  assert.equal(covers('2026-12-01', '2026-12-05', '2026-12-06'), false);
});

test('filtros quien y covering', () => {
  const list = [
    { id: 'a', quien: 'Casa', inicio: '2026-12-01', fin: '2026-12-03' },
    { id: 'b', quien: 'Otros', inicio: '2026-12-10', fin: '2026-12-11' },
  ];
  assert.equal(viajesFiltrados(list, null).length, 2);
  assert.deepEqual(viajesFiltrados(list, 'Casa').map((v) => v.id), ['a']);
  assert.deepEqual(tripsCovering(list, '2026-12-02').map((v) => v.id), ['a']);
  const sorted = [{ inicio: '2026-12-10', fin: '2026-12-11' }, { inicio: '2026-12-01', fin: '2026-12-02' }].sort(tripChrono);
  assert.equal(sorted[0].inicio, '2026-12-01');
});

test('mergeQuien une order sin duplicar', () => {
  const m = mergeQuien({ order: ['A'], color: { A: '#111' } }, { order: ['A', 'B'], color: { B: '#222' } });
  assert.deepEqual(m.order, ['A', 'B']);
  assert.equal(esPrivado({ visible: 'casa' }), true);
  assert.equal(esPrivado({ id: 'x' }), false);
});
