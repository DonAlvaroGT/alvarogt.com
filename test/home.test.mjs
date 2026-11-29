import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');

test('portada: enlace al perfil de GitHub con rel me noopener', () => {
  assert.match(html, /<nav class="home-links"/);
  assert.match(
    html,
    /href="https:\/\/github\.com\/DonAlvaroGT"/,
  );
  assert.match(html, /rel="me noopener"/);
  assert.match(html, /aria-label="Perfil de GitHub de Álvaro"/);
  assert.match(html, />GitHub<\/a>/);
  const footer = html.match(/<footer>[\s\S]*?<\/footer>/)[0];
  assert.doesNotMatch(footer, /github\.com/);
});
