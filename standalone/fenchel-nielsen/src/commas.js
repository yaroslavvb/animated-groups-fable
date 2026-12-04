// commas.js — the plain print: round every copy of a cone point of order p, a pinwheel of p commas in its colour.
//
// His ask (Sun 29 Nov 2026, from the page's board, while the page was being built): "actually maybe voronoi chainmail
// is an overkill, also give an option (checkbox) to use a much simpler rendering (ie, commas) that is fast".
//
// A comma is RIGID and TIED TO ITS CONE POINT (his rule of 26 and 27 Nov: a motif is laid once and then only moved,
// with the special point it is tied to). Its place is one angle per cone point, theta[f]: how far the pinwheel is
// turned from the cone point's own frame on its pair of pants (the frame at the corner of the hexagon, heading along
// the seam that leaves it). A Length or a Twist moves that frame continuously, and the commas with it. A Cut that
// re-cuts the piece changes the pair of pants the frame belongs to, so the angles are re-read off the picture there
// (retie): the commas stay exactly where they were.
//
//   commaPolys(order, size, kind)   -> [polygon per comma], in the frame's own coordinates (points [x, y, z])
//   sizesFor(model)                 -> one size per cone point, from how near its nearest neighbour stands
//   framesOf(model, theta)          -> [C_f]: world = T * C_f * polygon, T from a scene's cone entry
//   retie(before, after, theta)     -> the angles that leave every comma where it is

import { mul, inv, apply, rot, tx, ty, dist, mdot, horo, horoDist, matDiff } from './hyp.js';
import { modelOf, move } from './flat.js';
import { scene, cornerFrame } from './pattern.js';
import { featuresOf } from './model.js';
import { commasEuclid } from './euclidean.js';
import { commasSphere } from './sphere.js';

export { commasEuclid, commasSphere };

/**
 * One end of a handle is printed as a single comma beside its waist, this large and with its middle this far from the
 * waist: as large as leaves it on its own side of the waist and clear of the other commas at the shapes the page opens
 * with (the nearest other comma's middle is then 1.35 away or more; a comma reaches 0.83 of its size from its middle).
 */
export const PORT_SIZE = 0.7, PORT_OFF = 0.62;
/**
 * A cusp is printed as one comma a turn: a pinwheel of infinitely many about a point infinitely far. The commas
 * stand a little INSIDE its horocycle of length 1 (CUSP_OFF is how far outside), where no other feature's print can
 * come (on 23∞ the cone point of order 2 lies on that horocycle); the turns are 0.74 apart there, so the comma is small.
 */
export const CUSP_SIZE = 0.33, CUSP_OFF = -0.3;
/**
 * ... and where the cusp has room (`room`: how far its horocycle of length 1 is from the nearest other feature, at
 * the shape the surface opens with), larger and farther out, up to the size of a handle's: the turns are e^off apart
 * at the distance off outside the horocycle, and the comma keeps to the cusp's own half of the room.
 */
export const CUSP_SIZE_MAX = 0.7;
export const cuspSize = (room) => Math.max(CUSP_SIZE, Math.min(CUSP_SIZE_MAX, CUSP_SIZE + 0.16 * room));
/** How far outside the horocycle of length 1 a cusp's comma of that size stands (inside it, when negative). */
export const cuspOff = (size) => CUSP_OFF + ((size - CUSP_SIZE) / (CUSP_SIZE_MAX - CUSP_SIZE)) * 0.8;
const up = (h) => [1, 0, 0, 0, Math.cosh(h), Math.sinh(h), 0, Math.sinh(h), Math.cosh(h)];

/** The commas of one cone point: p of them, a head and a tail that curls on round the point. */
export function commaPolys(order, size, kind) {
  const p = order, rh = 0.6 * size, a = Math.min(0.38 * rh, (1.9 * rh) / p), sweep = Math.min(2.0, (0.94 * 2 * Math.PI) / p), out = [];
  const N = p > 18 ? 5 : p > 9 ? 8 : 12;
  const at = (r, phi) => (kind === 'H' ? [Math.sinh(r) * Math.cos(phi), Math.sinh(r) * Math.sin(phi), Math.cosh(r)] : [r * Math.cos(phi), r * Math.sin(phi), 1]);
  for (let k = 0; k < p; k++) {
    const base = (2 * Math.PI * k) / p, poly = [];
    // outer side from the head to the tip, then the inner side back, then the round of the head
    for (let i = 0; i <= N; i++) { const u = i / N, w = a * Math.pow(1 - u, 1.25); poly.push(at(rh * (1 - 0.08 * u) + w, base + sweep * u)); }
    for (let i = N; i >= 0; i--) { const u = i / N, w = a * Math.pow(1 - u, 1.25); poly.push(at(rh * (1 - 0.08 * u) - w, base + sweep * u)); }
    for (let i = 1; i < 6; i++) { const t = Math.PI + (Math.PI * i) / 6, hx = rh + a * Math.cos(t), hy = -a * 0.0 + a * Math.sin(t) * 0.9; const r = Math.hypot(hx, hy), phi = Math.atan2(hy, hx); poly.push(at(r, base + phi)); }
    out.push(poly);
  }
  return out;
}

/** How large a corner's print is. */
export const CORNER_SIZE = 0.62;
/**
 * The print of a corner of order p, where 2 p mirror lines' rays meet: one small comma in every wedge between two
 * of them, each the mirror image of its neighbours, so that the print has the corner's own symmetry and no more.
 * In a frame whose x axis runs along one of the mirrors.
 *
 * A corner AT INFINITY (order Infinity): the mirror's lines through it never meet; they cross every horocycle round
 * it, half a unit apart on the one of length 1, and between each two lies a strip that narrows towards the corner
 * for ever. What a circle round a corner is, a horocycle is here: one comma lies ALONG the horocycle in every strip,
 * each the mirror image of its neighbours. Two commas are given, in the frame of a scene's entry for such a corner
 * (on the horocycle of length 1 at the foot of one of the lines, heading along it, the corner on the right): the
 * one in the strip ahead and its mirror image in the strip behind. They stand IDEAL_OFF outside that horocycle,
 * where a strip is as wide as a wedge of a corner of order 2 is at its commas, and are as large as those.
 */
export const IDEAL_OFF = 0.25;
export function kaleidoPolys(order, size) {
  if (order === Infinity) {
    // (s along the horocycle of length 1, h outside it: the point horo(s) ty(h) O. At the height h a strip is e^h / 2 wide.)
    const W = Math.exp(IDEAL_OFF) / 2, rh = 0.6 * size, a = Math.min(0.34 * rh, 0.22 * W), s0 = (1.25 * a) / Math.exp(IDEAL_OFF), sweep = Math.max(0.02, 0.5 - 2 * s0), N = 10;
    const at = (s, h) => apply(horo(s), [0, Math.sinh(h), Math.cosh(h)]);
    const one = (hand) => {
      const poly = [];
      // the side away from the corner, from the head to the tip; the side towards it, back; then the round of the head
      for (let i = 0; i <= N; i++) { const u = i / N, v = a * Math.pow(1 - u, 1.25); poly.push(at(hand * (s0 + sweep * u), IDEAL_OFF - 0.08 * rh * u + v)); }
      for (let i = N; i >= 0; i--) { const u = i / N, v = a * Math.pow(1 - u, 1.25); poly.push(at(hand * (s0 + sweep * u), IDEAL_OFF - 0.08 * rh * u - v)); }
      for (let i = 1; i < 6; i++) { const t = Math.PI + (Math.PI * i) / 6; poly.push(at(hand * (s0 + (0.9 * a * Math.sin(t)) / Math.exp(IDEAL_OFF)), IDEAL_OFF + a * Math.cos(t))); }
      return poly;
    };
    return [one(1), one(-1)];
  }
  const p = order, w = Math.PI / p, rh = 0.6 * size, a = Math.min(0.34 * rh, 0.22 * rh * w), phi0 = 1.25 * (a / rh), sweep = Math.max(0.05, w - 2 * phi0), N = p > 18 ? 4 : p > 9 ? 7 : 10;
  const at = (r, phi) => [Math.sinh(r) * Math.cos(phi), Math.sinh(r) * Math.sin(phi), Math.cosh(r)];
  const one = (base, hand) => {
    const poly = [];
    for (let i = 0; i <= N; i++) { const u = i / N, v = a * Math.pow(1 - u, 1.25); poly.push(at(rh * (1 - 0.08 * u) + v, base + hand * (phi0 + sweep * u))); }
    for (let i = N; i >= 0; i--) { const u = i / N, v = a * Math.pow(1 - u, 1.25); poly.push(at(rh * (1 - 0.08 * u) - v, base + hand * (phi0 + sweep * u))); }
    for (let i = 1; i < 6; i++) { const t = Math.PI + (Math.PI * i) / 6, hx = rh + a * Math.cos(t), hy = a * Math.sin(t) * 0.9; poly.push(at(Math.hypot(hx, hy), base + hand * (phi0 + Math.atan2(hy, hx)))); }
    return poly;
  };
  const out = [];
  for (let k = 0; k < p; k++) { out.push(one((2 * Math.PI * k) / p, 1)); out.push(one((2 * Math.PI * k) / p, -1)); }
  return out;
}

const isBoundaryOnly = (feats) => feats.length > 0 && feats.every((x) => x.kind === 'funnel' || x.kind === 'mirror' || x.kind === 'cross');

/** The copies of all cone points near the picture's centre, and for each cone point the distance to its nearest neighbour. */
export function sizesFor(model) {
  if (model.kind === 'B') return [];
  if (model.kind === 'S') return [commasSphere(model.st).size];
  if (model.kind === 'E' && model.euclid) return commasEuclid(model.st).size;
  const n = model.st.orders.length, sc = scene(model, model.kind === 'H' ? 4.6 : 6), d = new Array(n).fill(Infinity);
  const far = (p, q) => (model.kind === 'H' ? dist(p, q) : Math.hypot(p[0] - q[0], p[1] - q[1]));
  for (let f = 0; f < n; f++) {
    // its copy nearest the centre, and that copy's nearest neighbour
    let base = null;
    for (const c of sc.cones) if (c.f === f && (!base || (model.kind === 'H' ? c.p[2] < base.p[2] : Math.hypot(c.p[0], c.p[1]) < Math.hypot(base.p[0], base.p[1])))) base = c;
    if (!base) continue;
    for (const c of sc.cones) { const x = far(c.p, base.p); if (x > 1e-6 && x < d[f]) d[f] = x; }
    // (a cusp near by: its commas keep to less than half of the way from its horocycle of length 1 to anything, so
    // that horocycle counts as a neighbour's place)
    for (const c of sc.ideal || []) { const x = horoDist(base.p, c.X) + 0.05; if (x < d[f]) d[f] = Math.max(0, x); }
  }
  const sizes = d.map((x) => Math.max(0.16, Math.min(0.9, 0.46 * (Number.isFinite(x) ? x : 1.2))));
  // (then one size for every end of a handle, cusp, crown, corner, crosscap, or elementary waist)
  const feats = featuresOf(model);
  if (model.kind === 'H' && model.st.elementary) return feats.length ? feats.map(() => PORT_SIZE) : [PORT_SIZE];
  const boundaryOnly = isBoundaryOnly(feats);
  for (const x of feats) {
    if (x.kind !== 'cone') {
      sizes[x.i] = (x.kind === 'port' || x.kind === 'halfFunnel') ? PORT_SIZE
        : (boundaryOnly && (x.kind === 'funnel' || x.kind === 'mirror' || x.kind === 'cross')) ? PORT_SIZE
        : x.kind === 'cusp' ? CUSP_SIZE
        : (x.kind === 'crown' || x.kind === 'corner' || x.kind === 'ideal-corner') ? CORNER_SIZE
        : 0;
    }
  }
  // (a cusp: by its room. Its copy nearest the middle, and the nearest of everything else to that copy's horocycle)
  for (const x of feats) {
    if (x.kind !== 'cusp') continue;
    let own = null, room = Infinity;
    for (const c of sc.ideal || []) if (c.f === x.end.f && (!own || c.X[2] < own.X[2])) own = c;
    if (!own) continue;
    for (const c of sc.cones) room = Math.min(room, horoDist(c.p, own.X));
    for (const c of sc.ideal) { if (c === own) continue; const g = -mdot(own.X, c.X) / 2; if (g > 1e-9) room = Math.min(room, Math.log(g)); }
    for (const l of sc.lines) room = Math.min(room, Math.log(Math.max(1e-9, Math.abs(mdot(l.n, own.X)))));
    sizes[x.i] = cuspSize(Math.max(0, Number.isFinite(room) ? room : 0));
  }
  return sizes;
}
/** The outlines of every feature's print: a pinwheel for a cone point, one comma for an end of a handle or pure boundary feature. */
export const polysFor = (model, sizes) => {
  if (model.kind === 'B' || model.kind === 'S') return [];
  if (model.kind === 'E' && model.euclid) return commasEuclid(model.st).polys;
  const feats = featuresOf(model);
  if (model.kind === 'H' && model.st.elementary) return (feats.length ? feats : [{ i: 0 }]).map((_, idx) => commaPolys(1, (sizes && sizes[idx]) || PORT_SIZE, 'H'));
  const boundaryOnly = isBoundaryOnly(feats);
  return feats.map((x) => (
    x.kind === 'cone' ? commaPolys(x.order, sizes[x.i], model.kind)
      : (x.kind === 'port' || x.kind === 'halfFunnel' || (boundaryOnly && (x.kind === 'funnel' || x.kind === 'mirror' || x.kind === 'cross')))
        ? commaPolys(1, sizes[x.i] || PORT_SIZE, 'H')
      : x.kind === 'cusp' ? commaPolys(1, sizes[x.i], 'H').map((poly) => poly.map((q) => apply(ty(cuspOff(sizes[x.i])), q)))
      : (x.kind === 'corner' || x.kind === 'ideal-corner') ? kaleidoPolys(x.order, sizes[x.i] || CORNER_SIZE)
      : null
  ));   // (a mirror beside cone/port features has no print of its own: the pattern is reflected in it)
};

/** Whether each feature's commas attach to `sc.rims` rather than `sc.cones` (`byF`). */
export function usesRimsFor(model) {
  if (!model || model.kind === 'B' || model.kind === 'S') return [];
  if (model.kind === 'E') {
    if (model.euclid) return commasEuclid(model.st).usesRims;
    return model.st.orders.map(() => false);
  }
  const feats = featuresOf(model);
  if (model.st.elementary) return (feats.length ? feats : [{ i: 0 }]).map(() => false);
  const boundaryOnly = isBoundaryOnly(feats);
  return feats.map((x) => boundaryOnly && (x.kind === 'funnel' || x.kind === 'mirror' || x.kind === 'cross'));
}

/**
 * C for every feature: a scene's cone entry { f, T } has its commas at T * C_f * polygon; a row { c, s, F } of a
 * handle's end has its comma at F * C * polygon, theta along the waist from the row's point and PORT_OFF off it;
 * a cusp's entry { f, F } likewise, theta along its horocycle (how far off it the comma stands is in the comma's own
 * outline: polysFor).
 */
export function framesOf(model, theta) {
  if (model.kind === 'B' || model.kind === 'S') return [];
  if (model.kind === 'E') {
    if (model.euclid) return commasEuclid(model.st).frames;
    const m = modelOf(model.st);
    return model.st.orders.map((_, f) => mul(move(m.pts[f][0], m.pts[f][1]), rot(theta[f] || 0)));
  }
  const feats = featuresOf(model);
  if (model.st.elementary) return (feats.length ? feats : [{ i: 0 }]).map((_, idx) => mul(tx((theta && theta[idx]) || 0), up(PORT_OFF)));
  return feats.map((x) => {
    if (x.kind === 'cone') return mul(cornerFrame(model.geo, x.end.f), rot(theta[x.i] || 0));
    if (x.kind === 'port' || x.kind === 'funnel' || x.kind === 'mirror' || x.kind === 'cross') return mul(tx(theta[x.i] || 0), up(PORT_OFF));
    if (x.kind === 'halfFunnel') {
      const cut = x.end && x.end.c !== undefined ? model.st.cuts[x.end.c] : null;
      const mid = cut ? 0.25 * cut.len : 0.6;
      return mul(tx(mid + (theta[x.i] || 0)), up(PORT_OFF));
    }
    if (x.kind === 'cusp') return horo(theta[x.i] || 0);
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  });
}

/**
 * The angles for the model `after` that leave every comma where it is in the model `before` (same pattern, another
 * way of cutting it, or another view).
 */
export function retie(before, after, theta) {
  if (after.kind === 'B' || after.kind === 'S') return theta.slice();
  if (after.kind === 'E') {
    if (after.euclid) return theta.slice();
    const turn = (V) => Math.atan2(V[3], V[0]);
    return theta.map((t) => (t || 0) + turn(before.st.view) - turn(after.st.view));
  }
  const n = after.st.orders.length;
  const oldC = framesOf(before, theta), newC = framesOf(after, new Array(theta.length).fill(0)), out = new Array(Math.max(n, theta.length)).fill(0);
  for (let f = 0; f < n; f++) {
    if (after.st.orders[f] === Infinity) continue;                        // (a cusp: below, with the lines)
    const h = after.geo.home[f], Wnew = mul(after.geo.M[h.y], newC[f]), p = [Wnew[2], Wnew[5], Wnew[8]];
    const sc = scene(before, Math.acosh(Math.max(1, p[2])) + 0.6);
    let hit = null;
    for (const c of sc.cones) if (c.f === f && dist(c.p, p) < 1e-5) { hit = c; break; }
    if (!hit) { out[f] = theta[f] || 0; continue; }
    const rel = mul(inv(Wnew), mul(hit.T, oldC[f]));
    out[f] = Math.atan2(rel[3], rel[0]);
  }
  // an end of a handle: its comma rides on the waist; the new pair of pants there starts its side of the waist at
  // another point of it, so the comma's place along the waist is counted from that point instead
  // (a mirror and a crown's neck have no comma, but the points of their rims in the chainmail are counted from such a
  // place too: read again in the same way, a Cut leaves the chainmail as it is, point for point)
  const collar = (y) => after.st.pants[y].some((e) => e.k !== undefined || e.twin);
  for (const x of featuresOf(after)) {
    if (x.kind === 'cone') continue;
    if (x.kind === 'cusp') {
      // a cusp's comma rides on its horocycle: the new pair of pants' frame stands at another point of it, and the
      // comma's place is counted from there (one turn is one unit)
      const hm = after.geo.home[x.end.f], Fn = mul(after.geo.M[hm.y], after.geo.hex[hm.y].end[hm.i].K);
      const sc = scene(before, Math.acosh(Math.max(1, Fn[8])) + 0.6);
      let best = null;
      for (const r of sc.cusps || []) {
        if (r.f !== x.end.f) continue;
        const rel = mul(inv(Fn), r.F), u = rel[2];
        if (matDiff(rel, horo(u)) > 1e-5 * (1 + u * u)) continue;         // not this copy of the cusp
        if (best === null || Math.abs(u) < Math.abs(best)) best = u;
      }
      const was = theta[x.i] || 0;
      out[x.i] = best === null ? was : best + was - Math.round(best + was);
      continue;
    }
    if (after.st.elementary) continue;
    const port = x.kind === 'port', c = x.end && x.end.c, s = x.end && x.end.s;
    if (c === undefined || !after.st.cuts[c] || !after.geo.sides[c]) continue;
    const L = after.st.cuts[c].len, at = port ? after.geo.sides[c][s] : after.geo.sides[c].find((q) => q && !collar(q.y)) || after.geo.sides[c][0];
    if (!at) continue;
    const Fn = mul(after.geo.M[at.y], after.geo.hex[at.y].end[at.i].K);
    const sc = scene(before, Math.acosh(Math.max(1, Fn[8])) + 0.6);
    let best = null;
    for (const r of port ? sc.rows : sc.edges || []) {
      if (String(r.c) !== String(c) || (port && r.s !== s)) continue;
      const rel = mul(inv(Fn), r.F);
      if (Math.abs(rel[5]) > 1e-5 * (1 + Math.abs(rel[8])) || rel[0] < 0 || rel[4] < 0) continue;       // not this copy of the waist, or not this side of it
      const d = Math.asinh(rel[2]);
      if (best === null || Math.abs(d) < Math.abs(best)) best = d;
    }
    const was = theta[x.i] || 0;
    out[x.i] = best === null ? was : best + was - L * Math.round((best + was) / L);
  }
  return out;
}

export { apply };
