#!/usr/bin/env python3
"""Lee o sube un JSON de casa en Firestore (colección casa_json). No usa git."""
from __future__ import annotations

import argparse
import http.client
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
import uuid
from contextlib import ExitStack, suppress
from datetime import date
from pathlib import Path

DOCS = {
    "go/data.json": "go_data",
    "go/comedor.json": "go_comedor",
    "go/reglas.json": "go_reglas",
    "go/festivos.json": "go_festivos",
    "viajes/viajes.json": "viajes",
    "viajes/viajes_casa.json": "viajes_casa",
}
SA = Path.home() / ".hermes/gabinete/secrets/tablongo-firebase-adminsdk.json"
PROJECT = "tablongo"
SCOPES = ("https://www.googleapis.com/auth/datastore", "https://www.googleapis.com/auth/cloud-platform")
BASE = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents/casa_json"
# Margen bajo los límites de documento (1 MiB) y valor de campo (1 MiB - 89 B).
TRAVEL_BODY_MAX_BYTES = 900 * 1024
UPDATE_TIME = re.compile(
    r"(?P<day>[0-9]{4}-[0-9]{2}-[0-9]{2})[Tt](?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]"
    r"(?:\.[0-9]{1,9})?(?:[Zz]|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])"
)


def _update_time(value: object) -> str:
    if not isinstance(value, str) or not (match := UPDATE_TIME.fullmatch(value)):
        raise ValueError("updateTime no es RFC3339 de Firestore")
    date.fromisoformat(match["day"])
    return value  # No redondear las fracciones ni cambiar el huso o la grafía.


def _headers() -> dict:
    if not SA.is_file():
        raise SystemExit("falta la cuenta de servicio de tablongo (no git)")
    try:
        from google.auth.exceptions import GoogleAuthError
        from google.auth.transport.requests import Request
        from google.oauth2 import service_account
    except ImportError:
        raise SystemExit("faltan las dependencias de autenticación de Google") from None
    try:
        creds = service_account.Credentials.from_service_account_file(str(SA), scopes=SCOPES)
        creds.refresh(Request())
    except (GoogleAuthError, OSError, ValueError):
        raise SystemExit("no se pudo autenticar la cuenta de servicio de tablongo") from None
    return {"Authorization": "Bearer " + creds.token, "Content-Type": "application/json"}


def _send(method: str, url: str, headers: dict, data: bytes | None = None) -> tuple[int, bytes]:
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return res.status, res.read() if method == "GET" and res.status == 200 else b""
    except urllib.error.HTTPError as err:
        err.close()  # No volcar ni interpretar el cuerpo de error.
        return err.code, b""
    except (OSError, http.client.HTTPException):
        raise SystemExit("no se pudo completar la petición a Firestore") from None


def put(name: str, body: str, expected_update_time: str | None = None) -> None:
    doc = DOCS[name]
    if doc in ("viajes", "viajes_casa") and len(body.encode("utf-8")) > TRAVEL_BODY_MAX_BYTES:
        raise SystemExit("body de Viajes supera 900 KiB UTF-8; reduce el borrador antes de subir")
    query = {"updateMask.fieldPaths": "body"}
    if expected_update_time is not None:
        query["currentDocument.updateTime"] = _update_time(expected_update_time)
    headers = _headers()
    payload = json.dumps({"fields": {"body": {"stringValue": body}}}).encode("utf-8")
    status, _ = _send("PATCH", f"{BASE}/{doc}?{urllib.parse.urlencode(query)}", headers, payload)
    if status in (200, 201):
        return
    if expected_update_time is not None:
        if status in (400, 409, 412):
            raise SystemExit(
                f"firestore HTTP {status}: conflicto de versión o precondición rechazada; "
                "relee con --get antes de decidir"
            )
        if status == 404:
            raise SystemExit("firestore HTTP 404: el documento no existe; no se ha creado")
    elif status == 404:
        status, _ = _send("POST", f"{BASE}?documentId={doc}", headers, payload)
        if status in (200, 201):
            return
    raise SystemExit(f"firestore HTTP {status}")


def _write_private(out: Path, body: bytes) -> None:
    if out.name in ("", ".."):
        raise OSError("ruta de salida inválida")
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    # Fija cada directorio sin atravesar enlaces, incluso si se renombra durante la escritura.
    with ExitStack() as stack:
        parent = os.open(out.anchor or ".", flags)
        stack.callback(os.close, parent)
        for part in out.parent.parts[1 if out.anchor else 0:]:
            parent = os.open(part, flags, dir_fd=parent)
            stack.callback(os.close, parent)
        tmp = f".casa-json-{uuid.uuid4().hex}.tmp"
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=parent)
        try:
            with os.fdopen(fd, "wb") as file:
                os.fchmod(file.fileno(), 0o600)
                file.write(body)
            # Sustituye la entrada, no el contenido al que apunte un enlace.
            os.replace(tmp, out.name, src_dir_fd=parent, dst_dir_fd=parent)
        except BaseException:
            with suppress(FileNotFoundError):
                os.unlink(tmp, dir_fd=parent)
            raise


def get(name: str, out: Path) -> str:
    status, raw = _send("GET", f"{BASE}/{DOCS[name]}", _headers())
    if status == 404:
        raise SystemExit("firestore HTTP 404: el documento no existe")
    if status != 200:
        raise SystemExit(f"firestore HTTP {status}")
    try:
        doc = json.loads(raw)
        update_time = _update_time(doc["updateTime"])
        body = doc["fields"]["body"]["stringValue"]
        if not isinstance(body, str):
            raise ValueError("body no es texto")
        data = body.encode("utf-8")
    except (KeyError, TypeError, ValueError):
        raise SystemExit("respuesta de Firestore sin body de texto o updateTime válido") from None
    try:
        _write_private(out, data)
    except OSError:
        raise SystemExit("no se pudo guardar el JSON en el destino privado (sin seguir enlaces)") from None
    return update_time


def main() -> None:
    parser = argparse.ArgumentParser(allow_abbrev=False, exit_on_error=False)
    parser.add_argument("--name", help="documento obligatorio: " + ", ".join(sorted(DOCS)))
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--file", type=Path, help="JSON de origen para subir")
    mode.add_argument("--get", action="store_true", help="descargar el body del documento")
    parser.add_argument("--out", type=Path, help="destino privado para --get")
    parser.add_argument("--expected-update-time", metavar="RFC3339", help="versión exacta obtenida con --get")
    try:
        args, unknown = parser.parse_known_args()
    except argparse.ArgumentError:
        parser.error("combinación de opciones inválida; consulta --help")
    if unknown:
        parser.error("opciones no reconocidas")
    if args.name is None:
        parser.error("falta --name")
    if args.name not in DOCS:
        parser.error("--name no es un documento permitido; consulta --help")
    if not args.get and args.file is None:
        parser.error("indica --file o --get")
    if args.get:
        if args.out is None or args.expected_update_time is not None:
            parser.error("--get requiere --out y no admite --expected-update-time")
        print(get(args.name, args.out))
        return
    if args.out is not None:
        parser.error("--out solo se admite con --get")
    if args.expected_update_time is not None:
        try:
            _update_time(args.expected_update_time)
        except ValueError:
            parser.error("--expected-update-time requiere RFC3339 de Firestore (hasta 9 decimales)")
    try:
        raw = args.file.read_text(encoding="utf-8")
        payload = json.loads(raw)
    except (OSError, ValueError):
        raise SystemExit("no se pudo leer un JSON UTF-8 válido de --file") from None

    def _privado(v: object) -> bool:
        return isinstance(v, dict) and (
            v.get("privado") is True or v.get("visible") in ("casa", "privado")
        )

    trips = payload.get("viajes") if isinstance(payload, dict) else None
    if args.name == "viajes/viajes.json" and isinstance(trips, list):
        if any(_privado(v) for v in trips):
            raise SystemExit("viajes.json tiene privado: pasa split_viajes.py antes")
    if args.name == "viajes/viajes_casa.json" and isinstance(trips, list):
        if not trips:
            raise SystemExit("viajes_casa.json vacío")
        if any(not _privado(v) for v in trips):
            raise SystemExit("viajes_casa.json: cada viaje lleva privado true")

    put(args.name, raw, args.expected_update_time)
    print(f"ok {args.name} -> casa_json/{DOCS[args.name]}")


if __name__ == "__main__":
    main()
