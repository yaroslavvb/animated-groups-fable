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
  blurTaps = 0,
} = {}) {
  const step = Number.isFinite(stepPx) && stepPx > 0 ? stepPx : 0;
  const safeDt = clampVal(Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 16.67, 4, 250);
  const effHz = Number.isFinite(drawHz) && drawHz > 0 ? drawHz : (1000 / safeDt);
  const ppd = isPhone ? 38 : 45;
  const velPxPerSec = step * (1000 / safeDt);
  const velDegPerSec = velPxPerSec / ppd;
  const stepArcmin = (step / ppd) * 60;
  const mprtBlurPx = step;
  const copies = step >= 1.5 ? clampVal(55 / safeDt, 1, 6) : 1;
  const t = clampVal((step - 1.5) / 7.5, 0, 1);
  const sepVis = t * t * (3 - 2 * t);
  const effTaps = Number.isFinite(blurTaps) ? Math.max(0, blurTaps) : 0;
  let shutterAtten = 1.0;
  if (blurActive && effTaps >= 2) {
    const tapGap = step / Math.max(1, effTaps);
    const coverage = 1 - clampVal((tapGap - 1.5) / 1.5, 0, 1);
    const idealAtten = 1 / (1 + 0.30 * Math.min(effTaps, 16));
    shutterAtten = 1 - coverage * (1 - idealAtten);
  }
  const rateFactor = Math.pow(60 / Math.max(20, effHz), 0.65);
  const contrastW = clampVal(0.35 + 0.85 * (Number.isFinite(edgeContrast) ? edgeContrast : 0.8), 0.35, 1.2);
  const score = clampVal(sepVis * shutterAtten * rateFactor * contrastW, 0, 2.0);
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
    drawHz: effHz,
    screenHz: Number.isFinite(screenHz) && screenHz > 0 ? screenHz : effHz,
    dpr: Number.isFinite(dpr) && dpr > 0 ? dpr : 1,
  };
}

/**
 * Analyze an RGBA pixel buffer (e.g. 32x32 probe) for empirical sharpness, blank/white screens,
 * center-vs-edge pixelation, and vertical/horizontal center seams.
 */
export function analyzePixelGrid(rgbaBytes, w, h) {
  const width = Math.max(4, Math.floor(Number(w) || 0));
  const height = Math.max(4, Math.floor(Number(h) || 0));
  if (!rgbaBytes || rgbaBytes.length < width * height * 4) {
    return null;
  }
  const n = width * height;
  const lumas = new Float32Array(n);
  let sumL = 0;
  let blackCnt = 0;
  let whiteCnt = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const l = (0.2126 * rgbaBytes[o] + 0.7152 * rgbaBytes[o + 1] + 0.0722 * rgbaBytes[o + 2]) / 255;
    lumas[i] = l;
    sumL += l;
    if (l < 0.03) blackCnt += 1;
    if (l > 0.94) whiteCnt += 1;
  }
  const lumaMean = sumL / n;
  let varL = 0;
  for (let i = 0; i < n; i++) {
    const d = lumas[i] - lumaMean;
    varL += d * d;
  }
  const lumaStd = Math.sqrt(varL / n);

  const cxMin = width * 0.25;
  const cxMax = width * 0.75;
  const cyMin = height * 0.25;
  const cyMax = height * 0.75;

  let fineSum = 0;
  let edgeSum = 0;
  let lapSum = 0;
  let flatCnt = 0;
  let innerN = 0;
  let centerFineSum = 0;
  let centerCnt = 0;
  let edgeFineSum = 0;
  let edgeCnt = 0;

  const s = Math.max(1, Math.min(2, Math.floor(Math.min(width, height) / 16)));
  for (let y = s; y < height - s; y++) {
    const rowOff = y * width;
    for (let x = s; x < width - s; x++) {
      const idx = rowOff + x;
      const gx1 = lumas[idx + 1] - lumas[idx - 1];
      const gy1 = lumas[idx + width] - lumas[idx - width];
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
      if (g1 < 0.012) flatCnt += 1;

      if (x >= cxMin && x < cxMax && y >= cyMin && y < cyMax) {
        centerFineSum += g1;
        centerCnt += 1;
      } else {
        edgeFineSum += g1;
        edgeCnt += 1;
      }
    }
  }

  const meanFine = innerN > 0 ? fineSum / innerN : 0;
  const meanEdge = innerN > 0 ? edgeSum / innerN : 0;
  const meanLap = innerN > 0 ? lapSum / innerN : 0;
  const flatFrac = innerN > 0 ? flatCnt / innerN : 1;
  const centerSharpness = centerCnt > 0 ? centerFineSum / centerCnt : meanFine;
  const edgeSharpness = edgeCnt > 0 ? edgeFineSum / edgeCnt : meanFine;
  const imgSharpness = meanFine / Math.max(0.015, meanEdge);
  const lapSharpness = meanLap / Math.max(0.015, meanEdge);
  const centerBlurRatio = centerSharpness / Math.max(0.015, edgeSharpness);

  // Measure center vertical & horizontal bright/contrast seam lines.
  const midX0 = Math.max(2, Math.floor(width / 2) - 1);
  const midX1 = Math.min(width - 3, Math.floor(width / 2));
  let vExcess = 0;
  let vHit = 0;
  let vValid = 0;
  for (let y = 1; y < height - 1; y++) {
    const r = y * width;
    const mid = Math.max(lumas[r + midX0], lumas[r + midX1]);
    const flank = 0.5 * (lumas[r + midX0 - 2] + lumas[r + midX1 + 2]);
    if (flank <= 0.02) continue;
    vValid += 1;
    const ex = Math.max(0, mid - flank);
    vExcess += ex;
    if (ex > 0.14) vHit += 1;
  }
  const vHitFrac = vValid > 0 ? vHit / vValid : 0;
  const vSeam = vHitFrac >= 0.5 ? (vExcess / vValid) * vHitFrac : 0;

  const midY0 = Math.max(2, Math.floor(height / 2) - 1);
  const midY1 = Math.min(height - 3, Math.floor(height / 2));
  let hExcess = 0;
  let hHit = 0;
  let hValid = 0;
  for (let x = 1; x < width - 1; x++) {
    const mid = Math.max(lumas[midY0 * width + x], lumas[midY1 * width + x]);
    const flank = 0.5 * (lumas[(midY0 - 2) * width + x] + lumas[(midY1 + 2) * width + x]);
    if (flank <= 0.02) continue;
    hValid += 1;
    const ex = Math.max(0, mid - flank);
    hExcess += ex;
    if (ex > 0.14) hHit += 1;
  }
  const hHitFrac = hValid > 0 ? hHit / hValid : 0;
  const hSeam = hHitFrac >= 0.5 ? (hExcess / hValid) * hHitFrac : 0;
  const seamScore = Math.max(vSeam, hSeam);

  return {
    lumaMean,
    lumaStd,
    blackFrac: blackCnt / n,
    whiteFrac: whiteCnt / n,
    flatFrac,
    meanEdge,
    meanFine,
    imgSharpness,
    lapSharpness,
    centerSharpness,
    edgeSharpness,
    centerBlurRatio,
    seamScore,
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
      rotRad = dTh;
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
