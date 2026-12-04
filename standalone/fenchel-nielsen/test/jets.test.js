// jets.test.js — the Jets print (src/jets.js): the jets of every pre-coded surface, and what they send the fluid.
//
// "Pre-coded" is his list (4 Dec 2026, about noon): "everything in the famous orbifold list and also the ones which
// are listed at the top in the orbifold selector": FAMOUS.entries and the twenty chips that stood over the signature
// field then. Both lists changed that afternoon, at other asks of his: the chips left the page (the field alone is
// the selector now), so CHIPS keeps the twenty as they stood; and Thurston's four bad orbifolds left the famous list
// (they have no geometry, so no fluid and no jets), so BAD keeps them under test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, featuresOf, setLen, setTw } from '../src/model.js';
import { buildFluidDomain, foldPoint, picToDomMatrix, MAX_SPLAT_COPIES } from '../src/fluid-domain.js';
import { scene } from '../src/pattern.js';
import { apply, inv, mul } from '../src/hyp.js';
import { FAMOUS } from '../src/famous-data.js';
import {
  buildJets, carryJets, easeJets, jetAnchors, jetPackets, jetColor, jetBase, jetRadius, bodyArea, cellAt,
  TUNE, JET_ENGINE, JET_INKS, MAX_JETS, FADE_SEC, WIDTH_SEC,
} from '../src/jets.js';

const CHIPS = ['3333', '2222', '2223', '2345', '22222', '33333', '222222', '234567', '23∞', '∞∞∞∞', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*∞', '22f', 'of', '222f'];
const ALL = [...new Set([...CHIPS, ...FAMOUS.entries.map((e) => e.ascii)])];

const cache = new Map();
const of = (sig) => {
  if (!cache.has(sig)) {
    const m = makeModel(parseSignature(sig)), d = m.kind === 'B' ? null : buildFluidDomain(m);
    cache.set(sig, { m, d, set: buildJets(m, d) });
  }
  return cache.get(sig);
};
const kindsOf = (sig) => of(sig).set.jets.map((j) => j.kind + (Number.isFinite(j.order) && j.order > 1 ? j.order : '')).join(' ');
const finite = (x) => (Array.isArray(x) ? x.every(finite) : Number.isFinite(x));
const BAD = ['3', '23', '*3', '*23'];
const GEOMETRIC = ALL.filter((sig) => of(sig).m.kind !== 'B');

test('the pre-coded surfaces: the twenty chips of that noon and the famous list', () => {
  assert.equal(CHIPS.length, 20);
  assert.equal(new Set(CHIPS).size, 20, 'twenty different chips');
  assert.ok(FAMOUS.entries.length >= 99, `the famous list holds ${FAMOUS.entries.length}`);
  assert.ok(GEOMETRIC.length >= 108, `${GEOMETRIC.length} surfaces with a geometry`);
  for (const sig of BAD) assert.equal(of(sig).m.kind, 'B', `${sig} is a bad orbifold`);
});

test('every pre-coded surface with a geometry has jets, and a bad orbifold has none', () => {
  for (const sig of [...new Set([...ALL, ...BAD])]) {
    const { m, d, set } = of(sig);
    if (m.kind === 'B') {
      assert.equal(d, null, `${sig}: no fluid domain`);
      assert.equal(set.jets.length, 0, `${sig}: no jets`);
      assert.deepEqual(jetPackets(set, 1, 1 / 60), []);
      continue;
    }
    assert.ok(d, `${sig}: a fluid domain`);
    assert.equal(set.kind, m.kind, `${sig}: the jets' geometry is the surface's`);
    assert.ok(set.jets.length >= 2 && set.jets.length <= MAX_JETS, `${sig}: ${set.jets.length} jets`);
    set.jets.forEach((j, i) => assert.equal(j.index, i, `${sig}: jets are numbered in order`));
  }
});

test('every feature carries a jet in its own colour', () => {
  for (const sig of GEOMETRIC) {
    const { m, set } = of(sig);
    const feats = featuresOf(m);
    // (more features than there are inks, and most of them out by the rim: ooooooo is the one such surface)
    if (feats.length > JET_INKS.length) { assert.equal(set.jets.length, 8, `${sig}: eight jets stand for its ${feats.length} features`); continue; }
    const first = new Map();
    for (const j of set.jets) if (!first.has(j.fi)) first.set(j.fi, j);
    for (const x of feats) {
      assert.ok(first.has(x.i), `${sig}: feature ${x.i} (${x.kind}) has a jet`);
      assert.equal(first.get(x.i).ink, x.i % JET_INKS.length, `${sig}: feature ${x.i} blows its own colour`);
    }
    for (const j of set.jets) assert.ok(j.ink >= 0 && j.ink < JET_INKS.length, `${sig}: an ink of the list`);
  }
});

test('the rules, on the surfaces that show them', () => {
  const rules = {
    2345: 'cone2 cone3 cone4 cone5',               // a cone point: one jet (the rotations make it a pinwheel)
    '*532': 'corner5 corner3 corner2',             // a corner: one jet in a wedge
    '23i': 'cone2 cone3 cusp cusp',                // a cusp: two, one up it and one out of it
    '22*i': 'cone2 cone2 ideal-corner ideal-corner', // a corner at infinity: the same two
    o33: 'cone3 cone3 port round',                 // a handle: two, through its waist and round it
    oo: 'port round port round',
    '333*': 'cone3 cone3 cone3 mirror',            // a mirror among other features: one
    '*3*': 'corner3 mirror mirror',                // a line with one other feature: two along it
    '*': 'mirror mirror mirror',                   // a line that is all the surface has: three
    x: 'cross cross cross',
    1: 'free free free free',                      // the bare sphere: four
    o: 'free free',                                // the torus: two
    ff: 'funnel funnel',                           // all funnel: one each side of the core
    '22f': 'cone2 cone2 funnel',
    '*|*|*': 'halfFunnel halfFunnel halfFunnel',
    ii: 'end end',                                 // a frieze's open ends
    '33*23': 'cone3 cone3 corner2 corner3',        // a crown: a jet a corner
  };
  for (const [sig, want] of Object.entries(rules)) assert.equal(kindsOf(sig), want, sig);
  // the second jet of a cusp is its first one's colour; the corners of one crown are told apart
  assert.deepEqual(of('23i').set.jets.map((j) => j.ink), [0, 1, 2, 2]);
  assert.deepEqual(of('33*23').set.jets.map((j) => j.ink), [0, 1, 2, 3]);
  assert.deepEqual(of('*').set.jets.map((j) => j.ink), [0, 1, 2]);
  // a cusp's first jet blows up the cusp, and no slower than TUNE.up however small the surface
  const up = of('23i').set.jets.filter((j) => j.up);
  assert.equal(up.length, 1);
  assert.ok(TUNE.speed * up[0].base < TUNE.up, 'on 23i the surface\'s own speed is the smaller');
});

test('a jet that stands in for a feature out by the rim keeps that feature\'s colour', () => {
  for (const sig of ['∞∞∞∞', 'oooo']) {
    const { set, d } = of(sig);
    const moved = set.jets.filter((j) => j.moved);
    assert.ok(moved.length > 0, `${sig}: some features stand where the grid is too coarse`);
    for (const j of moved) {
      assert.equal(j.ink, j.fi % JET_INKS.length, `${sig}: stand-in of feature ${j.fi}`);
      // (a stand-in is well inside the fluid's domain, where the grid is fine)
      const z = [j.q[0] / (1 + j.q[2]), j.q[1] / (1 + j.q[2])];
      assert.ok(cellAt(d, z) <= TUNE.coarse * j.base, `${sig}: the grid carries the stand-in`);
    }
  }
  // ...and no jet at all stands where the grid cannot carry it
  for (const sig of GEOMETRIC) {
    const { set, d } = of(sig);
    if (set.kind !== 'H') continue;
    for (const j of set.jets) {
      const z = [j.q[0] / (1 + j.q[2]), j.q[1] / (1 + j.q[2])];
      assert.ok(z[0] * z[0] + z[1] * z[1] < 0.985, `${sig}: jet ${j.index} is inside the grid`);
      assert.ok(cellAt(d, z) <= TUNE.coarse * j.base * (1 + 1e-9), `${sig}: jet ${j.index} is where the grid is fine enough`);
    }
  }
});

test('every jet is finite, stands in the fluid\'s domain, and is clear of its own copies', () => {
  const dH = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
  const dS = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
  let closest = Infinity;
  for (const sig of GEOMETRIC) {
    const { d, set } = of(sig);
    for (const j of set.jets) {
      const where = `${sig}: jet ${j.index} (${j.kind})`;
      assert.ok(j.radius > 0.008 && j.radius < 0.45, `${where}: radius ${j.radius}`);
      assert.ok(j.base > 0.008 && j.base <= 0.13 + 1e-12, `${where}: base ${j.base}`);
      // (how far every copy of the nozzle stands from it: one of them is the nozzle itself)
      const gaps = [];
      if (set.kind === 'H') {
        assert.ok(finite(j.q) && finite(j.ahead) && finite(j.left), where);
        assert.ok(Math.abs(j.q[2] * j.q[2] - j.q[0] * j.q[0] - j.q[1] * j.q[1] - 1) < 1e-6 * j.q[2] * j.q[2], `${where}: on the hyperboloid`);
        // folded: folding it again moves nothing
        const f = foldPoint(d, j.q).q;
        assert.ok(Math.hypot(f[0] - j.q[0], f[1] - j.q[1]) < 1e-6 * (1 + j.q[2]), `${where}: in the domain`);
        assert.ok(j.copies.length >= 1 && j.copies.length <= MAX_SPLAT_COPIES, `${where}: ${j.copies.length} copies`);
        for (const c of j.copies) {
          assert.ok(finite(c.q) && finite(c.a) && finite(c.l), `${where}: a copy`);
          gaps.push(dH(j.q, c.q));
        }
      } else if (set.kind === 'S') {
        assert.ok(finite(j.p), where);
        assert.ok(Math.abs(Math.hypot(...j.p) - 1) < 1e-9, `${where}: on the sphere`);
        assert.ok(j.copies.length >= 1 && j.copies.length <= MAX_SPLAT_COPIES, `${where}: ${j.copies.length} copies`);
        for (const c of j.copies) {
          assert.ok(finite(c.p) && finite(c.a) && finite(c.l), `${where}: a copy`);
          gaps.push(dS(j.p, c.p));
        }
      } else {
        assert.ok(finite(j.uv) && finite(j.ahead) && finite(j.left), where);
        assert.ok(j.uv[0] >= 0 && j.uv[0] < 1 && j.uv[1] >= 0 && j.uv[1] < 1, `${where}: in the cell`);
        assert.ok(Math.abs(Math.hypot(...j.ahead) - 1) < 1e-9 && Math.abs(Math.hypot(...j.left) - 1) < 1e-9, `${where}: unit directions`);
        for (const g of d.syms) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          if (d.frieze && b !== 0) continue;
          const du = g.M[0] * j.uv[0] + g.M[1] * j.uv[1] + g.t[0] - j.uv[0] + a;
          const dv = g.M[2] * j.uv[0] + g.M[3] * j.uv[1] + g.t[1] - j.uv[1] + b;
          gaps.push(Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]));
        }
      }
      // (a point is 1e-7 from itself on the hyperboloid, by rounding alone: the nozzle itself is told by 1e-4)
      assert.equal(gaps.filter((x) => x < 1e-4).length, 1, `${where}: no copy of the nozzle stands on it`);
      const sep = Math.min(Infinity, ...gaps.filter((x) => x >= 1e-4));
      // (a mirror's jet stands 1.3 radii off its line, so 2.6 from its image: the closest any jet comes)
      assert.ok(sep >= 2.4 * j.radius, `${where}: ${(sep / j.radius).toFixed(2)} radii from its nearest copy`);
      closest = Math.min(closest, sep / j.radius);
    }
  }
  assert.ok(closest < 3, 'the mirrors\' jets are the close ones');
});

test('a cone point\'s jet stands TUNE.apart radii from its own next copy, where it has the room', () => {
  for (const sig of ['3333', '2345', '237', '432', '632']) {
    const { set, d } = of(sig);
    const j = set.jets[0];
    assert.equal(j.kind, 'cone');
    let sep = Infinity;
    if (set.kind === 'E') {
      for (const s of d.syms) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const du = s.M[0] * j.uv[0] + s.M[1] * j.uv[1] + s.t[0] - j.uv[0] + a, dv = s.M[2] * j.uv[0] + s.M[3] * j.uv[1] + s.t[1] - j.uv[1] + b;
        const dd = Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]);
        if (dd > 1e-7) sep = Math.min(sep, dd);
      }
    } else for (const c of j.copies) {
      const dd = set.kind === 'H' ? Math.acosh(Math.max(1, j.q[2] * c.q[2] - j.q[0] * c.q[0] - j.q[1] * c.q[1])) : Math.acos(Math.max(-1, Math.min(1, j.p[0] * c.p[0] + j.p[1] * c.p[1] + j.p[2] * c.p[2])));
      if (dd > 1e-7) sep = Math.min(sep, dd);
    }
    // (the chord of the ring of copies is APART radii in the geometry's own sine; the distance is a little under it)
    assert.ok(sep > 0.9 * TUNE.apart * j.radius && sep < 1.1 * TUNE.apart * j.radius, `${sig}: ${(sep / j.radius).toFixed(2)} radii`);
  }
});

test('the packets are the Fluid engine\'s own, and finite at every time', () => {
  for (const sig of GEOMETRIC) {
    const { set } = of(sig);
    for (const t of [0, 0.31, 7.7, 123.4, 3600]) {
      const pk = jetPackets(set, t, 1 / 60);
      assert.equal(pk.length, set.jets.length, `${sig}: a packet a jet`);
      pk.forEach((p, i) => {
        const where = `${sig} t=${t} jet ${i}`;
        assert.equal(p.kind, set.kind, where);
        assert.ok(finite(p.color) && p.color.length === 3 && p.color.every((c) => c >= 0 && c <= 1), `${where}: colour`);
        assert.ok(p.radius > 0 && p.dyeRadius > 0 && p.dyeRadius <= p.radius * Math.max(1, TUNE.ink) + 1e-12, `${where}: radii`);
        if (p.kind === 'H') {
          assert.ok(p.copies.length >= 1, where);
          for (const c of p.copies) assert.ok(finite(c.q) && c.q.length === 3 && finite(c.v) && c.v.length === 2, where);
        } else if (p.kind === 'E') {
          assert.ok(finite(p.uv) && p.uv.length === 2 && finite(p.v) && p.v.length === 2, where);
        } else {
          assert.ok(p.splats.length >= 1 && p.splats === p.copies, where);
          for (const c of p.splats) assert.ok(finite(c.p) && c.p.length === 3 && finite(c.v) && c.v.length === 3, where);
        }
      });
    }
  }
});

test('a jet\'s push: by the frame\'s length, towards TUNE.speed nozzle radii a second, and never off', () => {
  const { set } = of('2222');
  const j = set.jets[0];
  const mag = (t, dt) => Math.hypot(...jetPackets(set, t, dt)[0].v);
  // twice the frame, twice the push; a long pause is not made up for in one blow
  assert.ok(Math.abs(mag(2, 1 / 30) / mag(2, 1 / 60) - 2) < 1e-9);
  assert.equal(mag(2, 5), mag(2, 1 / 20));
  assert.equal(mag(2, 0), mag(2, 1 / 240));
  // what a second of frames adds, against what the stream carries off at its settled speed u: u^2 / (2 r)
  const u = TUNE.speed * j.base * j.gain;
  let lo = Infinity, hi = 0;
  for (let t = 0; t < 40; t += 0.05) { const a = mag(t, 1 / 60) * 60; lo = Math.min(lo, a); hi = Math.max(hi, a); }
  const full = (u * u) / (2 * j.radius);
  assert.ok(lo > 0.5 * full && hi <= full * (1 + 1e-9), `the push stays between ${(lo / full).toFixed(2)} and ${(hi / full).toFixed(2)} of full`);
  // the way it blows sways, and stays within a quarter turn of straight ahead
  let widest = 0;
  for (let t = 0; t < 60; t += 0.05) {
    const v = jetPackets(set, t, 1 / 60)[0].v;
    const along = v[0] * j.ahead[0] + v[1] * j.ahead[1], across = v[0] * j.left[0] + v[1] * j.left[1];
    assert.ok(along > 0, 'a jet never blows backwards');
    widest = Math.max(widest, Math.abs(Math.atan2(across, along)));
  }
  assert.ok(widest > 0.2 && widest < Math.PI / 2 - 0.4, `the sway is ${widest.toFixed(2)} rad at its widest`);
});

test('the ink alternates between the two tones of its colour', () => {
  const { set } = of('3333');
  for (const j of set.jets) {
    const ink = JET_INKS[j.ink];
    let sawA = false, sawB = false;
    for (let t = 0; t < 4 * TUNE.band; t += TUNE.band / 40) {
      const c = jetColor(j, t);
      const da = Math.hypot(c[0] - ink.a[0], c[1] - ink.a[1], c[2] - ink.a[2]), db = Math.hypot(c[0] - ink.b[0], c[1] - ink.b[1], c[2] - ink.b[2]);
      if (da < 1e-9) sawA = true;
      if (db < 1e-9) sawB = true;
      // on the way from one tone to the other
      assert.ok(da + db < Math.hypot(ink.a[0] - ink.b[0], ink.a[1] - ink.b[1], ink.a[2] - ink.b[2]) + 1e-9);
    }
    assert.ok(sawA && sawB, `${ink.name}: both tones are shown`);
  }
  // eight inks, all different, every channel a colour's
  assert.equal(JET_INKS.length, 8);
  assert.equal(new Set(JET_INKS.map((k) => k.name)).size, 8);
  for (const k of JET_INKS) for (const tone of [k.a, k.b]) assert.ok(tone.length === 3 && tone.every((x) => x >= 0 && x <= 1));
});

test('how wide a nozzle is: by the room each jet has', () => {
  const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;
  // the body's area, -2 pi chi
  assert.ok(near(bodyArea(of('3333').m), (4 * Math.PI) / 3));
  assert.ok(near(bodyArea(of('oo').m), 4 * Math.PI));
  assert.ok(near(bodyArea(of('237').m), Math.PI / 21));
  assert.equal(bodyArea(of('ff').m), 0);
  assert.equal(bodyArea(of('22f').m), 0);
  assert.equal(bodyArea(of('2222').m), 0);
  const { m, d } = of('oo');
  // more jets on the same surface: each narrower, as the square root
  assert.ok(near(jetBase(m, d, 16) / jetBase(m, d, 4), 0.5));
  // ...but never wider than 0.13, however few
  assert.equal(jetBase(m, d, 1), 0.13);
  assert.ok(near(jetBase(m, d, 4), TUNE.room * Math.sqrt(Math.PI)));
  // a funnel's flare is room too
  const f = of('23f');
  assert.ok(jetBase(f.m, f.d, 3, 2) > jetBase(f.m, f.d, 3));
  assert.ok(f.set.jets[0].base > 1.3 * jetBase(f.m, f.d, 3), 'on 23f the funnel makes the jets wider');
  // all funnel: the Fluid print's own brush, whatever the count
  const ff = of('ff');
  assert.equal(jetBase(ff.m, ff.d, 2), jetBase(ff.m, ff.d, 8));
  assert.ok(jetBase(ff.m, ff.d, 2) >= 0.05 && jetBase(ff.m, ff.d, 2) <= 0.11);
  // the plane and the sphere: by the fluid's own scale
  for (const sig of ['2222', '*632', '532', '1']) { const s = of(sig); assert.equal(jetBase(s.m, s.d, 3), jetRadius(s.d), sig); }
  // a small surface has thin jets and a large one wide ones
  assert.ok(of('237').set.jets[0].base < 0.3 * of('oo').set.jets[0].base);
});

// The jets of a model, with the map from the fluid's domain back to the picture.
const laid = (m) => {
  const d = buildFluidDomain(m), set = buildJets(m, d), P = picToDomMatrix(m, d).M;
  return { d, set, P, Q: inv(P) };
};
const hdist = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));

test('the jets follow a Length and a Twist slider without a jump', () => {
  // Each jet after a step, carried through the picture into the fluid's domain of before the step and folded
  // there, against where it was (any of its copies: which side of a wall it is on is nothing).
  for (const [sig, id] of [['3333', 1], ['2345', 1], ['o33', 2], ['222f', 2]]) {
    for (const what of ['len', 'tw']) {
      const m = makeModel(parseSignature(sig));
      const v0 = m.st.cuts[id][what];
      let prev = laid(m), worst = 0;
      const lo = what === 'len' ? Math.max(0.4, v0 - 0.9) : v0 - 0.2, hi = what === 'len' ? v0 + 1.2 : v0 + 0.2, N = what === 'len' ? 70 : 100;
      for (let k = 0; k <= N; k++) {
        const v = lo + ((hi - lo) * k) / N;
        if (what === 'len') setLen(m, id, v); else setTw(m, id, v);
        const next = laid(m);
        assert.deepEqual(next.set.jets.map((j) => j.name), prev.set.jets.map((j) => j.name), `${sig} ${what}=${v.toFixed(3)}: the same jets`);
        if (k > 0) {
          const T = mul(prev.P, next.Q);
          next.set.jets.forEach((j, i) => {
            const o = prev.set.jets[i], q = foldPoint(prev.d, apply(T, j.q)).q;
            let best = Infinity;
            for (const c of o.copies) best = Math.min(best, hdist(q, c.q));
            worst = Math.max(worst, best / o.radius);
            assert.ok(Math.abs(j.radius - o.radius) < 0.02 * o.radius, `${sig} ${what}=${v.toFixed(3)}: jet ${j.name} changes width by ${(100 * Math.abs(j.radius - o.radius) / o.radius).toFixed(1)}% in one step`);
          });
        }
        prev = next;
      }
      // (a step of the Length slider of 0.03 moves a nozzle a quarter of its radius or so; a Twist slides all
      // that lies beyond its cut, so a far nozzle moves faster, and in proportion to the step)
      assert.ok(worst < (what === 'len' ? 0.9 : 1.6), `${sig} ${what} of cut ${id}: a jet moves ${worst.toFixed(2)} radii in one step`);
    }
  }
});

test('a long drag of a slider does not shrink a cone point\'s jet', () => {
  // (4 Dec 2026: after 200 steps the picture's frame is off the hyperboloid by 1e-12, which made a cone point
  // 1e-6 from itself, and so its own nearest neighbour: its jet went thin and close at a stroke)
  const m = makeModel(parseSignature('2345'));
  const fresh = laid(m).set.jets.map((j) => j.radius);
  const v0 = m.st.cuts[1].len;
  for (let k = 0; k <= 300; k++) setLen(m, 1, v0 - 1 + (2.4 * k) / 300);
  for (let k = 0; k <= 300; k++) setLen(m, 1, v0 + 1.4 - (1.4 * k) / 300);
  assert.ok(Math.abs(m.st.cuts[1].len - v0) < 1e-12);
  const anchors = jetAnchors(m, scene(m, 3.0, { cache: false }));
  for (const a of anchors) assert.ok(a.room > 0.5, `the room of cone ${a.fi} is ${a.room}`);
  const after = laid(m).set.jets.map((j) => j.radius);
  after.forEach((r, i) => assert.ok(Math.abs(r - fresh[i]) < 1e-6 * fresh[i], `jet ${i}: ${r} against ${fresh[i]}`));
});

// One Length through a list of values; at every step each jet that keeps its name keeps its width to within `tol`.
const widthsHold = (sig, id, values, tol, from = -Infinity) => {
  const m = makeModel(parseSignature(sig));
  let prev = null, steps = 0;
  for (const v of values) {
    setLen(m, id, v);
    if (v < from) continue;
    const now = new Map(laid(m).set.jets.map((j) => [j.name, j.radius]));
    if (prev) for (const [name, r] of now) if (prev.has(name)) assert.ok(Math.abs(r - prev.get(name)) < tol * prev.get(name), `${sig}, Length ${v.toFixed(3)}: jet ${name} goes from ${prev.get(name).toFixed(4)} to ${r.toFixed(4)} wide in one step`);
    prev = now; steps++;
  }
  return { m, steps };
};

test('a far cone point is not taken for its own neighbour: 234567 with a Length at its low end', () => {
  // (4 Dec 2026, found by the sweep of every slider end to end: the far cone points of 234567 stand at the height
  // 40 on the hyperboloid, and one that the scene lists twice read 1e-4 to 2e-4 from itself, just over the 1e-4
  // that told a point from its neighbour then. Its jet went to 45% of its width at Length 0.66 and back at 0.68.)
  const v0 = makeModel(parseSignature('234567')).st.cuts[3].len, values = [];
  for (let v = v0 - 0.02; v > 0.6 + 1e-9; v -= 0.02) values.push(v);
  values.push(0.6);
  for (let v = 0.62; v < 0.9; v += 0.02) values.push(v);
  const { m, steps } = widthsHold('234567', 3, values, 0.05);
  assert.ok(steps > 40);
  for (const R of [3.0, 4.4]) for (const a of jetAnchors(m, scene(m, R, { cache: false }))) assert.ok(a.room > 0.5, `listed out to ${R}: the room of cone ${a.fi} is ${a.room}`);
});

test('a far corner keeps its width while a Length runs: 33*23 from 3.8 to 4.7', () => {
  // (4 Dec 2026, the same sweep: the scene was listed only as far out as held every feature, and the corner of
  // order 3 stood by the edge of that list. Its nearest neighbour, 1.37 off, was in the list up to Length 4.26 and
  // from 4.52, and not in between, where the next one, 2.71 off, was taken for it: the jet went a third wider at
  // a stroke, and back. The list one step further out has the neighbour throughout.)
  const v0 = makeModel(parseSignature('33*23')).st.cuts[1].len, values = [];
  for (let v = v0; v < 4.7 + 1e-9; v += 0.02) values.push(v);
  const { m, steps } = widthsHold('33*23', 1, values, 0.05, 3.8);
  assert.ok(steps > 40);
  // (and the short list still shows the fault, so this test would catch its return)
  const short = (len) => { setLen(m, 1, len); return jetAnchors(m, scene(m, 3.0, { cache: false })).find((x) => x.kind === 'corner' && x.sub === 1).room; };
  assert.ok(Math.abs(short(4.2) - 1.368) < 0.01 && short(4.4) > 2.5, 'the short list loses the neighbour at Length 4.4');
});

test('the two corners of a crown keep names of their own', () => {
  const names = of('33*23').set.jets.map((j) => j.name);
  assert.deepEqual(names, ['cone:0::0', 'cone:1::0', 'corner:2::0', 'corner:2:c1:0']);
  // (a cusp's two jets, and a handle's: the second is told by its own mark or its own kind)
  assert.deepEqual(of('23i').set.jets.map((j) => j.name), ['cone:0::0', 'cone:1::0', 'cusp:2::0', 'cusp:2:s:0']);
  assert.deepEqual(of('oo').set.jets.map((j) => j.name.split(':')[0]), ['port', 'round', 'port', 'round']);
});

test('a jet that appears comes up from nothing, and one that was streaming goes on as it was', () => {
  const { m, d } = of('o33');
  const first = carryJets(null, buildJets(m, d));
  // the print has just opened: no push yet, and a small dot of ink
  for (const j of first.jets) { assert.equal(j.live, 0); assert.equal(j.wide, j.radius); }
  for (const p of jetPackets(first, 0, 1 / 60)) {
    assert.equal(Math.hypot(...p.copies[0].v), 0);
    assert.ok(p.dyeRadius > 0.3 * p.radius && p.dyeRadius < 0.4 * p.radius);
  }
  // it comes up smoothly, and is full after FADE_SEC
  let last = 0;
  for (let t = 0; t < FADE_SEC + 0.1; t += 1 / 60) {
    easeJets(first, 1 / 60);
    const v = Math.hypot(...jetPackets(first, 2, 1 / 60)[0].copies[0].v);
    assert.ok(v >= last - 1e-12, 'the push only grows as the jet comes up');
    last = v;
  }
  for (const j of first.jets) assert.equal(j.live, 1);
  const full = buildJets(m, d);
  assert.ok(Math.abs(last - Math.hypot(...jetPackets(full, 2, 1 / 60)[0].copies[0].v)) < 1e-12);
  // the jets laid anew (a slider moved): the same jets go on at full strength
  const again = carryJets(first, buildJets(m, d));
  for (const j of again.jets) assert.equal(j.live, 1);
  // a jet that was not there starts from nothing, beside the others at full strength
  const fewer = { ...first, jets: first.jets.slice(1) };
  const back = carryJets(fewer, buildJets(m, d));
  assert.deepEqual(back.jets.map((j) => j.live), [0, 1, 1, 1]);
  // a width that changed is followed, not jumped to
  const wider = buildJets(m, d);
  wider.jets[0].radius *= 2;
  carryJets(first, wider);
  assert.equal(wider.jets[0].wide, first.jets[0].radius);
  easeJets(wider, 1 / 60);
  assert.ok(wider.jets[0].wide > first.jets[0].radius && wider.jets[0].wide < 1.1 * first.jets[0].radius);
  for (let k = 0; k < 600; k++) easeJets(wider, 1 / 60);
  assert.equal(wider.jets[0].wide, wider.jets[0].radius);
  assert.ok(WIDTH_SEC > 0.1 && WIDTH_SEC < 1 && FADE_SEC > 0.3 && FADE_SEC < 2);
  // jets of another geometry are not carried over
  const flat = of('2222');
  assert.deepEqual(carryJets(first, buildJets(flat.m, flat.d)).jets.map((j) => j.live), [0, 0, 0, 0]);
  // the names tell the jets of one surface apart
  for (const sig of GEOMETRIC) { const names = of(sig).set.jets.map((j) => j.name); assert.equal(new Set(names).size, names.length, `${sig}: ${names.join(' ')}`); }
});

test('the engine under the jets: slower to fade and far less curled than the Fluid print\'s', () => {
  assert.ok(JET_ENGINE.velFade > 0.985 && JET_ENGINE.velFade < 1);
  assert.ok(JET_ENGINE.dyeFade > 0.9975 && JET_ENGINE.dyeFade < 1);
  assert.ok(JET_ENGINE.curl >= 0 && JET_ENGINE.curl < 28);
});

test('the fluid\'s domain is a domain of the surface\'s own group on 2*32, ooo and oof', () => {
  // (the Jets print found these three out: before 4 Dec 2026 the walls of 2*32 were not symmetries of the surface,
  // and ooo and oof folded one point to two places)
  // 1. every wall carries the scene's point features onto point features of the same kind
  {
    const { m, d } = of('2*32');
    const sc = scene(m, 4.2, { cache: false });
    const P2D = picToDomMatrix(m, d).M;
    const pts = [];
    for (const c of sc.cones || []) pts.push({ k: 'c' + c.f, p: apply(P2D, c.p) });
    for (const c of sc.corners || []) if (!c.ideal) pts.push({ k: 'k' + c.k, p: apply(P2D, c.p) });
    const dist = (a, b) => Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]));
    const near = pts.filter((x) => x.p[2] < Math.cosh(2.2));
    assert.ok(near.length > 10 && d.walls.length >= 3);
    d.walls.forEach((w, i) => {
      let tested = 0;
      for (const x of near) {
        const q = apply(w.g, x.p);
        if (q[2] > Math.cosh(3.4)) continue;
        tested++;
        let best = Infinity;
        for (const y of pts) if (y.k === x.k) best = Math.min(best, dist(q, y.p));
        assert.ok(best < 1e-4, `2*32: wall ${i} carries a ${x.k} ${best.toExponential(1)} away from every ${x.k}`);
      }
      assert.ok(tested > 5, `2*32: wall ${i} was tested on ${tested} points`);
    });
  }
  // 2. a point and its image across any wall fold to the same place
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (const sig of ['2*32', 'ooo', 'oof', 'oo', 'o33', '234567', '23i']) {
    const { d } = of(sig);
    for (let i = 0; i < 120; i++) {
      const r = 0.75 * Math.sqrt(rnd()), a = 2 * Math.PI * rnd(), s = 2 / (1 - r * r);
      const f0 = foldPoint(d, [s * r * Math.cos(a), s * r * Math.sin(a), s - 1]);
      for (const w of d.walls) {
        const f1 = foldPoint(d, apply(w.g, f0.q));
        assert.ok(Math.hypot(f1.q[0] - f0.q[0], f1.q[1] - f0.q[1]) < 1e-5 * (1 + f0.q[2]), `${sig}: a point and its image across a wall fold apart`);
      }
    }
  }
});
