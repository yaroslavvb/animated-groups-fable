// chain-gl-layers.js — Focused WebGL2 scene-layer render helpers for chain-gl
import { isOutlineOnlyCollar } from './prints.js';
// chainmail ribbons/dots, funnel cuffs, geodesic lines/cusps, and cone/corner marks).

import { markRadius, marked, markAngle, MARK_UNIT, MARK_FADE, mirrorInk4 } from './marks.js';
import { projectInto, scaleMax, markAngleChart, projectIdeal } from './chart.js';
import { discLine } from './arcs.js';
import { flag } from './flags.js';
import {
  rgbToLin,
  rgbaOverGroundToLin,
  parseHexRgb,
  safeHexRgb,
  parseCssColor,
  mixRgb,
} from './chain-gl-geom.js';

export const CONE_FLOATS = 14; // (a mark: where, how large, its rim; its fill; its rim's colour; its order and angle)
export const LINE_FLOATS = 26;
export const WEAVE_FLOATS = 8;
export const WEAVE_SEGS = 16;
export const WEAVE_VERTS = (WEAVE_SEGS + 1) * 2;
export const LINE_STRIP_SEGS = 8;
export const LINE_STRIP_VERTS = (LINE_STRIP_SEGS + 1) * 2;

const DEFAULT_CENTER_PT = [0, 0, 1];
const DEFAULT_INK_DARK = [0.91, 0.91, 0.93];
const DEFAULT_INK_LIGHT = [0.133, 0.133, 0.165];
const HI_DARK = [1, 214 / 255, 64 / 255, 0.9];
const HI_LIGHT = [1, 196 / 255, 0, 0.95];
const HI_CUSP_DARK = [1, 214 / 255, 64 / 255, 0.95];
const HI_CUSP_LIGHT = [1, 196 / 255, 0, 0.98];
const OPEN_FILL_DARK = [90 / 255, 140 / 255, 145 / 255, 0.11];
const OPEN_FILL_LIGHT = [0, 114 / 255, 178 / 255, 0.065];
const CROSS_COL_E_DARK = [235 / 255, 196 / 255, 136 / 255, 0.72];
const CROSS_COL_E_LIGHT = [130 / 255, 78 / 255, 38 / 255, 0.62];
const CROSS_COL_H_DARK = [235 / 255, 196 / 255, 136 / 255, 0.78];
const CROSS_COL_H_LIGHT = [130 / 255, 78 / 255, 38 / 255, 0.70];
const ARC_COL_H_DARK = [190 / 255, 206 / 255, 214 / 255, 0.48];
const ARC_COL_H_LIGHT = [60 / 255, 76 / 255, 92 / 255, 0.42];
const KAG_PC1 = { side: 1, ends: 1 };
const WEAVE_BAND_MIN = 0.6;

const toColor3 = (rgb, sharpLinear) => (sharpLinear ? rgbToLin(rgb) : rgb);
const toColor4Over = (rgba, sharpLinear, gRgb, gCol) => (
  sharpLinear ? rgbaOverGroundToLin(rgba, gRgb, gCol) : rgba
);

// ---- 1. Ground ----

export function drawGroundLayer(ctx, frame) {
  if (!frame.drawGround) return;
  const { gl, groundP, emptyVao } = ctx;
  const { W, H, targetW, targetH, G, chartRpx, fboDpr, gCol, isEuclid } = frame;
  gl.disable(gl.BLEND);
  gl.useProgram(groundP.prog);
  gl.bindVertexArray(emptyVao);
  gl.uniform2f(groundP.u.uSize, W, H);
  gl.uniform2f(groundP.u.uInvPxScale, W / targetW, H / targetH);
  gl.uniform2f(groundP.u.uCenter, G.cx, G.cy);
  gl.uniform1f(groundP.u.uRpx, chartRpx);
  gl.uniform1f(groundP.u.uDpr, fboDpr);
  if (groundP.u.uOpaqueRim !== undefined && groundP.u.uOpaqueRim !== null) {
    gl.uniform1f(groundP.u.uOpaqueRim, (frame.useBlur && !isEuclid && G.chartId !== 1) ? 1.0 : 0.0);
  }
  gl.uniform3f(groundP.u.uGround, gCol[0], gCol[1], gCol[2]);
  ctx.setChartUniforms(groundP.u, G, isEuclid);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ---- 2. Euclidean open half-plane tint ----

export function drawEuclidOpenTintLayer(ctx, frame) {
  const { isEuclid, lines, W, H, scaleE, G, dark, sharpLinear, gRgb, gCol } = frame;
  if (!isEuclid || !lines || !lines.length) return;
  const { gl, flatP, flatVbo, flatVao } = ctx;
  let openCount = 0;
  const big = Math.hypot(W, H) / Math.max(1e-6, scaleE) + 4;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.open || !l.p || !l.t) continue;
    const tx0 = l.t[0], ty0 = l.t[1], nx0 = -ty0, ny0 = tx0;
    const side = l.p[0] * nx0 + l.p[1] * ny0 >= 0 ? 1 : -1;
    const ox = side * nx0 * big, oy = side * ny0 * big;
    const ax = G.cx + scaleE * (l.p[0] - tx0 * big), ay = G.cy - scaleE * (l.p[1] - ty0 * big);
    const bx = G.cx + scaleE * (l.p[0] + tx0 * big), by = G.cy - scaleE * (l.p[1] + ty0 * big);
    const cx1 = G.cx + scaleE * (l.p[0] + tx0 * big + ox), cy1 = G.cy - scaleE * (l.p[1] + ty0 * big + oy);
    const dx1 = G.cx + scaleE * (l.p[0] - tx0 * big + ox), dy1 = G.cy - scaleE * (l.p[1] - ty0 * big + oy);
    const base = openCount * 12;
    ctx.ensureFlatCap(base + 12);
    const flatBuf = ctx.flatBuf;
    flatBuf[base] = ax; flatBuf[base + 1] = ay;
    flatBuf[base + 2] = bx; flatBuf[base + 3] = by;
    flatBuf[base + 4] = cx1; flatBuf[base + 5] = cy1;
    flatBuf[base + 6] = ax; flatBuf[base + 7] = ay;
    flatBuf[base + 8] = cx1; flatBuf[base + 9] = cy1;
    flatBuf[base + 10] = dx1; flatBuf[base + 11] = dy1;
    openCount++;
  }
  if (openCount > 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, flatVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.flatBuf.subarray(0, openCount * 12));
    gl.useProgram(flatP.prog);
    gl.bindVertexArray(flatVao);
    gl.uniform2f(flatP.u.uSize, W, H);
    const openFill = toColor4Over(dark ? OPEN_FILL_DARK : OPEN_FILL_LIGHT, sharpLinear, gRgb, gCol);
    gl.uniform4f(flatP.u.uColor, openFill[0], openFill[1], openFill[2], openFill[3]);
    gl.drawArrays(gl.TRIANGLES, 0, openCount * 6);
  }
}

// ---- 3. Hyperbolic open funnel tint & level lines ----

export function drawFunnelTintLayer(ctx, frame) {
  const { isEuclid, funnels, dark, G, selC, colors, gRgb, gCol, sharpLinear, W, H, fboDpr } = frame;
  let funnelCount = 0;
  if (isEuclid || !funnels || !funnels.length) return 0;

  ctx.ensureFunnelCap(funnels.length);
  const funnelBuf = ctx.funnelBuf;
  const baseTint = dark ? 0.16 : 0.1;
  const baseLevel = dark ? 0.5 : 0.42;
  for (let i = 0; i < funnels.length; i++) {
    const l = funnels[i];
    const fn = l.n;
    let nx = fn[0], ny = fn[1], nz = fn[2];
    let showLevels = 0;
    if (G.chartId === 1) {
      nx = G.cosA * fn[0] - G.sinA * fn[1];
      ny = G.sinA * fn[0] + G.cosA * fn[1];
      const a = nz - ny;
      const rhoUhp = G.S / Math.max(1e-9, Math.abs(a));
      if (a < 0 && rhoUhp < 1.5) continue;
      showLevels = rhoUhp >= 30 || a >= 0 ? 1 : 0;
    } else if (G.chartId === 2) {
      const rho = G.Rpx / Math.max(1e-9, Math.hypot(nx, ny));
      if (rho < 1.5 && nz < 0) continue;
      showLevels = rho >= 30 || nz >= 0 ? 1 : 0;
    } else {
      const rho = G.Rpx / Math.max(1e-9, Math.abs(nz));
      if (rho < 1.5 && nz < 0) continue;
      showLevels = rho >= 30 || nz >= 0 ? 1 : 0;
    }
    const on = selC.has(l.f);
    const fcRgb = safeHexRgb(colors[l.f], gRgb);
    const fc = toColor3(fcRgb, sharpLinear);
    const tintA = baseTint * (on ? 2 : 1);
    const tintC4 = sharpLinear ? toColor4Over([fcRgb[0], fcRgb[1], fcRgb[2], tintA], true, gRgb, gCol) : [fc[0], fc[1], fc[2], tintA];
    const levelAL = sharpLinear ? toColor4Over([fcRgb[0], fcRgb[1], fcRgb[2], baseLevel], true, gRgb, gCol)[3] : baseLevel;
    const o = funnelCount * 16;
    funnelBuf[o] = nx;
    funnelBuf[o + 1] = ny;
    funnelBuf[o + 2] = nz;
    funnelBuf[o + 3] = showLevels;
    funnelBuf[o + 4] = fc[0];
    funnelBuf[o + 5] = fc[1];
    funnelBuf[o + 6] = fc[2];
    funnelBuf[o + 7] = tintC4[3];
    funnelBuf[o + 8] = on ? 1 : 0;
    funnelBuf[o + 9] = levelAL;
    funnelBuf[o + 10] = 0;
    funnelBuf[o + 11] = 0;
    funnelBuf[o + 12] = tintC4[0];
    funnelBuf[o + 13] = tintC4[1];
    funnelBuf[o + 14] = tintC4[2];
    funnelBuf[o + 15] = tintC4[3];
    funnelCount++;
  }
  if (funnelCount > 0) {
    const { gl, funnelVbo, funnelP, funnelVao } = ctx;
    gl.bindBuffer(gl.ARRAY_BUFFER, funnelVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, funnelBuf.subarray(0, funnelCount * 16));
    gl.useProgram(funnelP.prog);
    gl.bindVertexArray(funnelVao);
    gl.uniform2f(funnelP.u.uSize, W, H);
    gl.uniform2f(funnelP.u.uCenter, G.cx, G.cy);
    gl.uniform1f(funnelP.u.uRpx, G.Rpx);
    gl.uniform1f(funnelP.u.uDpr, fboDpr);
    ctx.setChartUniforms(funnelP.u, G, false);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, funnelCount);
  }
  return funnelCount;
}

// ---- 4. Native WebGL2 smooth Commas (instanced triangulated comma pinwheels with 1-px AA fringe) ----

function setFadeZUniform(gl, uFadeZ, isEuclid, G, sceneR, open = false) {
  if (uFadeZ === undefined || uFadeZ === null) return;
  if (!isEuclid && G.chartId !== 1 && sceneR > 2.5 && !open) {
    gl.uniform2f(uFadeZ, Math.cosh(sceneR - 0.65), Math.cosh(sceneR - 0.03));
  } else {
    gl.uniform2f(uFadeZ, 0.0, 0.0);
  }
}

export function drawCommasLayer(ctx, frame) {
  const { commas, n, rimByF, byF, isEuclid, isDisc, isUhp, scaleE, G, W, H, colors, sharpLinear, edgeRgb, chartRpx, fboDpr, sceneR } = frame;
  if (!commas || !commas.polys) return;
  const { gl, commaP, instVbo, loInstVbo, _p3 } = ctx;

  for (let f = n - 1; f >= 0; f--) {
    const polys = commas.polys[f];
    const C = commas.frames && commas.frames[f];
    const size = commas.size ? commas.size[f] : 0;
    if (!polys || !C || !(size > 0)) continue;
    const list = (commas.usesRims && commas.usesRims[f] && rimByF) ? rimByF[f] : (byF[f] || []);
    if (!list.length) continue;
    const entry = ctx.getCommaEntry(polys, C, !isEuclid);
    if (!entry.hi) continue;
    // (a print of motifs.js: each figure's dark edge, a little larger, is painted first, under every figure of the feature)
    const underPolys = commas.under && commas.under[f];
    const underEntry = underPolys && underPolys.length ? ctx.getCommaEntry(underPolys, C, !isEuclid) : null;
    ctx.ensureInstCap(list.length);
    const instBuf = ctx.instBuf;
    const loInstBuf = ctx.loInstBuf;
    let hiCount = 0;
    let loCount = 0;
    const euPad = isEuclid ? scaleE * size * 2.2 + 24 : 0;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      let k;
      if (isEuclid) {
        k = scaleE;
        if (c.p) {
          const px = G.cx + scaleE * c.p[0];
          const py = G.cy - scaleE * c.p[1];
          if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
        }
      } else if (isDisc) {
        k = G.Rpx / (1 + c.p[2]);
      } else {
        projectInto(G, c.p, _p3);
        k = _p3[2];
        if (isUhp) {
          const pad = Math.min(320, Math.max(40, k * size * 2));
          if (_p3[0] < -pad || _p3[0] > W + pad || _p3[1] < -pad || _p3[1] > G.y0 + pad) continue;
        }
      }
      if (k * size < 1.4) continue;
      const useHi = !entry.lo || k * size >= 16;
      const T = c.T;
      const buf = useHi ? instBuf : loInstBuf;
      const o = (useHi ? hiCount++ : loCount++) * 9;
      buf[o] = T[0]; buf[o + 1] = T[3]; buf[o + 2] = T[6];
      buf[o + 3] = T[1]; buf[o + 4] = T[4]; buf[o + 5] = T[7];
      buf[o + 6] = T[2]; buf[o + 7] = T[5]; buf[o + 8] = T[8];
    }
    if (!hiCount && !loCount) continue;
    const colRgb = parseHexRgb(colors[f]);
    const col = toColor3(colRgb, sharpLinear);
    gl.useProgram(commaP.prog);
    gl.uniform2f(commaP.u.uSize, W, H);
    gl.uniform2f(commaP.u.uCenter, G.cx, G.cy);
    gl.uniform1f(commaP.u.uRpx, chartRpx);
    gl.uniform1f(commaP.u.uDpr, fboDpr);
    ctx.setChartUniforms(commaP.u, G, isEuclid);
    setFadeZUniform(gl, commaP.u.uFadeZ, isEuclid, G, sceneR, false);
    if (loCount) { gl.bindBuffer(gl.ARRAY_BUFFER, loInstVbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, loInstBuf.subarray(0, loCount * 9)); }
    if (hiCount) { gl.bindBuffer(gl.ARRAY_BUFFER, instVbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, hiCount * 9)); }
    if (underEntry && underEntry.hi) {
      const uRgb = toColor3(mixRgb(colRgb, edgeRgb, 0.62), sharpLinear);
      gl.uniform4f(commaP.u.uColor, uRgb[0], uRgb[1], uRgb[2], 1.0);
      if (loCount && underEntry.lo) { ctx.bindCommaInstAttrib(underEntry.lo, loInstVbo, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, underEntry.lo.vertCount, loCount); }
      if (hiCount && underEntry.hi) { ctx.bindCommaInstAttrib(underEntry.hi, instVbo, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, underEntry.hi.vertCount, hiCount); }
    }
    gl.uniform4f(commaP.u.uColor, col[0], col[1], col[2], 1.0);
    if (loCount && entry.lo) { ctx.bindCommaInstAttrib(entry.lo, loInstVbo, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, entry.lo.vertCount, loCount); }
    if (hiCount && entry.hi) { ctx.bindCommaInstAttrib(entry.hi, instVbo, 0); gl.drawArraysInstanced(gl.TRIANGLES, 0, entry.hi.vertCount, hiCount); }
  }
}

// ---- 5. Native WebGL2 analytic Weave (plain Weave and Kagome over/under weave) ----

function packWeaveLines(ctx, frame, ls, maxMul, skipHyp = null) {
  const { isEuclid, isUhp, isKlein, G, W, H, scaleE } = frame;
  const uMinW = isUhp ? (-24 - G.cx) / G.S : 0;
  const uMaxW = isUhp ? (W + 24 - G.cx) / G.S : 0;
  const bigE = isEuclid ? Math.hypot(W, H) / Math.max(1e-6, scaleE) + 2 : 0;
  const halfDiagE = isEuclid ? 0.5 * Math.hypot(W, H) + 40 : 0;
  const midXE = 0.5 * W, midYE = 0.5 * H;

  ctx.ensureWeaveCap(ls.length);
  const weaveBuf = ctx.weaveBuf;
  let cnt = 0;
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    if (!(l.half > 0)) continue;
    const o = cnt * WEAVE_FLOATS;
    if (isEuclid) {
      if (l.a && l.b) {
        const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], dl = Math.hypot(dx, dy);
        if (!(dl > 1e-9)) continue;
        weaveBuf[o] = l.a[0]; weaveBuf[o + 1] = l.a[1]; weaveBuf[o + 2] = dx / dl; weaveBuf[o + 3] = dy / dl;
        weaveBuf[o + 4] = l.half; weaveBuf[o + 5] = 0; weaveBuf[o + 6] = dl; weaveBuf[o + 7] = 1;
      } else {
        const px0 = G.cx + scaleE * l.p[0], py0 = G.cy - scaleE * l.p[1];
        const tl = Math.hypot(l.t[0], l.t[1]) || 1;
        const tx = l.t[0] / tl, ty = l.t[1] / tl;
        const distMid = Math.abs((px0 - midXE) * ty + (py0 - midYE) * tx);
        if (distMid > halfDiagE + scaleE * l.half * Math.max(2.5, maxMul)) continue;
        weaveBuf[o] = l.p[0]; weaveBuf[o + 1] = l.p[1]; weaveBuf[o + 2] = tx; weaveBuf[o + 3] = ty;
        weaveBuf[o + 4] = l.half; weaveBuf[o + 5] = -bigE; weaveBuf[o + 6] = bigE; weaveBuf[o + 7] = 0;
      }
      cnt++;
    } else {
      const rawN = l.n;
      let n0 = rawN[0], n1 = rawN[1], n2 = rawN[2];
      const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
      if (!(nn > 1e-9)) continue;
      n0 /= nn; n1 /= nn; n2 /= nn;
      if (skipHyp && skipHyp(n0, n1, n2)) continue;
      if (isUhp) {
        const rx = G.cosA * n0 - G.sinA * n1;
        const ry = G.sinA * n0 + G.cosA * n1;
        n0 = rx; n1 = ry;
        const a = n2 - n1, absA = Math.abs(a);
        let phi0 = -99, phi1 = 0;
        if (absA > 1e-4) {
          const rc = 1 / absA, uc = n0 / a, ro = rc * Math.cosh(2.5 * l.half);
          if (2 * l.half * G.S * rc < WEAVE_BAND_MIN) continue;
          if (G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20) continue;
          const rOut = rc * Math.cosh(l.half * maxMul);
          const c0 = Math.max(-1, Math.min(1, (uMaxW - uc) / rOut));
          const c1 = Math.max(-1, Math.min(1, (uMinW - uc) / rOut));
          phi0 = Math.max(0, Math.acos(c0) - 0.02);
          phi1 = Math.min(Math.PI, Math.acos(c1) + 0.02);
        } else if (absA > 1e-7) {
          const rc = 1 / absA, uc = n0 / a, ro = rc * Math.cosh(2.5 * l.half);
          if (2 * l.half * G.S * rc < WEAVE_BAND_MIN) continue;
          if (G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20) continue;
        }
        weaveBuf[o] = n0; weaveBuf[o + 1] = n1; weaveBuf[o + 2] = n2; weaveBuf[o + 3] = l.half;
        weaveBuf[o + 4] = phi0; weaveBuf[o + 5] = phi1; weaveBuf[o + 6] = 0; weaveBuf[o + 7] = 0;
        cnt++;
      } else {
        if (isKlein) {
          if (2 * l.half * G.Rpx < WEAVE_BAND_MIN * Math.sqrt(1 + n2 * n2)) continue;
        } else {
          if (2 * l.half * G.Rpx < WEAVE_BAND_MIN * (1 + Math.sqrt(1 + n2 * n2))) continue;
          if (n2 < 0) { n0 = -n0; n1 = -n1; n2 = -n2; }
        }
        weaveBuf[o] = n0; weaveBuf[o + 1] = n1; weaveBuf[o + 2] = n2; weaveBuf[o + 3] = l.half;
        weaveBuf[o + 4] = 0; weaveBuf[o + 5] = 0; weaveBuf[o + 6] = 0; weaveBuf[o + 7] = 0;
        cnt++;
      }
    }
  }
  return cnt;
}

function bindWeaveProg(ctx, frame) {
  const { gl, weaveP, weaveVao } = ctx;
  const { W, H, G, chartRpx, fboDpr, isEuclid, sceneR } = frame;
  gl.useProgram(weaveP.prog);
  gl.bindVertexArray(weaveVao);
  gl.uniform2f(weaveP.u.uSize, W, H);
  gl.uniform2f(weaveP.u.uCenter, G.cx, G.cy);
  gl.uniform1f(weaveP.u.uRpx, chartRpx);
  gl.uniform1f(weaveP.u.uDpr, fboDpr);
  ctx.setChartUniforms(weaveP.u, G, isEuclid);
  setFadeZUniform(gl, weaveP.u.uFadeZ, isEuclid, G, sceneR, false);
}

export function drawPlainWeaveLayer(ctx, frame) {
  const { weave, isEuclid, scaleE, sharpLinear, edgeRgb, hiCol } = frame;
  const { gl, weaveP, weaveInstVbo } = ctx;
  const eRimAdd = isEuclid ? 0.55 / Math.max(1e-6, scaleE) : 0;
  const eGlowAdd = isEuclid ? 2.0 / Math.max(1e-6, scaleE) : 0;

  for (let gi = 0; gi < weave.length; gi++) {
    const g = weave[gi];
    const ls = g && g.lines;
    if (!ls || !ls.length) continue;
    const cnt = packWeaveLines(ctx, frame, ls, g.on ? 2.3 : 1.34);
    if (!cnt) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.weaveBuf.subarray(0, cnt * WEAVE_FLOATS));
    bindWeaveProg(ctx, frame);
    const colRgb = parseHexRgb(g.color);
    const colLin = toColor3(colRgb, sharpLinear);
    const rimLin = toColor3(mixRgb(colRgb, edgeRgb, 0.62), sharpLinear);
    if (g.on) {
      gl.uniform1f(weaveP.u.uHalfMul, 2.3);
      gl.uniform1f(weaveP.u.uHalfAdd, eGlowAdd);
      gl.uniform4f(weaveP.u.uColor, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
    }
    gl.uniform1f(weaveP.u.uHalfMul, 1.34);
    gl.uniform1f(weaveP.u.uHalfAdd, eRimAdd);
    gl.uniform4f(weaveP.u.uColor, rimLin[0], rimLin[1], rimLin[2], 1.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
    gl.uniform1f(weaveP.u.uHalfMul, 1.0);
    gl.uniform1f(weaveP.u.uHalfAdd, 0.0);
    gl.uniform4f(weaveP.u.uColor, colLin[0], colLin[1], colLin[2], 1.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
  }
}

export function drawKagomeWeaveLayer(ctx, frame) {
  // ---- Native WebGL2 Kagome weave: analytic base pile via weaveP + AA cell/coat overlays via kagomePolyP ----
  const {
    weave, isEuclid, isUhp, isKlein, gap, scaleE, funnels, G, W, H,
    sharpLinear, edgeRgb, gCol, hiCol, useBlur, travel, fboDpr, chartRpx,
  } = frame;
  const {
    gl, weaveP, weaveInstVbo, kagomePolyP, kagomeVbo, kagomeVao,
    kagBuf, kagY3, kagPB, kagKB, kagEnx, kagEny, kagCellPool, _p3,
  } = ctx;

  const eRimAdd = isEuclid ? 0.55 / Math.max(1e-6, scaleE) : 0;
  const eHaloAdd = isEuclid ? 1.15 / Math.max(1e-6, scaleE) : 0;
  const eGlowAdd = isEuclid ? 2.0 / Math.max(1e-6, scaleE) : 0;

  const hyp = !isEuclid;
  const GAP = gap || 0.5;
  const E0 = hyp ? 0 : 0.55 / Math.max(1e-6, scaleE);
  const haloMul = 1.34 + GAP;
  const cuffs = hyp && funnels ? funnels.map((f) => {
    const vn = f.n;
    const k = 1 / Math.sqrt(Math.max(1e-300, vn[0] * vn[0] + vn[1] * vn[1] - vn[2] * vn[2]));
    return [vn[0] * k, vn[1] * k, vn[2] * k];
  }) : [];
  const onCuff = (u0, u1, u2) => {
    for (let ci = 0; ci < cuffs.length; ci++) {
      const cf = cuffs[ci];
      if (Math.abs(Math.abs(u0 * cf[0] + u1 * cf[1] - u2 * cf[2]) - 1) < 1e-6) return true;
    }
    return false;
  };
  const tooThinK = (l) => {
    if (!hyp) return false;
    if (isUhp) {
      const rx = G.cosA * l.n[0] - G.sinA * l.n[1], ry = G.sinA * l.n[0] + G.cosA * l.n[1], nz = l.n[2];
      const a = nz - ry;
      if (Math.abs(a) > 1e-7) {
        const rc = 1 / Math.abs(a), uc = rx / a, ro = rc * Math.cosh(2.5 * l.half);
        if (2 * l.half * G.S * rc < WEAVE_BAND_MIN) return true;
        if (G.cx + G.S * (uc + ro) < -20 || G.cx + G.S * (uc - ro) > W + 20) return true;
      }
      return false;
    }
    if (isKlein) return 2 * l.half * G.Rpx < WEAVE_BAND_MIN * Math.sqrt(1 + l.n[2] * l.n[2]);
    return 2 * l.half * G.Rpx < WEAVE_BAND_MIN * (1 + Math.sqrt(1 + l.n[2] * l.n[2]));
  };
  const P = weave.map((g) => {
    const colRgb = parseHexRgb(g.color);
    return { g, colLin: toColor3(colRgb, sharpLinear), rimLin: toColor3(mixRgb(colRgb, edgeRgb, 0.62), sharpLinear), any: false, ls: [] };
  });
  let cmax = 0, nls = 0;
  for (let gi = 0; gi < P.length; gi++) {
    const q = P[gi];
    const src = q.g && q.g.lines;
    if (!src || !src.length) continue;
    for (let li = 0; li < src.length; li++) {
      const l = src[li];
      if (!(l.half > 0) || tooThinK(l)) continue;
      const rim = l.half * 1.34 + E0;
      const halo = rim + l.half * GAP + (hyp ? 0 : 0.6 / Math.max(1e-6, scaleE));
      if (!q.g.on) {
        let nv;
        if (hyp) {
          const v = l.n;
          const k = 1 / Math.sqrt(Math.max(1e-300, v[0] * v[0] + v[1] * v[1] - v[2] * v[2]));
          nv = [v[0] * k, v[1] * k, v[2] * k];
        } else {
          const m0 = -l.t[1], m1 = l.t[0];
          nv = [m0, m1, m0 * l.p[0] + m1 * l.p[1]];
        }
        q.ls.push({ half: l.half, rim, halo, id: q.ls.length, gi, g: nls++, n: nv, n0: nv[0], n1: nv[1], n2: nv[2] });
        if (halo > cmax) cmax = halo;
      }
      q.any = true;
    }
  }
  // Base pile (analytic GPU bands)
  let below = false;
  for (let gi = 0; gi < P.length; gi++) {
    const q = P[gi];
    if (q.g.on || !q.any) continue;
    if (below) {
      const hCnt = packWeaveLines(ctx, frame, q.g.lines, haloMul, cuffs.length ? onCuff : null);
      if (hCnt) {
        gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.weaveBuf.subarray(0, hCnt * WEAVE_FLOATS));
        bindWeaveProg(ctx, frame);
        gl.uniform1f(weaveP.u.uHalfMul, haloMul);
        gl.uniform1f(weaveP.u.uHalfAdd, eHaloAdd);
        gl.uniform4f(weaveP.u.uColor, gCol[0], gCol[1], gCol[2], 1.0);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, hCnt);
      }
    }
    const cnt = packWeaveLines(ctx, frame, q.g.lines, 1.34);
    if (cnt) {
      gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.weaveBuf.subarray(0, cnt * WEAVE_FLOATS));
      bindWeaveProg(ctx, frame);
      gl.uniform1f(weaveP.u.uHalfMul, 1.34);
      gl.uniform1f(weaveP.u.uHalfAdd, eRimAdd);
      gl.uniform4f(weaveP.u.uColor, q.rimLin[0], q.rimLin[1], q.rimLin[2], 1.0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
      gl.uniform1f(weaveP.u.uHalfMul, 1.0);
      gl.uniform1f(weaveP.u.uHalfAdd, 0.0);
      gl.uniform4f(weaveP.u.uColor, q.colLin[0], q.colLin[1], q.colLin[2], 1.0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
    }
    below = true;
  }
  // Level-1 crossing cells and Level-2 coats into screen-space AA triangle buffers
  const NP = P.length, OV = new Uint8Array(NP * NP);
  for (let i = 0; i < NP; i++) for (const j of P[i].g.over || []) if (j < NP) OV[i * NP + j] = 1;
  for (let i = 0; i < NP; i++) for (let j = i + 1; j < NP; j++) if (!OV[i * NP + j]) OV[j * NP + i] = 1;
  const ups = P.map((q, i) => {
    const L = [];
    for (let s = 0; s < NP; s++) if (s !== i && OV[s * NP + i] && !P[s].g.on && P[s].any) for (const c of P[s].ls) L.push(c);
    return L;
  });
  const flat3 = (L) => { const A = new Float64Array(3 * L.length); for (let k = 0; k < L.length; k++) { const c = L[k]; A[3 * k] = c.n0; A[3 * k + 1] = c.n1; A[3 * k + 2] = c.n2; } return A; };
  const ups3 = ups.map(flat3), ls3 = P.map((q) => flat3(q.ls));
  const farOf = (w, sin) => (hyp ? Math.asinh(Math.sinh(w) / Math.max(1e-6, sin)) : w / Math.max(1e-6, sin));
  // During active motion blur, sub-pixel/tiny crossings (< 2.5..4 px) dissolve inside the blur while the
  // analytic weaveP base pile remains intact; at rest or slow drift, keep exact 1.0 px crossing detail.
  const kagMinPx = useBlur && travel >= 2.5 ? Math.min(4.0, 1.0 + 0.10 * travel) : 1.0;
  const kagBendMul = useBlur && travel >= 4.0 ? 2.5 : 1.0;
  const frameOf = (a, b, wa, wb) => {
    const na = a.n, nb = b.n;
    if (hyp) {
      const g = na[0] * nb[0] + na[1] * nb[1] - na[2] * nb[2], den = 1 - g * g;
      if (!(den > 1e-12)) return null;
      const c0 = na[1] * nb[2] - na[2] * nb[1], c1 = na[2] * nb[0] - na[0] * nb[2], c2 = -(na[0] * nb[1] - na[1] * nb[0]);
      const cc = -(c0 * c0 + c1 * c1 - c2 * c2);
      if (!(cc > 0)) return null;
      const sc = c2 < 0 ? -1 : 1, k = sc / Math.sqrt(cc);
      kagY3[0] = c0 * k; kagY3[1] = c1 * k; kagY3[2] = c2 * k;
      projectInto(G, kagY3, _p3);
      const sin = Math.sqrt(den), px = (_p3[2] * (wa + wb)) / sin, m = 2 * px + 4;
      if (!(px > kagMinPx) || !(_p3[0] > -m && _p3[0] < W + m && _p3[1] > -m && _p3[1] < H + m)) return null;
      return { X: [kagY3[0], kagY3[1], kagY3[2]], na, nb, g, den, id: 1 / den, c: [c0, c1, c2], cc, sc, k, sin, px, ppu: _p3[2] };
    }
    const det = na[0] * nb[1] - na[1] * nb[0];
    if (!(Math.abs(det) > 1e-9)) return null;
    const x0 = (na[2] * nb[1] - na[1] * nb[2]) / det, y0 = (na[0] * nb[2] - nb[0] * na[2]) / det;
    const sin = Math.abs(det), px = (scaleE * (wa + wb)) / sin, m = 2 * px + 4, sx = G.cx + scaleE * x0, sy = G.cy - scaleE * y0;
    if (!(sx > -m && sx < W + m && sy > -m && sy < H + m)) return null;
    return { X: [x0, y0, 1], na, nb, det, sin, px, ppu: scaleE };
  };
  const buf = kagBuf, y3 = kagY3;
  let nb = 0;
  const DISC = hyp && G.chartId !== 1 && G.chartId !== 2, GR = G.Rpx, GX = G.cx, GY = G.cy;
  const put2 = (x0, x1, x2) => {
    if (DISC) { const k = GR / (1 + x2); buf[nb++] = GX + k * x0; buf[nb++] = GY - k * x1; return; }
    y3[0] = x0; y3[1] = x1; y3[2] = x2;
    projectInto(G, y3, _p3);
    buf[nb++] = _p3[0]; buf[nb++] = _p3[1];
  };
  const at = (F, u, v) => {
    const { na, nb: mb, g, id, c, k } = F, al = (u - g * v) * id, be = (v - g * u) * id;
    const ga = k * Math.sqrt(Math.max(0, 1 + al * al + be * be + 2 * al * be * g));
    put2(al * na[0] + be * mb[0] + ga * c[0], al * na[1] + be * mb[1] + ga * c[1], al * na[2] + be * mb[2] + ga * c[2]);
  };
  const piecesFor = (bend) => {
    const b = bend / kagBendMul;
    return b < 0.2 ? 1 : b < 0.8 ? 2 : b < 3.2 ? 4 : b < 12.8 ? 8 : 16;
  };
  const bendOf = (i, j, k) => Math.hypot(buf[2 * j] - 0.5 * (buf[2 * i] + buf[2 * k]), buf[2 * j + 1] - 0.5 * (buf[2 * i + 1] + buf[2 * k + 1]));
  const PC = ctx._kagPc;
  const pieces = (F, wa, wb, wi) => {
    const U = Math.sinh(wa), V = Math.sinh(wb), Vi = Math.sinh(wi);
    nb = 0; at(F, U, -V); at(F, U, 0); at(F, U, V); at(F, 0, V); at(F, -U, V); at(F, -U, 0); at(F, -U, -V); at(F, 0, -V);
    at(F, U, Vi); at(F, 0, Vi); at(F, -U, Vi); at(F, -U, -Vi); at(F, 0, -Vi); at(F, U, -Vi);
    PC.side = piecesFor(Math.max(bendOf(0, 1, 2), bendOf(4, 5, 6)));
    PC.ends = piecesFor(Math.max(bendOf(2, 3, 4), bendOf(6, 7, 0), bendOf(8, 9, 10), bendOf(11, 12, 13)));
    return PC;
  };
  const aaPx = 0.65 / Math.max(0.5, fboDpr);
  const pushPolyBuf = (dst, nPts) => {
    if (nPts < 3 || nPts > 200) return;
    let ar = 0;
    for (let i = 0; i < nPts; i++) {
      const j = i + 1 === nPts ? 0 : i + 1;
      ar += buf[2 * i] * buf[2 * j + 1] - buf[2 * j] * buf[2 * i + 1];
    }
    if (!Number.isFinite(ar) || Math.abs(ar) < 1e-6) return;
    const outSign = ar >= 0 ? 1 : -1;
    const need = dst.len + (9 * nPts - 6) * 3;
    if (need > dst.buf.length) {
      let next = dst.buf.length || 512;
      while (next < need) next *= 2;
      const grown = new Float32Array(next);
      if (dst.len) grown.set(dst.buf.subarray(0, dst.len));
      dst.buf = grown;
    }
    const out = dst.buf;
    let w = dst.len;
    const x0 = buf[0], y0 = buf[1];
    for (let i = 1; i < nPts - 1; i++) {
      out[w++] = x0; out[w++] = y0; out[w++] = 1;
      out[w++] = buf[2 * i]; out[w++] = buf[2 * i + 1]; out[w++] = 1;
      out[w++] = buf[2 * (i + 1)]; out[w++] = buf[2 * (i + 1) + 1]; out[w++] = 1;
    }
    for (let i = 0; i < nPts; i++) {
      const j = i + 1 === nPts ? 0 : i + 1;
      const dx = buf[2 * j] - buf[2 * i], dy = buf[2 * j + 1] - buf[2 * i + 1];
      const l = Math.hypot(dx, dy);
      if (l > 1e-6) { kagEnx[i] = (outSign * dy) / l; kagEny[i] = (-outSign * dx) / l; }
      else { kagEnx[i] = 0; kagEny[i] = 0; }
    }
    for (let i = 0; i < nPts; i++) {
      const j = i + 1 === nPts ? 0 : i + 1;
      const pi = i === 0 ? nPts - 1 : i - 1;
      let nxi = kagEnx[pi] + kagEnx[i], nyi = kagEny[pi] + kagEny[i];
      const li = Math.hypot(nxi, nyi);
      const mi = li > 1e-5 ? Math.min(1.6, 1 / Math.max(0.4, (nxi * kagEnx[i] + nyi * kagEny[i]) / li)) : 1;
      if (li > 1e-5) { nxi = (nxi / li) * aaPx * mi; nyi = (nyi / li) * aaPx * mi; }
      else { nxi = kagEnx[i] * aaPx; nyi = kagEny[i] * aaPx; }
      let nxj = kagEnx[i] + kagEnx[j], nyj = kagEny[i] + kagEny[j];
      const lj = Math.hypot(nxj, nyj);
      const mj = lj > 1e-5 ? Math.min(1.6, 1 / Math.max(0.4, (nxj * kagEnx[i] + nyj * kagEny[i]) / lj)) : 1;
      if (lj > 1e-5) { nxj = (nxj / lj) * aaPx * mj; nyj = (nyj / lj) * aaPx * mj; }
      else { nxj = kagEnx[i] * aaPx; nyj = kagEny[i] * aaPx; }
      const ax = buf[2 * i], ay = buf[2 * i + 1], bx = buf[2 * j], by = buf[2 * j + 1];
      out[w++] = ax; out[w++] = ay; out[w++] = 1;
      out[w++] = bx; out[w++] = by; out[w++] = 1;
      out[w++] = bx + nxj; out[w++] = by + nyj; out[w++] = 0;
      out[w++] = ax; out[w++] = ay; out[w++] = 1;
      out[w++] = bx + nxj; out[w++] = by + nyj; out[w++] = 0;
      out[w++] = ax + nxi; out[w++] = ay + nyi; out[w++] = 0;
    }
    dst.len = w;
  };
  const lay = (dst, F, wa, wb, side, ends = 1) => {
    nb = 0;
    if (hyp) {
      const U = Math.sinh(wa), V = Math.sinh(wb);
      for (let i = 0; i <= side; i++) at(F, U, -V + (2 * V * i) / side);
      for (let k = 1; k < ends; k++) at(F, U - (2 * U * k) / ends, V);
      for (let i = 0; i <= side; i++) at(F, -U, V - (2 * V * i) / side);
      for (let k = 1; k < ends; k++) at(F, -U + (2 * U * k) / ends, -V);
    } else {
      const { na, nb: mb, det } = F;
      const ca0 = na[2] + wa, ca1 = na[2] - wa, cb0 = mb[2] - wb, cb1 = mb[2] + wb;
      buf[nb++] = GX + scaleE * ((ca0 * mb[1] - na[1] * cb0) / det); buf[nb++] = GY - scaleE * ((na[0] * cb0 - mb[0] * ca0) / det);
      buf[nb++] = GX + scaleE * ((ca0 * mb[1] - na[1] * cb1) / det); buf[nb++] = GY - scaleE * ((na[0] * cb1 - mb[0] * ca0) / det);
      buf[nb++] = GX + scaleE * ((ca1 * mb[1] - na[1] * cb1) / det); buf[nb++] = GY - scaleE * ((na[0] * cb1 - mb[0] * ca1) / det);
      buf[nb++] = GX + scaleE * ((ca1 * mb[1] - na[1] * cb0) / det); buf[nb++] = GY - scaleE * ((na[0] * cb0 - mb[0] * ca1) / det);
    }
    pushPolyBuf(dst, nb >> 1);
  };
  const makeLayer = () => ({ buf: new Float32Array(512), len: 0 });
  const cells = kagCellPool;
  for (const c of cells.values()) { c.halo.len = 0; c.rim.len = 0; c.body.len = 0; }
  const cellOf = (k) => {
    let c = cells.get(k);
    if (!c) cells.set(k, (c = { halo: makeLayer(), rim: makeLayer(), body: makeLayer() }));
    return c;
  };
  const PB = kagPB, pbuf = (k) => PB[k] || (PB[k] = new Float64Array(3 * 200));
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
  const polyV = (F, wa, v0, v1, side, A, ends) => {
    const U = hyp ? Math.sinh(wa) : wa;
    if (!hyp) { ptInto(F, U, v0, A, 0); ptInto(F, U, v1, A, 3); ptInto(F, -U, v1, A, 6); ptInto(F, -U, v0, A, 9); return 4; }
    let nPts = 0;
    for (let i = 0; i <= side; i++) ptInto(F, U, v0 + ((v1 - v0) * i) / side, A, 3 * nPts++);
    for (let k = 1; k < ends; k++) ptInto(F, U - (2 * U * k) / ends, v1, A, 3 * nPts++);
    for (let i = 0; i <= side; i++) ptInto(F, -U, v1 - ((v1 - v0) * i) / side, A, 3 * nPts++);
    for (let k = 1; k < ends; k++) ptInto(F, -U + (2 * U * k) / ends, v0, A, 3 * nPts++);
    return nPts;
  };
  const basePoly = (F, wa, wb, side, A, ends = 1) => {
    const V = hyp ? Math.sinh(wb) : wb;
    return polyV(F, wa, -V, V, side, A, ends);
  };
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
  const clipInto = (A, nPts, e, sg, S, B) => {
    let k0 = -1;
    for (let k = 0; k < nPts; k++) if (sg * (A[3 * k] * e.n0 + A[3 * k + 1] * e.n1 - A[3 * k + 2] * e.n2) - S <= 0) { k0 = k; break; }
    if (k0 < 0) return 0;
    let m = 0, ex = -1;
    for (let i = 0; i < nPts && m < 198; i++) {
      const k = (k0 + i) % nPts, p = 3 * k, r = 3 * ((k + 1) % nPts);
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
  const layPoly = (dst, A, nPts) => {
    if (nPts < 3) return;
    nb = 0;
    for (let k = 0; k < 3 * nPts; k += 3) {
      if (hyp) put2(A[k], A[k + 1], A[k + 2]);
      else { buf[nb++] = GX + scaleE * A[k]; buf[nb++] = GY - scaleE * A[k + 1]; }
    }
    pushPolyBuf(dst, nPts);
  };
  const cutOut = (dst, A, nPts, outs, wo, k) => {
    if (k >= outs.length) { layPoly(dst, A, nPts); return; }
    const z = outs[k], Wz = hyp ? Math.sinh(z.halo + wo) : z.halo + wo, B = pbuf(2 + 2 * k), C = pbuf(3 + 2 * k);
    const m1 = clipInto(A, nPts, z, -1, -Wz, B), m2 = clipInto(A, nPts, z, 1, -Wz, C);
    if (m1 >= 3) cutOut(dst, B, m1, outs, wo, k + 1);
    if (m2 >= 3) cutOut(dst, C, m2, outs, wo, k + 1);
  };
  const hits = [];
  for (let i = 0; i < NP; i++) {
    const q = P[i];
    if (q.g.on || !q.any || !q.g.over || !q.g.over.length) continue;
    for (const j of q.g.over) {
      const r = P[j];
      if (!r || r.g.on || !r.any) continue;
      const R3 = ls3[j], RL = r.ls;
      for (const a of q.ls) for (let t = 0, kb = 0; kb < RL.length; kb++, t += 3) {
        if (hyp) { const gv = a.n0 * R3[t] + a.n1 * R3[t + 1] - a.n2 * R3[t + 2]; if (!(gv * gv < 1 - 1e-12)) continue; }
        const b = RL[kb], F = frameOf(a, b, a.halo, b.halo);
        if (!F) continue;
        const px = 1 / F.ppu, cl = cellOf(1024 + i), pp = hyp ? pieces(F, a.halo, b.halo + px, b.halo) : KAG_PC1, side = pp.side, ends = pp.ends;
        lay(cl.halo, F, a.halo, b.halo, side, ends);
        lay(cl.rim, F, a.rim, b.halo + 0.5 * px, side, ends);
        lay(cl.body, F, a.half, b.halo + px, side, ends);
        if (F.px < 2 || !ups[i].length) continue;
        const lim = farOf(a.halo + b.halo + px, F.sin) + cmax + px;
        hits.push({ i, j, a, b, F, px, lim: hyp ? Math.sinh(lim) : lim });
      }
    }
  }
  const byKey = new Map(), NLS = nls, cand = [];
  for (let hi = 0; hi < hits.length; hi++) {
    const h = hits[hi], X0 = h.F.X[0], X1 = h.F.X[1], X2 = h.F.X[2], lim = h.lim, L = ups[h.i], L3 = ups3[h.i], a = h.a, b = h.b;
    let nk = 0;
    for (let k = 0, t = 0; k < L.length; k++, t += 3) {
      const off = X0 * L3[t] + X1 * L3[t + 1] - X2 * L3[t + 2];
      if (off > lim || off < -lim) continue;
      const c = L[k];
      if (!OV[c.gi * NP + h.j] || byKey.has(c.g * NLS + a.g) || byKey.has(c.g * NLS + b.g)) continue;
      if (!nk) nk = basePoly(h.F, a.halo, b.halo + h.px, 2, kagKB, 2);
      const Wc = (hyp ? Math.sinh(c.halo) : c.halo) + h.px;
      let lo = Infinity, up = -Infinity;
      for (let t2 = 0; t2 < 3 * nk; t2 += 3) { const o = kagKB[t2] * c.n0 + kagKB[t2 + 1] * c.n1 - kagKB[t2 + 2] * c.n2; if (o < lo) lo = o; if (o > up) up = o; }
      if (lo > Wc || up < -Wc) continue;
      let x = a, F = frameOf(c, a, c.halo, a.halo);
      if (!F) { x = b; F = frameOf(c, b, c.halo, b.halo); if (!F) continue; }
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
  for (const q of cand) {
    const { c, x, F, pc } = q, outs = q.outs, tops = q.tops, cl = cellOf(2048 + c.gi), pp = hyp ? pieces(F, c.halo, x.halo + pc, x.halo) : KAG_PC1, side = pp.side, ends = pp.ends;
    if (tops && x.halo > 2 * pc) {
      const all = outs ? outs.concat(tops) : tops, vm = hyp ? Math.sinh(x.halo - pc) : x.halo - pc, A = pbuf(0);
      for (let k = 0; k < 3; k++) {
        const dst = k === 0 ? cl.halo : k === 1 ? cl.rim : cl.body, w = k === 0 ? c.halo : k === 1 ? c.rim : c.half;
        const xe = x.halo + 0.5 * k * pc, ve = hyp ? Math.sinh(xe) : xe, wo = (1 - 0.5 * k) * pc, se = Math.max(1, Math.ceil((side * (ve - vm)) / (2 * ve)));
        let nPts = polyV(F, w, -vm, vm, side, A, ends);
        if (nPts >= 3) { if (outs) cutOut(dst, A, nPts, outs, wo, 0); else layPoly(dst, A, nPts); }
        nPts = polyV(F, w, vm, ve, se, A, ends);
        if (nPts >= 3) cutOut(dst, A, nPts, all, wo, 0);
        nPts = polyV(F, w, -ve, -vm, se, A, ends);
        if (nPts >= 3) cutOut(dst, A, nPts, all, wo, 0);
      }
      continue;
    }
    if (!outs) { lay(cl.halo, F, c.halo, x.halo, side, ends); lay(cl.rim, F, c.rim, x.halo + 0.5 * pc, side, ends); lay(cl.body, F, c.half, x.halo + pc, side, ends); continue; }
    let nPts = basePoly(F, c.halo, x.halo, side, pbuf(0), ends);
    if (nPts >= 3) cutOut(cl.halo, pbuf(0), nPts, outs, pc, 0);
    nPts = basePoly(F, c.rim, x.halo + 0.5 * pc, side, pbuf(0), ends);
    if (nPts >= 3) cutOut(cl.rim, pbuf(0), nPts, outs, 0.5 * pc, 0);
    nPts = basePoly(F, c.half, x.halo + pc, side, pbuf(0), ends);
    if (nPts >= 3) cutOut(cl.body, pbuf(0), nPts, outs, 0, 0);
  }
  // Single VBO upload + ordered draws for all Level-1 cells and Level-2 coats
  const drawList = [];
  let totalFloats = 0;
  const enqueueCl = (cl, q) => {
    if (cl.halo.len) { drawList.push([cl.halo, gCol]); totalFloats += cl.halo.len; }
    if (cl.rim.len) { drawList.push([cl.rim, q.rimLin]); totalFloats += cl.rim.len; }
    if (cl.body.len) { drawList.push([cl.body, q.colLin]); totalFloats += cl.body.len; }
  };
  for (let i = 0; i < NP; i++) { const cl = cells.get(1024 + i); if (cl) enqueueCl(cl, P[i]); }
  for (let oi = 0; oi < ord2.length; oi++) { const i = ord2[oi]; const cl = cells.get(2048 + i); if (cl) enqueueCl(cl, P[i]); }
  if (totalFloats > 0) {
    ctx.ensureKagomeCap(totalFloats);
    const kagomeVtxBuf = ctx.kagomeVtxBuf;
    let off = 0;
    const ranges = new Array(drawList.length);
    for (let di = 0; di < drawList.length; di++) {
      const [layer, col] = drawList[di];
      kagomeVtxBuf.set(layer.buf.subarray(0, layer.len), off);
      ranges[di] = [off / 3, layer.len / 3, col];
      off += layer.len;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, kagomeVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, kagomeVtxBuf.subarray(0, off));
    gl.useProgram(kagomePolyP.prog);
    gl.bindVertexArray(kagomeVao);
    gl.uniform2f(kagomePolyP.u.uSize, W, H);
    gl.uniform2f(kagomePolyP.u.uCenter, G.cx, G.cy);
    gl.uniform1f(kagomePolyP.u.uRpx, chartRpx);
    gl.uniform1f(kagomePolyP.u.uDpr, fboDpr);
    ctx.setChartUniforms(kagomePolyP.u, G, isEuclid);
    setFadeZUniform(gl, kagomePolyP.u.uFadeZ, isEuclid, G, frame.sceneR, false);
    for (let di = 0; di < ranges.length; di++) {
      const [firstV, countV, col] = ranges[di];
      gl.uniform4f(kagomePolyP.u.uColor, col[0], col[1], col[2], 1.0);
      gl.drawArrays(gl.TRIANGLES, firstV, countV);
    }
  }
  // Selected band on top with glow
  for (let gi = 0; gi < P.length; gi++) {
    const q = P[gi];
    if (!q.g.on || !q.any) continue;
    const cnt = packWeaveLines(ctx, frame, q.g.lines, 2.3);
    if (!cnt) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.weaveBuf.subarray(0, cnt * WEAVE_FLOATS));
    bindWeaveProg(ctx, frame);
    gl.uniform1f(weaveP.u.uHalfMul, 2.3);
    gl.uniform1f(weaveP.u.uHalfAdd, eGlowAdd);
    gl.uniform4f(weaveP.u.uColor, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
    gl.uniform1f(weaveP.u.uHalfMul, 1.34);
    gl.uniform1f(weaveP.u.uHalfAdd, eRimAdd);
    gl.uniform4f(weaveP.u.uColor, q.rimLin[0], q.rimLin[1], q.rimLin[2], 1.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
    gl.uniform1f(weaveP.u.uHalfMul, 1.0);
    gl.uniform1f(weaveP.u.uHalfAdd, 0.0);
    gl.uniform4f(weaveP.u.uColor, q.colLin[0], q.colLin[1], q.colLin[2], 1.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, cnt);
  }
}

export function drawWeaveLayer(ctx, frame) {
  if (!frame.weave || !frame.weave.length) return;
  if (!frame.woven) drawPlainWeaveLayer(ctx, frame);
  else drawKagomeWeaveLayer(ctx, frame);
}

// ---- 6. Chainmail ribbons, fills, and collapsed dots (tier by tier, last cone point lowest) ----

function drawRibbonBatchPass(ctx, frame, poly, entry, geom, instCount, vbo, byteOff, minAdd, mulAdd, r, g, b, a, thin = 0) {
  const { gl, dotP, ribbonP } = ctx;
  const { W, H, G, chartRpx, fboDpr, ribbon, zWmax, isEuclid, sceneR } = frame;
  const progObj = entry.collapsed ? dotP : ribbonP;
  gl.useProgram(progObj.prog);
  if (entry.collapsed) ctx.bindDotInstAttrib(vbo, byteOff);
  else ctx.bindInstAttrib(geom, vbo, byteOff);
  gl.uniform2f(progObj.u.uSize, W, H);
  gl.uniform2f(progObj.u.uCenter, G.cx, G.cy);
  gl.uniform1f(progObj.u.uRpx, chartRpx);
  gl.uniform1f(progObj.u.uDpr, fboDpr);
  gl.uniform1f(progObj.u.uRib2, (poly.rib || ribbon) * 2);
  gl.uniform1f(progObj.u.uWmax, ctx.ribbonWmax(poly, zWmax));
  ctx.setChartUniforms(progObj.u, G, isEuclid);
  setFadeZUniform(gl, progObj.u.uFadeZ, isEuclid, G, sceneR, !!poly.open);
  if (entry.collapsed) {
    gl.uniform3f(progObj.u.uPt, entry.pt[0], entry.pt[1], entry.pt[2]);
  } else if (progObj.u.uCenterPt !== undefined && progObj.u.uCenterPt !== null) {
    const cp = entry.centerPt || DEFAULT_CENTER_PT;
    gl.uniform3f(progObj.u.uCenterPt, cp[0], cp[1], cp[2]);
  }
  gl.uniform2f(progObj.u.uPass, minAdd, mulAdd);
  if (progObj.u.uThin) gl.uniform1f(progObj.u.uThin, thin === 3 ? 3 : (poly.fine ? thin : 0));
  gl.uniform4f(progObj.u.uColor, r, g, b, a);
  if (entry.collapsed) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
  else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, geom.vertCount, instCount);
}

function drawFillStrandList(ctx, frame, fillStrands, baseList, extraList, totalAt, colLin, cullPxMin, flipFilter = 0) {
  if (!fillStrands.length) return;
  const { gl, commaP, instVbo } = ctx;
  const { W, H, G, chartRpx, fboDpr, isEuclid, isDisc, isUhp, scaleE, useCull } = frame;
  ctx.ensureInstCap(totalAt);
  const instBuf = ctx.instBuf;
  gl.useProgram(commaP.prog);
  gl.uniform2f(commaP.u.uSize, W, H);
  gl.uniform2f(commaP.u.uCenter, G.cx, G.cy);
  gl.uniform1f(commaP.u.uRpx, chartRpx);
  gl.uniform1f(commaP.u.uDpr, fboDpr);
  ctx.setChartUniforms(commaP.u, G, isEuclid);
  setFadeZUniform(gl, commaP.u.uFadeZ, isEuclid, G, frame.sceneR, false);
  gl.uniform4f(commaP.u.uColor, colLin[0], colLin[1], colLin[2], 1.0);
  for (let fi = 0; fi < fillStrands.length; fi++) {
    const { entry, cullReach } = fillStrands[fi];
    const euPad = isEuclid ? scaleE * entry.maxExtent + 20 : 0;
    const uhpPad = isUhp ? 24 : 0;
    let count = 0;
    for (let li = 0; li < 2; li++) {
      const list = li === 0 ? baseList : extraList;
      if (!list || !list.length) continue;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        const T = c.T;
        if (flipFilter && ((T[0] * T[4] - T[1] * T[3] < 0) ? -1 : 1) !== flipFilter) continue;
        if (isEuclid) {
          if (c.p) {
            const px = G.cx + scaleE * c.p[0];
            const py = G.cy - scaleE * c.p[1];
            if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
          }
        } else {
          if (useCull && (isDisc || isUhp) && T[8] >= 1) {
            const p0x = T[2], p0y = T[5], p0z = T[8];
            if (isDisc) {
              const k0 = G.Rpx / (1 + p0z);
              if (k0 * entry.maxScaleMul <= 0.92) continue;
            } else {
              const rx = G.cosA * p0x - G.sinA * p0y;
              const ry = G.sinA * p0x + G.cosA * p0y;
              const den = p0z - ry;
              if (den > 1e-5) {
                const k0 = G.S / den;
                if (k0 * entry.maxScaleMul <= 0.92) continue;
                const sx0 = G.cx + k0 * rx;
                const rBall = k0 * entry.sinhMaxR + uhpPad;
                if (sx0 + rBall < 0 || sx0 - rBall > W) continue;
                if (G.y0 - k0 * entry.expNegMaxR + uhpPad < 0) continue;
                if (G.y0 - k0 * entry.maxScaleMul - uhpPad > G.y0 + uhpPad) continue;
              }
            }
          }
          const sm = c.p ? (isDisc ? G.Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : G.Rpx;
          if (cullReach > 0 && c.p && cullReach * sm < cullPxMin) continue;
        }
        const o = count++ * 9;
        instBuf[o] = T[0]; instBuf[o + 1] = T[3]; instBuf[o + 2] = T[6];
        instBuf[o + 3] = T[1]; instBuf[o + 4] = T[4]; instBuf[o + 5] = T[7];
        instBuf[o + 6] = T[2]; instBuf[o + 7] = T[5]; instBuf[o + 8] = T[8];
      }
    }
    if (!count) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, count * 9));
    ctx.bindCommaInstAttrib(entry.slot, instVbo, 0);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, entry.slot.vertCount, count);
  }
}

function packStrandInstances(ctx, frame, sInfo, baseList, extraList, tinyBase, midBase, loBase, hiBase, allowStripLod, cullPxMin, hiPxMin, outCounts, flipFilter = 0) {
  const { cullReach, entry, poly } = sInfo;
  const { isEuclid, isDisc, isUhp, isKlein, scaleE, zWmax, levelGap, G, W, H, useCull } = frame;
  const { instBuf, loInstBuf, midInstBuf, tinyInstBuf } = ctx;
  let tinyCount = 0;
  let midCount = 0;
  let loCount = 0;
  let hiCount = 0;
  const padWmax = ctx.strandWmaxPad(poly, zWmax);
  const euPad = isEuclid ? scaleE * entry.maxExtent + padWmax + 4 : 0;
  const uhpPad = isUhp ? padWmax + 12 : 0;
  const useLodHere = allowStripLod && !entry.collapsed && !!(entry.tiny || entry.mid);
  const hasLevel = poly.level !== undefined && levelGap > 0;

  for (let li = 0; li < 2; li++) {
    const list = li === 0 ? baseList : extraList;
    if (!list || !list.length) continue;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const T = c.T;
      if (flipFilter && ((T[0] * T[4] - T[1] * T[3] < 0) ? -1 : 1) !== flipFilter) continue;
      let bucket = 2; // 0: tiny, 1: mid, 2: lo, 3: hi
      if (isEuclid) {
        if (hasLevel) {
          const gapL = levelGap * scaleE;
          const every = gapL >= 7 ? 1 : gapL >= 3.5 ? 2 : gapL >= 1.75 ? 4 : 8;
          if (poly.level % every) continue;
        }
        if (c.p) {
          const px = G.cx + scaleE * c.p[0];
          const py = G.cy - scaleE * c.p[1];
          if (px + euPad < 0 || px - euPad > W || py + euPad < 0 || py - euPad > H) continue;
        }
        bucket = entry.hi && scaleE >= 10 ? 3 : 2;
      } else {
        let k0 = 0;
        if (useCull && (isDisc || isUhp) && T[8] >= 1) {
          const p0x = T[2], p0y = T[5], p0z = T[8];
          if (isDisc) {
            k0 = G.Rpx / (1 + p0z);
            if (k0 * entry.maxScaleMul <= 1.04) continue;
          } else {
            const rx = G.cosA * p0x - G.sinA * p0y;
            const ry = G.sinA * p0x + G.cosA * p0y;
            const den = p0z - ry;
            if (den > 1e-5) {
              k0 = G.S / den;
              if (k0 * entry.maxScaleMul <= 1.04) continue;
              const sx0 = G.cx + k0 * rx;
              const rBall = k0 * entry.sinhMaxR + uhpPad;
              if (sx0 + rBall < 0 || sx0 - rBall > W) continue;
              if (G.y0 - k0 * entry.expNegMaxR + uhpPad < 0) continue;
              if (G.y0 - k0 * entry.maxScaleMul - uhpPad > G.y0 + uhpPad) continue;
            }
          }
        }
        const sm = c.p ? (isDisc ? G.Rpx / (1 + c.p[2]) : scaleMax(G, c.p)) : G.Rpx;
        if (hasLevel) {
          const gapL = levelGap * sm;
          const every = gapL >= 7 ? 1 : gapL >= 3.5 ? 2 : gapL >= 1.75 ? 4 : 8;
          if (poly.level % every) continue;
        }
        if (cullReach > 0 && c.p && cullReach * sm < cullPxMin) continue;
        const sLod = isKlein && c.p ? G.Rpx / (c.p[2] * Math.sqrt(Math.max(1, c.p[2]))) : sm;
        if (entry.hi && (!c.p || entry.hiFactor * sLod >= hiPxMin)) {
          bucket = 3;
        } else if (useLodHere) {
          const kRef = k0 > 0 ? k0 : sm;
          const radPx = kRef * entry.sinhMaxR;
          if (entry.tiny && radPx <= 12) bucket = 0;
          else if (entry.mid && radPx <= 36) bucket = 1;
        }
      }
      let buf, o;
      if (bucket === 3) { buf = instBuf; o = (hiBase + hiCount++) * 9; }
      else if (bucket === 2) { buf = loInstBuf; o = (loBase + loCount++) * 9; }
      else if (bucket === 1) { buf = midInstBuf; o = (midBase + midCount++) * 9; }
      else { buf = tinyInstBuf; o = (tinyBase + tinyCount++) * 9; }
      buf[o] = T[0]; buf[o + 1] = T[3]; buf[o + 2] = T[6];
      buf[o + 3] = T[1]; buf[o + 4] = T[4]; buf[o + 5] = T[7];
      buf[o + 6] = T[2]; buf[o + 7] = T[5]; buf[o + 8] = T[8];
    }
  }
  outCounts.tinyCount = tinyCount;
  outCounts.midCount = midCount;
  outCounts.loCount = loCount;
  outCounts.hiCount = hiCount;
}

function runRibbonPassList(ctx, frame, batches, wantLook, minAdd, mulAdd, r, g, b, a, thin = 0) {
  for (let bi = 0; bi < batches.length; bi++) {
    const bInfo = batches[bi];
    if (wantLook && bInfo.look !== wantLook) continue;
    drawRibbonBatchPass(ctx, frame, bInfo.poly, bInfo.entry, bInfo.geom, bInfo.instCount, bInfo.vbo, bInfo.byteOff, minAdd, mulAdd, r, g, b, a, thin);
  }
}

export function drawRibbonsLayer(ctx, frame) {
  const { collar, n, byF, rimByF, isEuclid, lod, useBlur, colors, sharpLinear, edgeRgb, selC, hiCol } = frame;
  if (!collar || !collar.length) return;
  const { gl, instVbo, loInstVbo, midInstVbo, tinyInstVbo, _strandCounts } = ctx;
  const cullPxMin = 0.9;
  const hiPxMin = 1.8 + 2.4 * lod;
  const allowStripLod = !!flag('chain.stripLod') && !isEuclid && (useBlur || lod > 0);
  const activeStrands = ctx._activeStrands || (ctx._activeStrands = []);
  const fillStrands = ctx._fillStrands || (ctx._fillStrands = []);
  const batches = ctx._batches || (ctx._batches = []);
  const tinyBatches = ctx._tinyBatches || (ctx._tinyBatches = []);
  const midBatches = ctx._midBatches || (ctx._midBatches = []);
  const loBatches = ctx._loBatches || (ctx._loBatches = []);
  const hiBatches = ctx._hiBatches || (ctx._hiBatches = []);

  for (let f = n - 1; f >= 0; f--) {
    const got = collar[f];
    if (!got) continue;
    const strands = got.strands ? got : [got];
    const baseList = byF[f] || [];
    const extraList = rimByF ? rimByF[f] : null;
    const totalAt = baseList.length + (extraList ? extraList.length : 0);
    if (!totalAt) continue;

    activeStrands.length = 0;
    fillStrands.length = 0;
    for (let si = 0; si < strands.length; si++) {
      const poly = strands[si];
      const minLen = got.strands && poly && poly.open ? 2 : 3;
      if (!poly || poly.length < minLen) continue;
      const look = poly.look || 'mail';
      if (look === 'fill') {
        const entry = ctx.getFillPolyEntry(poly, isEuclid);
        if (!entry.slot) continue;
        let cullReach = 0;
        if (!isEuclid) {
          const reach = Number.isFinite(poly.reach) ? poly.reach : got.reach;
          cullReach = Number.isFinite(reach) ? 2.0 * Math.exp(reach) : entry.maxExtent;
        }
        fillStrands.push({ poly, entry, cullReach });
        continue;
      }
      const entry = ctx.getPolyEntry(poly, isEuclid);
      if (entry.collapsed && poly.level !== undefined) continue;
      let cullReach = 0;
      if (!isEuclid) {
        const reach = Number.isFinite(poly.reach) ? poly.reach : got.reach;
        cullReach = poly.open ? entry.maxExtent : (Number.isFinite(reach) ? 2.0 * Math.exp(reach) : entry.maxExtent);
      }
      activeStrands.push({ poly, entry, cullReach, look });
    }
    if (!activeStrands.length && !fillStrands.length) continue;

    const colRgb = parseHexRgb(colors[f]);
    const colLin = toColor3(colRgb, sharpLinear);
    const borderLin = toColor3(mixRgb(colRgb, edgeRgb, 0.62), sharpLinear);
    const flipHex = isEuclid && got.flipColor ? got.flipColor : null;

    const runOrientation = (flipFilter, cLin, bLin) => {
      const drawColorPasses = (batchList) => {
        if (selC.has(f)) {
          runRibbonPassList(ctx, frame, batchList, 'mail', 4.0, 0.9, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
          runRibbonPassList(ctx, frame, batchList, 'edge', 5.0, 0.0, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
          runRibbonPassList(ctx, frame, batchList, 'plain', 4.0, 0.0, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
        }
        if (fillStrands.length) drawFillStrandList(ctx, frame, fillStrands, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter);
        runRibbonPassList(ctx, frame, batchList, 'mail', 1.1, 0.34, bLin[0], bLin[1], bLin[2], 1.0, 1);
        runRibbonPassList(ctx, frame, batchList, 'edge', 0.0, 0.0, bLin[0], bLin[1], bLin[2], got.outlineOnly ? 0.42 : 1.0, 3);
        runRibbonPassList(ctx, frame, batchList, 'mail', 0.0, 0.0, cLin[0], cLin[1], cLin[2], 1.0, 2);
        runRibbonPassList(ctx, frame, batchList, 'plain', 0.0, 0.0, cLin[0], cLin[1], cLin[2], 1.0, 0);
      };

      if (!activeStrands.length) {
        drawFillStrandList(ctx, frame, fillStrands, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter);
      } else if (activeStrands.length === 1) {
        ctx.ensureInstCap(totalAt);
        const s0 = activeStrands[0];
        packStrandInstances(ctx, frame, s0, baseList, extraList, 0, 0, 0, 0, allowStripLod, cullPxMin, hiPxMin, _strandCounts, flipFilter);
        const { tinyCount, midCount, loCount, hiCount } = _strandCounts;
        if (!tinyCount && !midCount && !loCount && !hiCount) {
          if (fillStrands.length) drawFillStrandList(ctx, frame, fillStrands, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter);
          return;
        }
        batches.length = 0;
        if (tinyCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, tinyInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.tinyInstBuf.subarray(0, tinyCount * 9));
          batches.push({ poly: s0.poly, entry: s0.entry, look: s0.look, geom: s0.entry.tiny, instCount: tinyCount, vbo: tinyInstVbo, byteOff: 0 });
        }
        if (midCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, midInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.midInstBuf.subarray(0, midCount * 9));
          batches.push({ poly: s0.poly, entry: s0.entry, look: s0.look, geom: s0.entry.mid, instCount: midCount, vbo: midInstVbo, byteOff: 0 });
        }
        if (loCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, loInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.loInstBuf.subarray(0, loCount * 9));
          batches.push({ poly: s0.poly, entry: s0.entry, look: s0.look, geom: s0.entry.lo, instCount: loCount, vbo: loInstVbo, byteOff: 0 });
        }
        if (hiCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.instBuf.subarray(0, hiCount * 9));
          batches.push({ poly: s0.poly, entry: s0.entry, look: s0.look, geom: s0.entry.hi, instCount: hiCount, vbo: instVbo, byteOff: 0 });
        }
        drawColorPasses(batches);
      } else {
        ctx.ensureInstCap(activeStrands.length * totalAt);
        tinyBatches.length = 0;
        midBatches.length = 0;
        loBatches.length = 0;
        hiBatches.length = 0;
        let tinyTotal = 0;
        let midTotal = 0;
        let loTotal = 0;
        let hiTotal = 0;
        for (let si = 0; si < activeStrands.length; si++) {
          const sInfo = activeStrands[si];
          packStrandInstances(ctx, frame, sInfo, baseList, extraList, tinyTotal, midTotal, loTotal, hiTotal, allowStripLod, cullPxMin, hiPxMin, _strandCounts, flipFilter);
          const { tinyCount, midCount, loCount, hiCount } = _strandCounts;
          if (tinyCount) {
            tinyBatches.push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: sInfo.entry.tiny, instCount: tinyCount, vbo: tinyInstVbo, byteOff: tinyTotal * 36 });
            tinyTotal += tinyCount;
          }
          if (midCount) {
            midBatches.push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: sInfo.entry.mid, instCount: midCount, vbo: midInstVbo, byteOff: midTotal * 36 });
            midTotal += midCount;
          }
          if (loCount) {
            loBatches.push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: sInfo.entry.lo, instCount: loCount, vbo: loInstVbo, byteOff: loTotal * 36 });
            loTotal += loCount;
          }
          if (hiCount) {
            hiBatches.push({ poly: sInfo.poly, entry: sInfo.entry, look: sInfo.look, geom: sInfo.entry.hi, instCount: hiCount, vbo: instVbo, byteOff: hiTotal * 36 });
            hiTotal += hiCount;
          }
        }
        if (!tinyTotal && !midTotal && !loTotal && !hiTotal) {
          if (fillStrands.length) drawFillStrandList(ctx, frame, fillStrands, baseList, extraList, totalAt, cLin, cullPxMin, flipFilter);
          return;
        }
        if (tinyTotal) {
          gl.bindBuffer(gl.ARRAY_BUFFER, tinyInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.tinyInstBuf.subarray(0, tinyTotal * 9));
        }
        if (midTotal) {
          gl.bindBuffer(gl.ARRAY_BUFFER, midInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.midInstBuf.subarray(0, midTotal * 9));
        }
        if (loTotal) {
          gl.bindBuffer(gl.ARRAY_BUFFER, loInstVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.loInstBuf.subarray(0, loTotal * 9));
        }
        if (hiTotal) {
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.instBuf.subarray(0, hiTotal * 9));
        }
        batches.length = 0;
        for (let bi = 0; bi < tinyBatches.length; bi++) batches.push(tinyBatches[bi]);
        for (let bi = 0; bi < midBatches.length; bi++) batches.push(midBatches[bi]);
        for (let bi = 0; bi < loBatches.length; bi++) batches.push(loBatches[bi]);
        for (let bi = 0; bi < hiBatches.length; bi++) batches.push(hiBatches[bi]);
        drawColorPasses(batches);
      }
    };

    if (!flipHex) {
      runOrientation(0, colLin, borderLin);
    } else {
      const flipRgb = parseHexRgb(flipHex);
      const flipColLin = toColor3(flipRgb, sharpLinear);
      const flipBorderLin = toColor3(mixRgb(flipRgb, edgeRgb, 0.62), sharpLinear);
      runOrientation(1, colLin, borderLin);
      runOrientation(-1, flipColLin, flipBorderLin);
    }
  }
}

// ---- 7. Open funnel cuffs (1.6 px line + yellow selection halo) over ribbons ----

export function drawFunnelCuffsLayer(ctx, frame, funnelCount) {
  if (!(funnelCount > 0)) return;
  const { gl, funnelCuffP, funnelVao } = ctx;
  const { W, H, G, fboDpr, hiCol } = frame;
  gl.useProgram(funnelCuffP.prog);
  gl.bindVertexArray(funnelVao);
  gl.uniform2f(funnelCuffP.u.uSize, W, H);
  gl.uniform2f(funnelCuffP.u.uCenter, G.cx, G.cy);
  gl.uniform1f(funnelCuffP.u.uRpx, G.Rpx);
  gl.uniform1f(funnelCuffP.u.uDpr, fboDpr);
  ctx.setChartUniforms(funnelCuffP.u, G, false);
  gl.uniform4f(funnelCuffP.u.uHiCol, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, funnelCount);
}

// ---- 8. Analytic geodesic lines (mirrors, crosscaps, arcs, Euclidean glides/open), crown segments, and ideal cusp dots ----

export function drawLinesAndIdealLayer(ctx, frame) {
  if (!frame.drawLines) return;
  const {
    W, H, G, isEuclid, isUhp, isKlein, scaleE, chartScale, chartRpx, fboDpr,
    dark, sharpLinear, gRgb, gCol, hiCol, mirrorInk, inkLin,
    lines, segs, glides, ideal, selC, selK, useCull,
  } = frame;
  const { gl, lineP, lineVbo, lineVao, lineStripVao, coneP, coneVbo, coneVao, _pA, _pB } = ctx;

  let lineCount = 0;
  const pushLineInst = (n0, n1, n2, halfW, ax, ay, bx, by, col, dashOn, dashOff, isSeg, clipRim, tip0 = null, tip1 = null) => {
    ctx.ensureLineCap(lineCount + 1);
    const lineBuf = ctx.lineBuf;
    const o = lineCount * LINE_FLOATS;
    lineBuf[o] = n0; lineBuf[o + 1] = n1; lineBuf[o + 2] = n2; lineBuf[o + 3] = halfW;
    lineBuf[o + 4] = ax; lineBuf[o + 5] = ay; lineBuf[o + 6] = bx; lineBuf[o + 7] = by;
    lineBuf[o + 8] = col[0]; lineBuf[o + 9] = col[1]; lineBuf[o + 10] = col[2]; lineBuf[o + 11] = col[3];
    lineBuf[o + 12] = dashOn; lineBuf[o + 13] = dashOff; lineBuf[o + 14] = isSeg; lineBuf[o + 15] = clipRim;
    if (tip0 && tip0.r1 > 0) {
      const r0sq = tip0.r0 * tip0.r0;
      const r1sq = tip0.r1 * tip0.r1;
      lineBuf[o + 16] = tip0.x; lineBuf[o + 17] = tip0.y; lineBuf[o + 18] = r0sq; lineBuf[o + 19] = 1 / Math.max(1e-5, r1sq - r0sq);
      lineBuf[o + 24] = tip0.least;
    } else {
      lineBuf[o + 16] = 0; lineBuf[o + 17] = 0; lineBuf[o + 18] = 0; lineBuf[o + 19] = 0;
      lineBuf[o + 24] = 1;
    }
    if (tip1 && tip1.r1 > 0) {
      const r0sq = tip1.r0 * tip1.r0;
      const r1sq = tip1.r1 * tip1.r1;
      lineBuf[o + 20] = tip1.x; lineBuf[o + 21] = tip1.y; lineBuf[o + 22] = r0sq; lineBuf[o + 23] = 1 / Math.max(1e-5, r1sq - r0sq);
      lineBuf[o + 25] = tip1.least;
    } else {
      lineBuf[o + 20] = 0; lineBuf[o + 21] = 0; lineBuf[o + 22] = 0; lineBuf[o + 23] = 0;
      lineBuf[o + 25] = 1;
    }
    lineCount++;
  };

  const mInkDefault = mirrorInk4(dark);
  const mirrorCol = toColor4Over(parseCssColor(mirrorInk, mInkDefault), sharpLinear, gRgb, gCol);

  if (isEuclid) {
    const big = Math.hypot(W, H) / Math.max(1e-6, scaleE) + 2;
    const halfDiag = 0.5 * Math.hypot(W, H) + 20;
    const midX = 0.5 * W, midY = 0.5 * H;
    const crossColE = toColor4Over(dark ? CROSS_COL_E_DARK : CROSS_COL_E_LIGHT, sharpLinear, gRgb, gCol);
    const pushInfE = (l, halfW, col, dashOn, dashOff) => {
      const px0 = G.cx + scaleE * l.p[0], py0 = G.cy - scaleE * l.p[1];
      const tl = Math.hypot(l.t[0], l.t[1]) || 1;
      const tx = l.t[0] / tl, ty = -l.t[1] / tl;
      if (Math.abs((px0 - midX) * (-ty) + (py0 - midY) * tx) > halfDiag) return;
      const dx = scaleE * l.t[0] * big, dy = -scaleE * l.t[1] * big;
      pushLineInst(0, 0, 0, halfW, px0 - dx, py0 - dy, px0 + dx, py0 + dy, col, dashOn, dashOff, 1, 0);
    };
    if (lines && lines.length) {
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (!l.p || !l.t) continue;
        if (l.mirror) pushInfE(l, 0.65, mirrorCol, 0, 0);
        else if (l.cross) pushInfE(l, 0.625, crossColE, 7, 5);
        // (an open edge of a frieze's band is not drawn: his note of Mon 7 Dec 2026, 17:02, of 22∞ on its strip: "I don't understand what this dashed line means. Does it need to be there? It's not a generator")
      }
    }
    if (segs && segs.length) {
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        if (Array.isArray(seg) && seg.length >= 2) {
          const ax = G.cx + scaleE * seg[0][0], ay = G.cy - scaleE * seg[0][1];
          const bx = G.cx + scaleE * seg[1][0], by = G.cy - scaleE * seg[1][1];
          pushLineInst(0, 0, 0, 0.65, ax, ay, bx, by, mirrorCol, 0, 0, 1, 0);
        }
      }
    }
    if (glides && glides.length) {
      for (let i = 0; i < glides.length; i++) {
        const g = glides[i];
        if (g && g.p && g.t) pushInfE(g, 0.625, crossColE, 7, 5);
      }
    }
  } else {
    const crossColH = toColor4Over(dark ? CROSS_COL_H_DARK : CROSS_COL_H_LIGHT, sharpLinear, gRgb, gCol);
    const arcColH = toColor4Over(dark ? ARC_COL_H_DARK : ARC_COL_H_LIGHT, sharpLinear, gRgb, gCol);
    const vTopUhp = (G.y0 + 8) / G.S;
    const emitHypLine = (rawN, halfW, col, dashOn, dashOff) => {
      let n0 = rawN[0], n1 = rawN[1], n2 = rawN[2];
      const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
      if (!(nn > 1e-9)) return;
      n0 /= nn; n1 /= nn; n2 /= nn;
      if (isUhp) {
        const rx = G.cosA * n0 - G.sinA * n1;
        const ry = G.sinA * n0 + G.cosA * n1;
        n0 = rx; n1 = ry;
        const a = n2 - n1, b = n2 + n1;
        if (Math.abs(a) <= 1e-4) {
          if (Math.abs(n0) < 1e-6) return;
          const sg = n0 >= 0 ? 1 : -1;
          const uhpX = (v) => G.cx + G.S * ((b + a * v * v) / (n0 + sg * Math.sqrt(Math.max(0, 1 - a * a * v * v))));
          pushLineInst(n0, n1, n2, halfW, uhpX(0), G.y0, uhpX(vTopUhp), G.y0 - G.S * vTopUhp, col, dashOn, dashOff, 0, 1);
          return;
        }
        const sx = G.cx + G.S * (n0 / a), rPx = G.S / Math.abs(a);
        if (sx + rPx < -10 || sx - rPx > W + 10 || rPx < 0.4) return;
        pushLineInst(n0, n1, n2, halfW, sx + rPx, G.y0, sx - rPx, G.y0, col, dashOn, dashOff, 0, 1);
        return;
      }
      if (isKlein) {
        const h = Math.hypot(n0, n1);
        if (!(h > 1e-9)) return;
        const phi = Math.atan2(n1, n0), al = Math.acos(Math.max(-1, Math.min(1, n2 / h)));
        pushLineInst(
          n0, n1, n2, halfW,
          G.cx + G.Rpx * Math.cos(phi + al), G.cy - G.Rpx * Math.sin(phi + al),
          G.cx + G.Rpx * Math.cos(phi - al), G.cy - G.Rpx * Math.sin(phi - al),
          col, dashOn, dashOff, 0, 1,
        );
        return;
      }
      const L = discLine([n0, n1, n2], G.cx, G.cy, G.Rpx);
      if (!L) return;
      pushLineInst(n0, n1, n2, halfW, L.ax, L.ay, L.bx, L.by, col, dashOn, dashOff, 0, 1);
    };

    if (lines && lines.length) {
      const selList = [];
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l.mirror) {
          if (selK && selK.has(l.c)) selList.push(l);
          else emitHypLine(l.n, 0.65, mirrorCol, 0, 0);
        } else if (l.cross) {
          if (selK && selK.has(l.c)) selList.push(l);
          else emitHypLine(l.n, 0.65, crossColH, 7, 5);
        } else if (l.arc) {
          emitHypLine(l.n, 0.525, arcColH, 3, 5);
        }
      }
      for (let i = 0; i < selList.length; i++) {
        const l = selList[i];
        emitHypLine(l.n, 3.0, hiCol, 0, 0);
        emitHypLine(l.n, 0.65, mirrorCol, 0, 0);
      }
    }

    if (segs && segs.length) {
      const FADE_LO = 1, FADE_HI = 3.2, SMALL = 4, FADE_LEVELS = 8;
      const FADE_SCALE = Math.sqrt(FADE_LO / FADE_HI);
      const makeTip = (T) => {
        if (!T) return null;
        const pt = projectIdeal(G, T);
        if (pt.atInf) return { atInf: true, r1: 0 };
        const r1 = !isUhp && !isKlein ? Math.sqrt((4 * G.Rpx * FADE_HI) / T[2]) : Math.sqrt(4 * pt.rad * FADE_HI);
        if (!(r1 > SMALL)) return { atInf: false, r1: 0 };
        const least = r1 >= 2 * SMALL ? 0 : Math.round(FADE_LEVELS * (2 - r1 / SMALL)) / FADE_LEVELS;
        return { atInf: false, x: pt.x, y: pt.y, r0: r1 * FADE_SCALE, r1, least };
      };
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        const a = seg[0], b = seg[1], spread = seg[2], tips = seg[3];
        const tip0 = tips && tips.length > 0 ? makeTip(tips[0]) : null;
        const tip1 = tips && tips.length > 1 ? makeTip(tips[1]) : null;
        const hasAtInf = isUhp && ((tip0 && tip0.atInf) || (tip1 && tip1.atInf));
        if (!hasAtInf && spread !== undefined && 4 * chartScale * spread <= FADE_LO) continue;
        let n0 = a[1] * b[2] - a[2] * b[1];
        let n1 = a[2] * b[0] - a[0] * b[2];
        let n2 = -(a[0] * b[1] - a[1] * b[0]);
        const nn = Math.sqrt(n0 * n0 + n1 * n1 - n2 * n2);
        if (!(nn > 0)) continue;
        n0 /= nn; n1 /= nn; n2 /= nn;
        if (isUhp) {
          const rx = G.cosA * n0 - G.sinA * n1;
          const ry = G.sinA * n0 + G.cosA * n1;
          n0 = rx; n1 = ry;
          const aU = n2 - n1;
          if (useCull && Math.abs(aU) > 1e-4) {
            const sxU = G.cx + G.S * (n0 / aU), rU = G.S / Math.abs(aU);
            if (sxU + rU < -10 || sxU - rU > W + 10 || rU < 0.3) continue;
          }
        }
        projectInto(G, a, _pA);
        projectInto(G, b, _pB);
        let ax = _pA[0], ay = _pA[1], bx = _pB[0], by = _pB[1];
        if (!Number.isFinite(ax + ay + bx + by)) continue;
        if (useCull && Math.abs(ax - bx) < 0.35 && Math.abs(ay - by) < 0.35) continue;
        if (useCull && !hasAtInf && ((ax < -24 && bx < -24) || (ax > W + 24 && bx > W + 24))) continue;
        if (isUhp && Math.abs(n2 - n1) <= 1e-4 && (ay < -2000 || by < -2000)) {
          if (ay < -20 && by < -20) continue;
          if (ay < -20) {
            const t = (-20 - by) / (ay - by);
            ax = bx + t * (ax - bx); ay = -20;
          } else if (by < -20) {
            const t = (-20 - ay) / (by - ay);
            bx = ax + t * (bx - ax); by = -20;
          }
        }
        pushLineInst(n0, n1, n2, 0.65, ax, ay, bx, by, mirrorCol, 0, 0, 1, 1, tip0, tip1);
      }
    }
  }

  if (lineCount > 0) {
    const useArcStrip = !isEuclid && !isKlein && !!flag('chain.arcStrip');
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, ctx.lineBuf.subarray(0, lineCount * LINE_FLOATS));
    gl.useProgram(lineP.prog);
    gl.bindVertexArray(useArcStrip ? lineStripVao : lineVao);
    gl.uniform2f(lineP.u.uSize, W, H);
    gl.uniform2f(lineP.u.uCenter, G.cx, G.cy);
    gl.uniform1f(lineP.u.uRpx, chartRpx);
    gl.uniform1f(lineP.u.uDpr, fboDpr);
    if (lineP.u.uArcStrip) gl.uniform1f(lineP.u.uArcStrip, useArcStrip ? 1.0 : 0.0);
    ctx.setChartUniforms(lineP.u, G, isEuclid);
    setFadeZUniform(gl, lineP.u.uFadeZ, isEuclid, G, frame.sceneR, false);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, useArcStrip ? LINE_STRIP_VERTS : 4, lineCount);
  }

  if (!isEuclid && ideal && ideal.length) {
    const hiCuspCol = toColor4Over(dark ? HI_CUSP_DARK : HI_CUSP_LIGHT, sharpLinear, gRgb, gCol);
    let hiCount = 0;
    const inkItems = [];
    for (let i = 0; i < ideal.length; i++) {
      const c = ideal[i];
      const pt = projectIdeal(G, c.X);
      if (pt.atInf || pt.rad < 2.5) continue;
      if (isUhp && (pt.x < -10 || pt.x > W + 10)) continue;
      const r = Math.max(1.3, Math.min(3.6, 0.2 * pt.rad));
      const on = selC.has(c.f);
      if (on) hiCount++;
      inkItems.push(pt.x, pt.y, r, on ? 1 : 0);
    }
    const totalDots = hiCount + (inkItems.length >> 2);
    if (totalDots > 0) {
      ctx.ensureConeCap(totalDots);
      const coneBuf = ctx.coneBuf;
      let cnt = 0;
      if (hiCount > 0) {
        for (let i = 0; i < inkItems.length; i += 4) {
          if (!inkItems[i + 3]) continue;
          const o = cnt * CONE_FLOATS;
          coneBuf[o] = inkItems[i]; coneBuf[o + 1] = inkItems[i + 1];
          coneBuf[o + 2] = inkItems[i + 2] + 2.6; coneBuf[o + 3] = 0;
          coneBuf[o + 4] = hiCuspCol[0]; coneBuf[o + 5] = hiCuspCol[1]; coneBuf[o + 6] = hiCuspCol[2]; coneBuf[o + 7] = hiCuspCol[3];
          coneBuf[o + 8] = 0; coneBuf[o + 9] = 0; coneBuf[o + 10] = 0; coneBuf[o + 11] = 0;
          coneBuf[o + 12] = 0; coneBuf[o + 13] = 0;
          cnt++;
        }
      }
      for (let i = 0; i < inkItems.length; i += 4) {
        const o = cnt * CONE_FLOATS;
        coneBuf[o] = inkItems[i]; coneBuf[o + 1] = inkItems[i + 1];
        coneBuf[o + 2] = inkItems[i + 2]; coneBuf[o + 3] = 0;
        coneBuf[o + 4] = inkLin[0]; coneBuf[o + 5] = inkLin[1]; coneBuf[o + 6] = inkLin[2]; coneBuf[o + 7] = 1;
        coneBuf[o + 8] = 0; coneBuf[o + 9] = 0; coneBuf[o + 10] = 0; coneBuf[o + 11] = 0;
        coneBuf[o + 12] = 0; coneBuf[o + 13] = 0;
        cnt++;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, coneBuf.subarray(0, cnt * CONE_FLOATS));
      gl.useProgram(coneP.prog);
      gl.bindVertexArray(coneVao);
      gl.uniform2f(coneP.u.uSize, W, H);
      gl.uniform2f(coneP.u.uCenter, G.cx, G.cy);
      gl.uniform1f(coneP.u.uRpx, chartRpx);
      gl.uniform1f(coneP.u.uDpr, fboDpr);
      if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, 0.0);
      ctx.setChartUniforms(coneP.u, G, false);
      setFadeZUniform(gl, coneP.u.uFadeZ, false, G, frame.sceneR, false);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cnt);
    }
  }
}

// ---- 9. Cone-point & corner marks on top of mirrors/crown segs ----

export function drawConesLayer(ctx, frame) {
  const {
    drawCones, cones, inkRgb, inkLin, sharpLinear, gRgb, gCol, orders, frames,
    mark, markUnit, colors, isEuclid, isDisc, isUhp, scaleE, G, W, H, chartRpx, fboDpr, useCull,
  } = frame;
  if (!drawCones || !cones || !cones.length) return false;
  const { gl, coneP, coneVbo, coneVao, _p3 } = ctx;

  const coneMarkCol = toColor4Over([inkRgb[0], inkRgb[1], inkRgb[2], MARK_FADE], sharpLinear, gRgb, gCol);
  ctx.ensureConeCap(cones.length);
  const coneBuf = ctx.coneBuf;
  let count = 0;
  const bigList = [];
  const coneMinR = 0.9;
  const shapeOf = (c, r, o) => {
    const nn = orders ? orders[c.f] : 0;
    if (!marked(nn) || r < 1.6 || !c.T) { coneBuf[o + 12] = 0; coneBuf[o + 13] = 0; return; }
    coneBuf[o + 12] = nn;
    coneBuf[o + 13] = isEuclid
      ? markAngle(false, c.T, c.corner ? null : frames && frames[c.f], c.p)
      : markAngleChart(G.chart, G.uhpAngle, c.T, c.corner ? null : frames && frames[c.f], c.p);
  };
  for (let i = 0; i < cones.length; i++) {
    const c = cones[i];
    if (c.port && !c.corner) continue;
    if (c.corner && !(orders && marked(orders[c.f]))) continue;
    if (mark && mark.has(c.f)) { bigList.push(c); continue; }
    let px, py, k;
    if (isEuclid) {
      k = scaleE;
      px = G.cx + k * c.p[0];
      py = G.cy - k * c.p[1];
      if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;
    } else if (isDisc) {
      k = G.Rpx / (1 + c.p[2]);
      px = G.cx + k * c.p[0];
      py = G.cy - k * c.p[1];
    } else {
      projectInto(G, c.p, _p3);
      px = _p3[0]; py = _p3[1]; k = _p3[2];
      if (useCull && isUhp && (px < -24 || px > W + 24 || py < -24 || py > G.y0 + 24)) continue;
    }
    const r = markRadius(k, (markUnit && markUnit[c.f]) || MARK_UNIT);
    if (r < coneMinR) continue;
    const o = count * CONE_FLOATS;
    coneBuf[o] = px;
    coneBuf[o + 1] = py;
    coneBuf[o + 2] = mark ? r * 0.8 : r;
    coneBuf[o + 3] = 0;
    coneBuf[o + 4] = coneMarkCol[0]; coneBuf[o + 5] = coneMarkCol[1]; coneBuf[o + 6] = coneMarkCol[2]; coneBuf[o + 7] = coneMarkCol[3];
    coneBuf[o + 8] = 0; coneBuf[o + 9] = 0; coneBuf[o + 10] = 0; coneBuf[o + 11] = 0;
    shapeOf(c, coneBuf[o + 2], o);
    count++;
  }
  for (let i = 0; i < bigList.length; i++) {
    const c = bigList[i];
    let px, py, k;
    if (isEuclid) {
      k = scaleE;
      px = G.cx + k * c.p[0];
      py = G.cy - k * c.p[1];
      if (px < -20 || px > W + 20 || py < -20 || py > H + 20) continue;
    } else if (isDisc) {
      k = G.Rpx / (1 + c.p[2]);
      px = G.cx + k * c.p[0];
      py = G.cy - k * c.p[1];
    } else {
      projectInto(G, c.p, _p3);
      px = _p3[0]; py = _p3[1]; k = _p3[2];
      if (useCull && isUhp && (px < -24 || px > W + 24 || py < -24 || py > G.y0 + 24)) continue;
    }
    const r2 = Math.max(1.6, Math.min(8.5, 1.3 * ((markUnit && markUnit[c.f]) || MARK_UNIT) * k));
    const fc = toColor3(safeHexRgb(colors[c.f], inkRgb), sharpLinear);
    const o = count * CONE_FLOATS;
    coneBuf[o] = px;
    coneBuf[o + 1] = py;
    coneBuf[o + 2] = r2;
    coneBuf[o + 3] = Math.max(0.6, r2 * 0.22);
    coneBuf[o + 4] = fc[0]; coneBuf[o + 5] = fc[1]; coneBuf[o + 6] = fc[2]; coneBuf[o + 7] = 1;
    coneBuf[o + 8] = inkLin[0]; coneBuf[o + 9] = inkLin[1]; coneBuf[o + 10] = inkLin[2]; coneBuf[o + 11] = 1;
    shapeOf(c, r2, o);
    count++;
  }
  if (count > 0) {
    gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, coneBuf.subarray(0, count * CONE_FLOATS));
    gl.useProgram(coneP.prog);
    gl.bindVertexArray(coneVao);
    gl.uniform2f(coneP.u.uSize, W, H);
    gl.uniform2f(coneP.u.uCenter, G.cx, G.cy);
    gl.uniform1f(coneP.u.uRpx, chartRpx);
    gl.uniform1f(coneP.u.uDpr, fboDpr);
    if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, 1.0);
    ctx.setChartUniforms(coneP.u, G, isEuclid);
    setFadeZUniform(gl, coneP.u.uFadeZ, isEuclid, G, frame.sceneR, false);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }
  return true;
}

// ---- Scene orchestrator ----

export function renderSceneContent(ctx, params) {
  const { gl } = ctx;
  const frame = ctx._frame;
  const isEuclid = params.isEuclid;
  const G = params.G;
  const sharpLinear = params.sharpLinear;
  const zoom = params.zoom ?? 1;
  const scaleE = params.scaleE ?? 1;
  const drawLines = params.drawLines !== false;

  const gRgb = parseHexRgb(params.ground);
  const gCol = toColor3(gRgb, sharpLinear);
  const edgeRgb = parseHexRgb(params.edge);
  const hiCol = toColor4Over(params.dark ? HI_DARK : HI_LIGHT, sharpLinear, gRgb, gCol);
  const inkRgb = safeHexRgb(params.ink, params.dark ? DEFAULT_INK_DARK : DEFAULT_INK_LIGHT);
  const inkLin = toColor3(inkRgb, sharpLinear);

  let rimByF = null;
  const rims = params.rims;
  const n = params.n;
  if (rims && rims.length) {
    const buckets = ctx._rimByF;
    while (buckets.length < n) buckets.push([]);
    for (let i = 0; i < n; i++) buckets[i].length = 0;
    for (let i = 0; i < rims.length; i++) {
      const r = rims[i];
      if (r && r.f >= 0 && r.f < n) buckets[r.f].push(r);
    }
    rimByF = buckets;
  }

  frame.W = params.W;
  frame.H = params.H;
  frame.targetW = params.targetW;
  frame.targetH = params.targetH;
  frame.fboDpr = params.fboDpr;
  frame.G = G;
  frame.isEuclid = isEuclid;
  frame.isDisc = !isEuclid && G.chartId === 0;
  frame.isUhp = !isEuclid && G.chartId === 1;
  frame.isKlein = !isEuclid && G.chartId === 2;
  frame.sharpLinear = sharpLinear;
  frame.zWmax = Math.max(1, Number.isFinite(zoom) && zoom > 0 ? zoom : 1);
  frame.chartScale = isEuclid ? scaleE : (G.chartId === 1 ? G.S : G.Rpx);
  frame.chartRpx = isEuclid ? scaleE : G.Rpx;
  frame.gRgb = gRgb;
  frame.gCol = gCol;
  frame.edgeRgb = edgeRgb;
  frame.hiCol = hiCol;
  frame.inkRgb = inkRgb;
  frame.inkLin = inkLin;
  frame.rimByF = rimByF;

  frame.dark = params.dark;
  frame.ribbon = params.ribbon;
  frame.collar = params.collar;
  frame.byF = params.byF;
  frame.colors = params.colors;
  frame.selC = params.selC;
  frame.selK = params.selK;
  frame.n = n;
  frame.cones = params.cones;
  frame.mark = params.mark;
  frame.mirrorInk = params.mirrorInk;
  frame.funnels = params.funnels;
  frame.orders = params.orders;
  frame.frames = params.frames;
  frame.markUnit = params.markUnit;
  frame.lines = params.lines;
  frame.segs = params.segs;
  frame.glides = params.glides;
  frame.ideal = params.ideal;
  frame.weave = params.weave;
  frame.woven = params.woven;
  frame.gap = params.gap;
  frame.levelGap = params.levelGap;
  frame.commas = params.commas;
  frame.scaleE = scaleE;
  frame.lod = params.lod || 0;
  frame.sceneR = params.sceneR || 0;
  frame.useBlur = !!params.useBlur;
  frame.travel = params.travel || 0;
  frame.drawGround = params.drawGround !== false;
  frame.drawCones = !!params.drawCones;
  frame.drawLines = drawLines;
  frame.useCull = params.useCull !== false;

  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);

  drawGroundLayer(ctx, frame);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const outlineFirst = isOutlineOnlyCollar(frame.collar);
  drawEuclidOpenTintLayer(ctx, frame);
  const funnelCount = drawFunnelTintLayer(ctx, frame);
  if (outlineFirst) drawRibbonsLayer(ctx, frame);
  drawCommasLayer(ctx, frame);
  drawWeaveLayer(ctx, frame);
  if (!outlineFirst) drawRibbonsLayer(ctx, frame);
  drawFunnelCuffsLayer(ctx, frame, funnelCount);
  drawLinesAndIdealLayer(ctx, frame);
  const drewCones = drawConesLayer(ctx, frame);

  const res = ctx._sceneRes;
  res.drewCones = drewCones;
  res.drewLines = drawLines;
  res.drewSegs = drawLines;
  res.drewIdeal = drawLines && !isEuclid;
  return res;
}
