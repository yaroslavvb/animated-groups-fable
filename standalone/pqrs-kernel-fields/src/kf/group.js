// group.js — the group of a state as the field core needs it: a fold into the Dirichlet domain of a centre, and the
// images of the four cone points within reach. Pure arithmetic in float64; no DOM, no engine import.
//
// Grown from the render design's prototype (dev/render-proto/kf-group.mjs and kf-cpu.mjs, measured there: the fold's
// certificate, the outward walk, the touching list). What is new here:
//   * every image carries the turn its group element makes at the base point (rotOf): the field's per-atom reference
//     is the base atom's, carried by that turn (data.js);
//   * tilesNear(fold, p, rho): every tile g D_c that meets the ball B(p, rho) for ANY point p (not only the centre), by
//     a breadth-first walk over the tiles that may meet it (a centre test and a half-plane test, both necessary
//     conditions): the reference of a label is read from a ball about ONE image of its cone point.
//
// CONVENTIONS (the prototype's)
//   A point of the hyperbolic plane is a point w = [x, y] of the Poincare disc of a FOLD FRAME: the pair frame of a
//   state moved so that a chosen centre c is the disc's middle. A group element is a spinor g = [ar, ai, br, bi],
//   w -> (a w + b) / (conj(b) w + conj(a)), |a|^2 - |b|^2 = 1. 2222: a point [x, y] of the plane, the fold frame is the
//   pair frame shifted so that c is the origin (and turned by `turn`).

const TAU = 2 * Math.PI;

// ---- complex numbers and spinors ---------------------------------------------------------------------------------------

export const cabs2 = (a) => a[0] * a[0] + a[1] * a[1];
/** g(w) for a spinor g. */
export function mob(g, w) {
  const nr = g[0] * w[0] - g[1] * w[1] + g[2], ni = g[0] * w[1] + g[1] * w[0] + g[3];
  const dr = g[2] * w[0] + g[3] * w[1] + g[0], di = g[2] * w[1] - g[3] * w[0] - g[1];
  const d2 = dr * dr + di * di;
  return [(nr * dr + ni * di) / d2, (ni * dr - nr * di) / d2];
}
/** g1 after g2 (renormalised onto |a|^2 - |b|^2 = 1). */
export function smul(g1, g2) {
  const [a1r, a1i, b1r, b1i] = g1, [a2r, a2i, b2r, b2i] = g2;
  const g = [
    a1r * a2r - a1i * a2i + b1r * b2r + b1i * b2i,
    a1r * a2i + a1i * a2r + b1i * b2r - b1r * b2i,
    a1r * b2r - a1i * b2i + b1r * a2r + b1i * a2i,
    a1r * b2i + a1i * b2r + b1i * a2r - b1r * a2i,
  ];
  const s = 1 / Math.sqrt(g[0] * g[0] + g[1] * g[1] - g[2] * g[2] - g[3] * g[3]);
  return [g[0] * s, g[1] * s, g[2] * s, g[3] * s];
}
export const sinv = (g) => [g[0], -g[1], -g[2], -g[3]];
export const sI = () => [1, 0, 0, 0];
/** The spinor of the turn by th about the disc's middle; of the slide taking the middle to p; and its inverse. */
export const srot = (th) => [Math.cos(th / 2), Math.sin(th / 2), 0, 0];
export const sfrom0 = (p) => { const s = 1 / Math.sqrt(1 - p[0] * p[0] - p[1] * p[1]); return [s, 0, s * p[0], s * p[1]]; };
export const sto0 = (p) => { const s = 1 / Math.sqrt(1 - p[0] * p[0] - p[1] * p[1]); return [s, 0, -s * p[0], -s * p[1]]; };
/** Hyperbolic distance of two disc points. */
export function ddist(u, v) {
  const dx = u[0] - v[0], dy = u[1] - v[1];
  return 2 * Math.asinh(Math.sqrt((dx * dx + dy * dy) / ((1 - cabs2(u)) * (1 - cabs2(v)))));
}
export const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
export const fromDisc = (w) => { const r2 = cabs2(w), s = 2 / (1 - r2); return [s * w[0], s * w[1], (1 + r2) / (1 - r2)]; };
/**
 * The unit complex number by which g turns directions at w: g'(w) / |g'(w)|. With D = conj(b) w + conj(a),
 * g'(w) = 1 / D^2, so the turn is conj(D)^2 / |D|^2.
 */
export function rotOf(g, w) {
  const dr = g[2] * w[0] + g[3] * w[1] + g[0], di = g[2] * w[1] - g[3] * w[0] - g[1], q = dr * dr + di * di;
  return [(dr * dr - di * di) / q, (-2 * dr * di) / q];
}

/**
 * The 3 x 3 Lorentz matrix (flat, row-major, acting on hyperboloid columns [x, y, z]) of a spinor: toDisc(M p) =
 * mob(g, toDisc(p)). From Z -> g Z g^dagger on Z = [[z, x + i y], [x - i y, z]].
 */
export function lorentzOf(g) {
  const [ar, ai, br, bi] = g;
  // columns: images of e_x, e_y, e_z
  const col = (z00, z01r, z01i) => {
    // Z = [[z00, z01], [conj(z01), z00]]; g Z g^dagger = [[a, b], [conj b, conj a]] Z [[conj a, b], [conj b, a]]
    // top-left entry z' = |a|^2 z00 + a z01 b-bar-ish ... computed as a product of 2 x 2 complex matrices
    const A = [[[ar, ai], [br, bi]], [[br, -bi], [ar, -ai]]];
    const Z = [[[z00, 0], [z01r, z01i]], [[z01r, -z01i], [z00, 0]]];
    const Ad = [[[ar, -ai], [br, bi]], [[br, -bi], [ar, ai]]];
    const m = (X, Y) => [0, 1].map((i) => [0, 1].map((j) => {
      let re = 0, im = 0;
      for (let k = 0; k < 2; k++) { const x = X[i][k], y = Y[k][j]; re += x[0] * y[0] - x[1] * y[1]; im += x[0] * y[1] + x[1] * y[0]; }
      return [re, im];
    }));
    const R = m(m(A, Z), Ad);
    return [R[0][1][0], R[0][1][1], R[0][0][0]];          // x', y', z'
  };
  const cx = col(0, 1, 0), cy = col(0, 0, 1), cz = col(1, 0, 0);
  return [cx[0], cy[0], cz[0], cx[1], cy[1], cz[1], cx[2], cy[2], cz[2]];
}
/**
 * The spinor of a Lorentz motion M (flat, row-major): its image of the origin gives b / conj(a), the direction in which
 * it carries the x axis at the origin gives the turn. |a|^2 = (z + 1) / 2 from the image's z: no 1 - |p|^2 is formed.
 */
export function spinorOf(M) {
  const x = M[2], y = M[5], z = M[8];
  const ex = [M[0], M[3], M[6]];                      // image of the tangent vector e_x at the origin
  const k = 1 / (1 + z);
  const vx = ex[0] * k - x * ex[2] * k * k, vy = ex[1] * k - y * ex[2] * k * k;
  const th = Math.atan2(vy, vx), am = Math.sqrt((z + 1) / 2);
  const ar = am * Math.cos(th / 2), ai = am * Math.sin(th / 2);
  // b = p conj(a), p = (x + i y) / (1 + z)
  const pr = x * k, pi = y * k;
  return [ar, ai, pr * ar + pi * ai, pi * ar - pr * ai];
}

// ---- point sets ---------------------------------------------------------------------------------------------------------

/** Plane points with "is one already here, within tol?" (tol far below the cell). */
export function pointSet(cell) {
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

// ---- the Dirichlet domain of the fold frame's middle (the prototype's) --------------------------------------------------

/**
 * From the images q_i = g_i(0) of the middle: the polygon D of points nearer to the middle than to any q_i (Klein disc
 * corners `verts`), R its circumradius about the middle, rin half the least displacement, touch the indices whose
 * tile touches D (bisector through a corner), ronce half the least displacement among the others.
 */
export function dirichlet(images) {
  let poly = [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]];
  let least = Infinity;
  const order = images.map((q, i) => ({ q, i, r2: cabs2(q) })).sort((x, y) => x.r2 - y.r2);
  for (const { q, r2 } of order) {
    if (r2 < 1e-18) continue;
    const dd = 2 * Math.atanh(Math.sqrt(r2));
    if (dd < least) least = dd;
    const out = [];
    for (let j = 0; j < poly.length; j++) {
      const a = poly[j], b = poly[(j + 1) % poly.length];
      const fa = a[0] * q[0] + a[1] * q[1] - r2, fb = b[0] * q[0] + b[1] * q[1] - r2;
      if (fa <= 0) out.push(a);
      if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
    }
    poly = out;
  }
  const verts = [];
  for (const v of poly) if (!verts.some((u) => Math.hypot(u[0] - v[0], u[1] - v[1]) < 1e-9)) verts.push(v);
  let R = 0;
  for (const v of verts) { const r = Math.hypot(v[0], v[1]); if (r >= 1) return { verts, R: Infinity, rin: least / 2, touch: [], ronce: 0 }; R = Math.max(R, Math.atanh(r)); }
  const touch = [];
  let ronce = Infinity;
  images.forEach((q, i) => {
    const r2 = cabs2(q);
    if (r2 < 1e-18) return;
    if (verts.some((v) => Math.abs(v[0] * q[0] + v[1] * q[1] - r2) < 1e-9)) touch.push(i);
    else ronce = Math.min(ronce, Math.atanh(Math.sqrt(r2)));
  });
  return { verts, R, rin: least / 2, touch, ronce };
}

/**
 * Every product g of the generators with d(g 0, 0) <= radius reached from the identity through such products
 * (breadth-first, each once: named by the image of the middle). outward: only steps that take the middle farther
 * (complete when the generators are the elements across the sides of the middle's Dirichlet domain).
 */
function walk(gens, radius, outward = false, max = 60000) {
  const lim = Math.cosh(radius / 2) ** 2;
  const seen = pointSet(0.25), out = [sI()];
  seen.add(0, 0);
  for (let head = 0; head < out.length; head++) {
    const g = out[head], g2 = (g[0] * g[0] + g[1] * g[1]) * (1 - 1e-9);
    for (let s = 0; s < gens.length; s++) {
      const t = gens[s], pr = g[0] * t[0] - g[1] * t[1] + g[2] * t[2] + g[3] * t[3], pi = g[0] * t[1] + g[1] * t[0] + g[3] * t[2] - g[2] * t[3], q2 = pr * pr + pi * pi;
      if (q2 > lim * (1 + 1e-9) || (outward && q2 <= g2)) continue;
      const h = smul(g, t), a2 = h[0] * h[0] + h[1] * h[1];
      if (a2 > lim) continue;
      const x = 2 * (h[0] * h[2] - h[1] * h[3]), y = 2 * (h[0] * h[3] + h[1] * h[2]);
      if (seen.has(x, y, 1e-7 * (1 + a2))) continue;
      seen.add(x, y); out.push(h);
      if (out.length > max) throw new Error('kf group: more than ' + max + ' elements within ' + radius.toFixed(2));
    }
  }
  return out;
}

/** The hyperbolic area of a convex polygon given by its Klein corners, in order. */
function areaOf(verts) {
  const m = verts.length, P = verts.map((k) => { const s = 1 / (1 + Math.sqrt(Math.max(0, 1 - k[0] * k[0] - k[1] * k[1]))); return [k[0] * s, k[1] * s]; });
  let sum = 0;
  for (let i = 0; i < m; i++) {
    const t = sto0(P[i]), a = mob(t, P[(i + m - 1) % m]), b = mob(t, P[(i + 1) % m]);
    sum += Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
  }
  return (m - 2) * Math.PI - sum;
}

/** Are the polygon's sides paired by their own elements, corner to corner? (Poincare's condition.) */
function sidesPaired(dir, els, tol = 1e-8) {
  const V = dir.verts, m = V.length;
  const toP = (k) => { const s = 1 / (1 + Math.sqrt(Math.max(0, 1 - k[0] * k[0] - k[1] * k[1]))); return [k[0] * s, k[1] * s]; };
  const toK = (w) => { const s = 2 / (1 + cabs2(w)); return [w[0] * s, w[1] * s]; };
  const img = els.map((g) => mob(g, [0, 0]));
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

/** The Dirichlet domain of the middle by certificate (sides paired, area the orbifold's), or null. */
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
    if (!cut && els.length < 400) { const pool = els.slice(); tryAll(side, pool); tryAll(pool, side); }
    if (!cut) return null;
  }
  return null;
}

// ---- the fold of a hyperbolic state ---------------------------------------------------------------------------------------

const normH = (v) => { const n = Math.sqrt(v[2] * v[2] - v[0] * v[0] - v[1] * v[1]); return [v[0] / n, v[1] / n, v[2] / n]; };

/**
 * The fold's data of a hyperbolic state from its four home cone points.
 *   slots   home points by slot [A, B, C, D], hyperboloid [x, y, z] in the state's pair frame
 *   orders  orders by slot;  feats  the feature (0..3 = P, Q, R, S) of each slot
 *   centre  (optional) the fold's centre, a pair-frame hyperboloid point; default the middle of the four home points
 *   turn    (optional) a turn of the fold frame about its centre
 * Returns { kind: 'H', Cpsu (fold frame <- pair frame), R, rin, verts (Klein corners of D_c), elements (touching
 * first), nTouch, in2, onceTouch2, eps, half (the half-planes of D_c, for tilesNear), bases (by FEATURE: the home
 * cone point brought into D_c, a fold-frame disc point), ordersF (by feature), counts }.
 */
export function groupH({ slots, orders, feats, centre = null, turn = 0, certificate = true }) {
  const c = centre || normH([0, 1, 2].map((e) => slots.reduce((s, p) => s + p[e], 0)));
  const Cpsu = smul(srot(turn), sto0(toDisc(c)));
  const into = (P) => mob(Cpsu, toDisc(P));
  const p = slots.map(into);
  const rot = p.map((q, s) => smul(sfrom0(q), smul(srot(TAU / orders[s]), sto0(q))));
  const RA = rot[0], RC = rot[2], T = smul(rot[0], rot[1]);
  const hex = [mob(RA, p[1]), p[0], p[1], p[3], p[2], mob(sinv(RC), p[3])];
  const reach0 = Math.max(...hex.map((v) => 2 * Math.atanh(Math.sqrt(cabs2(v)))));
  const hexSides = [RA, sinv(RA), RC, sinv(RC), T, sinv(T)];
  const areaO = TAU * (2 - orders.reduce((sum, n) => sum + 1 / n, 0));
  const gens = [rot[0], rot[1], rot[2], rot[3]].flatMap((g) => [g, sinv(g)]).concat([T, sinv(T)]);
  const cert = certificate ? certify(gens, areaO) : null;
  const kl = hex.map((v) => { const k = 2 / (1 + cabs2(v)); return [k * v[0], k * v[1]]; });
  const turnsOf = kl.map((a, i) => { const b = kl[(i + 1) % 6]; return a[0] * b[1] - a[1] * b[0]; });
  const inside = turnsOf.every((t) => t >= -1e-9) || turnsOf.every((t) => t <= 1e-9);
  const extra = inside ? reach0 : 2 * reach0;
  let r1 = Math.min(2 * reach0, 3.2), dir = null, els, certified = false;
  if (cert) {
    r1 = 2 * cert.dir.R + 0.05;
    els = walk(cert.dir.touch.map((i) => cert.els[i]), r1, true);
    dir = dirichlet(els.map((g) => mob(g, [0, 0])));
    certified = Math.abs(dir.R - cert.dir.R) <= 1e-9;
    if (!certified) r1 = Math.min(2 * reach0, 3.2);
  }
  if (!certified) for (let round = 0; round < 8; round++) {
    const lim = Math.cosh(r1 / 2) ** 2;
    els = walk(hexSides, r1 + extra).filter((g) => g[0] * g[0] + g[1] * g[1] <= lim);
    dir = dirichlet(els.map((g) => mob(g, [0, 0])));
    if (2 * dir.R <= r1) break;
    r1 = Number.isFinite(dir.R) ? 2 * dir.R + 0.2 : r1 + 1.5;
    if (r1 > 12) throw new Error('kf group: the home tile is too long (radius beyond 6)');
  }
  const R = dir.R;
  const ronce = Math.min(dir.ronce, r1 / 2);
  const touching = new Set(dir.touch);
  const disp = (g) => Math.acosh(Math.max(1, 2 * (g[0] * g[0] + g[1] * g[1]) - 1));
  const list = [];
  els.forEach((g, i) => { const d = disp(g); if (d > 1e-9 && (touching.has(i) || d <= 2 * R + 1e-9)) list.push({ g, d, touch: touching.has(i) }); });
  list.sort((a, b) => (a.touch === b.touch ? a.d - b.d : a.touch ? -1 : 1));
  const elements = list.map((e) => e.g), nTouch = dir.touch.length;
  const amax = Math.max(...elements.map((g) => Math.hypot(g[0], g[1])));
  const touch = elements.slice(0, nTouch);
  // the half-planes of D_c, one per touching element: q = g(0), and the numbers of the distance to its bisector
  const halfOf = (g) => { const q = mob(g, [0, 0]), r2 = cabs2(q), ch = (1 + r2) / (1 - r2); return { q, a1: 1 - r2, norm: Math.sqrt(2 * (ch - 1)) }; };
  const half = touch.map(halfOf);
  // the SIDES of D_c: touching elements whose bisector holds two corners (the others touch D_c at a corner only)
  const sides = touch.filter((g) => { const q = mob(g, [0, 0]), r2 = cabs2(q); return dir.verts.filter((v) => Math.abs(v[0] * q[0] + v[1] * q[1] - r2) < 1e-9).length >= 2; });
  const halfS = sides.map(halfOf);
  // the base atoms: each home cone point brought into D_c by the descent the shader does (in float64)
  const bases = [null, null, null, null], ordersF = [0, 0, 0, 0];
  for (let f = 0; f < 4; f++) {
    const s = feats.indexOf(f);
    let w = p[s];
    for (let it = 0; it < 200; it++) {
      let best = 1 - 1e-12, bi = -1;
      for (let i = 0; i < touch.length; i++) { const g = touch[i], dr = g[2] * w[0] + g[3] * w[1] + g[0], di = g[2] * w[1] - g[3] * w[0] - g[1], q = dr * dr + di * di; if (q < best) { best = q; bi = i; } }
      if (bi < 0) break;
      w = mob(touch[bi], w);
    }
    bases[f] = w; ordersF[f] = orders[s];
  }
  return {
    kind: 'H', Cpsu, R, rin: dir.rin, ronce, verts: dir.verts, corners: dir.verts.length, elements, nTouch,
    in2: Math.tanh(0.5 * dir.rin * 0.98) ** 2, onceTouch2: Math.tanh(0.5 * ronce * 0.999) ** 2,
    eps: 1e-5 + 6e-7 * amax * amax, half, sides, halfS, bases, ordersF, touch,
    counts: { walked: els.length, certified, r1 },
  };
}

/**
 * Every tile g D_c that meets at least one of the balls B(p_i, rho_i) (p_i fold-frame disc points), and possibly a few
 * more, with a mask of the balls each one may meet (bit i). A breadth-first walk from D_c across D_c's SIDES, entering a
 * tile only if, for some ball, two necessary conditions for meeting it hold: d(g^-1 p, 0) <= rho + R (a tile lies
 * within R of its middle) and, for every side of D_c, g^-1 p lies at most rho beyond that side's line.
 * Complete for every ball's open interior: two points of an open ball are joined by a segment inside it that meets
 * no corner of the tiling, so the tiles meeting the open ball are joined to D_c's (which holds the ball's centre or
 * meets it) across sides of tiles that meet it, and every such tile passes the ball's test. (A tile that touches a
 * ball only on its boundary sphere holds nothing that adds: every weight here vanishes at the edge of its ball.)
 * Returns { n, g: Float64Array(4 n) spinors (the identity first), mask: Uint32Array(n) }.
 */
export function tileWalk(fold, balls, max = 400000) {
  const { sides, halfS, R } = fold, nb = balls.length, ns = sides.length;
  const bp = new Float64Array(2 * nb), chLim = new Float64Array(nb), shLim = new Float64Array(nb);
  balls.forEach((b, i) => { bp[2 * i] = b.p[0]; bp[2 * i + 1] = b.p[1]; chLim[i] = Math.cosh(b.rho + R); shLim[i] = Math.sinh(b.rho); });
  const hq = new Float64Array(2 * ns), ha1 = new Float64Array(ns), sg = new Float64Array(4 * ns);
  const hn2 = new Float64Array(ns);
  halfS.forEach((h, i) => { hq[2 * i] = h.q[0]; hq[2 * i + 1] = h.q[1]; ha1[i] = h.a1; hn2[i] = h.norm; });
  sides.forEach((g, i) => sg.set(g, 4 * i));
  let cap = 1024, G4 = new Float64Array(4 * cap), mask = new Uint32Array(cap), n = 0;
  const grow = () => { cap *= 2; const a = new Float64Array(4 * cap); a.set(G4); G4 = a; const m = new Uint32Array(cap); m.set(mask); mask = m; };
  // the tiles seen, by the image of the middle (hyperboloid x, y = 2 a b), in an open-addressing table of points:
  // distinct middles are at least 2 r_in apart there (the xy distance of two hyperboloid points is at least their
  // hyperbolic distance), the same middle reached twice differs by rounding only; equal = within tol
  let hcap = 4096, hx = new Float64Array(hcap), hy = new Float64Array(hcap), hused = new Uint8Array(hcap), hn = 0;
  const cellHash = (ix, iy) => ((Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663)) >>> 0) & (hcap - 1);
  // is a point within tol of (x, y) stored under cell (ix, iy)? (points are stored under the cell of half-units they fall in)
  const probe = (ix, iy, x, y, tol) => {
    let h = cellHash(ix, iy);
    while (hused[h]) {
      if (Math.abs(hx[h] - x) <= tol && Math.abs(hy[h] - y) <= tol) return true;
      h = (h + 1) & (hcap - 1);
    }
    return false;
  };
  const insertAt = (ix, iy, x, y) => {
    let h = cellHash(ix, iy);
    while (hused[h]) h = (h + 1) & (hcap - 1);
    hx[h] = x; hy[h] = y; hused[h] = 1; hn++;
  };
  const seenOrAdd = (x, y) => {
    const tol = 1e-7 * (1 + Math.abs(x) + Math.abs(y)), fx = 2 * x, fy = 2 * y, ix = Math.floor(fx), iy = Math.floor(fy);
    if (probe(ix, iy, x, y, tol)) return true;
    // the same point, rounded otherwise, may have fallen in a neighbouring cell: only possible within tol of an edge
    const ex = fx - ix, ey = fy - iy, t2 = 2 * tol;
    const nx = ex < t2 ? -1 : ex > 1 - t2 ? 1 : 0, ny = ey < t2 ? -1 : ey > 1 - t2 ? 1 : 0;
    if (nx && probe(ix + nx, iy, x, y, tol)) return true;
    if (ny && probe(ix, iy + ny, x, y, tol)) return true;
    if (nx && ny && probe(ix + nx, iy + ny, x, y, tol)) return true;
    if (2 * (hn + 1) > hcap) {
      const ox = hx, oy = hy, ou = hused, oc = hcap;
      hcap *= 2; hx = new Float64Array(hcap); hy = new Float64Array(hcap); hused = new Uint8Array(hcap); hn = 0;
      for (let i = 0; i < oc; i++) if (ou[i]) insertAt(Math.floor(2 * ox[i]), Math.floor(2 * oy[i]), ox[i], oy[i]);
    }
    insertAt(ix, iy, x, y);
    return false;
  };
  const test = (a0, a1, b0, b1) => {
    let m = 0;
    for (let i = 0; i < nb; i++) {
      // q = g^-1 (p) = (conj(a) p - b) / (-conj(b) p + a)
      const px = bp[2 * i], py = bp[2 * i + 1];
      const nr = a0 * px + a1 * py - b0, ni = a0 * py - a1 * px - b1;
      const dr = a0 - (b0 * px + b1 * py), di = a1 - (b0 * py - b1 * px);
      const d2 = dr * dr + di * di, qx = (nr * dr + ni * di) / d2, qy = (ni * dr - nr * di) / d2;
      const r2 = qx * qx + qy * qy, a1q = 1 - r2;
      if (!(a1q > 0)) continue;
      const ch0 = (1 + r2) / a1q;
      if (ch0 > chLim[i]) continue;
      let ok = true;
      const lim = shLim[i];
      for (let s = 0; s < ns; s++) {
        const dx = qx - hq[2 * s], dy = qy - hq[2 * s + 1], chq = 1 + (2 * (dx * dx + dy * dy)) / (a1q * ha1[s]);
        if (ch0 - chq > lim * hn2[s]) { ok = false; break; }
      }
      if (ok) m |= 1 << i;
    }
    return m;
  };
  G4[0] = 1; G4[1] = 0; G4[2] = 0; G4[3] = 0; mask[0] = (1 << nb) - 1; n = 1;
  seenOrAdd(0, 0);
  for (let head = 0; head < n; head++) {
    const g0 = G4[4 * head], g1 = G4[4 * head + 1], g2 = G4[4 * head + 2], g3 = G4[4 * head + 3];
    for (let s = 0; s < ns; s++) {
      const t0 = sg[4 * s], t1 = sg[4 * s + 1], t2 = sg[4 * s + 2], t3 = sg[4 * s + 3];
      let h0 = g0 * t0 - g1 * t1 + g2 * t2 + g3 * t3, h1 = g0 * t1 + g1 * t0 + g3 * t2 - g2 * t3;
      let h2 = g0 * t2 - g1 * t3 + g2 * t0 + g3 * t1, h3 = g0 * t3 + g1 * t2 + g3 * t0 - g2 * t1;
      const sc = 1 / Math.sqrt(h0 * h0 + h1 * h1 - h2 * h2 - h3 * h3);
      h0 *= sc; h1 *= sc; h2 *= sc; h3 *= sc;
      const x = 2 * (h0 * h2 - h1 * h3), y = 2 * (h0 * h3 + h1 * h2);
      if (seenOrAdd(x, y)) continue;
      const m = test(h0, h1, h2, h3);
      if (!m) continue;
      if (n >= cap) grow();
      G4[4 * n] = h0; G4[4 * n + 1] = h1; G4[4 * n + 2] = h2; G4[4 * n + 3] = h3; mask[n] = m; n++;
      if (n > max) throw new Error('kf group: more than ' + max + ' tiles near the balls');
    }
  }
  return { n, g: G4, mask };
}

/**
 * Over the tiles of a walk that may meet ball i: every image g b of the base point b within `reach` of p, found once
 * from each of the `mult` tiles round it (mult = the order of b's stabiliser: exactly the g with g^-1 (image) = b).
 * visit(ax, ay, s2, rotRe, rotIm) is called for each find; s2 = sinh^2(d / 2) of the distance to p.
 */
export function eachImage(walked, bit, b, p, reach, visit) {
  const { n, g, mask } = walked, lim = Math.sinh(reach / 2) ** 2, a1p = 1 - (p[0] * p[0] + p[1] * p[1]), bx = b[0], by = b[1];
  for (let k = 0; k < n; k++) {
    if (!(mask[k] & (1 << bit))) continue;
    const a0 = g[4 * k], a1 = g[4 * k + 1], b0 = g[4 * k + 2], b1 = g[4 * k + 3];
    const nr = a0 * bx - a1 * by + b0, ni = a0 * by + a1 * bx + b1;
    const dr = b0 * bx + b1 * by + a0, di = b0 * by - b1 * bx - a1, d2 = dr * dr + di * di;
    const ax = (nr * dr + ni * di) / d2, ay = (ni * dr - nr * di) / d2;
    const r2 = ax * ax + ay * ay, dx = ax - p[0], dy = ay - p[1], s2 = (dx * dx + dy * dy) / ((1 - r2) * a1p);
    if (!(s2 <= lim)) continue;
    visit(ax, ay, s2, (dr * dr - di * di) / d2, (-2 * dr * di) / d2);
  }
}

/** The fold of the hyperbolic plane in float64: descent over the touching elements; returns the point in D_c. */
export function foldH(fold, w, maxIt = 4000) {
  const E = fold.touch;
  for (let it = 0; it < maxIt; it++) {
    let best = 1 - 1e-12, bi = -1;
    for (let i = 0; i < E.length; i++) {
      const g = E[i], dr = g[2] * w[0] + g[3] * w[1] + g[0], di = g[2] * w[1] - g[3] * w[0] - g[1], q = dr * dr + di * di;
      if (q < best) { best = q; bi = i; }
    }
    if (bi < 0) return w;
    w = mob(E[bi], w);
  }
  throw new Error('kf group: the fold did not end');
}

/** A camera spinor (fold frame <- view) brought home: the view's middle into D_c by the group (the picture is the same). */
export function reduceSpinor(fold, cam) {
  let c = cam.slice(), w = mob(c, [0, 0]);
  const E = fold.touch;
  for (let it = 0; it < 400; it++) {
    let best = 1 - 1e-12, bi = -1;
    for (let i = 0; i < E.length; i++) {
      const g = E[i], dr = g[2] * w[0] + g[3] * w[1] + g[0], di = g[2] * w[1] - g[3] * w[0] - g[1], q = dr * dr + di * di;
      if (q < best) { best = q; bi = i; }
    }
    if (bi < 0) break;
    c = smul(E[bi], c); w = mob(c, [0, 0]);
  }
  return c;
}

// ---- the plane (2222) ------------------------------------------------------------------------------------------------------

/**
 * The fold's data of a flat state: the lattice of slides 2 (Q - P), 2 (R - P) in a Lagrange-reduced basis U, V, the
 * cell B [-1/2, 1/2]^2 about the centre. cone: the home points by FEATURE, pair frame [x, y, 1] (or [x, y]).
 * Returns { kind: 'E', c, turn, R (the cell's circumradius), B, Binv (column vectors U, V as a row-major 2 x 2),
 * U, V, bases (by feature, fold-frame points), ordersF }.
 */
export function groupE({ cone, centre = null, turn = 0 }) {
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
  return {
    kind: 'E', c: [c[0], c[1]], turn, R, U, V, det,
    B: [U[0], V[0], U[1], V[1]], Binv: [V[1] / det, -V[0] / det, -U[1] / det, U[0] / det],
    bases: cone.map(into), ordersF: [2, 2, 2, 2],
  };
}

/** The lattice translates of the point b within `reach` of p: [{ a, rot: [1, 0], d }]. */
export function translatesNear(fold, b, p, reach) {
  const { U, V, det } = fold, out = [];
  const h = Math.abs(det) / Math.max(Math.hypot(U[0], U[1]), Math.hypot(V[0], V[1]));          // the lattice's least row spacing
  const N = Math.ceil((reach + Math.hypot(b[0] - p[0], b[1] - p[1])) / h) + 2;
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
    const a = [b[0] + i * U[0] + j * V[0], b[1] + i * U[1] + j * V[1]], d = Math.hypot(a[0] - p[0], a[1] - p[1]);
    if (d <= reach) out.push({ a, rot: [1, 0], d });
  }
  return out;
}

/** The fold of the plane: into the cell B [-1/2, 1/2]^2 of the lattice. */
export function foldE(fold, w) {
  const [b00, b01, b10, b11] = fold.B, [i00, i01, i10, i11] = fold.Binv;
  let t0 = i00 * w[0] + i01 * w[1], t1 = i10 * w[0] + i11 * w[1];
  t0 -= Math.floor(t0 + 0.5); t1 -= Math.floor(t1 + 0.5);
  return [b00 * t0 + b01 * t1, b10 * t0 + b11 * t1];
}
