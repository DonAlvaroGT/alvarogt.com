export const FOTO_WH = {
  "cocotero.card.jpg": [
    400,
    533
  ],
  "cocotero.jpg": [
    675,
    900
  ],
  "enebro-gold-coast.card.jpg": [
    400,
    533
  ],
  "enebro-gold-coast.jpg": [
    675,
    900
  ],
  "flor-de-pascua.card.jpg": [
    400,
    533
  ],
  "flor-de-pascua.jpg": [
    900,
    1200
  ],
  "lavanda.card.jpg": [
    400,
    533
  ],
  "lavanda.jpg": [
    675,
    900
  ],
  "romero.card.jpg": [
    400,
    533
  ],
  "romero.jpg": [
    675,
    900
  ],
  "tronco-brasil.card.jpg": [
    400,
    225
  ],
  "tronco-brasil.jpg": [
    960,
    540
  ]
};

export function sizeForFoto(src) {
  const name = String(src || '').split('?')[0].split('/').pop();
  const pair = FOTO_WH[name];
  if (!pair) return { w: 400, h: 300 };
  return { w: pair[0], h: pair[1] };
}
