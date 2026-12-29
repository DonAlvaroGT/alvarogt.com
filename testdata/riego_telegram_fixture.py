"""Referencia offline del recorrido de plantas_riego_aviso; sin credenciales ni red."""
from __future__ import annotations

import argparse
import sys
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

TZ = ZoneInfo("Europe/Madrid")
URL_PLANTAS = "https://alvarogt.com/plantas/"
UMBRAL_CALOR_C = 30
VENTANA = {2, 1, 0, -1}


def ymd(d: date) -> str:
    return d.isoformat()


def add_days(d: date, n: int) -> date:
    from datetime import timedelta

    return d + timedelta(days=n)


def is_verano(d: date) -> bool:
    return date(d.year, 5, 1) <= d <= date(d.year, 9, 30)


def max_madrid_hoy(hoy):
    raise AssertionError("Sustituye el tiempo por datos ficticios")


def usa_verano(hoy: date, tmax: float | None) -> bool:
    if tmax is not None and tmax >= UMBRAL_CALOR_C:
        return True
    return is_verano(hoy)


def parse_ts(raw) -> datetime | None:
    if not raw:
        return None
    if isinstance(raw, datetime):
        return raw
    s = str(raw).replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def field(doc: dict, name: str):
    f = (doc.get("fields") or {}).get(name) or {}
    if "stringValue" in f:
        return f["stringValue"]
    if "integerValue" in f:
        return int(f["integerValue"])
    if "booleanValue" in f:
        return f["booleanValue"]
    if "timestampValue" in f:
        return f["timestampValue"]
    if "nullValue" in f:
        return None
    return None


def load_plantas():
    raise AssertionError("Sustituye Firestore por documentos ficticios")


def frase(left: int, nombre: str) -> str:
    if left == 2:
        return f"En 2 días toca regar el {nombre}."
    if left == 1:
        return f"Mañana toca regar el {nombre}."
    if left == 0:
        return f"Hoy toca regar el {nombre}."
    if left == -1:
        return f"Ayer tocaba regar el {nombre}."
    return f"{nombre}: próximo en {left} días."


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--prueba", action="store_true")
    args = ap.parse_args()
    hoy = datetime.now(TZ).date()
    tmax = max_madrid_hoy(hoy)
    verano = usa_verano(hoy, tmax)

    avisos = []
    proximos = []
    for doc in load_plantas():
        nombre = str(field(doc, "nombre") or "").strip() or "planta"
        last = parse_ts(field(doc, "ultimo_riego"))
        n = field(doc, "riego_verano_dias" if verano else "riego_invierno_dias")
        try:
            n = int(n)
        except (TypeError, ValueError):
            n = 0
        if not last or n < 1:
            proximos.append(f"{nombre}: sin fecha de riego")
            continue
        last_d = last.astimezone(TZ).date()
        next_d = add_days(last_d, n)
        left = (next_d - hoy).days
        proximos.append(f"{nombre}: último {last_d.isoformat()}, próximo {next_d.isoformat()}")
        if left in VENTANA:
            avisos.append(frase(left, nombre))

    if not avisos and not args.prueba:
        return 0

    lines = ["🌿 **Marge**", ""]
    if args.prueba and not avisos:
        lines.append("Prueba del aviso de riego (hoy no toca nadie en la ventana).")
        lines.append("")
        lines.extend(proximos)
        lines.append("")
    else:
        lines.extend(avisos)
        lines.append("")
    lines.append(f"[Plantas]({URL_PLANTAS})")
    sys.stdout.write("\n".join(lines).rstrip() + "\n")
    return 0
