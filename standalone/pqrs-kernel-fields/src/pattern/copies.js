// copies.js — where the copies of the four cone points are, in the frame of the model the Pattern pane draws (the
// engine's buildPatternModel(state): the pair frame of the state's cut, its tile D with side pairings A.maps).
// Pure; no DOM. Used by seals.js (the order at a seal's end) and pills.js (one copy per label, carried).
//
//   featureClasses(state, model) -> { classOf: [cls by feature], featureOf: Map(cls -> feature), orderOf: [n by feature] }
//   locate(model, p) -> { g, M }        the tile of the pane's model that holds the model point p (H: g a spinor of
//                                       the engine's PSU(1,1) form; E: M a 3x3 motion), by the pane's own search
//   copiesNear(model, cls, p, ring)     the copies of a cone class at the corners of that tile and of its neighbours
//                                       (ring 1) or theirs too (ring 2): [{ q (model point), d (distance to p) }]
//   nearestCopy(model, cls, p)          the nearest of them: { q, d }
//   toScreen(frame, q) -> [x, y]        css px of a model point under a frame of the pane (its onFrame argument)
import { psuInv, psuMul, psuApplyDisc, psuToSO21, discDist, GE } from '../../../two-features-two-handles/src/handles.js';
import { locateTilePSU } from './pane.gen.js';
import { mul, apply, inv, I3 } from '../../../classification-of-surfaces/src/sym/geom.js';

export const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
export const fromDisc = (w) => { const r2 = w[0] * w[0] + w[1] * w[1], s = 2 / (1 - r2); return [s * w[0], s * w[1], (1 + r2) / (1 - r2)]; };
/** Hyperbolic (H) or flat (E) distance of two model points. */
export function dist(kind, a, b) {
  if (kind === 'E') return Math.hypot(a[0] / a[2] - b[0] / b[2], a[1] / a[2] - b[1] / b[2]);
  return discDist(toDisc(a), toDisc(b));
}

/** Which cone class of the model is which feature (P, Q, R, S = 0..3), from the four home points (vertices of D). */
export function featureClasses(state, model) {
  const { D, A } = model, kind = D.G.kind, classOf = [-1, -1, -1, -1], featureOf = new Map(), orderOf = [0, 0, 0, 0];
  for (let s = 0; s < 4; s++) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < D.n; i++) { const d = dist(kind, D.verts[i], model.home[s]); if (d < bd) { bd = d; best = i; } }
    if (best < 0 || bd > 1e-6) throw new Error(`copies: home point of slot ${s} is no corner of the tile (${bd})`);
    const f = state.perm[s], cls = A.cls[best];
    classOf[f] = cls; featureOf.set(cls, f); orderOf[f] = A.classes[cls].n;
  }
  return { classOf, featureOf, orderOf };
}

/** The tile of the model that holds p: the pane's own search on H; a nearest-middle descent on the plane. */
export function locate(model, p) {
  const { D, A } = model;
  if (D.G.kind === 'H') { const { g } = locateTilePSU(D, A, toDisc(p)); return { g, M: psuToSO21(g) }; }
  let M = I3.slice();
  const far = (X) => { const c = apply(X, D.at); return (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2; };
  for (let guard = 0; guard < 400; guard++) {
    let best = -1, bd = far(M) - 1e-12;
    for (let i = 0; i < D.n; i++) { const d = far(mul(M, A.maps[i])); if (d < bd) { bd = d; best = i; } }
    if (best < 0) break;
    M = GE.fix(mul(M, A.maps[best]), 1);
  }
  return { g: null, M };
}

/** The copies of cone class `cls` at the corners of the tile that holds p, and of its neighbours (ring 1, 2). */
export function copiesNear(model, cls, p, ring = 1) {
  const { D, A } = model, kind = D.G.kind, verts = A.classes[cls].verts;
  const start = locate(model, p);
  const out = [], seen = [];
  const add = (M) => {
    for (const i of verts) {
      const q = apply(M, D.verts[i]);
      if (seen.some((s) => dist(kind, s, q) < 1e-7)) continue;
      seen.push(q); out.push({ q, d: dist(kind, q, p) });
    }
  };
  let layer = [start.M];
  const all = [start.M];
  add(start.M);
  for (let k = 0; k < ring; k++) {
    const next = [];
    for (const M of layer) for (let e = 0; e < D.n; e++) {
      const N = kind === 'H' ? mul(M, A.maps[e]) : GE.fix(mul(M, A.maps[e]), 1);
      if (all.some((X) => dist(kind, apply(X, D.at), apply(N, D.at)) < 1e-7)) continue;
      all.push(N); next.push(N); add(N);
    }
    layer = next;
  }
  out.sort((a, b) => a.d - b.d);
  return out;
}

/** The copy of cone class `cls` nearest the model point p. */
export function nearestCopy(model, cls, p) {
  const near = copiesNear(model, cls, p, 1);
  if (near.length && near[0].d < 1e-6) return near[0];
  const wide = copiesNear(model, cls, p, 2);
  return wide[0] || null;
}

/** css px of a model point under one of the pane's frames ({ kind, cx, cy, R, V }). */
export function toScreen(frame, q) {
  const v = apply(frame.V, q);
  if (frame.kind === 'H') return [frame.cx + (frame.R * v[0]) / (1 + v[2]), frame.cy - (frame.R * v[1]) / (1 + v[2])];
  return [frame.cx + frame.R * v[0], frame.cy - frame.R * v[1]];
}
/** The model point under the middle of the view. */
export function viewMiddle(frame) {
  return frame.kind === 'H' ? apply(psuToSO21(psuInv(frame.vPsu)), [0, 0, 1]) : apply(inv(frame.V), [0, 0, 1]);
}
export { psuInv, psuMul, psuApplyDisc };
