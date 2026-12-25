// Resumen compartible de la ficha. Puro y compartido: el botón del navegador
// (navigator.share con fallback a portapapeles) y la CLI del día usan el mismo
// formateador. Solo consume datos ya proyectados y filtrados por logic.mjs.
import { flightLine } from './flight.mjs?v=20261221f';

export const detallesDia = (data, fecha) => ({
  vuelos: data.vuelos.filter(flight => flight.fecha === fecha),
  reservas: data.reservas.filter(item => item.fecha === fecha)
});

export function textoDia(data, dia, tiempo = dia.tiempo) {
  const { vuelos, reservas } = detallesDia(data, dia.fecha);
  const lines = [];
  lines.push(`${dia.tipo} · ${dia.fecha}`);
  const destino = data.destino || data.titulo;
  if (destino) lines.push(destino);
  if (tiempo) lines.push(`Tiempo: ${tiempo}`);
  if (vuelos.length) {
    lines.push('Vuelos');
    for (const flight of vuelos) lines.push(`- ${flightLine(flight)}`);
  }
  if (dia?.plan?.length) {
    lines.push('Plan');
    for (const p of dia.plan) lines.push(`- ${p}`);
  }
  if (dia?.horarios?.length) {
    lines.push('Horarios');
    for (const h of dia.horarios) lines.push(`- ${h.hora}${h.zona ? ` (${h.zona})` : ''} ${h.actividad}`);
  }
  if (reservas.length) {
    lines.push('Reservas');
    for (const r of reservas) lines.push(`- ${r.tipo} · ${r.nombre}${r.hora ? ` · ${r.hora}${r.hasta ? `–${r.hasta}` : ''}` : ''}`);
  }
  if (dia?.manana) lines.push(`Mañana: ${dia.manana}`);
  return lines.join('\n');
}

// Si la persona cancela no copiamos el texto privado sin avisar.
export async function compartir(text, api = globalThis) {
  const body = String(text || '');
  return shareOrCopy({ text: body }, body, api);
}

// title es el título ya proyectado de la ficha, nunca el grupo ni el resumen.
export function compartirHoy(title, url, api = globalThis, active = () => true) {
  return shareOrCopy({ title, url }, url, api, active);
}

async function shareOrCopy(payload, copy, api, active = () => true) {
  if (api.navigator && typeof api.navigator.share === 'function') {
    try { await api.navigator.share(payload); return 'share'; }
    catch (error) { if (error?.name === 'AbortError') return 'cancel'; }
  }
  if (!active()) return 'noop';
  if (api.navigator?.clipboard && typeof api.navigator.clipboard.writeText === 'function') {
    try { await api.navigator.clipboard.writeText(copy); return 'clipboard'; } catch { /* sin portapapeles */ }
  }
  return 'noop';
}
