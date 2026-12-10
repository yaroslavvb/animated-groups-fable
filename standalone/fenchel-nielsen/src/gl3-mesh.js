// gl3-mesh.js — Procedural 3D mesh builders (icosphere, spikes, crosscaps, mirror plates,
// tubes/strips/rosettes, and WebGL-free buildExtendedMesh) extracted from gl3.js.

import { roundPoint } from './round-plate.js';

/**
 * The Möbius band of the page's figure (emitTube): how far back it is tipped about the world's x, and, with a flare,
 * how much wider it is at its edge (w (1 + MOBIUS_FLARE s^2)). Unfold's sheet starts on this band, point for point
 * (unfold-lead.js), so it reads the two from here.
 */
export const MOBIUS_TILT = 62 * (Math.PI / 180), MOBIUS_FLARE = 0.36;

export function icosphere(level) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; });
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let l = 0; l < level; l++) {
    const mid = new Map(), next = [];
    const m = (a, b) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; if (mid.has(k)) return mid.get(k); const p = [verts[a][0] + verts[b][0], verts[a][1] + verts[b][1], verts[a][2] + verts[b][2]], n = Math.hypot(...p); verts.push([p[0] / n, p[1] / n, p[2] / n]); mid.set(k, verts.length - 1); return verts.length - 1; };
    for (const [a, b, c] of faces) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    faces = next;
  }
  return { pos: new Float32Array(verts.flat()), idx: new Uint32Array(faces.flat()) };
}

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const safeNorm = (a, fb = [0, 1, 0]) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-8 && Number.isFinite(l) ? [a[0] / l, a[1] / l, a[2] / l] : fb; };
export const perp3 = (a) => safeNorm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), [1, 0, 0]);
export const mirrorCol = (th) => (th && th.mirror ? th.mirror : [0.85, 0.23, 0.20]);
const fadeCol = (th) => (th && th.ink && th.ink[0] + th.ink[1] + th.ink[2] > 1.5 ? [0.16, 0.19, 0.23] : [0.91, 0.93, 0.94]);
const smooth01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const crossProfile = (th) => 1 - 2 * Math.pow(Math.abs(Math.sin(th)), 3.2);
const OVER_EXT = 0.006;

function triGrid(G, base, rows, cols, closedU = false, closedV = false, flip = false) {
  const maxI = closedU ? rows : rows - 1;
  const maxJ = closedV ? cols : cols - 1;
  for (let i = 0; i < maxI; i++) {
    const i1 = closedU ? (i + 1) % rows : i + 1;
    for (let j = 0; j < maxJ; j++) {
      const j1 = closedV ? (j + 1) % cols : j + 1;
      const p00 = base + i * cols + j, p01 = base + i * cols + j1;
      const p10 = base + i1 * cols + j, p11 = base + i1 * cols + j1;
      if (flip) { G.tri(p00, p01, p10); G.tri(p01, p11, p10); }
      else { G.tri(p00, p10, p01); G.tri(p01, p10, p11); }
    }
  }
}

function emitOpenGrid(G, rows, cols, atFn, col4, tFn, kind) {
  G.room(rows * cols, (rows - 1) * (cols - 1) * 6);
  const b0 = G.pn();
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const pk0 = atFn(Math.max(0, i - 1), j), pk1 = atFn(Math.min(rows - 1, i + 1), j);
    const ps0 = atFn(i, Math.max(0, j - 1)), ps1 = atFn(i, Math.min(cols - 1, j + 1));
    G.put(atFn(i, j), safeNorm(cross(sub(pk1, pk0), sub(ps1, ps0)), [0, 1, 0]), col4, tFn(i, j), kind);
  }
  triGrid(G, b0, rows, cols);
}

const SECTOR_TABLES = new Map();
export function sectorTable(n) {
  let t = SECTOR_TABLES.get(n);
  if (!t) {
    const cs = new Float64Array(n), sn = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      const ph = (2 * Math.PI * j) / n;
      cs[j] = Math.cos(ph);
      sn[j] = Math.sin(ph);
    }
    t = { cs, sn };
    SECTOR_TABLES.set(n, t);
  }
  return t;
}
for (const n of [8, 16, 20, 24, 28, 32, 40, 48]) sectorTable(n);

/** Extrude a sleek circular-section 3D tube of radius `r` along polyline `rawPts` (`closed`: loop). */
const MOUTH_LIFT = 0.055;
function extrudeCurve(G, rawPts, closed, r, col, sides = 8) {
  // (r: one thickness, or one for every point of rawPts: a mirror thins along a horn)
  const pts = [], rs = Array.isArray(r) ? [] : null;
  for (let qi = 0; qi < rawPts.length; qi++) {
    const q = rawPts[qi];
    if (!pts.length || Math.hypot(q[0] - pts[pts.length - 1][0], q[1] - pts[pts.length - 1][1], q[2] - pts[pts.length - 1][2]) > 1e-6) { pts.push(q); if (rs) rs.push(r[qi]); }
  }
  if (closed && pts.length > 2) {
    const first = pts[0], last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) < 1e-6) pts.pop();
  }
  const n = pts.length;
  if (n < 2) return;
  const T = [];
  for (let i = 0; i < n; i++) {
    const a = closed ? pts[(i + n - 1) % n] : pts[Math.max(0, i - 1)];
    const b = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
    T.push(safeNorm(sub(b, a), [1, 0, 0]));
  }
  let nv = perp3(T[0]);
  const rings = n + (closed ? 1 : 0);
  G.room(rings * sides, (rings - 1) * sides * 6);
  const base = G.pn();
  const { cs: csTab, sn: snTab } = sectorTable(sides);
  const c4 = [col[0], col[1], col[2], 1];
  for (let i = 0; i < rings; i++) {
    const k = i % n, tg = T[k];
    if (i > 0) {
      const d = dot(nv, tg);
      nv = safeNorm(sub(nv, scale(tg, d)), perp3(tg));
    }
    const bv = safeNorm(cross(tg, nv), perp3(tg)), p = pts[k], rk = rs ? rs[k] : r;
    for (let j = 0; j < sides; j++) {
      const cs = csTab[j], sn = snTab[j];
      const u = [nv[0] * cs + bv[0] * sn, nv[1] * cs + bv[1] * sn, nv[2] * cs + bv[2] * sn];
      G.put([p[0] + u[0] * rk, p[1] + u[1] * rk, p[2] + u[2] * rk], u, c4, 0, 3);
    }
  }
  triGrid(G, base, rings, sides, false, true, true);
}

/** Emit a revolved local spike or cusp horn seated at `base` pointing along unit `dir`. */
export function emitLocalSpike(G, base, dir, r0, h, col, cusp = false) {
  const e1 = perp3(dir), e2 = safeNorm(cross(dir, e1), [0, 0, 1]);
  const m = cusp ? 24 : 14, sectors = 32, c4 = [col[0], col[1], col[2], 1];
  const rings = [];
  if (cusp) {
    const T0 = 0.06, L = Math.log(1 / T0);
    for (let i = 0; i <= m; i++) {
      const s = 1 - i / m, t = Math.exp(-L * s), r = Math.max(1e-4, r0 * t), z = h * Math.pow(s, 1.5);
      const dz = (-1.5 * h * Math.sqrt(s)) / (t * L), dr = r0;
      const l = Math.hypot(dz, dr) || 1;
      rings.push({ A: z, B: r, nA: dr / l, nB: -dz / l, t: Math.min(1, 1 - s) });
    }
  } else {
    for (let i = 0; i <= m; i++) {
      const t = i / m, r = Math.max(i === 0 ? 1e-4 : 0, r0 * t), z = h * Math.pow(1 - t, 1.5);
      const dz = -1.5 * h * Math.sqrt(Math.max(0, 1 - t)), dr = r0;
      const l = Math.hypot(dz, dr) || 1;
      rings.push({ A: z, B: r, nA: dr / l, nB: -dz / l, t });
    }
  }
  G.room(rings.length * sectors, (rings.length - 1) * sectors * 6);
  const v0 = G.pn(), { cs: csTab, sn: snTab } = sectorTable(sectors);
  for (const rg of rings) for (let j = 0; j < sectors; j++) {
    const cs = csTab[j], sn = snTab[j];
    const u = [e1[0] * cs + e2[0] * sn, e1[1] * cs + e2[1] * sn, e1[2] * cs + e2[2] * sn];
    G.put([base[0] + dir[0] * rg.A + u[0] * rg.B, base[1] + dir[1] * rg.A + u[1] * rg.B, base[2] + dir[2] * rg.A + u[2] * rg.B],
      safeNorm([dir[0] * rg.nA + u[0] * rg.nB, dir[1] * rg.nA + u[1] * rg.nB, dir[2] * rg.nA + u[2] * rg.nB], dir), c4, rg.t, 0);
  }
  triGrid(G, v0, rings.length, sectors, false, true);
}

/**
 * Emit a pinched cross-cap / Roman-cap dome on ball `p` at crosscap end `e`, plus its crisp red/accent
 * self-intersection seam capsule and two Whitney-umbrella pinch beads.
 */
export function emitCrosscap(G, p, e, deco, th, beads, sel, coarseMesh = false) {
  const dir = e.dir, fRaw = e.front ? sub(e.front, scale(dir, dot(e.front, dir))) : perp3(dir);
  const e1 = safeNorm(fRaw, perp3(dir)), e2 = safeNorm(cross(dir, e1), perp3(dir));
  const R = p.R, thB = e.thB, H = e.H, kAmp = e.k, rc = e.rc || R * Math.sin(thB);
  const seamCol = sel ? th.hi : mirrorCol(th), c4 = [seamCol[0], seamCol[1], seamCol[2], 0.95];
  const M = coarseMesh ? 10 : 18, N = coarseMesh ? 24 : 48, TAU2 = 2 * Math.PI;
  const posAt = (t, thA) => {
    const tt = Math.min(1, Math.max(0, t));
    // Orient lobes along +-e2 (side-by-side) and the deep cleft along +-e1 (facing FRONT) so the red seam reads clearly
    const prof = crossProfile(thA - Math.PI / 2);
    const phi = t <= 1 ? thB * Math.pow(tt, 0.72) : thB + (t - 1) * thB;
    const g = t <= 1 ? Math.pow(Math.max(0, 1 - tt * tt), 1.45) : 0;
    const puff = t <= 1 ? Math.sin(Math.PI * tt) * 0.24 * rc * (0.5 + 0.5 * prof) : 0;
    const rad = R * Math.sin(phi) + puff, z = R * Math.cos(phi) + g * (H + kAmp * prof);
    const cs = Math.cos(thA), sn = Math.sin(thA);
    const u = [e1[0] * cs + e2[0] * sn, e1[1] * cs + e2[1] * sn, e1[2] * cs + e2[2] * sn];
    return [p.c[0] + dir[0] * z + u[0] * rad, p.c[1] + dir[1] * z + u[1] * rad, p.c[2] + dir[2] * z + u[2] * rad];
  };
  const rings = M + 2;
  G.room(rings * N, (rings - 1) * N * 6);
  const base = G.pn();
  const dt = 0.015, dth = 0.025;
  for (let i = 0; i < rings; i++) {
    const t = i <= M ? i / M : 1 + OVER_EXT / Math.max(0.05, thB);
    const tn = Math.max(0.03, Math.min(1, t));
    for (let j = 0; j < N; j++) {
      const thA = (TAU2 * j) / N, pt = posAt(t, thA);
      const p1 = posAt(tn + dt, thA), p0 = posAt(Math.max(0.005, tn - dt), thA);
      const q1 = posAt(tn, thA + dth), q0 = posAt(tn, thA - dth);
      const nrm = safeNorm(cross(sub(p1, p0), sub(q1, q0)), dir);
      G.put(pt, nrm, c4, Math.min(1, Math.min(1, t) * 2.0), 1);
    }
  }
  triGrid(G, base, rings, N, false, true);
  // Crisp red/accent self-intersection seam capsule & pinch-point beads
  const sA = add(p.c, scale(dir, R + H - kAmp)), sB = add(p.c, scale(dir, R + H + kAmp));
  const seamR = Math.max(0.024, 0.056 * rc);
  extrudeCurve(G, [sA, sB], false, seamR, seamCol, 8);
  const beadR = Math.max(0.032, 0.068 * rc);
  beads.push({ c: sA, r: beadR, col: seamCol }, { c: sB, r: beadR, col: seamCol });
}

/**
 * Emit a domed 3D mirror plate piece (piece.shape === 'plate'): exact corners, ideal tongues, flared half-funnels,
 * bright red mirror boundary rims, interior cone spikes, and live dashed orthogeodesic arc curves.
 */
export function emitPlate(G, p, deco, th, beads) {
  const pl = p.plate;
  if (!pl || !pl.contour || pl.contour.length < 3) return;
  const rawContour = pl.contour, rawN = rawContour.length, red = mirrorCol(th), fCol = fadeCol(th);
  const toW = (u, v, h) => [p.c[0] - u, p.c[1] + h, p.c[2] + v];
  // Resample open-mouth plate contours (*∞∞∞, *23∞, *∞) to smooth, uniform Euclidean arclength so radial grid lines
  // never bunch into dense spoke ridges at narrow ideal mouths while preserving exact corner & mouth endpoints.
  const hasMouths = rawContour.some((q) => q.ideal) || (pl.horns && pl.horns.length > 0);
  const mouthSegs = [];
  const contour = [];
  if (!pl.round && !pl.hemisphere && hasMouths) {
    let perim = 0;
    for (let j = 0; j < rawN; j++) {
      const a = rawContour[j], b = rawContour[(j + 1) % rawN];
      perim += Math.hypot(b.u - a.u, b.v - a.v);
      if (!a.mirror && a.halfFunnel === undefined) {
        mouthSegs.push({ ax: a.u, ay: a.v, bx: b.u, by: b.v });
      }
    }
    const dsTarget = Math.max(1e-3, perim / 144);
    for (let j = 0; j < rawN; j++) {
      const a = rawContour[j], b = rawContour[(j + 1) % rawN];
      const len = Math.hypot(b.u - a.u, b.v - a.v);
      const isOpenMouth = !a.mirror && a.ideal && b.ideal && a.halfFunnel === undefined;
      const steps = Math.max(isOpenMouth ? 4 : 1, Math.round(len / dsTarget));
      contour.push(a);
      for (let s = 1; s < steps; s++) {
        const tb = s / steps;
        contour.push({
          u: a.u + (b.u - a.u) * tb,
          v: a.v + (b.v - a.v) * tb,
          mirror: isOpenMouth ? false : !!a.mirror,
          ideal: isOpenMouth,
          halfFunnel: a.halfFunnel,
        });
      }
    }
  } else {
    for (let j = 0; j < rawN; j++) contour.push(rawContour[j]);
  }
  const N = contour.length;
  // Check if there is a single centered interior cone (meshed directly into the polar dome for seamless underside too)
  const centerCone = pl.interiorCones.length === 1 && Math.hypot(pl.interiorCones[0].u, pl.interiorCones[0].v) < 1e-4 ? pl.interiorCones[0] : null;
  const cConeCol = centerCone ? ((centerCone.f !== undefined && deco.color && deco.color(centerCone.f)) || th.ink) : th.ink;
  // (a piece of the sphere itself, `pl.round`: its rows run along the great circles from its middle to its edge,
  // and each point has the sphere's own normal)
  const ball = pl.round || null;
  const M = ball ? 24 : hasMouths ? 28 : centerCone ? 24 : 14;
  const grid = Array.from({ length: M + 1 }, () => new Array(N));
  const uGrid = Array.from({ length: M + 1 }, () => new Float64Array(N));
  const vGrid = Array.from({ length: M + 1 }, () => new Float64Array(N));
  const hGrid = Array.from({ length: M + 1 }, () => new Float64Array(N));
  const gridT = Array.from({ length: M + 1 }, () => new Array(N));
  const gridN = ball ? Array.from({ length: M + 1 }, () => new Array(N)) : null;
  const thMax = 1.28, sinMax = Math.sin(thMax), Rcap = 1 / sinMax, zOff = Rcap * Math.cos(thMax);
  let maxR2 = 0.25;
  for (const q of contour) maxR2 = Math.max(maxR2, q.u * q.u + q.v * q.v);
  // (how much of MOUTH_LIFT each point of the edge has: smooth Euclidean falloff from open mouths)
  const lift = new Float32Array(N);
  if (mouthSegs.length > 0) {
    for (let j = 0; j < N; j++) {
      const px = contour[j].u, py = contour[j].v;
      let dMin = Infinity;
      for (let si = 0; si < mouthSegs.length; si++) {
        const s = mouthSegs[si], dx = s.bx - s.ax, dy = s.by - s.ay, l2 = dx * dx + dy * dy;
        const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - s.ax) * dx + (py - s.ay) * dy) / l2)) : 0;
        const d = Math.hypot(px - (s.ax + dx * t), py - (s.ay + dy * t));
        if (d < dMin) dMin = d;
      }
      lift[j] = 1 - smooth01(0, 0.38, dMin);
    }
  } else {
    for (let j = 0; j < N; j++) {
      if (contour[j].ideal || (!contour[j].mirror && contour[j].halfFunnel === undefined)) {
        const span = contour[j].ideal ? 6 : 2;
        for (let d = -span; d <= span; d++) {
          const k = (j + d + N) % N, w = 1 - Math.abs(d) / (span + 1);
          const s = w * w * (3 - 2 * w);
          if (s > lift[k]) lift[k] = s;
        }
      }
    }
  }

  const evalPlateH = (u, v, r, liftJ) => {
    let tv = 1;
    let h;
    if (hasMouths) {
      const domeProf = (1 - r * r) * (1 - r * r);
      h = pl.dome * Math.max(0, 1 - 0.45 * ((u * u + v * v) / maxR2)) * domeProf;
      if (liftJ > 0) h += MOUTH_LIFT * liftJ * smooth01(0.18, 1.0, r);
    } else {
      h = pl.dome * Math.max(0, 1 - 0.55 * ((u * u + v * v) / maxR2)) * (1 - Math.pow(r, 3.2));
      if (liftJ > 0 && r > 0.72) h += MOUTH_LIFT * liftJ * Math.pow((r - 0.72) / 0.28, 2);
    }
    if (centerCone) {
      const d = Math.hypot(u, v);
      if (d < centerCone.r0) {
        const frac = d / Math.max(1e-5, centerCone.r0);
        h += centerCone.h * Math.pow(1 - frac, 1.5);
        tv = frac;
      }
    }
    return { h, tv };
  };

  for (let i = 0; i <= M; i++) {
    const s = i / M;
    const r = centerCone ? Math.pow(s, 1.35) : s;
    for (let j = 0; j < N; j++) {
      const bj = contour[j];
      let u, v, h, tv = 1;
      if (ball) {
        const q = roundPoint(ball, bj, s);
        u = q.u; v = q.v; h = q.h;
        gridN[i][j] = [-q.n[0], q.n[2], q.n[1]];
      } else if (pl.hemisphere) {
        const thA = thMax * s, rad = Math.sin(thA) / sinMax;
        u = rad * bj.u; v = rad * bj.v;
        h = (Rcap * Math.cos(thA) - zOff) * (pl.dome / Math.max(0.1, Rcap - zOff));
      } else {
        u = r * bj.u; v = r * bj.v;
        const eh = evalPlateH(u, v, r, lift[j]);
        h = eh.h; tv = eh.tv;
      }
      uGrid[i][j] = u; vGrid[i][j] = v; hGrid[i][j] = h;
      gridT[i][j] = tv;
    }
  }
  if (!ball && !pl.hemisphere && hasMouths) {
    // Smoothly relax interior (u, v) mesh lines and heights into a C^2 soap-film field between central dome and open mouths
    const tmpU = Array.from({ length: M + 1 }, (_, i) => new Float64Array(uGrid[i]));
    const tmpV = Array.from({ length: M + 1 }, (_, i) => new Float64Array(vGrid[i]));
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 2; i < M; i++) {
        for (let j = 0; j < N; j++) {
          if (centerCone && gridT[i][j] < 0.999) { tmpU[i][j] = uGrid[i][j]; tmpV[i][j] = vGrid[i][j]; continue; }
          const jm = (j + N - 1) % N, jp = (j + 1) % N;
          const avgU = 0.25 * (uGrid[i - 1][j] + uGrid[i + 1][j] + uGrid[i][jm] + uGrid[i][jp]);
          const avgV = 0.25 * (vGrid[i - 1][j] + vGrid[i + 1][j] + vGrid[i][jm] + vGrid[i][jp]);
          tmpU[i][j] = uGrid[i][j] + 0.30 * (avgU - uGrid[i][j]);
          tmpV[i][j] = vGrid[i][j] + 0.30 * (avgV - vGrid[i][j]);
        }
      }
      for (let i = 2; i < M; i++) { uGrid[i].set(tmpU[i]); vGrid[i].set(tmpV[i]); }
    }
    for (let i = 1; i < M; i++) {
      const s = i / M, r = centerCone ? Math.pow(s, 1.35) : s;
      for (let j = 0; j < N; j++) {
        const eh = evalPlateH(uGrid[i][j], vGrid[i][j], r, lift[j]);
        hGrid[i][j] = eh.h; gridT[i][j] = eh.tv;
      }
    }
    const tmpH = Array.from({ length: M + 1 }, (_, i) => new Float64Array(hGrid[i]));
    for (let pass = 0; pass < 12; pass++) {
      for (let i = 1; i < M; i++) {
        for (let j = 0; j < N; j++) {
          if (centerCone && gridT[i][j] < 0.999) { tmpH[i][j] = hGrid[i][j]; continue; }
          tmpH[i][j] = 0.25 * (hGrid[i - 1][j] + hGrid[i + 1][j] + hGrid[i][(j + N - 1) % N] + hGrid[i][(j + 1) % N]);
        }
      }
      for (let i = 1; i < M; i++) hGrid[i].set(tmpH[i]);
    }
  }
  for (let i = 0; i <= M; i++) {
    for (let j = 0; j < N; j++) {
      grid[i][j] = toW(uGrid[i][j], vGrid[i][j], hGrid[i][j]);
    }
  }
  const nAccum = !ball ? Array.from({ length: M + 1 }, () => Array.from({ length: N }, () => [0, 0, 0])) : null;
  if (nAccum) {
    const addTriN = (ia, ja, ib, jb, ic, jc) => {
      const c = cross(sub(grid[ib][jb], grid[ia][ja]), sub(grid[ic][jc], grid[ia][ja]));
      nAccum[ia][ja][0] += c[0]; nAccum[ia][ja][1] += c[1]; nAccum[ia][ja][2] += c[2];
      nAccum[ib][jb][0] += c[0]; nAccum[ib][jb][1] += c[1]; nAccum[ib][jb][2] += c[2];
      nAccum[ic][jc][0] += c[0]; nAccum[ic][jc][1] += c[1]; nAccum[ic][jc][2] += c[2];
    };
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
      const jn = (j + 1) % N;
      addTriN(i, j, i + 1, j, i, jn);
      addTriN(i, jn, i + 1, j, i + 1, jn);
    }
  }
  G.room((M + 1) * N, M * N * 6);
  const base = G.pn();
  const bodyCol = centerCone ? [cConeCol[0], cConeCol[1], cConeCol[2], 1] : [th.ink[0], th.ink[1], th.ink[2], 0];
  for (let i = 0; i <= M; i++) {
    for (let j = 0; j < N; j++) {
      let nrm;
      if (ball) nrm = gridN[i][j];
      else if (i === 0) {
        if (centerCone) {
          const bj = contour[j], bl = Math.hypot(bj.u, bj.v) || 1;
          const sl = Math.sqrt(Math.max(1, (centerCone.order === Infinity ? 12 : centerCone.order) ** 2 - 1));
          nrm = safeNorm([(bj.u / bl) * sl, 1, -(bj.v / bl) * sl], [0, 1, 0]);
        } else nrm = [0, 1, 0];
      } else {
        nrm = safeNorm(nAccum[i][j], [0, 1, 0]);
        if (i === M && hasMouths && !pl.hemisphere && lift[j] > 0.05) {
          nrm = safeNorm(mix3(nrm, [0, 1, 0], 0.85 * lift[j]), [0, 1, 0]);
        }
      }
      G.put(grid[i][j], nrm, bodyCol, gridT[i][j], 0);
    }
  }
  triGrid(G, base, M + 1, N, false, true);
  // Off-center interior cone spikes
  for (const ic of pl.interiorCones) {
    if (ic === centerCone) continue;
    const cc = (ic.f !== undefined && deco.color && deco.color(ic.f)) || th.ink;
    emitLocalSpike(G, ic.base, ic.dir, ic.r0, ic.h, cc, !!ic.cusp);
  }
  // Flared open half-funnel skirts + side mirror rails ('*|*|*' etc.)
  for (const hf of pl.halfFunnels || []) {
    const Kbell = 12, Ns = 12, scaleR = Math.max(0.14, hf.hw * 0.44);
    const bellGrid = Array.from({ length: Kbell + 1 }, () => new Array(Ns + 1));
    const railL = [], railR = [];
    for (let k = 0; k <= Kbell; k++) {
      const t = k / Kbell, out = scaleR * 1.55 * t, widen = 1 + 0.55 * (Math.cosh(1.15 * t) - 1);
      const lift = 0.08 * out;
      for (let sIdx = 0; sIdx <= Ns; sIdx++) {
        const s = (2 * sIdx) / Ns - 1;
        const u = hf.R_hf * hf.rHat[0] + out * hf.rHat[0] + s * hf.hw * widen * hf.tHat[0];
        const v = hf.R_hf * hf.rHat[1] + out * hf.rHat[1] + s * hf.hw * widen * hf.tHat[1];
        const pt = toW(u, v, lift * (1 - s * s));
        bellGrid[k][sIdx] = pt;
        if (sIdx === 0) railL.push(pt);
        if (sIdx === Ns) railR.push(pt);
      }
    }
    emitOpenGrid(G, Kbell + 1, Ns + 1, (k, sIdx) => bellGrid[k][sIdx], [fCol[0], fCol[1], fCol[2], 1], (k) => 1 - k / Kbell, 2);
    const sel = deco.selected && deco.selected.has(hf.key);
    extrudeCurve(G, railL, false, 0.026, sel ? th.hi : red, 8);
    extrudeCurve(G, railR, false, 0.026, sel ? th.hi : red, 8);
  }
  // Bright red mirror boundary rim runs (automatically splits across open ideal tips & half-funnel mouths)
  const allMirror = rawContour.every((q) => q.mirror);
  if (allMirror) {
    extrudeCurve(G, rawContour.map((q) => toW(q.u, q.v, q.h || 0)), true, 0.028, red, 8);
  } else {
    // (a run of mirror: the contour's points from `from` to `to`. Where it ends at a mouth of a corner at infinity it
    // runs on along that side of the horn, thinning: figure.js, hornsOf)
    const RAIL = 0.028;
    const hornBefore = new Map((pl.horns || []).map((hn) => [(hn.gap + 1) % rawN, hn]));
    const hornAfter = new Map((pl.horns || []).map((hn) => [hn.gap, hn]));
    const rail = (from, count) => {
      const pts = [], rs = [], to = (from + count) % rawN;
      const before = hornBefore.get(from), after = hornAfter.get(to);
      if (before) for (let k = before.rows.length - 1; k >= 1; k--) { const w = before.rows[k]; pts.push(toW(w.b[0], w.b[1], 0)); rs.push(RAIL * w.thin); }
      for (let k = 0; k <= count; k++) { const q = rawContour[(from + k) % rawN]; pts.push(toW(q.u, q.v, 0)); rs.push(RAIL); }
      if (after) for (let k = 1; k < after.rows.length; k++) { const w = after.rows[k]; pts.push(toW(w.a[0], w.a[1], 0)); rs.push(RAIL * w.thin); }
      if (pts.length >= 2) extrudeCurve(G, pts, false, rs, red, 8);
    };
    // (begun after a gap, so that no run is cut in two where the contour's count starts over)
    let j0 = 0;
    while (j0 < rawN && rawContour[j0].mirror) j0++;
    for (let s = 1; s <= rawN; ) {
      const from = (j0 + s) % rawN;
      if (!rawContour[from].mirror) { s++; continue; }
      let count = 0;
      while (count < rawN && rawContour[(from + count) % rawN].mirror) count++;
      rail(from, count);
      s += count;
    }
  }
  // The horns' own sheet, between their two mirrors: at the mouth flat, riding over them as the plate's edge does
  // there; further out half a pipe that stands on them
  for (const hn of pl.horns || []) {
    const rows = hn.rows, K = rows.length - 1, S = 8;
    const at = (k, i) => { const w = rows[k], th = (Math.PI * i) / S, x = Math.cos(th); return toW(w.mid[0] + hn.side[0] * w.half * x, w.mid[1] + hn.side[1] * w.half * x, MOUTH_LIFT * (1 - w.curl) + w.half * Math.sin(th) * w.curl); };
    emitOpenGrid(G, K + 1, S + 1, at, [th.ink[0], th.ink[1], th.ink[2], 0], () => 1, 0);
  }
  // Corner beads on finite corners
  for (const cp of pl.cornerPts || []) {
    if (!cp.ideal) beads.push({ c: add(p.c, cp.p), r: 0.046, col: red });
  }
  // Live dashed orthogeodesic arc curves across the domed plate
  for (const arc of pl.arcs || []) {
    const sel = deco.selected && deco.selected.has(arc.key);
    const col = sel ? th.hi : (th.cut || th.ink);
    const pts = arc.pts || [];
    for (let k = 0; k + 1 < pts.length; k += 2) {
      const a = add(p.c, pts[k]), b = add(p.c, pts[k + 1]);
      extrudeCurve(G, [[a[0], a[1] + 0.016, a[2]], [b[0], b[1] + 0.016, b[2]]], false, 0.016, col, 6);
      extrudeCurve(G, [[a[0], a[1] - 0.016, a[2]], [b[0], b[1] - 0.016, b[2]]], false, 0.016, col, 6);
    }
  }
}

/**
 * Emit a parametric 3D tube / annulus / Mobius / frieze strip / rosette piece (piece.shape === 'tube').
 */
export function emitTube(G, p, deco, th, beads) {
  const tb = p.tube;
  if (!tb) return;
  const red = mirrorCol(th), fCol = fadeCol(th), fc4 = [fCol[0], fCol[1], fCol[2], 1];
  const off = (q) => add(p.c, q);
  const emitSurfaceGrid = (pts, closedU, closedV, colFn, tFn, kind) => {
    const NU = pts.length, NV = pts[0].length;
    G.room(NU * NV, (closedU ? NU : NU - 1) * (closedV ? NV : NV - 1) * 6);
    const base = G.pn();
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const i0 = closedU ? (i + NU - 1) % NU : Math.max(0, i - 1), i1 = closedU ? (i + 1) % NU : Math.min(NU - 1, i + 1);
      const j0 = closedV ? (j + NV - 1) % NV : Math.max(0, j - 1), j1 = closedV ? (j + 1) % NV : Math.min(NV - 1, j + 1);
      const nrm = safeNorm(cross(sub(pts[i1][j], pts[i0][j]), sub(pts[i][j1], pts[i][j0])), [0, 1, 0]);
      G.put(pts[i][j], nrm, colFn(i, j), tFn(i, j), kind);
    }
    triGrid(G, base, NU, NV, closedU, closedV);
  };

  if (tb.variant === 'hyperboloid') {
    const NU = 48;
    if (tb.style === 'cylinder') {
      const NV = 20, pts = Array.from({ length: NU }, (_, i) => {
        const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
        return Array.from({ length: NV }, (_, j) => {
          const s = (2 * j) / (NV - 1) - 1;
          return off([tb.waistR * cs, tb.waistR * sn, tb.halfH * s]);
        });
      });
      emitSurfaceGrid(pts, true, false, () => fc4, (_, j) => 1 - Math.abs((2 * j) / (NV - 1) - 1), 2);
      return;
    }
    // Double-flared hyperbolic collar ('ff') mirrored across z = 0 using BELL.rings
    const br = tb.bell.rings, halfN = br.length, rows = [];
    for (let k = halfN - 1; k >= 1; k--) rows.push({ A: -tb.waistR * br[k].A, B: tb.waistR * br[k].B, s: -k / (halfN - 1) });
    for (let k = 0; k < halfN; k++) rows.push({ A: tb.waistR * br[k].A, B: tb.waistR * br[k].B, s: k / (halfN - 1) });
    const pts = Array.from({ length: NU }, (_, i) => {
      const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
      return rows.map((rg) => off([rg.B * cs, rg.B * sn, rg.A]));
    });
    emitSurfaceGrid(pts, true, false, () => fc4, (_, j) => 1 - Math.abs(rows[j].s), 2);
    // Waist geodesic ring at z = 0
    const waistPts = Array.from({ length: 48 }, (_, i) => { const ph = (2 * Math.PI * i) / 48; return off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), 0]); });
    extrudeCurve(G, waistPts, true, 0.022, th.ink, 8);
    return;
  }

  if (tb.variant === 'annulus') {
    const NU = 56, NV = 18;
    if (tb.style === 'funnel') {
      // Lower mirror rim -> waist -> upper flared open bell ('f*')
      const br = tb.bell.rings, rows = [];
      for (let k = 0; k < 8; k++) { const u = k / 8; rows.push({ A: -tb.halfH * (1 - u), B: tb.waistR, t: 1 }); }
      for (let k = 0; k < br.length; k++) rows.push({ A: tb.waistR * br[k].A, B: tb.waistR * br[k].B, t: 1 - k / (br.length - 1) });
      const pts = Array.from({ length: NU }, (_, i) => {
        const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
        return rows.map((rg) => off([rg.B * cs, rg.B * sn, rg.A]));
      });
      emitSurfaceGrid(pts, true, false, () => fc4, (_, j) => rows[j].t, 2);
      const botRim = Array.from({ length: NU }, (_, i) => { const ph = (2 * Math.PI * i) / NU; return off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), -tb.halfH]); });
      extrudeCurve(G, botRim, true, 0.028, red, 8);
      return;
    }
    // Open cylinder with two red mirror rims ('**'), toothed upper rim ('*3*'), or dual toothed rims ('*22*22')
    const kc = (tb.corners || []).length, kc2 = (tb.corners2 || []).length, amp = 0.36, twOff = 2 * Math.PI * (tb.tw || 0);
    const toothOf = (ph, list) => {
      const k = list.length;
      if (!k) return 0;
      const w = ((ph % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const x = ((w * k) / (2 * Math.PI)) % 1;
      const idx = Math.min(k - 1, Math.floor((w * k) / (2 * Math.PI)));
      if (list[idx] === Infinity) return 0.12 * Math.pow(1 - 2 * Math.abs(x - 0.5), 2);
      return amp * (1 - 2 * Math.abs(x - 0.5));
    };
    const pts = Array.from({ length: NU }, (_, i) => {
      const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
      const zTop = tb.halfH + toothOf(ph, tb.corners || []);
      const zBot = -tb.halfH - toothOf(ph - twOff, tb.corners2 || []);
      return Array.from({ length: NV }, (_, j) => {
        const s = j / (NV - 1);
        return off([tb.waistR * cs, tb.waistR * sn, zBot + (zTop - zBot) * s]);
      });
    });
    const bodyCol = [th.ink[0], th.ink[1], th.ink[2], 0];
    emitSurfaceGrid(pts, true, false, () => bodyCol, () => 1, 0);
    const botRim = pts.map((col) => col[0]), topRim = pts.map((col) => col[NV - 1]);
    extrudeCurve(G, botRim, true, 0.028, red, 8);
    extrudeCurve(G, topRim, true, 0.028, red, 8);
    for (let q = 0; q < kc; q++) {
      if (tb.corners[q] === Infinity) continue;
      const ph = ((q + 0.5) * 2 * Math.PI) / kc;
      beads.push({ c: off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), tb.halfH + amp]), r: 0.048, col: red });
    }
    for (let q = 0; q < kc2; q++) {
      if (tb.corners2[q] === Infinity) continue;
      const ph = ((q + 0.5) * 2 * Math.PI) / kc2 + twOff;
      beads.push({ c: off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), -tb.halfH - amp]), r: 0.048, col: red });
    }
    if (kc2 > 0) {
      const waistPts = Array.from({ length: NU }, (_, i) => { const ph = (2 * Math.PI * i) / NU; return off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), 0]); });
      extrudeCurve(G, waistPts, true, 0.020, th.ink, 8);
    }
    return;
  }

  if (tb.variant === 'mobius') {
    const NU = 96, NV = 16, tilt = MOBIUS_TILT, ct = Math.cos(tilt), st = Math.sin(tilt);
    const ptM = (u, s) => {
      const thA = u / 2, w0 = s * tb.halfH;
      const w = tb.flare[0] ? w0 * (1 + MOBIUS_FLARE * s * s) : w0;
      const rad = tb.waistR + w * Math.cos(thA);
      const lx = rad * Math.cos(u), ly = rad * Math.sin(u), lz = w * Math.sin(thA);
      return off([lx, ly * ct - lz * st, ly * st + lz * ct]);
    };
    const pts = Array.from({ length: NU + 1 }, (_, i) => {
      const u = (2 * Math.PI * i) / NU;
      return Array.from({ length: NV }, (_, j) => ptM(u, (2 * j) / (NV - 1) - 1));
    });
    const isMirror = tb.style === 'mirror';
    // One-sided Möbius surface uses uniform th.front (kind=3) so there is zero artificial teal/sand seam!
    emitSurfaceGrid(pts, false, false, (_, j) => {
      const s = Math.abs((2 * j) / (NV - 1) - 1);
      const rgb = isMirror ? th.front : mix3(th.front, fCol, smooth01(0.64, 1.0, s) * 0.68);
      return [rgb[0], rgb[1], rgb[2], 1];
    }, () => 1, 3);
    if (isMirror) {
      // Single closed red mirror boundary tracing u in [0, 4*pi]
      const rim = [];
      for (let i = 0; i < 2 * NU; i++) rim.push(ptM((2 * Math.PI * i) / NU, 1));
      extrudeCurve(G, rim, true, 0.028, red, 8);
    }
    return;
  }

  if (tb.variant === 'rosette') {
    // A rosette's surface, out to a rim that fades (it runs on for ever): figure.js, buildTubePose. The world's z is
    // up the screen and its y towards the eye.
    const R = tb.reach, eps = 1e-3;
    if (tb.style === 'cone') {
      const NU = 48, NV = 26, NT = 12, sA = tb.sinA, cA = tb.cosA, ap = tb.apex;
      const ptC = (i, s) => { const ph = (2 * Math.PI * i) / NU; return off([ap[0] + s * sA * Math.cos(ph), ap[1] + s * sA * Math.sin(ph), ap[2] - s * cA]); };
      // (rows from the rim up to the point, so that the outside of the cone is its front. The side, fading to its
      // rim; then the point's own part, in the feature's colour at the very point.)
      const cone = (tb.cones || [])[0], s1 = cone ? cone.h / Math.max(1e-6, cA) : 0.3 * R;
      const side = Array.from({ length: NU }, (_, i) => Array.from({ length: NV }, (_, j) => ptC(i, R - (R - s1) * (j / (NV - 1)))));
      emitSurfaceGrid(side, true, false, () => fc4, (_, j) => j / (NV - 1), 2);
      const cc = deco.selected && cone && deco.selected.has(cone.key) ? th.hi : ((cone && cone.f !== undefined && deco.color && deco.color(cone.f)) || th.ink);
      const c4 = [cc[0], cc[1], cc[2], 1];
      const tip = Array.from({ length: NU }, (_, i) => Array.from({ length: NT }, (_, j) => ptC(i, s1 - (s1 - eps) * (j / (NT - 1)))));
      emitSurfaceGrid(tip, true, false, () => c4, (_, j) => 1 - j / (NT - 1), 0);
      return;
    }
    if (tb.style === 'wedge') {
      // (flat, facing the eye: the corner below, a mirror up either side, pi / n between them)
      const w = Math.PI / tb.n, NU = Math.max(4, 2 * Math.ceil(24 / tb.n)), NV = 22, ap = tb.apex;
      const ptW = (a, rho) => off([ap[0] - rho * Math.sin(a), ap[1], ap[2] + rho * Math.cos(a)]);
      const pts = Array.from({ length: NU + 1 }, (_, i) => { const a = -w / 2 + (w * i) / NU; return Array.from({ length: NV }, (_, j) => ptW(a, eps + (R - eps) * (j / (NV - 1)))); });
      emitSurfaceGrid(pts, false, false, () => fc4, (_, j) => 1 - j / (NV - 1), 2);
      extrudeCurve(G, [ptW(-w / 2, 0), ptW(-w / 2, R)], false, 0.028, red, 8);
      extrudeCurve(G, [ptW(w / 2, 0), ptW(w / 2, R)], false, 0.028, red, 8);
      beads.push({ c: ptW(0, 0), r: 0.05, col: red });
      return;
    }
    // (the plane: a disc that faces the eye. With one mirror: the half of it beside the mirror, which stands upright)
    const half = tb.style === 'half', NU = half ? 28 : 56, NV = 16;
    const ptD = (i, rho) => { const a = half ? -Math.PI / 2 + (Math.PI * i) / NU : (2 * Math.PI * i) / NU; return off([-rho * Math.cos(a), 0, -rho * Math.sin(a)]); };
    const pts = Array.from({ length: half ? NU + 1 : NU }, (_, i) => Array.from({ length: NV }, (_, j) => ptD(i, eps + (R - eps) * (j / (NV - 1)))));
    emitSurfaceGrid(pts, !half, false, () => fc4, (_, j) => 1 - j / (NV - 1), 2);
    if (half) extrudeCurve(G, [off([0, 0, -R]), off([0, 0, R])], false, 0.028, red, 8);
    return;
  }

  // variant === 'strip' (5 non-cylindrical friezes: ∞*, *∞∞, 22∞, 2*∞, *22∞)
  if (tb.style === 'half-cylinder') {
    const NU = 48, NV = 20;
    const pts = Array.from({ length: NU }, (_, i) => {
      const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
      return Array.from({ length: NV }, (_, j) => {
        const s = j / (NV - 1);
        return off([tb.halfH * (0.85 - 1.85 * s), tb.waistR * sn, tb.waistR * cs]);
      });
    });
    emitSurfaceGrid(pts, true, false, () => fc4, (_, j) => 1 - j / (NV - 1), 2);
    extrudeCurve(G, pts.map((col) => col[0]), true, 0.028, red, 8);
    return;
  }
  if (tb.style === 'half-pillow') {
    // 22∞: a tube pressed shut at its near end (s = 0) that opens into a round one and runs out (s = 1). Its two
    // cone points are the two ends of the seam, and they are drawn as that: the pillow's own corners, each drawn out
    // to a point along its cone's `dir` (figure.js, tubeGeometry), the pillow round the corner going with it less
    // and less out to EAR_REACH. His note of Sun 6 Dec 2026, 11:57: "there's some caps, but they're overlapping the
    // pillow, which looks unpleasant": each cone point was a round spike of its own, set on the corner.
    // The grid is closer near the seam (s = (j / (NV - 1))^1.7). It is put down in two parts with the same points
    // and the same normals along the row they share: the near end, where a corner's point is told in its feature's
    // colour as a spike's is (kind 0: t is how far from the point), and the rest, which fades where the tube runs
    // out (kind 2). Along the shared row neither tints.
    const NU = 64, NV = 34, J0 = 14;
    const PILLOW_SEAM_AT = tb.seamAt || 0.85, PILLOW_SEAM_HALF = tb.seamHalf || 0.92, EAR_REACH = tb.earReach || 0.36, EAR_TINT = tb.earTint || 0.34;
    const sOf = (j) => Math.pow(j / (NV - 1), 1.7);
    const ears = (tb.cones || []).filter((ic) => ic.corner).map((ic) => ({ c: ic.corner, d: sub(ic.tip, ic.corner), tip: ic.tip, col: (ic.f !== undefined && deco.color && deco.color(ic.f)) || th.ink }));
    const loc = Array.from({ length: NU }, (_, i) => {
      const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
      return Array.from({ length: NV }, (_, j) => {
        const s = sOf(j);
        // Plump rounded closed pillow nose on left (s=0) smoothly opening into cylinder on right (s=1)
        const nose = Math.sqrt(Math.max(0, Math.min(1, s * 6)));
        const open = 0.28 * nose + 0.72 * Math.pow(smooth01(0, 1, s), 0.65);
        const zScale = PILLOW_SEAM_HALF + (1 - PILLOW_SEAM_HALF) * nose;
        const q = [tb.halfH * (PILLOW_SEAM_AT - (1 + PILLOW_SEAM_AT) * s), 0.42 * open * sn, tb.waistR * zScale * cs];
        for (const e of ears) {
          const d = Math.hypot(q[0] - e.c[0], q[1] - e.c[1], q[2] - e.c[2]);
          if (d >= EAR_REACH) continue;
          const w = (1 - d / EAR_REACH) * (1 - d / EAR_REACH);
          return [q[0] + w * e.d[0], q[1] + w * e.d[1], q[2] + w * e.d[2]];
        }
        return q;
      });
    });
    const pts = loc.map((col) => col.map(off));
    // (at the two ends of the seam the grid's own two ways are one: there the normal is the way the corner points)
    const endN = (i) => { const e = ears.length === 2 ? ears[i < NU / 4 || i >= (3 * NU) / 4 ? 0 : 1] : null; return e ? safeNorm(e.d, [1, 0, 0]) : [1, 0, 0]; };
    const nrmAt = (i, j) => safeNorm(cross(sub(pts[(i + 1) % NU][j], pts[(i + NU - 1) % NU][j]), sub(pts[i][Math.min(NV - 1, j + 1)], pts[i][Math.max(0, j - 1)])), endN(i));
    const part = (ja, jb, kind, colFn, tFn) => {
      const rows = jb - ja + 1;
      G.room(NU * rows, NU * (rows - 1) * 6);
      const base = G.pn();
      for (let i = 0; i < NU; i++) for (let j = ja; j <= jb; j++) G.put(pts[i][j], nrmAt(i, j), colFn(i, j), tFn(i, j), kind);
      triGrid(G, base, NU, rows, true, false);
    };
    const earOf = (i, j) => { let best = null, bd = Infinity; for (const e of ears) { const q = loc[i][j], d = Math.hypot(q[0] - e.tip[0], q[1] - e.tip[1], q[2] - e.tip[2]); if (d < bd) { bd = d; best = e; } } return best ? { e: best, d: bd } : null; };
    part(0, J0, 0, (i, j) => { const n = earOf(i, j); return n ? [n.e.col[0], n.e.col[1], n.e.col[2], 1] : fc4; }, (i, j) => { const n = earOf(i, j); return n ? Math.min(1, n.d / EAR_TINT) : 1; });
    part(J0, NV - 1, 2, () => fc4, (_, j) => 1 - sOf(j));
    return;
  }
  // Curved horizontal ribbon styles: 'parallel' (*∞∞), 'cone-strip' (2*∞), 'corner-strip' (*22∞)
  const NU = 32, NV = 18, u0 = tb.style === 'parallel' ? -tb.halfH : -0.85 * tb.halfH, u1 = tb.halfH;
  const toW = (u, v, h) => off([-u, h, v]);
  // (2∗∞, his note of Sat 5 Dec 2026, 22:54, "check if it's correct". The strip's near end is folded shut about
  // the cone point, so its two long edges are one mirror, which runs round that end and has no corner. It was drawn
  // with a square end, a mirror across the end and along one long edge only. Now the end is round, and the cone
  // point stands at the middle of the round: as far from the mirror as half the strip is wide, as on the surface)
  const round = tb.style === 'cone-strip', NR = 9, uc = u0 + tb.waistR, TH0 = 0.12;
  const uOf = (i) => (!round ? u0 + (u1 - u0) * (i / (NU - 1)) : i < NR ? uc - tb.waistR * Math.cos(TH0 + (Math.PI / 2 - TH0) * (i / NR)) : uc + (u1 - uc) * ((i - NR) / (NU - 1 - NR)));
  const wOf = (u) => (round && u < uc ? Math.sqrt(Math.max(0, tb.waistR * tb.waistR - (uc - u) * (uc - u))) : tb.waistR);
  const pts = Array.from({ length: NU }, (_, i) => {
    const u = uOf(i), w = wOf(u);
    return Array.from({ length: NV }, (_, j) => {
      const sv = (2 * j) / (NV - 1) - 1, v = sv * w;
      const h = 0.16 * (w / tb.waistR) * (1 - sv * sv);
      return toW(u, v, h);
    });
  });
  emitSurfaceGrid(pts, false, false, () => fc4, (i) => {
    const su = round ? (uOf(i) - u0) / (u1 - u0) : i / (NU - 1);
    return tb.style === 'parallel' ? 1 - Math.abs(2 * su - 1) : 1 - su;
  }, 2);
  const topEdge = pts.map((col) => col[NV - 1]), botEdge = pts.map((col) => col[0]), leftEdge = pts[0];
  if (tb.style === 'parallel') {
    extrudeCurve(G, topEdge, false, 0.028, red, 8);
    extrudeCurve(G, botEdge, false, 0.028, red, 8);
  } else if (tb.style === 'corner-strip') {
    extrudeCurve(G, topEdge, false, 0.028, red, 8);
    extrudeCurve(G, leftEdge, false, 0.028, red, 8);
    extrudeCurve(G, botEdge, false, 0.028, red, 8);
    beads.push({ c: leftEdge[0], r: 0.046, col: red }, { c: leftEdge[NV - 1], r: 0.046, col: red });
  } else {
    // 'cone-strip' (2*∞): one mirror, in along one long edge, round the near end and out along the other; the cone
    // point of order 2 in the round of it; faded where the strip runs out
    extrudeCurve(G, [...topEdge].reverse().concat([toW(u0, 0, 0)], botEdge), false, 0.028, red, 8);
    for (const ic of tb.cones || []) {
      const cc = (ic.f !== undefined && deco.color && deco.color(ic.f)) || th.ink;
      emitLocalSpike(G, off(ic.base), ic.dir, ic.r0, ic.h, cc, false);
    }
  }
}

/**
 * Pure WebGL-free mesh generator for extended primitives (crosscaps, mirror plates, tubes/strips) —
 * shares exact code with createStage3 and lets unit tests verify finite geometry, unit normals, and indices.
 */
export function buildExtendedMesh(pose, deco = {}, theme = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.80, 0.16] }) {
  const verts = [], idx = [], beads = [];
  const G = {
    room() {},
    pn: () => verts.length / 12,
    put(p, n, col, t, kind) { const v = verts.length / 12; verts.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], col[3], t, kind); return v; },
    tri(a, b, c) { idx.push(a, b, c); },
  };
  for (const p of (pose && pose.pieces) || []) {
    if (p.shape === 'plate') { emitPlate(G, p, deco, theme, beads); continue; }
    if (p.shape === 'tube') { emitTube(G, p, deco, theme, beads); continue; }
    for (const e of p.ends || []) {
      if (e.kind === 'cross') emitCrosscap(G, p, e, deco, theme, beads, !!(deco.selected && deco.selected.has(e.key)));
    }
  }
  return { verts, idx, beads };
}
