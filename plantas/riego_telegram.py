#!/usr/bin/env python3
"""Entrada opcional del cron y manejador nativo del mismo bot Hermes."""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import sqlite3
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from contextlib import closing
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from html import escape
from pathlib import Path
from types import ModuleType

PREFIX = "p_riego:"
ID = r"[A-Za-z0-9_-]+"
PATTERN = re.compile(rf"\A{PREFIX}({ID})\Z")
MAX_AGE = 7 * 86400
BASE = "https://firestore.googleapis.com/v1/projects/tablongo/databases/(default)/documents/plantas_casa"
SA = Path.home() / ".hermes/gabinete/secrets/tablongo-firebase-adminsdk.json"
SCOPES = ("https://www.googleapis.com/auth/datastore", "https://www.googleapis.com/auth/cloud-platform")
URL_PLANTAS = "https://alvarogt.com/plantas/"
LOG = logging.getLogger(__name__)


def home():
    return Path(os.environ.get("HERMES_HOME") or Path.home() / ".hermes")


@dataclass(frozen=True)
class Config:
    chat: int
    users: frozenset[int]
    token: str = field(repr=False)
    state: Path
    cron_name: str
    cron_id: str
    wrap: bool
    notify: bool

    @property
    def bot(self):
        return int(self.token.split(":", 1)[0])


def config(root):
    folder = root / "riego-telegram"
    path = folder / "config.json"
    if not path.exists():
        return None
    for entry in (folder, path):
        st = entry.stat()
        if entry.is_symlink() or st.st_uid != os.getuid() or st.st_mode & 0o077:
            raise ValueError("La configuración de riego debe ser privada")
    raw = json.loads(path.read_text(encoding="utf-8"))
    if raw.get("enabled") is not True:
        return None
    token = raw["bot_token"]
    chat, users = raw["chat_id"], raw["user_ids"]
    name, job = raw["cron_name"], raw["cron_id"]
    wrap, notify = raw["wrap_response"], raw["notify"]
    if (type(chat) is not int or chat >= 0 or not isinstance(users, list) or not users
            or any(type(u) is not int or u <= 0 for u in users)
            or not isinstance(token, str) or not re.fullmatch(r"[1-9][0-9]*:[A-Za-z0-9_-]+", token)
            or not isinstance(name, str) or not name or len(name.splitlines()) != 1
            or not isinstance(job, str) or not re.fullmatch(ID, job)
            or type(wrap) is not bool or type(notify) is not bool):
        raise ValueError("Configuración de riego no válida")
    return Config(chat, frozenset(users), token, folder / "avisos.sqlite3", name, job, wrap, notify)


def button_data(plant):
    value = PREFIX + plant
    if not PATTERN.fullmatch(value) or len(value.encode("utf-8")) > 64:
        raise ValueError("ID de planta no válido para botón")
    return value


def archived(fields):
    value = fields.get("archivada", {"booleanValue": False})
    return not isinstance(value, dict) or value.get("booleanValue") is not False


@dataclass(frozen=True)
class Reminder:
    plant: str | None
    name: str
    phrase: str
    archived: bool


def document_id(resource):
    if not isinstance(resource, str):
        return None
    parent, _, plant = resource.rpartition("/")
    if parent == BASE.split("/v1/", 1)[1]:
        return plant
    return None


def prepared_notice(original, today, *, prueba=False):
    """Recorrido preparado de main; cada frase nace junto a su documento."""
    summer = original.usa_verano(today, original.max_madrid_hoy(today))
    reminders, upcoming = [], []
    for doc in original.load_plantas():
        name = str(original.field(doc, "nombre") or "").strip() or "planta"
        last = original.parse_ts(original.field(doc, "ultimo_riego"))
        interval = original.field(doc, "riego_verano_dias" if summer else "riego_invierno_dias")
        try:
            interval = int(interval)
        except (TypeError, ValueError):
            interval = 0
        if not last or interval < 1:
            upcoming.append(f"{name}: sin fecha de riego")
            continue
        last_day = last.astimezone(original.TZ).date()
        next_day = original.add_days(last_day, interval)
        left = (next_day - today).days
        upcoming.append(f"{name}: último {last_day.isoformat()}, próximo {next_day.isoformat()}")
        if left in original.VENTANA:
            reminders.append(Reminder(document_id(doc.get("name")), name, original.frase(left, name),
                                      archived(doc.get("fields") or {})))

    if not reminders and not prueba:
        return "", reminders
    lines = ["🌿 **Marge**", ""]
    if not reminders:
        lines.extend(["Prueba del aviso de riego (hoy no toca nadie en la ventana).", "", *upcoming, ""])
    else:
        lines.extend([*(entry.phrase for entry in reminders), ""])
    lines.append(f"[Plantas]({original.URL_PLANTAS})")
    return "\n".join(lines).rstrip() + "\n", reminders


def identify(text, reminders):
    if not reminders:
        return {}
    phrases = [entry.phrase for entry in reminders]
    if (text.splitlines()[2:-2] != phrases or any(not item or len(item.splitlines()) != 1 for item in phrases)):
        return {}
    plants, seen = {}, set()
    for position, entry in enumerate(reminders, 1):
        plant = entry.plant
        if plant is None or plant in seen or not entry.name or len(entry.name.splitlines()) != 1:
            return {}
        try:
            button_data(plant)
        except ValueError:
            return {}
        seen.add(plant)
        if not entry.archived:
            plants[plant] = {"name": entry.name, "done": False, "position": position}
    # Si el mismo nombre aparece en varias frases, distingue por su posición en el aviso.
    counts = Counter(entry.name for entry in reminders)
    for entry in plants.values():
        if counts[entry["name"]] == 1:
            entry.pop("position")
    return plants


def read_original(script):
    # No importar por ruta: el cargador podría escribir __pycache__ junto al original.
    original = ModuleType("riego_aviso_local")
    exec(compile(script.read_bytes(), str(script), "exec"), vars(original))
    return original


def notice(script):
    original = read_original(script)
    text, reminders = prepared_notice(original, original.datetime.now(original.TZ).date())
    return text, identify(text, reminders)


def render_html(text, cfg):
    title, _, rest = text.rstrip().partition("\n")
    body, sep, link = rest.rpartition("\n")
    if title != "🌿 **Marge**" or not sep or link != f"[Plantas]({URL_PLANTAS})":
        raise ValueError("Ha cambiado el formato del aviso original")
    msg = f'🌿 <b>Marge</b>\n{escape(body)}\n<a href="{URL_PLANTAS}">Plantas</a>'
    if cfg.wrap:
        name = escape(cfg.cron_name)
        msg = (f"Cronjob Response: {name}\n(job_id: {escape(cfg.cron_id)})\n-------------\n\n"
               f'{msg}\n\nTo stop or manage this job, send me a new message '
               f'(e.g. "stop reminder {name}").')
    return msg


def plant_label(entry):
    position = f'{entry["position"]}. ' if "position" in entry else ""
    return position + entry["name"][:60]


def keyboard(plants):
    return {"inline_keyboard": [[{
        "text": ("✓ Regada: " if entry["done"] else "💧 Regada: ") + plant_label(entry),
        "callback_data": button_data(plant),
    }] for plant, entry in plants.items()]}


class Store:
    def __init__(self, path):
        self.path = path

    def open(self):
        db = sqlite3.connect(self.path, timeout=3)
        try:
            db.execute("""CREATE TABLE IF NOT EXISTS avisos_v2 (
                bot INTEGER, chat INTEGER, msg INTEGER, sent INTEGER, plants TEXT NOT NULL, text TEXT NOT NULL,
                PRIMARY KEY (bot, chat, msg))""")
        except BaseException:
            db.close()
            raise
        return db

    def put(self, key, sent, plants, text):
        with closing(self.open()) as db, db:
            db.execute("DELETE FROM avisos_v2 WHERE sent < ?", (sent - MAX_AGE - 86400,))
            db.execute("INSERT INTO avisos_v2 VALUES (?, ?, ?, ?, ?, ?)", (*key, sent, json.dumps(plants), text))

    def get(self, key, now, *, allow_expired=False):
        with closing(self.open()) as db:
            row = db.execute("SELECT sent, plants, text FROM avisos_v2 WHERE bot=? AND chat=? AND msg=?", key).fetchone()
        if row and (allow_expired or 0 <= now - row[0] <= MAX_AGE):
            return datetime.fromtimestamp(row[0], timezone.utc), json.loads(row[1]), row[2]
        return None

    def mark(self, key, plants):
        with closing(self.open()) as db, db:
            if db.execute("UPDATE avisos_v2 SET plants=? WHERE bot=? AND chat=? AND msg=?",
                          (json.dumps(plants), *key)).rowcount != 1:
                raise RuntimeError("El aviso ya no está en el registro local")

    def announce_gateway(self, cfg):
        with closing(self.open()) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS gateway (bot INTEGER, chat INTEGER, pid INTEGER)")
            db.execute("DELETE FROM gateway")
            db.execute("INSERT INTO gateway VALUES (?, ?, ?)", (cfg.bot, cfg.chat, os.getpid()))

    def wired(self, cfg):
        with closing(self.open()) as db:
            if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='gateway'").fetchone():
                return False
            row = db.execute("SELECT pid FROM gateway WHERE bot=? AND chat=?", (cfg.bot, cfg.chat)).fetchone()
        if not row:
            return False
        try:
            os.kill(row[0], 0)  # comprueba existencia; no envía ninguna señal
        except OSError:
            return False
        return True


class HTTPError(Exception):
    def __init__(self, code, status=None):
        self.code, self.status = code, status
        super().__init__(f"HTTP {code}")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request(method, url, payload=None, headers=None):
    req = urllib.request.Request(url, method=method, headers={"Content-Type": "application/json", **(headers or {})},
                                 data=json.dumps(payload).encode() if payload is not None else None)
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=10) as res:
            result = json.load(res)
    except urllib.error.HTTPError as err:
        with closing(err):
            try:
                status = json.load(err)["error"]["status"]
            except (ValueError, KeyError, TypeError):
                status = None
        raise HTTPError(err.code, status) from None
    return result


def google_token():
    from google.auth.transport.requests import Request
    from google.oauth2 import service_account

    creds = service_account.Credentials.from_service_account_file(str(SA), scopes=SCOPES)
    creds.refresh(Request())
    return creds.token


def timestamp(value):
    parts = re.fullmatch(r"(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(Z|[+-]\d\d:\d\d)", value)
    if not parts:
        raise ValueError("Timestamp de Firestore no válido")
    base, fraction, zone = parts.groups()
    # Firestore guarda campos con precisión de µs. updateTime viaja sin alterar en la precondición.
    micros = (fraction or "").ljust(6, "0")[:6]
    return datetime.fromisoformat(f"{base}.{micros}{'+00:00' if zone == 'Z' else zone}")


class Outcome(Enum):
    CONFIRMED = "Riego anotado."
    ALREADY = "Ya se regó después del aviso."
    MISSING = "La planta ya no existe o está archivada."
    FAILURE = "No se pudo confirmar el riego. Vuelve a pulsar."
    UNKNOWN = "Aviso caducado o desconocido."
    DENIED = "Botón no disponible."


def water(plant, sent, *, api=request, token=google_token, clock=lambda: datetime.now(timezone.utc)):
    """Registra como máximo un riego por planta tras el aviso; nunca crea documentos."""
    try:
        return _water(plant, sent, api, token, clock)
    except Exception as err:
        LOG.warning("No se pudo confirmar el riego (%s)", type(err).__name__)
        return Outcome.FAILURE


def _water(plant, sent, api, token, clock):
    button_data(plant)
    url = f"{BASE}/{plant}"
    headers = {"Authorization": "Bearer " + token()}
    for _ in range(3):
        try:
            doc = api("GET", url, headers=headers)
        except HTTPError as err:
            if err.code == 404:
                return Outcome.MISSING
            raise
        if doc["name"] != url.split("/v1/", 1)[1]:
            raise ValueError("Documento inesperado")
        fields = doc.get("fields", {})
        if archived(fields):
            return Outcome.MISSING
        history = fields.get("historial", {"arrayValue": {}})["arrayValue"].get("values", [])
        last = fields.get("ultimo_riego", {"nullValue": None})
        dates = [timestamp(item["timestampValue"]) for item in history]
        if last != {"nullValue": None}:
            dates.append(timestamp(last["timestampValue"]))
        if any(ts >= sent for ts in dates):
            return Outcome.ALREADY
        now = clock()
        if now <= sent:
            return Outcome.FAILURE
        value = {"timestampValue": now.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")}
        mask = urllib.parse.urlencode([("updateMask.fieldPaths", "ultimo_riego"),
                                       ("updateMask.fieldPaths", "historial"),
                                       ("currentDocument.updateTime", doc["updateTime"])])
        timestamp(doc["updateTime"])
        latest = sorted(zip(dates[:len(history)], history), key=lambda pair: pair[0])[-19:]
        body = {"fields": {"ultimo_riego": value,
                           "historial": {"arrayValue": {"values": [item for _, item in latest] + [value]}}}}
        try:
            result = api("PATCH", f"{url}?{mask}", body, headers=headers)
        except HTTPError as err:
            if err.code == 404:
                return Outcome.MISSING
            if err.code in (409, 412) or err.status in ("FAILED_PRECONDITION", "ABORTED"):
                continue
            raise
        if (result.get("name") != doc["name"] or not result.get("updateTime")
                or timestamp(result["fields"]["ultimo_riego"]["timestampValue"]) != now
                or timestamp(result["fields"]["historial"]["arrayValue"]["values"][-1]["timestampValue"]) != now):
            raise ValueError("Firestore no ha confirmado el riego")
        return Outcome.CONFIRMED
    return Outcome.FAILURE


def send_notice(text, plants, cfg, store, api=request):
    def telegram(method, payload):
        result = api("POST", f"https://api.telegram.org/bot{cfg.token}/{method}", payload)
        if result.get("ok") is not True:
            raise RuntimeError("Telegram no confirmó el aviso")
        return result["result"]

    # Primero el texto; no hay botones utilizables hasta conocer la identidad real del aviso.
    html = render_html(text, cfg)
    msg = telegram("sendMessage", {"chat_id": cfg.chat, "text": html, "parse_mode": "HTML",
                                   "disable_notification": not cfg.notify, "link_preview_options": {"is_disabled": True}})
    if msg["chat"]["id"] != cfg.chat or msg["from"]["id"] != cfg.bot:
        raise ValueError("Telegram devolvió otro bot o chat")
    key = (cfg.bot, cfg.chat, msg["message_id"])
    if type(key[2]) is not int or key[2] <= 0 or type(msg["date"]) is not int or msg["date"] <= 0:
        raise ValueError("Telegram devolvió un aviso no utilizable")
    store.put(key, msg["date"], plants, html)
    telegram("editMessageReplyMarkup", {"chat_id": cfg.chat, "message_id": key[2], "reply_markup": keyboard(plants)})


def make_callback(cfg, store, markup, write=water, clock=lambda: datetime.now(timezone.utc),
                  enabled=lambda: True, deadline=1.5):
    # Un mismo mensaje siempre usa el mismo candado; otros pueden avanzar en paralelo.
    locks = [asyncio.Lock() for _ in range(32)]

    async def lookup(key, msg, plant):
        if not await asyncio.to_thread(enabled):
            return Outcome.DENIED
        row = await asyncio.to_thread(store.get, key, clock().timestamp())
        if not row or msg.date != row[0] or plant not in row[1]:
            return Outcome.UNKNOWN
        return row

    async def process(q, msg, key, plant, result, provisional):
        async with locks[key[2] % len(locks)]:
            # Releer bajo el candado antes de actuar; nunca editar desde la foto de la pulsación.
            now = clock().timestamp()
            try:
                row = await asyncio.to_thread(store.get, key, now, allow_expired=True)
            except Exception as err:
                LOG.warning("Error local al releer el aviso (%s)", type(err).__name__)
                result.set_result(Outcome.FAILURE)
                return
            if not row or msg.date != row[0] or plant not in row[1]:
                result.set_result(Outcome.UNKNOWN)
                return
            sent, plants, text = row
            entry = plants[plant]
            try:
                if not await asyncio.to_thread(enabled):
                    outcome = Outcome.DENIED
                elif not 0 <= clock().timestamp() - sent.timestamp() <= MAX_AGE:
                    outcome = Outcome.UNKNOWN
                else:
                    outcome = (Outcome.ALREADY if entry["done"] else
                               await asyncio.to_thread(write, plant, sent))
                    if not isinstance(outcome, Outcome):
                        outcome = Outcome.FAILURE
            except Exception as err:
                LOG.warning("Error local al procesar el riego (%s)", type(err).__name__)
                outcome = Outcome.FAILURE

            result.set_result(outcome)
            late = await provisional
            changed = outcome in (Outcome.CONFIRMED, Outcome.ALREADY)
            if changed:
                entry["done"] = True
            edit_text = late or "status" in entry
            if edit_text:
                entry["status"] = outcome.value
            if not (edit_text or changed):
                return
            try:
                await asyncio.to_thread(store.mark, key, plants)
                keys = markup(keyboard(plants))
                if edit_text:
                    statuses = [f'{escape(plant_label(item))}: {escape(item["status"])}'
                                for item in plants.values() if "status" in item]
                    await q.edit_message_text(text=text + "\n\n" + "\n".join(statuses), parse_mode="HTML",
                                              reply_markup=keys, disable_web_page_preview=True)
                else:
                    await q.edit_message_reply_markup(reply_markup=keys)
            except Exception as err:
                # El estado se guarda antes de editar: otra pulsación no repite un riego confirmado.
                LOG.warning("No se pudo reflejar el riego en el aviso (%s)", type(err).__name__)

    async def on_button(update, context):
        q = update.callback_query
        data, msg = getattr(q, "data", None), getattr(q, "message", None)
        mid = getattr(msg, "message_id", None)
        match = PATTERN.fullmatch(data) if isinstance(data, str) else None
        allowed = (match is not None and len(data) <= 64
                   and getattr(getattr(q, "from_user", None), "id", None) in cfg.users
                   and getattr(getattr(msg, "chat", None), "id", None) == cfg.chat
                   and getattr(getattr(msg, "from_user", None), "id", None) == cfg.bot
                   and type(mid) is int and mid > 0 and isinstance(getattr(msg, "date", None), datetime)
                   and not getattr(q, "inline_message_id", None))
        answer, task, provisional, late = Outcome.DENIED.value, None, None, False
        loop = asyncio.get_running_loop()
        end = loop.time() + deadline
        if allowed:
            plant = match[1]
            key = (cfg.bot, cfg.chat, mid)
            try:
                # Sin identidad local validada no se toca ni Firestore ni el mensaje.
                row = await asyncio.wait_for(lookup(key, msg, plant), deadline)
            except Exception as err:
                LOG.warning("No se pudo validar el aviso de riego (%s)", type(err).__name__)
                row = Outcome.FAILURE
            if isinstance(row, Outcome):
                answer = row.value
            else:
                result, provisional = loop.create_future(), loop.create_future()
                task = asyncio.create_task(process(q, msg, key, plant, result, provisional))
                try:
                    outcome = await asyncio.wait_for(asyncio.shield(result), max(0, end - loop.time()))
                    answer = outcome.value
                except asyncio.TimeoutError:
                    late = True
                    answer = "Comprobando el riego… El resultado saldrá en este aviso."
                except asyncio.CancelledError:
                    provisional.set_result(True)
                    raise
        try:
            await asyncio.wait_for(q.answer(text=answer), 1.0)
        except Exception as err:
            LOG.warning("No se pudo responder a la pulsación de riego (%s)", type(err).__name__)
            late = True
        finally:
            if provisional is not None:
                provisional.set_result(late)
        if task is not None:
            await task

    return on_button


def register(ctx):
    """API nativa de Hermes, verificada en e84079c3952; no pasa mensajes al agente."""
    root = home()
    cfg = config(root)
    if cfg is None:
        return

    def wire(application, adapter):
        from telegram import InlineKeyboardMarkup
        from telegram.ext import CallbackQueryHandler

        if adapter.config.token != cfg.token:
            return
        store = Store(cfg.state)
        callback = make_callback(cfg, store, InlineKeyboardMarkup.de_json, enabled=lambda: config(root) == cfg)
        application.add_handler(CallbackQueryHandler(callback, pattern=re.compile(rf"\A{PREFIX}"), block=False))
        store.announce_gateway(cfg)

    ctx.register_platform_handler("telegram", wire)


def check_route(root, cfg):
    # no_agent no publica HERMES_CRON_AUTO_DELIVER_* en el subproceso. Lee solo el job original.
    data = json.loads((root / "cron/jobs.json").read_text(encoding="utf-8"))
    jobs = data if isinstance(data, list) else data["jobs"]
    matches = [job for job in jobs if job.get("id") == cfg.cron_id]
    if len(matches) != 1:
        raise ValueError("No se reconoce el cron de riego")
    job = matches[0]
    if (job.get("name") != cfg.cron_name or job.get("no_agent") is not True
            or job.get("deliver") != f"telegram:{cfg.chat}"
            or job.get("script") != "riego_telegram.py"
            or job.get("wrap_response", cfg.wrap) is not cfg.wrap):
        raise ValueError("La ruta del cron no coincide con la del aviso en Telegram")


def main(root=None, api=request):
    root = Path(__file__).resolve().parent.parent if root is None else root
    if len(sys.argv) != 1:
        raise ValueError("La entrada del cron no admite argumentos")
    cfg = config(root)
    text, plants = notice(root / "scripts/plantas_riego_aviso.py")
    if not cfg or not plants:
        sys.stdout.write(text)
        return
    check_route(root, cfg)
    store = Store(cfg.state)
    if not store.wired(cfg):
        sys.stdout.write(text)
        return
    # Reserva espacio en el propio mensaje para un resultado por botón (peor caso).
    try:
        html = render_html(text, cfg)
    except ValueError:
        sys.stdout.write(text)
        return
    if len(html.encode("utf-16-le")) // 2 + 145 * len(plants) > 4000:
        sys.stdout.write(text)
        return
    send_notice(text, plants, cfg, store, api)
    # Sin stdout: Hermes no vuelve a entregar el texto ya enviado.


if __name__ == "__main__":
    try:
        main()
    except Exception as err:
        print(f"Riego Telegram: fallo ({type(err).__name__}); comprobar el aviso antes de reintentar.", file=sys.stderr)
        raise SystemExit(1) from None