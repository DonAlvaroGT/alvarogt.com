import assert from 'node:assert/strict';
import test from 'node:test';
import { compartirHoy } from '../viajes/ficha/compartir.mjs';
import { isTodayMode, legacyRoute, resolveTrip, routeTrip, selectDay, todayPath } from '../viajes/ficha/logic.mjs';

const lisboa = '/viajes/lisboa/';
const ficha = '/viajes/ficha/';
const today = `${lisboa}hoy/`;

test('rutas Hoy: exactas, sin IDs ambiguos y con Lisboa siempre en el ámbito legado', async () => {
  for (const path of [today, today.slice(0, -1)]) {
    assert.equal(routeTrip(path, '?fecha=2032-04-04'), 'lisboa');
    assert.equal(legacyRoute(path), true);
    assert.equal(isTodayMode(path, '?dia=otro'), true);
    assert.equal(routeTrip(path, '?viaje=lisboa'), null);
    assert.equal(isTodayMode(path, '?viaje=otro'), false);
    const calls = [];
    assert.equal(await resolveTrip({ id: routeTrip(path, ''), casa: true, legacyRoute: legacyRoute(path),
      read: async doc => { calls.push(doc); return { schema_version: 1, viajes: [] }; } }), null);
    assert.deepEqual(calls, ['viajes']);
  }
  for (const path of [lisboa, ficha, `${today}otro/`, `${today}/`]) assert.equal(isTodayMode(path, '?dia=hoy'), false);
  assert.equal(legacyRoute(ficha), false);
  assert.equal(isTodayMode(ficha, '?dia=hoy&viaje=paseo'), true);
  for (const query of ['?viaje=a&viaje=b&dia=hoy', '?viaje=a&dia=hoy&dia=hoy', '?viaje=a&dia=Hoy', '?viaje=../a&dia=hoy']) {
    assert.equal(isTodayMode(ficha, query), false);
  }
});

test('enlace canónico Hoy: solo ruta e ID válido; nunca arrastra contexto del enlace original', () => {
  assert.equal(todayPath('lisboa'), today);
  assert.equal(todayPath('paseo-2'), `${ficha}?viaje=paseo-2&dia=hoy`);
  for (const invalid of [null, '', 'a&fecha=2032-04-05', 'a#b', '../lisboa', 'mal%2fid', 'A', 'a'.repeat(97)]) {
    assert.equal(todayPath(invalid), null);
  }
});

test('Hoy gana a fecha, usa el huso de la ficha y conserva el fallback fuera de viaje', () => {
  const inicio = '2032-04-04', fin = '2032-04-05';
  const dias = [{ fecha: inicio }, { fecha: fin }];
  const data = { inicio, fin, dias, tz: 'Asia/Kolkata' };
  const now = new Date('2032-04-04T20:00:00Z');
  const query = `?viaje=paseo&dia=hoy&fecha=${inicio}`;
  const expected = { hoy: fin, dentro: true, manual: false, dia: dias[1] };
  assert.deepEqual(selectDay(data, query, now, ficha), expected);
  assert.deepEqual(selectDay(data, `?fecha=${inicio}`, now, today), expected);
  assert.equal(selectDay(data, `?viaje=paseo&fecha=${inicio}`, now, ficha).manual, true);
  const outside = new Date('2032-04-05T20:00:00Z');
  assert.deepEqual(selectDay(data, `?viaje=paseo&dia=hoy&fecha=${fin}`, outside, ficha),
    { hoy: '2032-04-06', dentro: false, manual: false, dia: dias[0] });
});

test('Compartir hoy: solo title y url; copia solo la URL, salvo cancelación o pérdida de sesión', async () => {
  const title = 'Guía de papel', url = 'https://example.test/viajes/ficha/?viaje=paseo&dia=hoy';
  const shared = [], copied = [];
  const clipboard = { async writeText(value) { assert.equal(this, clipboard); copied.push(value); } };
  const navigator = { async share(value) { assert.equal(this, navigator); shared.push(value); }, clipboard };
  assert.equal(await compartirHoy(title, url, { navigator }), 'share');
  assert.deepEqual(shared, [{ title, url }]);
  navigator.share = async () => { throw { name: 'AbortError' }; };
  assert.equal(await compartirHoy(title, url, { navigator }), 'cancel');
  assert.deepEqual(copied, []);
  navigator.share = async () => { throw new Error('share unavailable'); };
  assert.equal(await compartirHoy(title, url, { navigator }, () => false), 'noop');
  assert.deepEqual(copied, []);
  assert.equal(await compartirHoy(title, url, { navigator }), 'clipboard');
  assert.equal(await compartirHoy(title, url, { navigator: { clipboard } }), 'clipboard');
  assert.deepEqual(copied, [url, url]);
  assert.equal(await compartirHoy(title, url, { navigator: { clipboard: { async writeText() { throw new Error(); } } } }), 'noop');
  assert.equal(await compartirHoy(title, url, {}), 'noop');
});
