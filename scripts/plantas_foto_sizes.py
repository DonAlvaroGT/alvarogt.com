#!/usr/bin/env python3
"""Regenera plantas/fotos/sizes.json y plantas/foto-size.mjs desde los JPEG. No va a Pages."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOTOS = ROOT / "plantas" / "fotos"


def jpeg_size(data: bytes) -> tuple[int, int]:
    if data[:2] != b"\xff\xd8":
        raise ValueError("not jpeg")
    i = 2
    while i + 9 <= len(data):
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xD8, 0xD9):
            i += 2
            continue
        if marker == 0xDA:
            break
        length = int.from_bytes(data[i + 2 : i + 4], "big")
        if marker in (0xC0, 0xC1, 0xC2):
            h = int.from_bytes(data[i + 5 : i + 7], "big")
            w = int.from_bytes(data[i + 7 : i + 9], "big")
            return w, h
        i += 2 + length
    raise ValueError("no sof")


def main() -> None:
    sizes = {}
    for p in sorted(FOTOS.glob("*.jpg")):
        w, h = jpeg_size(p.read_bytes())
        sizes[p.name] = [w, h]
    (FOTOS / "sizes.json").write_text(json.dumps(sizes, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    body = "export const FOTO_WH = " + json.dumps(sizes, indent=2, sort_keys=True) + ";\n\n"
    body += """export function sizeForFoto(src) {
  const name = String(src || '').split('?')[0].split('/').pop();
  const pair = FOTO_WH[name];
  if (!pair) return { w: 400, h: 300 };
  return { w: pair[0], h: pair[1] };
}
"""
    (ROOT / "plantas" / "foto-size.mjs").write_text(body, encoding="utf-8")


if __name__ == "__main__":
    main()
