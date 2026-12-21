import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { chromium, devices } from 'playwright-core';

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
  ...['app.mjs', 'clock.mjs', 'logic.mjs', 'shell.mjs', 'ficha.css', 'compartir.mjs', 'flight.mjs', 'weather.mjs']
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
const casa = doc(trip('solo-casa', 'Visita de Casa ficticia', { activa: true, dias: [{ fecha: date, plan: 'Plan de Casa' }] }, { privado: true }),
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

async function mobile(t, { role = 'family', parent = false, sharedDoc = shared, forecast, timezoneId = 'UTC' } = {}) {
  const context = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block', timezoneId });
  t.after(() => context.close());
  const calls = [], unexpected = [], errors = [];
  const js = (route, body) => route.fulfill({ contentType: 'text/javascript', headers: cors, body });
  const json = (route, status, value) => route.fulfill({ status, headers: cors, json: value });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (url.origin === origin) {
      if (path === '/tablon/firebase.public.json') return json(route, 200, { projectId: 'demo-project' });
      if (path === '/casa/' && parent) return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <script>window.casaOk = true; window.__casaAuth = {
          ok: () => window.casaOk, email: () => 'casa@example.test', idToken: async () => 'mock-casa'
        };</script><iframe title="Prueba Casa" style="width:100%;height:740px;border:0" src="${generic}?viaje=solo-casa"></iframe>` });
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
      export const getFirestore = () => ({});
      export const doc = (_, collection, name) => collection + '/' + name;
      export const getDocFromServer = async path => {
        window.mockFirestoreReads ??= []; window.mockFirestoreReads.push(path);
        if (path !== 'casa_json/viajes') throw new Error('mock: ámbito inesperado');
        return { exists: () => true, data: () => ({ body: ${JSON.stringify(JSON.stringify(sharedDoc))} }) };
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
      return json(route, 200, { fields: { body: { stringValue: JSON.stringify(key === 'viajes' ? sharedDoc : casa) } } });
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
  const flights = page.locator('#day-card [data-field="vuelos"]');
  assert.match(await flights.innerText(), /ZZ42 · AAA → BBB.*GMT\+5:30[\s\S]*Confirmar en la app[\s\S]*Estar en el aeropuerto[\s\S]*Faltan 30 min/u);
  assert.equal(await flights.getByText('Flightradar24').getAttribute('href'), 'https://www.flightradar24.com/ZZ42');
  assert.equal(await flights.getByText('FlightAware').getAttribute('href'), 'https://www.flightaware.com/live/flight/ZZ42');
  await page.clock.fastForward(60_000);
  await matchText(page, '.hero-clocks', /Aquí 21:01.*Destino 00:31/u);
  await matchText(page, '.flight-countdown', 'Faltan 29 min');
  await page.getByRole('button', { name: 'Compartir' }).click();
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
