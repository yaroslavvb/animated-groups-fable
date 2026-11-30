// data.js — the field of a state, as numbers: what the shader reads (one RGBA32F texture and a few uniforms) and the
// same field in float64 (evalField). No DOM.
//
// THE FIELD (the lead's decision 1: framefree's sum with the coefficients design's reference; JUDGE-visual.md 3.1).
// For a point z, every image a of a cone point (an "atom"), g = g(a) its label (P, Q, R, S), n = n_g its order,
// r = r_g its own radius (cosh r = 1 + n A / 8 pi; 2222: r = sqrt(n A / 4 pi)), x = d(z, a) / r:
//
//   F(z) = sum_a c_g E(x) [ cis(2 pi omega s(x)) + mu sigma(x) cis(2 pi (omega + beta) s(x)) t_a(z)^n A_a ]
//
//   s(x) = sqrt(x^2 + 0.12^2) - 0.12,  E(x) = exp(-alpha s(x)) (1 - x^2 / 2.5^2)^3 (0 from x = 2.5 on),
//   sigma(x) = x^2 / (x^2 + 0.2^2),  c_g = (1.05, 0.91, 0.80, 0.72)_g cis(2 pi (0, 0.2355, 0.4647, 0.6971)_g),
//   t_a(z) the unit direction AT THE ATOM a toward z (in the disc's frame at a: the angle is taken at the atom),
//   A_a = conj(W_a) / sqrt(|W_a|^2 + 0.12^2): the atom's stored n-fold unit.
//
// W_a is the reference of the label, seen at a: the difference of the two MEAN n-th harmonics of two other labels
// g+, g- (the pair whose orders are nearest; S/design/coefficients/DESIGN.md section 1):
//   W_a = M(g+) - M(g-),  M(h) = sum_{q in images of h} w(d(a, q)) t_a(q)^n / (eps_W + sum_q w(d(a, q))),
//   w(d) = exp(-4.5 d / u) (1 - d^2 / D^2)^3 (0 from D on), u = r_g + (the other three own radii) / 3, D = min(2 u, 7),
//   eps_W = 1e-3 n e^-4.5.
// It is summed ONCE per state, at the image of the cone point inside the fold's home tile, from a ball of radius D
// about it (group.js tileWalk, eachImage), and carried to every other image gamma b by the group: W_(gamma b) = W_b
// (gamma'(b) / |gamma'(b)|)^n. Written with t_a and W_a the companion points of framefree's code cancel exactly:
// t^n conj(e_a) conj(V_g) = t^n conj(V_g e_a) = t^n conj(W_a).
//
// No frame, cut, tile, triangle or seed enters the definition: the fold, its centre and the lists are bookkeeping of
// the computation (an atom out of reach adds exactly nothing).
//
// EXPORTS
//   fieldData(state, look, opts?) -> FD   memoised. FD = { kind, key, texKey, toFold, tex: { data, width: 256, height },
//                                          uniforms, stats: { atoms, foldElements, cpuMs, ... }, ... }
//                                          opts (tests only): { centre, turn } another fold of the same state
//   evalField(fd, p) -> [re, im]           p a model point of the state's PAIR frame (H [x, y, z]; E [x, y, 1])
//   colourOf (re-exported from colour.js)
//   CONST, AMP, PHI, radiiOf, areaOf, refPairOf

import { layout } from '../../../pqrs-pillows/src/flips.js';
import * as G from './group.js';
import { normalizeLook, lookKey } from './params.js';
import { colourOf, colourUniforms } from './colour.js';

export { colourOf };

const TAU = 2 * Math.PI;
export const AMP = [1.05, 0.91, 0.80, 0.72], PHI = [0, 0.2355, 0.4647, 0.6971];
export const CONST = Object.freeze({ EPS: 0.12, X0: 0.2, RHO_E: 2.5, NU0: 0.12, REF_DECAY: 4.5, REF_CAP: 7, PAD: 0.05, GRID: 12 });
const CR = AMP.map((a, f) => a * Math.cos(TAU * PHI[f])), CI = AMP.map((a, f) => a * Math.sin(TAU * PHI[f]));

/** Area of the orbifold (the engine's 2222 has area 2). */
export const areaOf = (kind, orders) => (kind === 'E' ? 2 : TAU * (2 - orders.reduce((s, n) => s + 1 / n, 0)));
/** Own radii by feature: the disc about each cone point holding a quarter of the orbifold. */
export function radiiOf(kind, orders) {
  const A = areaOf(kind, orders);
  return orders.map((n) => (kind === 'E' ? Math.sqrt((n * A) / (4 * Math.PI)) : Math.acosh(1 + (n * A) / (8 * Math.PI))));
}
/** The pair (g+, g-) whose mean harmonics make the reference of label f: of (f+1, f+2), (f+1, f+3), (f+2, f+3) the one
 *  with the nearest orders (least |log sin(pi / n+) - log sin(pi / n-)|), the first among equals. */
export function refPairOf(orders, f) {
  const GP = [[1, 2], [1, 3], [2, 3]];
  let pick = 0, pv = Infinity;
  GP.forEach(([da, db], i) => {
    const v = Math.abs(Math.log(Math.sin(Math.PI / orders[(f + da) % 4])) - Math.log(Math.sin(Math.PI / orders[(f + db) % 4])));
    if (v < pv - 1e-12) { pv = v; pick = i; }
  });
  return [(f + GP[pick][0]) % 4, (f + GP[pick][1]) % 4];
}

const kindOfState = (state) => (state.orders.every((n) => n === 2) ? 'E' : 'H');
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// ---- the state's part: fold, reference, atoms, texture ---------------------------------------------------------------

/** The ball about label f's base image b that its reference reads: radius D = min(2 u, 7). */
function refBall(r, f) {
  const u = r[f] + (r.reduce((s, x) => s + x, 0) - r[f]) / 3;
  return { u, D: Math.min(2 * u, CONST.REF_CAP) };
}

/**
 * The reference W_b of label f at its base image b: M(g+) - M(g-), each the mean n-th harmonic of that label's images
 * within D of b. H: over the walk's tiles that may meet ball `bit` (each image is found once from each of the n_h
 * tiles round it: the sums are divided by n_h); E: over the lattice translates.
 */
function referenceAt(fold, f, r, ordersF, walked) {
  const n = ordersF[f], b = fold.bases[f], H = fold.kind === 'H', { u, D } = refBall(r, f);
  const [gp, gm] = refPairOf(ordersF, f), epsW = 1e-3 * n * Math.exp(-4.5), D2 = D * D;
  const M = [gp, gm].map((h) => {
    let nr = 0, ni = 0, den = 0, finds = 0;
    const add = (qx, qy, d) => {
      if (!(d < D) || d === 0) return;
      let tr, ti;
      if (H) {          // the direction at b toward q in the disc's frame at b: (q - b) conj(1 - conj(b) q)
        const dx = qx - b[0], dy = qy - b[1], cr = 1 - (b[0] * qx + b[1] * qy), ci = b[0] * qy - b[1] * qx;
        tr = dx * cr - dy * ci; ti = dx * ci + dy * cr;
      } else { tr = qx - b[0]; ti = qy - b[1]; }
      const om = 1 - (d * d) / D2, w = Math.exp((-CONST.REF_DECAY * d) / u) * om * om * om, l = Math.hypot(tr, ti), pr = tr / l, pi = ti / l;
      let ar = 1, ai = 0;
      for (let k = 0; k < n; k++) { const t = ar * pr - ai * pi; ai = ar * pi + ai * pr; ar = t; }
      nr += w * ar; ni += w * ai; den += w; finds++;
    };
    let mult = 1;
    if (H) { mult = ordersF[h]; G.eachImage(walked, f, fold.bases[h], b, D, (qx, qy, s2) => add(qx, qy, 2 * Math.asinh(Math.sqrt(s2)))); }
    else for (const im of G.translatesNear(fold, fold.bases[h], b, D)) add(im.a[0], im.a[1], im.d);
    nr /= mult; ni /= mult; den /= mult;
    return { re: nr / (epsW + den), im: ni / (epsW + den), den, images: finds / mult };
  });
  return { W: [M[0].re - M[1].re, M[0].im - M[1].im], pair: [gp, gm], D, u, counts: [M[0].images, M[1].images] };
}

/** The texture: the fold's elements (H), a grid of cells over the home tile, per cell its records (2 texels an atom). */
function buildTexture(fold, atoms, reachK) {
  const flat = fold.kind === 'E', GN = CONST.GRID, pad = CONST.PAD;
  const nEl = flat ? 0 : fold.nTouch;
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  if (flat) {
    const { U, V } = fold;
    for (const s of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = 0.5 * (s[0] * U[0] + s[1] * V[0]), y = 0.5 * (s[0] * U[1] + s[1] * V[1]);
      lo = [Math.min(lo[0], x), Math.min(lo[1], y)]; hi = [Math.max(hi[0], x), Math.max(hi[1], y)];
    }
  } else {
    for (const k of fold.verts) {
      const s = 1 / (1 + Math.sqrt(Math.max(0, 1 - k[0] * k[0] - k[1] * k[1]))), x = k[0] * s, y = k[1] * s;
      lo = [Math.min(lo[0], x), Math.min(lo[1], y)]; hi = [Math.max(hi[0], x), Math.max(hi[1], y)];
    }
  }
  const ex = 0.02 * (hi[0] - lo[0]) + 1e-4, ey = 0.02 * (hi[1] - lo[1]) + 1e-4;
  lo = [lo[0] - ex, lo[1] - ey]; hi = [hi[0] + ex, hi[1] + ey];
  const sx = (hi[0] - lo[0]) / GN, sy = (hi[1] - lo[1]) / GN, head0 = nEl, rec0 = nEl + GN * GN;
  const n = atoms.length, ax = new Float64Array(n), ay = new Float64Array(n), a1 = new Float64Array(n), lab = new Uint8Array(n);
  atoms.forEach((t, i) => { ax[i] = t.a[0]; ay[i] = t.a[1]; a1[i] = 1 - t.a[0] * t.a[0] - t.a[1] * t.a[1]; lab[i] = t.f; });
  const head = new Float32Array(4 * GN * GN), idx = [];
  const rHome = flat ? Infinity : Math.tanh((fold.R + pad) / 2) + 1e-3;
  let cells = 0, sum = 0, longest = 0;
  for (let cy = 0; cy < GN; cy++) for (let cx = 0; cx < GN; cx++) {
    const m = [lo[0] + (cx + 0.5) * sx, lo[1] + (cy + 0.5) * sy];
    const nx = Math.max(Math.abs(m[0]) - sx / 2, 0), ny = Math.max(Math.abs(m[1]) - sy / 2, 0);
    if (!flat && Math.hypot(nx, ny) > rHome) continue;
    let rc = 0;
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const c = [m[0] + (dx * sx) / 2, m[1] + (dy * sy) / 2];
      rc = Math.max(rc, flat ? Math.hypot(c[0] - m[0], c[1] - m[1]) : G.cabs2(c) < 1 ? G.ddist(m, c) : Infinity);
    }
    const first = rec0 + idx.length * 2, m1 = 1 - G.cabs2(m);
    // per label: an atom is listed if it lies within (its kernel's reach + the cell's radius + pad) of the cell's middle
    const limQ = reachK.map((rho) => { const lim = rho + rc + pad; return flat ? lim * lim : Number.isFinite(rc) ? Math.sinh(lim / 2) ** 2 * m1 : Infinity; });
    let k = 0;
    for (let i = 0; i < n; i++) {
      const dx = ax[i] - m[0], dy = ay[i] - m[1], q = dx * dx + dy * dy;
      if (flat ? q > limQ[lab[i]] : q > limQ[lab[i]] * a1[i]) continue;
      idx.push(i); k++;
    }
    head[4 * (cy * GN + cx)] = first; head[4 * (cy * GN + cx) + 1] = k;
    cells++; sum += k; longest = Math.max(longest, k);
  }
  const total = rec0 + 2 * idx.length, rows = Math.max(1, Math.ceil(total / 256));
  const data = new Float32Array(rows * 256 * 4);
  if (!flat) for (let i = 0; i < nEl; i++) data.set(fold.touch[i], 4 * i);
  data.set(head, 4 * head0);
  let o = 4 * rec0;
  const S2 = reachK.map((rho) => Math.sinh(rho / 2) ** 2);
  for (const i of idx) {
    const t = atoms[i];
    data[o] = ax[i]; data[o + 1] = ay[i]; data[o + 2] = flat ? reachK[lab[i]] ** 2 : S2[lab[i]] * a1[i]; data[o + 3] = lab[i];
    data[o + 4] = t.A[0]; data[o + 5] = t.A[1]; data[o + 6] = 0; data[o + 7] = 0;
    o += 8;
  }
  return {
    data, width: 256, height: rows, texels: total, nEl, head0, GN, grid: [lo[0], lo[1], 1 / sx, 1 / sy],
    cells, meanList: sum / Math.max(1, cells), longest, records: idx.length,
  };
}

const geoms = new WeakMap();
const geomByKey = new Map();
/** The numbers that fix a state's picture in its pair frame: the slots' features and orders, Length, Twist. */
export const texKeyOf = (state) => [state.k, state.perm.join(''), state.orders.join(''), state.L, state.tw].join('|');

function geometry(state, opts = {}) {
  const custom = opts.centre || opts.turn;
  if (!custom) {
    const hit = geoms.get(state);
    if (hit) return hit;
    const key = texKeyOf(state), byKey = geomByKey.get(key);
    if (byKey) { geoms.set(state, byKey); return byKey; }
  }
  const t0 = nowMs();
  const kind = kindOfState(state), perm = state.perm, ordersF = [0, 1, 2, 3].map((f) => state.orders[perm.indexOf(f)]);
  const r = radiiOf(kind, ordersF), lay = layout(state), slots = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)];
  let fold, toFold;
  if (kind === 'H') {
    fold = G.groupH({ slots, orders: state.orders, feats: perm, centre: opts.centre || null, turn: opts.turn || 0 });
    toFold = new Float64Array(G.lorentzOf(fold.Cpsu));
  } else {
    const cone = [0, 1, 2, 3].map((f) => slots[perm.indexOf(f)]);
    fold = G.groupE({ cone, centre: opts.centre || null, turn: opts.turn || 0 });
    const ct = Math.cos(fold.turn), st = Math.sin(fold.turn), [cx, cy] = fold.c;
    toFold = new Float64Array([ct, -st, -(ct * cx - st * cy), st, ct, -(st * cx + ct * cy), 0, 0, 1]);
  }
  const tGroup = nowMs() - t0;
  // ONE walk over the tiles that may meet the four reference balls (bits 0..3) and the atoms' ball (bit 4)
  const reachK = r.map((x) => CONST.RHO_E * x);
  const reachL = reachK.map((x) => fold.R + x + CONST.PAD);
  const walked = kind === 'H' ? G.tileWalk(fold, [0, 1, 2, 3].map((f) => ({ p: fold.bases[f], rho: refBall(r, f).D })).concat([{ p: [0, 0], rho: Math.max(...reachL) }])) : null;
  const tWalk = nowMs() - t0 - tGroup;
  const refs = [0, 1, 2, 3].map((f) => referenceAt(fold, f, r, ordersF, walked));
  const tRef = nowMs() - t0 - tGroup;
  // the atoms: every image of each cone point within R + (its kernel's reach) + pad of the centre, each once, with its A
  const atoms = [];
  for (let f = 0; f < 4; f++) {
    const n = ordersF[f], W = refs[f].W, norm = 1 / Math.sqrt(W[0] * W[0] + W[1] * W[1] + CONST.NU0 * CONST.NU0);
    const put = (ax, ay, rr, ri) => {
      // W at the image: W_b rot^n; A = conj(W) / sqrt(|W|^2 + NU0^2)
      let pr = 1, pi = 0;
      for (let k = 0; k < n; k++) { const t = pr * rr - pi * ri; pi = pr * ri + pi * rr; pr = t; }
      const wr = W[0] * pr - W[1] * pi, wi = W[0] * pi + W[1] * pr;
      atoms.push({ a: [ax, ay], f, A: [wr * norm, -wi * norm] });
    };
    if (kind === 'H') {
      const seen = G.pointSet(0.25);
      G.eachImage(walked, 4, fold.bases[f], [0, 0], reachL[f], (ax, ay, s2, rr, ri) => {
        const k = 2 / (1 - ax * ax - ay * ay), X = k * ax, Y = k * ay;
        if (seen.has(X, Y, 1e-7 * (1 + k))) return;
        seen.add(X, Y); put(ax, ay, rr, ri);
      });
    } else for (const im of G.translatesNear(fold, fold.bases[f], [0, 0], reachL[f])) put(im.a[0], im.a[1], 1, 0);
  }
  const tAtoms = nowMs() - t0 - tGroup - tRef;
  const tex = buildTexture(fold, atoms, reachK);
  const cpuMs = nowMs() - t0;
  // per label, the atoms as flat arrays for evalField
  const byLabel = [0, 1, 2, 3].map((f) => {
    const mine = atoms.filter((t) => t.f === f), k = mine.length, pos = new Float64Array(2 * k), A = new Float64Array(2 * k), a1 = new Float64Array(k);
    mine.forEach((t, i) => { pos[2 * i] = t.a[0]; pos[2 * i + 1] = t.a[1]; A[2 * i] = t.A[0]; A[2 * i + 1] = t.A[1]; a1[i] = 1 - t.a[0] * t.a[0] - t.a[1] * t.a[1]; });
    return { n: k, pos, A, a1 };
  });
  const g = {
    kind, texKey: texKeyOf(state) + (custom ? `|c${JSON.stringify(opts.centre || null)}|t${opts.turn || 0}` : ''), fold, toFold, ordersF, r, reachK, refs, byLabel, tex,
    stats: {
      atoms: atoms.length, atomsByLabel: byLabel.map((b) => b.n), foldElements: kind === 'H' ? fold.nTouch : 0, cellRadius: fold.R,
      records: tex.records, texels: tex.texels, meanList: tex.meanList, longestList: tex.longest,
      leastV: Math.min(...refs.map((x) => Math.hypot(x.W[0], x.W[1]))), V: refs.map((x) => Math.hypot(x.W[0], x.W[1])),
      refCounts: refs.map((x) => x.counts), tiles: walked ? walked.n : 0,
      cpuMs, ms: { group: tGroup, walk: tWalk, reference: tRef - tWalk, atoms: tAtoms, texture: cpuMs - tGroup - tRef - tAtoms },
    },
    looks: new Map(),
  };
  if (!custom) {
    geoms.set(state, g);
    geomByKey.set(g.texKey, g);
    if (geomByKey.size > 64) geomByKey.delete(geomByKey.keys().next().value);
  }
  return g;
}

/**
 * A state whose group data cannot be made (far outside the region: a home tile too long, a walk past its cap) gets a
 * blank field: no atoms, F = 0 everywhere, so the panes show paper and the page goes on. stats.error says why.
 */
function blankGeometry(state, err) {
  const kind = kindOfState(state), perm = state.perm, ordersF = [0, 1, 2, 3].map((f) => state.orders[perm.indexOf(f)]);
  const r = radiiOf(kind, ordersF), GN = CONST.GRID;
  const fold = kind === 'H'
    ? { kind, R: 0, rin: 0, verts: [], elements: [], touch: [], nTouch: 0, in2: 1, onceTouch2: 1, eps: 0, bases: [[0, 0], [0, 0], [0, 0], [0, 0]], ordersF }
    : { kind, R: 0, c: [0, 0], turn: 0, U: [1, 0], V: [0, 1], det: 1, B: [1, 0, 0, 1], Binv: [1, 0, 0, 1], bases: [[0, 0], [0, 0], [0, 0], [0, 0]], ordersF };
  const rows = Math.ceil((GN * GN) / 256), data = new Float32Array(rows * 256 * 4);
  const tex = { data, width: 256, height: rows, texels: GN * GN, nEl: 0, head0: 0, GN, grid: [-1, -1, GN / 2, GN / 2], cells: 0, meanList: 0, longest: 0, records: 0 };
  const g = {
    kind, texKey: texKeyOf(state), fold, toFold: new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), ordersF, r, reachK: r.map((x) => CONST.RHO_E * x),
    refs: [0, 1, 2, 3].map(() => ({ W: [0, 0] })), byLabel: [0, 1, 2, 3].map(() => ({ n: 0, pos: new Float64Array(0), A: new Float64Array(0), a1: new Float64Array(0) })), tex,
    stats: { atoms: 0, atomsByLabel: [0, 0, 0, 0], foldElements: 0, cellRadius: 0, records: 0, texels: tex.texels, meanList: 0, longestList: 0, leastV: 0, V: [0, 0, 0, 0], tiles: 0, cpuMs: 0, ms: {}, error: String(err && err.message ? err.message : err) },
    looks: new Map(),
  };
  geoms.set(state, g);
  geomByKey.set(g.texKey, g);
  return g;
}

/** The uniforms of a look on a state's geometry. */
function uniformsOf(g, L) {
  const lab = new Float32Array(16), lab2 = new Float32Array(16);
  for (let f = 0; f < 4; f++) {
    lab[4 * f] = 1 / g.r[f]; lab[4 * f + 1] = g.ordersF[f]; lab[4 * f + 2] = CR[f]; lab[4 * f + 3] = CI[f];
    lab2[4 * f] = g.kind === 'H' ? Math.sinh(g.reachK[f] / 2) ** 2 : 1; lab2[4 * f + 1] = g.reachK[f];
  }
  const fold = g.fold, flat = g.kind === 'E';
  return {
    flat: flat ? 1 : 0,
    nFold: flat ? 0 : fold.nTouch,
    foldK: flat ? [0, 0, 0] : [fold.in2, fold.onceTouch2, fold.eps],
    latB: flat ? fold.B : [1, 0, 0, 1], latBinv: flat ? fold.Binv : [1, 0, 0, 1],
    grid: g.tex.grid, gridN: [g.tex.GN, g.tex.head0],
    lab, lab2,
    kern: [L.alpha, L.omega, L.beta, L.mu],
    toFold: g.toFold,
    colour: colourUniforms(L),
  };
}

/** The uniforms of another look on an fd's state (memoised with the fd's geometry). */
export function uniformsFor(fd, look) {
  const L = normalizeLook(look), g = fd.geometry, hit = g.looks.get(lookKey(L));
  return hit ? hit.uniforms : uniformsOf(g, L);
}

/**
 * Everything the shader reads for (state, look), memoised: the same state object (or the same numbers) and an equal
 * look give the same FD object. The texture depends on the state alone; a look change makes new uniforms only.
 */
export function fieldData(state, look, opts = {}) {
  let g;
  try { g = geometry(state, opts); } catch (err) { if (opts.centre || opts.turn) throw err; g = blankGeometry(state, err); }
  const L = normalizeLook(look), lk = lookKey(L);
  let fd = g.looks.get(lk);
  if (fd) return fd;
  fd = {
    kind: g.kind, key: g.texKey + '#' + lk, texKey: g.texKey, toFold: g.toFold, tex: { data: g.tex.data, width: 256, height: g.tex.height },
    uniforms: uniformsOf(g, L), stats: g.stats, look: L, geometry: g,
  };
  g.looks.set(lk, fd);
  if (g.looks.size > 16) g.looks.delete(g.looks.keys().next().value);
  return fd;
}

/** The fold-frame point of a pair-frame model point p: a disc point (H) or a plane point (E). */
export function toFoldPoint(fd, p) {
  const M = fd.toFold, x = M[0] * p[0] + M[1] * p[1] + M[2] * p[2], y = M[3] * p[0] + M[4] * p[1] + M[5] * p[2], z = M[6] * p[0] + M[7] * p[1] + M[8] * p[2];
  if (fd.kind === 'E') return [x / z, y / z];
  // a vector of any scale on the ray of a hyperboloid point: its disc point is xy / (z + sqrt(z^2 - x^2 - y^2))
  return [x / (z + Math.sqrt(Math.max(1e-300, z * z - x * x - y * y))), y / (z + Math.sqrt(Math.max(1e-300, z * z - x * x - y * y)))];
}

/** The field at a fold-frame point that is already home (in D_c), in float64: the shader's sum, over every listed atom. */
export function sumAt(fd, w) {
  const g = fd.geometry, L = fd.look, H = g.kind === 'H', W1 = H ? 1 - w[0] * w[0] - w[1] * w[1] : 1;
  const { alpha, omega, beta, mu } = L, EPS = CONST.EPS, X02 = CONST.X0 * CONST.X0, IR2 = 1 / (CONST.RHO_E * CONST.RHO_E);
  let Fr = 0, Fi = 0;
  for (let f = 0; f < 4; f++) {
    const B = g.byLabel[f], n = g.ordersF[f], ir = 1 / g.r[f], rho = g.reachK[f], S2 = Math.sinh(rho / 2) ** 2;
    for (let i = 0; i < B.n; i++) {
      const ax = B.pos[2 * i], ay = B.pos[2 * i + 1], dx = w[0] - ax, dy = w[1] - ay, num = dx * dx + dy * dy;
      let d, tr, ti;
      if (H) {
        if (num >= W1 * S2 * B.a1[i]) continue;
        d = 2 * Math.asinh(Math.sqrt(num / (W1 * B.a1[i])));
        const qr = 1 - (ax * w[0] + ay * w[1]), qi = ax * w[1] - ay * w[0];          // conj(1 - conj(a) w)
        tr = dx * qr - dy * qi; ti = dx * qi + dy * qr;
      } else {
        if (num >= rho * rho) continue;
        d = Math.sqrt(num); tr = dx; ti = dy;
      }
      const x = d * ir, x2 = x * x, s = Math.sqrt(x2 + EPS * EPS) - EPS, om = Math.max(0, 1 - x2 * IR2), E = Math.exp(-alpha * s) * om * om * om;
      const tl = Math.hypot(tr, ti), ur = tl > 1e-300 ? tr / tl : 1, ui = tl > 1e-300 ? ti / tl : 0;
      let pr = ur, pi = ui;
      for (let k = 1; k < n; k++) { const t = pr * ur - pi * ui; pi = pr * ui + pi * ur; pr = t; }
      const Ar = B.A[2 * i], Ai = B.A[2 * i + 1], hr = pr * Ar - pi * Ai, hi = pr * Ai + pi * Ar;          // t^n A
      const ph = TAU * omega * s, pa = TAU * (omega + beta) * s, sg = (mu * x2) / (x2 + X02);
      const ca = Math.cos(pa), sa = Math.sin(pa);
      const mr = Math.cos(ph) + sg * (ca * hr - sa * hi), mi = Math.sin(ph) + sg * (ca * hi + sa * hr);
      Fr += E * (CR[f] * mr - CI[f] * mi); Fi += E * (CR[f] * mi + CI[f] * mr);
    }
  }
  return [Fr, Fi];
}

/** The field at a model point p of the state's PAIR frame, in float64 (the shader's computation, exactly). */
export function evalField(fd, p) {
  const g = fd.geometry, w0 = toFoldPoint(fd, p);
  const w = g.kind === 'H' ? G.foldH(g.fold, w0) : G.foldE(g.fold, w0);
  return sumAt(fd, w);
}
