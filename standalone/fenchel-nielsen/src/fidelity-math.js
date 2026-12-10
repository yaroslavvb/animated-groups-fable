// fidelity-math.js — Pure GLSL shader sources, CPU pixel/ghosting analysis, and camera motion math
// for the perceptual pop detector + sharpness/fidelity tracker.

import { chartGeom, projectInto, unproject } from './chart.js';
import { sphereChartGeom, PEIRCE_TILE, PEIRCE_PERIOD } from './sphere-chart.js';
import { euclidChartGeom } from './euclid-chart.js';
import { apply } from './hyp.js';
import { genLog, psuMaxTravel, eLog, eMaxTravelPx } from '../../two-features-two-handles/src/motion-60hz.js';

export const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

export const DOWNSAMPLE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uSrc;
uniform vec2 uTexel;
out vec4 o;

float lumaOf(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
  vec2 uv = gl_FragCoord.xy / 64.0;
  vec2 q = vec2(0.25 / 64.0);
  vec3 c0 = textureLod(uSrc, clamp(uv + vec2(-q.x, -q.y), 0.001, 0.999), 0.0).rgb;
  vec3 c1 = textureLod(uSrc, clamp(uv + vec2( q.x, -q.y), 0.001, 0.999), 0.0).rgb;
  vec3 c2 = textureLod(uSrc, clamp(uv + vec2(-q.x,  q.y), 0.001, 0.999), 0.0).rgb;
  vec3 c3 = textureLod(uSrc, clamp(uv + vec2( q.x,  q.y), 0.001, 0.999), 0.0).rgb;
  vec3 c = 0.25 * (c0 + c1 + c2 + c3);
  float lMC = lumaOf(c);

  vec2 h = max(uTexel, vec2(0.5 / 64.0));
  float lTL = lumaOf(textureLod(uSrc, clamp(uv + vec2(-h.x,  h.y), 0.001, 0.999), 0.0).rgb);
  float lTC = lumaOf(textureLod(uSrc, clamp(uv + vec2( 0.0,  h.y), 0.001, 0.999), 0.0).rgb);
  float lTR = lumaOf(textureLod(uSrc, clamp(uv + vec2( h.x,  h.y), 0.001, 0.999), 0.0).rgb);
  float lML = lumaOf(textureLod(uSrc, clamp(uv + vec2(-h.x,  0.0), 0.001, 0.999), 0.0).rgb);
  float lMR = lumaOf(textureLod(uSrc, clamp(uv + vec2( h.x,  0.0), 0.001, 0.999), 0.0).rgb);
  float lBL = lumaOf(textureLod(uSrc, clamp(uv + vec2(-h.x, -h.y), 0.001, 0.999), 0.0).rgb);
  float lBC = lumaOf(textureLod(uSrc, clamp(uv + vec2( 0.0, -h.y), 0.001, 0.999), 0.0).rgb);
  float lBR = lumaOf(textureLod(uSrc, clamp(uv + vec2( h.x, -h.y), 0.001, 0.999), 0.0).rgb);
  float gx = (lTR + 2.0 * lMR + lBR) - (lTL + 2.0 * lML + lBL);
  float gy = (lBL + 2.0 * lBC + lBR) - (lTL + 2.0 * lTC + lTR);
  float edge = clamp(length(vec2(gx, gy)) * 0.5, 0.0, 1.0);

  // Fine 1-3 texel gradient energy to catch resolution/filter/child sharpness pops.
  vec2 f = max(uTexel * 1.5, vec2(0.0005));
  float lFL = lumaOf(textureLod(uSrc, clamp(uv + vec2(-f.x,  0.0), 0.001, 0.999), 0.0).rgb);
  float lFR = lumaOf(textureLod(uSrc, clamp(uv + vec2( f.x,  0.0), 0.001, 0.999), 0.0).rgb);
  float lFB = lumaOf(textureLod(uSrc, clamp(uv + vec2( 0.0, -f.y), 0.001, 0.999), 0.0).rgb);
  float lFT = lumaOf(textureLod(uSrc, clamp(uv + vec2( 0.0,  f.y), 0.001, 0.999), 0.0).rgb);
  float fineEdge = clamp(length(vec2(lFR - lFL, lFT - lFB)) * 1.35, 0.0, 1.0);

  float rb = clamp(0.5 + 0.5 * (c.r - c.b), 0.0, 1.0);
  o = vec4(clamp(lMC, 0.0, 1.0), edge, fineEdge, rb);
}`;

export const REDUCE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uCurr;
uniform sampler2D uPrev;
uniform vec2 uShiftUv;
uniform float uZoomRatio;
uniform vec3 uDiscMask;
uniform float uRotRad;
uniform float uAspect;
out vec4 o;

void main() {
  ivec2 blk = ivec2(floor(gl_FragCoord.xy));
  ivec2 base = blk * 16;
  float invZoom = 1.0 / max(0.05, uZoomRatio);
  float cRot = cos(uRotRad);
  float sRot = sin(uRotRad);
  float asp = max(0.05, uAspect);
  float sumL2 = 0.0;
  float sumHF2 = 0.0;
  float sumFine2 = 0.0;
  float count = 0.0;
  for (int iy = 0; iy < 16; iy++) {
    for (int ix = 0; ix < 16; ix++) {
      vec2 uv = (vec2(base) + vec2(float(ix), float(iy)) + 0.5) / 64.0;
      vec2 shift = uShiftUv;
      if (uDiscMask.x > 0.0 && uDiscMask.y > 0.0) {
        vec2 q = (uv - 0.5) / uDiscMask.xy;
        float q2 = dot(q, q);
        if (q2 > 0.88) continue;
        float wFlow = max(0.0, 1.0 - q2);
        shift *= (uDiscMask.z < 0.75 ? sqrt(wFlow) : wFlow);
      }
      vec2 dp = uv - 0.5;
      if (abs(uRotRad) > 1e-5) {
        dp.x *= asp;
        dp = vec2(cRot * dp.x + sRot * dp.y, -sRot * dp.x + cRot * dp.y);
        dp.x /= asp;
      }
      vec2 prevUv = 0.5 + (dp - shift) * invZoom;
      if (prevUv.x < 0.015 || prevUv.x > 0.985 || prevUv.y < 0.015 || prevUv.y > 0.985) continue;
      vec4 c = texelFetch(uCurr, base + ivec2(ix, iy), 0);
      vec4 p = textureLod(uPrev, prevUv, 0.0);
      float dl = c.r - p.r;
      float dhf = c.g - p.g;
      float dfine = c.b - p.b;
      sumL2 += dl * dl;
      sumHF2 += dhf * dhf;
      sumFine2 += dfine * dfine;
      count += 1.0;
    }
  }
  if (count <= 0.0) {
    o = vec4(0.0);
    return;
  }
  float rmsL = sqrt(sumL2 / count);
  float rmsHF = sqrt(sumHF2 / count);
  float rmsFine = sqrt(sumFine2 / count);
  o = vec4(clamp(rmsL, 0.0, 1.0), clamp(rmsHF, 0.0, 1.0), clamp(rmsFine, 0.0, 1.0), count / 256.0);
}`;

export const STATS_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uCurr;
out vec4 o;

void main() {
  ivec2 blk = ivec2(floor(gl_FragCoord.xy));
  ivec2 base = blk * 16;
  float sumL = 0.0;
  float sumE = 0.0;
  float sumF = 0.0;
  float flatSum = 0.0;
  for (int iy = 0; iy < 16; iy++) {
    for (int ix = 0; ix < 16; ix++) {
      vec4 c = texelFetch(uCurr, base + ivec2(ix, iy), 0);
      sumL += c.r;
      sumE += c.g;
      sumF += c.b;
      if (c.b < 0.015 || (c.r > 0.90 && c.b < 0.025)) {
        flatSum += 1.0;
      }
    }
  }
  o = vec4(clamp(sumL / 256.0, 0.0, 1.0), clamp(sumE / 256.0, 0.0, 1.0), clamp(sumF / 256.0, 0.0, 1.0), clamp(flatSum / 256.0, 0.0, 1.0));
}`;

export const FIDELITY_SHADERS = Object.freeze({
  QUAD_VS,
  DOWNSAMPLE_FS,
  REDUCE_FS,
  STATS_FS,
});

export function clampVal(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

/**
 * Pure psychophysical model of scrolling sample-and-hold stroboscopic ghosting / MPRT blur
 * grounded in Watson (2013) Window of Visibility.
 */
export function computePerceptualGhosting({
  stepPx = 0,
  dtMs = 16.67,
  drawHz = 60,
  screenHz = 60,
  dpr = 1,
  isPhone = false,
  edgeContrast = 0.8,
  blurActive = false,
  unblurredMarks = false,
  blurTaps = 0,
  blurPasses = 0,
  blurJitter = false,
} = {}) {
  const step = Number.isFinite(stepPx) && stepPx > 0 ? stepPx : 0;
  const safeDt = clampVal(Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 16.67, 4, 250);
  const effHz = Number.isFinite(drawHz) && drawHz > 0 ? drawHz : (1000 / safeDt);
  const effContrast = Number.isFinite(edgeContrast) ? edgeContrast : 0.8;
  const ppd = isPhone ? 38 : 45;
  const velPxPerSec = step * (1000 / safeDt);
  const velDegPerSec = velPxPerSec / ppd;
  const stepArcmin = (step / ppd) * 60;
  const mprtBlurPx = step;
  const copies = step >= 1.5 ? clampVal(55 / safeDt, 1, 6) : 1;
  const t = clampVal((step - 1.5) / 7.5, 0, 1);
  const sepVis = t * t * (3 - 2 * t);
  const effTaps = Number.isFinite(blurTaps) ? Math.max(0, blurTaps) : 0;
  const effPasses = Number.isFinite(blurPasses) ? Math.max(0, Math.round(blurPasses)) : 0;
  const isSinglePassJitter = blurActive && !unblurredMarks && effPasses === 1 && Boolean(blurJitter);
  let shutterAtten = 1.0;
  if (blurActive && !unblurredMarks && effTaps >= 2) {
    const tapGap = step / Math.max(1, effTaps);
    const coverage = 1 - clampVal((tapGap - 1.5) / 1.5, 0, 1);
    const idealAtten = 1 / (1 + 0.30 * Math.min(effTaps, 48));
    shutterAtten = 1 - coverage * (1 - idealAtten);
    if (isSinglePassJitter) {
      shutterAtten = Math.max(shutterAtten, 0.55);
    }
  }
  const rateFactor = Math.pow(60 / Math.max(20, effHz), 0.65);
  const contrastW = clampVal(0.35 + 0.85 * effContrast, 0.35, 1.2);
  let combTerm = 0;
  if (blurActive && step >= 6 && effHz <= 65 && effContrast >= 0.75) {
    const tapGap = effTaps >= 1 ? step / effTaps : step;
    const gapOrigin = effPasses === 1 ? 0.85 : 1.5;
    const gapSpan = effPasses === 1 ? 1.2 : 1.0;
    const combGap = clampVal((tapGap - gapOrigin) / gapSpan, 0, 1) * 0.45;
    const strobeWeight = effPasses >= 2 ? clampVal((tapGap - 1.0) / 0.5, 0, 1) : 1;
    const strobeSpeed = 0.28 * (60 / Math.max(20, effHz)) * clampVal((step - 11) / 8, 0, 1) * strobeWeight;
    combTerm = combGap + strobeSpeed;
  }
  const score = clampVal(sepVis * shutterAtten * rateFactor * contrastW + combTerm, 0, 2.0);
  const grade = score >= 0.70 ? 'severe' : score >= 0.40 ? 'moderate' : score >= 0.15 ? 'mild' : 'none';
  return {
    score,
    grade,
    stepPx: step,
    stepArcmin,
    copies,
    mprtBlurPx,
    velPxPerSec,
    velDegPerSec,
    shutterAtten,
    combTerm,
    drawHz: effHz,
    screenHz: Number.isFinite(screenHz) && screenHz > 0 ? screenHz : effHz,
    dpr: Number.isFinite(dpr) && dpr > 0 ? dpr : 1,
  };
}

/**
 * Analyze an RGBA pixel buffer (e.g. 32x32 probe) for empirical sharpness, blank/white screens,
 * center-vs-edge pixelation, vertical/horizontal center seams, and motion-invariant appearance descriptors.
 */
export function analyzePixelGrid(rgbaBytes, w, h, opts = {}) {
  const width = Math.max(4, Math.floor(Number(w) || 0));
  const height = Math.max(4, Math.floor(Number(h) || 0));
  if (!rgbaBytes || rgbaBytes.length < width * height * 4) {
    return null;
  }
  const dm = opts
    && Array.isArray(opts.discMask)
    && Number.isFinite(opts.discMask[0])
    && Number.isFinite(opts.discMask[1])
    && opts.discMask[0] > 0
    && opts.discMask[1] > 0
    ? opts.discMask
    : null;
  const flipY = Boolean(opts && opts.flipY);
  const n = width * height;
  const lumas = new Float32Array(n);
  const sats = new Float32Array(n);
  const validMask = dm ? new Uint8Array(n) : null;
  const validLumaBuf = new Float32Array(n);
  const blkSumRgb = new Float32Array(48);
  const blkCnt = new Uint16Array(16);
  const blkAllRgb = new Float32Array(48);
  const blkAllCnt = new Uint16Array(16);
  let validCnt = 0;
  let sumL = 0;
  let sumSat = 0;
  let sumRg = 0;
  let sumYb = 0;
  let blackCnt = 0;
  let whiteCnt = 0;
  let allSumL = 0;
  let allSumSat = 0;
  let allSumRg = 0;
  let allSumYb = 0;
  let allBlackCnt = 0;
  let allWhiteCnt = 0;

  for (let y = 0; y < height; y++) {
    const srcY = flipY ? (height - 1 - y) : y;
    const dstRow = y * width;
    const srcRow = srcY * width;
    const v = (y + 0.5) / height;
    const by = Math.min(3, Math.floor((y * 4) / height));
    for (let x = 0; x < width; x++) {
      const idx = dstRow + x;
      const o = (srcRow + x) * 4;
      const r = rgbaBytes[o];
      const g = rgbaBytes[o + 1];
      const b = rgbaBytes[o + 2];
      const rf = r / 255;
      const gf = g / 255;
      const bf = b / 255;
      const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
      const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
      const sat = (maxC - minC) / 255;
      const rg = rf - gf;
      const yb = 0.5 * (rf + gf) - bf;
      const bx = Math.min(3, Math.floor((x * 4) / width));
      const bi = by * 4 + bx;
      const bo = bi * 3;
      lumas[idx] = l;
      sats[idx] = sat;
      allSumL += l;
      allSumSat += sat;
      allSumRg += rg;
      allSumYb += yb;
      blkAllRgb[bo] += rf;
      blkAllRgb[bo + 1] += gf;
      blkAllRgb[bo + 2] += bf;
      blkAllCnt[bi] += 1;
      if (l < 0.03) allBlackCnt += 1;
      if (l > 0.94) allWhiteCnt += 1;

      if (dm) {
        const u = (x + 0.5) / width;
        const q = Math.hypot((u - 0.5) / dm[0], (v - 0.5) / dm[1]);
        if (q <= 0.98) {
          validMask[idx] = 1;
          validLumaBuf[validCnt++] = l;
          sumL += l;
          sumSat += sat;
          sumRg += rg;
          sumYb += yb;
          blkSumRgb[bo] += rf;
          blkSumRgb[bo + 1] += gf;
          blkSumRgb[bo + 2] += bf;
          blkCnt[bi] += 1;
          if (l < 0.03) blackCnt += 1;
          if (l > 0.94) whiteCnt += 1;
        }
      } else {
        validLumaBuf[validCnt++] = l;
        sumL += l;
        sumSat += sat;
        sumRg += rg;
        sumYb += yb;
        blkSumRgb[bo] += rf;
        blkSumRgb[bo + 1] += gf;
        blkSumRgb[bo + 2] += bf;
        blkCnt[bi] += 1;
        if (l < 0.03) blackCnt += 1;
        if (l > 0.94) whiteCnt += 1;
      }
    }
  }

  const useValid = !dm || validCnt > 0;
  const effCnt = useValid ? validCnt : n;
  const lumaMean = (useValid ? sumL : allSumL) / effCnt;
  const satMean = (useValid ? sumSat : allSumSat) / effCnt;
  const rgMean = (useValid ? sumRg : allSumRg) / effCnt;
  const ybMean = (useValid ? sumYb : allSumYb) / effCnt;
  const blackFrac = (useValid ? blackCnt : allBlackCnt) / effCnt;
  const whiteFrac = (useValid ? whiteCnt : allWhiteCnt) / effCnt;
  const blockRgb = new Float32Array(48);
  const blockChroma = new Float32Array(32);
  for (let bi = 0; bi < 16; bi++) {
    const bo = bi * 3;
    const co = bi * 2;
    const cnt = (useValid && blkCnt[bi] > 0) ? blkCnt[bi] : blkAllCnt[bi];
    const src = (useValid && blkCnt[bi] > 0) ? blkSumRgb : blkAllRgb;
    if (cnt > 0) {
      const mr = src[bo] / cnt;
      const mg = src[bo + 1] / cnt;
      const mb = src[bo + 2] / cnt;
      blockRgb[bo] = mr;
      blockRgb[bo + 1] = mg;
      blockRgb[bo + 2] = mb;
      blockChroma[co] = mr - mg;
      blockChroma[co + 1] = 0.5 * (mr + mg) - mb;
    }
  }

  let varL = 0;
  for (let i = 0; i < n; i++) {
    if (dm && useValid && validMask[i] === 0) continue;
    const d = lumas[i] - lumaMean;
    varL += d * d;
  }
  const lumaStd = Math.sqrt(varL / effCnt);

  const sortedL = (useValid ? validLumaBuf.subarray(0, validCnt) : lumas).slice().sort();
  const bgPct = lumaMean < 0.5 ? 0.15 : 0.85;
  const bgL = sortedL.length > 0
    ? sortedL[Math.min(sortedL.length - 1, Math.max(0, Math.floor((sortedL.length - 1) * bgPct)))]
    : lumaMean;

  const topBandEnd = height / 3;
  const botBandStart = (2 * height) / 3;
  let fgCnt = 0;
  let inkMassSum = 0;
  let coreL = 0;
  let coreS = 0;
  let coreFg = 0;
  let coreCnt = 0;
  let rimL = 0;
  let rimS = 0;
  let rimFg = 0;
  let rimCnt = 0;
  let outerRimL = 0;
  let outerRimS = 0;
  let outerRimFg = 0;
  let outerRimCnt = 0;
  let topBandCnt = 0;
  let topBlackCnt = 0;
  let botBandCnt = 0;
  let botBlackCnt = 0;
  const borderLumas = [];
  const borderSats = [];

  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    const v = (y + 0.5) / height;
    const inTop = y < topBandEnd;
    const inBot = y >= botBandStart;
    const isBorderY = y === 0 || y === height - 1;
    for (let x = 0; x < width; x++) {
      const idx = rowOff + x;
      const isValid = !dm || !useValid || validMask[idx] === 1;
      const l = lumas[idx];
      const sat = sats[idx];
      const absDiff = Math.abs(l - bgL);
      const fgW = Math.max(0, Math.min(1, (Math.max(absDiff, sat) - 0.08) / 0.08));
      const isFg = fgW > 0;
      if (isValid) {
        inkMassSum += absDiff;
        fgCnt += fgW;
        if (inTop) {
          topBandCnt += 1;
          if (l < 0.03) topBlackCnt += 1;
        }
        if (inBot) {
          botBandCnt += 1;
          if (l < 0.03) botBlackCnt += 1;
        }
      }
      const u = (x + 0.5) / width;
      const q = dm
        ? Math.hypot((u - 0.5) / dm[0], (v - 0.5) / dm[1])
        : Math.hypot((u - 0.5) * 2, (v - 0.5) * 2);
      if ((isBorderY || x === 0 || x === width - 1) && (!dm || q > 1.02)) {
        borderLumas.push(l);
        borderSats.push(sat);
      }
      if (q < 0.65) {
        coreL += l;
        coreS += sat;
        if (isFg) coreFg += 1;
        coreCnt += 1;
      } else if (q >= 0.70 && q <= (dm ? 0.98 : 0.96)) {
        rimL += l;
        rimS += sat;
        if (isFg) rimFg += 1;
        rimCnt += 1;
        if (q >= 0.82) {
          outerRimL += l;
          outerRimS += sat;
          if (isFg) outerRimFg += 1;
          outerRimCnt += 1;
        }
      }
    }
  }

  const fgCov = fgCnt / effCnt;
  const inkMass = inkMassSum / effCnt;
  const lumaContrast = Math.abs(lumaMean - bgL);
  const coreLuma = coreCnt > 0 ? coreL / coreCnt : lumaMean;
  const coreSat = coreCnt > 0 ? coreS / coreCnt : satMean;
  const coreCov = coreCnt > 0 ? coreFg / coreCnt : fgCov;
  const coreContrast = Math.abs(coreLuma - bgL);
  const rimLuma = rimCnt > 0 ? rimL / rimCnt : lumaMean;
  const rimSat = rimCnt > 0 ? rimS / rimCnt : satMean;
  const rimCov = rimCnt > 0 ? rimFg / rimCnt : fgCov;
  const rimContrast = Math.abs(rimLuma - bgL);
  const outerRimLuma = outerRimCnt > 0 ? outerRimL / outerRimCnt : rimLuma;
  const outerRimSat = outerRimCnt > 0 ? outerRimS / outerRimCnt : rimSat;
  const outerRimCov = outerRimCnt > 0 ? outerRimFg / outerRimCnt : rimCov;
  const outerRimContrast = Math.abs(outerRimLuma - bgL);
  let borderFgFrac = 0;
  if (borderLumas.length > 0) {
    const bSorted = borderLumas.slice().sort((a, b) => a - b);
    const borderBgL = bSorted[bSorted.length >> 1];
    let bFg = 0;
    for (let i = 0; i < borderLumas.length; i++) {
      if (Math.abs(borderLumas[i] - borderBgL) > 0.08 || borderSats[i] > 0.08) bFg += 1;
    }
    borderFgFrac = bFg / borderLumas.length;
  }
  const topBlackFrac = topBandCnt > 0 ? topBlackCnt / topBandCnt : 0;
  const botBlackFrac = botBandCnt > 0 ? botBlackCnt / botBandCnt : 0;

  const cxMin = width * 0.25;
  const cxMax = width * 0.75;
  const cyMin = height * 0.25;
  const cyMax = height * 0.75;

  const s = Math.max(1, Math.min(2, Math.floor(Math.min(width, height) / 16)));
  const runInnerLoop = (maskCheck) => {
    let fineSum = 0;
    let edgeSum = 0;
    let lapSum = 0;
    let flatCnt = 0;
    let innerN = 0;
    let centerFineSum = 0;
    let centerCnt = 0;
    let edgeFineSum = 0;
    let edgeCnt = 0;
    let sumAbsGx = 0;
    let sumAbsGy = 0;
    let sumAbsGd1 = 0;
    let sumAbsGd2 = 0;
    let topFineSum = 0;
    let topFineCnt = 0;
    let botFineSum = 0;
    let botFineCnt = 0;

    for (let y = s; y < height - s; y++) {
      const rowOff = y * width;
      const inTop = y < topBandEnd;
      const inBot = y >= botBandStart;
      for (let x = s; x < width - s; x++) {
        const idx = rowOff + x;
        if (maskCheck && validMask[idx] === 0) continue;
        const gx1 = lumas[idx + 1] - lumas[idx - 1];
        const gy1 = lumas[idx + width] - lumas[idx - width];
        const gd1 = lumas[idx + width + 1] - lumas[idx - width - 1];
        const gd2 = lumas[idx + width - 1] - lumas[idx - width + 1];
        const g1 = Math.min(1, Math.hypot(gx1, gy1) * 0.8);
        const gx2 = lumas[idx + s] - lumas[idx - s];
        const gy2 = lumas[idx + s * width] - lumas[idx - s * width];
        const g2 = Math.min(1, Math.hypot(gx2, gy2) * 0.65);
        const lx = Math.abs(lumas[idx + 1] - 2 * lumas[idx] + lumas[idx - 1]);
        const ly = Math.abs(lumas[idx + width] - 2 * lumas[idx] + lumas[idx - width]);
        const lap = Math.min(1, Math.hypot(lx, ly));

        fineSum += g1;
        edgeSum += g2;
        lapSum += lap;
        innerN += 1;
        sumAbsGx += Math.abs(gx1);
        sumAbsGy += Math.abs(gy1);
        sumAbsGd1 += Math.abs(gd1);
        sumAbsGd2 += Math.abs(gd2);
        if (g1 < 0.012) flatCnt += 1;

        if (x >= cxMin && x < cxMax && y >= cyMin && y < cyMax) {
          centerFineSum += g1;
          centerCnt += 1;
        } else {
          edgeFineSum += g1;
          edgeCnt += 1;
        }
        if (inTop) {
          topFineSum += g1;
          topFineCnt += 1;
        }
        if (inBot) {
          botFineSum += g1;
          botFineCnt += 1;
        }
      }
    }
    return {
      fineSum, edgeSum, lapSum, flatCnt, innerN,
      centerFineSum, centerCnt, edgeFineSum, edgeCnt,
      sumAbsGx, sumAbsGy, sumAbsGd1, sumAbsGd2,
      topFineSum, topFineCnt, botFineSum, botFineCnt,
    };
  };

  let inner = runInnerLoop(Boolean(dm && useValid));
  if (inner.innerN === 0) inner = runInnerLoop(false);

  const meanFine = inner.innerN > 0 ? inner.fineSum / inner.innerN : 0;
  const meanEdge = inner.innerN > 0 ? inner.edgeSum / inner.innerN : 0;
  const meanLap = inner.innerN > 0 ? inner.lapSum / inner.innerN : 0;
  const flatFrac = inner.innerN > 0 ? inner.flatCnt / inner.innerN : 1;
  const centerSharpness = inner.centerCnt > 0 ? inner.centerFineSum / inner.centerCnt : meanFine;
  const edgeSharpness = inner.edgeCnt > 0 ? inner.edgeFineSum / inner.edgeCnt : meanFine;
  const imgSharpness = meanFine / Math.max(0.015, meanEdge);
  const lapSharpness = meanLap / Math.max(0.015, meanEdge);
  const centerBlurRatio = centerSharpness / Math.max(0.015, edgeSharpness);
  const hvAniso = Math.abs(inner.sumAbsGx - inner.sumAbsGy) / Math.max(1e-6, inner.sumAbsGx + inner.sumAbsGy);
  const diagAniso = Math.abs(inner.sumAbsGd1 - inner.sumAbsGd2) / Math.max(1e-6, inner.sumAbsGd1 + inner.sumAbsGd2);
  const topSharpness = inner.topFineCnt > 0 ? inner.topFineSum / inner.topFineCnt : meanFine;
  const botSharpness = inner.botFineCnt > 0 ? inner.botFineSum / inner.botFineCnt : meanFine;
  const topBlurRatio = topSharpness / Math.max(0.015, botSharpness);

  // Measure center vertical & horizontal bright/contrast seam lines, guarding against
  // symmetric periodic grids (e.g. 442 centered lines) whose line repeats at W/4 or 3W/4.
  const colSeamAt = (x0, x1) => {
    if (x0 < 2 || x1 > width - 3) return 0;
    let exSum = 0;
    let hit = 0;
    let valid = 0;
    for (let y = 1; y < height - 1; y++) {
      const r = y * width;
      const l0 = lumas[r + x0];
      const l1 = lumas[r + x1];
      const mid = Math.max(l0, l1);
      const midSat = l0 >= l1 ? sats[r + x0] : sats[r + x1];
      const flank = 0.5 * (lumas[r + x0 - 2] + lumas[r + x1 + 2]);
      if (flank <= 0.02) continue;
      valid += 1;
      const ex = Math.max(0, mid - flank);
      exSum += ex;
      if (ex > 0.14 && (midSat < 0.18 || ex > 0.28)) hit += 1;
    }
    const hitFrac = valid > 0 ? hit / valid : 0;
    return hitFrac >= 0.5 ? (exSum / valid) * hitFrac : 0;
  };
  const rowSeamAt = (y0, y1) => {
    if (y0 < 2 || y1 > height - 3) return 0;
    let exSum = 0;
    let hit = 0;
    let valid = 0;
    for (let x = 1; x < width - 1; x++) {
      const l0 = lumas[y0 * width + x];
      const l1 = lumas[y1 * width + x];
      const mid = Math.max(l0, l1);
      const midSat = l0 >= l1 ? sats[y0 * width + x] : sats[y1 * width + x];
      const flank = 0.5 * (lumas[(y0 - 2) * width + x] + lumas[(y1 + 2) * width + x]);
      if (flank <= 0.02) continue;
      valid += 1;
      const ex = Math.max(0, mid - flank);
      exSum += ex;
      if (ex > 0.14 && (midSat < 0.18 || ex > 0.28)) hit += 1;
    }
    const hitFrac = valid > 0 ? hit / valid : 0;
    return hitFrac >= 0.5 ? (exSum / valid) * hitFrac : 0;
  };

  const midX0 = Math.max(2, Math.floor(width / 2) - 1);
  const midX1 = Math.min(width - 3, Math.floor(width / 2));
  let vSeam = colSeamAt(midX0, midX1);
  if (vSeam > 0 && width >= 16) {
    const q1X = Math.floor(width / 4);
    const q3X = Math.floor((3 * width) / 4);
    const qv = Math.max(
      colSeamAt(q1X - 1, q1X),
      colSeamAt(q1X, q1X + 1),
      colSeamAt(q3X - 1, q3X),
      colSeamAt(q3X, q3X + 1),
    );
    if (qv >= 0.5 * vSeam && qv >= 0.08) vSeam = 0;
  }

  const midY0 = Math.max(2, Math.floor(height / 2) - 1);
  const midY1 = Math.min(height - 3, Math.floor(height / 2));
  let hSeam = rowSeamAt(midY0, midY1);
  if (hSeam > 0 && height >= 16) {
    const q1Y = Math.floor(height / 4);
    const q3Y = Math.floor((3 * height) / 4);
    const qh = Math.max(
      rowSeamAt(q1Y - 1, q1Y),
      rowSeamAt(q1Y, q1Y + 1),
      rowSeamAt(q3Y - 1, q3Y),
      rowSeamAt(q3Y, q3Y + 1),
    );
    if (qh >= 0.5 * hSeam && qh >= 0.08) hSeam = 0;
  }
  const seamScore = Math.max(vSeam, hSeam);

  return {
    lumaMean,
    lumaStd,
    blackFrac,
    whiteFrac,
    flatFrac,
    meanEdge,
    meanFine,
    imgSharpness,
    lapSharpness,
    centerSharpness,
    edgeSharpness,
    centerBlurRatio,
    seamScore,
    bgLuma: bgL,
    satMean,
    rgMean,
    ybMean,
    blockRgb,
    blockChroma,
    fgCov,
    inkMass,
    lumaContrast,
    coreLuma,
    coreSat,
    coreCov,
    coreContrast,
    rimLuma,
    rimSat,
    rimCov,
    rimContrast,
    outerRimLuma,
    outerRimSat,
    outerRimCov,
    outerRimContrast,
    borderFgFrac,
    hvAniso,
    diagAniso,
    topSharpness,
    botSharpness,
    topBlurRatio,
    topBlackFrac,
    botBlackFrac,
  };
}

export function psuToSO21Mat(g) {
  const ar = g[0], ai = g[1], br = g[2], bi = g[3], s = g[4] ? -1 : 1;
  const n2 = ar * ar + ai * ai - br * br - bi * bi;
  const k = n2 > 1e-30 ? 1 / Math.sqrt(n2) : 1;
  const a0 = ar * k, a1 = ai * k, b0 = br * k, b1 = bi * k;
  const a2r = a0 * a0 - a1 * a1, a2i = 2 * a0 * a1;
  const b2r = b0 * b0 - b1 * b1, b2i = 2 * b0 * b1;
  return [
    a2r + b2r, s * (b2i - a2i), 2 * (a0 * b0 - a1 * b1),
    a2i + b2i, s * (a2r - b2r), 2 * (a0 * b1 + a1 * b0),
    2 * (a0 * b0 + a1 * b1), s * 2 * (a0 * b1 - a1 * b0), a0 * a0 + a1 * a1 + b0 * b0 + b1 * b1,
  ];
}

function so3StepCenter(A, B) {
  const q0 = B[6], q1 = B[7], q2 = B[8];
  const px = A[0] * q0 + A[1] * q1 + A[2] * q2;
  const py = A[3] * q0 + A[4] * q1 + A[5] * q2;
  const pz = A[6] * q0 + A[7] * q1 + A[8] * q2;
  const tr = A[0] * B[0] + A[1] * B[1] + A[2] * B[2]
    + A[3] * B[3] + A[4] * B[4] + A[5] * B[5]
    + A[6] * B[6] + A[7] * B[7] + A[8] * B[8];
  const ang = Math.acos(Math.max(-1, Math.min(1, 0.5 * (tr - 1))));
  return { px, py, pz, ang };
}

/**
 * Compute screen-space UV shift `[dx / W, -dy / H]` and effective visual flow `speedPx` across
 * hyperbolic (`H`), Euclidean/rosette (`E`), and spherical (`S`) charts for motion-compensated
 * fidelity pop detection.
 */
export function computeCameraFidelityMotion({
  kind = 'H',
  chart = 'disc',
  W = 1,
  H = 1,
  Rpx = 0,
  scaleE = 1,
  zoom = 1,
  prevZoom = 1,
  dtSec = 1 / 60,
  uhpAngle = 0,
  frameAccH = null,
  frameAccE = null,
  sphereView = null,
  prevSphereView = null,
  peircePan = null,
  prevPeircePan = null,
  riemannView = null,
  prevRiemannView = null,
  lpPanY = 0,
  prevLpPanY = 0,
  euclidSubtype = 'wallpaper',
  cellScale = 1,
  hadSlide = false,
  slideDelta = 0,
} = {}) {
  const safeW = W > 0 ? W : 1;
  const safeH = H > 0 ? H : 1;
  const safeDt = dtSec > 1e-6 ? dtSec : 1 / 60;
  const safeZoom = zoom > 0 ? zoom : 1;
  const safePrevZoom = prevZoom > 0 ? prevZoom : safeZoom;
  const zoomRatio = safeZoom / safePrevZoom;
  const effRpx = Rpx > 0 ? Rpx : 0.47 * Math.min(safeW, safeH) * safeZoom;

  let dx = 0;
  let dy = 0;
  let rotRad = 0;
  let flowPx = 0;
  let warpScale = 1;

  if (kind === 'H') {
    if (frameAccH && (Math.abs(frameAccH[1]) + Math.abs(frameAccH[2]) + Math.abs(frameAccH[3]) > 1e-12)) {
      const G = chartGeom(chart, safeW, safeH, uhpAngle, safeZoom);
      const S = psuToSO21Mat(frameAccH);
      let p0 = [0, 0, 1];
      if (G.chartId === 1) {
        const u0 = unproject(G, G.cx, G.cy);
        if (u0 && u0.p) p0 = u0.p;
      }
      const p1 = apply(S, p0);
      const out = projectInto(G, p1, [0, 0, 0]);
      if (Number.isFinite(out[0]) && Number.isFinite(out[1])) {
        dx = out[0] - G.cx;
        dy = out[1] - G.cy;
      }
      const Xv = genLog(frameAccH, safeDt);
      const hypTravelPx = psuMaxTravel(Xv, safeDt) * effRpx;
      if (G.chartId === 1) {
        const eps = Math.max(0.5, 0.01 * G.S);
        const ux = unproject(G, G.cx + eps, G.cy);
        if (ux && ux.p && Number.isFinite(out[0]) && Number.isFinite(out[1])) {
          const qx = projectInto(G, apply(S, ux.p), [0, 0, 0]);
          if (Number.isFinite(qx[0]) && Number.isFinite(qx[1])) {
            const vx = (qx[0] - out[0]) / eps;
            const vy = (qx[1] - out[1]) / eps;
            const localScale = Math.hypot(vx, vy);
            if (Number.isFinite(localScale) && localScale > 0.25 && localScale < 4.0) {
              warpScale = localScale;
            }
            if (Number.isFinite(vx) && Number.isFinite(vy) && localScale > 1e-6) {
              const r = Math.atan2(-vy, vx);
              rotRad = Math.abs(r) < 1e-5 ? 0 : r;
            }
          }
        }
      } else {
        rotRad = Xv.k * safeDt;
      }
      const rotPx = Math.abs(rotRad) * effRpx;
      flowPx = Math.max(Math.hypot(dx, dy), hypTravelPx, rotPx);
    }
  } else if (kind === 'E') {
    const Ge = euclidChartGeom(chart, safeW, safeH, {
      subtype: euclidSubtype,
      zoom: safeZoom,
      scaleE,
      cellScale,
      riemannView,
      lpPanY,
    });
    if (chart === 'riemann') {
      if (riemannView && prevRiemannView) {
        const { px, py, ang } = so3StepCenter(riemannView, prevRiemannView);
        dx = px * Ge.Rpx;
        dy = -py * Ge.Rpx;
        rotRad = Math.atan2(
          riemannView[3] * prevRiemannView[0] + riemannView[4] * prevRiemannView[1] + riemannView[5] * prevRiemannView[2]
          - (riemannView[0] * prevRiemannView[3] + riemannView[1] * prevRiemannView[4] + riemannView[2] * prevRiemannView[5]),
          riemannView[0] * prevRiemannView[0] + riemannView[1] * prevRiemannView[1] + riemannView[2] * prevRiemannView[2]
          + riemannView[3] * prevRiemannView[3] + riemannView[4] * prevRiemannView[4] + riemannView[5] * prevRiemannView[5]
        );
        flowPx = Math.max(Math.hypot(dx, dy), ang * Ge.Rpx);
      }
    } else if (chart === 'logpolar') {
      const a = frameAccE ? Math.atan2(frameAccE[1] || 0, frameAccE[0] || 1) : 0;
      const dTh = -a;
      const dLp = Number.isFinite(lpPanY - prevLpPanY) ? lpPanY - prevLpPanY : 0;
      dx = dTh * Ge.lpScale;
      dy = dLp * Ge.lpScale;
      flowPx = Math.hypot(dx, dy);
    } else if (chart === 'ring') {
      const txE = frameAccE ? (frameAccE[2] || 0) : 0;
      const dTh = Ge.ringKappa > 0 ? txE / Ge.ringKappa : 0;
      dx = 0;
      dy = 0;
      rotRad = -dTh;
      flowPx = Math.abs(dTh) * Ge.ringMid;
    } else if (frameAccE) {
      const txE = frameAccE[2] || 0;
      const tyE = frameAccE[3] || 0;
      const aSigned = Math.atan2(frameAccE[1] || 0, frameAccE[0] || 1);
      const ang = Math.abs(aSigned);
      rotRad = aSigned;
      const sc = chart === 'proj' ? Ge.originScale : (scaleE > 0 ? scaleE : Ge.scaleE);
      dx = txE * sc;
      dy = -tyE * sc;
      const travelPx = eMaxTravelPx(eLog(frameAccE, safeDt), safeDt, safeW, safeH, safeW * 0.5, safeH * 0.5, sc);
      flowPx = Math.max(Math.hypot(dx, dy), travelPx, ang * effRpx);
    }
  } else if (kind === 'S') {
    const Gs = sphereChartGeom(chart, safeW, safeH, peircePan, safeZoom);
    let panDx = 0;
    let panDy = 0;
    let rotPx = 0;
    if (chart === 'peirce' && peircePan && prevPeircePan) {
      let dux = peircePan[0] - prevPeircePan[0];
      let duy = peircePan[1] - prevPeircePan[1];
      if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD;
      else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
      if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD;
      else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
      panDx = dux * Gs.S;
      panDy = -duy * Gs.S;
    }
    if (sphereView && prevSphereView) {
      const { px, py, pz, ang } = so3StepCenter(sphereView, prevSphereView);
      const s = chart === 'stereo' ? (Gs.S / Math.max(0.25, 1 + pz)) : (chart === 'peirce' ? Gs.originScale : Gs.Rpx);
      dx = panDx + px * s;
      dy = panDy - py * s;
      rotRad = Math.atan2(
        sphereView[3] * prevSphereView[0] + sphereView[4] * prevSphereView[1] + sphereView[5] * prevSphereView[2]
        - (sphereView[0] * prevSphereView[3] + sphereView[1] * prevSphereView[4] + sphereView[2] * prevSphereView[5]),
        sphereView[0] * prevSphereView[0] + sphereView[1] * prevSphereView[1] + sphereView[2] * prevSphereView[2]
        + sphereView[3] * prevSphereView[3] + sphereView[4] * prevSphereView[4] + sphereView[5] * prevSphereView[5]
      );
      rotPx = ang * effRpx;
    } else {
      dx = panDx;
      dy = panDy;
    }
    flowPx = Math.max(Math.hypot(dx, dy), rotPx);
  }

  const zoomPx = Math.abs(Math.log(Math.max(0.25, zoomRatio))) * Math.max(400, effRpx);
  const slidePx = hadSlide ? Math.max(10, Math.max(0, slideDelta) * Math.max(200, effRpx)) : 0;
  const speedPx = flowPx + zoomPx + slidePx;
  const rawWarpZoom = zoomRatio * warpScale;
  const warpZoom = Number.isFinite(rawWarpZoom) && rawWarpZoom > 0.05 && rawWarpZoom < 20
    ? rawWarpZoom
    : zoomRatio;

  const isCircular = (kind === 'H' && (chart === 'disc' || chart === 'klein'))
    || (kind === 'S' && chart === 'globe')
    || (kind === 'E' && (chart === 'riemann' || chart === 'proj'));
  const discMask = isCircular
    ? [effRpx / safeW, effRpx / safeH, (kind === 'S' || chart === 'riemann') ? 0.5 : 1.0]
    : [0, 0, 0];

  return {
    shiftUv: [
      Number.isFinite(dx) ? dx / safeW : 0,
      Number.isFinite(dy) ? -dy / safeH : 0,
    ],
    rotRad: Number.isFinite(rotRad) ? rotRad : 0,
    discMask,
    zoomRatio,
    warpZoom,
    zoomPx: Number.isFinite(zoomPx) ? zoomPx : 0,
    speedPx: Number.isFinite(speedPx) ? speedPx : 0,
    flowPx: Number.isFinite(flowPx) ? flowPx : 0,
  };
}
