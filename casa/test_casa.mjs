import {
  isAdult, srcFor, tabFromPath, VIEWS,
  boot, showGate, showShell, showView, openTab, shouldOpenTablonQueue,
  isHoyVisible, paintHoy, onHoyCard, iconoCielo, fechaHoyEtiqueta, etiquetaHoyViaje, textoCielo,
  tickFechaHoy, ensureTiempo,
  showExpiredOverlay, hideExpiredOverlay,
  isFrameDead, resumeActiveIfDead, reloadView,
  lastAdultHint, rememberAdult, HINT_KEY, googleParams, isStandaloneDisplay,
  lastTab, rememberTab, TAB_KEY, TAB_NAMES, HOY_KEY, lastHoy, rememberHoy,
  queueHasPending, setTablonQueueDot, readTablonQueueFromFrame, refreshTablonQueueDot,
  setViajesTripDot, readTripSoonFromGoFrame, refreshViajesTripDot, applyViajesHoy,
  plantasNeedDot, setPlantasAlertaDot, cardsNeedDot, readPlantasAlertaFromFrame,
  refreshPlantasAlertaDot, applyPlantasSnapshot,
  showMonoEgg, hideMonoEgg, onGoTabTap, dismissMonoEgg
} from './app.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('pista de adulto es un correo, no una allowlist', () => {
  assert.equal(isAdult('adulto@example.com'), true);
  assert.equal(isAdult(''), false);
});

test('cuatro destinos, sin Deporte ni Mapa', () => {
  assert.equal(srcFor('go'), '/go/');
  assert.equal(srcFor('tablon'), '/tablon/');
  assert.equal(srcFor('viajes'), '/viajes/');
  assert.equal(srcFor('plantas'), '/plantas/');
  assert.equal(srcFor('mapa'), '/go/');
  assert.equal(srcFor('deporte'), '/go/');
  assert.equal(srcFor('hoy'), '/go/');
  assert.equal(srcFor('nope'), '/go/');
  assert.deepEqual(TAB_NAMES, ['go', 'tablon', 'viajes', 'plantas']);
  assert.deepEqual(VIEWS, { go: '/go/', tablon: '/tablon/', viajes: '/viajes/', plantas: '/plantas/' });
});

test('la barra sigue el path del iframe', () => {
  assert.equal(tabFromPath('/go/'), 'go');
  assert.equal(tabFromPath('/tablon/premiosganados/'), 'tablon');
  assert.equal(tabFromPath('/viajes/'), 'viajes');
  assert.equal(tabFromPath('/plantas/'), 'plantas');
  assert.equal(tabFromPath('/mapa/'), 'go');
  assert.equal(tabFromPath('/deporte/'), 'go');
});

function el(init = {}) {
  const attrs = { ...(init.attrs || {}) };
  const dataset = { ...(init.dataset || {}) };
  const listeners = new Map();
  const classSet = new Set(String(init.className || '').split(/\s+/).filter(Boolean));
  const node = {
    hidden: !!init.hidden,
    src: init.src || '',
    textContent: init.textContent || '',
    className: init.className || '',
    dataset,
    children: init.children || [],
    contentWindow: init.contentWindow || null,
    contentDocument: init.contentDocument || null,
    classList: {
      add(name) { classSet.add(name); },
      toggle(name, force) {
        if (force === true) classSet.add(name);
        else if (force === false) classSet.delete(name);
        else if (classSet.has(name)) classSet.delete(name);
        else classSet.add(name);
        return classSet.has(name);
      },
      contains(name) { return classSet.has(name); }
    },
    getAttribute(name) { return Object.hasOwn(attrs, name) ? attrs[name] : null; },
    setAttribute(name, value) {
      attrs[name] = String(value);
      if (name === 'src') this.src = String(value);
      if (name.startsWith('data-')) {
        const key = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        dataset[key] = String(value);
      }
    },
    removeAttribute(name) {
      delete attrs[name];
      if (name === 'src') this.src = '';
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    querySelector(sel) {
      if (sel === 'button[aria-selected="true"]') {
        return this.children.find((c) => c.getAttribute('aria-selected') === 'true') || null;
      }
      if (sel === '.queue-item') return this.children.find((c) => c.className === 'queue-item') || null;
      if (sel === '.tab-dot') {
        return this.children.find((c) => c.className === 'tab-dot') || null;
      }
      if (sel === '#list') {
        return this.children.find((c) => c.id === 'list' || c.getAttribute('id') === 'list') || null;
      }
      if (sel === '.card.amarillo') {
        return this.children.find((c) => String(c.className || '').split(/\s+/).includes('amarillo')) || null;
      }
      if (sel === '.card.rojo') {
        return this.children.find((c) => String(c.className || '').split(/\s+/).includes('rojo')) || null;
      }
      if (sel === '.casa-star') {
        return this.children.find((c) => c.className === 'casa-star') || null;
      }
      const view = sel.match(/^iframe\[data-casa-view="([^"]+)"\]$/);
      if (view) {
        return this.children.find((c) => c.getAttribute('data-casa-view') === view[1]) || null;
      }
      return null;
    },
    querySelectorAll(sel) {
      if (sel === 'button' || sel === '#tabs button') return this.children;
      if (sel === 'iframe') return this.children;
      if (sel === '.queue-item') return this.children.filter((c) => c.className === 'queue-item');
      if (sel === '.casa-star') return this.children.filter((c) => c.className === 'casa-star');
      return [];
    },
    addEventListener(type, fn) { listeners.set(type, fn); },
    emit(type, event) { listeners.get(type)?.(event); },
    closest() { return this; }
  };
  return node;
}

function mockDom() {
  const store = {};
  globalThis.localStorage = {
    getItem(k) { return Object.hasOwn(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); }
  };
  const gate = el();
  const shell = el({ hidden: true });
  const hoy = el({ hidden: true });
  const scroller = el();
  const overlay = el({ hidden: true });
  const egg = el({ hidden: true });
  const status = el({ textContent: '' });
  const goDot = el({ hidden: true, className: 'tab-dot' });
  const go = el({ dataset: { view: 'go' }, attrs: { 'aria-selected': 'true', 'data-view': 'go' }, children: [goDot] });
  go.dataset.view = 'go';
  const tabDot = el({ hidden: true, className: 'tab-dot' });
  const tablon = el({ dataset: { view: 'tablon' }, attrs: { 'aria-selected': 'false', 'data-view': 'tablon' }, children: [tabDot] });
  tablon.dataset.view = 'tablon';
  const viajesDot = el({ hidden: true, className: 'tab-dot' });
  const viajes = el({ dataset: { view: 'viajes' }, attrs: { 'aria-selected': 'false', 'data-view': 'viajes' }, children: [viajesDot] });
  viajes.dataset.view = 'viajes';
  const plantasDot = el({ hidden: true, className: 'tab-dot' });
  const plantas = el({ dataset: { view: 'plantas' }, attrs: { 'aria-selected': 'false', 'data-view': 'plantas' }, children: [plantasDot] });
  plantas.dataset.view = 'plantas';
  const regada = el({ hidden: true });
  const tabs = el({ children: [go, tablon, viajes, plantas, regada] });
  const nodes = {
    '#gate': gate,
    '#shell': shell,
    '#hoy': hoy,
    '#hoy-cola': el(),
    '#hoy-viaje': el(),
    '#hoy-riego': el(),
    '#hoy-fecha': el(),
    '#hoy-cielo': el(),
    '#scroller': scroller,
    '#session-overlay': overlay,
    '#mono-egg': egg,
    '#google-status': status,
    '#plantas-regada': regada,
    '#tabs': tabs,
    '#tabs button[aria-selected="true"]': go,
    '#tabs button[data-view="go"]': go,
    '#tabs button[data-view="tablon"]': tablon,
    '#tabs button[data-view="viajes"]': viajes,
    '#tabs button[data-view="plantas"]': plantas
  };
  globalThis.document = {
    createElement(tag) {
      const node = el();
      node.tagName = String(tag || '').toUpperCase();
      return node;
    },
    querySelector(sel) { return nodes[sel] || null; },
    getElementById(id) { return nodes['#' + id] || null; },
    querySelectorAll(sel) {
      if (sel === '#tabs button') return tabs.children;
      if (sel === '#scroller iframe') return scroller.children;
      return [];
    },
    visibilityState: 'visible'
  };
  return { gate, shell, hoy, scroller, overlay, egg, status, go, tablon, viajes, plantas, regada };
}

test('sin login no hay iframe ni barra', () => {
  const d = mockDom();
  showGate('Sin sesión');
  assert.equal(d.gate.hidden, false);
  assert.equal(d.shell.hidden, true);
  assert.equal(isHoyVisible(), false);
  assert.equal(d.scroller.children.length, 0);
  assert.equal(d.status.textContent, 'Sin sesión');
});

function frameIsActive(frame) {
  return frame.classList.contains('is-active');
}

function openAndWarmShell({ go = false } = {}) {
  const previous = globalThis.requestIdleCallback;
  globalThis.requestIdleCallback = (task) => task();
  try {
    if (go) {
      const gate = document.querySelector('#gate');
      const shell = document.querySelector('#shell');
      if (gate) gate.hidden = true;
      if (shell) shell.hidden = false;
      showView('go', { showDay: true });
    } else {
      showShell();
    }
    for (const frame of document.querySelectorAll('#scroller iframe')) frame.emit('load');
  } finally {
    globalThis.requestIdleCallback = previous;
  }
}

test('Casa restaura la última pestaña; Hoy y Go se alternan', () => {
  const d = mockDom();
  rememberTab('viajes');
  rememberHoy(false);
  showShell();
  assert.equal(isHoyVisible(), false);
  assert.equal(d.viajes.getAttribute('aria-selected'), 'true');
  assert.equal(d.scroller.querySelector('iframe[data-casa-view="viajes"]').src, '/viajes/');

  const d2 = mockDom();
  showShell();
  assert.equal(isHoyVisible(), true);
  assert.equal(d2.scroller.querySelector('iframe[data-casa-view="go"]'), null);
  assert.equal(d2.go.getAttribute('aria-selected'), 'true');

  onHoyCard('dia');
  assert.equal(isHoyVisible(), false);
  const frame = d2.scroller.querySelector('iframe[data-casa-view="go"]');
  assert.equal(frame.src, '/go/');
  assert.equal(frameIsActive(frame), true);
  assert.equal(lastHoy(), false);

  openTab('go');
  assert.equal(isHoyVisible(), true);
  assert.equal(lastHoy(), true);
});

test('Hoy muestra fecha e icono de cielo', () => {
  assert.equal(iconoCielo({ weathercode: 3, rain_probability: 10, max: 12 }), '☁️');
  assert.equal(iconoCielo({ weathercode: 2, rain_probability: 10, max: 12 }), '⛅');
  assert.equal(iconoCielo({ rain_probability: 45, max: 12 }), '🌧️');
  assert.equal(iconoCielo({ rain_probability: 10, max: 22 }), '☀️');
  assert.equal(iconoCielo(null), '');
  mockDom();
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  applyPlantasSnapshot([], new Date(), { [ymd]: { rain_probability: 80, min: 4, max: 9 } });
  showShell();
  assert.match(fechaHoyEtiqueta(), /\d/);
  assert.match(document.getElementById('hoy-fecha').textContent, /\d/);
  assert.equal(document.getElementById('hoy-cielo').textContent, '🌧️');
  const nextDay = new Date('2026-12-16T10:00:00+01:00');
  assert.equal(tickFechaHoy(nextDay), true);
  assert.match(document.getElementById('hoy-fecha').textContent, /16/);
  assert.equal(textoCielo('☁️'), 'Nubes');
});

test('Hoy lee el viaje del Go precargado, sin activarlo', (t) => {
  const d = mockDom();
  const idle = [];
  const previous = globalThis.requestIdleCallback;
  globalThis.requestIdleCallback = (task) => idle.push(task);
  t.after(() => { globalThis.requestIdleCallback = previous; });
  showShell();
  assert.equal(isHoyVisible(), true);
  assert.equal(d.scroller.querySelector('iframe[data-casa-view="go"]'), null);
  assert.equal(idle.length, 1);
  idle.shift()();
  const tablon = d.scroller.querySelector('iframe[data-casa-view="tablon"]');
  assert.equal(frameIsActive(tablon), false);
  tablon.emit('load');
  assert.equal(idle.length, 1);
  idle.shift()();
  const go = d.scroller.querySelector('iframe[data-casa-view="go"]');
  assert.equal(frameIsActive(go), false);
  go.contentDocument = {
    body: {},
    documentElement: {
      getAttribute(name) {
        if (name === 'data-trip-soon') return '1';
        if (name === 'data-trip-title') return 'Gugus Madrid 1 día';
        return null;
      }
    }
  };
  go.contentWindow = { location: { href: 'https://alvarogt.com/go/' } };
  go.emit('load');
  assert.equal(refreshViajesTripDot(), true);
  assert.equal(document.getElementById('hoy-viaje').textContent, 'Gugus Madrid 1 día');
  assert.equal(d.viajes.classList.contains('has-trip'), true);
  assert.equal(frameIsActive(go), false);
  assert.equal(isHoyVisible(), true);
});

test('Hoy refleja los avisos y abre Viajes y Plantas', () => {
  const d = mockDom();
  showShell();
  const status = (kind) => document.getElementById(`hoy-${kind}`).textContent;
  assert.equal(status('cola'), 'Nada pendiente');
  assert.equal(status('viaje'), 'Sin viaje cerca');
  assert.equal(status('riego'), 'Plantas al día');

  setTablonQueueDot(true);
  setViajesTripDot(true, '');
  applyPlantasSnapshot([{
    id: 'p1', nombre: 'Ejemplo', riego_verano_dias: 10, riego_invierno_dias: 20,
    ultimo_riego: '2020-01-01T10:00:00+01:00'
  }]);
  assert.equal(status('cola'), 'Hay cola por validar');
  assert.equal(status('viaje'), 'Hoy o mañana hay viaje');
  assert.equal(status('riego'), 'Regada · Ejemplo');

  onHoyCard('viaje');
  assert.equal(isHoyVisible(), false);
  assert.equal(frameIsActive(d.scroller.querySelector('iframe[data-casa-view="viajes"]')), true);
  showView('go');
  onHoyCard('riego');
  assert.equal(isHoyVisible(), false);
  assert.equal(frameIsActive(d.scroller.querySelector('iframe[data-casa-view="plantas"]')), true);

  setTablonQueueDot(false);
  setViajesTripDot(false);
  applyPlantasSnapshot([]);
  paintHoy();
  assert.equal(status('cola'), 'Nada pendiente');
  assert.equal(status('viaje'), 'Sin viaje cerca');
  assert.equal(status('riego'), 'Plantas al día');
});

test('showView activa al toque y conserva los iframes al volver', () => {
  const d = mockDom();
  showGate();
  openAndWarmShell({ go: true });
  assert.equal(d.gate.hidden, true);
  assert.equal(d.shell.hidden, false);
  assert.equal(d.scroller.children.length, 2);
  const [goFrame, tablonFrame] = d.scroller.children;
  assert.equal(goFrame.src, '/go/');
  assert.equal(goFrame.getAttribute('loading'), 'eager');
  assert.equal(frameIsActive(goFrame), true);
  assert.equal(tablonFrame.src, '/tablon/');
  assert.equal(tablonFrame.getAttribute('loading'), 'eager');
  assert.equal(tablonFrame.getAttribute('aria-hidden'), 'true');
  assert.equal(tablonFrame.getAttribute('inert'), '');
  assert.equal(d.go.getAttribute('aria-selected'), 'true');

  showView('tablon');
  assert.equal(d.scroller.children.length, 2);
  assert.equal(frameIsActive(tablonFrame), true);
  assert.equal(tablonFrame.getAttribute('loading'), 'eager');
  assert.equal(tablonFrame.getAttribute('aria-hidden'), null);
  assert.equal(tablonFrame.getAttribute('inert'), null);
  assert.equal(frameIsActive(goFrame), false);
  assert.equal(d.tablon.getAttribute('aria-selected'), 'true');
  assert.equal(d.go.getAttribute('aria-selected'), 'false');

  goFrame.src = '/go/?kept=1';
  showView('go', { showDay: true });
  assert.equal(d.scroller.children.length, 2);
  assert.equal(goFrame.src, '/go/?kept=1');
  assert.equal(frameIsActive(goFrame), true);
  assert.equal(frameIsActive(tablonFrame), false);

  showView('viajes');
  const viajesFrame = d.scroller.children[2];
  assert.equal(viajesFrame.src, '/viajes/');
  assert.equal(frameIsActive(viajesFrame), true);

  showView('plantas');
  const plantasFrame = d.scroller.children[3];
  assert.equal(plantasFrame.src, '/plantas/');
  assert.equal(frameIsActive(plantasFrame), true);
  assert.equal(frameIsActive(viajesFrame), false);
  assert.equal(d.plantas.getAttribute('aria-selected'), 'true');
  assert.equal(localStorage.getItem(TAB_KEY), 'plantas');
  assert.equal(showView('otra'), '/go/');
  assert.equal(frameIsActive(goFrame), true);
  assert.equal(localStorage.getItem(TAB_KEY), 'go');
});

test('la precarga espera al iframe visible y el reposo sin robar la pestaña', (t) => {
  const d = mockDom();
  const idle = [];
  const previous = globalThis.requestIdleCallback;
  globalThis.requestIdleCallback = (task) => idle.push(task);
  t.after(() => { globalThis.requestIdleCallback = previous; });

  d.gate.hidden = true;
  d.shell.hidden = false;
  showView('go', { showDay: true });
  assert.equal(d.scroller.children.length, 1);
  assert.equal(idle.length, 0);
  const [go] = d.scroller.children;
  go.emit('load');
  assert.equal(idle.length, 1);
  idle.shift()();
  const tablon = d.scroller.children[1];
  assert.equal(tablon.getAttribute('loading'), 'eager');
  assert.equal(tablon.classList.contains('is-warm'), true);
  assert.equal(tablon.classList.contains('is-active'), false);
  tablon.contentWindow = { location: { pathname: '/tablon/' } };
  tablon.emit('load');
  assert.equal(d.go.getAttribute('aria-selected'), 'true');

  showView('viajes');
  assert.equal(d.viajes.getAttribute('aria-selected'), 'true');
  go.contentWindow = { location: { pathname: '/go/' } };
  go.emit('load');
  assert.equal(d.viajes.getAttribute('aria-selected'), 'true');
});

test('el punto del Tablón agrupa cambios de la cola montada tras el load', (t) => {
  const d = mockDom();
  const renders = [];
  const originalRAF = globalThis.requestAnimationFrame;
  const originalObserver = globalThis.MutationObserver;
  t.after(() => {
    globalThis.requestAnimationFrame = originalRAF;
    globalThis.MutationObserver = originalObserver;
  });
  openAndWarmShell({ go: true });
  globalThis.requestAnimationFrame = (fn) => renders.push(fn);
  let onMutation;
  const observed = new Set();
  globalThis.MutationObserver = class {
    constructor(fn) { onMutation = fn; }
    observe(node) { observed.add(node); }
  };
  const tablon = d.scroller.children[1];
  const root = el();
  let queue;
  tablon.contentWindow = { location: { href: 'https://casa.example/tablon/', pathname: '/tablon/' } };
  tablon.contentDocument = {
    body: {},
    querySelector(sel) { return sel === '#board-root' ? root : queue; }
  };
  tablon.emit('load');
  renders.shift()();
  assert.equal(observed.has(root), true);
  assert.equal(d.tablon.querySelector('.tab-dot').hidden, true);

  queue = el({ children: [el({ className: 'queue-item' })] });
  onMutation();
  onMutation();
  assert.equal(renders.length, 1);
  renders.shift()();
  assert.equal(observed.has(queue), true);
  assert.equal(d.tablon.querySelector('.tab-dot').hidden, false);
});

test('movimiento reducido y navegadores sin animaciones cambian de vista al instante', (t) => {
  const d = mockDom();
  const previous = globalThis.matchMedia;
  t.after(() => { globalThis.matchMedia = previous; });
  let reduce = true;
  globalThis.matchMedia = (query) => {
    assert.equal(query, '(prefers-reduced-motion: no-preference)');
    return { matches: !reduce };
  };
  openAndWarmShell({ go: true });
  const [go, tablon] = d.scroller.children;
  let animations = 0;
  let cancellations = 0;
  tablon.animate = (frames, options) => {
    assert.equal(options.duration, 180);
    assert.deepEqual(Object.keys(frames[0]), ['opacity', 'transform']);
    animations++;
    return { cancel() { cancellations++; } };
  };

  showView('tablon');
  assert.equal(frameIsActive(tablon), true);
  assert.equal(animations, 0);
  reduce = false;
  showView('go', { showDay: true });
  assert.equal(frameIsActive(go), true);
  showView('tablon');
  assert.equal(animations, 1);
  showView('tablon');
  assert.equal(animations, 1);
  showView('go', { showDay: true });
  assert.equal(cancellations, 1);
  assert.equal(frameIsActive(go), true);
});

test('Casa mantiene el manifiesto sin registrar un service worker', () => {
  const js = readFileSync(new URL('./app.js', import.meta.url), 'utf8');
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  assert.match(html, /rel="manifest"/);
  assert.match(html, /app\.js\?v=\d{8}[a-z]?"/);
  assert.doesNotMatch(js + html, /serviceWorker|service-worker/i);
});

test('sesión caducada: overlay, sin vaciar iframes ni el gate', () => {
  const d = mockDom();
  openAndWarmShell({ go: true });
  showView('tablon');
  const goSrc = d.scroller.children[0].src;
  const tablonSrc = d.scroller.children[1].src;
  showExpiredOverlay();
  assert.equal(d.overlay.hidden, false);
  assert.equal(d.shell.hidden, false);
  assert.equal(d.gate.hidden, true);
  assert.equal(d.scroller.children.length, 2);
  assert.equal(d.scroller.children[0].src, goSrc);
  assert.equal(d.scroller.children[1].src, tablonSrc);
  assert.notEqual(goSrc, 'about:blank');
  assert.notEqual(tablonSrc, 'about:blank');
  showGate('Sin sesión');
  assert.equal(d.scroller.children[0].src, goSrc);
  assert.equal(d.scroller.children[1].src, tablonSrc);
  assert.notEqual(d.scroller.children[0].src, 'about:blank');
  hideExpiredOverlay();
  assert.equal(d.overlay.hidden, true);
});

test('resume recarga solo la pestaña visible si está muerta', () => {
  const d = mockDom();
  openAndWarmShell({ go: true });
  showView('tablon');
  const goFrame = d.scroller.children[0];
  const tablonFrame = d.scroller.children[1];
  goFrame.contentWindow = null;
  goFrame.contentDocument = null;
  goFrame.src = '/go/';
  tablonFrame.contentWindow = null;
  tablonFrame.contentDocument = null;
  tablonFrame.src = '/tablon/';
  assert.equal(isFrameDead(tablonFrame), true);
  const did = resumeActiveIfDead();
  assert.equal(did, true);
  assert.equal(tablonFrame.src, '/tablon/');
  assert.equal(goFrame.src, '/go/');
  reloadView('go');
  assert.equal(goFrame.src, '/go/');
});

test('resume no recarga si la visible sigue viva', () => {
  const d = mockDom();
  openAndWarmShell({ go: true });
  const goFrame = d.scroller.children[0];
  const doc = { body: { childElementCount: 4 }, documentElement: {} };
  goFrame.contentDocument = doc;
  goFrame.contentWindow = { location: { href: 'https://alvarogt.com/go/' } };
  goFrame.src = '/go/?kept=1';
  assert.equal(isFrameDead(goFrame), false);
  assert.equal(resumeActiveIfDead(), false);
  assert.equal(goFrame.src, '/go/?kept=1');
});

test('guarda la pestaña elegida y usa Go si el valor no es válido', () => {
  assert.equal(TAB_KEY, 'casa.lastTab');
  assert.deepEqual(TAB_NAMES, ['go', 'tablon', 'viajes', 'plantas']);
  const d = mockDom();
  assert.equal(lastTab(), 'go');
  openAndWarmShell({ go: true });
  assert.equal(d.scroller.children[0].getAttribute('data-casa-view'), 'go');
  showView('viajes');
  assert.equal(localStorage.getItem(TAB_KEY), 'viajes');
  assert.equal(lastTab(), 'viajes');
  rememberTab('plantas');
  assert.equal(lastTab(), 'plantas');
  rememberTab('disney');
  assert.equal(lastTab(), 'plantas');
  localStorage.setItem(TAB_KEY, 'nope');
  assert.equal(lastTab(), 'go');
});

test('punto de Tablón solo si #queue-list ya tiene cola', () => {
  mockDom();
  const emptyList = el({ children: [el({ className: 'empty' })] });
  const emptyDoc = {
    body: {},
    querySelector(sel) { return sel === '#queue-list' ? emptyList : null; }
  };
  assert.equal(queueHasPending(emptyDoc), false);
  const item = el({ className: 'queue-item' });
  const fullList = el({ children: [item] });
  const fullDoc = {
    body: {},
    querySelector(sel) { return sel === '#queue-list' ? fullList : null; }
  };
  assert.equal(queueHasPending(fullDoc), true);
  assert.equal(queueHasPending({ querySelector() { return null; } }), false);
  setTablonQueueDot(true);
  const btn = document.querySelector('#tabs button[data-view="tablon"]');
  assert.equal(btn.classList.contains('has-queue'), true);
  assert.equal(btn.querySelector('.tab-dot').hidden, false);
  setTablonQueueDot(false);
  assert.equal(btn.classList.contains('has-queue'), false);
  assert.equal(btn.querySelector('.tab-dot').hidden, true);

  const liveFrame = el({
    attrs: { 'data-casa-view': 'tablon' },
    contentDocument: fullDoc,
    contentWindow: { location: { href: 'https://alvarogt.com/tablon/' } }
  });
  assert.equal(readTablonQueueFromFrame(liveFrame), true);
  const deadFrame = el({ attrs: { 'data-casa-view': 'tablon' }, contentWindow: null, contentDocument: null });
  assert.equal(readTablonQueueFromFrame(deadFrame), null);
  const d = mockDom();
  openAndWarmShell({ go: true });
  assert.equal(d.scroller.children.some((f) => f.getAttribute('data-casa-view') === 'tablon'), true);
  assert.equal(refreshTablonQueueDot(), false);
  assert.equal(d.tablon.querySelector('.tab-dot').hidden, true);
  const ready = d.scroller.children.find((f) => f.getAttribute('data-casa-view') === 'tablon');
  ready.contentDocument = fullDoc;
  ready.contentWindow = { location: { href: 'https://alvarogt.com/tablon/' } };
  assert.equal(refreshTablonQueueDot(), true);
  assert.equal(d.tablon.querySelector('.tab-dot').hidden, false);
  assert.equal(d.go.getAttribute('aria-selected'), 'true');
});

test('la tarjeta y la pestaña Tablón abren el mismo iframe y su cola si hay pendientes', (t) => {
  const d = mockDom();
  const origin = 'https://casa.example';
  const previousWindow = globalThis.window;
  const previousLocation = globalThis.location;
  t.after(() => {
    globalThis.window = previousWindow;
    globalThis.location = previousLocation;
  });
  globalThis.window = { addEventListener() {} };
  globalThis.location = { origin, hostname: 'casa.example' };
  document.addEventListener = () => {};
  let clickTab;
  document.querySelector('#tabs').addEventListener = (type, listener) => {
    if (type === 'click') clickTab = listener;
  };
  boot();
  openAndWarmShell({ go: true });

  d.hoy.emit('click', { target: el({ dataset: { hoyCard: 'dia' } }) });
  assert.equal(isHoyVisible(), false);
  clickTab({ target: d.go });
  assert.equal(isHoyVisible(), true);
  hideMonoEgg();

  const frame = d.scroller.querySelector('iframe[data-casa-view="tablon"]');
  const queue = el();
  const messages = [];
  frame.contentDocument = {
    body: {},
    querySelector(sel) { return sel === '#queue-list' ? queue : null; }
  };
  frame.contentWindow = {
    location: { href: `${origin}/tablon/` },
    postMessage(data, targetOrigin) {
      assert.equal(frameIsActive(frame), true);
      assert.equal(d.tablon.getAttribute('aria-selected'), 'true');
      messages.push({ data, targetOrigin });
    }
  };

  clickTab({ target: d.tablon });
  assert.equal(shouldOpenTablonQueue(d.tablon), false);
  assert.equal(d.tablon.getAttribute('aria-selected'), 'true');
  assert.deepEqual(messages, []);

  showView('go');
  queue.appendChild(el({ className: 'queue-item' }));
  refreshTablonQueueDot();
  assert.equal(shouldOpenTablonQueue(d.tablon), true);
  assert.equal(shouldOpenTablonQueue(d.viajes), false);

  d.hoy.emit('click', { target: el({ dataset: { hoyCard: 'tablon' } }) });
  assert.equal(isHoyVisible(), false);
  assert.equal(d.scroller.hidden, false);
  assert.deepEqual(messages, [{ data: { casa: 'open-queue' }, targetOrigin: origin }]);

  clickTab({ target: d.tablon });
  assert.equal(messages.length, 2);
  showView('tablon');
  assert.equal(messages.length, 2);
  queue.children.length = 0;
  refreshTablonQueueDot();
  clickTab({ target: d.tablon });
  assert.equal(messages.length, 2);
  assert.equal(shouldOpenTablonQueue(d.tablon), false);
});

test('punto de Viajes si Go marca viaje hoy o mañana (Gugus Madrid)', () => {
  const d = mockDom();
  openAndWarmShell({ go: true });
  assert.equal(d.viajes.querySelector('.tab-dot').hidden, true);
  const goFrame = d.scroller.children[0];
  const htmlOff = {
    getAttribute(name) { return name === 'data-trip-soon' ? '0' : null; }
  };
  const htmlOn = {
    getAttribute(name) {
      if (name === 'data-trip-soon') return '1';
      if (name === 'data-trip-title') return 'Gugus Madrid 1 día';
      return null;
    }
  };
  goFrame.contentDocument = { body: {}, documentElement: htmlOff };
  goFrame.contentWindow = { location: { href: 'https://alvarogt.com/go/' } };
  assert.equal(readTripSoonFromGoFrame(goFrame), false);
  assert.equal(refreshViajesTripDot(), false);
  assert.equal(d.viajes.querySelector('.tab-dot').hidden, true);
  goFrame.contentDocument = { body: {}, documentElement: htmlOn };
  assert.equal(readTripSoonFromGoFrame(goFrame), true);
  assert.equal(refreshViajesTripDot(), true);
  assert.equal(d.viajes.classList.contains('has-trip'), true);
  assert.equal(d.viajes.querySelector('.tab-dot').hidden, false);
  assert.equal(document.getElementById('hoy-viaje').textContent, 'Gugus Madrid 1 día');
  setViajesTripDot(false);
  assert.equal(d.viajes.classList.contains('has-trip'), false);
  assert.equal(d.viajes.querySelector('.tab-dot').hidden, true);
  const dead = el({ attrs: { 'data-casa-view': 'go' }, contentWindow: null, contentDocument: null });
  assert.equal(readTripSoonFromGoFrame(dead), null);
});

test('Viajes con punto abre Hoy; sin punto no fuerza Hoy', () => {
  const d = mockDom();
  openAndWarmShell({ go: true });
  const goFrame = d.scroller.children[0];
  const htmlOn = {
    getAttribute(name) { return name === 'data-trip-soon' ? '1' : null; }
  };
  const htmlOff = {
    getAttribute(name) { return name === 'data-trip-soon' ? '0' : null; }
  };
  goFrame.contentDocument = { body: {}, documentElement: htmlOn };
  goFrame.contentWindow = { location: { href: 'https://alvarogt.com/go/' } };
  const viajesHtml = { attrs: {}, setAttribute(name, value) { this.attrs[name] = String(value); }, getAttribute(name) { return this.attrs[name] || null; } };
  showView('viajes');
  const viajesFrame = d.scroller.children.find((f) => f.getAttribute('data-casa-view') === 'viajes');
  viajesFrame.contentDocument = { body: {}, documentElement: viajesHtml };
  viajesFrame.contentWindow = { location: { href: 'https://alvarogt.com/viajes/' } };
  assert.equal(applyViajesHoy(viajesFrame), true);
  assert.equal(viajesHtml.getAttribute('data-viajes-vista'), 'hoy');
  goFrame.contentDocument = { body: {}, documentElement: htmlOff };
  const other = { attrs: {}, setAttribute(name, value) { this.attrs[name] = String(value); }, getAttribute(name) { return this.attrs[name] || null; } };
  viajesFrame.contentDocument = { body: {}, documentElement: other };
  assert.equal(applyViajesHoy(viajesFrame), false);
  assert.equal(other.getAttribute('data-viajes-vista'), null);
});

test('Regada envía el mensaje al iframe de Plantas sin cambiar de pestaña', (t) => {
  const d = mockDom();
  const origin = 'https://casa.example';
  const previousWindow = globalThis.window;
  const previousLocation = globalThis.location;
  t.after(() => {
    globalThis.window = previousWindow;
    globalThis.location = previousLocation;
  });
  globalThis.window = { addEventListener() {} };
  globalThis.location = { origin, hostname: 'casa.example' };
  document.addEventListener = () => {};
  boot();
  openAndWarmShell({ go: true });
  applyPlantasSnapshot([{ id: 'p1', nombre: 'Ejemplo', riego_verano_dias: 10, riego_invierno_dias: 20, ultimo_riego: '2026-09-26T10:00:00+02:00' }], new Date('2026-10-16T12:00:00+02:00'));
  assert.match(d.regada.textContent, /Ejemplo/);

  d.regada.emit('click');
  const frame = d.scroller.querySelector('iframe[data-casa-view="plantas"]');
  assert.equal(frameIsActive(frame), false);
  const messages = [];
  frame.contentWindow = { postMessage: (...args) => messages.push(args) };
  d.regada.emit('click');
  assert.deepEqual(messages, []);
  frame.emit('load');
  d.regada.emit('click');

  assert.deepEqual(messages, [[{ casa: 'regar-alerta' }, origin]]);
  assert.equal(d.go.getAttribute('aria-selected'), 'true');
  assert.equal(d.regada.getAttribute('aria-selected'), null);
});

test('punto de Plantas si hay tarjeta amarilla o roja; gris/verde no; Firestore si no hay iframe', () => {
  applyPlantasSnapshot([]);
  const now = new Date('2026-10-16T12:00:00+02:00');
  const base = { riego_verano_dias: 10, riego_invierno_dias: 20 };
  assert.equal(plantasNeedDot([], now), false);
  assert.equal(plantasNeedDot([{ ...base, ultimo_riego: null }], now), false);
  assert.equal(plantasNeedDot([{ ...base, ultimo_riego: '2026-10-06T10:00:00+02:00' }], now), false);
  assert.equal(plantasNeedDot([{ ...base, ultimo_riego: '2026-09-26T10:00:00+02:00' }], now), true);
  assert.equal(plantasNeedDot([{ ...base, ultimo_riego: '2026-09-23T10:00:00+02:00' }], now), true);
  assert.equal(plantasNeedDot([{ ...base, ultimo_riego: '2026-10-06T10:00:00+02:00' }], now, { '2026-10-16': { max: 31, rain_probability: 100 } }), true);
  assert.equal(plantasNeedDot([{ ...base, ultimo_riego: '2026-10-06T10:00:00+02:00' }], now, { '2026-10-16': { max: 22, rain_probability: 100 } }), false);
  assert.equal(plantasNeedDot([{ ...base, ultimo_riego: '2026-09-23T10:00:00+02:00', archivada: true }], now), false);
  assert.equal(base.riego_verano_dias, 10);
  assert.equal(base.riego_invierno_dias, 20);

  const d = mockDom();
  openAndWarmShell({ go: true });
  assert.equal(d.plantas.querySelector('.tab-dot').hidden, true);
  assert.equal(d.regada.hidden, true);
  applyPlantasSnapshot([{ ...base, ultimo_riego: '2026-09-26T10:00:00+02:00' }], now);
  assert.equal(d.plantas.classList.contains('has-plantas'), true);
  assert.equal(d.plantas.querySelector('.tab-dot').hidden, false);
  assert.equal(d.regada.hidden, false);
  applyPlantasSnapshot([{ ...base, ultimo_riego: '2026-10-06T10:00:00+02:00' }], now);
  assert.equal(d.plantas.querySelector('.tab-dot').hidden, true);
  assert.equal(d.regada.hidden, true);

  const amarilla = el({ className: 'card amarillo' });
  const listOn = el({ children: [amarilla] });
  listOn.querySelector = (sel) => {
    if (sel === '.card.amarillo') return amarilla;
    if (sel === '.card.rojo') return null;
    return null;
  };
  const docCards = {
    body: {},
    documentElement: { getAttribute() { return null; } },
    querySelector(sel) { return sel === '#list' ? listOn : null; }
  };
  assert.equal(cardsNeedDot(docCards), true);
  const verde = el({ className: 'card verde' });
  const listOff = el({ children: [verde] });
  listOff.querySelector = (sel) => {
    if (sel === '.card.amarillo' || sel === '.card.rojo') return null;
    return null;
  };
  const docVerde = {
    body: {},
    documentElement: { getAttribute() { return null; } },
    querySelector(sel) { return sel === '#list' ? listOff : null; }
  };
  assert.equal(cardsNeedDot(docVerde), false);

  const htmlOn = { getAttribute(name) { return name === 'data-plantas-alerta' ? '1' : null; } };
  const htmlOff = { getAttribute(name) { return name === 'data-plantas-alerta' ? '0' : null; } };
  showView('plantas');
  const frame = d.scroller.children.find((f) => f.getAttribute('data-casa-view') === 'plantas');
  frame.contentDocument = { body: {}, documentElement: htmlOn, querySelector() { return null; } };
  frame.contentWindow = { location: { href: 'https://alvarogt.com/plantas/' } };
  assert.equal(readPlantasAlertaFromFrame(frame), true);
  assert.equal(refreshPlantasAlertaDot(), true);
  assert.equal(d.plantas.querySelector('.tab-dot').hidden, false);
  frame.contentDocument = { body: {}, documentElement: htmlOff, querySelector() { return null; } };
  assert.equal(readPlantasAlertaFromFrame(frame), false);
  assert.equal(refreshPlantasAlertaDot(), false);
  assert.equal(d.plantas.querySelector('.tab-dot').hidden, true);
  const dead = el({ attrs: { 'data-casa-view': 'plantas' }, contentWindow: null, contentDocument: null });
  assert.equal(readPlantasAlertaFromFrame(dead), null);
  setPlantasAlertaDot(false);
});

test('Go no pone punto por interés 5', () => {
  const d = mockDom();
  openAndWarmShell({ go: true });
  assert.equal(d.go.querySelector('.tab-dot').hidden, true);
  assert.equal(d.go.classList.contains('has-hot'), false);
  const goFrame = d.scroller.children[0];
  const star = el({ className: 'sports-star-5' });
  const agenda = el({ children: [star] });
  goFrame.contentDocument = {
    body: {},
    querySelector(sel) {
      if (sel === '#sports-agenda' || sel === '#agenda-deportiva') return agenda;
      if (sel === '.sports-star-5') return star;
      return null;
    }
  };
  goFrame.contentWindow = { location: { href: 'https://alvarogt.com/go/' } };
  showView('go');
  assert.equal(d.go.querySelector('.tab-dot').hidden, true);
  assert.equal(d.go.classList.contains('has-hot'), false);
});

test('toque en Go enseña el mono; un toque lo quita; se va solo a 1,5 s; sin sonido', () => {
  const queued = [];
  const realSet = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  globalThis.setTimeout = (fn, ms) => {
    queued.push({ fn, ms, dead: false });
    return queued.length;
  };
  globalThis.clearTimeout = (id) => {
    const item = queued[id - 1];
    if (item) item.dead = true;
  };
  try {
    const d = mockDom();
    openAndWarmShell({ go: true });
    assert.equal(d.egg.hidden, true);
    onGoTabTap();
    assert.equal(d.egg.hidden, false);
    assert.equal(queued.at(-1).ms, 1500);
    dismissMonoEgg();
    assert.equal(d.egg.hidden, true);
    assert.equal(queued.at(-1).dead, true);
    showView('go');
    assert.equal(d.egg.hidden, true);
    onGoTabTap();
    assert.equal(d.egg.hidden, false);
    queued.at(-1).fn();
    assert.equal(d.egg.hidden, true);
  } finally {
    globalThis.setTimeout = realSet;
    globalThis.clearTimeout = realClear;
  }
});

test('login_hint del último adulto, sin select_account', () => {
  const store = {};
  globalThis.localStorage = {
    getItem(k) { return Object.hasOwn(store, k) ? store[k] : null; },
    setItem(k, v) { store[k] = String(v); }
  };
  globalThis.window = { navigator: {}, matchMedia: () => ({ matches: false }) };
  assert.equal(HINT_KEY, 'casa.lastAdult');
  assert.equal(lastAdultHint(), '');
  assert.deepEqual(googleParams(), {});
  rememberAdult('adulto@example.com');
  assert.equal(lastAdultHint(), 'adulto@example.com');
  assert.deepEqual(googleParams(), { login_hint: 'adulto@example.com' });
  rememberAdult('otro@example.com');
  assert.equal(lastAdultHint(), 'otro@example.com');
  rememberAdult('no-es-correo');
  assert.equal(lastAdultHint(), 'otro@example.com');
  assert.equal(Object.prototype.hasOwnProperty.call(googleParams(), 'prompt'), false);
  globalThis.window.navigator.standalone = true;
  assert.equal(isStandaloneDisplay(), true);
});

test('Deporte y Mapa no abren iframe ni se restauran', () => {
  const d = mockDom();
  openAndWarmShell({ go: true });
  showView('deporte');
  assert.equal(d.scroller.children.some((f) => f.getAttribute('data-casa-view') === 'deporte'), false);
  assert.equal(d.go.getAttribute('aria-selected'), 'true');
  localStorage.setItem(TAB_KEY, 'deporte');
  assert.equal(lastTab(), 'go');
  rememberTab('deporte');
  assert.equal(localStorage.getItem(TAB_KEY), 'deporte');
  showView('mapa');
  assert.equal(d.scroller.children.some((f) => f.getAttribute('data-casa-view') === 'mapa'), false);
  assert.equal(d.go.getAttribute('aria-selected'), 'true');
  localStorage.setItem(TAB_KEY, 'mapa');
  assert.equal(lastTab(), 'go');
  rememberTab('mapa');
  assert.equal(localStorage.getItem(TAB_KEY), 'mapa');
});
