// mirrors.test.js — surfaces with mirrors (his ask, Sun 29 Nov 2026: "also support handles and mirrors").
// A mirror is a closed geodesic the surface ends at: a cut with one side, a length and no twist, there from the start,
// and a feature like a cone point. The pattern is reflected in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, inv, mdot, fromDisc, dist, det, reflect, TAU } from '../src/hyp.js';
import { defaultState, geometry, tilesWithin, checkState, pieces, reroot, keyOf, partKeys, isMirror, MIRROR0 } from '../src/tree.js';
import { cut, join } from '../src/carve.js';
import { makeModel, parseSignature, featuresOf, cutsOf, piecesOf, doCut, setLen, setTw, encode, decode, sigText } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { build, planCut, retarget, pose } from '../src/figure.js';
import { rng } from './support.js';

const SURF = [[[3, 3], 0, 1], [[3, 3, 3], 0, 1], [[2, 3], 0, 2], [[], 1, 1], [[2, 2, 2], 0, 1], [[3], 1, 1], [[], 0, 3], [[2, 3, 4, 5], 0, 1]];
const nameOf = ([orders, H, B]) => 'o'.repeat(H) + orders.join('') + '*'.repeat(B);

test('signatures with mirrors: a * each; a mirror with corners is not built, a flat one is refused', () => {
  assert.deepEqual(parseSignature('33*'), { orders: [3, 3], handles: 0, mirrors: [[]] });
  assert.deepEqual(parseSignature('o ∗'), { orders: [], handles: 1, mirrors: [[]] });
  assert.deepEqual(parseSignature('23**'), { orders: [2, 3], handles: 0, mirrors: [[], []] });
  assert.match(parseSignature('3*3').error, /crown/);
  assert.match(parseSignature('22*').error, /not hyperbolic/);
  assert.match(parseSignature('**').error, /three features/);
  assert.match(parseSignature('3*o').error, /handles first/);
  assert.equal(sigText(makeModel(parseSignature('o3*'))), 'o3*');
});

test('a surface with mirrors tiles the plane once, half of it in mirror images', () => {
  const R = rng(7);
  for (const [orders, H, B] of SURF) {
    for (let trial = 0; trial < 3; trial++) {
      const st = defaultState(orders, H, B);
      if (trial) for (const c of Object.values(st.cuts)) { c.len = 1 + 3 * R(); if (c.mir === undefined) c.tw = R() - 0.5; }
      reroot(st);
      assert.equal(checkState(st), null, nameOf([orders, H, B]));
      for (const c of Object.values(st.cuts)) if (c.mir !== undefined) assert.ok(c.vis && c.tw === 0);
      const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(4.6));
      assert.ok(tiles.some((t) => (det(t.M) > 0) !== (t.par === 0)), 'some tiles are mirror images');
      assert.ok(det(st.view) > 0, 'the view itself is a motion');
      for (let q = 0; q < 40; q++) {
        const r = 0.8 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        let inside = 0, edge = false;
        for (const t of tiles) { const Hx = geo.hex[t.y]; if (Hx.flat) continue; const loc = apply(inv(t.M), x); let m = -Infinity; for (const s of Hx.sides) m = Math.max(m, mdot(loc, s.n)); if (m < -1e-7) inside++; else if (m < 1e-7) edge = true; }
        if (!edge) assert.equal(inside, 1, `${nameOf([orders, H, B])} trial ${trial}: a point lies in ${inside} tiles`);
      }
    }
  }
});

test('the pattern is reflected in every mirror: each copy of a cone point has its mirror image, of the other hand', () => {
  for (const sig of ['333*', '23**', '2345*']) {
    const m = makeModel(parseSignature(sig)), sc = scene(m, 5.4), mirrors = sc.lines.filter((l) => l.mirror);
    assert.ok(mirrors.length >= 2, sig + ': mirror lines near the centre');
    assert.ok(sc.cones.some((c) => det(c.T) < 0) && sc.cones.some((c) => det(c.T) > 0), 'copies of both hands');
    let checked = 0;
    for (const l of mirrors) {
      const Rf = reflect(l.n);
      for (const c of sc.cones) {
        const q = apply(Rf, c.p);
        if (c.p[2] > Math.cosh(2.6) || q[2] > Math.cosh(4.8)) continue;       // (both well inside what the scene lists)
        const twin = sc.cones.find((d) => d.f === c.f && dist(d.p, q) < 1e-5);
        assert.ok(twin, `${sig}: a copy of cone point ${c.f} has no mirror image`);
        assert.ok(det(twin.T) * det(c.T) < 0 || dist(c.p, q) < 1e-6, 'and the image is of the other hand');
        checked++;
      }
    }
    assert.ok(checked >= 1, sig + ': copies near the centre to look at');
  }
});

test('a mirror is a feature: cut round it and anything else; no cut moves the pattern; it has a length, no twist, and stays', () => {
  let made = 0;
  for (const [orders, H, B] of SURF) {
    const st = reroot(defaultState(orders, H, B)), ends = pieces(st).list[0].ends;
    if (ends.length < 4) continue;
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      const r = cut(st, ends[i], ends[j]);
      assert.equal(checkState(r.st), null);
      if (r.fresh) assert.ok(r.slip < 1e-6, `${nameOf([orders, H, B])} ${keyOf(ends[i])} ${keyOf(ends[j])}: the pattern slips by ${r.slip}`);
      for (const [id, c] of Object.entries(r.st.cuts)) if (c.mir !== undefined) { assert.equal(c.tw, 0); assert.ok(join(r.st, id).cuts[id].vis, 'a mirror cannot be joined away'); }
      made++;
    }
  }
  assert.ok(made > 30, String(made));
  const m = makeModel(parseSignature('333*'));
  assert.deepEqual(featuresOf(m).map((x) => [x.key, x.name, x.kind]), [['f0', 'P3', 'cone'], ['f1', 'Q3', 'cone'], ['f2', 'R3', 'cone'], ['c1', '∗', 'mirror']]);
  assert.deepEqual(cutsOf(m).map((c) => [c.id, c.mir, c.len, c.sides]), [[1, 0, MIRROR0, [['c1'], []]]]);
  const r = doCut(m, { f: 0 }, { c: 1 });
  assert.deepEqual(cutsOf(m).find((c) => c.id === r.id).sides.map((s) => s.join()).sort(), ['f0,c1', 'f1,f2']);
  setTw(m, 1, 0.3); setLen(m, 1, 3.1);
  assert.equal(cutsOf(m)[0].tw, 0, 'a mirror takes no twist');
  const back = decode(encode(m));
  assert.equal(encode(back), encode(m));
  assert.ok(/_m0/.test(encode(m)) && isMirror(back.st, 1) && Math.abs(back.st.cuts[1].len - 3.1) < 1e-4);
});

test('the figure: a mirror is a neck that leads nowhere; a cut round it and a cone point parts the ball like any other', () => {
  const viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const m = makeModel(parseSignature('333*'));
  let L = build(viewOf(m)), P = pose(L, viewOf(m));
  assert.equal(P.pieces.length, 1);
  assert.deepEqual(P.pieces[0].ends.map((e) => e.kind).sort(), ['mirror', 'spike', 'spike', 'spike']);
  const r = doCut(m, { f: 0 }, { c: 1 }), view = viewOf(m), phases = planCut(L, view, { x: 'f0', y: 'c1', id: r.id });
  L = retarget(phases[phases.length - 1].to, view); P = pose(L, view);
  assert.equal(P.pieces.length, 2);
  const withMirror = P.pieces.find((p) => p.ends.some((e) => e.kind === 'mirror'));
  assert.deepEqual(withMirror.ends.map((e) => e.kind).sort(), ['mirror', 'neck', 'spike']);
  const before = withMirror.ends.find((e) => e.kind === 'mirror').rimR;
  setLen(m, 1, 5);
  const P2 = pose(retarget(L, viewOf(m)), viewOf(m));
  assert.ok(P2.pieces.find((p) => p.ends.some((e) => e.kind === 'mirror')).ends.find((e) => e.kind === 'mirror').rimR > before, 'a longer mirror is a wider neck');
});
