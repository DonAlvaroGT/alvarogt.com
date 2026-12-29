#!/usr/bin/env python3
"""Entrada opcional del cron y manejador nativo del mismo bot Hermes."""
from __future__ import annotations

import asyncio
import importlib.util
import io
import json
import logging
import os
import re
import sqlite3
import sys
import urllib.error
import urllib.parse
import urllib.request
from contextlib import closing, redirect_stdout
from dataclasses import dataclass, field
from datetime import datetime, timezone
from html import escape
from pathlib import Path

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


def notice(script):
    """Ejecuta el cálculo original sin editar el archivo; observa qué doc emite cada frase."""
    spec = importlib.util.spec_from_file_location("riego_aviso_local", script)
    if spec is None or spec.loader is None:
        raise ValueError("No se puede cargar el aviso original")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    original = vars(module)
    load, phrase = original["load_plantas"], original["frase"]
    plants = {}
    current: dict = {}

    def track_docs():
        nonlocal current
        for current in load():
            yield current

    def track_phrase(left, name):
        if not archived(current.get("fields") or {}):
            parent, _, plant = current.get("name", "").rpartition("/")
            if parent == BASE.split("/v1/", 1)[1]:
                try:
                    button_data(plant)
                except ValueError:
                    LOG.warning("Aviso de riego: ID incompatible, sin botón para esa planta")
                else:
                    plants[plant] = {"name": name, "done": False}
        return phrase(left, name)

    original.update(load_plantas=track_docs, frase=track_phrase)
    output = io.StringIO()
    with redirect_stdout(output):
        if original["main"]() != 0:
            raise RuntimeError("Ha fallado el aviso original")
    return output.getvalue(), plants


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


def keyboard(plants):
    return {"inline_keyboard": [[{
        "text": ("✓ Regada: " if entry["done"] else "💧 Regada: ") + entry["name"][:60],
        "callback_data": button_data(plant),
    }] for plant, entry in plants.items()]}


class Store:
    def __init__(self, path):
        self.path = path

    def open(self):
        db = sqlite3.connect(self.path, timeout=3)
        try:
            db.execute("""CREATE TABLE IF NOT EXISTS avisos (
                bot INTEGER, chat INTEGER, msg INTEGER, sent INTEGER, plants TEXT NOT NULL,
                PRIMARY KEY (bot, chat, msg))""")
        except BaseException:
            db.close()
            raise
        return db

    def put(self, key, sent, plants):
        with closing(self.open()) as db, db:
            db.execute("DELETE FROM avisos WHERE sent < ?", (sent - MAX_AGE,))
            db.execute("INSERT INTO avisos VALUES (?, ?, ?, ?, ?)", (*key, sent, json.dumps(plants)))

    def get(self, key, now):
        with closing(self.open()) as db:
            row = db.execute("SELECT sent, plants FROM avisos WHERE bot=? AND chat=? AND msg=?", key).fetchone()
        if row and 0 <= now - row[0] <= MAX_AGE:
            return datetime.fromtimestamp(row[0], timezone.utc), json.loads(row[1])
        return None

    def mark(self, key, plants):
        with closing(self.open()) as db, db:
            if db.execute("UPDATE avisos SET plants=? WHERE bot=? AND chat=? AND msg=?",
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


def water(plant, sent, *, api=request, token=google_token, clock=lambda: datetime.now(timezone.utc)):
    """Devuelve True solo ante un PATCH confirmado; nunca crea documentos."""
    button_data(plant)
    url = f"{BASE}/{plant}"
    headers = {"Authorization": "Bearer " + token()}
    for _ in range(3):
        try:
            doc = api("GET", url, headers=headers)
        except HTTPError as err:
            if err.code == 404:
                return False
            raise
        if doc["name"] != url.split("/v1/", 1)[1]:
            raise ValueError("Documento inesperado")
        fields = doc.get("fields", {})
        if archived(fields):
            return False
        history = fields.get("historial", {"arrayValue": {}})["arrayValue"].get("values", [])
        last = fields.get("ultimo_riego", {"nullValue": None})
        dates = [timestamp(item["timestampValue"]) for item in history]
        if last != {"nullValue": None}:
            dates.append(timestamp(last["timestampValue"]))
        if any(ts >= sent for ts in dates):
            return False
        now = clock()
        if now <= sent:
            return False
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
                return False
            if err.code in (409, 412) or err.status in ("FAILED_PRECONDITION", "ABORTED"):
                continue
            raise
        if (result.get("name") != doc["name"] or not result.get("updateTime")
                or timestamp(result["fields"]["ultimo_riego"]["timestampValue"]) != now
                or timestamp(result["fields"]["historial"]["arrayValue"]["values"][-1]["timestampValue"]) != now):
            raise ValueError("Firestore no ha confirmado el riego")
        return True
    return False


def send_notice(text, plants, cfg, store, api=request):
    def telegram(method, payload):
        result = api("POST", f"https://api.telegram.org/bot{cfg.token}/{method}", payload)
        if result.get("ok") is not True:
            raise RuntimeError("Telegram no confirmó el aviso")
        return result["result"]

    # Primero el texto; no hay botones utilizables hasta conocer la identidad real del aviso.
    msg = telegram("sendMessage", {"chat_id": cfg.chat, "text": render_html(text, cfg), "parse_mode": "HTML",
                                   "disable_notification": not cfg.notify, "link_preview_options": {"is_disabled": True}})
    if msg["chat"]["id"] != cfg.chat or msg["from"]["id"] != cfg.bot:
        raise ValueError("Telegram devolvió otro bot o chat")
    key = (cfg.bot, cfg.chat, msg["message_id"])
    store.put(key, msg["date"], plants)
    telegram("editMessageReplyMarkup", {"chat_id": cfg.chat, "message_id": key[2], "reply_markup": keyboard(plants)})


def make_callback(cfg, store, markup, write=water, clock=lambda: datetime.now(timezone.utc), enabled=lambda: True):
    lock = asyncio.Lock()  # serializa escritura y edición, incluidas las pulsaciones en botones distintos

    async def on_button(update, context):
        q = update.callback_query
        data, msg = getattr(q, "data", None), getattr(q, "message", None)
        match = PATTERN.fullmatch(data) if isinstance(data, str) else None
        allowed = (isinstance(data, str) and match and len(data.encode("utf-8")) <= 64
                   and getattr(getattr(q, "from_user", None), "id", None) in cfg.users
                   and getattr(getattr(msg, "chat", None), "id", None) == cfg.chat
                   and getattr(getattr(msg, "from_user", None), "id", None) == cfg.bot
                   and not getattr(q, "inline_message_id", None))
        try:
            await q.answer(text="Comprobando el riego…" if allowed else "Botón no disponible.")
        except Exception as err:
            LOG.warning("No se pudo responder a la pulsación de riego (%s)", type(err).__name__)
            return
        if not allowed or msg is None or match is None:
            return
        plant = match[1]
        key = (cfg.bot, cfg.chat, msg.message_id)
        try:
            async with lock:
                if not enabled():
                    return
                notice_row = await asyncio.to_thread(store.get, key, clock().timestamp())
                if not notice_row:
                    return
                sent, plants = notice_row
                if plant not in plants or msg.date != sent:
                    return
                if not plants[plant]["done"]:
                    if not await asyncio.to_thread(write, plant, sent):
                        return
                    plants[plant]["done"] = True
                    await asyncio.to_thread(store.mark, key, plants)
                try:
                    await q.edit_message_reply_markup(reply_markup=markup(keyboard(plants)))
                except Exception as err:
                    # No se vuelve a escribir en Firestore si el usuario reintenta la edición.
                    LOG.warning("Riego confirmado, no se pudo editar el botón (%s)", type(err).__name__)
        except Exception as err:
            LOG.warning("No se pudo procesar la pulsación de riego (%s)", type(err).__name__)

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
        application.add_handler(CallbackQueryHandler(callback, pattern=re.compile(rf"\A{PREFIX}")))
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
    send_notice(text, plants, cfg, store, api)
    # Sin stdout: Hermes no vuelve a entregar el texto ya enviado.


if __name__ == "__main__":
    try:
        main()
    except Exception as err:
        print(f"Riego Telegram: fallo ({type(err).__name__}); comprobar el aviso antes de reintentar.", file=sys.stderr)
        raise SystemExit(1) from None
