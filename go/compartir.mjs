const TRABAJO = /trabajo/i;
const COLE = /colegio/i;
const EURO = /(?:€\s*\d|\d+[.,]?\d*\s*€)/;
const LOC = /\b(?:localizador|pnr|locator)\b/i;

export function extraPermitido(event) {
  if (!event || typeof event !== 'object') return false;
  const blob = `${event.title || ''} ${event.location || ''}`;
  if (TRABAJO.test(blob) || COLE.test(blob) || EURO.test(blob) || LOC.test(blob)) return false;
  return !!(event.title && String(event.title).trim());
}

function lineaTiempo(day) {
  if (day == null) return '';
  if (day.min == null && day.max == null) return 'Previsión no disponible';
  const rain = day.rain_probability == null ? '' : ` · lluvia ${day.rain_probability}%`;
  return `${day.min}–${day.max} °C${rain}`;
}

export function textoHoy({
  dateLine,
  day,
  festivo,
  ropa,
  platos,
  events,
  viaje,
} = {}) {
  const lines = [];
  if (dateLine) lines.push(String(dateLine));
  const w = lineaTiempo(day);
  if (w) lines.push(w);
  if (festivo) lines.push('Festivo');
  if (ropa) lines.push(`Ropa: ${ropa}`);
  if (Array.isArray(platos) && platos.length) {
    lines.push('Comedor');
    for (const p of platos) lines.push(`- ${p}`);
  } else {
    lines.push('Comedor: sin menú');
  }
  const extras = (events || []).filter(extraPermitido);
  if (extras.length) {
    lines.push('Extraescolares');
    for (const e of extras) {
      const clock = e.time ? `${e.time} ` : '';
      const loc = e.location ? ` · ${e.location}` : '';
      lines.push(`- ${clock}${e.title}${loc}`);
    }
  } else {
    lines.push('Sin extraescolares');
  }
  if (viaje) lines.push(String(viaje));
  return lines.join('\n');
}

export async function compartirOImprimir(text, api = globalThis) {
  const body = String(text || '');
  if (api.navigator && typeof api.navigator.share === 'function') {
    try {
      await api.navigator.share({ text: body });
      return 'share';
    } catch {
      /* cancelado o no soportado: imprimir */
    }
  }
  if (typeof api.print === 'function') {
    api.print();
    return 'print';
  }
  return 'noop';
}
