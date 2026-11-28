// handle-tube.test.js — the tubes of handles and cross-handles are smooth, and stay one mesh while they are zipped. His
// note, Sat 28 Nov 2026, on #sym&k=o*632: "the handle looks a little angular ... improve the rendering so that the curves
// are smooth". Three causes, each held here on the Scene the 3D pane draws (no canvas needed):
//   1. too few rings along the centre line (nine even steps a half: up to 30 degrees from ring to ring at the shoulders);
//   2. on a ball the fillet stood on the flat tangent plane while the ball fell away under it: a ridge round each foot;
//   3. the two halves meet without sharing vertices, so each took its normal from one long last step: a crease at the zip.
// The renderer (render3d.js) shades a triangle flat where a vertex normal strays more than about 20 degrees from the
// triangle's own normal; the checks below use its arithmetic (area-weighted vertex normals).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, tubeStations, TUBE_TURN } from '../src/geo/scene.js';
import { ball, flatPatch, SIZES } from '../src/geo/layouts.js';
import { addTube, addEmpty } from '../src/geo/features.js';
import { buildSurface } from '../src/sym/surface.js';

const DEG = Math.PI / 180;
const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)))));

/** The four tubes of the page, each with the layout it stands on: [name, layout, cross, sites]. */
function tubes() {
  return [
    ['handle on the ball (Symmetries, Tidy surfaces)', ball({ n: 40, aim: [0, 1] }), false],
    ['cross-handle on the ball (Tidy surfaces)', ball({ n: 40, look: 'vertex' }), true],
    ['handle on the patch (Zippers)', flatPatch(2), false],
    ['cross-handle on the patch (Zippers)', flatPatch(2), true],
  ];
}
function build(L, cross, { progress = () => 1, open = null, endA = null, endB = null } = {}) {
  const S = new Scene();
  if (L.sites.length === 12) for (let s = 2; s < 12; s++) addEmpty(S, L, s);
  const tube = addTube(S, L, 0, 1, { cross, progress, open, endA, endB });
  S.finish();
  return { S, tube };
}
function vertexNormals(P, I) {
  const N = new Float64Array(P.length);
  for (let j = 0; j < I.length; j += 3) {
    const a = 3 * I[j], b = 3 * I[j + 1], c = 3 * I[j + 2];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const k of [a, b, c]) { N[k] += n[0]; N[k + 1] += n[1]; N[k + 2] += n[2]; }
  }
  return N;
}
const faceNormal = (P, I, j) => {
  const a = 3 * I[j], b = 3 * I[j + 1], c = 3 * I[j + 2];
  const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
};
const tubeVertexSet = (tube) => { const v = new Set(); for (const h of [tube.halfA, tube.halfB]) for (let k = 1; k <= h.m; k++) for (let c = 0; c < h.n; c++) v.add(h.ring(k, c)); return v; };

test('a tube\'s rings follow its bend: at most 5 degrees from ring to ring beyond the fillet, steps that change gently, a short last one', () => {
  for (const [name, L, cross] of tubes()) {
    const { tube } = build(L, cross), R = L.R || 1, f = SIZES.f * R, rt = SIZES.rt * R, nf = 6;
    for (const from of ['A', 'B']) {
      const w = tubeStations(tube.curve, { from, meet: tube.meet, f, rt });
      const half = from === 'A' ? tube.meet : tube.curve.length - tube.meet, L0 = tube.curve.length;
      const sig = w.map((x) => x * half), at = (s) => tube.curve.at(from === 'A' ? s : L0 - s);
      assert.equal(w[0], 0); assert.equal(w[w.length - 1], 1);
      for (let k = 1; k < w.length; k++) assert.ok(w[k] > w[k - 1], `${name} ${from}: rings in order`);
      let worst = 0, ratio = 0;
      for (let k = nf; k < w.length - 1; k++) {
        worst = Math.max(worst, angle(at(sig[k]).t, at(sig[k + 1]).t));
        assert.ok(sig[k + 1] - sig[k] <= 0.5 * rt + 1e-9, `${name} ${from}: no step longer than half the tube's radius`);
        if (k > nf) ratio = Math.max(ratio, (sig[k + 1] - sig[k]) / (sig[k] - sig[k - 1]), (sig[k] - sig[k - 1]) / (sig[k + 1] - sig[k]));
      }
      assert.ok(worst <= TUBE_TURN * 1.02, `${name} ${from}: the centre line turns ${(worst / DEG).toFixed(2)} degrees between two rings`);
      assert.ok(ratio < 1.45, `${name} ${from}: neighbouring steps differ by a factor ${ratio.toFixed(2)}`);
      // the last step, at the zip, is short: at most half of what the bend and the tube's radius would allow there
      const n = sig.length - 1, last = sig[n] - sig[n - 1], lastTurn = angle(at(sig[n - 1]).t, at(sig[n]).t);
      assert.ok(last <= 0.25 * rt + 1e-9 && lastTurn <= 0.5 * TUBE_TURN, `${name} ${from}: the last step is ${last.toFixed(3)} long and turns ${(lastTurn / DEG).toFixed(2)} degrees`);
    }
  }
});

test('no triangle of a tube is shaded flat: every vertex normal within 15 degrees of the faces round it', () => {
  // Before: up to 26 degrees on the ball's handle (160 triangles partly flat-shaded), 43 on its cross-handle (80 flat).
  for (const [name, L, cross] of tubes()) {
    const { S, tube } = build(L, cross), P = S.positions, I = S.indices, N = vertexNormals(P, I), mine = tubeVertexSet(tube);
    let worst = 0;
    for (let j = 0; j < I.length; j += 3) {
      if (!mine.has(I[j]) && !mine.has(I[j + 1]) && !mine.has(I[j + 2])) continue;
      const fn = faceNormal(P, I, j);
      if (Math.hypot(...fn) < 1e-14) continue;
      for (const v of [I[j], I[j + 1], I[j + 2]]) { const a = angle([N[3 * v], N[3 * v + 1], N[3 * v + 2]], fn); worst = Math.max(worst, Math.min(a, Math.PI - a)); }
    }
    assert.ok(worst < 15 * DEG, `${name}: a vertex normal strays ${(worst / DEG).toFixed(1)} degrees from a face it touches`);
  }
});

test('the zip leaves no crease: the two halves end on the same points, with normals within 3 degrees', () => {
  // Before: 5.7 degrees on the ball's handle, 13 to 16 on the cross-handles.
  for (const [name, L, cross] of tubes()) {
    const { S, tube } = build(L, cross), P = S.positions, N = vertexNormals(P, S.indices), n = tube.halfA.n;
    let gap = 0, worst = 0;
    for (let c = 0; c < n; c++) {
      const a = tube.halfA.end(c);
      let b = -1, bd = Infinity;
      for (let q = 0; q < n; q++) { const i = tube.halfB.end(q), d = Math.hypot(P[3 * a] - P[3 * i], P[3 * a + 1] - P[3 * i + 1], P[3 * a + 2] - P[3 * i + 2]); if (d < bd) { bd = d; b = i; } }
      gap = Math.max(gap, bd);
      const t = angle([N[3 * a], N[3 * a + 1], N[3 * a + 2]], [N[3 * b], N[3 * b + 1], N[3 * b + 2]]);
      worst = Math.max(worst, Math.min(t, Math.PI - t));
    }
    assert.ok(gap < 1e-9, `${name}: the halves meet (gap ${gap})`);
    assert.ok(worst < 3 * DEG, `${name}: the normals jump ${(worst / DEG).toFixed(1)} degrees across the zip`);
  }
});

test('on a ball the tube meets the sheet without a ridge: its first step leaves the hole\'s rim along the ball', () => {
  // Before: the fillet stood on the tangent plane, 0.026 above the hole's rim on the unit ball, and its first step rose
  // at about 50 degrees from the ball's surface; now it leaves at the fillet's first 15 degrees or so.
  for (const [name, L, cross] of tubes().filter((t) => t[1].sites.length === 12)) {
    const { S, tube } = build(L, cross), P = S.positions, I = S.indices, n = tube.halfA.n;
    const pt = (i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    for (const [h, site] of [[tube.halfA, L.sites[0].site], [tube.halfB, L.sites[1].site]]) {
      let worst = 0;
      for (let c = 0; c < n; c++) {
        const rim = pt(h.ring(0, c)), up = sub(pt(h.ring(1, c)), rim);
        // the ball's tangent plane at the rim point: its normal is the direction from the ball's centre (a cross-handle's
        // second half leaves into the ball: below the plane, as much as the first rises above it)
        const out = sub(rim, site.c), lift = Math.PI / 2 - angle(up, out);
        worst = Math.max(worst, Math.abs(lift));
      }
      assert.ok(worst < 22 * DEG, `${name}: the first step leaves the ball at ${(worst / DEG).toFixed(1)} degrees`);
    }
  }
});

test('a zip only moves vertices: the same mesh from open to shut, and every point finite on the way', () => {
  for (const [name, L, cross] of tubes()) {
    let u = 0, o = 0.3;
    const { S } = build(L, cross, { progress: () => u, open: () => o });
    const count = S.count, tris = Uint32Array.from(S.indices);
    for (const [uu, oo] of [[0, 0.3], [0, 1], [0.2, 1], [0.5, 1], [0.8, 1], [0.97, 1], [1, 1]]) {
      u = uu; o = oo;
      const P = S.update();
      assert.equal(S.count, count);
      for (let i = 0; i < P.length; i++) assert.ok(Number.isFinite(P[i]), `${name}: a point at progress ${uu}`);
    }
    assert.deepEqual(S.indices, tris, `${name}: the triangles never change`);
    // the same tube built at another moment has as many rings: the count follows from the curve, not the moment
    const again = build(L, cross, { progress: () => 0.4 });
    assert.equal(again.S.count, count, `${name}: as many vertices whenever it is built`);
  }
});

test('a gaping zip (eyelets, Figures 8.8 and 8.9) still builds a whole tube', () => {
  const L = ball({ n: 40, look: 'vertex' }), n = L.n, gap = 0.18, delta = Math.PI * gap, back = 0.075;
  const endOf = (c) => {
    const fc = c / n;
    if (Math.abs(fc - 0.5) < gap / 2) { const v = (fc - (0.5 - gap / 2)) / gap; return { psi: Math.PI - delta + 2 * delta * v, back: back * Math.sin(Math.PI * v) }; }
    const v = (((fc - (0.5 + gap / 2)) % 1) + 1) % 1 / (1 - gap);
    return { psi: Math.PI + delta + v * (2 * Math.PI - 2 * delta), back: 0 };
  };
  for (const cross of [false, true]) {
    let u = 0;
    const { S } = build(L, cross, { progress: () => u, endA: endOf, endB: endOf });
    for (const uu of [0, 0.5, 1]) { u = uu; const P = S.update(); for (let i = 0; i < P.length; i++) assert.ok(Number.isFinite(P[i])); }
  }
});

test('the Symmetries tab\'s surfaces with handles build whole', () => {
  const sigs = { o: [{ t: 'o' }], oo: [{ t: 'o' }, { t: 'o' }], ooo: [{ t: 'o' }, { t: 'o' }, { t: 'o' }], o2: [{ t: 'o' }, { t: 'cone', n: 2 }], 'o*632': [{ t: 'o' }, { t: 'star', corners: [6, 3, 2] }], 'o*': [{ t: 'o' }, { t: 'star', corners: [] }], ox: [{ t: 'o' }, { t: 'x' }], 'oo*2': [{ t: 'o' }, { t: 'o' }, { t: 'star', corners: [2] }] };
  for (const [k, parts] of Object.entries(sigs)) {
    const { scene } = buildSurface(parts), { positions, indices } = scene.finish();
    for (let i = 0; i < positions.length; i++) assert.ok(Number.isFinite(positions[i]), `${k}: a point`);
    for (let i = 0; i < indices.length; i++) assert.ok(indices[i] < positions.length / 3, `${k}: an index`);
  }
});
