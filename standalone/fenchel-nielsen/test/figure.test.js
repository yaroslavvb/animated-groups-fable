import test from 'node:test';
import assert from 'node:assert/strict';
import { build, planCut, planJoin, retarget, mix, pose, lensAt, bodyR, V, GAP, Q2 } from '../src/figure.js';
import { makeModel, cutsOf, piecesOf, doCut, doJoin, setTw } from '../src/model.js';
import { rng } from './support.js';

const viewOf = (m) => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
const keyOf = (e) => (e.f !== undefined ? 'f' + e.f : 'c' + e.c);
/** Where every spike's tip and every rim is, by key (a rim: of each side). */
function marks(P) { const out = {}; for (const p of P.pieces) for (const e of p.ends) { if (e.kind === 'spike') out[e.key] = e.tip; else out[e.key + '@' + p.id] = e.rimC; } return out; }
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the two balls of a pinch are one ball at the start and two open necks at the end', () => {
  for (const [RX, alpha, Rc, Ro] of [[1.14, 0.9, 0.94, 0.94], [1.34, 0.85, 0.94, 1.24], [1.04, 1.4, 0.94, 0.94]]) {
    const a = lensAt(0, { RX, alpha }, Rc, Ro, 0.3), b = lensAt(1, { RX, alpha }, Rc, Ro, 0.3);
    assert.ok(Math.abs(a.rc - RX) < 1e-12 && Math.abs(a.ro - RX) < 1e-12 && Math.abs(a.ycap + a.xoth) < 1e-12 && a.gap === 0);
    assert.ok(Math.abs(a.rim - RX * Math.sin(alpha)) < 1e-9);
    assert.ok(Math.abs(b.rc - Rc) < 1e-12 && Math.abs(b.ro - Ro) < 1e-12 && Math.abs(b.rim - 0.3) < 1e-9 && Math.abs(b.gap - GAP) < 1e-12);
    assert.ok(Math.abs(b.ycap - Math.sqrt(Rc * Rc + Q2)) < 1e-12 && Math.abs(b.xoth - Math.sqrt(Ro * Ro + Q2)) < 1e-12);
    let prev = -1;
    for (let s = 0; s <= 1.0001; s += 0.02) { const l = lensAt(s, { RX, alpha }, Rc, Ro, 0.3), D = l.ycap + l.xoth; assert.ok(D >= prev - 1e-9, 'the two move apart, never back'); prev = D; assert.ok(l.rc > 0.5 && l.ro > 0.5 && Number.isFinite(l.rim)); }
  }
});

test('a figure is built for any state, flat when every twist is 0', () => {
  for (const sig of [[3, 3, 3, 3], [2, 2, 2, 2], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6, 7, 8, 9]]) {
    const m = makeModel(sig), L = build(viewOf(m)), P = pose(L, viewOf(m));
    assert.equal(P.pieces.length, 1);
    assert.equal(P.pieces[0].ends.length, sig.length);
    for (const e of P.pieces[0].ends) assert.ok(Math.abs(e.dir[1]) < 1e-12, 'in the plane of the ring');
    // no two feet overlap
    const es = P.pieces[0].ends;
    for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) assert.ok(Math.acos(Math.max(-1, Math.min(1, V.dot(es[i].dir, es[j].dir)))) > es[i].th0 + es[j].th0 - 1e-9);
  }
});

test('a cut starts as the same picture and ends at rest; so does a join', () => {
  const R = rng(9);
  for (const sig of [[3, 3, 3, 3], [2, 2, 2, 2], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6]]) {
    const m = makeModel(sig);
    let L = build(viewOf(m));
    for (let step = 0; step < 6; step++) {
      const big = piecesOf(m).filter((p) => p.ends.length >= 4);
      if (!big.length) break;
      const piece = big[Math.floor(R() * big.length)], x = piece.ends[Math.floor(R() * piece.ends.length)];
      let y = piece.ends[Math.floor(R() * piece.ends.length)];
      while (y === x) y = piece.ends[Math.floor(R() * piece.ends.length)];
      const before = viewOf(m), P0 = pose(L, before);
      const r = doCut(m, x, y);
      if (step === 1) setTw(m, r.id, 0.17);
      const view = viewOf(m), phases = planCut(L, view, { x: keyOf(x), y: keyOf(y), id: r.id });
      // every phase starts where the one before ended (as a picture), and the first starts at the picture before
      let last = marks(P0);
      for (const ph of phases) {
        const a = marks(pose(mix(ph.from, ph.to, 0), view));
        for (const k of Object.keys(last)) {
          const kk = a[k] ? k : Object.keys(a).find((q) => q.split('@')[0] === k.split('@')[0] && far(a[q], last[k]) < 1e-6);
          if (k.startsWith('f')) assert.ok(far(a[k], last[k]) < 1e-6, `${sig.join('')} step ${step}: spike ${k} jumps by ${far(a[k], last[k]).toFixed(4)} at a phase's start`);
          else assert.ok(kk, `${sig.join('')} step ${step}: rim ${k} jumps at a phase's start`);
        }
        for (let t = 0; t <= 1; t += 0.1) { const P = pose(mix(ph.from, ph.to, t), view); for (const p of P.pieces) { assert.ok(Number.isFinite(p.R + p.c[0] + p.c[1] + p.c[2]) && p.R > 0.4); for (const e of p.ends) assert.ok(Number.isFinite(e.dir[0]) && (e.kind === 'spike' || Number.isFinite(e.rimH + e.rimR + e.thB))); } }
        last = marks(pose(mix(ph.from, ph.to, 1), view));
      }
      L = phases[phases.length - 1].to;
      const fresh = pose(build(view), view), rest = pose(retarget(L, view), view);
      assert.equal(rest.pieces.length, fresh.pieces.length);
      assert.equal(rest.pieces.length, view.pieces.length);
      for (const p of rest.pieces) assert.ok(Math.abs(p.R - bodyR(p.ends.length)) < 1e-9, 'every piece has come to its size');
    }
    // join everything back, newest first
    for (const c of cutsOf(m).slice().reverse()) {
      const before = viewOf(m), P0 = marks(pose(L, before));
      doJoin(m, c.id);
      const view = viewOf(m), phases = planJoin(L, before, c.id);
      const a = marks(pose(mix(phases[0].from, phases[0].to, 0), before));
      for (const k of Object.keys(P0)) if (k.startsWith('f')) assert.ok(far(a[k], P0[k]) < 1e-6);
      const mid0 = marks(pose(mix(phases[0].from, phases[0].to, 1), before)), mid1 = marks(pose(mix(phases[1].from, phases[1].to, 0), view));
      for (const k of Object.keys(mid1)) if (k.startsWith('f')) assert.ok(far(mid0[k], mid1[k]) < 1e-6, `${sig.join('')}: joining ${c.id}: spike ${k} jumps by ${far(mid0[k], mid1[k]).toFixed(4)} as the two become one`);
      L = phases[1].to;
      assert.equal(Object.keys(L.pieces).length, view.pieces.length);
    }
    assert.equal(Object.keys(L.pieces).length, 1);
  }
});
