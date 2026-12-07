// disc.js — the pattern pane: the chainmail in the Poincare disc (or, for 2222, in the plane), on a 2D canvas.
//
//   const D = createDisc(canvas, { onTap(point), onPan(from, to, batch, anew), onPanEnd(), onReset(), onMotion() });
//   D.wheel(ev)  D.pointer(ev)  D.step(now)   a drag, a swipe, a fling: taken in, then made a frame at a time
//                                             (onMotion says that there is something to make: ask for a frame)
//   D.draw({ kind, scene, collar, weave, levelGap, colors, sel: { cones: Set(f), cuts: Set(c) }, preview, names, ink, dark })
//   D.radius()   the distance from the centre out to which a scene is wanted
//   D.toPoint(x, y)  the picture's point under a css pixel (null outside the disc)
//
// The disc: a point p of the hyperboloid is drawn at its Poincare point; the plane (2222): model units scaled.
// Collars are drawn tier by tier (the last cone point lowest), each a dark-edged ribbon as wide as the pattern is
// large there. `collar` holds, for every feature, its rim (the chainmail) or the strands of another print (prints.js:
// ribbons, lines, filled shapes); `weave`, bands along lines, lies under them. (Until Wed 2 Dec 2026 the cuts could
// be drawn as dark belts on top, a tick box: he asked for it to go.)

import { apply, mcross, mdot, unitPt } from './hyp.js';
import { arcOn, traceDiscLine } from './arcs.js';
import { chartGeom, projectInto, scaleAt as chartScaleAt, scaleMax, unproject, projectIdeal, markAngleChart, viewRadius, sightOf } from './chart.js';
import { SPHERE_CHARTS, normSphereChart, sphereChartGeom, projectSphereInto, unprojectSphere, sphereScaleAt, s2ToPeirce, peirceVisibleTiles, peirceConformalScale, markAngleSphere, PEIRCE_K, PEIRCE_TILE } from './sphere-chart.js';
import { createSphereDrawer } from './sphere-draw.js';
import { EUCLID_CHARTS, normEuclidChart, defaultRiemannView, clampLpPanY, euclidChartGeom, unprojectEuclid, euclidScaleAt, euclidViewRadius } from './euclid-chart.js';
import { createEuclidDrawer } from './euclid-draw.js';
import { createChainGL } from './chain-gl.js';
import { createDomainGLPass } from './domain-gl.js';
import { markShape, markRadius, markAngle, marked, isRingOrder, markBadge, MARK_UNIT, MARK_FADE, MARK_BADGE_R, mirrorInk } from './marks.js';
import { subdivideH2, subdivideE2 } from './smooth.js';
import { psuMaxTravel, eMaxTravelPx } from '../../two-features-two-handles/src/motion-60hz.js';
import { attachPatternGestures } from './pattern-gestures.js';
import { setUhpViewport, setUhpCollarForTiles } from './pattern.js';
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
const EDGE_MIN = 0.8, EDGE_FLOOR = 0.2;
const mixHex = (a, b, t) => { const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16), ch = (s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return `rgb(${ch(16)},${ch(8)},${ch(0)})`; };

export const PAT_TIER_FACTORS = [1.0, 0.85, 0.74];
export const PAT_MAX_SIDE = 1200;
export const PAT_PX_PER_CSS_MIN = 1.1;
export function patDprOf(i, dpr, W, H) {
  const d = Math.max(0.25, dpr || 1);
  const side = Math.max(1, W || 1, H || 1);
  const baseDpr = Math.min(d, PAT_MAX_SIDE / side);
  const floorDpr = Math.min(baseDpr, PAT_PX_PER_CSS_MIN);
  const f = PAT_TIER_FACTORS[Math.max(0, Math.min(PAT_TIER_FACTORS.length - 1, i | 0))];
  return Math.max(floorDpr, baseDpr * f);
}

const NONE = Object.freeze([]);
export function createDisc(canvas, { onTap = () => {}, onPan = () => {}, onPanEnd = () => {}, onReset = () => {}, onMotion = () => {}, onTurn = () => {}, onZoom = () => {}, isWheelZoomKey = () => false, isPainting = () => false, onPaintStart = () => {}, onPaintMove = () => {}, onPaintEnd = () => {} } = {}) {
  const clampPatZoom = (z) => (Number.isFinite(z) && z > 0 ? Math.max(0.35, Math.min(D.kind === 'H' ? 32.0 : 8.0, z)) : 1);
  const baseCtx = canvas.getContext('2d');
  let ctx = baseCtx;
  const patPools = PAT_TIER_FACTORS.map(() => {
    const c = document.createElement('canvas');
    return { canvas: c, ctx: c.getContext('2d') };
  });
  let pat2d = patPools[0].canvas;
  let pat2dCtx = patPools[0].ctx;
  let lastPatScale = 1.0;
  let c2RimKey = '';
  let lastUsedRimOnly = false;
  const chainGL = createChainGL(canvas);
  let domainGLPass = null;
  let customDomainGL = false;
  let lastDomainOpts = null;
  let lastDomainInfo = null;
  const ensureDomainGLPass = () => {
    if (!domainGLPass && !customDomainGL && chainGL && chainGL.isReady()) {
      domainGLPass = createDomainGLPass(chainGL.getGL(), chainGL.getEmptyVao(), chainGL);
    }
    return domainGLPass;
  };
  const canUseChainGL = (collar, allowRipples = false, allowPebbles = false) => {
    if (!collar || !collar.length) return false;
    for (let i = 0; i < collar.length; i++) {
      const got = collar[i];
      if (!got || !got.strands) continue;
      for (let j = 0; j < got.length; j++) {
        const s = got[j];
        if (!s) continue;
        const look = s.look || 'mail';
        if (s.level !== undefined) {
          if (!allowRipples || (look !== 'plain' && look !== 'mail')) return false;
        } else if (look === 'plain') {
          if (!allowRipples) return false;
        } else if (look === 'fill' || look === 'edge') {
          if (!allowPebbles) return false;
        } else if (look !== 'mail') {
          return false;
        }
      }
    }
    return true;
  };
  const buildDomOpts = (o, base) => ({
    ...base,
    collar: o.collar || NONE,
    weave: o.weave || null,
    woven: !!o.woven,
    commas: o.commas || null,
    scene: o.scene || null,
    domain: o.domain || o.fluidDomain || null,
    print: o.print || o.look || null,
    printKind: o.print || o.look || null,
    model: o.model || null,
    theta: o.theta || null,
    marks: o.marks !== false,
    over: !!o.over,
    fluid: !!o.fluid,
    sel: o.sel || null,
    preview: o.preview || null,
    names: o.names || null,
    cutInk: o.cutInk || null,
    st: o.st || (o.model && o.model.st) || null,
    canonicalRenderOpts: o.canonicalRenderOpts || null,
  });
  const subH2Cache = new WeakMap();
  const subH2LodCache = new WeakMap();
  const subE2Cache = new WeakMap();
  const subE2RadCache = new WeakMap();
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
  const textWidths = new Map();
  const uhpCollarInfoCache = new WeakMap();
  const D = { canvas, kind: 'H', chart: 'disc', sphereChart: 'globe', peircePan: [0, 0], euclidChart: 'plane', euclidSubtype: 'wallpaper', riemannView: defaultRiemannView('wallpaper'), lpPanY: 0, uhpAngle: 0, scaleE: 1, zoom: 1, cover: 0, cellScale: 1 };
  const drawSphereProjected = createSphereDrawer();
  const drawEuclidProjected = createEuclidDrawer();
  let W = 2, H = 2, dpr = 1, cx = 1, cy = 1, RpxBase = 1, Rpx = 1;
  let rectLeft = 0, rectTop = 0, sizeDirty = true, rectDirty = true;
  /**
   * A flat pattern's pixels to the plane's unit: 2.35 units in the disc's radius (so 2.5 to the nearer edge of the
   * picture), as on the pane of Two features, two handles, scaled by D.cellScale (<= 1) for high-order wallpapers
   * whose translation torus is wider than 2222's (area 4) so starting feature size & fluid sharpness match 2222.
   * A rosette is fitted the other way (D.cover > 0, set by the page): the picture's corners stand D.cover units from
   * its middle, whatever its shape, so that all of it lies in the plane the page holds for the rosette.
   */
  const scaleEOf = () => (D.cover > 0 ? (0.5 * Math.hypot(W, H)) / D.cover : (RpxBase / 2.35) * D.cellScale) * D.zoom;
  /** Fit the plane by the picture's corners (r units from the middle to a corner at zoom 1), or as every flat pattern is (0). */
  D.setCover = (r) => {
    const v = Number.isFinite(r) && r > 0 ? r : 0;
    if (v === D.cover) return;
    D.cover = v;
    if (W > 2 && H > 2) D.scaleE = scaleEOf();
    drawG = null;
    c2RimKey = '';
  };
  /** Normalize Euclidean wallpaper display scale relative to 2222 (1 = unscaled, < 1 = zoomed out for wider tori like *632). */
  D.setCellScale = (s) => {
    const v = Number.isFinite(s) && s > 0 ? Math.min(1, Math.max(0.25, s)) : 1;
    if (Math.abs(v - D.cellScale) < 1e-9) return;
    D.cellScale = v;
    if (W > 2 && H > 2) D.scaleE = scaleEOf();
    drawG = null;
    c2RimKey = '';
  };
  /** The picture's half-width and half-height in a flat pattern's own measure, as it now stands. */
  D.halfE = () => { ensureSize(); return [W / (2 * D.scaleE), H / (2 * D.scaleE)]; };
  const geom = () => chartGeom(D.chart, W, H, D.uhpAngle, D.zoom);
  const sphereGeom = () => sphereChartGeom(D.sphereChart, W, H, D.peircePan, D.zoom);
  D.sphereGeom = () => { ensureSize(); return sphereGeom(); };
  D.setPeircePan = (pan) => { D.peircePan = Array.isArray(pan) && pan.length >= 2 ? [pan[0] || 0, pan[1] || 0] : [0, 0]; };
  D.setEuclidSubtype = (sub) => {
    D.euclidSubtype = sub === 'rosette' || sub === 'frieze' ? sub : 'wallpaper';
    D.euclidChart = normEuclidChart(D.euclidChart, D.euclidSubtype);
    drawG = null;
    c2RimKey = '';
  };
  D.setRiemannView = (R) => { if (Array.isArray(R) && R.length === 9) D.riemannView = R.slice(); };
  D.setLpPanY = (y) => { D.lpPanY = clampLpPanY(y); };
  D.euclidGeom = () => {
    ensureSize();
    return euclidChartGeom(D.euclidChart, W, H, {
      subtype: D.euclidSubtype,
      zoom: D.zoom,
      scaleE: D.scaleE,
      cellScale: D.cellScale,
      riemannView: D.riemannView,
      lpPanY: D.lpPanY,
    });
  };
  function syncUhpViewport(G0 = null) {
    if (D.chart === 'uhp' && W > 2 && H > 2) {
      const G = G0 || geom();
      setUhpViewport({
        W: G.W, H: G.H, cx: G.cx, y0: G.y0, S: G.S, cosA: G.cosA, sinA: G.sinA,
        xMin: -G.cx / G.S, xMax: (G.W - G.cx) / G.S, yMin: Math.max(0, (G.y0 - G.H) / G.S), yMax: G.y0 / G.S,
      });
    } else {
      setUhpViewport(null);
    }
  }
  D.setZoom = (z) => {
    const nz = clampPatZoom(z);
    if (Math.abs(nz - D.zoom) < 1e-9) return D.zoom;
    D.zoom = nz;
    if (W > 2 && H > 2) {
      Rpx = RpxBase * D.zoom;
      D.scaleE = scaleEOf();
    }
    drawG = null;
    c2RimKey = '';
    syncUhpViewport();
    return D.zoom;
  };
  D.setChart = (chart, uhpAngle = 0) => {
    if (SPHERE_CHARTS.includes(chart)) {
      D.sphereChart = chart;
      return;
    }
    if (EUCLID_CHARTS.includes(chart)) {
      D.euclidChart = normEuclidChart(chart, D.euclidSubtype);
      drawG = null;
      c2RimKey = '';
      return;
    }
    D.chart = chart === 'uhp' || chart === 'klein' ? chart : 'disc';
    D.uhpAngle = Number.isFinite(uhpAngle) ? uhpAngle : 0;
    drawG = null;
    syncUhpViewport();
  };
  function syncRect() {
    const r = canvas.getBoundingClientRect();
    rectLeft = r.left; rectTop = r.top;
    rectDirty = false;
    if (sizeDirty || Math.abs(r.width - W) > 0.25 || Math.abs(r.height - H) > 0.25) {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      W = r.width; H = r.height; cx = W / 2; cy = H / 2;
      RpxBase = Math.max(10, (0.94 * Math.min(W, H)) / 2);
      Rpx = RpxBase * D.zoom;
      for (let i = 0; i < patPools.length; i++) {
        const pd = patDprOf(i, dpr, W, H);
        const bw = Math.max(2, Math.round(W * pd));
        const bh = Math.max(2, Math.round(H * pd));
        if (patPools[i].canvas.width !== bw || patPools[i].canvas.height !== bh) {
          patPools[i].canvas.width = bw;
          patPools[i].canvas.height = bh;
        }
      }
      if (chainGL && chainGL.prepare2DTargets) chainGL.prepare2DTargets(patPools[0].canvas.width, patPools[0].canvas.height, w, h, dpr, patPools.map((p) => [p.canvas.width, p.canvas.height]));
      if (chainGL && chainGL.prewarmAll) chainGL.prewarmAll(w, h, dpr);
      ensureDomainGLPass();
      // (the disc is as large as on the pane of Two features, two handles, which lies under this canvas: 0.94 of the half)
      D.scaleE = scaleEOf();
      c2RimKey = '';
      drawG = null;
      sizeDirty = false;
      syncUhpViewport();
    }
  }
  function ensureSize() {
    if (sizeDirty || W <= 2 || H <= 2) syncRect();
  }
  function getRect() {
    if (rectDirty || sizeDirty || W <= 2 || H <= 2) syncRect();
    return { left: rectLeft, top: rectTop, width: W, height: H };
  }
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { sizeDirty = true; rectDirty = true; }).observe(canvas);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => { sizeDirty = true; rectDirty = true; }, { passive: true });
    window.addEventListener('scroll', () => { rectDirty = true; }, { passive: true });
  }
  D.resize = () => { sizeDirty = true; rectDirty = true; syncRect(); };
  D.invalidateSize = () => { sizeDirty = true; rectDirty = true; };
  D.rect = getRect;
  /** The canvas may have moved on the page (the page says so when what stands above it changed its size): its place is read anew at its next use. */
  D.invalidateRect = () => { rectDirty = true; };
  /** How far out a scene is needed: to where a collar is about a pixel and a half across (the chart), or to the canvas's corners (the plane). */
  D.radius = () => {
    ensureSize();
    if (D.kind === 'H') return viewRadius(geom());
    if (D.kind === 'S' || D.kind === 'B') return 2;
    if (D.kind === 'E' && D.euclidChart !== 'plane') return euclidViewRadius(D.euclidGeom());
    return Math.hypot(W, H) / (2 * D.scaleE) + 0.5;
  };
  D.toPoint = (x, y) => {
    ensureSize();
    if (D.kind === 'B') return null;
    if (D.kind === 'H') return unproject(geom(), x, y);
    if (D.kind === 'S') return unprojectSphere(sphereGeom(), x, y);
    if (D.kind === 'E' && D.euclidChart !== 'plane') return unprojectEuclid(D.euclidGeom(), x, y);
    const u = (x - cx) / D.scaleE, v = -(y - cy) / D.scaleE;
    return { z: [u, v], p: [u, v, 1] };
  };
  let drawG = null;
  /** css pixels per unit of length at a point. */
  const scaleAt = (p) => {
    if (D.kind === 'H') return chartScaleAt(drawG || geom(), p);
    if (D.kind === 'S') return sphereScaleAt(sphereGeom(), p);
    if (D.kind === 'E' && D.euclidChart !== 'plane') return euclidScaleAt(D.euclidGeom(), p);
    return D.scaleE;
  };
  D.unitAt = (p) => 1 / scaleAt(p);
  /** A band of the weave narrower than this where it is widest (px) is left out. */
  const BAND_MIN = 0.6;
  /** How far from the middle a line may pass for a band of that half-width along it still to be that wide somewhere. */
  D.sightOf = (half) => { ensureSize(); return sightOf(geom(), half, BAND_MIN); };
  const _proj = [0, 0, 0], _projV = [0, 0, 0];
  const kagomeBuf = new Float64Array(400), kagomeY3 = [0, 0, 0], kagomePB = [];
  const X = (p) => (D.kind === 'H' ? projectInto(drawG || geom(), p, _proj)[0] : D.kind === 'S' ? projectSphereInto(sphereGeom(), p, _proj)[0] : cx + D.scaleE * p[0]);
  const Y = (p) => (D.kind === 'H' ? projectInto(drawG || geom(), p, _proj)[1] : D.kind === 'S' ? projectSphereInto(sphereGeom(), p, _proj)[1] : cy - D.scaleE * p[1]);
  let X2Buf = new Float64Array(128), Y2Buf = new Float64Array(128), K2Buf = new Float64Array(128);

  // The names in the picture (his note, Wed 2 Dec 2026: "when I scroll, my corner point indicators are rapidly moving,
  // which is distracting. Instead, they should fade in when I stop moving. So the original ones should just scroll
  // off, and the new ones fade in after the movement stops"). Until then a name was drawn, each frame, on the copy of
  // its feature then nearest the middle, and jumped from copy to copy as they passed. Now a name is a tag on one copy:
  //   kind 'p' a point (a cone point, an end of a handle), 'x' a cusp (a point of the rim), 'n' an open funnel (a line)
  //   v    where that copy is, in the picture (the page carries it along with every move it makes: D.carry)
  //   a    how far in it has come (0 to 1), goal: where that is going
  // While the pattern moves, the tags ride; when it rests (the page says so: o.rest), they are picked anew.
  const tags = { list: [], fresh: true, picked: false, force: false, at: 0 };
  const TAG_IN = 200, TAG_OUT = 140, TAG_NEAR_H = Math.cosh(0.3), TAG_NEAR_E = 0.3;
  const calmNames = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** The page has moved the picture by the motion S (the hyperbolic plane): the names go with their copies. */
  D.carry = (S) => { for (const t of tags.list) t.v = apply(S, t.v); tags.picked = false; };
  /** ... or by a slide of the flat plane. */
  D.carryFlat = (dx, dy) => { for (const t of tags.list) if (t.kind === 'p') t.v = [t.v[0] + dx, t.v[1] + dy, 1]; tags.picked = false; };
  /** ... or by any motion of the flat plane (a turn under two fingers): at(point) is where the point comes to. */
  D.carryFlatBy = (at) => { for (const t of tags.list) if (t.kind === 'p') t.v = at(t.v); tags.picked = false; };
  /** The pattern has changed under the names (a slider): they are picked anew when it rests. */
  D.namesMoved = () => { tags.picked = false; };
  /** Another surface, or a jump of the picture: the names are put up afresh, at once. */
  D.resetNames = () => { tags.list = []; tags.fresh = true; tags.picked = false; };
  /** The next picture shows the names as they will stand at rest, at once (for a picture that is to be read). */
  D.settleNames = () => { tags.force = true; };
  /** Is a name still coming up or going? Is a pick still owed (the pattern has moved and not yet rested)? */
  D.fading = () => tags.list.some((t) => t.a !== t.goal);
  D.namesPending = () => !tags.picked || tags.force || tags.list.some((t) => t.a !== t.goal);
  /** For the checks: the names as last drawn. */
  /** What the last picture marked (for the checks): { n: { order: how many shapes }, big: { order: the largest, { x, y, r, ang } in CSS px }, dots }. */
  let markStats = { n: {}, big: {}, dots: 0 };
  let pendingMarkStats = null;
  function computeMarkStatsFromArgs(a) {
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
  D.marks = () => {
    if (pendingMarkStats) {
      markStats = computeMarkStatsFromArgs(pendingMarkStats);
      pendingMarkStats = null;
    }
    return markStats;
  };
  /**
   * What of the group's marks the last picture was handed to draw (for the checks; WebGL2 and the 2D path draw from
   * the same lists): { off: the marks' key is off, cones: points with a mark, mirrors, crosses: lines of crosscaps,
   * segs: a crown's stretches of mirror, glides, ideal: dots of points at infinity }.
   */
  let shownRef = null;
  D.marksShown = () => {
    const r = shownRef, len = (a) => (a ? a.length : 0), count = (a, key) => { let k = 0; if (a) for (const l of a) if (l[key]) k++; return k; };
    return r ? { off: r.off, cones: len(r.cones), lines: len(r.lines), mirrors: count(r.lines, 'mirror'), crosses: count(r.lines, 'cross'), arcs: count(r.lines, 'arc'), open: count(r.lines, 'open'), segs: len(r.segs), glides: len(r.glides), ideal: len(r.ideal) } : null;
  };
  /** How the last picture drew its commas (for the checks): { round: copies drawn as curves, plain: with straight sides, sizes: how large each feature's print is }. */
  let commaStats = { round: 0, plain: 0, sizes: [] }, s2x = new Float64Array(64), s2y = new Float64Array(64);
  D.commaStats = () => commaStats;
  D.names = () => tags.list.map((t) => ({ kind: t.kind, f: t.f, x: t.x, y: t.y, a: t.a, goal: t.goal, seen: t.seen }));

  D.draw = (o) => {
    lastUsedRimOnly = false;
    D.kind = o.kind;
    commaStats = { round: 0, plain: 0, sizes: o.commas && o.commas.size ? Array.from(o.commas.size) : [] };
    if (o.euclidSubtype !== undefined) D.setEuclidSubtype(o.euclidSubtype);
    if (o.riemannView !== undefined) D.setRiemannView(o.riemannView);
    if (o.lpPanY !== undefined) D.setLpPanY(o.lpPanY);
    if (o.chart !== undefined) {
      if (SPHERE_CHARTS.includes(o.chart)) D.sphereChart = o.chart;
      else if (o.kind === 'E' && EUCLID_CHARTS.includes(o.chart)) D.euclidChart = normEuclidChart(o.chart, D.euclidSubtype);
      else D.chart = o.chart === 'uhp' || o.chart === 'klein' ? o.chart : 'disc';
    }
    if (o.euclidChart !== undefined) D.euclidChart = normEuclidChart(o.euclidChart, D.euclidSubtype);
    if (o.sphereChart !== undefined) D.sphereChart = normSphereChart(o.sphereChart);
    if (o.peircePan !== undefined) D.setPeircePan(o.peircePan);
    if (o.uhpAngle !== undefined) D.uhpAngle = Number.isFinite(o.uhpAngle) ? o.uhpAngle : 0;
    if (o.zoom !== undefined) D.setZoom(o.zoom);
    ensureSize();
    const G = geom();
    drawG = G;
    syncUhpViewport(G);
    const lod = Math.max(0, Math.min(1, o.lod || 0));
    const drsTier = o.drsTier || 0;
    const fastLod = lod >= 0.25;
    const chart = D.chart, uhpAngle = D.uhpAngle, isUhp = chart === 'uhp', isKlein = chart === 'klein', isDisc = !isUhp && !isKlein;
    const uhpRotN = (n) => [G.cosA * n[0] - G.sinA * n[1], G.sinA * n[0] + G.cosA * n[1], n[2]];
    const uhpLineX = (nx, a, b, s, v) => G.cx + G.S * ((b - 2 * s * v + a * v * v) / (nx + (nx >= 0 ? 1 : -1) * Math.sqrt(Math.max(0, 1 + 2 * a * s * v - a * a * v * v))));
    const traceUhpGeodesic = (path, n, moveFirst = true) => {
      const [nx, ny, nz] = uhpRotN(n), a = nz - ny, b = nz + ny;
      if (Math.abs(a) < 1e-3) {
        if (Math.abs(nx) < 1e-6) return;
        const vTop = (G.y0 + 8) / G.S, N = 16;
        for (let i = 0; i <= N; i++) {
          const v = (vTop * i) / N, px = uhpLineX(nx, a, b, 0, v), py = G.y0 - G.S * v;
          if (i === 0 && moveFirst) path.moveTo(px, py); else path.lineTo(px, py);
        }
        return;
      }
      const sx = G.cx + G.S * (nx / a), rPx = G.S / Math.abs(a);
      if (sx + rPx < -10 || sx - rPx > W + 10 || rPx < 0.4) return;
      if (moveFirst) path.moveTo(sx + rPx, G.y0);
      path.arc(sx, G.y0, rPx, 0, Math.PI, true);
    };
    // A line of the pattern is round, and is drawn round: laid into its path as the arc of a circle it is (arcs.js,
    // which says why: his note of Thu 3 Dec 2026 on lines that broke while the picture moved).
    // The circle a line lies on: of the line with the normal (n0, n1, n2), n0² + n1² − n2² = 1. In the disc it is
    // the circle about (n0, n1) / n2 with radius 1 / |n2|; in the half-plane the half circle on the rim's line that
    // traceUhpGeodesic draws. Null where there is none to speak of (a line of the half-plane that stands upright,
    // which is drawn as before).
    const circleOf = (n0, n1, n2) => {
      if (isUhp) {
        const [nx, ny, nz] = uhpRotN([n0, n1, n2]), a = nz - ny;
        return Math.abs(a) < 1e-3 ? null : { x: G.cx + G.S * (nx / a), y: G.y0, r: G.S / Math.abs(a) };
      }
      return { x: cx + (Rpx * n0) / n2, y: cy - (Rpx * n1) / n2, r: Rpx / Math.abs(n2) };
    };
    const traceDiscGeodesic = (path, n) => traceDiscLine(path, n, cx, cy, Rpx);
    const dark = !!o.dark, ground = dark ? '#172220' : '#f3faf8', ink = o.ink || (dark ? '#e8e8ee' : '#22222a'), edge = dark ? '#0c1211' : '#1d1d24';
    const isFluid = !!o.fluid;
    // The marks of the group, off (o.marks === false; his note of Fri 4 Dec 2026, 14:45: "an icon next to the patterns
    // icon that allow me to turn generators and mirrors on and off"). Then nothing of these is drawn: a point's mark
    // (the lens, the triangle, the square, a ring with its number, a dot), a mirror's line, a crown's stretches of
    // mirror, the dashed line of a crosscap or a glide, the dot of a point at infinity. What the scissors have chosen
    // keeps its mark and its line, lit as before: that is the cutting's own display, and it says which. The arcs
    // between a polygon's corners, the funnels' cuffs and a strip's edges are no marks, and stay.
    const marksOff = o.marks === false;

    // ---- Thurston bad orbifolds ('B'): lifted-cover holonomy obstruction diagram
    if (o.kind === 'B') {
      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;
      lastDomainOpts = null; lastDomainInfo = null;
      if (chainGL) chainGL.setVisible(false);
      c2RimKey = '';
      lastPatScale = 1.0;
      baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      baseCtx.clearRect(0, 0, W, H);
      ctx = baseCtx;
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, W, H);
      const bd = o.bad;
      if (!bd) return;
      const rG = Math.max(24, Rpx * 0.72);
      const gx = (u) => cx + rG * u, gy = (v) => cy - rG * v;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      // Soft backdrop sphere
      const bgGrad = ctx.createRadialGradient(cx - 0.25 * rG, cy - 0.25 * rG, 0.08 * rG, cx, cy, rG * 1.06);
      bgGrad.addColorStop(0, dark ? '#22322f' : '#ffffff');
      bgGrad.addColorStop(1, dark ? '#131d1b' : '#dfeae7');
      ctx.beginPath(); ctx.arc(cx, cy, rG * 1.02, 0, TAU); ctx.fillStyle = bgGrad; ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = dark ? '#4d5d5a' : '#8aa09c'; ctx.stroke();
      // Wedges of the lifted cover
      const wedgeCols = dark
        ? ['rgba(86,180,233,0.22)', 'rgba(213,94,0,0.20)', 'rgba(0,158,115,0.22)', 'rgba(204,121,167,0.22)']
        : ['rgba(0,114,178,0.16)', 'rgba(213,94,0,0.14)', 'rgba(0,158,115,0.16)', 'rgba(136,46,114,0.14)'];
      const strokeW = dark ? 'rgba(210,224,220,0.42)' : 'rgba(40,56,64,0.34)';
      for (let i = 0; i < (bd.wedges || []).length; i++) {
        const w = bd.wedges[i], pts = w.pts || w;
        if (!pts || pts.length < 3) continue;
        ctx.beginPath();
        for (let j = 0; j < pts.length; j++) {
          const px = gx(pts[j][0]), py = gy(pts[j][1]);
          if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = w.color || wedgeCols[i % wedgeCols.length];
        ctx.fill();
        ctx.lineWidth = 1.0; ctx.strokeStyle = strokeW; ctx.stroke();
      }
      // Mirror walls (for *p, *pq)
      if (bd.mirrorWalls && bd.mirrorWalls.length) {
        ctx.strokeStyle = dark ? '#f26d6d' : '#c62828';
        ctx.lineWidth = 2.4;
        for (const seg of bd.mirrorWalls) {
          const pts = seg.pts || seg;
          if (!pts || pts.length < 2) continue;
          ctx.beginPath();
          for (let j = 0; j < pts.length; j++) {
            const px = gx(pts[j][0]), py = gy(pts[j][1]);
            if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      }
      // Holonomy collision arc
      if (bd.collisionArc && bd.collisionArc.length >= 2) {
        ctx.save();
        ctx.strokeStyle = dark ? '#ffab40' : '#d84315';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        for (let j = 0; j < bd.collisionArc.length; j++) {
          const px = gx(bd.collisionArc[j][0]), py = gy(bd.collisionArc[j][1]);
          if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      }
      // Poles
      const drawPole = (pole, col) => {
        if (!pole) return;
        const px = gx(pole.x ?? pole[0] ?? 0), py = gy(pole.y ?? pole[1] ?? 0);
        ctx.beginPath(); ctx.arc(px, py, 6.2, 0, TAU);
        ctx.fillStyle = col; ctx.fill();
        ctx.lineWidth = 1.6; ctx.strokeStyle = ground; ctx.stroke();
        if (pole.label) {
          ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          const ly = py < cy ? py - 15 : py + 15;
          ctx.fillStyle = ink; ctx.fillText(pole.label, px, ly);
        }
      };
      drawPole(bd.topPole, o.colors[0] || '#0072B2');
      drawPole(bd.botPole, o.colors[1] || '#D55E00');
      // Title & caption
      ctx.textAlign = 'center';
      ctx.fillStyle = ink;
      ctx.font = '600 14px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      if (bd.title) ctx.fillText(bd.title, cx, Math.max(20, cy - rG - 22));
      ctx.fillStyle = dark ? 'rgba(232,232,238,0.78)' : 'rgba(34,34,42,0.75)';
      ctx.font = '500 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      const cap = bd.caption || bd.subtitle || '';
      if (cap) {
        const maxW = Math.max(180, W - 28);
        const words = cap.split(/\s+/), linesT = [];
        let cur = '';
        for (const wd of words) {
          const nxt = cur ? cur + ' ' + wd : wd;
          if (ctx.measureText(nxt).width > maxW && cur) { linesT.push(cur); cur = wd; } else cur = nxt;
        }
        if (cur) linesT.push(cur);
        const baseY = Math.min(H - 12 - (linesT.length - 1) * 15, cy + rG + 24);
        linesT.slice(0, 3).forEach((ln, idx) => ctx.fillText(ln, cx, baseY + idx * 15));
      }
      ctx.restore();
      return;
    }

    // ---- Spherical orbifolds ('S'): 3D globe (orthographic), Stereographic, or Peirce Quincuncial
    if (o.kind === 'S') {
      lastDomainOpts = null; lastDomainInfo = null;
      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;
      const scS = o.scene, viewS = o.sphereView || (scS && scS.view) || [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const nS = o.colors.length && o.names ? o.names.length : o.collar.length;
      const xform3 = (M, q) => [
        M[0] * q[0] + M[1] * q[1] + M[2] * q[2],
        M[3] * q[0] + M[4] * q[1] + M[5] * q[2],
        M[6] * q[0] + M[7] * q[1] + M[8] * q[2],
      ];

      // Hardware WebGL2 cubemap + GPU motion blur fast path for ALL 3 spherical charts (globe, stereo, peirce)!
      if (!isFluid && o.sphereCanonScene && chainGL && chainGL.isReady() && typeof chainGL.renderSphere === 'function') {
        const isPhoneS = typeof window !== 'undefined' && (
          (typeof screen !== 'undefined' && Math.min(screen.width || 9999, screen.height || 9999) <= 500) ||
          (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches && Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 500)
        );
        const drewSphereGL = chainGL.renderSphere({
          o: { ...o, ground, edge, ink, mirrorInk: o.mirrorInk || mirrorInk(dark, false) },
          canonScene: o.sphereCanonScene,
          viewS,
          W,
          H,
          dpr,
          cx,
          cy,
          Rpx,
          RpxBase,
          sphereChart: D.sphereChart,
          peircePan: o.peircePan || D.peircePan,
          zoom: o.zoom || D.zoom,
          motion: o.motion || null,
          isPhone: isPhoneS,
        });
        if (drewSphereGL) {
          lastPatScale = 1.0;
          const refSc = scS && scS.cones && scS.cones.length ? scS : o.sphereCanonScene;
          const useViewOnRef = refSc === o.sphereCanonScene;
          shownRef = { off: marksOff, cones: marksOff ? null : refSc.cones, lines: null, segs: marksOff ? null : refSc.segs, glides: marksOff ? null : refSc.glides, ideal: null };
          pendingMarkStats = null;
          markStats = { n: {}, big: {}, dots: 0 };
          const G = D.sphereChart === 'globe' ? null : sphereGeom();
          if (!marksOff && !o.motion && refSc.cones) {
            const ordsS = o.orders || null;
            if (D.sphereChart === 'globe') {
              for (let i = 0; i < refSc.cones.length; i++) {
                const c = refSc.cones[i];
                if (!c.p) continue;
                const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
                if (p[2] < 0.02) continue;
                const ord = ordsS ? ordsS[c.f] : (c.order || 0);
                const px = cx + Rpx * p[0], py = cy - Rpx * p[1];
                const r = Math.max(3.0, Math.min(7.5, markRadius(Rpx * 0.72, MARK_UNIT) * (0.82 + 0.18 * p[2])));
                if (isRingOrder(ord) && r >= MARK_BADGE_R) {
                  markStats.n[ord] = (markStats.n[ord] || 0) + 1;
                  if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang: 0, corner: !!c.corner };
                } else if (marked(ord) && r >= 1.6) {
                  const t0 = c.T ? (useViewOnRef ? xform3(viewS, [c.T[0], c.T[3], c.T[6]]) : [c.T[0], c.T[3], c.T[6]]) : [1, 0, 0];
                  const ang = Math.atan2(-t0[1], t0[0]);
                  markStats.n[ord] = (markStats.n[ord] || 0) + 1;
                  if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang, corner: !!c.corner };
                } else {
                  markStats.dots++;
                }
              }
            } else if (D.sphereChart === 'stereo') {
              const outP = [0, 0, 0];
              for (let i = 0; i < refSc.cones.length; i++) {
                const c = refSc.cones[i];
                if (!c.p) continue;
                const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
                if (p[2] < G.zCut) continue;
                projectSphereInto(G, p, outP);
                const px = outP[0], py = outP[1], k = outP[2];
                if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;
                const ord = ordsS ? ordsS[c.f] : (c.order || 0);
                const r = Math.max(1.8, Math.min(9.5, markRadius(k * 0.72, MARK_UNIT)));
                if (isRingOrder(ord) && r >= MARK_BADGE_R) {
                  markStats.n[ord] = (markStats.n[ord] || 0) + 1;
                  if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang: 0, corner: !!c.corner };
                } else if (marked(ord) && r >= 1.6) {
                  const T = c.T && useViewOnRef ? [
                    viewS[0] * c.T[0] + viewS[1] * c.T[3] + viewS[2] * c.T[6], 0, 0,
                    viewS[3] * c.T[0] + viewS[4] * c.T[3] + viewS[5] * c.T[6], 0, 0,
                    viewS[6] * c.T[0] + viewS[7] * c.T[3] + viewS[8] * c.T[6], 0, 0,
                  ] : c.T;
                  const ang = markAngleSphere(G, T, p);
                  markStats.n[ord] = (markStats.n[ord] || 0) + 1;
                  if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang, corner: !!c.corner };
                } else {
                  markStats.dots++;
                }
              }
            } else {
              const markTiles = peirceVisibleTiles(G, 1.2 * PEIRCE_K);
              const pq = [0, 0];
              for (let i = 0; i < refSc.cones.length; i++) {
                const c = refSc.cones[i];
                if (!c.p) continue;
                const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
                s2ToPeirce(p, pq);
                const u0 = pq[0], v0 = pq[1];
                const k = G.S * peirceConformalScale(p);
                const r = Math.max(1.8, Math.min(9.5, markRadius(k * 0.72, MARK_UNIT)));
                const ord = ordsS ? ordsS[c.f] : (c.order || 0);
                const onBranch = Math.abs(p[2]) < 1e-4 && (Math.abs(Math.abs(p[0]) - 1) < 1e-4 || Math.abs(Math.abs(p[1]) - 1) < 1e-4);
                for (let ti = 0; ti < markTiles.length; ti++) {
                  const tile = markTiles[ti];
                  if (onBranch && !tile.even) continue;
                  const u = tile.even ? tile.m * PEIRCE_TILE + u0 : tile.m * PEIRCE_TILE - u0;
                  const v = tile.even ? tile.n * PEIRCE_TILE + v0 : tile.n * PEIRCE_TILE - v0;
                  const px = G.cx + G.S * (u + G.ox), py = G.cy - G.S * (v + G.oy);
                  if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;
                  if (isRingOrder(ord) && r >= MARK_BADGE_R) {
                    markStats.n[ord] = (markStats.n[ord] || 0) + 1;
                    if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang: 0, corner: !!c.corner };
                  } else if (marked(ord) && r >= 1.6) {
                    markStats.n[ord] = (markStats.n[ord] || 0) + 1;
                    if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang: 0, corner: !!c.corner };
                  } else {
                    markStats.dots++;
                  }
                }
              }
            }
          }
          if (o.sphereCommas && o.sphereCommas.polys) {
            commaStats.round = o.sphereCommas.polys.length;
            commaStats.plain = 0;
          }
          const hasNamesS = !!(o.names && o.names.some(Boolean));
          const sphereBlurActive = !!(chainGL.blurInfo && chainGL.blurInfo().blurActive);
          const skipMarksDraw = marksOff || sphereBlurActive;
          if (skipMarksDraw && !hasNamesS) {
            const sRimKey = `SGL|${W}|${H}|${dpr}`;
            if (c2RimKey !== sRimKey) {
              baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
              baseCtx.clearRect(0, 0, W, H);
              c2RimKey = sRimKey;
            }
            return;
          }
          c2RimKey = '';
          baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          baseCtx.clearRect(0, 0, W, H);
          ctx = baseCtx;
          if (!skipMarksDraw) {
            if (D.sphereChart === 'globe') {
              ctx.save();
              ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, TAU); ctx.clip();
              ctx.lineJoin = 'round'; ctx.lineCap = 'round';
              const traceGlobeArc = (path, pts, closed = false) => {
                if (!pts || pts.length < 2) return false;
                const m = pts.length;
                const sub = [];
                const nSeg = closed ? m : m - 1;
                for (let i = 0; i < nSeg; i++) {
                  const a0 = useViewOnRef ? xform3(viewS, pts[i]) : pts[i];
                  const b0 = useViewOnRef ? xform3(viewS, pts[(i + 1) % m]) : pts[(i + 1) % m];
                  const ch = Math.hypot(b0[0] - a0[0], b0[1] - a0[1], b0[2] - a0[2]);
                  const steps = ch > 0.16 ? Math.min(8, Math.ceil(ch / 0.16)) : 1;
                  for (let s = 0; s < steps; s++) {
                    if (s === 0) sub.push(a0);
                    else {
                      const t = s / steps;
                      const sx = a0[0] + t * (b0[0] - a0[0]), sy = a0[1] + t * (b0[1] - a0[1]), sz = a0[2] + t * (b0[2] - a0[2]);
                      const sl = Math.hypot(sx, sy, sz) || 1;
                      sub.push([sx / sl, sy / sl, sz / sl]);
                    }
                  }
                }
                if (!closed) {
                  const last = pts[m - 1];
                  sub.push(useViewOnRef ? xform3(viewS, last) : last);
                }
                const sm = sub.length, tot = closed ? sm : sm - 1;
                let penDown = false, drew = false;
                for (let i = 0; i < tot; i++) {
                  const a = sub[i], b = sub[(i + 1) % sm];
                  if (a[2] < 0 && b[2] < 0) { penDown = false; continue; }
                  let p0 = a, p1 = b, broke = false;
                  if (a[2] < 0 && b[2] >= 0) {
                    const t = a[2] / (a[2] - b[2]);
                    p0 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0];
                    penDown = false;
                  } else if (a[2] >= 0 && b[2] < 0) {
                    const t = a[2] / (a[2] - b[2]);
                    p1 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0];
                    broke = true;
                  }
                  const x0 = cx + Rpx * p0[0], y0 = cy - Rpx * p0[1];
                  const x1 = cx + Rpx * p1[0], y1 = cy - Rpx * p1[1];
                  if (!penDown) { path.moveTo(x0, y0); penDown = true; }
                  path.lineTo(x1, y1);
                  drew = true;
                  if (broke) penDown = false;
                }
                return drew;
              };
              const mInkS = o.mirrorInk || mirrorInk(dark, false);
              if (refSc.segs && refSc.segs.length) {
                const mp = new Path2D();
                let hasM = false;
                for (let i = 0; i < refSc.segs.length; i++) {
                  const seg = refSc.segs[i];
                  if (Array.isArray(seg) && seg.length >= 2 && traceGlobeArc(mp, seg, false)) hasM = true;
                }
                if (hasM) {
                  ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = 1.25; ctx.strokeStyle = mInkS; ctx.stroke(mp); ctx.restore();
                }
              }
              if (refSc.glides && refSc.glides.length) {
                const gp = new Path2D();
                let hasG = false;
                for (let i = 0; i < refSc.glides.length; i++) {
                  const g = refSc.glides[i], pts = g.pts || g;
                  if (Array.isArray(pts) && pts.length >= 2 && traceGlobeArc(gp, pts, true)) hasG = true;
                }
                if (hasG) {
                  ctx.save(); ctx.setLineDash([3, 4]); ctx.lineWidth = 1.25;
                  ctx.strokeStyle = dark ? 'rgba(232,200,140,0.68)' : 'rgba(120,76,40,0.62)';
                  ctx.stroke(gp); ctx.restore();
                }
              }
              if (refSc.cones && refSc.cones.length) {
                const ordsS = o.orders || null, ringBadgesS = [];
                ctx.beginPath();
                let hasDotsS = false;
                for (let i = 0; i < refSc.cones.length; i++) {
                  const c = refSc.cones[i];
                  if (!c.p) continue;
                  const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
                  if (p[2] < 0.02) continue;
                  const ord = ordsS ? ordsS[c.f] : (c.order || 0);
                  const px = cx + Rpx * p[0], py = cy - Rpx * p[1];
                  const r = Math.max(3.0, Math.min(7.5, markRadius(Rpx * 0.72, MARK_UNIT) * (0.82 + 0.18 * p[2])));
                  if (isRingOrder(ord) && r >= MARK_BADGE_R) {
                    ringBadgesS.push({ n: ord, x: px, y: py, r, f: c.f });
                    continue;
                  }
                  if (marked(ord) && r >= 1.6) {
                    const t0 = c.T ? (useViewOnRef ? xform3(viewS, [c.T[0], c.T[3], c.T[6]]) : [c.T[0], c.T[3], c.T[6]]) : [1, 0, 0];
                    const ang = Math.atan2(-t0[1], t0[0]);
                    markShape(ctx, ord, px, py, r, ang);
                  } else {
                    ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, TAU);
                  }
                  hasDotsS = true;
                }
                if (hasDotsS) { ctx.fillStyle = ink; ctx.globalAlpha = MARK_FADE; ctx.fill(); ctx.globalAlpha = 1; }
                for (const b of ringBadgesS) markBadge(ctx, b.n, b.x, b.y, b.r, ink, ground);
              }
              ctx.restore();
            } else {
              // Stereographic & Peirce: crisp native-DPR dashed mirrors, glides, marks, and name pills via drawSphereProjected overlay mode.
              let projSc = refSc;
              if (useViewOnRef) {
                const xformMat = (T) => [
                  viewS[0] * T[0] + viewS[1] * T[3] + viewS[2] * T[6], viewS[0] * T[1] + viewS[1] * T[4] + viewS[2] * T[7], viewS[0] * T[2] + viewS[1] * T[5] + viewS[2] * T[8],
                  viewS[3] * T[0] + viewS[4] * T[3] + viewS[5] * T[6], viewS[3] * T[1] + viewS[4] * T[4] + viewS[5] * T[7], viewS[3] * T[2] + viewS[4] * T[5] + viewS[5] * T[8],
                  viewS[6] * T[0] + viewS[7] * T[3] + viewS[8] * T[6], viewS[6] * T[1] + viewS[7] * T[4] + viewS[8] * T[7], viewS[6] * T[2] + viewS[7] * T[5] + viewS[8] * T[8],
                ];
                projSc = {
                  ...refSc,
                  view: viewS,
                  cones: (refSc.cones || []).map((c) => ({ ...c, p: xform3(viewS, c.p), T: c.T ? xformMat(c.T) : null })),
                  segs: (refSc.segs || []).map((seg) => (Array.isArray(seg) ? seg.map((pt) => xform3(viewS, pt)) : seg)),
                  mirrors: refSc.mirrors ? refSc.mirrors.map((mObj) => (mObj && mObj.pts ? { ...mObj, pts: mObj.pts.map((pt) => xform3(viewS, pt)) } : mObj)) : undefined,
                  glides: (refSc.glides || []).map((g) => (g && g.pts ? { ...g, pts: g.pts.map((pt) => xform3(viewS, pt)) } : (Array.isArray(g) ? g.map((pt) => xform3(viewS, pt)) : g))),
                };
              }
              drawSphereProjected(ctx, G, { ...o, scene: projSc, sphereView: viewS, fluid: true, fluidOverlaySkip: false }, { ground, edge, ink, dark, isFluid: true, marksOff: false, roundOutline, commaStats, markStats });
              return;
            }
          }
          if (!hasNamesS) return;
          const selCS = (o.sel && o.sel.cones) || new Set();
          const plateS = dark ? 'rgba(23,34,32,0.86)' : 'rgba(255,255,255,0.88)';
          ctx.font = '600 12px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          if (D.sphereChart === 'globe') {
            for (let f = 0; f < nS; f++) {
              const text = o.names[f];
              if (!text) continue;
              let bestP = null;
              for (const c of refSc.cones || []) {
                if (c.f !== f || !c.p) continue;
                const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
                if (p[2] > 0.15 && (!bestP || p[2] > bestP[2])) bestP = p;
              }
              if (!bestP) continue;
              const px = cx + Rpx * bestP[0], py = cy - Rpx * bestP[1] - 14;
              const w = ctx.measureText(text).width + 8;
              ctx.fillStyle = plateS; ctx.beginPath(); ctx.roundRect(px - w / 2, py - 9, w, 18, 5); ctx.fill();
              ctx.fillStyle = selCS.has(f) ? ink : (o.colors[f] || ink); ctx.fillText(text, px, py + 0.5);
            }
          } else if (D.sphereChart === 'stereo') {
            const outP = [0, 0, 0];
            for (let f = 0; f < nS; f++) {
              const text = o.names[f];
              if (!text) continue;
              let best = null, bestD2 = Infinity;
              for (const c of refSc.cones || []) {
                if (c.f !== f || !c.p) continue;
                const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
                if (p[2] < G.zCut) continue;
                projectSphereInto(G, p, outP);
                const px = outP[0], py = outP[1];
                if (px < 24 || px > W - 24 || py < 28 || py > H - 20) continue;
                const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
                if (d2 < bestD2) { bestD2 = d2; best = [px, py]; }
              }
              if (!best) continue;
              const px = best[0], py = best[1] - 14;
              const w = ctx.measureText(text).width + 8;
              ctx.fillStyle = plateS; ctx.beginPath(); ctx.roundRect(px - w / 2, py - 9, w, 18, 5); ctx.fill();
              ctx.fillStyle = selCS.has(f) ? ink : (o.colors[f] || ink); ctx.fillText(text, px, py + 0.5);
            }
          } else {
            const markTiles = peirceVisibleTiles(G, 1.2 * PEIRCE_K);
            const pq = [0, 0];
            const bestPerF = new Array(nS).fill(null);
            const bestD2 = new Float64Array(nS).fill(Infinity);
            for (const c of refSc.cones || []) {
              if (c.f < 0 || c.f >= nS || !o.names[c.f] || !c.p) continue;
              const p = useViewOnRef ? xform3(viewS, c.p) : c.p;
              s2ToPeirce(p, pq);
              const u0 = pq[0], v0 = pq[1];
              for (let ti = 0; ti < markTiles.length; ti++) {
                const tile = markTiles[ti];
                const u = tile.even ? tile.m * PEIRCE_TILE + u0 : tile.m * PEIRCE_TILE - u0;
                const v = tile.even ? tile.n * PEIRCE_TILE + v0 : tile.n * PEIRCE_TILE - v0;
                const px = G.cx + G.S * (u + G.ox), py = G.cy - G.S * (v + G.oy);
                if (px < 24 || px > W - 24 || py < 28 || py > H - 20) continue;
                const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
                if (d2 < bestD2[c.f]) { bestD2[c.f] = d2; bestPerF[c.f] = [px, py]; }
              }
            }
            for (let f = 0; f < nS; f++) {
              const best = bestPerF[f];
              if (!best) continue;
              const text = o.names[f];
              const px = best[0], py = best[1] - 14;
              const w = ctx.measureText(text).width + 8;
              ctx.fillStyle = plateS; ctx.beginPath(); ctx.roundRect(px - w / 2, py - 9, w, 18, 5); ctx.fill();
              ctx.fillStyle = selCS.has(f) ? ink : (o.colors[f] || ink); ctx.fillText(text, px, py + 0.5);
            }
          }
          return;
        }
      }

      if (chainGL) chainGL.setVisible(false);
      c2RimKey = '';
      lastPatScale = 1.0;
      baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      baseCtx.clearRect(0, 0, W, H);
      ctx = baseCtx;
      if (D.sphereChart !== 'globe') {
        shownRef = { off: marksOff, cones: marksOff ? null : scS && scS.cones, lines: null, segs: marksOff ? null : scS && scS.segs, glides: marksOff ? null : scS && scS.glides, ideal: null };
        markStats = { n: {}, big: {}, dots: 0 };
        drawSphereProjected(ctx, sphereGeom(), o, { ground, edge, ink, dark, isFluid, marksOff, roundOutline, commaStats, markStats });
        return;
      }
      const byFS = Array.from({ length: nS }, () => []);
      for (const c of (scS && scS.cones) || []) if (c.f >= 0 && c.f < nS) byFS[c.f].push(c);
      const selCS = (o.sel && o.sel.cones) || new Set();
      const RIB_S = o.ribbon || 0.075;
      // Trace a 3D unit-sphere polyline onto path, clipping segments accurately at the limb z = 0
      const traceS2 = (path, pts, M, closed, fillMode = false) => {
        if (!pts || pts.length < 2) return false;
        const m = pts.length;
        const w = new Array(m);
        let anyFront = false, allFront = true;
        for (let i = 0; i < m; i++) {
          const p = M ? xform3(M, pts[i]) : pts[i];
          w[i] = p;
          if (p[2] >= 0) anyFront = true; else allFront = false;
        }
        if (!anyFront) return false;
        if (fillMode) {
          // Sutherland-Hodgman clip against z >= 0 (keeps polygon closed along the limb)
          const clipped = [];
          for (let i = 0; i < m; i++) {
            const a = w[i], b = w[(i + 1) % m];
            const inA = a[2] >= 0, inB = b[2] >= 0;
            if (inA) clipped.push(a);
            if (inA !== inB) {
              const t = a[2] / (a[2] - b[2]);
              const ix = a[0] + t * (b[0] - a[0]), iy = a[1] + t * (b[1] - a[1]);
              const l = Math.hypot(ix, iy) || 1;
              clipped.push([ix / l, iy / l, 0]);
            }
          }
          if (clipped.length < 3) return false;
          for (let i = 0; i < clipped.length; i++) {
            const px = cx + Rpx * clipped[i][0], py = cy - Rpx * clipped[i][1];
            if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
          }
          path.closePath();
          return true;
        }
        const total = closed ? m : m - 1;
        let penDown = false;
        for (let i = 0; i < total; i++) {
          const a = w[i], b = w[(i + 1) % m];
          if (a[2] < 0 && b[2] < 0) { penDown = false; continue; }
          let p0 = a, p1 = b, broke = false;
          if (a[2] < 0 && b[2] >= 0) {
            const t = a[2] / (a[2] - b[2]);
            p0 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0];
            penDown = false;
          } else if (a[2] >= 0 && b[2] < 0) {
            const t = a[2] / (a[2] - b[2]);
            p1 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 0];
            broke = true;
          }
          const x0 = cx + Rpx * p0[0], y0 = cy - Rpx * p0[1];
          const x1 = cx + Rpx * p1[0], y1 = cy - Rpx * p1[1];
          if (!penDown) { path.moveTo(x0, y0); penDown = true; }
          path.lineTo(x1, y1);
          if (broke) penDown = false;
        }
        return true;
      };
      if (isFluid && o.fluidOverlaySkip) return;
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, TAU);
      const globeGrad = isFluid ? null : ctx.createRadialGradient(cx - 0.30 * Rpx, cy - 0.30 * Rpx, 0.06 * Rpx, cx, cy, Rpx * 1.04);
      if (globeGrad) {
        globeGrad.addColorStop(0, dark ? '#20302d' : '#fbfefd');
        globeGrad.addColorStop(0.76, ground);
        globeGrad.addColorStop(1, dark ? '#101817' : '#d8e7e3');
        ctx.fillStyle = globeGrad; ctx.fill();
      }
      ctx.clip();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';

      // 1. Spherical weave (great-circle bands) — plain or Kagome interlaced over/under
      if (!isFluid && o.sphereWeave && o.sphereWeave.bands && o.sphereWeave.bands.length) {
        const bands = o.sphereWeave.bands;
        if (o.woven) {
          const bandWidth = (b) => Math.max(2.0, Math.min(13, (b.half || 0.03) * 2.35 * Rpx));
          const viewNormals = bands.map((b) => {
            const v = xform3(viewS, b.n);
            const l = Math.hypot(v[0], v[1], v[2]) || 1;
            return [v[0] / l, v[1] / l, v[2] / l];
          });
          // Pass 1: paint every band with halo (over earlier bands), dark edge, and body
          for (let bi = 0; bi < bands.length; bi++) {
            const b = bands[bi];
            const path = new Path2D();
            if (!traceS2(path, b.pts, viewS, true, false)) continue;
            const w = bandWidth(b);
            const edgeW = w + Math.max(1.4, w * 0.36);
            const haloW = edgeW + Math.max(2.2, w * 0.65);
            if (bi > 0 && globeGrad) {
              ctx.strokeStyle = globeGrad;
              ctx.lineWidth = haloW;
              ctx.stroke(path);
            }
            ctx.strokeStyle = mixHex(b.color, edge, 0.62);
            ctx.lineWidth = edgeW;
            ctx.stroke(path);
            ctx.strokeStyle = b.color;
            ctx.lineWidth = w;
            ctx.stroke(path);
          }
          // Pass 2: repaint interlaced over-crossing arcs on the front hemisphere
          const crossings = o.sphereWeave.crossings || [];
          const vertexDone = [];
          const sampleArc = (q, tVec, angHalf) => {
            const N = 8, pts = new Array(N + 1);
            for (let i = 0; i <= N; i++) {
              const a = -angHalf + (2 * angHalf * i) / N;
              const ca = Math.cos(a), sa = Math.sin(a);
              pts[i] = [ca * q[0] + sa * tVec[0], ca * q[1] + sa * tVec[1], ca * q[2] + sa * tVec[2]];
            }
            return pts;
          };
          const paintPatch = (band, q, angHalf) => {
            const nv = viewNormals[band.index];
            const tx0 = nv[1] * q[2] - nv[2] * q[1];
            const ty0 = nv[2] * q[0] - nv[0] * q[2];
            const tz0 = nv[0] * q[1] - nv[1] * q[0];
            const tl = Math.hypot(tx0, ty0, tz0);
            if (!(tl > 1e-6)) return;
            const tVec = [tx0 / tl, ty0 / tl, tz0 / tl];
            const w = bandWidth(band);
            const edgeW = w + Math.max(1.4, w * 0.36);
            const haloW = edgeW + Math.max(2.2, w * 0.65);
            const haloP = new Path2D(), rimP = new Path2D(), bodyP = new Path2D();
            const hasH = traceS2(haloP, sampleArc(q, tVec, angHalf), null, false, false);
            traceS2(rimP, sampleArc(q, tVec, angHalf * 1.04), null, false, false);
            traceS2(bodyP, sampleArc(q, tVec, angHalf * 1.08), null, false, false);
            if (!hasH) return;
            ctx.save();
            ctx.lineCap = 'butt';
            if (globeGrad) { ctx.strokeStyle = globeGrad; ctx.lineWidth = haloW; ctx.stroke(haloP); }
            ctx.strokeStyle = mixHex(band.color, edge, 0.62); ctx.lineWidth = edgeW; ctx.stroke(rimP);
            ctx.strokeStyle = band.color; ctx.lineWidth = w; ctx.stroke(bodyP);
            ctx.restore();
          };
          for (const cr of crossings) {
            let q = xform3(viewS, cr.p);
            if (q[2] < 0) q = [-q[0], -q[1], -q[2]];
            if (q[2] < 0.02) continue;
            // Detect multi-way vertices where >= 3 bands meet so we paint one clean winning band there
            const near = [];
            for (let bi = 0; bi < bands.length; bi++) {
              const nv = viewNormals[bi];
              if (Math.abs(q[0] * nv[0] + q[1] * nv[1] + q[2] * nv[2]) < 0.045) near.push(bi);
            }
            if (near.length >= 3) {
              if (vertexDone.some((u) => Math.hypot(u[0] - q[0], u[1] - q[1], u[2] - q[2]) < 0.08)) continue;
              vertexDone.push(q);
              const winIdx = near[0];
              const wMax = Math.max(...near.map((bi) => bandWidth(bands[bi])));
              const angHalf = Math.min(0.32, Math.max(0.075, (wMax * 1.6 + 6) / Rpx));
              paintPatch(bands[winIdx], q, angHalf);
              continue;
            }
            if (cr.over > cr.under) continue;
            const bOver = bands[cr.over], bUnder = bands[cr.under];
            const na = viewNormals[cr.over], nb = viewNormals[cr.under];
            const cxv = na[1] * nb[2] - na[2] * nb[1], cyv = na[2] * nb[0] - na[0] * nb[2], czv = na[0] * nb[1] - na[1] * nb[0];
            const sinCross = Math.max(0.22, Math.hypot(cxv, cyv, czv));
            const underW = bandWidth(bUnder);
            const angHalf = Math.min(0.34, Math.max(0.065, ((underW * 1.55 + 6) / sinCross) / Rpx));
            paintPatch(bOver, q, angHalf);
          }
        } else {
          for (const b of bands) {
            const path = new Path2D();
            if (!traceS2(path, b.pts, viewS, true, false)) continue;
            const w = Math.max(1.6, Math.min(11, (b.half || 0.03) * 2 * Rpx));
            ctx.strokeStyle = mixHex(b.color, edge, 0.62);
            ctx.lineWidth = w + Math.max(1.2, w * 0.34);
            ctx.stroke(path);
            ctx.strokeStyle = b.color;
            ctx.lineWidth = w;
            ctx.stroke(path);
          }
        }
      }
      // 2. Spherical commas
      if (!isFluid && o.sphereCommas && o.sphereCommas.polys && o.sphereCommas.polys.length) {
        const byCol = new Map();
        const roundS2 = (path, pts, M) => {
          const m = pts.length;
          if (m < 3) return false;
          if (s2x.length < m) { s2x = new Float64Array(m + 32); s2y = new Float64Array(m + 32); }
          for (let i = 0; i < m; i++) {
            const q = xform3(M, pts[i]);
            if (!(q[2] >= 0)) return false;
            s2x[i] = cx + Rpx * q[0]; s2y[i] = cy - Rpx * q[1];
          }
          roundOutline(path, s2x, s2y, m);
          return true;
        };
        for (const p of o.sphereCommas.polys) {
          const c3 = xform3(viewS, p.center);
          if (c3[2] < -0.25) continue;
          const col = o.colors[p.colorIdx % Math.max(1, o.colors.length)] || '#0072B2';
          let path = byCol.get(col);
          if (!path) byCol.set(col, (path = new Path2D()));
          // (one that faces the eye whole: the curve through its points; one the limb cuts: its straight sides, cut)
          if (roundS2(path, p.pts, viewS)) commaStats.round++; else { traceS2(path, p.pts, viewS, true, true); commaStats.plain++; }
        }
        for (const [col, path] of byCol) { ctx.fillStyle = col; ctx.fill(path); }
      }
      // 3. Spherical collars / pebbles / rings / ripples
      if (!isFluid && o.collar && o.collar.length) {
        for (let f = nS - 1; f >= 0; f--) {
          const got = o.collar[f];
          if (!got) continue;
          const strands = got.strands ? got : [got];
          const at = scS && scS.rims && scS.rims.length ? byFS[f].concat(scS.rims.filter((r) => r.f === f)) : byFS[f];
          if (!at.length) continue;
          const col = o.colors[f] || '#0072B2';
          const mailP = new Path2D(), edgeP = new Path2D(), plainP = new Path2D(), fillP = new Path2D();
          let hasMail = false, hasEdge = false, hasPlain = false, hasFill = false;
          let mailW = 3, edgeW = 1.1, plainW = 1.6;
          for (const poly of strands) {
            if (!poly || poly.length < 2) continue;
            const open = !!poly.open, look = poly.look || 'mail';
            const rib = poly.rib || RIB_S, wmax = (poly.wmax || 11) * Math.max(1, D.zoom);
            const wPx = Math.max(0.9, Math.min(wmax, rib * 2 * Rpx));
            for (const c of at) {
              if (look === 'fill') {
                if (traceS2(fillP, poly, c.T, !open, true)) hasFill = true;
              } else if (look === 'edge') {
                edgeW = Math.max(EDGE_MIN, Math.min(wmax, wPx));
                if (traceS2(edgeP, poly, c.T, !open, false)) hasEdge = true;
              } else if (look === 'plain') {
                plainW = Math.max(0.8, Math.min(wmax, wPx));
                if (traceS2(plainP, poly, c.T, !open, false)) hasPlain = true;
              } else {
                mailW = Math.max(1.0, Math.min(wmax, wPx));
                if (traceS2(mailP, poly, c.T, !open, false)) hasMail = true;
              }
            }
          }
          if (selCS.has(f)) {
            ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)';
            if (hasMail) { ctx.lineWidth = mailW + Math.max(4, mailW * 0.9); ctx.stroke(mailP); }
            if (hasPlain) { ctx.lineWidth = plainW + 4; ctx.stroke(plainP); }
          }
          if (hasFill) { ctx.fillStyle = col; ctx.fill(fillP); }
          if (hasMail) {
            ctx.strokeStyle = mixHex(col, edge, 0.62);
            ctx.lineWidth = mailW + Math.max(1.1, mailW * 0.34);
            ctx.stroke(mailP);
            ctx.strokeStyle = col;
            ctx.lineWidth = mailW;
            ctx.stroke(mailP);
          }
          if (hasEdge) { ctx.strokeStyle = mixHex(col, edge, 0.62); ctx.lineWidth = edgeW; ctx.stroke(edgeP); }
          if (hasPlain) { ctx.strokeStyle = col; ctx.lineWidth = plainW; ctx.stroke(plainP); }
        }
      }
      // 4. Spherical mirror arcs & antipodal glides
      const mInkS = o.mirrorInk || mirrorInk(dark, isFluid);
      shownRef = { off: marksOff, cones: marksOff ? null : scS && scS.cones, lines: null, segs: marksOff ? null : scS && scS.segs, glides: marksOff ? null : scS && scS.glides, ideal: null };
      if (!marksOff && scS && scS.segs && scS.segs.length) {
        const mp = new Path2D();
        for (const seg of scS.segs) {
          if (Array.isArray(seg) && seg.length >= 2) traceS2(mp, seg, null, false, false);
        }
        ctx.save(); ctx.setLineDash([6, 4]); ctx.lineWidth = isFluid ? 1.1 : 1.25; ctx.strokeStyle = mInkS; ctx.stroke(mp); ctx.restore();
      }
      if (!marksOff && scS && scS.glides && scS.glides.length) {
        const gp = new Path2D();
        for (const g of scS.glides) {
          const pts = g.pts || g;
          if (Array.isArray(pts) && pts.length >= 2) traceS2(gp, pts, null, false, false);
        }
        ctx.save(); ctx.setLineDash([3, 4]); ctx.lineWidth = isFluid ? 1.1 : 1.25;
        ctx.strokeStyle = isFluid ? (dark ? 'rgba(232,200,140,0.46)' : 'rgba(120,76,40,0.42)') : (dark ? 'rgba(232,200,140,0.68)' : 'rgba(120,76,40,0.62)');
        ctx.stroke(gp); ctx.restore();
      }
      // 5. Spherical cone & corner marks (front hemisphere)
      markStats = { n: {}, big: {}, dots: 0 };
      const ordsS = o.orders || null, ringBadgesS = [];
      ctx.beginPath();
      let hasDotsS = false;
      for (const c of (!marksOff && scS && scS.cones) || []) {
        if (!c.p || c.p[2] < 0.02) continue;
        const ord = ordsS ? ordsS[c.f] : (c.order || 0);
        const px = cx + Rpx * c.p[0], py = cy - Rpx * c.p[1];
        const foreshort = 0.82 + 0.18 * c.p[2];
        const r = Math.max(3.0, Math.min(7.5, markRadius(Rpx * 0.72, MARK_UNIT) * foreshort));
        if (isRingOrder(ord) && r >= MARK_BADGE_R) {
          ringBadgesS.push({ n: ord, x: px, y: py, r, f: c.f });
          markStats.n[ord] = (markStats.n[ord] || 0) + 1;
          if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang: 0, corner: !!c.corner };
          continue;
        }
        if (marked(ord) && r >= 1.6) {
          const tx0 = c.T ? c.T[0] : 1, ty0 = c.T ? -c.T[3] : 0;
          const ang = Math.atan2(ty0, tx0);
          markStats.n[ord] = (markStats.n[ord] || 0) + 1;
          if (!markStats.big[ord] || r > markStats.big[ord].r + 1e-9) markStats.big[ord] = { x: px, y: py, r, ang, corner: !!c.corner };
          markShape(ctx, ord, px, py, r, ang);
        } else {
          markStats.dots++;
          ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, TAU);
        }
        hasDotsS = true;
      }
      if (hasDotsS) { ctx.fillStyle = ink; ctx.globalAlpha = isFluid ? 0.78 : MARK_FADE; ctx.fill(); ctx.globalAlpha = 1; }
      for (const b of ringBadgesS) markBadge(ctx, b.n, b.x, b.y, b.r, isFluid ? o.colors[b.f] || ink : ink, ground);
      // Selected cones & feature name pills on front hemisphere when decomposing
      if (o.names && o.names.some(Boolean)) {
        const plateS = dark ? 'rgba(23,34,32,0.86)' : 'rgba(255,255,255,0.88)';
        ctx.font = '600 12px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (let f = 0; f < nS; f++) {
          const text = o.names[f];
          if (!text) continue;
          let best = null;
          for (const c of byFS[f]) if (c.p && c.p[2] > 0.15 && (!best || c.p[2] > best.p[2])) best = c;
          if (!best) continue;
          const px = cx + Rpx * best.p[0], py = cy - Rpx * best.p[1] - 14;
          // (measured here: `textWidth` is defined further down in this function, past the sphere's branch, and a
          // call to it from here threw "Cannot access 'textWidth' before initialization" on every frame of a sphere
          // with the cutting on, so nothing after the dots was drawn)
          const w = ctx.measureText(text).width + 8;
          ctx.fillStyle = plateS; ctx.beginPath(); ctx.roundRect(px - w / 2, py - 9, w, 18, 5); ctx.fill();
          ctx.fillStyle = selCS.has(f) ? ink : (o.colors[f] || ink); ctx.fillText(text, px, py + 0.5);
        }
      }
      // 6. Subtle 3D rim shading overlay (skipped in fluid mode so WebGL2 shows through cleanly)
      if (!isFluid) {
        const shadeGrad = ctx.createRadialGradient(cx - 0.18 * Rpx, cy - 0.18 * Rpx, 0.55 * Rpx, cx, cy, Rpx);
        shadeGrad.addColorStop(0, 'rgba(0,0,0,0)');
        shadeGrad.addColorStop(1, dark ? 'rgba(0,0,0,0.34)' : 'rgba(20,40,38,0.14)');
        ctx.fillStyle = shadeGrad; ctx.fillRect(cx - Rpx, cy - Rpx, 2 * Rpx, 2 * Rpx);
      }
      ctx.restore();
      ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, TAU);
      ctx.lineWidth = 1.3; ctx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; ctx.stroke();
      return;
    }

    if (isFluid) {
      if (chainGL) chainGL.setVisible(false);
      if (o.fluidOverlaySkip) return;
    }
    // o.over: the print is drawn by the pane under this canvas; here only what is said about it (what is chosen, the
    // names, the cuts as lines, what Cut would do)
    const over = !!o.over;
    const sc = o.scene, n = o.colors.length && o.names ? o.names.length : o.collar.length, selC = (o.sel && o.sel.cones) || new Set(), selK = (o.sel && o.sel.cuts) || new Set();
    const byF = Array.from({ length: n }, () => []);
    for (const c of sc.cones) byF[c.f].push(c);
    // (what of the scene is drawn as marks: all of it; or, with the marks off, what the scissors have chosen)
    const lit = o.mark || null, chosen = marksOff && (selC.size > 0 || selK.size > 0 || !!(lit && lit.size));
    const conesShown = !marksOff ? sc.cones : chosen ? sc.cones.filter((c) => selC.has(c.f) || !!(lit && lit.has(c.f))) : NONE;
    // (with the marks off no line of the group is drawn, a dashed one no more than a mirror's: his notes of Sat 5 Dec
    // 2026, of 2∗32 and of the friezes in the Jets, "marks like this are only drawn when I turn on the generator
    // visualization setting". Until then the arcs of a surface and the open edges of a frieze stayed, dashed.)
    const linesShown = !marksOff || !sc.lines ? sc.lines || null : sc.lines.filter((l) => selK.has(l.c));
    const segsShown = marksOff ? null : sc.segs || null, glidesShown = marksOff ? null : sc.glides || null;
    const idealShown = !marksOff ? sc.ideal || null : chosen && sc.ideal ? sc.ideal.filter((c) => selC.has(c.f)) : null;
    shownRef = { off: marksOff, cones: conesShown, lines: linesShown, segs: segsShown, glides: glidesShown, ideal: idealShown };
    const RIB = o.ribbon || 0.075;
    if (o.kind === 'E' && D.euclidChart !== 'plane') {
      tags.list = []; tags.fresh = false; tags.picked = true; tags.force = false;
      const Ge = D.euclidGeom();
      const hasAnyWeaveE = !!(o.weave && o.weave.length);
      const hasAnyCollarE = !!(o.collar && o.collar.length);
      const viewE = o.view || (o.model && o.model.st && o.model.st.view) || (sc && sc.view) || null;
      let drewProjGL = false;
      if (!isFluid && !over && !hasAnyWeaveE && (!hasAnyCollarE || canUseChainGL(o.collar, true, true)) && o.useDomainGL !== false) {
        ensureDomainGLPass();
        if (domainGLPass && domainGLPass.canRender && domainGLPass.render) {
          const domProbe = buildDomOpts(o, {
            W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: 'E', ground, edge, dark, ribbon: RIB,
            byF, rims: sc.rims, colors: o.colors, selC, selK, n,
            motion: o.motion || null, cones: conesShown, mark: o.mark || null, ink, mirrorInk: o.mirrorInk || null,
            funnels: null, lines: linesShown, segs: segsShown, glides: glidesShown, ideal: null,
            orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,
            gap: o.gap || 0.5, levelGap: o.levelGap || 0,
            chart: D.euclidChart, euclidChart: D.euclidChart, euclidSubtype: D.euclidSubtype,
            riemannView: D.riemannView, lpPanY: D.lpPanY, cellScale: D.cellScale,
            uhpAngle: 0, lod, drsTier, sceneR: o.sceneR || 0, captureSharp: !!o.captureSharp,
          });
          if (domainGLPass.canRender(domProbe)) {
            const wPx = Math.max(2, Math.round(W * dpr));
            const hPx = Math.max(2, Math.round(H * dpr));
            if (chainGL && chainGL.canvas && (chainGL.canvas.width !== wPx || chainGL.canvas.height !== hPx)) {
              chainGL.canvas.width = wPx;
              chainGL.canvas.height = hPx;
            }
            const domRes = domainGLPass.render(domProbe);
            if (domRes && domRes.rendered) {
              drewProjGL = true;
              lastDomainOpts = domProbe;
              lastDomainInfo = domRes;
              if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();
              if (chainGL && chainGL.setVisible) chainGL.setVisible(true);
              const glCones = !!domRes.drewCones;
              const glLines = !!(domRes.drewLines || domRes.drewOverlay);
              const glSegs = !!(domRes.drewSegs || domRes.drewOverlay);
              const hasNames = !!(o.names && o.names.some(Boolean));
              const hasPreview = !!(o.preview && o.preview.a);
              const hasRing = !!(o.orders && o.orders.some(isRingOrder)) && conesShown.length > 0;
              const needRim = D.euclidChart === 'proj' || D.euclidChart === 'riemann';
              if (glCones && glLines && glSegs && !hasNames && !hasPreview && !hasRing && !(marksOff && chosen)) {
                const rimKey = `E|${D.euclidChart}|${W}|${H}|${dpr}|${dark}|${D.zoom.toFixed(4)}`;
                if (c2RimKey !== rimKey) {
                  baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
                  baseCtx.clearRect(0, 0, W, H);
                  if (needRim) {
                    baseCtx.beginPath();
                    baseCtx.arc(cx, cy, Rpx, 0, TAU);
                    baseCtx.lineWidth = 1.3;
                    baseCtx.strokeStyle = dark ? '#5d6b68' : '#7d8a87';
                    baseCtx.stroke();
                  }
                  c2RimKey = rimKey;
                }
                if (o.commas && o.commas.polys) {
                  commaStats.round = o.commas.polys.reduce((s, p) => s + (p ? p.length : 0), 0);
                  commaStats.plain = 0;
                }
                lastPatScale = 1.0;
                lastUsedRimOnly = false;
                return;
              }
              c2RimKey = '';
              lastPatScale = 1.0;
              baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
              baseCtx.clearRect(0, 0, W, H);
              ctx = baseCtx;
              drawEuclidProjected(ctx, {
                W, H, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, dark, ground, edge, ink,
                mirrorInk: o.mirrorInk || null, ribbon: RIB,
                euclidGeom: Ge, euclidChart: D.euclidChart, euclidSubtype: D.euclidSubtype,
                view: viewE, scene: sc, byF, n, colors: o.colors, orders: o.orders || null,
                markUnit: o.markUnit || null, selC, selK, mark: o.mark || null, marksOff,
                conesShown, linesShown, segsShown, glidesShown,
                collar: o.collar || NONE, commas: o.commas || null, weave: o.weave || null, woven: !!o.woven,
                names: o.names || null, over, isFluid: false, overlayOnly: true,
                glDrewCones: glCones, glDrewLines: glLines, glDrewSegs: glSegs,
                preview: o.preview || null, cutInk: o.cutInk || null,
                levelGap: o.levelGap || 0, lod,
                subdivideE2, roundKeep, roundOutline, COMMA_ROUND_PX,
                markStats, commaStats,
              });
              return;
            }
          }
        }
      }
      if (!drewProjGL) {
        lastDomainOpts = null;
        lastDomainInfo = null;
        if (chainGL) chainGL.setVisible(false);
        c2RimKey = '';
        lastPatScale = 1.0;
        baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        baseCtx.clearRect(0, 0, W, H);
        ctx = baseCtx;
        drawEuclidProjected(ctx, {
          W, H, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, dark, ground, edge, ink,
          mirrorInk: o.mirrorInk || null, ribbon: RIB,
          euclidGeom: Ge, euclidChart: D.euclidChart, euclidSubtype: D.euclidSubtype,
          view: viewE, scene: sc, byF, n, colors: o.colors, orders: o.orders || null,
          markUnit: o.markUnit || null, selC, selK, mark: o.mark || null, marksOff,
          conesShown, linesShown, segsShown, glidesShown,
          collar: o.collar || NONE, commas: o.commas || null, weave: o.weave || null, woven: !!o.woven,
          names: o.names || null, over, isFluid, overlayOnly: false,
          preview: o.preview || null, cutInk: o.cutInk || null,
          levelGap: o.levelGap || 0, lod,
          subdivideE2, roundKeep, roundOutline, COMMA_ROUND_PX,
          markStats, commaStats,
        });
        return;
      }
    }
    const MARK_SHAPE_MIN = 1.6;          // (px: a mark smaller than this is a dot)
    let usedGL = false;
    let glWeave = false;
    let glCommas = false;
    // (chain-gl.js draws hyperbolic and Euclidean ribbon-only prints: chainmail rims, Rings, open funnels,
    // mirror/crosscap/arc/glide lines, crown segments, and ideal dots; plus plain Weave, Kagome, Commas,
    // Ripples, and Pebbles during motion when enabled so Safari/WebKit avoids synchronous 2D->GL uploads.)
    const funnels = o.kind === 'H' && !over && sc.funnels && sc.funnels.length ? sc.funnels : null;
    const showRungs = !marksOff && !(o.weave && o.weave.length) && !(o.commas && o.commas.polys && o.commas.polys.some(Boolean)) && (!o.print || o.print === 'chain') && !!(o.kind === 'H' && !over && sc.rungs && sc.rungs.length);
    if (!isFluid && chainGL && chainGL.isReady() && (o.kind === 'H' || o.kind === 'E') && !over) {
      const commonGLOpts = {
        W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: o.kind, ground, edge, dark, ribbon: RIB,
        byF, rims: sc.rims, colors: o.colors, selC, selK, n,
        motion: o.motion || null, cones: conesShown, mark: o.mark || null, ink, mirrorInk: o.mirrorInk || null,
        funnels, lines: linesShown, segs: segsShown, glides: glidesShown, ideal: idealShown,
        orders: o.orders || null, frames: (o.commas && o.commas.frames) || null, markUnit: o.markUnit || null,
        gap: o.gap || 0.5, levelGap: o.levelGap || 0,
        chart, uhpAngle, lod, drsTier, sceneR: o.sceneR || 0,
        captureSharp: !!o.captureSharp,
      };
      const hasAnyWeave = !!(o.weave && o.weave.length);
      const hasAnyCommas = !!(o.commas && o.commas.polys && o.commas.polys.some(Boolean));
      const hasAnyCollar = !!(o.collar && o.collar.length);
      ensureDomainGLPass();
      if (o.useDomainGL !== false && !hasAnyWeave && (!hasAnyCollar || canUseChainGL(o.collar, true, true)) && domainGLPass && domainGLPass.render && (!domainGLPass.isReady || domainGLPass.isReady())) {
        const wPx = Math.max(2, Math.round(W * dpr));
        const hPx = Math.max(2, Math.round(H * dpr));
        if (chainGL.canvas && (chainGL.canvas.width !== wPx || chainGL.canvas.height !== hPx)) {
          chainGL.canvas.width = wPx;
          chainGL.canvas.height = hPx;
        }
        const domOpts = buildDomOpts(o, commonGLOpts);
        const domRes = domainGLPass.render(domOpts);
        if (domRes && domRes.rendered) {
          usedGL = true;
          lastDomainOpts = domOpts;
          lastDomainInfo = domRes;
          if (chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();
          if (chainGL.setVisible) chainGL.setVisible(true);
        } else {
          lastDomainOpts = null;
          lastDomainInfo = null;
        }
      } else {
        lastDomainOpts = null;
        lastDomainInfo = null;
      }
      if (!usedGL) {
        const chartScaleGL = isUhp ? G.S : Rpx;
        const willMotionBlur = !!(o.motion && o.motion.open > 0) && (
          o.kind === 'E'
            ? eMaxTravelPx(o.motion.X, o.motion.open, W, H, cx, cy, D.scaleE) >= 0.35
            : psuMaxTravel(o.motion.X, o.motion.open) * chartScaleGL >= 0.35
        );
        const allowRipplesGL = !!flag('ripples.gl') && (willMotionBlur || !!flag('ripples.glRest'));
        const allowPebblesGL = !!flag('pebbles.gl') && (willMotionBlur || !!flag('pebbles.glRest'));
        const glChain = !hasAnyWeave && canUseChainGL(o.collar, allowRipplesGL, allowPebblesGL);
        const glPlainWeave = !glChain && hasAnyWeave && !o.woven && !hasAnyCollar && !hasAnyCommas && !!flag('weave.gl') && (willMotionBlur || !!flag('weave.glRest'));
        const glKagome = !glChain && hasAnyWeave && !!o.woven && !hasAnyCollar && !hasAnyCommas && !!flag('kagome.gl') && (willMotionBlur || !!flag('kagome.glRest'));
        glWeave = glPlainWeave || glKagome;
        glCommas = !glChain && !hasAnyWeave && hasAnyCommas && !hasAnyCollar && !selC.size && !!flag('commas.gl') && (willMotionBlur || !!flag('commas.glRest'));
        if (glChain || glWeave || glCommas) {
          usedGL = chainGL.render({
            ...commonGLOpts,
            collar: glChain ? o.collar : NONE,
            weave: glWeave ? o.weave : null,
            woven: glKagome,
            commas: glCommas ? o.commas : null,
          });
        }
      }
    } else {
      lastDomainOpts = null;
      lastDomainInfo = null;
    }
    const glInfo = usedGL ? (lastDomainInfo || (chainGL && chainGL.blurInfo ? chainGL.blurInfo() : null)) : null;
    const glDrewCones = !!(glInfo && glInfo.drewCones);
    const glDrewLines = !!(glInfo && (glInfo.drewLines || glInfo.drewOverlay));
    const glDrewSegs = !!(glInfo && (glInfo.drewSegs || glInfo.drewOverlay));
    const glDrewIdeal = !!(glInfo && (glInfo.drewIdeal || glInfo.drewOverlay));

    if (o.kind === 'H' && isUhp && !over && sc && sc.tiles) {
      const hasWeave = !!(o.weave && o.weave.length);
      const cacheKey = (o.collar && o.collar.length ? o.collar : null) || (o.commas && o.commas.polys ? o.commas : null);
      if (cacheKey) {
        let info = uhpCollarInfoCache.get(cacheKey);
        if (!info || !info.complete || info.is2D !== !usedGL || info.hasWeave !== hasWeave) {
          const coneR = new Float64Array(n);
          const originR = new Float64Array(n);
          let maxR = 0.4;
          let complete = true;
          for (let f = 0; f < n; f++) {
            let rO = 0, rP = 0, ribF = RIB;
            const got = o.collar && o.collar[f];
            const strands = got ? (got.strands ? got : [got]) : null;
            let sample = byF[f] && byF[f].length ? byF[f][0] : null;
            if (!sample && sc.rims) {
              for (let ri = 0; ri < sc.rims.length; ri++) {
                if (sc.rims[ri] && sc.rims[ri].f === f) { sample = sc.rims[ri]; break; }
              }
            }
            if (strands && strands.length) {
              let maxZ = 1, maxChP = 1;
              for (let si = 0; si < strands.length; si++) {
                const poly = strands[si];
                if (!poly || !poly.length) continue;
                if (poly.rib > ribF) ribF = poly.rib;
                for (let pi = 0; pi < poly.length; pi++) {
                  const q = poly[pi];
                  if (!q) continue;
                  if (q[2] > maxZ) maxZ = q[2];
                  if (sample && sample.T && sample.p) {
                    const w = apply(sample.T, q);
                    const ch = -mdot(w, sample.p);
                    if (ch > maxChP) maxChP = ch;
                  }
                }
              }
              rO = Math.acosh(Math.max(1, maxZ));
              if (sample && sample.T && sample.p) {
                const dP = Math.acosh(Math.max(1, maxChP));
                rP = sample.port ? Math.max(dP, rO) : dP;
              } else {
                complete = false;
                rP = rO + 1.0;
              }
            }
            if (o.commas && o.commas.size && o.commas.size[f] > 0) {
              const cs = o.commas.size[f];
              if (cs > rP) rP = cs;
              if (cs > rO) rO = cs;
            }
            coneR[f] = rP;
            originR[f] = rO;
            const rUsed = (byF[f] && byF[f].length && !byF[f][0].port) ? rP : Math.max(rP, rO);
            if (rUsed > maxR) maxR = rUsed;
          }
          info = { maxR, coneR, originR, is2D: !usedGL, hasWeave, complete };
          uhpCollarInfoCache.set(cacheKey, info);
        }
        setUhpCollarForTiles(sc.tiles, info);
      } else if (hasWeave) {
        setUhpCollarForTiles(sc.tiles, { maxR: 0.5, coneR: null, originR: null, is2D: !usedGL, hasWeave: true });
      }
    }

    const hasRingOrder = !!(o.orders && o.orders.some(isRingOrder)) && conesShown.length > 0;
    if (usedGL && glDrewCones) {
      pendingMarkStats = {
        conesShown,
        ords: o.orders || null,
        markFrames: (o.commas && o.commas.frames) || null,
        hypK: o.kind === 'H',
        isDisc,
        isUhp,
        G,
        W,
        cx,
        cy,
        Rpx,
        scaleE: D.scaleE,
        chart,
        uhpAngle,
        mu: o.markUnit || null,
        big: o.mark || null,
        over,
      };
    } else {
      pendingMarkStats = null;
    }
    // #c2 overlay fast path: when WebGL2 already drew ribbons + cones and there are no dynamic 2D overlays,
    // keep the static outer rim cached on #c2 without clearRect or 2D Skia rasterization.
    // (with the marks off there are no cone points for WebGL2 to draw: the same path while it blurs)
    if (usedGL && (glDrewCones || (marksOff && !conesShown.length && !!glInfo && (!!glInfo.blurActive || !!o.captureSharp)))) {
      let hasLineArt = false;
      if (!glDrewLines && o.kind === 'H' && !over && linesShown) {
        for (let i = 0; i < linesShown.length; i++) if (linesShown[i].mirror || linesShown[i].cross || linesShown[i].arc) { hasLineArt = true; break; }
      }
      if (!glDrewLines && o.kind === 'E' && !over) {
        if (glidesShown && glidesShown.length) hasLineArt = true;
        else if (linesShown) {
          for (let i = 0; i < linesShown.length; i++) if (linesShown[i].mirror || linesShown[i].cross || linesShown[i].open) { hasLineArt = true; break; }
        }
      }
      const hasRungs = showRungs;
      const hasSegs = !glDrewSegs && !over && !!(segsShown && segsShown.length);
      const hasPreview = !!(o.preview && o.preview.a);
      const hasIdeal = !glDrewIdeal && !!(o.kind === 'H' && idealShown && idealShown.length);
      const rest = o.rest === undefined ? true : !!o.rest;
      const hasNames = !!(o.names && (tags.list.length > 0 || tags.fresh || tags.force || (rest && o.names.some(Boolean))));
      if (!hasLineArt && !hasRungs && !hasSegs && !hasPreview && !hasIdeal && !hasNames && !hasRingOrder) {
        const rimKey = o.kind + '|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|' + (over ? 1 : 0) + '|' + D.zoom.toFixed(4);
        if (c2RimKey !== rimKey) {
          baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          baseCtx.clearRect(0, 0, W, H);
          if (o.kind === 'H' && !over) {
            baseCtx.beginPath();
            if (isUhp) { baseCtx.moveTo(0, G.y0); baseCtx.lineTo(W, G.y0); } else baseCtx.arc(cx, cy, Rpx, 0, TAU);
            baseCtx.lineWidth = 1.2; baseCtx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; baseCtx.stroke();
          }
          c2RimKey = rimKey;
        }
        if (rest) { tags.fresh = false; tags.force = false; tags.picked = true; }
        lastPatScale = 1.0;
        lastUsedRimOnly = true;
        return;
      }
    }
    c2RimKey = '';
    baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    baseCtx.clearRect(0, 0, W, H);
    ctx = baseCtx;

    const chartScale = isUhp ? G.S : Rpx;
    const wants2DBlur = !isFluid && !usedGL && !over && !!(o.motion && o.motion.open > 0 && chainGL && chainGL.isReady()) && (
      o.kind === 'E'
        ? eMaxTravelPx(o.motion.X, o.motion.open, W, H, cx, cy, D.scaleE) >= 0.35
        : psuMaxTravel(o.motion.X, o.motion.open) * chartScale >= 0.35
    );
    if (!usedGL && !wants2DBlur && chainGL) {
      chainGL.setVisible(false);
      if (!over && !isFluid && chainGL.prepare2DTargets) chainGL.prepare2DTargets(patPools[0].canvas.width, patPools[0].canvas.height, Math.max(2, Math.round(W * dpr)), Math.max(2, Math.round(H * dpr)), dpr, patPools.map((p) => [p.canvas.width, p.canvas.height]));
    }
    let patScale = 1.0;
    if (wants2DBlur) {
      const patTier = drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : (lod >= 0.65 ? 2 : lod >= 0.25 ? 1 : 0);
      const pool = patPools[patTier];
      patScale = patDprOf(patTier, dpr, W, H) / Math.max(0.25, dpr || 1);
      pat2d = pool.canvas;
      pat2dCtx = pool.ctx;
      const bw = pat2d.width, bh = pat2d.height;
      pat2dCtx.setTransform(bw / W, 0, 0, bh / H, 0, 0);
      pat2dCtx.clearRect(0, 0, W, H);
      ctx = pat2dCtx;
    }
    lastPatScale = patScale;

    ctx.save();
    ctx.beginPath();
    if (o.kind === 'H') { if (isUhp) ctx.rect(0, 0, W, G.y0); else ctx.arc(cx, cy, Rpx, 0, TAU); } else ctx.rect(0, 0, W, H);
    if (!over && !usedGL && !isFluid) { ctx.fillStyle = ground; ctx.fill(); }
    ctx.clip();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // ---- the open funnels. Beyond its cuff a funnel holds nothing of the pattern: that half of the plane is tinted in
    // the funnel's colour, with the curves that run at one depth after another beyond the cuff (hypercycles; on the
    // surface they are closed curves, each longer than the last by the cosh of its depth: the funnel flares), fainter
    // the deeper. A funnel's entry is { c, n, f }: its cuff's line with n towards the pattern, f its feature.
    // (kept for the cuffs' own lines and the names, drawn over the print further down)
    const funnelArt = new Map();
    if (funnels) {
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
        const [nx, ny, nz] = uhpRotN(n), a = nz - ny, b = nz + ny;
        const vTop = (G.y0 + 8) / G.S;
        const traceUhpCurve = (path, s) => {
          if (Math.abs(a) < 1e-3) {
            if (Math.abs(nx) < 1e-6) return;
            for (let i = 0; i <= 16; i++) {
              const v = (vTop * i) / 16, px = uhpLineX(nx, a, b, s, v), py = G.y0 - G.S * v;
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
              g.area.lineTo(uhpLineX(nx, a, b, 0, v), G.y0 - G.S * v);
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
          const [, ny, nz] = uhpRotN(n), a = nz - ny;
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
    }
    // ---- Euclidean frieze open-band tint outside |y| > L/2 (when the lines shown carry l.open: the tint goes with the
    // dashed edge it lies beyond, as in the other renderer, which is given the same list: with the marks off neither is
    // drawn, whichever of the two draws the frame)
    if (!usedGL && o.kind === 'E' && !over && !isFluid && linesShown && linesShown.length) {
      let hasOpenTint = false;
      const big = Math.hypot(W, H) / D.scaleE + 4;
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
        const ax = cx + D.scaleE * (l.p[0] - tx0 * big), ay = cy - D.scaleE * (l.p[1] - ty0 * big);
        const bx = cx + D.scaleE * (l.p[0] + tx0 * big), by = cy - D.scaleE * (l.p[1] + ty0 * big);
        const cx1 = cx + D.scaleE * (l.p[0] + tx0 * big + ox), cy1 = cy - D.scaleE * (l.p[1] + ty0 * big + oy);
        const dx1 = cx + D.scaleE * (l.p[0] - tx0 * big + ox), dy1 = cy - D.scaleE * (l.p[1] - ty0 * big + oy);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx1, cy1); ctx.lineTo(dx1, dy1); ctx.closePath();
        ctx.fill();
      }
    }
    // ---- the plain print: a pinwheel of commas round every copy of every cone point (o.commas), one fill per cone point
    // (a print of motifs.js gives each feature's figures a dark edge besides, o.commas.under: the same figures a little
    // larger, in the feature's colour darkened, painted first and under them all)
    if (o.commas && !isFluid && !(usedGL && glCommas)) {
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
        const euPad = isHypC ? 0 : D.scaleE * euMaxR + 12;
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
            k = D.scaleE;
            const tx0 = cx + k * c.T[2], ty0 = cy - k * c.T[5];
            if (tx0 + euPad < 0 || tx0 - euPad > W || ty0 + euPad < 0 || ty0 - euPad > H) continue;
          }
          if (k * size < 1.4 || (over && !selC.has(f))) continue;         // a speck: its dot will do (over the pane: only the chosen ones, as outlines)
          const T = c.T, T0 = T[0], T1 = T[1], T2 = T[2], T3 = T[3], T4 = T[4], T5 = T[5], T6 = T[6], T7 = T[7], T8 = T[8];
          const step = k * size < 9 ? 3 : 1, round = k * size >= COMMA_ROUND_PX;
          if (layer) { if (round) commaStats.round += polys.length; else commaStats.plain += polys.length; }
          for (let pi = 0; pi < pre.length; pi++) {
            const pr = pre[pi];
            const pts = round ? pr.keepPts : pr.allPts, m = round ? pr.mKeep : pr.mAll;
            let x0 = 0, y0 = 0, mx0 = 0, my0 = 0, lx = 0, ly = 0;
            for (let j = 0; j < m; j += step) {
              const j3 = 3 * j, q0 = pts[j3], q1 = pts[j3 + 1], q2 = pts[j3 + 2];
              const x = T0 * q0 + T1 * q1 + T2 * q2, y = T3 * q0 + T4 * q1 + T5 * q2, z = T6 * q0 + T7 * q1 + T8 * q2;
              let px, py;
              if (!isHypC) {
                px = cx + D.scaleE * x; py = cy - D.scaleE * y;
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
              if (round) {
                // (from the middle of the side before this point to the middle of the side after it, bent towards the point)
                if (j === 0) { x0 = px; y0 = py; }
                else if (j === 1) { mx0 = (lx + px) / 2; my0 = (ly + py) / 2; path.moveTo(mx0, my0); }
                else path.quadraticCurveTo(lx, ly, (lx + px) / 2, (ly + py) / 2);
                lx = px; ly = py;
              } else if (j === 0) path.moveTo(px, py); else path.lineTo(px, py);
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
        const P = (q, b) => [cx + D.scaleE * (q[0] + nx * b), cy - D.scaleE * (q[1] + ny * b)];
        [P(l.a, half), P(l.b, half), P(l.b, -half), P(l.a, -half)].forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      } else {
        const big = Math.hypot(W, H) / D.scaleE, nx = -l.t[1], ny = l.t[0];
        const P = (a, b) => [cx + D.scaleE * (l.p[0] + l.t[0] * a + nx * b), cy - D.scaleE * (l.p[1] + l.t[1] * a + ny * b)];
        [P(-big, half), P(big, half), P(big, -half), P(-big, -half)].forEach((q, i) => (i ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1])));
      }
      path.closePath();
      return path;
    };
    if (o.weave && o.weave.length && !over && !isFluid && !(usedGL && glWeave)) {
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
        const p = arcIn(x1, y1, r1, ax, ay, bx, by, inside), q = arcIn(x2, y2, r2, bx, by, ax, ay, inside);
        // (A, the middle of the first arc, B and the middle of the second, for the way round: as poly's)
        const ar = ax * p.my - p.mx * ay + p.mx * by - bx * p.my + bx * q.my - q.mx * by + q.mx * ay - ax * q.my;
        if ((ar >= 0) === (LUNE > 0)) {
          path.moveTo(ax, ay); path.arc(x1, y1, r1, p.s0, p.e0, p.ccw); path.arc(x2, y2, r2, q.s0, q.e0, q.ccw);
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
          const [nx, ny, nz] = uhpRotN(l.n), a = nz - ny, b = nz + ny, s = Math.sinh(half), ch = Math.cosh(half);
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
            const v = (vTop * i) / N, px = uhpLineX(nx, a, b, s, v), py = G.y0 - G.S * v;
            if (i === 0) path.moveTo(px, py); else path.lineTo(px, py);
          }
          for (let i = N; i >= 0; i--) {
            const v = (vTop * i) / N, px = uhpLineX(nx, a, b, -s, v), py = G.y0 - G.S * v;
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
          const [nx, ny, nz] = uhpRotN(l.n), a = nz - ny;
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
        const poly = (path, pts) => {
          let a = 0;
          for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
          const fwd = (a >= 0) === (LUNE > 0), n = pts.length;
          for (let i = 0; i < n; i++) { const p = pts[fwd ? i : n - 1 - i]; if (i) path.lineTo(p[0], p[1]); else path.moveTo(p[0], p[1]); }
          path.closePath();
        };
        // (a band point by point: the two curves at the distance `half` from the line, out to the edge of the picture)
        const ptsOf = (l, half) => {
          const pts = [];
          if (o.kind !== 'H') {
            const big = Math.hypot(W, H) / D.scaleE, nx = -l.t[1], ny = l.t[0];
            const P = (a, b) => [cx + D.scaleE * (l.p[0] + l.t[0] * a + nx * b), cy - D.scaleE * (l.p[1] + l.t[1] * a + ny * b)];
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
              const [nx, ny, nz] = uhpRotN(l.n), a = nz - ny, s = Math.sinh(half), ch = Math.cosh(half);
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
        const E0 = o.kind === 'H' ? 0 : 0.55 / D.scaleE, GAP = o.gap || 0.5;
        const P = o.weave.map((g) => ({ g, halo: new Path2D(), rim: new Path2D(), body: new Path2D(), glow: g.on ? new Path2D() : null, any: false, ls: [] }));
        const hyp = o.kind === 'H';
        let cmax = 0, nls = 0;
        const cuffs = hyp && funnels ? funnels.map((f) => { const k = 1 / Math.sqrt(Math.max(1e-300, mdot(f.n, f.n))); return [f.n[0] * k, f.n[1] * k, f.n[2] * k]; }) : [];
        const onCuff = (n) => { for (const c of cuffs) if (Math.abs(Math.abs(mdot(n, c)) - 1) < 1e-6) return true; return false; };
        for (let gi = 0; gi < P.length; gi++) {
          const q = P[gi];
          for (const l of q.g.lines) {
            if (!(l.half > 0) || tooThin(l)) continue;
            const rim = l.half * 1.34 + E0, halo = rim + l.half * GAP + (hyp ? 0 : 0.6 / D.scaleE);
            if (q.glow) layW(q.glow, l, l.half * 2.3 + (hyp ? 0 : 2 / D.scaleE));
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
        // (how far along a line a strip of half-width w across it runs, from where the two meet; how far apart two
        // points are)
        const farOf = (w, sin) => (hyp ? Math.asinh(Math.sinh(w) / Math.max(1e-6, sin)) : w / Math.max(1e-6, sin));
        const apart = (X, Y) => (hyp ? Math.acosh(Math.max(1, -mdot(X, Y))) : Math.hypot(X[0] - Y[0], X[1] - Y[1]));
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
          const sin = Math.abs(det), px = (D.scaleE * (wa + wb)) / sin, m = 2 * px + 4, sx = cx + D.scaleE * x0, sy = cy - D.scaleE * y0;
          if (!(sx > -m && sx < W + m && sy > -m && sy < H + m)) return null;
          return { X: [x0, y0, 1], na, nb, det, sin, px, ppu: D.scaleE };
        };
        const buf = kagomeBuf, y3 = kagomeY3;
        let nb = 0;
        // (a point of the hyperboloid on the screen, into buf at nb: the Poincaré disc's here, without making an array a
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
        const lay = (path, F, wa, wb, side, ends = 1) => {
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
              buf[nb++] = cx + D.scaleE * x; buf[nb++] = cy - D.scaleE * y;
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
        // it, the pieces left laid as lay lays a cell. Nothing is made anew for a frame; 200 points a polygon, where a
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
            const k = (k0 + i) % n, p = 3 * k, r = 3 * ((k + 1) % n);
            const fp = sg * (A[p] * e.n0 + A[p + 1] * e.n1 - A[p + 2] * e.n2) - S, fr = sg * (A[r] * e.n0 + A[r + 1] * e.n1 - A[r + 2] * e.n2) - S;
            if (fp <= 0) { B[3 * m] = A[p]; B[3 * m + 1] = A[p + 1]; B[3 * m + 2] = A[p + 2]; m++; }
            if ((fp <= 0) !== (fr <= 0)) {
              const t = fp / (fp - fr);
              let x0 = A[p] + t * (A[r] - A[p]), x1 = A[p + 1] + t * (A[r + 1] - A[p + 1]), x2 = A[p + 2] + t * (A[r + 2] - A[p + 2]);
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
            else { buf[nb++] = cx + D.scaleE * A[k]; buf[nb++] = cy - D.scaleE * A[k + 1]; }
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
          const z = outs[k], W = hyp ? Math.sinh(z.halo + wo) : z.halo + wo, B = pbuf(2 + 2 * k), C = pbuf(3 + 2 * k);
          const m1 = clipInto(A, n, z, -1, -W, B), m2 = clipInto(A, n, z, 1, -W, C);
          if (m1 >= 3) cutOut(path, B, m1, outs, wo, k + 1);
          if (m2 >= 3) cutOut(path, C, m2, outs, wo, k + 1);
        };
        // ---- level 1: a cell at each crossing of a band with one of a colour it lies over that is painted after it;
        // and where it is more than a speck, the crossing (a hit), for the coats below. (This loop and the next are
        // functions of their own: D.draw is too long for V8 to optimise, and within it the two took 2.5 and 3.2 ms a
        // frame on 33333, where on their own they take 2.2 and 2.1)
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
                lay(cl.halo, F, a.halo, b.halo, side, ends); lay(cl.rim, F, a.rim, b.halo + 0.5 * px, side, ends); lay(cl.body, F, a.half, b.halo + px, side, ends);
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
              const W = (hyp ? Math.sinh(c.halo) : c.halo) + h.px;
              let lo = Infinity, up = -Infinity;
              for (let t2 = 0; t2 < 3 * nk; t2 += 3) { const o = KB[t2] * c.n0 + KB[t2 + 1] * c.n1 - KB[t2 + 2] * c.n2; if (o < lo) lo = o; if (o > up) up = o; }
              if (lo > W || up < -W) continue;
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
                for (let t3 = 0; t3 < 3 * na; t3 += 3) { const o = A[t3] * z.n0 + A[t3 + 1] * z.n1 - A[t3 + 2] * z.n2; if (o < lo2) lo2 = o; if (o > up2) up2 = o; }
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
            if (!outs) { lay(cl.halo, F, c.halo, x.halo, side, ends); lay(cl.rim, F, c.rim, x.halo + 0.5 * pc, side, ends); lay(cl.body, F, c.half, x.halo + pc, side, ends); continue; }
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
      } else for (const g of o.weave) {
        const rim = new Path2D(), body = new Path2D(), rimSlow = [], bodySlow = [], glow = g.on ? new Path2D() : null, glowSlow = [];
        for (const l of g.lines) {
          if (!(l.half > 0)) continue;
          // (a band less than BAND_MIN wide where it is widest is left out)
          if (o.kind === 'H') {
            if (isUhp) {
              const [nx, ny, nz] = uhpRotN(l.n), a = nz - ny;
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
          if (glow) lay(glow, glowSlow, l, l.half * 2.3 + (o.kind === 'H' ? 0 : 2 / D.scaleE));
          lay(rim, rimSlow, l, l.half * 1.34 + (o.kind === 'H' ? 0 : 0.55 / D.scaleE)); lay(body, bodySlow, l, l.half);
        }
        // (a band that is chosen: the glow of a chosen collar, under it)
        if (glow) { ctx.fillStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.fill(glow); for (const q of glowSlow) ctx.fill(q); }
        ctx.fillStyle = mixHex(g.color, edge, 0.62); ctx.fill(rim); for (const q of rimSlow) ctx.fill(q);
        ctx.fillStyle = g.color; ctx.fill(body); for (const q of bodySlow) ctx.fill(q);
      }
    }
    // ---- collars, tier by tier; within a tier by width (a few buckets), so that a tier is a handful of strokes.
    // A feature's entry is its rim (the chainmail), or a list of strands (prints.js): each a ribbon with a dark
    // edge (the default), a line in the feature's colour ('plain'), a thin dark line ('edge') or a filled shape ('fill').
    const bucketStep = fastLod ? 4 : 6, invLn2 = bucketStep / Math.LN2;
    const levelGap = o.levelGap || 0;
    // (the points a, a + s, ... below b of a strand, as the picture shows them at the copy with the frame TT: where
    // they fall goes to X2Buf and Y2Buf, the picture's scale there to K2Buf, and what they come to into `seen`)
    const seen = { k: 0, kMax: 0, xlo: 0, xhi: 0, ylo: 0, yhi: 0 };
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
    if (!usedGL && !isFluid) for (let f = n - 1; f >= 0; f--) {
      const got = o.collar ? o.collar[f] : null;
      if (!got) continue;
      const strands = got.strands ? got : [got];
      // (a mirror's or a neck's rim is laid along its line turn by turn: where, the scene says in `rims`)
      const at = sc.rims && sc.rims.length ? byF[f].concat(sc.rims.filter((c) => c.f === f)) : byF[f];
      if (!at.length) continue;
      const buckets = new Map(), lines = new Map(), plains = new Map();
      let body = null;
      const bucketIn = (map, w) => {
        const b = Math.round(Math.log(w) * invLn2);
        let entry = map.get(b);
        if (!entry) { entry = { b, w: Math.pow(2, b / bucketStep), d: new Path2D() }; map.set(b, entry); }
        return entry;
      };
      for (const poly of strands) {
        const m = poly ? poly.length : 0, open = !!(poly && poly.open);
        if (m < (got.strands && open ? 2 : 3)) continue;
        const rib = poly.rib || RIB, wmax = (poly.wmax || 11) * Math.max(1, D.zoom), look = poly.look || 'mail', map = look === 'edge' ? lines : look === 'plain' ? plains : buckets;
        // (a fine ribbon, the chainmail's: where it is under half a pixel wide it is listed at its own width, and drawn fainter for it below)
        const wFloor = poly.fine && look === 'mail' ? 0.06 : 0.5;
        let X2 = X2Buf, Y2 = Y2Buf, K2 = K2Buf;
        const ensureBuf = (len) => {
          if (len > X2Buf.length) { X2Buf = new Float64Array(len); Y2Buf = new Float64Array(len); K2Buf = new Float64Array(len); }
          X2 = X2Buf; Y2 = Y2Buf; K2 = K2Buf;
        };
        const isEuclid = o.kind !== 'H';
        const spE = isEuclid ? getSubE2(poly) : null, smE = spE ? spE.length : 0;
        const euRad = spE ? getSubE2Rad(spE) * D.scaleE + 20 : 0;
        const dE = spE && poly.level === undefined
          ? (look === 'fill' ? (body || (body = new Path2D())) : bucketIn(map, Math.max(0.5, Math.min(wmax, rib * 2 * D.scaleE))).d)
          : null;
        if (!isEuclid) ensureBuf(m);
        for (const c of at) {
          const T = c.T;
          // (a ring of ripples drawn small: where two rings would stand less than seven pixels apart every second
          // one is left out, and so on)
          if (poly.level !== undefined && levelGap > 0) {
            const gap = levelGap * (o.kind === 'H' ? (isDisc ? Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : D.scaleE), every = gap >= 7 ? 1 : gap >= 3.5 ? 2 : gap >= 1.75 ? 4 : 8;
            if (poly.level % every) continue;
          }
          if (isEuclid) {
            // the plane: one scale everywhere, one width
            const pxc = cx + D.scaleE * T[2], pyc = cy - D.scaleE * T[5];
            if (pxc + euRad < -20 || pxc - euRad > W + 20 || pyc + euRad < -20 || pyc - euRad > H + 20) continue;
            const d = dE || (look === 'fill' ? (body || (body = new Path2D())) : bucketIn(map, Math.max(0.5, Math.min(wmax, rib * 2 * D.scaleE))).d);
            // (A closed strand ends with a line back to its first point, and a filled one is left as it is: a fill
            // closes every shape itself. Path2D's closePath takes as long as the path has points, in Chrome: with a
            // thousand shapes in one path it took a third of a frame.)
            let fx = 0, fy = 0;
            const T0 = T[0] * D.scaleE, T1 = T[1] * D.scaleE, T2 = T[2] * D.scaleE;
            const T3 = T[3] * D.scaleE, T4 = T[4] * D.scaleE, T5 = T[5] * D.scaleE;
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
        for (const p of buckets.values()) { ctx.lineWidth = p.w + Math.max(4, p.w * 0.9); ctx.stroke(p.d); }
        for (const p of lines.values()) { ctx.lineWidth = p.w + 5; ctx.stroke(p.d); }
        for (const p of plains.values()) { ctx.lineWidth = p.w + 4; ctx.stroke(p.d); }
      }
      if (body) { ctx.fillStyle = col; ctx.fill(body); }
      ctx.strokeStyle = mixHex(col, edge, 0.62);
      // (The chainmail's ribbons are fine: a thin one has a thin outline, and one under half a pixel wide is drawn at
      // half a pixel and fainter by as much, so that it covers what it would cover and, far out, no colour buries
      // the others. chain-gl.js draws them by the same rule.)
      const fineF = !!got.fine;
      let curAlpha = 1;
      const setAlpha = (a) => { if (a !== curAlpha) { curAlpha = a; ctx.globalAlpha = a; } };
      for (const p of buckets.values()) { const w = Math.max(0.5, p.w); setAlpha(fineF ? Math.min(1, p.w / 0.5) : 1); ctx.lineWidth = w + (fineF ? Math.max(w * 0.34, Math.min(1.1, 0.55 * p.w)) : Math.max(1.1, w * 0.34)); ctx.stroke(p.d); }
      // (A line of half a pixel round a shape in a strong colour is beaded: dark where it falls on one row of the
      // screen's pixels, pale where it falls between two. So no such line is thinner than EDGE_MIN, and one that
      // would be is drawn fainter by as much: round the smallest shapes it is a shade, not a line.)
      for (const p of lines.values()) { ctx.lineWidth = Math.max(EDGE_MIN, p.w); setAlpha(Math.min(1, p.w / EDGE_MIN)); ctx.stroke(p.d); }
      ctx.strokeStyle = col;
      for (const p of buckets.values()) { setAlpha(fineF ? Math.min(1, p.w / 0.5) : 1); ctx.lineWidth = Math.max(0.5, p.w); ctx.stroke(p.d); }
      setAlpha(1);
      for (const p of plains.values()) { ctx.lineWidth = p.w; ctx.stroke(p.d); }
    }
    // ---- the cone points themselves
    // (a cut is shown by the cone points it parts, not by a line: those on its carved side are drawn large, in their colour)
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
      markStats = { n: {}, big: {}, dots: 0 };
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
          if (!hypK) { px = cx + D.scaleE * c.p[0]; py = cy - D.scaleE * c.p[1]; k = D.scaleE; }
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
        if (!hypK) { px = cx + D.scaleE * c.p[0]; py = cy - D.scaleE * c.p[1]; k = D.scaleE; }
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
        if (!hypK) { px = cx + D.scaleE * c.p[0]; py = cy - D.scaleE * c.p[1]; k = D.scaleE; }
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
        if (!hypK) { px = cx + D.scaleE * c.p[0]; py = cy - D.scaleE * c.p[1]; k = D.scaleE; }
        else if (isDisc) { k = Rpx / (1 + c.p[2]); px = cx + k * c.p[0]; py = cy - k * c.p[1]; }
        else { projectInto(G, c.p, _proj); px = _proj[0]; py = _proj[1]; k = _proj[2]; }
        if (isUhp && (px < -20 || px > W + 20 || py < -20 || py > G.y0 + 20)) continue;
        const r = markRadius(k, unitOf(c));
        if (r >= MARK_BADGE_R) markBadge(ctx, ord, px, py, r, ink, ground);
      }
    }
    // ---- the cuffs of the open funnels: where the pattern ends, a line in the funnel's colour (lit when it is chosen)
    if (!usedGL) for (const [f, g] of funnelArt) {
      if (selC.has(f)) { ctx.lineWidth = 6; ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.stroke(g.cuff); }
      if (isFluid) ctx.globalAlpha = 0.55;
      ctx.lineWidth = isFluid ? 1.25 : 1.6; ctx.strokeStyle = o.colors[f]; ctx.stroke(g.cuff);
      if (isFluid) ctx.globalAlpha = 1;
    }
    // ---- mirrors, crosscap cores, orthogeodesic arcs, and elementary waist rungs
    if (!glDrewLines && o.kind === 'H' && !over) {
      const mirrorPath = new Path2D(), crossPath = new Path2D(), arcPath = new Path2D();
      const selMirrors = [];
      let hasMirrors = false, hasCross = false, hasArcs = false;
      const traceHypLine = (target, n) => {
        if (isUhp) {
          traceUhpGeodesic(target, n, true);
        } else if (isKlein) {
          const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
          target.moveTo(cx + Rpx * Math.cos(phi + al), cy - Rpx * Math.sin(phi + al));
          target.lineTo(cx + Rpx * Math.cos(phi - al), cy - Rpx * Math.sin(phi - al));
        } else {
          traceDiscGeodesic(target, n);       // (the arc itself, at rest and in motion alike: see arcOn)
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
      for (const p of selMirrors) {
        ctx.lineWidth = 6; ctx.strokeStyle = dark ? 'rgba(255,214,64,0.9)' : 'rgba(255,196,0,0.95)'; ctx.stroke(p);
        ctx.lineWidth = mW; ctx.strokeStyle = mInk; ctx.stroke(p);
      }
    }
    // Periodic waist rungs on elementary hyperbolic tubes (ff / f* / f×, chain with marks on)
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
      const big = Math.hypot(W, H) / D.scaleE + 2;
      const mirP = new Path2D(), crossP = new Path2D(), openP = new Path2D();
      let hasMir = false, hasCr = false, hasOp = false;
      for (const l of linesShown || []) {
        if (!l.p || !l.t) continue;
        const ax = cx + D.scaleE * (l.p[0] - l.t[0] * big), ay = cy - D.scaleE * (l.p[1] - l.t[1] * big);
        const bx = cx + D.scaleE * (l.p[0] + l.t[0] * big), by = cy - D.scaleE * (l.p[1] + l.t[1] * big);
        if (l.mirror) { mirP.moveTo(ax, ay); mirP.lineTo(bx, by); hasMir = true; }
        else if (l.cross) { crossP.moveTo(ax, ay); crossP.lineTo(bx, by); hasCr = true; }
        else if (l.open) { openP.moveTo(ax, ay); openP.lineTo(bx, by); hasOp = true; }
      }
      for (const seg of segsShown || []) {
        if (Array.isArray(seg) && seg.length >= 2) {
          mirP.moveTo(cx + D.scaleE * seg[0][0], cy - D.scaleE * seg[0][1]);
          mirP.lineTo(cx + D.scaleE * seg[1][0], cy - D.scaleE * seg[1][1]);
          hasMir = true;
        }
      }
      if (hasMir) { ctx.lineWidth = 1.3; ctx.strokeStyle = mInkE; ctx.stroke(mirP); }
      if (hasOp) {
        ctx.setLineDash([4, 5]); ctx.lineWidth = 1.05;
        ctx.strokeStyle = dark ? 'rgba(130,190,210,0.48)' : 'rgba(0,114,178,0.38)';
        ctx.stroke(openP);
      }
      if (hasCr || (glidesShown && glidesShown.length)) {
        const gp = crossP;
        for (const g of glidesShown || []) {
          if (!g.p || !g.t) continue;
          gp.moveTo(cx + D.scaleE * (g.p[0] - g.t[0] * big), cy - D.scaleE * (g.p[1] - g.t[1] * big));
          gp.lineTo(cx + D.scaleE * (g.p[0] + g.t[0] * big), cy - D.scaleE * (g.p[1] + g.t[1] * big));
          hasCr = true;
        }
        if (hasCr) {
          ctx.setLineDash([7, 5]); ctx.lineWidth = 1.25;
          ctx.strokeStyle = dark ? 'rgba(235,196,136,0.72)' : 'rgba(130,78,38,0.62)';
          ctx.stroke(gp);
        }
      }
      if (hasOp || hasCr) ctx.setLineDash([]);
    }
    // (the mirror of a crown: stretches of line from corner to corner)
    if (!glDrewSegs && o.kind === 'H' && !over && segsShown && segsShown.length) {
      const FADE_LO = 1, FADE_HI = 3.2, SMALL = 4, ink = o.mirrorInk || mirrorInk(dark, isFluid), stops = fadeStops(ink, FADE_HI / FADE_LO);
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
            const circ = isKlein || !Number.isFinite(ax + ay + bx + by) ? null : circleOf(n0, n1, n2);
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
      ctx.lineWidth = isFluid ? 1.1 : 1.3; ctx.strokeStyle = ink; ctx.stroke(plain);
      for (const f of fans.values()) {
        const g = ctx.createRadialGradient(f.x, f.y, f.r1 * Math.sqrt(FADE_LO / FADE_HI), f.x, f.y, f.r1);
        for (const st of f.least ? fadeStops(ink, FADE_HI / FADE_LO, f.least) : stops) g.addColorStop(st[0], st[1]);
        ctx.strokeStyle = g; ctx.stroke(f.path);
      }
      ctx.lineCap = 'round';
    }
    if (wants2DBlur) {
      ctx.restore();
      const blurred2D = chainGL.blurCanvas2D({ sourceCanvas: pat2d, W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: o.kind, chart, uhpAngle, motion: o.motion, patScale });
      ctx = baseCtx;
      if (!blurred2D) {
        chainGL.setVisible(false);
        ctx.drawImage(pat2d, 0, 0, W, H);
      }
      ctx.save();
      ctx.beginPath();
      if (o.kind === 'H') { if (isUhp) ctx.rect(0, 0, W, G.y0); else ctx.arc(cx, cy, Rpx, 0, TAU); } else ctx.rect(0, 0, W, H);
      ctx.clip();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    }
    // ---- what Cut would do: the arc between the two chosen, and the cut round them
    if (o.preview && o.preview.a) {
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
            traceUhpGeodesic(ctx, n, true);
          } else if (isKlein) {
            const h = Math.hypot(n[0], n[1]), phi = Math.atan2(n[1], n[0]), al = Math.acos(Math.max(-1, Math.min(1, n[2] / h)));
            ctx.moveTo(cx + Rpx * Math.cos(phi + al), cy - Rpx * Math.sin(phi + al));
            ctx.lineTo(cx + Rpx * Math.cos(phi - al), cy - Rpx * Math.sin(phi - al));
          } else {
            traceDiscGeodesic(ctx, n);
          }
        } else { const big = Math.hypot(W, H) / D.scaleE; ctx.moveTo(cx + D.scaleE * (line.p[0] - line.t[0] * big), cy - D.scaleE * (line.p[1] - line.t[1] * big)); ctx.lineTo(cx + D.scaleE * (line.p[0] + line.t[0] * big), cy - D.scaleE * (line.p[1] + line.t[1] * big)); }
        if (pv.ok && o.cutInk) { const ink2 = ctx.strokeStyle; ctx.save(); ctx.setLineDash([]); ctx.lineWidth = 5; ctx.strokeStyle = dark ? 'rgba(12,18,17,0.5)' : 'rgba(255,255,255,0.62)'; ctx.stroke(); ctx.restore(); ctx.strokeStyle = ink2; }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    const textWidth = (t) => { let w = textWidths.get(t); if (w === undefined) { w = ctx.measureText(t).width; textWidths.set(t, w); } return w; };
    const ideal = o.kind === 'H' && sc.ideal ? sc.ideal : [];
    // ---- names, where there is room for them. A name stands on ONE copy of its feature and rides with it while the
    // pattern moves; when the pattern rests the names are picked anew, as a fresh page shows them (see `tags`, above
    // D.draw): a name whose copy is still the one stays as it is, another comes up where it belongs, the old one goes.
    if (o.names) {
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
          if (!hyp) { px = cx + D.scaleE * vp[0]; py = cy - D.scaleE * vp[1]; k = D.scaleE; }
          else if (isDisc) { k = Rpx / (1 + vp[2]); px = cx + k * vp[0]; py = cy - k * vp[1]; }
          else { projectInto(G, vp, _proj); px = _proj[0]; py = _proj[1]; k = _proj[2]; }
          if (isUhp && (px < -20 || px > W + 20 || py < 8 || py > G.y0 - 4)) continue;
          const baseS = G.SBase || G.S, baseR = G.RpxBase || Rpx;
          const k0 = !hyp ? 1 : isUhp ? 0.14 * baseS : 0.07 * baseR;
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
  };

  attachPatternGestures(
    canvas,
    D,
    {
      getRect,
      getWheelRect: () => (rectDirty ? getRect() : { left: rectLeft, top: rectTop }),
      invalidateRect: () => { rectDirty = true; },
      getRpx: () => Rpx,
      getCx: () => cx,
      getCy: () => cy,
      geom,
      sphereGeom,
      euclidGeom: () => D.euclidGeom(),
      scaleAt,
    },
    { onTap, onPan, onPanEnd, onReset, onMotion, onTurn, onZoom, isWheelZoomKey, isPainting, onPaintStart, onPaintMove, onPaintEnd },
  );
  D.setDomainGLPass = (pass) => {
    customDomainGL = !!pass;
    domainGLPass = pass || null;
    if (!domainGLPass) { lastDomainOpts = null; lastDomainInfo = null; }
  };
  D.canUseDomainGL = (opts) => {
    ensureDomainGLPass();
    return !!(domainGLPass && domainGLPass.canRender && domainGLPass.canRender(opts));
  };
  D.isDomainGLCrisp = (opts) => {
    ensureDomainGLPass();
    return !!(domainGLPass && domainGLPass.isCrisp && domainGLPass.isCrisp(opts));
  };
  D.warmDomainGL = (o) => {
    ensureDomainGLPass();
    if (!o || !domainGLPass || !domainGLPass.warm) return false;
    const hasAnyWeave = !!(o.weave && o.weave.length);
    const hasAnyCollar = !!(o.collar && o.collar.length);
    if (hasAnyWeave || (hasAnyCollar && !canUseChainGL(o.collar, true, true))) return false;
    ensureSize();
    const dark = !!o.dark, ground = dark ? '#172220' : '#f3faf8', ink = o.ink || (dark ? '#e8e8ee' : '#22222a'), edge = dark ? '#0c1211' : '#1d1d24';
    const domOpts = buildDomOpts(o, {
      W, H, dpr, cx, cy, Rpx, scaleE: D.scaleE, zoom: D.zoom, kind: o.kind, ground, edge, dark,
      ribbon: o.ribbon || 0.075,
      colors: o.colors,
      n: o.colors ? o.colors.length : (o.collar ? o.collar.length : 0),
      motion: null,
      mark: o.mark || null,
      ink,
      mirrorInk: o.mirrorInk || null,
      orders: o.orders || null,
      frames: (o.commas && o.commas.frames) || null,
      markUnit: o.markUnit || null,
      gap: o.gap || 0.5,
      levelGap: o.levelGap || 0,
      chart: o.chart || D.chart,
      uhpAngle: o.uhpAngle !== undefined ? o.uhpAngle : D.uhpAngle,
      lod: 0,
      drsTier: 0,
      sceneR: o.sceneR || 0,
    });
    return !!domainGLPass.warm(domOpts);
  };
  D.invalidateDomainGL = () => {
    if (domainGLPass && domainGLPass.invalidateCache) domainGLPass.invalidateCache();
  };
  D.domainGLStats = () => (domainGLPass && domainGLPass.cacheStats ? domainGLPass.cacheStats() : null);
  D.getChainGL = () => chainGL;
  D.renderDomainGL = (opts) => (domainGLPass && domainGLPass.render ? domainGLPass.render(opts) : { rendered: false, reason: 'unset' });
  D.redrawGL = () => {
    if (domainGLPass && lastDomainOpts && domainGLPass.render) {
      const res = domainGLPass.render({ ...lastDomainOpts, motion: null, lod: 0, drsTier: 0 });
      if (res && res.rendered) { lastDomainInfo = res; return; }
    }
    if (chainGL) chainGL.redraw();
  };
  D.chainGL = () => !!((chainGL && chainGL.isActive()) || (lastDomainInfo && lastDomainInfo.rendered));
  D.hasChainGL = () => !!(chainGL && chainGL.isReady());
  D.canReprojectGL = () => !!(lastUsedRimOnly && chainGL && chainGL.hasSharpAnchor && chainGL.hasSharpAnchor());
  D.invalidateSharpAnchor = () => {
    lastUsedRimOnly = false;
    if (chainGL && chainGL.invalidateSharpAnchor) chainGL.invalidateSharpAnchor();
  };
  D.reprojectGL = ({ chart = D.chart, uhpAngle = D.uhpAngle, dark = false, motion = null, zoom = D.zoom, reprojPsu = null } = {}) => {
    if (!lastUsedRimOnly || !chainGL || !chainGL.reproject || !reprojPsu) return false;
    ensureSize();
    if (Number.isFinite(zoom) && zoom > 0 && zoom !== D.zoom) {
      D.zoom = zoom;
      Rpx = RpxBase * D.zoom;
      D.scaleE = scaleEOf();
    }
    const ok = chainGL.reproject({ W, H, dpr, cx, cy, Rpx, chart, uhpAngle, zoom: D.zoom, motion, reprojPsu });
    if (!ok) return false;
    const rimKey = 'H|' + chart + '|' + W + '|' + H + '|' + dpr + '|' + dark + '|' + uhpAngle + '|0|' + D.zoom.toFixed(4);
    if (c2RimKey !== rimKey) {
      baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      baseCtx.clearRect(0, 0, W, H);
      baseCtx.beginPath();
      baseCtx.arc(cx, cy, Rpx, 0, TAU);
      baseCtx.lineWidth = 1.2; baseCtx.strokeStyle = dark ? '#5d6b68' : '#7d8a87'; baseCtx.stroke();
      c2RimKey = rimKey;
    }
    lastPatScale = 1.0;
    return true;
  };
  D.blurInfo = () => lastDomainInfo || (chainGL && chainGL.blurInfo ? chainGL.blurInfo() : { blurActive: false, blurTaps: 0, blurPasses: 0, drewCones: false, drsScale: 1.0, pxPerCss: 0 });
  D.lodInfo = () => ({ ...D.blurInfo(), patScale: lastPatScale });
  D.kickGlProbe = () => (chainGL && typeof chainGL.kickPixelProbe === 'function' ? chainGL.kickPixelProbe() : false);
  D.pollGlProbe = () => (chainGL && typeof chainGL.pollPixelProbe === 'function' ? chainGL.pollPixelProbe() : null);
  D.hasGlProbePending = () => !!(chainGL && typeof chainGL.hasPixelProbePending === 'function' && chainGL.hasPixelProbePending());
  D.isGlActive = () => !!(chainGL && typeof chainGL.isReady === 'function' && chainGL.isReady() && typeof chainGL.isActive === 'function' && chainGL.isActive());
  D.Rpx = () => { ensureSize(); return Rpx; };
  D.paintView = () => {
    ensureSize();
    const G = D.kind === 'H' ? geom() : null;
    const Gs = D.kind === 'S' ? sphereGeom() : null;
    const Ge = D.kind === 'E' && D.euclidChart !== 'plane' ? D.euclidGeom() : null;
    return {
      kind: D.kind,
      chart: D.kind === 'S' ? D.sphereChart : D.kind === 'E' ? D.euclidChart : D.chart,
      W,
      H,
      zoom: D.zoom,
      originScale: G ? G.originScale : Gs ? Gs.originScale : Ge ? Ge.originScale : D.scaleE,
      scaleE: D.scaleE,
      Rpx,
      cx,
      cy,
      geom: G,
      sphereGeom: Gs,
      euclidGeom: Ge,
      scaleAt: (p) => (G ? chartScaleAt(G, p) : Gs ? sphereScaleAt(Gs, p) : Ge ? euclidScaleAt(Ge, p) : D.scaleE),
      targetPx: Math.max(11, Math.min(20, 0.028 * Math.min(W, H))),
    };
  };
  D.apply = apply;
  return D;
}
