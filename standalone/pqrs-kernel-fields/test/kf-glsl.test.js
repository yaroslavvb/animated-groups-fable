// kf-glsl.test.js — the shader text and the core's sources pass the shared one-file build's rules
// (classification-of-surfaces/build.mjs; S/understand/ops.md 1.1): no '<' directly before a letter, no address, none of
// the three letter sequences the publish filter refuses; every name of KF_GLSL starts with kf (macros KF_).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { KF_GLSL, kfLocations } from '../src/kf/glsl.js';

const DIR = new URL('../src/kf/', import.meta.url);
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js'));
const BANNED = ['rec' + 'order', 'rec' + 'ording', 'trans' + 'cript'];

test('the core sources: no "<" before a letter, no address, none of the refused sequences', () => {
  assert.deepEqual(files.sort(), ['colour.js', 'data.js', 'glsl.js', 'group.js', 'layer.js', 'params.js']);
  for (const f of files) {
    const text = fs.readFileSync(new URL(f, DIR), 'utf8');
    const lt = text.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /<[A-Za-z]/.test(l));
    assert.deepEqual(lt, [], `${f}: '<' before a letter`);
    assert.ok(!/(https?|wss?|ftp):\/\//i.test(text), `${f}: an address`);
    for (const b of BANNED) assert.ok(!text.toLowerCase().includes(b), `${f}: ${b}`);
  }
});

test('KF_GLSL: its own precision, kfData, kfField / kfColour / kfPaper, and only kf names', () => {
  assert.ok(!/#version/.test(KF_GLSL));
  assert.match(KF_GLSL, /uniform highp sampler2D kfData;/);
  for (const sig of [/vec2 kfField\(vec3 p\)/, /vec3 kfColour\(vec2 F\)/, /vec3 kfPaper\(\)/, /vec2 kfFieldFold\(vec2 w\)/]) assert.match(KF_GLSL, sig);
  // top-level names only (unindented lines): uniforms and functions; locals inside functions are scoped
  const declared = [...KF_GLSL.matchAll(/^(?:uniform\s+(?:highp\s+)?\w+|vec[234]|float|int|void|ivec2|mat[23])\s+([A-Za-z_]\w*)\s*[([;]/gm)].map((m) => m[1]);
  assert.ok(declared.length > 20);
  for (const n of declared) assert.match(n, /^kf/, n);
  for (const m of KF_GLSL.matchAll(/#define\s+(\w+)/g)) assert.match(m[1], /^KF_/);
  const fake = { getUniformLocation: (p, n) => n };
  const locs = kfLocations(fake, null);
  for (const n of [...KF_GLSL.matchAll(/uniform\s+(?:highp\s+)?\w+\s+(\w+)/g)].map((m) => m[1])) assert.ok(n in locs, `kfLocations misses ${n}`);
});
