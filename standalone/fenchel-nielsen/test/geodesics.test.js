// geodesics.test.js — the Geodesics print (his note of Tue 8 Dec 2026, 22:40: "come up with an idea for another
// interesting parameterized pattern. Like Voronoi. Maybe it's animated, like things traveling in a surface
// appropriate grid or something, add it to the list of patterns. The idea is to have something that lets me
// understand how the surface behaves"): where its travellers set out from, that they go straight and at one speed,
// how long each lasts, what the fluid is handed of them, and how the page is wired for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildRays, rayPackets, rayPlace, travellerPlace, rayPlan, stepRays, travellersAt, rayWidth, RAY_TUNE, RAY_ENGINE } from '../src/geodesics.js';
import { buildFluidDomain, foldPoint, MAX_SPLAT_COPIES, ROSETTE_RIM } from '../src/fluid-domain.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { jetFrames } from '../src/jets.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { build } from '../src/figure.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const setOf = (sig) => { const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m); return { m, d, set: buildRays(m, d) }; };
// (the three geometries' own products: -1 at a point of the hyperboloid with itself, 1 on the sphere)
const dot = { H: (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2], S: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], E: (a, b) => a[0] * b[0] + a[1] * b[1] };
const far = {
  H: (a, b) => Math.acosh(Math.max(1, -dot.H(a, b))),
  S: (a, b) => Math.acos(Math.max(-1, Math.min(1, dot.S(a, b)))),
  E: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
};
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} against ${b}`);
const SURFACES = ['237', '2223', '3333', '*237', '3*4', '23i', 'iii', '*i23', 'o33', 'o2', 'oo', 'f33', '2x3', '2222', '442', '632', '*632', '4*2', '22*', '**', 'xx', 'o', '22i', 'ii', '5.', '*5.', '532', '*532', '222', '3*', '*', 'x', '22'];

test('every ray leaves a point of the surface along a unit tangent, and a traveller goes straight at one speed', () => {
  for (const sig of SURFACES) {
    const { set } = setOf(sig), K = set.kind;
    assert.ok(set.rays.length > 0, `${sig} has rays`);
    assert.ok(set.unit > 0 && set.step > 0 && set.radius > 0, `${sig}: its measures`);
    for (const r of set.rays) {
      assert.ok([...r.P, ...r.T].every(Number.isFinite), `${sig}: finite`);
      if (K === 'H') { near(dot.H(r.P, r.P), -1, 1e-6 * r.P[2] * r.P[2], `${sig}: on the hyperboloid`); near(dot.H(r.T, r.T), 1, 1e-6 * r.P[2] * r.P[2], `${sig}: a unit way`); near(dot.H(r.P, r.T), 0, 1e-6 * r.P[2] * r.P[2], `${sig}: tangent`); }
      if (K === 'S') { near(dot.S(r.P, r.P), 1, 1e-9, `${sig}: on the sphere`); near(dot.S(r.T, r.T), 1, 1e-9, `${sig}: a unit way`); near(dot.S(r.P, r.T), 0, 1e-9, `${sig}: tangent`); }
      if (K === 'E') { near(r.P[2], 1, 1e-12, `${sig}: a point of the plane`); near(Math.hypot(r.T[0], r.T[1]), 1, 1e-9, `${sig}: a unit way`); near(r.T[2], 0, 1e-12, `${sig}: a direction`); }
      assert.ok(r.reach > 0 && Number.isFinite(r.reach), `${sig}: it lasts`);
      // (straight, and at one speed: after s it is s from where it set out, and the three places lie on one line)
      for (const s of [0.1, 0.37]) {
        const a = rayPlace(set, r, s), b = rayPlace(set, r, 2 * s);
        near(far[K](r.P, a), s, 1e-6 * (1 + r.P[2] * r.P[2]), `${sig}: s from its start`);
        near(far[K](a, b), s, 1e-6 * (1 + r.P[2] * r.P[2]), `${sig}: and as far again`);
        near(far[K](r.P, b), 2 * s, 1e-6 * (1 + r.P[2] * r.P[2]), `${sig}: on one line`);
      }
    }
  }
});

test('a cone point of order n has ceil(round / n) rays in its corner, evenly round it; a corner has them across its wedge', () => {
  const { set } = setOf('237');
  const by = (fi) => set.rays.filter((r) => r.fi === fi);
  const orders = [2, 3, 7];
  for (let fi = 0; fi < 3; fi++) {
    const n = orders[fi], rs = by(fi), m = Math.ceil(RAY_TUNE.round / n);
    assert.equal(rs.length, m, `the point of order ${n}: ${m} rays`);
    assert.ok(rs.every((r) => r.from === 'point' && r.kind === 'cone'));
    for (const r of rs) assert.ok(far.H(r.P, rs[0].P) < 1e-6, 'all from the point itself');
    // (evenly: one gap of a turn / (n m) from each to the next)
    for (let i = 1; i < rs.length; i++) near(Math.acos(Math.max(-1, Math.min(1, dot.H(rs[i - 1].T, rs[i].T)))), (2 * Math.PI) / (n * m), 1e-6, `order ${n}: the gap`);
  }
  // (a kaleidoscope's corner: half as many, since its two mirrors double them)
  const k = setOf('*237').set;
  for (let fi = 0; fi < 3; fi++) {
    const n = orders[fi], rs = k.rays.filter((r) => r.fi === fi);
    assert.equal(rs.length, Math.max(1, Math.ceil(RAY_TUNE.round / (2 * n))), `the corner of order ${n}`);
    assert.ok(rs.every((r) => r.from === 'point' && r.kind === 'corner'));
  }
});

test('a traveller lasts in proportion to the disc that has its point\'s share of the pattern', () => {
  const { set } = setOf('237');
  const area = 2 * Math.PI * (1 - 1 / 2 - 1 / 3 - 1 / 7), reachOf = (fi) => set.rays.find((r) => r.fi === fi).reach;
  // (the disc of the area a has the radius acosh(1 + a / 2 pi); a point of order n has n times its feature's share)
  [2, 3, 7].forEach((n, fi) => near(reachOf(fi), RAY_TUNE.reach * Math.acosh(1 + (n * area) / 3 / (2 * Math.PI)), 1e-6, `order ${n}`));
  assert.ok(reachOf(2) > reachOf(1) && reachOf(1) > reachOf(0), 'the star of 7 is the largest');
  // (the surface's unit is the mean of those radii, over its rays)
  const radii = set.rays.map((r) => r.reach / RAY_TUNE.reach);
  near(set.unit, radii.reduce((a, b) => a + b, 0) / radii.length, 1e-9, 'the unit');
  // (a kaleidoscope's corner has the same star as the cone point it is half of: twice the copies of half the area)
  const k = setOf('*237').set;
  for (let fi = 0; fi < 3; fi++) near(k.rays.find((r) => r.fi === fi).reach, reachOf(fi), 1e-6, `the corner ${fi} of *237`);
  // (on a sphere no way is longer than to the point opposite)
  for (const sig of ['22', '3*', '*', '222']) for (const r of setOf(sig).set.rays) assert.ok(r.loop > 0 || r.reach <= Math.PI + 1e-9, `${sig}: ${r.reach}`);
});

test('a line is travelled along once round each way, and sends its rays square to itself, evenly along it', () => {
  // two mirrors of a flat ring
  const { set } = setOf('**');
  for (const fi of [0, 1]) {
    const rs = set.rays.filter((r) => r.fi === fi), along = rs.filter((r) => r.from === 'along'), sq = rs.filter((r) => r.from === 'line');
    assert.equal(along.length, 2, 'both ways along it');
    assert.equal(sq.length, RAY_TUNE.comb, 'and the comb');
    const a = along[0], W = a.loop;
    assert.ok(W > 0 && Math.abs(a.reach - W) < 1e-12 && along[1].loop === W, 'once round: as long as the line');
    assert.ok(Math.hypot(along[1].P[0] - a.P[0], along[1].P[1] - a.P[1]) < 1e-12, 'from one place');
    near(dot.E(along[1].T, a.T), -1, 1e-12, 'opposite ways');
    for (const r of sq) {
      near(dot.E(r.T, a.T), 0, 1e-9, 'square to the line');
      const dx = r.P[0] - a.P[0], dy = r.P[1] - a.P[1];
      near(dx * a.T[1] - dy * a.T[0], 0, 1e-9, 'from a point of the line');
    }
    const at = sq.map((r) => (r.P[0] - a.P[0]) * a.T[0] + (r.P[1] - a.P[1]) * a.T[1]).sort((x, y) => x - y);
    for (let i = 1; i < at.length; i++) near(at[i] - at[i - 1], W / RAY_TUNE.comb, 1e-9, 'evenly along it');
    // (evenly about the frame's own place: a frame that heads the other way has the same comb)
    near(at[0], 0.5 * W / RAY_TUNE.comb, 1e-9, 'half a gap from the frame');
  }
  // a handle's waist: one line with two sides, each side's rays in the colour of that side's feature
  const h = setOf('o33'), port = h.set.rays.filter((r) => r.kind === 'port'), round = h.set.rays.filter((r) => r.kind === 'round');
  assert.equal(port.filter((r) => r.from === 'along').length, 2, 'the waist is travelled both ways, for its first side');
  assert.equal(round.filter((r) => r.from === 'along').length, 0);
  const pl = port.filter((r) => r.from === 'line'), rl = round.filter((r) => r.from === 'line');
  assert.equal(pl.length, RAY_TUNE.comb); assert.equal(rl.length, RAY_TUNE.comb);
  assert.notEqual(pl[0].ink, rl[0].ink, 'two colours');
  // (each as the frame says, brought home to the fluid's ground: the place a part of the waist along, the way to
  // the frame's left for the first side and to its right for the other)
  const F = jetFrames(h.m, h.d).find((f) => f.kind === 'port'), W = F.whole;
  assert.ok(W > 0);
  for (let i = 0; i < pl.length; i++) {
    const d = (W * (i + 0.5)) / RAY_TUNE.comb, c = Math.cosh(d), sh = Math.sinh(d), D = F.D;
    const place = [D[0] * sh + D[2] * c, D[3] * sh + D[5] * c, D[6] * sh + D[8] * c], left = [D[1], D[4], D[7]];
    const f = foldPoint(h.d, place, 400), way = [0, 1, 2].map((r) => f.M[3 * r] * left[0] + f.M[3 * r + 1] * left[1] + f.M[3 * r + 2] * left[2]);
    const tol = 1e-6 * (1 + place[2]);
    assert.ok(Math.hypot(pl[i].P[0] - f.q[0], pl[i].P[1] - f.q[1], pl[i].P[2] - f.q[2]) < tol, `the ray ${i} of the first side: its place`);
    assert.ok(Math.hypot(pl[i].T[0] - way[0], pl[i].T[1] - way[1], pl[i].T[2] - way[2]) < tol, `and its way, square to the waist`);
    assert.ok(Math.hypot(pl[i].P[0] - rl[i].P[0], pl[i].P[1] - rl[i].P[1], pl[i].P[2] - rl[i].P[2]) < 1e-9 * (1 + pl[i].P[2]), 'the other side: from the same points of the waist');
    near(dot.H(pl[i].T, rl[i].T), -1, 1e-9 * (1 + pl[i].P[2] * pl[i].P[2]), 'and opposite ways');
  }
  // (every ray of a hyperbolic surface begins on the fluid's own ground)
  for (const sig of ['o33', '234567', '23i', 'oo']) {
    const x = setOf(sig);
    for (const r of x.set.rays) assert.ok(foldPoint(x.d, r.P, 400).steps === 0, `${sig}: a ray begins at home`);
  }
  // (a line's rays stand in the stretch of it nearest the middle of the ground, wherever on it its frame stands:
  // the comb's points are no further apart, end to end, than the line is long, and the two ways along it begin at
  // that stretch's two ends, the line's length apart)
  {
    const al = port.filter((r) => r.from === 'along');
    assert.ok(al.every((r) => r.loop === W && r.shift >= 0 && r.shift < W), 'once round, and where its frame stands on it');
    // (a traveller that has gone nothing stands at the frame's own place, whichever way it goes; and once round is the same place)
    const p0 = travellerPlace(h.set, al[0], 0), p1 = travellerPlace(h.set, al[1], 0), home = (x) => foldPoint(h.d, [x[0], x[1], Math.hypot(1, x[0], x[1])], 400).q;
    assert.ok(far.H(home(p0), home(p1)) < 1e-4, 'both set out from the frame\'s own place');
    const once = travellerPlace(h.set, al[0], 0.3), twice = travellerPlace(h.set, al[0], 0.3 + W);
    assert.ok(Math.hypot(once[0] - twice[0], once[1] - twice[1], once[2] - twice[2]) < 1e-9 * (1 + once[2]), 'once round is the same place');
  }
  // the cuff of a funnel sends them both ways
  const f = setOf('f33').set.rays.filter((r) => r.kind === 'funnel' && r.from === 'line');
  assert.equal(f.length, 2 * RAY_TUNE.comb);
  // a crosscap's line has an even comb: its far side is its near side half the line on
  assert.equal(setOf('2x3').set.rays.filter((r) => r.kind === 'cross' && r.from === 'line').length % 2, 0);
  // a great circle of mirrors: what leaves it squarely meets at its pole, a quarter of the way round
  const s = setOf('*').set, comb = s.rays.filter((r) => r.from === 'line');
  assert.equal(comb.length, RAY_TUNE.comb);
  const pole = rayPlace(s, comb[0], Math.PI / 2);
  for (const r of comb) assert.ok(far.S(rayPlace(s, r, Math.PI / 2), pole) < 1e-9, 'all at the pole');
  // the flat torus `o` (point group order 1): closed lattice-aligned rays along ±e1 (o⁻) and ±e2 (o⁺)
  const oRes = setOf('o'), oSet = oRes.set;
  assert.equal(oSet.rays.length, 8, 'torus o launches 8 lattice-aligned rays along ±e1 and ±e2 from origin and dual center');
  assert.ok(oSet.rays.every((r) => r.from === 'point'), 'torus o uses point-launched rays');
  assert.equal(new Set(oSet.rays.map((r) => r.ink)).size, 2, 'torus o distinguishes meridian (o⁻) and longitude (o⁺) cycles');
  const u1 = [oRes.d.e1[0] / Math.hypot(...oRes.d.e1), oRes.d.e1[1] / Math.hypot(...oRes.d.e1)];
  const u2 = [oRes.d.e2[0] / Math.hypot(...oRes.d.e2), oRes.d.e2[1] / Math.hypot(...oRes.d.e2)];
  for (const r of oSet.rays) {
    const align1 = Math.abs(r.T[0] * u1[0] + r.T[1] * u1[1]);
    const align2 = Math.abs(r.T[0] * u2[0] + r.T[1] * u2[1]);
    assert.ok(Math.max(align1, align2) > 1 - 1e-9, 'every torus o ray aligns with a closed lattice generator');
  }
});

test('rayPackets narrows ray head radius cleanly under zoom while respecting fine grid floor', () => {
  const { d, set } = setOf('3333');
  set.phase = 0.2;
  const pk1 = rayPackets(set, d, { zoom: 1 });
  const pk6 = rayPackets(set, d, { zoom: 6 });
  assert.ok(pk1.length > 0 && pk6.length > 0);
  const maxR1 = Math.max(...pk1.map((p) => p.radius));
  const maxR6 = Math.max(...pk6.map((p) => p.radius));
  assert.ok(maxR6 < maxR1 * 0.65, `zoomed geodesic radius narrows crisply (${maxR6} < 0.65 * ${maxR1})`);
});

test('where a corner\'s wedge lies is read where the corner stood nearest, and kept from set to set of one surface', () => {
  const { m, d, set } = setOf('*222222');
  assert.equal(set.topo, 'H:*222222');
  assert.equal(set.wedges.size, 6, 'one reading for each corner');
  for (const v of set.wedges.values()) assert.ok(v.lo === 0 && v.z >= 1, 'the frame\'s axis is a mirror, read at the corner\'s place');
  const raysOf = (x) => x.rays.map((r) => [...r.P, ...r.T].map((v) => v.toFixed(6)).join(',')).join(';');
  // (a set that takes its place keeps a reading made nearer the middle, whatever the plane says now ...)
  const nearer = new Map([...set.wedges].map(([k, v]) => [k, { lo: -0.5, z: 1 }]));
  const kept = buildRays(m, d, null, { ...set, wedges: nearer });
  for (const v of kept.wedges.values()) assert.deepEqual(v, { lo: -0.5, z: 1 });
  assert.notEqual(raysOf(kept), raysOf(set), 'and lays its rays by it');
  // (... and one made further out gives way to the nearer reading of now)
  const further = new Map([...set.wedges].map(([k, v]) => [k, { lo: -0.5, z: v.z + 5 }]));
  const fresh = buildRays(m, d, null, { ...set, wedges: further });
  for (const v of fresh.wedges.values()) assert.equal(v.lo, 0);
  assert.equal(raysOf(fresh), raysOf(set));
  // (another surface's readings are not this one's)
  const other = buildRays(m, d, null, { ...set, topo: 'H:*2223', wedges: nearer });
  assert.equal(raysOf(other), raysOf(set));
  // (a corner that does stand on the line between its two mirrors: the crown of one corner beside another mirror)
  const b = setOf('*3*').set;
  assert.deepEqual([...b.wedges.values()].map((v) => v.lo), [-0.5]);
});

test('a cusp\'s rays come down from one point at infinity, evenly across it, and begin above its horocycle of length 1', () => {
  for (const sig of ['23i', 'iii']) {
    const { set } = setOf(sig), cusp = set.rays.filter((r) => r.kind === 'cusp');
    assert.ok(cusp.length > 0 && cusp.every((r) => r.from === 'cusp' && r.lead === RAY_TUNE.up), `${sig}: its cusps' rays`);
    const first = cusp[0].fi, rs = cusp.filter((r) => r.fi === first);
    assert.equal(rs.length, Math.max(2, RAY_TUNE.comb - 1), `${sig}: one fewer than a line has`);
    // (asymptotic: followed back up the cusp any two of them draw together, by e to the minus how far)
    for (let i = 1; i < rs.length; i++) {
      const d0 = far.H(rayPlace(set, rs[0], 0), rayPlace(set, rs[i], 0)), d3 = far.H(rayPlace(set, rs[0], -3), rayPlace(set, rs[i], -3));
      assert.ok(d3 < 0.08 * d0, `${sig}: together up the cusp (${d0} then ${d3})`);
      // (and they stand on one horocycle at every time: as far apart after the lead as their gap on the horocycle of length 1)
      const at1 = far.H(rayPlace(set, rs[0], RAY_TUNE.up), rayPlace(set, rs[i], RAY_TUNE.up));
      assert.ok(at1 > 0.05 && at1 < 1.01, `${sig}: across the horocycle of length 1 (${at1})`);
    }
    // (even across: the first two are 1 / m of the horocycle apart, as the chord of that arc)
    const m = rs.length, chord = 2 * Math.asinh(0.5 / m);
    near(far.H(rayPlace(set, rs[0], RAY_TUNE.up), rayPlace(set, rs[1], RAY_TUNE.up)), chord, 1e-5, `${sig}: evenly across`);
  }
  // (a corner at infinity: across its strip between the two mirrors)
  const ic = setOf('*i23').set.rays.filter((r) => r.kind === 'ideal-corner');
  assert.equal(ic.length, Math.max(1, Math.ceil(RAY_TUNE.comb / 2)));
});

test('the travellers of one start are as far along on every ray, a gap apart, and their time is a phase the set carries', () => {
  const { d, set } = setOf('3333'), plan = rayPlan(set, d);
  assert.ok(plan.gap >= RAY_TUNE.gap * set.unit - 1e-12, 'no nearer than the gap');
  near(plan.speed, RAY_TUNE.speed * set.unit, 1e-12, 'the speed');
  set.phase = 0.25;
  const tr = travellersAt(set, set.phase, plan.gap);
  assert.ok(tr.length > 0);
  for (const t of tr) {
    near(t.s, (0.25 + t.k) * plan.gap, 1e-12, 'the start k is k gaps ahead of the youngest');
    assert.ok(t.s <= t.ray.reach + 1e-12 && t.u >= 0 && t.u <= 1 + 1e-12, 'within its way');
  }
  // (every ray has the youngest, and the same starts as any ray as long)
  const byRay = new Map();
  for (const t of tr) byRay.set(t.ray.index, (byRay.get(t.ray.index) || 0) + 1);
  assert.equal(byRay.size, set.rays.length);
  for (const r of set.rays) assert.equal(byRay.get(r.index), Math.floor(r.reach / plan.gap - 0.25) + 1, 'as many as its way holds');
  // a step of the clock moves the phase by dt speed / gap, round and round
  set.phase = 0.9;
  const dt = 1 / 60, was = set.phase, now = stepRays(set, dt, d);
  near(now, was + (dt * plan.speed) / plan.gap, 1e-12, 'one step');
  for (let i = 0; i < 2000; i++) stepRays(set, dt, d);
  assert.ok(set.phase >= 0 && set.phase < 1, 'a phase');
  // (the reason for a phase: a gap that changes a little, under a slider, moves every traveller a little, however
  // long the clock has run. From a time, t speed / gap, a traveller would leap by t speed times the change.)
  const a = travellersAt(set, set.phase, plan.gap), b = travellersAt(set, set.phase, plan.gap * 1.01);
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i].ray === b[i].ray && a[i].k === b[i].k) assert.ok(Math.abs(a[i].s - b[i].s) <= 0.011 * a[i].s + 1e-12, 'a little');
  // a traveller is full for most of its way and thins to nothing at the end of it
  assert.equal(rayWidth(0), 1); assert.equal(rayWidth(1 - RAY_TUNE.tail), 1); assert.ok(rayWidth(1) < 1e-9); assert.ok(rayWidth(1 - 0.5 * RAY_TUNE.tail) > 0.4 && rayWidth(1 - 0.5 * RAY_TUNE.tail) < 0.6);
});

test('the fluid is handed ink alone, where the travellers are, on its own ground, and no more than it takes', () => {
  for (const sig of SURFACES.concat(['222222', '22222222', 'ooo', '234567'])) {
    const { d, set } = setOf(sig), K = set.kind, plan = rayPlan(set, d);
    let seen = 0;
    for (let frame = 0; frame < 40; frame++) {
      stepRays(set, 1 / 20, d);
      const pk = rayPackets(set, d);
      assert.ok(pk.length <= RAY_TUNE.packets, `${sig}: ${pk.length} packets`);
      seen += pk.length;
      const tr = travellersAt(set, set.phase, plan.gap).map((t) => travellerPlace(set, t.ray, t.s, [0, 0, 0]));
      for (const p of pk) {
        assert.equal(p.kind, K);
        assert.equal(p.inkOnly, true, `${sig}: ink, and no push`);
        assert.ok(p.radius > 0 && p.radius === p.dyeRadius && p.color.every((c) => c >= 0 && c <= 1), `${sig}: a disc of ink`);
        if (K === 'E') {
          assert.ok(p.uv.every((x) => x >= 0 && x <= 1), `${sig}: on the fluid's square`);
          if (d.rosette) assert.ok(Math.hypot(p.uv[0] - 0.5, p.uv[1] - 0.5) <= 0.5 * ROSETTE_RIM + 1e-9, `${sig}: in the pool`);
          continue;
        }
        assert.ok(p.copies.length >= 1 && p.copies.length <= MAX_SPLAT_COPIES, `${sig}: ${p.copies.length} copies in a packet`);
        if (K === 'S') { assert.equal(p.splats, p.copies); for (const c of p.copies) near(Math.hypot(...c.p), 1, 1e-9, `${sig}: on the sphere`); continue; }
        for (const c of p.copies) {
          near(dot.H(c.q, c.q), -1, 1e-6 * c.q[2] * c.q[2], `${sig}: on the hyperboloid`);
          // (the disc touches the ground: no farther beyond any wall of it than its own radius)
          for (const wl of d.walls) {
            const w = wl.w, beyond = Math.asinh((c.q[2] - (c.q[2] * w[2] - c.q[0] * w[0] - c.q[1] * w[1])) / Math.sqrt(2 * (w[2] - 1)));
            assert.ok(beyond <= p.radius + 1e-6, `${sig}: a copy ${beyond} beyond the ground, of the radius ${p.radius}`);
          }
        }
      }
      if (K === 'H' && frame % 10 === 0) {
        // (and each copy is a traveller's place, as the group carries it: it folds to where that traveller folds)
        const folded = tr.map((x) => foldPoint(d, [x[0], x[1], Math.hypot(1, x[0], x[1])]).q);
        for (const p of pk) for (const c of p.copies) {
          const q = foldPoint(d, c.q).q;
          assert.ok(folded.some((f) => far.H(f, q) < 1e-4 * (1 + q[2])), `${sig}: a copy that is no traveller's`);
        }
      }
    }
    assert.ok(seen > 0, `${sig}: something is laid`);
  }
});

test('the fluid stands still under the travellers: no eddies, no seep, and ink that fades', () => {
  assert.equal(RAY_ENGINE.curl, 0);
  assert.equal(RAY_ENGINE.seep, 0);
  assert.ok(RAY_ENGINE.dyeFade < 1 && RAY_ENGINE.dyeFade >= 0.9, 'the ink fades (the engine takes 0.9 to 1)');
  assert.ok(RAY_ENGINE.velFade <= 0.95, 'what a pencil stirs comes to rest');
  // (half of a thread is gone in about a second: a traveller's trail is about as long as the gap to the next)
  const half = Math.log(0.5) / Math.log(RAY_ENGINE.dyeFade) / 60;
  assert.ok(half > 0.5 && half < 2, `half the ink in ${half} s`);
  // (up a cusp too: the cusps' own solver carries its ink by the fluid's flow and by nothing of its own. Until the
  // night this print was made it stirred its ink with an eddy written into its shader, which bent every thread at
  // a cusp's mouth; main's 94e768eb took the eddy out.)
  const cusp = read('src/fluid-cusp-gl.js');
  assert.doesNotMatch(cusp, /cuspPsi/, 'no eddy of the cusp solver\'s own');
});

test('a line\'s frame stands on the line and its length is where a point beside it comes back to itself', () => {
  const fr = (sig) => { const m = makeModel(parseSignature(sig)); return jetFrames(m, buildFluidDomain(m)); };
  const o33 = fr('o33');
  assert.deepEqual(o33.map((f) => f.kind), ['cone', 'cone', 'port', 'round']);
  near(o33[2].whole, o33[2].len, 1e-9, 'a handle\'s waist: its own length');
  assert.equal(o33[0].whole, 0, 'a point has none');
  // (a great circle that a turn of the sphere slides along itself closes after a part of its round)
  near(fr('3*').find((f) => f.kind === 'mirror').whole, (2 * Math.PI) / 3, 1e-9, '3*: a third');
  near(fr('*').find((f) => f.kind === 'mirror').whole, 2 * Math.PI, 1e-9, '*: all the way');
  // (a flat ring's mirror: the shortest translation along it)
  assert.ok(fr('**').every((f) => f.kind === 'mirror' && f.whole > 0));
});

// (the Geodesics stood in the list of prints from Wed 9 Dec 2026 to Fri 11 Dec, his note of 12:09: "I can get rid of
//  the geodesics. Geodesics looks kind of weird." The page still knows the print, and an address still opens it.)
test('the page knows the Geodesics and lists them no more: the fluid\'s loop runs them as a second programme of the Jets\' engine, and an address names them', () => {
  const js = read('src/page.js') + '\n' + read('src/page-ui-input.js'), loop = read('src/fluid-loop.js'), html = read('src/page.template.html');
  assert.ok(js.includes("'fluid', 'jets', 'geodesics', 'waves', 'clocks'];"), 'a print of the page');
  assert.doesNotMatch(html, /data-print="geodesics"/, 'not in the list of prints');
  assert.match(js, /function listed\(kind\) \{\s*\n\s*if \(!PRINTS\.includes\(kind\)\) return;/, 'the list names a print that an address opens and the list does not hold');
  assert.match(js, /const nameOfPrint = \(k\) => \(k === 'ripples' \? 'Still ripples' : k === 'waves' \? 'Ripples' : k\[0\]\.toUpperCase\(\) \+ k\.slice\(1\)\);/, 'by its own word: Geodesics');
  assert.ok(js.includes("getPrintKind: () => enginePrint(print.kind),") && js.includes("getProgramme: () => (isWavesPrint(print.kind) ? 'waves' : isRaysPrint(print.kind) ? 'rays' : 'jets'),"), 'to the fluid it is the Jets, with another programme');
  assert.ok(js.includes('fluid.applyOnPrintChange(enginePrint(kind), wasFluid)'));
  assert.ok(js.includes("const fluidy = () => print.kind === 'fluid' || jetsLike(print.kind);"));
  assert.ok(js.includes("printViscEl.hidden = isBad || print.kind !== 'jets';") && js.includes("printTcEl.hidden = isBad || !(print.kind === 'jets' || print.kind === 'clocks');"), 'the Viscosity stays the Jets\', and the key Time + Color the Jets\' and the Clocks\'');
  assert.ok(loop.includes("const isRays = () => typeof deps.getProgramme === 'function' && deps.getProgramme() === 'rays';"));
  assert.ok(loop.includes(': isRays() ? buildRays(m, domain, null, jetSet && jetSet.rays ? jetSet : null) : buildJets(m, domain));'), 'a new set is handed the one it takes the place of');
  assert.ok(loop.includes('? { ...RAY_ENGINE, multiscale: false }'), 'its own numbers, and one scale');
  assert.ok(loop.includes('stepRays(jetSet, dt, fluidDomain);') && loop.includes('for (const pk of rayPackets(jetSet, fluidDomain)) fluidGL.queueSplat(pk);'));
  assert.ok(loop.includes('if (out && out.rays && prev && prev.rays && prev.kind === out.kind) out.phase = prev.phase || 0;'), 'a new set under a slider goes on from the old one\'s time');
  assert.doesNotMatch(loop, /jetSet = [^;\n]*carryJets\(/, 'every set that takes another\'s place takes its time too');

  const m = makeModel(parseSignature('3333'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const base = {
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane',
    opensIn: () => 'plane', simple: false, print: { kind: 'geodesics', theta: [0, 0, 0, 0] }, defaultPrintOf: () => 'jets', marksOn: false, marksDefault: false,
    jetsLook: 'glow', jetsViscosity: 0.25, jetsMultiscale: true, patZoom: 1, stageView: { az: 0, el: 0, zoom: 1, roll: 0 }, eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', hasWorkEl: true, decomposing: false, aboutToken: '', toyAsked: false, toy: false,
    zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  };
  const a = fullAddress(base);
  assert.match(a, /(^|&)print=geodesics(&|$)/, a);
  assert.doesNotMatch(a, /(^|&)(visc|multi|jets)=/, 'and nothing of the Jets\' settings');
  const opts = { prints: ['jets', 'chain', 'geodesics'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', clampPatZoom: (z) => z, defaultTabOf: () => 'pattern' };
  const look = lookOf('#' + a, m, opts);
  assert.equal(look.named, true); assert.equal(look.print, 'geodesics');
});

test('*|*|* halfFunnel launches non-duplicate comb rays across each fundamental half-cuff while preserving *238c RAY_TUNE invariants', () => {
  // Preserve *238c Geodesics check.mjs:20520 invariants 100%
  assert.equal(RAY_TUNE.head, 0.55, 'RAY_TUNE.head stays 0.55');
  assert.equal(RAY_TUNE.grid, 1.3, 'RAY_TUNE.grid stays 1.3');

  const { d, set } = setOf('*|*|*');
  const lineRays = set.rays.filter((r) => r.kind === 'halfFunnel' && r.from === 'line');
  const expectedPerCuff = 2 * Math.max(2, Math.ceil(RAY_TUNE.comb / 2));
  assert.equal(lineRays.length, 3 * expectedPerCuff, '*|*|* has 3 half-funnels with deduplicated fundamental-half comb rays');

  // Verify no two line rays fold to the same hyperbolic trajectory (eliminates mirror-duplicate double-splats & mirror-crease rays)
  const seen = new Set();
  for (const r of lineRays) {
    const p1 = foldPoint(d, rayPlace(set, r, 0.35), 64).q;
    const key = `${r.fi}:${Math.round(p1[0] * 200)},${Math.round(p1[1] * 200)}`;
    assert.equal(seen.has(key), false, `ray on halfFunnel fi=${r.fi} does not duplicate another folded ray (${key})`);
    seen.add(key);
  }
});
