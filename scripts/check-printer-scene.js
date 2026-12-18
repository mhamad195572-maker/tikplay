import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const page = fs.readFileSync('games/printer-studio/legacy.html', 'utf8');
const scene = fs.readFileSync('games/printer-studio/printer-scene.svg', 'utf8');
const engineSource = fs.readFileSync('games/printer-studio/printer-engine.js', 'utf8');
const rendererSource = fs.readFileSync('games/printer-studio/printer-3d.js', 'utf8');

assert.match(page, /\/games\/printer-studio\/printer-scene\.svg/, 'Printer Studio must load its vector scene asset');
assert.match(page, /\/games\/printer-studio\/printer-engine\.js/, 'Printer Studio must load the state machine');
assert.match(page, /\/games\/printer-studio\/printer-3d\.js/, 'Printer Studio must load the native WebGL renderer');
assert.match(page, /printer3d\.render\(\{phase,t,speed:/, '3D scene must be driven by the existing printer lifecycle');
assert.match(rendererSource, /getContext\("webgl"/, '3D renderer must use a real WebGL context');
assert.match(rendererSource, /function cylinder\(/, '3D renderer must define mechanical cylindrical geometry');
assert.match(rendererSource, /function box\(/, '3D renderer must define independent solid geometry');
assert.match(rendererSource, /drawCard=function\(data\)/, 'Supporter card texture must be generated from supporter data');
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
for (const phase of ['print', 'cut', 'feed', 'tip', 'land']) {
  assert.ok(page.includes(`phase=='${phase}'`), `Animation renderer missing phase: ${phase}`);
}
assert.match(page, /body:not\(\.broadcast\) #chp[\s\S]*?display:none!important/, 'Mock live overlay must be hidden in normal preview too');
assert.match(page, /let zoom=true,VX=\[0,1402\]/, 'Portrait preview must start in full-height zoom mode');
assert.match(page, /machine\.update\(dt\)/, 'Animation loop must advance the state machine');
assert.match(page, /setPhase\('idle'\)/, 'Completed card must return the machine to idle');

const rendererSandbox = { window: {} };
vm.runInNewContext(rendererSource, rendererSandbox);
assert.equal(typeof rendererSandbox.window.TikPlayPrinter3D, 'function', 'WebGL renderer must parse and expose its constructor');

const sandbox = { window: {} };
vm.runInNewContext(engineSource, sandbox);
const PrinterCycle = sandbox.window.TikPlayPrinterCycle;
assert.equal(typeof PrinterCycle, 'function', 'State machine constructor must be exposed');
const cycle = new PrinterCycle();
assert.equal(cycle.snapshot().phase, 'idle');
for (const phase of ['print', 'cut', 'feed', 'tip', 'land', 'idle']) {
  cycle.enter(phase);
  assert.equal(cycle.snapshot().phase, phase);
}
assert.equal(cycle.snapshot().cycleId, 1, 'Cycle counter must increment once per print');
assert.throws(() => cycle.enter('land'), /Invalid printer transition/, 'Invalid transitions must be rejected');
assert.throws(() => cycle.update(-0.1), /finite non-negative/, 'Negative frame deltas must be rejected');
cycle.enter('print');
cycle.update(0.016);
assert.ok(cycle.snapshot().elapsed > 0, 'Phase timer must advance');
console.log('Printer scene structure, state machine transitions, and animation integration checks passed.');
