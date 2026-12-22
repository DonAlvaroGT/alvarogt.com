import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ROOT,
  loadExclude,
  listedFiles,
  unpublishedRisks,
  publishedFiles,
  privacyHits,
  emailsInText,
  eurosInText,
  locatorsInText,
  jpegHasExif,
  fotoProblems,
  brokenInternalLinks,
  PUBLISH_ALLOWLIST,
  staleCacheBusts,
  cacheBustHits,
  brokenEsmImports,
} from '../scripts/pages-guards.mjs';

const FIX = join(ROOT, 'testdata', 'pages-guards');

test('exclude: lo versionado de riesgo está en _config.yml (salvo lista blanca)', () => {
  const exclude = loadExclude();
  const files = listedFiles();
  const bad = unpublishedRisks(files, exclude, PUBLISH_ALLOWLIST);
  assert.deepEqual(bad, []);
});

test('exclude: detecta un .py versionado que Pages publicaría', () => {
  const exclude = ['testdata'];
  const files = ['index.html', 'testdata/pages-guards/exclude-fail/leak.py', 'tools/leak.py'];
  const bad = unpublishedRisks(files, exclude, PUBLISH_ALLOWLIST);
  assert.equal(bad.length, 1);
  assert.equal(bad[0].file, 'tools/leak.py');
});

test('privacidad: publicados sin correos reales ni importes/localizadores en viajes/mapa', () => {
  const exclude = loadExclude();
  const pub = publishedFiles(listedFiles(), exclude);
  const hits = privacyHits(pub, ROOT);
  assert.deepEqual(hits, []);
});

test('privacidad: detecta correo, euro y localizador en fixture', () => {
  const files = [
    'privacy-fail/mail.html',
    'viajes/ficha.html',
  ];
  const hits = privacyHits(files, FIX);
  const kinds = new Set(hits.map((h) => h.kind));
  assert.ok(kinds.has('email'));
  assert.ok(kinds.has('euro'));
  assert.ok(kinds.has('locator'));
  assert.deepEqual(emailsInText('hola@example.com'), []);
  assert.equal(eurosInText('12,00 €').length, 1);
  assert.equal(eurosInText('120 €').length, 1);
  assert.equal(eurosInText('45€').length, 1);
  assert.equal(eurosInText('1.234,56 €').length, 1);
  assert.ok(locatorsInText('localizador ABC12X').length === 1);
});

test('fotos: plantas/fotos sin EXIF y ≤ 300 KB', () => {
  const exclude = loadExclude();
  const pub = publishedFiles(listedFiles(), exclude);
  const hits = fotoProblems(pub, ROOT);
  assert.deepEqual(hits, []);
});

test('fotos: detecta EXIF y peso de más en fixture', () => {
  const dir = join(FIX, 'fotos-fail', 'plantas', 'fotos');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'grande.jpg'), Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xd9]), Buffer.alloc(300 * 1024 + 8)]));
  const hits = fotoProblems(
    ['plantas/fotos/exif.jpg', 'plantas/fotos/grande.jpg'],
    join(FIX, 'fotos-fail'),
  );
  const kinds = new Set(hits.map((h) => h.kind));
  assert.ok(kinds.has('exif'));
  assert.ok(kinds.has('size'));
  const exifBuf = readFileSync(join(FIX, 'fotos-fail', 'plantas', 'fotos', 'exif.jpg'));
  assert.equal(jpegHasExif(exifBuf), true);
});

test('enlaces: href/src internos de HTML publicados existen en el repo', () => {
  const exclude = loadExclude();
  const pub = publishedFiles(listedFiles(), exclude);
  const broken = brokenInternalLinks(pub, ROOT);
  assert.deepEqual(broken, []);
});

test('enlaces: detecta un href interno que no existe', () => {
  const files = ['index.html', 'ok.html'];
  const broken = brokenInternalLinks(files, join(FIX, 'links-fail'));
  assert.ok(broken.some((b) => b.ref.includes('no-existe')));
});

test('?v=: no hay cache-bust anterior al último commit del archivo', () => {
  const exclude = loadExclude();
  const pub = publishedFiles(listedFiles(), exclude);
  assert.deepEqual(staleCacheBusts(pub, ROOT), []);
});

test('?v=: detecta un v= anterior al commit del archivo', () => {
  const files = ['index.html'];
  const stale = staleCacheBusts(files, join(FIX, 'v-fail'), () => '20261101');
  assert.ok(stale.some((s) => s.v === '20200101'));
});

test('?v=: Go y sus unitarios consumen la misma versión explícita del recetario', () => {
  const refs = ['go/index.html','go/test_recetas.mjs'].map(file =>
    cacheBustHits(readFileSync(join(ROOT,file),'utf8')).filter(hit => hit.path === './recetas.mjs'));
  assert.ok(refs.every(hits => hits.length === 1));
  assert.equal(refs[0][0].raw,refs[1][0].raw);
});

test('import ESM internos de publicados existen', () => {
  const exclude = loadExclude();
  const pub = publishedFiles(listedFiles(), exclude);
  assert.deepEqual(brokenEsmImports(pub, ROOT), []);
});

test('import ESM: detecta un módulo interno que no existe', () => {
  const files = ['index.html'];
  const broken = brokenEsmImports(files, join(FIX, 'esm-fail'));
  assert.ok(broken.some((b) => String(b.spec).includes('nope.mjs')));
});
