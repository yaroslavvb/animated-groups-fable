import test from 'node:test';
import assert from 'node:assert/strict';
import { rims, collars, scene, cornerFrame, RMAX, OWN } from '../src/pattern.js';
import { modelOf } from '../src/flat.js';
import { makeModel, parseSignature, decode, encode, featuresOf, cutsOf, setTw, setLen, piecesOf, doCut, shift, settle } from '../src/model.js';
import { geometry, tilesNear, coshGap, TileSet } from '../src/tree.js';
import { gapTo } from '../src/carve.js';
import { apply, mul, inv, rot, tx, dist, mdot, ORIGIN } from '../src/hyp.js';
import { rng } from './support.js';

// His two reports of Mon 30 Nov 2026, each with the address of the state, both on oo33 with the chainmail:
//   "small changes in handle 3: the orange things just pop out of nowhere. Improve the rendering so that we don't
//    have this visual artifact. More generally, when moving handles, I need to make sure there are no abrupt changes."
//   "the disk golden ribbons in the center appear and disappear randomly"
// The rim of the handle's end o2- stood 4.5 off its waist, across the whole disc: its neighbours were looked for
// round the middle of the picture, 3.6 away from it, and on its far side none were found.
const FIRST = 'k=oo33&p=bBc.0ad.cde.e1A&c=2_0.264_1_o0/2_0_2_o1/3.6_0.13428_0/2.17_-0.218_3/7.10763_-0.22626_0&a=1.703_-1.8401_-0.1832_0.5611_0_0&v=2_2.9458910147_1.0816600607_3.0690270852';
const SECOND = 'k=oo33&p=0ac.B1d.dce.beA&c=2_-0.09159_1_o0/2_0.307_2_o1/7.38466_0.5_3/7.38466_-0.054_4/7.1315_-0.402_5&a=1.703_-2.4858_-0.1832_0_0_-0.1832&v=2_0_0_-0.3288656644';
const thetaOf = (addr) => (new URLSearchParams(addr).get('a') || '').split('_').map(Number);
const startsOf = (m, theta = []) => Object.fromEntries(featuresOf(m).map((x, i) => [x.key, theta[i] || 0]));
const inCollar = (st, y) => st.pants[y].some((e) => e.k !== undefined || e.twin);
/** Where a feature lives: a cone point's pair of pants and end, or the side of its line that is its own. */
const homeOf = (m, x) => (x.kind === 'cone' ? m.geo.home[x.end.f] : x.kind === 'port' ? m.geo.sides[x.cut][x.end.s] : m.geo.sides[x.cut].find((q) => q && !inCollar(m.st, q.y)));
/** The feature's own frame in the standard position of its pair of pants: at a cone point (turned by theta), or on its line at the row's point. */
const frameOf = (m, x, theta) => { const h = homeOf(m, x); return x.kind === 'cone' ? mul(cornerFrame(m.geo, x.end.f), rot(theta || 0)) : m.geo.hex[h.y].end[h.i].K; };
/**
 * The same surface with one of its features at the middle of the picture: a cone point at the origin, a line along
 * the x axis with its own side above. (The picture is stood on the feature's own pair of pants: seen from pants a
 * dozen away, the feature's place would be good to four digits only.)
 */
function seenFrom(m, x, theta) {
  const h = homeOf(m, x), st = { ...m.st, root: h.y, view: inv(frameOf(m, x, theta)) };
  return { kind: 'H', st, geo: geometry(st) };
}
/** Every feature within R of the middle, from the picture's own list: points, and lines with the name of the side that faces the middle. */
function sitesOf(m2, R) {
  const sc = scene(m2, R), P = [], L = [];
  for (const c of sc.cones) if (c.p[2] > 1 + 1e-9) P.push({ p: c.p, key: 'f' + c.f });
  for (const l of sc.lines) {
    const cut = m2.st.cuts[l.c];
    if (cut.o === undefined && cut.mir === undefined && cut.crown === undefined) continue;
    if (Math.abs(l.n[2]) < 1e-7) continue;                                  // (the line the picture stands on: the feature's own)
    const n = l.n[2] < 0 ? l.n : l.n.map((v) => -v);                         // (towards the middle)
    let key = 'c' + l.c;
    if (cut.o !== undefined) {
      const r = sc.rows.find((q) => String(q.c) === String(l.c) && Math.abs(mdot(q.p, l.n)) < 1e-6 * q.p[2]);
      assert.ok(r, 'a row of the waist ' + l.c + ' (its line passes ' + Math.asinh(Math.abs(l.n[2])).toFixed(2) + ' from the middle; ' + sc.rows.filter((q) => String(q.c) === String(l.c)).length + ' rows of that waist are listed)');
      // (a row's frame has its own end's pair of pants on its left)
      const faces = r.F[1] * n[0] + r.F[4] * n[1] - r.F[7] * n[2] > 0 ? r.s : 1 - r.s;
      key += faces ? '+' : '-';
    }
    L.push({ n, key });
  }
  return { P, L };
}
/** By trial: how far along the ray from a in the direction v a feature of one kind (own: another copy of `key`; or not) first is as near as r. */
function reachBy(sites, key, own, a, v) {
  const hit = (r) => {
    const c = Math.cosh(r), s = Math.sinh(r), y = [a[0] * c + v[0] * s, a[1] * c + v[1] * s, a[2] * c + v[2] * s];
    for (const q of sites.P) if ((q.key === key) === own && dist(y, q.p) <= r) return true;
    for (const q of sites.L) if ((q.key === key) === own && Math.asinh(mdot(y, q.n)) <= r) return true;
    return false;
  };
  if (!hit(RMAX)) return RMAX;
  let lo = 0, hi = RMAX;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (hit(mid)) hi = mid; else lo = mid; }
  return hi;
}
/** A few shapes: the page's own, the two he reported, and some cut, twisted and stretched at random. */
function shapes() {
  const out = [];
  for (const text of ['3333', '2345', '22223', 'o33', 'oo', 'oo33', '333*', 'o*22', '33*23']) out.push([text, makeModel(parseSignature(text)), []]);
  out.push(['his first state', decode(FIRST), thetaOf(FIRST)], ['his second state', decode(SECOND), thetaOf(SECOND)]);
  const R = rng(23);
  for (const text of ['23456', 'o33', 'oo2', '333*', 'o*3']) {
    const m = makeModel(parseSignature(text));
    for (let k = 0; k < 2; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; const i = Math.floor(R() * open.ends.length), j = (i + 1 + Math.floor(R() * (open.ends.length - 1))) % open.ends.length; try { doCut(m, open.ends[i], open.ends[j]); } catch { /* the shape is as it is */ } }
    for (const c of cutsOf(m)) { if (c.mir === undefined) setTw(m, c.id, R() - 0.5); setLen(m, c.id, Math.max(1, c.len * (0.8 + 0.6 * R()))); }
    out.push([text + ', cut and stretched', m, []]);
  }
  return out;
}

test('a rim is measured, not searched for: with no tile dropped from the walk it is the same', () => {
  for (const [name, m, theta] of shapes()) {
    const a = rims(m, startsOf(m, theta), undefined, { raw: true }), b = rims(m, startsOf(m, theta), undefined, { raw: true, everything: true });
    for (const x of featuresOf(m)) {
      assert.ok(a[x.key] && b[x.key] && a[x.key].pts.length === b[x.key].pts.length, `${name}: ${x.name}`);
      let worst = 0;
      for (let k = 0; k < a[x.key].pts.length; k++) worst = Math.max(worst, dist(a[x.key].pts[k], b[x.key].pts[k]));
      assert.ok(worst < 1e-9, `${name}: ${x.name}: with every tile looked at its rim differs by ${worst.toExponential(2)}`);
    }
  }
});

test('every point of a rim is where it should be: tried along its ray, against every feature the picture lists round it', () => {
  let rays = 0;
  for (const [name, m, theta] of shapes()) {
    const starts = startsOf(m, theta), got = rims(m, starts, undefined, { raw: true });
    for (const x of featuresOf(m)) {
      const rim = got[x.key], m2 = seenFrom(m, x, starts[x.key]), sites = sitesOf(m2, Math.min(2 * RMAX, (2 * rim.reach) / OWN + 0.4)), n = rim.open ? rim.pts.length - 1 : rim.pts.length;
      assert.ok(rim.reach < 0.84 * RMAX - 1e-6, `${name}: ${x.name}: its rim stands ${rim.reach.toFixed(2)} off at most, less than the most a rim may`);
      for (let k = 0; k < n; k += 3) {
        const q = rim.pts[k];
        let a, v, r;
        if (x.kind === 'cone') {
          // (in the cone point's own frame: the ray k leaves the origin at the angle 2 pi k / n)
          const y = apply(inv(frameOf(m, x, starts[x.key])), q), phi = (2 * Math.PI * k) / n;
          a = ORIGIN; v = [Math.cos(phi), Math.sin(phi), 0]; r = Math.acosh(Math.max(1, y[2]));
          assert.ok(Math.hypot(y[0] - Math.sinh(r) * v[0], y[1] - Math.sinh(r) * v[1]) < 1e-8 * Math.cosh(r), `${name}: ${x.name}: its point ${k} lies on its ray`);
        } else { const u = Math.atanh(q[0] / q[2]); a = [Math.sinh(u), 0, Math.cosh(u)]; v = [0, 1, 0]; r = Math.asinh(q[1]); }
        const want = Math.min(OWN * reachBy(sites, x.key, true, a, v), 1.08 * reachBy(sites, x.key, false, a, v));
        assert.ok(Math.abs(r - want) < 2e-6, `${name}: ${x.name}: ray ${k}: the rim is ${r.toFixed(6)} off, and should be ${want.toFixed(6)}`);
        rays++;
      }
    }
  }
  assert.ok(rays > 1500, rays + ' rays tried');
});

// ---- no abrupt changes
/**
 * A feature's rim as numbers that do not depend on how it is laid: how far it stands off, ray by ray (a ring) or at
 * 160 places along one turn of the line, counted in turns from the row's own point (a band).
 */
function profileOf(m, x, rim, theta) {
  if (!rim.open) { const F = inv(frameOf(m, x, theta)); return rim.pts.map((q) => Math.acosh(Math.max(1, apply(F, q)[2]))); }
  const len = m.st.cuts[x.cut].len, n = rim.pts.length - 1, u0 = Math.atanh(rim.pts[0][0] / rim.pts[0][2]), rs = rim.pts.map((q) => Math.asinh(q[1])), out = [];
  for (let j = 0; j < 160; j++) { let t = ((j / 160) * len - u0) / len % 1; if (t < 0) t += 1; const i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i; out.push(rs[i] * (1 - f) + rs[i + 1] * f); }
  return out;
}
function profiles(m, theta) {
  const starts = startsOf(m, theta), got = rims(m, starts), out = {};
  for (const x of featuresOf(m)) out[x.key] = profileOf(m, x, got[x.key], starts[x.key]);
  return out;
}
/** How far the chainmail M is from the mean of A and B (or, with no B, from A): the most any rim stands off differently, and which. */
function apart(M, A, B = null) {
  let worst = 0, where = '';
  for (const key of Object.keys(M)) {
    let d = 0;
    for (let k = 0; k < M[key].length; k++) d = Math.max(d, Math.abs(M[key][k] - (B ? (A[key][k] + B[key][k]) / 2 : A[key][k])));
    if (d > worst) { worst = d; where = key; }
  }
  return { d: worst, where };
}
/**
 * Move one coordinate from lo to hi and look for jumps of more than `tol`. Between two values the chainmail at the
 * middle is compared with the mean of the two ends: where it changes smoothly, however fast, the two agree better
 * and better as the values close in; across a jump they stay half the jump apart. Returns the jumps found.
 */
function jumpsAlong(addr, theta, set, lo, hi, steps, tol = 0.02) {
  const shape = (v) => { const m = decode(addr); set(m, v); return profiles(m, theta); }, found = [];
  const check = (va, A, vb, B, depth) => {
    const vm = (va + vb) / 2, M = shape(vm), off = apart(M, A, B);
    if (off.d <= tol / 2) return;
    if (vb - va < 1e-6 || depth > 24) { found.push(`at ${vm.toFixed(5)} the rim of ${off.where} jumps by ${apart(A, B).d.toFixed(3)}`); return; }
    check(va, A, vm, M, depth + 1); check(vm, M, vb, B, depth + 1);
  };
  let va = lo, A = shape(lo);
  for (let i = 1; i <= steps; i++) { const vb = lo + ((hi - lo) * i) / steps, B = shape(vb); check(va, A, vb, B, 0); va = vb; A = B; }
  return found;
}

test('no rim jumps on the two states he reported: over the whole run of every Twist and every Length', () => {
  // (tools/steady.mjs does the same for any address)
  for (const [name, addr] of [['his first state', FIRST], ['his second state', SECOND]]) {
    const theta = thetaOf(addr);
    for (const c of cutsOf(decode(addr))) {
      const tw = jumpsAlong(addr, theta, (m, v) => setTw(m, c.id, v), -0.5, 0.5, 24);
      assert.deepEqual(tw, [], `${name}: the Twist of cut ${c.id}`);
      const ln = jumpsAlong(addr, theta, (m, v) => setLen(m, c.id, v), Math.min(0.6, c.len), Math.max(7, c.len), 24);
      assert.deepEqual(ln, [], `${name}: the Length of cut ${c.id}`);
    }
  }
});

test('no rim jumps on the page\'s own surfaces either: cone points, handles, mirrors, a crown, a corner at infinity', () => {
  // (22*3 and 22*∞: the neck runs through both cone points of order 2. Until Wed 2 Dec 2026 a blob at each of them
  // and a notch in the crown's rim came and went as the neck's Length moved, and this sweep did not end on them)
  for (const text of ['3333', '23456', 'o33', 'oo', '333*', '33*23', '22*3', '22*∞', '33*2∞', '222*∞']) {
    const m = makeModel(parseSignature(text)), open = piecesOf(m).find((p) => p.ends.length >= 4);
    if (open) doCut(m, open.ends[0], open.ends[1]);
    const addr = encode(m);
    for (const c of cutsOf(decode(addr))) {
      if (c.mir === undefined) assert.deepEqual(jumpsAlong(addr, [], (q, v) => setTw(q, c.id, v), -0.5, 0.5, 10), [], `${text}: the Twist of cut ${c.id}`);
      assert.deepEqual(jumpsAlong(addr, [], (q, v) => setLen(q, c.id, v), 0.6, 7, 16), [], `${text}: the Length of cut ${c.id}`);
    }
  }
});

test('a Length slider takes every value it shows: a cut made longer than 7 does not snap back at the first touch', () => {
  const m = decode(SECOND), long = cutsOf(m).filter((c) => c.len > 7);
  assert.equal(long.length, 3, 'three cuts longer than 7');
  for (const c of long) {
    setLen(m, c.id, c.len - 0.01);
    assert.ok(Math.abs(cutsOf(m).find((q) => q.id === c.id).len - (c.len - 0.01)) < 1e-12, `cut ${c.id}: a hundredth shorter is a hundredth shorter`);
  }
  // (and an address keeps a short cut short)
  const short = decode('k=3333&p=01a.a23&c=0.31_0.1_1');
  assert.ok(Math.abs(cutsOf(short)[0].len - 0.31) < 1e-12);
});

// ---- what the picture lists
test('the distance from the middle to a tile, the quick way, is the distance', () => {
  let n = 0;
  for (const m of [makeModel(parseSignature('2223')), makeModel(parseSignature('oo33')), makeModel(parseSignature('33*23')), decode(SECOND)]) {
    for (const t of tilesNear(m.geo, 5.5)) {
      const H = m.geo.hex[t.y], a = Math.acosh(Math.max(1, coshGap(H, t.M))), b = gapTo({ kind: 'pt', p: ORIGIN }, H, t.M);
      assert.ok(Math.abs(a - b) < 1e-7 && a <= 5.5 + 1e-9, `a tile ${b.toFixed(4)} off is told as ${a.toFixed(4)} off`);
      n++;
    }
  }
  assert.ok(n > 2000);
});

test('the picture lists every feature within its radius, however long the tiles are', () => {
  // (the list went by where a tile's CENTRE lay: on his second state a fifth of the tiles in sight were left out)
  for (const [name, addr] of [['his first state', FIRST], ['his second state', SECOND]]) {
    const m = decode(addr), R = 5, sc = scene(m, R);
    // every cone point and every point of a waist within R, found by a walk that takes ALL tiles out to R + 4
    const wide = scene(m, R + 2.5);
    let cones = 0, rows = 0;
    for (const c of wide.cones) { if (c.p[2] > Math.cosh(R - 1e-6)) continue; cones++; assert.ok(sc.cones.some((q) => q.f === c.f && dist(q.p, c.p) < 1e-6), `${name}: a copy of cone point ${c.f}, ${Math.acosh(c.p[2]).toFixed(2)} from the middle, is listed`); }
    for (const r of wide.rows) { if (r.p[2] > Math.cosh(R - 1e-6)) continue; rows++; assert.ok(sc.rows.some((q) => String(q.c) === String(r.c) && q.s === r.s && dist(q.p, r.p) < 1e-6), `${name}: a row of waist ${r.c}, ${Math.acosh(r.p[2]).toFixed(2)} from the middle, is listed`); }
    assert.ok(cones > 10 && rows > 40, `${name}: ${cones} cone points, ${rows} rows`);
  }
});

/** The chainmail as laid in the picture: for every feature the points of all its rims' copies that the picture lists. */
function laid(m, theta, R0 = 5.68) {
  const starts = startsOf(m, theta), got = rims(m, starts), F = featuresOf(m);
  let reach = 0;
  for (const x of F) reach = Math.max(reach, got[x.key].reach);
  const sc = scene(m, Math.min(7.4, R0 + Math.max(0, reach - 1))), out = {};
  for (const x of F) {
    const frames = x.kind === 'cone' ? sc.cones.filter((c) => c.f === x.end.f).map((c) => c.T) : x.kind === 'port' ? sc.rows.filter((r) => String(r.c) === String(x.cut) && r.s === x.end.s).map((r) => r.F) : sc.edges.filter((e) => String(e.c) === String(x.cut)).map((e) => e.F);
    const pts = [];
    for (const T of frames) for (const q of got[x.key].pts) pts.push(apply(T, q));
    out[x.key] = pts;
  }
  return out;
}

test('in the picture no piece of the chainmail comes or goes near the middle when a slider moves a little', () => {
  const SEEN = 3.2, NEAR = 0.2, zSeen = Math.cosh(SEEN), zNear = Math.cosh(NEAR), zAll = Math.cosh(SEEN + NEAR + 0.05);
  let tried = 0;
  for (const [name, addr] of [['his first state', FIRST], ['his second state', SECOND]]) {
    const theta = thetaOf(addr);
    for (const c of cutsOf(decode(addr))) {
      for (const [what, set, vals, step] of [['Twist', setTw, [-0.4, c.tw, 0.3], 0.0004], ['Length', setLen, [Math.max(1, c.len - 1.5), c.len], 0.001]]) {
        for (const v of vals) {
          const a = decode(addr), b = decode(addr);
          set(a, c.id, v); set(b, c.id, v + step);
          const A = laid(a, theta), B = laid(b, theta);
          for (const key of Object.keys(A)) for (const [X, Y, way] of [[A, B, 'goes'], [B, A, 'comes']]) {
            const near = Y[key].filter((q) => q[2] <= zAll);
            for (let i = 0; i < X[key].length; i += 5) {
              const p = X[key][i];
              if (p[2] > zSeen) continue;
              let best = Infinity;
              for (const q of near) { const d = p[2] * q[2] - p[0] * q[0] - p[1] * q[1]; if (d < best) best = d; }
              tried++;
              assert.ok(best < zNear, `${name}: ${what} of cut ${c.id} at ${v.toFixed(3)}: a piece of the rim of ${key}, ${Math.acosh(p[2]).toFixed(2)} from the middle, ${way} (nothing of it within ${Math.acosh(Math.max(1, best)).toFixed(2)} a step on)`);
            }
          }
        }
      }
    }
  }
  assert.ok(tried > 5000, tried + ' points of rims looked for');
});

test('2222: no collar jumps over the whole run of its Twist and its Length either', () => {
  // (flat, the older clipped collars: their points were counted from the nearest other cone point, and were dealt out
  // anew whenever another one became the nearest)
  const theta = [0.3, -0.4, 1.1, 0.2];
  const rings = (set, v) => { const m = makeModel(parseSignature('2222')); doCut(m, { f: 0 }, { f: 1 }); set(m, 1, v); const c = modelOf(m.st).pts; return collars(m, undefined, theta).map((ring, f) => ring.map((q) => Math.hypot(q[0] - c[f][0], q[1] - c[f][1]))); };
  for (const [what, set, lo, hi] of [['Twist', setTw, -0.5, 0.5], ['Length', setLen, 0.8, 5]]) {
    const found = [];
    const far = (M, A, B) => { let d = 0; for (let f = 0; f < 4; f++) for (let k = 0; k < M[f].length; k++) d = Math.max(d, Math.abs(M[f][k] - (A[f][k] + B[f][k]) / 2)); return d; };
    const check = (va, A, vb, B, depth) => {
      const vm = (va + vb) / 2, M = rings(set, vm);
      if (far(M, A, B) <= 0.006) return;
      if (vb - va < 1e-6 || depth > 24) { found.push(`at ${vm.toFixed(5)}`); return; }
      check(va, A, vm, M, depth + 1); check(vm, M, vb, B, depth + 1);
    };
    let va = lo, A = rings(set, lo);
    for (let i = 1; i <= 24; i++) { const vb = lo + ((hi - lo) * i) / 24, B = rings(set, vb); check(va, A, vb, B, 0); va = vb; A = B; }
    assert.deepEqual(found, [], `2222: its ${what}`);
  }
});

// ---- long cuts beside a short one: where the numbers are hardest
// The sweep of his second state stopped dead at the Length of its card 5 near 1: three cuts 7 long round a short one.
// A hexagon there is 6 long and its standard frame sits at one end; carried by those frames, tiles a dozen steps on
// were nowhere, were not recognised when met again, and the walk of a feature's neighbours did not end.
test('every neighbour of a tile is the same motion whether read between standard frames or between centres', () => {
  for (const m of [makeModel(parseSignature('3333')), makeModel(parseSignature('oo33')), makeModel(parseSignature('33*23')), makeModel(parseSignature('o*22')), decode(FIRST)]) {
    const { geo } = m;
    let n = 0;
    for (let y = 0; y < m.st.pants.length; y++) for (const par of [0, 1]) for (const r of geo.nb[y][par]) {
      const want = mul(mul(geo.Ci[y], r.M), geo.C[r.y]), size = Math.max(...want.map(Math.abs));
      for (let i = 0; i < 9; i++) assert.ok(Math.abs(want[i] - r.Mc[i]) < 1e-8 * size * size, `pants ${y}, a neighbour ${JSON.stringify(r.via)}: entry ${i} differs by ${Math.abs(want[i] - r.Mc[i]).toExponential(2)}`);
      n++;
    }
    assert.ok(n >= 12);
  }
});

test('a short cut between long ones: the walks end, the rims are sound, and the picture lists no tile twice', () => {
  const base = decode(SECOND), id = cutsOf(base)[4].id, theta = thetaOf(SECOND);
  for (const len of [1.5, 1.0, 0.8, 0.6]) {
    const m = decode(SECOND);
    setLen(m, id, len);
    const t0 = Date.now(), starts = startsOf(m, theta), a = rims(m, starts, undefined, { raw: true }), took = Date.now() - t0;
    assert.ok(took < 3000, `length ${len}: the rims took ${took} ms`);
    // (no rim on its own line, none at the most a rim may stand off: either would say that neighbours were lost or made up)
    for (const x of featuresOf(m)) assert.ok(a[x.key].reach > 0.8 && a[x.key].reach < 0.84 * RMAX - 1e-3 && Math.min(...a[x.key].pts.map((q) => (a[x.key].open ? Math.asinh(q[1]) : 1))) > 0.05, `length ${len}: the rim of ${x.name} stands ${a[x.key].reach.toFixed(2)} off at most`);
    // (and they are the rims a walk that drops no tile gives)
    if (len >= 1) { const b = rims(m, starts, undefined, { raw: true, everything: true }); for (const x of featuresOf(m)) { let worst = 0; for (let k = 0; k < a[x.key].pts.length; k++) worst = Math.max(worst, dist(a[x.key].pts[k], b[x.key].pts[k])); assert.ok(worst < 1e-6, `length ${len}: ${x.name}: ${worst.toExponential(2)}`); } }
    // the tiles that meet the disc of radius 5.7: each once (their centres stay apart), and no more than the disc has room for
    const tiles = tilesNear(m.geo, 5.7), seen = new TileSet();
    let twice = 0;
    for (const t of tiles) if (!seen.add(t.y, t.par, apply(t.M, m.geo.hex[t.y].centre), 1e-3)) twice++;
    assert.ok(twice === 0 && tiles.length < 9000, `length ${len}: ${tiles.length} tiles meet the disc, ${twice} of them listed twice`);
  }
});

// His note of Wed 2 Dec 2026, with a picture of 22*∞ in the chainmail: "I have the chainmail jump unexpectedly. If I
// scroll up and down, the thing jumps." With two cone points of order 2 and a crown, the crown's neck is the segment
// between the two, there and back, and the band beside it belongs on BOTH sides of that line: each is the other turned
// half round about a cone point. The picture listed the two under the one point both stand at and kept whichever
// its walk met first: the band lay on one side, stretch by stretch, and changed sides as the picture moved.
const BESIDE = [0, Math.sinh(0.5), Math.cosh(0.5)];
/** Everything the picture lists, each as a vector that moves with the picture (a point, a horocycle, a line's normal) and how far off it is. */
function listed(m, R) {
  const sc = scene(m, R), out = [], pt = (kind, p) => out.push({ kind, v: p, far: Math.acosh(Math.max(1, p[2])) });
  for (const c of sc.cones) pt('the cone point ' + c.f, c.p);
  for (const r of sc.rows) pt('the band of the end ' + r.c + (r.s ? '+' : '-'), apply(r.F, BESIDE));
  for (const e of sc.edges) pt('the band of ' + e.c, apply(e.F, BESIDE));
  for (const c of sc.cusps) pt('the cusp ' + c.f, c.p);
  for (const c of sc.corners) pt('the corner ' + c.k, c.p);
  for (const c of sc.tips) out.push({ kind: 'the corner at infinity ' + c.k, v: c.X, far: Math.log(Math.max(1, c.X[2])) });
  for (const c of sc.ideal) out.push({ kind: 'the cusp at the rim ' + c.f, v: c.X, far: Math.log(Math.max(1, c.X[2])) });
  for (const l of sc.lines) out.push({ kind: 'the line ' + l.c, v: l.n, line: true, far: Math.asinh(Math.abs(l.n[2])) });
  return out;
}
const sameVec = (a, b, line) => { const t = 1e-5 * (1 + Math.abs(a[2])), d = (s) => Math.max(Math.abs(a[0] - s * b[0]), Math.abs(a[1] - s * b[1]), Math.abs(a[2] - s * b[2])); return d(1) < t || (!!line && d(-1) < t); };

test('what the picture lists moves with the picture and with nothing else: slid in small steps, nothing in plain sight comes or goes', () => {
  const R = 3.4, SIGHT = R - 1.4, rnd = rng(20261202);
  let looked = 0;
  for (const sig of ['22*∞', '22*3', '22*33', '22*2∞', '33*2', '33*2∞', 'o*∞', '333*', '3333', 'o33', '23∞', 'oo2', '222*∞', '33*23', 'o*2', '∞3*∞*']) {
    const m = makeModel(parseSignature(sig));
    let prev = listed(m, R), dir = 0;
    for (let k = 0; k < 240; k++) {
      if (k % 30 === 0) dir = rnd() * 2 * Math.PI;
      // (a wheel's step: straight on, 0.045 at a time, turning now and then; the page stands anew as it goes)
      const S = mul(mul(rot(dir), tx(0.045)), rot(-dir)), Si = inv(S);
      shift(m, S); settle(m);
      const now = listed(m, R);
      for (const x of prev) { if (x.far >= SIGHT) continue; looked++; const q = apply(S, x.v); assert.ok(now.some((y) => y.kind === x.kind && sameVec(y.v, q, x.line)), `${sig}, step ${k}: ${x.kind}, ${x.far.toFixed(2)} from the middle, is gone`); }
      for (const y of now) { if (y.far >= SIGHT) continue; const q = apply(Si, y.v); assert.ok(prev.some((x) => x.kind === y.kind && sameVec(x.v, q, y.line)), `${sig}, step ${k}: ${y.kind}, ${y.far.toFixed(2)} from the middle, has come from nowhere`); }
      prev = now;
    }
  }
  assert.ok(looked > 20000, looked + ' things looked for');
});

test('22*3, 22*∞: the crown\'s band lies on both sides of its neck, each the other turned half round about a cone point', () => {
  for (const [sig, both] of [['22*∞', true], ['22*3', true], ['22*33', true], ['22*2∞', true], ['33*2', false], ['222*∞', false], ['o*∞', false]]) {
    const m = makeModel(parseSignature(sig)), near = scene(m, 3.2).edges.filter((e) => e.p[2] < Math.cosh(2.2)), places = [];
    for (const e of near) { let g = places.find((x) => dist(x.p, e.p) < 1e-6); if (!g) places.push(g = { p: e.p, list: [] }); g.list.push(e); }
    assert.ok(places.length >= 2, `${sig}: ${places.length} places of the band near the middle`);
    for (const g of places) {
      assert.equal(g.list.length, both ? 2 : 1, `${sig}: ${g.list.length} bands stand at one point of the neck`);
      if (!both) continue;
      // the two: heading opposite ways along one line, their bands on its two sides
      const [a, b] = g.list, ha = apply(a.F, [1, 0, 0]), hb = apply(b.F, [1, 0, 0]), n = apply(a.F, [0, 1, 0]);
      assert.ok(Math.max(Math.abs(ha[0] + hb[0]), Math.abs(ha[1] + hb[1]), Math.abs(ha[2] + hb[2])) < 1e-6 * (1 + Math.abs(ha[2])), `${sig}: the two bands at one point do not head opposite ways`);
      assert.ok(mdot(apply(a.F, BESIDE), n) * mdot(apply(b.F, BESIDE), n) < 0, `${sig}: the two bands at one point lie on one side of the neck`);
      // and a cone point of order 2 stands there: what the half turn is about
      assert.ok(scene(m, 3.2).cones.some((c) => dist(c.p, g.p) < 1e-6), `${sig}: no cone point where two bands stand`);
    }
  }
});

