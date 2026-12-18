import fs from 'node:fs';
import assert from 'node:assert/strict';

const page = fs.readFileSync('games/printer-studio/index.html', 'utf8');
const scene = fs.readFileSync('games/printer-studio/printer-scene.svg', 'utf8');

assert.match(page, /\/games\/printer-studio\/printer-scene\.svg/, 'Printer Studio must load its vector scene asset');
assert.doesNotMatch(page, /data:image\/(?:jpeg|png|webp);base64,/, 'Flattened raster scene must not be embedded in the game page');
assert.doesNotMatch(page, /backgroundImage\s*=\s*['"]url\(/, 'Do not recreate the old blurred duplicate background');
assert.match(scene, /^<svg\b[\s\S]*viewBox="0 0 1402 1122"/, 'Scene must expose the calibrated 1402×1122 coordinate system');
assert.match(scene, /<\/svg>\s*$/, 'Scene SVG must close cleanly');

const ids = [...scene.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
assert.equal(ids.length, new Set(ids).size, 'SVG IDs must be unique');
for (const required of ['wall', 'body', 'metal', 'paper', 'glass', 'neon', 'shadow']) {
  assert.ok(ids.includes(required), `Missing required scene definition: ${required}`);
}
for (const phrase of ['اسم القناة', 'أفضل الداعمين', 'الدردشة ستظهر هنا', 'LIVE']) {
  assert.ok(!scene.includes(phrase), `Mock broadcast overlay leaked into the scene: ${phrase}`);
}
for (const phase of ['phase=\'print\'', 'phase=\'cut\'', 'phase=\'feed\'', 'phase=\'tip\'', 'phase=\'land\'']) {
  assert.ok(page.includes(phase), `Existing animation phase was lost: ${phase}`);
}
console.log('Printer scene structure and animation integration checks passed.');
