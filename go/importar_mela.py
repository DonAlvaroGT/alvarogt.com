"""Importación de Mela por etapas. La CLI solo escribe en emuladores locales."""
import argparse
import base64
import hashlib
import json
import sys
import zipfile
from urllib.parse import quote
from urllib.request import ProxyHandler, Request, build_opener, HTTPRedirectHandler


def entries(archive):
    seen = set()
    for item in archive.infolist():
        if not item.filename.lower().endswith(".melarecipe") or item.filename.startswith("__MACOSX/"):
            continue
        if item.file_size > 64 * 1024 * 1024:
            raise ValueError()
        data = json.loads(archive.read(item))
        keys = ("id", "title", "ingredients", "instructions")
        if not isinstance(data, dict) or not all(isinstance(data.get(k), str) and data[k].strip() for k in keys):
            raise ValueError()
        rid = hashlib.sha256(data["id"].encode()).hexdigest()
        if rid in seen:
            raise ValueError()
        seen.add(rid)
        fields = {k: data[k] for k in keys[1:]}
        if sum(len(v.encode()) for v in fields.values()) > 950000:
            raise ValueError()
        images = data.get("images", [])
        if not isinstance(images, list):
            raise ValueError()
        photos = []
        for encoded in images:
            raw = base64.b64decode(encoded, validate=True)
            if raw.startswith(b"\xff\xd8\xff"):
                mime = "image/jpeg"
            elif raw.startswith(b"\x89PNG\r\n\x1a\n"):
                mime = "image/png"
            else:
                raise ValueError()
            photos.append((raw, mime))
        yield rid, fields, photos
    if not seen:
        raise ValueError()


def import_archive(path, save=None):
    with zipfile.ZipFile(path) as archive:
        count = sum(1 for _ in entries(archive))
        if save:
            for rid, fields, photos in entries(archive):
                save(rid, fields, photos)
        return count


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def save_demo(rid, fields, photos):
    client = build_opener(ProxyHandler({}), NoRedirect())
    for index, (raw, mime) in enumerate(photos):
        path = f"go_recipe_photos/{rid}/{index}"
        url = "http://127.0.0.1:9199/v0/b/demo-recetario.appspot.com/o?name=" + quote(path, safe="")
        with client.open(Request(url, data=raw, headers={"Content-Type": mime, "Authorization":"Bearer owner"}), timeout=20):
            pass
    values = {k: {"stringValue": v} for k, v in fields.items()}
    values["photoCount"] = {"integerValue": str(len(photos))}
    url = "http://127.0.0.1:8080/v1/projects/demo-recetario/databases/(default)/documents/go_recipes/" + rid
    req = Request(url, method="PATCH", data=json.dumps({"fields":values}).encode(),
                  headers={"Content-Type":"application/json", "Authorization":"Bearer owner"})
    with client.open(req, timeout=20):
        pass


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("zip")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--validar", action="store_true")
    mode.add_argument("--escribir-demo", action="store_true")
    args = parser.parse_args()
    try:
        count = import_archive(args.zip, save_demo if args.escribir_demo else None)
    except Exception:
        sys.exit("No se completó la operación. Revisa el formato y, para escrituras, los emuladores.")
    print(f"Recetas {'procesadas' if args.escribir_demo else 'validadas'}: {count}")
