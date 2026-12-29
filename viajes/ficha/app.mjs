import { address, adjacentDays, dayPickerLayout, hotelCoversNight, isTodayMode, legacyRoute, mapsHref, resolveTrip, routeTrip, selectDay, showDayCities, todayPath } from './logic.mjs?v=20261229a';
import { clockText, madridDifference, sameOffset, sortSchedule } from './clock.mjs?v=20261221f';
import { claimedCasaToken, parentCasa, readTravelDoc } from '../access.mjs?v=20261221';
import { createViajesGoogle } from '../google-access.mjs?v=20261220e';
import { applyHeroTheme, mountShell } from './shell.mjs?v=20261225a';
import { compartir, compartirHoy, detallesDia, textoDia } from './compartir.mjs?v=20261225a';
import { airportMilestone, FLIGHTAWARE, flightCountdown, flightLine, FR24, needsConfirm } from './flight.mjs?v=20261221f';
import { fetchForecast, weatherResult } from './weather.mjs?v=20261221f';
import { mountNatas, natasStore } from './natas.mjs?v=20261229a';

mountShell();
const $ = selector => document.querySelector(selector);
const gate = $('#gate'), app = $('#app'), status = $('#status');
const signIn = $('#sign-in'), signOut = $('#sign-out'), retry = $('#retry');
const embedded = window.parent !== window;
const syncStandalone = () => { $('#google-standalone').href = location.href; };
syncStandalone();
const todayMode = () => isTodayMode(location.pathname, location.search);
let initialTodayScroll = todayMode();
let project, google, login, googleUser = null, selectedSession, selectedId, pending;
let firebaseApp, authService, stopNatas;
let googleBusy = true;
const syncSignInButton = () => { signIn.disabled = googleBusy || !google || !!pending; };
const parentAccess = () => parentCasa(window, location);
const parentOk = () => !!parentAccess();
const currentSession = () => parentAccess()?.email ?? googleUser;
const currentId = () => routeTrip(location.pathname, location.search);
const unavailable = 'Guía no disponible.';

async function openNatas(session, keys) {
  if (!keys) throw Object.assign(new Error('missing-config'), { code: 'missing-config' });
  const active = () => currentId() === 'lisboa' && session === currentSession();
  const noSession = () => Object.assign(new Error('Firebase Auth'), { code: 'unauthenticated' });
  if (!active()) throw noSession();
  if (typeof session === 'string') {
    // Casa ya tiene un SDK autenticado. No convierte el token REST en una sesión local.
    const bridge = () => active() && window.parent.__casaAuth?.boardFirestore?.();
    const sdk = bridge();
    if (!sdk) throw noSession();
    return natasStore(sdk.api, sdk.firestore, () => bridge()?.firestore === sdk.firestore, keys);
  }
  const authorized = () => active() && authService?.currentUser === session;
  if (!authorized()) throw noSession();
  const sdk = await import('https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js');
  if (!authorized()) throw noSession();
  return natasStore(sdk, sdk.getFirestore(firebaseApp), authorized, keys);
}

async function readTrip(session, id, signal) {
  const legacy = legacyRoute(location.pathname);
  const parent = parentAccess();
  const isParent = parent?.email === session;
  const authorized = isParent ? await parent.idToken() : !legacy && await claimedCasaToken(session);
  const token = authorized || (!isParent && await session.getIdToken());
  const isCurrent = () => !signal.aborted && session === currentSession() && id === currentId();
  if (!token || !isCurrent()) return null;
  return resolveTrip({ id, casa: !!authorized, legacyRoute: legacy, signal,
    read: doc => isCurrent() ? readTravelDoc({ doc, project, token, signal, request: fetch }) : null });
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
function showDayImage(card, image) {
  if (!image) return null;
  const { bytes, alt, width, height } = image;
  const photo = el('img', null, 'day-image');
  photo.alt = alt;
  photo.width = width;
  photo.height = height;
  photo.hidden = true;
  const fallback = el('p', `Imagen no disponible. ${alt}`);
  fallback.hidden = true;
  const media = el('div');
  media.append(photo, fallback);
  daySection(card, 'Imagen del día', 'imagen', media);

  let url;
  let active = true;
  function release() {
    if (url === undefined) return;
    photo.removeAttribute('src');
    URL.revokeObjectURL(url);
    url = undefined;
  }
  void (async () => {
    // La primera tarjeta se construye en un template. Espera a que se monte
    // en el documento activo antes de asignar el src y pedir la decodificación.
    await Promise.resolve();
    if (!active || !photo.isConnected) return;
    try {
      url = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
      photo.src = url;
      await photo.decode();
      if (!active) return;
      if (photo.naturalWidth !== width || photo.naturalHeight !== height) throw new Error('Dimensiones JPEG');
      photo.hidden = false;
    } catch {
      if (!active) return;
      release();
      photo.remove();
      fallback.hidden = false;
    }
  })();
  return () => { active = false; release(); };
}
function addressLine(value) {
  const clean = address(value);
  if (!clean) return null;
  const line = el('span', null, 'address');
  const link = el('a', 'Ver en Google Maps');
  link.href = mapsHref(clean);
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  const copy = el('button', 'Copiar', 'address-copy');
  copy.type = 'button';
  copy.setAttribute('aria-label', 'Copiar dirección');
  const status = el('span', null, 'address-status');
  status.setAttribute('aria-live', 'polite');
  const manual = el('textarea', null, 'address-manual');
  manual.setAttribute('aria-label', 'Dirección para copiar manualmente');
  manual.value = clean;
  manual.readOnly = true;
  manual.rows = 2;
  manual.hidden = true;
  let reset, busy = false;
  copy.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    clearTimeout(reset);
    copy.textContent = 'Copiar';
    status.textContent = '';
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
        copied = true;
      }
    } catch { /* prueba la selección local */ }
    busy = false;
    if (!line.isConnected) return;
    if (!copied) {
      manual.hidden = false;
      manual.focus({ preventScroll: true });
      manual.select();
      try { copied = document.execCommand('copy') === true; } catch { /* deja la dirección seleccionada */ }
    }
    if (!copied) {
      status.textContent = 'No se ha podido copiar. Copia la dirección seleccionada.';
      return;
    }
    if (document.activeElement === manual) copy.focus({ preventScroll: true });
    manual.hidden = true;
    copy.textContent = 'Copiada';
    status.textContent = 'Dirección copiada.';
    reset = setTimeout(() => {
      copy.textContent = 'Copiar';
      status.textContent = '';
    }, 2000);
  });
  line.append(el('span', clean, 'address-text'), link, copy, manual, status);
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
  const when = el('div', null, 'schedule-when');
  if (fecha) when.append(timeEl(fecha, dateLabel(fecha)));
  if (hora) {
    const hours = el('span', null, 'schedule-hours');
    hours.append(timeEl(hora));
    if (hasta) hours.append('–', timeEl(hasta));
    when.append(hours);
    if (zona) when.append(el('span', `(${zona})`, 'schedule-zone'));
  }
  const detail = el('div', tipo ? `${tipo} · ${nombre}` : actividad);
  const address = addressLine(direccion);
  if (address) detail.append(address);
  item.append(when, detail);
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
function daySections(card, day, hotels, reservas, tz, fecha) {
  if (day?.plan.length) {
    const ul = el('ul');
    ul.append(...day.plan.map(actividad => el('li', actividad)));
    daySection(card, 'Plan', 'plan', ul);
  }
  if (hotels.length) {
    const stays = el('div');
    for (const hotel of hotels) {
      const stay = el('div', null, 'night-hotel');
      const heading = el('p');
      heading.append(el('strong', hotel.nombre ?? 'Hotel'), ' ', el('span', 'Esta noche', 'night-badge'));
      stay.append(heading);
      const line = addressLine(hotel.direccion);
      if (line) stay.append(line);
      stays.append(stay);
    }
    daySection(card, 'Alojamiento', 'hotel', stays);
  }
  const entries = [...(day?.horarios ?? []), ...reservas];
  if (entries.length) {
    const ul = el('ul', null, 'schedule');
    ul.setAttribute('role', 'list');
    ul.append(...sortSchedule(fecha, entries, tz).map(entry => scheduleItem({ ...entry, fecha: null })));
    daySection(card, 'Horarios', 'horarios', ul);
  }

  for (const [field, title] of [['lugar', 'Qué hay en el lugar'], ['manana', 'Mañana']]) {
    const value = day?.[field];
    if (!value) continue;
    const content = el(Array.isArray(value) ? 'ul' : 'p');
    if (Array.isArray(value)) content.append(...value.map(placeItem));
    else content.textContent = value;
    daySection(card, title, field, content);
  }
}
function flightItem(flight, timers) {
  const item = el('li', null, 'flight-item');
  item.append(el('p', flightLine(flight, { confirmation: false })));
  if (needsConfirm(flight)) item.append(el('p', 'Confirmar en la app', 'confirm-flight'));
  const at = airportMilestone(flight);
  if (at) item.append(el('p', `Estar en el aeropuerto: ${at}`));
  if (flight.salida) {
    const countdown = el('p', null, 'flight-countdown');
    timers.push(now => updateText(countdown, flightCountdown(flight.salida, flight.llegada, now)));
    item.append(countdown);
  }
  const links = el('p', null, 'flight-links');
  for (const [name, url] of [['Flightradar24', FR24], ['FlightAware', FLIGHTAWARE]]) {
    const link = el('a', name);
    link.href = url(flight.codigo);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    links.append(link);
  }
  item.append(links);
  return item;
}
function updateText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
function liveClocks(view, data) {
  const local = view.querySelector('.clock-local'), destination = view.querySelector('.clock-destination');
  return now => {
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    updateText(local, `Aquí ${clockText(zone, now)}`);
    updateText(destination, sameOffset(zone, data.tz, now) ? '· Misma hora en destino' : `· Destino ${clockText(data.tz, now)}`);
  };
}
function infoCard(parent, title, name, before = null) {
  const card = el('section', null, 'card');
  card.dataset.card = name;
  card.id = name;
  card.append(el('h2', title));
  parent.insertBefore(card, before);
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
let refreshDay, stopWeather, stopDayImage;
window.addEventListener('popstate', () => {
  syncStandalone();
  if (selectedId !== currentId()) void syncSession();
  else refreshDay?.();
});
document.addEventListener('visibilitychange', () => refreshDay?.());
let lastMinute;
setInterval(() => {
  const now = new Date();
  const minute = Math.floor(+now / 60000);
  if (minute === lastMinute) return;
  lastMinute = minute;
  refreshDay?.(now);
}, 1000);

function dayPicker(view, data) {
  const picker = view.querySelector('.day-picker');
  picker.dataset.layout = dayPickerLayout(data.dias);
  const strip = picker.dataset.layout === 'strip';
  const cities = showDayCities(data.dias);
  const hotels = tripHotels(data);
  const card = view.querySelector('.today-card');
  const notice = view.querySelector('.day-notice');
  const title = view.querySelector('#today-title');
  const date = view.querySelector('.today-date');
  const weather = view.querySelector('.day-weather');
  const steps = view.querySelector('.day-steps');
  const [prev, next] = steps.querySelectorAll('button');
  const content = view.querySelector('.day-content');
  const auto = view.querySelector('.day-auto');
  const share = view.querySelector('.day-share');
  const feedback = view.querySelector('.share-status');
  const buttons = new Map();
  const clocks = liveClocks(view, data);
  let painted, current, adjacent = [], weatherText, weatherRequest, timers = [];
  stopWeather = () => weatherRequest?.abort();
  share.addEventListener('click', async () => {
    if (!current || selectedId !== currentId() || selectedSession !== currentSession()) return;
    const stamp = painted;
    feedback.textContent = '';
    const result = await compartir(textoDia(data, current, weatherText));
    if (stamp !== painted) return;
    if (result === 'clipboard') feedback.textContent = 'Resumen copiado.';
    if (result === 'noop') feedback.textContent = 'No se ha podido compartir ni copiar.';
  });
  function navigate(fecha) {
    if (selectedId !== currentId()) { void syncSession(); return; }
    const url = new URL(location.href);
    if (todayMode()) {
      initialTodayScroll = false;
      if (legacyRoute(url.pathname)) url.pathname = '/viajes/lisboa/';
      url.searchParams.delete('dia');
    }
    if (fecha) url.searchParams.set('fecha', fecha);
    else url.searchParams.delete('fecha');
    if (url.href !== location.href) history.pushState(null, '', url.href);
    syncStandalone();
    refreshDay();
  }
  for (const [index, control] of [prev, next].entries()) {
    control.addEventListener('click', () => {
      if (adjacent[index]) navigate(adjacent[index]);
    });
  }
  for (const day of data.dias) {
    const button = el('button', null, 'day-choice');
    button.type = 'button';
    button.setAttribute('aria-controls', 'day-card');
    const label = `${weekdayFormat.format(dateOf(day.fecha))} ${dateLabel(day.fecha)}`;
    const city = cities ? day.ciudad : null;
    if (strip) button.setAttribute('aria-label', [label, day.tipo, city].filter(Boolean).join(' · '));
    button.append(timeEl(day.fecha, strip ? dateLabel(day.fecha) : label), el('span', day.tipo));
    if (city) button.append(el('span', city, 'day-city'));
    button.addEventListener('click', () => navigate(day.fecha));
    picker.append(button);
    buttons.set(day.fecha, button);
  }
  view.querySelector('.days').hidden = !buttons.size;
  auto.addEventListener('click', () => navigate(null));
  refreshDay = (now = new Date()) => {
    clocks(now);
    const { dia, hoy, dentro, manual } = selectDay(data, location.search, now, location.pathname);
    const fecha = dia?.fecha ?? hoy;
    const key = `${fecha}/${hoy}/${manual}`;
    if (key === painted) { timers.forEach(tick => tick(now)); return; }
    weatherRequest?.abort();
    painted = key;
    const changedDay = current?.fecha !== dia?.fecha;
    current = dia;
    adjacent = adjacentDays(data.dias, dia?.fecha);
    steps.hidden = !dia;
    prev.disabled = !adjacent[0];
    next.disabled = !adjacent[1];
    weatherText = dia?.tiempo ?? null;
    feedback.textContent = '';
    share.hidden = !dia;
    timers = [];
    const isToday = dentro && fecha === hoy;
    for (const [key, button] of buttons) button.setAttribute('aria-pressed', String(key === dia?.fecha));
    if (strip && changedDay && dia) {
      const active = buttons.get(dia.fecha);
      requestAnimationFrame(() => {
        if (!active.isConnected || active.getAttribute('aria-pressed') !== 'true') return;
        const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
        active.scrollIntoView({ block: 'nearest', inline: 'center', behavior, container: 'nearest' });
      });
    }
    auto.setAttribute('aria-pressed', String(!manual));
    notice.hidden = dentro || manual;
    card.hidden = !dia && !dentro;
    title.textContent = isToday ? 'Hoy' : 'Plan del día';
    date.replaceChildren(timeEl(fecha, dateLabel(fecha)));
    if (dia) date.append(` · ${dia.tipo}`);
    stopDayImage?.();
    content.replaceChildren();
    const { vuelos, reservas } = detallesDia(data, fecha);
    if (vuelos.length) {
      const ul = el('ul');
      ul.append(...vuelos.map(flight => flightItem(flight, timers)));
      daySection(content, 'Vuelos', 'vuelos', ul);
      timers.forEach(tick => tick(now));
    }
    weather.hidden = !dia;
    updateText(weather, dia ? weatherText ?? 'Previsión no disponible' : '');
    daySections(content, dia, hotels.filter(hotel => hotelCoversNight(hotel, fecha)), reservas, data.tz, fecha);
    stopDayImage = showDayImage(content, dia?.imagen);
    if (!content.childElementCount) content.append(el('p', 'No hay detalles para este día.'));
    const coords = dia?.coords ?? data.coords;
    if (dia && coords && fecha >= hoy) {
      weatherRequest = new AbortController();
      const { signal } = weatherRequest;
      void fetchForecast(coords, data.tz, { signal }).then(payload => {
        if (signal.aborted) return;
        const result = weatherResult({ coords, payload, saved: dia.tiempo, fecha, hoy });
        weatherText = result.text;
        updateText(weather, result.text == null ? 'Previsión no disponible' :
          result.live && coords.nombre ? `${coords.nombre} · ${result.text}` : result.text);
      });
    }
  };
  refreshDay();
}

const tripHotels = data => data.hoteles ?? (data.hotel ? [data.hotel] : []);

function bindTodayLink(view, title, session, id) {
  const button = view.querySelector('.today-link-share');
  const feedback = view.querySelector('.today-link-status');
  const url = new URL(todayPath(id), location.origin).href;
  const active = () => button.isConnected && session === currentSession() && id === currentId();
  let busy = false;
  button.addEventListener('click', async () => {
    if (busy || !active()) return;
    busy = true;
    feedback.textContent = '';
    const result = await compartirHoy(title, url, window, active);
    busy = false;
    if (!active()) return;
    if (result === 'clipboard') feedback.textContent = 'Enlace copiado.';
    if (result === 'noop') feedback.textContent = 'No se ha podido compartir ni copiar el enlace.';
  });
}

function scrollToInitialDay() {
  if (!initialTodayScroll) return;
  const card = $('#day-card');
  requestAnimationFrame(() => {
    if (!initialTodayScroll || !todayMode() || !card?.isConnected || app.hidden) return;
    initialTodayScroll = false;
    if (card.hidden) return;
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    card.scrollIntoView({ block: 'start', behavior });
  });
}

function render(data, session) {
  const view = $('#trip-view').content.cloneNode(true);
  view.querySelector('.hero h1').textContent = data.titulo;
  bindTodayLink(view, data.titulo, session, selectedId);
  for (const [selector, value] of [['.destination', data.destino], ['.subtitle', data.subtitulo], ['.group', data.grupo]]) {
    const node = view.querySelector(selector);
    if (value) { node.textContent = value; node.hidden = false; }
  }
  applyHeroTheme(view.querySelector('.hero'), data.tema);
  view.querySelector('.time-note').textContent = `Hora del viaje (${data.tz}), salvo indicación.`;
  const chips = view.querySelector('.chips');
  const [from, to] = [dateOf(data.inicio), dateOf(data.fin)];
  const dates = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  chips.append(el('li', dates.formatRange(from, to)));
  if (data.personas) chips.append(el('li', `${data.personas} ${data.personas === 1 ? 'persona' : 'personas'}`));
  chips.append(...data.chips.map(value => el('li', value)));
  dayPicker(view, data);

  const cards = view.querySelector('.cards');
  const undatedFlights = data.vuelos.filter(flight => !flight.fecha);
  if (undatedFlights.length) {
    const card = infoCard(cards, 'Vuelos', 'vuelos'), ul = el('ul');
    card.append(el('p', 'Horas locales de cada aeropuerto.'), ul);
    ul.append(...undatedFlights.map(flight => el('li', flightLine(flight))));
  }
  const hotels = tripHotels(data);
  if (hotels.length) {
    const card = infoCard(cards, hotels.length === 1 ? 'Hotel' : 'Hoteles', 'hotel');
    for (const { nombre, direccion, noches, fecha, fecha_entrada, fecha_salida, hora_entrada, hora_salida } of hotels) {
      facts(card, [['Nombre', nombre], ['Dirección', addressLine(direccion)], ['Noches', noches?.toString() ?? null],
        ['Fecha', fecha_entrada || fecha_salida ? null : dateAndTime(fecha, null)],
        ['Entrada', dateAndTime(fecha_entrada, hora_entrada)], ['Salida', dateAndTime(fecha_salida, hora_salida)]]);
    }
  }
  if (data.parking) {
    const { ubicacion, direccion, entrega, recogida, fecha_entrega, fecha_recogida } = data.parking;
    const card = infoCard(cards, data.legacy ? 'Parking · T4' : 'Parking', 'parking');
    facts(card, [['Ubicación', ubicacion], ['Dirección', addressLine(direccion)],
      ['Entrega', dateAndTime(fecha_entrega, entrega)], ['Recogida', dateAndTime(fecha_recogida, recogida)]]);
    if (entrega || recogida) card.append(el('p', data.legacy ? 'Horas locales de la T4.' : 'Horas locales del parking.'));
    if (data.legacy) card.append(el('p', 'Acuérdate de llevar el QR.'));
  }
  const otherReservations = data.reservas.filter(item => !data.dias.some(day => day.fecha === item.fecha));
  if (otherReservations.length) {
    const ul = el('ul', null, 'schedule');
    ul.setAttribute('role', 'list');
    ul.append(...otherReservations.map(scheduleItem));
    infoCard(cards, 'Reservas', 'reservas').append(ul);
  }
  if (data.extras.utiles) {
    const { diferencia, amanecer, atardecer, entradas } = data.extras.utiles;
    const card = infoCard(cards, 'Útiles', 'util'), ul = el('ul');
    if (diferencia) {
      const offset = madridDifference(data.inicio, data.tz);
      const hours = Math.floor(Math.abs(offset) / 60), minutes = Math.abs(offset) % 60;
      const label = [hours ? `${hours} h` : '', minutes ? `${minutes} min` : ''].filter(Boolean).join(' ');
      ul.append(el('li', offset === 0 ? 'El destino y Madrid tienen la misma hora.' :
        `En destino: ${label} ${offset > 0 ? 'menos' : 'más'} que en Madrid al inicio del viaje.`));
    }
    if (amanecer || atardecer) {
      const sun = el('li');
      if (amanecer) sun.append('Amanecer: ', timeEl(amanecer));
      if (atardecer) sun.append(amanecer ? ' · Puesta de sol: ' : 'Puesta de sol: ', timeEl(atardecer));
      sun.append(' (hora del viaje)');
      ul.append(sun);
    }
    if (entradas) ul.append(el('li', 'Lleva las entradas en la app.'));
    card.append(ul);
  }
  const natas = data.extras.natas === true
    ? infoCard(view.querySelector('.trip-content'), 'Contador de natas', 'natas', view.querySelector('.guide-sections'))
    : null;
  const sections = view.querySelector('.guide-sections');
  for (const target of view.querySelectorAll('.days:not([hidden]), [data-card]')) {
    const link = el('a', target.querySelector('h2').textContent);
    link.href = `#${target.id}`;
    sections.append(link);
  }
  sections.hidden = !sections.childElementCount;
  app.replaceChildren(view);
  if (natas) stopNatas = mountNatas(natas, () => openNatas(session, data.natasKeys), data.natasLabels);
}

function showGate(message) {
  refreshDay = null;
  stopDayImage?.();
  stopDayImage = null;
  stopWeather?.();
  stopWeather = null;
  stopNatas?.();
  stopNatas = null;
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
  const id = currentId();
  if (!force && session === selectedSession && id === selectedId) return;
  selectedSession = session;
  selectedId = id;
  pending?.abort();
  pending = null;
  if (!session) {
    showGate(google ? 'Sin sesión' : 'Acceso · Google no disponible');
    return;
  }
  if (!id) { showGate(unavailable); return; }
  login?.reset();
  const request = new AbortController();
  pending = request;
  showGate('Cargando la ficha…');
  try {
    const data = await readTrip(session, id, request.signal);
    if (request.signal.aborted || session !== currentSession() || id !== currentId()) return;
    pending = null;
    if (!data) { showGate(unavailable); return; }
    render(data, session);
    app.hidden = false;
    gate.hidden = true;
    signOut.hidden = parentOk();
    scrollToInitialDay();
  } catch {
    if (request.signal.aborted || session !== currentSession() || id !== currentId()) return;
    pending = null;
    showGate(unavailable);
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
    firebaseApp = initializeApp(config);
    const service = authService = auth.getAuth(firebaseApp);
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
window.addEventListener('pagehide', () => stopDayImage?.());
window.addEventListener('pageshow', event => {
  if (event.persisted && (currentSession() || selectedSession)) void syncSession(true);
});
void setup();
