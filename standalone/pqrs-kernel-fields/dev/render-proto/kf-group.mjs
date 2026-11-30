// kf-group.mjs — the fold's data from a state's four home cone points, fast enough for every slider frame.
// No engine, no facade: the group is generated here from the four rotations, in PSU(1,1) (kf-cpu.mjs spinors).
// S/design/render/check-group.mjs compares its output with the facade's (gen-data.mjs), set for set.
//
//   groupH({ slots, orders, feats, rho, seeds?, centre?, turn?, pad?, delta? }) -> fold      (hyperbolic)
//     slots   the home cone points BY SLOT [A, B, C, D], hyperboloid [x, y, z] in the state's pair frame
//             (flips.js layout: X(0), X(1), Y(0), Y(1)); orders, feats: the order and the feature (0..3) of each slot
//     rho     the kernel's support: atoms are listed within R + rho + pad of the centre
//     delta   (default 0) the LONG list reaches 2 R + delta: scanning all of it (nScan = elements.length, once2 =
//             onceFull2) a step far out gains at least delta, so the fold has a proved bound; the default scan is
//             the short list (the touching elements, elements[0 .. nTouch-1])
//     seeds   optional extra atom orbits: [{ p, x, n }] a point, a point its reference direction looks at, and the
//             order of its stabiliser (1 for a generic point), all in the pair frame's hyperboloid
//     refs    optional: per feature, the point its cone point's reference direction looks at (default: the home
//             cone point of the next feature; a stand-in, the field's designers decide)
//   groupE({ cone, rho, ... }) -> fold                                                (2222)
// The returned fold has the fields the shader's uniforms are made from (kf-cpu.mjs buildData, foldH):
//   Cpsu (fold frame <- pair frame), R, rin, verts, elements (the touching ones first), nTouch, in2, onceTouch2,
//   eps, atoms (4 numbers each: x, y, e^(-i n theta)), start (by label: features 0..3, then seeds), orders.
//
// HOW (hyperbolic)
//   1. centre c = the middle of the four home points (inside the cut's hexagon, which is convex); fold frame =
//      pair frame slid so that c is the disc's middle.
//   2. the tiles g . hexagon that come near c, breadth-first across the hexagon's sides (pairings R_A, R_C,
//      T = R_A R_B and their inverses): every tile within reach is found, because the tiles that meet a ball are
//      joined through sides of tiles that meet it. From them: every element moving c by at most r1.
//   3. the Dirichlet domain D of c. By certificate when it works (certify below: products of generators until the
//      polygon's area is the orbifold's; then the elements within 2 R by a walk outward across D's sides), else
//      from the tiles of step 2 (if 2 R > r1, once more with r1 = 2 R + 0.2: the first R is an upper bound).
//   4. the atoms: tiles g D within R + rho + pad of c, breadth-first across D's own sides; each base atom, brought
//      into D first, is carried by every such g, and kept if within reach. A cone point's images are told apart
//      from repeats (its stabiliser) by a hash of hyperboloid coordinates.
import { mob, smul, sinv, sI, srot, sfrom0, sto0, cabs2, toDisc, dirichlet, ddist } from './kf-cpu.mjs';

const TAU = 2 * Math.PI;
const normH = (v) => { const n = Math.sqrt(v[2] * v[2] - v[0] * v[0] - v[1] * v[1]); return [v[0] / n, v[1] / n, v[2] / n]; };

/** A set of plane points with "is one already here, within tol?": a grid of the given cell (tol far below it); a
 *  neighbouring cell is looked at only when the point lies within tol of the cell's edge. */
function pointSet(cell) {
  const map = new Map(), inv = 1 / cell;
  const scan = (ix, iy, x, y, tol) => {
    const b = map.get((ix + 32768) * 65536 + (iy + 32768));
    if (b) for (let i = 0; i < b.length; i += 2) if (Math.abs(b[i] - x) < tol && Math.abs(b[i + 1] - y) < tol) return true;
    return false;
  };
  return {
    has(x, y, tol) {
      const fx = x * inv, fy = y * inv, ix = Math.floor(fx), iy = Math.floor(fy), t = tol * inv;
      if (scan(ix, iy, x, y, tol)) return true;
      const rx = fx - ix, ry = fy - iy, dx = rx < t ? -1 : rx > 1 - t ? 1 : 0, dy = ry < t ? -1 : ry > 1 - t ? 1 : 0;
      if (dx && scan(ix + dx, iy, x, y, tol)) return true;
      if (dy && scan(ix, iy + dy, x, y, tol)) return true;
      return !!(dx && dy) && scan(ix + dx, iy + dy, x, y, tol);
    },
    add(x, y) {
      const k = (Math.floor(x * inv) + 32768) * 65536 + (Math.floor(y * inv) + 32768);
      const b = map.get(k);
      if (b) b.push(x, y); else map.set(k, [x, y]);
    },
  };
}

/**
 * Every product g of the generators with d(g 0, 0) <= radius that can be reached from the identity through such
 * products (breadth-first, each element once: named by where it takes the middle, in hyperboloid coordinates,
 * where two different images are at least 2 sinh(least displacement / 2) apart at any distance).
 * outward: only steps that take the middle farther are followed. That loses nothing when the generators are the
 * elements across the sides of the middle's Dirichlet domain D: the straight way from g 0 to 0 leaves the tile g D
 * through a side, into a tile g s D whose middle is strictly nearer to 0; so every element is reached from the
 * identity by steps outward, all inside the ball.
 */
function walk(gens, radius, outward = false, max = 60000) {
  const lim = Math.cosh(radius / 2) ** 2;                          // |a|^2 <= cosh^2(r / 2)  <=>  d(g 0, 0) <= r
  const seen = pointSet(0.25), out = [sI()];
  seen.add(0, 0);
  for (let head = 0; head < out.length; head++) {
    const g = out[head], g2 = (g[0] * g[0] + g[1] * g[1]) * (1 - 1e-9);
    for (let s = 0; s < gens.length; s++) {
      // |a|^2 of the product first: a = a_g a_s + b_g conj(b_s)
      const t = gens[s], pr = g[0] * t[0] - g[1] * t[1] + g[2] * t[2] + g[3] * t[3], pi = g[0] * t[1] + g[1] * t[0] + g[3] * t[2] - g[2] * t[3], q2 = pr * pr + pi * pi;
      if (q2 > lim * (1 + 1e-9) || (outward && q2 <= g2)) continue;
      const h = smul(g, t), a2 = h[0] * h[0] + h[1] * h[1];
      if (a2 > lim) continue;
      const x = 2 * (h[0] * h[2] - h[1] * h[3]), y = 2 * (h[0] * h[3] + h[1] * h[2]);      // 2 a b: the image of the middle
      if (seen.has(x, y, 1e-7 * (1 + a2))) continue;
      seen.add(x, y); out.push(h);
      if (out.length > max) throw new Error('kf-group: more than ' + max + ' elements within ' + radius.toFixed(2));
    }
  }
  return out;
}

/** The hyperbolic area of a convex polygon given by its corners in the Klein disc, in order: (m - 2) pi - the angles. */
function areaOf(verts) {
  const m = verts.length, P = verts.map((k) => { const s = 1 / (1 + Math.sqrt(Math.max(0, 1 - k[0] * k[0] - k[1] * k[1]))); return [k[0] * s, k[1] * s]; });
  let sum = 0;
  for (let i = 0; i < m; i++) {
    const t = sto0(P[i]), a = mob(t, P[(i + m - 1) % m]), b = mob(t, P[(i + 1) % m]);
    sum += Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
  }
  return (m - 2) * Math.PI - sum;
}

/**
 * Are the polygon's sides paired by their own elements? For every side (the stretch of the bisector of 0 and g 0
 * between two corners), g^-1 must carry it onto the side of g^-1, corner to corner. (Poincare's condition: a convex
 * polygon whose sides are so paired by elements of the group is a fundamental polygon of the subgroup they generate.)
 */
function sidesPaired(dir, els, tol = 1e-8) {
  const V = dir.verts, m = V.length;
  const toP = (k) => { const s = 1 / (1 + Math.sqrt(Math.max(0, 1 - k[0] * k[0] - k[1] * k[1]))); return [k[0] * s, k[1] * s]; };
  const toK = (w) => { const s = 2 / (1 + cabs2(w)); return [w[0] * s, w[1] * s]; };
  const img = els.map((g) => mob(g, [0, 0]));
  // the side between corner j and j + 1 lies on the bisector of exactly one touching element
  const sideOf = new Map();
  for (let j = 0; j < m; j++) {
    const a = V[j], b = V[(j + 1) % m];
    let owner = -1;
    for (const i of dir.touch) { const q = img[i], r2 = cabs2(q); if (Math.abs(a[0] * q[0] + a[1] * q[1] - r2) < 1e-9 && Math.abs(b[0] * q[0] + b[1] * q[1] - r2) < 1e-9) { owner = i; break; } }
    if (owner < 0 || sideOf.has(owner)) return false;
    sideOf.set(owner, [a, b]);
  }
  for (const [i, [a, b]] of sideOf) {
    const gi = sinv(els[i]), back = mob(gi, [0, 0]);
    let j = -1;
    for (const k of sideOf.keys()) if (Math.hypot(img[k][0] - back[0], img[k][1] - back[1]) < 1e-9) { j = k; break; }
    if (j < 0) return false;
    const [c, d] = sideOf.get(j), a2 = toK(mob(gi, toP(a))), b2 = toK(mob(gi, toP(b)));
    if (Math.hypot(a2[0] - d[0], a2[1] - d[1]) > tol || Math.hypot(b2[0] - c[0], b2[1] - c[1]) > tol) return false;
  }
  return true;
}

/**
 * The Dirichlet domain D of the middle, found WITHOUT a search to a radius. From any group elements, the polygon of
 * their bisectors contains D. It IS D when its sides are paired by their own elements (sidesPaired: then it is a
 * fundamental polygon of the subgroup those elements generate) and its area is the orbifold's (then that subgroup
 * is the whole group: the index is area / area). So: start from the generators and their products, and add
 * products of the elements at the polygon's sides and corners (with each other and with the generators) for as
 * long as one of them cuts the polygon; stop when both conditions hold. Returns { els, dir } (the elements used,
 * and kf-cpu's dirichlet of them), or null (the caller then searches tiles to a radius, as before).
 * What is proved is the certificate; that the products find every side is experience, not proof.
 */
function certify(gens, areaO) {
  const seen = pointSet(0.25), els = [];
  const add = (g) => {
    const a2 = g[0] * g[0] + g[1] * g[1], x = 2 * (g[0] * g[2] - g[1] * g[3]), y = 2 * (g[0] * g[3] + g[1] * g[2]);
    if (a2 > 1e7 || seen.has(x, y, 1e-7 * (1 + a2))) return false;
    seen.add(x, y); els.push(g); return true;
  };
  add(sI());
  for (const g of gens) add(g);
  for (const g of gens) for (const h of gens) add(smul(g, h));
  for (let round = 0; round < 24; round++) {
    const dir = dirichlet(els.map((g) => mob(g, [0, 0])));
    if (Number.isFinite(dir.R) && Math.abs(areaOf(dir.verts) - areaO) <= 1e-3 * areaO && sidesPaired(dir, els)) return { els, dir };
    // products of the side elements; kept if their bisector cuts a corner off (the polygon unbounded: kept anyway)
    const side = dir.touch.map((i) => els[i]).concat(gens);
    let cut = 0;
    const tryAll = (A, B) => {
      for (const g of A) for (const h of B) {
        const k = smul(g, h), q = mob(k, [0, 0]), r2 = cabs2(q);
        if (r2 < 1e-18) continue;
        if (Number.isFinite(dir.R) && !dir.verts.some((v) => v[0] * q[0] + v[1] * q[1] - r2 > 1e-12)) continue;
        if (add(k)) cut++;
      }
    };
    tryAll(side, side);
    if (!cut && els.length < 400) { const pool = els.slice(); tryAll(side, pool); tryAll(pool, side); }   // a wider net: with everything met so far
    if (!cut) return null;
  }
  return null;
}

/** The fold's data of a hyperbolic state. */
export function groupH({ slots, orders, feats, rho, seeds = [], refs = null, centre = null, turn = 0, pad = 0.05, certificate = true, delta = 0 }) {
  const opts_noCert = !certificate;
  // 1. the fold frame
  const c = centre || normH([0, 1, 2].map((e) => slots.reduce((s, p) => s + p[e], 0)));
  const Cpsu = smul(srot(turn), sto0(toDisc(c)));
  const into = (P) => mob(Cpsu, toDisc(P));
  const p = slots.map(into);                                       // A, B, C, D in the fold frame's disc
  const rot = p.map((q, s) => smul(sfrom0(q), smul(srot(TAU / orders[s]), sto0(q))));
  // 2. the cut's hexagon X(-1) A B D C Y(-1) and its side pairings
  const RA = rot[0], RC = rot[2], T = smul(rot[0], rot[1]);
  const hex = [mob(RA, p[1]), p[0], p[1], p[3], p[2], mob(sinv(RC), p[3])];
  const reach0 = Math.max(...hex.map((v) => 2 * Math.atanh(Math.sqrt(cabs2(v)))));
  const sides = [RA, sinv(RA), RC, sinv(RC), T, sinv(T)];
  // 3. the Dirichlet domain of the centre. First by certificate (no radius, no hexagon: the cost does not depend on
  //    the cut); the elements within 2 R then come from a walk outward over the domain's own sides.
  const areaO = TAU * (2 - orders.reduce((sum, n) => sum + 1 / n, 0));
  const gens = [rot[0], rot[1], rot[2], rot[3]].flatMap((g) => [g, sinv(g)]).concat([T, sinv(T)]);
  const cert = opts_noCert ? null : certify(gens, areaO);
  // (the fall-back: tiles of the hexagon out to a radius.
  //  a centre handed in may lie outside the hexagon: then tiles are walked one reach further. Inside: the middle,
  //  seen from the hexagon's corners in the Klein disc, is on one side of every edge; the hexagon is convex.)
  const kl = hex.map((v) => { const k = 2 / (1 + cabs2(v)); return [k * v[0], k * v[1]]; });
  const turnsOf = kl.map((a, i) => { const b = kl[(i + 1) % 6]; return a[0] * b[1] - a[1] * b[0]; });
  const inside = turnsOf.every((t) => t >= -1e-9) || turnsOf.every((t) => t <= 1e-9);
  const extra = inside ? reach0 : 2 * reach0;
  let r1 = Math.min(2 * reach0, 3.2), dir = null, els, certified = false;
  if (cert) {
    r1 = 2 * cert.dir.R + Math.max(0.05, delta);
    els = walk(cert.dir.touch.map((i) => cert.els[i]), r1, true);
    dir = dirichlet(els.map((g) => mob(g, [0, 0])));
    certified = Math.abs(dir.R - cert.dir.R) <= 1e-9;              // (they must agree; if not, the old way decides)
    if (!certified) r1 = Math.min(2 * reach0, 3.2);
  }
  if (!certified) for (let round = 0; round < 8; round++) {
    const lim = Math.cosh(r1 / 2) ** 2;
    els = walk(sides, r1 + extra).filter((g) => g[0] * g[0] + g[1] * g[1] <= lim);
    dir = dirichlet(els.map((g) => mob(g, [0, 0])));
    if (2 * dir.R + delta <= r1) break;
    r1 = Number.isFinite(dir.R) ? 2 * dir.R + delta + 0.2 : r1 + 1.5;        // (not closed yet: the list was too short)
    if (r1 > 12) throw new Error('kf-group: the home tile is too long (radius beyond 6)');
  }
  const R = dir.R;
  // (the list is whole only out to r1: an element beyond it moves the middle by more than r1, so "one step is exact"
  //  holds within r1 / 2 at most; without this cap a list made of touching elements alone would claim it everywhere)
  const ronce = Math.min(dir.ronce, r1 / 2);
  // the touching elements first, then (for the proof of progress, and unused by default) the rest within 2 R
  const touching = new Set(dir.touch);
  const disp = (g) => Math.acosh(Math.max(1, 2 * (g[0] * g[0] + g[1] * g[1]) - 1));
  const list = [];
  els.forEach((g, i) => { const d = disp(g); if (d > 1e-9 && (touching.has(i) || d <= 2 * R + delta + 1e-9)) list.push({ g, d, touch: touching.has(i) }); });
  list.sort((a, b) => (a.touch === b.touch ? a.d - b.d : a.touch ? -1 : 1));
  const elements = list.map((e) => e.g), nTouch = dir.touch.length;
  const amax = Math.max(...elements.map((g) => Math.hypot(g[0], g[1])));
  const fold = {
    kind: 'H', Cpsu, R, rin: dir.rin, ronce, verts: dir.verts, corners: dir.verts.length, elements, nTouch, nScan: nTouch,
    in2: Math.tanh(0.5 * dir.rin * 0.98) ** 2, onceTouch2: Math.tanh(0.5 * ronce * 0.999) ** 2, onceFull2: Math.tanh(0.5 * (R + delta) * 0.999) ** 2, delta,
    eps: 1e-5 + 6e-7 * amax * amax, rho, margin: pad,
  };
  // 4. the atoms
  const touch = elements.slice(0, nTouch);
  const bases = [];
  for (let f = 0; f < 4; f++) {
    const s = feats.indexOf(f), target = refs ? into(refs[f]) : p[feats.indexOf((f + 1) % 4)];
    bases.push({ p: p[s], x: target, n: orders[s] });
  }
  for (const sd of seeds) bases.push({ p: into(sd.p), x: into(sd.x), n: sd.n });
  const reach = R + rho + pad, limA = Math.sinh(reach / 2) ** 2;
  const tiles = walk(touch, reach + R, true);
  const atoms = [], start = [0];
  for (const b of bases) {
    // into the home tile first (the same descent as the shader's fold), the reference point carried along
    let w = b.p, x = b.x;
    for (let it = 0; it < 64; it++) {
      let best = 1 - 1e-12, bi = -1;
      for (let i = 0; i < touch.length; i++) { const g = touch[i], dr = g[2] * w[0] + g[3] * w[1] + g[0], di = g[2] * w[1] - g[3] * w[0] - g[1], q = dr * dr + di * di; if (q < best) { best = q; bi = i; } }
      if (bi < 0) break;
      w = mob(touch[bi], w); x = mob(touch[bi], x);
    }
    const seen = pointSet(0.25), mine = [];
    for (const g of tiles) {
      const a = mob(g, w), r2 = cabs2(a), s2 = r2 / (1 - r2);                 // sinh^2(d(a, 0) / 2)
      if (s2 > limA) continue;
      const k = 2 / (1 - r2), X = k * a[0], Y = k * a[1];
      if (seen.has(X, Y, 1e-7 * (1 + k))) continue;
      seen.add(X, Y);
      // the reference direction as seen in the disc at a: the direction of (x' - a) / (1 - conj(a) x'), x' = g x
      const xa = mob(g, x), dx = xa[0] - a[0], dy = xa[1] - a[1], qr = 1 - (a[0] * xa[0] + a[1] * xa[1]), qi = a[0] * xa[1] - a[1] * xa[0];
      let ur = dx * qr - dy * qi, ui = dx * qi + dy * qr;                     // (x' - a) conj(1 - conj(a) x'), a positive multiple
      const l = Math.hypot(ur, ui); ur /= l; ui /= l;
      let pr = ur, pi = ui;
      for (let j = 1; j < b.n; j++) { const t = pr * ur - pi * ui; pi = pr * ui + pi * ur; pr = t; }
      mine.push([s2, a[0], a[1], pr, -pi]);
    }
    mine.sort((u, v) => u[0] - v[0]);
    for (const m of mine) atoms.push(m[1], m[2], m[3], m[4]);
    start.push(atoms.length / 4);
  }
  fold.atoms = atoms; fold.start = start; fold.orders = bases.map((b) => b.n);
  fold.counts = { walked1: els.length, tiles: tiles.length, r1, reach0, certified, certEls: cert ? cert.els.length : 0 };
  return fold;
}

/** The fold's data of a flat state: the lattice of slides in a reduced basis, the cell about the centre. */
export function groupE({ cone, rho, seeds = [], centre = null, turn = 0, pad = 0.05 }) {
  const c = centre || [0, 1].map((e) => cone.reduce((s, q) => s + q[e], 0) / 4);
  let u = [2 * (cone[1][0] - cone[0][0]), 2 * (cone[1][1] - cone[0][1])], v = [2 * (cone[2][0] - cone[0][0]), 2 * (cone[2][1] - cone[0][1])];
  for (let guard = 0; guard < 100; guard++) {
    if (cabs2(v) < cabs2(u)) [u, v] = [v, u];
    const m = Math.round((u[0] * v[0] + u[1] * v[1]) / cabs2(u));
    if (m === 0) break;
    v = [v[0] - m * u[0], v[1] - m * u[1]];
  }
  const ct = Math.cos(turn), st = Math.sin(turn);
  const rot = (q) => [ct * q[0] - st * q[1], st * q[0] + ct * q[1]];
  const into = (q) => rot([q[0] - c[0], q[1] - c[1]]);
  const U = rot(u), V = rot(v), det = U[0] * V[1] - U[1] * V[0];
  const R = 0.5 * Math.max(Math.hypot(U[0] + V[0], U[1] + V[1]), Math.hypot(U[0] - V[0], U[1] - V[1]));
  const dirTo = (a, b) => { const d = rot([b[0] - a[0], b[1] - a[1]]); return Math.atan2(d[1], d[0]); };
  const bases = cone.map((q, f) => ({ reps: [{ p: into(q), th: dirTo(q, cone[(f + 1) % 4]) }], n: 2 }));
  for (const sd of seeds) {                                         // a generic point: its images under the half turn about P too
    const P = cone[0], q2 = [2 * P[0] - sd.p[0], 2 * P[1] - sd.p[1]], th = dirTo(sd.p, sd.x);
    bases.push({ reps: [{ p: into(sd.p), th }, { p: into(q2), th: th + Math.PI }], n: sd.n });
  }
  const reach = R + rho + pad, atoms = [], start = [0];
  const maxP = Math.max(...bases.flatMap((b) => b.reps.map((r) => Math.hypot(r.p[0], r.p[1]))));
  const N = Math.ceil((reach + maxP + R) / (Math.abs(det) / Math.max(Math.hypot(...U), Math.hypot(...V)))) + 3;
  for (const b of bases) {
    const mine = [];
    for (const r of b.reps) for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
      const w = [r.p[0] + i * U[0] + j * V[0], r.p[1] + i * U[1] + j * V[1]], d = Math.hypot(w[0], w[1]);
      if (d <= reach) mine.push([d, w[0], w[1], Math.cos(b.n * r.th), -Math.sin(b.n * r.th)]);
    }
    mine.sort((x, y) => x[0] - y[0]);
    for (const m of mine) atoms.push(m[1], m[2], m[3], m[4]);
    start.push(atoms.length / 4);
  }
  return { kind: 'E', c: [c[0], c[1]], turn, R, B: [U[0], V[0], U[1], V[1]], Binv: [V[1] / det, -V[0] / det, -U[1] / det, U[0] / det],
    atoms, start, orders: bases.map((b) => b.n), rho, margin: pad };
}

export { ddist };
