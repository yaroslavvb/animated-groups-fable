import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, dist, mdot } from '../src/hyp.js';
import { defaultState, geometry, tilesWithin, checkState, pieces, partOf, cloneState, setTwist, setLength } from '../src/tree.js';
import { cut, join, canCut, findArc } from '../src/carve.js';
import { rng, SIGS, randomState } from './support.js';

/** Every copy of every cone point within the distance R of the centre: [[points of feature 0], ...]. */
export function copies(st, R) {
  const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(R + 1.5), { max: 200000 }), out = st.orders.map(() => []);
  for (const t of tiles) for (let i = 0; i < 3; i++) {
    const e = st.pants[t.y][i];
    if (e.f === undefined) continue;
    const p = apply(t.M, geo.hex[t.y].end[i].P);
    if (p[2] > Math.cosh(R)) continue;
    if (!out[e.f].some((q) => dist(p, q) < 1e-6)) out[e.f].push(p);
  }
  return out;
}
/** Is every copy in A (those within the distance Rin of the centre) a copy in B too, and the other way round? (B and A are collected a little further out than Rin, so that a copy at the rim is not missed.) */
export function samePattern(A, B, tol = 1e-6, Rin = Infinity) {
  const zin = Math.cosh(Rin);
  for (const [X, Y, name] of [[A, B, 'before'], [B, A, 'after']]) for (let f = 0; f < X.length; f++) for (const p of X[f]) {
    if (p[2] > zin) continue;
    let best = Infinity;
    for (const q of Y[f]) best = Math.min(best, dist(p, q));
    if (best > tol) return `feature ${f}: a copy ${name} has none within ${tol} (nearest ${best.toExponential(2)})`;
  }
  return null;
}
const pick = (R, list) => list[Math.floor(R() * list.length)];

test('a cut shows a hidden cut where there is one, and does not move the pattern', () => {
  const st = defaultState([3, 3, 3, 3]), before = copies(st, 3.5);
  const r = cut(st, { f: 0 }, { f: 1 });
  assert.equal(r.fresh, false);
  assert.equal(r.st.cuts[r.id].vis, 1);
  assert.equal(samePattern(before, copies(r.st, 3.5), 1e-6, 3.3), null);
  assert.deepEqual(partOf(r.st, r.id).map((s) => s.join('')).sort(), ['01', '23']);
  // the same curve, named by the other pair
  const r2 = cut(st, { f: 2 }, { f: 3 });
  assert.equal(r2.fresh, false);
});

test('a cut round another pair re-cuts the piece and does not move the pattern', () => {
  const R = rng(3);
  for (const orders of [[3, 3, 3, 3], [2, 2, 2, 3], [2, 3, 4, 5], [2, 2, 3, 3]]) {
    for (let trial = 0; trial < 8; trial++) {
      const st = trial === 0 ? defaultState(orders) : randomState(orders, R), before = copies(st, 3.2);
      for (const [a, b] of [[0, 2], [1, 2], [0, 3], [1, 3]]) {
        const r = cut(st, { f: a }, { f: b });
        assert.equal(checkState(r.st), null);
        assert.equal(samePattern(before, copies(r.st, 3.2), 1e-6, 3.0), null, `${orders.join('')} trial ${trial} pair ${a}${b}`);
        const parts = partOf(r.st, r.id).map((s) => s.join('')).sort();
        assert.ok(parts.includes([a, b].sort().join('')), `${orders.join('')}: the cut parts ${parts.join(' | ')}`);
        assert.equal(pieces(r.st).list.length, 2);
      }
    }
  }
});

test('cut after cut, any two ends of any piece, down to pairs of pants', () => {
  const R = rng(17);
  let fresh = 0, shown = 0;
  for (const orders of SIGS) {
    for (let trial = 0; trial < 5; trial++) {
      let st = trial === 0 ? defaultState(orders) : randomState(orders, R, { spread: 0.6 });
      const before = copies(st, 2.6);
      for (let step = 0; step < 12; step++) {
        const P = pieces(st), big = P.list.filter((p) => p.ends.length >= 4);
        if (!big.length) break;
        const piece = pick(R, big), x = pick(R, piece.ends);
        let y = pick(R, piece.ends);
        while (y === x) y = pick(R, piece.ends);
        assert.ok(canCut(st, x, y).ok);
        const r = cut(st, x, y);
        if (r.fresh) fresh++; else shown++;
        assert.equal(checkState(r.st), null);
        assert.equal(pieces(r.st).list.length, P.list.length + 1);
        assert.equal(samePattern(before, copies(r.st, 2.6), 2e-5, 2.4), null, `${orders.join('')} trial ${trial} step ${step}`);
        st = r.st;
      }
      const P = pieces(st);
      assert.ok(P.list.every((p) => p.ends.length === 3), 'all pieces are pairs of pants');
      assert.equal(Object.values(st.cuts).filter((c) => c.vis).length, Math.max(0, orders.length - 3));
    }
  }
  assert.ok(fresh > 20 && shown > 5, `fresh ${fresh}, shown ${shown}`);
});

test('a cut joined and made again is the same cut; sliders after a cut still give a pattern', () => {
  const R = rng(29);
  for (const orders of [[2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6], [3, 3, 3, 3]]) {
    let st = randomState(orders, R);
    const r = cut(st, { f: 0 }, { f: 2 });
    const j = join(r.st, r.id);
    assert.equal(pieces(j).list.length, 1);
    const again = cut(j, { f: 0 }, { f: 2 });
    assert.equal(again.fresh, false);
    assert.equal(again.id, r.id);
    // move the new cut: the state stays a tiling
    st = cloneState(r.st);
    setTwist(st, r.id, 0.3); setLength(st, r.id, st.cuts[r.id].len * 0.8);
    assert.equal(checkState(st), null);
    const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(4));
    assert.ok(tiles.length > 20);
  }
});

test('what cannot be cut is refused with a reason', () => {
  const st = defaultState([2, 3, 7]);
  assert.equal(canCut(st, { f: 0 }, { f: 1 }).ok, false);
  const s4 = cut(defaultState([3, 3, 3, 3]), { f: 0 }, { f: 1 }).st;
  assert.equal(canCut(s4, { f: 0 }, { f: 1 }).ok, false);
  assert.equal(canCut(s4, { f: 0 }, { f: 2 }).ok, false);
  assert.equal(canCut(s4, { f: 0 }, { f: 0 }).ok, false);
});

test('the arc found is the shortest: no copy of the other end is nearer', () => {
  const R = rng(41);
  for (const orders of [[3, 3, 3, 3], [2, 3, 4, 5, 6], [2, 2, 2, 2, 2]]) {
    for (let trial = 0; trial < 6; trial++) {
      const st = randomState(orders, R), all = copies(st, 5);
      const A = findArc(st, { f: 0 }, { f: 2 });
      let best = Infinity;
      for (const q of all[2]) best = Math.min(best, dist(A.a, q));
      assert.ok(Math.abs(best - A.d) < 1e-7, `${orders.join('')}: ${A.d} against ${best}`);
      assert.ok(Math.abs(mdot(A.line, A.line) - 1) < 1e-9);
    }
  }
});

test('extreme shapes: a cut is made exactly or refused, never made with the pattern moved', () => {
  const R = rng(101);
  let made = 0, refused = 0;
  for (const orders of [[2, 3, 4, 5, 6, 7], [4, 2, 2, 2, 3, 2, 5], [3, 3, 3, 3, 3, 3, 3, 3]]) {
    for (let trial = 0; trial < 6; trial++) {
      let st = randomState(orders, R, { spread: 1.1 });
      for (let step = 0; step < 12; step++) {
        const P = pieces(st), big = P.list.filter((p) => p.ends.length >= 4);
        if (!big.length) break;
        const piece = pick(R, big), x = pick(R, piece.ends);
        let y = pick(R, piece.ends);
        while (y === x) y = pick(R, piece.ends);
        const before = copies(st, 2.2);
        let r;
        try { r = cut(st, x, y); } catch (e) { refused++; assert.match(e.message, /too far apart|cannot be made exactly/, e.message); continue; }
        assert.equal(checkState(r.st), null);
        assert.equal(samePattern(before, copies(r.st, 2.2), 1e-3, 2.0), null, `${orders.join('')} trial ${trial} step ${step}`);
        st = r.st; made++;
      }
    }
  }
  assert.ok(made > 30, `made ${made}, refused ${refused}`);
});
