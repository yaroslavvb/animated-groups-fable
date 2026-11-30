// surface-pane.test.js — src/surface/pane.js without a GPU: what it hands the renderer (a spy with createRenderer's
// shape), the field hook it gives it, and the text it pastes into the surface shader.
//   · every corner's vector reaches the renderer as its render vertex's y (float32 of frame.corners), on the first
//     frame (setSurface) and on every later one (updatePositions(P, y)): the field rides the mesh, never a chart;
//   · the solid's mesh is not split (its faces share no vertex); a mesh whose corners disagree is;
//   · the field is printed only with an fd AND a frame that carries y; the fd bound is the one handed to setField;
//   · the shader text obeys the shared build's rules; fieldDecode inverts the shader's 24-bit code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, withNumbers } from '../../pqrs-pillows/src/state.js';
import { createSurfacePane, splitMesh, fieldDecode, borderOf } from '../src/surface/pane.js';
import { createSurfaceModel } from '../src/surface/model.js';
import { fieldData } from '../src/kf/data.js';
import { DEFAULT_LOOK } from '../src/kf/params.js';
// the three letter sequences the publish filter refuses (pqrs-pillows SPEC 1.8), spelled so that this file holds none
const REFUSED = new RegExp(['rec' + 'order', 'rec' + 'ording', 'trans' + 'cript'].join('|'), 'i');

function spyRenderer() {
  const log = { surface: [], update: [], style: [], field: null, lines: 0, markers: 0, renders: 0 };
  const factory = (canvas, opts) => {
    log.field = opts.field;
    return {
      ok: true, canvas, gl: null, stats: { frames: 0 },
      setSurface: (s) => log.surface.push({ positions: Float32Array.from(s.positions), indices: Uint32Array.from(s.indices), y: s.y ? Float32Array.from(s.y) : null }),
      updatePositions: (p, y) => log.update.push({ positions: Float32Array.from(p), y: y ? Float32Array.from(y) : null }),
      setLines: () => { log.lines++; }, setMarkers: () => { log.markers++; }, setFrame: () => {}, setStyle: (s) => log.style.push(s),
      render: () => { log.renders++; }, onChange: () => () => {}, project: () => [0, 0, true], getView: () => ({ az: 0, el: 0, zoom: 1 }),
      setView: () => {}, resetView: () => {}, resize: () => {}, dispose: () => {}, reducedMotion: true, lost: false,
    };
  };
  return { log, factory };
}
const fakeCanvas = () => ({ width: 1000, height: 800, clientWidth: 500, clientHeight: 400, parentElement: null, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 400 }) });
/** A fake WebGL2 context: every call is recorded and returns a dummy. */
function fakeGL() {
  const calls = [];
  const gl = new Proxy({}, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' && /^[A-Z][A-Z_0-9]*$/.test(k) ? 1 : (...a) => { calls.push([k, a]); return {}; }) });
  return { gl, calls };
}
function checkY(rec, fr) {
  // every corner (triangle t, corner c) -> its render vertex's y equals frame.corners there (to float32)
  const idx = rec.indices || rec.idx;
  for (let i = 0; i < idx.length; i++) for (let e = 0; e < 3; e++) {
    const want = Math.fround(fr.corners[3 * i + e]), got = rec.y[3 * idx[i] + e];
    if (got !== want) return `corner ${i}: ${got} != ${want}`;
  }
  return null;
}

test('the vertices carry their pair-frame points, first frame and every frame after; no vertex is split', () => {
  const { log, factory } = spyRenderer(), pane = createSurfacePane(fakeCanvas(), { renderer: factory });
  const sm = createSurfaceModel(), st = withNumbers(stateFor('2345'), { tw: 0.21 });
  sm.set(st);
  const f1 = sm.frame();
  pane.showFrame(f1);
  assert.equal(log.surface.length, 1);
  const first = log.surface[0];
  assert.equal(first.positions.length, f1.positions.length, 'no vertex split');
  assert.equal(checkY(first, f1), null);
  sm.update(withNumbers(st, { tw: 0.26 }), { hold: [st.perm[0], st.perm[1]] });
  const f2 = sm.frame();
  pane.showFrame(f2);
  assert.equal(log.surface.length, 1, 'the mesh is not laid again');
  assert.equal(log.update.length, 1);
  assert.equal(checkY({ indices: first.indices, y: log.update[0].y }, f2), null);
  // the positions follow too (each render vertex at its source vertex, pushed out by the paper's thickness, 0.0015 x the frame's radius)
  const P = log.update[0].positions, puff = 0.0015 * f2.frame.radius;
  for (let i = 0; i < first.indices.length; i++) {
    const k = first.indices[i], v = f2.triangles[i];
    const d = Math.hypot(P[3 * k] - f2.positions[3 * v], P[3 * k + 1] - f2.positions[3 * v + 1], P[3 * k + 2] - f2.positions[3 * v + 2]);
    assert.ok(Math.abs(d - puff) < 1e-5 || d < 1e-5, `corner ${i}: ${d} from its vertex`);
  }
});

test('splitMesh: one render vertex per vertex while its corners agree, two where they part', () => {
  const tri = new Uint32Array([0, 1, 2, 0, 2, 3]);
  const same = new Float64Array([0, 0, 1, 1, 0, 1.5, 0, 1, 1.5, 0, 0, 1, 0, 1, 1.5, 2, 2, 3]);
  const a = splitMesh(4, tri, null, same);
  assert.equal(a.src.length, 4);
  const parted = same.slice(); parted[9] = 0.5;               // vertex 0 has another point in the second triangle
  const b = splitMesh(4, tri, null, parted);
  assert.equal(b.src.length, 5);
  assert.deepEqual(Array.from(b.idx.slice(3)), [3, 2, 4]);
});

test('the field hook: printed only with an fd and a frame that carries y; it binds the fd handed over', () => {
  const { log, factory } = spyRenderer(), pane = createSurfacePane(fakeCanvas(), { renderer: factory });
  const H = log.field;
  assert.ok(H && typeof H.glsl === 'string' && typeof H.init === 'function' && typeof H.apply === 'function');
  const { gl, calls } = fakeGL();
  H.init(gl, {});
  assert.equal(H.apply(gl), false, 'nothing shown yet');
  const sm = createSurfaceModel(), st = stateFor('3333');
  sm.set(st);
  pane.showFrame(sm.frame());
  assert.equal(H.apply(gl), false, 'no fd yet');
  const fd = fieldData(sm.state, DEFAULT_LOOK);
  pane.setField(fd, DEFAULT_LOOK);
  calls.length = 0;
  assert.equal(H.apply(gl), true);
  const units = calls.filter(([k]) => k === 'activeTexture').map(([, a]) => a[0]);
  assert.ok(units.length && units.every((u) => u === 1 + 1), 'texture unit 1 (TEXTURE0 = 1 in the fake, + 1)');
  assert.ok(calls.some(([k, a]) => k === 'texImage2D' && a[6] === 1 && a.includes(fd.tex.data)), 'the fd\'s data uploaded');
  assert.ok(log.style.some((s) => Array.isArray(s.fieldBack) && s.fieldBack.every((x) => x >= 0 && x <= 1)), 'the back tone from the paper');
  pane.showFrame(sm.frame(), { y: null });
  assert.equal(H.apply(gl), false, 'a frame without y: no field');
  pane.setField(null);
  pane.showFrame(sm.frame());
  assert.equal(H.apply(gl), false, 'no fd: no field');
});

test('the shader text: what the shared build refuses is not in it; the 24-bit code round-trips', () => {
  const { log, factory } = spyRenderer();
  createSurfacePane(fakeCanvas(), { renderer: factory });
  const t = log.field.glsl;
  assert.ok(/vec3 fieldBase\(vec3 y\)/.test(t) && /vec4 fieldRaw\(vec3 y, int mode\)/.test(t) && /kfColour\(kfField\(/.test(t));
  assert.ok(!/<[a-zA-Z]/.test(t), "'<' before a letter");
  assert.ok(!/(https?|wss?|ftp):\/\//.test(t), 'an address');
  assert.ok(!REFUSED.test(t));
  for (const v of [-8, -3.25, 0, 1e-6, 0.5, 7.999999]) {
    const u = Math.round(((v + 8) / 16) * 16777215), r = Math.floor(u / 65536), g = Math.floor((u - r * 65536) / 256), b = u - r * 65536 - g * 256;
    assert.ok(Math.abs(fieldDecode(r, g, b, -8, 8) - v) <= 16 / 16777215);
  }
});

test('no crack along a seal: the copies of a point (two faces at a seal, three at a cone point) are pushed out together', () => {
  for (const [sig, tw] of [['3333', 0.17], ['2345', 0.31], ['2222', 0.21], ['3333', 0]]) {
    const { log, factory } = spyRenderer(), pane = createSurfacePane(fakeCanvas(), { renderer: factory });
    const sm = createSurfaceModel();
    sm.set(withNumbers(stateFor(sig), { tw }));
    const f = sm.frame();
    pane.showFrame(f);
    const { positions: P, indices } = log.surface[0], n = f.positions.length / 3, renderOf = new Int32Array(n).fill(-1);
    for (let i = 0; i < indices.length; i++) renderOf[f.triangles[i]] = indices[i];
    const B = borderOf(f.triangles, n);
    assert.ok(B.length > 300, `${sig}: border vertices ${B.length}`);
    let pairs = 0, worst = 0, pushed = 0;
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j];
      if (Math.hypot(f.positions[3 * a] - f.positions[3 * b], f.positions[3 * a + 1] - f.positions[3 * b + 1], f.positions[3 * a + 2] - f.positions[3 * b + 2]) > 1e-6) continue;
      const ra = renderOf[a], rb = renderOf[b];
      worst = Math.max(worst, Math.hypot(P[3 * ra] - P[3 * rb], P[3 * ra + 1] - P[3 * rb + 1], P[3 * ra + 2] - P[3 * rb + 2]));
      pushed = Math.max(pushed, Math.hypot(P[3 * ra] - f.positions[3 * a], P[3 * ra + 1] - f.positions[3 * a + 1], P[3 * ra + 2] - f.positions[3 * a + 2]));
      pairs++;
    }
    assert.ok(pairs >= 192, `${sig} tw ${tw}: twin pairs ${pairs}`);
    assert.ok(worst < 1e-6, `${sig} tw ${tw}: the copies of a seal point stand ${worst} apart`);
    assert.ok(pushed > 1e-4 || tw === 0, `${sig}: still pushed out (${pushed})`);
  }
});
