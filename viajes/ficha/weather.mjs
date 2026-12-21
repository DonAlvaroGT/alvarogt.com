// Tiempo dinámico de Open-Meteo para las fichas, sin depender del DOM.

const NAMES = {
  0: 'despejado', 1: 'casi despejado', 2: 'parcialmente nuboso', 3: 'nuboso',
  45: 'niebla', 48: 'niebla', 51: 'llovizna', 53: 'llovizna', 55: 'llovizna', 56: 'llovizna helada', 57: 'llovizna helada',
  61: 'lluvia', 63: 'lluvia', 65: 'lluvia', 66: 'lluvia helada', 67: 'lluvia helada', 71: 'nieve', 73: 'nieve', 75: 'nieve', 77: 'nieve',
  80: 'chubascos', 81: 'chubascos', 82: 'chubascos', 85: 'chubascos de nieve', 86: 'chubascos de nieve',
  95: 'tormenta', 96: 'tormenta', 99: 'tormenta'
};

const weatherName = code => Number.isInteger(code) ? NAMES[code] ?? null : null;

// Mismo criterio que viajes/index.html: temperatura actual + código,
// y diario (weather_code, máxima/mínima y probabilidad de lluvia).
export function forecastUrl(lat, lon, tz) {
  return 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}`
    + '&current=temperature_2m,weather_code'
    + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
    + `&timezone=${encodeURIComponent(tz || 'auto')}`;
}

const round = value => (typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : null);

// Línea legible para la fecha elegida. Devuelve null fuera de la ventana diaria.
export function forecastText(payload, { fecha, hoy }) {
  if (!payload || !Array.isArray(payload?.daily?.time)) return null;
  const index = payload.daily.time.indexOf(fecha);
  if (index < 0) return null;
  const max = round(payload.daily.temperature_2m_max?.[index]);
  const min = round(payload.daily.temperature_2m_min?.[index]);
  const rain = round(payload.daily.precipitation_probability_max?.[index]);
  const name = weatherName(payload.daily.weather_code?.[index]);
  const currentTime = payload.current?.time;
  const current = fecha === hoy && typeof currentTime === 'string' && currentTime.slice(0, 10) === hoy ? round(payload.current.temperature_2m) : null;
  const bits = [];
  if (current != null) bits.push(`Ahora ${current} °C`);
  if (name) bits.push(name);
  if (max != null && min != null) bits.push(`máx ${max} °C · mín ${min} °C`);
  else if (max != null) bits.push(`máx ${max} °C`);
  else if (min != null) bits.push(`mín ${min} °C`);
  if (rain != null && rain >= 0 && rain <= 100) bits.push(`lluvia ${rain}%`);
  return bits.length ? bits.join(' · ') : null;
}

// Fallback seguro sin romper la carga: si hay coords y datos en ventana, tiempo
// en vivo; si no, el texto guardado del día o un aviso discreto.
export function weatherResult({ coords, payload, saved, fecha, hoy }) {
  if (coords && payload) {
    const live = forecastText(payload, { fecha, hoy });
    if (live) return { text: live, live: true };
  }
  return { text: saved ?? null, live: false };
}

export async function fetchForecast({ lat, lon }, tz, { request = globalThis.fetch, signal } = {}) {
  try {
    const timeout = AbortSignal.timeout(6000);
    const response = await request(forecastUrl(lat, lon, tz), { credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}
