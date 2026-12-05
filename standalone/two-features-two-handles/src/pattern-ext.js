// Local copy of engine-sample/pattern-ext.js with `outline: false`, `center`, `dots`, and `setView(v, { moving })`.
// pattern.js — the pattern pane of the Symmetries tab: a 2D canvas that draws one repeating pattern in the geometry
// it lives in, and lets you slide it about by the motions of that geometry.
//
//   sphere            seen from far away (orthographic): a ball; a drag turns it, the point you took stays under the finger
//   plane             as it is; a drag slides it
//   hyperbolic plane  the Poincare disc (angles true, straight lines drawn as arcs square to the rim); a drag slides
//                     the pattern along a hyperbolic line, so every tile can be brought to the middle
//
// What is drawn, tile by tile (orbifold.js tiles()):
//   the tile itself     one tone for every tile. Until Tue 17 Nov 2026 a mirror-image tile was sand and a copy teal;
//                       Chaim Goodman-Strauss's note on the page that day: "*pqr's show two colors, and break the
//                       symmetry, to be pqr!". He is right: a reflection then swapped the two tones, so what was
//                       drawn under *632 had only the symmetries of 632. The picture has to have the signature's
//                       symmetry and no less, so nothing may tell a tile from its mirror image but the print
//   the print           a family of commas on every tile (motifs.js: Paisley), in a darker tone; in a mirror-image
//                       tile it is the mirror image. It has no symmetry of its own, so the pattern has exactly the
//                       signature's
//   red lines           mirrors (one colour of the book's signature: what reflects)        dashed: a glide's axis
//   blue / red marks    gyration points (blue) and the points where mirrors cross (red): a lens for order 2, then
//                       a triangle, a square, a pentagon ... as crystallographers draw them
// One tile is outlined: the one the surface in the other pane is folded from. The two edges of each glued pair are
// drawn alike: one colour and one number of arrowheads a pair (pairs.js; the Zip it up tab zips the tile up in the same colours).
// They carried letters at first; his notes, Mon 16 Nov 2026: "I don't understand what a,b mean in the leftmost
// diagram", then "instead of using letters a,b, use colors or edge styling to indicate edges which are matched up".
// A pointer on a glued edge (or a tap) brings out the pair and says what it is, in opts.tip.
// When a drag has carried the outlined tile out of sight (off the pane, toward the disc's rim, behind the ball), the
// outline goes to the tile nearest the middle of the view as the hand lets go: his second note, "dragging the fd
// away to infinity, it could snap back". Any tile is as good a fundamental domain as another.
//
//   const P = createPattern(canvas, { tip });   tip: an element inside the canvas's pane, for the note on a glued edge
//   P.set({ D, A, binding, tokens })    a new pattern (the view starts over); P.set(null): none, the pane is cleared
//   P.select(i | null)                  bring out what the i-th character of the signature stands for
//   P.resetView()   P.draw()   P.state()   for the tests
//
// For a page whose tile moves under a knob (the twist pages, Nov 2026); all of it off unless asked for:
//   P.set(model, { keepView, moving })  the view, the outline and the chosen character stay; moving: draw as during a drag
//   model.design(D)                     a print of one's own in place of Paisley
//   model.lines = [{ a, b, color, width, dash, alpha, once, steps }]   lines in the tile's coordinates: on every tile, or once in the outlined one
//   model.marks = [class id, ...]       corner classes brought out together
//   model.bare = true                   nothing of the group is marked: no mirror's line, no glide's axis, no mark at
//                                       a gyration point or where mirrors cross. The tiles, the print and the caller's
//                                       own lines are drawn as ever (the Fenchel-Nielsen page's key for the marks, Dec 2026)
// For a tile with no far side (a frieze's, frieze.js: it runs off to an end at infinity); all of it off unless given:
//   model.area, model.reach             what the pane reads off a tile's corners: the area its scale is set by, and
//                                       how far from its middle a tile matters (which tiles are listed and drawn)
//   model.fence(V, { halfW, halfH })    on the plane: a view to show in place of V (the pane's half width and height
//                                       in the plane's units), or null to leave it: how a strip is kept in the pane
//   P.projectTile(p)                    a point of the outlined tile, on the canvas (css px)

import { mul, apply, det, I3 } from '../../classification-of-surfaces/src/sym/geom.js';
import { tiles as makeTiles } from '../../classification-of-surfaces/src/sym/orbifold.js';
import { design } from '../../classification-of-surfaces/src/sym/motifs.js';
import { PRINT_FRONT, hexToRgb } from '../../classification-of-surfaces/src/vendor/the-folding/palette.js';
import { pairStyle } from '../../classification-of-surfaces/src/sym/pairs.js';
import { invH, psuI, psuNorm, psuInv, psuMul, psuBoostX, psuApplyDisc, psuToSO21, so21ToPSU, discDist } from './handles.js';
import { createHyperbolicGL, getLastGlInitError } from './pattern-gl.js';
import {
  isIdealPt, toDiscAny, pointTowardIdeal, footOnAny, domainAreaH, designIdeal,
  parabolicJumpDisc, maxCuspDepthDisc,
} from './ideal.js';
import {
  createMotionPacer, parseMotionConfig, gen, genLog, genIsZero, psuMaxTravel,
  eI, eMul, eLog, eIsId, eMaxTravelPx, buildPlaneLattice, rot3Log, rot3IsZero,
} from './motion-60hz.js';

const TAU = 2 * Math.PI;
export const BLUE = [0, 0.447, 0.698], RED = [0.835, 0.369, 0];

/** Center-anchored wheel pan transform: immune to off-center hyperbolic/spherical curvature. */
export function wheelPanTransform(G, R, dx, dy) {
  const u = -dx / R, v = dy / R, d2 = u * u + v * v;
  let to;
  if (G.kind === 'E') to = [u, v, 1];
  else if (G.kind === 'S') {
    if (d2 >= 1) { const l = Math.sqrt(d2); to = [u / l, v / l, 0]; }
    else to = [u, v, Math.sqrt(1 - d2)];
  } else {
    const d = Math.min(12, 2 * Math.sqrt(d2));
    if (d < 1e-12) return I3.slice();
    to = G.polar(d, Math.atan2(v, u));
  }
  return G.translate(G.origin, to);
}

function psuBoostVec(vx, vy) {
  const d = Math.hypot(vx, vy);
  if (!(d > 1e-12)) return psuI();
  const ch = Math.cosh(0.5 * d), sh = Math.sinh(0.5 * d);
  return [ch, 0, sh * (vx / d), sh * (vy / d), 0];
}

/** Exact fractional exponential power g^alpha in PSU(1,1) (orientation-preserving) for sub-frame motion smoothing. */
export function psuPow(g, alpha) {
  if (!(alpha > 0) || !g || g[4]) return psuI();
  if (alpha >= 1) return g[0] < 0 ? [-g[0], -g[1], -g[2], -g[3], 0] : g.slice();
  const s = g[0] < 0 ? -1 : 1;
  const c = s * g[0], ai = s * g[1], br = s * g[2], bi = s * g[3];
  const e = c - 1;
  let ca, sa;
  if (Math.abs(e) <= 1e-11) {
    ca = 1 + alpha * alpha * e;
    sa = alpha * (1 + ((alpha * alpha - 1) / 3) * e);
  } else if (e > 0) {
    const phi = Math.acosh(c);
    const sh = Math.sqrt(Math.max(1e-24, c * c - 1));
    ca = Math.cosh(alpha * phi);
    sa = Math.sinh(alpha * phi) / sh;
  } else {
    const phi = Math.acos(Math.max(-1, c));
    const sn = Math.sqrt(Math.max(1e-24, 1 - c * c));
    ca = Math.cos(alpha * phi);
    sa = Math.sin(alpha * phi) / sn;
  }
  return psuNorm([ca, ai * sa, br * sa, bi * sa, 0]);
}

/**
 * Emit a smooth closed centripetal Catmull-Rom spline (alpha = 0.5) as cubic Bezier segments
 * on `path` for deduplicated screen-space vertices `(xs[0..count-1], ys[0..count-1])`,
 * preserving sharp corners (turn angle > 60 deg, e.g. comma tail tips).
 */
export function smoothClosedPath(path, xs, ys, count, buf = null) {
  if (count <= 0) return;
  if (count < 3 || typeof path.bezierCurveTo !== 'function') {
    path.moveTo(xs[0], ys[0]);
    for (let i = 1; i < count; i++) path.lineTo(xs[i], ys[i]);
    if (count >= 2 && typeof path.closePath === 'function') path.closePath();
    return;
  }
  const b = buf && buf.cap >= count ? buf : {
    dx: new Float64Array(count),
    dy: new Float64Array(count),
    len: new Float64Array(count),
    rt: new Float64Array(count),
    tx: new Float64Array(count),
    ty: new Float64Array(count),
    sharp: new Uint8Array(count),
  };
  const { dx, dy, len, rt, tx, ty, sharp } = b;
  for (let i = 0; i < count; i++) {
    const j = i + 1 === count ? 0 : i + 1;
    const vx = xs[j] - xs[i], vy = ys[j] - ys[i];
    const l = Math.hypot(vx, vy) || 1e-9;
    dx[i] = vx; dy[i] = vy; len[i] = l; rt[i] = Math.sqrt(l);
  }
  for (let i = 0; i < count; i++) {
    const p = i === 0 ? count - 1 : i - 1;
    const cosTurn = (dx[p] * dx[i] + dy[p] * dy[i]) / (len[p] * len[i]);
    if (cosTurn < 0.5) { sharp[i] = 1; continue; }
    sharp[i] = 0;
    const dp = rt[p], di = rt[i], s = dp + di || 1e-9;
    const w1 = di / (dp * s), w2 = dp / (di * s);
    tx[i] = w1 * dx[p] + w2 * dx[i];
    ty[i] = w1 * dy[p] + w2 * dy[i];
  }
  path.moveTo(xs[0], ys[0]);
  for (let i = 0; i < count; i++) {
    const j = i + 1 === count ? 0 : i + 1;
    if (sharp[i] && sharp[j]) { path.lineTo(xs[j], ys[j]); continue; }
    const d3 = rt[i] / 3;
    let c1x, c1y, c2x, c2y;
    if (sharp[i]) {
      c2x = xs[j] - d3 * tx[j]; c2y = ys[j] - d3 * ty[j];
      c1x = (xs[i] + 2 * xs[j]) / 3 - d3 * tx[j]; c1y = (ys[i] + 2 * ys[j]) / 3 - d3 * ty[j];
    } else if (sharp[j]) {
      c1x = xs[i] + d3 * tx[i]; c1y = ys[i] + d3 * ty[i];
      c2x = (xs[j] + 2 * xs[i]) / 3 + d3 * tx[i]; c2y = (ys[j] + 2 * ys[i]) / 3 + d3 * ty[i];
    } else {
      c1x = xs[i] + d3 * tx[i]; c1y = ys[i] + d3 * ty[i];
      c2x = xs[j] - d3 * tx[j]; c2y = ys[j] - d3 * ty[j];
    }
    path.bezierCurveTo(c1x, c1y, c2x, c2y, xs[j], ys[j]);
  }
  path.closePath();
}
const DARK = [0.08, 0.09, 0.12];
// the paper of The Folding's prints: teal, a light tone for the tile and a dark one for what is printed on it
const FRONT = hexToRgb(PRINT_FRONT[0]), FRONT_INK = hexToRgb(PRINT_FRONT[1]);
const css = (c, a = 1) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;

const hypLerp = (G, a, b, u) => {
  const d = G.dist(a, b);
  if (d < 1e-3) return G.norm([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]);
  const e2 = Math.exp(-2 * d), invDen = 1 / (1 - e2);
  const wa = (Math.exp(-u * d) - Math.exp((u - 2) * d)) * invDen;
  const wb = (Math.exp(-(1 - u) * d) - Math.exp(-(1 + u) * d)) * invDen;
  return G.norm([wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]]);
};

/** Compute screen-space Poincare disc orthogonal circular arc (or chord shortcut) from `(ax, ay)` to `(bx, by)`. */
export function poincareArc(ax, ay, bx, by, cx, cy, R) {
  const sx1 = cx + R * ax, sy1 = cy - R * ay;
  const sx2 = cx + R * bx, sy2 = cy - R * by;
  const dx = sx2 - sx1, dy = sy2 - sy1, ch2 = dx * dx + dy * dy;
  const det2 = 2 * (ax * by - ay * bx);
  if (ch2 < 2.25 || Math.abs(det2) < 1e-6) return { line: true, sx1, sy1, sx2, sy2 };
  const r1 = 1 + ax * ax + ay * ay, r2 = 1 + bx * bx + by * by;
  const ux = (r1 * by - r2 * ay) / det2, uy = (ax * r2 - bx * r1) / det2;
  const rc2 = ux * ux + uy * uy - 1;
  if (!(rc2 > 0)) return { line: true, sx1, sy1, sx2, sy2 };
  const sr = R * Math.sqrt(rc2);
  if (sr > 2e5 || (sr > 4 && ch2 < 1.6 * sr)) return { line: true, sx1, sy1, sx2, sy2 };
  const scx = cx + R * ux, scy = cy - R * uy;
  const a1 = Math.atan2(sy1 - scy, sx1 - scx);
  const a2 = Math.atan2(sy2 - scy, sx2 - scx);
  let da = a2 - a1;
  if (da > Math.PI) da -= TAU;
  else if (da < -Math.PI) da += TAU;
  return { line: false, sx1, sy1, sx2, sy2, scx, scy, sr, a1, a2, ccw: da < 0 };
}

const clampDisc = (w) => {
  const r = Math.hypot(w[0], w[1]);
  return r >= 1 - 1e-12 ? [(w[0] * (1 - 1e-12)) / r, (w[1] * (1 - 1e-12)) / r] : w;
};
const discToKlein = (w) => { const r2 = w[0] * w[0] + w[1] * w[1], s = 1 / (1 + r2); return [2 * w[0] * s, 2 * w[1] * s, 1]; };
const kleinToDisc = (k) => { const r2 = k[0] * k[0] + k[1] * k[1], s = 1 / (1 + Math.sqrt(Math.max(1e-15, 1 - r2))); return [k[0] * s, k[1] * s]; };
const buildKleinNorms = (D) => {
  if (D._kleinNorms) return D._kleinNorms;
  const norms = [];
  for (let i = 0; i < D.n; i++) {
    const a = D.verts[i], b = D.verts[(i + 1) % D.n];
    const N = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const l = Math.hypot(N[0], N[1], N[2]) || 1;
    const u = [N[0] / l, N[1] / l, N[2] / l];
    if (u[0] * D.at[0] + u[1] * D.at[1] + u[2] * D.at[2] < 0) { u[0] = -u[0]; u[1] = -u[1]; u[2] = -u[2]; }
    norms.push(u);
  }
  D._kleinNorms = norms;
  return norms;
};

/** Exact Cyrus-Beck geodesic ray-marcher in Klein disc + PSU(1,1) x Z2 returning tile g containing `targetDisc`. */
export function locateTilePSU(D, A, targetDisc, maxSteps = 400) {
  if (!D.n) return { g: psuI(), inside: true, steps: 0 };
  const target = clampDisc(targetDisc);
  const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
  const norms = buildKleinNorms(D);
  const atD = [D.at[0] / (1 + D.at[2]), D.at[1] / (1 + D.at[2])];
  let gAcc = psuI(), pD = atD, lastEdge = -1, zeroRun = 0;
  let bestG = gAcc, bestDist = discDist(target, atD);

  for (let step = 0; step < maxSteps; step++) {
    const qD = clampDisc(psuApplyDisc(psuInv(gAcc), target));
    const qDist = discDist(qD, atD);
    if (qDist < bestDist) { bestDist = qDist; bestG = gAcc; }
    const qK = discToKlein(qD);
    let minSq = Infinity;
    const sqs = new Array(D.n);
    for (let i = 0; i < D.n; i++) {
      const N = norms[i], s = N[0] * qK[0] + N[1] * qK[1] + N[2] * qK[2];
      sqs[i] = s;
      if (s < minSq) minSq = s;
    }
    if (minSq >= -1e-11) return { g: gAcc, inside: true, steps: step };
    if (A.ideals && A.ideals.length) {
      const jmp = parabolicJumpDisc(A.ideals, qD);
      if (jmp) {
        gAcc = psuMul(gAcc, jmp.gJump);
        pD = atD;
        lastEdge = -1;
        zeroRun = 0;
        continue;
      }
    }

    const pK = discToKlein(pD);
    let bestEdge = -1, bestT = Infinity;
    for (let i = 0; i < D.n; i++) {
      if (i === lastEdge) continue;
      const sq = sqs[i];
      if (sq >= -1e-14) continue;
      const N = norms[i], sp = Math.max(0, N[0] * pK[0] + N[1] * pK[1] + N[2] * pK[2]);
      const t = sp / (sp - sq);
      if (t < bestT) { bestT = t; bestEdge = i; }
    }
    if (bestEdge < 0) {
      for (let i = 0; i < D.n; i++) {
        const sq = sqs[i];
        if (sq >= -1e-14) continue;
        const N = norms[i], sp = Math.max(0, N[0] * pK[0] + N[1] * pK[1] + N[2] * pK[2]);
        const t = sp / (sp - sq);
        if (t < bestT) { bestT = t; bestEdge = i; }
      }
      if (bestEdge < 0) return { g: bestG, inside: false, steps: step };
    }
    if (bestT < 1e-9) {
      zeroRun++;
      if (zeroRun > 12) {
        pD = [pD[0] + 1e-5 * (atD[0] - pD[0]), pD[1] + 1e-5 * (atD[1] - pD[1])];
        zeroRun = 0; lastEdge = -1;
        continue;
      }
    } else zeroRun = 0;

    const wK = [pK[0] + bestT * (qK[0] - pK[0]), pK[1] + bestT * (qK[1] - pK[1]), 1];
    const stepG = maps2[bestEdge];
    gAcc = psuMul(gAcc, stepG);
    pD = clampDisc(psuApplyDisc(psuInv(stepG), kleinToDisc(wK)));
    const e = D.edges[bestEdge];
    lastEdge = e.mirror ? bestEdge : e.to;
  }
  return { g: bestG, inside: false, steps: maxSteps };
}

/** Exact PSU(1,1) x Z2 hyperbolic tile enumerator centered at `focus` (in Poincare disc). */
export function tilesPSU(D, A, { focus = [0, 0], radius = 5.6, max = 4200, ms = 1500, extraSamples = null } = {}) {
  const G = D.G, n = D.n;
  if (!n) return [{ g: psuI(), M: I3.slice(), flip: false, d: 0 }];
  const [fx, fy] = clampDisc(focus);
  const focusTo0 = psuNorm([1, 0, -fx, -fy, 0]);
  const maps2 = A.maps2 || A.maps.map((M, i) => so21ToPSU(M, !!(D.edges[i].mirror || D.edges[i].rev)));
  const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
  const atD = toDisc(D.at);
  const samplesD = [atD];
  for (let i = 0; i < n; i++) {
    if (!(D.ideal && D.ideal[i]) && !isIdealPt(D.verts[i])) samplesD.push(toDisc(D.verts[i]));
  }
  for (let i = 0; i < n; i++) {
    const a = D.verts[i], b = D.verts[(i + 1) % n];
    const aInf = (D.ideal && D.ideal[i]) || isIdealPt(a);
    const bInf = (D.ideal && D.ideal[(i + 1) % n]) || isIdealPt(b);
    if (!aInf && !bInf) {
      const len = G.dist(a, b);
      if (len > 2.0) {
        const k = Math.ceil(len / 2.0);
        for (let s = 1; s < k; s++) samplesD.push(toDisc(hypLerp(G, a, b, s / k)));
      }
    } else if (!aInf && bInf) {
      for (const d of [1.5, 3.0, 4.5]) samplesD.push(toDisc(pointTowardIdeal(a, b, d)));
    } else if (aInf && !bInf) {
      for (const d of [1.5, 3.0, 4.5]) samplesD.push(toDisc(pointTowardIdeal(b, a, d)));
    } else {
      const f = footOnAny(D.at, a, b);
      samplesD.push(toDisc(f));
      for (const d of [1.5, 3.0, 4.5]) {
        samplesD.push(toDisc(pointTowardIdeal(f, a, d)));
        samplesD.push(toDisc(pointTowardIdeal(f, b, d)));
      }
    }
  }
  if (extraSamples && extraSamples.length) {
    for (let i = 0; i < extraSamples.length; i++) samplesD.push(toDisc(extraSamples[i]));
  }
  const ns = samplesD.length, sX = new Float64Array(ns), sY = new Float64Array(ns);
  for (let i = 0; i < ns; i++) { sX[i] = samplesD[i][0]; sY[i] = samplesD[i][1]; }
  const tMax = Math.tanh(radius / 2), maxR2 = Math.min(1 - 1e-15, tMax * tMax);
  const tau = Math.max(1e-7, 1e-3 * Math.min(1, D.clear || 1));
  const grid = new Map();
  const cells = (w, flip) => {
    const out = [], tag = flip ? 'f' : 'd';
    const r = Math.hypot(w[0], w[1]), d = 2 * Math.atanh(Math.min(1 - 1e-15, r)), th = Math.atan2(w[1], w[0]);
    const e = 3 * tau + 1e-6;
    for (let id = Math.floor((d - e) * 16); id <= Math.floor((d + e) * 16); id++) {
      if (id < 0) continue;
      const N = Math.max(1, Math.min(1 << 20, Math.round(16 * Math.sinh((id + 0.5) / 16)))), k = N / TAU, et = e / Math.max(0.05, Math.sinh(d));
      const lo = Math.floor((th - et) * k), hi = Math.min(lo + N - 1, Math.floor((th + et) * k));
      for (let it = lo; it <= hi; it++) out.push(tag + id + ':' + (((it % N) + N) % N));
    }
    return out;
  };
  const cellKey = (w, flip) => {
    const r = Math.hypot(w[0], w[1]), d = 2 * Math.atanh(Math.min(1 - 1e-15, r)), th = Math.atan2(w[1], w[0]);
    const id = Math.max(0, Math.floor(d * 16));
    const N = Math.max(1, Math.min(1 << 20, Math.round(16 * Math.sinh((id + 0.5) / 16)))), k = N / TAU;
    const it = Math.floor(th * k);
    return (flip ? 'f' : 'd') + id + ':' + (((it % N) + N) % N);
  };
  const known = (w, flip) => {
    const list = grid.get(cellKey(w, flip));
    if (list) for (const q of list) if (discDist(w, q) < tau) return true;
    return false;
  };
  const put = (w, flip) => { for (const key of cells(w, flip)) { const l = grid.get(key); if (l) l.push(w); else grid.set(key, [w]); } };
  const minR2Of = (gRel) => {
    const ar = gRel[0], ai = gRel[1], br = gRel[2], bi = gRel[3], flip = gRel[4];
    let bestR2 = Infinity;
    for (let i = 0; i < ns; i++) {
      const u = sX[i], v = flip ? -sY[i] : sY[i];
      const nr = ar * u - ai * v + br, ni = ar * v + ai * u + bi;
      const dr = br * u + bi * v + ar, di = br * v - bi * u - ai;
      const r2 = (nr * nr + ni * ni) / (dr * dr + di * di);
      if (r2 < bestR2) bestR2 = r2;
    }
    return bestR2;
  };
  const distFromR2 = (r2) => 2 * Math.atanh(Math.sqrt(Math.min(1 - 1e-15, r2)));
  const heap = [];
  const push = (t) => { heap.push(t); for (let i = heap.length - 1; i > 0;) { const up = (i - 1) >> 1; if (heap[up].d <= heap[i].d) break; [heap[up], heap[i]] = [heap[i], heap[up]]; i = up; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let i = 0; ;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l].d < heap[m].d) m = l; if (r < heap.length && heap[r].d < heap[m].d) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };

  const out = [], t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const g0 = locateTilePSU(D, A, [fx, fy]).g;
  const gRel0 = psuMul(focusTo0, g0);
  put(psuApplyDisc(gRel0, atD), !!g0[4]);
  push({ g: g0, gRel: gRel0, flip: !!g0[4], d: distFromR2(minR2Of(gRel0)) });
  while (heap.length && out.length < max) {
    const t = pop();
    out.push({ g: t.g, M: psuToSO21(t.g), flip: t.flip, d: t.d });
    if ((out.length & 63) === 0 && typeof performance !== 'undefined' && performance.now() - t0 > ms) break;
    for (let i = 0; i < n; i++) {
      const gRel = psuMul(t.gRel, maps2[i]);
      const r2 = minR2Of(gRel);
      if (!(r2 <= maxR2)) continue;
      const g = psuMul(t.g, maps2[i]), flip = !!g[4];
      const w = psuApplyDisc(gRel, atD);
      if (known(w, flip)) continue;
      put(w, flip); push({ g, gRel, flip, d: distFromR2(r2) });
    }
  }
  return out;
}

export function createPattern(canvas, opts = {}) {
  const baseCtx = canvas.getContext('2d'), tipEl = opts.tip || null;
  let ctx = baseCtx;
  const gl = createHyperbolicGL(canvas);
  let blurSrcCanvas = null, blurSrcCtx = null;
  const initMotionCfg = (typeof location !== 'undefined' && !opts.externalPacer)
    ? parseMotionConfig(location.search, location.hash)
    : {};
  const pacer = opts.pacer || createMotionPacer({ ...initMotionCfg, ...(opts.motion || {}) });
  if (!opts.externalPacer && !opts.pacer) {
    pacer.probeDisplayHz(14);
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) { pacer.resetDisplayRate(); pacer.probeDisplayHz(12); }
      });
    }
  }
  let W = 0, H = 0, dpr = 1, sizeDirty = true;
  const hasResizeObserver = typeof ResizeObserver === 'function';
  let usingGL = false, overlayDirty = true, overlayHidden = false;
  let glScaleOverride = 0;
  let activeMotion = null, lastFrameBlurred = false, cachedLatticeBase = null;
  let model = null, G = null, V = I3.slice(), base = I3.slice(), zoom = 1, sel = null, quick = false;
  let cachedMarks = null, cachedMarksSet = null;
  let cachedHasHandleLines = false, cachedHasOnce = false, cachedHasDots = false;
  // Does V turn the plane over? Does base? Kept as facts (each flips when the middle of the view crosses onto a
  // mirror-image neighbour; base's is set when the outline moves), never read back off a determinant: a long way
  // out on the hyperbolic plane a determinant is rounding. fix() is told them.
  const H_CACHE_RADIUS = 6.5, H_REBUILD_DRIFT = 0.65, H_CULL_Z = Math.cosh(5.8), H_FULL_MAX = 4200;
  const isIdentityPsu = (g) => Math.abs(g[0] - 1) < 1e-12 && !g[4] && Math.hypot(g[1], g[2], g[3]) < 1e-12;
  let vRev = false, bRev = false;
  let vPsu = psuI(), bPsu = psuI();
  const vHand = () => (vRev ? -1 : 1), bHand = () => (bRev ? -1 : 1);
  let pulse = -1e9;                 // when the outline last moved to another tile (performance.now()): it glows for a moment
  const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let budget = H_FULL_MAX, emaMs = 8, cache = new Map(), hCache = null, hMidSamples = [], des = [], desAt = [], desRad = [], desExpNeg = [], desSamples = [], reach = 1, area = 1, stats = { tiles: 0, drawn: 0 };
  const smBuf = { cap: 0, ptCap: 0, sx: null, sy: null, dx: null, dy: null, len: null, rt: null, tx: null, ty: null, sharp: null };
  let raf = 0;
  let hots = [], hot = null, home = null;      // the outlined tile's glued edges on the screen, the pair a pointer is on (a, b, ...), the tile's middle
  let trace = null, drawSource = 'raf', lastStepRotDeg = 0, layoutReadCount = 0, gpuTimingOn = false, gpuTimingOpts = {};

  const recordTrace = (t0, frameTs) => {
    if (!trace) return;
    const now = performance.now();
    const jsMs = now - t0;
    const ts = Number.isFinite(frameTs) ? frameTs : t0;
    const dt = trace.prevTs > 0 ? ts - trace.prevTs : 0;
    const wallDt = trace.prevWall > 0 ? t0 - trace.prevWall : 0;
    const gpus = usingGL && gl && gl.consumeGpuSamples ? gl.consumeGpuSamples() : [];
    if (trace.frames.length < trace.maxFrames) {
      trace.frames.push({
        t: +ts.toFixed(3),
        dt: +dt.toFixed(3),
        wallDt: +wallDt.toFixed(3),
        jsMs: +jsMs.toFixed(3),
        gpuMs: gpus.length ? +gpus[gpus.length - 1].toFixed(3) : null,
        dPan: +(panDist - trace.prevPan).toFixed(6),
        rotDeg: +lastStepRotDeg.toFixed(6),
        glScale: usingGL && gl ? gl.lastScale() : 1,
        gl: usingGL,
        blur: lastFrameBlurred,
        blurTaps: gl && gl.renderInfo ? gl.renderInfo().blurTaps : 0,
        interactive: glInteractive,
        source: drawSource,
        layoutReads: layoutReadCount - trace.prevLayoutReads,
      });
    }
    trace.prevTs = ts;
    trace.prevWall = t0;
    trace.prevPan = panDist;
    trace.prevLayoutReads = layoutReadCount;
    lastStepRotDeg = 0;
  };

  const ensureBlur2DSource = () => {
    if (!blurSrcCanvas) {
      blurSrcCanvas = document.createElement('canvas');
      blurSrcCtx = blurSrcCanvas.getContext('2d');
    }
    if (W > 0 && H > 0) {
      const blurDpr = Math.min(dpr, 1, 800 / Math.max(1, W, H));
      const bw = Math.max(2, Math.round(W * blurDpr));
      const bh = Math.max(2, Math.round(H * blurDpr));
      if (blurSrcCanvas.width !== bw || blurSrcCanvas.height !== bh) {
        blurSrcCanvas.width = bw;
        blurSrcCanvas.height = bh;
      }
      return { bw, bh };
    }
    return { bw: blurSrcCanvas.width || 2, bh: blurSrcCanvas.height || 2 };
  };

  function ensureOverlayCanvasSize() {
    const wPx = Math.max(1, Math.round(W * dpr));
    const hPx = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== wPx || canvas.height !== hPx) {
      canvas.width = wPx;
      canvas.height = hPx;
    }
    if (overlayHidden) {
      canvas.style.opacity = '';
      overlayHidden = false;
    }
  }

  function hideEmptyOverlay() {
    if (overlayDirty) {
      baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      baseCtx.clearRect(0, 0, W, H);
      overlayDirty = false;
    }
    if (!overlayHidden) {
      canvas.style.opacity = '0';
      if (canvas.width !== 1 || canvas.height !== 1) {
        canvas.width = 1;
        canvas.height = 1;
      }
      overlayHidden = true;
    }
  }

  function computeEuclideanLatticeBase(m) {
    if (!m || !m.D || !m.A || !m.D.G || m.D.G.kind !== 'E') return null;
    try {
      const r = Math.max(4, 3.2 * Math.sqrt(area || 1) + 1.5);
      const ts = makeTiles(m.D, m.A, { radius: r, max: 180 });
      const vecs = [];
      for (const t of ts) {
        if (t.flip) continue;
        const M = t.M;
        if (Math.abs(M[0] - 1) < 1e-4 && Math.abs(M[3]) < 1e-4) {
          const l = Math.hypot(M[2], M[5]);
          if (l > 1e-4) vecs.push([M[2], M[5], l]);
        }
      }
      if (!vecs.length) return null;
      vecs.sort((a, b) => a[2] - b[2]);
      const e1 = [vecs[0][0], vecs[0][1]];
      let e2 = null;
      for (let i = 1; i < vecs.length; i++) {
        const vx = vecs[i][0], vy = vecs[i][1];
        if (Math.abs(e1[0] * vy - e1[1] * vx) > 1e-3 * vecs[0][2] * vecs[i][2]) {
          e2 = [vx, vy];
          break;
        }
      }
      return { e1, e2 };
    } catch {
      return null;
    }
  }

  function makeMotionPayload(kind, stepObj, p) {
    if (!p || !(p.openSec > 0) || !stepObj || !(p.stepSec > 1e-6)) return null;
    const cfg = pacer.getConfig();
    if (cfg.shutter <= 0) return null;
    if (kind === 'H') {
      if (isIdentityPsu(stepObj)) return null;
      const X = genLog(stepObj, p.stepSec);
      if (genIsZero(X)) return null;
      return { kind: 'H', X, open: p.openSec, frameT: p.frameT, gate: cfg.gate, taps: p.taps };
    }
    if (kind === 'E') {
      if (eIsId(stepObj)) return null;
      const X = eLog(stepObj, p.stepSec);
      if (genIsZero(X)) return null;
      return { kind: 'E', X, open: p.openSec, frameT: p.frameT, gate: cfg.gate, taps: p.taps };
    }
    if (kind === 'S') {
      const w = rot3Log(stepObj, p.stepSec);
      if (rot3IsZero(w)) return null;
      return { kind: 'S', X: w, open: p.openSec, frameT: p.frameT, gate: cfg.gate, taps: p.taps };
    }
    return null;
  }

  function wants2DBlur(kind, L, motion) {
    if (usingGL || !gl || !gl.isReady() || !motion || !(motion.open > 0) || typeof document === 'undefined') return false;
    if (kind === 'H') return psuMaxTravel(motion.X, motion.open) * L.R >= 0.35;
    if (kind === 'E') return eMaxTravelPx(motion.X, motion.open, W, H, L.cx, L.cy, L.R) >= 0.35;
    if (kind === 'S') return !rot3IsZero(motion.X) && Math.hypot(motion.X.wx, motion.X.wy, motion.X.wz) * motion.open * L.R >= 0.35;
    return false;
  }

  function size(force = false) {
    const d = Math.min(2, window.devicePixelRatio || 1);      // 2 is sharp enough, and a 3x phone fills 2.25 times fewer pixels
    if (!force && hasResizeObserver && !sizeDirty && W > 0 && H > 0 && d === dpr) return;
    layoutReadCount++;
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    sizeDirty = false;
    if (w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d;
    if (!overlayHidden) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    if (gl) {
      gl.resize(Math.round(W * dpr), Math.round(H * dpr));
      if (!usingGL) {
        if (gl.prepare2DBox) gl.prepare2DBox(W, H, dpr);
        const { bw, bh } = ensureBlur2DSource();
        if (gl.prepare2DTargets) gl.prepare2DTargets(bw, bh);
      }
    }
    overlayDirty = true;
  }
  // what a unit of the geometry is on the screen, and where its origin goes
  const lay = () => {
    const half = Math.min(W, H) / 2;
    // on the plane: a tile is about as large on a phone as on a desk, so a small pane shows fewer of them
    if (G.kind === 'E') return { cx: W / 2, cy: H / 2, R: (half / (Math.max(2.1, Math.min(3.1, half / 88)) * Math.sqrt(area))) * zoom, half };
    return { cx: W / 2, cy: H / 2, R: half * 0.94 * zoom, half };
  };
  /** Under a pointer: the point of the geometry (in view coordinates). */
  function unproject(x, y) {
    const L = lay(), u = (x - L.cx) / L.R, v = -(y - L.cy) / L.R, d2 = u * u + v * v;
    if (G.kind === 'E') return [u, v, 1];
    if (G.kind === 'S') { if (d2 >= 1) { const l = Math.sqrt(d2); return [u / l, v / l, 0]; } return [u, v, Math.sqrt(1 - d2)]; }
    const m = Math.min(1, 0.93 / Math.sqrt(d2 || 1e-12)), a = u * m, b = v * m, q = a * a + b * b;     // not too near the rim: the slide stays gentle
    return [(2 * a) / (1 - q), (2 * b) / (1 - q), (1 + q) / (1 - q)];
  }

  function firstView() {
    base = I3.slice(); vRev = false; bRev = false; bPsu = psuI();
    if (G.kind === 'S') {
      // the tile's own middle faces the eye, tipped a little so that no mirror hides on the rim
      const a = -0.42, b = 0.34, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const Rx = [1, 0, 0, 0, ca, -sa, 0, sa, ca], Ry = [cb, 0, sb, 0, 1, 0, -sb, 0, cb];
      V = mul(mul(Rx, Ry), G.translate(model.D.face || model.D.at, G.origin));
      vPsu = psuI();
    } else {
      // a model may say how it opens (firstV: a motion that keeps the plane's hand); else its centre goes to the middle
      V = model.firstV ? G.fix(model.firstV, 1) : G.translate(model.center || model.D.at, G.origin);
      vPsu = G.kind === 'H' ? so21ToPSU(V, false) : psuI();
    }
  }
  /** Keep the tile containing the middle of the view the one the list of tiles is centred on (the pattern does not move). */
  function recentre(V0) {
    if (G.kind === 'S') return V0;
    const { D, A } = model;
    if (G.kind === 'H') {
      const focus = psuApplyDisc(psuInv(vPsu), [0, 0]);
      const { g } = locateTilePSU(D, A, focus);
      if (isIdentityPsu(g)) return V0;
      vPsu = psuMul(vPsu, g);
      V = psuToSO21(vPsu); vRev = !!vPsu[4];
      const invG = psuInv(g);
      bPsu = psuMul(invG, bPsu);
      if (Math.hypot(bPsu[0], bPsu[1]) > 150) { bPsu = psuI(); base = I3.slice(); bRev = false; }
      else { base = psuToSO21(bPsu); bRev = !!bPsu[4]; }
      if (hCache) hCache.shift = psuMul(invG, hCache.shift);
      return V0 ? psuMul(V0, g) : V0;
    }
    const ref = D.at;
    const far = (M) => { const p = apply(M, ref); return p[0] * p[0] + p[1] * p[1]; };
    for (let guard = 0; guard < 400; guard++) {
      let best = -1, bd = far(V) - 1e-9;
      for (let i = 0; i < D.n; i++) { const d = far(mul(V, A.maps[i])); if (d < bd) { bd = d; best = i; } }
      if (best < 0) break;
      const h = A.maps[best], hi = A.maps[D.edges[best].mirror ? best : D.edges[best].to];     // the neighbour's own way back
      V = mul(V, h); base = mul(hi, base);
      if (det(h) < 0) { vRev = !vRev; bRev = !bRev; }          // h is one of the tile's own gluings: small and exact
      if (V0) V0 = mul(V0, h);
    }
    V = G.fix(V, vHand()); base = G.fix(base, bHand());
    return V0 ? G.fix(V0, vHand()) : V0;
  }
  /** Is the outlined tile still to be seen? Not once it has slid off the pane, shrunk toward the disc's rim, or gone behind the ball. */
  function outlineSeen() {
    const D = model.D;
    if (!D.n) return true;
    const M = G.kind === 'H' ? psuToSO21(psuMul(vPsu, bPsu)) : mul(V, base);
    const c = apply(M, D.at);
    if (!(Number.isFinite(c[0]) && Number.isFinite(c[1]) && Number.isFinite(c[2]))) return false;
    if (G.kind === 'S') return c[2] > 0.12;
    if (G.kind === 'H') return c[2] < 4;                  // within two units of the middle (0.77 of the disc's radius): farther out it is a speck
    const L = lay(), x = L.cx + L.R * c[0], y = L.cy - L.R * c[1];
    return x > 0 && x < W && y > 0 && y < H;
  }
  /** If the outlined tile is out of sight, the outline goes to the tile nearest the middle of the view. Returns whether it moved. */
  function settle() {
    if (!model || !model.D.n || outlineSeen()) return false;
    if (G.kind === 'S') {
      let best = null, bz = -Infinity;
      for (const t of tileList()) { const z = apply(mul(V, t.M), model.D.at)[2]; if (z > bz) { bz = z; best = t; } }
      if (!best) return false;
      base = best.M.slice(); bRev = !!best.flip;
    } else { base = I3.slice(); bRev = false; bPsu = psuI(); }          // recentre() keeps the list centred on that tile
    pulse = performance.now();
    return true;
  }

  function tileList() {
    const { D, A } = model;
    let radius = Infinity, max = H_FULL_MAX;
    if (G.kind === 'E') { const L = lay(); radius = (Math.hypot(W, H) / 2) / L.R + reach; }
    if (G.kind === 'H') {
      const wantMax = quick ? budget : H_FULL_MAX;
      let need = !hCache || (!quick && hCache.max < H_FULL_MAX && hCache.list.length >= hCache.max);
      if (!need) {
        const vEff = psuMul(vPsu, hCache.shift);
        const focusInCache = psuApplyDisc(psuInv(vEff), [0, 0]);
        if (discDist(focusInCache, hCache.focus) >= H_REBUILD_DRIFT) need = true;
      }
      if (need) {
        const focus = psuApplyDisc(psuInv(vPsu), [0, 0]);
        hCache = { focus, shift: psuI(), max: wantMax, list: tilesPSU(D, A, { focus, radius: H_CACHE_RADIUS, max: wantMax, extraSamples: desSamples }) };
      }
      return quick && hCache.list.length > budget ? hCache.list.slice(0, budget) : hCache.list;
    }
    const key = G.kind + ':' + radius.toFixed(2) + ':' + max;
    if (!cache.has(key)) { if (cache.size > 3) cache.clear(); cache.set(key, makeTiles(D, A, { radius, max })); }
    return cache.get(key);
  }

  // ---- drawing
  function draw(frameTs = NaN) {
    raf = 0;
    if (!model) return;
    const t0 = performance.now();
    size();
    const { D, A, binding } = model, kind = G.kind, L = lay(), { cx, cy, R } = L;
    if (kind === 'E' && model.fence) { const held = model.fence(V, { halfW: W / 2 / R, halfH: H / 2 / R }); if (held) V = held; }
    const n = D.n;
    const pick = sel !== null && binding && binding[sel] ? binding[sel] : null;
    const also = !pick && model.marks ? (model.marks === cachedMarks ? cachedMarksSet : new Set(model.marks)) : null;
    const hasHandleLines = cachedHasHandleLines;

    let glOverlay = null;
    ctx = baseCtx;
    if (usingGL && gl && gl.isReady()) {
      gl.render({
        W, H, dpr, cx, cy, R, vPsu, pick, also,
        interactive: glInteractive,
        scaleOverride: glInteractive ? glScaleOverride : 0,
        motion: activeMotion,
      });
      lastFrameBlurred = !!(gl.renderInfo && gl.renderInfo().blurActive);
      const M = psuToSO21(psuMul(vPsu, bPsu)), c = apply(M, D.at), ppu = R / (1 + c[2]), px = D.clear * ppu;
      if (n && px > 3) {
        const hx = kind === 'H' ? cx + R * (isIdealPt(c) ? c[0] / c[2] : c[0] / (1 + c[2])) : cx + R * c[0];
        const hy = kind === 'H' ? cy - R * (isIdealPt(c) ? c[1] / c[2] : c[1] / (1 + c[2])) : cy - R * c[1];
        home = [hx, hy, px];
      } else {
        home = null;
      }
      hots = [];
      placeTip();
      const est = Math.min(2900, Math.max(16, Math.round((2 * Math.PI * (Math.cosh(7.9) - 1)) / Math.max(0.05, area))));
      stats = { tiles: est, drawn: est };
      const hasStillO = !!(pick && pick.t === 'o' && !hasHandleLines && n);
      if (!cachedHasOnce && !cachedHasDots && !hasStillO) {
        hideEmptyOverlay();
        recordTrace(t0, frameTs);
        return;
      }
      glOverlay = { M, c, px };
    }

    const X = (p) => (kind === 'H' ? cx + R * (isIdealPt(p) ? p[0] / p[2] : p[0] / (1 + p[2])) : cx + R * p[0]);
    const Y = (p) => (kind === 'H' ? cy - R * (isIdealPt(p) ? p[1] / p[2] : p[1] / (1 + p[2])) : cy - R * p[1]);
    const lerp = (a, b, t) => G.norm([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    const lerpEdge = (a, b, u) => (kind === 'H' ? hypLerp(G, a, b, u) : lerp(a, b, u));
    const hypArcD = (path, ax, ay, sx1, sy1, bx, by, sx2, sy2, move) => {
      if (move) path.moveTo(sx1, sy1);
      const dx = sx2 - sx1, dy = sy2 - sy1, ch2 = dx * dx + dy * dy;
      const det2 = 2 * (ax * by - ay * bx);
      if (ch2 < 2.25 || Math.abs(det2) < 1e-6) { path.lineTo(sx2, sy2); return; }
      const r1 = 1 + ax * ax + ay * ay, r2 = 1 + bx * bx + by * by;
      const ux = (r1 * by - r2 * ay) / det2, uy = (ax * r2 - bx * r1) / det2;
      const rc2 = ux * ux + uy * uy - 1;
      if (!(rc2 > 0)) { path.lineTo(sx2, sy2); return; }
      const sr = R * Math.sqrt(rc2);
      if (sr > 2e5 || (sr > 4 && ch2 < 1.6 * sr)) { path.lineTo(sx2, sy2); return; }
      const scx = cx + R * ux, scy = cy - R * uy;
      const a1 = Math.atan2(sy1 - scy, sx1 - scx), a2 = Math.atan2(sy2 - scy, sx2 - scx);
      let da = a2 - a1;
      if (da > Math.PI) da -= TAU;
      else if (da < -Math.PI) da += TAU;
      path.arc(scx, scy, sr, a1, a2, da < 0);
    };
    const hypArc = (path, a, b, move) => {
      const [ax, ay] = toDiscAny(a), [bx, by] = toDiscAny(b);
      hypArcD(path, ax, ay, cx + R * ax, cy - R * ay, bx, by, cx + R * bx, cy - R * by, move);
    };
    // a small shape that need not be convex (the comma): on the sphere, whatever of it is behind the ball is pressed
    // onto the rim (the exact cut below pairs each way out with the next way in, which is only right for a convex tile)
    const blob = (path, pts) => {
      if (kind !== 'S') { path.moveTo(X(pts[0]), Y(pts[0])); for (let i = 1; i < pts.length; i++) path.lineTo(X(pts[i]), Y(pts[i])); return; }
      let front = 0;
      for (const p of pts) if (p[2] >= 0) front++;
      if (front < 3) return;
      pts.forEach((p, i) => {
        let x = p[0], y = p[1];
        if (p[2] < 0) { const l = Math.hypot(x, y) || 1; x /= l; y /= l; }
        if (i) path.lineTo(cx + R * x, cy - R * y); else path.moveTo(cx + R * x, cy - R * y);
      });
    };
    // a closed CONVEX outline given by points of the geometry, added to a path (on the sphere: only what faces the eye)
    const closed = (path, pts, flip, stroke = false) => {
      const m = pts.length;
      if (kind !== 'S') {
        const x0 = X(pts[0]), y0 = Y(pts[0]);
        path.moveTo(x0, y0);
        for (let i = 1; i < m; i++) path.lineTo(X(pts[i]), Y(pts[i]));
        if (stroke) path.lineTo(x0, y0);
        return;
      }
      let any = false, all = true;
      for (const p of pts) { if (p[2] >= 0) any = true; else all = false; }
      if (!any) return;
      if (all) {
        const x0 = X(pts[0]), y0 = Y(pts[0]);
        path.moveTo(x0, y0);
        for (let i = 1; i < m; i++) path.lineTo(X(pts[i]), Y(pts[i]));
        if (stroke) path.lineTo(x0, y0);
        return;
      }
      const rim = (a, b) => { const t = a[2] / (a[2] - b[2]), x = a[0] + t * (b[0] - a[0]), y = a[1] + t * (b[1] - a[1]), l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
      let i0 = 0;
      while (!(pts[(i0 + m - 1) % m][2] < 0 && pts[i0][2] >= 0)) i0++;
      const e0 = rim(pts[(i0 + m - 1) % m], pts[i0]);
      const x0 = cx + R * e0[0], y0 = cy - R * e0[1];
      path.moveTo(x0, y0);
      let out = null;
      for (let k = 0; k < m; k++) {
        const p = pts[(i0 + k) % m], q = pts[(i0 + k + 1) % m];
        if (p[2] >= 0) {
          if (out) { const e = rim(pts[(i0 + k + m - 1) % m], p); path.arc(cx, cy, R, -Math.atan2(out[1], out[0]), -Math.atan2(e[1], e[0]), !flip); out = null; }
          path.lineTo(cx + R * p[0], cy - R * p[1]);
          if (q[2] < 0) { out = rim(q, p); path.lineTo(cx + R * out[0], cy - R * out[1]); }
        }
      }
      if (out) path.arc(cx, cy, R, -Math.atan2(out[1], out[0]), -Math.atan2(e0[1], e0[0]), !flip);
      if (stroke) path.lineTo(x0, y0);
    };
    // an open line: a -> b along the geometry's straight line, in `steps` pieces (on the sphere: the visible part)
    const line = (path, a, b, steps) => {
      if (kind === 'H') { hypArc(path, a, b, true); return; }
      let on = false;
      for (let s = 0; s <= steps; s++) {
        const p = s === 0 ? a : s === steps ? b : lerpEdge(a, b, s / steps);
        if (kind === 'S' && p[2] < 0) { on = false; continue; }
        if (!on) { path.moveTo(X(p), Y(p)); on = true; } else path.lineTo(X(p), Y(p));
      }
    };
    const stepsFor = (a, b, minSteps = 1) => {
      if (kind === 'E') return 1;
      const d = G.dist(a, b);
      if (kind === 'S') return Math.max(Math.max(2, minSteps), Math.ceil(d / 0.11));
      const pxLen = Math.hypot(X(a) - X(b), Y(a) - Y(b));
      return Math.max(minSteps, Math.min(36, Math.ceil(Math.max(pxLen / 9, d * 3))));
    };

    const drawTileAnnotations = (M, Q, c) => {
      const foundAfter = [];
      for (const ln of model.lines || []) {
        if (!ln.once) continue;
        const a = apply(M, ln.a), q = apply(M, ln.b), p = new Path2D();
        line(p, a, q, kind === 'E' ? 1 : stepsFor(a, q, ln.steps || 2));
        ctx.strokeStyle = css(ln.color || DARK, ln.alpha === undefined ? 1 : ln.alpha); ctx.lineWidth = ln.width || 2.4; ctx.setLineDash(ln.dash || []); ctx.stroke(p);
        ctx.setLineDash([]);
      }
      for (const dt of model.dots || []) {
        const q = apply(M, dt.p);
        if (kind === 'S' && q[2] < 0) continue;
        const item = { x: X(q), y: Y(q), dt };
        if (dt.after) { foundAfter.push(item); continue; }
        const da = (dt.alpha === undefined ? 1 : dt.alpha) * (pick && !(pick.t === 'o' && hasHandleLines) ? 0.38 : 1);
        ctx.beginPath(); ctx.arc(item.x, item.y, dt.r || 5, 0, TAU);
        ctx.fillStyle = css(dt.color || DARK, da); ctx.fill();
        if (dt.stroke) { ctx.lineWidth = dt.strokeWidth || 1.2; ctx.strokeStyle = css(dt.stroke, da); ctx.stroke(); }          // (a faint dot has a faint ring)
      }
      if (pick && pick.t === 'o' && !hasHandleLines) {
        const turns = A.pairs.filter((p) => !p.rev).slice(2 * pick.k, 2 * pick.k + 2);
        for (const pr of turns) for (const i of [pr.i, pr.j]) {
          const mid = lerp(Q[i], Q[(i + 1) % n], 0.5), far = apply(mul(M, A.maps[i]), D.at), p = new Path2D();
          line(p, c, mid, Math.max(2, stepsFor(c, mid))); line(p, mid, far, Math.max(2, stepsFor(mid, far)));
          ctx.setLineDash([]);
          ctx.strokeStyle = 'rgba(255,255,255,0.88)'; ctx.lineWidth = 5.4; ctx.stroke(p);
          ctx.strokeStyle = css(BLUE, 1); ctx.lineWidth = 3.2; ctx.setLineDash([3, 7]); ctx.stroke(p);
        }
        ctx.setLineDash([]);
      }
      return foundAfter;
    };
    const drawAfterDots = (items) => {
      for (const item of items) {
        const dt = item.dt;
        ctx.beginPath(); ctx.arc(item.x, item.y, dt.r || 6, 0, TAU);
        ctx.fillStyle = css(dt.color || DARK, dt.alpha === undefined ? 1 : dt.alpha); ctx.fill();
        if (dt.stroke) { ctx.lineWidth = dt.strokeWidth || 1.2; ctx.strokeStyle = css(dt.stroke, dt.alpha === undefined ? 1 : dt.alpha); ctx.stroke(); }
      }
    };

    if (glOverlay) {
      const { M, c, px } = glOverlay;
      ensureOverlayCanvasSize();
      overlayDirty = true;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const hasStillO = !!(pick && pick.t === 'o' && !hasHandleLines && n);
      const Q = n && px > 3 && hasStillO ? D.verts.map((v) => apply(M, v)) : null;
      const glAfterDots = (px > 3 || model.outline === false) && n ? drawTileAnnotations(M, Q, c) : [];
      ctx.restore();
      drawAfterDots(glAfterDots);
      recordTrace(t0, frameTs);
      return;
    }

    const blur2d = wants2DBlur(kind, L, activeMotion);
    if (blur2d) {
      const { bw, bh } = ensureBlur2DSource();
      ctx = blurSrcCtx;
      ctx.setTransform(bw / W, 0, 0, bh / H, 0, 0);
    } else {
      if (gl && !usingGL) gl.setVisible(false);
      ctx = baseCtx;
      ensureOverlayCanvasSize();
      if (canvas.style && canvas.style.opacity !== '') canvas.style.opacity = '';
      overlayDirty = true;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const list = tileList();
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (kind !== 'E') { ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip(); }
    if (kind === 'H') {
      // the hyperbolic disc has infinitely many tiles toward its rim and only some thousands are drawn: what is left
      // of the rim gets the colour the tiles there would blur to, not the page's white
      const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const bg = A.stars.length ? mixc(FRONT, RED, 0.35) : FRONT;
      ctx.fillStyle = css(bg); ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    }

    // which corner class, star, glide the selected character stands for
    const dim = pick ? 0.32 : also ? 0.38 : 1;
    const pickHalo = pick && pick.t === 'd' ? new Path2D() : null;
    const needFill = kind !== 'H' || A.stars.length > 0;
    const showEdges = model.tileEdges !== false;
    const fill = new Path2D(), edge = [0, 1, 2].map(() => new Path2D());
    const ink = new Path2D();       // the print, in the darker tone
    // a comma of the print, carried to a tile; on a small tile it keeps every second or third of its points,
    // and when large enough on screen it renders as a corner-preserving closed Catmull-Rom spline
    const print = (path, sh, M, b, rPx = 0) => {
      const pts0 = sh.pts, nPts = pts0.length;
      if (!nPts) return;
      const smooth = b === 0 && rPx >= 10;
      const skip = b ? Math.min(2 * b + 1, Math.max(1, Math.floor(nPts / 8))) : 1;
      let sx, sy, sc = 0;
      const ensureSm = () => {
        if (smBuf.cap < nPts) {
          const cap = Math.max(128, nPts);
          smBuf.cap = cap;
          smBuf.sx = new Float64Array(cap); smBuf.sy = new Float64Array(cap);
          smBuf.dx = new Float64Array(cap); smBuf.dy = new Float64Array(cap);
          smBuf.len = new Float64Array(cap); smBuf.rt = new Float64Array(cap);
          smBuf.tx = new Float64Array(cap); smBuf.ty = new Float64Array(cap);
          smBuf.sharp = new Uint8Array(cap);
        }
        sx = smBuf.sx; sy = smBuf.sy;
      };
      const pushPt = (x, y) => {
        if (!sc || (x - sx[sc - 1]) * (x - sx[sc - 1]) + (y - sy[sc - 1]) * (y - sy[sc - 1]) > 1e-4) {
          sx[sc] = x; sy[sc] = y; sc++;
        }
      };
      const trimClose = () => {
        while (sc > 1 && (sx[0] - sx[sc - 1]) * (sx[0] - sx[sc - 1]) + (sy[0] - sy[sc - 1]) * (sy[0] - sy[sc - 1]) <= 1e-4) sc--;
      };
      if (kind === 'H') {
        const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5], m6 = M[6], m7 = M[7], m8 = M[8];
        if (smooth) {
          ensureSm();
          for (let i = 0; i < nPts; i++) {
            const p = pts0[i], z = R / (1 + m6 * p[0] + m7 * p[1] + m8 * p[2]);
            pushPt(cx + (m0 * p[0] + m1 * p[1] + m2 * p[2]) * z, cy - (m3 * p[0] + m4 * p[1] + m5 * p[2]) * z);
          }
          trimClose();
          smoothClosedPath(path, sx, sy, sc, smBuf);
          return;
        }
        const p0 = pts0[0], z0 = R / (1 + m6 * p0[0] + m7 * p0[1] + m8 * p0[2]);
        path.moveTo(cx + (m0 * p0[0] + m1 * p0[1] + m2 * p0[2]) * z0, cy - (m3 * p0[0] + m4 * p0[1] + m5 * p0[2]) * z0);
        for (let i = skip; i < nPts; i += skip) {
          const p = pts0[i], z = R / (1 + m6 * p[0] + m7 * p[1] + m8 * p[2]);
          path.lineTo(cx + (m0 * p[0] + m1 * p[1] + m2 * p[2]) * z, cy - (m3 * p[0] + m4 * p[1] + m5 * p[2]) * z);
        }
        return;
      }
      if (kind === 'E') {
        const m0 = M[0], m1 = M[1], m2 = M[2], m3 = M[3], m4 = M[4], m5 = M[5];
        if (smooth && !quick) {
          ensureSm();
          for (let i = 0; i < nPts; i++) {
            const p = pts0[i];
            pushPt(cx + R * (m0 * p[0] + m1 * p[1] + m2), cy - R * (m3 * p[0] + m4 * p[1] + m5));
          }
          trimClose();
          smoothClosedPath(path, sx, sy, sc, smBuf);
          return;
        }
        const p0 = pts0[0];
        path.moveTo(cx + R * (m0 * p0[0] + m1 * p0[1] + m2), cy - R * (m3 * p0[0] + m4 * p0[1] + m5));
        for (let i = skip; i < nPts; i += skip) {
          const p = pts0[i];
          path.lineTo(cx + R * (m0 * p[0] + m1 * p[1] + m2), cy - R * (m3 * p[0] + m4 * p[1] + m5));
        }
        return;
      }
      const pts = [];
      let allFront = smooth;
      for (let i = 0; i < nPts; i += skip) {
        const q = apply(M, pts0[i]);
        pts.push(q);
        if (allFront && q[2] < 0) allFront = false;
      }
      if (allFront) {
        ensureSm();
        for (let i = 0; i < pts.length; i++) pushPt(cx + R * pts[i][0], cy - R * pts[i][1]);
        trimClose();
        smoothClosedPath(path, sx, sy, sc, smBuf);
        return;
      }
      blob(path, pts);
    };
    const mirrors = A.stars.map(() => [0, 1, 2].map(() => new Path2D())), glides = A.glides.map(() => [0, 1, 2].map(() => new Path2D()));
    const extras = (model.lines || []).map(() => [0, 1, 2].map(() => new Path2D()));          // the caller's own lines (a loop of the orbifold), tile by tile
    const marks = A.classes.map(() => new Path2D());
    const fadingMarks = [];
    const smoothstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    const stampMark = (path, order, x, y, r, ang) => {
      if (order === 2) {
        const ux = Math.cos(ang), uy = Math.sin(ang), a1 = 1.25 * r, w = 0.95 * r;
        path.moveTo(x + a1 * ux, y + a1 * uy);
        path.quadraticCurveTo(x - w * uy, y + w * ux, x - a1 * ux, y - a1 * uy);
        path.quadraticCurveTo(x + w * uy, y - w * ux, x + a1 * ux, y + a1 * uy);
      } else {
        const rr = r * (order === 3 ? 1.25 : 1.08), x0 = x + rr * Math.cos(ang), y0 = y + rr * Math.sin(ang);
        path.moveTo(x0, y0);
        for (let k = 1; k < order; k++) { const a = ang + (TAU * k) / order; path.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)); }
        path.lineTo(x0, y0);
      }
    };
    const starOf = new Array(n).fill(-1);
    A.stars.forEach((s, k) => s.edges.forEach((e) => { starOf[e] = k; }));
    const hScale = kind === 'H' ? Math.min(0.75, Math.max(0.45, 0.30 * Math.sqrt(area))) : 0.45;
    const markScale = kind === 'H' ? Math.min(0.75, Math.max(0.20, 0.30 * Math.sqrt(area))) : 0.45;
    const segBucket = (a, q) => {
      const aInf = isIdealPt(a), qInf = isIdealPt(q);
      let minZSeg;
      if (aInf || qInf) {
        const ft = footOnAny(G.origin, a, q);
        minZSeg = ft[2];
        if (!aInf && a[2] < minZSeg) minZSeg = a[2];
        if (!qInf && q[2] < minZSeg) minZSeg = q[2];
      } else {
        const midZ = (a[2] + q[2]) / Math.sqrt(Math.max(1e-12, 2 * (1 + a[2] * q[2] - a[0] * q[0] - a[1] * q[1])));
        minZSeg = Math.min(a[2], q[2], midZ);
      }
      const sPx = (hScale * R) / (1 + minZSeg);
      return sPx >= 20 ? 0 : sPx >= 7 ? 1 : 2;
    };
    // the corner classes that get a mark, and from which corner each is drawn
    const marked = model.bare ? [] : A.classes.filter((c) => c.n > 1 && Number.isFinite(c.n)).map((c) => {
      const ref = model.markRefs && model.markRefs[c.id];
      const v = ref ? ref.v : c.verts[0];
      let toward = null;
      if (!ref && c.kind === 'corner') { const en = c.ends[0]; toward = en.side === 'start' ? (en.e + 1) % n : en.e; }
      return { c, v, toward, dir: ref ? ref.dir : null };
    });
    let drawn = 0;
    const P = new Array(n);
    const vPsuEff = kind === 'H' ? (hCache ? psuMul(vPsu, hCache.shift) : vPsu) : null;
    const DX = kind === 'H' && n ? new Float64Array(n) : null;
    const DY = DX ? new Float64Array(n) : null;
    const SX = DX ? new Float64Array(n) : null;
    const SY = DX ? new Float64Array(n) : null;
    for (const t of list) {
      const M = kind === 'H' && t.g ? psuToSO21(psuMul(vPsuEff, t.g)) : mul(V, t.M);
      const c = apply(M, D.at);
      const ppu = kind === 'H' ? R / (1 + c[2]) : R, px = D.clear * ppu;
      for (let i = 0; i < n; i++) P[i] = apply(M, D.verts[i]);
      if (kind === 'S') { let vis = c[2] > 0; for (let i = 0; i < n && !vis; i++) if (P[i][2] > 0) vis = true; if (!vis) continue; }
      if (kind === 'E') { let inView = false; const m = reach * R + 4; if (X(c) > -m && X(c) < W + m && Y(c) > -m && Y(c) < H + m) inView = true; if (!inView) continue; }
      let b, effPx;
      if (kind === 'H') {
        const m6 = M[6], m7 = M[7], m8 = M[8];
        let minZ = c[2];
        for (let i = 0; i < n; i++) if (!(D.ideal && D.ideal[i]) && P[i][2] < minZ) minZ = P[i][2];
        for (let i = 0; i < hMidSamples.length; i++) {
          const s = hMidSamples[i], sz = m6 * s[0] + m7 * s[1] + m8 * s[2];
          if (sz < minZ) minZ = sz;
        }
        for (let si = 0; si < desAt.length; si++) {
          const da = desAt[si];
          const cz = Math.max(1, (m6 * da[0] + m7 * da[1] + m8 * da[2]) * desExpNeg[si]);
          if (cz < minZ) minZ = cz;
        }
        if (minZ > H_CULL_Z) continue;
        drawn++;
        effPx = (hScale * R) / (1 + minZ);
        b = effPx >= 20 ? 0 : effPx >= 7 ? 1 : 2;
        for (let i = 0; i < n; i++) {
          const pi = P[i];
          const isInf = (D.ideal && D.ideal[i]) || isIdealPt(pi);
          const invZ = isInf ? 1 / pi[2] : 1 / (1 + pi[2]);
          const dx = pi[0] * invZ, dy = pi[1] * invZ;
          DX[i] = dx; DY[i] = dy;
          SX[i] = cx + R * dx; SY[i] = cy - R * dy;
        }
        if (n) {
          if (needFill) {
            fill.moveTo(SX[0], SY[0]);
            for (let i = 0; i < n; i++) {
              const j = i + 1 === n ? 0 : i + 1;
              hypArcD(fill, DX[i], DY[i], SX[i], SY[i], DX[j], DY[j], SX[j], SY[j], false);
            }
          }
          if (showEdges && effPx >= 2.0) {
            const ep = edge[b];
            ep.moveTo(SX[0], SY[0]);
            for (let i = 0; i < n; i++) {
              const j = i + 1 === n ? 0 : i + 1;
              hypArcD(ep, DX[i], DY[i], SX[i], SY[i], DX[j], DY[j], SX[j], SY[j], false);
            }
          }
        } else {
          if (needFill) fill.arc(cx, cy, R, 0, TAU);
        }
        for (let i = 0; i < n; i++) {
          if (starOf[i] >= 0) {
            const j = i + 1 === n ? 0 : i + 1;
            const mb = segBucket(P[i], P[j]);
            hypArcD(mirrors[starOf[i]][mb], DX[i], DY[i], SX[i], SY[i], DX[j], DY[j], SX[j], SY[j], true);
          }
        }
        A.glides.forEach((g, k) => { if (g.seg) { const ga = apply(M, g.seg[0]), gb = apply(M, g.seg[1]); hypArc(glides[k][segBucket(ga, gb)], ga, gb, true); } });
        (model.lines || []).forEach((ln, k) => { if (!ln.once) { const la = apply(M, ln.a), lb = apply(M, ln.b); hypArc(extras[k][segBucket(la, lb)], la, lb, true); } });
      } else {
        drawn++;
        effPx = px;
        b = effPx >= 20 ? 0 : effPx >= 7 ? 1 : 2;
        const pts = [];
        for (let i = 0; i < n; i++) {
          const a = P[i], q = P[(i + 1) % n], st = stepsFor(a, q);
          pts.push(a);
          for (let s = 1; s < st; s++) pts.push(lerpEdge(a, q, s / st));
        }
        if (n) { closed(fill, pts, t.flip, false); if (showEdges) closed(edge[b], pts, t.flip, true); }
        else fill.arc(cx, cy, R, 0, TAU);              // no edges: the one tile is the whole sphere
        for (let i = 0; i < n; i++) if (starOf[i] >= 0) line(mirrors[starOf[i]][b], P[i], P[(i + 1) % n], stepsFor(P[i], P[(i + 1) % n]));
        A.glides.forEach((g, k) => { if (g.seg) { const a = apply(M, g.seg[0]), q = apply(M, g.seg[1]); line(glides[k][b], a, q, kind === 'E' ? 1 : stepsFor(a, q, 2)); } });
        (model.lines || []).forEach((ln, k) => { if (ln.once) return; const a = apply(M, ln.a), q = apply(M, ln.b); line(extras[k][b], a, q, kind === 'E' ? 1 : stepsFor(a, q, 2)); });
      }
      if (kind === 'H') {
        // an outline is drawn by its own size on the screen (its near-edge reach from its middle, at the disc's scale
        // there, so a large comma extending inward from the rim still renders smoothly): all points + splines from
        // 9 px (smooth >= 10 px), every third from 4 px, every fifth below, and not at all under 1.2 px.
        for (let si = 0; si < des.length; si++) {
          const sh = des[si], q = apply(M, desAt[si] || D.at);
          const rNear = (desRad[si] * R) / (1 + Math.max(1, q[2] * desExpNeg[si]));
          if (rNear >= 1.2) print(ink, sh, M, rNear >= 9 ? 0 : rNear >= 4 ? 1 : 2, rNear);
        }
      } else if (kind === 'E') {
        for (let si = 0; si < des.length; si++) { const rPx = desRad[si] * R; if (rPx >= 2.3) print(ink, des[si], M, rPx >= 9 ? 0 : rPx >= 4 ? 1 : 2, rPx); }
      } else if (px >= 1.2) {
        for (let si = 0; si < des.length; si++) { const sh = des[si]; if (px >= sh.min) print(ink, sh, M, b, desRad[si] * R); }
      }
      for (const mk of marked) {
        const picked = !!(pick && pick.t === 'd' && pick.cls === mk.c.id);
        const p = P[mk.v];
        const on = picked || !!(also && also.has(mk.c.id));
        let r;
        if (kind === 'H') {
          const rHyp = (picked ? 0.125 : on ? 0.115 : 0.080) * markScale;
          r = (rHyp * R) / (1 + p[2]);
          if (r < 0.40) continue;
        } else {
          if (px < (picked ? 3.0 : 4.5)) continue;
          if (kind === 'S' && p[2] < 0.05) continue;
          r = Math.min(picked ? 10 : on ? 9.5 : 6.5, (picked ? 0.36 : on ? 0.34 : 0.24) * px);
          if (r < 1.1) continue;
        }
        let ang;
        if (mk.dir) {
          const u = apply(M, mk.dir);
          ang = kind === 'H'
            ? Math.atan2(-(u[1] * (1 + p[2]) - p[1] * u[2]), u[0] * (1 + p[2]) - p[0] * u[2])
            : Math.atan2(-u[1], u[0]);
        } else {
          const tgt = mk.toward === null ? c : P[mk.toward];
          const q = (kind === 'H' && isIdealPt(tgt)) ? pointTowardIdeal(p, tgt, 0.06) : lerpEdge(p, tgt, 0.06);
          ang = Math.atan2(Y(q) - Y(p), X(q) - X(p));
        }
        const x = X(p), y = Y(p);
        if (picked && pickHalo && r >= (kind === 'H' ? 0.7 : 1.8)) {
          const hr = r * 1.85;
          pickHalo.moveTo(x + hr, y);
          pickHalo.arc(x, y, hr, 0, TAU);
        }
        if (kind === 'H' && r < 2.8) {
          fadingMarks.push({ mk, picked, on, r, x, y, ang });
        } else {
          stampMark(marks[mk.c.id], mk.c.n, x, y, r, ang);
        }
      }
    }
    stats = { tiles: list.length, drawn };

    if (needFill) { ctx.fillStyle = css(FRONT); ctx.fill(fill); }
    ctx.fillStyle = css(FRONT_INK); ctx.fill(ink);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (showEdges) [[0.9, 0.2], [0.7, 0.16], [0.5, 0.12]].forEach(([w, a], b) => { ctx.lineWidth = w; ctx.strokeStyle = css(DARK, a); ctx.stroke(edge[b]); });
    // mirrors and glide axes: red (none of them on a bare pattern)
    const widths = [2.1, 1.4, 0.8];
    if (!model.bare) A.stars.forEach((s, k) => {
      // chosen: bold. One of its corners chosen: left at full strength, since that corner is where these mirrors cross
      const on = pick && pick.t === '*' && pick.star === k, near = pick && pick.t === 'd' && pick.role === 'corner' && pick.star === k;
      if (on) {
        ctx.strokeStyle = css(RED, 0.25);
        mirrors[k].forEach((p, b) => { ctx.lineWidth = widths[b] * 3.6; ctx.stroke(p); });
      }
      ctx.strokeStyle = css(RED, on || near || !pick ? 1 : dim);
      mirrors[k].forEach((p, b) => { ctx.lineWidth = widths[b] * (on ? 1.85 : 1); ctx.stroke(p); });
    });
    if (!model.bare) A.glides.forEach((g, k) => {
      const on = pick && pick.t === 'x' && pick.k % A.glides.length === k;
      const a0 = on || !pick ? 1 : dim;
      if (on) {
        ctx.setLineDash([]);
        ctx.strokeStyle = css(RED, 0.24);
        glides[k].forEach((p, b) => { ctx.lineWidth = widths[b] * 3.6; ctx.stroke(p); });
      }
      glides[k].forEach((p, b) => { ctx.strokeStyle = css(RED, b === 2 ? a0 * 0.78 : a0); ctx.lineWidth = widths[b] * (on ? 1.85 : 1); ctx.setLineDash(b === 2 ? [] : [widths[b] * 3.2, widths[b] * 3]); ctx.stroke(p); });
      ctx.setLineDash([]);
    });
    // the caller's lines, in their own colour (never the mirrors' red or the gyration points' blue), thinner on small tiles
    (model.lines || []).forEach((ln, k) => {
      if (ln.once) return;
      const on = !!(pick && pick.t === 'o' && ln.role === 'o');
      const a0 = on ? 1 : (ln.alpha === undefined ? 1 : ln.alpha) * (pick ? 0.38 : 1);
      if (on) {
        ctx.setLineDash([]);
        extras[k].forEach((p, b) => { const f = [1, 0.7, 0.4][b]; ctx.strokeStyle = css(ln.color || BLUE, 0.26); ctx.lineWidth = (ln.width || 2) * 3.2 * f; ctx.stroke(p); });
      }
      extras[k].forEach((p, b) => { const f = [1, 0.7, 0.4][b]; ctx.strokeStyle = css(ln.color || DARK, b === 2 && ln.dash ? a0 * 0.78 : a0); ctx.lineWidth = (ln.width || 2) * (on ? 1.8 : 1) * f; ctx.setLineDash(b === 2 || !ln.dash ? [] : ln.dash.map((x) => x * f)); ctx.stroke(p); });
      ctx.setLineDash([]);
    });
    // the marked points: blue inside the surface (gyrations), red on a mirror. Drawn last, over the outlined tile,
    // whose coloured edges would otherwise cover the marks at its corners
    const drawMarks = () => {
      if (pickHalo && A.classes[pick.cls]) {
        const col = A.classes[pick.cls].kind === 'cone' ? BLUE : RED;
        ctx.fillStyle = css(col, 0.22);
        ctx.fill(pickHalo);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = css(col, 0.78);
        ctx.stroke(pickHalo);
      }
      for (const mk of marked) {
        const picked = !!(pick && pick.t === 'd' && pick.cls === mk.c.id);
        const on = picked || !!(also && also.has(mk.c.id)), col = mk.c.kind === 'cone' ? BLUE : RED;
        // model.dimMarks === false: every mark in its full colour, as on the Classification of Surfaces page with
        // nothing chosen; the marks brought out together are told by their size alone
        const full = on || !(pick || also) || (!pick && model.dimMarks === false);
        ctx.fillStyle = css(col, full ? 1 : dim);
        ctx.fill(marks[mk.c.id]);
        ctx.lineWidth = picked ? 2 : on ? 1.6 : 1; ctx.strokeStyle = `rgba(255,255,255,${full ? 0.95 : 0.5})`;
        ctx.stroke(marks[mk.c.id]);
      }
      for (const item of fadingMarks) {
        const { mk, picked, on, r, x, y, ang } = item;
        const col = mk.c.kind === 'cone' ? BLUE : RED;
        const full = on || !(pick || also) || (!pick && model.dimMarks === false);
        const fillVis = smoothstep(0.40, 2.8, r);
        const strokeVis = smoothstep(1.2, 3.0, r);
        if (fillVis <= 0.005) continue;
        const p = new Path2D();
        stampMark(p, mk.c.n, x, y, r, ang);
        ctx.fillStyle = css(col, (full ? 1 : dim) * fillVis);
        ctx.fill(p);
        if (strokeVis > 0.01) {
          const baseSw = picked ? 2 : on ? 1.6 : 1;
          ctx.lineWidth = Math.min(baseSw, Math.max(0.25, 0.24 * r));
          ctx.strokeStyle = `rgba(255,255,255,${(full ? 0.95 : 0.5) * strokeVis})`;
          ctx.stroke(p);
        }
      }
    };

    // ---- the tile the surface is folded from
    const found = [];
    let afterDots = [];
    home = null;
    {
      const M = kind === 'H' ? psuToSO21(psuMul(vPsu, bPsu)) : mul(V, base), Q = D.verts.map((v) => apply(M, v)), c = apply(M, D.at);
      const ppu = kind === 'H' ? R / (1 + c[2]) : R, px = D.clear * ppu;
      const visible = kind !== 'S' || c[2] > -0.2;
      if (n && visible && (px > 3 || model.outline === false)) {
        if (px > 3) home = [X(c), Y(c), px];          // its middle on the screen, and its room there in px
        if (model.outline !== false) {
          const flip = M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]) < 0;
          const out = new Path2D();
          if (kind === 'H') {
            out.moveTo(X(Q[0]), Y(Q[0]));
            for (let i = 0; i < n; i++) hypArc(out, Q[i], Q[(i + 1) % n], false);
          } else {
            const pts = [];
            for (let i = 0; i < n; i++) { const a = Q[i], q = Q[(i + 1) % n], st = stepsFor(a, q); pts.push(a); for (let s = 1; s < st; s++) pts.push(lerp(a, q, s / st)); }
            closed(out, pts, flip, true);
          }
          const glow = calm ? 0 : Math.max(0, 1 - (performance.now() - pulse) / 600);
          ctx.fillStyle = `rgba(255,255,255,${0.22 + 0.45 * glow})`; ctx.fill(out);
          if (glow > 0) schedule();
          ctx.lineWidth = 2.6; ctx.strokeStyle = css(DARK, 0.95); ctx.stroke(out);
          // mirrors of the tile on top of its outline, in red
          if (!model.bare) for (let i = 0; i < n; i++) if (starOf[i] >= 0) { const p = new Path2D(); line(p, Q[i], Q[(i + 1) % n], stepsFor(Q[i], Q[(i + 1) % n])); const on = pick && pick.t === '*' && pick.star === starOf[i]; ctx.strokeStyle = css(RED, on || !pick ? 1 : 0.6); ctx.lineWidth = on ? 4.4 : 3; ctx.stroke(p); }
          // glued edges: the two of a pair alike, in the pair's colour and with its number of arrowheads (pairs.js)
          const glued = [];
          for (let i = 0; i < n; i++) {
            const e = D.edges[i];
            if (e.mirror) continue;
            const a = Q[i], q = Q[(i + 1) % n], mid = lerp(a, q, 0.5), m2 = lerp(a, q, 0.56), st = stepsFor(a, q);
            const path = new Path2D(), poly = [];
            line(path, a, q, st);
            for (let j = 0; j <= st; j++) { const p = j === 0 ? a : j === st ? q : lerp(a, q, j / st); if (kind !== 'S' || p[2] >= 0) poly.push([X(p), Y(p)]); }
            if (poly.length < 2) continue;                                      // the whole edge is behind the ball
            const style = pairStyle(A.letter[i].charCodeAt(0) - 97), g = { key: A.letter[i], path, color: style.color, on: hot === A.letter[i], heads: [] };
            const lenPx = Math.hypot(X(a) - X(q), Y(a) - Y(q)), x = X(mid), y = Y(mid), facing = kind !== 'S' || mid[2] >= 0.02;
            if (facing && lenPx >= 16) {
              let dx = X(m2) - x, dy = Y(m2) - y;
              const l = Math.hypot(dx, dy) || 1;
              dx /= l; dy /= l;
              const along = e.to > i || e.rev ? 1 : -1;        // a ... a^-1: the second arrow runs against the outline
              const tx = dx * along, ty = dy * along, s = Math.min(8, lenPx / (2.6 + 1.4 * style.heads));
              if (s >= 2.4) for (let h = 0; h < style.heads; h++) { const off = (h - (style.heads - 1) / 2) * s * 1.3; g.heads.push([x + tx * off, y + ty * off, tx, ty, s]); }
            }
            glued.push(g);
            found.push({ letter: g.key, x: facing ? x : poly[0][0], y: facing ? y : poly[0][1], poly, color: style.color, heads: g.heads.length });
          }
          const chevron = (h) => { const [x, y, tx, ty, s] = h; ctx.beginPath(); ctx.moveTo(x - tx * s - ty * s * 0.75, y - ty * s + tx * s * 0.75); ctx.lineTo(x + tx * s * 0.7, y + ty * s * 0.7); ctx.lineTo(x - tx * s + ty * s * 0.75, y - ty * s - tx * s * 0.75); ctx.stroke(); };
          // white under every coloured stroke, so that a colour reads the same on a teal tile, a sand one and the print
          ctx.strokeStyle = 'rgba(255,255,255,0.92)';
          for (const g of glued) { ctx.lineWidth = g.on ? 10 : 6.6; ctx.stroke(g.path); }
          ctx.lineWidth = 5.4;
          for (const g of glued) g.heads.forEach(chevron);
          for (const g of glued) { ctx.strokeStyle = css(g.color, 1); ctx.lineWidth = g.on ? 5.8 : 3.4; ctx.stroke(g.path); ctx.lineWidth = 2.6; g.heads.forEach(chevron); }
        }
        afterDots = drawTileAnnotations(M, Q, c);
      }
    }
    drawMarks();
    ctx.restore();
    hots = found;
    placeTip();

    // the edge of the world: the ball's limb, the disc's rim
    if (kind !== 'E') {
      if (kind === 'S') {
        const g = ctx.createRadialGradient(cx - 0.3 * R, cy - 0.35 * R, 0.1 * R, cx, cy, R);
        g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.55, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(10,20,30,0.3)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
      }
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.lineWidth = 1.2; ctx.strokeStyle = css(DARK, 0.55); ctx.stroke();
    }
    drawAfterDots(afterDots);
    if (blur2d) {
      ctx = baseCtx;
      let lattice = null;
      if (kind === 'E' && cachedLatticeBase) {
        const rot = (e) => (e ? [R * (V[0] * e[0] + V[1] * e[1]), R * (V[3] * e[0] + V[4] * e[1])] : null);
        lattice = buildPlaneLattice(rot(cachedLatticeBase.e1), rot(cachedLatticeBase.e2));
      }
      const ok = gl.blurCanvas2D({
        sourceCanvas: blurSrcCanvas,
        W, H, dpr, cx, cy, R, kind,
        motion: lattice ? { ...activeMotion, lattice } : activeMotion,
      });
      if (ok) {
        if (canvas.style && canvas.style.opacity !== '0') canvas.style.opacity = '0';
        lastFrameBlurred = true;
      } else {
        ensureOverlayCanvasSize();
        if (canvas.style && canvas.style.opacity !== '') canvas.style.opacity = '';
        baseCtx.setTransform(1, 0, 0, 1, 0, 0);
        baseCtx.clearRect(0, 0, canvas.width, canvas.height);
        baseCtx.drawImage(blurSrcCanvas, 0, 0, canvas.width, canvas.height);
        if (gl && !usingGL) gl.setVisible(false);
        overlayDirty = true;
        lastFrameBlurred = false;
      }
    } else {
      lastFrameBlurred = false;
    }
    // Keep 60+ fps smooth with EMA hysteresis and zero frame-to-frame budget oscillation
    if (quick && kind === 'H') {
      const ms = performance.now() - t0;
      emaMs = 0.75 * emaMs + 0.25 * ms;
      if (emaMs > 18) budget = Math.max(1600, Math.round(budget * 0.88));
      else if (emaMs < 11 && budget < H_FULL_MAX) budget = Math.min(H_FULL_MAX, Math.round(budget * 1.15));
    }
    recordTrace(t0, frameTs);
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame((ts) => { drawSource = drag ? 'drag' : 'raf'; draw(ts); }); };

  // ---- the note on a glued edge of the outlined tile
  /** The glued edge that passes within r px of a point of the canvas, or null. */
  function spotAt(x, y, r) {
    let best = null, bd = r;
    for (const h of hots) for (let i = 0; i + 1 < h.poly.length; i++) {
      const p = h.poly[i], q = h.poly[i + 1], vx = q[0] - p[0], vy = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * vx + (y - p[1]) * vy) / (vx * vx + vy * vy || 1)));
      const d = Math.hypot(x - p[0] - t * vx, y - p[1] - t * vy);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }
  function placeTip() {
    if (!tipEl) return;
    const all = hot === null ? [] : hots.filter((h) => h.letter === hot);
    if (!all.length) { if (!tipEl.hidden) tipEl.hidden = true; if (hot !== null && !hots.some((h) => h.letter === hot)) hot = null; return; }
    const h = all.reduce((a, b) => (b.y < a.y ? b : a));                // the upper of its edges: the note sits above it
    tipEl.textContent = all.length > 1 ? 'These two edges are glued to each other, arrow onto arrow, when the pattern folds up.' : 'This edge is glued to the other one of its colour, arrow onto arrow, when the pattern folds up.';
    tipEl.hidden = false;
    const half = Math.min(118, W / 2 - 6), below = h.y < 96;
    tipEl.style.left = canvas.offsetLeft + Math.max(half + 6, Math.min(W - half - 6, h.x)) + 'px';
    tipEl.style.top = canvas.offsetTop + h.y + 'px';
    tipEl.toggleAttribute('data-below', below);
  }
  function setHot(letter) {
    if (letter === hot) return;
    hot = letter;
    schedule();
  }

  // ---- sliding the pattern about
  let drag = null, lastTap = 0, still = 0;
  const local = (e, rect) => {
    const r = rect || (layoutReadCount++, canvas.getBoundingClientRect());
    return [e.clientX - r.left, e.clientY - r.top];
  };
  // A slide coasts on a little once the hand lets go, and slows to a stop (his ask, Sat 21 Nov 2026 10:47: "add slight
  // inertia for when I slide things"). Shepherd, the page's own agent, added it to the live page at 10:49 by editing the
  // built file; this is that glide in the source, with its numbers: the speed is the hand's over its last 90 ms, none
  // below 0.12 px per ms or once the hand rested 70 ms before letting go, at most 2.5 px per ms, and it falls to a third
  // in about a fifth of a second. Each frame moves the point under the place the hand let go, as one more step of the
  // drag would. A new touch, a wheel, a key, a reset or a pattern from another screen stops it; reduced motion has none.
  const WHEEL_TAU = 30;
  const WHEEL_STOP_EPS = 4e-5;
  const PAGE_SCROLL_HOLD_MS = 450;
  let coast = 0, wheelRaf = 0, dragRaf = 0, wPrev = 0, estFrameMs = 10, estFrameN = 0;
  let wRemX = 0, wRemY = 0, wLeadX = 0, wLeadY = 0, panDist = 0;
  let dragAccH = psuI(), dragAccE = eI(), dragAccS = I3.slice(), dragDirty = false;
  const resetDragAcc = () => { dragAccH = psuI(); dragAccE = eI(); dragAccS = I3.slice(); dragDirty = false; };
  const recordFrameDt = (rawDt) => {
    if (rawDt >= 3 && rawDt <= 35) {
      const k = estFrameN < 6 ? 0.5 : 0.15;
      estFrameMs = estFrameN === 0 ? rawDt : estFrameMs * (1 - k) + rawDt * k;
      estFrameN++;
    }
  };
  let autoTrack = null;
  let pageScrollLatched = false, pageScrollUntil = 0;
  let lastPtrX = NaN, lastPtrY = NaN, scrollPtrX = NaN, scrollPtrY = NaN;
  const markPageScroll = () => {
    if (drag) drag.rect = null;
    pageScrollLatched = true;
    pageScrollUntil = performance.now() + PAGE_SCROLL_HOLD_MS;
    scrollPtrX = lastPtrX;
    scrollPtrY = lastPtrY;
  };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('scroll', markPageScroll, { passive: true });
    window.addEventListener('resize', () => { sizeDirty = true; }, { passive: true });
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('fullscreenchange', () => { sizeDirty = true; });
    document.addEventListener('webkitfullscreenchange', () => { sizeDirty = true; });
    document.addEventListener('wheel', (e) => {
      if (e.target !== canvas && !(canvas.contains && canvas.contains(e.target))) markPageScroll();
    }, { capture: true, passive: true });
    document.addEventListener('pointermove', (e) => {
      const movedFromScroll = !Number.isFinite(scrollPtrX) || Math.hypot(e.clientX - scrollPtrX, e.clientY - scrollPtrY) > 6;
      lastPtrX = e.clientX; lastPtrY = e.clientY;
      if (pageScrollLatched && movedFromScroll && performance.now() > pageScrollUntil
          && (e.target === canvas || (canvas.contains && canvas.contains(e.target)))) {
        pageScrollLatched = false;
      }
    }, { capture: true, passive: true });
  }
  let glInteractive = false, glRefine = 0;
  const FADE = 200, MIN_SPEED = 0.12, MAX_SPEED = 2.5;      // ms; px per ms
  const psuStepDist = (g) => 2 * Math.asinh(Math.hypot(g[2], g[3]));
  const markGlInteractive = (ms = 140) => {
    glInteractive = true;
    clearTimeout(glRefine);
    glRefine = setTimeout(() => {
      glRefine = 0;
      if (!drag && !coast && !wheelRaf && glInteractive) {
        glInteractive = false;
        glScaleOverride = 0;
        activeMotion = null;
        if (model) schedule();
      }
    }, ms);
  };
  const CUSP_DEPTH_MAX = 2.6;
  const hypCuspDepth = (vTest) => {
    const focus = psuApplyDisc(psuInv(vTest), [0, 0]);
    const { g } = locateTilePSU(model.D, model.A, focus);
    const qD = clampDisc(psuApplyDisc(psuInv(g), focus));
    return maxCuspDepthDisc(model.A.ideals, qD);
  };
  const allowHypView = (vNext, vCur = vPsu) => {
    if (!model || !model.A || !model.A.ideals || !model.A.ideals.length) return true;
    const dNext = hypCuspDepth(vNext);
    if (dNext <= CUSP_DEPTH_MAX) return true;
    return dNext < hypCuspDepth(vCur) - 1e-6;
  };
  const applyWheelStep = (vx, vy) => {
    const d = Math.hypot(vx, vy);
    if (!(d > 1e-12)) return null;
    let stepObj = null;
    if (G.kind === 'H') {
      const stepPsu = psuBoostVec(vx, vy);
      const nextPsu = psuMul(stepPsu, vPsu);
      if (!allowHypView(nextPsu, vPsu)) { wRemX *= 0.2; wRemY *= 0.2; wLeadX *= 0.2; wLeadY *= 0.2; return null; }
      panDist += d;
      lastStepRotDeg = 2 * Math.atan2(Math.abs(stepPsu[1]), Math.abs(stepPsu[0])) * (180 / Math.PI);
      vPsu = nextPsu;
      V = psuToSO21(vPsu); vRev = !!vPsu[4];
      stepObj = stepPsu;
    } else if (G.kind === 'E') {
      panDist += d;
      lastStepRotDeg = 0;
      V = G.fix(mul(G.translate(G.origin, [vx, vy, 1]), V), vHand());
      stepObj = [1, 0, vx, vy];
    } else {
      panDist += d;
      lastStepRotDeg = 0;
      const T = G.translate(G.origin, G.polar(d, Math.atan2(vy, vx)));
      V = G.fix(mul(T, V), vHand());
      stepObj = T;
    }
    recentre(null);
    if (usingGL) settle();
    return stepObj;
  };
  const stopMotion = (commit = false) => {
    autoTrack = null;
    if (coast) { cancelAnimationFrame(coast); coast = 0; }
    if (wheelRaf) { cancelAnimationFrame(wheelRaf); wheelRaf = 0; }
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
    if (commit && model && G) {
      applyWheelStep(wRemX + wLeadX, wRemY + wLeadY);
    }
    wRemX = 0; wRemY = 0; wLeadX = 0; wLeadY = 0; wPrev = 0;
    resetDragAcc();
    activeMotion = null;
    pacer.resetCadence();
    clearTimeout(glRefine); glRefine = 0;
    glInteractive = false;
    glScaleOverride = 0;
  };
  function stepWheel(now) {
    wheelRaf = 0;
    if (!model || !G) return;
    const p = pacer.step(now, { policy: 'catch' });
    if (!p.draw) {
      wheelRaf = requestAnimationFrame(stepWheel);
      return;
    }
    if (wPrev) recordFrameDt(now - wPrev);
    wPrev = now;
    const dt = Math.min(40, Math.max(2, p.stepSec * 1000));
    const a = 1 - Math.exp(-dt / WHEEL_TAU);
    const midX = wRemX * a, midY = wRemY * a;
    wRemX -= midX; wRemY -= midY;
    wLeadX += midX; wLeadY += midY;
    const stepX = wLeadX * a, stepY = wLeadY * a;
    wLeadX -= stepX; wLeadY -= stepY;
    const stepObj = applyWheelStep(stepX, stepY);
    if (Math.hypot(wRemX, wRemY) >= WHEEL_STOP_EPS || Math.hypot(wLeadX, wLeadY) >= WHEEL_STOP_EPS) {
      glInteractive = usingGL;
      quick = !usingGL;
      activeMotion = makeMotionPayload(G.kind, stepObj, p);
      clearTimeout(glRefine); glRefine = 0;
      clearTimeout(still); still = 0;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      drawSource = 'wheel';
      draw(now);
      wheelRaf = requestAnimationFrame(stepWheel);
    } else {
      applyWheelStep(wRemX + wLeadX, wRemY + wLeadY);
      wRemX = 0; wRemY = 0; wLeadX = 0; wLeadY = 0; wPrev = 0;
      quick = false;
      activeMotion = null;
      pacer.resetCadence();
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      drawSource = 'wheel';
      if (usingGL) {
        glInteractive = true;
        draw(now);
        markGlInteractive(160);
      } else {
        settle();
        glInteractive = false;
        draw(now);
      }
    }
  }
  function release(was, t) {
    const pts = was.trail;
    if (calm || !pts || pts.length < 2 || typeof requestAnimationFrame !== 'function') return false;
    const last = pts[pts.length - 1];
    if (t - last.t > 70) return false;                         // the hand stopped before it let go
    let first = last;
    for (let i = pts.length - 2; i >= 0 && last.t - pts[i].t <= 90; i--) first = pts[i];
    const dt = last.t - first.t;
    if (dt < 8) return false;
    let vx = (last.x - first.x) / dt, vy = (last.y - first.y) / dt;
    const s = Math.hypot(vx, vy);
    if (s < MIN_SPEED) return false;
    if (s > MAX_SPEED) { vx *= MAX_SPEED / s; vy *= MAX_SPEED / s; }
    const x = last.x, y = last.y;
    let prev = 0;
    const step = (now) => {
      coast = 0;
      if (!model) return;
      autoTrack = null;
      // Autonomous coast (Rule 4): never jumps after a late turn; step 1 nominal 60 Hz frame.
      const p = pacer.step(now, { policy: 'step' });
      if (!p.draw) {
        coast = requestAnimationFrame(step);
        return;
      }
      if (prev) recordFrameDt(now - prev);
      prev = now;
      const dt2 = p.stepSec * 1000;
      const k = Math.exp(-dt2 / FADE);
      const dx = vx * FADE * (1 - k), dy = vy * FADE * (1 - k);
      vx *= k; vy *= k;
      let stepObj = null;
      if (dx || dy) {
        const T = G.translate(unproject(x, y), unproject(x + dx, y + dy));
        if (G.kind === 'H') {
          const stepPsu = so21ToPSU(T, false);
          const nextPsu = psuMul(stepPsu, vPsu);
          if (!allowHypView(nextPsu, vPsu)) { vx = 0; vy = 0; }
          else {
            lastStepRotDeg = 2 * Math.atan2(Math.abs(stepPsu[1]), Math.abs(stepPsu[0])) * (180 / Math.PI);
            vPsu = nextPsu;
            V = psuToSO21(vPsu); vRev = !!vPsu[4];
            stepObj = stepPsu;
          }
        } else if (G.kind === 'E') {
          lastStepRotDeg = 0;
          V = G.fix(mul(T, V), vHand());
          stepObj = [1, 0, T[2], T[5]];
        } else {
          lastStepRotDeg = 0;
          V = G.fix(mul(T, V), vHand());
          stepObj = T;
        }
        recentre(null);
      }
      if (Math.hypot(vx, vy) > 0.02) {
        quick = !usingGL;
        glInteractive = usingGL;
        activeMotion = makeMotionPayload(G.kind, stepObj, p);
        clearTimeout(glRefine); glRefine = 0;
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        drawSource = 'coast';
        draw(now);
        coast = requestAnimationFrame(step);
        return;
      }
      const moved = settle();                                                 // the outlined tile went out of sight: it comes back
      clearTimeout(still); clearTimeout(glRefine); glRefine = 0;
      quick = false;
      activeMotion = null;
      pacer.resetCadence();
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      drawSource = 'coast';
      if (usingGL) {
        glInteractive = true;
        draw(now);
        markGlInteractive(160);
        return;
      }
      glInteractive = false;
      if (moved || lastFrameBlurred || model.outline !== false || (!usingGL && G.kind === 'H' && (!hCache || (hCache.max < H_FULL_MAX && hCache.list.length >= hCache.max)))) draw(now);
    };
    coast = requestAnimationFrame(step);
    return true;
  }
  function stepDrag(ts) {
    dragRaf = 0;
    if (!drag || !model || !G) return;
    const p = pacer.step(ts, { policy: 'catch' });
    if (!p.draw) {
      dragRaf = requestAnimationFrame(stepDrag);
      return;
    }
    if (dragDirty) {
      const acc = G.kind === 'H' ? dragAccH : G.kind === 'E' ? dragAccE : dragAccS;
      resetDragAcc();
      activeMotion = makeMotionPayload(G.kind, acc, p);
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      drawSource = 'drag';
      draw(ts);
      if (lastFrameBlurred) dragRaf = requestAnimationFrame(stepDrag);
    } else if (lastFrameBlurred) {
      activeMotion = null;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      drawSource = 'drag';
      draw(ts);
    }
  }
  const scheduleDrag = () => { if (!dragRaf) dragRaf = requestAnimationFrame(stepDrag); };
  canvas.addEventListener('pointerdown', (e) => {
    pageScrollLatched = false; pageScrollUntil = 0;
    stopMotion(true);
    if (!model || (e.pointerType === 'mouse' && e.button !== 0)) return;
    layoutReadCount++;
    const rect = canvas.getBoundingClientRect();
    const [x, y] = local(e, rect);
    const p0 = unproject(x, y);
    resetDragAcc();
    drag = { id: e.pointerId, rect, p0, prevP: p0, V0: V.slice(), v0Psu: G.kind === 'H' ? vPsu.slice() : null, x, y, moved: false, trail: [{ x, y, t: performance.now() }] };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* a synthetic pointer: no capture, the drag still works */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) {
      // a mouse resting on a glued edge of the outlined tile: say what it is
      if (model && e.pointerType === 'mouse' && hots.length) { const [hx, hy] = local(e), h = spotAt(hx, hy, 9); setHot(h ? h.letter : null); }
      return;
    }
    if (drag.id !== e.pointerId) return;
    if (sizeDirty || !drag.rect) { layoutReadCount++; drag.rect = canvas.getBoundingClientRect(); }
    const [x, y] = local(e, drag.rect);
    const t = performance.now();
    drag.trail.push({ x, y, t });
    while (drag.trail.length > 2 && t - drag.trail[0].t > 120) drag.trail.shift();
    if (Math.hypot(x - drag.x, y - drag.y) > 3) drag.moved = true;
    if (!drag.moved) return;
    setHot(null);
    const p = unproject(x, y);
    const T = G.translate(drag.p0, p);
    if (G.kind === 'H') {
      const nextPsu = psuMul(so21ToPSU(T, false), drag.v0Psu);
      if (allowHypView(nextPsu, vPsu)) {
        const deltaPsu = psuMul(nextPsu, psuInv(vPsu));
        dragAccH = psuMul(deltaPsu, dragAccH);
        dragDirty = true;
        vPsu = nextPsu;
        V = psuToSO21(vPsu); vRev = !!vPsu[4];
        drag.v0Psu = recentre(drag.v0Psu);
        // a very long stroke: start afresh from here, so that no huge slide has to be undone by a huge view
        if (G.dist(drag.p0, p) > 2.6) { drag.p0 = p; drag.v0Psu = vPsu.slice(); drag.V0 = V.slice(); }
      } else {
        drag.p0 = p; drag.v0Psu = vPsu.slice(); drag.V0 = V.slice();
      }
    } else if (G.kind === 'E') {
      dragAccE = eMul([1, 0, p[0] - drag.prevP[0], p[1] - drag.prevP[1]], dragAccE);
      dragDirty = true;
      V = G.fix(mul(T, drag.V0), vHand());
      drag.V0 = recentre(drag.V0);
    } else {
      dragAccS = mul(G.translate(drag.prevP, p), dragAccS);
      dragDirty = true;
      V = G.fix(mul(T, drag.V0), vHand());
      drag.V0 = recentre(drag.V0);
    }
    drag.prevP = p;
    quick = !usingGL; clearTimeout(still);
    if (usingGL) markGlInteractive(140);
    scheduleDrag();
  });
  const up = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const was = drag;
    drag = null;
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; }
    resetDragAcc();
    if (!was.moved) {
      // a tap on a glued edge: its note, and off again on the next tap
      const h = spotAt(was.x, was.y, 20);
      if (e.pointerType !== 'mouse') setHot(h && h.letter !== hot ? h.letter : null);
      const now = performance.now();
      if (now - lastTap < 320) { api.resetView(); lastTap = 0; } else lastTap = now;
      return;
    }
    if (e.type === 'pointerup' && release(was, performance.now())) return;     // it coasts, and settles when it stops
    activeMotion = null;
    pacer.resetCadence();
    const moved = settle();
    if (usingGL) {
      clearTimeout(glRefine); glRefine = 0;
      const wasScaled = glInteractive;
      glInteractive = false; quick = false;
      if (moved || wasScaled || lastFrameBlurred) schedule();
      return;
    }
    if (moved || lastFrameBlurred) schedule();                                 // the outlined tile was dragged out of sight or needs sharp rest frame
    still = setTimeout(() => {
      const wasTruncated = G.kind === 'H' && (!hCache || (hCache.max < H_FULL_MAX && hCache.list.length >= hCache.max));
      quick = false;
      if (moved || model.outline !== false || wasTruncated) schedule();
    }, 140);      // the far rim is filled in once the hand is still
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  // A trackpad's two-finger swipe slides the pattern as well (Shepherd's change on the live page, Sat 21 Nov 2026
  // 20:15, for his note that on the MacBook's trackpad a finger drag only zoomed): a wheel without ctrl moves the point
  // under the pointer by the scroll, the way the fingers go with natural scrolling; a mouse wheel slides it too. A
  // pinch does nothing here.
  canvas.addEventListener('wheel', (e) => {
    if (!model || e.ctrlKey) return;
    if (pageScrollLatched) {
      const tNow = performance.now();
      if (tNow <= pageScrollUntil) { pageScrollUntil = tNow + PAGE_SCROLL_HOLD_MS; return; }
      pageScrollLatched = false;
    }
    if (opts.canWheel && !opts.canWheel(e)) { markPageScroll(); return; }
    e.preventDefault();
    autoTrack = null;
    if (coast) { cancelAnimationFrame(coast); coast = 0; }
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 30; dy *= 30; } else if (e.deltaMode === 2) { dx *= 300; dy *= 300; }
    dx = Math.max(-2000, Math.min(2000, dx)); dy = Math.max(-2000, Math.min(2000, dy));
    if (!dx && !dy) return;
    setHot(null);
    if (!calm && typeof requestAnimationFrame === 'function') {
      const R = Math.max(1, lay().R);
      const scale = G.kind === 'H' ? 2 : 1;
      const cap = G.kind === 'S' ? Math.PI : 12;
      let vx = (-scale * dx) / R, vy = (scale * dy) / R;
      const vd = Math.hypot(vx, vy);
      if (vd > cap) { vx *= cap / vd; vy *= cap / vd; }
      wRemX += vx; wRemY += vy;
      clearTimeout(glRefine); glRefine = 0;
      clearTimeout(still); still = 0;
      glInteractive = usingGL;
      if (!wheelRaf) {
        wPrev = 0;
        wheelRaf = requestAnimationFrame(stepWheel);
      }
      return;
    }
    const T = wheelPanTransform(G, lay().R, dx, dy);
    if (G.kind === 'H') {
      const nextPsu = psuMul(so21ToPSU(T, false), vPsu);
      if (!allowHypView(nextPsu, vPsu)) return;
      vPsu = nextPsu;
      V = psuToSO21(vPsu); vRev = !!vPsu[4];
    } else {
      V = G.fix(mul(T, V), vHand());
    }
    recentre(null);
    quick = !usingGL; clearTimeout(still);
    if (usingGL) {
      settle();
    } else {
      still = setTimeout(() => {
        const moved = settle();
        const wasTruncated = G.kind === 'H' && (!hCache || (hCache.max < H_FULL_MAX && hCache.list.length >= hCache.max));
        quick = false;
        if (moved || model.outline !== false || wasTruncated) schedule();
      }, 180);     // the outline comes back once it rests
    }
    schedule();
  }, { passive: false });
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !drag) setHot(null); });
  canvas.addEventListener('keydown', (e) => {
    if (!model) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (e.key === '0' || e.key === 'Home') { api.resetView(); e.preventDefault(); return; }
    if (!d) return;
    e.preventDefault();
    stopMotion(true);
    const step = G.kind === 'E' ? 0.5 * Math.sqrt(area) : G.kind === 'S' ? 0.2 : 0.35;
    const T = G.translate(G.origin, G.polar(step, Math.atan2(d[1], d[0])));
    if (G.kind === 'H') {
      const nextPsu = psuMul(so21ToPSU(T, false), vPsu);
      if (!allowHypView(nextPsu, vPsu)) return;
      vPsu = nextPsu;
      V = psuToSO21(vPsu); vRev = !!vPsu[4];
    } else {
      V = G.fix(mul(T, V), vHand());
    }
    recentre(null);
    settle();
    schedule();
  });
  if (hasResizeObserver) new ResizeObserver(() => { sizeDirty = true; if (model) schedule(); }).observe(canvas);

  const api = {
    /**
     * A new pattern. o.keepView: it is the last one a little changed (a knob moved its tile), so the view, the
     * outline's place and the chosen character stay. o.moving: more such changes follow at once, so draw as during a
     * drag (on the hyperbolic plane: the nearest tiles only) and fill in when they stop. o.carry (with keepView, on
     * the hyperbolic plane): a motion, as a spinor, by which the new pattern's frame differs from the last one's;
     * the view goes with it, so that what the page holds still (a picked pair) stays where it is on the screen.
     */
    set(m, o = {}) {
      stopMotion(!!o.keepView);
      hot = null; hots = []; home = null; if (tipEl) tipEl.hidden = true;
      if (!m) { usingGL = false; if (gl) gl.setVisible(false); ensureOverlayCanvasSize(); overlayDirty = false; glScaleOverride = 0; model = null; G = null; sel = null; cachedMarks = null; cachedMarksSet = null; cachedHasHandleLines = false; cachedHasOnce = false; cachedHasDots = false; hCache = null; hMidSamples = []; des = []; desAt = []; desRad = []; desExpNeg = []; desSamples = []; stats = { tiles: 0, drawn: 0 }; size(true); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); return; }      // a signature no pattern has
      const keep = !!(o.keepView && model && G && G.kind === m.D.G.kind);
      model = m; G = m.D.G;
      cachedMarks = m.marks || null;
      cachedMarksSet = m.marks ? new Set(m.marks) : null;
      const mLines = m.lines || [];
      cachedHasHandleLines = mLines.some((ln) => ln.role === 'o');
      cachedHasOnce = mLines.some((ln) => ln.once);
      cachedHasDots = !!(m.dots && m.dots.length); if (o.sel !== undefined) sel = o.sel; else if (!keep) sel = null; quick = false;
      cache = new Map();
      hCache = null;
      hMidSamples = [];
      if (G.kind === 'H' && m.D.n) {
        const Dn = m.D.n, Dv = m.D.verts;
        for (let i = 0; i < Dn; i++) {
          const a = Dv[i], b = Dv[(i + 1) % Dn];
          const aInf = (m.D.ideal && m.D.ideal[i]) || isIdealPt(a);
          const bInf = (m.D.ideal && m.D.ideal[(i + 1) % Dn]) || isIdealPt(b);
          if (!aInf && !bInf) {
            const len = G.dist(a, b);
            if (len > 2.0) {
              const k = Math.ceil(len / 2.0);
              for (let s = 1; s < k; s++) hMidSamples.push(hypLerp(G, a, b, s / k));
            }
          } else if (!aInf && bInf) {
            for (const d of [1.5, 3.0, 4.5]) hMidSamples.push(pointTowardIdeal(a, b, d));
          } else if (aInf && !bInf) {
            for (const d of [1.5, 3.0, 4.5]) hMidSamples.push(pointTowardIdeal(b, a, d));
          } else {
            const f = footOnAny(m.D.at, a, b);
            hMidSamples.push(f);
            for (const d of [1.5, 3.0, 4.5]) {
              hMidSamples.push(pointTowardIdeal(f, a, d));
              hMidSamples.push(pointTowardIdeal(f, b, d));
            }
          }
        }
      }
      const finVerts = m.D.n ? m.D.verts.filter((v, i) => G.kind !== 'H' || (!(m.D.ideal && m.D.ideal[i]) && !isIdealPt(v))) : [];
      reach = m.reach > 0 ? m.reach : finVerts.length ? Math.max(...finVerts.map((v) => G.dist(v, m.D.at))) : (m.D.n ? 3.5 : 0);
      area = m.area > 0 ? m.area : m.D.hasIdeal ? domainAreaH(m.D, m.A) : (m.D.n ? Math.abs(G.area(m.D.verts)) || 1 : 1);
      des = (m.design || (m.D.hasIdeal ? designIdeal : design))(m.D);
      desAt = des.map((sh) => {
        if (!sh.pts || !sh.pts.length) return m.D.at;
        const s = [0, 0, 0];
        for (const p of sh.pts) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
        return G.norm(s);
      });
      // each outline's own reach from its middle: how large it comes out on the screen decides how finely it is drawn
      desRad = des.map((sh, i) => (sh.pts && sh.pts.length ? Math.max(...sh.pts.map((p) => G.dist(desAt[i], p))) : 0));
      desExpNeg = desRad.map((r) => Math.exp(-r));
      desSamples = [];
      if (G.kind === 'H') {
        for (let si = 0; si < des.length; si++) {
          const pts = des[si].pts;
          if (!pts || !pts.length) continue;
          desSamples.push(desAt[si]);
          for (let k = 0; k < 6; k++) desSamples.push(pts[Math.floor((k * pts.length) / 6)]);
        }
      }
      size(!keep || W === 0);
      cachedLatticeBase = G.kind === 'E' ? computeEuclideanLatticeBase(m) : null;
      const wantGL = !!(gl && gl.isReady() && G.kind === 'H' && m.D.n > 0 && m.D.n <= 32 && m.outline === false);
      usingGL = wantGL ? gl.setModel(m, { des, desAt, desRad, area, smoothClosedPath, locateTile: locateTilePSU }) : false;
      if (gl) {
        gl.setVisible(usingGL);
        if (!usingGL && W > 0 && H > 0) {
          if (gl.prepare2DBox) gl.prepare2DBox(W, H, dpr);
          const { bw, bh } = ensureBlur2DSource();
          if (gl.prepare2DTargets) gl.prepare2DTargets(bw, bh);
        }
      }
      if (!keep) { emaMs = 8; budget = H_FULL_MAX; firstView(); }
      else {
        if (G.kind === 'H') {
          const carry = o.carry && o.carry.length >= 4 && o.carry.every(Number.isFinite) && !isIdentityPsu(o.carry) ? o.carry : null;
          if (!isIdentityPsu(bPsu) || carry) {
            const step = carry ? psuMul(bPsu, carry) : bPsu, vWorld = psuNorm(psuMul(vPsu, step));
            if (Number.isFinite(vWorld[0]) && Number.isFinite(vWorld[1]) && Math.hypot(vWorld[0], vWorld[1]) < 150) {
              if (drag && drag.v0Psu) drag.v0Psu = psuMul(drag.v0Psu, step);
              vPsu = vWorld; V = psuToSO21(vPsu); vRev = !!vPsu[4];
            }
            bPsu = psuI(); base = I3.slice(); bRev = false;
          }
          if (drag && drag.v0Psu) drag.v0Psu = recentre(drag.v0Psu);
          else recentre(null);
        } else if (G.kind === 'E') {
          if (Math.hypot(base[2], base[5]) > 1e-12 || Math.abs(base[0] - 1) > 1e-12 || Math.abs(base[1]) > 1e-12 || bRev) {
            if (drag && drag.V0) drag.V0 = G.fix(mul(drag.V0, base), vHand() * bHand());
            V = G.fix(mul(V, base), vHand() * bHand());
            vRev = vRev !== bRev;
            base = I3.slice(); bRev = false;
          }
          if (drag && drag.V0) drag.V0 = recentre(drag.V0);
          else recentre(null);
        }
        if (o.moving) {
          if (usingGL) {
            glScaleOverride = o.scaleOverride || 0;
            markGlInteractive(140);
          } else {
            quick = true; clearTimeout(still); still = setTimeout(() => { quick = false; schedule(); }, 180);
          }
        } else if (usingGL) {
          clearTimeout(glRefine); glRefine = 0; glInteractive = false; glScaleOverride = 0;
        }
      }
      drawSource = 'set';
      draw(o.frameTs);
    },
    select(i) { const next = i === undefined ? null : i; if (next === sel) return; sel = next; if (model) schedule(); },
    getZoom() { return zoom; },
    setZoom(z, o = {}) {
      const nz = Number.isFinite(z) && z > 0 ? Math.max(0.25, Math.min(16, z)) : 1;
      if (Math.abs(nz - zoom) < 1e-9) return zoom;
      zoom = nz;
      if (model) {
        if (o.sync) draw(o.frameTs);
        else schedule();
      }
      return zoom;
    },
    resetView() { stopMotion(false); zoom = 1; if (!model) return; hCache = null; emaMs = 8; budget = H_FULL_MAX; firstView(); quick = false; schedule(); },
    /** Where the pattern and its outlined tile are on the screen, to hand to another screen: { V, base, turned } (turned: base turns the plane over; null: no pattern). */
    getView() { return model ? { V: V.slice(), base: base.slice(), turned: bRev } : null; },
    /** Put the pattern where another screen has it (what its getView() gave). Anything else is left alone. */
    setView(v, o = {}) {
      const nine = (m) => Array.isArray(m) && m.length === 9 && m.every(Number.isFinite);
      if (!model || !v || !nine(v.V) || !nine(v.base)) return false;
      stopMotion(false);
      vRev = det(v.V) < 0; bRev = !!v.turned;              // V is always near the middle of the view: its determinant can be trusted
      V = G.fix(v.V, vHand()); base = G.fix(v.base, bHand());
      vPsu = G.kind === 'H' ? so21ToPSU(V, vRev) : psuI();
      bPsu = G.kind === 'H' ? so21ToPSU(base, bRev) : psuI();
      if (hCache && !isIdentityPsu(hCache.shift)) hCache = null;
      quick = !usingGL && !!o.moving;
      activeMotion = o.motion || null;
      if (usingGL && o.moving) markGlInteractive(140);
      else if (usingGL && !o.moving) { clearTimeout(glRefine); glRefine = 0; glInteractive = false; glScaleOverride = 0; }
      if (o.sync) draw(o.frameTs); else schedule();
      return true;
    },
    /** Where a point of the outlined tile (in the tile's own coordinates) is on the canvas, in css px: [x, y]; null with no pattern. */
    projectTile(p) { if (!model) return null; const L = lay(), q = apply(G.kind === 'H' ? psuToSO21(psuMul(vPsu, bPsu)) : mul(V, base), p), k = G.kind === 'H' ? 1 / (1 + q[2]) : 1; return [L.cx + L.R * q[0] * k, L.cy - L.R * q[1] * k]; },
    /** Read composited RGBA pixel patch around CSS pixel `(xCss, yCss)` (for pixel verification across WebGL2 and 2D). */
    readPatch(xCss, yCss, rPx = 3) {
      if (!model) return null;
      size(true);
      if (usingGL && gl && gl.isReady()) {
        const L = lay();
        const pick = sel !== null && model.binding && model.binding[sel] ? model.binding[sel] : null;
        const also = !pick && model.marks ? model.marks : null;
        return gl.readPatch(xCss, yCss, rPx, overlayHidden ? null : canvas, { W, H, dpr, cx: L.cx, cy: L.cy, R: L.R, vPsu, pick, also });
      }
      if (lastFrameBlurred) { activeMotion = null; draw(); }
      const cxPx = Math.round(xCss * dpr), cyPx = Math.round(yCss * dpr);
      return ctx.getImageData(cxPx - rPx, cyPx - rPx, 2 * rPx + 1, 2 * rPx + 1).data;
    },
    draw: () => { sizeDirty = true; activeMotion = null; drawSource = 'external'; draw(); },
    redraw: schedule,
    /** Advance continuous Debug-mode pan by `dtMs` inside the master rAF loop (zero secondary rAF scheduling). */
    stepAuto(dtMs, { speed = 0.75, angle = 0, useScale = true, scaleOverride = 0, frameTs = NaN, motion = undefined } = {}) {
      if (!model || !G || drag || coast || wheelRaf) return false;
      const dtSec = Math.min(0.05, Math.max(0.001, dtMs / 1000));
      const stepDist = speed * dtSec;
      let autoX = null;
      if (G.kind === 'H') {
        const { D, A } = model;
        if (autoTrack === null && Math.abs(angle) < 1e-9 && model.activeCut && model.cutPeriod > 0) {
          const Mv = psuToSO21(vPsu);
          const ts = tilesPSU(D, A, { focus: psuApplyDisc(psuInv(vPsu), [0, 0]), radius: 2.5, max: 120 });
          let best = null, bd = Infinity;
          for (const t of ts) {
            const a = apply(Mv, apply(t.M, model.activeCut[0]));
            const b = apply(Mv, apply(t.M, model.activeCut[1]));
            const d = G.lineDist(G.origin, a, b);
            if (d < bd) { bd = d; best = { a, b }; }
          }
          if (best && bd < 1e-3) {
            const foot = G.foot(G.origin, best.a, best.b);
            const toward = G.dist(foot, best.b) > 1e-6 ? best.b : best.a;
            const F = G.frame(foot, toward);
            const Falign = F[0] < 0 ? [-F[0], -F[1], F[2], -F[3], -F[4], F[5], -F[6], -F[7], F[8]] : F;
            if (Math.abs(Falign[3]) < 1e-3) {
              autoTrack = { basePsu: psuMul(psuInv(so21ToPSU(Falign, false)), vPsu), L: model.cutPeriod, phase: 0 };
            } else {
              autoTrack = false;
            }
          } else {
            autoTrack = false;
          }
        }
        if (autoTrack) {
          const vOld = vPsu;
          autoTrack.phase = (autoTrack.phase + stepDist) % autoTrack.L;
          panDist += stepDist;
          const rawV = psuMul(psuBoostX(autoTrack.phase), autoTrack.basePsu);
          const { g } = locateTilePSU(D, A, psuApplyDisc(psuInv(rawV), [0, 0]));
          vPsu = psuMul(rawV, g);
          V = psuToSO21(vPsu); vRev = !!vPsu[4];
          const invDelta = psuMul(psuInv(vPsu), psuMul(psuBoostX(stepDist), vOld));
          bPsu = psuMul(invDelta, bPsu);
          if (Math.hypot(bPsu[0], bPsu[1]) > 150) { bPsu = psuI(); base = I3.slice(); bRev = false; }
          else { base = psuToSO21(bPsu); bRev = !!bPsu[4]; }
          if (hCache && !isIdentityPsu(invDelta)) hCache.shift = psuMul(invDelta, hCache.shift);
          if (usingGL) settle();
          autoX = gen(0, speed, 0);
        } else {
          const T = G.translate(G.origin, G.polar(stepDist, angle));
          const tPsu = so21ToPSU(T, false);
          panDist += psuStepDist(tPsu);
          vPsu = psuMul(tPsu, vPsu);
          V = psuToSO21(vPsu); vRev = !!vPsu[4];
          recentre(null);
          if (usingGL) settle();
          autoX = gen(0, speed * Math.cos(angle), speed * Math.sin(angle));
        }
      } else if (G.kind === 'E') {
        const dE = stepDist * Math.sqrt(area || 1);
        const T = G.translate(G.origin, G.polar(dE, angle));
        panDist += dE;
        V = G.fix(mul(T, V), vHand());
        recentre(null);
        settle();
        autoX = gen(0, (dE / dtSec) * Math.cos(angle), (dE / dtSec) * Math.sin(angle));
      } else {
        const dS = stepDist * 0.6;
        const T = G.translate(G.origin, G.polar(dS, angle));
        panDist += dS;
        V = G.fix(mul(T, V), vHand());
        autoX = rot3Log(T, dtSec);
      }
      const cfg = pacer.getConfig();
      if (motion === null || cfg.shutter <= 0) {
        activeMotion = null;
      } else if (motion && motion.open > 0) {
        activeMotion = { kind: G.kind, X: autoX, open: motion.open, frameT: motion.frameT || dtSec, gate: motion.gate ?? cfg.gate, taps: motion.taps };
      } else if (cfg.shutter > 0) {
        activeMotion = { kind: G.kind, X: autoX, open: cfg.shutter * dtSec, frameT: dtSec, gate: cfg.gate, taps: cfg.shutter > 1.5 ? 12 : 8 };
      } else {
        activeMotion = null;
      }
      glInteractive = usingGL && !!useScale;
      glScaleOverride = glInteractive ? (scaleOverride || 0) : 0;
      quick = !usingGL && !!useScale;
      clearTimeout(glRefine); clearTimeout(still);
      glRefine = 0; still = 0;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      drawSource = 'auto';
      draw(frameTs);
      return true;
    },
    /** Refresh-counted 60 Hz grid version of stepAuto (Rule 4: autonomous never jumps). */
    stepAutoPaced(rafTs, optsAuto = {}) {
      if (!model || !G || drag || coast || wheelRaf) return false;
      const p = pacer.step(rafTs, { policy: 'step' });
      if (!p.draw) return false;
      return api.stepAuto(p.stepSec * 1000, {
        ...optsAuto,
        frameTs: rafTs,
        motion: p.openSec > 0 ? { open: p.openSec, frameT: p.frameT, gate: pacer.getConfig().gate, taps: p.taps } : null,
      });
    },
    clearMotionBlur() {
      if (activeMotion || lastFrameBlurred) {
        activeMotion = null;
        pacer.resetCadence();
        if (model) schedule();
      }
    },
    pacer,
    getMotionConfig: () => pacer.snapshot(),
    setMotionConfig: (cfg) => { pacer.setConfig(cfg); return pacer.snapshot(); },
    setInteractiveScale(on, scaleOverride = 0) {
      glInteractive = usingGL && !!on;
      glScaleOverride = glInteractive ? (scaleOverride || 0) : 0;
      quick = !usingGL && !!on;
      if (!on) activeMotion = null;
      clearTimeout(glRefine); glRefine = 0;
      if (model) draw();
    },
    isUserInteracting: () => !!(drag || coast || wheelRaf),
    setGpuTiming(on, opts = {}) {
      gpuTimingOn = !!on;
      gpuTimingOpts = opts || {};
      if (gl && gl.setGpuTiming) gl.setGpuTiming(gpuTimingOn, gpuTimingOpts);
    },
    gpuTimerSupported: () => !!(usingGL && gl && gl.gpuTimerSupported && gl.gpuTimerSupported()),
    consumeGpuSamples: () => (usingGL && gl && gl.consumeGpuSamples ? gl.consumeGpuSamples() : []),
    startTrace({ maxFrames = 600 } = {}) {
      const prevGpuTiming = gpuTimingOn;
      const prevGpuOpts = gpuTimingOpts;
      if (gl && gl.setGpuTiming) gl.setGpuTiming(true, { sampleStride: 1 });
      gpuTimingOn = true;
      gpuTimingOpts = { sampleStride: 1 };
      if (gl && gl.consumeGpuSamples) gl.consumeGpuSamples();
      trace = {
        maxFrames,
        frames: [],
        prevTs: 0,
        prevWall: 0,
        prevPan: panDist,
        prevLayoutReads: layoutReadCount,
        prevGpuTiming,
        prevGpuOpts,
      };
      return true;
    },
    stopTrace() {
      if (!trace) return null;
      const t = trace;
      trace = null;
      if (gl && gl.setGpuTiming) gl.setGpuTiming(t.prevGpuTiming, t.prevGpuOpts);
      gpuTimingOn = t.prevGpuTiming;
      gpuTimingOpts = t.prevGpuOpts || {};
      const frames = t.frames;
      const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : null);
      const dts = frames.filter((f) => f.dt > 0 && f.dt < 120).map((f) => f.dt).sort((a, b) => a - b);
      const medDt = pct(dts, 0.5) || 0;
      const p95Dt = pct(dts, 0.95) || 0;
      const maxDt = dts.length ? dts[dts.length - 1] : 0;
      const hz = medDt > 0 ? +(1000 / medDt).toFixed(1) : 0;
      const drops120 = dts.filter((d) => d > 12.5).length;
      const drops60 = dts.filter((d) => d > 20.8).length;
      const blurredFrames = frames.filter((f) => f.blur).length;
      const jsArr = frames.map((f) => f.jsMs).sort((a, b) => a - b);
      const gpuArr = frames.map((f) => f.gpuMs).filter((x) => x !== null).sort((a, b) => a - b);
      const active = frames.filter((f) => f.dPan > 1e-4);
      const mid = active.slice(Math.floor(active.length * 0.25), Math.floor(active.length * 0.75));
      const panMean = mid.length ? mid.reduce((s, f) => s + f.dPan, 0) / mid.length : 0;
      const panSd = mid.length ? Math.sqrt(mid.reduce((s, f) => s + (f.dPan - panMean) ** 2, 0) / mid.length) : 0;
      let maxAdjPanRatio = 1;
      for (let i = 1; i < mid.length; i++) {
        const r = Math.max(mid[i].dPan / mid[i - 1].dPan, mid[i - 1].dPan / mid[i].dPan);
        if (r > maxAdjPanRatio) maxAdjPanRatio = r;
      }
      const maxStepRotDeg = frames.length ? Math.max(0, ...frames.map((f) => f.rotDeg)) : 0;
      const totalLayoutReads = frames.reduce((s, f) => s + f.layoutReads, 0);
      const scales = [...new Set(frames.map((f) => f.glScale))];
      const midMotionFullRes = frames.filter((f) => f.gl && ((f.source === 'wheel' && f.dPan > 1e-4) || f.source === 'drag' || f.source === 'coast') && f.glScale >= 0.99).length;
      return {
        frames,
        summary: {
          count: frames.length,
          hz,
          medDt: +medDt.toFixed(2),
          p95Dt: +p95Dt.toFixed(2),
          maxDt: +maxDt.toFixed(2),
          drops120,
          drops60,
          blurredFrames,
          jsP50: pct(jsArr, 0.5) ?? 0,
          jsP95: pct(jsArr, 0.95) ?? 0,
          jsMax: jsArr.length ? jsArr[jsArr.length - 1] : 0,
          gpuP50: pct(gpuArr, 0.5),
          gpuP95: pct(gpuArr, 0.95),
          gpuMax: gpuArr.length ? gpuArr[gpuArr.length - 1] : null,
          panMean: +panMean.toFixed(4),
          panCV: panMean > 0 ? +(panSd / panMean).toFixed(4) : 0,
          maxAdjPanRatio: +maxAdjPanRatio.toFixed(3),
          maxStepRotDeg: +maxStepRotDeg.toFixed(6),
          totalLayoutReads,
          scales,
          midMotionFullRes,
        },
      };
    },
    isTracing: () => !!trace,
    /** For the tests: bring out a glued pair as a pointer on it does. Pairs are named a, b, ... in the order they are met going round the tile (null: none). */
    point(letter) { setHot(letter); if (model) draw(); },
    state: () => ({
      kind: G && G.kind,
      gl: usingGL,
      glScale: usingGL && gl ? gl.lastScale() : 1,
      blurActive: lastFrameBlurred,
      motion: pacer.snapshot(),
      glInfo: usingGL && gl && gl.renderInfo
        ? gl.renderInfo()
        : { scale: 1, targetW: canvas.width, targetH: canvas.height, canvasW: canvas.width, canvasH: canvas.height, mode: '2d', initError: getLastGlInitError() },
      panDist,
      ...stats,
      V: V.slice(),
      base: base.slice(),
      sel,
      turned: bRev,
      shapes: des.length,
      home: home && home.slice(),
      hot,
      edges: hots.map((h) => ({ letter: h.letter, x: Math.round(h.x), y: Math.round(h.y), color: css(h.color), heads: h.heads })),
    }),
  };
  return api;
}
