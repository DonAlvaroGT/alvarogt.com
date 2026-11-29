import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, loadExclude, listedFiles, publishedFiles } from '../scripts/pages-guards.mjs';

test('cada index.html publicado tiene link rel=icon', () => {
  const pub = publishedFiles(listedFiles(), loadExclude()).filter((f) => f.endsWith('index.html'));
  assert.ok(pub.length > 0);
  for (const f of pub) {
    const html = readFileSync(join(ROOT, f), 'utf8');
    assert.match(html, /<link\s+[^>]*rel=["']icon["'][^>]*>/i, f);
  }
});
