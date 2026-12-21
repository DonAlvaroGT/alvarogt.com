import { camposPlanta, alertaRiego, plantaPrimeraAlerta, ymdMadrid } from '../plantas/logic.mjs?v=20261215c';
import { fetchTiempo } from '../go/tiempo.mjs?v=20261215a';
import { createGoogleLogin } from '../google-login.mjs?v=20261220c';

export const VIEWS = { go: '/go/', tablon: '/tablon/', viajes: '/viajes/', plantas: '/plantas/' };
export const HOSTS = [
  'localhost',
  '127.0.0.1',
  'alvarogt.com',
  'www.alvarogt.com',
  'tablongo.web.app',
  'tablongo.firebaseapp.com'
];
export const HINT_KEY = 'casa.lastAdult';
export const TAB_KEY = 'casa.lastTab';
export const HOY_KEY = 'casa.hoyPanel';
export const TAB_NAMES = ['go', 'tablon', 'viajes', 'plantas'];
export const OPEN_TABS = ['go', 'tablon', 'viajes', 'plantas'];
const readyFrames = new WeakSet();
const pendingWarmups = new WeakSet();
const TITLES = { go: 'Go', tablon: 'Tablón', viajes: 'Viajes', plantas: 'Plantas' };

export function isAdult(email) {
  return String(email || '').includes('@');
}

export function srcFor(name) {
  return VIEWS[name] || VIEWS.go;
}

export function tabFromPath(pathname) {
  const path = String(pathname || '');
  if (path.startsWith('/tablon/')) return 'tablon';
  if (path.startsWith('/viajes/')) return 'viajes';
  if (path.startsWith('/plantas/')) return 'plantas';
  if (path.startsWith('/go/')) return 'go';
  return 'go';
}

export async function loadFirebaseConfig() {
  const tryUrl = async (url) => {
    const cfg = await fetch(url, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error('cfg');
      return r.json();
    });
    if (typeof cfg.apiKey === 'string' && cfg.apiKey.startsWith('AIza')) return cfg;
    throw new Error('redacted');
  };
  try {
    return await tryUrl('/tablon/firebase.public.json');
  } catch {
    return await tryUrl('/go/firebase.public.json');
  }
}

export function lastAdultHint() {
  try {
    const v = String((globalThis.localStorage && localStorage.getItem(HINT_KEY)) || '').toLowerCase();
    return isAdult(v) ? v : '';
  } catch {
    return '';
  }
}

export function rememberAdult(email) {
  const v = String(email || '').toLowerCase();
  if (!isAdult(v)) return;
  try { localStorage.setItem(HINT_KEY, v); } catch {}
}

export function lastTab() {
  try {
    const v = String((globalThis.localStorage && localStorage.getItem(TAB_KEY)) || '');
    return OPEN_TABS.includes(v) ? v : 'go';
  } catch {
    return 'go';
  }
}

export function rememberTab(name) {
  if (!TAB_NAMES.includes(name)) return;
  try { localStorage.setItem(TAB_KEY, name); } catch {}
}

export function lastHoy() {
  try {
    const v = String((globalThis.localStorage && localStorage.getItem(HOY_KEY)) || '');
    if (v === '0') return false;
    if (v === '1') return true;
  } catch {}
  return true;
}

export function rememberHoy(on) {
  try { localStorage.setItem(HOY_KEY, on ? '1' : '0'); } catch {}
}

export function queueHasPending(doc) {
  try {
    const list = doc && doc.querySelector('#queue-list');
    if (!list) return false;
    return !!list.querySelector('.queue-item');
  } catch {
    return false;
  }
}

export function isHoyVisible() {
  return document.querySelector('#shell')?.hidden === false &&
    document.querySelector('#hoy')?.hidden === false;
}

export function iconoCielo(day) {
  if (!day) return '';
  const code = day.weathercode;
  const rain = day.rain_probability;
  if (typeof code === 'number') {
    if (code >= 95) return '⛈️';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '❄️';
    if (code >= 51) return '🌧️';
    if (code === 45 || code === 48) return '🌫️';
    if (code === 3) return '☁️';
    if (code === 1 || code === 2) return '⛅';
    if (code === 0) return '☀️';
  }
  if (rain == null && day.max == null && day.min == null) return '';
  if (typeof rain === 'number' && rain >= 45) return '🌧️';
  return '☀️';
}

export function etiquetaHoyViaje(trip, title) {
  if (!trip) return 'Sin viaje cerca';
  const t = typeof title === 'string' ? title.trim() : '';
  return t || 'Hoy o mañana hay viaje';
}

export function textoCielo(icon) {
  return ({
    '☀️': 'Sol',
    '⛅': 'Nubes y sol',
    '☁️': 'Nubes',
    '🌫️': 'Niebla',
    '🌧️': 'Lluvia',
    '❄️': 'Nieve',
    '⛈️': 'Tormenta',
  })[icon] || '';
}

export function fechaHoyEtiqueta(now = new Date()) {
  const txt = new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Madrid',
  }).format(now);
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

export function paintHoy(now = new Date()) {
  const queue = document.querySelector('#tabs button[data-view="tablon"]')?.classList.contains('has-queue');
  const trip = document.querySelector('#tabs button[data-view="viajes"]')?.classList.contains('has-trip');
  const watering = document.querySelector('#tabs button[data-view="plantas"]')?.classList.contains('has-plantas');
  const regada = document.getElementById('plantas-regada');
  const fecha = document.getElementById('hoy-fecha');
  const cielo = document.getElementById('hoy-cielo');
  fechaYmdPintada = ymdMadrid(now);
  if (fecha) {
    const label = fechaHoyEtiqueta(now);
    if (fecha.textContent !== label) fecha.textContent = label;
  }
  if (cielo) {
    const day = plantasTiempo && plantasTiempo[ymdMadrid(now)];
    const icon = iconoCielo(day);
    if (cielo.textContent !== icon) cielo.textContent = icon;
    const label = textoCielo(icon);
    if (label) cielo.setAttribute('aria-label', label);
    else cielo.removeAttribute('aria-label');
  }
  for (const [id, label] of [
    ['hoy-cola', queue ? 'Hay cola por validar' : 'Nada pendiente'],
    ['hoy-viaje', etiquetaHoyViaje(trip, lastViajeTitulo)],
    ['hoy-riego', watering ? regada?.textContent || 'Regada' : 'Plantas al día']
  ]) {
    const status = document.getElementById(id);
    if (status && status.textContent !== label) status.textContent = label;
  }
}

export function setTablonQueueDot(on) {
  const btn = document.querySelector('#tabs button[data-view="tablon"]');
  if (!btn) return false;
  btn.classList.toggle('has-queue', !!on);
  const dot = btn.querySelector('.tab-dot');
  if (dot && dot.hidden === !!on) dot.hidden = !on;
  paintHoy();
  return !!on;
}

export function shouldOpenTablonQueue(btn) {
  return btn?.dataset.view === 'tablon' && btn.classList.contains('has-queue');
}

export function readTablonQueueFromFrame(frame) {
  try {
    if (!frame || isFrameDead(frame)) return null;
    const doc = frame.contentDocument;
    if (!doc || doc.querySelector('#board-root')?.hidden || !doc.querySelector('#queue-list')) return null;
    return queueHasPending(doc);
  } catch {
    return null;
  }
}

export function refreshTablonQueueDot() {
  const scroller = document.querySelector('#scroller');
  const frame = scroller && scroller.querySelector('iframe[data-casa-view="tablon"]');
  const pending = readTablonQueueFromFrame(frame);
  if (pending === null) {
    setTablonQueueDot(false);
    return false;
  }
  return setTablonQueueDot(pending);
}

let lastViajeTitulo = '';

export function setViajesTripDot(on, title) {
  const btn = document.querySelector('#tabs button[data-view="viajes"]');
  if (!btn) return false;
  if (title !== undefined || !on) {
    lastViajeTitulo = on && typeof title === 'string' ? title.trim() : '';
  }
  btn.classList.toggle('has-trip', !!on);
  const dot = btn.querySelector('.tab-dot');
  if (dot && dot.hidden === !!on) dot.hidden = !on;
  paintHoy();
  return !!on;
}

export function readTripSoonFromGoFrame(frame) {
  try {
    if (!frame || isFrameDead(frame)) return null;
    const html = frame.contentDocument && frame.contentDocument.documentElement;
    if (!html || typeof html.getAttribute !== 'function') return null;
    return html.getAttribute('data-trip-soon') === '1';
  } catch {
    return null;
  }
}

export function readTripTitleFromGoFrame(frame) {
  try {
    if (!frame || isFrameDead(frame)) return '';
    const html = frame.contentDocument && frame.contentDocument.documentElement;
    if (!html || typeof html.getAttribute !== 'function') return '';
    return String(html.getAttribute('data-trip-title') || '').trim();
  } catch {
    return '';
  }
}

export function refreshViajesTripDot() {
  const scroller = document.querySelector('#scroller');
  const frame = scroller && scroller.querySelector('iframe[data-casa-view="go"]');
  const soon = readTripSoonFromGoFrame(frame);
  if (soon === null) {
    setViajesTripDot(false, '');
    return false;
  }
  return setViajesTripDot(soon, readTripTitleFromGoFrame(frame));
}

export function applyViajesHoy(frame) {
  if (!refreshViajesTripDot()) return false;
  try {
    const html = frame && frame.contentDocument && frame.contentDocument.documentElement;
    if (!html || typeof html.setAttribute !== 'function') return false;
    if (html.getAttribute('data-viajes-vista') !== 'hoy') html.setAttribute('data-viajes-vista', 'hoy');
    return true;
  } catch {
    return false;
  }
}

export function plantasNeedDot(list, now, tiempo) {
  const when = now || new Date();
  const t = tiempo === undefined ? plantasTiempo : tiempo;
  return (list || []).some((raw) => {
    const p = camposPlanta(raw || {}, (raw && raw.id) || '');
    return alertaRiego(p, when, t);
  });
}

export function setPlantasAlertaDot(on) {
  const btn = document.querySelector('#tabs button[data-view="plantas"]');
  if (!btn) return false;
  btn.classList.toggle('has-plantas', !!on);
  const dot = btn.querySelector('.tab-dot');
  if (dot && dot.hidden === !!on) dot.hidden = !on;
  const regada = document.getElementById('plantas-regada');
  if (regada) {
    const planta = on ? plantaPrimeraAlerta(
      lastPlantasDocs.map((raw) => camposPlanta(raw || {}, (raw && raw.id) || '')),
      new Date(),
      plantasTiempo,
    ) : null;
    const nombre = planta && planta.nombre ? String(planta.nombre) : '';
    regada.hidden = !on;
    regada.textContent = nombre ? `Regada · ${nombre}` : 'Regada';
    if (nombre) regada.setAttribute('aria-label', `Regada · ${nombre}`);
    else regada.removeAttribute('aria-label');
  }
  paintHoy();
  return !!on;
}

export function cardsNeedDot(doc) {
  try {
    const html = doc && doc.documentElement;
    if (html && typeof html.getAttribute === 'function') {
      const flag = html.getAttribute('data-plantas-alerta');
      if (flag === '1') return true;
      if (flag === '0') return false;
    }
    const list = doc && doc.querySelector('#list');
    if (!list || typeof list.querySelector !== 'function') return false;
    return !!(list.querySelector('.card.amarillo') || list.querySelector('.card.rojo'));
  } catch {
    return false;
  }
}

export function readPlantasAlertaFromFrame(frame) {
  try {
    if (!frame || isFrameDead(frame)) return null;
    const doc = frame.contentDocument;
    if (!doc) return null;
    const html = doc.documentElement;
    if (html && typeof html.getAttribute === 'function' && html.getAttribute('data-plantas-alerta') != null) {
      return html.getAttribute('data-plantas-alerta') === '1';
    }
    if (!doc.querySelector('#list')) return null;
    return cardsNeedDot(doc);
  } catch {
    return null;
  }
}

let lastPlantasAlerta = false;
let lastPlantasDocs = [];
let plantasTiempo = null;
let fechaYmdPintada = '';
let tiempoPedido = false;

export function tickFechaHoy(now = new Date()) {
  const y = ymdMadrid(now);
  if (y === fechaYmdPintada) return false;
  paintHoy(now);
  return true;
}

export function ensureTiempo() {
  if (tiempoPedido) return;
  tiempoPedido = true;
  void fetchTiempo().then((t) => {
    if (!t) {
      tiempoPedido = false;
      return;
    }
    plantasTiempo = t;
    lastPlantasAlerta = plantasNeedDot(lastPlantasDocs);
    refreshPlantasAlertaDot();
    paintHoy();
  }).catch(() => {
    tiempoPedido = false;
  });
}

export function applyPlantasSnapshot(docs, now, tiempo) {
  lastPlantasDocs = docs || [];
  if (tiempo !== undefined) plantasTiempo = tiempo;
  lastPlantasAlerta = plantasNeedDot(lastPlantasDocs, now, plantasTiempo);
  return refreshPlantasAlertaDot();
}

export function refreshPlantasAlertaDot() {
  const scroller = document.querySelector('#scroller');
  const frame = scroller && scroller.querySelector('iframe[data-casa-view="plantas"]');
  const fromFrame = readPlantasAlertaFromFrame(frame);
  if (fromFrame !== null) return setPlantasAlertaDot(fromFrame);
  return setPlantasAlertaDot(lastPlantasAlerta);
}

export function googleParams() {
  const hint = lastAdultHint();
  return hint ? { login_hint: hint } : {};
}

export function isStandaloneDisplay() {
  try {
    const w = typeof window !== 'undefined' ? window : globalThis;
    if (w.navigator && w.navigator.standalone === true) return true;
    if (typeof w.matchMedia === 'function' && w.matchMedia('(display-mode: standalone)').matches) return true;
  } catch {}
  return false;
}

function scrollerFrames() {
  const scroller = document.querySelector('#scroller');
  return scroller ? [...scroller.querySelectorAll('iframe')] : [];
}

export function hideExpiredOverlay() {
  const overlay = document.querySelector('#session-overlay');
  if (overlay) overlay.hidden = true;
}

export function showExpiredOverlay() {
  const overlay = document.querySelector('#session-overlay');
  if (overlay) overlay.hidden = false;
}

const houseName = () => ['Garc', 'ía ', 'Oliv', 'as'].join('');

export function showGate(statusText) {
  const gate = document.querySelector('#gate');
  const shell = document.querySelector('#shell');
  const status = document.querySelector('#google-status');
  hideExpiredOverlay();
  if (gate) gate.hidden = false;
  if (shell) shell.hidden = true;
  if (status && statusText) status.textContent = statusText;
  document.title = 'Casa';
}

export function markTab(name) {
  document.querySelectorAll('#tabs button').forEach((btn) => {
    if (!btn.dataset.view) return;
    const selected = String(btn.dataset.view === name);
    if (btn.getAttribute('aria-selected') !== selected) btn.setAttribute('aria-selected', selected);
  });
}

let monoEggTimer = 0;

export function showMonoEgg() {
  const egg = document.getElementById('mono-egg');
  if (!egg) return;
  egg.hidden = false;
  if (monoEggTimer) clearTimeout(monoEggTimer);
  monoEggTimer = setTimeout(hideMonoEgg, 1500);
}

export function hideMonoEgg() {
  if (monoEggTimer) {
    clearTimeout(monoEggTimer);
    monoEggTimer = 0;
  }
  const egg = document.getElementById('mono-egg');
  if (egg) egg.hidden = true;
}

export function onGoTabTap() {
  showMonoEgg();
}

export function dismissMonoEgg(e) {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  hideMonoEgg();
}

function oncePerFrame(update) {
  let pending = false;
  return () => {
    if (pending) return;
    if (typeof requestAnimationFrame !== 'function') {
      update();
      return;
    }
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      update();
    });
  };
}

function watchDot(frame, update, observe) {
  try {
    frame.dotObserver?.disconnect();
    const doc = frame.contentDocument;
    if (doc && typeof MutationObserver !== 'undefined') {
      const refresh = oncePerFrame(() => {
        if (frame.dotObserver !== observer) return;
        observe(observer, doc);
        update();
      });
      const observer = new MutationObserver(refresh);
      frame.dotObserver = observer;
      refresh();
      return;
    }
  } catch {}
  update();
}

function watchTablonQueue(frame) {
  watchDot(frame, refreshTablonQueueDot, (observer, doc) => {
    const root = doc.querySelector('#board-root');
    const list = doc.querySelector('#queue-list');
    // La cola se monta después de iniciar sesión en el Tablón.
    if (root) observer.observe(root, { childList: true, attributes: true, attributeFilter: ['hidden'] });
    if (list) observer.observe(list, { childList: true });
  });
}

function bindFrame(frame) {
  frame.addEventListener('load', () => {
    readyFrames.add(frame);
    const view = frame.getAttribute('data-casa-view');
    if (frame.classList.contains('is-active')) {
      try {
        const path = frame.contentWindow?.location?.pathname;
        if (path && path !== 'blank' && !isHoyVisible()) markTab(tabFromPath(path));
      } catch {}
      if (view === 'viajes') applyViajesHoy(frame);
    }
    if (view === 'tablon') watchTablonQueue(frame);
    if (view === 'go') {
      watchDot(frame, refreshViajesTripDot, (observer, doc) => {
        observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-trip-soon', 'data-trip-title'] });
      });
    }
    if (view === 'plantas') {
      watchDot(frame, refreshPlantasAlertaDot, (observer, doc) => {
        observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-plantas-alerta'] });
      });
    }
    scheduleWarmup();
  });
}

function requestRegada(frame) {
  if (!frame || !readyFrames.has(frame)) return false;
  try {
    frame.contentWindow?.postMessage({ casa: 'regar-alerta' }, location.origin);
    return true;
  } catch {
    return false;
  }
}

function paintFrame(frame, on) {
  frame.classList.toggle('is-active', on);
  frame.classList.add('is-warm');
  frame.setAttribute('loading', 'eager');
  if (on) {
    frame.removeAttribute('inert');
    frame.removeAttribute('aria-hidden');
  } else {
    frame.setAttribute('inert', '');
    frame.setAttribute('aria-hidden', 'true');
  }
}

function ensureFrame(scroller, view, active) {
  const existing = scroller.querySelector(`iframe[data-casa-view="${view}"]`);
  if (existing) return existing;
  const frame = document.createElement('iframe');
  frame.setAttribute('data-casa-view', view);
  frame.setAttribute('title', TITLES[view]);
  paintFrame(frame, active);
  bindFrame(frame);
  frame.src = srcFor(view);
  scroller.appendChild(frame);
  return frame;
}

function scheduleWarmup() {
  const shell = document.querySelector('#shell');
  const scroller = document.querySelector('#scroller');
  if (!scroller || !shell || shell.hidden || document.visibilityState === 'hidden' || pendingWarmups.has(scroller)) return;
  if (isHoyVisible()) {
    const next = ['tablon', 'go'].find((view) => !scroller.querySelector(`iframe[data-casa-view="${view}"]`));
    if (!next) return;
    pendingWarmups.add(scroller);
    const warm = () => {
      pendingWarmups.delete(scroller);
      const overlay = document.querySelector('#session-overlay');
      if (shell.hidden || overlay?.hidden === false || document.visibilityState === 'hidden' || !isHoyVisible()) return;
      ensureFrame(scroller, next, false);
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 1500 });
    else if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(warm, 180));
    return;
  }
  const active = scrollerFrames().find((frame) => frame.classList.contains('is-active'));
  if (!readyFrames.has(active)) return;
  const next = ['go', 'tablon'].find((view) => !scroller.querySelector(`iframe[data-casa-view="${view}"]`));
  if (!next) return;
  pendingWarmups.add(scroller);
  const warm = () => {
    pendingWarmups.delete(scroller);
    const overlay = document.querySelector('#session-overlay');
    if (shell.hidden || overlay?.hidden === false || document.visibilityState === 'hidden') return;
    if (!active.classList.contains('is-active')) {
      scheduleWarmup();
      return;
    }
    ensureFrame(scroller, next, false);
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 1500 });
  else if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(warm, 180));
}

export function showView(name, { openQueue = false, showDay = false } = {}) {
  const known = TAB_NAMES.includes(name);
  const view = known ? name : 'go';
  const src = srcFor(view);
  const scroller = document.querySelector('#scroller');
  if (!scroller) {
    rememberTab(view);
    rememberHoy(view === 'go' && !showDay && known);
    markTab(view);
    return src;
  }
  const hoy = document.querySelector('#hoy');
  const showHoy = !!hoy && view === 'go' && !showDay && known;
  if (hoy) hoy.hidden = !showHoy;
  scroller.hidden = showHoy;
  if (showHoy) paintHoy();
  if (showHoy) {
    rememberTab('go');
    rememberHoy(true);
    markTab('go');
    ensureTiempo();
    scheduleWarmup();
    return src;
  }
  const previous = scrollerFrames().find((frame) => frame.classList.contains('is-active'));
  const frame = ensureFrame(scroller, view, true);
  if (previous !== frame) {
    if (previous) {
      previous.tabAnimation?.cancel();
      paintFrame(previous, false);
    }
    paintFrame(frame, true);
    if (!showHoy && previous && readyFrames.has(frame) && globalThis.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
      frame.tabAnimation = frame.animate?.(
        [{ opacity: 0.8, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 180, easing: 'ease-out' }
      );
    }
    if (lastTab() !== view) rememberTab(view);
  }
  rememberTab(view);
  rememberHoy(showHoy);
  markTab(view);
  if (view === 'tablon' && openQueue && refreshTablonQueueDot()) {
    frame.contentWindow.postMessage({ casa: 'open-queue' }, location.origin);
  }
  if (view === 'viajes') applyViajesHoy(frame);
  scheduleWarmup();
  return src;
}

export function openTab(name) {
  if (!TAB_NAMES.includes(name)) return;
  const openQueue = name === 'tablon' &&
    shouldOpenTablonQueue(document.querySelector('#tabs button[data-view="tablon"]'));
  if (name === 'go') {
    if (isHoyVisible()) return showView('go', { showDay: true });
    const scroller = document.querySelector('#scroller');
    const go = scroller && scroller.querySelector('iframe[data-casa-view="go"]');
    if (go && go.classList.contains('is-active')) return showView('go');
    return showView('go', { showDay: true });
  }
  return showView(name, { openQueue });
}

export function onHoyCard(kind) {
  switch (kind) {
    case 'dia': return showView('go', { showDay: true });
    case 'tablon': return openTab('tablon');
    case 'viaje': return openTab('viajes');
    case 'riego': return openTab('plantas');
  }
}

export function showShell() {
  const gate = document.querySelector('#gate');
  const shell = document.querySelector('#shell');
  if (gate) gate.hidden = true;
  if (shell) shell.hidden = false;
  document.title = 'Casa · ' + houseName();
  hideExpiredOverlay();
  const tab = lastTab();
  if (tab === 'go' && lastHoy()) showView('go');
  else showView(tab, { showDay: tab === 'go' });
}

export function isFrameDead(frame) {
  if (!frame) return true;
  try {
    const win = frame.contentWindow;
    const doc = frame.contentDocument;
    if (!win || !doc) return true;
    const href = String((win.location && win.location.href) || '');
    if (!href || href === 'about:blank') return true;
    if (!doc.body) return true;
    return false;
  } catch {
    return true;
  }
}

export function reloadView(name) {
  const scroller = document.querySelector('#scroller');
  const frame = scroller && scroller.querySelector(`iframe[data-casa-view="${name}"]`);
  if (!frame) return false;
  try {
    if (frame.contentWindow && !isFrameDead(frame)) {
      frame.contentWindow.location.reload();
      return true;
    }
  } catch {}
  frame.src = srcFor(name);
  return true;
}

export function resumeActiveIfDead() {
  const frame = scrollerFrames().find((f) => f.classList.contains('is-active'));
  if (!frame) return false;
  if (!isFrameDead(frame)) return false;
  return reloadView(frame.getAttribute('data-casa-view') || 'go');
}

function liveShell() {
  const shell = document.querySelector('#shell');
  return !!(shell && !shell.hidden && scrollerFrames().length);
}

function shouldRedirect(code) {
  if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') return true;
  if (!isStandaloneDisplay() || !code) return false;
  const text = String(code);
  if (text === 'auth/popup-closed-by-user') return false;
  return text.startsWith('auth/popup-');
}

export function boot() {
  const status = document.querySelector('#google-status');
  const setStatus = (text) => { if (status) status.textContent = text; };
  let loginAttempt = false;

  document.querySelector('#tabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-view]');
    if (!btn) return;
    openTab(btn.dataset.view);
    if (btn.dataset.view === 'go') onGoTabTap();
  });
  document.querySelector('#hoy')?.addEventListener('click', (e) => {
    const card = e.target.closest('button[data-hoy-card]');
    if (card) onHoyCard(card.dataset.hoyCard);
  });
  document.getElementById('plantas-regada')?.addEventListener('click', () => {
    const scroller = document.querySelector('#scroller');
    if (!scroller) return;
    requestRegada(ensureFrame(scroller, 'plantas', false));
  });
  document.getElementById('mono-egg')?.addEventListener('pointerdown', dismissMonoEgg);
  if (!globalThis.__casaFechaTick) {
    globalThis.__casaFechaTick = setInterval(() => tickFechaHoy(), 60_000);
    if (typeof globalThis.__casaFechaTick.unref === 'function') globalThis.__casaFechaTick.unref();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') tickFechaHoy();
    });
  }

  window.addEventListener('pageshow', (ev) => {
    if (ev.persisted && liveShell()) resumeActiveIfDead();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !liveShell()) return;
    resumeActiveIfDead();
    scheduleWarmup();
  });

  showGate('Acceso · comprobando');

  if (!HOSTS.includes(location.hostname)) {
    setStatus('Acceso · dominio no autorizado');
    return;
  }

  setupGoogle(setStatus, () => { loginAttempt = true; }, () => loginAttempt, () => { loginAttempt = false; });
}

async function setupGoogle(setStatus, markLogin, wasLogin, clearLogin) {
  try {
    const config = await loadFirebaseConfig();
    const [{ initializeApp }, auth, firestore] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js')
    ]);
    const app = initializeApp(config);
    const service = auth.getAuth(app);
    await auth.setPersistence(service, auth.browserLocalPersistence);
    const db = firestore.getFirestore(app);
    let casaUser = null;
    const casaOk = () => !!casaUser && service.currentUser === casaUser;
    let plantasWatch = false;
    window.__casaAuth = {
      email: () => String((service.currentUser && service.currentUser.email) || '').toLowerCase(),
      idToken: async () => casaOk() ? casaUser.getIdToken() : null,
      ok: casaOk,
      boardFirestore: () => casaOk() ? { firestore: db, api: firestore } : null
    };
    const provider = new auth.GoogleAuthProvider();

    const houseAllowed = async () => {
      try {
        await firestore.getDocFromServer(firestore.doc(db, 'casa_json', 'go_data'));
        return true;
      } catch {
        return false;
      }
    };

    const watchPlantasCasa = () => {
      if (plantasWatch) return;
      plantasWatch = true;
      try {
        ensureTiempo();
        firestore.onSnapshot(firestore.collection(db, 'plantas_casa'), (snap) => {
          const rows = snap.docs.map((d) => {
            const data = d.data() || {};
            return camposPlanta({ ...data, id: data.id || d.id }, d.id);
          });
          applyPlantasSnapshot(rows);
        }, () => {
          applyPlantasSnapshot([]);
        });
      } catch {}
    };

    const enter = async (user) => {
      setStatus('Comprobando el acceso a Casa…');
      const allowed = await houseAllowed();
      if (user !== service.currentUser) return;
      if (allowed) {
        casaUser = user;
        clearLogin();
        rememberAdult(user.email);
        setStatus(user.displayName || user.email);
        showShell();
        watchPlantasCasa();
        return;
      }
      casaUser = null;
      setStatus('Cuenta no autorizada');
      showGate();
      if (wasLogin()) {
        clearLogin();
        auth.signOut(service);
      }
    };

    const gateSignIn = document.querySelector('#gate-sign-in');
    let redirecting = false;
    const login = createGoogleLogin({
      busy: active => { gateSignIn.disabled = active; },
      start: () => { markLogin(); setStatus('Google · entrando…'); },
      timeout: () => {
        redirecting = false;
        setStatus('Google no ha terminado. Revisa la ventana o vuelve a intentarlo.');
      },
      error: err => {
        redirecting = false;
        clearLogin();
        if (!service.currentUser) setStatus('Google · ' + (err?.code || 'error'));
      }
    });
    window.addEventListener('pageshow', event => {
      if (!event.persisted || !redirecting) return;
      // Atrás desde Google puede restaurar una página con la promesa del redirect pendiente.
      redirecting = false;
      login.reset();
      if (!service.currentUser) {
        clearLogin();
        setStatus('No se ha completado la entrada con Google. Puedes volver a intentarlo.');
      }
    });

    let expireTimer = 0;
    auth.onAuthStateChanged(service, (user) => {
      if (expireTimer) {
        clearTimeout(expireTimer);
        expireTimer = 0;
      }
      if (!user) {
        casaUser = null;
        if (liveShell()) {
          expireTimer = setTimeout(() => {
            expireTimer = 0;
            if (service.currentUser) return;
            setStatus('Sin sesión');
            showExpiredOverlay();
          }, 400);
          return;
        }
        setStatus('Sin sesión');
        showGate('Sin sesión');
        return;
      }
      redirecting = false;
      login.reset();
      hideExpiredOverlay();
      void enter(user);
    });

    try { await auth.getRedirectResult(service); } catch (e) {
      setStatus('Google · ' + ((e && e.code) || 'error'));
    }

    const openGoogle = () => void login.run(async isCurrent => {
      provider.setCustomParameters(googleParams());
      try {
        await auth.signInWithPopup(service, provider);
      } catch (e) {
        if (!isCurrent()) return;
        if (!shouldRedirect(e?.code)) throw e;
        redirecting = true;
        await auth.signInWithRedirect(service, provider);
      }
    });

    gateSignIn.addEventListener('click', openGoogle);
    document.querySelector('#session-overlay')?.addEventListener('click', openGoogle);
  } catch {
    setStatus('Acceso · configuración no disponible');
    showGate();
  }
}

if (typeof document !== 'undefined' && document.querySelector('#gate-sign-in')) {
  boot();
}
