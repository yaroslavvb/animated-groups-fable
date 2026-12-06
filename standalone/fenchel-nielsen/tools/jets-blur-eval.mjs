#!/usr/bin/env node
// jets-blur-eval.mjs — Comprehensive 402-view Jets blurriness & generative-vs-empirical fidelity evaluator.
//
// Evaluates the full linked orbifold union (158 orbifolds = 402 starting views) in live headless Chrome WebGL2
// (desktop 1280x800@2x and mobile 390x844@3x), computes full-viewport per-pixel generative Jacobian sampling maps
// (with exact folding, cusp patches, and r^2 >= 0.94 velocity dead zones) masked to live painted pixels, measures
// empirical rendered-image blur (local ESW, hfRatio, grad1, radially-averaged 2D PSD slope & -20 dB cutoff),
// classifies root causes & severity grades, runs warmup convergence checks, and generates 3-up visual evidence panels.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { FAMOUS } from '../src/famous-data.js';
import { CHIPS, ascii } from './jets-list.mjs';
import { makeModel, parseSignature, sigText } from '../src/model.js';
import { buildFluidDomain, picToDomMatrix, foldPoint } from '../src/fluid-domain.js';
import { chartGeom, defaultUhpAngle } from '../src/chart.js';
import { sphereChartGeom, peirceToS2 } from '../src/sphere-chart.js';
import { fromDisc, toDisc, apply, mul } from '../src/hyp.js';
import { CUSP_Y_MIN, CUSP_Y_MAX, CUSP_S_MIN, CUSP_S_MAX } from '../src/fluid-cusp-gl.js';
import {
  SPHERE_SIM_RES_DESKTOP,
  SPHERE_SIM_RES_PHONE,
  SPHERE_DYE_RES_DESKTOP,
  SPHERE_DYE_RES_PHONE,
} from '../src/fluid-sphere-gl.js';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');

const GRID_N = 128;
const CUSP_DYE_DESKTOP = [256, 512];
const CUSP_DYE_PHONE = [128, 256];
const CUSP_SIM_DESKTOP = [64, 256];
const CUSP_SIM_PHONE = [32, 128];

function resolveNodeDep(subpath) {
  const roots = [
    process.env.PLAYWRIGHT_MJS ? path.dirname(path.dirname(process.env.PLAYWRIGHT_MJS)) : '',
    path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules'),
    '/Users/solid/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules',
    '/Users/yaroslavvb/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules',
  ].filter(Boolean);
  for (const r of roots) {
    const cand = path.join(r, subpath);
    if (fs.existsSync(cand)) return cand;
  }
  return subpath;
}

const smoothstep = (edge0, edge1, x) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

const quantile = (sorted, q) => {
  if (!sorted || !sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)));
  return sorted[idx];
};

const roundN = (v, d = 4) => {
  if (!Number.isFinite(v)) return 0;
  const f = 10 ** d;
  return Math.round(v * f) / f;
};

/**
 * Extract `#k=` links from `docs/fenchel-nielsen-supported-surfaces.html` paired with enclosing table row family labels.
 */
function parseSupportedLinks(htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const out = new Map();
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html)) !== null) {
    const rowHtml = m[1];
    const tdMatch = rowHtml.match(/<td\b[^>]*>([\s\S]*?)<\/td>/i);
    const catText = tdMatch
      ? tdMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      : 'supported';
    const linkRe = /href="fenchel-nielsen-cut\.html#k=([^"]+)"/gi;
    let lm;
    while ((lm = linkRe.exec(rowHtml)) !== null) {
      const k = ascii(decodeURIComponent(lm[1]));
      if (!out.has(k)) out.set(k, catText);
    }
  }
  const allRe = /href="fenchel-nielsen-cut\.html#k=([^"]+)"/gi;
  let am;
  while ((am = allRe.exec(html)) !== null) {
    const k = ascii(decodeURIComponent(am[1]));
    if (!out.has(k)) out.set(k, 'supported');
  }
  return out;
}

/**
 * Build the deduplicated 158-orbifold union (`FAMOUS` 111 + `CHIPS` +6 + `supported-surfaces` +41)
 * and verify each constructs a valid model + fluid domain.
 */
export function buildOrbifoldUnion(supportedHtmlPath = path.join(REPO_ROOT, 'docs', 'fenchel-nielsen-supported-surfaces.html')) {
  const famMap = new Map();
  const list = [];

  for (const e of FAMOUS.entries) {
    const a = ascii(e.ascii);
    if (famMap.has(a)) continue;
    famMap.set(a, true);
    list.push({
      id: e.id,
      ascii: a,
      sig: e.sig,
      name: e.name,
      source: 'famous',
      category: `${e.cat}/${e.sub}`,
    });
  }

  for (const raw of CHIPS) {
    const a = ascii(raw);
    if (famMap.has(a)) continue;
    famMap.set(a, true);
    list.push({
      id: `chip-${a.replace(/[^a-z0-9]+/gi, '_')}`,
      ascii: a,
      sig: null,
      name: `Selector chip ${raw}`,
      source: 'chip',
      category: 'selector-chip',
    });
  }

  const supMap = parseSupportedLinks(supportedHtmlPath);
  for (const [a, cat] of supMap.entries()) {
    if (famMap.has(a)) continue;
    famMap.set(a, true);
    list.push({
      id: `sup-${a.replace(/[^a-z0-9]+/gi, '_')}`,
      ascii: a,
      sig: null,
      name: `Supported ${a}`,
      source: 'supported',
      category: cat,
    });
  }

  const validated = [];
  const invalid = [];
  for (const item of list) {
    try {
      const parsed = parseSignature(item.ascii);
      const model = makeModel(parsed);
      const domain = buildFluidDomain(model);
      if (!domain) {
        invalid.push({ ascii: item.ascii, reason: 'buildFluidDomain returned null' });
        continue;
      }
      const sig = item.sig || sigText(model);
      const subtype = domain.kind === 'H'
        ? 'hyperbolic'
        : domain.kind === 'S'
          ? 'spherical'
          : domain.rosette
            ? 'rosette'
            : domain.frieze
              ? 'frieze'
              : 'wallpaper';
      const charts = domain.kind === 'H'
        ? ['disc', 'uhp', 'klein']
        : domain.kind === 'S'
          ? ['globe', 'stereo', 'peirce']
          : [subtype === 'rosette' ? 'rosette' : subtype === 'frieze' ? 'frieze' : 'plane'];
      validated.push({
        ...item,
        sig,
        kind: domain.kind,
        subtype,
        charts,
        hasCusp: !!(domain.cusps && domain.cusps.length),
        hasFunnel: !!((model.st && model.st.F > 0) || (model.st && model.st.halfFunnels > 0) || (model.st && model.st.elementary)),
        groupOrder: domain.kind === 'S' ? ((domain.group && domain.group.length) || 1) : (domain.syms ? domain.syms.length : 1),
      });
    } catch (err) {
      invalid.push({ ascii: item.ascii, reason: err.message });
    }
  }
  return { orbifolds: validated, invalid };
}

/**
 * Expand the 158 orbifolds into all 402 starting views (`H`: 3 charts, `S`: 3 charts, `E`: 1 chart).
 */
export function expandStartingViews(orbifolds) {
  const views = [];
  for (const o of orbifolds) {
    for (const chart of o.charts) {
      views.push({
        viewId: `${o.ascii}/${chart}`,
        id: o.id,
        ascii: o.ascii,
        sig: o.sig,
        name: o.name,
        source: o.source,
        category: o.category,
        kind: o.kind,
        subtype: o.subtype,
        chart,
        hasCusp: o.hasCusp,
        hasFunnel: o.hasFunnel,
        groupOrder: o.groupOrder,
      });
    }
  }
  return views;
}

/**
 * Singular values of a 2x2 matrix [[a, b], [c, d]]: returns `[sigmaMax, sigmaMin]` (>= 0).
 */
function svd2x2(a, b, c, d) {
  const s1 = a * a + b * b + c * c + d * d;
  const det = a * d - b * c;
  const disc = Math.sqrt(Math.max(0, s1 * s1 - 4 * det * det));
  const l1 = 0.5 * (s1 + disc);
  const l2 = Math.max(0, 0.5 * (s1 - disc));
  return [Math.sqrt(l1), Math.sqrt(l2)];
}

/**
 * Convert Jacobian `J = d(texel) / d(phys_px)` into physical pixels per texel `[pptMax, pptMin, pptIso, anisotropy]`.
 */
function jacobianToPpt(dux, duy, dvx, dvy) {
  const [s1, s2] = svd2x2(dux, duy, dvx, dvy);
  const eps = 1e-6;
  const pptMax = 1 / Math.max(eps, s2);
  const pptMin = 1 / Math.max(eps, s1);
  const pptIso = Math.sqrt(pptMax * pptMin);
  const anisotropy = pptMax / Math.max(eps, pptMin);
  return { pptMax, pptMin, pptIso, anisotropy };
}

function screenToQPicJS(G, x, y) {
  if (G.chartId === 1) {
    const u = (x - G.cx) / G.S;
    const v = Math.max(0.002, (G.y0 - y) / G.S);
    const r2 = u * u + v * v;
    const rx = u / v;
    const ry = (r2 - 1) / (2 * v);
    const pz = (r2 + 1) / (2 * v);
    return [G.cosA * rx + G.sinA * ry, -G.sinA * rx + G.cosA * ry, pz];
  }
  if (G.chartId === 2) {
    let kx = (x - G.cx) / G.Rpx;
    let ky = -(y - G.cy) / G.Rpx;
    let r2 = kx * kx + ky * ky;
    if (r2 >= 0.9995) {
      const s = Math.sqrt(0.9995 / r2);
      kx *= s;
      ky *= s;
      r2 = 0.9995;
    }
    const pz = 1 / Math.sqrt(Math.max(1e-4, 1 - r2));
    return [kx * pz, ky * pz, pz];
  }
  let zx = (x - G.cx) / G.Rpx;
  let zy = -(y - G.cy) / G.Rpx;
  const r2 = zx * zx + zy * zy;
  if (r2 >= 0.9995) {
    const s = Math.sqrt(0.9995 / r2);
    zx *= s;
    zy *= s;
  }
  return fromDisc(zx, zy);
}

function screenToWorldS(Gs, V, x, y) {
  let pScreen;
  if (Gs.chartId === 0) {
    let ux = (x - Gs.cx) / Gs.Rpx;
    let vy = -(y - Gs.cy) / Gs.Rpx;
    let r2 = ux * ux + vy * vy;
    if (r2 >= 0.9999) {
      const s = Math.sqrt(0.9999 / r2);
      ux *= s;
      vy *= s;
      r2 = 0.9999;
    }
    pScreen = [ux, vy, Math.sqrt(Math.max(0, 1 - r2))];
  } else if (Gs.chartId === 1) {
    const ux = (x - Gs.cx) / Gs.S;
    const vy = -(y - Gs.cy) / Gs.S;
    const r2 = ux * ux + vy * vy;
    const inv = 1 / (1 + r2);
    pScreen = [2 * ux * inv, 2 * vy * inv, (1 - r2) * inv];
  } else {
    const ux = (x - Gs.cx) / Gs.S - Gs.ox;
    const vy = -(y - Gs.cy) / Gs.S - Gs.oy;
    pScreen = peirceToS2(ux, vy);
  }
  const wx = V[0] * pScreen[0] + V[1] * pScreen[1] + V[2] * pScreen[2];
  const wy = V[3] * pScreen[0] + V[4] * pScreen[1] + V[5] * pScreen[2];
  const wz = V[6] * pScreen[0] + V[7] * pScreen[1] + V[8] * pScreen[2];
  const n = Math.hypot(wx, wy, wz) || 1;
  return [wx / n, wy / n, wz / n];
}

function cubeUvOnAxis(p, ax, sgn) {
  const denom = Math.max(1e-4, sgn * p[ax]);
  const u = (ax === 0 ? p[1] : p[0]) / denom;
  const v = (ax === 2 ? p[1] : p[2]) / denom;
  return [0.5 * (u + 1), 0.5 * (v + 1)];
}

/**
 * Evaluate the full-viewport `128x128` generative Jacobian sampling map for any view.
 * When `paintedGrid` (Uint8Array of length `128*128`) is provided, masks metrics strictly to painted pixels;
 * otherwise masks to all valid chart pixels (used for the 402-view analytic mobile sweep).
 */
export function evaluateGenerativeMap(viewSpec, runtime = {}) {
  const parsed = parseSignature(viewSpec.ascii);
  const model = makeModel(parsed);
  const domain = buildFluidDomain(model);
  const picToDom = picToDomMatrix(model, domain);

  const isPhone = !!runtime.isPhone;
  const W = runtime.W_css || (isPhone ? 368 : 798);
  const H = runtime.H_css || (isPhone ? 368 : 623);
  const wPhys = runtime.W_phys || (isPhone ? 736 : Math.round(W * 2));
  const hPhys = runtime.H_phys || (isPhone ? 736 : Math.round(H * 2));
  const pxPerCssX = wPhys / W;
  const pxPerCssY = hPhys / H;
  const zoom = runtime.zoom || 1;
  const uhpAngle = Number.isFinite(runtime.uhpAngle) ? runtime.uhpAngle : (viewSpec.chart === 'uhp' ? defaultUhpAngle(model) : 0);

  const dyeRes = runtime.dyeRes || (domain.kind === 'S'
    ? 2 * (isPhone ? SPHERE_DYE_RES_PHONE : SPHERE_DYE_RES_DESKTOP)
    : domain.kind === 'E'
      ? (isPhone ? (domain.frieze ? 256 : 384) : 512)
      : (() => {
        if (isPhone) return 256;
        const dh = domain.domHalf || [domain.rBox || 0.96, domain.rBox || 0.96];
        const maxH = Math.max(dh[0], dh[1]);
        return ((viewSpec.chart === 'klein' && maxH >= 0.72) || (viewSpec.chart === 'uhp' && maxH >= 0.85)) ? 1024 : 512;
      })());
  const simRes = runtime.simRes || (domain.kind === 'S'
    ? (viewSpec.groupOrder >= 24 ? (isPhone ? 96 : 160) : (isPhone ? SPHERE_SIM_RES_PHONE : SPHERE_SIM_RES_DESKTOP))
    : (isPhone ? 128 : 160));
  const sphereDyeFaceRes = runtime.sphereDyeFaceRes || (domain.kind === 'S' ? Math.round(dyeRes / 2) : null);
  const sphereSimFaceRes = runtime.sphereSimFaceRes || (domain.kind === 'S' ? simRes : null);
  const domCenter = runtime.domCenter || domain.domCenter || [0, 0];
  const domHalf = runtime.domHalf || domain.domHalf || [domain.rBox || 0.96, domain.rBox || 0.96];
  const maxFoldSteps = isPhone ? 28 : 40;

  const [cuspDyeW, cuspDyeH] = isPhone ? CUSP_DYE_PHONE : CUSP_DYE_DESKTOP;
  const [cuspSimW, cuspSimH] = isPhone ? CUSP_SIM_PHONE : CUSP_SIM_DESKTOP;
  const cusps = (domain.kind === 'H' && Array.isArray(domain.cusps)) ? domain.cusps.slice(0, 4) : [];

  const G = domain.kind === 'H' ? chartGeom(viewSpec.chart, W, H, uhpAngle, zoom) : chartGeom('disc', W, H, 0, zoom);
  const Gs = domain.kind === 'S' ? sphereChartGeom(viewSpec.chart, W, H, picToDom.peircePan, zoom) : null;
  const scaleE = G.Rpx / 2.35;

  const epsPhys = 0.25;
  const dxCss = epsPhys / pxPerCssX;
  const dyCss = epsPhys / pxPerCssY;
  const inv2Eps = 1 / (2 * epsPhys);

  const paintedGrid = runtime.paintedGrid || null;
  const nCells = GRID_N * GRID_N;
  const cellCat = new Uint8Array(nCells); // 0=outside/unpainted, 1=crisp, 2=soft, 3=blurry, 4=severe/dead
  const cellDyePpt = new Float32Array(nCells);

  const dyePpts = [];
  const simPpts = [];
  const anisos = [];
  let validCount = 0;
  let maskedCount = 0;
  let genBlurry = 0;
  let genSevere = 0;
  let dyeBlurry = 0;
  let simBlurry = 0;
  let deadPainted = 0;
  let anisoSevere = 0;
  let msCascadeCnt = 0;
  let cuspCovCnt = 0;

  const evalPoint = (x, y) => {
    if (domain.kind === 'H') {
      if (G.chartId === 1) {
        if (!((G.y0 - y) / G.S > 0.004)) return null;
      } else {
        const ux = (x - G.cx) / G.Rpx;
        const vy = -(y - G.cy) / G.Rpx;
        if (!(ux * ux + vy * vy < 0.9985)) return null;
      }
      const qPic0 = screenToQPicJS(G, x, y);
      const q0 = apply(picToDom.M, qPic0);
      const foldRes = foldPoint(domain, q0, maxFoldSteps);
      const T = mul(foldRes.M, picToDom.M);
      const zDom = toDisc(foldRes.q);
      const r2Dom = zDom[0] * zDom[0] + zDom[1] * zDom[1];

      const uvAt = (xx, yy) => {
        const qp = screenToQPicJS(G, xx, yy);
        const q = apply(T, qp);
        q[2] = Math.hypot(1, q[0], q[1]);
        const z = toDisc(q);
        return [
          (z[0] - domCenter[0]) / (2 * domHalf[0]) + 0.5,
          (z[1] - domCenter[1]) / (2 * domHalf[1]) + 0.5,
        ];
      };
      const uvL = uvAt(x - dxCss, y);
      const uvR = uvAt(x + dxCss, y);
      const uvT = uvAt(x, y - dyCss);
      const uvB = uvAt(x, y + dyCss);
      const dudx = (uvR[0] - uvL[0]) * inv2Eps;
      const dudy = (uvB[0] - uvT[0]) * inv2Eps;
      const dvx = (uvR[1] - uvL[1]) * inv2Eps;
      const dvy = (uvB[1] - uvT[1]) * inv2Eps;

      const baseDye = jacobianToPpt(dudx * dyeRes, dudy * dyeRes, dvx * dyeRes, dvy * dyeRes);
      const baseSim = jacobianToPpt(dudx * simRes, dudy * simRes, dvx * simRes, dvy * simRes);

      let wCusp = 0;
      let bestC = -1;
      let bestS = -1e9;
      for (let c = 0; c < cusps.length; c++) {
        const pl = apply(cusps[c].Finv, foldRes.q);
        const den = pl[1] + pl[2];
        if (den > 1e-6) {
          const s = Math.log(1 / den);
          if (s > bestS) {
            bestS = s;
            bestC = c;
          }
        }
      }

      let dyePptMax = baseDye.pptMax;
      let dyePptIso = baseDye.pptIso;
      let simPptMax = baseSim.pptMax;
      let anisotropy = baseDye.anisotropy;
      let cuspCovered = false;

      if (bestC >= 0 && bestS > 0.60) {
        wCusp = smoothstep(0.60, 0.95, bestS);
        cuspCovered = wCusp >= 0.5;
        const Finv = cusps[bestC].Finv;
        const cuspAt = (xx, yy) => {
          const qp = screenToQPicJS(G, xx, yy);
          const q = apply(T, qp);
          q[2] = Math.hypot(1, q[0], q[1]);
          const pl = apply(Finv, q);
          const yc = 1 / Math.max(1e-6, pl[1] + pl[2]);
          const sc = Math.log(yc);
          const xc = pl[0] * yc;
          return [
            xc,
            (sc - CUSP_S_MIN) / (CUSP_S_MAX - CUSP_S_MIN),
            (yc - CUSP_Y_MIN) / (CUSP_Y_MAX - CUSP_Y_MIN),
            yc,
          ];
        };
        const cL = cuspAt(x - dxCss, y);
        const cR = cuspAt(x + dxCss, y);
        const cT = cuspAt(x, y - dyCss);
        const cB = cuspAt(x, y + dyCss);
        const cdx = (cR[0] - cL[0]) * inv2Eps;
        const cdy = (cB[0] - cT[0]) * inv2Eps;
        const csdx = (cR[1] - cL[1]) * inv2Eps;
        const csdy = (cB[1] - cT[1]) * inv2Eps;
        const cuspDye = jacobianToPpt(cdx * cuspDyeW, cdy * cuspDyeW, csdx * cuspDyeH, csdy * cuspDyeH);

        let cuspSimMax;
        if (Math.exp(bestS) <= CUSP_Y_MAX) {
          const cydx = (cR[2] - cL[2]) * inv2Eps;
          const cydy = (cB[2] - cT[2]) * inv2Eps;
          cuspSimMax = jacobianToPpt(cdx * cuspSimW, cdy * cuspSimW, cydx * cuspSimH, cydy * cuspSimH).pptMax;
        } else {
          // Deep cusp tip (y > 4.8) has zero velocity advection and relies on gentle well seep
          cuspSimMax = baseSim.pptMax * (1 - wCusp);
        }

        dyePptMax = (1 - wCusp) * baseDye.pptMax + wCusp * cuspDye.pptMax;
        dyePptIso = (1 - wCusp) * baseDye.pptIso + wCusp * cuspDye.pptIso;
        simPptMax = (1 - wCusp) * baseSim.pptMax + wCusp * cuspSimMax;
        anisotropy = (1 - wCusp) * baseDye.anisotropy + wCusp * cuspDye.anisotropy;
      }

      const deadZone = (wCusp < 0.5) && (r2Dom >= 0.94);
      const msCascadeActive = dyePptMax > 1.35;
      return { dyePptMax, dyePptIso, simPptMax, anisotropy, deadZone, cuspCovered, msCascadeActive };
    }

    if (domain.kind === 'S') {
      if (Gs.chartId === 0) {
        const ux = (x - Gs.cx) / Gs.Rpx;
        const vy = -(y - Gs.cy) / Gs.Rpx;
        if (!(ux * ux + vy * vy < 0.999)) return null;
      }
      const p0 = screenToWorldS(Gs, picToDom.view, x, y);
      const ax = Math.abs(p0[0]) >= Math.abs(p0[1]) && Math.abs(p0[0]) >= Math.abs(p0[2])
        ? 0
        : (Math.abs(p0[1]) >= Math.abs(p0[2]) ? 1 : 2);
      const sgn = p0[ax] >= 0 ? 1 : -1;
      const uvL = cubeUvOnAxis(screenToWorldS(Gs, picToDom.view, x - dxCss, y), ax, sgn);
      const uvR = cubeUvOnAxis(screenToWorldS(Gs, picToDom.view, x + dxCss, y), ax, sgn);
      const uvT = cubeUvOnAxis(screenToWorldS(Gs, picToDom.view, x, y - dyCss), ax, sgn);
      const uvB = cubeUvOnAxis(screenToWorldS(Gs, picToDom.view, x, y + dyCss), ax, sgn);
      const dudx = (uvR[0] - uvL[0]) * inv2Eps;
      const dudy = (uvB[0] - uvT[0]) * inv2Eps;
      const dvx = (uvR[1] - uvL[1]) * inv2Eps;
      const dvy = (uvB[1] - uvT[1]) * inv2Eps;
      const dye = jacobianToPpt(dudx * sphereDyeFaceRes, dudy * sphereDyeFaceRes, dvx * sphereDyeFaceRes, dvy * sphereDyeFaceRes);
      const sim = jacobianToPpt(dudx * sphereSimFaceRes, dudy * sphereSimFaceRes, dvx * sphereSimFaceRes, dvy * sphereSimFaceRes);
      return {
        dyePptMax: dye.pptMax,
        dyePptIso: dye.pptIso,
        simPptMax: sim.pptMax,
        anisotropy: dye.anisotropy,
        deadZone: false,
        cuspCovered: false,
        msCascadeActive: false,
      };
    }

    // Euclidean ('E': wallpaper, frieze, rosette)
    const Vi = picToDom.Vi;
    const uvAtE = (xx, yy) => {
      const wpx = (xx - G.cx) / scaleE;
      const wpy = -(yy - G.cy) / scaleE;
      const xm0 = Vi[0] * wpx + Vi[1] * wpy + Vi[2];
      const xm1 = Vi[3] * wpx + Vi[4] * wpy + Vi[5];
      const u = domain.inv[0] * xm0 + domain.inv[1] * xm1;
      const v = domain.inv[2] * xm0 + domain.inv[3] * xm1 + (domain.frieze ? 0.5 : 0);
      return [u, v, xm0, xm1];
    };
    const cE = uvAtE(x, y);
    if (domain.frieze && Math.abs(cE[3]) > domain.stripHalf) return null;
    if (domain.rosette) {
      if (Math.max(Math.abs(cE[0] - 0.5), Math.abs(cE[1] - 0.5)) >= 0.5) return null;
      if (Math.hypot(cE[0] - 0.5, cE[1] - 0.5) >= 0.5 * domain.rosette.rim) return null;
    }
    const eL = uvAtE(x - dxCss, y);
    const eR = uvAtE(x + dxCss, y);
    const eT = uvAtE(x, y - dyCss);
    const eB = uvAtE(x, y + dyCss);
    const dudx = (eR[0] - eL[0]) * inv2Eps;
    const dudy = (eB[0] - eT[0]) * inv2Eps;
    const dvx = (eR[1] - eL[1]) * inv2Eps;
    const dvy = (eB[1] - eT[1]) * inv2Eps;
    const dye = jacobianToPpt(dudx * dyeRes, dudy * dyeRes, dvx * dyeRes, dvy * dyeRes);
    const sim = jacobianToPpt(dudx * simRes, dudy * simRes, dvx * simRes, dvy * simRes);
    return {
      dyePptMax: dye.pptMax,
      dyePptIso: dye.pptIso,
      simPptMax: sim.pptMax,
      anisotropy: dye.anisotropy,
      deadZone: false,
      cuspCovered: false,
      msCascadeActive: dye.pptMax > 1.35 && !domain.rosette,
    };
  };

  for (let gy = 0; gy < GRID_N; gy++) {
    const y = ((gy + 0.5) / GRID_N) * H;
    for (let gx = 0; gx < GRID_N; gx++) {
      const x = ((gx + 0.5) / GRID_N) * W;
      const idx = gy * GRID_N + gx;
      const res = evalPoint(x, y);
      if (!res) continue;
      validCount++;
      if (paintedGrid && !paintedGrid[idx]) continue;
      maskedCount++;
      dyePpts.push(res.dyePptMax);
      simPpts.push(res.simPptMax);
      anisos.push(res.anisotropy);
      cellDyePpt[idx] = res.dyePptMax;

      const isSevere = res.dyePptMax > 4.5 || res.simPptMax > 16.0 || res.deadZone;
      const isBlurry = res.dyePptMax > 2.5 || res.simPptMax > 10.0 || res.deadZone;
      const isSoft = res.dyePptMax > 1.5 || res.simPptMax > 6.5;

      if (isBlurry) genBlurry++;
      if (isSevere) genSevere++;
      if (res.dyePptMax > 2.5) dyeBlurry++;
      if (res.simPptMax > 10.0) simBlurry++;
      if (res.deadZone) deadPainted++;
      if (res.anisotropy > 2.5) anisoSevere++;
      if (res.msCascadeActive) msCascadeCnt++;
      if (res.cuspCovered) cuspCovCnt++;

      cellCat[idx] = isSevere ? 4 : isBlurry ? 3 : isSoft ? 2 : 1;
    }
  }

  const centerRes = evalPoint(W * 0.5, H * 0.5);
  dyePpts.sort((a, b) => a - b);
  simPpts.sort((a, b) => a - b);
  anisos.sort((a, b) => a - b);

  let fundSimCells;
  if (domain.kind === 'S') {
    const gOrder = (domain.group && domain.group.length) || 1;
    const tileDiamRad = Math.sqrt((4 * Math.PI) / Math.max(1, gOrder));
    fundSimCells = tileDiamRad / (2.0 / sphereSimFaceRes);
  } else if (domain.kind === 'H') {
    const hMax = Math.max(domHalf[0], domHalf[1]);
    const hMin = Math.min(domHalf[0], domHalf[1]);
    fundSimCells = simRes * (hMin / Math.max(0.01, hMax));
  } else {
    fundSimCells = simRes;
  }

  const denom = Math.max(1, maskedCount);
  return {
    dyeRes,
    simRes,
    sphereDyeFaceRes,
    sphereSimFaceRes,
    domCenter: domain.kind === 'H' ? [roundN(domCenter[0], 4), roundN(domCenter[1], 4)] : null,
    domHalf: domain.kind === 'H' ? [roundN(domHalf[0], 4), roundN(domHalf[1], 4)] : null,
    cuspCount: cusps.length,
    validGridFrac: roundN(validCount / nCells, 4),
    genBlurryFrac: roundN(genBlurry / denom, 4),
    genSevereFrac: roundN(genSevere / denom, 4),
    dyeBlurryFrac: roundN(dyeBlurry / denom, 4),
    simBlurryFrac: roundN(simBlurry / denom, 4),
    deadPaintedFrac: roundN(deadPainted / denom, 4),
    anisoSevereFrac: roundN(anisoSevere / denom, 4),
    msCascadeFrac: roundN(msCascadeCnt / denom, 4),
    cuspCoveredFrac: roundN(cuspCovCnt / denom, 4),
    dyePptP50: roundN(quantile(dyePpts, 0.5), 3),
    dyePptP90: roundN(quantile(dyePpts, 0.9), 3),
    dyePptP99: roundN(quantile(dyePpts, 0.99), 3),
    dyePptCenter: roundN(centerRes ? centerRes.dyePptMax : 0, 3),
    simPptP50: roundN(quantile(simPpts, 0.5), 2),
    simPptP90: roundN(quantile(simPpts, 0.9), 2),
    anisoP90: roundN(quantile(anisos, 0.9), 3),
    fundSimCells: roundN(fundSimCells, 1),
    cellCat,
    cellDyePpt,
  };
}

/**
 * In-place 1D radix-2 Cooley–Tukey FFT (`dir = 1` forward, `-1` inverse).
 */
function fft1d(re, im, n, dir = 1) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (dir * -2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let uRe = 1;
      let uIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const a = i + j;
        const b = a + half;
        const tRe = re[b] * uRe - im[b] * uIm;
        const tIm = re[b] * uIm + im[b] * uRe;
        re[b] = re[a] - tRe;
        im[b] = im[a] - tIm;
        re[a] += tRe;
        im[a] += tIm;
        const nextRe = uRe * wRe - uIm * wIm;
        uIm = uRe * wIm + uIm * wRe;
        uRe = nextRe;
      }
    }
  }
}

/**
 * Compute 2D radially averaged `PSD(k)` over `k in [1/16, 1/2]` cyc/px on a `256x256` luminance patch:
 * returns `{ psdSlope, lambdaCutoffPx }`.
 */
export function computeRadiallyAveragedPsd(patchLum, N = 256) {
  const re = new Float64Array(N * N);
  const im = new Float64Array(N * N);
  let mean = 0;
  for (let i = 0; i < N * N; i++) mean += patchLum[i];
  mean /= N * N;

  const hann = new Float64Array(N);
  for (let i = 0; i < N; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
  for (let y = 0; y < N; y++) {
    const wy = hann[y];
    const row = y * N;
    for (let x = 0; x < N; x++) {
      re[row + x] = (patchLum[row + x] - mean) * wy * hann[x];
    }
  }

  const rowRe = new Float64Array(N);
  const rowIm = new Float64Array(N);
  for (let y = 0; y < N; y++) {
    const off = y * N;
    rowRe.set(re.subarray(off, off + N));
    rowIm.fill(0);
    fft1d(rowRe, rowIm, N, 1);
    re.set(rowRe, off);
    im.set(rowIm, off);
  }
  const colRe = new Float64Array(N);
  const colIm = new Float64Array(N);
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) {
      colRe[y] = re[y * N + x];
      colIm[y] = im[y * N + x];
    }
    fft1d(colRe, colIm, N, 1);
    for (let y = 0; y < N; y++) {
      re[y * N + x] = colRe[y];
      im[y * N + x] = colIm[y];
    }
  }

  const nBins = 24;
  const kMin = 1 / 16;
  const kMax = 0.5;
  const logKMin = Math.log10(kMin);
  const logKMax = Math.log10(kMax);
  const binSum = new Float64Array(nBins);
  const binCnt = new Int32Array(nBins);

  for (let ky = 0; ky < N; ky++) {
    const fy = ky <= N / 2 ? ky : ky - N;
    const row = ky * N;
    for (let kx = 0; kx < N; kx++) {
      const fx = kx <= N / 2 ? kx : kx - N;
      const k = Math.hypot(fx, fy) / N;
      if (k < kMin || k > kMax) continue;
      const b = Math.min(nBins - 1, Math.floor(((Math.log10(k) - logKMin) / (logKMax - logKMin)) * nBins));
      const pwr = re[row + kx] * re[row + kx] + im[row + kx] * im[row + kx];
      binSum[b] += pwr;
      binCnt[b]++;
    }
  }

  const pts = [];
  for (let b = 0; b < nBins; b++) {
    if (!binCnt[b] || !(binSum[b] > 0)) continue;
    const lk = logKMin + ((b + 0.5) / nBins) * (logKMax - logKMin);
    const lp = Math.log10(binSum[b] / binCnt[b]);
    pts.push({ lk, k: 10 ** lk, p: binSum[b] / binCnt[b], lp });
  }

  let psdSlope = 0;
  let lambdaCutoffPx = 2.0;
  if (pts.length >= 3) {
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const pt of pts) {
      sx += pt.lk;
      sy += pt.lp;
      sxx += pt.lk * pt.lk;
      sxy += pt.lk * pt.lp;
    }
    const n = pts.length;
    const den = n * sxx - sx * sx;
    if (Math.abs(den) > 1e-12) psdSlope = (n * sxy - sx * sy) / den;

    const pRef = pts[0].p;
    const target = pRef * 0.01; // -20 dB power drop
    let found = false;
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].p <= target) {
        const dbPrev = 10 * Math.log10(Math.max(1e-20, pts[i - 1].p / pRef));
        const dbCur = 10 * Math.log10(Math.max(1e-20, pts[i].p / pRef));
        const frac = (dbPrev - (-20)) / Math.max(1e-6, dbPrev - dbCur);
        const lkCut = pts[i - 1].lk + Math.max(0, Math.min(1, frac)) * (pts[i].lk - pts[i - 1].lk);
        lambdaCutoffPx = 1 / (10 ** lkCut);
        found = true;
        break;
      }
    }
    if (!found) {
      // Extrapolate via fitted slope if rolloff doesn't hit -20 dB inside [1/16, 1/2]
      if (psdSlope < -0.25) {
        const lkCut = pts[0].lk - 2.0 / psdSlope;
        lambdaCutoffPx = Math.max(2.0, Math.min(16.0, 1 / (10 ** lkCut)));
      } else {
        lambdaCutoffPx = 2.0;
      }
    }
  }
  return { psdSlope: roundN(psdSlope, 3), lambdaCutoffPx: roundN(lambdaCutoffPx, 2) };
}

/**
 * Classify `grade` (`severe` | `blurry` | `soft` | `crisp`) and primary `rootCause`
 * from generative + empirical metrics.
 */
export function classifyRootCauseAndGrade(view, gen, emp) {
  const { kind, subtype, chart, hasFunnel } = view;
  const isSevere = gen.genSevereFrac >= 0.25
    || gen.dyePptP90 >= 4.5
    || gen.deadPaintedFrac >= 0.12
    || (kind === 'S' && gen.fundSimCells < 26)
    || (gen.genBlurryFrac >= 0.50 && gen.simPptP90 >= 14.0);

  const isBlurry = !isSevere && (
    gen.genBlurryFrac >= 0.20
    || gen.dyePptP90 >= 2.5
    || gen.simPptP90 >= 10.0
    || gen.deadPaintedFrac >= 0.03
    || (kind === 'S' && gen.fundSimCells < 42)
  );

  const isSoft = !isSevere && !isBlurry && (
    gen.genBlurryFrac >= 0.03
    || gen.dyePptP90 >= 1.7
    || gen.simPptP90 >= 6.8
    || (kind === 'S' && gen.fundSimCells < 60)
    || (emp && emp.eswP50 >= 2.8)
  );

  const grade = isSevere ? 'severe' : isBlurry ? 'blurry' : isSoft ? 'soft' : 'crisp';

  let rootCause = 'sharp-native';
  if (grade !== 'crisp') {
    if (subtype === 'rosette') rootCause = 'rosette-oversized-box';
    else if (subtype === 'frieze') rootCause = 'frieze-stretch';
    else if (subtype === 'wallpaper') rootCause = 'wallpaper-wide-cell';
    else if (kind === 'S') {
      if (chart === 'peirce' && (gen.dyeBlurryFrac >= 0.03 || gen.dyePptP90 >= 2.2)) {
        rootCause = 'peirce-branch-singularity';
      } else if (chart === 'stereo' && (gen.dyeBlurryFrac >= 0.05 || gen.dyePptP90 >= 2.2)) {
        rootCause = 'stereo-outer-magnification';
      } else if (gen.fundSimCells < 60) {
        rootCause = 'sphere-high-order-sim-starvation';
      } else if (chart === 'peirce') {
        rootCause = 'peirce-branch-singularity';
      } else if (chart === 'stereo') {
        rootCause = 'stereo-outer-magnification';
      } else {
        rootCause = 'sphere-high-order-sim-starvation';
      }
    } else {
      if (chart === 'klein') rootCause = 'klein-2x-stretch';
      else if (chart === 'uhp') rootCause = 'uhp-vertical-stretch';
      else if (hasFunnel) rootCause = 'funnel-rim-stretch';
      else rootCause = 'hyp-rim-compression-deadzone';
    }
  }

  return { grade, rootCause };
}

/**
 * In-browser evaluator run inside `page.evaluate`: reads raw `gl.readPixels` from `#stage2 canvas.fluid-gl`
 * (zero vector overlay contamination), computes empirical blur (`grad1Mean`, `hfRatioMean`, `eswP50`, `eswP90`,
 * `empBlurryFrac`), extracts `128x128` painted mask, and returns a `256x256` luminance crop for PSD.
 */
function inBrowserMeasure(captureFullRgba = false) {
  const st2 = document.getElementById('stage2');
  const rect = st2.getBoundingClientRect();
  const glc = st2.querySelector('canvas.fluid-gl');
  const gl = glc.getContext('webgl2');
  const w = glc.width;
  const h = glc.height;
  const raw = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);

  const n = w * h;
  const lum = new Float32Array(n);
  const valid = new Uint8Array(n);
  const painted = new Uint8Array(n);
  let validCnt = 0;
  let paintedCnt = 0;
  let sumX = 0;
  let sumY = 0;

  for (let y = 0; y < h; y++) {
    const srcRow = (h - 1 - y) * w * 4;
    const dstRow = y * w;
    for (let x = 0; x < w; x++) {
      const p = srcRow + x * 4;
      const a = raw[p + 3];
      if (a > 128) {
        const r = raw[p];
        const g = raw[p + 1];
        const b = raw[p + 2];
        lum[dstRow + x] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        valid[dstRow + x] = 1;
        validCnt++;
        if (Math.max(r, g, b) > 28) {
          painted[dstRow + x] = 1;
          paintedCnt++;
          sumX += x;
          sumY += y;
        }
      }
    }
  }

  const grad1 = new Float32Array(n);
  const absL1 = new Float32Array(n);
  const absL4 = new Float32Array(n);
  let gradSum = 0;
  let l1Sum = 0;
  let l4Sum = 0;
  let stencilCnt = 0;

  for (let y = 4; y < h - 4; y++) {
    const row = y * w;
    for (let x = 4; x < w - 4; x++) {
      const i = row + x;
      if (!valid[i]) continue;
      const c = lum[i];
      const g = Math.hypot(lum[i + 1] - c, lum[i + w] - c);
      grad1[i] = g;
      if (valid[i - 4] && valid[i + 4] && valid[i - 4 * w] && valid[i + 4 * w]) {
        const l1 = Math.abs(4 * c - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w]);
        const l4 = Math.abs(4 * c - lum[i - 4] - lum[i + 4] - lum[i - 4 * w] - lum[i + 4 * w]);
        absL1[i] = l1;
        absL4[i] = l4;
        if (painted[i]) {
          gradSum += g;
          l1Sum += l1;
          l4Sum += l4;
          stencilCnt++;
        }
      }
    }
  }

  const pw = w + 1;
  const pref1 = new Float64Array(pw * (h + 1));
  const pref4 = new Float64Array(pw * (h + 1));
  for (let y = 0; y < h; y++) {
    let r1 = 0;
    let r4 = 0;
    const row = y * w;
    const pRow = (y + 1) * pw;
    const prevRow = y * pw;
    for (let x = 0; x < w; x++) {
      r1 += absL1[row + x];
      r4 += absL4[row + x];
      pref1[pRow + x + 1] = pref1[prevRow + x + 1] + r1;
      pref4[pRow + x + 1] = pref4[prevRow + x + 1] + r4;
    }
  }

  const eswVals = [];
  let empBlurry = 0;
  let empTotal = 0;
  for (let y = 6; y < h - 6; y += 2) {
    const row = y * w;
    for (let x = 6; x < w - 6; x += 2) {
      const i = row + x;
      if (!painted[i]) continue;
      if (!(valid[i - 4] && valid[i + 4] && valid[i - 4 * w] && valid[i + 4 * w])) continue;
      const x0 = x - 4;
      const x1 = x + 5;
      const y0 = y - 4;
      const y1 = y + 5;
      const s1 = pref1[y1 * pw + x1] - pref1[y0 * pw + x1] - pref1[y1 * pw + x0] + pref1[y0 * pw + x0];
      const s4 = pref4[y1 * pw + x1] - pref4[y0 * pw + x1] - pref4[y1 * pw + x0] + pref4[y0 * pw + x0];
      const hf = s4 > 1e-3 ? s1 / s4 : 1.0;

      let mn = 1;
      let mx = 0;
      let mg = 0;
      for (let dy = -3; dy <= 3; dy++) {
        const rr = (y + dy) * w;
        for (let dx = -3; dx <= 3; dx++) {
          const j = rr + x + dx;
          if (!valid[j]) continue;
          const v = lum[j];
          if (v < mn) mn = v;
          if (v > mx) mx = v;
          const gv = grad1[j];
          if (gv > mg) mg = gv;
        }
      }
      const rng = mx - mn;
      let esw = NaN;
      if (rng >= 0.05 && mg >= 0.008) {
        esw = rng / mg;
        eswVals.push(esw);
      }
      empTotal++;
      if ((Number.isFinite(esw) && esw > 4.0) || (s4 > 1e-3 && hf < 0.22)) empBlurry++;
    }
  }
  eswVals.sort((a, b) => a - b);
  const pct = (arr, q) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(q * arr.length))] : 0);

  // Sample 128x128 painted mask across the exact viewport
  const G = 128;
  const paintedGrid = new Array(G * G);
  for (let gy = 0; gy < G; gy++) {
    const py = Math.min(h - 1, Math.floor(((gy + 0.5) / G) * h));
    for (let gx = 0; gx < G; gx++) {
      const px = Math.min(w - 1, Math.floor(((gx + 0.5) / G) * w));
      paintedGrid[gy * G + gx] = painted[py * w + px];
    }
  }

  // Extract 256x256 luminance patch centered on painted centroid (clamped inside bounds)
  const PN = 256;
  const cxP = paintedCnt > 0 ? Math.round(sumX / paintedCnt) : (w >> 1);
  const cyP = paintedCnt > 0 ? Math.round(sumY / paintedCnt) : (h >> 1);
  const xStart = Math.max(0, Math.min(w - PN, cxP - (PN >> 1)));
  const yStart = Math.max(0, Math.min(h - PN, cyP - (PN >> 1)));
  const patchLum = new Array(PN * PN);
  for (let py = 0; py < PN; py++) {
    const sy = Math.min(h - 1, yStart + py);
    for (let px = 0; px < PN; px++) {
      const sx = Math.min(w - 1, xStart + px);
      patchLum[py * PN + px] = lum[sy * w + sx];
    }
  }

  let rgbaTopDown = null;
  if (captureFullRgba) {
    const outBuf = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const srcOff = (h - 1 - y) * w * 4;
      const dstOff = y * w * 4;
      outBuf.set(raw.subarray(srcOff, srcOff + w * 4), dstOff);
    }
    // Base64 encode in chunks to avoid call stack overflow
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < outBuf.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, outBuf.subarray(i, i + CHUNK));
    }
    rgbaTopDown = btoa(bin);
  }

  const fl = window.fn.fluid();
  const st = window.fn.state();
  return {
    W_css: rect.width,
    H_css: rect.height,
    W_phys: w,
    H_phys: h,
    fluid: {
      mode: fl.mode,
      dyeRes: fl.dyeRes,
      simRes: fl.simRes,
      sphereDyeFaceRes: fl.sphereDyeFaceRes ?? null,
      sphereSimFaceRes: fl.sphereSimFaceRes ?? null,
      domCenter: fl.domCenter ?? null,
      domHalf: fl.domHalf ?? null,
      cuspCount: fl.cuspCount ?? 0,
      stepCount: fl.stepCount ?? 0,
    },
    state: {
      sig: st.sig,
      kind: st.kind,
      chart: st.chart,
      uhpAngle: st.uhpAngle,
      dark: !!st.dark,
      jetsLook: st.jetsLook,
    },
    emp: {
      paintedFrac: paintedCnt / Math.max(1, validCnt),
      paintedViewportFrac: paintedCnt / Math.max(1, n),
      grad1Mean: gradSum / Math.max(1, stencilCnt),
      hfRatioMean: l1Sum / Math.max(1e-9, l4Sum),
      eswP50: pct(eswVals, 0.5),
      eswP90: pct(eswVals, 0.9),
      empBlurryFrac: empBlurry / Math.max(1, empTotal),
    },
    paintedGrid,
    patchLum,
    rgbaB64: rgbaTopDown,
  };
}

/**
 * Render one view in Playwright, step `steps` frames at `1/60 s`, wait for live WebGL2 render,
 * and combine empirical + generative + PSD metrics.
 */
async function evalSingleView(page, baseUrl, navId, view, { steps = 300, isPhone = false, captureRgba = false } = {}) {
  const hasChartParam = view.kind === 'H' || view.kind === 'S';
  const hashParts = [
    `k=${encodeURIComponent(view.ascii)}`,
    'print=jets',
    ...(hasChartParam ? [`chart=${view.chart}`] : []),
    'marks=0',
    'sync=direct',
  ];
  await page.goto(`${baseUrl}?v=${navId}#${hashParts.join('&')}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.fn && typeof window.fn.jetsStep === 'function' && window.fn.fluid && window.fn.fluid().ready, null, { timeout: 25000 });

  const f0 = await page.evaluate((nSteps) => {
    if (typeof window.fn.setTheme === 'function' && !window.fn.state().dark) {
      window.fn.setTheme('dark');
    }
    window.fn.jetsStep(0);
    const fBefore = window.fn.fluid().frames;
    window.fn.jetsStep(nSteps, 1 / 60);
    return fBefore;
  }, steps);

  await page.waitForFunction((f) => window.fn.fluid().frames >= f + 2, f0, { timeout: 25000 });
  const raw = await page.evaluate(inBrowserMeasure, captureRgba);
  const psd = computeRadiallyAveragedPsd(raw.patchLum, 256);

  const gen = evaluateGenerativeMap(view, {
    isPhone,
    W_css: raw.W_css,
    H_css: raw.H_css,
    W_phys: raw.W_phys,
    H_phys: raw.H_phys,
    dyeRes: raw.fluid.dyeRes,
    simRes: raw.fluid.simRes,
    sphereDyeFaceRes: raw.fluid.sphereDyeFaceRes,
    sphereSimFaceRes: raw.fluid.sphereSimFaceRes,
    domCenter: raw.fluid.domCenter,
    domHalf: raw.fluid.domHalf,
    uhpAngle: raw.state.uhpAngle,
    paintedGrid: Uint8Array.from(raw.paintedGrid),
  });

  const emp = {
    paintedFrac: roundN(raw.emp.paintedFrac, 4),
    paintedViewportFrac: roundN(raw.emp.paintedViewportFrac, 4),
    empBlurryFrac: roundN(raw.emp.empBlurryFrac, 4),
    eswP50: roundN(raw.emp.eswP50, 3),
    eswP90: roundN(raw.emp.eswP90, 3),
    hfRatioMean: roundN(raw.emp.hfRatioMean, 4),
    grad1Mean: roundN(raw.emp.grad1Mean, 5),
    psdSlope: psd.psdSlope,
    lambdaCutoffPx: psd.lambdaCutoffPx,
  };

  const { grade, rootCause } = classifyRootCauseAndGrade(view, gen, emp);

  const { cellCat, cellDyePpt, ...genClean } = gen;
  const record = {
    viewId: view.viewId,
    id: view.id,
    ascii: view.ascii,
    sig: view.sig,
    name: view.name,
    source: view.source,
    category: view.category,
    kind: view.kind,
    subtype: view.subtype,
    chart: view.chart,
    hasCusp: view.hasCusp,
    hasFunnel: view.hasFunnel,
    groupOrder: view.groupOrder,
    W_css: roundN(raw.W_css, 2),
    H_css: roundN(raw.H_css, 2),
    W_phys: raw.W_phys,
    H_phys: raw.H_phys,
    dprEff: roundN(raw.W_phys / raw.W_css, 3),
    uhpAngle: roundN(raw.state.uhpAngle, 5),
    stepCount: raw.fluid.stepCount,
    ...genClean,
    ...emp,
    rootCause,
    grade,
  };

  return {
    record,
    visData: captureRgba ? { rgba: Buffer.from(raw.rgbaB64, 'base64'), w: raw.W_phys, h: raw.H_phys, cellCat, cellDyePpt } : null,
  };
}

/**
 * Start a local HTTP server serving `htmlPath` on an ephemeral localhost port.
 */
async function startHtmlServer(htmlPath) {
  const html = fs.readFileSync(htmlPath);
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${srv.address().port}/`,
    close: () => new Promise((r) => srv.close(r)),
  };
}

/**
 * Launch Chrome with WebGL2 ANGLE/Metal and create a context with `preserveDrawingBuffer: true`
 * so `gl.readPixels` captures raw WebGL fluid canvas pixels cleanly without overlay contamination.
 */
async function createBrowserContext(chromium, { viewport, deviceScaleFactor, hasTouch = false, isMobile = false }) {
  const chromeBin = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const browser = await chromium.launch({
    executablePath: fs.existsSync(chromeBin) ? chromeBin : undefined,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor,
    hasTouch,
    isMobile,
    colorScheme: 'dark',
  });
  await ctx.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function getContextPatched(type, attrs) {
      if (type === 'webgl2' || type === 'webgl') {
        attrs = Object.assign({}, attrs || {}, { preserveDrawingBuffer: true });
      }
      return orig.call(this, type, attrs);
    };
  });
  return { browser, ctx };
}

/**
 * Run Warmup Convergence Check at `120, 240, 300, 480` steps on 6 diverse orbifolds.
 */
async function runWarmupConvergence(chromium, baseUrl, viewsById, outDir) {
  const targets = [
    '*iii/klein',
    '3./rosette',
    '*632/plane',
    '*532/globe',
    'ooooooo/disc',
    '23i/uhp',
  ];
  const stepCounts = [120, 240, 300, 480];
  const { browser, ctx } = await createBrowserContext(chromium, {
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });

  const rows = [];
  let navId = 10000;
  try {
    const page = await ctx.newPage();
    for (const tid of targets) {
      const view = viewsById.get(tid);
      if (!view) throw new Error(`Warmup target not found: ${tid}`);
      const series = [];
      for (const st of stepCounts) {
        const { record } = await evalSingleView(page, baseUrl, navId++, view, { steps: st, isPhone: false });
        series.push({
          steps: st,
          paintedFrac: record.paintedFrac,
          grad1Mean: record.grad1Mean,
          hfRatioMean: record.hfRatioMean,
          eswP50: record.eswP50,
          eswP90: record.eswP90,
          empBlurryFrac: record.empBlurryFrac,
          psdSlope: record.psdSlope,
          lambdaCutoffPx: record.lambdaCutoffPx,
        });
      }
      const s300 = series.find((x) => x.steps === 300);
      const s480 = series.find((x) => x.steps === 480);
      rows.push({
        viewId: tid,
        sig: view.sig,
        series,
        delta300vs480: {
          paintedFracRelPct: roundN(100 * Math.abs(s300.paintedFrac - s480.paintedFrac) / Math.max(1e-4, s480.paintedFrac), 2),
          grad1MeanRelPct: roundN(100 * Math.abs(s300.grad1Mean - s480.grad1Mean) / Math.max(1e-4, s480.grad1Mean), 2),
          hfRatioMeanRelPct: roundN(100 * Math.abs(s300.hfRatioMean - s480.hfRatioMean) / Math.max(1e-4, s480.hfRatioMean), 2),
          eswP50RelPct: roundN(100 * Math.abs(s300.eswP50 - s480.eswP50) / Math.max(1e-4, s480.eswP50), 2),
        },
      });
      console.log(`[warmup] ${tid.padEnd(14)} 300 vs 480 -> painted:${s300.paintedFrac}/${s480.paintedFrac} eswP50:${s300.eswP50}/${s480.eswP50} hf:${s300.hfRatioMean}/${s480.hfRatioMean}`);
    }
    await page.close();
  } finally {
    await browser.close();
  }

  const maxPaintedDeltaPct = Math.max(...rows.map((r) => r.delta300vs480.paintedFracRelPct));
  const maxEswDeltaPct = Math.max(...rows.map((r) => r.delta300vs480.eswP50RelPct));
  const payload = {
    generatedAt: new Date().toISOString(),
    stepCounts,
    recommendedSteps: 300,
    maxPaintedDelta300vs480Pct: maxPaintedDeltaPct,
    maxEswDelta300vs480Pct: maxEswDeltaPct,
    rows,
  };
  fs.writeFileSync(path.join(outDir, 'warmup-convergence.json'), JSON.stringify(payload, null, 2));
  return payload;
}

/**
 * Aggregate breakdown summaries across `rows` by grade, kind, subtype, chart, rootCause, and source.
 */
function summarizeRows(rows) {
  const countBy = (arr, keyFn) => {
    const m = {};
    for (const r of arr) {
      const k = keyFn(r);
      m[k] = (m[k] || 0) + 1;
    }
    return m;
  };
  const groupStats = (arr, keyFn) => {
    const groups = new Map();
    for (const r of arr) {
      const k = keyFn(r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    const out = {};
    for (const [k, items] of groups.entries()) {
      const n = items.length;
      const mean = (fn) => roundN(items.reduce((s, x) => s + fn(x), 0) / n, 3);
      out[k] = {
        total: n,
        severe: items.filter((x) => x.grade === 'severe').length,
        blurry: items.filter((x) => x.grade === 'blurry').length,
        soft: items.filter((x) => x.grade === 'soft').length,
        crisp: items.filter((x) => x.grade === 'crisp').length,
        blurryOrSevere: items.filter((x) => x.grade === 'blurry' || x.grade === 'severe').length,
        meanGenBlurryFrac: mean((x) => x.genBlurryFrac),
        meanDyePptP90: mean((x) => x.dyePptP90),
        meanSimPptP90: mean((x) => x.simPptP90),
        meanEswP50: mean((x) => x.eswP50 ?? 0),
        meanHfRatio: mean((x) => x.hfRatioMean ?? 0),
      };
    }
    return out;
  };

  const famous = rows.filter((r) => r.source === 'famous');
  return {
    totalViews: rows.length,
    famousViews: famous.length,
    byGrade: countBy(rows, (r) => r.grade),
    famousByGrade: countBy(famous, (r) => r.grade),
    bySource: groupStats(rows, (r) => r.source),
    byKind: groupStats(rows, (r) => r.kind),
    bySubtype: groupStats(rows, (r) => r.subtype),
    byChart: groupStats(rows, (r) => r.chart),
    byRootCause: groupStats(rows, (r) => r.rootCause),
  };
}

/**
 * Run concurrent sweep across `views` using `concurrency` pages, recycling each page every `recycleEvery` views.
 */
async function runConcurrentSweep(chromium, baseUrl, views, {
  viewport,
  deviceScaleFactor,
  hasTouch = false,
  isMobile = false,
  isPhone = false,
  steps = 300,
  concurrency = 4,
  recycleEvery = 48,
  label = 'desktop',
}) {
  const { browser, ctx } = await createBrowserContext(chromium, { viewport, deviceScaleFactor, hasTouch, isMobile });
  const results = new Array(views.length);
  let nextIdx = 0;
  let completed = 0;

  try {
    const worker = async (workerId) => {
      let page = await ctx.newPage();
      let onPageCount = 0;
      try {
        while (true) {
          const i = nextIdx++;
          if (i >= views.length) break;
          if (onPageCount >= recycleEvery) {
            await page.close();
            page = await ctx.newPage();
            onPageCount = 0;
          }
          const view = views[i];
          const { record } = await evalSingleView(page, baseUrl, `${label}_${i}`, view, { steps, isPhone, captureRgba: false });
          results[i] = record;
          onPageCount++;
          completed++;
          if (completed % 25 === 0 || completed === views.length) {
            console.log(`[${label}] ${completed}/${views.length} (w${workerId}: ${view.viewId} -> ${record.grade} [${record.rootCause}] dyeP90=${record.dyePptP90} eswP50=${record.eswP50})`);
          }
        }
      } finally {
        await page.close().catch(() => {});
      }
    };

    const workers = [];
    for (let w = 0; w < Math.min(concurrency, views.length); w++) workers.push(worker(w));
    await Promise.all(workers);
  } finally {
    await browser.close();
  }

  return results;
}

/**
 * Select a stratified 30-view mobile subset (worst 3-4 per geometry/chart from desktop results).
 */
function pickMobileSubset30(desktopRows) {
  const byChart = new Map();
  for (const r of desktopRows) {
    if (!byChart.has(r.chart)) byChart.set(r.chart, []);
    byChart.get(r.chart).push(r);
  }
  const quotas = {
    disc: 4,
    uhp: 4,
    klein: 4,
    globe: 3,
    stereo: 3,
    peirce: 3,
    plane: 3,
    frieze: 3,
    rosette: 3,
  };
  const chosen = [];
  const used = new Set();
  for (const [chart, q] of Object.entries(quotas)) {
    const list = (byChart.get(chart) || []).slice().sort((a, b) =>
      (b.genSevereFrac - a.genSevereFrac)
      || (b.genBlurryFrac - a.genBlurryFrac)
      || (b.dyePptP90 - a.dyePptP90)
      || (b.simPptP90 - a.simPptP90));
    for (const item of list.slice(0, q)) {
      chosen.push(item);
      used.add(item.viewId);
    }
  }
  return chosen.slice(0, 30);
}

/**
 * Select ~20 representative views spanning every failure family + crisp references for visual evidence panels.
 */
function pickVisualPanelCases(desktopRows) {
  const byId = new Map(desktopRows.map((r) => [r.viewId, r]));
  const preferred = [
    '*iii/klein',
    '3333/klein',
    '23i/uhp',
    'o*i/uhp',
    'ooooooo/disc',
    'oo/disc',
    'fff/disc',
    '222f/disc',
    '*532/globe',
    '532/globe',
    '*532/stereo',
    '222/stereo',
    '*532/peirce',
    '1/peirce',
    '3./rosette',
    '*6./rosette',
    '*632/plane',
    '22i/frieze',
    'o/plane',
    '23i/disc',
  ];
  const out = [];
  for (const id of preferred) {
    const r = byId.get(id);
    if (r) out.push(r);
  }
  return out;
}

/**
 * Generate a compact 3-up WebP visual evidence panel (`<= 150 KB`, `~984 px` wide):
 *   (a) Rendered starting view
 *   (b) 2x magnified crop of the blurriest painted region
 *   (c) Per-pixel blur heatmap (`crisp=teal`, `soft=gold`, `blurry=orange`, `severe/dead=crimson`) over painted mask
 */
async function generateVisualPanels(chromium, baseUrl, panelViews, visualsDir, steps = 300) {
  const sharp = require(resolveNodeDep('sharp'));
  const { browser, ctx } = await createBrowserContext(chromium, {
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  const saved = [];
  const panelW = 320;
  const gap = 8;
  const headerH = 44;

  try {
    const page = await ctx.newPage();
    for (let i = 0; i < panelViews.length; i++) {
      const view = panelViews[i];
      const { record, visData } = await evalSingleView(page, baseUrl, `vis_${i}`, view, { steps, isPhone: false, captureRgba: true });
      const { rgba, w, h, cellCat, cellDyePpt } = visData;

      // Darken transparent exterior onto #131317 so panels look clean
      const flatRgb = Buffer.alloc(w * h * 4);
      for (let p = 0; p < w * h * 4; p += 4) {
        const a = rgba[p + 3] / 255;
        flatRgb[p] = Math.round(rgba[p] + (1 - a) * 19);
        flatRgb[p + 1] = Math.round(rgba[p + 1] + (1 - a) * 19);
        flatRgb[p + 2] = Math.round(rgba[p + 2] + (1 - a) * 23);
        flatRgb[p + 3] = 255;
      }

      const panelH = Math.round((panelW * h) / w);

      // Find blurriest painted region center in 128x128 grid (fallback to chart center)
      let bestScore = -1;
      let bestGx = GRID_N >> 1;
      let bestGy = GRID_N >> 1;
      for (let gy = 8; gy < GRID_N - 8; gy++) {
        for (let gx = 8; gx < GRID_N - 8; gx++) {
          const idx = gy * GRID_N + gx;
          if (!cellCat[idx]) continue;
          const sc = cellCat[idx] * 100 + cellDyePpt[idx];
          if (sc > bestScore) {
            bestScore = sc;
            bestGx = gx;
            bestGy = gy;
          }
        }
      }
      const cropW = Math.min(w, Math.round(w * 0.25));
      const cropH = Math.min(h, Math.round(h * 0.25));
      const cxPx = Math.round(((bestGx + 0.5) / GRID_N) * w);
      const cyPx = Math.round(((bestGy + 0.5) / GRID_N) * h);
      const left = Math.max(0, Math.min(w - cropW, cxPx - (cropW >> 1)));
      const top = Math.max(0, Math.min(h - cropH, cyPx - (cropH >> 1)));

      // Build heatmap RGBA at GRID_N x GRID_N over painted mask
      const heatRgba = Buffer.alloc(GRID_N * GRID_N * 4);
      const palette = [
        [15, 19, 24, 255],      // 0: unpainted / outside
        [20, 184, 166, 255],    // 1: crisp (teal)
        [234, 179, 8, 255],     // 2: soft (gold)
        [249, 115, 22, 255],    // 3: blurry (orange)
        [239, 68, 68, 255],     // 4: severe/dead (crimson)
      ];
      for (let k = 0; k < GRID_N * GRID_N; k++) {
        const col = palette[cellCat[k]] || palette[0];
        const o = k * 4;
        heatRgba[o] = col[0];
        heatRgba[o + 1] = col[1];
        heatRgba[o + 2] = col[2];
        heatRgba[o + 3] = col[3];
      }

      const fullPanelBuf = await sharp(flatRgb, { raw: { width: w, height: h, channels: 4 } })
        .resize(panelW, panelH)
        .png()
        .toBuffer();

      const cropPanelBuf = await sharp(flatRgb, { raw: { width: w, height: h, channels: 4 } })
        .extract({ left, top, width: cropW, height: cropH })
        .resize(panelW, panelH, { kernel: 'nearest' })
        .png()
        .toBuffer();

      const heatPanelBuf = await sharp(heatRgba, { raw: { width: GRID_N, height: GRID_N, channels: 4 } })
        .resize(panelW, panelH, { kernel: 'nearest' })
        .png()
        .toBuffer();

      const totalW = panelW * 3 + gap * 4;
      const totalH = headerH + panelH + gap * 2;
      const safeSig = String(record.sig || record.ascii).replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const titleSvg = Buffer.from(
        `<svg width="${totalW}" height="${totalH}" xmlns="http://www.w3.org/2000/svg">
          <rect width="100%" height="100%" fill="#111318"/>
          <text x="12" y="20" fill="#f3f4f6" font-family="ui-sans-serif, -apple-system, sans-serif" font-size="14" font-weight="700">${safeSig} (${record.chart}) — ${record.grade.toUpperCase()} · ${record.rootCause}</text>
          <text x="12" y="37" fill="#9ca3af" font-family="ui-monospace, Menlo, monospace" font-size="11">dyeP90=${record.dyePptP90}px/tx simP90=${record.simPptP90} genBlur=${(100 * record.genBlurryFrac).toFixed(1)}% eswP50=${record.eswP50}px hf=${record.hfRatioMean} | (a) view (b) 2x blur crop (c) heatmap</text>
        </svg>`
      );

      const safeFile = `${String(i + 1).padStart(2, '0')}-${view.ascii.replace(/[^a-z0-9]+/gi, '_')}-${view.chart}.webp`;
      const outPath = path.join(visualsDir, safeFile);

      await sharp(titleSvg)
        .composite([
          { input: fullPanelBuf, left: gap, top: headerH },
          { input: cropPanelBuf, left: gap * 2 + panelW, top: headerH },
          { input: heatPanelBuf, left: gap * 3 + panelW * 2, top: headerH },
        ])
        .webp({ quality: 84 })
        .toFile(outPath);

      const sz = fs.statSync(outPath).size;
      saved.push({ viewId: view.viewId, file: outPath, bytes: sz, grade: record.grade, rootCause: record.rootCause });
      console.log(`[visual ${i + 1}/${panelViews.length}] ${safeFile} (${(sz / 1024).toFixed(1)} KB)`);
    }
    await page.close();
  } finally {
    await browser.close();
  }
  return saved;
}

function printHelp() {
  console.log(`Usage: node standalone/fenchel-nielsen/tools/jets-blur-eval.mjs [options]

Options:
  --help                 Show this help message and exit
  --out-dir <dir>        Output directory (default: /tmp/blur-audit)
  --html <path>          HTML bundle path (default: docs/fenchel-nielsen-cut.html)
  --supported-html <p>   Supported surfaces HTML (default: docs/fenchel-nielsen-supported-surfaces.html)
  --concurrency <n>      Concurrent Chrome pages for 402-view sweep (default: 4)
  --recycle-every <n>    Recreate pages every N views to keep Metal memory flat (default: 48)
  --steps <n>            Warmup simulation steps at 1/60s (default: 300)
  --only <csv>           Filter orbifolds by ascii signature (comma-separated; use ; inside sig)
  --skip-warmup          Skip warmup-convergence.json run
  --skip-desktop         Skip 402-view desktop live sweep
  --skip-mobile          Skip mobile analytic-402 + live-30 sweep
  --skip-visuals         Skip 3-up visual evidence panels
`);
}

function parseCli(argv) {
  const opt = {
    help: false,
    outDir: '/tmp/blur-audit',
    html: path.join(REPO_ROOT, 'docs', 'fenchel-nielsen-cut.html'),
    supportedHtml: path.join(REPO_ROOT, 'docs', 'fenchel-nielsen-supported-surfaces.html'),
    concurrency: 4,
    recycleEvery: 48,
    steps: 300,
    only: null,
    skipWarmup: false,
    skipDesktop: false,
    skipMobile: false,
    skipVisuals: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opt.help = true;
    else if (a === '--skip-warmup') opt.skipWarmup = true;
    else if (a === '--skip-desktop') opt.skipDesktop = true;
    else if (a === '--skip-mobile') opt.skipMobile = true;
    else if (a === '--skip-visuals') opt.skipVisuals = true;
    else if (a === '--out-dir' && argv[i + 1]) opt.outDir = path.resolve(argv[++i]);
    else if (a === '--html' && argv[i + 1]) opt.html = path.resolve(argv[++i]);
    else if (a === '--supported-html' && argv[i + 1]) opt.supportedHtml = path.resolve(argv[++i]);
    else if (a === '--concurrency' && argv[i + 1]) opt.concurrency = Math.max(1, Number(argv[++i]));
    else if (a === '--recycle-every' && argv[i + 1]) opt.recycleEvery = Math.max(5, Number(argv[++i]));
    else if (a === '--steps' && argv[i + 1]) opt.steps = Math.max(10, Number(argv[++i]));
    else if (a === '--only' && argv[i + 1]) opt.only = new Set(argv[++i].split(',').map((s) => ascii(s.replace(/;/g, ','))));
  }
  return opt;
}

async function main() {
  const opt = parseCli(process.argv.slice(2));
  if (opt.help) {
    printHelp();
    process.exit(0);
  }

  fs.mkdirSync(opt.outDir, { recursive: true });
  const visualsDir = path.join(opt.outDir, 'visuals');
  fs.mkdirSync(visualsDir, { recursive: true });

  const { orbifolds, invalid } = buildOrbifoldUnion(opt.supportedHtml);
  if (invalid.length) {
    throw new Error(`Invalid orbifolds in union: ${JSON.stringify(invalid)}`);
  }
  const allViews = expandStartingViews(orbifolds);
  const viewsById = new Map(allViews.map((v) => [v.viewId, v]));
  const selectedViews = opt.only ? allViews.filter((v) => opt.only.has(v.ascii)) : allViews;

  console.log(`Union validated: ${orbifolds.length} orbifolds -> ${allViews.length} views (selected: ${selectedViews.length})`);

  const { chromium } = await import(pathToFileURL(resolveNodeDep('playwright/index.mjs')).href);
  const srv = await startHtmlServer(opt.html);

  try {
    if (!opt.skipWarmup) {
      console.log('\n=== 1. Warmup Convergence Check (6 orbifolds x 4 step counts) ===');
      await runWarmupConvergence(chromium, srv.url, viewsById, opt.outDir);
    }

    let desktopRows = null;
    if (!opt.skipDesktop) {
      console.log(`\n=== 2. Desktop Live WebGL2 Sweep (${selectedViews.length} views, 1280x800@2x, concurrency=${opt.concurrency}) ===`);
      desktopRows = await runConcurrentSweep(chromium, srv.url, selectedViews, {
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 2,
        isPhone: false,
        steps: opt.steps,
        concurrency: opt.concurrency,
        recycleEvery: opt.recycleEvery,
        label: 'desktop',
      });
      const summary = summarizeRows(desktopRows);
      fs.writeFileSync(path.join(opt.outDir, 'results-402.json'), JSON.stringify({
        generatedAt: new Date().toISOString(),
        viewport: { width: 1280, height: 800, dpr: 2 },
        steps: opt.steps,
        summary,
        rows: desktopRows,
      }, null, 2));
      console.log('Desktop summary:', JSON.stringify(summary.byGrade));
    } else if (fs.existsSync(path.join(opt.outDir, 'results-402.json'))) {
      desktopRows = JSON.parse(fs.readFileSync(path.join(opt.outDir, 'results-402.json'), 'utf8')).rows;
    }

    if (!opt.skipMobile) {
      console.log('\n=== 3. Mobile (390x844@3x, isPhone=true) Analytic-402 + Live-30 Sweep ===');
      const desktopUhpById = new Map((desktopRows || []).map((r) => [r.viewId, r.uhpAngle]));
      const analytic402 = allViews.map((v) => {
        const uhpAngle = desktopUhpById.get(v.viewId);
        const gen = evaluateGenerativeMap(v, {
          isPhone: true,
          W_css: 368,
          H_css: 368,
          W_phys: 736,
          H_phys: 736,
          uhpAngle,
        });
        const { grade, rootCause } = classifyRootCauseAndGrade(v, gen, null);
        const { cellCat, cellDyePpt, ...genClean } = gen;
        return {
          viewId: v.viewId,
          ascii: v.ascii,
          sig: v.sig,
          source: v.source,
          kind: v.kind,
          subtype: v.subtype,
          chart: v.chart,
          ...genClean,
          rootCause,
          grade,
        };
      });

      const mobilePick = pickMobileSubset30(desktopRows || analytic402);
      const live30 = await runConcurrentSweep(chromium, srv.url, mobilePick, {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        hasTouch: true,
        isMobile: true,
        isPhone: true,
        steps: opt.steps,
        concurrency: Math.min(2, opt.concurrency),
        recycleEvery: 16,
        label: 'mobile',
      });

      const payload = {
        generatedAt: new Date().toISOString(),
        viewport: { width: 390, height: 844, dpr: 3, stageCss: 368, stagePhys: 736 },
        analyticSummary: summarizeRows(analytic402),
        liveSummary: summarizeRows(live30),
        analytic402,
        live30,
      };
      fs.writeFileSync(path.join(opt.outDir, 'mobile-30.json'), JSON.stringify(payload, null, 2));
      console.log('Mobile analytic-402 summary:', JSON.stringify(payload.analyticSummary.byGrade));
      console.log('Mobile live-30 summary:', JSON.stringify(payload.liveSummary.byGrade));
    }

    if (!opt.skipVisuals) {
      const panelCases = pickVisualPanelCases(desktopRows || selectedViews);
      console.log(`\n=== 4. Visual Evidence Panels (${panelCases.length} panels -> ${visualsDir}) ===`);
      const panels = await generateVisualPanels(chromium, srv.url, panelCases, visualsDir, opt.steps);
      fs.writeFileSync(path.join(visualsDir, 'manifest.json'), JSON.stringify(panels, null, 2));
    }
  } finally {
    await srv.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
