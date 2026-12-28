// Claves de almacenamiento existentes, nunca etiquetas de interfaz.
const people = new Set(['gusito', 'nacho', 'alvaro', 'molletito']);
const labelLimit = 32;
const limit = 500;
const values = fn => Object.fromEntries([...people.keys()].map(key => [key, fn(key)]));
const fail = code => Object.assign(new Error(code), { code });

export function natasLabels(raw) {
  const labels = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return Object.fromEntries([...people].map((key, index) => {
    const value = Object.hasOwn(labels, key) ? labels[key] : null;
    const clean = typeof value === 'string' && value.length <= labelLimit && !/[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(value)
      ? value.normalize('NFKC').trim() : '';
    const valid = clean.length <= labelLimit && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} '’\-]*$/u.test(clean);
    return [key, valid ? clean : `Participante ${index + 1}`];
  }));
}

function countsFrom(snapshot) {
  if (!snapshot.exists()) return values(() => 0);
  const data = snapshot.data();
  const counts = values(key => data?.[key]);
  if (!Object.values(counts).every(n => Number.isInteger(n) && n >= 0 && n <= limit)) throw fail('invalid-counts');
  return counts;
}

export function natasStore(api, db, isAuthorized) {
  const ref = api.doc(db, 'viajes_contadores', 'lisboa_natas');
  const checkSession = () => { if (!isAuthorized()) throw fail('unauthenticated'); };
  return {
    watch({ ready, offline, error }) {
      checkSession();
      return api.onSnapshot(ref, { includeMetadataChanges: true }, snapshot => {
        if (!isAuthorized() || snapshot.metadata.hasPendingWrites) return;
        if (snapshot.metadata.fromCache) { offline(); return; }
        try { ready(countsFrom(snapshot)); } catch (cause) { error(cause); }
      }, error);
    },
    change(key, delta) {
      if (!(people.has(key) && (delta === 1 || delta === -1)) && !(key === 'all' && delta === 1)) throw fail('invalid-action');
      checkSession();
      return api.runTransaction(db, async tx => {
        checkSession();
        const snapshot = await tx.get(ref);
        const counts = countsFrom(snapshot);
        checkSession();
        const steps = values(person => key === 'all' || person === key ? delta : 0);
        if ([...people.keys()].some(person => counts[person] + steps[person] < 0 ||
          counts[person] + steps[person] > limit)) throw fail('count-limit');
        if (!snapshot.exists()) {
          tx.set(ref, { ...steps, updatedAt: api.serverTimestamp() });
        } else {
          // Avoid stale absolute values being rejected by Rules before the SDK can retry a conflict.
          tx.set(ref, { ...values(person => api.increment(steps[person])), updatedAt: api.serverTimestamp() }, { merge: true });
        }
      });
    }
  };
}

export function natasMessage(error) {
  switch (error?.code) {
    case 'permission-denied': return 'Sin permiso para el contador. Puede que la regla aún no esté publicada.';
    case 'unauthenticated': return 'Sin sesión de Firebase para el contador.';
    case 'unavailable':
    case 'deadline-exceeded': return 'Sin conexión con el contador.';
    case 'count-limit': return 'Cada contador debe quedar entre 0 y 500.';
    case 'invalid-counts': return 'El contador tiene datos no válidos.';
    default: return 'No se ha podido conectar o guardar. Vuelve a intentarlo.';
  }
}

export function mountNatas(card, openStore, labels) {
  const el = (tag, text, className) => {
    const node = card.ownerDocument.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (text, className, action, label) => {
    const node = el('button', text, className);
    node.type = 'button';
    if (label) node.setAttribute('aria-label', label);
    node.addEventListener('click', action);
    return node;
  };
  const view = card.ownerDocument.defaultView;
  const connection = view.navigator;
  const status = el('p', '', 'natas-status');
  status.setAttribute('role', 'status');
  const total = el('p', '', 'natas-total');
  const standalone = el('a', 'Abrir Lisboa fuera de Casa');
  standalone.href = '/viajes/ficha/?viaje=lisboa';
  standalone.target = '_top';
  const retry = button('Reintentar', 'natas-retry', () => void connect());
  const rows = el('ul', '', 'natas-rows');
  const controls = [];
  let stop, store, counts, busy = false, disposed = false, generation = 0;
  let connected = false, error, loading = true;
  for (const key of people) {
    const name = labels[key];
    const row = el('li');
    const num = el('span', '—', 'natas-number');
    const minus = button('−1', 'natas-step', () => void change(key, -1), `Quitar una nata a ${name}`);
    const plus = button('+1', 'natas-step', () => void change(key, 1), `Sumar una nata a ${name}`);
    row.append(el('span', name, 'natas-label'), minus, num, plus);
    rows.append(row);
    controls.push({ key, num, minus, plus });
  }
  const all = button('¡Natas para todos!', 'natas-all', () => void change('all', 1));
  card.append(rows, all, total, status, retry, standalone);

  function paint() {
    const offline = connection.onLine === false;
    const disabled = busy || !connected || offline || !counts;
    for (const { key, num, minus, plus } of controls) {
      num.textContent = counts?.[key] ?? '—';
      minus.disabled = disabled || counts[key] === 0;
      plus.disabled = disabled || counts[key] === limit;
    }
    all.disabled = disabled || Object.values(counts).some(n => n === limit);
    total.textContent = counts ? `Total: ${Object.values(counts).reduce((a, n) => a + n, 0)}` : '';
    status.textContent = busy ? 'Guardando…' : offline ? 'Sin conexión con el contador.' : error ? natasMessage(error) :
      loading ? 'Cargando contador…' : connected ? '' : 'Sin conexión con el contador.';
    retry.hidden = busy || (connected && !error) || (loading && !offline);
    retry.disabled = offline;
    standalone.hidden = error?.code !== 'unauthenticated' || view.parent === view;
  }
  const repaint = () => paint();
  view.addEventListener('online', repaint);
  view.addEventListener('offline', repaint);

  async function connect() {
    const attempt = ++generation;
    const current = () => !disposed && generation === attempt;
    const failed = cause => {
      if (!current()) return;
      [counts, connected, loading, error] = [undefined, false, false, cause];
      paint();
    };
    stop?.();
    [store, counts, connected, loading, error] = [undefined, undefined, false, true, undefined];
    paint();
    try {
      const client = await openStore();
      if (!current()) return;
      store = client;
      stop = store.watch({ ready(next) {
        if (!current()) return;
        [counts, connected, loading, error] = [next, true, false, undefined];
        paint();
      }, offline() {
        if (!current()) return;
        [connected, loading] = [false, false];
        paint();
      }, error: failed });
    } catch (cause) { failed(cause); }
  }

  async function change(key, delta) {
    if (disposed || !connected || busy || connection.onLine === false) return;
    busy = true;
    error = undefined;
    paint();
    try { await store.change(key, delta); }
    catch (cause) {
      error = cause;
      if (['permission-denied', 'unauthenticated', 'invalid-counts'].includes(cause?.code)) {
        connected = false;
        counts = undefined;
      }
    } finally {
      busy = false;
      if (!disposed) paint();
    }
  }

  void connect();
  return () => {
    disposed = true;
    stop?.();
    view.removeEventListener('online', repaint);
    view.removeEventListener('offline', repaint);
  };
}
