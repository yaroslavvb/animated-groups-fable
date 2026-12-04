// fluid-domain.js — exact Dirichlet fundamental domains, Float64 point folding, picture-to-domain frame
// transport, hyperbolic tangent-vector pushforward, and symmetric multi-copy splat packet generation
// for the Fluid print across all hyperbolic orbifolds and flat 2222. Pure ES module (zero DOM/WebGL).

import { I3, ORIGIN, mdot, unitPt, mul, apply, inv, det, toDisc, fromDisc, toOrigin, dist, tidy } from './hyp.js';
import { geometry, tilesWithin, areaOf, inCollar, keyOf, cusped } from './tree.js';
import { sigText } from './model.js';
import { AREA, modelOf, invMove } from './flat.js';
import { buildPlaneLattice } from '../../two-features-two-handles/src/motion-60hz.js';
import { scaleAt as chartScaleAt } from './chart.js';

export const MAX_FLUID_WALLS = 48;
export const MAX_SPLAT_COPIES = 12;

const REACHES = [5.4, 6.8, 8.2];
const Z_FAR = Math.cosh(13);
const NUDGE_X = 0.137;
const NUDGE_Y = 0.059;
const NUDGE_FLAT_Y = 0.15;
const MAX_SPEED = 14;

const mirrorsOf = (st) =>
  Array.from({ length: st.B || 0 }, (_, k) =>
    ((st.crowns || [])[k] ? st.crowns[k].corners.map((j) => st.corners[j]) : [])
  );

const wrap01 = (x) => {
  const r = x - Math.floor(x);
  return r >= 1 || r < 0 ? 0 : r;
};

function clampSpeed(vx, vy, maxSpd = MAX_SPEED) {
  const s = Math.hypot(vx, vy);
  if (!(s > maxSpd)) return [vx, vy];
  const k = maxSpd / s;
  return [vx * k, vy * k];
}

function safeFromDisc(x, y) {
  const r2 = x * x + y * y;
  if (r2 >= 1 - 1e-9) {
    const k = Math.sqrt((1 - 1e-9) / r2);
    return fromDisc(x * k, y * k);
  }
  return fromDisc(x, y);
}

/**
 * Maximum O(2,1) orthogonality error `||g^T J g - J||_inf` across all 6 symmetric entries.
 */
function o21Err(g) {
  const c00 = g[0] * g[0] + g[3] * g[3] - g[6] * g[6] - 1;
  const c11 = g[1] * g[1] + g[4] * g[4] - g[7] * g[7] - 1;
  const c22 = g[2] * g[2] + g[5] * g[5] - g[8] * g[8] + 1;
  const c01 = g[0] * g[1] + g[3] * g[4] - g[6] * g[7];
  const c02 = g[0] * g[2] + g[3] * g[5] - g[6] * g[8];
  const c12 = g[1] * g[2] + g[4] * g[5] - g[7] * g[8];
  return Math.max(
    Math.abs(c00),
    Math.abs(c11),
    Math.abs(c22),
    Math.abs(c01),
    Math.abs(c02),
    Math.abs(c12),
  );
}

/**
 * Minimum squared Euclidean distance from the origin to Klein segment `a..b`.
 */
function segMinR2(a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-24) return a[0] * a[0] + a[1] * a[1];
  const t = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / l2));
  const px = a[0] + t * dx;
  const py = a[1] + t * dy;
  return px * px + py * py;
}

/**
 * Deduplicating hash table of hyperboloid points with orientation parity (`flip`)
 * using exact hyperbolic distance `-mdot(u, v) <= cosh(tolHyp)`.
 */
class Seen {
  constructor(tolHyp = 1e-3) {
    this.map = new Map();
    this.coshTol = Math.cosh(tolHyp);
  }

  add(w, flip) {
    const q = w[2] * w[2] - w[0] * w[0] - w[1] * w[1];
    if (!(q > 1e-300) || !(w[2] > 0)) return false;
    const invNorm = 1 / Math.sqrt(q);
    const u0 = w[0] * invNorm;
    const u1 = w[1] * invNorm;
    const u2 = w[2] * invNorm;
    const k = 1 / (1 + u2);
    const x = u0 * k;
    const y = u1 * k;
    if (!Number.isFinite(x + y)) return false;
    const Q = 1024;
    const ix = Math.floor(x * Q);
    const iy = Math.floor(y * Q);
    const fl = flip ? 0.5 : 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const cell = this.map.get((ix + dx + 2048) * 8192 + (iy + dy + 2048) + fl);
        if (!cell) continue;
        for (let i = 0; i < cell.length; i += 3) {
          if (u2 * cell[i + 2] - u0 * cell[i] - u1 * cell[i + 1] <= this.coshTol) return false;
        }
      }
    }
    const key = (ix + 2048) * 8192 + (iy + 2048) + fl;
    const cell = this.map.get(key);
    if (cell) cell.push(u0, u1, u2);
    else this.map.set(key, [u0, u1, u2]);
    return true;
  }
}

const kleinToHyp = (q) => {
  const k = 1 / Math.sqrt(Math.max(1e-300, 1 - q[0] * q[0] - q[1] * q[1]));
  return [q[0] * k, q[1] * k, k];
};

function triAreaHyp(a, b, c) {
  const d =
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    a[1] * (b[0] * c[2] - b[2] * c[0]) +
    a[2] * (b[0] * c[1] - b[1] * c[0]);
  return 2 * Math.atan2(d, 1 - mdot(a, b) - mdot(b, c) - mdot(c, a));
}

function polyAreaHyp(verts) {
  if (verts.length < 3) return 0;
  let sum = 0;
  for (let i = 1; i + 1 < verts.length; i++) {
    sum += triAreaHyp(verts[0], verts[i], verts[i + 1]);
  }
  return Math.abs(sum);
}

/**
 * Clip an exact 128-gon circumscribing the Klein unit disc (`apothem = 1.0`) against `X*w0 + Y*w1 <= w2 - 1`.
 */
function clipKleinDomain(els) {
  const N = 128;
  const R = 1.0 / Math.cos(Math.PI / N);
  let P = new Array(N);
  let own = new Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i * 2 * Math.PI) / N;
    P[i] = [R * Math.cos(a), R * Math.sin(a)];
    own[i] = -1;
  }

  const order = els.map((_, i) => i).sort((a, b) => els[a].w[2] - els[b].w[2]);
  let r2 = R * R;

  for (let idx = 0; idx < order.length; idx++) {
    const k = order[idx];
    const w = els[k].w;
    const rho = r2 < 1 ? Math.atanh(Math.min(1 - 1e-15, Math.sqrt(r2))) : 18;
    if (w[2] > Math.cosh(2 * rho) * (1 + 1e-9)) break;

    const nx = w[0];
    const ny = w[1];
    const rhs = w[2] - 1;
    const n = P.length;
    const s = new Float64Array(n);
    const eps = 1e-11 * (1 + w[2]);
    let cut = false;
    for (let i = 0; i < n; i++) {
      const sv = P[i][0] * nx + P[i][1] * ny - rhs;
      s[i] = sv;
      if (sv > eps) cut = true;
    }
    if (!cut) continue;

    const Q = [];
    const qo = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ina = s[i] <= eps;
      const inb = s[j] <= eps;
      if (ina) {
        Q.push(P[i]);
        qo.push(own[i]);
      }
      if (ina !== inb) {
        const t = s[i] / (s[i] - s[j]);
        Q.push([P[i][0] + t * (P[j][0] - P[i][0]), P[i][1] + t * (P[j][1] - P[i][1])]);
        qo.push(ina ? k : own[i]);
      }
    }
    if (Q.length < 3) return null;
    P = Q;
    own = qo;
    r2 = 0;
    for (let i = 0; i < P.length; i++) {
      const q2 = P[i][0] * P[i][0] + P[i][1] * P[i][1];
      if (q2 > r2) r2 = q2;
    }
  }

  // Drop zero-length degenerate edges and phantom wall slivers lying strictly on/outside the unit circle.
  const keepP = [];
  const keepO = [];
  const inside = (q) => q[0] * q[0] + q[1] * q[1] < 1 - 1e-10;
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length;
    if (Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]) < 1e-6) continue;
    if (own[i] >= 0) {
      if (segMinR2(P[i], P[j]) >= 1 - 1e-7) continue;
      if (inside(P[i]) && inside(P[j]) && dist(kleinToHyp(P[i]), kleinToHyp(P[j])) <= 1e-7) continue;
    }
    keepP.push(P[i]);
    keepO.push(own[i]);
  }
  return keepP.length >= 3 ? { P: keepP, own: keepO } : { P, own };
}

/**
 * Intrinsic shape key independent of `st.view` and `st.root`.
 */
export function domainShapeKey(model) {
  const st = model.st;
  if (model.kind === 'B') return 'B|' + (st.key || '');
  if (model.kind === 'S') return 'S|' + (st.key || '');
  if (model.kind === 'E') {
    if (model.euclid) return 'E|' + st.key + '|' + Number(st.len || 0).toFixed(6) + '|' + Number(st.tw || 0).toFixed(6);
    return 'E|' + st.len.toFixed(6) + '|' + st.tw.toFixed(6) + '|' + st.pair.join(',');
  }
  if (st.elementary) return `H|${sigText(model)}|elem|${Number(st.cuts[1].len).toFixed(6)}`;
  const pantsKey = st.pants.map((pp) => pp.map(keyOf).join(',')).join(';');
  const cutsKey = Object.keys(st.cuts)
    .sort((a, b) => Number(a) - Number(b) || String(a).localeCompare(String(b)))
    .map((id) => {
      const c = st.cuts[id];
      return `${id}:${Number(c.len).toFixed(6)}:${Number(c.tw).toFixed(6)}:${c.vis ? 1 : 0}`;
    })
    .join('|');
  return `H|${sigText(model)}|${pantsKey}|${cutsKey}`;
}

/**
 * Build the exact fundamental domain for a flat (2222) or supported hyperbolic model; returns null when unsupported.
 */
export function buildFluidDomain(model) {
  if (!model || model.kind === 'B' || model.kind === 'S' || (model.kind === 'E' && model.euclid)) return null;
  const key = domainShapeKey(model);
  if (model.kind === 'E') {
    const fm = modelOf(model.st);
    const lat = buildPlaneLattice(fm.v1, fm.v2);
    const [a, b, c, d] = lat.inv;
    const Ginv = [a * a + b * b, a * c + b * d, c * c + d * d];
    return {
      kind: 'E',
      key,
      e1: lat.e1,
      e2: lat.e2,
      inv: lat.inv,
      Ginv,
      area: AREA,
      splatRadius: 0.14,
    };
  }

  const st = model.st;
  if (st.elementary || st.halfFunnels > 0 || !st.pants || !st.pants.length) return null;
  const geo = model.geo || geometry(st);

  // Pick domPants: first non-flat, non-collar pants; fallback first non-collar; fallback 0.
  let domPants = -1;
  for (let y = 0; y < geo.hex.length; y++) {
    if (!geo.hex[y].flat && !inCollar(st.pants[y])) {
      domPants = y;
      break;
    }
  }
  if (domPants < 0) {
    for (let y = 0; y < geo.hex.length; y++) {
      if (!inCollar(st.pants[y])) {
        domPants = y;
        break;
      }
    }
  }
  if (domPants < 0) domPants = 0;

  // Anchor p0 inside hex[domPants], strictly off all symmetry axes and fixed points.
  const H = geo.hex[domPants];
  const c = H.centre;
  const v0 = H.verts[0];
  let p0;
  if (!H.flat) {
    const v1 = H.verts[Math.floor(H.verts.length / 2)];
    p0 = unitPt([
      c[0] + NUDGE_X * (v0[0] - c[0]) + NUDGE_Y * (v1[0] - c[0]),
      c[1] + NUDGE_X * (v0[1] - c[1]) + NUDGE_Y * (v1[1] - c[1]),
      c[2] + NUDGE_X * (v0[2] - c[2]) + NUDGE_Y * (v1[2] - c[2]),
    ]);
  } else {
    p0 = unitPt([
      c[0] + NUDGE_X * (v0[0] - c[0]),
      c[1] + NUDGE_FLAT_Y,
      c[2] + NUDGE_X * (v0[2] - c[2]),
    ]);
  }

  const C0 = toOrigin(p0);
  const C0inv = inv(C0);
  // Stand local geometry directly on domPants with p0 at ORIGIN so domain is bit-independent of st.view/st.root.
  const geoC = geometry({ ...st, root: domPants, view: C0 });
  const M0ci = inv(geoC.M[domPants]);

  const els = [];
  const seen = new Seen(2e-3);
  seen.add([0, 0, 1], false);

  const take = (g, flip, hops = 0, errBound = 0) => {
    const w = [g[2], g[5], g[8]];
    if (!(w[2] > 1 + 1e-6) || !(w[2] <= Z_FAR) || !Number.isFinite(w[0] + w[1] + w[2])) return false;
    const oe = o21Err(g);
    if (!(oe <= (hops === 0 ? 1e-4 * w[2] : 1e-7 * w[2]))) return false;
    const totalErr = Math.max(errBound, oe);
    if (hops > 0 && totalErr > 1e-6) return false;
    const gm = tidy(g);
    const wm = [gm[2], gm[5], gm[8]];
    const flm = det(gm) < 0;
    if (!seen.add(wm, flm)) return false;
    els.push({ g: gm, w: wm, flip: flm, hops, err: totalErr });
    return true;
  };

  let surfArea = areaOf(st.orders, st.H || 0, mirrorsOf(st), st.X || 0, st.halfFunnels || 0);
  const isCompact = !cusped(st) && !(st.F > 0) && !(st.halfFunnels > 0);

  let finalPoly = null;
  let prevSig = null;

  for (const reach of REACHES) {
    const z = Math.cosh(reach);
    for (const t of tilesWithin(geoC, z)) {
      if (t.y !== domPants || t.par !== 0) continue;
      const g = mul(t.M, M0ci);
      const flip = det(g) < 0;
      if (flip && !(st.B || st.X || st.mirrorDouble)) continue;
      take(g, flip, 0, Math.max(1e-13 * g[8], o21Err(g)));
    }

    let closedExact = false;
    if (els.length) {
      const baseNear = els.filter((e) => e.hops === 0).sort((a, b) => a.w[2] - b.w[2]).slice(0, 48);
      for (let round = 0; round < 3; round++) {
        const poly = clipKleinDomain(els);
        if (!poly) break;
        finalPoly = poly;
        if (isCompact) {
          let rim = 0;
          for (let i = 0; i < poly.own.length; i++) if (poly.own[i] < 0) rim++;
          if (rim === 0 && poly.P.every((p) => p[0] * p[0] + p[1] * p[1] < 1 - 1e-12)) {
            const area = polyAreaHyp(poly.P.map(kleinToHyp));
            if (Math.abs(area - surfArea) < 1e-3 * (1 + surfArea)) {
              closedExact = true;
              break;
            }
          }
        }
        const ownerIdx = [...new Set(poly.own.filter((q) => q >= 0))];
        const owners = ownerIdx.map((q) => els[q]);
        const before = els.length;

        for (const a of owners) {
          take(inv(a.g), a.flip, a.hops, a.err * 2);
        }

        for (const a of owners) {
          if (a.hops > 1) continue;
          for (const b of baseNear) {
            const prod8 = a.g[8] * b.g[8];
            const baseErr = a.err + b.err + 1e-13 * prod8;
            for (const g of [mul(a.g, b.g), mul(b.g, a.g)]) {
              if (!(g[8] > 1 + 1e-5) || g[8] > Z_FAR) continue;
              const errG = (prod8 / Math.max(1, g[8])) * baseErr;
              if (errG > 1e-6) continue;
              take(g, a.flip !== b.flip, a.hops + 1, errG);
            }
          }
        }
        if (els.length === before || els.length > 20000) break;
      }
    }

    if (!closedExact) finalPoly = clipKleinDomain(els);
    if (!finalPoly) continue;
    if (closedExact) break;

    let rimEdges = 0;
    const ownerSet = new Set();
    for (let i = 0; i < finalPoly.own.length; i++) {
      const o = finalPoly.own[i];
      if (o < 0) rimEdges++;
      else ownerSet.add(o);
    }
    const ownerSig = [...ownerSet].sort((a, b) => a - b).join(',');

    if (isCompact) {
      if (rimEdges === 0) {
        const insideAll = finalPoly.P.every((p) => p[0] * p[0] + p[1] * p[1] < 1 - 1e-12);
        if (insideAll) {
          const polyArea = polyAreaHyp(finalPoly.P.map(kleinToHyp));
          if (Math.abs(polyArea - surfArea) < 1e-3 * (1 + surfArea)) break;
        }
        if (prevSig !== null && ownerSig === prevSig) break;
      }
    } else if (reach >= 6.8 && prevSig !== null && ownerSig === prevSig && ((st.F || 0) > 0 || rimEdges === 0)) {
      break;
    }

    prevSig = ownerSig;
  }

  // Extract owner walls and ensure every selected wall's inverse is included if distinct.
  const wallSeen = new Seen(2e-3);
  wallSeen.add([0, 0, 1], false);
  const selected = [];
  const addWall = (g) => {
    const gm = tidy(g);
    const w = [gm[2], gm[5], gm[8]];
    const flip = det(gm) < 0;
    if (!(w[2] > 1 + 1e-6)) return;
    if (wallSeen.add(w, flip)) {
      selected.push({ w, g: gm, gInv: tidy(inv(gm)), flip });
    }
  };

  if (finalPoly) {
    const used = new Set();
    for (let i = 0; i < finalPoly.own.length; i++) {
      const q = finalPoly.own[i];
      if (q >= 0 && !used.has(q)) {
        used.add(q);
        const e = els[q];
        addWall(e.g);
        addWall(inv(e.g));
      }
    }
  }

  selected.sort((a, b) => a.w[2] - b.w[2]);
  const walls = selected.slice(0, MAX_FLUID_WALLS);
  if (!walls.length) return null;

  let rimEdges = 0;
  let rMaxKlein = 0;
  let rMaxP = 0;
  if (finalPoly) {
    for (let i = 0; i < finalPoly.own.length; i++) {
      if (finalPoly.own[i] < 0) rimEdges++;
    }
    for (let i = 0; i < finalPoly.P.length; i++) {
      const p = finalPoly.P[i];
      const rK = Math.hypot(p[0], p[1]);
      if (rK > rMaxKlein) rMaxKlein = rK;
      if (rK < 0.9999) {
        const rP = rK / (1 + Math.sqrt(Math.max(0, 1 - rK * rK)));
        if (rP > rMaxP) rMaxP = rP;
      }
    }
  }

  const hasIdeal = rimEdges > 0 || rMaxKlein > 0.9985;
  const rBox = hasIdeal ? 0.97 : Math.min(0.96, Math.max(rMaxP * 1.14, rMaxP + 0.06));
  if ((st.F || 0) > 0 || !(surfArea > 0.2)) surfArea = Math.max(2.5, surfArea);
  const splatRadius = Math.max(0.075, Math.min(0.22, 0.115 * Math.sqrt(surfArea / Math.PI)));

  let domCenter = [0, 0];
  let domHalf = [rBox, rBox];
  if (finalPoly && finalPoly.P && finalPoly.P.length) {
    const kleinToPoincare = (p) => {
      const r2 = p[0] * p[0] + p[1] * p[1];
      const d = 1 + Math.sqrt(Math.max(0, 1 - r2));
      return [p[0] / d, p[1] / d];
    };
    let minX = 0, maxX = 0, minY = 0, maxY = 0;
    const includePt = (pt) => {
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    };
    const P = finalPoly.P;
    const own = finalPoly.own;
    const nPoly = P.length;
    for (let i = 0; i < nPoly; i++) {
      const a = P[i];
      const b = P[(i + 1) % nPoly];
      includePt(kleinToPoincare(a));
      if (own[i] < 0) {
        const ang0 = Math.atan2(a[1], a[0]);
        let dAng = Math.atan2(b[1], b[0]) - ang0;
        if (dAng <= -Math.PI) dAng += 2 * Math.PI;
        else if (dAng > Math.PI) dAng -= 2 * Math.PI;
        for (let k = 1; k <= 4; k++) {
          const ang = ang0 + (k / 5) * dAng;
          includePt([Math.cos(ang), Math.sin(ang)]);
        }
      } else {
        includePt(kleinToPoincare([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])]));
      }
    }
    const padX = Math.max(0.04, 0.07 * (maxX - minX));
    const padY = Math.max(0.04, 0.07 * (maxY - minY));
    const x0 = Math.max(-0.98, minX - padX);
    const x1 = Math.min(0.98, maxX + padX);
    const y0 = Math.max(-0.98, minY - padY);
    const y1 = Math.min(0.98, maxY + padY);
    let cx = 0.5 * (x0 + x1);
    let cy = 0.5 * (y0 + y1);
    let hx = Math.max(0.08, 0.5 * (x1 - x0));
    let hy = Math.max(0.08, 0.5 * (y1 - y0));
    const MAX_BOX_ASPECT = 2.5;
    if (hy > MAX_BOX_ASPECT * hx) {
      hx = Math.min(0.98, hy / MAX_BOX_ASPECT);
      cx = Math.max(-0.98 + hx, Math.min(0.98 - hx, cx));
    }
    if (hx > MAX_BOX_ASPECT * hy) {
      hy = Math.min(0.98, hx / MAX_BOX_ASPECT);
      cy = Math.max(-0.98 + hy, Math.min(0.98 - hy, cy));
    }
    domCenter = [cx, cy];
    domHalf = [hx, hy];
  }

  return {
    kind: 'H',
    key,
    domPants,
    p0,
    C0,
    C0inv,
    walls,
    rMaxP,
    rBox,
    domCenter,
    domHalf,
    hasIdeal,
    splatRadius,
  };
}

/**
 * Float64 greedy Dirichlet descent folding `q` into `domain`.
 */
export function foldPoint(domain, q, maxSteps = 48) {
  let curQ = [q[0], q[1], Math.hypot(1, q[0], q[1])];
  let M = I3.slice();
  let flip = false;
  let steps = 0;
  const walls = domain.walls || [];

  for (let s = 0; s < maxSteps; s++) {
    let bestWall = null;
    let bestZn = curQ[2];
    const q0 = curQ[0], q1 = curQ[1], q2 = curQ[2];
    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i];
      const w = wall.w;
      const zn = q2 * w[2] - q0 * w[0] - q1 * w[1];
      if (zn < bestZn) {
        bestZn = zn;
        bestWall = wall;
      }
    }
    if (!bestWall || !(bestZn < q2 - 1e-9 * q2)) break;
    curQ = apply(bestWall.gInv, curQ);
    curQ[2] = Math.hypot(1, curQ[0], curQ[1]);
    M = mul(bestWall.gInv, M);
    flip = flip !== bestWall.flip;
    steps++;
  }

  return { q: curQ, M, flip, steps };
}

/**
 * Picture-to-domain transport matrix (bounded near the domain origin even after large panning).
 */
export function picToDomMatrix(model, domain) {
  if (domain.kind === 'E') {
    return { kind: 'E', Vi: invMove(model.st.view) };
  }
  const geo = model.geo || geometry(model.st);
  let T = mul(domain.C0, inv(geo.M[domain.domPants]));
  const walls = domain.walls || [];
  for (let s = 0; s < 64; s++) {
    const o0 = T[2], o1 = T[5], o2 = T[8];
    let bestWall = null;
    let bestZn = o2;
    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i];
      const w = wall.w;
      const zn = o2 * w[2] - o0 * w[0] - o1 * w[1];
      if (zn < bestZn) {
        bestZn = zn;
        bestWall = wall;
      }
    }
    if (!bestWall || !(bestZn < o2 - 1e-9 * o2)) break;
    T = tidy(mul(bestWall.gInv, T));
  }
  T = tidy(T);
  return { kind: 'H', M: T, flip: det(T) < 0 };
}

/**
 * Exact orthonormal Poincaré tangent basis in R^{2,1} at disc point `z = [x, y]`.
 */
export function tangentBasis(z) {
  const x = z[0];
  const y = z[1];
  const r2 = x * x + y * y;
  const s = 1 / Math.max(1e-9, 1 - r2);
  const xx = x * x;
  const yy = y * y;
  const xy2 = 2 * x * y;
  return {
    e1: [s * (1 + xx - yy), s * xy2, s * (2 * x)],
    e2: [s * xy2, s * (1 - xx + yy), s * (2 * y)],
  };
}

/**
 * Exact hyperbolic tangent-vector pushforward under O(2,1) motion `M`.
 */
export function pushforwardVel(M, zFrom, vFrom) {
  const bFrom = tangentBasis(zFrom);
  const v3 = [
    vFrom[0] * bFrom.e1[0] + vFrom[1] * bFrom.e2[0],
    vFrom[0] * bFrom.e1[1] + vFrom[1] * bFrom.e2[1],
    vFrom[0] * bFrom.e1[2] + vFrom[1] * bFrom.e2[2],
  ];
  const vp = apply(M, v3);
  const qTo = apply(M, safeFromDisc(zFrom[0], zFrom[1]));
  qTo[2] = Math.hypot(1, qTo[0], qTo[1]);
  const zTo = toDisc(qTo);
  const bTo = tangentBasis(zTo);
  const vTo = [mdot(vp, bTo.e1), mdot(vp, bTo.e2)];
  return { qTo, zTo, vTo };
}

/**
 * Symmetric nearby copies of a folded splat inside the expanded simulation box.
 */
export function nearbySplatCopies(domain, qIn, vIn, rHyp, maxCopies = MAX_SPLAT_COPIES) {
  const qBase = [qIn[0], qIn[1], Math.hypot(1, qIn[0], qIn[1])];
  const zIn = toDisc(qBase);
  const walls = domain.walls || [];

  const dc = domain.domCenter || [0, 0];
  const dh = domain.domHalf || [domain.rBox, domain.rBox];
  const inExpandedBox = (zK) => {
    const r2 = zK[0] * zK[0] + zK[1] * zK[1];
    if (r2 >= 0.996) return false;
    const margin = 2.2 * rHyp * Math.max(0.05, 0.5 * (1 - r2));
    return Math.abs(zK[0] - dc[0]) <= dh[0] + margin && Math.abs(zK[1] - dc[1]) <= dh[1] + margin;
  };

  const kept = [{ g: I3, q: qBase, v: [vIn[0], vIn[1]] }];
  const seen = new Seen();
  seen.add([0, 0, 1], false);

  // Precompute wall images of qBase so depth checks cost 3 multiplies before matrix products.
  const wq = walls.map((wall) => apply(wall.g, qBase));
  const qExpandLim = Math.max(400, 8 * qBase[2]);
  const gExpandLim = Math.cosh(11);

  const queue = [{ g: I3, flip: false, depth: 0, q2: qBase[2] }];
  for (let head = 0; head < queue.length && queue.length < 1024; head++) {
    const node = queue[head];
    if (node.depth >= 4) continue;
    const g = node.g;
    const g6 = g[6], g7 = g[7], g8 = g[8];

    for (let i = 0; i < walls.length; i++) {
      const wall = walls[i];
      const wqi = wq[i];
      const qN2 = g6 * wqi[0] + g7 * wqi[1] + g8 * wqi[2];
      if (qN2 > qExpandLim) continue;

      const gn = mul(g, wall.g);
      if (gn[8] > gExpandLim) continue;
      const flipN = node.flip !== wall.flip;
      if (!seen.add([gn[2], gn[5], gn[8]], flipN)) continue;

      const qK = apply(gn, qBase);
      qK[2] = Math.hypot(1, qK[0], qK[1]);
      const zK = toDisc(qK);

      if (inExpandedBox(zK)) {
        const pf = pushforwardVel(gn, zIn, vIn);
        kept.push({ g: gn, q: pf.qTo, v: pf.vTo });
      }

      if (node.depth + 1 < 4) {
        queue.push({ g: gn, flip: flipN, depth: node.depth + 1, q2: qK[2] });
      }
    }
  }

  // Sort by hyperboloid height ascending (identity first, nearest domain-center copies preserved).
  kept.sort((a, b) => a.q[2] - b.q[2]);
  return kept.slice(0, maxCopies).map(({ q, v }) => ({ q, v }));
}

function interpHyp(p0, p1, d, t) {
  if (t <= 0) return p0;
  if (t >= 1) return p1;
  if (d < 1e-6) return unitPt([(1 - t) * p0[0] + t * p1[0], (1 - t) * p0[1] + t * p1[1], (1 - t) * p0[2] + t * p1[2]]);
  const sh = Math.sinh(d);
  const a = Math.sinh((1 - t) * d) / sh;
  const b = Math.sinh(t * d) / sh;
  return unitPt([a * p0[0] + b * p1[0], a * p0[1] + b * p1[1], a * p0[2] + b * p1[2]]);
}

/**
 * Target CSS-pixel brush radius for a canvas of size W x H.
 */
export function brushTargetPx(W, H) {
  return Math.max(11, Math.min(20, 0.028 * Math.min(W || 400, H || 400)));
}

/**
 * Intrinsic splat radius at hyperboloid/plane point `p` matching `opts.targetPx` on screen,
 * falling back to `domain.splatRadius * radiusScale` when `opts.targetPx` is absent.
 */
export function viewSplatRadius(domain, p, opts = null) {
  const radiusScale = opts && opts.radiusScale > 0 ? opts.radiusScale : 1;
  if (!domain || !opts || !(opts.targetPx > 0)) {
    return (domain ? domain.splatRadius : 0.14) * radiusScale;
  }
  let k;
  if (typeof opts.scaleAt === 'function') {
    k = opts.scaleAt(p);
  } else if (domain.kind === 'H' && opts.geom) {
    k = chartScaleAt(opts.geom, p);
  } else {
    k = opts.scaleE;
  }
  if (!(k > 1e-6)) return domain.splatRadius * radiusScale;
  const want = (opts.targetPx * radiusScale) / k;
  const rMax = Math.min(0.32, Math.max(domain.splatRadius * 1.8, 0.16)) * Math.max(1, radiusScale);
  const rMin = 0.006;
  return Math.max(rMin, Math.min(rMax, want));
}

/**
 * Generate symmetric splat packets along a pointer stroke (or tap splash) in picture coordinates.
 */
export function strokeSplats(model, domain, fromPt, toPt, colorRgb, opts = {}) {
  if (!fromPt || !toPt || !domain) return [];
  const o = opts || {};
  const forceScale = o.forceScale ?? 1;
  const maxSteps = o.maxSteps ?? (o.targetPx > 0 ? 8 : 6);

  if (domain.kind === 'E') {
    const rE = viewSplatRadius(domain, toPt.p || [toPt.z[0], toPt.z[1], 1], o);
    const Vi = invMove(model.st.view);
    const pFrom = fromPt.p || [fromPt.z[0], fromPt.z[1], 1];
    const pTo = toPt.p || [toPt.z[0], toPt.z[1], 1];
    const w0 = apply(Vi, pFrom);
    const w1 = apply(Vi, pTo);
    const d = Math.hypot(w1[0] - w0[0], w1[1] - w0[1]);
    const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rE))));
    const [a, b, c, dd] = domain.inv;
    const out = [];

    for (let k = 1; k <= nSteps; k++) {
      const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps;
      const t1 = k / nSteps;
      const ax = w0[0] + t0 * (w1[0] - w0[0]);
      const ay = w0[1] + t0 * (w1[1] - w0[1]);
      const bx = w0[0] + t1 * (w1[0] - w0[0]);
      const by = w0[1] + t1 * (w1[1] - w0[1]);
      const uv = [wrap01(a * bx + b * by), wrap01(c * bx + dd * by)];
      const [vx, vy] = clampSpeed((bx - ax) * 14 * forceScale, (by - ay) * 14 * forceScale);
      out.push({ kind: 'E', uv, v: [vx, vy], color: colorRgb, radius: rE });
    }
    return out;
  }

  const p0 = fromPt.p || safeFromDisc(fromPt.z[0], fromPt.z[1]);
  const p1 = toPt.p || safeFromDisc(toPt.z[0], toPt.z[1]);
  const r0 = viewSplatRadius(domain, p0, o);
  const r1 = viewSplatRadius(domain, p1, o);
  const rMinStep = Math.min(r0, r1);
  const d = dist(p0, p1);
  const nSteps = Math.max(1, Math.min(maxSteps, Math.ceil(d / Math.max(1e-4, 0.45 * rMinStep))));
  const { M: picM } = picToDomMatrix(model, domain);
  const out = [];

  for (let k = 1; k <= nSteps; k++) {
    const t0 = nSteps === 1 ? 0 : (k - 1) / nSteps;
    const t1 = k / nSteps;
    const pA = interpHyp(p0, p1, d, t0);
    const pB = interpHyp(p0, p1, d, t1);
    const rStep = viewSplatRadius(domain, pB, o);
    const qRawA = apply(picM, pA);
    const qRawB = apply(picM, pB);
    const folded = foldPoint(domain, qRawB);
    const qA = apply(folded.M, qRawA);
    qA[2] = Math.hypot(1, qA[0], qA[1]);
    const qB = folded.q;
    const zA = toDisc(qA);
    const zB = toDisc(qB);
    const conf = 2 / Math.max(0.04, 1 - (zB[0] * zB[0] + zB[1] * zB[1]));
    const [vx, vy] = clampSpeed((zB[0] - zA[0]) * conf * 14 * forceScale, (zB[1] - zA[1]) * conf * 14 * forceScale);
    const copies = nearbySplatCopies(domain, qB, [vx, vy], rStep);
    out.push({ kind: 'H', copies, color: colorRgb, radius: rStep });
  }
  return out;
}

const STARTER_COLORS = [
  [0.06, 0.84, 0.94],
  [0.98, 0.42, 0.14],
  [0.14, 0.90, 0.54],
  [0.86, 0.28, 0.96],
  [0.98, 0.78, 0.12],
  [0.24, 0.56, 0.98],
];

/**
 * Generate vivid symmetric starter splats inside the domain so Fluid immediately flows and swirls.
 */
export function starterSplats(domain, count = 4, opts = {}) {
  const n = Math.max(1, count | 0);
  const defaultR = domain.kind === 'H' && domain.rMaxP > 0.05 && domain.rMaxP < 0.45
    ? Math.max(0.036, Math.min(domain.splatRadius, 0.165 * domain.rMaxP))
    : domain.splatRadius;
  const splatR = Number.isFinite(opts?.radius) && opts.radius > 0 ? opts.radius : defaultR;
  const out = [];

  if (domain.kind === 'E') {
    const [a, b, c, d] = domain.inv;
    const detInv = a * d - b * c;
    // Direct Jacobian columns e1, e2 map lattice offsets back to world tangent velocities.
    for (let k = 0; k < n; k++) {
      const ang = (k * 2 * Math.PI) / n + 0.41;
      const u = wrap01(0.5 + 0.24 * Math.cos(ang));
      const v = wrap01(0.5 + 0.24 * Math.sin(ang));
      const tx = -Math.sin(ang);
      const ty = Math.cos(ang);
      // Scale lattice tangential vector to world velocity (~5.5 world units/s).
      const wx = domain.e1[0] * tx + domain.e2[0] * ty;
      const wy = domain.e1[1] * tx + domain.e2[1] * ty;
      const wLen = Math.hypot(wx, wy) || (Math.abs(detInv) > 0 ? 1 : 1);
      const spd = 5.5;
      out.push({
        kind: 'E',
        uv: [u, v],
        v: [(wx / wLen) * spd, (wy / wLen) * spd],
        color: STARTER_COLORS[k % STARTER_COLORS.length],
        radius: splatR,
      });
    }
    return out;
  }

  const baseR = domain.rMaxP > 0.08 ? Math.min(0.52, 0.46 * domain.rMaxP) : 0.42;
  for (let k = 0; k < n; k++) {
    const ang = (k * 2 * Math.PI) / n + 0.37;
    const rk = baseR * (0.85 + 0.24 * (k % 2));
    const qRaw = safeFromDisc(rk * Math.cos(ang), rk * Math.sin(ang));
    const folded = foldPoint(domain, qRaw);
    const zIn = toDisc(folded.q);
    const r = Math.hypot(zIn[0], zIn[1]);
    const ux = r > 1e-4 ? -zIn[1] / r : -Math.sin(ang);
    const uy = r > 1e-4 ? zIn[0] / r : Math.cos(ang);
    const rx = r > 1e-4 ? -zIn[0] / r : -Math.cos(ang);
    const ry = r > 1e-4 ? -zIn[1] / r : -Math.sin(ang);
    const domScale = domain.rMaxP > 0.05 ? Math.min(1.0, Math.max(0.42, domain.rMaxP / 0.55)) : 0.85;
    const spd = 5.4 * domScale;
    const vIn = [spd * (0.94 * ux + 0.34 * rx), spd * (0.94 * uy + 0.34 * ry)];
    const copies = nearbySplatCopies(domain, folded.q, vIn, splatR);
    out.push({
      kind: 'H',
      copies,
      color: STARTER_COLORS[k % STARTER_COLORS.length],
      radius: splatR,
    });
  }
  return out;
}
