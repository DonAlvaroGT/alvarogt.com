import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { chromium, devices } from 'playwright-core';
import { azul, amarillo, roto } from '../imagenes-viajes.fixture.mjs';

// No dev server, real SDK, auth, data, browser profile or external network.
// A closed proxy is a second barrier behind the catch-all route and denylist.
const origin = 'http://127.0.0.1:48239';
const assetRoot = new URL('../../', import.meta.url);
const generic = '/viajes/ficha/';
const legacy = '/viajes/lisboa/';
const date = '2032-04-04', next = '2032-04-05';
const guide = (id, query = '') => `${origin}${generic}?viaje=${id}${query}`;
const routes = new Map([
  [generic, 'viajes/ficha/index.html'], [legacy, 'viajes/lisboa/index.html'], ['/viajes/', 'viajes/index.html'],
  ['/mapa/', 'mapa/index.html'], ['/mapa/app.js', 'mapa/app.js'], ['/mapa/logic.mjs', 'mapa/logic.mjs'],
  ...['app.mjs', 'clock.mjs', 'logic.mjs', 'shell.mjs', 'ficha.css', 'compartir.mjs', 'flight.mjs', 'weather.mjs', 'natas.mjs']
    .map(f => [`${generic}${f}`, `viajes/ficha/${f}`]),
  ...['viajes/access.mjs', 'viajes/google-access.mjs', 'viajes/logic.mjs', 'google-login.mjs', 'pie.js', 'favicon.ico'].map(f => [`/${f}`, f])
]);
const sdk = 'https://www.gstatic.com/firebasejs/12.1.0/';
const rest = 'https://firestore.googleapis.com/v1/projects/demo-project/databases/(default)/documents/casa_json/';
const doc = (...viajes) => ({ schema_version: 1, viajes });
const trip = (id, titulo, ficha, fields = {}) => ({ id, titulo, inicio: date, fin: next, quien: 'Grupo de ejemplo', ficha, ...fields });
const shared = doc(trip('papel', 'Cabecera de papel', {
  activa: true, destino: 'Ciudad imaginaria', subtitulo: 'Paseo de prueba', grupo: 'Grupo de ejemplo', chips: ['Primavera'],
  tz: 'Asia/Kolkata', tema: 'oceano', extras: { utiles: true, contador: true }, util: { diferencia_horaria: true },
  dias: [{ fecha: date, tipo: 'visita', plan: 'Plan del museo',
    horarios: [{ hora: '08:00', zona: 'madrid', actividad: 'Llamar a casa' }, { hora: '09:30', actividad: 'Abrir museo' }],
    lugar: [{ nombre: 'Plaza de Papel', direccion: 'Calle de Papel 1' }, { nombre: 'Patio', direccion: 'https://example.test/no' }] },
  { fecha: next, plan: ['Plan del jardín', 'Movilidad reducida', 'a@example.test', '<img onerror=alert(1)>'] }]
}), trip('apagado', 'Ficha apagada', { activa: false }), {
  id: 'lisboa', titulo: 'Lisboa ficticia', inicio: date, fin: next, quien: 'Grupo de ejemplo', ficha_lisboa: {
    dias: [{ fecha: date, tipo: 'llegada', plan: 'Patio de prueba' }, { fecha: next, tipo: 'belem', plan: 'Puente de prueba' }]
  }
});
const casa = doc(trip('solo-casa', 'Visita de Casa ficticia', { activa: true, dias: [{ fecha: date, plan: 'Plan de Casa' }] }, { privado: true, detalle: '/detalle-ficticio/' }),
  trip('papel', 'Colisión ficticia', { activa: true }, { privado: true }));
const cors = { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization' };
const matchText = (root, locator, value) => root.locator(locator).filter({ hasText: value }).waitFor({ state: 'visible', timeout: 5000 });
let browser;

async function assertLisboaBanner(page, t) {
  const hero = page.locator('.hero[data-theme="lisboa"]');
  assert.equal(await hero.count(), 1);
  const azulejo = hero.locator('svg.azulejo');
  const tram = hero.getByRole('img', { name: 'Tranvía 28' });
  assert.equal(await azulejo.getAttribute('aria-hidden'), 'true');
  assert.equal(await azulejo.locator('pattern').count(), 1);
  assert.equal(await tram.count(), 1);
  assert.equal(await tram.getAttribute('focusable'), 'false');
  assert.equal(await tram.locator('text').textContent(), '28');
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await hero.evaluate(node => {
      const box = selector => node.querySelector(selector).getBoundingClientRect();
      const heroBox = node.getBoundingClientRect(), copy = box('.hero-copy'), art = box('.tram'), tile = box('.azulejo');
      return {
        fits: document.documentElement.scrollWidth <= innerWidth &&
          node.querySelector('.hero-copy').scrollWidth <= Math.ceil(copy.width) &&
          copy.right < art.left && art.width > 0 && art.height > 0 &&
          art.right <= heroBox.right && art.bottom <= heroBox.bottom,
        covers: tile.width === heroBox.width && tile.height === heroBox.height,
        base: getComputedStyle(node).backgroundColor,
        chip: getComputedStyle(node.querySelector('.chips li')).backgroundColor
      };
    });
    assert.ok(layout.fits, `${width} px: tranvía y texto no se pisan ni desbordan`);
    assert.ok(layout.covers, `${width} px: los azulejos cubren la cabecera`);
    assert.equal(layout.base, 'rgb(23, 63, 112)');
    assert.equal(layout.chip, 'rgb(255, 206, 67)');
    t.diagnostic(`Lisboa · ${width} px · azulejos y tranvía visibles, sin solape ni desbordamiento`);
  }
}

function fichaRequests(page) {
  const requests = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === origin && url.pathname.startsWith(generic)) requests.push(url);
  });
  return requests;
}

function assertFreshAssets(requests, assets) {
  for (const asset of assets) {
    const urls = requests.filter(url => url.pathname === `${generic}${asset}`);
    assert.ok(urls.length, `Se pidió ${asset}`);
    for (const url of urls) {
      const version = url.searchParams.get('v');
      assert.match(version ?? '', /^\d{8}[a-z]+$/u, `Versión explícita: ${asset}`);
      assert.notEqual(version, '20261221d', `No se reutiliza la versión servida anterior: ${asset}`);
    }
  }
}

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args: ['--disable-background-networking', '--disable-quic', '--proxy-server=http://127.0.0.1:9',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
});
after(async () => { await browser?.close(); });

async function mobile(t, { role = 'family', parent = false, parentTrip = 'solo-casa', parentSdk = false,
  sharedDoc = shared, casaDoc = casa, forecast, timezoneId = 'UTC', counter = null, counterReadError = null } = {}) {
  const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block', timezoneId });
  t.after(() => context.close());
  // The runner blocks IP traffic. Mock the connection signal independently of the mocked SDK.
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { get: () => window.mockOnline !== false });
  });
  const calls = [], unexpected = [], errors = [];
  const js = (route, body) => route.fulfill({ contentType: 'text/javascript', headers: cors, body });
  const json = (route, status, value) => route.fulfill({ status, headers: cors, json: value });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (url.origin === origin) {
      if (path === '/tablon/firebase.public.json') return json(route, 200, { projectId: 'demo-project' });
      if (path === '/detalle-ficticio/') return route.fulfill({ contentType: 'text/html', body: '<h1>Detalle ficticio</h1>' });
      if (path === '/casa/' && parent) return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <script type="module">
          ${parentSdk ? `import * as api from '${sdk}firebase-firestore.js'; const firestore = api.getFirestore({ parent: true });` : ''}
          window.casaOk = true; window.__casaAuth = {
            ok: () => window.casaOk, email: () => 'casa@example.test', idToken: async () => 'mock-casa'
            ${parentSdk ? ', boardFirestore: () => window.casaOk ? { firestore, api } : null' : ''}
          };
          const frame = document.createElement('iframe');
          frame.title = 'Prueba Casa'; frame.style = 'width:100%;height:740px;border:0';
          frame.src = '${generic}?viaje=${parentTrip}'; document.body.append(frame);
        </script>` });
      if (path === '/mapa/lib/leaflet.js') return js(route, '/* mapa sin teselas en la prueba de permisos */');
      if (path === '/mapa/lib/leaflet.css') return route.fulfill({ contentType: 'text/css', body: '' });
      if (routes.has(path)) {
        const filename = routes.get(path);
        const extension = filename.split('.').at(-1);
        const contentType = { html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', ico: 'image/x-icon' }[extension];
        return route.fulfill({ contentType, body: await readFile(new URL(filename, assetRoot)) });
      }
    }
    if (forecast && url.origin + url.pathname === 'https://api.open-meteo.com/v1/forecast') return forecast(route, url, json);
    if (url.href === `${sdk}firebase-app.js`) return js(route, 'export const initializeApp = config => config;');
    if (url.href === `${sdk}firebase-auth.js`) return js(route, `
      const role = ${JSON.stringify(role)};
      const user = (r) => ({ email: r + '@example.test', getIdToken: async () => 'mock-' + r,
        getIdTokenResult: async () => ({ token: 'mock-' + r, claims: { casa: r === 'casa', email_verified: true } }) });
      const service = { currentUser: role === 'guest' ? null : user(role) };
      export const getAuth = () => service;
      export const browserLocalPersistence = {};
      export const setPersistence = async () => {};
      export class GoogleAuthProvider { setCustomParameters() {} }
      let notify;
      export const onAuthStateChanged = (_, callback) => { notify = callback; callback(service.currentUser); };
      export const getRedirectResult = async () => null;
      export const signInWithPopup = async () => { service.currentUser = user('family'); notify(service.currentUser); };
      export const signOut = async () => { service.currentUser = null; notify(null); };
    `);
    if (url.href === `${sdk}firebase-firestore.js`) return js(route, `
      window.mockCounterEvents = [];
      let data = ${JSON.stringify(counter)};
      let listener;
      const path = 'viajes_contadores/lisboa_natas';
      const failure = code => Object.assign(new Error('mock'), { code });
      const snapshot = (metadata = {}) => ({ exists: () => data !== null, data: () => structuredClone(data), metadata });
      export const getFirestore = config => config;
      export const doc = (_, collection, name) => collection + '/' + name;
      export const getDocFromServer = async path => {
        window.mockFirestoreReads ??= []; window.mockFirestoreReads.push(path);
        if (path !== 'casa_json/viajes') throw new Error('mock: ámbito inesperado');
        return { exists: () => true, data: () => ({ body: ${JSON.stringify(JSON.stringify(sharedDoc))} }) };
      };
      export const onSnapshot = (ref, options, next, error) => {
        if (ref !== path || !options.includeMetadataChanges) throw new Error('mock: suscripción inesperada');
        window.mockCounterEvents.push(['watch', ref]);
        listener = next;
        queueMicrotask(() => {
          const code = window.mockReadError ?? ${JSON.stringify(counterReadError)};
          if (code) error(failure(code)); else next(snapshot());
        });
        return () => { listener = undefined; window.mockCounterEvents.push(['stop']); };
      };
      export const serverTimestamp = () => 'mock-server-timestamp';
      export const increment = increment => ({ increment });
      window.mockCounterSnapshot = (next, metadata) => { data = next; listener?.(snapshot(metadata)); };
      export const runTransaction = async (db, callback) => {
        if (!db?.parent && db?.projectId !== 'demo-project') throw new Error('mock: sin app SDK');
        let next;
        window.mockCounterEvents.push(['transaction', db.parent ? 'casa' : 'local']);
        await callback({
          get: async ref => { if (ref !== path) throw new Error('mock: lectura inesperada'); return snapshot(); },
          set: (ref, value, options) => {
            if (ref !== path || next || !!options?.merge !== (data !== null)) throw new Error('mock: escritura inesperada');
            next = Object.fromEntries(Object.entries(value).map(([field, op]) =>
              [field, field === 'updatedAt' || data === null ? op : data[field] + op.increment]));
          }
        });
        if (window.mockHoldCommit) await new Promise(resolve => { window.mockReleaseCommit = resolve; });
        if (window.mockWriteError) throw failure(window.mockWriteError);
        data = next;
        window.mockCounterEvents.push(['commit', data]);
        listener?.(snapshot());
      };
    `);
    if (url.href === rest + 'viajes' || url.href === rest + 'viajes_casa') {
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const key = path.split('/').at(-1);
      const authorization = request.headers().authorization;
      calls.push(key);
      if (authorization === 'Bearer mock-denied' || (key === 'viajes_casa' && authorization !== 'Bearer mock-casa')) return json(route, 403, {});
      if (authorization === 'Bearer mock-missing-doc') return json(route, 404, {});
      if (!['Bearer mock-casa', 'Bearer mock-family'].includes(authorization)) return json(route, 401, {});
      return json(route, 200, { fields: { body: { stringValue: JSON.stringify(key === 'viajes' ? sharedDoc : casaDoc) } } });
    }
    unexpected.push(request.url());
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2032-04-03T19:00:00Z'));
  page.on('pageerror', err => errors.push(err.message));
  t.after(() => { assert.deepEqual(unexpected, []); assert.deepEqual(errors, []); });
  return { page, calls };
}

test('móvil: puerta, Google simulado, Hoy Kolkata, historial, Maps y privacidad', async t => {
  const { page, calls } = await mobile(t, { role: 'guest' });
  await page.goto(guide('papel'));
  await matchText(page, '#status', 'Sin sesión');
  assert.deepEqual(calls, []);
  await page.getByRole('button', { name: 'Continuar con Google' }).click();
  await matchText(page, '.hero h1', 'Cabecera de papel');
  assert.equal(await page.locator('.hero').getAttribute('data-theme'), 'oceano');
  assert.match(await page.locator('.hero').innerText(), /CIUDAD IMAGINARIA[\s\S]*Paseo de prueba[\s\S]*Grupo de ejemplo[\s\S]*Primavera/);
  assert.match(await page.locator('.time-note').innerText(), /Asia\/Kolkata/);
  assert.match(await page.locator('[data-card="util"]').innerText(), /3 h 30 min más/);
  assert.equal(await page.locator('#today-title').innerText(), 'Hoy');
  assert.match(await page.locator('.schedule').innerText(), /Abrir museo[\s\S]*Llamar a casa/);
  const first = page.locator('.day-choice').nth(0), second = page.locator('.day-choice').nth(1);
  assert.equal(await first.getAttribute('aria-pressed'), 'true');
  const maps = page.getByRole('link', { name: 'Ver en Google Maps' });
  assert.equal(await maps.count(), 1);
  assert.equal(await maps.getAttribute('href'), 'https://www.google.com/maps/search/?api=1&query=Calle%20de%20Papel%201');
  assert.equal(await maps.getAttribute('rel'), 'noopener noreferrer');
  await second.click();
  assert.equal(new URL(page.url()).searchParams.get('fecha'), next);
  assert.equal(await second.getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('[data-field="plan"]').innerText(), /^Plan\s+Plan del jardín$/u);
  assert.equal(await page.locator('.day-weather').innerText(), 'Previsión no disponible');
  assert.equal(await page.locator('.day-content img').count(), 0);
  await page.goBack();
  await matchText(page, '#today-title', 'Hoy');
  await page.goForward();
  await matchText(page, '.day-content', 'Plan del jardín');
  await page.getByRole('button', { name: 'Hoy automático' }).click();
  assert.equal(new URL(page.url()).searchParams.has('fecha'), false);
  assert.equal(await first.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.day-auto').getAttribute('aria-pressed'), 'true');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(calls, ['viajes']);
});

test('móvil: relojes vivos, tiempo por día, vuelo programado y resumen por portapapeles', async t => {
  const start = new Date('2032-04-03T19:00:00Z');
  const weatherCalls = [];
  const { page } = await mobile(t, { timezoneId: 'Europe/Madrid', sharedDoc: doc(trip('papel', 'Ficción', {
    activa: true, tz: 'Asia/Kolkata', lat: 1, lon: 2, destino: 'Ciudad imaginaria',
    dias: [{ fecha: date, lat: 3, lon: 4, plan: ['Paseo', 'https://example.test'] },
      { fecha: next, plan: 'Jardín', tiempo: 'Cielo cubierto' }],
    vuelos: [{ codigo: 'ZZ42', fecha: date, origen: 'AAA', destino: 'BBB', salida: `${date}T01:00+05:30`,
      tz_origen: 'Asia/Kolkata', antelacion_min: 60 }]
  })), forecast: (route, url, json) => {
    weatherCalls.push(url);
    if (url.searchParams.get('latitude') === '1') return json(route, 503, {});
    return json(route, 200, { current: { time: `${date}T00:30`, temperature_2m: 17 }, daily: {
      time: [date], weather_code: [3], temperature_2m_max: [20], temperature_2m_min: [10], precipitation_probability_max: [0]
    } });
  } });
  await page.clock.install({ time: new Date(+start - 1000) });
  await page.clock.pauseAt(start);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copiedText = text; } } });
  });
  await page.goto(guide('papel'));
  await matchText(page, '.hero-clocks', /Aquí 21:00.*Destino 00:30/u);
  await matchText(page, '.day-weather', /Ahora 17 °C.*lluvia 0%/u);
  assert.equal(await page.locator('#day-card .day-weather').count(), 1);
  assert.equal(await page.locator('#day-card header .today-date + .day-weather[role="status"]').count(), 1);
  assert.equal(await page.locator('[data-field="tiempo"]').count(), 0);
  const flights = page.locator('#day-card [data-field="vuelos"]');
  assert.match(await flights.innerText(), /ZZ42 · AAA → BBB.*GMT\+5:30[\s\S]*Confirmar en la app[\s\S]*Estar en el aeropuerto[\s\S]*Faltan 30 min/u);
  assert.equal(await flights.getByText('Flightradar24').getAttribute('href'), 'https://www.flightradar24.com/ZZ42');
  assert.equal(await flights.getByText('FlightAware').getAttribute('href'), 'https://www.flightaware.com/live/flight/ZZ42');
  await page.clock.fastForward(60_000);
  await matchText(page, '.hero-clocks', /Aquí 21:01.*Destino 00:31/u);
  await matchText(page, '.flight-countdown', 'Faltan 29 min');
  await page.getByRole('button', { name: 'Compartir resumen', exact: true }).click();
  await matchText(page, '.share-status', 'Resumen copiado.');
  const result = await page.evaluate(() => window.copiedText);
  assert.match(result, /Ciudad imaginaria\nTiempo: Ahora 17 °C.*\nVuelos\n- ZZ42[\s\S]*Plan\n- Paseo/u);
  assert.doesNotMatch(result, /https|example\.test/u);
  const unavailable = page.waitForResponse(response => response.url().startsWith('https://api.open-meteo.com/') && response.status() === 503);
  await page.locator('.day-choice').nth(1).click();
  await unavailable;
  await matchText(page, '.day-weather', 'Cielo cubierto');
  assert.equal(await flights.count(), 0);

  assert.deepEqual(weatherCalls.map(u => [u.searchParams.get('latitude'), u.searchParams.get('timezone')]),
    [['3', 'Asia/Kolkata'], ['1', 'Asia/Kolkata']]);
});

function imageDocs() {
  const sharedDoc = structuredClone(shared), casaDoc = structuredClone(casa);
  const [family, , lisboa] = sharedDoc.viajes;
  family.ficha.dias[0].imagen = azul;
  family.ficha.dias[1].imagen = amarillo;
  lisboa.ficha_lisboa.dias[0].imagen = roto;
  lisboa.ficha_lisboa.dias[1].imagen = { ...azul, base64: 'https://example.test/no.jpg' };
  casaDoc.viajes[0].ficha.dias[0].imagen = { ...amarillo, alt: 'Imagen ficticia de Casa' };
  return { sharedDoc, casaDoc };
}

async function trackBlobs(page) {
  await page.addInitScript(() => {
    const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
    window.mockBlobs = { urls: [], revoked: [] };
    URL.createObjectURL = blob => {
      const url = create(blob);
      window.mockBlobs.urls.push([url, blob.type]);
      return url;
    };
    URL.revokeObjectURL = url => { window.mockBlobs.revoked.push(url); revoke(url); };
  });
}

test('imágenes en móvil: solo con sesión, alt y tamaño responsive, cambia y revoca al navegar o salir', async t => {
  const { page, calls } = await mobile(t, { role: 'guest', ...imageDocs() });
  await trackBlobs(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(guide('papel'));
  await matchText(page, '#status', 'Sin sesión');
  assert.deepEqual(calls, []);
  assert.deepEqual(await page.evaluate(() => window.mockBlobs.urls), []);
  await page.getByRole('button', { name: 'Continuar con Google' }).click();
  const first = page.getByRole('img', { name: azul.alt });
  await matchText(page, '.hero h1', 'Cabecera de papel');
  await first.waitFor({ state: 'visible', timeout: 5000 });
  const firstUrl = await first.getAttribute('src');
  assert.match(firstUrl, /^blob:/u);
  assert.deepEqual(await first.evaluate(img => ({ width: img.naturalWidth, height: img.naturalHeight,
    fits: img.getBoundingClientRect().right <= img.closest('.day-section').getBoundingClientRect().right + 0.5 && document.documentElement.scrollWidth <= innerWidth
  })), { width: 400, height: 16, fits: true });
  await page.getByRole('button', { name: 'Siguiente' }).click();
  const second = page.getByRole('img', { name: amarillo.alt });
  await second.waitFor({ state: 'visible' });
  assert.equal(await first.count(), 0);
  const secondUrl = await second.getAttribute('src');
  await page.goBack();
  await first.waitFor({ state: 'visible' });
  const currentUrl = await first.getAttribute('src');
  await page.getByRole('button', { name: 'Salir' }).click();
  await matchText(page, '#status', 'Sin sesión');
  assert.equal(await first.count(), 0);
  assert.deepEqual(await page.evaluate(() => window.mockBlobs), {
    urls: [firstUrl, secondUrl, currentUrl].map(url => [url, 'image/jpeg']), revoked: [firstUrl, secondUrl, currentUrl]
  });
  assert.deepEqual(calls, ['viajes']);
});

test('Lisboa histórica: muestra un JPEG válido y conserva el plan si falla otro o llegan referencias externas', async t => {
  const options = imageDocs();
  const { sharedDoc } = options;
  const lisboa = sharedDoc.viajes.find(trip => trip.id === 'lisboa');
  const third = '2032-04-06';
  lisboa.fin = third;
  lisboa.ficha_lisboa.dias.push({ fecha: third, tipo: 'vuelta', plan: 'Paseo de prueba', imagen: amarillo });
  const { page, calls } = await mobile(t, options);
  await trackBlobs(page);
  await page.goto(`${origin}${legacy}?fecha=${date}`);
  await matchText(page, '[data-field="imagen"] p', `Imagen no disponible. ${azul.alt}`);
  assert.equal(await page.locator('[data-field="imagen"] img').count(), 0);
  const blobs = await page.evaluate(() => window.mockBlobs);
  assert.equal(blobs.urls.length, 1);
  assert.deepEqual(blobs.revoked, [blobs.urls[0][0]]);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  assert.equal(await page.locator('[data-field="imagen"]').count(), 0);
  assert.equal(await page.getByText('Puente de prueba').isVisible(), true);
  assert.deepEqual(await page.evaluate(() => window.mockBlobs), blobs);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('img', { name: amarillo.alt }).waitFor({ state: 'visible' });
  assert.deepEqual(calls, ['viajes']);
});

test('imágenes Casa: Familia no consulta Casa; el iframe autorizado limpia la imagen al perder sesión', async t => {
  const family = await mobile(t, imageDocs());
  await trackBlobs(family.page);
  await family.page.goto(guide('solo-casa'));
  await matchText(family.page, '#status', 'Guía no disponible.');
  assert.deepEqual(family.calls, ['viajes']);
  assert.deepEqual(await family.page.evaluate(() => window.mockBlobs.urls), []);

  const { page, calls } = await mobile(t, { ...imageDocs(), role: 'guest', parent: true });
  await trackBlobs(page);
  await page.goto(`${origin}/casa/`);
  const frame = page.frameLocator('iframe');
  const image = frame.getByRole('img', { name: 'Imagen ficticia de Casa' });
  await matchText(frame, '.hero h1', 'Visita de Casa ficticia');
  await image.waitFor({ state: 'visible', timeout: 5000 });
  const url = await image.getAttribute('src');
  await page.evaluate(() => { window.casaOk = false; });
  await matchText(frame, '#status', 'Sin sesión');
  assert.equal(await image.count(), 0);
  assert.deepEqual(await frame.locator('body').evaluate(() => window.mockBlobs.revoked), [url]);
  assert.deepEqual(calls, ['viajes', 'viajes_casa']);
});

test('móvil: husos con la misma hora se condensan en un reloj', async t => {
  const { page } = await mobile(t, { timezoneId: 'Europe/Madrid', sharedDoc: doc(trip('papel', 'Ficción', {
    activa: true, tz: 'Europe/Paris', dias: [{ fecha: date }]
  })) });
  await page.goto(guide('papel'));
  await matchText(page, '.hero-clocks', 'Aquí 21:00 · Misma hora en destino');
});

test('tema india: SVG inocuo, contraste AA y composición a 320, 393 y 1024 px', async t => {
  const ficha = { activa: true, destino: 'Ciudad imaginaria', subtitulo: 'Paseo de prueba',
    grupo: 'Grupo de ejemplo', chips: ['Primavera'], dias: [{ fecha: date, plan: 'Plan del museo' }] };
  const { page, calls } = await mobile(t, { sharedDoc: doc(...shared.viajes,
    trip('museo', 'Un paseo de prueba con un título largo', { ...ficha, tema: 'india' }),
    trip('neutro', 'Cabecera neutra', { ...ficha, tema: 'no-registrado' })) });
  await page.goto(guide('museo'));
  await matchText(page, '.hero h1', 'Un paseo de prueba');
  const art = page.locator('.hero[data-theme="india"] > svg.hero-art');
  assert.equal(await art.count(), 1);
  assert.equal(await art.getAttribute('aria-hidden'), 'true');
  assert.equal(await art.getAttribute('focusable'), 'false');
  await matchText(page, '.day-content', 'Plan del museo');
  for (const width of [320, 393, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    const result = await page.evaluate(expectedWidth => {
      const hero = document.querySelector('.hero');
      const copy = hero.querySelector('.hero-copy');
      const svg = hero.querySelector('svg');
      const chip = hero.querySelector('.chips li');
      const heroBox = hero.getBoundingClientRect(), artBox = svg.getBoundingClientRect();
      const copyBox = copy.getBoundingClientRect(), heroStyle = getComputedStyle(hero);
      const luminance = color => color.match(/\d+/g).slice(0, 3).map(n => {
        const c = Number(n) / 255;
        return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
      }).reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
      const ratio = (a, b) => {
        const colors = [luminance(a), luminance(b)];
        return (Math.max(...colors) + .05) / (Math.min(...colors) + .05);
      };
      const chipStyle = getComputedStyle(chip);
      return {
        fits: window.innerWidth === expectedWidth && document.documentElement.scrollWidth <= expectedWidth &&
          copy.scrollWidth <= Math.ceil(copyBox.width) && copyBox.right < artBox.left &&
          artBox.width > 0 && artBox.height > 0 && artBox.right <= heroBox.right && artBox.bottom <= heroBox.bottom,
        background: heroStyle.backgroundImage,
        text: Math.min(...[...copy.querySelectorAll('h1, p')].map(node => ratio(getComputedStyle(node).color, heroStyle.backgroundColor))),
        chip: ratio(chipStyle.color, chipStyle.backgroundColor)
      };
    }, width);
    assert.ok(result.fits, `Ancho de ${width} px: sin desbordamiento ni solape`);
    assert.equal(result.background, 'none');
    assert.ok(result.text >= 4.5 && result.chip >= 4.5);
    t.diagnostic(`${width} px · texto ${result.text.toFixed(2)}:1 · chips ${result.chip.toFixed(2)}:1`);
  }
  for (const [id, title, theme] of [['neutro', 'Cabecera neutra', null], ['papel', 'Cabecera de papel', 'oceano']]) {
    await page.goto(guide(id));
    await matchText(page, '.hero h1', title);
    assert.equal(await page.locator('.hero').getAttribute('data-theme'), theme);
    assert.equal(await page.locator('.hero svg').count(), 0);
  }
  assert.deepEqual(calls, ['viajes', 'viajes', 'viajes']);
});

test('móvil: inactiva, ausente, privada y selector inválido son indistinguibles para Familia', async t => {
  const { page, calls } = await mobile(t);
  for (const id of ['apagado', 'no-existe', 'solo-casa&doc=viajes_casa&scope=casa', 'papel&viaje=solo-casa', 'papel%2Fsolo-casa']) {
    await page.goto(guide(id));
    await matchText(page, '#status', 'Guía no disponible.');
    assert.equal(await page.locator('#status').innerText(), 'Guía no disponible.');
    assert.equal(await page.locator('#app').innerHTML(), '');
  }
  assert.deepEqual(calls, ['viajes', 'viajes', 'viajes']);
});

test('móvil: denegación y documento ausente usan el mismo estado neutro', async t => {
  for (const role of ['denied', 'missing-doc']) {
    const { page, calls } = await mobile(t, { role });
    await page.goto(guide('papel'));
    await matchText(page, '#status', 'Guía no disponible.');
    assert.equal(await page.locator('#status').innerText(), 'Guía no disponible.');
    assert.deepEqual(calls, ['viajes']);
  }
});

test('móvil: Lisboa conserva su URL, fecha y tipos legacy; no permite cambiar de id', async t => {
  const { page, calls } = await mobile(t);
  const requests = fichaRequests(page);
  await page.goto(`${origin}${legacy}?fecha=${next}`);
  await matchText(page, '.day-content', 'Puente de prueba');
  await assertLisboaBanner(page, t);
  assertFreshAssets(requests, ['ficha.css', 'app.mjs', 'logic.mjs', 'shell.mjs']);
  assert.match(await page.locator('.today-date').innerText(), /Belém/);
  assert.equal(new URL(page.url()).pathname, legacy);
  assert.equal(await page.locator('.day-choice').nth(1).getAttribute('aria-pressed'), 'true');
  await page.goto(`${origin}${legacy}?viaje=solo-casa&fecha=${next}`);
  await matchText(page, '#status', 'Guía no disponible.');
  assert.deepEqual(calls, ['viajes']);
});

test('Compartir hoy: enlace limpio, copia, scroll tras Google e historial manual', async t => {
  const { page, calls } = await mobile(t, { role: 'guest' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    window.dayScrolls = [];
    const scroll = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) {
      if (this.id === 'day-card') window.dayScrolls.push(options.behavior);
      return scroll.call(this, options);
    };
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.copiedToday = text; } } });
  });
  await page.goto(guide('papel', `&dia=hoy&fecha=${next}#privado`));
  await matchText(page, '#status', 'Sin sesión');
  assert.deepEqual(await page.evaluate(() => window.dayScrolls), []);
  await page.getByRole('button', { name: 'Continuar con Google' }).click();
  await page.waitForFunction(() => window.dayScrolls.length === 1);
  assert.deepEqual(await page.evaluate(() => window.dayScrolls), ['instant']);
  await matchText(page, '#today-title', 'Hoy');
  const shareToday = page.getByRole('button', { name: 'Compartir hoy', exact: true });
  const clean = guide('papel', '&dia=hoy');
  await shareToday.click();
  await matchText(page, '.today-link-status', 'Enlace copiado.');
  assert.equal(await page.evaluate(() => window.copiedToday), clean);
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: async payload => { window.sharedToday = payload; } }));
  await shareToday.click();
  assert.deepEqual(await page.evaluate(() => window.sharedToday), { title: 'Cabecera de papel', url: clean });
  await page.locator('.day-choice').nth(1).click();
  assert.equal(new URL(page.url()).searchParams.has('dia'), false);
  await matchText(page, '.day-content', 'Plan del jardín');
  await page.goBack();
  await matchText(page, '#today-title', 'Hoy');
  assert.deepEqual(await page.evaluate(() => window.dayScrolls), ['instant']);
  assert.deepEqual(calls, ['viajes']);
});

const natasDays = [{ fecha: date, plan: 'Paseo de prueba' }];
const counterKeys = { p1: 'campo_1', p2: 'campo_2', p3: 'campo_3', p4: 'campo_4' };
const natasDoc = (natas = true, claves_natas = counterKeys) => doc(
  trip('lisboa', 'Lisboa ficticia', { activa: true, extras: { natas }, claves_natas, dias: natasDays }),
  trip('india', 'India ficticia', { activa: true, tema: 'india', extras: { natas: true }, dias: natasDays }),
  trip('otro', 'Otra ficha', { activa: true, tema: 'lisboa', extras: { natas: true }, dias: natasDays }));
const natasCard = view => view.locator('[data-card="natas"]');

test('Compartir hoy y natas en móvil: después del banner y antes del selector y del plan', async t => {
  const { page } = await mobile(t, { sharedDoc: natasDoc() });
  for (const url of [guide('lisboa', `&fecha=${date}`), `${origin}${legacy}?fecha=${date}`]) {
    await page.goto(url);
    await matchText(page, '.day-content', 'Paseo de prueba');
    for (const width of [320, 393]) {
      await page.setViewportSize({ width, height: 900 });
      const card = natasCard(page);
      assert.equal(await card.count(), 1);
      assert.ok(await card.evaluate(node => {
        const banner = document.querySelector('.hero');
        const selector = document.querySelector('.day-picker');
        const plan = document.querySelector('.day-content');
        const box = el => el.getBoundingClientRect();
        const share = document.querySelector('.today-link');
        return banner.nextElementSibling === node.parentElement && node.parentElement.firstElementChild === share &&
          share.nextElementSibling === node && node.nextElementSibling.matches('.guide-sections') &&
          box(banner).bottom <= box(share).top && box(share).bottom <= box(node).top &&
          box(node).height > 0 && box(node).bottom <= box(selector).top &&
          box(selector).height > 0 && box(selector).bottom <= box(plan).top && box(plan).height > 0;
      }), `${new URL(url).pathname} · ${width} px: banner, natas, selector y plan, en ese orden`);
    }
  }
});

test('natas móvil: cuatro etiquetas genéricas, suelo cero y ronda en una transacción', async t => {
  const { page } = await mobile(t, { role: 'guest', sharedDoc: natasDoc() });
  const assets = fichaRequests(page);
  await page.goto(guide('lisboa'));
  assert.equal(await natasCard(page).count(), 0);
  await page.getByRole('button', { name: 'Continuar con Google' }).click();
  const card = natasCard(page), status = card.locator('.natas-status');
  await matchText(card, '.natas-total', 'Total: 0');
  assertFreshAssets(assets, ['app.mjs', 'logic.mjs', 'natas.mjs', 'ficha.css']);
  assert.deepEqual(await card.locator('li > span:first-child').allTextContents(), ['Participante 1', 'Participante 2', 'Participante 3', 'Participante 4']);
  await page.setViewportSize({ width: 320, height: 900 });
  assert.ok(await card.locator('.natas-step').evaluateAll(nodes => nodes.every(node => {
    const box = node.getBoundingClientRect(); return box.width >= 44 && box.height >= 44 && box.right <= innerWidth;
  })));
  const plus = card.getByRole('button', { name: 'Sumar una nata a Participante 1' });
  const minus = card.getByRole('button', { name: 'Quitar una nata a Participante 1' });
  const all = card.getByRole('button', { name: '¡Natas para todos!' });
  assert.ok(await minus.isDisabled());
  await plus.tap();
  await matchText(card, '.natas-total', 'Total: 1');
  await minus.tap();
  await matchText(card, '.natas-total', 'Total: 0');
  assert.ok(await minus.isDisabled());
  await page.evaluate(() => { window.mockHoldCommit = true; });
  await all.tap();
  await matchText(card, '.natas-status', 'Guardando…');
  assert.ok(await card.locator('.natas-step, .natas-all').evaluateAll(nodes => nodes.every(node => node.disabled)));
  assert.equal(await card.locator('.natas-total').innerText(), 'Total: 0');
  await page.waitForFunction(() => !!window.mockReleaseCommit);
  await page.evaluate(() => window.mockReleaseCommit());
  await matchText(card, '.natas-total', 'Total: 4');
  assert.deepEqual(await card.locator('.natas-number').allTextContents(), ['1', '1', '1', '1']);
  const events = await page.evaluate(() => window.mockCounterEvents);
  assert.deepEqual(events.filter(([name]) => name === 'transaction'), Array(3).fill(['transaction', 'local']));
  assert.deepEqual(events.filter(([name]) => name === 'commit').map(([, next]) => next), [
    { campo_1: 1, campo_2: 0, campo_3: 0, campo_4: 0, updatedAt: 'mock-server-timestamp' },
    { campo_1: 0, campo_2: 0, campo_3: 0, campo_4: 0, updatedAt: 'mock-server-timestamp' },
    { campo_1: 1, campo_2: 1, campo_3: 1, campo_4: 1, updatedAt: 'mock-server-timestamp' }
  ]);
  await page.evaluate(() => window.mockCounterSnapshot({ campo_1: 500, campo_2: 1, campo_3: 1, campo_4: 1 }));
  await matchText(card, '.natas-total', 'Total: 503');
  assert.ok(await plus.isDisabled() && await all.isDisabled());
  await page.evaluate(() => { history.pushState(null, '', '?viaje=india'); dispatchEvent(new PopStateEvent('popstate')); });
  await matchText(page, '.hero h1', 'India ficticia');
  assert.equal(await card.count(), 0);
  assert.equal(await status.count(), 0);
  assert.deepEqual(await page.evaluate(() => window.mockCounterEvents.at(-1)), ['stop']);
});

test('natas móvil: etiquetas privadas tras entrar; las inválidas no salen en filas ni botones', async t => {
  const payload = natasDoc();
  const alias = 'W'.repeat(32);
  payload.viajes[0].ficha.etiquetas_natas = {
    campo_1: '  Brújula  ', campo_2: '<img src=x onerror=alert(1)>', campo_3: alias,
    campo_4: 'Invisible\u202e', otra: 'Etiqueta ajena'
  };
  const { page, calls } = await mobile(t, { role: 'guest', sharedDoc: payload });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(guide('lisboa'));
  await matchText(page, '#status', 'Sin sesión');
  assert.equal(await natasCard(page).count(), 0);
  assert.deepEqual(calls, []);
  await page.getByRole('button', { name: 'Continuar con Google' }).click();
  const card = natasCard(page);
  await matchText(card, '.natas-total', 'Total: 0');
  assert.deepEqual(calls, ['viajes']);
  assert.deepEqual(await card.locator('.natas-label').allTextContents(), ['Brújula', 'Participante 2', alias, 'Participante 4']);
  assert.equal(await card.locator('img').count(), 0);
  assert.doesNotMatch(await card.innerHTML(), /onerror|Invisible|Etiqueta ajena/u);
  assert.ok(await card.locator('.natas-label').evaluateAll(nodes => nodes.every(node => node.scrollWidth <= node.clientWidth)));
  assert.ok(await card.getByRole('button', { name: 'Quitar una nata a Brújula' }).isDisabled());
  await card.getByRole('button', { name: 'Sumar una nata a Brújula' }).tap();
  await matchText(card, '.natas-total', 'Total: 1');
  const events = await page.evaluate(() => window.mockCounterEvents);
  assert.deepEqual(events.find(([kind]) => kind === 'commit')?.[1],
    { campo_1: 1, campo_2: 0, campo_3: 0, campo_4: 0, updatedAt: 'mock-server-timestamp' });
  await page.getByRole('button', { name: 'Salir', exact: true }).click();
  await matchText(page, '#status', 'Sin sesión');
  assert.equal(await card.count(), 0);
});

test('natas móvil: sin mapa válido no abre Firestore ni muestra ceros ni permite escribir', async t => {
  for (const keys of [null, { ...counterKeys, p2: counterKeys.p1 }]) {
    const { page } = await mobile(t, { sharedDoc: natasDoc(true, keys) });
    await page.goto(guide('lisboa'));
    await matchText(page, '.day-content', 'Paseo de prueba');
    const card = natasCard(page);
    await matchText(card, '.natas-status', 'El contador está pendiente de configuración.');
    assert.deepEqual(await card.locator('.natas-number').allTextContents(), ['—', '—', '—', '—']);
    assert.equal(await card.locator('.natas-total').innerText(), '');
    assert.equal(await card.locator('.natas-step:enabled, .natas-all:enabled').count(), 0);
    assert.equal(await page.evaluate(() => !!window.mockCounterEvents), false);
  }
});

test('natas móvil: sin bandera booleana ni en India u otra ficha, tampoco se conecta al SDK', async t => {
  const { page } = await mobile(t, { sharedDoc: natasDoc('true') });
  for (const [url, title] of [[guide('lisboa'), 'Lisboa ficticia'], [`${origin}${legacy}`, 'Lisboa ficticia'],
    [guide('india'), 'India ficticia'], [guide('otro'), 'Otra ficha']]) {
    await page.goto(url);
    await matchText(page, '.hero h1', title);
    assert.equal(await natasCard(page).count(), 0);
    assert.equal(await page.locator('.hero + .trip-content > .guide-sections + .days').count(), 1);
    assert.equal(await page.evaluate(() => !!window.mockCounterEvents), false);
  }
});

test('natas móvil: denegación, regla pendiente, errores de red y reintento sin cambios fantasma', async t => {
  const { page } = await mobile(t, { sharedDoc: natasDoc(), counterReadError: 'permission-denied' });
  await page.goto(guide('lisboa'));
  const card = natasCard(page), plus = card.getByRole('button', { name: 'Sumar una nata a Participante 2' });
  const retry = card.getByRole('button', { name: 'Reintentar' });
  await matchText(card, '.natas-status', /Sin permiso.*regla aún no esté publicada/u);
  assert.ok(await plus.isDisabled());
  await page.evaluate(() => { window.mockReadError = ''; });
  await retry.tap();
  await matchText(card, '.natas-total', 'Total: 0');
  await page.evaluate(() => { window.mockOnline = false; window.dispatchEvent(new Event('offline')); });
  await matchText(card, '.natas-status', 'Sin conexión');
  assert.ok(await plus.isDisabled());
  await page.evaluate(() => { window.mockOnline = true; window.dispatchEvent(new Event('online')); });
  assert.equal(await plus.isEnabled(), true);
  await page.evaluate(() => window.mockCounterSnapshot(null, { fromCache: true }));
  await matchText(card, '.natas-status', 'Sin conexión');
  assert.ok(await plus.isDisabled());
  await page.evaluate(() => window.mockCounterSnapshot(null, {}));
  await page.evaluate(() => { window.mockWriteError = 'unavailable'; });
  await plus.tap();
  await matchText(card, '.natas-status', 'Sin conexión');
  assert.equal(await card.locator('.natas-total').innerText(), 'Total: 0');
  await page.evaluate(() => { window.mockWriteError = 'permission-denied'; });
  await plus.tap();
  await matchText(card, '.natas-status', /Sin permiso.*regla aún no esté publicada/u);
  assert.ok(await plus.isDisabled());
  assert.equal(await page.evaluate(() => window.mockCounterEvents.filter(([kind]) => kind === 'commit').length), 0);
});

test('natas en Casa: usa el SDK autenticado del padre, no otro Google; un token REST solo no sirve', async t => {
  for (const parentSdk of [true, false]) {
    const { page } = await mobile(t, { parent: true, parentTrip: 'lisboa', parentSdk, role: 'guest', sharedDoc: natasDoc() });
    await page.clock.install({ time: new Date('2032-04-03T19:00:00Z') });
    await page.goto(`${origin}/casa/`);
    const frame = page.frameLocator('iframe'), card = natasCard(frame);
    await matchText(frame, '.hero h1', 'Lisboa ficticia');
    assert.equal(await frame.locator('#sign-in').isVisible(), false);
    if (parentSdk) {
      await matchText(card, '.natas-total', 'Total: 0');
      await card.getByRole('button', { name: '¡Natas para todos!' }).tap();
      await matchText(card, '.natas-total', 'Total: 4');
      assert.deepEqual(await page.evaluate(() => window.mockCounterEvents.find(([kind]) => kind === 'transaction')), ['transaction', 'casa']);
      await page.evaluate(() => { window.casaOk = false; });
      // Fuerza el siguiente sondeo, aunque Chromium ralentice los temporizadores del iframe.
      await page.clock.runFor(1000);
      await matchText(frame, '#status', 'Sin sesión');
      assert.equal(await card.count(), 0);
      assert.deepEqual(await page.evaluate(() => window.mockCounterEvents.at(-1)), ['stop']);
    } else {
      await matchText(card, '.natas-status', 'Sin sesión de Firebase');
      assert.ok(await card.getByRole('button', { name: '¡Natas para todos!' }).isDisabled());
      assert.equal(await card.getByRole('link', { name: 'Abrir Lisboa fuera de Casa' }).isVisible(), true);
    }
    assert.equal(await frame.locator('html').evaluate(() => !!window.mockCounterEvents), false);
  }
});

test('móvil: Casa heredada abre la guía privada sin Google y limpia la vista al perder la sesión', async t => {
  const { page, calls } = await mobile(t, { role: 'guest', parent: true });
  await page.goto(`${origin}/casa/`);
  const frame = page.frameLocator('iframe');
  await matchText(frame, '.hero h1', 'Visita de Casa ficticia');
  assert.equal(await frame.locator('#sign-out').isVisible(), false);
  assert.equal(await frame.locator('#sign-in').isVisible(), false);
  assert.deepEqual(calls, ['viajes', 'viajes_casa']);
  await page.evaluate(() => { window.casaOk = false; });
  await matchText(frame, '#status', 'Sin sesión');
  assert.equal(await frame.locator('#app').innerHTML(), '');
  assert.deepEqual(calls, ['viajes', 'viajes_casa']);
});

test('móvil: claim Casa en página completa; cambiar selector por historial vuelve a autorizar', async t => {
  const { page, calls } = await mobile(t, { role: 'casa' });
  await page.goto(guide('solo-casa'));
  await matchText(page, '.hero h1', 'Visita de Casa ficticia');
  await page.evaluate(() => { history.pushState(null, '', '?viaje=papel'); dispatchEvent(new PopStateEvent('popstate')); });
  await matchText(page, '.hero h1', 'Cabecera de papel');
  assert.deepEqual(calls, ['viajes', 'viajes_casa', 'viajes']);
  await page.getByRole('button', { name: 'Salir' }).click();
  await matchText(page, '#status', 'Sin sesión');
  assert.equal(await page.locator('#app').innerHTML(), '');
});

test('móvil: el resumen autenticado enlaza solo guías activas y no consulta Casa como Familia', async t => {
  const { page, calls } = await mobile(t);
  const requests = fichaRequests(page);
  await page.goto(`${origin}/viajes/`);
  await page.locator('#app').waitFor({ state: 'visible', timeout: 5000 }).catch(async error => {
    throw new Error(`${await page.locator('#gate-status').innerText()} · ${JSON.stringify(await page.evaluate(() => window.mockFirestoreReads))}`, { cause: error });
  });
  if (await page.locator('#past-toggle').isVisible()) await page.locator('#past-toggle').click();
  const links = await page.getByRole('link', { name: 'Abrir guía →' }).evaluateAll(els => els.map(el => el.getAttribute('href')).sort());
  assert.deepEqual(links, [`${generic}?viaje=lisboa`, `${generic}?viaje=papel`]);
  assert.ok((await page.evaluate(() => window.mockFirestoreReads)).every(path => path === 'casa_json/viajes'));
  assert.deepEqual(calls, []);
  assertFreshAssets(requests, ['logic.mjs']);
  requests.length = 0;
  await page.locator(`a[href="${generic}?viaje=lisboa"]`).click();
  await matchText(page, '.hero h1', 'Lisboa ficticia');
  assert.equal(page.url(), guide('lisboa'));
  await assertLisboaBanner(page, t);
  assertFreshAssets(requests, ['ficha.css', 'app.mjs', 'logic.mjs', 'shell.mjs']);
  assert.deepEqual(calls, ['viajes']);
});

test('móvil: el resumen de Casa no genera enlace para la ficha privada que colisiona', async t => {
  const { page, calls } = await mobile(t, { role: 'casa' });
  await page.goto(`${origin}/viajes/`);
  await matchText(page, '#trip-list', 'Visita de Casa ficticia');
  const links = await page.getByRole('link', { name: 'Abrir guía →' }).evaluateAll(els => els.map(el => el.getAttribute('href')).sort());
  assert.deepEqual(links, [`${generic}?viaje=lisboa`, `${generic}?viaje=papel`, `${generic}?viaje=solo-casa`]);
  assert.doesNotMatch(await page.locator('#trip-list').innerText(), /Colisión ficticia/);
  assert.deepEqual(calls, ['viajes_casa']);
});

test('móvil: el Mapa de Familia tampoco consulta el documento de Casa', async t => {
  const { page, calls } = await mobile(t);
  await page.goto(`${origin}/mapa/`);
  await page.locator('#app').waitFor({ state: 'visible', timeout: 5000 });
  assert.deepEqual(await page.evaluate(() => window.mockFirestoreReads), ['casa_json/viajes', 'casa_json/viajes']);
  assert.deepEqual(calls, []);
});

test('Viajes: Hoy con 0, 1 o varios viajes, CTA solo para guías activas y filtros intactos', async t => {
  const withPlace = { dias: [{ fecha: date, donde: 'Ciudad ficticia' }], detalle: '/detalle-ficticio/' };
  const single = trip('papel', 'Cabecera de papel', shared.viajes[0].ficha, withPlace);
  const off = trip('apagado', 'Ficha apagada', { activa: false }, { quien: 'Otro grupo', detalle: '/detalle-ficticio/' });
  const scenarios = [[[], []], [[off], []], [[single], ['papel']], [[shared.viajes[0]], ['papel']],
    [[single, off, shared.viajes[2]], ['lisboa', 'papel']]];
  for (const [trips, ids] of scenarios) {
    const { page, calls } = await mobile(t, { sharedDoc: doc(...trips) });
    await page.goto(`${origin}/viajes/?fecha=${date}`);
    const today = page.locator('article.day.hoy');
    await today.waitFor();
    const ctas = today.getByRole('link', { name: 'Abrir guía →' });
    assert.deepEqual(await ctas.evaluateAll(links => links.map(link => new URL(link.href).searchParams.get('viaje')).sort()), ids);
    assert.equal(await page.locator('article.day.manana .guide-cta').count(), 0);
    assert.equal(await today.locator('.day-trip').count(), trips.length > 1 ? trips.length : 0);
    for (const width of [320, 393, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await ctas.evaluateAll(links => links.every(link => {
        const { width, height } = link.getBoundingClientRect();
        const style = getComputedStyle(link);
        return width >= 44 && height >= 44 && link.previousElementSibling?.matches('h3, .trip-hit-title') &&
          style.backgroundColor === 'rgb(34, 60, 92)' && style.borderTopColor === 'rgb(232, 186, 89)';
      })));
    }
    if (trips.length > 1) {
      await page.locator('#trip-quien').getByRole('button', { name: 'Otro grupo' }).click();
      await matchText(page, '#trip-list', 'Ficha apagada');
      assert.equal(await page.locator('#trip-list article.trip').count(), 1);
      assert.equal(await page.locator('#trip-list .guide-cta').count(), 0);
      assert.equal(await page.locator('#trip-list').getByRole('link', { name: 'Abrir detalle →' }).count(), 1);
      assert.equal(await ctas.count(), 2);
    }
    assert.deepEqual(calls, []);
  }
});

test('Viajes: tarjeta con guía pulsable, enlace por teclado, detalle y Edición de Casa independientes', async t => {
  const { page, calls } = await mobile(t, { role: 'casa' });
  await page.goto(`${origin}/viajes/?fecha=${date}`);
  const card = page.locator('article.trip').filter({ hasText: 'Visita de Casa ficticia' });
  const cta = card.getByRole('link', { name: 'Abrir guía →' });
  const padding = { x: 10, y: 10 };
  async function backToCard() {
    await page.goBack();
    await cta.waitFor();
    // content-visibility difiere el pintado de la tarjeta y del enlace extendido.
    await card.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await card.scrollIntoViewIfNeeded();
    await card.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const point = await card.evaluate((node, { x, y }) => {
      const { left, top } = node.getBoundingClientRect();
      return { x: left + node.clientLeft + x, y: top + node.clientTop + y };
    }, padding);
    await page.waitForFunction(({ x, y, href }) => document.elementFromPoint(x, y)?.closest('a.guide-cta')?.href === href,
      { ...point, href: guide('solo-casa') }, { timeout: 5000 });
  }
  await cta.waitFor();
  assert.equal(await card.evaluate(node => getComputedStyle(node).borderInlineStartColor), 'rgb(173, 123, 39)');
  await card.getByRole('button', { name: 'Editar' }).click();
  await matchText(page, '#viajes-drawer-title', 'Editar viaje de casa');
  assert.equal(new URL(page.url()).pathname, '/viajes/');
  await page.locator('#vf-close').click();
  await page.locator('#viajes-drawer-title').waitFor({ state: 'hidden', timeout: 5000 });
  const detail = card.getByRole('link', { name: 'Abrir detalle →' });
  // El cierre del editor puede dejar la tarjeta en la zona de pintado diferido.
  await detail.evaluate(link => link.scrollIntoView({ block: 'center', behavior: 'instant' }));
  // Playwright vuelve a comprobar el enlace justo al pulsar; no reutiliza
  // coordenadas que pueden moverse al reanudarse el pintado de la tarjeta.
  await detail.click({ timeout: 5000 });
  await matchText(page, 'h1', 'Detalle ficticio');
  await backToCard();
  await cta.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(guide('solo-casa'));
  await matchText(page, '.hero h1', 'Visita de Casa ficticia');
  assert.equal(page.url(), guide('solo-casa'));
  await backToCard();
  await card.click({ position: padding });
  await page.waitForURL(guide('solo-casa'));
  await matchText(page, '.hero h1', 'Visita de Casa ficticia');
  assert.equal(page.url(), guide('solo-casa'));
  assert.ok(calls.includes('viajes_casa'));
});

const pickerDates = ['2032-04-04', '2032-04-05', '2032-04-07', '2032-04-08', '2032-04-09', '2032-04-10'];
const guideRoutes = [`${origin}${legacy}`, guide('lisboa')];
const dayUrl = (url, fecha) => `${url}${url.includes('?') ? '&' : '?'}fecha=${fecha}`;

test('ambas rutas: cuatro días en grid, cinco en tira y controles táctiles a tres anchos', async t => {
  for (const count of [4, 5]) {
    const { page } = await mobile(t, { sharedDoc: doc(trip('lisboa', 'Lisboa ficticia', {
      activa: true, dias: pickerDates.slice(0, count).map(fecha => ({ fecha, plan: 'Plan ficticio' }))
    }, { fin: pickerDates.at(-1) })) });
    for (const route of guideRoutes) {
      await page.goto(dayUrl(route, date));
      await matchText(page, '.day-content', 'Plan ficticio');
      for (const width of [320, 393, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        const layout = await page.locator('.day-picker').evaluate(node => {
          const css = getComputedStyle(node);
          return { mode: css.display, snap: css.scrollSnapType, overflow: node.scrollWidth > node.clientWidth,
            fits: document.documentElement.scrollWidth <= innerWidth,
            targets: [...node.children].every(button => {
              const { width, height } = button.getBoundingClientRect();
              return width >= 44 && height >= 44 && (css.display !== 'flex' || getComputedStyle(button).scrollSnapAlign === 'center');
            }) };
        });
        assert.deepEqual(layout, count === 4
          ? { mode: 'grid', snap: 'none', overflow: false, fits: true, targets: true }
          : { mode: 'flex', snap: 'x mandatory', overflow: true, fits: true, targets: true });
      }
      assert.equal(await page.locator('.day-choice').count(), count);
    }
  }
});

test('ambas rutas: navegación vecina, historial, centrado y preferencia de movimiento', async t => {
  const { page } = await mobile(t, { sharedDoc: doc(trip('lisboa', 'Lisboa ficticia', {
    activa: true, dias: pickerDates.map((fecha, index) => ({ fecha, plan: `Plan ficticio ${index + 1}` }))
  }, { fin: pickerDates.at(-1) })) });
  await page.addInitScript(() => {
    window.centered = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) {
      if (this.matches('.day-choice')) window.centered.push([this.querySelector('time').dateTime, options]);
      return original.call(this, options);
    };
  });
  const prev = page.getByRole('button', { name: 'Anterior' });
  const nextDay = page.getByRole('button', { name: 'Siguiente' });
  const active = page.locator('.day-choice[aria-pressed="true"] time');
  const assertActive = async fecha => assert.equal(await active.getAttribute('datetime'), fecha);
  for (const route of guideRoutes) {
    for (const motion of ['reduce', 'no-preference']) {
      await page.emulateMedia({ reducedMotion: motion });
      await page.goto(dayUrl(route, pickerDates[2]));
      await matchText(page, '.day-content', 'Plan ficticio 3');
      await assertActive(pickerDates[2]);
      await page.waitForFunction(() => window.centered.length > 0);
      assert.deepEqual(await page.evaluate(() => window.centered.at(-1)), [pickerDates[2], {
        block: 'nearest', inline: 'center', behavior: motion === 'reduce' ? 'instant' : 'smooth', container: 'nearest'
      }]);
      await page.waitForFunction(() => {
        const p = document.querySelector('.day-picker').getBoundingClientRect();
        const b = document.querySelector('.day-choice[aria-pressed=true]').getBoundingClientRect();
        return Math.abs(p.left + p.right - b.left - b.right) < 4;
      }, null, { timeout: 5000 });
      await prev.click();
      assert.equal(page.url(), dayUrl(route, next));
      await assertActive(next);
      await nextDay.click();
      assert.equal(page.url(), dayUrl(route, pickerDates[2]));
      await page.goBack();
      await assertActive(next);
      await page.goForward();
      await assertActive(pickerDates[2]);
      await page.getByRole('button', { name: 'Hoy automático' }).click();
      assert.equal(page.url(), route);
      assert.equal(await page.locator('.day-auto').getAttribute('aria-pressed'), 'true');
      await assertActive(date);
      assert.ok(await prev.isDisabled());
      await nextDay.press('Enter');
      await assertActive(next);
      await page.locator('.day-choice').last().click();
      assert.equal(page.url(), dayUrl(route, pickerDates.at(-1)));
      assert.ok(await nextDay.isDisabled());
      assert.ok(await prev.isEnabled());
    }
  }
});

test('secciones presentes, anclas estables y timeline legible con horas, actividad y dirección', async t => {
  const { page } = await mobile(t, { sharedDoc: doc(trip('lisboa', 'Lisboa ficticia', {
    activa: true, extras: { natas: true, utiles: true }, util: { entradas_app: true },
    dias: [{ fecha: date, tiempo: 'Cielo de prueba', horarios: [{ hora: '08:00', actividad: 'Paseo' }] }],
    vuelos: [{ codigo: 'ZZ42', salida: { aeropuerto: 'AAA', hora: '06:00' }, llegada: { aeropuerto: 'BBB', hora: '07:00' } }],
    reservas: [{ tipo: 'hotel', nombre: 'Hotel ficticio' }, { tipo: 'parking', ubicacion: 'Parking ficticio' },
      { tipo: 'comida', nombre: 'Mesa de papel', fecha: date, hora: '13:00', hasta: '14:00', direccion: 'Calle de Papel 1' },
      { tipo: 'visita', nombre: 'Sin hora', fecha: next }]
  }), trip('vacio', 'Guía sin secciones', { activa: true })) });
  const nav = page.getByRole('navigation', { name: 'Secciones de la guía' });
  for (const route of guideRoutes) {
    await page.goto(dayUrl(route, date));
    await matchText(page, 'header .day-weather', 'Cielo de prueba');
    assert.deepEqual(await nav.getByRole('link').evaluateAll(nodes => nodes.map(node => node.hash)),
      ['#natas', '#dias', '#vuelos', '#hotel', '#parking', '#reservas', '#util']);
    for (const width of [320, 393, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await nav.getByRole('link').evaluateAll(nodes => nodes.every(node => {
        const target = document.querySelector(node.hash);
        const bounds = node.getBoundingClientRect();
        return document.querySelectorAll(node.hash).length === 1 && !target.hidden &&
          bounds.height === 44 && bounds.left >= 0 && bounds.right <= innerWidth;
      })));
      assert.ok(await page.locator('#day-card .schedule li').evaluateAll(rows => rows.length === 2 && rows.every(row => {
        const [left, right] = row.children;
        return left.getBoundingClientRect().right < right.getBoundingClientRect().left &&
          getComputedStyle(left.querySelector('time')).fontVariantNumeric === 'tabular-nums' &&
          getComputedStyle(row, '::before').content !== 'none';
      })));
    }
    const meal = page.locator('#day-card .schedule li').filter({ hasText: 'Mesa de papel' });
    assert.equal(await meal.locator('.schedule-when').innerText(), '13:00–14:00');
    assert.match(await meal.locator('.address').innerText(), /Calle de Papel 1/u);
    assert.match(await page.locator('#reservas .schedule-when').innerText(), /5 abr/u);
    await nav.getByRole('link', { name: 'Hotel' }).click();
    assert.equal(new URL(page.url()).hash, '#hotel');
    assert.ok(await page.getByRole('button', { name: 'Anterior' }).isDisabled());
    assert.ok(await page.getByRole('button', { name: 'Siguiente' }).isDisabled());
  }
  await page.goto(guide('vacio'));
  await matchText(page, '.hero h1', 'Guía sin secciones');
  assert.equal(await nav.count(), 0);
  assert.ok(await page.locator('.day-steps').isHidden());
});

test('ciudades solo en tira multiciudad, con etiquetas seguras en ficha común y Lisboa legado', async t => {
  const dates = [date, next, '2032-04-06', '2032-04-07', '2032-04-08'];
  const cities = ['Villa de Papel', 'fake@example.test', undefined, 'Localizador QWERTY', undefined];
  const dias = dates.map((fecha, i) => ({ fecha, tipo: 'llegada', ciudad: cities[i], plan: 'Plan ficticio' }));
  const fields = { fin: dates.at(-1), dias: [{ fecha: date, nombre: 'Descartada' }, { fecha: next, donde: 'Lago Verde' },
    { fecha: dates[2], label: 'Bahía Azul' }], estancias: [{ desde: dates[3], hasta: dates[3], nombre: 'Puerto de Papel' }] };
  const { page } = await mobile(t, { sharedDoc: doc(
    trip('multiciudad', 'Guía multiciudad', { activa: true, tema: 'india', dias }, fields),
    { id: 'lisboa', inicio: date, ...fields, ficha_lisboa: { dias } },
    trip('una-ciudad', 'Guía de una ciudad', { activa: true, dias: dias.map(day => ({ ...day, ciudad: 'Villa de Papel' })) }, { fin: fields.fin }),
    trip('cuadricula', 'Guía corta', { activa: true, dias: dias.slice(0, 4) }, fields)) });
  const picker = page.locator('.day-picker');
  for (const route of [guide('multiciudad'), `${origin}${legacy}`, guide('lisboa')]) {
    const requests = fichaRequests(page);
    await page.goto(route);
    await picker.waitFor();
    assert.equal(await picker.getAttribute('data-layout'), 'strip');
    assert.deepEqual(await picker.locator('.day-city').allTextContents(), ['Villa de Papel', 'Lago Verde', 'Bahía Azul', 'Puerto de Papel']);
    assert.equal(await picker.getByRole('button', { name: /Llegada · Villa de Papel/u }).count(), 1);
    assert.doesNotMatch(await picker.innerText(), /Descartada|QWERTY|@/u);
    for (const asset of ['app.mjs', 'logic.mjs', 'ficha.css', 'natas.mjs']) {
      assert.equal(requests.find(url => url.pathname === `${generic}${asset}`)?.searchParams.get('v'), '20261229a');
    }
  }
  for (const [id, layout] of [['una-ciudad', 'strip'], ['cuadricula', 'grid']]) {
    await page.goto(guide(id));
    await picker.waitFor();
    assert.equal(await picker.getAttribute('data-layout'), layout);
    assert.equal(await picker.locator('.day-city').count(), 0);
    assert.equal(await picker.getByRole('button', { name: /Villa de Papel/u }).count(), 0);
  }
});

test('Esta noche sigue el selector, Anterior, Siguiente y Hoy; no marca una salida o un hotel sin fecha', async t => {
  const [a, b, c, d, e, f] = [date, next, '2032-04-06', '2032-04-07', '2032-04-08', '2032-04-09'];
  const dias = [a, b, c, d, e, f].map(fecha => ({ fecha, tipo: 'centro', plan: 'Plan ficticio' }));
  const { page } = await mobile(t, { sharedDoc: doc(trip('hoteles', 'Guía con alojamientos', { activa: true, dias, reservas: [
    { tipo: 'hotel', nombre: 'Hotel del Lago', fecha_entrada: b, fecha_salida: d },
    { tipo: 'hotel', nombre: 'Hotel del Río', fecha_entrada: d },
    { tipo: 'hotel', nombre: 'Hotel del Puerto', fecha: e },
    { tipo: 'hotel', nombre: 'Hotel sin fecha', noches: 2 },
    { tipo: 'hotel', nombre: 'Hotel solo salida', fecha_salida: f },
    { tipo: 'hotel', nombre: 'Hotel de día', fecha_entrada: f, fecha_salida: f },
    { tipo: 'visita', nombre: 'Museo de Papel', fecha: a }
  ] }, { fin: f }), { id: 'lisboa', inicio: a, fin: f, ficha_lisboa: { dias,
    hotel: { nombre: 'Hotel de Papel', fecha_entrada: a, fecha_salida: c }
  } }) });
  await page.clock.setFixedTime(new Date(`${date}T12:00:00Z`));
  const button = name => page.getByRole('button', { name, exact: true });
  const select = i => page.locator('.day-choice').nth(i).click();
  const badge = page.getByText('Esta noche', { exact: true });
  async function night(name) {
    if (!name) { assert.equal(await badge.count(), 0); return; }
    await badge.waitFor({ state: 'visible' });
    assert.equal(await badge.count(), 1);
    assert.equal(await page.locator('.night-hotel strong').innerText(), name);
    assert.match(await page.locator('.night-hotel').ariaSnapshot(), /Esta noche/u);
  }
  await page.goto(guide('hoteles'));
  await matchText(page, '.schedule', 'Museo de Papel');
  await night(null);
  await select(1);
  await night('Hotel del Lago');
  await button('Siguiente').click();
  await night('Hotel del Lago');
  await button('Siguiente').click();
  await night('Hotel del Río');
  await button('Anterior').click();
  await night('Hotel del Lago');
  await select(4);
  await night('Hotel del Puerto');
  await button('Siguiente').click();
  await night(null);
  await button('Hoy automático').click();
  assert.equal(page.url(), guide('hoteles'));
  await night(null);
  for (const route of [`${origin}${legacy}`, guide('lisboa')]) {
    await page.goto(route);
    await night('Hotel de Papel');
    await button('Siguiente').click();
    await night('Hotel de Papel');
    await button('Siguiente').click();
    await night(null);
    await button('Hoy automático').click();
    await night('Hotel de Papel');
  }
});

test('Copiar dirección: API, selección de respaldo y fallo sin falso éxito a 320/393 px', async t => {
  const filtered = 'Calle de Papel 1';
  const { page } = await mobile(t, { sharedDoc: doc(trip('copia', 'Guía de copia', {
    activa: true, dias: [{ fecha: date, lugar: [
      { nombre: 'Patio de Papel', direccion: ' Calle de Papel １ ' }, { nombre: 'Patio sin dirección', direccion: 'fake@example.test' }
    ] }, { fecha: next }], reservas: [
      { tipo: 'comida', nombre: 'Mesa del Lago', fecha: date, hora: '13:00', direccion: 'Avenida del Parque de los Castillos Imaginarios 15' },
      { tipo: 'hotel', nombre: 'Hotel de Papel', fecha: date, direccion: 'Plaza de Papel 2' },
      { tipo: 'parking', ubicacion: 'Zona de papel', direccion: 'Avenida del Lago 4' }
    ]
  })) });
  await page.addInitScript(() => {
    window.copyMode = 'api';
    window.copiedTexts = [];
    Object.defineProperty(navigator, 'clipboard', { get: () => window.copyMode === 'unavailable' ? undefined : {
      async writeText(text) {
        if (window.copyMode !== 'api') throw new Error('Bloqueado');
        window.copiedTexts.push(text);
      }
    } });
    document.addEventListener('copy', event => {
      // Real Chromium copy command, with the system clipboard left untouched.
      const field = document.activeElement;
      window.copiedTexts.push(field.value.slice(field.selectionStart, field.selectionEnd));
      event.preventDefault();
    });
  });
  await page.goto(dayUrl(guide('copia'), date));
  const row = page.locator('[data-field="lugar"] li').filter({ hasText: 'Patio de Papel' }).locator('.address');
  const copy = row.getByRole('button', { name: 'Copiar dirección', exact: true });
  const status = row.locator('[aria-live=polite]');
  await copy.waitFor();
  assert.equal(await page.getByRole('button', { name: 'Copiar dirección' }).count(), 5);
  assert.equal(await page.locator('li').filter({ hasText: 'Patio sin dirección' }).locator('.address').count(), 0);
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.locator('.address').evaluateAll(rows => document.documentElement.scrollWidth <= innerWidth && rows.every(row => {
      const bounds = row.getBoundingClientRect(), button = row.querySelector('button').getBoundingClientRect();
      return getComputedStyle(row).flexWrap === 'wrap' && row.scrollWidth <= Math.ceil(bounds.width) &&
        button.width >= 44 && button.height >= 44 && button.left >= bounds.left && button.right <= bounds.right + 1;
    })), `${width}px: dirección, Maps y Copiar caben incluso en el horario`);
  }
  await copy.press('Enter');
  await matchText(row, 'button', 'Copiada');
  assert.equal(await status.textContent(), 'Dirección copiada.');
  assert.deepEqual(await page.evaluate(() => copiedTexts), [filtered]);
  await page.waitForFunction(() => document.querySelector('[data-field="lugar"] .address-copy').textContent === 'Copiar', null, { timeout: 3000 });
  assert.equal(await status.textContent(), '');
  for (const mode of ['unavailable', 'rejected']) {
    await page.evaluate(mode => { window.copyMode = mode; }, mode);
    await copy.click();
    await matchText(row, 'button', 'Copiada');
    assert.ok(await row.getByRole('textbox').isHidden());
  }
  assert.deepEqual(await page.evaluate(() => copiedTexts), [filtered, filtered, filtered]);
  await page.evaluate(() => { document.execCommand = () => false; });
  await copy.click();
  await matchText(row, '[aria-live=polite]', 'No se ha podido copiar');
  assert.equal(await copy.innerText(), 'Copiar');
  const manual = row.getByRole('textbox', { name: 'Dirección para copiar manualmente' });
  assert.deepEqual(await manual.evaluate(field => [field === document.activeElement, field.readOnly,
    field.value.slice(field.selectionStart, field.selectionEnd)]), [true, true, filtered]);
  assert.deepEqual(await page.evaluate(() => copiedTexts), [filtered, filtered, filtered]);
});
