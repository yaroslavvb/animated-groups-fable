// ico.js — the round icosahedron on the Riemann sphere, as in Bartlett's article.
//
// The sphere is the unit sphere of R^3 = C x R. A point (a, b, c) of it is the complex number
//     z = (a + bi) / (1 - c)                      (stereographic projection from the north pole; the pole is z = oo)
// and the line C(u, v) of C^2 with z = u / v.
//
// The icosahedron: corners at the two poles and at +-(1/sqrt5)(-2 zeta^k, 1), zeta = e^(2 pi i / 5). In z they are
//     0, oo, zeta^k / phi, -phi zeta^k                                                  (k = 0..4)
//
// Three forms in (u, v), unchanged by the 60 rotations (Klein):
//     V = uv(u^10 + 11 u^5 v^5 - v^10)                                          degree 12, zero at the 12 corners
//     F = -(u^20 + v^20) + 228(u^15 v^5 - u^5 v^15) - 494 u^10 v^10             degree 20, zero at the 20 face middles
//     E = (u^30 + v^30) + 522(u^25 v^5 - u^5 v^25) - 10005(u^20 v^10 + u^10 v^20)   degree 30, zero at the 30 edge middles
// with  E^2 + F^3 = 1728 V^5.
//
// Five octahedra have their corners at edge middles; the form of the first is
//     O_1 = (u^2 + v^2)(u^2 - 2n uv - v^2)(u^2 - 2m uv - v^2),     m = 1/phi, n = -phi
// and O_(k+1)(u, v) = O_1(e^(i pi k/5) u, e^(-i pi k/5) v).
//
// Functions of the point alone (degree 0):
//     x_i = -(V^2 / E) O_i          the five roots of  X^5 + 10 B X^3 + 45 B^2 X + B^2
//     B   = -V^5 / E^2              Brioschi's parameter: 0 at corners, oo at edge middles, -1/1728 at face middles
//     J   = F^3 / V^5 = 1728 + 1/B

import { add, sub, mul, div, scale, neg, conj, polar, powi, abs } from './complex.js';

export const PHI = (1 + Math.sqrt(5)) / 2;
export const ZETA = polar(1, 2 * Math.PI / 5);
const M = 1 / PHI, N = -PHI;

// ---------- the sphere ----------
export const toZ = (p) => [p[0] / (1 - p[2]), p[1] / (1 - p[2])];
export function fromZ(z) {
  if (!Number.isFinite(z[0]) || !Number.isFinite(z[1])) return [0, 0, 1];
  const r2 = z[0] * z[0] + z[1] * z[1];
  return [2 * z[0] / (r2 + 1), 2 * z[1] / (r2 + 1), (r2 - 1) / (r2 + 1)];
}
// a point of the sphere as (u, v), the larger of the two being 1
export function uvOf(p) {
  if (p[2] <= 0) return [[p[0] / (1 - p[2]), p[1] / (1 - p[2])], [1, 0]];
  return [[1, 0], [p[0] / (1 + p[2]), -p[1] / (1 + p[2])]];
}
export function uvOfZ(z) {
  if (!Number.isFinite(z[0]) || !Number.isFinite(z[1])) return [[1, 0], [0, 0]];
  return abs(z) <= 1 ? [z, [1, 0]] : [[1, 0], div([1, 0], z)];
}

// ---------- the forms ----------
export function forms(u, v) {
  const a = powi(u, 5), b = powi(v, 5), a2 = mul(a, a), b2 = mul(b, b), ab = mul(a, b), a4 = mul(a2, a2), b4 = mul(b2, b2);
  const V = mul(mul(u, v), add(sub(a2, b2), scale(ab, 11)));
  const F = add(add(neg(add(a4, b4)), scale(mul(ab, sub(a2, b2)), 228)), scale(mul(ab, ab), -494));
  const E = add(add(add(mul(a4, a2), mul(b4, b2)), scale(mul(ab, sub(a4, b4)), 522)), scale(mul(mul(ab, ab), add(a2, b2)), -10005));
  return { V, F, E };
}

function O1(u, v) {
  const uu = mul(u, u), vv = mul(v, v), uv = mul(u, v), d = sub(uu, vv);
  return mul(mul(add(uu, vv), sub(d, scale(uv, 2 * N))), sub(d, scale(uv, 2 * M)));
}
// the forms of the five octahedra at (u, v)
export function octaForms(u, v) {
  return [0, 1, 2, 3, 4].map((k) => { const w = polar(1, Math.PI * k / 5); return O1(mul(w, u), mul(conj(w), v)); });
}

// everything at a point: B, J and the five roots in their order
export function at(u, v) {
  const { V, F, E } = forms(u, v), V2 = mul(V, V), V5 = mul(mul(V2, V2), V);
  const k = neg(div(V2, E));
  return { V, F, E, B: neg(div(V5, mul(E, E))), J: div(mul(mul(F, F), F), V5), x: octaForms(u, v).map((o) => mul(k, o)) };
}
export const atPoint = (p) => { const [u, v] = uvOf(p); return at(u, v); };
export const atZ = (z) => { const [u, v] = uvOfZ(z); return at(u, v); };

// ---------- the solid ----------
const S5 = Math.sqrt(5);
export const CORNERS = [[0, 0, 1], [0, 0, -1]];
for (let k = 0; k < 5; k++) {
  const t = 2 * Math.PI * k / 5;
  CORNERS.push([-2 * Math.cos(t) / S5, -2 * Math.sin(t) / S5, 1 / S5]);
}
for (let k = 0; k < 5; k++) {
  const t = 2 * Math.PI * k / 5;
  CORNERS.push([2 * Math.cos(t) / S5, 2 * Math.sin(t) / S5, -1 / S5]);
}
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const EDGE_LEN = d3(CORNERS[0], CORNERS[2]);
export const EDGES = [];
for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) if (Math.abs(d3(CORNERS[i], CORNERS[j]) - EDGE_LEN) < 1e-9) EDGES.push([i, j]);
const joined = (i, j) => EDGES.some((e) => (e[0] === i && e[1] === j) || (e[0] === j && e[1] === i));
export const FACES = [];
for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) {
  if (!(joined(i, j) && joined(j, k) && joined(i, k))) continue;
  // counter-clockwise for an eye outside
  const a = CORNERS[i], b = CORNERS[j], c = CORNERS[k];
  const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
  FACES.push(n[0] * a[0] + n[1] * a[1] + n[2] * a[2] > 0 ? [i, j, k] : [i, k, j]);
}
// the middles, pushed out to the sphere
export const EDGE_MIDS = EDGES.map(([i, j]) => unit([CORNERS[i][0] + CORNERS[j][0], CORNERS[i][1] + CORNERS[j][1], CORNERS[i][2] + CORNERS[j][2]]));
export const FACE_MIDS = FACES.map(([i, j, k]) => unit([CORNERS[i][0] + CORNERS[j][0] + CORNERS[k][0], CORNERS[i][1] + CORNERS[j][1] + CORNERS[k][1], CORNERS[i][2] + CORNERS[j][2] + CORNERS[k][2]]));

// ---------- the rotations ----------
export const mul3 = (A, B) => A.map((row) => [0, 1, 2].map((j) => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
export const apply3 = (A, p) => [A[0][0] * p[0] + A[0][1] * p[1] + A[0][2] * p[2], A[1][0] * p[0] + A[1][1] * p[1] + A[1][2] * p[2], A[2][0] * p[0] + A[2][1] * p[1] + A[2][2] * p[2]];
export const transpose3 = (A) => [0, 1, 2].map((i) => [A[0][i], A[1][i], A[2][i]]);
export const ID3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
// the turn by angle t about the axis u (a unit vector), counter-clockwise for an eye the axis points at
export function rotation(u, t) {
  const c = Math.cos(t), s = Math.sin(t), k = 1 - c, [x, y, z] = u;
  return [[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]];
}
// the edge middle alpha of the article: on the real axis of z, between the corners 0 and 1/phi
export const ALPHA_Z = Math.sqrt((5 + S5) / 2) - (S5 + 1) / 2;
export const ALPHA = fromZ([ALPHA_Z, 0]);
// the face middle beta of the article: the value of j5 at e^(2 pi i/3)
export const BETA_Z = scale(polar(1, -2 * Math.PI / 10), (Math.sqrt(30 + 6 * S5) - 3 - S5) / 4);
export const R_Z = rotation([0, 0, 1], 2 * Math.PI / 5);       // z -> zeta z
export const R_ALPHA = rotation(ALPHA, Math.PI);               // z -> (1 - phi z) / (phi + z)

const same3 = (A, B) => A.every((row, i) => row.every((x, j) => Math.abs(x - B[i][j]) < 1e-7));
function closure(gens) {
  const elems = [ID3], words = [''];
  for (let i = 0; i < elems.length; i++) {
    gens.forEach((g, gi) => {
      const m = mul3(g, elems[i]);
      if (!elems.some((e) => same3(e, m))) { elems.push(m); words.push('TS'[gi] + words[i]); }
    });
    if (elems.length > 60) throw new Error('more than 60 rotations');
  }
  return { elems, words };
}
// the 60 rotations, each with a word in T (= R_Z) and S (= R_ALPHA), read from the right
export const GROUP = closure([R_Z, R_ALPHA]);

export const indexOfRotation = (m) => GROUP.elems.findIndex((e) => same3(e, m));

// ---------- the five octahedra ----------
// OCTA[i] = the six edge middles (indices into EDGE_MIDS) that are the corners of octahedron i (0..4)
function findOcta() {
  const which = new Array(30).fill(-1);
  EDGE_MIDS.forEach((p, e) => {
    const [u, v] = uvOf(p), o = octaForms(u, v);
    let best = -1, bv = Infinity;
    o.forEach((val, i) => { if (abs(val) < bv) { bv = abs(val); best = i; } });
    if (bv > 1e-9) throw new Error('an edge middle is on no octahedron');
    which[e] = best;
  });
  const sets = [0, 1, 2, 3, 4].map((i) => which.map((w, e) => (w === i ? e : -1)).filter((e) => e >= 0));
  if (sets.some((s) => s.length !== 6)) throw new Error('an octahedron without six corners');
  return { which, sets };
}
const found = findOcta();
export const OCTA_OF_EDGE = found.which;
export const OCTA = found.sets;

const nearestIndex = (list, p) => { let best = -1, bd = Infinity; list.forEach((q, i) => { const d = d3(p, q); if (d < bd) { bd = d; best = i; } }); return best; };
// where rotation g sends octahedron i: PERMS[g][i]
export const PERMS = GROUP.elems.map((g) => OCTA.map((set) => OCTA_OF_EDGE[nearestIndex(EDGE_MIDS, apply3(g, EDGE_MIDS[set[0]]))]));

export const sign = (perm) => {
  let s = 1;
  for (let i = 0; i < perm.length; i++) for (let j = i + 1; j < perm.length; j++) if (perm[i] > perm[j]) s = -s;
  return s;
};
// a shuffle as cycles of the numbers 1..n: [[1,4,3,5,2]] for the shuffle 1->4->3->5->2->1
export function cycles(perm) {
  const seen = new Array(perm.length).fill(false), out = [];
  for (let i = 0; i < perm.length; i++) {
    if (seen[i] || perm[i] === i) continue;
    const c = [];
    for (let j = i; !seen[j]; j = perm[j]) { seen[j] = true; c.push(j + 1); }
    out.push(c);
  }
  return out;
}
export const cycleText = (perm) => { const c = cycles(perm); return c.length ? c.map((x) => '(' + x.join(' ') + ')').join('') : 'no change'; };

// the axis (a unit vector) and the angle (0..pi) of a rotation
export function axisAngle(g) {
  const tr = g[0][0] + g[1][1] + g[2][2], angle = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)));
  if (angle < 1e-9) return { axis: [0, 0, 1], angle: 0 };
  if (Math.PI - angle < 1e-6) {
    // a half-turn: the axis is a column of (g + 1) / 2
    const cols = [0, 1, 2].map((j) => [g[0][j] + (j === 0 ? 1 : 0), g[1][j] + (j === 1 ? 1 : 0), g[2][j] + (j === 2 ? 1 : 0)]);
    const best = cols.sort((a, b) => Math.hypot(...b) - Math.hypot(...a))[0];
    return { axis: unit(best), angle: Math.PI };
  }
  return { axis: unit([g[2][1] - g[1][2], g[0][2] - g[2][0], g[1][0] - g[0][1]]), angle };
}

// the Moebius map of a rotation, on z
export function moebiusOf(g) {
  return (z) => toZ(apply3(g, fromZ(z)));
}
export const rAlpha = (z) => div(sub([1, 0], scale(z, PHI)), add([PHI, 0], z));
export const rZeta = (z) => mul(ZETA, z);
