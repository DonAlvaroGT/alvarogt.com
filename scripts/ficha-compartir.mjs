import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { textoDia } from '../viajes/ficha/compartir.mjs';
import { selectDay, selectTrip } from '../viajes/ficha/logic.mjs';
import { fetchForecast, weatherResult } from '../viajes/ficha/weather.mjs';

const usage = 'Uso: node scripts/ficha-compartir.mjs --file <json> --viaje <id> [--fecha AAAA-MM-DD] [--casa] [--prevision]';
function options() {
  const { values } = parseArgs({ options: {
    file: { type: 'string' }, viaje: { type: 'string' }, fecha: { type: 'string' },
    casa: { type: 'boolean' }, prevision: { type: 'boolean' }
  } });
  if (!values.file || !values.viaje) throw new Error(usage);
  return values;
}

async function run() {
  let args;
  try { args = options(); } catch { throw new Error(usage); }
  let body;
  try { body = JSON.parse(await readFile(args.file, 'utf8')); }
  catch { throw new Error('No se pudo leer el JSON local.'); }
  const trip = selectTrip(body, args.viaje, !!args.casa);
  if (!trip) throw new Error('Ficha no disponible para ese viaje y ámbito.');
  const { dia, hoy, manual } = selectDay(trip, args.fecha === undefined ? '' : new URLSearchParams({ fecha: args.fecha }));
  if (!dia || (args.fecha !== undefined && !manual)) throw new Error('No hay ficha para ese día.');
  const coords = dia.coords ?? trip.coords;
  const payload = args.prevision && coords && dia.fecha >= hoy ? await fetchForecast(coords, trip.tz) : null;
  const { text } = weatherResult({ coords, payload, saved: dia.tiempo, fecha: dia.fecha, hoy });
  process.stdout.write(`${textoDia(trip, dia, text)}\n`);
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
