import { mapsHref, madridDifference, readLisboaDocument, selectDay, sortSchedule } from './logic.mjs?v=20261220f';
import { createViajesGoogle } from '../google-access.mjs?v=20261220e';

const $ = selector => document.querySelector(selector);
const gate = $('#gate'), app = $('#app'), status = $('#status');
const signIn = $('#sign-in'), signOut = $('#sign-out'), retry = $('#retry');
const embedded = window.parent !== window;
const casaSession = Symbol('Casa');
let project, google, login, googleUser = null, selectedSession, pending;
let googleBusy = true;
const syncSignInButton = () => { signIn.disabled = googleBusy || !google || !!pending; };

function parentOk() {
  try { return embedded && window.parent.location.origin === location.origin && !!window.parent.__casaAuth?.ok?.(); }
  catch { return false; }
}

async function parentIdToken() {
  try { return parentOk() ? await window.parent.__casaAuth?.idToken?.() : null; }
  catch { return null; }
}

const currentSession = () => parentOk() ? casaSession : googleUser;

const readMessages = {
  session: 'No se ha podido validar la sesión de Google.',
  denied: 'Firestore ha denegado la lectura con esta cuenta.',
  document: 'No se encuentra el documento de Viajes.',
  missing: 'La ficha de Lisboa aún no está disponible en Viajes.',
  incompatible: 'Los datos de la ficha de Lisboa tienen un formato incompatible.',
  read: 'No se ha podido leer la ficha de Lisboa.'
};

async function readTrip(session, signal) {
  let token;
  try { token = session === casaSession ? await parentIdToken() : await session.getIdToken(); }
  catch { return { kind: 'session' }; }
  if (!token || signal.aborted) return { kind: 'session' };
  const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/casa_json/viajes`;
  // La regla viajesReader() de Firestore aplica al ID token; no hay copia pública ni caché de ficha.
  const response = await fetch(url, { signal, cache: 'no-store', credentials: 'omit', headers: { Authorization: `Bearer ${token}` } });
  return readLisboaDocument(response.status, response.ok ? await response.json().catch(() => null) : null);
}

const dateFormat = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const weekdayFormat = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long' });
const dateOf = iso => new Date(`${iso}T00:00:00Z`);
const dateLabel = iso => dateFormat.format(dateOf(iso));
const el = (tag, content, className) => {
  const node = document.createElement(tag);
  if (content !== undefined && content !== null) node.textContent = content;
  if (className) node.className = className;
  return node;
};
function timeEl(value, label = value) {
  const node = el('time', label);
  node.dateTime = value;
  return node;
}
function daySection(card, title, field, content) {
  const section = el('section', null, 'day-section');
  section.dataset.field = field;
  section.append(el('h3', title), content);
  card.append(section);
}
function addressLine(address) {
  const href = mapsHref(address);
  if (!href) return null;
  const line = el('span', address, 'address');
  const link = el('a', 'Ver en Google Maps');
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  line.append(' ', link);
  return line;
}
function dateAndTime(fecha, hora) {
  if (!fecha && !hora) return null;
  const line = el('span');
  if (fecha) line.append(timeEl(fecha, dateLabel(fecha)));
  if (hora) line.append(fecha ? ' · ' : '', timeEl(hora));
  return line;
}
function scheduleItem({ hora, hasta, zona, actividad, tipo, nombre, direccion, fecha }) {
  const item = el('li');
  if (fecha) item.append(timeEl(fecha, dateLabel(fecha)), ' · ');
  if (hora) {
    item.append(timeEl(hora));
    if (hasta) item.append('–', timeEl(hasta));
    item.append(zona ? ` (${zona}) ` : ' ');
  }
  item.append(tipo ? `${tipo} · ${nombre}` : actividad);
  const address = addressLine(direccion);
  if (address) item.append(address);
  return item;
}
function placeItem({ nombre, descripcion, direccion }) {
  const item = el('li');
  if (nombre) item.append(el('strong', nombre));
  if (descripcion) item.append(nombre ? ' · ' : '', descripcion);
  const address = addressLine(direccion);
  if (address) item.append(address);
  return item;
}
function daySections(card, day, hotel, reservas) {
  if (day?.plan.length || hotel) {
    const plan = el('div');
    if (day?.plan.length) {
      const ul = el('ul');
      ul.append(...day.plan.map(actividad => el('li', actividad)));
      plan.append(ul);
    }
    if (hotel) facts(plan, [['Hotel', hotel.nombre], ['Dirección del hotel', addressLine(hotel.direccion)], ['Noches', hotel.noches?.toString() ?? null]]);
    daySection(card, day?.plan.length ? 'Plan' : 'Hotel', 'plan', plan);
  }
  const entries = [...(day?.horarios ?? []), ...reservas];
  if (entries.length) {
    const ul = el('ul', null, 'schedule');
    ul.append(...sortSchedule(day.fecha, entries).map(entry => scheduleItem({ ...entry, fecha: null })));
    daySection(card, 'Horarios', 'horarios', ul);
  }
  for (const [field, title] of [['tiempo', 'Tiempo'], ['lugar', 'Qué hay en el lugar'], ['manana', 'Mañana']]) {
    const value = day?.[field];
    if (!value) continue;
    const content = el(Array.isArray(value) ? 'ul' : 'p');
    if (Array.isArray(value)) content.append(...value.map(placeItem));
    else content.textContent = value;
    daySection(card, title, field, content);
  }
}
function infoCard(cards, title, name) {
  const card = el('section', null, 'card');
  card.dataset.card = name;
  card.append(el('h2', title));
  cards.append(card);
  return card;
}
function facts(card, pairs) {
  const dl = el('dl');
  for (const [label, value] of pairs) {
    if (value === null) continue;
    const row = el('div'), detail = el('dd');
    detail.append(value);
    row.append(el('dt', label), detail);
    dl.append(row);
  }
  card.append(dl);
}
let refreshDay;
window.addEventListener('popstate', () => refreshDay?.());

function dayPicker(view, data) {
  const picker = view.querySelector('.day-picker');
  const card = view.querySelector('.today-card');
  const notice = view.querySelector('.day-notice');
  const title = view.querySelector('#today-title');
  const date = view.querySelector('.today-date');
  const content = view.querySelector('.day-content');
  const auto = view.querySelector('.day-auto');
  const buttons = new Map();
  function navigate(fecha) {
    const url = new URL(location.href);
    if (fecha) url.searchParams.set('fecha', fecha);
    else url.searchParams.delete('fecha');
    if (url.href !== location.href) history.pushState(null, '', url.href);
    refreshDay();
  }
  for (const day of data.dias) {
    const button = el('button', null, 'day-choice');
    button.type = 'button';
    button.setAttribute('aria-controls', 'day-card');
    const label = `${weekdayFormat.format(dateOf(day.fecha))} ${dateLabel(day.fecha)}`;
    button.append(timeEl(day.fecha, label), el('span', day.tipo));
    button.addEventListener('click', () => navigate(day.fecha));
    picker.append(button);
    buttons.set(day.fecha, button);
  }
  view.querySelector('.days').hidden = !buttons.size;
  auto.addEventListener('click', () => navigate(null));
  refreshDay = () => {
    const { dia, hoy, dentro, manual } = selectDay(data, location.search);
    const fecha = dia?.fecha ?? hoy;
    const isToday = dentro && fecha === hoy;
    for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === dia?.fecha));
    auto.setAttribute('aria-pressed', String(!manual));
    notice.hidden = dentro || manual;
    card.hidden = !dia && !dentro;
    title.textContent = isToday ? 'Hoy' : 'Plan del día';
    date.replaceChildren(timeEl(fecha, dateLabel(fecha)));
    if (dia) date.append(` · ${dia.tipo}`);
    content.replaceChildren();
    daySections(content, dia, isToday ? data.hotel : null, dia ? data.reservas.filter(item => item.fecha === fecha) : []);
    if (!content.childElementCount) content.append(el('p', 'No hay detalles para este día.'));
  };
  refreshDay();
}

function render(data) {
  const view = $('#trip-view').content.cloneNode(true);
  const group = view.querySelector('.group');
  if (data.grupo) { group.textContent = data.grupo; group.hidden = false; }
  const chips = view.querySelector('.chips');
  const [from, to] = [dateOf(data.inicio), dateOf(data.fin)];
  const dates = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  chips.append(el('li', dates.formatRange(from, to)));
  if (data.personas) chips.append(el('li', `${data.personas} ${data.personas === 1 ? 'persona' : 'personas'}`));
  dayPicker(view, data);

  const cards = view.querySelector('.cards');
  if (data.vuelos.length) {
    const card = infoCard(cards, 'Vuelos', 'vuelos'), ul = el('ul');
    card.append(el('p', 'Horas locales de cada aeropuerto.'), ul);
    for (const { codigo, salida, llegada } of data.vuelos) {
      const li = el('li');
      li.append(el('strong', codigo), ` · ${salida.aeropuerto} `, timeEl(salida.hora), ` → ${llegada.aeropuerto} `, timeEl(llegada.hora));
      ul.append(li);
    }
  }
  if (data.hotel) {
    const { nombre, direccion, noches, fecha_entrada, fecha_salida, hora_entrada, hora_salida } = data.hotel;
    facts(infoCard(cards, 'Hotel', 'hotel'), [['Nombre', nombre], ['Dirección', addressLine(direccion)], ['Noches', noches?.toString() ?? null],
      ['Entrada', dateAndTime(fecha_entrada, hora_entrada)], ['Salida', dateAndTime(fecha_salida, hora_salida)]]);
  }
  if (data.parking) {
    const { ubicacion, direccion, entrega, recogida, fecha_entrega, fecha_recogida } = data.parking;
    const card = infoCard(cards, 'Parking · T4', 'parking');
    facts(card, [['Ubicación', ubicacion], ['Dirección', addressLine(direccion)],
      ['Entrega', dateAndTime(fecha_entrega, entrega)], ['Recogida', dateAndTime(fecha_recogida, recogida)]]);
    if (entrega || recogida) card.append(el('p', 'Horas locales de la T4.'));
    card.append(el('p', 'Acuérdate de llevar el QR.'));
  }
  const otherReservations = data.reservas.filter(item => !data.dias.some(day => day.fecha === item.fecha));
  if (otherReservations.length) {
    const ul = el('ul', null, 'schedule');
    ul.append(...otherReservations.map(scheduleItem));
    infoCard(cards, 'Reservas', 'reservas').append(ul);
  }
  if (data.util) {
    const { diferencia, amanecer, atardecer, entradas } = data.util;
    const card = infoCard(cards, 'Útiles', 'util'), ul = el('ul');
    if (diferencia) {
      const hours = madridDifference(data.inicio);
      ul.append(el('li', hours === 0 ? 'Lisboa y Madrid tienen la misma hora.' :
        `Lisboa: ${Math.abs(hours)} ${Math.abs(hours) === 1 ? 'hora' : 'horas'} ${hours > 0 ? 'menos' : 'más'} que Madrid.`));
    }
    if (amanecer || atardecer) {
      const sun = el('li');
      if (amanecer) sun.append('Amanecer: ', timeEl(amanecer));
      if (atardecer) sun.append(amanecer ? ' · Puesta de sol: ' : 'Puesta de sol: ', timeEl(atardecer));
      sun.append(' (Lisboa)');
      ul.append(sun);
    }
    if (entradas) ul.append(el('li', 'Lleva las entradas en la app.'));
    card.append(ul);
  }
  app.replaceChildren(view);
}

function showGate(message) {
  refreshDay = null;
  app.hidden = true;
  app.replaceChildren();
  gate.hidden = false;
  status.textContent = message;
  signOut.hidden = !googleUser || parentOk();
  signIn.hidden = parentOk();
  syncSignInButton();
  retry.hidden = !project || !currentSession() || !!pending;
}

async function syncSession(force = false) {
  if (!project) return;
  const session = currentSession();
  if (!force && session === selectedSession) return;
  selectedSession = session;
  pending?.abort();
  pending = null;
  if (!session) {
    showGate(google ? 'Sin sesión' : 'Acceso · Google no disponible');
    return;
  }
  login?.reset();
  const request = new AbortController();
  pending = request;
  showGate('Cargando la ficha…');
  try {
    const result = await readTrip(session, request.signal);
    if (request.signal.aborted || session !== currentSession()) return;
    pending = null;
    if (result.kind !== 'ready') { showGate(readMessages[result.kind]); return; }
    render(result.data);
    app.hidden = false;
    gate.hidden = true;
    signOut.hidden = session === casaSession;
  } catch {
    if (request.signal.aborted || session !== currentSession()) return;
    pending = null;
    showGate(readMessages.read);
  }
}

async function setup() {
  try {
    const response = await fetch('/tablon/firebase.public.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('config');
    const config = await response.json();
    if (typeof config.projectId !== 'string' || !/^[a-z][a-z0-9-]{4,29}$/u.test(config.projectId)) throw new Error('project');
    project = config.projectId;
    if (parentOk()) void syncSession();
    const [{ initializeApp }, auth] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/12.1.0/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js')
    ]);
    // Igual que Viajes y Casa: restaura también IndexedDB antes de fijar la persistencia local.
    const service = auth.getAuth(initializeApp(config));
    await auth.setPersistence(service, auth.browserLocalPersistence);
    const provider = new auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    google = { logout: () => auth.signOut(service) };
    login = createViajesGoogle({
      auth, service, provider, parentOk,
      busy: active => { googleBusy = active; syncSignInButton(); },
      status: text => { status.textContent = text; },
      hasSession: () => !!currentSession(),
      standalone: $('#google-standalone')
    });
    auth.onAuthStateChanged(service, user => {
      googleUser = user;
      if (!currentSession() && selectedSession === null) showGate('Sin sesión');
      else void syncSession();
    });
    await login.restore();
    googleBusy = false;
    syncSignInButton();
  } catch {
    if (!parentOk() || !project) showGate('Acceso · configuración no disponible');
  }
}

signIn.addEventListener('click', () => {
  if (google && !googleBusy && !pending && !parentOk()) void login.open();
});
signOut.addEventListener('click', async () => {
  if (!google) return;
  googleUser = null;
  void syncSession();
  try { await google.logout(); } catch { showGate('No se ha podido cerrar la sesión de Google.'); }
});
retry.addEventListener('click', () => void syncSession(true));
// Casa puede autorizarse o cerrar sesión después de que cargue un iframe precargado.
if (embedded) setInterval(() => void syncSession(), 1000);
window.addEventListener('pageshow', event => {
  if (event.persisted && (currentSession() || selectedSession)) void syncSession(true);
});
void setup();
