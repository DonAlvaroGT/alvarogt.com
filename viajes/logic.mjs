export function covers(start, end, day) {
  return day >= start && day <= end;
}

export function daysBetween(from, to) {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

export function countdown(viaje, today) {
  if (!viaje || !viaje.inicio || !viaje.fin) return { cls: 'done', text: '' };
  if (today < viaje.inicio) {
    const n = daysBetween(today, viaje.inicio);
    return { cls: 'count', text: n === 1 ? 'Mañana' : `${n} días` };
  }
  if (today <= viaje.fin) return { cls: 'live', text: 'En curso' };
  return { cls: 'done', text: 'Terminado' };
}

export function esPrivado(v) {
  return !!(v && (v.privado === true || v.visible === 'casa' || v.visible === 'privado'));
}

export function mergeQuien(a, b) {
  const qa = (a && typeof a === 'object') ? a : {};
  const qb = (b && typeof b === 'object') ? b : {};
  const order = [];
  for (const n of [...(Array.isArray(qa.order) ? qa.order : []), ...(Array.isArray(qb.order) ? qb.order : [])]) {
    if (n && !order.includes(n)) order.push(n);
  }
  return {
    order,
    color: Object.assign({}, qa.color || {}, qb.color || {}),
    dot: Object.assign({}, qa.dot || {}, qb.dot || {}),
  };
}

export function mergeViajes(pub, casa) {
  const pubTrips = ((pub && pub.viajes) || []).filter((v) => v && v.id);
  if (!casa || casa.schema_version !== 1 || !Array.isArray(casa.viajes)) {
    return Object.assign({}, pub, { viajes: pubTrips.filter((v) => !esPrivado(v)) });
  }
  const sharedIds = new Set(pubTrips.map(v => v.id));
  const seen = new Set();
  const viajes = [];
  for (const v of pubTrips.filter((v) => !esPrivado(v)).concat(casa.viajes.filter(esPrivado))) {
    if (!v || !v.id || seen.has(v.id) || (esPrivado(v) && sharedIds.has(v.id))) continue;
    seen.add(v.id);
    viajes.push(v);
  }
  return Object.assign({}, pub, {
    viajes,
    quien: mergeQuien(pub.quien, casa.quien),
  });
}

export function parseViajes(payload) {
  if (!payload || payload.schema_version !== 1 || !Array.isArray(payload.viajes)) {
    throw new Error('schema');
  }
  return payload;
}

export function viajesFiltrados(viajes, quienFiltro) {
  const all = viajes || [];
  if (!quienFiltro) return all;
  return all.filter((v) => v.quien === quienFiltro);
}

export function tripChrono(a, b) {
  const ia = String((a && a.inicio) || '');
  const ib = String((b && b.inicio) || '');
  if (ia !== ib) return ia.localeCompare(ib);
  return String((a && a.fin) || '').localeCompare(String((b && b.fin) || ''));
}

export function tripsCovering(viajes, key) {
  return (viajes || []).filter((v) => covers(v.inicio, v.fin, key));
}
