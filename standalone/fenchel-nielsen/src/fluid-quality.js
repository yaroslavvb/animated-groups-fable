// fluid-quality.js — Single source of truth for adaptive simulation/dye grid resolution,
// viewport pixels-per-texel (PPT) sampling across all H/S/E charts, and brush normalization.

import { chartGeom } from './chart.js';
import { sphereChartGeom, sphereScaleAt, peirceToS2 } from './sphere-chart.js';
import {
  euclidChartGeom,
  euclidSubtype,
  unprojectEuclid,
  euclidScaleAt,
} from './euclid-chart.js';

/** Half-width threshold in Poincare disc units above which a hyperbolic domain counts as wide. */
export const WIDE_PIECE = 0.85;

/**
 * Compute adaptive velocity/pressure simulation grid resolution for a domain & chart.
 * Preserves Wave 1 resolution tiers identically; structured cleanly for Wave 2 governor hooks.
 */
export function wantAdaptiveSimRes(domain, chart = 'disc', opts = {}) {
  const baseSimRes = Number.isFinite(opts.baseSimRes) && opts.baseSimRes > 0
    ? opts.baseSimRes
    : (opts.isPhone ? 128 : 160);
  if (!domain || domain.kind === 'S') return baseSimRes;
  if (opts.displayFilter === 'bilinear' || opts.stepRate === 2) {
    return baseSimRes;
  }
  const isPhone = !!opts.isPhone;
  // Rosette cell is 6.40 units wide (~3.2x wider than a wallpaper cell): boost velocity grid so
  // rosette turbulence fidelity matches wallpapers on both flagship phones and desktop/tablets.
  if (domain.kind === 'E' && domain.rosette) {
    return isPhone ? 160 : 256;
  }
  const dh = domain.domHalf;
  const fallbackHx = Number.isFinite(opts.domHx) ? opts.domHx : 0.96;
  const fallbackHy = Number.isFinite(opts.domHy) ? opts.domHy : 0.96;
  const maxH = dh ? Math.max(dh[0], dh[1]) : Math.max(fallbackHx, fallbackHy);
  // Klein projection magnifies the disc centre by 2x relative to Poincare disc: boost sim grid for
  // moderate-to-wide domains (222i, o2, 3333, 23i, oo: maxH >= 0.36) so Klein turbulence matches *237.
  if (domain.kind === 'H' && ((chart === 'klein' && maxH >= 0.36) || maxH >= 0.88)) {
    return isPhone ? 160 : 224;
  }
  return baseSimRes;
}

/**
 * Compute adaptive dye texture resolution for a domain, chart, and zoom level.
 * Preserves Wave 1 resolution tiers identically; structured cleanly for Wave 2 PPT-driven scaling.
 */
export function wantAdaptiveDyeRes(domain, chart = 'disc', zoom = 1, opts = {}) {
  const dyeResFlat = Number.isFinite(opts.dyeResFlat) && opts.dyeResFlat > 0
    ? opts.dyeResFlat
    : (opts.isPhone ? 256 : 512);
  if (!domain || domain.kind === 'S') return dyeResFlat;
  if (opts.displayFilter === 'bilinear' || opts.stepRate === 2) {
    return dyeResFlat;
  }
  const isPhone = !!opts.isPhone;
  // Rosettes live on one 6.40-unit square (~3.2x wider than 2222): upgrade dye grid so 3., 5., *3.
  // match wallpaper crispness on both Pixel 10 phones (768) and desktop/tablets (1024).
  if (domain.kind === 'E' && domain.rosette) {
    return isPhone ? 768 : 1024;
  }
  const dh = domain.domHalf;
  const fallbackHx = Number.isFinite(opts.domHx) ? opts.domHx : 0.96;
  const fallbackHy = Number.isFinite(opts.domHy) ? opts.domHy : 0.96;
  const maxH = dh ? Math.max(dh[0], dh[1]) : Math.max(fallbackHx, fallbackHy);
  if (isPhone) {
    if (domain.kind === 'H' && chart === 'klein' && maxH >= 0.36) return 512;
    return (domain.kind === 'E' && !domain.frieze) ? 384 : dyeResFlat;
  }
  const curDyeRes = Number.isFinite(opts.currentDyeRes) && opts.currentDyeRes > 0 ? opts.currentDyeRes : dyeResFlat;
  const wantZoomHi = curDyeRes >= 1024 ? (zoom >= 1.55) : (zoom >= 1.75);
  const wantWideChartHi = domain.kind === 'H'
    && ((chart === 'klein' && maxH >= 0.36) || ((chart === 'uhp' || chart === 'disc') && maxH >= WIDE_PIECE));
  return (wantZoomHi || wantWideChartHi) ? 1024 : dyeResFlat;
}

function foldHyperboloidQ(qPic, M, walls, maxFoldSteps) {
  let qx = M[0] * qPic[0] + M[1] * qPic[1] + M[2] * qPic[2];
  let qy = M[3] * qPic[0] + M[4] * qPic[1] + M[5] * qPic[2];
  let qz = Math.sqrt(1 + qx * qx + qy * qy);
  const wallCount = walls ? walls.length : 0;
  for (let step = 0; step < maxFoldSteps && wallCount > 0; step++) {
    let best = -1;
    let bestZn = qz * (1 - 1e-5);
    for (let wi = 0; wi < wallCount; wi++) {
      const w = walls[wi].w;
      const zn = qz * w[2] - qx * w[0] - qy * w[1];
      if (zn < bestZn) {
        bestZn = zn;
        best = wi;
      }
    }
    if (best < 0) break;
    const g = walls[best].gInv;
    const nx = g[0] * qx + g[1] * qy + g[2] * qz;
    const ny = g[3] * qx + g[4] * qy + g[5] * qz;
    qx = nx;
    qy = ny;
    qz = Math.sqrt(1 + nx * nx + ny * ny);
  }
  return [qx, qy, qz];
}

function sampleHyperbolicPptAt(sx, sy, G, M, walls, maxFoldSteps, texDisc) {
  let qPic = null;
  let screenPxPerHyp = 0;
  if (G.chartId === 1) {
    if (sy < 2 || sy >= G.y0 - 2) return null;
    const u = (sx - G.cx) / G.S;
    const v = Math.max(0.02, (G.y0 - sy) / G.S);
    const r2 = u * u + v * v;
    const rx = u / v;
    const ry = (r2 - 1) / (2 * v);
    const pz = (r2 + 1) / (2 * v);
    qPic = [G.cosA * rx + G.sinA * ry, -G.sinA * rx + G.cosA * ry, pz];
    screenPxPerHyp = G.S * v;
  } else if (G.chartId === 2) {
    const kx = (sx - G.cx) / G.Rpx;
    const ky = -(sy - G.cy) / G.Rpx;
    const r2 = kx * kx + ky * ky;
    if (r2 >= 0.94) return null;
    const pz = 1 / Math.sqrt(1 - r2);
    qPic = [kx * pz, ky * pz, pz];
    // Radial: d_px / (Rpx * (1 - r^2)), Tangential: d_px / (Rpx * sqrt(1 - r^2)); tangential yields larger px/hyp (worstPpt).
    screenPxPerHyp = G.Rpx * Math.sqrt(1 - r2);
  } else {
    const zx = (sx - G.cx) / G.Rpx;
    const zy = -(sy - G.cy) / G.Rpx;
    const r2 = zx * zx + zy * zy;
    if (r2 >= 0.94) return null;
    const k = 1 / (1 - r2);
    qPic = [2 * zx * k, 2 * zy * k, (1 + r2) * k];
    screenPxPerHyp = 0.5 * G.Rpx * (1 - r2);
  }

  let oneMinusZDom2 = 1;
  if (M || (walls && walls.length)) {
    const mat = M || [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const qDom = foldHyperboloidQ(qPic, mat, walls, maxFoldSteps);
    const inv = 1 / (1 + Math.max(1, qDom[2]));
    const zx = qDom[0] * inv;
    const zy = qDom[1] * inv;
    oneMinusZDom2 = Math.max(0.05, 1 - (zx * zx + zy * zy));
  } else if (G.chartId === 0) {
    const zx = (sx - G.cx) / G.Rpx;
    const zy = -(sy - G.cy) / G.Rpx;
    oneMinusZDom2 = Math.max(0.05, 1 - (zx * zx + zy * zy));
  }
  const texHyp = (2 * texDisc) / oneMinusZDom2;
  return texHyp * screenPxPerHyp;
}

/**
 * Sample pixels-per-texel (PPT, in CSS px per fluid texel, or physical px if `opts.dpr` is provided)
 * across the visible viewport for any H (`disc`, `uhp`, `klein`), S (`globe`, `stereo`, `peirce`),
 * or E (`plane`, `frieze`, `proj`, `ring`, `logpolar`, `riemann`) chart.
 *
 * Returns `{ centerPpt, worstPpt, samples }` where `samples` is an array of `{ sx, sy, ppt }`.
 * Note for Wave 2: `fluid-gl.js` currently keeps Wave 1 center PPT wiring in `lastFidelityMetrics`
 * and can adopt `worstPpt` / adaptive `wantAdaptiveDyeRes` once Wave 2 governor/resizing lands.
 */
export function computeViewportPptGrid(domain, chart, opts = {}) {
  const W = Number.isFinite(opts.W) && opts.W > 0 ? opts.W : 600;
  const H = Number.isFinite(opts.H) && opts.H > 0 ? opts.H : 600;
  const zoom = Number.isFinite(opts.zoom) && opts.zoom > 0 ? opts.zoom : 1;
  const dpr = Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 1;
  const dyeRes = Math.max(64, Number.isFinite(opts.dyeRes) && opts.dyeRes > 0 ? opts.dyeRes : 512);
  const gridN = Math.max(3, Math.min(9, Math.round(opts.gridSize || 5)));
  const kind = domain && domain.kind ? domain.kind : (opts.kind || 'H');
  const samples = [];

  if (kind === 'S') {
    const Gs = sphereChartGeom(chart, W, H, opts.peircePan || null, zoom);
    const texRad = 2.0 / dyeRes;
    const scaleAtCenter = Gs.chartId === 0 ? Gs.Rpx : Gs.chartId === 1 ? Gs.S * 0.5 : sphereScaleAt(Gs, peirceToS2(-Gs.ox, -Gs.oy));
    const centerPpt = texRad * Math.max(10, scaleAtCenter) * dpr;

    if (Gs.chartId === 0) {
      for (let iy = 0; iy < gridN; iy++) {
        const uy = -0.88 + (1.76 * iy) / (gridN - 1);
        for (let ix = 0; ix < gridN; ix++) {
          const ux = -0.88 + (1.76 * ix) / (gridN - 1);
          const r2 = ux * ux + uy * uy;
          if (r2 >= 0.92) continue;
          const sx = Gs.cx + ux * Gs.Rpx;
          const sy = Gs.cy - uy * Gs.Rpx;
          if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
          const p = [ux, uy, Math.sqrt(1 - r2)];
          samples.push({ sx, sy, ppt: texRad * sphereScaleAt(Gs, p) * dpr });
        }
      }
    } else {
      for (let iy = 0; iy < gridN; iy++) {
        const sy = ((iy + 0.5) / gridN) * H;
        for (let ix = 0; ix < gridN; ix++) {
          const sx = ((ix + 0.5) / gridN) * W;
          let p;
          if (Gs.chartId === 1) {
            const u = (sx - Gs.cx) / Gs.S;
            const v = -(sy - Gs.cy) / Gs.S;
            const r2 = u * u + v * v;
            const inv = 1 / (1 + r2);
            p = [2 * u * inv, 2 * v * inv, (1 - r2) * inv];
          } else {
            const u = (sx - Gs.cx) / Gs.S - Gs.ox;
            const v = -(sy - Gs.cy) / Gs.S - Gs.oy;
            p = peirceToS2(u, v);
          }
          samples.push({ sx, sy, ppt: texRad * sphereScaleAt(Gs, p) * dpr });
        }
      }
    }
    let worstPpt = centerPpt;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].ppt > worstPpt) worstPpt = samples[i].ppt;
    }
    return { centerPpt, worstPpt, samples };
  }

  if (kind === 'E') {
    const subtype = opts.subtype || euclidSubtype(domain) || 'wallpaper';
    const eMax = domain && domain.e1 && domain.e2
      ? Math.max(Math.hypot(domain.e1[0], domain.e1[1]), Math.hypot(domain.e2[0], domain.e2[1]))
      : 2.0;
    const Ge = euclidChartGeom(chart, W, H, {
      subtype,
      zoom,
      scaleE: opts.scaleE,
      cellScale: opts.cellScale || 1,
      riemannView: opts.riemannView,
      lpPanY: opts.lpPanY || 0,
    });
    if (opts.cx !== undefined) Ge.cx = opts.cx;
    if (opts.cy !== undefined) Ge.cy = opts.cy;
    if (opts.Rpx !== undefined) Ge.Rpx = opts.Rpx;
    const texWorld = eMax / dyeRes;

    let centerPpt;
    if (Ge.chartId === 3) {
      centerPpt = texWorld * (Ge.ringMid / Ge.ringKappa) * dpr;
    } else if (Ge.chartId === 4) {
      const rMid = Math.exp(Math.max(-10, Math.min(6, Ge.lpLogCenter)));
      centerPpt = texWorld * (Ge.lpScale / rMid) * dpr;
    } else {
      const centerUnp = unprojectEuclid(Ge, Ge.cx, Ge.cy);
      const centerScale = centerUnp ? euclidScaleAt(Ge, centerUnp.p) : Ge.originScale;
      centerPpt = texWorld * centerScale * dpr;
    }

    for (let iy = 0; iy < gridN; iy++) {
      const sy = ((iy + 0.5) / gridN) * H;
      for (let ix = 0; ix < gridN; ix++) {
        const sx = ((ix + 0.5) / gridN) * W;
        const unp = unprojectEuclid(Ge, sx, sy);
        if (!unp) continue;
        const sc = euclidScaleAt(Ge, unp.p);
        if (!(sc > 0)) continue;
        samples.push({ sx, sy, ppt: texWorld * sc * dpr });
      }
    }
    let worstPpt = centerPpt;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].ppt > worstPpt) worstPpt = samples[i].ppt;
    }
    return { centerPpt, worstPpt, samples };
  }

  // Hyperbolic ('H'): disc, uhp (including upper viewport y up to visible top), klein
  const uhpAngle = Number.isFinite(opts.uhpAngle) ? opts.uhpAngle : 0;
  const G = chartGeom(chart, W, H, uhpAngle, zoom);
  const dh = domain && domain.domHalf ? domain.domHalf : [0.96, 0.96];
  const maxDH = Math.max(dh[0], dh[1]);
  const texDisc = (2 * maxDH) / dyeRes;
  const M = opts.M || (opts.picToDom && opts.picToDom.M) || null;
  const walls = domain && Array.isArray(domain.walls) ? domain.walls : null;
  const maxFoldSteps = Number.isFinite(opts.maxFoldSteps) ? opts.maxFoldSteps : 24;

  const centerSy = G.chartId === 1 ? (G.y0 - G.S) : G.cy;
  const rawCenter = sampleHyperbolicPptAt(G.cx, centerSy, G, M, walls, maxFoldSteps, texDisc);
  const centerPpt = (rawCenter !== null ? rawCenter : (texDisc * 2 * G.originScale)) * dpr;

  if (G.chartId === 1) {
    // UHP: sample from visible top (y = 4 px) down to just above horizon (y0 - 4 px)
    const yTop = 4;
    const yBot = Math.max(yTop + 4, G.y0 - 4);
    for (let iy = 0; iy < gridN; iy++) {
      const sy = yTop + ((yBot - yTop) * iy) / (gridN - 1);
      for (let ix = 0; ix < gridN; ix++) {
        const sx = 8 + ((W - 16) * ix) / (gridN - 1);
        const val = sampleHyperbolicPptAt(sx, sy, G, M, walls, maxFoldSteps, texDisc);
        if (val !== null) samples.push({ sx, sy, ppt: val * dpr });
      }
    }
  } else {
    for (let iy = 0; iy < gridN; iy++) {
      const uy = -0.88 + (1.76 * iy) / (gridN - 1);
      for (let ix = 0; ix < gridN; ix++) {
        const ux = -0.88 + (1.76 * ix) / (gridN - 1);
        if (ux * ux + uy * uy >= 0.92) continue;
        const sx = G.cx + ux * G.Rpx;
        const sy = G.cy - uy * G.Rpx;
        if (sx < 0 || sx > W || sy < 0 || sy > H) continue;
        const val = sampleHyperbolicPptAt(sx, sy, G, M, walls, maxFoldSteps, texDisc);
        if (val !== null) samples.push({ sx, sy, ppt: val * dpr });
      }
    }
  }

  let worstPpt = centerPpt;
  for (let i = 0; i < samples.length; i++) {
    if (samples[i].ppt > worstPpt) worstPpt = samples[i].ppt;
  }
  return { centerPpt, worstPpt, samples };
}

/**
 * Compute zoom- and chart-normalized brush radius parameters so interactive Fluid/Jets strokes
 * retain consistent screen-space thickness across zoom levels and projections.
 */
export function computeBrushNormalization(zoom, domain, chart, opts = {}) {
  const z = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const baseRadius = Number.isFinite(opts.baseRadius) && opts.baseRadius > 0
    ? opts.baseRadius
    : (domain && Number.isFinite(domain.splatRadius) && domain.splatRadius > 0 ? domain.splatRadius : 0.12);
  const kind = domain && domain.kind ? domain.kind : 'H';
  let chartBoost = 1.0;
  if (kind === 'H' && chart === 'klein') chartBoost = 0.85;
  else if (kind === 'H' && chart === 'uhp') chartBoost = 0.92;
  else if (kind === 'S' && chart === 'peirce') chartBoost = 0.9;
  const scaleFactor = Math.max(0.18, Math.min(2.5, (1 / Math.pow(z, 0.7)) * chartBoost));
  const splatRadius = Math.max(0.015, Math.min(0.45, baseRadius * scaleFactor));
  const dyeRadius = Math.max(0.012, splatRadius * 0.82);
  return {
    zoom: z,
    chart: chart || (kind === 'E' ? 'plane' : kind === 'S' ? 'globe' : 'disc'),
    scaleFactor,
    splatRadius,
    dyeRadius,
  };
}
