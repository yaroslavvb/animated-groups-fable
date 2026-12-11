// unfold-hyp.js — Unfold for hyperbolic surfaces (doubled kaleidoscope cells and handle surfaces via unfold-handle.js). Pure: no DOM, no WebGL.
// The surfaces of the sphere come through the same doors (unfold-sph.js: a scene whose scene.hyp.own holds its own pattern).

import { defFor, buildOrbifold } from '../../the-folding/hyperbolic/src/orbifolds.js';
import { buildDomain, tilePoints } from '../../the-folding/hyperbolic/src/domain.js';
import { buildMesh } from '../../the-folding/hyperbolic/src/mesh.js';
import { createFold } from '../../the-folding/hyperbolic/src/fold.js';
import { buildPlan, buildTiling, mapTiling, planCaption, rimFrame, START_S } from '../../the-folding/hyperbolic/src/tiling.js';
import { bakePrint } from '../../the-folding/hyperbolic/src/print.js';
import { classColor, hexToRgb, CREASE_COLOR } from '../../the-folding/src/palette.js';
import { form, apply } from '../../the-folding/hyperbolic/src/h2.js';
import {
  handleUnfoldKey, canUnfoldHandle, buildUnfoldHandle,
  clamp01, smooth, frameOf, PRINT_SIZE, UNFOLD_WIDTHS, CREASE_GONE,
  EYE_STEPS, bakeDiscSize, initHypScene, pushBaseEdges, finalizeEyeWay, smoothEyeWay, evalEyeFrame,
} from './unfold-handle.js';
import { canUnfoldSph, buildUnfoldSph } from './unfold-sph.js';

export { PRINT_SIZE };

/** Mesh density of the tile that folds (The Folding: hyperbolic's DENSITY). */
export const DENSITY = 22;
/** A cusp's needle counts as begun where it is this share as wide as at the middle of the cell (the first leg: unfold.js). */
export const HORN_MOUTH = 0.35;
const CREASE_RGB = hexToRgb(CREASE_COLOR), COPY_RGB = hexToRgb('#8a8a93');
const RIM = (() => { const n = 240, p = new Float32Array(3 * (n + 1)); for (let i = 0; i <= n; i++) { const a = (2 * Math.PI * i) / n; p[3 * i] = Math.cos(a); p[3 * i + 1] = Math.sin(a); } return p; })();

// ---- the key ---------------------------------------------------------------------------------------------------------
// h:2.3.7, h:3*4, h:*2.3.7; a point at infinity (a cusp, or a mirror's corner at infinity) is the letter i, as the
// page types it: h:2.3.i, h:*2.3.i, h:2.2*i.
const KEY = /^h:((?:(?:\d+|i)(?:\.(?:\d+|i))*)?)(?:\*((?:(?:\d+|i)(?:\.(?:\d+|i))*)?))?$/;
const listOf = (s) => (s ? s.split('.').map((x) => (x === 'i' ? Infinity : Number(x))) : []);
const lettersOf = (list) => list.map((x) => (x === Infinity ? 'i' : String(x))).join('.');
function partsOf(key) {
  const m = typeof key === 'string' ? KEY.exec(key) : null;
  return m ? { cones: listOf(m[1]), corners: m[2] === undefined ? null : listOf(m[2]) } : null;
}
const defs = new Map();
function defOf(key) {
  if (defs.has(key)) return defs.get(key);
  const parts = partsOf(key);
  let def = null;
  try { def = parts ? defFor(parts) : null; } catch { def = null; }
  defs.set(key, def);
  return def;
}
export function hypUnfoldKey(sig) {
  if (sig && sig.handles) return handleUnfoldKey(sig);
  if (!sig || sig.bad || sig.cross || sig.funnels || sig.trivial) return null;
  const whole = (list) => Array.isArray(list) && list.every((x) => x === Infinity || (Number.isInteger(x) && x >= 2));
  const orders = sig.orders || [], mirrors = sig.mirrors || [];
  if (!whole(orders) || mirrors.length > 1 || (mirrors.length && !whole(mirrors[0]))) return null;
  const key = 'h:' + lettersOf(orders) + (mirrors.length ? '*' + lettersOf(mirrors[0]) : '');
  return defOf(key) ? key : null;
}
export const canUnfoldHyp = (key) => typeof key === 'string' && ((key.charCodeAt(0) === 104 && key.charCodeAt(1) === 58 && (!!defOf(key) || canUnfoldHandle(key))) || canUnfoldSph(key));

// ---- the scene -------------------------------------------------------------------------------------------------------
export function buildUnfoldHyp(key) {
  if (canUnfoldSph(key)) return buildUnfoldSph(key);
  if (canUnfoldHandle(key)) return buildUnfoldHandle(key);
  const def = canUnfoldHyp(key) ? defOf(key) : null;
  if (!def) return null;
  let O, D, mesh, fold;
  try {
    O = buildOrbifold(def);
    D = buildDomain(O, O.seedOf(def.presets[0]));
    mesh = buildMesh(O, D, { density: DENSITY });
    fold = createFold(O, D, mesh);
  } catch { return null; }
  const K = O.K, n = mesh.n;
  const seamCls = [...new Set(D.edges.filter((e) => e.kind !== 'mirror').map((e) => e.cls))].sort((a, b) => a - b);
  const seamOf = new Map(), x = [0, 0, 0];
  const edges = mesh.boundary.map((b) => {
    const k = b.X.length / 3, h = new Float64Array(k), mirror = b.kind === 'mirror', seam = mirror ? -1 : Math.max(0, seamCls.indexOf(b.cls));
    for (let i = 0; i < k; i++) { x[0] = b.X[3 * i]; x[1] = b.X[3 * i + 1]; x[2] = b.X[3 * i + 2]; h[i] = fold.heightOf(x, b.piece[i]); }
    seamOf.set(b.edge, seam);
    return { edge: b.edge, mirror, color: mirror ? null : hexToRgb(classColor(seam)), seam, X: b.X, cells: b.piece, h, out: new Float32Array(3 * k) };
  });
  const creases = mesh.creases.map((c) => ({ X: c.X, cell: c.b, out: new Float32Array(c.X.length) }));
  const twoSided = (i) => !O.glued[(i + K.k - 1) % K.k] && !O.glued[i] && O.glued.some(Boolean);
  const cones = tilePoints(D).map((c) => {
    const piece = mesh.pieceOf(c.p);
    let cls = c.vertex;
    if (twoSided(c.vertex)) { let par = 0; for (const s of K.fold(c.p).word) if (O.glued[s]) par ^= 1; if (par) cls += K.k; }
    // (a point at infinity: the tile's point that stands for it, in the paper; its order is Infinity)
    return { q: c.p, cell: piece, h: c.ideal ? 0 : fold.heightOf(c.p, piece), order: c.order, onMirror: c.kind === 'corner', label: c.label, cls, p: [0, 0, 0], ideal: !!c.ideal };
  });
  // The cusps of a pillow, for its first leg (unfold.js, placeOnFigure): each as the closed pillow has it, which lies
  // on the root's cell. xi: the rim's point; n1, n2: the two sides of the needle (their normals, into the cell);
  // mouth: the needle's width (the sum of the two forms) where it counts as begun, HORN_MOUTH of its width at the
  // cell's middle; across: the direction of the paper from the first side to the second there.
  const cusps = [];
  if (K.cusped && !O.kaleidoscope) {
    const R = mesh.pieces[mesh.root].M;
    for (let i = 0; i < K.k; i++) {
      const f = O.features[i];
      if (!f || !f.ideal || f.kind !== 'cone') continue;
      const xr = apply(R, K.xi[i]), xi = [xr[0] / xr[2], xr[1] / xr[2], 1], n1 = apply(R, K.normals[(i + K.k - 1) % K.k]), n2 = apply(R, K.normals[i]), mid = apply(R, [0, 0, 1]);
      // (across: at right angles to the way to the rim's point, on the side where the second side's form falls)
      const ax = -xi[1], ay = xi[0], side = ax * n2[0] + ay * n2[1] < 0 ? 1 : -1;
      cusps.push({ cls: i, xi, n1, n2, mouth: HORN_MOUTH * (form(mid, n1) + form(mid, n2)), across: [side * ax, side * ay] });
    }
  }
  let print = null;
  try {
    print = bakePrint(O, D, { size: bakeDiscSize(D) });
    print.kind = 'shapes';
  } catch { print = null; }
  const scene = {
    id: key,
    group: { id: key, fold: O.kaleidoscope ? 'disc' : 'hinge', shape: def.shape || '' },
    domain: D, fold: { still: fold.still, stops: fold.stops, duration: fold.still ? 0 : fold.duration },
    M: { tri: mesh.tri, xy: mesh.uv, cell: mesh.piece }, n, size: 1, print, printU: print, anchor: null, seamOf,
    pos: new Float32Array(3 * n), edges, creases, cuts: [], cutsFlat: [], cones,
    stops: fold.stops || [], duration: fold.still ? 0 : fold.duration,
    axis: [], frame: null, nonFinite: 0, t: -1, tiling: null, seenTop: 0,
    hyp: { O, D, mesh, fold, def, flat: null, cusps },
  };
  return initHypScene(scene, mapUnfoldHyp);
}

export function mapUnfoldHyp(scene, t) {
  if (scene.hyp.map) return scene.hyp.map(scene, t);
  t = clamp01(t);
  const { fold } = scene.hyp, { pos, n } = scene, x = [0, 0, 0];
  fold.fill(t, pos);
  const pose = fold.poser(t);
  let bad = 0;
  for (let k = 0; k < 3 * n; k++) if (!Number.isFinite(pos[k])) { bad++; pos[k] = 0; }
  scene.frame = frameOf(pos, n, scene.size);
  const put = (X, i, piece, h, out, o) => {
    x[0] = X[3 * i]; x[1] = X[3 * i + 1]; x[2] = X[3 * i + 2];
    pose(x, piece, h, out, o);
    if (!Number.isFinite(out[o] + out[o + 1] + out[o + 2])) { bad++; out[o] = out[o + 1] = out[o + 2] = 0; }
  };
  for (const e of scene.edges) for (let i = 0, k = e.h.length; i < k; i++) put(e.X, i, e.cells[i], e.h[i], e.out, 3 * i);
  for (const c of scene.creases) for (let i = 0, k = c.X.length / 3; i < k; i++) put(c.X, i, c.cell, 0, c.out, 3 * i);
  for (const c of scene.cones) { pose(c.q, c.cell, c.h, c.p, 0); if (!Number.isFinite(c.p[0] + c.p[1] + c.p[2])) { bad++; c.p[0] = c.p[1] = c.p[2] = 0; } }
  scene.axis = [];
  scene.nonFinite = bad;
  scene.t = t;
  return scene;
}

// ---- the pattern -----------------------------------------------------------------------------------------------------
export function tilingOfHyp(scene) {
  if (scene.tiling) return scene.tiling;
  if (scene.hyp.own) return scene.hyp.own.tilingOf(scene);
  const { O, D, mesh, flat } = scene.hyp;
  const plan = buildPlan(O, D, scene.hyp.limits || {});
  const T = buildTiling(O, D, plan, { tileMesh: mesh, tileDisc: [flat.center[0], flat.center[1], flat.radius], meshOf: scene.hyp.meshOf });
  T.radius = flat.radius;
  T.copies = plan.copies; T.layers = plan.layers;
  scene.tiling = T;
  return T;
}

export function mapTilingHyp(scene, u) {
  if (scene.hyp.own) return scene.hyp.own.mapTiling(scene, u);
  const T = tilingOfHyp(scene);
  if (scene.t !== 0) mapUnfoldHyp(scene, 0);
  mapTiling(T, clamp01(u));
  return T;
}

export function tilingLinesHyp(scene, u, k = 1, look = {}) {
  if (scene.hyp.own) return scene.hyp.own.tilingLines(scene, u, k, look);
  const T = tilingOfHyp(scene), lines = [], thin = Math.max(k, 0.85), ink = look.ink || [0.1, 0.1, 0.12];
  const seamColour = (e) => (look.seams && e.seam >= 0 ? look.seams[e.seam % look.seams.length] : e.color);
  const fr = T.frame, rim = fr ? smooth((1.1 * fr.radius - (1 + Math.hypot(fr.center[0], fr.center[1]))) / 0.08 + 1) : 0;
  if (rim > 0.004) lines.push({ points: RIM, color: look.copy || COPY_RGB, width: UNFOLD_WIDTHS.rim * thin, alpha: 0.8 * rim, xray: 0 });
  const ca = scene.fold.still ? 0 : 1 - smooth(u / CREASE_GONE);
  if (ca > 0.004) for (const c of scene.creases) lines.push({ points: c.out, color: CREASE_RGB, width: UNFOLD_WIDTHS.crease * thin, alpha: ca, dashed: true, xray: 0.5 });
  const byEdge = new Map(scene.edges.map((e) => [e.edge, e]));
  for (const L of T.outlines) {
    if (!L.shown || L.kind === 'mirror') continue;
    const first = L.moving && L.first;
    if (!first && L.alpha <= 0.004) continue;
    const e = byEdge.get(L.edge);
    lines.push({ points: L.out, color: first && e ? seamColour(e) : look.copy || COPY_RGB, width: (first ? UNFOLD_WIDTHS.copyMoving : UNFOLD_WIDTHS.copy) * thin, alpha: first ? 1 : L.alpha, xray: L.under ? 0 : 0.25 });
  }
  for (const L of T.outlines) if (L.shown && L.kind === 'mirror' && L.alpha > 0.004) lines.push({ points: L.out, color: look.mirror || ink, width: UNFOLD_WIDTHS.copyMirror * thin * (0.5 + 0.5 * L.alpha), alpha: L.alpha, xray: L.under ? 0 : 0.3 });
  pushBaseEdges(lines, scene, k, look, seamColour);
  return lines;
}

export function wordsAtHyp(scene, st) {
  if (scene && scene.hyp.own) return scene.hyp.own.wordsAt(scene, st);
  if (!scene || !st || st.t > 0) return '';
  if (st.tile > 1e-4 && st.tile < 1 - 1e-4) { const plan = tilingOfHyp(scene).plan; return planCaption(plan, clamp01(st.tile) * plan.T); }
  return '';
}

// ---- the eye over the pattern ----------------------------------------------------------------------------------------
export function patternDisc(T, u) {
  const plan = T.plan, copies = plan.copies, discs = T.discs, tau = clamp01(u) * plan.T, K = copies.length;
  const S = new Float32Array(K);
  for (let k = 0; k < K; k++) {
    const c = copies[k];
    let s = 1;
    if (k > 0) {
      if (tau <= c.t0) s = 0;
      else if (tau < c.t1) { s = smooth((tau - c.t0) / (c.t1 - c.t0)); if (!(s > START_S)) s = 0; }
    }
    S[k] = s;
  }
  // (a tile that reaches the rim: tiling.js, rimFrame)
  if (T.D && T.D.cusped) { const f = rimFrame(discs[0], S); return [f[0], f[1], f[2]]; }
  const reach = (k, cx, cy) => { const d = discs[k]; return Math.hypot(d[0] - cx, d[1] - cy) + d[2]; };
  const most = (cx, cy) => {
    let m = 0;
    for (let k = 0; k < K; k++) {
      const s = S[k];
      if (!(s > 0)) continue;
      const c = copies[k], own = reach(k, cx, cy);
      m = Math.max(m, c.parent < 0 || s >= 1 ? own : (1 - s) * reach(c.parent, cx, cy) + s * own);
    }
    return m;
  };
  const ext = most(0, 0), e0 = reach(0, 0, 0), q = e0 < 1 ? clamp01((ext - e0) / (1 - e0)) : 1;
  const cx = discs[0][0] * (1 - q), cy = discs[0][1] * (1 - q);
  return [cx, cy, most(cx, cy)];
}

const eyes = new WeakMap();
export function eyeOverPatternHyp(scene, place, pad, frameIn) {
  const k = Math.max(1, pad), was = eyes.get(place);
  if (was && was.k === k && was.scene === scene) return was;
  const T = tilingOfHyp(scene);
  if (scene.t !== 0) mapUnfoldHyp(scene, 0);
  const F0 = frameIn(place, scene.pos, scene.n, k);
  const ring = (d, m = 48) => { const p = new Float32Array(3 * m); for (let i = 0; i < m; i++) { const a = (2 * Math.PI * i) / m; p[3 * i] = d[0] + d[2] * Math.cos(a); p[3 * i + 1] = d[1] + d[2] * Math.sin(a); } return p; };
  const last = ring(patternDisc(T, 1)), F1 = frameIn(place, last, last.length / 3, k);
  const eye = { scene, k, F0: null, dc: null, dr: 0, rho: 1, g: new Float32Array(EYE_STEPS + 1) };
  const { dr, rho, lg } = finalizeEyeWay(eye, F0, F1);
  eyes.set(place, eye);
  if (!(dr > 1e-9 * F0.r)) return eye;
  const { dc, g } = eye;
  const holds = (x, d) => {
    const cx = F0.c[0] + x * dc[0], cy = F0.c[1] + x * dc[1], cz = F0.c[2] + x * dc[2], r = F0.r + x * dr;
    return Math.hypot(Math.hypot(d[0] - cx, d[1] - cy) + d[2], cz) <= r * (1 + 1e-9);
  };
  const need = new Float64Array(EYE_STEPS + 1);
  for (let i = 0; i <= EYE_STEPS; i++) {
    const d = patternDisc(T, i / EYE_STEPS);
    let x = 0;
    if (!holds(0, d)) {
      if (!holds(1, d)) x = 1;
      else { let lo = 0, hi = 1; for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (holds(mid, d)) hi = mid; else lo = mid; } x = hi; }
    }
    need[i] = x;
  }
  const x0 = need[0], x1 = need[EYE_STEPS];
  for (let i = 1; i <= EYE_STEPS; i++) {
    const x = x1 - x0 > 1e-9 ? Math.max(0, need[i] - (x0 * (x1 - need[i])) / (x1 - x0)) : 0;
    g[i] = Math.max(g[i - 1], Math.log(1 + Math.min(1, x) * (rho - 1)) / lg);
  }
  return smoothEyeWay(eye);
}

export const frameOverPatternHyp = (scene, place, pad, u, frameIn) => (
  scene.hyp.own ? scene.hyp.own.frameOverPattern(scene, place, pad, u, frameIn) : evalEyeFrame(eyeOverPatternHyp(scene, place, pad, frameIn), place, u)
);
