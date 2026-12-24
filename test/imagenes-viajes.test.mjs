import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveTrip, selectTrip } from '../viajes/ficha/logic.mjs';
import { textoDia } from '../viajes/ficha/compartir.mjs';
import { azul, amarillo } from './imagenes-viajes.fixture.mjs';

const fecha = '2032-05-07', siguiente = '2032-05-08';
const doc = (...viajes) => ({ schema_version: 1, viajes });
const ficha = (id, dias, privado = false) => ({ id, inicio: fecha, fin: siguiente, privado, ficha: { activa: true, dias } });
const dia = (imagen, date = fecha) => ({ fecha: date, tipo: 'llegada', plan: 'Plan de papel', imagen });
const select = imagen => selectTrip(doc(ficha('papel', [dia(imagen)])), 'papel');

test('una imagen por fecha válida, misma proyección en ficha y Lisboa histórica, no se comparte', () => {
  const legacy = { id: 'lisboa', inicio: fecha, fin: siguiente,
    ficha_lisboa: { dias: [dia(amarillo, siguiente), dia({ ...azul, src: 'https://example.test/no' }), dia(amarillo)] } };
  for (const data of [select(azul), selectTrip(doc(legacy), 'lisboa')]) {
    const [day] = data.dias;
    assert.deepEqual(Object.keys(day.imagen).sort(), ['alt', 'bytes', 'height', 'width']);
    assert.equal(day.imagen.alt, azul.alt);
    assert.equal(day.imagen.width, 400);
    assert.equal(day.imagen.height, 16);
    assert.deepEqual(Buffer.from(day.imagen.bytes), Buffer.from(azul.base64, 'base64'));
    assert.equal(textoDia(data, day).includes(azul.alt), false);
    assert.equal(textoDia(data, day).includes(azul.base64), false);
  }
  assert.equal(selectTrip(doc(legacy), 'lisboa').dias[1].imagen.alt, amarillo.alt);
});

test('descarta campo inválido sin perder el plan; no admite fuentes externas, SVG, HTML ni alt inseguro', () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64');
  for (const imagen of [null, [], [azul], 'https://example.test/img.jpg', { url: 'https://example.test/img.jpg' },
    { ...azul, mime: 'image/svg+xml', base64: svg }, { ...azul, base64: svg },
    { ...azul, base64: `data:image/jpeg;base64,${azul.base64}` }, { ...azul, base64: 'A==\n' },
    { ...azul, base64: azul.base64.replace(/k=$/u, 'l=') },
    { ...azul, base64: azul.base64.slice(0, -4) }, { ...azul, alt: ' ' }, { ...azul, alt: '<b>Imagen</b>' },
    { ...azul, alt: 'https://example.test' }, { ...azul, alt: 'x'.repeat(141) }]) {
    const [day] = select(imagen).dias;
    assert.equal(day.imagen, undefined);
    assert.deepEqual(day.plan, ['Plan de papel']);
  }
});

test('aplica límites binarios y de dimensiones antes de decodificar, rechaza EXIF de cabecera', () => {
  const jpeg = Buffer.from(azul.base64, 'base64');
  const sof = jpeg.indexOf(Buffer.from([0xff, 0xc0]));
  const from = (bytes) => select({ ...azul, base64: bytes.toString('base64') }).dias[0].imagen;
  const padded = size => Buffer.concat([jpeg.subarray(0, -2), Buffer.alloc(size - jpeg.length), jpeg.subarray(-2)]);
  assert.equal(from(padded(96 * 1024)).bytes.length, 96 * 1024);
  assert.equal(from(padded(96 * 1024 + 1)), undefined);
  for (const [offset, limit] of [[sof + 5, 1600], [sof + 7, 1600]]) {
    for (const side of [0, limit + 1, limit]) {
      const changed = Buffer.from(jpeg);
      changed.writeUInt16BE(side, offset);
      assert.equal(!!from(changed), side === limit);
    }
  }
  const exif = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, 8]), Buffer.from('Exif\0\0'), jpeg.subarray(2)]);
  assert.equal(from(exif), undefined);
});

test('una imagen solo sale del documento autorizado y nunca abre Casa desde Lisboa histórica', async () => {
  const familia = doc(ficha('papel', [dia(azul)]));
  const casa = doc(ficha('solo-casa', [dia(amarillo)], true), ficha('lisboa', [dia(amarillo)], true));
  const calls = [];
  const read = key => { calls.push(key); return key === 'viajes' ? familia : casa; };
  assert.equal(await resolveTrip({ read, id: 'solo-casa' }), null);
  assert.deepEqual(calls.splice(0), ['viajes']);
  assert.equal((await resolveTrip({ read, id: 'solo-casa', casa: true })).dias[0].imagen.alt, amarillo.alt);
  assert.deepEqual(calls.splice(0), ['viajes', 'viajes_casa']);
  assert.equal(await resolveTrip({ read, id: 'lisboa', casa: true, legacyRoute: true }), null);
  assert.deepEqual(calls, ['viajes']);
});
