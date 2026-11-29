import test from 'node:test';
import assert from 'node:assert/strict';
import { mul, mulAll, apply, inv, I3, matDiff, dist, turnAbout, mdot, fromDisc, det, ORIGIN, TAU } from '../src/hyp.js';
import { hexagon, glue, seamLength, thirdFrom } from '../src/pants.js';
import { defaultState, geometry, tilesWithin, conePoint, checkState, pieces, areaOf, locate, reroot, setLength, setTwist, partOf } from '../src/tree.js';
import { rng, SIGS, randomState, randomTree } from './support.js';

const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test('a hexagon closes: its three motions multiply to nothing, and are what they should be', () => {
  const cases = [[{ cone: 3 }, { cone: 3 }, { cuff: 2.6 }], [{ cone: 2 }, { cone: 2 }, { cuff: 1.7 }], [{ cuff: 1.2 }, { cone: 5 }, { cuff: 3.1 }], [{ cuff: 2 }, { cuff: 0.8 }, { cuff: 4 }], [{ cone: 2 }, { cone: 3 }, { cone: 7 }], [{ cuff: 2.2 }, { cone: 2 }, { cone: 2 }], [{ cone: 2 }, { cuff: 1.1 }, { cone: 9 }]];
  for (const ends of cases) {
    const H = hexagon(ends);
    assert.ok(matDiff(mulAll(H.gen[0], H.gen[1], H.gen[2]), I3) < 1e-9, 'product of the three');
    for (let i = 0; i < 3; i++) {
      const tr = H.gen[i][0] + H.gen[i][4] + H.gen[i][8];
      assert.ok(Math.abs(det(H.gen[i]) - 1) < 1e-9);
      if (ends[i].cone) { assert.ok(near(tr, 1 + 2 * Math.cos(TAU / ends[i].cone), 1e-9), 'a turn by 2 pi / p'); assert.ok(dist(apply(H.gen[i], H.end[i].P), H.end[i].P) < 1e-7); assert.ok(matDiff(H.gen[i], turnAbout(H.end[i].P, TAU / ends[i].cone)) < 1e-8, 'counter-clockwise'); }
      else { assert.ok(near(tr, 1 + 2 * Math.cosh(ends[i].cuff), 1e-7 * Math.cosh(ends[i].cuff)), 'a slide by the length'); assert.ok(near(dist(H.end[i].a, H.end[i].b), ends[i].cuff / 2, 1e-9), 'a side is half the cuff'); }
    }
    // every corner is inside every side
    for (const v of H.verts) for (const s of H.sides) assert.ok(mdot(v, s.n) < 1e-9);
  }
});

test('the seam between two ends and the third end determine each other', () => {
  const a = { cone: 3 }, b = { cuff: 1.4 }, c = { cuff: 2.9 };
  for (const [x, y, z] of [[a, b, c], [b, c, a], [a, a, c], [{ cone: 2 }, { cone: 2 }, c]]) {
    const d = seamLength(x, y, z), t = thirdFrom(x, y, d);
    assert.ok(near(t, z.cone ? Math.cos(Math.PI / z.cone) : Math.cosh(z.cuff / 2), 1e-9));
  }
});

test('a twist does not depend on the side it is seen from', () => {
  const A = hexagon([{ cone: 3 }, { cuff: 2.1 }, { cone: 4 }]), B = hexagon([{ cuff: 2.1 }, { cuff: 1.3 }, { cone: 2 }]);
  for (const tw of [0, 0.2, -0.37, 0.5]) assert.ok(matDiff(mul(glue(A, 1, B, 0, tw), glue(B, 0, A, 1, tw)), I3) < 1e-9);
});

test('the default shape is the double of a polygon: the turns about its corners multiply to nothing', () => {
  for (const orders of SIGS) {
    const st = defaultState(orders);
    assert.equal(checkState(st), null);
    const geo = geometry(st);
    let P = I3;
    for (let f = 0; f < orders.length; f++) P = mul(P, turnAbout(conePoint(geo, f), TAU / orders[f]));
    assert.ok(matDiff(P, I3) < 1e-7, orders.join('') + ': ' + matDiff(P, I3));
  }
});

test('the default 3333 has the cut of Two features, two handles: 2.634', () => {
  const st = defaultState([3, 3, 3, 3]);
  assert.ok(near(st.cuts[1].len, 2.6339, 2e-4), String(st.cuts[1].len));
});

test('the hexagons tile: every point of the plane lies in exactly one', () => {
  const R = rng(11);
  for (const orders of SIGS) {
    for (let trial = 0; trial < 6; trial++) {
      const st = trial === 0 ? defaultState(orders) : randomState(orders, R);
      assert.equal(checkState(st), null);
      const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(5.2));
      for (let q = 0; q < 60; q++) {
        const r = 0.85 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        let inside = 0, edge = false;
        for (const t of tiles) {
          const H = geo.hex[t.y];
          if (H.flat) continue;
          const loc = apply(inv(t.M), x);
          let m = -Infinity;
          for (const s of H.sides) m = Math.max(m, mdot(loc, s.n));
          if (m < -1e-7) inside++; else if (m < 1e-7) edge = true;
        }
        if (!edge) assert.equal(inside, 1, `${orders.join('')} trial ${trial}: a point lies in ${inside} tiles`);
      }
    }
  }
});

test('re-rooting and moving a coordinate keep what they promise', () => {
  const R = rng(5);
  for (const orders of [[3, 3, 3, 3], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6]]) {
    const st = randomState(orders, R);
    const before = geometry(st), pts = orders.map((_, f) => conePoint(before, f));
    reroot(st);
    const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(6));
    // every old cone point is still a cone point of the same feature
    for (let f = 0; f < orders.length; f++) {
      const h = geo.home[f];
      let best = Infinity;
      for (const t of tiles) if (t.y === h.y) best = Math.min(best, dist(apply(t.M, geo.hex[h.y].end[h.i].P), pts[f]));
      assert.ok(best < 1e-7, 'feature ' + f + ' moved by ' + best);
    }
    const root = locate(geo, ORIGIN);
    assert.ok(root && root.y === st.root);
    // a length change with the cut on the standing pants keeps the cut's line
    const c = st.pants[st.root].find((e) => e.c !== undefined);
    if (c) {
      const i = st.pants[st.root].findIndex((e) => e.c === c.c);
      const K0 = mul(st.view, geo.hex[st.root].end[i].K);
      setLength(st, c.c, st.cuts[c.c].len * 1.2);
      const g2 = geometry(st);
      assert.ok(matDiff(mul(st.view, g2.hex[st.root].end[i].K), K0) < 1e-8);
    }
  }
});

test('pieces and parts', () => {
  const st = defaultState([2, 2, 2, 2, 2, 2]);
  assert.equal(pieces(st).list.length, 1);
  assert.equal(pieces(st).list[0].ends.length, 6);
  st.cuts[1].vis = 1; st.cuts[3].vis = 2;
  const P = pieces(st);
  assert.equal(P.list.length, 3);
  assert.deepEqual(P.list.map((p) => p.ends.length).sort(), [3, 3, 4]);
  assert.deepEqual(partOf(st, 2), [[0, 1, 2], [3, 4, 5]]);
  assert.ok(Math.abs(areaOf([3, 3, 3, 3]) - (4 * Math.PI) / 3) < 1e-12);
});

test('any tree of pants tiles, whatever its shape and the order of its ends', () => {
  const R = rng(77);
  let threeCuffs = 0;
  for (const orders of [[3, 3, 3, 3], [2, 3, 4, 5, 6], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6, 7], [3, 2, 3, 2, 3, 2, 3], [4, 4, 4, 4, 4, 4, 4, 4]]) {
    for (let trial = 0; trial < 8; trial++) {
      const st = randomTree(orders, R);
      if (checkState(st)) continue;
      if (st.pants.some((p) => p.every((e) => e.c !== undefined))) threeCuffs++;
      reroot(st);
      const geo = geometry(st), tiles = tilesWithin(geo, Math.cosh(5.5), { max: 200000 });
      for (let q = 0; q < 40; q++) {
        const r = 0.8 * Math.sqrt(R()), a = TAU * R(), x = fromDisc(r * Math.cos(a), r * Math.sin(a));
        let inside = 0, edge = false;
        for (const t of tiles) {
          const H = geo.hex[t.y];
          if (H.flat) continue;
          const loc = apply(inv(t.M), x);
          let m = -Infinity;
          for (const s of H.sides) m = Math.max(m, mdot(loc, s.n));
          if (m < -1e-7) inside++; else if (m < 1e-7) edge = true;
        }
        if (!edge) assert.equal(inside, 1, `${orders.join('')} trial ${trial}: a point lies in ${inside} tiles; ${JSON.stringify(st.pants)}`);
      }
    }
  }
  assert.ok(threeCuffs > 3, 'trees with a pair of pants of three cuffs were tried: ' + threeCuffs);
});
