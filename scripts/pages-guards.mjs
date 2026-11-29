import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative, resolve, posix as pathPosix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Rutas versionadas que SÍ pueden publicarse aunque coincidan con un patrón de riesgo. */
export const PUBLISH_ALLOWLIST = Object.freeze([
  'README.md',
]);

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const EXAMPLE_EMAIL_HOSTS = new Set(['example.com', 'example.org', 'example.net']);

const EURO_RE = /(?:€\s*\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?|\d{1,3}(?:\.\d{3})*(?:,\d{2})?\s*€)/g;
const LOCATOR_RE = /\b(?:localizador|pnr|locator)\b[:\s#-]*([A-Z0-9]{5,8})\b/gi;

export function parseExclude(yamlText) {
  const lines = String(yamlText).split(/\r?\n/);
  const out = [];
  let inExclude = false;
  for (const line of lines) {
    if (/^exclude:\s*$/.test(line)) {
      inExclude = true;
      continue;
    }
    if (inExclude) {
      if (/^\S/.test(line) && !line.startsWith(' ')) {
        break;
      }
      const m = line.match(/^\s+-\s+(\S+)\s*$/);
      if (m) out.push(m[1].replace(/^['"]|['"]$/g, ''));
    }
  }
  return out;
}

export function loadExclude(root = ROOT) {
  return parseExclude(readFileSync(join(root, '_config.yml'), 'utf8'));
}

export function isExcluded(file, exclude) {
  const n = file.replace(/\\/g, '/');
  return exclude.some((ex) => {
    const e = ex.replace(/\\/g, '/').replace(/\/$/, '');
    return n === e || n.startsWith(`${e}/`);
  });
}

export function riskKind(file) {
  const n = file.replace(/\\/g, '/');
  const base = n.split('/').pop();
  if (n.endsWith('.py')) return 'py';
  if (base.startsWith('test_')) return 'test_';
  if (base.endsWith('.test.mjs')) return 'test.mjs';
  if (base === 'README.md' && n !== 'README.md') return 'readme';
  if (base.startsWith('seed_')) return 'seed_';
  return null;
}

export function listedFiles(root = ROOT) {
  const out = execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'buffer' });
  return out
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    .map((p) => p.replace(/\\/g, '/'));
}

export function unpublishedRisks(files, exclude, allowlist = PUBLISH_ALLOWLIST) {
  const allow = new Set(allowlist);
  const bad = [];
  for (const f of files) {
    if (allow.has(f)) continue;
    const kind = riskKind(f);
    if (!kind) continue;
    if (!isExcluded(f, exclude)) bad.push({ file: f, kind });
  }
  return bad;
}

export function publishedFiles(files, exclude) {
  return files.filter((f) => !isExcluded(f, exclude));
}

export function emailsInText(text) {
  const found = [];
  const s = String(text);
  for (const m of s.matchAll(EMAIL_RE)) {
    const addr = m[0];
    const host = addr.split('@')[1].toLowerCase();
    if (EXAMPLE_EMAIL_HOSTS.has(host)) continue;
    found.push(addr);
  }
  return found;
}

export function eurosInText(text) {
  return [...String(text).matchAll(EURO_RE)].map((m) => m[0]);
}

export function locatorsInText(text) {
  return [...String(text).matchAll(LOCATOR_RE)].map((m) => m[0]);
}

export function privacyHits(files, root = ROOT) {
  const hits = [];
  for (const f of files) {
    let buf;
    try {
      buf = readFileSync(join(root, f));
    } catch {
      continue;
    }
    if (buf.includes(0)) continue;
    const text = buf.toString('utf8');
    for (const e of emailsInText(text)) {
      hits.push({ file: f, kind: 'email', sample: 'correo' });
    }
    const inViajesMapa = f.startsWith('viajes/') || f.startsWith('mapa/');
    if (inViajesMapa) {
      for (const _ of eurosInText(text)) {
        hits.push({ file: f, kind: 'euro', sample: 'importe' });
      }
      for (const _ of locatorsInText(text)) {
        hits.push({ file: f, kind: 'locator', sample: 'localizador' });
      }
    }
  }
  return hits;
}

export function jpegHasExif(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return false;
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return false;
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = buf[i + 1];
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0xd8) {
      i += 2;
      continue;
    }
    if (i + 4 > buf.length) break;
    const len = buf.readUInt16BE(i + 2);
    if (marker === 0xe1) {
      const payload = buf.subarray(i + 4, i + 2 + len);
      if (payload.length >= 6 && payload.subarray(0, 6).equals(Buffer.from('Exif\0\0'))) {
        return true;
      }
    }
    i += 2 + len;
  }
  return false;
}

const MAX_FOTO_BYTES = 300 * 1024;

export function fotoProblems(files, root = ROOT, maxBytes = MAX_FOTO_BYTES) {
  const hits = [];
  for (const f of files) {
    if (!f.startsWith('plantas/fotos/')) continue;
    if (!/\.(jpe?g|tiff?|webp|png)$/i.test(f)) continue;
    const p = join(root, f);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.size > maxBytes) hits.push({ file: f, kind: 'size' });
    const buf = readFileSync(p);
    if (jpegHasExif(buf)) hits.push({ file: f, kind: 'exif' });
  }
  return hits;
}

const ATTR_RE = /\b(?:href|src)\s*=\s*(["'])([^"']+)\1/gi;

export function internalRefs(html) {
  const refs = [];
  for (const m of String(html).matchAll(ATTR_RE)) {
    const raw = m[2].trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:')) continue;
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) continue;
    refs.push(raw.split('#')[0].split('?')[0]);
  }
  return refs;
}

export function resolveRef(fromFile, ref) {
  const fromDir = pathPosix.dirname(fromFile);
  if (ref.startsWith('/')) return ref.slice(1);
  return pathPosix.normalize(pathPosix.join(fromDir === '.' ? '' : fromDir, ref)).replace(/\\/g, '/');
}

export function fileExistsInTree(target, files) {
  let t = target.replace(/\\/g, '/');
  if (t === '.' || t === './') t = '';
  t = t.replace(/\/+$/, '');
  if (!t) {
    return files.has('index.html') || files.has('/index.html');
  }
  if (files.has(t)) return true;
  if (files.has(`${t}/index.html`)) return true;
  return false;
}

export function brokenInternalLinks(files, root = ROOT) {
  const set = new Set(files);
  const broken = [];
  for (const f of files) {
    if (!f.endsWith('.html')) continue;
    let text;
    try {
      text = readFileSync(join(root, f), 'utf8');
    } catch {
      continue;
    }
    for (const ref of internalRefs(text)) {
      if (ref.includes('${')) continue;
      const target = resolveRef(f, ref);
      if (!target || target.startsWith('..')) {
        broken.push({ file: f, ref });
        continue;
      }
      if (!fileExistsInTree(target, set)) broken.push({ file: f, ref, target });
    }
  }
  return broken;
}

const CACHE_V_RE = /(?:src|href)\s*=\s*["']([^"']+\?v=(\d{8})[a-z]?)["']|from\s+["']([^"']+\?v=(\d{8})[a-z]?)["']|fetch\(\s*["']([^"']+\?v=(\d{8})[a-z]?)["']/gi;
const ESM_FROM_RE = /\bfrom\s+["']([^"']+)["']/g;
const ESM_IMPORT_RE = /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g;

export function cacheBustHits(text) {
  const hits = [];
  const s = String(text);
  for (const m of s.matchAll(CACHE_V_RE)) {
    const raw = m[1] || m[3] || m[5];
    const ymd = m[2] || m[4] || m[6];
    if (!raw || !ymd) continue;
    hits.push({ raw, ymd, path: raw.split('#')[0].split('?')[0] });
  }
  return hits;
}

export function lastCommitYmd(file, root = ROOT) {
  try {
    const out = execFileSync('git', ['-C', root, 'log', '-1', '--format=%cs', '--', file], {
      encoding: 'utf8',
    }).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(out)) return null;
    return out.replace(/-/g, '');
  } catch {
    return null;
  }
}

export function staleCacheBusts(files, root = ROOT, lastYmdFn = lastCommitYmd) {
  const stale = [];
  for (const f of files) {
    if (!/\.(html|js|mjs|css)$/.test(f)) continue;
    let text;
    try {
      text = readFileSync(join(root, f), 'utf8');
    } catch {
      continue;
    }
    for (const hit of cacheBustHits(text)) {
      if (hit.path.includes('${')) continue;
      const target = resolveRef(f, hit.path);
      const last = lastYmdFn(target, root);
      if (!last) continue;
      if (hit.ymd < last) stale.push({ file: f, target, v: hit.ymd, last });
    }
  }
  return stale;
}

function isInternalModule(spec) {
  if (!spec || spec.includes('${')) return false;
  if (spec.startsWith('https://www.gstatic.com/firebasejs/')) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(spec)) return false;
  return spec.startsWith('.') || spec.startsWith('/');
}

export function esmSpecs(text) {
  const specs = [];
  const s = String(text);
  for (const m of s.matchAll(ESM_FROM_RE)) specs.push(m[1].split('#')[0].split('?')[0]);
  for (const m of s.matchAll(ESM_IMPORT_RE)) specs.push(m[1].split('#')[0].split('?')[0]);
  return specs;
}

export function brokenEsmImports(files, root = ROOT) {
  const set = new Set(files);
  const broken = [];
  for (const f of files) {
    if (!/\.(html|js|mjs)$/.test(f)) continue;
    let text;
    try {
      text = readFileSync(join(root, f), 'utf8');
    } catch {
      continue;
    }
    for (const spec of esmSpecs(text)) {
      if (!isInternalModule(spec)) continue;
      const target = resolveRef(f, spec);
      if (!fileExistsInTree(target, set)) broken.push({ file: f, spec, target });
    }
  }
  return broken;
}

export function walkListed(root = ROOT) {
  return listedFiles(root);
}

export { ROOT, MAX_FOTO_BYTES };
