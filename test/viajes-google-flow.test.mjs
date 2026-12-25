import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import test from 'node:test';
import { createGoogleLogin, googlePopupErrorMessage } from '../google-login.mjs';
import * as viajes from '../viajes/logic.mjs';
import * as ficha from '../viajes/ficha/logic.mjs';
import * as clock from '../viajes/ficha/clock.mjs';
import * as access from '../viajes/access.mjs';
import * as share from '../viajes/ficha/compartir.mjs';
import * as flight from '../viajes/ficha/flight.mjs';
import * as weather from '../viajes/ficha/weather.mjs';
import * as natas from '../viajes/ficha/natas.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const routes = [
  ['/viajes/', '#gate-sign-in', '#gate-status', read('../viajes/index.html').match(/<script type="module">([\s\S]*?)<\/script>/)[1]],
  ...['/viajes/lisboa/', '/viajes/lisboa/hoy/', '/viajes/ficha/'].map(path => [path, '#sign-in', '#status', read('../viajes/ficha/app.mjs')])
];

// Ejecuta la puerta de cada página. Solo se sustituyen el DOM, la red y el SDK de Firebase.
async function mount([path, buttonId, statusId, source], { popupCode, redirect, returnCode, frame = false } = {}) {
  const calls = [];
  const button = new EventTarget();
  button.disabled = true;
  const standalone = new URL(path, 'http://localhost');
  standalone.hidden = true;
  const nodes = new Map([[buttonId, button], ['#google-standalone', standalone]]);
  const document = {
    addEventListener() {},
    querySelector(id) {
      if (!nodes.has(id)) nodes.set(id, Object.assign(new EventTarget(), {
        classList: { add() {}, remove() {} }, replaceChildren() {}, removeAttribute() {}, setAttribute() {}
      }));
      return nodes.get(id);
    },
    body: { classList: { add() {}, remove() {} } },
    documentElement: { classList: { add() {} } }
  };
  const location = new URL(`${path}?${path === '/viajes/ficha/' ? 'viaje=ejemplo&' : ''}fecha=2032-04-04#hoy`, 'http://localhost');
  const window = new EventTarget();
  window.parent = frame ? { location } : window;
  const service = { currentUser: null };
  const browserLocalPersistence = {};
  let notify;
  const auth = {
    getAuth: () => { calls.push('getAuth'); return service; }, browserLocalPersistence,
    async setPersistence(target, persistence) {
      assert.equal(target, service);
      assert.equal(persistence, browserLocalPersistence);
      calls.push('setPersistence');
    },
    GoogleAuthProvider: class { setCustomParameters(params) { assert.equal(params.prompt, 'select_account'); } },
    onAuthStateChanged(_service, fn) { notify = fn; fn(null); },
    async getRedirectResult(target) {
      assert.equal(target, service);
      calls.push('getRedirectResult');
      if (!returnCode) return null;
      if (returnCode !== 'user') throw { code: returnCode };
      const user = { getIdToken: async () => 'synthetic-token' };
      service.currentUser = user;
      notify(user);
      return { user };
    },
    async signInWithPopup() { calls.push('popup'); if (popupCode) throw { code: popupCode }; },
    async signInWithRedirect() { calls.push('redirect'); await redirect?.(); },
    async signOut() { calls.push('signOut'); service.currentUser = null; }
  };
  const firestore = {
    getFirestore() {}, doc: (_db, collection, id) => `${collection}/${id}`,
    async getDocFromServer(doc) { calls.push(doc); throw new Error('permission-denied'); }
  };
  const fetch = async (url, opts) => {
    if (url === '/tablon/firebase.public.json') return { ok: true, json: async () => ({ projectId: 'test-project' }) };
    assert.equal(opts.headers.Authorization, 'Bearer synthetic-token');
    calls.push(new URL(url).pathname.split('/documents/')[1]);
    return { status: 403, ok: false };
  };
  const { createViajesGoogle } = new Function('window', 'location', 'createGoogleLogin', 'googlePopupErrorMessage',
    read('../viajes/google-access.mjs').replace(/^import .*\n/m, '').replace('export function ', 'function ') + '\nreturn { createViajesGoogle };')(
    window, location, createGoogleLogin, googlePopupErrorMessage
  );
  const local = { 'google-access.mjs': { createViajesGoogle }, 'logic.mjs': path === '/viajes/' ? viajes : ficha, 'ficha/logic.mjs': ficha, 'clock.mjs': clock,
    'access.mjs': access, 'compartir.mjs': share, 'flight.mjs': flight, 'weather.mjs': weather, 'natas.mjs': natas, 'shell.mjs': { mountShell() {} } };
  const remote = { 'firebase-app.js': { initializeApp() {} }, 'firebase-auth.js': auth, 'firebase-firestore.js': firestore };
  const script = source
    .replace(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"];?/g, (_, bindings, url) =>
      `const { ${bindings.replace(/\bas\b/g, ':')} } = local[${JSON.stringify(url.replace(/^(\.\/|\.\.\/)/, '').split('?')[0])}];`)
    .replace(/import\((['"])https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/([^'"]+)\1\)/g, 'Promise.resolve(remote[$1$2$1])')
    .replace(/^(?:void )?(setupGoogle|setup)\(\);$/m, 'const boot = $1();');
  await new AsyncFunction('document', 'window', 'location', 'fetch', 'local', 'remote', 'setInterval', 'MutationObserver',
    `${script}\nawait boot;`)(document, window, location, fetch, local, remote, () => {}, class { observe() {} });
  await setImmediate();
  const click = async () => {
    assert.equal(button.disabled, false);
    button.dispatchEvent(new Event('click'));
    await setImmediate();
  };
  const pageshow = persisted => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
  return { calls, button, click, pageshow, standalone, status: () => nodes.get(statusId).textContent, app: nodes.get('#app') };
}

for (const route of routes) {
  const path = route[0];
  for (const popupCode of ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment']) {
    test(`${path} ${popupCode}: redirect y reintento al volver por bfcache`, async () => {
      let finish;
      const ui = await mount(route, { popupCode, redirect: () => new Promise(resolve => { finish = resolve; }) });
      assert.deepEqual(ui.calls, ['getAuth', 'setPersistence', 'getRedirectResult']);
      await ui.click();
      assert.deepEqual(ui.calls.slice(3), ['popup', 'redirect']);
      assert.equal(ui.button.disabled, true);
      ui.pageshow(false);
      assert.equal(ui.button.disabled, true);
      ui.pageshow(true);
      assert.equal(ui.button.disabled, false);
      assert.match(ui.status(), /volver a intentarlo/);
      const old = finish;
      await ui.click();
      old();
      await setImmediate();
      assert.equal(ui.button.disabled, true);
      assert.deepEqual(ui.calls.slice(3), ['popup', 'redirect', 'popup', 'redirect']);
      finish();
    });
  }

  test(`${path} cerrar el popup permite reintentar sin redirect`, async () => {
    const ui = await mount(route, { popupCode: 'auth/popup-closed-by-user' });
    await ui.click();
    assert.match(ui.status(), /cerrado.*volver a intentarlo/);
    await ui.click();
    assert.deepEqual(ui.calls.slice(3), ['popup', 'popup']);
    assert.equal(ui.button.disabled, false);
  });

  test(`${path} un iframe sin Casa no redirige a Google dentro del marco`, async () => {
    const ui = await mount(route, { popupCode: 'auth/popup-blocked', frame: true });
    assert.deepEqual(ui.calls, ['getAuth', 'setPersistence']);
    await ui.click();
    assert.deepEqual(ui.calls.slice(2), ['popup']);
    assert.equal(ui.standalone.hidden, false);
    assert.equal(ui.standalone.href, `http://localhost${path}?${path === '/viajes/ficha/' ? 'viaje=ejemplo&' : ''}fecha=2032-04-04#hoy`);
    assert.equal(ui.button.disabled, false);
  });

  test(`${path} el retorno no sustituye los permisos de Firestore`, async () => {
    const ui = await mount(route, { returnCode: 'user' });
    assert.deepEqual(ui.calls.slice(0, 4), ['getAuth', 'setPersistence', 'getRedirectResult', 'casa_json/viajes']);
    assert.ok(ui.app.hidden);
    assert.match(ui.status(), /no autorizada|Guía no disponible/);
  });

  test(`${path} un retorno con error deja el acceso disponible`, async () => {
    const ui = await mount(route, { returnCode: 'auth/unauthorized-domain' });
    assert.match(ui.status(), /No se ha podido iniciar sesión/);
    await ui.click();
    assert.deepEqual(ui.calls.slice(3), ['popup']);
    assert.equal(ui.button.disabled, false);
  });
}
