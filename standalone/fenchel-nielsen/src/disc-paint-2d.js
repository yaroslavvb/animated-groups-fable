// disc-paint-2d.js — Hyperbolic ('H') and Euclidean ('E') 2D canvas painting layers extracted from disc.js.
//
// Owns:
//   - Shared curve/color utilities (COMMA_ROUND_PX, roundKeep, roundOutline, mixHex, EDGE_MIN, EDGE_FLOOR, BAND_MIN)
//   - Per-disc subdivision caches and zero-allocation scratch buffers
//   - Pattern layers: open funnels, frieze tint, commas, plain & Kagome weave bands, tier collars,
//     cone marks & ring badges, funnel cuffs, mirrors/crosscaps/arcs/rungs/glides, crown segments with fade fans
//   - Overlay layers: cut preview, fading feature names/tags, outer rim, and ideal cusp dots

import { mcross, mdot, unitPt } from './hyp.js';
import { arcOn, traceDiscLine } from './arcs.js';
import { projectInto, scaleMax, projectIdeal, markAngleChart } from './chart.js';
import { markShape, markRadius, markAngle, marked, isRingOrder, markBadge, MARK_UNIT, MARK_FADE, MARK_BADGE_R, mirrorInk } from './marks.js';
import { subdivideH2, subdivideE2 } from './smooth.js';
import { defineFlag, flag } from './flags.js';

defineFlag('weave.lune2d', true, { desc: 'Use bounded circular lunes instead of two full circles for 2D plain Weave' });

/** The curves drawn in an open funnel: how far beyond its cuff each runs. And how far beyond the cuff its name stands. */
const FUNNEL_LEVELS = [0.5, 1, 1.5, 2, 2.5, 3], FUNNEL_NAME_AT = 0.45;
const TAU = 2 * Math.PI;

// A comma is an outline of some thirty points (commas.js), and drawn with straight sides the round of its head shows
// six of them (his note, Fri 4 Dec 2026: "The commas look slightly unpleasant, I can see angles, find a way to make
// it smoother"). A copy this many px large or more is drawn as a curve instead: from the middle of each side to the
// middle of the next, bent towards the corner between them (a quadratic with the corner as its control point). The
// curve touches every side at its middle, so the round of the head, six sides to the half turn, becomes a circle to
// one part in a thousand; the tail's tip, where the outline has the same point twice, stays a point. It costs two additions a
// point and no square root (the closed Catmull-Rom spline of the pane was measured first: half as much again on a
// flat pattern's paint). A smaller copy's sides are under 2 px long, where a corner cannot be told from a curve: it
// keeps its straight sides, so the thousands of small ones near the rim cost what they did.
// And a curve needs fewer points than straight sides do: along a comma's two long sides, which turn 5 to 10 degrees
// a point, every second or third point carries it (roundKeep), so a comma is some twenty curves where it was thirty
// lines, and the picture paints as fast as it did.
export const COMMA_ROUND_PX = 16;
const ROUND_KEEP = new WeakMap(), ROUND_SHARP = (24 * Math.PI) / 180, ROUND_TURN = (15 * Math.PI) / 180;

/**
 * Which points of a closed outline its curve is led by (indices, in order): every point where the outline turns
 * ROUND_SHARP or more (the round of a comma's head) or that is given twice (its tip: both are kept, and the curve has
 * its corner there), and of the others so many that the outline turns no more than ROUND_TURN between two that are
 * kept. hyp: the points lie on the hyperboloid (their angles are read in the Poincare disc, which keeps angles).
 */
export function roundKeep(poly, hyp = false) {
  let keep = ROUND_KEEP.get(poly);
  if (keep) return keep;
  const n = poly.length, X = new Float64Array(n), Y = new Float64Array(n), out = [];
  for (let i = 0; i < n; i++) { const q = poly[i], w = hyp ? 1 / (1 + q[2]) : 1; X[i] = q[0] * w; Y[i] = q[1] * w; }
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? n - 1 : i - 1, b = i + 1 === n ? 0 : i + 1;
    const ux = X[i] - X[a], uy = Y[i] - Y[a], vx = X[b] - X[i], vy = Y[b] - Y[i], lu = ux * ux + uy * uy, lv = vx * vx + vy * vy;
    const twice = !(lu > 1e-18) || !(lv > 1e-18), t = twice ? 0 : Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    if (twice || t >= ROUND_SHARP || acc + t > ROUND_TURN) { out.push(i); acc = 0; } else acc += t;
  }
  keep = out.length >= 3 ? Int16Array.from(out) : Int16Array.from({ length: n }, (_, i) => i);
  ROUND_KEEP.set(poly, keep);
  return keep;
}

/**
 * The curve of a closed outline, for a test or another drawer: path gets moveTo, quadraticCurveTo and closePath.
 * xs, ys: the outline's n points in px (a point given twice running stays a corner).
 */
export function roundOutline(path, xs, ys, n) {
  if (n < 3) { for (let i = 0; i < n; i++) { if (i) path.lineTo(xs[i], ys[i]); else path.moveTo(xs[i], ys[i]); } if (n > 1) path.closePath(); return; }
  const mx0 = (xs[0] + xs[1]) / 2, my0 = (ys[0] + ys[1]) / 2;
  path.moveTo(mx0, my0);
  for (let i = 1; i < n; i++) { const j = i + 1 === n ? 0 : i + 1; path.quadraticCurveTo(xs[i], ys[i], (xs[i] + xs[j]) / 2, (ys[i] + ys[j]) / 2); }
  path.quadraticCurveTo(xs[0], ys[0], mx0, my0);
  path.closePath();
}

// The ink of the lines to a corner at infinity, by how far they are drawn from the corner's place on the rim: none
// within some r0, all of `ink` from r1 = r0 sqrt(ratio) on, and between the two as the room a line has there, which
// goes as the square of that distance (see where the mirror of a crown is drawn). As the colour stops of a radial
// gradient from r0 to r1; null for an ink that is not written rgb(...) or rgba(...): its lines are drawn in full.
// `least` (0 to FADE_LEVELS): the lines keep that many parts in FADE_LEVELS of their ink wherever they are.
const FADES = new Map(), FADE_LEVELS = 8;
function fadeStops(ink, ratio, least = 0) {
  const key = ink + '|' + ratio + '|' + least;
  let stops = FADES.get(key);
  if (stops !== undefined) return stops;
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(ink);
  stops = null;
  if (m) {
    const q = Math.sqrt(ratio), full = m[4] === undefined ? 1 : +m[4], N = 8;
    stops = [];
    for (let i = 0; i <= N; i++) { const t = i / N, u = 1 + t * (q - 1); stops.push([t, `rgba(${m[1]},${m[2]},${m[3]},${(full * Math.max(least / FADE_LEVELS, (u * u - 1) / (ratio - 1))).toFixed(4)})`]); }
  }
  FADES.set(key, stops);
  return stops;
}

/** The line round a filled shape: its least width on the screen (px), and the least it is taken for (it is that much fainter). */
export const EDGE_MIN = 0.8, EDGE_FLOOR = 0.2;
/** A band of the weave narrower than this where it is widest (px) is left out. */
export const BAND_MIN = 0.6;
const MARK_SHAPE_MIN = 1.6; // (px: a mark smaller than this is a dot)
const TAG_IN = 200, TAG_OUT = 140, TAG_NEAR_H = Math.cosh(0.3), TAG_NEAR_E = 0.3;

export const mixHex = (a, b, t) => { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16), ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return `rgb(${ch(16)},${ch(8)},${ch(0)})`; };

/**
 * Compute mark stats (counts per order, largest per order, plain dot count) matching `paintCones`
 * for frames whose marks were drawn on WebGL2.
 */
export function computeMarkStatsFromArgs(a) {
  const out = { n: {}, big: {}, dots: 0 };
  const { conesShown, ords, markFrames, hypK, isDisc, isUhp, G, W, cx, cy, Rpx, scaleE, chart, uhpAngle, mu, big, over } = a;
  const unitOf = (c) => (mu && mu[c.f]) || MARK_UNIT;
  const rMin = 0.9;
  const _p = [0, 0, 0];
  for (let i = 0; i < conesShown.length; i++) {
    const c = conesShown[i];
    if (c.port && !c.corner) continue;
    if (c.corner && !(ords && marked(ords[c.f]))) continue;
    if (over && !(big && big.has(c.f))) continue;
    let px, py, k;
    if (!hypK) { px = cx + scaleE * c.p[0]; py = cy - scaleE * c.p[1]; k = scaleE; }
    else if (isDisc) { k = Rpx / (1 + c.p[2]); px = cx + k * c.p[0]; py = cy - k * c.p[1]; }
    else { projectInto(G, c.p, _p); px = _p[0]; py = _p[1]; k = _p[2]; }
    if (isUhp && (px < -20 || px > W + 20 || py < -20 || py > G.y0 + 20)) continue;
    if (big && big.has(c.f)) {
      const R2 = Math.max(1.6, Math.min(8.5, 1.3 * unitOf(c) * k));
      const ord = ords ? ords[c.f] : 0;
      if (!marked(ord) || R2 < 1.6 || (!c.T && !(isRingOrder(ord) && R2 >= MARK_BADGE_R))) {
        out.dots++;
      } else {
        const ang = (isRingOrder(ord) && R2 >= MARK_BADGE_R)
          ? 0
          : (hypK ? markAngleChart(chart, uhpAngle, c.T, c.corner ? null : markFrames && markFrames[c.f], c.p) : markAngle(false, c.T, c.corner ? null : markFrames && markFrames[c.f], c.p));
        out.n[ord] = (out.n[ord] || 0) + 1;
        if (!out.big[ord] || R2 > out.big[ord].r + 1e-9) out.big[ord] = { x: px, y: py, r: R2, ang, corner: !!c.corner };
      }
      continue;
    }
    const r = markRadius(k, unitOf(c));
    if (r < rMin) continue;
    const rr = big ? r * 0.8 : r;
    const ord = ords ? ords[c.f] : 0;
    if (isRingOrder(ord) && rr >= MARK_BADGE_R) {
      out.n[ord] = (out.n[ord] || 0) + 1;
      if (!out.big[ord] || rr > out.big[ord].r + 1e-9) out.big[ord] = { x: px, y: py, r: rr, ang: 0, corner: !!c.corner };
      continue;
    }
    if (!marked(ord) || rr < 1.6 || !c.T) {
      out.dots++;
    } else {
      const ang = hypK ? markAngleChart(chart, uhpAngle, c.T, c.corner ? null : markFrames && markFrames[c.f], c.p) : markAngle(false, c.T, c.corner ? null : markFrames && markFrames[c.f], c.p);
      out.n[ord] = (out.n[ord] || 0) + 1;
      if (!out.big[ord] || rr > out.big[ord].r + 1e-9) out.big[ord] = { x: px, y: py, r: rr, ang, corner: !!c.corner };
    }
  }
  return out;
}

function uhpRotN(G, n) {
  return [G.cosA * n[0] - G.sinA * n[1], G.sinA * n[0] + G.cosA * n[1], n[2]];
}

function uhpLineX(G, nx, a, b, s, v) {
  return G.cx + G.S * ((b - 2 * s * v + a * v * v) / (nx + (nx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, 1 + 2 * a * s * v - a * a * v * v))));
}

function traceUhpGeodesic(path, G, W, n, moveFirst = true) {
  const [nx, ny, nz] = uhpRotN(G, n), a = nz - ny, b = nz + ny;
  if (Math.abs(a) < 1e-3) {
    if (Math.abs(nx) < 1e-6) return;
    const vTop = (G.y0 + 8) / G.S, N = 16;
    for (let i = 0; i <= N; i++) {
      const v = (vTop * i) / N, px = uhpLineX(G, nx, a, b, 0, v), py = G.y0 - G.S * v;
      if (i === 0 && moveFirst) path.moveTo(px, py); else path.lineTo(px, py);
    }
    return;
  }
  const sx = G.cx + G.S * (nx / a), rPx = G.S / Math.abs(a);
  if (sx + rPx < -10 || sx - rPx > W + 10 || rPx < 0.4) return;
  if (moveFirst) path.moveTo(sx + rPx, G.y0);
  path.arc(sx, G.y0, rPx, 0, Math.PI, true);
}

// A line of the pattern is round, and is drawn round: laid into its path as the arc of a circle it is (arcs.js,
// which says why: his note of Thu 3 Dec 2026 on lines that broke while the picture moved).
// The circle a line lies on: of the line with the normal (n0, n1, n2), n0^2 + n1^2 - n2^2 = 1. In the disc it is
// the circle about (n0, n1) / n2 with radius 1 / |n2|; in the half-plane the half circle on the rim's line that
// traceUhpGeodesic draws. Null where there is none to speak of (a line of the half-plane that stands upright,
// which is drawn as before).
function circleOf(G, isUhp, cx, cy, Rpx, n0, n1, n2) {
  if (isUhp) {
    const [nx, ny, nz] = uhpRotN(G, [n0, n1, n2]), a = nz - ny;
    return Math.abs(a) < 1e-3 ? null : { x: G.cx + G.S * (nx / a), y: G.y0, r: G.S / Math.abs(a) };
  }
  return { x: cx + (Rpx * n0) / n2, y: cy - (Rpx * n1) / n2, r: Rpx / Math.abs(n2) };
}

/**
 * Create a stateful 2D canvas painter for hyperbolic ('H') and Euclidean ('E') patterns.
 * Holds per-disc subdivision caches and reusable hot-path scratch typed arrays.
 */
export function createDiscPaint2D() {
  const subH2Cache = new WeakMap();
  const subH2LodCache = new WeakMap();
  const subE2Cache = new WeakMap();
  const subE2RadCache = new WeakMap();
  const textWidths = new Map();
  const _proj = [0, 0, 0], _projV = [0, 0, 0];
  const kagomeBuf = new Float64Array(400), kagomeY3 = [0, 0, 0], kagomePB = [];
  let X2Buf = new Float64Array(128), Y2Buf = new Float64Array(128), K2Buf = new Float64Array(128);
  const seen = { k: 0, kMax: 0, xlo: 0, xhi: 0, ylo: 0, yhi: 0 };
  const calmNames = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const getSubE2 = (poly) => {
    let pts = subE2Cache.get(poly);
    if (!pts) { pts = subdivideE2(poly).pts; subE2Cache.set(poly, pts); }
    return pts;
  };
  const getSubE2Rad = (sp) => {
    let r = subE2RadCache.get(sp);
    if (r === undefined) {
      r = 0;
      for (let i = 0; i < sp.length; i++) {
        const d = Math.hypot(sp[i][0], sp[i][1]);
        if (d > r) r = d;
      }
      subE2RadCache.set(sp, r);
    }
    return r;
  };
  const getSubH2 = (poly, half = 0, fast = false) => {
    const cache = fast ? subH2LodCache : subH2Cache;
    let entry = cache.get(poly);
    if (!entry) {
      const subOpts = fast ? { maxSeg: 0.12, sagTarget: 0.004, maxSub: 5 } : undefined;
      if (half > 0) {
        const rim = poly.slice(0, half);
        rim.open = true; rim.prev = poly.prev; rim.next = poly.next;
        const sub = subdivideH2(rim, subOpts);
        entry = sub.sub ? { pts: sub.pts.concat(poly.slice(half)), half: sub.pts.length } : { pts: poly, half };
      } else {
        entry = { pts: subdivideH2(poly, subOpts).pts, half: 0 };
      }
      cache.set(poly, entry);
    }
    return entry;
  };

  // ---- the open funnels. Beyond its cuff a funnel holds nothing of the pattern: that half of the plane is tinted in
  // the funnel's colour, with the curves that run at one depth after another beyond the cuff (hypercycles; on the
  // surface they are closed curves, each longer than the last by the cosh of its depth: the funnel flares), fainter
  // the deeper. A funnel's entry is { c, n, f }: its cuff's line with n towards the pattern, f its feature.
  // (kept for the cuffs' own lines and the names, drawn over the print further down)
  function paintFunnels(ctx, p) {
    const { o, G, W, cx, cy, Rpx, isUhp, isKlein, dark, isFluid, usedGL, funnels, selC } = p;
    const funnelArt = new Map();
    if (!funnels) return funnelArt;
    const curveDisc = (path, n, s, from) => {
      const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
      const e1 = [Math.cos(phi + al), Math.sin(phi + al)], e2 = [Math.cos(phi - al), Math.sin(phi - al)], q = n[2] + s;
      const to = (u, v, first) => { const x = cx + Rpx * u, y = cy - Rpx * v; if (first && !from) path.moveTo(x, y); else path.lineTo(x, y); };
      if (Math.abs(q) < 1e-7 * h) { to(e1[0], e1[1], true); to(e2[0], e2[1], false); return [phi, al]; }
      const C0 = n[0] / q, C1 = n[1] / q, Rc = Math.sqrt(1 + s * s) / Math.abs(q), wrap = (a) => a - TAU * Math.round(a / TAU);
      // (the middle of the arc: on the line through the disc's middle and the circle's, on the side towards the disc's)
      const t1 = Math.atan2(e1[1] - C1, e1[0] - C0), t2 = Math.atan2(e2[1] - C1, e2[0] - C0), tm = q > 0 ? phi + Math.PI : phi;
      const a = wrap(tm - t1), b = wrap(t2 - tm), m = Math.max(6, Math.min(140, Math.ceil((Rpx * Rc * (Math.abs(a) + Math.abs(b))) / 7)));
      for (let i = 0; i <= m; i++) { const t = t1 + ((a + b) * i) / m; to(C0 + Rc * Math.cos(t), C1 + Rc * Math.sin(t), i === 0); }
      return [phi, al];
    };
    const curveKlein = (path, n, s) => {
      const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
      const e1 = [Math.cos(phi + al), Math.sin(phi + al)], e2 = [Math.cos(phi - al), Math.sin(phi - al)];
      const to = (u, v, first) => { const x = cx + Rpx * u, y = cy - Rpx * v; if (first) path.moveTo(x, y); else path.lineTo(x, y); };
      if (!(s > 0)) { to(e1[0], e1[1], true); to(e2[0], e2[1], false); return [phi, al]; }
      const ch = Math.sqrt(1 + s * s), p0 = [(n[2] * n[0]) / h, (n[2] * n[1]) / h, h], v = [n[1] / h, -n[0] / h, 0];
      const m = Math.max(8, Math.min(48, Math.ceil((2 * Rpx / h) / 10)));
      for (let i = 0; i <= m; i++) {
        const u = (-0.5 + i / m) * Math.PI, cu = Math.cos(u), su = Math.sin(u);
        const wx = p0[0] * ch + v[0] * ch * su - n[0] * s * cu, wy = p0[1] * ch + v[1] * ch * su - n[1] * s * cu, wz = p0[2] * ch - n[2] * s * cu;
        to(wx / wz, wy / wz, i === 0);
      }
      return [phi, al];
    };
    const addUhpFunnel = (g, n, rhoUhp, showLevels) => {
      const [nx, ny, nz] = uhpRotN(G, n), a = nz - ny, b = nz + ny;
      const vTop = (G.y0 + 8) / G.S;
      const traceUhpCurve = (path, s) => {
        if (Math.abs(a) < 1e-3) {
          if (Math.abs(nx) < 1e-6) return;
          for (let i = 0; i <= 16; i++) {
            const v = (vTop * i) / 16, px = uhpLineX(G, nx, a, b, s, v), py = G.y0 - G.S * v;
            if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
          }
          return;
        }
        const sx = G.cx + G.S * (nx / a), sy = G.y0 - G.S * (s / a), rPx = (G.S * Math.sqrt(1 + s * s)) / Math.abs(a);
        if (sx + rPx < -10 || sx - rPx > W + 10) return;
        if (s <= 0) {
          path.moveTo(sx + rPx, G.y0);
          path.arc(sx, G.y0, rPx, 0, Math.PI, true);
        } else {
          const al = Math.atan(s);
          path.moveTo(sx + rPx * Math.cos(al), G.y0);
          if (a < 0) path.arc(sx, sy, rPx, -al, -(Math.PI - al), true);
          else path.arc(sx, sy, rPx, al, -(Math.PI + al), true);
        }
      };
      if (Math.abs(a) < 1e-3) {
        if (Math.abs(nx) >= 1e-6) {
          const edgeX = nx > 0 ? 0 : W;
          g.area.moveTo(edgeX, G.y0);
          for (let i = 0; i <= 16; i++) {
            const v = (vTop * i) / 16;
            g.area.lineTo(uhpLineX(G, nx, a, b, 0, v), G.y0 - G.S * v);
          }
          g.area.lineTo(edgeX, 0);
          g.area.closePath();
        }
      } else {
        const sx = G.cx + G.S * (nx / a), rPx = G.S / Math.abs(a);
        if (a < 0) {
          if (sx + rPx >= -10 && sx - rPx <= W + 10) {
            g.area.moveTo(sx + rPx, G.y0);
            g.area.arc(sx, G.y0, rPx, 0, Math.PI, true);
            g.area.closePath();
          }
        } else {
          g.area.moveTo(0, 0); g.area.lineTo(W, 0); g.area.lineTo(W, G.y0); g.area.lineTo(0, G.y0); g.area.closePath();
          if (sx + rPx >= -10 && sx - rPx <= W + 10) {
            g.area.moveTo(sx + rPx, G.y0);
            g.area.arc(sx, G.y0, rPx, 0, Math.PI, true);
            g.area.closePath();
          }
        }
      }
      traceUhpCurve(g.cuff, 0);
      if (showLevels) for (let j = 0; j < FUNNEL_LEVELS.length; j++) { traceUhpCurve(g.levels[j], Math.sinh(FUNNEL_LEVELS[j])); g.has[j] = true; }
    };
    for (const l of funnels) {
      const n = l.n;
      let rho, skip = false, showLevels = false;
      if (isUhp) {
        const [, ny, nz] = uhpRotN(G, n), a = nz - ny;
        rho = G.S / Math.max(1e-9, Math.abs(a));
        skip = a < 0 && rho < 1.5;
        showLevels = rho >= 30 || a >= 0;
      } else if (isKlein) {
        rho = Rpx / Math.max(1e-9, Math.hypot(n[0], n[1]));
        skip = rho < 1.5 && n[2] < 0;
        showLevels = rho >= 30 || n[2] >= 0;
      } else {
        rho = Rpx / Math.max(1e-9, Math.abs(n[2]));
        skip = rho < 1.5 && n[2] < 0;
        showLevels = rho >= 30 || n[2] >= 0;
      }
      if (skip) continue;
      let g = funnelArt.get(l.f);
      if (!g) funnelArt.set(l.f, (g = usedGL ? { best: null } : { area: new Path2D(), cuff: new Path2D(), levels: FUNNEL_LEVELS.map(() => new Path2D()), has: FUNNEL_LEVELS.map(() => false), best: null }));
      const p0 = unitPt([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]);
      if (!usedGL && !isFluid) {
        if (isUhp) {
          addUhpFunnel(g, n, rho, showLevels);
        } else {
          const fn = isKlein ? curveKlein : curveDisc;
          const [phi, al] = fn(g.area, n, 0, false);
          g.area.arc(cx, cy, Rpx + 2, -(phi - al), -(phi + al) + TAU, false);
          g.area.closePath();
          fn(g.cuff, n, 0, false);
          if (showLevels) for (let j = 0; j < FUNNEL_LEVELS.length; j++) { fn(g.levels[j], n, Math.sinh(FUNNEL_LEVELS[j]), false); g.has[j] = true; }
        }
      }
      // (the funnel's name stands in its largest copy: the one the middle is in, or whose cuff passes nearest)
      // (of two equally near, as on a symmetric shape: the upper one, then the one further left, whatever order the list comes in)
      const was = g.best;
      if (!was || (Math.abs(n[2] - was.n[2]) > 1e-7 * (1 + Math.abs(n[2])) ? n[2] > was.n[2] : Math.abs(p0[1] - was.p0[1]) > 1e-6 * (1 + p0[2]) ? p0[1] > was.p0[1] : p0[0] < was.p0[0])) g.best = { n, p0, rho, openInf: isUhp && (n[2] - (G.sinA * n[0] + G.cosA * n[1]) >= 0) };
    }
    if (!usedGL && !isFluid) for (const [f, g] of funnelArt) {
      const on = selC.has(f);
      ctx.fillStyle = o.colors[f];
      ctx.globalAlpha = (dark ? 0.16 : 0.1) * (on ? 2 : 1); ctx.fill(g.area);
      ctx.strokeStyle = o.colors[f]; ctx.lineWidth = 1;
      for (let j = 0; j < g.levels.length; j++) { if (!g.has[j]) continue; ctx.globalAlpha = (dark ? 0.5 : 0.42) * Math.pow(0.74, j); ctx.stroke(g.levels[j]); }
      ctx.globalAlpha = 1;
    }
    return funnelArt;
  }

  // ---- Euclidean frieze open-band tint outside |y| > L/2 (when the lines shown carry l.open: the tint goes with the
  // dashed edge it lies beyond, as in the other renderer, which is given the same list: with the marks off neither is
  // drawn, whichever of the two draws the frame)
  function paintFriezeTint(ctx, p) {
    const { o, W, H, cx, cy, scaleE, dark, isFluid, over, usedGL, linesShown } = p;
    if (usedGL || o.kind !== 'E' || over || isFluid || !linesShown || !linesShown.length) return;
    let hasOpenTint = false;
    const big = Math.hypot(W, H) / scaleE + 4;
    for (const l of linesShown) {
      if (!l.open || !l.p || !l.t) continue;
      if (!hasOpenTint) {
        ctx.fillStyle = dark ? 'rgba(90,140,145,0.11)' : 'rgba(0,114,178,0.065)';
        hasOpenTint = true;
      }
      const tx0 = l.t[0], ty0 = l.t[1], nx0 = -ty0, ny0 = tx0;
      // Outward normal points away from strip center (0,0) in line's side or use sign of dot(p, n)
      const side = l.p[0] * nx0 + l.p[1] * ny0 >= 0 ? 1 : -1;
      const ox = side * nx0 * big, oy = side * ny0 * big;
      const ax = cx + scaleE * (l.p[0] - tx0 * big), ay = cy - scaleE * (l.p[1] - ty0 * big);
      const bx = cx + scaleE * (l.p[0] + tx0 * big), by = cy - scaleE * (l.p[1] + ty0 * big);
      const cx1 = cx + scaleE * (l.p[0] + tx0 * big + ox), cy1 = cy - scaleE * (l.p[1] + ty0 * big + oy);
      const dx1 = cx + scaleE * (l.p[0] - tx0 * big + ox), dy1 = cy - scaleE * (l.p[1] - ty0 * big + oy);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx1, cy1); ctx.lineTo(dx1, dy1); ctx.closePath();
      ctx.fill();
    }
  }

  // ---- the plain print: a pinwheel of commas round every copy of every cone point (o.commas), one fill per cone point
  // (a print of motifs.js gives each feature's figures a dark edge besides, o.commas.under: the same figures a little
  // larger, in the feature's colour darkened, painted first and under them all)
  function paintCommas(ctx, p) {
    const { o, G, W, H, cx, cy, scaleE, isUhp, isKlein, dark, edge, isFluid, over, usedGL, glCommas, sc, n, byF, selC, commaStats } = p;
    if (!o.commas || isFluid || (usedGL && glCommas)) return;
    const isHypC = o.kind === 'H';
    for (let f = n - 1; f >= 0; f--) {
      const fillPolys = o.commas.polys[f], C = o.commas.frames[f], size = o.commas.size[f];
      if (!fillPolys || !C) continue;
      const underPolys = !over && o.commas.under && o.commas.under[f] && o.commas.under[f].length ? o.commas.under[f] : null;
      for (let layer = underPolys ? 0 : 1; layer < 2; layer++) {
        const polys = layer ? fillPolys : underPolys, path = new Path2D();
        const list = (o.commas.usesRims && o.commas.usesRims[f] && sc.rims) ? sc.rims.filter((r) => r.f === f) : byF[f];
        if (!list.length) break;
        const C0 = C[0], C1 = C[1], C2 = C[2], C3 = C[3], C4 = C[4], C5 = C[5], C6 = C[6], C7 = C[7], C8 = C[8];
        const pre = new Array(polys.length);
        let euMaxR = 0;
        for (let pi = 0; pi < polys.length; pi++) {
          const poly = polys[pi], mAll = poly.length;
          const allPts = new Float64Array(mAll * 3);
          for (let j = 0; j < mAll; j++) {
            const q = poly[j], q0 = q[0], q1 = q[1], q2 = q[2];
            const rx = C0 * q0 + C1 * q1 + C2 * q2, ry = C3 * q0 + C4 * q1 + C5 * q2, rz = C6 * q0 + C7 * q1 + C8 * q2;
            allPts[3 * j] = rx; allPts[3 * j + 1] = ry; allPts[3 * j + 2] = rz;
            if (!isHypC) { const rr = Math.hypot(rx, ry); if (rr > euMaxR) euMaxR = rr; }
          }
          const keep = roundKeep(poly, isHypC), mKeep = keep.length;
          const keepPts = new Float64Array(mKeep * 3);
          for (let j = 0; j < mKeep; j++) {
            const idx3 = 3 * keep[j];
            keepPts[3 * j] = allPts[idx3]; keepPts[3 * j + 1] = allPts[idx3 + 1]; keepPts[3 * j + 2] = allPts[idx3 + 2];
          }
          pre[pi] = { allPts, mAll, keepPts, mKeep };
        }
        const euPad = isHypC ? 0 : scaleE * euMaxR + 12;
        for (const c of list) {
          let k;
          if (isHypC) {
            projectInto(G, c.p, _proj);
            const cx0 = _proj[0], cy0 = _proj[1];
            k = _proj[2];
            if (isUhp) {
              const pad = Math.min(320, Math.max(40, k * size * 2));
              if (cx0 < -pad || cx0 > W + pad || cy0 < -pad || cy0 > G.y0 + pad) continue;
            }
          } else {
            k = scaleE;
            const tx0 = cx + k * c.T[2], ty0 = cy - k * c.T[5];
            if (tx0 + euPad < 0 || tx0 - euPad > W || ty0 + euPad < 0 || ty0 - euPad > H) continue;
          }
          if (k * size < 1.4 || (over && !selC.has(f))) continue; // a speck: its dot will do (over the pane: only the chosen ones, as outlines)
          const T = c.T, T0 = T[0], T1 = T[1], T2 = T[2], T3 = T[3], T4 = T[4], T5 = T[5], T6 = T[6], T7 = T[7], T8 = T[8];
          const step = k * size < 9 ? 3 : 1, round = k * size >= COMMA_ROUND_PX;
          if (layer) { if (round) commaStats.round += polys.length; else commaStats.plain += polys.length; }
          for (let pi = 0; pi < pre.length; pi++) {
            const pr = pre[pi];
            const pts = round ? pr.keepPts : pr.allPts, m = round ? pr.mKeep : pr.mAll;
            let x0 = 0, y0 = 0, mx0 = 0, my0 = 0, lx = 0, ly = 0;
            let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
            for (let j = 0; j < m; j += step) {
              const j3 = 3 * j, q0 = pts[j3], q1 = pts[j3 + 1], q2 = pts[j3 + 2];
              const x = T0 * q0 + T1 * q1 + T2 * q2, y = T3 * q0 + T4 * q1 + T5 * q2, z = T6 * q0 + T7 * q1 + T8 * q2;
              let px, py;
              if (!isHypC) {
                px = cx + scaleE * x; py = cy - scaleE * y;
              } else if (isUhp) {
                const rx = G.cosA * x - G.sinA * y, ry = G.sinA * x + G.cosA * y, pk = G.S / Math.max(1e-9, z - ry);
                px = G.cx + pk * rx; py = G.y0 - pk;
              } else if (isKlein) {
                const invZ = 1 / Math.max(1, z);
                px = G.cx + G.Rpx * x * invZ; py = G.cy - G.Rpx * y * invZ;
              } else {
                const pk = G.Rpx / (1 + z);
                px = G.cx + pk * x; py = G.cy - pk * y;
              }
              if (layer && Number.isFinite(px) && Number.isFinite(py)) {
                if (px < minX) minX = px;
                if (px > maxX) maxX = px;
                if (py < minY) minY = py;
                if (py > maxY) maxY = py;
              }
              if (round) {
                // (from the middle of the side before this point to the middle of the side after it, bent towards the point)
                if (j === 0) { x0 = px; y0 = py; }
                else if (j === 1) { mx0 = (lx + px) / 2; my0 = (ly + py) / 2; path.moveTo(mx0, my0); }
                else path.quadraticCurveTo(lx, ly, (lx + px) / 2, (ly + py) / 2);
                lx = px; ly = py;
              } else if (j === 0) path.moveTo(px, py); else path.lineTo(px, py);
            }
            if (layer && maxX > 0 && minX < W && maxY > 0 && minY < H) {
              const spanFrac = Math.max(maxX - minX, maxY - minY) / Math.max(1, Math.min(W, H));
              if (spanFrac > (commaStats.maxSpanFrac || 0)) commaStats.maxSpanFrac = spanFrac;
            }
            if (round) { path.quadraticCurveTo(lx, ly, (lx + x0) / 2, (ly + y0) / 2); path.quadraticCurveTo(x0, y0, mx0, my0); }
            path.closePath();
          }
        }
        if (!layer) { ctx.fillStyle = mixHex(o.colors[f], edge, 0.62); ctx.fill(path); continue; }
        if (selC.has(f)) { ctx.strokeStyle = dark ? 'rgba(255,214,64,0.95)' : 'rgba(255,196,0,0.98)'; ctx.lineWidth = over ? 3.2 : 5; ctx.stroke(path); }
        if (!over) { ctx.fillStyle = o.colors[f]; ctx.fill(path); }
      }
    }
  }

  // ---- the weave: bands along lines (o.weave: groups, the lowest first, each { color, lines: [{ n | p, t, half }] }).
  // A group's bands are one fill, with the dark of their edges under all of them: where two of a group cross
  // nothing says which is above. A later group lies over the earlier ones, edges and all.
  function paintWeave(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, isUhp, isKlein, dark, ground, edge, isFluid, over, usedGL, glWeave, funnels } = p;
    if (!o.weave || !o.weave.length || over || isFluid || (usedGL && glWeave)) return;

    const band = (l, half) => {
      const path = new Path2D();
      if (o.kind === 'H') {
        const n = l.n, ch = Math.cosh(half), sh = Math.sinh(half);
        if (isKlein) {
          const h = Math.hypot(n[0], n[1]), p0 = [(n[2] * n[0]) / h, (n[2] * n[1]) / h, h], v = [n[1] / h, -n[0] / h, 0];
          const N = Math.max(8, Math.min(48, Math.ceil((2 * Rpx / h) / 10)));
          for (let s = -1; s <= 1; s += 2) for (let i = 0; i <= N; i++) {
            const u = (s < 0 ? -0.5 + i / N : 0.5 - i / N) * Math.PI, cu = Math.cos(u), su = Math.sin(u);
            const wx = p0[0] * ch + v[0] * ch * su - s * n[0] * sh * cu, wy = p0[1] * ch + v[1] * ch * su - s * n[1] * sh * cu, wz = p0[2] * ch - s * n[2] * sh * cu;
            const px = cx + (Rpx * wx) / wz, py = cy - (Rpx * wy) / wz;
            if (s < 0 && i === 0) path.moveTo(px, py); else path.lineTo(px, py);
          }
        } else {
          // the two curves at the distance `half` from the line with normal n: p(t) cosh(half) +- n sinh(half)
          const p0 = unitPt([n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]]), v = mcross(n, p0), zmax = 2 / Math.max(1e-3, 3 / Rpx), tmax = Math.acosh(Math.max(1.0001, zmax / p0[2]));
          if (!(tmax > 0)) return null;
          const N = Math.max(8, Math.min(60, Math.round(tmax * 14)));
          let firstPt = true;
          for (let s = -1; s <= 1; s += 2) for (let i = 0; i <= N; i++) {
            const t = (s < 0 ? -1 + (2 * i) / N : 1 - (2 * i) / N) * tmax, a = Math.cosh(t), b = Math.sinh(t);
            _projV[0] = (p0[0] * a + v[0] * b) * ch - s * n[0] * sh;
            _projV[1] = (p0[1] * a + v[1] * b) * ch - s * n[1] * sh;
            _projV[2] = (p0[2] * a + v[2] * b) * ch - s * n[2] * sh;
            projectInto(G, _projV, _proj);
            if (firstPt) { path.moveTo(_proj[0], _proj[1]); firstPt = false; } else path.lineTo(_proj[0], _proj[1]);
          }
          path.closePath();
          return path;
        }
      } else if (l.a && l.b) {
        const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], dl = Math.hypot(dx, dy) || 1;
        const nx = -dy / dl, ny = dx / dl;
        const P = (q, b) => [cx + scaleE * (q[0] + nx * b), cy - scaleE * (q[1] + ny * b)];
        [P(l.a, half), P(l.b, half), P(l.b, -half), P(l.a, -half)].forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      } else {
        const big = Math.hypot(W, H) / scaleE, nx = -l.t[1], ny = l.t[0];
        const P = (a, b) => [cx + scaleE * (l.p[0] + l.t[0] * a + nx * b), cy - scaleE * (l.p[1] + l.t[1] * a + ny * b)];
        [P(-big, half), P(big, half), P(big, -half), P(-big, -half)].forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      }
      path.closePath();
      return path;
    };

    // (a band in the disc or the half-plane: the lune between its two curves, each an arc of a circle through the
    // line's two ends at infinity A and B, laid from A to B along one and back along the other. Two whole circles,
    // the inside of one less the inside of the other, cost the GPU their whole insides — hundreds of megapixels of
    // Skia stencil-and-cover on plain Weave, collapsing 22222 Play to 36–44 fps on Pixels and 139 ms on Intel!)
    const LUNE = 1;
    const arcIn = (x, y, r, sx, sy, ex, ey, inside) => {
      const s0 = Math.atan2(sy - y, sx - x), e0 = Math.atan2(ey - y, ex - x);
      let d = e0 - s0;
      if (d < 0) d += TAU;
      const m = s0 + d / 2, mx = x + r * Math.cos(m), my = y + r * Math.sin(m), cw = inside(mx, my);
      return { s0, e0, ccw: !cw, mx: cw ? mx : 2 * x - mx, my: cw ? my : 2 * y - my };
    };
    const lune = (path, x1, y1, r1, x2, y2, r2, ax, ay, bx, by, inside) => {
      const p1 = arcIn(x1, y1, r1, ax, ay, bx, by, inside), q1 = arcIn(x2, y2, r2, bx, by, ax, ay, inside);
      // (A, the middle of the first arc, B and the middle of the second, for the way round: as poly's)
      const ar = ax * p1.my - p1.mx * ay + p1.mx * by - bx * p1.my + bx * q1.my - q1.mx * by + q1.mx * ay - ax * q1.my;
      if ((ar >= 0) === (LUNE > 0)) {
        path.moveTo(ax, ay); path.arc(x1, y1, r1, p1.s0, p1.e0, p1.ccw); path.arc(x2, y2, r2, q1.s0, q1.e0, q1.ccw);
      } else {
        const p2 = arcIn(x2, y2, r2, ax, ay, bx, by, inside), q2 = arcIn(x1, y1, r1, bx, by, ax, ay, inside);
        path.moveTo(ax, ay); path.arc(x2, y2, r2, p2.s0, p2.e0, p2.ccw); path.arc(x1, y1, r1, q2.s0, q2.e0, q2.ccw);
      }
    };
    const inDisc = (x, y) => (x - cx) * (x - cx) + (y - cy) * (y - cy) < Rpx * Rpx, inUhp = (x, y) => y < G.y0;
    const useLune2D = !!flag('weave.lune2d');
    const lay = (path, slow, l, half) => {
      if (o.kind !== 'H') { const q = band(l, half); if (q) slow.push(q); return; }
      if (isKlein) {
        const n = l.n, ch = Math.cosh(half), sh = Math.sinh(half), h = Math.hypot(n[0], n[1]);
        const p0 = [(n[2] * n[0]) / h, (n[2] * n[1]) / h, h], v = [n[1] / h, -n[0] / h, 0];
        const N = Math.max(8, Math.min(48, Math.ceil((2 * Rpx / h) / 10)));
        for (let s = -1; s <= 1; s += 2) for (let i = 0; i <= N; i++) {
          const u = (s < 0 ? -0.5 + i / N : 0.5 - i / N) * Math.PI, cu = Math.cos(u), su = Math.sin(u);
          const wx = p0[0] * ch + v[0] * ch * su - s * n[0] * sh * cu, wy = p0[1] * ch + v[1] * ch * su - s * n[1] * sh * cu, wz = p0[2] * ch - s * n[2] * sh * cu;
          const px = cx + (Rpx * wx) / wz, py = cy - (Rpx * wy) / wz;
          if (s < 0 && i === 0) path.moveTo(px, py); else path.lineTo(px, py);
        }
        path.closePath();
        return;
      }
      if (isUhp) {
        const [nx, ny, nz] = uhpRotN(G, l.n), a = nz - ny, b = nz + ny, s = Math.sinh(half), ch = Math.cosh(half);
        const absA = Math.abs(a), rPx = absA > 1e-7 ? (G.S * ch) / absA : Infinity;
        if (rPx <= 8000) {
          const sx = G.cx + G.S * (nx / a);
          if (sx + rPx < -10 || sx - rPx > W + 10) return;
          const sy1 = G.y0 - G.S * (s / absA), sy2 = G.y0 + G.S * (s / absA);
          if (useLune2D) {
            const dy = sy1 - G.y0, dx = Math.sqrt(Math.max(0, rPx * rPx - dy * dy));
            lune(path, sx, sy1, rPx, sx, sy2, rPx, sx - dx, G.y0, sx + dx, G.y0, inUhp);
          } else {
            path.moveTo(sx + rPx, sy1); path.arc(sx, sy1, rPx, 0, TAU, false);
            path.moveTo(sx + rPx, sy2); path.arc(sx, sy2, rPx, 0, TAU, true);
          }
          return;
        }
        const vTop = (G.y0 + 8) / G.S, N = 14;
        for (let i = 0; i <= N; i++) {
          const v = (vTop * i) / N, px = uhpLineX(G, nx, a, b, s, v), py = G.y0 - G.S * v;
          if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
        }
        for (let i = N; i >= 0; i--) {
          const v = (vTop * i) / N, px = uhpLineX(G, nx, a, b, -s, v), py = G.y0 - G.S * v;
          path.lineTo(px, py);
        }
        path.closePath();
        return;
      }
      let n = l.n;
      if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
      const s = Math.sinh(half), ch = Math.cosh(half);
      if (n[2] - s < 0.03) { const q = band(l, half); if (q) slow.push(q); return; }
      const u = 1 / (n[2] + s), w = 1 / (n[2] - s);
      const x1 = cx + Rpx * n[0] * u, y1 = cy - Rpx * n[1] * u, r1 = Rpx * ch * u, x2 = cx + Rpx * n[0] * w, y2 = cy - Rpx * n[1] * w, r2 = Rpx * ch * w;
      if (useLune2D) {
        const mm = Math.hypot(n[0], n[1]), e0 = n[0] / mm, e1 = n[1] / mm, k0 = n[2] / mm, k1 = 1 / mm;
        const ax = k0 * e0 - k1 * e1, ay = k0 * e1 + k1 * e0, bx = k0 * e0 + k1 * e1, by = k0 * e1 - k1 * e0;
        lune(path, x1, y1, r1, x2, y2, r2, cx + Rpx * ax, cy - Rpx * ay, cx + Rpx * bx, cy - Rpx * by, inDisc);
      } else {
        path.moveTo(x1 + r1, y1); path.arc(x1, y1, r1, 0, TAU, false);
        path.moveTo(x2 + r2, y2); path.arc(x2, y2, r2, 0, TAU, true);
      }
    };
    const bandMinEff = BAND_MIN;
    // (a band too narrow to draw, or out of sight: left out)
    const tooThin = (l) => {
      if (o.kind !== 'H') return false;
      if (isUhp) {
        const [nx, ny, nz] = uhpRotN(G, l.n), a = nz - ny;
        if (Math.abs(a) > 1e-7) {
          // (the band's outer edge, a circle through the line's two feet, runs out to the radius times the cosh of
          // its width: a line that stands near upright has a band that widens upward, in sight while its foot is well
          // past the edge of the picture)
          const rc = 1 / Math.abs(a), uc = nx / a, ro = rc * Math.cosh(2.5 * l.half);
          if (2 * l.half * G.S * rc < bandMinEff) return true;
          if (G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20) return true;
        }
        return false;
      }
      if (isKlein) return 2 * l.half * Rpx < bandMinEff * Math.sqrt(1 + l.n[2] * l.n[2]);
      return 2 * l.half * Rpx < bandMinEff * (1 + Math.sqrt(1 + l.n[2] * l.n[2]));
    };

    if (o.woven) {
      paintKagomeWeave(ctx, p, { LUNE, lune, inDisc, inUhp, tooThin });
      return;
    }

    for (const g of o.weave) {
      const rim = new Path2D(), body = new Path2D(), rimSlow = [], bodySlow = [], glow = g.on ? new Path2D() : null, glowSlow = [];
      for (const l of g.lines) {
        if (!(l.half > 0)) continue;
        // (a band less than BAND_MIN wide where it is widest is left out)
        if (o.kind === 'H') {
          if (isUhp) {
            const [nx, ny, nz] = uhpRotN(G, l.n), a = nz - ny;
            if (Math.abs(a) > 1e-7) {
              // (as far out as the band's outer edge: tooThin, above)
              const rc = 1 / Math.abs(a), uc = nx / a, ro = rc * Math.cosh(2.5 * l.half);
              if (2 * l.half * G.S * rc < bandMinEff) continue;
              if (G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20) continue;
            }
          } else if (isKlein) {
            if (2 * l.half * Rpx < bandMinEff * Math.sqrt(1 + l.n[2] * l.n[2])) continue;
          } else {
            if (2 * l.half * Rpx < bandMinEff * (1 + Math.sqrt(1 + l.n[2] * l.n[2]))) continue;
          }
        }
        if (glow) lay(glow, glowSlow, l, l.half * 2.3 + (o.kind === 'H' ? 0 : 2 / scaleE));
        lay(rim, rimSlow, l, l.half * 1.34 + (o.kind === 'H' ? 0 : 0.55 / scaleE)); lay(body, bodySlow, l, l.half);
      }
      // (a band that is chosen: the glow of a chosen collar, under it)
      if (glow) { ctx.fillStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.fill(glow); for (const q of glowSlow) ctx.fill(q); }
      ctx.fillStyle = mixHex(g.color, edge, 0.62); ctx.fill(rim); for (const q of rimSlow) ctx.fill(q);
      ctx.fillStyle = g.color; ctx.fill(body); for (const q of bodySlow) ctx.fill(q);
    }
  }

  // ---- the Kagome weave (weaving.js kagomeOf): over and under by colour. The groups, bottom first, are painted
  // as a pile: each colour's ground-coloured halo first (it leaves a gap round the band in whatever lies below),
  // then its dark edges, then its bands. Where a colour lies over one painted after it (g.over) it is painted again
  // round each crossing, in cells (below). Nothing is clipped: on an Intel Mac Chrome's clips by the bands' paths
  // took longer on the GPU than all the rest of a frame (3333 fell from 60 frames a second to 30, 234567 to 10),
  // a clip's soft edge left a hairline across every band painted again within it, and another a faint outline in
  // every gap. (Under the weave lie only the ground and a funnel's tint. A funnel's cuff is itself a line of the
  // weave, and no band crosses it: its band has no halo, which would only cut a pale strip into the tint beyond.)
  // For the paths of a group to fill as one, every band and cell in them runs round the same way (LUNE): what is
  // laid point by point is turned so (poly), and so are the lunes of the disc and the half-plane (lune).
  function paintKagomeWeave(ctx, p, { LUNE, lune, inDisc, inUhp, tooThin }) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, isUhp, isKlein, dark, ground, edge, funnels } = p;
    const poly = (path, pts) => {
      let a = 0;
      for (let i = 0, n = pts.length; i < n; i++) { const pt = pts[i], q = pts[(i + 1) % n]; a += pt[0] * q[1] - q[0] * pt[1]; }
      const fwd = (a >= 0) === (LUNE > 0), n = pts.length;
      for (let i = 0; i < n; i++) { const pt = pts[fwd ? i : n - 1 - i]; if (i) path.lineTo(pt[0], pt[1]); else path.moveTo(pt[0], pt[1]); }
      path.closePath();
    };
    // (a band point by point: the two curves at the distance `half` from the line, out to the edge of the picture)
    const ptsOf = (l, half) => {
      const pts = [];
      if (o.kind !== 'H') {
        const big = Math.hypot(W, H) / scaleE, nx = -l.t[1], ny = l.t[0];
        const P = (a, b) => [cx + scaleE * (l.p[0] + l.t[0] * a + nx * b), cy - scaleE * (l.p[1] + l.t[1] * a + ny * b)];
        return [P(-big, half), P(big, half), P(big, -half), P(-big, -half)];
      }
      const n = l.n, ch = Math.cosh(half), sh = Math.sinh(half);
      if (isKlein || isUhp) {
        const h = Math.hypot(n[0], n[1]), p0 = [(n[2] * n[0]) / h, (n[2] * n[1]) / h, h], v = [n[1] / h, -n[0] / h, 0];
        const N = Math.max(10, Math.min(64, Math.ceil((2 * Rpx / h) / 10)));
        for (let s = -1; s <= 1; s += 2) for (let i = 0; i <= N; i++) {
          // (the ideal ends of the curve, approached along it: u from -pi/2 to pi/2 runs the whole curve)
          const u = (s < 0 ? -0.5 + i / N : 0.5 - i / N) * Math.PI * 0.999, cu = Math.cos(u), su = Math.sin(u);
          const wx = p0[0] * ch + v[0] * ch * su - s * n[0] * sh * cu, wy = p0[1] * ch + v[1] * ch * su - s * n[1] * sh * cu, wz = p0[2] * ch - s * n[2] * sh * cu;
          if (isKlein) pts.push([cx + (Rpx * wx) / wz, cy - (Rpx * wy) / wz]);
          else {
            _projV[0] = wx / cu; _projV[1] = wy / cu; _projV[2] = wz / cu;
            projectInto(G, _projV, _proj);
            if (Number.isFinite(_proj[0] + _proj[1])) pts.push([Math.max(-4 * W, Math.min(5 * W, _proj[0])), Math.min(G.y0 + 2, Math.max(-4 * H, _proj[1]))]);
          }
        }
        return pts;
      }
      let nn = n;
      if (nn[2] < 0) nn = [-nn[0], -nn[1], -nn[2]];
      const p0 = unitPt([nn[2] * nn[0], nn[2] * nn[1], 1 + nn[2] * nn[2]]), v = mcross(nn, p0), zmax = 2 / Math.max(1e-3, 3 / Rpx), tmax = Math.acosh(Math.max(1.0001, zmax / p0[2]));
      if (!(tmax > 0)) return pts;
      const N = Math.max(8, Math.min(60, Math.round(tmax * 14)));
      for (let s = -1; s <= 1; s += 2) for (let i = 0; i <= N; i++) {
        const t = (s < 0 ? -1 + (2 * i) / N : 1 - (2 * i) / N) * tmax, a = Math.cosh(t), b = Math.sinh(t);
        _projV[0] = (p0[0] * a + v[0] * b) * ch - s * nn[0] * sh;
        _projV[1] = (p0[1] * a + v[1] * b) * ch - s * nn[1] * sh;
        _projV[2] = (p0[2] * a + v[2] * b) * ch - s * nn[2] * sh;
        projectInto(G, _projV, _proj);
        pts.push([_proj[0], _proj[1]]);
      }
      return pts;
    };
    const layW = (path, l, half) => {
      if (o.kind === 'H' && isKlein) {
        // (in the Klein disc the points within `half` of a line are the inside of an ellipse, inscribed in the rim
        // where the line meets it: centred on the line's normal, u0 from the middle, its half-axes a across the
        // line and b along it)
        const n = l.n, s = Math.sinh(half), ch = Math.cosh(half), hh = n[0] * n[0] + n[1] * n[1], h = Math.sqrt(hh), k = hh + s * s;
        if (!(h > 1e-9)) return;
        const ex = n[0] / h, ey = n[1] / h, u0 = (h * n[2]) / k, A = (Rpx * s * ch) / k, B = (Rpx * ch) / Math.sqrt(k);
        const x0 = cx + Rpx * u0 * ex, y0 = cy - Rpx * u0 * ey, rot = Math.atan2(-ey, ex);
        path.moveTo(x0 + A * Math.cos(rot), y0 + A * Math.sin(rot));
        path.ellipse(x0, y0, A, B, rot, 0, TAU, true);
        return;
      }
      if (o.kind === 'H') {
        if (isUhp) {
          const [nx, ny, nz] = uhpRotN(G, l.n), a = nz - ny, s = Math.sinh(half), ch = Math.cosh(half);
          const absA = Math.abs(a), rPx = absA > 1e-7 ? (G.S * ch) / absA : Infinity;
          if (rPx <= 8000) {
            const sx = G.cx + G.S * (nx / a);
            if (sx + rPx < -10 || sx - rPx > W + 10) return;
            const sy1 = G.y0 - G.S * (s / absA), sy2 = G.y0 + G.S * (s / absA), dy = sy1 - G.y0, dx = Math.sqrt(Math.max(0, rPx * rPx - dy * dy));
            lune(path, sx, sy1, rPx, sx, sy2, rPx, sx - dx, G.y0, sx + dx, G.y0, inUhp);
            return;
          }
        } else {
          let n = l.n;
          if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
          const s = Math.sinh(half), ch = Math.cosh(half);
          if (n[2] - s >= 0.03) {
            const u = 1 / (n[2] + s), w = 1 / (n[2] - s);
            const x1 = cx + Rpx * n[0] * u, y1 = cy - Rpx * n[1] * u, r1 = Rpx * ch * u, x2 = cx + Rpx * n[0] * w, y2 = cy - Rpx * n[1] * w, r2 = Rpx * ch * w;
            // (the line's ends at infinity: z . (n0, n1) = n2 on the rim)
            const mm = Math.hypot(n[0], n[1]), e0 = n[0] / mm, e1 = n[1] / mm, k0 = n[2] / mm, k1 = 1 / mm;
            const ax = k0 * e0 - k1 * e1, ay = k0 * e1 + k1 * e0, bx = k0 * e0 + k1 * e1, by = k0 * e1 - k1 * e0;
            lune(path, x1, y1, r1, x2, y2, r2, cx + Rpx * ax, cy - Rpx * ay, cx + Rpx * bx, cy - Rpx * by, inDisc);
            return;
          }
        }
      }
      const pts = ptsOf(l, half);
      if (pts.length >= 3) poly(path, pts);
    };
    const E0 = o.kind === 'H' ? 0 : 0.55 / scaleE, GAP = o.gap || 0.5;
    const P = o.weave.map((g) => ({ g, halo: new Path2D(), rim: new Path2D(), body: new Path2D(), glow: g.on ? new Path2D() : null, any: false, ls: [] }));
    const hyp = o.kind === 'H';
    let cmax = 0, nls = 0;
    const cuffs = hyp && funnels ? funnels.map((f) => { const k = 1 / Math.sqrt(Math.max(1e-300, mdot(f.n, f.n))); return [f.n[0] * k, f.n[1] * k, f.n[2] * k]; }) : [];
    const onCuff = (n) => { for (const c of cuffs) if (Math.abs(Math.abs(mdot(n, c)) - 1) < 1e-6) return true; return false; };
    for (let gi = 0; gi < P.length; gi++) {
      const q = P[gi];
      for (const l of q.g.lines) {
        if (!(l.half > 0) || tooThin(l)) continue;
        const rim = l.half * 1.34 + E0, halo = rim + l.half * GAP + (hyp ? 0 : 0.6 / scaleE);
        if (q.glow) layW(q.glow, l, l.half * 2.3 + (hyp ? 0 : 2 / scaleE));
        if (!q.g.on) {
          // (each band's line for the cells below: its unit normal n, <x, n> = 0 on it; in the plane the normal
          // and the offset, n = (m0, m1, offset), and a point as (x, y, 1))
          let n;
          if (hyp) { const v = l.n, k = 1 / Math.sqrt(Math.max(1e-300, mdot(v, v))); n = [v[0] * k, v[1] * k, v[2] * k]; }
          else { const m0 = -l.t[1], m1 = l.t[0]; n = [m0, m1, m0 * l.p[0] + m1 * l.p[1]]; }
          if (!(cuffs.length && onCuff(n))) layW(q.halo, l, halo);
          q.ls.push({ half: l.half, rim, halo, id: q.ls.length, gi, g: nls++, n, n0: n[0], n1: n[1], n2: n[2] });
          if (halo > cmax) cmax = halo;
        }
        layW(q.rim, l, rim); layW(q.body, l, l.half); q.any = true;
      }
    }
    const paint = (q, rim = q.rim, body = q.body) => { ctx.fillStyle = mixHex(q.g.color, edge, 0.62); ctx.fill(rim); ctx.fillStyle = q.g.color; ctx.fill(body); };
    let below = false;
    for (const q of P) {
      if (q.g.on || !q.any) continue;
      if (below) { ctx.fillStyle = ground; ctx.fill(q.halo); }
      paint(q);
      below = true;
    }
    // ---- the cells. Where a colour lies over one painted after it, it is painted again round each crossing: its
    // halo (ground, which cuts the gap in the band under it), its dark edge and its band, each as far along it as
    // the halo of the band under it reaches, the edge half a pixel further and the band a pixel, so that the soft
    // end of each falls on what the next lays down and the last on the band's own colour: no seam. A cell is the
    // part of a band within a distance of the other band's line: in the plane a parallelogram, in the hyperbolic
    // plane four arcs of equidistant curves, laid point by point. A band of a third colour that passes through a
    // cell, and should lie over it, is painted again after the cells, as a coat (below): three colours in one order
    // come out right at every point. Three that stand in a ring have no right order, and there the cell lies over
    // the third band within the halo of the band under the cell: one crossing drawn the wrong way, that looks like
    // any other. (Cells that ran on to 1.15 and 1.3 times that halo, and third bands painted again as far round
    // their own crossing but left out where a band over them came through, put the wrong colour on top at 21 of
    // 66,445 points six pixels apart on 14 surfaces, where this puts it at none; tools/check.mjs reads eight of
    // them so. Ordering each crossing's own neighbourhood instead, the order that breaks fewest of its crossings,
    // drew 16 of 101 crossings the wrong way on 33333 and 15 of 81 on 44444.)
    const NP = P.length, OV = new Uint8Array(NP * NP);
    for (let i = 0; i < NP; i++) for (const j of P[i].g.over || []) if (j < NP) OV[i * NP + j] = 1;
    for (let i = 0; i < NP; i++) for (let j = i + 1; j < NP; j++) if (!OV[i * NP + j]) OV[j * NP + i] = 1;
    // (for each colour the bands of the colours that lie over it)
    const ups = P.map((q, i) => {
      const L = [];
      for (let s = 0; s < NP; s++) if (s !== i && OV[s * NP + i] && !P[s].g.on && P[s].any) for (const c of P[s].ls) L.push(c);
      return L;
    });
    // (the same normals one after another, and each colour's own, for the long scans below)
    const flat3 = (L) => { const A = new Float64Array(3 * L.length); for (let k = 0; k < L.length; k++) { const c = L[k]; A[3 * k] = c.n0; A[3 * k + 1] = c.n1; A[3 * k + 2] = c.n2; } return A; };
    const ups3 = ups.map(flat3), ls3 = P.map((q) => flat3(q.ls));
    // (how far along a line a strip of half-width w across it runs, from where the two meet)
    const farOf = (w, sin) => (hyp ? Math.asinh(Math.sinh(w) / Math.max(1e-6, sin)) : w / Math.max(1e-6, sin));
    // (where lines a and b meet, and what their cells are laid from, with the pixels to a unit there; null if they
    // do not, or a cell there of half-widths wa and wb would be out of sight or less than a pixel across)
    const frameOf = (a, b, wa, wb) => {
      const na = a.n, nb = b.n;
      if (hyp) {
        const g = na[0] * nb[0] + na[1] * nb[1] - na[2] * nb[2], den = 1 - g * g;
        if (!(den > 1e-12)) return null;
        const c0 = na[1] * nb[2] - na[2] * nb[1], c1 = na[2] * nb[0] - na[0] * nb[2], c2 = -(na[0] * nb[1] - na[1] * nb[0]);
        const cc = -(c0 * c0 + c1 * c1 - c2 * c2);
        if (!(cc > 0)) return null;
        const sc = c2 < 0 ? -1 : 1, k = sc / Math.sqrt(cc);
        _projV[0] = c0 * k; _projV[1] = c1 * k; _projV[2] = c2 * k;
        projectInto(G, _projV, _proj);
        const sin = Math.sqrt(den), px = (_proj[2] * (wa + wb)) / sin, m = 2 * px + 4;
        if (!(px > 1) || !(_proj[0] > -m && _proj[0] < W + m && _proj[1] > -m && _proj[1] < H + m)) return null;
        return { X: [_projV[0], _projV[1], _projV[2]], na, nb, g, den, id: 1 / den, c: [c0, c1, c2], cc, sc, k, sin, px, ppu: _proj[2] };
      }
      const det = na[0] * nb[1] - na[1] * nb[0];
      if (!(Math.abs(det) > 1e-9)) return null;
      const x0 = (na[2] * nb[1] - na[1] * nb[2]) / det, y0 = (na[0] * nb[2] - nb[0] * na[2]) / det;
      const sin = Math.abs(det), px = (scaleE * (wa + wb)) / sin, m = 2 * px + 4, sx = cx + scaleE * x0, sy = cy - scaleE * y0;
      if (!(sx > -m && sx < W + m && sy > -m && sy < H + m)) return null;
      return { X: [x0, y0, 1], na, nb, det, sin, px, ppu: scaleE };
    };
    const buf = kagomeBuf, y3 = kagomeY3;
    let nb = 0;
    // (a point of the hyperboloid on the screen, into buf at nb: the Poincare disc's here, without making an array a
    // point, the others' by chart.js projectInto)
    const DISC = hyp && G.chartId !== 1 && G.chartId !== 2, GR = G.Rpx, GX = G.cx, GY = G.cy;
    const put2 = (x0, x1, x2) => {
      if (DISC) { const k = GR / (1 + x2); buf[nb++] = GX + k * x0; buf[nb++] = GY - k * x1; return; }
      y3[0] = x0; y3[1] = x1; y3[2] = x2;
      projectInto(G, y3, _proj);
      buf[nb++] = _proj[0]; buf[nb++] = _proj[1];
    };
    const at = (F, u, v) => {
      const { na, nb: mb, g, id, c, k } = F, al = (u - g * v) * id, be = (v - g * u) * id;
      const ga = k * Math.sqrt(Math.max(0, 1 + al * al + be * be + 2 * al * be * g));
      put2(al * na[0] + be * mb[0] + ga * c[0], al * na[1] + be * mb[1] + ga * c[1], al * na[2] + be * mb[2] + ga * c[2]);
    };
    // (how many pieces keep a curve within a fifth of a pixel of the straight cuts that stand for it, from how far
    // its middle stands off the cut through its ends, in pixels)
    const piecesFor = (bend) => (bend < 0.2 ? 1 : bend < 0.8 ? 2 : bend < 3.2 ? 4 : bend < 12.8 ? 8 : 16);
    const bendOf = (i, j, k) => Math.hypot(buf[2 * j] - 0.5 * (buf[2 * i] + buf[2 * k]), buf[2 * j + 1] - 0.5 * (buf[2 * i + 1] + buf[2 * k + 1]));
    // (for a cell of half-width wa whose layers end from wi to wb, into PC: the pieces of its long sides, and of
    // its ends, which lie along the equidistant curves of the other line; at a crossing at a small angle an end
    // runs far along the band. The ends are measured on the innermost curve and the outermost: where a pixel is
    // more than the halo, near the rim, the two bend differently)
    const PC = { side: 1, ends: 1 };
    const pieces = (F, wa, wb, wi) => {
      const U = Math.sinh(wa), V = Math.sinh(wb), Vi = Math.sinh(wi);
      nb = 0; at(F, U, -V); at(F, U, 0); at(F, U, V); at(F, 0, V); at(F, -U, V); at(F, -U, 0); at(F, -U, -V); at(F, 0, -V);
      at(F, U, Vi); at(F, 0, Vi); at(F, -U, Vi); at(F, -U, -Vi); at(F, 0, -Vi); at(F, U, -Vi);
      PC.side = piecesFor(Math.max(bendOf(0, 1, 2), bendOf(4, 5, 6)));
      PC.ends = piecesFor(Math.max(bendOf(2, 3, 4), bendOf(6, 7, 0), bendOf(8, 9, 10), bendOf(11, 12, 13)));
      return PC;
    };
    const layCell = (path, F, wa, wb, side, ends = 1) => {
      nb = 0;
      if (hyp) {
        const U = Math.sinh(wa), V = Math.sinh(wb);
        for (let i = 0; i <= side; i++) at(F, U, -V + (2 * V * i) / side);
        for (let k = 1; k < ends; k++) at(F, U - (2 * U * k) / ends, V);
        for (let i = 0; i <= side; i++) at(F, -U, V - (2 * V * i) / side);
        for (let k = 1; k < ends; k++) at(F, -U + (2 * U * k) / ends, -V);
      } else {
        const { na, nb: mb, det } = F;
        for (const [u, v] of [[wa, -wb], [wa, wb], [-wa, wb], [-wa, -wb]]) {
          const ca = na[2] + u, cb = mb[2] + v, x = (ca * mb[1] - na[1] * cb) / det, y = (na[0] * cb - mb[0] * ca) / det;
          buf[nb++] = cx + scaleE * x; buf[nb++] = cy - scaleE * y;
        }
      }
      const n = nb >> 1;
      let ar = 0;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; ar += buf[2 * i] * buf[2 * j + 1] - buf[2 * j] * buf[2 * i + 1]; }
      if (!Number.isFinite(ar)) return;
      const fwd = (ar >= 0) === (LUNE > 0);
      for (let i = 0; i < n; i++) { const k = fwd ? i : n - 1 - i; if (i) path.lineTo(buf[2 * k], buf[2 * k + 1]); else path.moveTo(buf[2 * k], buf[2 * k + 1]); }
    };
    // (the cells and coats of each colour: a path each for halo, edge and band, filled at the end)
    const cells = new Map();
    const cellOf = (k) => {
      let c = cells.get(k);
      if (!c) cells.set(k, (c = { halo: new Path2D(), rim: new Path2D(), body: new Path2D() }));
      return c;
    };
    // (a cell or a coat as a polygon in scratch arrays, a point as x0 x1 x2: <x, na> = u and <x, nb> = v at its
    // corners, and in the hyperbolic plane between them along its sides; with the strips of lines cut out of
    // it, the pieces left laid as layCell lays a cell. Nothing is made anew for a frame; 200 points a polygon, where a
    // cell has 64 at most and each cut along a curve adds 17)
    const PB = kagomePB, pbuf = (k) => PB[k] || (PB[k] = new Float64Array(3 * 200));
    const ptInto = (F, u, v, A, j) => {
      if (hyp) {
        const { na, nb: mb, g, id, c, k } = F, al = (u - g * v) * id, be = (v - g * u) * id;
        const ga = k * Math.sqrt(Math.max(0, 1 + al * al + be * be + 2 * al * be * g));
        A[j] = al * na[0] + be * mb[0] + ga * c[0]; A[j + 1] = al * na[1] + be * mb[1] + ga * c[1]; A[j + 2] = al * na[2] + be * mb[2] + ga * c[2];
      } else {
        const { na, nb: mb, det } = F, ca = na[2] + u, cb = mb[2] + v;
        A[j] = (ca * mb[1] - na[1] * cb) / det; A[j + 1] = (na[0] * cb - mb[0] * ca) / det; A[j + 2] = 1;
      }
    };
    // (the part of the cell with v from v0 to v1, sinh of the distance from b in the hyperbolic plane and the distance
    // itself in the plane; basePoly the whole of it)
    const polyV = (F, wa, v0, v1, side, A, ends) => {
      const U = hyp ? Math.sinh(wa) : wa;
      if (!hyp) { ptInto(F, U, v0, A, 0); ptInto(F, U, v1, A, 3); ptInto(F, -U, v1, A, 6); ptInto(F, -U, v0, A, 9); return 4; }
      let n = 0;
      for (let i = 0; i <= side; i++) ptInto(F, U, v0 + ((v1 - v0) * i) / side, A, 3 * n++);
      for (let k = 1; k < ends; k++) ptInto(F, U - (2 * U * k) / ends, v1, A, 3 * n++);
      for (let i = 0; i <= side; i++) ptInto(F, -U, v1 - ((v1 - v0) * i) / side, A, 3 * n++);
      for (let k = 1; k < ends; k++) ptInto(F, -U + (2 * U * k) / ends, v0, A, 3 * n++);
      return n;
    };
    const basePoly = (F, wa, wb, side, A, ends = 1) => {
      const V = hyp ? Math.sinh(wb) : wb;
      return polyV(F, wa, -V, V, side, A, ends);
    };
    // (the points of the curve <x, e> = s strictly between the point at B[i1] and x0 x1 x2, both on it, appended to B
    // from m: as many as keep the cuts between them within a fifth of a pixel of the curve. Each end is moved onto
    // the line e, <x, e> = 0, along its normal, and the points between come back from the line between those two)
    const follow = (B, i1, x0, x1, x2, e, s, m) => {
      const p0 = B[3 * i1], p1 = B[3 * i1 + 1], p2 = B[3 * i1 + 2];
      const s1 = p0 * e.n0 + p1 * e.n1 - p2 * e.n2, s2 = x0 * e.n0 + x1 * e.n1 - x2 * e.n2, k1 = 1 / Math.sqrt(1 + s1 * s1), k2 = 1 / Math.sqrt(1 + s2 * s2);
      const a0 = (p0 - s1 * e.n0) * k1, a1 = (p1 - s1 * e.n1) * k1, a2 = (p2 - s1 * e.n2) * k1;
      const d0 = (x0 - s2 * e.n0) * k2 - a0, d1 = (x1 - s2 * e.n1) * k2 - a1, d2 = (x2 - s2 * e.n2) * k2 - a2, r = Math.sqrt(1 + s * s);
      const put = (t, j) => {
        const y0 = a0 + t * d0, y1 = a1 + t * d1, y2 = a2 + t * d2, k = r / Math.sqrt(Math.max(1e-300, y2 * y2 - y0 * y0 - y1 * y1));
        B[j] = s * e.n0 + k * y0; B[j + 1] = s * e.n1 + k * y1; B[j + 2] = s * e.n2 + k * y2;
      };
      if (m > 196) return m;
      put(0.5, 3 * m);
      nb = 0; put2(p0, p1, p2); put2(B[3 * m], B[3 * m + 1], B[3 * m + 2]); put2(x0, x1, x2);
      const N = piecesFor(bendOf(0, 1, 2));
      for (let j = 1; j < N && m < 197; j++) { put(j / N, 3 * m); m++; }
      return m;
    };
    // (what of the polygon in A, n points, lies where sg <x, e> <= S: into B, and how many points. Begun at a point
    // that is kept, so that each stretch cut off ends within the round; in the hyperbolic plane the cut follows the
    // curve <x, e> = sg S)
    const clipInto = (A, n, e, sg, S, B) => {
      let k0 = -1;
      for (let k = 0; k < n; k++) if (sg * (A[3 * k] * e.n0 + A[3 * k + 1] * e.n1 - A[3 * k + 2] * e.n2) - S <= 0) { k0 = k; break; }
      if (k0 < 0) return 0;
      let m = 0, ex = -1;
      for (let i = 0; i < n && m < 198; i++) {
        const k = (k0 + i) % n, pt = 3 * k, r = 3 * ((k + 1) % n);
        const fp = sg * (A[pt] * e.n0 + A[pt + 1] * e.n1 - A[pt + 2] * e.n2) - S, fr = sg * (A[r] * e.n0 + A[r + 1] * e.n1 - A[r + 2] * e.n2) - S;
        if (fp <= 0) { B[3 * m] = A[pt]; B[3 * m + 1] = A[pt + 1]; B[3 * m + 2] = A[pt + 2]; m++; }
        if ((fp <= 0) !== (fr <= 0)) {
          const t = fp / (fp - fr);
          let x0 = A[pt] + t * (A[r] - A[pt]), x1 = A[pt + 1] + t * (A[r + 1] - A[pt + 1]), x2 = A[pt + 2] + t * (A[r + 2] - A[pt + 2]);
          if (hyp) { const k2 = 1 / Math.sqrt(Math.max(1e-300, x2 * x2 - x0 * x0 - x1 * x1)); x0 *= k2; x1 *= k2; x2 *= k2; }
          if (hyp && fp > 0 && ex >= 0) m = follow(B, ex, x0, x1, x2, e, sg * S, m);
          B[3 * m] = x0; B[3 * m + 1] = x1; B[3 * m + 2] = x2; m++;
          ex = fp <= 0 ? m - 1 : -1;
        }
      }
      return m;
    };
    const layPoly = (path, A, n) => {
      if (n < 3) return;
      nb = 0;
      for (let k = 0; k < 3 * n; k += 3) {
        if (hyp) put2(A[k], A[k + 1], A[k + 2]);
        else { buf[nb++] = cx + scaleE * A[k]; buf[nb++] = cy - scaleE * A[k + 1]; }
      }
      let ar = 0;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; ar += buf[2 * i] * buf[2 * j + 1] - buf[2 * j] * buf[2 * i + 1]; }
      if (!Number.isFinite(ar)) return;
      const fwd = (ar >= 0) === (LUNE > 0);
      for (let i = 0; i < n; i++) { const k = fwd ? i : n - 1 - i; if (i) path.lineTo(buf[2 * k], buf[2 * k + 1]); else path.moveTo(buf[2 * k], buf[2 * k + 1]); }
    };
    // (the polygon in A with the strip of each line in outs, within its halo and wo of it, cut out: the pieces left
    // laid in path)
    const cutOut = (path, A, n, outs, wo, k) => {
      if (k >= outs.length) { layPoly(path, A, n); return; }
      const z = outs[k], Wc = hyp ? Math.sinh(z.halo + wo) : z.halo + wo, B = pbuf(2 + 2 * k), C = pbuf(3 + 2 * k);
      const m1 = clipInto(A, n, z, -1, -Wc, B), m2 = clipInto(A, n, z, 1, -Wc, C);
      if (m1 >= 3) cutOut(path, B, m1, outs, wo, k + 1);
      if (m2 >= 3) cutOut(path, C, m2, outs, wo, k + 1);
    };
    // ---- level 1: a cell at each crossing of a band with one of a colour it lies over that is painted after it;
    // and where it is more than a speck, the crossing (a hit), for the coats below.
    const PC1 = { side: 1, ends: 1 };
    const level1 = () => {
      const hits = [];
      for (let i = 0; i < NP; i++) {
        const q = P[i];
        if (q.g.on || !q.any || !q.g.over || !q.g.over.length) continue;
        for (const j of q.g.over) {
          const r = P[j];
          if (!r || r.g.on || !r.any) continue;
          const R3 = ls3[j], RL = r.ls;
          for (const a of q.ls) for (let t = 0, kb = 0; kb < RL.length; kb++, t += 3) {
            // (lines of the hyperbolic plane that do not meet: no cell)
            if (hyp) { const g = a.n0 * R3[t] + a.n1 * R3[t + 1] - a.n2 * R3[t + 2]; if (!(g * g < 1 - 1e-12)) continue; }
            const b = RL[kb], F = frameOf(a, b, a.halo, b.halo);
            if (!F) continue;
            const px = 1 / F.ppu, cl = cellOf(1024 + i), pp = hyp ? pieces(F, a.halo, b.halo + px, b.halo) : PC1, side = pp.side, ends = pp.ends;
            layCell(cl.halo, F, a.halo, b.halo, side, ends); layCell(cl.rim, F, a.rim, b.halo + 0.5 * px, side, ends); layCell(cl.body, F, a.half, b.halo + px, side, ends);
            // (a band of a third colour over this one matters here only where the cell is more than a speck)
            if (F.px < 2 || !ups[i].length) continue;
            const lim = farOf(a.halo + b.halo + px, F.sin) + cmax + px;
            hits.push({ i, j, a, b, F, px, lim: hyp ? Math.sinh(lim) : lim });
          }
        }
      }
      return hits;
    };
    const hits = level1();
    // ---- the coats. A band c of a colour over the cell's band a, and over the band b under it, whose halo meets
    // the cell (its box, a pixel either way) is painted again after all the cells: its own cell round its crossing
    // with a, within a's halo and a pixel of a's line (round its crossing with b where it does not cross a), in the
    // three layers of a cell. One coat of c over a's band serves every cell along it. A band z of a colour over
    // c's whose halo meets the coat must still lie over it: where z has a coat over the same band, the coats go in
    // the order of their colours, c's first; where it has none, z's strip is cut out of c's coat. (Where c lies
    // under b's colour, the three stand in a ring: c has no coat, and the cell lies over it within b's halo.)
    const byKey = new Map(), NLS = nls;
    const findCoats = () => {
      const cand = [], KB = new Float64Array(24);
      for (let hi = 0; hi < hits.length; hi++) {
        const h = hits[hi], X0 = h.F.X[0], X1 = h.F.X[1], X2 = h.F.X[2], lim = h.lim, L = ups[h.i], L3 = ups3[h.i], a = h.a, b = h.b;
        let nk = 0;
        for (let k = 0, t = 0; k < L.length; k++, t += 3) {
          const off = X0 * L3[t] + X1 * L3[t + 1] - X2 * L3[t + 2];
          if (off > lim || off < -lim) continue;
          const c = L[k];
          if (!OV[c.gi * NP + h.j] || byKey.has(c.g * NLS + a.g) || byKey.has(c.g * NLS + b.g)) continue;
          // (the cell's box at its corners and the middles of its sides)
          if (!nk) nk = basePoly(h.F, a.halo, b.halo + h.px, 2, KB, 2);
          const Wc = (hyp ? Math.sinh(c.halo) : c.halo) + h.px;
          let lo = Infinity, up = -Infinity;
          for (let t2 = 0; t2 < 3 * nk; t2 += 3) { const o2 = KB[t2] * c.n0 + KB[t2 + 1] * c.n1 - KB[t2 + 2] * c.n2; if (o2 < lo) lo = o2; if (o2 > up) up = o2; }
          if (lo > Wc || up < -Wc) continue;
          let x = a, F = frameOf(c, a, c.halo, a.halo);
          if (!F) { x = b; F = frameOf(c, b, c.halo, b.halo); if (!F) continue; }
          // (the bands of colours over c's whose halos meet the coat, a pixel either way)
          const pc = 1 / F.ppu, A = pbuf(0), na = basePoly(F, c.halo, x.halo + pc, 2, A, 2), Lz = ups[c.gi], Z3 = ups3[c.gi];
          const Y0 = F.X[0], Y1 = F.X[1], Y2 = F.X[2], lz0 = farOf(c.halo + x.halo + pc, F.sin) + cmax + pc, lz = hyp ? Math.sinh(lz0) : lz0;
          let by = null;
          for (let k2 = 0, t2 = 0; k2 < Lz.length; k2++, t2 += 3) {
            const o0 = Y0 * Z3[t2] + Y1 * Z3[t2 + 1] - Y2 * Z3[t2 + 2];
            if (o0 > lz || o0 < -lz) continue;
            const z = Lz[k2], Wz = (hyp ? Math.sinh(z.halo) : z.halo) + pc;
            let lo2 = Infinity, up2 = -Infinity;
            for (let t3 = 0; t3 < 3 * na; t3 += 3) { const o3 = A[t3] * z.n0 + A[t3 + 1] * z.n1 - A[t3 + 2] * z.n2; if (o3 < lo2) lo2 = o3; if (o3 > up2) up2 = o3; }
            if (up2 > -Wz && lo2 < Wz) (by || (by = [])).push(z);
          }
          const q = { c, x, F, pc, by, outs: null, tops: null };
          cand.push(q); byKey.set(c.g * NLS + x.g, q);
        }
      }
      return cand;
    };
    const cand = findCoats();
    // (the coats in turn: each colour's before those of the colours over it whose coats over the same band its own
    // meet. Colours that stand in a ring there have no right order, and go in the pile's)
    const after = new Map(), indeg = new Map();
    for (const q of cand) {
      const g = q.c.gi;
      if (!indeg.has(g)) indeg.set(g, 0);
      if (!q.by) continue;
      let nxt = after.get(g);
      if (!nxt) after.set(g, (nxt = new Set()));
      for (const z of q.by) {
        if (byKey.has(z.g * NLS + q.x.g)) { (q.tops || (q.tops = [])).push(z); if (!nxt.has(z.gi)) { nxt.add(z.gi); indeg.set(z.gi, (indeg.get(z.gi) || 0) + 1); } }
        else (q.outs || (q.outs = [])).push(z);
      }
    }
    const ord2 = [], free = [...indeg.keys()].filter((g) => !indeg.get(g)).sort((x, y) => x - y);
    while (free.length) {
      const g = free.shift();
      ord2.push(g);
      for (const z of after.get(g) || []) { indeg.set(z, indeg.get(z) - 1); if (!indeg.get(z)) { free.push(z); free.sort((x, y) => x - y); } }
    }
    for (const g of [...indeg.keys()].sort((x, y) => x - y)) if (!ord2.includes(g)) ord2.push(g);
    // (each coat in the three layers of a cell; with the strips of the bands over it that have no coat cut out, the
    // halo's a pixel wider and the edge's half a pixel, so that the soft end of each falls on the next. A band over
    // it with a coat over the same band x goes on after it; but that coat's halo stops at x's halo and its edge half
    // a pixel on, where this one's band runs on a pixel, so in the last pixel or two before its ends this coat has
    // that band's strip cut out too. Without, its colour showed across the other's edge and gap as a hairline where
    // the two cross at a small angle on x: in the half-plane, 222222 after a cut and a twist)
    const layCoats = () => {
      for (const q of cand) {
        const { c, x, F, pc } = q, outs = q.outs, tops = q.tops, cl = cellOf(2048 + c.gi), pp = hyp ? pieces(F, c.halo, x.halo + pc, x.halo) : PC1, side = pp.side, ends = pp.ends;
        if (tops && x.halo > 2 * pc) {
          const all = outs ? outs.concat(tops) : tops, vm = hyp ? Math.sinh(x.halo - pc) : x.halo - pc, A = pbuf(0);
          for (let k = 0; k < 3; k++) {
            const path = k === 0 ? cl.halo : k === 1 ? cl.rim : cl.body, w = k === 0 ? c.halo : k === 1 ? c.rim : c.half;
            const xe = x.halo + 0.5 * k * pc, ve = hyp ? Math.sinh(xe) : xe, wo = (1 - 0.5 * k) * pc, se = Math.max(1, Math.ceil((side * (ve - vm)) / (2 * ve)));
            let n = polyV(F, w, -vm, vm, side, A, ends);
            if (n >= 3) { if (outs) cutOut(path, A, n, outs, wo, 0); else layPoly(path, A, n); }
            n = polyV(F, w, vm, ve, se, A, ends);
            if (n >= 3) cutOut(path, A, n, all, wo, 0);
            n = polyV(F, w, -ve, -vm, se, A, ends);
            if (n >= 3) cutOut(path, A, n, all, wo, 0);
          }
          continue;
        }
        if (!outs) { layCell(cl.halo, F, c.halo, x.halo, side, ends); layCell(cl.rim, F, c.rim, x.halo + 0.5 * pc, side, ends); layCell(cl.body, F, c.half, x.halo + pc, side, ends); continue; }
        let n = basePoly(F, c.halo, x.halo, side, pbuf(0), ends);
        if (n >= 3) cutOut(cl.halo, pbuf(0), n, outs, pc, 0);
        n = basePoly(F, c.rim, x.halo + 0.5 * pc, side, pbuf(0), ends);
        if (n >= 3) cutOut(cl.rim, pbuf(0), n, outs, 0.5 * pc, 0);
        n = basePoly(F, c.half, x.halo + pc, side, pbuf(0), ends);
        if (n >= 3) cutOut(cl.body, pbuf(0), n, outs, 0, 0);
      }
    };
    layCoats();
    for (let i = 0; i < NP; i++) {
      const cl = cells.get(1024 + i);
      if (!cl) continue;
      ctx.fillStyle = ground; ctx.fill(cl.halo);
      paint(P[i], cl.rim, cl.body);
    }
    for (const i of ord2) {
      const cl = cells.get(2048 + i);
      if (!cl) continue;
      ctx.fillStyle = ground; ctx.fill(cl.halo);
      paint(P[i], cl.rim, cl.body);
    }
    // (a band that is chosen: over everything, in the glow of a chosen collar)
    for (const q of P) {
      if (!q.g.on || !q.any) continue;
      ctx.fillStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.fill(q.glow);
      paint(q);
    }
  }

  // ---- collars, tier by tier; within a tier by width (a few buckets), so that a tier is a handful of strokes.
  // A feature's entry is its rim (the chainmail), or a list of strands (prints.js): each a ribbon with a dark
  // edge (the default), a line in the feature's colour ('plain'), a thin dark line ('edge') or a filled shape ('fill').
  function paintCollars(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, collarWmax, isUhp, isKlein, isDisc, dark, edge, isFluid, usedGL, lod, fastLod, sc, n, byF, selC, RIB } = p;
    if (usedGL || isFluid) return;
    const bucketStep = fastLod ? 4 : 6, invLn2 = bucketStep / Math.LN2;
    const levelGap = o.levelGap || 0;
    // (the points a, a + s, ... below b of a strand, as the picture shows them at the copy with the frame TT: where
    // they fall goes to X2Buf and Y2Buf, the picture's scale there to K2Buf, and what they come to into `seen`)
    const unseen = () => { seen.k = 0; seen.kMax = 0; seen.xlo = Infinity; seen.xhi = -Infinity; seen.ylo = Infinity; seen.yhi = -Infinity; };
    const span = (poly, TT, a, b, st) => {
      const T0 = TT[0], T1 = TT[1], T2 = TT[2], T3 = TT[3], T4 = TT[4], T5 = TT[5], T6 = TT[6], T7 = TT[7], T8 = TT[8], X2 = X2Buf, Y2 = Y2Buf, K2 = K2Buf;
      let kmax = seen.k, kStepMax = seen.kMax, xlo = seen.xlo, xhi = seen.xhi, ylo = seen.ylo, yhi = seen.yhi;
      for (let j = a; j < b; j += st) {
        const q = poly[j], q0 = q[0], q1 = q[1], q2 = q[2];
        const x = T0 * q0 + T1 * q1 + T2 * q2, y = T3 * q0 + T4 * q1 + T5 * q2, z = T6 * q0 + T7 * q1 + T8 * q2;
        let sx, sy, k, km;
        if (isUhp) {
          const rx = G.cosA * x - G.sinA * y, ry = G.sinA * x + G.cosA * y;
          k = G.S / Math.max(1e-9, z - ry); km = k;
          sx = G.cx + k * rx; sy = G.y0 - k;
        } else if (isKlein) {
          const zz = z > 1 ? z : 1, invZ = 1 / zz;
          km = Rpx * invZ; k = km / Math.sqrt(zz);
          sx = cx + Rpx * x * invZ; sy = cy - Rpx * y * invZ;
        } else {
          k = Rpx / (1 + z); km = k;
          sx = cx + k * x; sy = cy - k * y;
        }
        X2[j] = sx; Y2[j] = sy; K2[j] = k;
        if (k > kmax) kmax = k;
        if (km > kStepMax) kStepMax = km;
        if (sx < xlo) xlo = sx; if (sx > xhi) xhi = sx; if (sy < ylo) ylo = sy; if (sy > yhi) yhi = sy;
      }
      seen.k = kmax; seen.kMax = kStepMax; seen.xlo = xlo; seen.xhi = xhi; seen.ylo = ylo; seen.yhi = yhi;
    };
    // (every st-th point of a strand, and its last; of a rim and its way back along the feature's line, hN points
    // and the rest, the same ones of both and the corners where the two meet)
    const spanAll = (poly, TT, m, hN, st) => {
      if (hN) { span(poly, TT, 0, hN, st); if ((hN - 1) % st) span(poly, TT, hN - 1, hN, 1); span(poly, TT, hN, m, st); if ((m - hN - 1) % st) span(poly, TT, m - 1, m, 1); } else { span(poly, TT, 0, m, st); if ((m - 1) % st) span(poly, TT, m - 1, m, 1); }
    };
    // (the chainmail itself may have been drawn by chain-gl.js, on its own canvas under this one: then not here)
    const kMinFill = 1.1, boxMin = 0.6, kMinMail = 1.1;
    const pxStepTarget = 2.4 + 1.6 * lod, subThresh = 2.0 + 1.5 * lod;
    const viewE = o.kind !== 'H' && o.model && o.model.st && o.model.st.view;
    const viewFlipE = !!(viewE && (viewE[0] * viewE[4] - viewE[1] * viewE[3] < 0));
    for (let f = n - 1; f >= 0; f--) {
      const got = o.collar ? o.collar[f] : null;
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const flipCol = o.kind !== 'H' && got.flipColor ? got.flipColor : null;
      // (a mirror's or a neck's rim is laid along its line turn by turn: where, the scene says in `rims`)
      const at = sc.rims && sc.rims.length ? byF[f].concat(sc.rims.filter((c) => c.f === f)) : byF[f];
      if (!at.length) continue;
      const buckets = new Map(), lines = new Map(), plains = new Map();
      let body = null;
      const linesFlip = flipCol ? new Map() : null;
      let bodyFlip = null;
      const bucketIn = (map, w) => {
        const b = Math.round(Math.log(w) * invLn2);
        let entry = map.get(b);
        if (!entry) { entry = { b, w: Math.pow(2, b / bucketStep), d: new Path2D() }; map.set(b, entry); }
        return entry;
      };
      for (const poly of strands) {
        const m = poly ? poly.length : 0, open = !!(poly && poly.open);
        if (m < (got.strands && open ? 2 : 3)) continue;
        const rib = poly.rib || RIB, wmax = collarWmax(poly), look = poly.look || 'mail', map = look === 'edge' ? lines : look === 'plain' ? plains : buckets;
        // (a fine ribbon, the chainmail's: where it is under half a pixel wide it is listed at its own width, and drawn fainter for it below)
        const wFloor = poly.fine && look === 'mail' ? 0.06 : 0.5;
        let X2 = X2Buf, Y2 = Y2Buf, K2 = K2Buf;
        const ensureBuf = (len) => {
          if (len > X2Buf.length) { X2Buf = new Float64Array(len); Y2Buf = new Float64Array(len); K2Buf = new Float64Array(len); }
          X2 = X2Buf; Y2 = Y2Buf; K2 = K2Buf;
        };
        const isEuclid = o.kind !== 'H';
        const spE = isEuclid ? getSubE2(poly) : null, smE = spE ? spE.length : 0;
        const euRad = spE ? getSubE2Rad(spE) * scaleE + 20 : 0;
        const dE = !flipCol && spE && poly.level === undefined
          ? (look === 'fill' ? (body || (body = new Path2D())) : bucketIn(map, Math.max(0.5, Math.min(wmax, rib * 2 * scaleE))).d)
          : null;
        if (!isEuclid) ensureBuf(m);
        for (const c of at) {
          const T = c.T;
          // (a ring of ripples drawn small: where two rings would stand less than seven pixels apart every second
          // one is left out, and so on)
          if (poly.level !== undefined && levelGap > 0) {
            const gap = levelGap * (o.kind === 'H' ? (isDisc ? Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : scaleE), every = gap >= 7 ? 1 : gap >= 3.5 ? 2 : gap >= 1.75 ? 4 : 8;
            if (poly.level % every) continue;
          }
          if (isEuclid) {
            // the plane: one scale everywhere, one width
            const pxc = cx + scaleE * T[2], pyc = cy - scaleE * T[5];
            if (pxc + euRad < -20 || pxc - euRad > W + 20 || pyc + euRad < -20 || pyc - euRad > H + 20) continue;
            const useFlipBucket = !!(flipCol && (((T[0] * T[4] - T[1] * T[3] < 0) !== viewFlipE)));
            const d = dE || (look === 'fill'
              ? (useFlipBucket ? (bodyFlip || (bodyFlip = new Path2D())) : (body || (body = new Path2D())))
              : bucketIn(useFlipBucket && look === 'edge' ? linesFlip : map, Math.max(0.5, Math.min(wmax, rib * 2 * scaleE))).d);
            // (A closed strand ends with a line back to its first point, and a filled one is left as it is: a fill
            // closes every shape itself. Path2D's closePath takes as long as the path has points, in Chrome: with a
            // thousand shapes in one path it took a third of a frame.)
            let fx = 0, fy = 0;
            const T0 = T[0] * scaleE, T1 = T[1] * scaleE, T2 = T[2] * scaleE;
            const T3 = T[3] * scaleE, T4 = T[4] * scaleE, T5 = T[5] * scaleE;
            for (let j = 0; j < smE; j++) { const q = spE[j], px = cx + T0 * q[0] + T1 * q[1] + T2 * q[2], py = cy - (T3 * q[0] + T4 * q[1] + T5 * q[2]); if (j === 0) { d.moveTo(px, py); fx = px; fy = py; } else d.lineTo(px, py); }
            if (!open && look !== 'fill') d.lineTo(fx, fy);
            continue;
          }
          // The disc: a ribbon as wide everywhere on the surface is not as wide everywhere in the picture. Its width
          // follows the disc's scale from point to point: every stretch between two of its points is stroked at the
          // width the scale there gives. Contiguous stretches in the same width bucket share one polyline subpath so
          // Skia/CoreGraphics strokes connected ribbons instead of disconnected round-capped segments.
          if (look === 'fill' || look === 'edge') {
            // A filled shape, or the thin line round one. Most copies are drawn small, and of a small one few points
            // are used: every second, fourth or eighth, so that a stretch between two is two pixels or so. Every
            // eighth is looked at first, which says how large this copy is drawn; the rest are worked out only if
            // they are used. (Of a rim and its way back along the feature's line the same ones of both are used,
            // and the corners where a turn ends always: two turns' fills meet edge to edge. The line round a shape
            // takes the points the shape takes.)
            const hN = look === 'fill' ? (poly.half || 0) : 0;
            ensureBuf(m);
            unseen(); spanAll(poly, T, m, hN, 8);
            if (seen.kMax * 1.2 < kMinFill) continue;                                // too small to see
            if (isUhp && (seen.xhi < -40 || seen.xlo > W + 40 || seen.yhi < -40 || seen.ylo > G.y0 + 40)) continue;
            const want = poly.h ? pxStepTarget / (seen.kMax * poly.h) : 1, st = want >= 8 ? 8 : want >= 4 ? 4 : want >= 2 ? 2 : 1;
            let drawPoly = poly, dm = m, dhN = hN;
            if (st === 1 && seen.kMax * (poly.h || 0.15) > subThresh) {
              const sub = getSubH2(poly, hN, fastLod);
              if (sub.pts !== poly) { drawPoly = sub.pts; dm = drawPoly.length; dhN = sub.half; ensureBuf(dm); }
            }
            if (st < 8) { unseen(); spanAll(drawPoly, T, dm, dhN, st); }
            if (isUhp && (seen.xhi < -40 || seen.xlo > W + 40 || seen.yhi < -40 || seen.ylo > G.y0 + 40)) continue;
            if (seen.xhi - seen.xlo < boxMin && seen.yhi - seen.ylo < boxMin) continue;
            // (the line round a small shape: no thinner than EDGE_MIN on the screen, and fainter instead. See where it is stroked.)
            const d = look === 'fill' ? (body || (body = new Path2D())) : bucketIn(map, Math.max(EDGE_FLOOR, Math.min(wmax, rib * 2 * seen.k))).d;
            if (dhN) {
              for (let j = 0; j < dhN; j += st) { if (j === 0) d.moveTo(X2[0], Y2[0]); else d.lineTo(X2[j], Y2[j]); }
              if ((dhN - 1) % st) d.lineTo(X2[dhN - 1], Y2[dhN - 1]);
              for (let j = dhN; j < dm; j += st) d.lineTo(X2[j], Y2[j]);
              if ((dm - dhN - 1) % st) d.lineTo(X2[dm - 1], Y2[dm - 1]);
            } else {
              for (let j = 0; j < dm; j += st) { if (j === 0) d.moveTo(X2[0], Y2[0]); else d.lineTo(X2[j], Y2[j]); }
              if ((dm - 1) % st) d.lineTo(X2[dm - 1], Y2[dm - 1]);
            }
            if (!open && look !== 'fill') d.lineTo(X2[0], Y2[0]);                // (not closePath: see the plane's, above)
            continue;
          }
          ensureBuf(m);
          let counted = open && poly.h && poly.i0 !== undefined;
          let dm = m, step = 1;
          if (!counted && m >= 16) {
            unseen(); span(poly, T, 0, m, 8);
            if (open && (m - 1) % 8) span(poly, T, m - 1, m, 1);
            if (seen.kMax * 1.1 < kMinMail) continue;                               // too small to see
            if (isUhp && (seen.xhi < -40 || seen.xlo > W + 40 || seen.yhi < -40 || seen.ylo > G.y0 + 40)) continue;
            step = poly.h ? Math.max(1, Math.min(12, Math.floor(pxStepTarget / (seen.kMax * poly.h)))) : seen.kMax < 7 ? 4 : seen.kMax < 18 ? 2 : 1;
            if (step >= 8) {
              step = 8;
            } else if (step > 1) {
              unseen(); span(poly, T, 0, m, step);
              if (open && (m - 1) % step) span(poly, T, m - 1, m, 1);
            } else {
              if (seen.kMax * (poly.h || 0.15) > subThresh) {
                const sub = getSubH2(poly, 0, fastLod);
                if (sub.pts !== poly) { dm = sub.pts.length; ensureBuf(dm); unseen(); span(sub.pts, T, 0, dm, 1); }
                else { unseen(); span(poly, T, 0, m, 1); }
              } else {
                unseen(); span(poly, T, 0, m, 1);
              }
            }
          } else {
            unseen(); span(poly, T, 0, m, 1);
            if (seen.kMax * 0.9 < kMinMail) continue;                               // too small to see
            if (isUhp && (seen.xhi < -40 || seen.xlo > W + 40 || seen.yhi < -40 || seen.ylo > G.y0 + 40)) continue;
            step = poly.h ? Math.max(1, Math.min(12, Math.floor(pxStepTarget / (seen.kMax * poly.h)))) : seen.kMax < 7 ? 4 : seen.kMax < 18 ? 2 : 1;
            if (step === 1 && seen.kMax * (poly.h || 0.15) > subThresh) {
              const sub = getSubH2(poly, 0, fastLod);
              if (sub.pts !== poly) {
                dm = sub.pts.length;
                ensureBuf(dm);
                unseen(); span(sub.pts, T, 0, dm, 1);
                counted = false;
              }
            }
          }
          const kmax = seen.k, kStep = seen.kMax, xlo = seen.xlo, xhi = seen.xhi, ylo = seen.ylo, yhi = seen.yhi;
          if (kStep * 0.9 < kMinMail) continue;                                     // too small to see
          if (isUhp && (xhi < -40 || xlo > W + 40 || yhi < -40 || ylo > G.y0 + 40)) continue;
          // A rim with no room at all is a point: a cone point that lies on another feature's line (on 22*3 both cone
          // points lie on the neck of the crown). It is drawn as what a ring comes to as it closes: a dot as wide as
          // the ribbon. (Left to the strokes of a ring of no length, some copies of it were drawn and some were not.)
          if (!open && xhi - xlo < 0.2 && yhi - ylo < 0.2) { if (poly.level === undefined) { const d = bucketIn(map, Math.max(0.5, Math.min(wmax, rib * 2 * kmax))).d; d.moveTo(X2[0], Y2[0]); d.lineTo(X2[0] + 0.02, Y2[0]); } continue; }
          const last = open ? dm - 1 : dm;
          let prevEntry = null, prevEnd = -1;
          for (let j = 0; j < last;) {
            let j2 = j + step;
            if (counted) { const want = pxStepTarget / (K2[j] * poly.h), s = want >= 8 ? 8 : want >= 4 ? 4 : want >= 2 ? 2 : 1; j2 = j + s - ((((poly.i0 + j) % s) + s) % s); }
            j2 = Math.min(j2, last);
            const a = j, b2 = j2 % dm, kk = (K2[a] + K2[b2]) * 0.5;
            if (kk * 0.9 >= kMinMail) {
              const w = Math.max(wFloor, Math.min(wmax, rib * 2 * kk));
              const entry = bucketIn(map, w);
              if (entry === prevEntry && prevEnd === a) {
                entry.d.lineTo(X2[b2], Y2[b2]);
              } else {
                entry.d.moveTo(X2[a], Y2[a]);
                entry.d.lineTo(X2[b2], Y2[b2]);
              }
              prevEntry = entry;
              prevEnd = b2;
            } else {
              prevEntry = null;
              prevEnd = -1;
            }
            j = j2;
          }
        }
      }
      const on = selC.has(f), col = o.colors[f];
      if (on) {
        ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';
        for (const bp of buckets.values()) { ctx.lineWidth = bp.w + Math.max(4, bp.w * 0.9); ctx.stroke(bp.d); }
        for (const bp of lines.values()) { ctx.lineWidth = bp.w + 5; ctx.stroke(bp.d); }
        if (linesFlip) for (const bp of linesFlip.values()) { ctx.lineWidth = bp.w + 5; ctx.stroke(bp.d); }
        for (const bp of plains.values()) { ctx.lineWidth = bp.w + 4; ctx.stroke(bp.d); }
      }
      if (body) { ctx.fillStyle = col; ctx.fill(body); }
      if (bodyFlip && flipCol) { ctx.fillStyle = flipCol; ctx.fill(bodyFlip); }
      ctx.strokeStyle = mixHex(col, edge, 0.62);
      // (The chainmail's ribbons are fine: a thin one has a thin outline, and one under half a pixel wide is drawn at
      // half a pixel and fainter by as much, so that it covers what it would cover and, far out, no colour buries
      // the others. chain-gl.js draws them by the same rule.)
      const fineF = !!got.fine;
      let curAlpha = 1;
      const setAlpha = (a) => { if (a !== curAlpha) { curAlpha = a; ctx.globalAlpha = a; } };
      for (const bp of buckets.values()) { const w = Math.max(0.5, bp.w); setAlpha(fineF ? Math.min(1, bp.w / 0.5) : 1); ctx.lineWidth = w + (fineF ? Math.max(w * 0.34, Math.min(1.1, 0.55 * bp.w)) : Math.max(1.1, w * 0.34)); ctx.stroke(bp.d); }
      // (A line of half a pixel round a shape in a strong colour is beaded: dark where it falls on one row of the
      // screen's pixels, pale where it falls between two. So no such line is thinner than EDGE_MIN, and one that
      // would be is drawn fainter by as much: round the smallest shapes it is a shade, not a line.)
      for (const bp of lines.values()) { ctx.lineWidth = Math.max(EDGE_MIN, bp.w); setAlpha(Math.min(1, bp.w / EDGE_MIN)); ctx.stroke(bp.d); }
      if (linesFlip && linesFlip.size && flipCol) {
        ctx.strokeStyle = mixHex(flipCol, edge, 0.62);
        for (const bp of linesFlip.values()) { ctx.lineWidth = Math.max(EDGE_MIN, bp.w); setAlpha(Math.min(1, bp.w / EDGE_MIN)); ctx.stroke(bp.d); }
      }
      ctx.strokeStyle = col;
      for (const bp of buckets.values()) { setAlpha(fineF ? Math.min(1, bp.w / 0.5) : 1); ctx.lineWidth = Math.max(0.5, bp.w); ctx.stroke(bp.d); }
      setAlpha(1);
      for (const bp of plains.values()) { ctx.lineWidth = bp.w; ctx.stroke(bp.d); }
    }
  }

  // ---- the cone points themselves
  // (a cut is shown by the cone points it parts, not by a line: those on its carved side are drawn large, in their colour)
  function paintCones(ctx, p) {
    const { o, G, W, cx, cy, Rpx, scaleE, chart, uhpAngle, isUhp, isDisc, dark, ground, ink, isFluid, over, selC, conesShown, glDrewCones, hasRingOrder, markStats } = p;
    const big = o.mark || null;
    // Each is marked as crystallographers mark a point of its order: a lens for 2, a triangle for 3, a square ...
    // (marks.js; his note of Thu 3 Dec 2026: "use crystallographic symbols like in [Classification of Surfaces] to
    // mark the location of those features"). A corner of a crown has the mark of its order too, its corners on the
    // mirror's lines. A copy drawn too small to show a shape is a dot, and so is a point of no finite order.
    const ords = o.orders || null, markFrames = (o.commas && o.commas.frames) || null, hypK = o.kind === 'H';
    // (how large a point's mark may be on the surface: less than a tenth of a unit where it has little room, marks.js)
    const mu = o.markUnit || null, unitOf = (c) => (mu && mu[c.f]) || MARK_UNIT;
    const putMark = (c, r, x, y) => {
      const n = ords ? ords[c.f] : 0;
      if (!marked(n) || r < MARK_SHAPE_MIN || !c.T) { markStats.dots++; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); return; }
      const ang = hypK ? markAngleChart(chart, uhpAngle, c.T, c.corner ? null : markFrames && markFrames[c.f], c.p) : markAngle(false, c.T, c.corner ? null : markFrames && markFrames[c.f], c.p);
      // (for the checks: how many of each order, and the largest of each)
      markStats.n[n] = (markStats.n[n] || 0) + 1;
      if (!markStats.big[n] || r > markStats.big[n].r + 1e-9) markStats.big[n] = { x, y, r, ang, corner: !!c.corner };
      markShape(ctx, n, x, y, r, ang);
    };
    if (!glDrewCones) {
      const bigCones = [];
      const selCones = [];
      const ringBadges = [];
      let hasPlainDots = false;
      const rMin = 0.9;
      const hiCol = dark ? 'rgba(255,214,64,0.95)' : 'rgba(255,196,0,0.98)';
      if (isFluid && selC.size) {
        const selPorts = new Path2D();
        let hasSelPort = false;
        ctx.beginPath();
        for (const c of conesShown) {
          if (c.corner && !(ords && marked(ords[c.f]))) continue;
          if (!selC.has(c.f)) continue;
          let px, py, k;
          if (!hypK) { px = cx + scaleE * c.p[0]; py = cy - scaleE * c.p[1]; k = scaleE; }
          else if (isDisc) { k = Rpx / (1 + c.p[2]); px = cx + k * c.p[0]; py = cy - k * c.p[1]; }
          else { projectInto(G, c.p, _proj); px = _proj[0]; py = _proj[1]; k = _proj[2]; }
          if (isUhp && (px < -20 || px > W + 20 || py < -20 || py > G.y0 + 20)) continue;
          if (c.port && !c.corner) {
            const rp = Math.max(2.2, Math.min(6.5, 0.075 * k));
            if (rp >= 1.2) { selPorts.moveTo(px + rp, py); selPorts.arc(px, py, rp, 0, TAU); hasSelPort = true; }
            continue;
          }
          const r = markRadius(k, unitOf(c));
          if (r < rMin) continue;
          selCones.push({ c, px, py, r: Math.max(2.2, r) });
        }
        if (hasSelPort) { ctx.strokeStyle = hiCol; ctx.lineWidth = 3.5; ctx.stroke(selPorts); }
        if (selCones.length) {
          ctx.beginPath();
          for (const s of selCones) putMark(s.c, s.r, s.px, s.py);
          ctx.strokeStyle = hiCol; ctx.lineWidth = 4.6; ctx.stroke();
        }
      }
      ctx.beginPath();
      for (const c of conesShown) {
        if (c.port && !c.corner) continue;                                  // (an end of a handle is no point: its comma is all of it)
        if (c.corner && !(ords && marked(ords[c.f]))) continue;             // (a corner at infinity has its dot on the rim)
        if (over && !(big && big.has(c.f))) continue;                       // (the pane marks the cone points itself)
        if (big && big.has(c.f)) { bigCones.push(c); continue; }
        let px, py, k;
        if (!hypK) { px = cx + scaleE * c.p[0]; py = cy - scaleE * c.p[1]; k = scaleE; }
        else if (isDisc) { k = Rpx / (1 + c.p[2]); px = cx + k * c.p[0]; py = cy - k * c.p[1]; }
        else { projectInto(G, c.p, _proj); px = _proj[0]; py = _proj[1]; k = _proj[2]; }
        if (isUhp && (px < -20 || px > W + 20 || py < -20 || py > G.y0 + 20)) continue;
        const r = markRadius(k, unitOf(c));
        if (r < rMin) continue;
        const rr = big ? r * 0.8 : r;
        const ord = ords ? ords[c.f] : 0;
        if (isRingOrder(ord) && rr >= MARK_BADGE_R) {
          ringBadges.push({ n: ord, x: px, y: py, r: rr });
          markStats.n[ord] = (markStats.n[ord] || 0) + 1;
          if (!markStats.big[ord] || rr > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r: rr, ang: 0, corner: !!c.corner };
          continue;
        }
        putMark(c, rr, px, py);
        hasPlainDots = true;
      }
      // (at half strength: his note, Thu 3 Dec 2026, "too prominent, maybe make them a little smaller or faded")
      if (hasPlainDots) {
        if (isFluid) {
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = dark ? 'rgba(12,18,17,0.72)' : 'rgba(255,255,255,0.78)';
          ctx.stroke();
          ctx.fillStyle = ink; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = ink; ctx.globalAlpha = MARK_FADE; ctx.fill(); ctx.globalAlpha = 1;
        }
      }
      for (const b of ringBadges) markBadge(ctx, b.n, b.x, b.y, b.r, ink, ground);
      for (const c of bigCones) {
        let px, py, k;
        if (!hypK) { px = cx + scaleE * c.p[0]; py = cy - scaleE * c.p[1]; k = scaleE; }
        else if (isDisc) { k = Rpx / (1 + c.p[2]); px = cx + k * c.p[0]; py = cy - k * c.p[1]; }
        else { projectInto(G, c.p, _proj); px = _proj[0]; py = _proj[1]; k = _proj[2]; }
        if (isUhp && (px < -20 || px > W + 20 || py < -20 || py > G.y0 + 20)) continue;
        const R2 = Math.max(1.6, Math.min(8.5, 1.3 * unitOf(c) * k));
        const ord = ords ? ords[c.f] : 0;
        if (isRingOrder(ord) && R2 >= MARK_BADGE_R) {
          markBadge(ctx, ord, px, py, R2, o.colors[c.f], ground);
          continue;
        }
        ctx.beginPath(); putMark(c, R2, px, py);
        if (isFluid && selC.has(c.f)) { ctx.strokeStyle = hiCol; ctx.lineWidth = 4.6; ctx.stroke(); }
        ctx.fillStyle = o.colors[c.f]; ctx.fill();
        ctx.lineWidth = Math.max(0.6, R2 * 0.22); ctx.strokeStyle = ink; ctx.stroke();
      }
    } else if (hasRingOrder) {
      // Overlay crisp integer ring badges on #c2 over WebGL2 hollow rings for orders >= 10 (2,3,13; 2,3,30; ...)
      for (const c of conesShown) {
        if (c.port && !c.corner) continue;
        const ord = ords ? ords[c.f] : 0;
        if (!isRingOrder(ord)) continue;
        let px, py, k;
        if (!hypK) { px = cx + scaleE * c.p[0]; py = cy - scaleE * c.p[1]; k = scaleE; }
        else if (isDisc) { k = Rpx / (1 + c.p[2]); px = cx + k * c.p[0]; py = cy - k * c.p[1]; }
        else { projectInto(G, c.p, _proj); px = _proj[0]; py = _proj[1]; k = _proj[2]; }
        if (isUhp && (px < -20 || px > W + 20 || py < -20 || py > G.y0 + 20)) continue;
        const r = markRadius(k, unitOf(c));
        if (r >= MARK_BADGE_R) markBadge(ctx, ord, px, py, r, ink, ground);
      }
    }
  }

  // ---- the cuffs of the open funnels: where the pattern ends, a line in the funnel's colour (lit when it is chosen)
  function paintFunnelCuffs(ctx, p, funnelArt) {
    const { o, dark, isFluid, usedGL, selC } = p;
    if (usedGL) return;
    for (const [f, g] of funnelArt) {
      if (selC.has(f)) { ctx.lineWidth = 6; ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.stroke(g.cuff); }
      if (isFluid) ctx.globalAlpha = 0.55;
      ctx.lineWidth = isFluid ? 1.25 : 1.6; ctx.strokeStyle = o.colors[f]; ctx.stroke(g.cuff);
      if (isFluid) ctx.globalAlpha = 1;
    }
  }

  // ---- mirrors, crosscap cores, orthogeodesic arcs, elementary waist rungs, Euclidean mirrors/glides, and crown segs
  function paintLinesAndRungs(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, isUhp, isKlein, isDisc, chartScale, dark, isFluid, over, fastLod, sc, selK, linesShown, segsShown, glidesShown, showRungs, glDrewLines, glDrewSegs } = p;
    if (!glDrewLines && o.kind === 'H' && !over) {
      const mirrorPath = new Path2D(), crossPath = new Path2D(), arcPath = new Path2D();
      const selMirrors = [];
      let hasMirrors = false, hasCross = false, hasArcs = false;
      const traceHypLine = (target, n) => {
        if (isUhp) {
          traceUhpGeodesic(target, G, W, n, true);
        } else if (isKlein) {
          const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
          target.moveTo(cx + Rpx * Math.cos(phi + al), cy - Rpx * Math.sin(phi + al));
          target.lineTo(cx + Rpx * Math.cos(phi - al), cy - Rpx * Math.sin(phi - al));
        } else {
          traceDiscLine(target, n, cx, cy, Rpx); // (the arc itself, at rest and in motion alike: see arcOn)
        }
      };
      for (const l of linesShown || []) {
        if (l.mirror) {
          const target = selK.has(l.c) ? new Path2D() : mirrorPath;
          traceHypLine(target, l.n);
          if (target === mirrorPath) hasMirrors = true; else selMirrors.push(target);
        } else if (l.cross) {
          const target = selK.has(l.c) ? new Path2D() : crossPath;
          traceHypLine(target, l.n);
          if (target === crossPath) hasCross = true; else selMirrors.push(target);
        } else if (l.arc) {
          traceHypLine(arcPath, l.n);
          hasArcs = true;
        }
      }
      const mInk = o.mirrorInk || mirrorInk(dark, isFluid);
      const mW = isFluid ? 1.1 : 1.3;
      if (hasMirrors) { ctx.lineWidth = mW; ctx.strokeStyle = mInk; ctx.stroke(mirrorPath); }
      if (hasCross) {
        ctx.setLineDash([7, 5]); ctx.lineWidth = mW;
        ctx.strokeStyle = dark ? 'rgba(235,196,136,0.78)' : 'rgba(130,78,38,0.70)';
        ctx.stroke(crossPath);
      }
      if (hasArcs) {
        ctx.setLineDash([3, 5]); ctx.lineWidth = 1.05;
        ctx.strokeStyle = dark ? 'rgba(190,206,214,0.48)' : 'rgba(60,76,92,0.42)';
        ctx.stroke(arcPath);
      }
      if (hasCross || hasArcs) ctx.setLineDash([]);
      for (const sp of selMirrors) {
        ctx.lineWidth = 6; ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.stroke(sp);
        ctx.lineWidth = mW; ctx.strokeStyle = mInk; ctx.stroke(sp);
      }
    }
    // Periodic waist rungs on elementary hyperbolic tubes (ff / f* / fx, chain with marks on)
    if (showRungs) {
      const rp = new Path2D();
      for (const rg of sc.rungs) {
        projectInto(G, rg.a, _proj); rp.moveTo(_proj[0], _proj[1]);
        projectInto(G, rg.b, _proj); rp.lineTo(_proj[0], _proj[1]);
      }
      ctx.lineWidth = 1.1; ctx.strokeStyle = dark ? 'rgba(210,222,232,0.52)' : 'rgba(60,74,90,0.48)';
      ctx.stroke(rp);
    }
    // ---- Euclidean mirror lines, vertical frieze mirror segments, and dashed glide axes
    if (!glDrewLines && o.kind === 'E' && !over) {
      const mInkE = o.mirrorInk || mirrorInk(dark);
      const big = Math.hypot(W, H) / scaleE + 2;
      const mirP = new Path2D(), crossP = new Path2D();
      let hasMir = false, hasCr = false;
      for (const l of linesShown || []) {
        if (!l.p || !l.t) continue;
        const ax = cx + scaleE * (l.p[0] - l.t[0] * big), ay = cy - scaleE * (l.p[1] - l.t[1] * big);
        const bx = cx + scaleE * (l.p[0] + l.t[0] * big), by = cy - scaleE * (l.p[1] + l.t[1] * big);
        if (l.mirror) { mirP.moveTo(ax, ay); mirP.lineTo(bx, by); hasMir = true; }
        else if (l.cross) { crossP.moveTo(ax, ay); crossP.lineTo(bx, by); hasCr = true; }
        // (an open edge of a frieze's band is no line of the group and is not drawn: his note of Mon 7 Dec 2026, 17:02, of 22∞ on its strip: "I don't understand what this dashed line means. Does it need to be there? It's not a generator".
        //  Until then it was dashed. The tint beyond the band, above, is what shows where the band ends.)
      }
      for (const seg of segsShown || []) {
        if (Array.isArray(seg) && seg.length >= 2) {
          mirP.moveTo(cx + scaleE * seg[0][0], cy - scaleE * seg[0][1]);
          mirP.lineTo(cx + scaleE * seg[1][0], cy - scaleE * seg[1][1]);
          hasMir = true;
        }
      }
      if (hasMir) { ctx.lineWidth = 1.3; ctx.strokeStyle = mInkE; ctx.stroke(mirP); }
      if (hasCr || (glidesShown && glidesShown.length)) {
        const gp = crossP;
        for (const g of glidesShown || []) {
          if (!g.p || !g.t) continue;
          gp.moveTo(cx + scaleE * (g.p[0] - g.t[0] * big), cy - scaleE * (g.p[1] - g.t[1] * big));
          gp.lineTo(cx + scaleE * (g.p[0] + g.t[0] * big), cy - scaleE * (g.p[1] + g.t[1] * big));
          hasCr = true;
        }
        if (hasCr) {
          ctx.setLineDash([7, 5]); ctx.lineWidth = 1.25;
          ctx.strokeStyle = dark ? 'rgba(235,196,136,0.72)' : 'rgba(130,78,38,0.62)';
          ctx.stroke(gp);
        }
      }
      if (hasCr) ctx.setLineDash([]);
    }
    // (the mirror of a crown: stretches of line from corner to corner)
    if (!glDrewSegs && o.kind === 'H' && !over && segsShown && segsShown.length) {
      const FADE_LO = 1, FADE_HI = 3.2, SMALL = 4, segInk = o.mirrorInk || mirrorInk(dark, isFluid), stops = fadeStops(segInk, FADE_HI / FADE_LO);
      const plain = new Path2D(), fans = new Map();
      const fanOf = (T) => {
        const pt = projectIdeal(G, T);
        if (pt.atInf) return plain;
        const r1 = !isUhp && !isKlein ? Math.sqrt((4 * Rpx * FADE_HI) / T[2]) : Math.sqrt(4 * pt.rad * FADE_HI);
        if (!stops || !(r1 > SMALL)) return plain;
        const key = isUhp ? Math.round(pt.u * 1e6) : Math.round(Math.atan2(T[1], T[0]) * 1e6);
        let f = fans.get(key);
        if (!f) fans.set(key, (f = { path: new Path2D(), x: pt.x, y: pt.y, r1, least: r1 >= 2 * SMALL ? 0 : Math.round(FADE_LEVELS * (2 - r1 / SMALL)) }));
        return f.path;
      };
      for (const [a, b, spread, tips] of segsShown) {
        const hasAtInf = isUhp && tips && tips.some((T) => projectIdeal(G, T).atInf);
        // (a line has nowhere more than four times its spread to itself: one with too little is not drawn at all)
        if (!hasAtInf && spread !== undefined && 4 * chartScale * spread <= FADE_LO) continue;
        let ax, ay, bx, by;
        if (isDisc) {
          const ka = Rpx / (1 + a[2]), kb = Rpx / (1 + b[2]);
          ax = cx + ka * a[0]; ay = cy - ka * a[1];
          bx = cx + kb * b[0]; by = cy - kb * b[1];
        } else {
          projectInto(G, a, _proj); ax = _proj[0]; ay = _proj[1];
          projectInto(G, b, _proj); bx = _proj[0]; by = _proj[1];
        }
        const px = Math.hypot(bx - ax, by - ay);
        let path = tips ? fanOf(tips[0]) : plain, next = tips && tips.length > 1 ? fanOf(tips[1]) : null, laid = false;
        if (next === path) next = null;
        path.moveTo(ax, ay);
        if ((!isKlein && px > 9) || (isKlein && next)) {
          let n0 = a[1] * b[2] - a[2] * b[1], n1 = a[2] * b[0] - a[0] * b[2], n2 = -(a[0] * b[1] - a[1] * b[0]);
          const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
          if (nn > 0) {
            n0 /= nn; n1 /= nn; n2 /= nn;
            const w = Math.sqrt(1 + n2 * n2), p0 = [(n2 * n0) / w, (n2 * n1) / w, w], v = [n1 * p0[2] - n2 * p0[1], n2 * p0[0] - n0 * p0[2], -(n0 * p0[1] - n1 * p0[0])];
            const sa = Math.tanh(Math.asinh(a[0] * v[0] + a[1] * v[1] - a[2] * v[2]) / 2), sb = Math.tanh(Math.asinh(b[0] * v[0] + b[1] * v[1] - b[2] * v[2]) / 2), N = isKlein ? 1 : Math.max(2, Math.min(fastLod ? 12 : 48, Math.ceil(px / (fastLod ? 16 : 8))));
            let part = 2;
            if (next) {
              const A = tips[0], B = tips[1], cA = p0[2] * A[2] - p0[0] * A[0] - p0[1] * A[1], cB = p0[2] * B[2] - p0[0] * B[0] - p0[1] * B[1];
              part = Math.tanh(0.25 * Math.log(sb > sa ? cB / cA : cA / cB));
              if (!((part - sa) * (sb - sa) > 0 && (sb - part) * (sb - sa) > 0)) part = (sa + sb) / 2;
            }
            // (in the disc and in the half-plane the stretch is an arc of a circle, and is laid as that arc: in one
            // piece or, where one corner's fade hands over to the other's, in two. See arcOn. Until Thu 3 Dec 2026 it
            // was straight pieces 8 px long, 16 px while the picture moved, and never fewer than two: a short stretch
            // showed as a corner.)
            const circ = isKlein || !Number.isFinite(ax + ay + bx + by) ? null : circleOf(G, isUhp, cx, cy, Rpx, n0, n1, n2);
            if (circ) {
              let fx = ax, fy = ay;
              if (next) {
                const q = 1 - part * part, ch = (1 + part * part) / q, sh = (2 * part) / q;
                const qx = p0[0] * ch + v[0] * sh, qy = p0[1] * ch + v[1] * sh, qz = p0[2] * ch + v[2] * sh;
                let pxp, pyp;
                if (isDisc) { const kk = Rpx / (1 + qz); pxp = cx + kk * qx; pyp = cy - kk * qy; }
                else { _projV[0] = qx; _projV[1] = qy; _projV[2] = qz; projectInto(G, _projV, _proj); pxp = _proj[0]; pyp = _proj[1]; }
                if (Number.isFinite(pxp + pyp)) { arcOn(path, fx, fy, pxp, pyp, circ.x, circ.y, circ.r); path = next; next = null; path.moveTo(pxp, pyp); fx = pxp; fy = pyp; }
              }
              if (!next) { arcOn(path, fx, fy, bx, by, circ.x, circ.y, circ.r); laid = true; }
            } else for (let i = 1; i <= N; i++) {
              const at = i < N ? sa + ((sb - sa) * i) / N : sb;
              if (next && (at - part) * (sb - sa) >= 0) {
                const q = 1 - part * part, ch = (1 + part * part) / q, sh = (2 * part) / q;
                const qx = p0[0] * ch + v[0] * sh, qy = p0[1] * ch + v[1] * sh, qz = p0[2] * ch + v[2] * sh;
                let pxp, pyp;
                if (isDisc) { const kk = Rpx / (1 + qz); pxp = cx + kk * qx; pyp = cy - kk * qy; }
                else { _projV[0] = qx; _projV[1] = qy; _projV[2] = qz; projectInto(G, _projV, _proj); pxp = _proj[0]; pyp = _proj[1]; }
                path.lineTo(pxp, pyp);
                path = next; next = null; path.moveTo(pxp, pyp);
              }
              if (i === N) break;
              const q = 1 - at * at, ch = (1 + at * at) / q, sh = (2 * at) / q;
              const qx = p0[0] * ch + v[0] * sh, qy = p0[1] * ch + v[1] * sh, qz = p0[2] * ch + v[2] * sh;
              let pxa, pya;
              if (isDisc) { const kk = Rpx / (1 + qz); pxa = cx + kk * qx; pya = cy - kk * qy; }
              else { _projV[0] = qx; _projV[1] = qy; _projV[2] = qz; projectInto(G, _projV, _proj); pxa = _proj[0]; pya = _proj[1]; }
              path.lineTo(pxa, pya);
            }
          }
        }
        if (laid) continue;
        if (next) { const x = (ax + bx) / 2, y = (ay + by) / 2; path.lineTo(x, y); path = next; path.moveTo(x, y); }
        path.lineTo(bx, by);
      }
      if (fans.size) ctx.lineCap = 'butt';
      ctx.lineWidth = isFluid ? 1.1 : 1.3; ctx.strokeStyle = segInk; ctx.stroke(plain);
      for (const f of fans.values()) {
        const g = ctx.createRadialGradient(f.x, f.y, f.r1 * Math.sqrt(FADE_LO / FADE_HI), f.x, f.y, f.r1);
        for (const st of f.least ? fadeStops(segInk, FADE_HI / FADE_LO, f.least) : stops) g.addColorStop(st[0], st[1]);
        ctx.strokeStyle = g; ctx.stroke(f.path);
      }
      ctx.lineCap = 'round';
    }
  }

  // ---- what Cut would do: the arc between the two chosen, and the cut round them
  function paintPreview(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, scaleE, isUhp, isKlein, dark, ink } = p;
    if (!o.preview || !o.preview.a) return;
    const pv = o.preview;
    ctx.setLineDash([5, 4]); ctx.lineWidth = 1.8; ctx.strokeStyle = pv.ok ? ink : (dark ? '#f08a4b' : '#c2500a');
    ctx.beginPath();
    if (o.kind === 'H' && !isKlein) {
      // the geodesic from a to b
      const a = pv.a, b = pv.b, c = -(a[0] * b[0] + a[1] * b[1] - a[2] * b[2]), d = Math.acosh(Math.max(1, c)), sh = Math.sinh(d) || 1;
      // (an arc to a cusp runs on to the rim: a long way, with most of its bend near the middle of the picture)
      const N = Math.max(24, Math.min(240, Math.ceil(d * 8)));
      for (let i = 0; i <= N; i++) { const t = (i / N) * d, ka = d > 30 ? (t < d / 2 ? Math.exp(-t) : 0) : Math.sinh(d - t) / sh, kb = d > 30 ? (t > d / 2 ? Math.exp(t - d) : 0) : Math.sinh(t) / sh; _projV[0] = a[0] * ka + b[0] * kb; _projV[1] = a[1] * ka + b[1] * kb; _projV[2] = a[2] * ka + b[2] * kb; projectInto(G, _projV, _proj); if (i) ctx.lineTo(_proj[0], _proj[1]); else ctx.moveTo(_proj[0], _proj[1]); }
    } else { projectInto(G, pv.a, _proj); ctx.moveTo(_proj[0], _proj[1]); projectInto(G, pv.b, _proj); ctx.lineTo(_proj[0], _proj[1]); }
    ctx.stroke();
    const line = o.kind === 'H' ? (pv.line ? { n: pv.line } : null) : (pv.p ? { p: pv.p, t: pv.t } : null);
    if (line) {
      // the cut itself: in the colour of the button that makes it (his ask, Mon 30 Nov 2026: "use different colors
      // for the dashed line connecting the two points I selected and the cut that separates them. Use the same color
      // for the dashed line of the cut and the button which says Cut"); the arc between the two stays in ink
      ctx.setLineDash([7, 5]); ctx.lineWidth = 2.6;
      if (pv.ok && o.cutInk) ctx.strokeStyle = o.cutInk;
      ctx.beginPath();
      if (o.kind === 'H') {
        const n = line.n;
        if (isUhp) {
          traceUhpGeodesic(ctx, G, W, n, true);
        } else if (isKlein) {
          const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
          ctx.moveTo(cx + Rpx * Math.cos(phi + al), cy - Rpx * Math.sin(phi + al));
          ctx.lineTo(cx + Rpx * Math.cos(phi - al), cy - Rpx * Math.sin(phi - al));
        } else {
          traceDiscLine(ctx, n, cx, cy, Rpx);
        }
      } else { const big = Math.hypot(W, H) / scaleE; ctx.moveTo(cx + scaleE * (line.p[0] - line.t[0] * big), cy - scaleE * (line.p[1] - line.t[1] * big)); ctx.lineTo(cx + scaleE * (line.p[0] + line.t[0] * big), cy - scaleE * (line.p[1] + line.t[1] * big)); }
      if (pv.ok && o.cutInk) { const ink2 = ctx.strokeStyle; ctx.save(); ctx.setLineDash([]); ctx.lineWidth = 5; ctx.strokeStyle = dark ? 'rgba(12,18,17,0.5)' : 'rgba(255,255,255,0.62)'; ctx.stroke(); ctx.restore(); ctx.strokeStyle = ink2; }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // ---- names, where there is room for them. A name stands on ONE copy of its feature and rides with it while the
  // pattern moves; when the pattern rests the names are picked anew, as a fresh page shows them (see `tags` in
  // disc.js): a name whose copy is still the one stays as it is, another comes up where it belongs, the old one goes.
  function paintNames(ctx, p, funnelArt, ideal) {
    const { o, G, W, cx, cy, Rpx, scaleE, baseS, baseR, isUhp, isKlein, isDisc, dark, ink, over, fastLod, sc, n, byF, selC, tags } = p;
    if (!o.names) return;
    const textWidth = (t) => { let w = textWidths.get(t); if (w === undefined) { w = ctx.measureText(t).width; textWidths.set(t, w); } return w; };
    const ords = o.orders || null;
    const nowT = performance.now(), dt = tags.at ? Math.min(64, Math.max(0, nowT - tags.at)) : 0, hyp = o.kind === 'H';
    tags.at = nowT;
    const FONT = '600 13px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const rest = o.rest === undefined ? true : !!o.rest;
    const needPick = tags.fresh || tags.force || (rest && !tags.picked);
    const freezeTags = fastLod && !needPick;
    if (!freezeTags) {
      if (needPick) {
        // one name per cone point: on its copy nearest the centre (if that copy is large enough to carry one)
        const nearest = new Array(n).fill(null);
        // (two copies equally near, as on a symmetric shape: the upper one, then the one further left; else the name would
        // jump from one to the other whenever the list comes in another order, as it does after a Cut)
        const sooner = (a, b) => (Math.abs(a[1] - b[1]) > 1e-6 * (1 + a[2]) ? a[1] > b[1] : a[0] < b[0]);
        for (const c of sc.cones) { if (c.cusp) continue; const d = hyp ? c.p[2] : Math.hypot(c.p[0], c.p[1]), was = nearest[c.f]; if (!was || d < was.d - 1e-7 * (1 + d) || (Math.abs(d - was.d) <= 1e-7 * (1 + d) && sooner(c.p, was.c.p))) nearest[c.f] = { c, d }; }
        // cusps: each is a point of the rim. Its horocycle of length 1 is a circle that touches the rim there, from the
        // point of it nearest the middle (at tanh(D / 2), D = ln X[2] its distance) out to the rim; the cusp's name
        // stands at that circle's middle, on the copy whose circle is largest (if it has room for a name)
        const best = new Map();
        if (isUhp) {
          const uhpScore = (c) => {
            const pt = projectIdeal(G, c.X);
            if (pt.atInf) {
              const inView = pt.y >= 16 && pt.y <= G.y0 - 8;
              return (inView ? 1e9 : 1e6) - Math.abs(pt.y - (G.y0 - G.S));
            }
            const inView = pt.x >= -pt.rad && pt.x <= W + pt.rad;
            return (inView ? 0 : -1e5) + pt.rad;
          };
          for (const c of ideal) {
            const s = uhpScore(c), was = best.get(c.f);
            if (!was || s > was.s + 1e-7 * (1 + Math.abs(s))) best.set(c.f, { c, s });
          }
          for (const [f, entry] of best) best.set(f, entry.c);
        } else {
          for (const c of ideal) { const was = best.get(c.f), z = c.X[2]; if (!was || z < was.X[2] * (1 - 1e-7) || (z <= was.X[2] * (1 + 1e-7) && (Math.abs(c.X[1] / z - was.X[1] / was.X[2]) > 1e-6 ? c.X[1] / z > was.X[1] / was.X[2] : c.X[0] / z < was.X[0] / was.X[2]))) best.set(c.f, c); }
        }
        // (1) every name finds its copy again before picking
        for (const t of tags.list) {
          t.c = null;
          if (t.kind === 'p') {
            let near = Infinity;
            for (const c of byF[t.f] || []) { if (c.cusp) continue; const w = hyp ? t.v[2] * c.p[2] - t.v[0] * c.p[0] - t.v[1] * c.p[1] : 1 + Math.hypot(t.v[0] - c.p[0], t.v[1] - c.p[1]); if (w < near) { near = w; t.c = c; } }
            if (!(near < (hyp ? TAG_NEAR_H : 1 + TAG_NEAR_E))) t.c = null;
          } else if (t.kind === 'x') {
            let near = 0.02;
            for (const c of ideal) { if (c.f !== t.f) continue; const d = Math.abs(c.X[0] / c.X[2] - t.v[0] / t.v[2]) + Math.abs(c.X[1] / c.X[2] - t.v[1] / t.v[2]); if (d < near && Math.abs(Math.log(c.X[2] / t.v[2])) < 0.7) { near = d; t.c = c; } }
          } else {
            const g = funnelArt.get(t.f), q = g && g.best;
            if (q && Math.abs(q.n[0] - t.v[0]) + Math.abs(q.n[1] - t.v[1]) + Math.abs(q.n[2] - t.v[2]) < 1e-3 * (1 + Math.abs(q.n[2]))) t.c = q;
          }
        }
        tags.list = tags.list.filter((t) => t.c);
        // (2) the pattern rests (or the page is new, or a picture of it is wanted as it will stand): the names are picked
        const want = [];
        for (const nc of nearest) if (nc && o.names[nc.c.f] && !funnelArt.has(nc.c.f)) want.push(['p', nc.c.f, nc.c, nc.c.p]);
        for (const [f, c] of best) if (o.names[f]) want.push(['x', f, c, c.X]);
        for (const [f, g] of funnelArt) if (o.names[f] && g.best) want.push(['n', f, g.best, g.best.n]);
        for (const t of tags.list) t.goal = 0;
        for (const [kind, f, c, v] of want) {
          let t = tags.list.find((q) => q.kind === kind && q.f === f && q.c === c);
          if (!t) tags.list.push((t = { kind, f, c, v: v.slice(), a: 0, goal: 1, x: 0, y: 0, seen: 0 }));
          t.goal = 1;
        }
        if (tags.fresh || tags.force || calmNames) for (const t of tags.list) t.a = t.goal;
        tags.fresh = false; tags.force = false; tags.picked = true;
      } else {
        for (const t of tags.list) {
          t.c = null;
          if (t.kind === 'p') {
            let near = Infinity;
            for (const c of byF[t.f] || []) { if (c.cusp) continue; const w = hyp ? t.v[2] * c.p[2] - t.v[0] * c.p[0] - t.v[1] * c.p[1] : 1 + Math.hypot(t.v[0] - c.p[0], t.v[1] - c.p[1]); if (w < near) { near = w; t.c = c; } }
            if (!(near < (hyp ? TAG_NEAR_H : 1 + TAG_NEAR_E))) t.c = null;
          } else if (t.kind === 'x') {
            let near = 0.02;
            for (const c of ideal) { if (c.f !== t.f) continue; const d = Math.abs(c.X[0] / c.X[2] - t.v[0] / t.v[2]) + Math.abs(c.X[1] / c.X[2] - t.v[1] / t.v[2]); if (d < near && Math.abs(Math.log(c.X[2] / t.v[2])) < 0.7) { near = d; t.c = c; } }
          } else {
            const g = funnelArt.get(t.f), q = g && g.best;
            if (q && Math.abs(q.n[0] - t.v[0]) + Math.abs(q.n[1] - t.v[1]) + Math.abs(q.n[2] - t.v[2]) < 1e-3 * (1 + Math.abs(q.n[2]))) t.c = q;
          }
        }
        tags.list = tags.list.filter((t) => t.c);
      }
    }
    // (3) each is drawn where its copy now is, as far in as it has come
    const plate = dark ? 'rgba(23,34,32,0.86)' : 'rgba(255,255,255,0.88)';
    const put = (t, x, y, room) => {
      t.x = x; t.y = y; t.seen = t.a * room;
      if (!(t.seen > 0.004)) return;
      const text = o.names[t.f], w = textWidth(text) + 8;
      ctx.globalAlpha = t.seen;
      ctx.fillStyle = plate; ctx.beginPath(); ctx.roundRect(x - w / 2, y - 9, w, 18, 5); ctx.fill();
      ctx.fillStyle = selC.has(t.f) ? ink : o.colors[t.f]; ctx.fillText(text, x, y + 0.5);
      ctx.globalAlpha = 1;
    };
    const ramp = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u);
    const k0 = !hyp ? 1 : isUhp ? 0.14 * baseS : 0.07 * baseR;
    for (const t of tags.list) {
      if (!freezeTags) {
        if (t.a < t.goal) t.a = Math.min(t.goal, t.a + dt / TAG_IN); else if (t.a > t.goal) t.a = Math.max(t.goal, t.a - dt / TAG_OUT);
      }
      const c = t.c;
      t.seen = 0;
      if (!o.names[t.f]) continue;
      if (t.kind === 'p') {
        const vp = freezeTags ? t.v : (c ? (t.v = [c.p[0], c.p[1], c.p[2]]) : t.v);
        if (!vp) continue;
        // (a copy too small to carry a name has none: towards the rim a name thins out and is gone)
        let px, py, k;
        if (!hyp) { px = cx + scaleE * vp[0]; py = cy - scaleE * vp[1]; k = scaleE; }
        else if (isDisc) { k = Rpx / (1 + vp[2]); px = cx + k * vp[0]; py = cy - k * vp[1]; }
        else { projectInto(G, vp, _proj); px = _proj[0]; py = _proj[1]; k = _proj[2]; }
        if (isUhp && (px < -20 || px > W + 20 || py < 8 || py > G.y0 - 4)) continue;
        const ringOff = ords && isRingOrder(ords[t.f]) ? 22 : (over ? 19 : 13);
        put(t, px, py - ringOff, ramp((k - k0) / (0.3 * k0)));       // (over the pane or ring badge: clear of its mark)
      } else if (t.kind === 'x') {
        const vx = freezeTags ? t.v : (c ? (t.v = [c.X[0], c.X[1], c.X[2]]) : t.v);
        if (!vx) continue;
        if (isUhp) {
          const pt = projectIdeal(G, vx);
          if (pt.atInf) {
            const ly = Math.max(24, Math.min(G.y0 - 22, pt.y - 24));
            put(t, G.cx, ly, pt.y >= 12 && pt.y <= G.y0 - 8 ? 1 : 0);
          } else if (pt.x >= -pt.rad && pt.x <= W + pt.rad) {
            put(t, pt.x, G.y0 - pt.rad, ramp((pt.rad - 15) / 5));
          }
        } else if (isKlein) {
          const z = vx[2], r0 = (z * z - 1) / (z * z + 1), rad = (Rpx * (1 - r0)) / 2, dl = Math.hypot(vx[0], vx[1]) || 1, rc = (1 + r0) / 2;
          put(t, cx + (Rpx * rc * vx[0]) / dl, cy - (Rpx * rc * vx[1]) / dl, ramp((rad - 15) / 5));
        } else {
          const z = vx[2], r0 = (z - 1) / (z + 1), rad = (Rpx * (1 - r0)) / 2, dl = Math.hypot(vx[0], vx[1]) || 1, rc = (1 + r0) / 2;
          put(t, cx + (Rpx * rc * vx[0]) / dl, cy - (Rpx * rc * vx[1]) / dl, ramp((rad - 15) / 5));
        }
      } else if (c) {
        // an open funnel's name: in its largest copy, a little beyond the cuff, where the middle's foot on it is
        t.v = [c.n[0], c.n[1], c.n[2]];
        if (c.n[2] < 0 && !c.openInf && c.rho < 60) continue;
        const d = FUNNEL_NAME_AT;
        _projV[0] = c.p0[0] * Math.cosh(d) - c.n[0] * Math.sinh(d);
        _projV[1] = c.p0[1] * Math.cosh(d) - c.n[1] * Math.sinh(d);
        _projV[2] = c.p0[2] * Math.cosh(d) - c.n[2] * Math.sinh(d);
        projectInto(G, _projV, _proj);
        const fx = _proj[0], fy = _proj[1];
        if (isUhp && (fx < 10 || fx > W - 10 || fy < 14 || fy > G.y0 - 10)) continue;
        put(t, fx, fy, 1);
      }
    }
    if (!freezeTags) tags.list = tags.list.filter((t) => t.a > 0 || t.goal > 0);
  }

  function paintRimAndCusps(ctx, p, ideal) {
    const { o, G, W, cx, cy, Rpx, isUhp, dark, ink, over, marksOff, selC, glDrewIdeal } = p;
    ctx.restore();
    if (o.kind === 'H' && !over) {
      ctx.beginPath();
      if (isUhp) { ctx.moveTo(0, G.y0); ctx.lineTo(W, G.y0); } else ctx.arc(cx, cy, Rpx, 0, TAU);
      ctx.lineWidth = 1.2; ctx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; ctx.stroke();
    }
    // (and the cusps themselves: a dot on the rim for each whose horocycle is a few pixels across, in its colour when chosen)
    if (!glDrewIdeal && ideal.length) {
      let hasCuspHi = false, hasCuspInk = false;
      const cuspHi = new Path2D(), cuspInk = new Path2D();
      for (const c of ideal) {
        const pt = projectIdeal(G, c.X);
        if (pt.atInf || pt.rad < 2.5) continue;
        if (isUhp && (pt.x < -10 || pt.x > W + 10)) continue;
        const x = pt.x, y = pt.y, r = Math.max(1.3, Math.min(3.6, 0.2 * pt.rad)), on = selC.has(c.f);
        if (marksOff && !on) continue;
        if (on) { cuspHi.moveTo(x + r + 2.6, y); cuspHi.arc(x, y, r + 2.6, 0, TAU); hasCuspHi = true; }
        cuspInk.moveTo(x + r, y); cuspInk.arc(x, y, r, 0, TAU); hasCuspInk = true;
      }
      if (hasCuspHi) { ctx.fillStyle = dark ? 'rgba(255,214,64,0.95)' : 'rgba(255,196,0,0.98)'; ctx.fill(cuspHi); }
      if (hasCuspInk) { ctx.fillStyle = ink; ctx.fill(cuspInk); }
    }
  }

  /**
   * Paint all hyperbolic/Euclidean pattern layers (inside clip) onto `ctx`.
   * Leaves `ctx` saved & clipped so either blur handover or `paintOverlay` closes it cleanly.
   */
  function paintPattern(ctx, p) {
    const { o, G, W, H, cx, cy, Rpx, isUhp, ground, isFluid, over, usedGL } = p;
    ctx.save();
    ctx.beginPath();
    if (o.kind === 'H') { if (isUhp) ctx.rect(0, 0, W, G.y0); else ctx.arc(cx, cy, Rpx, 0, TAU); } else ctx.rect(0, 0, W, H);
    if (!over && !usedGL && !isFluid) { ctx.fillStyle = ground; ctx.fill(); }
    ctx.clip();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    const funnelArt = paintFunnels(ctx, p);
    paintFriezeTint(ctx, p);
    const outlineFirst = !!(o.collar && (o.collar.outlineOnly || (Array.isArray(o.collar) && o.collar.some((c) => c && c.outlineOnly))));
    if (outlineFirst) paintCollars(ctx, p);
    paintCommas(ctx, p);
    paintWeave(ctx, p);
    if (!outlineFirst) paintCollars(ctx, p);
    paintCones(ctx, p);
    paintFunnelCuffs(ctx, p, funnelArt);
    paintLinesAndRungs(ctx, p);
    return funnelArt;
  }

  /**
   * Paint unblurred UI overlay layers (cut preview, feature names/tags), restore clip,
   * and draw the outer rim and ideal cusp dots.
   */
  function paintOverlay(ctx, p, funnelArt) {
    const ideal = p.o.kind === 'H' && p.sc.ideal ? p.sc.ideal : [];
    paintPreview(ctx, p);
    paintNames(ctx, p, funnelArt, ideal);
    paintRimAndCusps(ctx, p, ideal);
  }

  return { paintPattern, paintOverlay };
}
