import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const inlineModule = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];

test('Tablón intenta montar durante la precarga con una sesión válida de Casa', () => {
  const parentPath = inlineModule.match(/const enterFromParent = async \(\) => \{([\s\S]*?)\n    \};/)[1];
  assert.match(inlineModule, /await service\.authStateReady\(\);[\s\S]*?auth\.onAuthStateChanged\(/);
  assert.match(inlineModule, /if \(parentOk\(\)\) return enterFromParent\(\);[\s\S]*?setStatus\('Acceso · sin sesión'\)/);
  assert.match(parentPath, /window\.parent\.__casaAuth\.idToken\(\)/);
  assert.match(parentPath, /const token = await getIdToken\(\);[\s\S]*?loadBoardModule\(token\)/);
  assert.match(parentPath, /const user = \{ email, getIdToken \};\s*await boardMod\.mount\(\{ user, claims: \{\}, setStatus \}\);\s*setSignedIn\(user, 'adult'\)/);
  assert.match(parentPath, /setStatus\('Tablón no disponible'\)/);
  assert.doesNotMatch(parentPath, /signOut/);
  assert.match(inlineModule, /const casaSession = parentOk\(\);\s*if \(!embedded\) void auth\.signOut\(service\);/);
  assert.match(inlineModule, /const remoteMode = \(\) => !!functionsClient && !!authService\?\.currentUser;/);
  assert.doesNotMatch(inlineModule, /remoteMode = \(\) => !!functionsClient && \(\!\!authService\?\.currentUser \|\| parentOk\(\)\)/);
});
