// pants.js — one pair of pants as two copies of a (generalized) right-angled hexagon, in a standard position.
//
// An END of a pair of pants is a cone point of order p (a corner of the hexagon with angle pi / p) or a cuff of
// length L (a side of the hexagon of length L / 2). The three SEAMS w0, w1, w2 are the hexagon's other sides: seam i
// joins the two ends other than i, and is the shortest arc between them. With c_i = cos(pi / p) or cosh(L / 2), the
// three seam lines have <w_j, w_k> = -c_i (outward normals), and that is all there is to it: the hexagon is the
// "triangle" of three lines whose corners are real (a cone point) or lie beyond infinity (a cuff, their common
// perpendicular). Two cone points of order 2 give a hexagon squeezed onto a segment (the cuff runs along it, through
// both points): the formulas hold, and it is built like any other; `flat` marks it. Its cuff frame K_j then sits AT
// the cone point of end j+2, and the half turn gen[j+2] turns it round on the spot.
//
// Standard position: seam 2 lies on the x axis, end 0 at x = -d / 2, end 1 at x = +d / 2, the hexagon above the
// axis, so the ends 0, 1, 2 come counter-clockwise. For a cuff end i the hexagon's side runs from its IN-foot a_i
// (where seam i+1 arrives) to its OUT-foot b_i (where seam i+2 leaves), the hexagon on its left; K_i is the frame
// at a_i heading to b_i.
//
//   hexagon(ends) -> { ends, w: [3 normals], refl: [3 mirrors], gen: [3 motions], end: [3 { kind, order | len, P | (K, a, b, n) }],
//                      verts, sides, centre, radius, area, flat }
//   glue(hexA, i, hexB, j, tw) -> the motion that carries B's standard position next to A's, across A's cuff i

import { TAU, mdot, mcross, unitPt, unitLn, neg, mul, mulAll, apply, inv, rot, tx, reflect, ROT_PI, frameToward, posOf, leftOf, dist, meet, commonPerp, ORIGIN } from './hyp.js';

export const isCone = (e) => e.cone !== undefined;
const cOf = (e) => (isCone(e) ? Math.cos(Math.PI / e.cone) : Math.cosh(e.cuff / 2));
const sOf = (e) => (isCone(e) ? Math.sin(Math.PI / e.cone) : Math.sinh(e.cuff / 2));

/** The length of the seam between two ends of a pair of pants whose third end is `third`. */
export function seamLength(e0, e1, third) {
  const g = (cOf(e0) * cOf(e1) + cOf(third)) / (sOf(e0) * sOf(e1));
  return isCone(e0) === isCone(e1) ? Math.acosh(Math.max(1, g)) : Math.asinh(g);
}
/** The third end's cosh (or cos) when two ends stand d apart along their seam. More than 1: a cuff of length 2 acosh. */
export function thirdFrom(e0, e1, d) {
  const g = isCone(e0) === isCone(e1) ? Math.cosh(d) : Math.sinh(d);
  return g * sOf(e0) * sOf(e1) - cOf(e0) * cOf(e1);
}
/** Is there a hyperbolic pair of pants with these ends? (Three cone points must have angle sum below pi.) */
export function exists(ends) {
  const c = ends.map(cOf);
  return 1 - c[0] * c[0] - c[1] * c[1] - c[2] * c[2] - 2 * c[0] * c[1] * c[2] < -1e-12;
}

export function hexagon(ends) {
  const [e0, e1, e2] = ends;
  const d = seamLength(e0, e1, e2);
  const end = [null, null, null], w = [null, null, [0, -1, 0]];
  // end 0, at x = -d / 2, and seam 1 leaving it: the hexagon lies on the right of that heading
  {
    let S;
    if (isCone(e0)) { S = mul(tx(-d / 2), rot(Math.PI / e0.cone)); end[0] = { kind: 'cone', order: e0.cone, P: apply(tx(-d / 2), ORIGIN) }; }
    else {
      const up = mulAll(tx(-d / 2), rot(Math.PI / 2), tx(e0.cuff / 2));
      S = mul(up, rot(-Math.PI / 2));
      end[0] = cuffEnd(e0.cuff, mul(up, ROT_PI));
    }
    w[1] = leftOf(S);
  }
  // end 1, at x = +d / 2, and seam 0 leaving it: the hexagon lies on the left of that heading
  {
    let S;
    if (isCone(e1)) { S = mul(tx(d / 2), rot(Math.PI - Math.PI / e1.cone)); end[1] = { kind: 'cone', order: e1.cone, P: apply(tx(d / 2), ORIGIN) }; }
    else {
      const K = mul(tx(d / 2), rot(Math.PI / 2));
      S = mulAll(K, tx(e1.cuff / 2), rot(Math.PI / 2));
      end[1] = cuffEnd(e1.cuff, K);
    }
    w[0] = neg(leftOf(S));
  }
  // end 2: where seams 0 and 1 meet, or their common perpendicular
  if (isCone(e2)) end[2] = { kind: 'cone', order: e2.cone, P: meet(w[0], w[1]) };
  else {
    const n = commonPerp(w[0], w[1]), a = unitPt(mcross(w[0], n)), b = unitPt(mcross(w[1], n));
    end[2] = cuffEnd(e2.cuff, frameToward(a, b));
  }
  const refl = w.map(reflect);
  const gen = [mul(refl[1], refl[2]), mul(refl[2], refl[0]), mul(refl[0], refl[1])];
  // the polygon, counter-clockwise: for each end its corner, or its two feet
  const verts = [], sides = [];
  for (let i = 0; i < 3; i++) {
    const e = end[i];
    if (e.kind === 'cone') verts.push(e.P);
    else { verts.push(e.a); sides.push({ from: verts.length - 1, cuff: i, n: neg(e.n) }); verts.push(e.b); }
    sides.push({ from: verts.length - 1, seam: (i + 2) % 3, n: w[(i + 2) % 3] });
  }
  let c = [0, 0, 0];
  for (const v of verts) { c[0] += v[0]; c[1] += v[1]; c[2] += v[2]; }
  const centre = unitPt(c);
  let radius = 0;
  for (const v of verts) radius = Math.max(radius, dist(centre, v));
  let angles = 0;
  for (const e of ends) angles += isCone(e) ? Math.PI / e.cone : 0;
  return { ends, d, w, refl, gen, end, verts, sides, centre, radius, area: Math.PI - angles, flat: ends.filter((e) => e.cone === 2).length >= 2 };
}

function cuffEnd(len, K) {
  const a = posOf(K), b = apply(K, [Math.sinh(len / 2), 0, Math.cosh(len / 2)]);
  return { kind: 'cuff', len, K, a, b, n: leftOf(K) };
}

/**
 * B's standard position seen from A's, when B's cuff j is glued to A's cuff i with the twist tw (in turns): B's
 * hexagon lies across the cuff, its in-foot at L / 2 + tw L along A's side. At tw = 0 the seams of the two line up.
 * The same formula read from B's side gives the inverse, so a twist does not depend on the side it is seen from.
 */
export function glue(hexA, i, hexB, j, tw) {
  const L = hexA.end[i].len;
  return mulAll(hexA.end[i].K, tx(L / 2 + tw * L), ROT_PI, inv(hexB.end[j].K));
}

/** Is the point x inside the hexagon (in its standard position), within tol? */
export function inside(hex, x, tol = 1e-9) {
  for (const s of hex.sides) if (mdot(x, s.n) > tol) return false;
  return true;
}

export { TAU };
