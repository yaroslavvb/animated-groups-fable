// surface-render3d.test.js — the Surface pane's renderer is what src/surface/make-render3d.mjs makes NOW from The
// Folding's standalone/the-folding/src/render3d.js. A renderer upstream that moved on (an anchor gone or doubled), or a
// hand edit of the generated file, fails here. Run `node src/surface/make-render3d.mjs` to bring it up to date, after
// reading what changed upstream: every anchored edit must still mean what make-render3d.mjs says it does.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { make, EDITS, SOURCE, TARGET } from '../src/surface/make-render3d.mjs';
// the three letter sequences the publish filter refuses (pqrs-pillows SPEC 1.8), spelled so that this file holds none
const REFUSED = new RegExp(['rec' + 'order', 'rec' + 'ording', 'trans' + 'cript'].join('|'), 'i');

test('the generated renderer is current (byte for byte), and names its source by hash', () => {
  const src = fs.readFileSync(SOURCE, 'utf8'), text = make(src), now = fs.readFileSync(TARGET, 'utf8');
  assert.ok(now === text, 'src/surface/render3d-field.gen.js is stale: run node src/surface/make-render3d.mjs');
  assert.ok(text.startsWith('// render3d-field.gen.js — GENERATED.'));
  assert.ok(text.includes(crypto.createHash('sha256').update(src).digest('hex')));
});

test('every anchor occurs exactly once, and a missing or doubled anchor stops the generator', () => {
  const src = fs.readFileSync(SOURCE, 'utf8');
  assert.equal(EDITS.length, 30);                            // 28, and the labels' two (verification round, Sun 29 Nov 2026)
  assert.doesNotThrow(() => make(src));                      // (make() checks each anchor, in its turn, occurs once)
  assert.throws(() => make(src.replace(`layout(location=3) in vec2 aUV;\nuniform mat4 uProj, uView;`, '')), /vs: attribute/);
  const doubled = src.replace('void main() {\n  vec3 v = normalize(vV);', 'void main() {\n  vec3 v = normalize(vV);\n//void main() {\n  vec3 v = normalize(vV);');
  assert.throws(() => make(doubled), /fs: raw/);
});

test('what the copy adds is there: aY, vY, the field text slot, the field hook, y uploads, the back tone, the read-back', () => {
  const t = fs.readFileSync(TARGET, 'utf8');
  for (const s of [
    'layout(location=4) in vec3 aY;', 'out vec3 vY;', 'vY = aY;', 'in vec3 vY;', '//__FIELD_GLSL__', 'uniform int uField;', 'uniform int uFieldRaw;',
    'if (uField > 0) base = gl_FrontFacing ? fieldBase(vY) : uFieldBack;', "field = null, maxDpr = MAX_DPR, antialias = true",
    "field.init(gl, surfP.prog)", 'fieldOn = !!field.apply(gl, G.surfP.prog)', 'gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 0, 0)',
    'function updatePositions(positions, y = null)', "from '../../../the-folding/src/palette.js'", 'stats.field = fieldOn;',
    // the labels: a pause does not make every spot fresh (verify/jumps label-hop-after-rest), no placing in a pane of no size
    'const afresh = 2 * Math.acos(dot) > 20 * DEG, jump', 'if (!labelLayer || !(cssW > 0 && cssH > 0)) return;',
  ]) assert.ok(t.includes(s), s);
  assert.ok(!t.includes('t0 - lab.lastTime > 250'), 'no fresh choice of every label after a pause of 250 ms');
  // the field is pasted where the shader's declarations end and before the first function, once
  const fs0 = t.slice(t.indexOf('const SURF_FS = `'), t.indexOf('`;', t.indexOf('const SURF_FS = `')));
  assert.equal(fs0.split('//__FIELD_GLSL__').length - 1, 1);
  assert.ok(fs0.indexOf('//__FIELD_GLSL__') < fs0.indexOf('float sqw('));
  // what the shared one-file build refuses (ops.md 1.1): no '<' right before a letter in the shader texts, no address
  for (const name of ['SURF_VS', 'SURF_FS', 'FIELD_NONE']) {
    const a = t.indexOf(`const ${name} = `), text = t.slice(a, t.indexOf(name === 'FIELD_NONE' ? "';" : '`;', a));
    assert.ok(!/<[a-zA-Z]/.test(text), `${name}: '<' before a letter`);
    assert.ok(!/(https?|wss?|ftp):\/\//.test(text), `${name}: an address`);
  }
  assert.ok(!REFUSED.test(t));
});

test('without WebGL the renderer is The Folding\'s stub (ok: false), with the new calls harmless', async () => {
  const { createRenderer } = await import('../src/surface/render3d-field.gen.js');
  const canvas = { getContext() { throw new Error('no WebGL here'); }, width: 0, height: 0, clientWidth: 100, clientHeight: 100 };
  const R = createRenderer(canvas, { field: { glsl: 'vec3 fieldBase(vec3 y) { return y; }\nvec4 fieldRaw(vec3 y, int m) { return vec4(1.0); }' } });
  assert.equal(R.ok, false);
  R.setSurface({ positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]), y: new Float32Array(9) });
  R.updatePositions(new Float32Array(9), new Float32Array(9));
  R.setStyle({ fieldBack: '#ffffff', fieldRaw: 1 });
});
