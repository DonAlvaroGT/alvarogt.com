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
  if (api.navigator && typeof api.navigator.share === 'function') {
    try { await api.navigator.share({ text: body }); return 'share'; }
    catch (error) { if (error?.name === 'AbortError') return 'cancel'; }
  }
  if (api.navigator?.clipboard && typeof api.navigator.clipboard.writeText === 'function') {
    try { await api.navigator.clipboard.writeText(body); return 'clipboard'; } catch { /* sin portapapeles */ }
  }
  return 'noop';
}
