// fidelity.js — GPU perceptual pop detector (async 2-slot PBO, zero stall) + sharpness/fidelity tracker.
//
// Tracks:
//   1. Effective resolution sharpness (`ppt`: physical pixels per fluid/atlas texel) with EMA, worstPpt,
//      and 0.15-hysteresis grading ('sharp' | 'soft' | 'blurry').
//   2. Perceptual visual jumps ("pops") via a tiny 2-pass WebGL2 GPU pipeline:
//        Pass A: 64x64 RGBA8 luma + Sobel-edge + opponent-chroma downsample (ping-pong curr/prev slots)
//        Pass B: 4x4 block RMS reduction comparing `curr` vs motion-compensated `prev` (uShiftUv, uZoomRatio)
//      Readback of the 64-byte 4x4 residual uses ONLY a 2-slot async PIXEL_PACK_BUFFER + fenceSync
//      polled with clientWaitSync(sync, 0, 0) (never blocking, never synchronous readPixels).

import { chartGeom, projectInto, unproject } from './chart.js';
import { sphereChartGeom, PEIRCE_TILE, PEIRCE_PERIOD } from './sphere-chart.js';
import { euclidChartGeom } from './euclid-chart.js';
import { apply } from './hyp.js';
import { genLog, psuMaxTravel, eLog, eMaxTravelPx } from '../../two-features-two-handles/src/motion-60hz.js';

const DS_SIZE = 64;
const BLK_SIZE = 4;
const PBO_BYTES = BLK_SIZE * BLK_SIZE * 4; // 64 bytes

const SHARP_MAX = 1.65;
const SOFT_MAX = 2.60;
const GRADE_HYST = 0.15;
const PPT_EMA_ALPHA = 0.2;

const REFRACTORY_MS = 250;
const RECENT_MARK_MS = 2500;
const HINT_TTL_FRAMES = 2;
const QUALITY_HINT_RE = /^(?:tier-change|child-drop|child-init|child-blend|dye-res|render-res|drs-snap|res-snap|quality-switch|bloom-levels|octave|zoom-quality-pop)$/;
const NEAR_MISS_CAP = 16;
const ANOMALY_CAP = 24;
const ANOMALY_COOLDOWN_MS = 1500;

const QUAD_VS = `#version 300 es
precision highp float;
precision highp int;
void main() {
  vec2 p = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const DOWNSAMPLE_FS = `#version 300 es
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

const REDUCE_FS = `#version 300 es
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

const STATS_FS = `#version 300 es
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

function clampVal(v, lo, hi) {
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

      fineSum += g1;
      edgeSum += g2;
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
  const flatFrac = innerN > 0 ? flatCnt / innerN : 1;
  const centerSharpness = centerCnt > 0 ? centerFineSum / centerCnt : meanFine;
  const edgeSharpness = edgeCnt > 0 ? edgeFineSum / edgeCnt : meanFine;
  const imgSharpness = meanFine / Math.max(0.015, meanEdge);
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
    centerSharpness,
    edgeSharpness,
    centerBlurRatio,
    seamScore,
  };
}

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function linkProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

function makeTexFbo(gl, size) {
  const tex = gl.createTexture();
  if (!tex) return null;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

  const fbo = gl.createFramebuffer();
  if (!fbo) {
    gl.deleteTexture(tex);
    return null;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return null;
  }
  return { tex, fbo };
}

function gradeWithHysteresis(curGrade, v, hadValid) {
  if (!hadValid) {
    if (v <= SHARP_MAX) return 'sharp';
    if (v <= SOFT_MAX) return 'soft';
    return 'blurry';
  }
  if (curGrade === 'sharp') {
    if (v > SOFT_MAX + GRADE_HYST) return 'blurry';
    if (v > SHARP_MAX + GRADE_HYST) return 'soft';
    return 'sharp';
  }
  if (curGrade === 'soft') {
    if (v <= SHARP_MAX - GRADE_HYST) return 'sharp';
    if (v > SOFT_MAX + GRADE_HYST) return 'blurry';
    return 'soft';
  }
  if (v <= SHARP_MAX - GRADE_HYST) return 'sharp';
  if (v <= SOFT_MAX - GRADE_HYST) return 'soft';
  return 'blurry';
}

function parseShiftUv(shiftUv) {
  if (Array.isArray(shiftUv)) {
    return [
      Number.isFinite(shiftUv[0]) ? shiftUv[0] : 0,
      Number.isFinite(shiftUv[1]) ? shiftUv[1] : 0,
    ];
  }
  if (shiftUv && typeof shiftUv === 'object') {
    return [
      Number.isFinite(shiftUv.x) ? shiftUv.x : 0,
      Number.isFinite(shiftUv.y) ? shiftUv.y : 0,
    ];
  }
  return [0, 0];
}

function safeGetParam(gl, pname) {
  try {
    return gl.getParameter(pname);
  } catch {
    return undefined;
  }
}

function safeIsEnabled(gl, cap) {
  try {
    return !!gl.isEnabled(cap);
  } catch {
    return false;
  }
}

/**
 * Create a perceptual pop detector + sharpness/fidelity tracker.
 */
export function createFidelityTracker({
  log = 24,
  ring = 120,
  nowFn = () => performance.now(),
  onPop = null,
  onAnomaly = null,
  spatialStats = false,
} = {}) {
  const maxLog = Math.max(0, Math.floor(Number(log) || 0));
  const ringCap = Math.max(1, Math.floor(Number(ring) || 120));
  const onPopCb = typeof onPop === 'function' ? onPop : null;
  const onAnomalyCb = typeof onAnomaly === 'function' ? onAnomaly : null;
  const useSpatialStats = Boolean(spatialStats);
  const frameRing = new Uint16Array(ringCap);

  let frameSerial = 0;
  let pops = 0;
  let popSeq = 0;
  let nearSeq = 0;
  let anomalySeq = 0;
  let recentPops = 0;
  let lastPopAt = -Infinity;
  const events = [];
  const nearMisses = [];
  const anomalies = [];
  const lastAnomalyAt = new Map();

  let grade = 'sharp';
  let ppt = null;
  let pptEma = null;
  let worstPpt = null;
  let simPpt = null;
  let hadValidPpt = false;
  let simRes = 0;
  let dyeRes = 0;
  let drsScale = 1;
  let canvasW = 0;
  let canvasH = 0;
  let displayFilter = '';
  let bloomLevels = 0;
  let childActive = false;
  let childSpan = 0;
  let childBlend = 0;
  let filamentSharpness = null;
  let source = '';
  let readbacks = 0;
  let lastScore = 0;
  let maxScore = 0;
  let maxDL = 0;
  let maxDHF = 0;
  let maxDFine = 0;

  // Spatial quality + anomaly streak state
  let spatialValid = false;
  let lumaMean = 0;
  let lumaStd = 0;
  let prevValidLumaStd = 0;
  let prevLumaMean = 0;
  let prevMeanEdge = 0;
  let blackFrac = 0;
  let whiteFrac = 0;
  let flatFrac = 0;
  let meanEdge = 0;
  let meanFine = 0;
  let imgSharpness = 0;
  let centerSharpness = 0;
  let edgeSharpness = 0;
  let centerBlurRatio = 1;
  let seamScore = 0;
  let blankStreak = 0;
  let blankFrames = 0;
  let whiteSwathStreak = 0;
  let centerBlurStreak = 0;
  let seamStreak = 0;
  let anomalyCount = 0;
  let lastZoomAt = -Infinity;
  const fineHist = [0, 0, 0];
  let fineHistCount = 0;

  // Psychophysical scroll ghosting state (Watson 2013 Window of Visibility)
  let ghostScore = 0;
  let ghostMax = 0;
  let ghostGrade = 'none';
  let ghostStepPx = 0;
  let ghostCopies = 1;
  let mprtBlurPx = 0;
  let scrollVelPx = 0;
  let ghostFrames = 0;
  let movingFrames = 0;
  let shutterCoveredFrames = 0;
  let severeGhostReported = false;
  let prevGhostStep = 0;
  let ghostRingPos = 0;
  let ghostSerial = 0;
  const GHOST_RING = 240;
  const gSerialBuf = new Int32Array(GHOST_RING);
  const gScoreBuf = new Float32Array(GHOST_RING);
  const gStepBuf = new Float32Array(GHOST_RING);
  const gCopiesBuf = new Float32Array(GHOST_RING);
  const gMprtBuf = new Float32Array(GHOST_RING);
  const gVelBuf = new Float32Array(GHOST_RING);
  const gShutBuf = new Uint8Array(GHOST_RING);
  gSerialBuf.fill(-1);

  let suppressUntil = -Infinity;
  let suppressEpoch = 0;
  let pendingHint = '';
  let pendingHintFrames = 0;

  // GL state
  let glCtx = null;
  let failedGl = null;
  let vao = null;
  let ownsVao = false;
  let gpuReady = false;
  let dsProg = null;
  let dsLocSrc = null;
  let dsLocTexel = null;
  let redProg = null;
  let redLocCurr = null;
  let redLocPrev = null;
  let redLocShift = null;
  let redLocZoom = null;
  let redLocDiscMask = null;
  let redLocRot = null;
  let redLocAspect = null;
  let statsProg = null;
  let statsLocCurr = null;
  const dsSlots = [null, null]; // { tex, fbo }
  let redTarget = null; // { tex, fbo }
  let statsTarget = null; // { tex, fbo }
  const pbos = [null, null];
  const syncs = [null, null];
  const pboPending = [false, false];
  const pboMeta = [null, null];
  const pboSeq = [0, 0];
  const statsPbos = [null, null];
  const statsSyncs = [null, null];
  const statsPending = [false, false];
  const statsMeta = [null, null];
  let statsWriteSlot = 0;
  let nextPboSeq = 1;
  let pboWriteSlot = 0;
  let dsWriteSlot = 0;
  let prevValid = false;
  let hasMaxBlend = false;
  let batchCount = 0;
  let batchEpoch = 0;
  let batchSpeedPx = 0;
  let batchFlowPx = 0;
  let batchZooming = false;
  let batchMoving = false;
  let batchSliding = false;
  let batchShuttering = false;
  let batchHint = '';
  let batchPpt = null;
  let batchDiscMask = null;
  let batchAspect = 1;
  let batchIsHyperbolicDisc = false;
  let lastSampleAt = -Infinity;
  const readBuf = new Uint8Array(PBO_BYTES);
  const statsReadBuf = new Uint8Array(PBO_BYTES);

  function pushEvent(ev) {
    if (maxLog <= 0) return;
    events.push(ev);
    if (events.length > maxLog) events.shift();
  }

  function pushNearMiss(item) {
    nearMisses.push(item);
    if (nearMisses.length > NEAR_MISS_CAP) nearMisses.shift();
  }

  function recordAnomaly(kind, detail = {}) {
    const k = String(kind || '').trim();
    if (!k) return null;
    const t = Number.isFinite(detail.t) ? detail.t : nowFn();
    const cooldown = Number.isFinite(detail.cooldownMs) ? detail.cooldownMs : ANOMALY_COOLDOWN_MS;
    const prevAt = lastAnomalyAt.get(k);
    if (prevAt !== undefined && t - prevAt < cooldown) return null;
    lastAnomalyAt.set(k, t);
    const entry = {
      seq: ++anomalySeq,
      t,
      kind: k,
      severity: detail.severity || (k === 'blank-screen' || k === 'content-vanished' || k === 'gl-error' ? 'high' : 'medium'),
      ...detail,
    };
    delete entry.cooldownMs;
    anomalyCount += 1;
    anomalies.push(entry);
    if (anomalies.length > ANOMALY_CAP) anomalies.shift();
    if (onAnomalyCb) {
      try { onAnomalyCb(entry); } catch { /* ignore listener errors */ }
    }
    return entry;
  }

  function evaluateVisualAnomalies(st, nowT, opts = {}, meta = null) {
    const skipBlank = Boolean(opts.skipBlank);
    const isBlank = st.lumaStd < 0.015 && (st.blackFrac >= 0.92 || st.flatFrac >= 0.97);
    if (!skipBlank && isBlank) {
      blankStreak += 1;
      blankFrames += 1;
      if (blankStreak >= 2 && prevValidLumaStd >= 0.05) {
        recordAnomaly('content-vanished', {
          t: nowT,
          lumaMean: +st.lumaMean.toFixed(3),
          lumaStd: +st.lumaStd.toFixed(4),
          prevLumaStd: +prevValidLumaStd.toFixed(4),
          blackFrac: +st.blackFrac.toFixed(3),
          source: opts.source || source,
        });
      } else if (blankStreak >= 2 && nowT >= suppressUntil) {
        recordAnomaly('blank-screen', {
          t: nowT,
          lumaMean: +st.lumaMean.toFixed(3),
          lumaStd: +st.lumaStd.toFixed(4),
          blackFrac: +st.blackFrac.toFixed(3),
          flatFrac: +st.flatFrac.toFixed(3),
          source: opts.source || source,
        });
      }
    } else {
      blankStreak = 0;
      if (st.lumaStd >= 0.03) prevValidLumaStd = st.lumaStd;
    }

    const srcName = String(opts.source || source || '');
    const isFluidSrc = srcName.startsWith('fluid');
    if (
      isFluidSrc
      && nowT >= suppressUntil + 1500
      && st.whiteFrac >= 0.35
      && st.flatFrac >= 0.70
    ) {
      whiteSwathStreak += 1;
      if (whiteSwathStreak >= 4) {
        recordAnomaly('white-swath', {
          t: nowT,
          whiteFrac: +st.whiteFrac.toFixed(3),
          flatFrac: +st.flatFrac.toFixed(3),
          ppt: ppt !== null ? +ppt.toFixed(2) : null,
          source: srcName,
        });
      }
    } else {
      whiteSwathStreak = 0;
    }

    if (
      !meta?.isHyperbolicDisc
      && st.edgeSharpness >= 0.05
      && st.centerBlurRatio > 0
      && st.centerBlurRatio < 0.52
      && (grade === 'sharp' || (simPpt !== null && simPpt > 2.6))
    ) {
      centerBlurStreak += 1;
      if (centerBlurStreak >= 3) {
        recordAnomaly('center-pixelated', {
          t: nowT,
          centerBlurRatio: +st.centerBlurRatio.toFixed(3),
          centerSharpness: +st.centerSharpness.toFixed(4),
          edgeSharpness: +st.edgeSharpness.toFixed(4),
          reportedGrade: grade,
          ppt: ppt !== null ? +ppt.toFixed(2) : null,
          simPpt: simPpt !== null ? +simPpt.toFixed(2) : null,
          source: opts.source || source,
        });
      }
    } else {
      centerBlurStreak = 0;
    }

    const isLightSparseGround = st.lumaMean >= 0.78 && st.whiteFrac >= 0.65;
    if (!isLightSparseGround && st.seamScore >= 0.15) {
      seamStreak += 1;
      if (seamStreak >= 2) {
        recordAnomaly('center-seam', {
          t: nowT,
          seamScore: +st.seamScore.toFixed(3),
          source: opts.source || source,
        });
      }
    } else {
      seamStreak = 0;
    }
  }

  function applySpatialSnapshot(st, nowT, meta = null, opts = {}) {
    prevLumaMean = lumaMean;
    prevMeanEdge = meanEdge;
    spatialValid = true;
    lumaMean = st.lumaMean;
    lumaStd = st.lumaStd;
    blackFrac = st.blackFrac;
    whiteFrac = st.whiteFrac;
    flatFrac = st.flatFrac;
    meanEdge = st.meanEdge;
    meanFine = st.meanFine;
    imgSharpness = st.imgSharpness;
    centerSharpness = st.centerSharpness;
    edgeSharpness = st.edgeSharpness;
    centerBlurRatio = st.centerBlurRatio;
    if (Number.isFinite(st.seamScore)) seamScore = st.seamScore;

    fineHist[0] = fineHist[1];
    fineHist[1] = fineHist[2];
    fineHist[2] = st.meanFine;
    fineHistCount += 1;

    if (fineHistCount >= 3 && !opts.skipZoomPop) {
      const e2 = fineHist[0];
      const e1 = fineHist[1];
      const e0 = fineHist[2];
      const d1 = e0 - e1;
      const d2 = (e0 - e1) - (e1 - e2);
      const relStep = Math.abs(d1) / Math.max(0.035, e1);
      const isZoomCtx = Boolean(
        (meta && (meta.zooming || QUALITY_HINT_RE.test(meta.causeHint || '')))
        || (nowT - lastZoomAt <= 450)
      );
      if (isZoomCtx && Math.abs(d1) >= 0.016 && relStep >= 0.22 && Math.abs(d2) >= 0.014) {
        const zScore = Math.min(1.5, relStep * 0.85);
        const supByTime = nowT < suppressUntil;
        const supByRefractory = !supByTime && (nowT - lastPopAt) < REFRACTORY_MS;
        const kind = QUALITY_HINT_RE.test(meta?.causeHint || '')
          ? meta.causeHint
          : (d1 > 0 ? 'zoom-sharpen-pop' : 'zoom-blur-pop');
        if (zScore > maxScore) maxScore = zScore;
        if (Math.abs(d1) > maxDFine) maxDFine = Math.abs(d1);
        if (!supByTime && !supByRefractory) {
          recordPop({
            t: nowT,
            kind,
            score: zScore,
            thresh: 0.22,
            dL: Math.abs(lumaMean - prevLumaMean),
            dHF: Math.abs(meanEdge - prevMeanEdge),
            dFine: Math.abs(d1),
            d2Fine: d2,
            direction: d1 > 0 ? 'sharpen' : 'blur',
            speedPx: Math.max(0, meta?.flowPx ?? meta?.speedPx ?? 0),
            ppt: meta?.ppt ?? ppt,
          });
        } else {
          pushNearMiss({
            seq: ++nearSeq,
            t: nowT,
            kind,
            score: zScore,
            thresh: 0.22,
            dL: Math.abs(lumaMean - prevLumaMean),
            dHF: Math.abs(meanEdge - prevMeanEdge),
            dFine: Math.abs(d1),
            d2Fine: d2,
            speedPx: Math.max(0, meta?.flowPx ?? meta?.speedPx ?? 0),
            ppt: meta?.ppt ?? ppt,
            suppressed: true,
            reason: supByTime ? 'suppress-window' : 'refractory',
          });
        }
      } else if (isZoomCtx && relStep >= 0.14) {
        const zScore = Math.min(1.5, relStep * 0.85);
        if (zScore > maxScore) maxScore = zScore;
        pushNearMiss({
          seq: ++nearSeq,
          t: nowT,
          kind: d1 > 0 ? 'zoom-sharpen-pop' : 'zoom-blur-pop',
          score: zScore,
          thresh: 0.22,
          dL: Math.abs(lumaMean - prevLumaMean),
          dHF: Math.abs(meanEdge - prevMeanEdge),
          dFine: Math.abs(d1),
          d2Fine: d2,
          speedPx: Math.max(0, meta?.flowPx ?? meta?.speedPx ?? 0),
          ppt: meta?.ppt ?? ppt,
          suppressed: false,
          reason: 'below-threshold',
        });
      }
    }

    evaluateVisualAnomalies(st, nowT, opts, meta);
  }

  function ingestSpatialStatsBytes(buf, nowT, meta = null) {
    const dm = meta && Array.isArray(meta.discMask) && meta.discMask[2] > 0 ? meta.discMask : null;
    const aspect = meta && Number.isFinite(meta.aspect) && meta.aspect > 0 ? meta.aspect : 1;
    const calc = (useMask) => {
      let sumL = 0;
      let sumL2 = 0;
      let sumE = 0;
      let sumF = 0;
      let sumFlat = 0;
      let blackBlks = 0;
      let whiteBlks = 0;
      let innerFine = 0;
      let innerCnt = 0;
      let outerFine = 0;
      let outerCnt = 0;
      let cnt = 0;
      for (let i = 0; i < 16; i++) {
        const bx = i & 3;
        const by = i >> 2;
        if (useMask && dm) {
          const u = (bx + 0.5) / 4;
          const v = (by + 0.5) / 4;
          if (Math.hypot((u - dm[0]) * aspect, v - dm[1]) > dm[2] * 0.94) continue;
        }
        const o = i * 4;
        const l = buf[o] / 255;
        const e = buf[o + 1] / 255;
        const f = buf[o + 2] / 255;
        const fl = buf[o + 3] / 255;
        cnt += 1;
        sumL += l;
        sumL2 += l * l;
        sumE += e;
        sumF += f;
        sumFlat += fl;
        if (l < 0.03 && e < 0.015) blackBlks += 1;
        if (l > 0.88 && f < 0.03) whiteBlks += 1;
        if ((bx === 1 || bx === 2) && (by === 1 || by === 2)) {
          innerFine += f;
          innerCnt += 1;
        } else {
          outerFine += f;
          outerCnt += 1;
        }
      }
      return {
        cnt, sumL, sumL2, sumE, sumF, sumFlat,
        blackBlks, whiteBlks, innerFine, innerCnt, outerFine, outerCnt,
      };
    };
    let s = calc(true);
    if (s.cnt < 4) s = calc(false);
    const denom = Math.max(1, s.cnt);
    const meanL = s.sumL / denom;
    const varL = Math.max(0, s.sumL2 / denom - meanL * meanL);
    const meanE = s.sumE / denom;
    const meanF = s.sumF / denom;
    const cSharp = s.innerCnt > 0 ? s.innerFine / s.innerCnt : meanF;
    const eSharp = s.outerCnt > 0 ? s.outerFine / s.outerCnt : meanF;
    applySpatialSnapshot({
      lumaMean: meanL,
      lumaStd: Math.sqrt(varL + 0.25 * meanE * meanE),
      blackFrac: s.blackBlks / denom,
      whiteFrac: s.whiteBlks / denom,
      flatFrac: s.sumFlat / denom,
      meanEdge: meanE,
      meanFine: meanF,
      imgSharpness: meanF / Math.max(0.015, meanE),
      centerSharpness: cSharp,
      edgeSharpness: eSharp,
      centerBlurRatio: cSharp / Math.max(0.015, eSharp),
      seamScore: 0,
    }, nowT, meta);
  }

  function recordPop(ev, slot = frameSerial % ringCap) {
    const entry = { seq: ++popSeq, ...ev };
    pops += 1;
    lastPopAt = Math.max(lastPopAt, entry.t);
    frameRing[slot] += 1;
    recentPops += 1;
    pushEvent(entry);
    if (onPopCb) {
      try { onPopCb(entry); } catch { /* ignore listener errors */ }
    }
    return entry;
  }

  function disposeGL() {
    const g = glCtx;
    if (g) {
      for (let i = 0; i < 2; i++) {
        if (syncs[i]) { try { g.deleteSync(syncs[i]); } catch {} syncs[i] = null; }
        if (pbos[i]) { try { g.deleteBuffer(pbos[i]); } catch {} pbos[i] = null; }
        if (statsSyncs[i]) { try { g.deleteSync(statsSyncs[i]); } catch {} statsSyncs[i] = null; }
        if (statsPbos[i]) { try { g.deleteBuffer(statsPbos[i]); } catch {} statsPbos[i] = null; }
        if (dsSlots[i]) {
          try { g.deleteFramebuffer(dsSlots[i].fbo); } catch {}
          try { g.deleteTexture(dsSlots[i].tex); } catch {}
          dsSlots[i] = null;
        }
        pboPending[i] = false;
        pboMeta[i] = null;
        pboSeq[i] = 0;
        statsPending[i] = false;
        statsMeta[i] = null;
      }
      if (redTarget) {
        try { g.deleteFramebuffer(redTarget.fbo); } catch {}
        try { g.deleteTexture(redTarget.tex); } catch {}
        redTarget = null;
      }
      if (statsTarget) {
        try { g.deleteFramebuffer(statsTarget.fbo); } catch {}
        try { g.deleteTexture(statsTarget.tex); } catch {}
        statsTarget = null;
      }
      if (dsProg) { try { g.deleteProgram(dsProg); } catch {} dsProg = null; }
      if (redProg) { try { g.deleteProgram(redProg); } catch {} redProg = null; }
      if (statsProg) { try { g.deleteProgram(statsProg); } catch {} statsProg = null; }
      if (ownsVao && vao) { try { g.deleteVertexArray(vao); } catch {} }
    }
    glCtx = null;
    vao = null;
    ownsVao = false;
    gpuReady = false;
    prevValid = false;
    hasMaxBlend = false;
    batchCount = 0;
    batchEpoch = suppressEpoch;
    batchSpeedPx = 0;
    batchFlowPx = 0;
    batchZooming = false;
    batchMoving = false;
    batchSliding = false;
    batchShuttering = false;
    batchHint = '';
    batchPpt = null;
    batchDiscMask = null;
    batchAspect = 1;
    batchIsHyperbolicDisc = false;
    dsWriteSlot = 0;
    pboWriteSlot = 0;
    statsWriteSlot = 0;
    dsLocSrc = null;
    dsLocTexel = null;
    redLocCurr = null;
    redLocPrev = null;
    redLocShift = null;
    redLocZoom = null;
    redLocDiscMask = null;
    redLocRot = null;
    redLocAspect = null;
    statsLocCurr = null;
  }

  function attachGL(gl, emptyVao) {
    if (gl && gl === failedGl) {
      gpuReady = false;
      return false;
    }
    if (gl !== failedGl) failedGl = null;
    disposeGL();
    if (
      !gl
      || typeof gl.createProgram !== 'function'
      || typeof gl.createShader !== 'function'
      || typeof gl.createFramebuffer !== 'function'
      || typeof gl.createTexture !== 'function'
      || typeof gl.createBuffer !== 'function'
      || typeof gl.fenceSync !== 'function'
      || typeof gl.clientWaitSync !== 'function'
      || typeof gl.getBufferSubData !== 'function'
      || !gl.PIXEL_PACK_BUFFER
      || !gl.SYNC_GPU_COMMANDS_COMPLETE
      || (typeof gl.isContextLost === 'function' && gl.isContextLost())
    ) {
      gpuReady = false;
      return false;
    }

    const prevFbo = safeGetParam(gl, gl.FRAMEBUFFER_BINDING);
    const prevTex = safeGetParam(gl, gl.TEXTURE_BINDING_2D);
    const prevPbo = safeGetParam(gl, gl.PIXEL_PACK_BUFFER_BINDING);

    glCtx = gl;
    if (emptyVao) {
      vao = emptyVao;
      ownsVao = false;
    } else if (typeof gl.createVertexArray === 'function') {
      vao = gl.createVertexArray();
      ownsVao = true;
    }

    try {
      dsProg = linkProgram(gl, QUAD_VS, DOWNSAMPLE_FS);
      redProg = linkProgram(gl, QUAD_VS, REDUCE_FS);
      if (useSpatialStats) statsProg = linkProgram(gl, QUAD_VS, STATS_FS);
      if (!dsProg || !redProg || (useSpatialStats && !statsProg) || !vao) {
        failedGl = gl;
        disposeGL();
        return false;
      }
    } catch {
      failedGl = gl;
      disposeGL();
      return false;
    }

    dsLocSrc = gl.getUniformLocation(dsProg, 'uSrc');
    dsLocTexel = gl.getUniformLocation(dsProg, 'uTexel');
    redLocCurr = gl.getUniformLocation(redProg, 'uCurr');
    redLocPrev = gl.getUniformLocation(redProg, 'uPrev');
    redLocShift = gl.getUniformLocation(redProg, 'uShiftUv');
    redLocZoom = gl.getUniformLocation(redProg, 'uZoomRatio');
    redLocDiscMask = gl.getUniformLocation(redProg, 'uDiscMask');
    redLocRot = gl.getUniformLocation(redProg, 'uRotRad');
    redLocAspect = gl.getUniformLocation(redProg, 'uAspect');
    if (statsProg) statsLocCurr = gl.getUniformLocation(statsProg, 'uCurr');

    dsSlots[0] = makeTexFbo(gl, DS_SIZE);
    dsSlots[1] = makeTexFbo(gl, DS_SIZE);
    redTarget = makeTexFbo(gl, BLK_SIZE);
    if (statsProg) statsTarget = makeTexFbo(gl, BLK_SIZE);
    if (!dsSlots[0] || !dsSlots[1] || !redTarget || (statsProg && !statsTarget)) {
      disposeGL();
      return false;
    }

    for (let i = 0; i < 2; i++) {
      const buf = gl.createBuffer();
      if (!buf) {
        disposeGL();
        return false;
      }
      pbos[i] = buf;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, PBO_BYTES, gl.STREAM_READ);
      pboPending[i] = false;
      pboMeta[i] = null;
      pboSeq[i] = 0;
      syncs[i] = null;

      if (statsProg) {
        const sBuf = gl.createBuffer();
        if (!sBuf) {
          disposeGL();
          return false;
        }
        statsPbos[i] = sBuf;
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, sBuf);
        gl.bufferData(gl.PIXEL_PACK_BUFFER, PBO_BYTES, gl.STREAM_READ);
        statsPending[i] = false;
        statsMeta[i] = null;
        statsSyncs[i] = null;
      }
    }

    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, prevPbo !== undefined ? prevPbo : null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo !== undefined ? prevFbo : null);
    if (prevTex !== undefined) gl.bindTexture(gl.TEXTURE_2D, prevTex);

    gpuReady = true;
    prevValid = false;
    hasMaxBlend = typeof gl.blendEquation === 'function' && typeof gl.blendFunc === 'function' && !!gl.MAX && !!gl.ONE;
    batchCount = 0;
    batchEpoch = suppressEpoch;
    return true;
  }

  function submitStatsToPbo(g, currSlotIdx, meta) {
    if (!statsProg || !statsTarget) return false;
    const slot = statsWriteSlot;
    if (statsPending[slot]) return false;
    const src = dsSlots[currSlotIdx];
    if (!src) return false;
    g.bindFramebuffer(g.FRAMEBUFFER, statsTarget.fbo);
    g.viewport(0, 0, BLK_SIZE, BLK_SIZE);
    g.useProgram(statsProg);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, src.tex);
    if (statsLocCurr !== null) g.uniform1i(statsLocCurr, 0);
    g.bindVertexArray(vao);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, statsPbos[slot]);
    g.readPixels(0, 0, BLK_SIZE, BLK_SIZE, g.RGBA, g.UNSIGNED_BYTE, 0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    statsSyncs[slot] = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
    statsPending[slot] = true;
    statsMeta[slot] = meta;
    statsWriteSlot = 1 - slot;
    return true;
  }

  function submitRedToPbo(g, meta, statsCurrIdx = -1) {
    const slot = pboWriteSlot;
    if (pboPending[slot]) return false;
    g.bindFramebuffer(g.FRAMEBUFFER, redTarget.fbo);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, pbos[slot]);
    g.readPixels(0, 0, BLK_SIZE, BLK_SIZE, g.RGBA, g.UNSIGNED_BYTE, 0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    syncs[slot] = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (statsCurrIdx >= 0) submitStatsToPbo(g, statsCurrIdx, meta);
    if (typeof g.flush === 'function') g.flush();
    pboPending[slot] = true;
    pboSeq[slot] = nextPboSeq++;
    pboMeta[slot] = meta;
    pboWriteSlot = 1 - slot;
    return true;
  }

  function pollPendingPBOs(nowT, ringSlot) {
    if (!gpuReady || !glCtx) return;
    const g = glCtx;
    // Poll in chronological submission order (oldest first)
    const order = pboSeq[0] <= pboSeq[1] ? [0, 1] : [1, 0];
    for (const slot of order) {
      if (!pboPending[slot] || !syncs[slot]) continue;
      const status = g.clientWaitSync(syncs[slot], 0, 0);
      if (status === g.TIMEOUT_EXPIRED) continue;
      g.deleteSync(syncs[slot]);
      syncs[slot] = null;
      pboPending[slot] = false;
      const meta = pboMeta[slot];
      pboMeta[slot] = null;
      if (status !== g.ALREADY_SIGNALED && status !== g.CONDITION_SATISFIED) continue;
      if (!meta || meta.epoch !== suppressEpoch) continue;

      g.bindBuffer(g.PIXEL_PACK_BUFFER, pbos[slot]);
      g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, readBuf);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);

      readbacks += 1;

      let sumL2 = 0;
      let sumHF2 = 0;
      let sumFine2 = 0;
      let sumW = 0;
      for (let i = 0; i < 16; i++) {
        const off = i * 4;
        const w = readBuf[off + 3] / 255;
        if (w <= 0) continue;
        const bl = readBuf[off] / 255;
        const bhf = readBuf[off + 1] / 255;
        const bfine = readBuf[off + 2] / 255;
        sumL2 += w * bl * bl;
        sumHF2 += w * bhf * bhf;
        sumFine2 += w * bfine * bfine;
        sumW += w;
      }
      const dL = sumW > 0 ? Math.sqrt(sumL2 / sumW) : 0;
      const dHF = sumW > 0 ? Math.sqrt(sumHF2 / sumW) : 0;
      const dFine = sumW > 0 ? Math.sqrt(sumFine2 / sumW) : 0;
      const speed = Math.max(0, meta.speedPx || 0);
      const compSpeed = meta.zooming
        ? (Math.max(0, meta.flowPx ?? 0) + 0.12 * Math.max(0, speed - (meta.flowPx ?? 0)))
        : speed;
      const isQualityHint = QUALITY_HINT_RE.test(meta.causeHint || '');
      const hfWeight = meta.shuttering ? 0.65 : 1.1;
      const fineWeight = isQualityHint
        ? (meta.shuttering ? 0.85 : 1.25)
        : (meta.shuttering ? 0.55 : 1.05);
      const slideMult = isQualityHint
        ? (meta.sliding ? 1.8 : 1.0)
        : (meta.sliding ? 2.75 : 1.0);
      const denom = isQualityHint
        ? (slideMult + 0.012 * Math.min(compSpeed, 25) + (meta.shuttering ? 0.12 : 0))
        : (slideMult + 0.028 * compSpeed + (meta.shuttering ? 0.24 : 0));
      const score = Math.max(dL * 2.2, dHF * hfWeight, dFine * fineWeight) / denom;
      const thresh = isQualityHint
        ? (meta.moving ? 0.14 : 0.12)
        : (meta.moving ? 0.18 : 0.14);

      lastScore = score;
      if (score > maxScore) maxScore = score;
      if (dL > maxDL) maxDL = dL;
      if (dHF > maxDHF) maxDHF = dHF;
      if (dFine > maxDFine) maxDFine = dFine;

      const supByTime = nowT < suppressUntil;
      const supByRefractory = !supByTime && (nowT - lastPopAt) < REFRACTORY_MS;
      if (!supByTime && !supByRefractory && score > thresh) {
        recordPop({
          t: nowT,
          kind: meta.causeHint || 'visual-jump',
          score,
          thresh,
          dL,
          dHF,
          dFine,
          speedPx: speed,
          ppt: meta.ppt,
        }, ringSlot);
      } else if (score >= thresh * 0.55 || isQualityHint) {
        pushNearMiss({
          seq: ++nearSeq,
          t: nowT,
          kind: meta.causeHint || 'visual-jump',
          score,
          thresh,
          dL,
          dHF,
          dFine,
          speedPx: speed,
          ppt: meta.ppt,
          suppressed: supByTime || supByRefractory,
          reason: supByTime ? 'suppress-window' : (supByRefractory ? 'refractory' : 'below-threshold'),
        });
      }
    }

    if (statsProg) {
      for (let s = 0; s < 2; s++) {
        if (!statsPending[s] || !statsSyncs[s]) continue;
        const st = g.clientWaitSync(statsSyncs[s], 0, 0);
        if (st === g.TIMEOUT_EXPIRED) continue;
        g.deleteSync(statsSyncs[s]);
        statsSyncs[s] = null;
        statsPending[s] = false;
        const meta = statsMeta[s];
        statsMeta[s] = null;
        if (st !== g.ALREADY_SIGNALED && st !== g.CONDITION_SATISFIED) continue;
        if (!meta || meta.epoch !== suppressEpoch) continue;
        g.bindBuffer(g.PIXEL_PACK_BUFFER, statsPbos[s]);
        g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, statsReadBuf);
        g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
        ingestSpatialStatsBytes(statsReadBuf, nowT, meta);
      }
    }
  }

  function sampleMetrics({
    ppt: rawPpt = null,
    worstPpt: rawWorstPpt = null,
    simPpt: rawSimPpt = null,
    source: src = '',
    simRes: sRes = 0,
    dyeRes: dRes = 0,
    drsScale: dScale = 1,
    canvasW: cW = 0,
    canvasH: cH = 0,
    displayFilter: dFilter = '',
    bloomLevels: bLevels = 0,
    childActive: cActive = false,
    childSpan: cSpan = 0,
    childBlend: cBlend = 0,
    filamentSharpness: filSharp = null,
  } = {}) {
    source = String(src || '');
    simRes = Number.isFinite(sRes) ? sRes : 0;
    dyeRes = Number.isFinite(dRes) ? dRes : 0;
    drsScale = Number.isFinite(dScale) && dScale > 0 ? dScale : 1;
    canvasW = Number.isFinite(cW) && cW > 0 ? Math.round(cW) : 0;
    canvasH = Number.isFinite(cH) && cH > 0 ? Math.round(cH) : 0;
    displayFilter = String(dFilter || '');
    bloomLevels = Number.isFinite(bLevels) && bLevels >= 0 ? Math.round(bLevels) : 0;
    simPpt = rawSimPpt !== null && Number.isFinite(rawSimPpt) && rawSimPpt > 0 ? rawSimPpt : null;
    childActive = Boolean(cActive);
    childSpan = Number.isFinite(cSpan) ? cSpan : 0;
    childBlend = Number.isFinite(cBlend) ? cBlend : 0;
    filamentSharpness = filSharp !== null && Number.isFinite(filSharp) ? filSharp : null;

    if (rawPpt !== null && Number.isFinite(rawPpt) && rawPpt > 0) {
      const effWorst = rawWorstPpt !== null && Number.isFinite(rawWorstPpt) && rawWorstPpt > 0
        ? Math.max(rawPpt, rawWorstPpt)
        : rawPpt;
      ppt = rawPpt;
      pptEma = pptEma === null ? rawPpt : pptEma + PPT_EMA_ALPHA * (rawPpt - pptEma);
      worstPpt = worstPpt === null ? effWorst : Math.max(worstPpt, effWorst);
      grade = gradeWithHysteresis(grade, effWorst, hadValidPpt);
      hadValidPpt = true;
    } else {
      ppt = null;
      grade = 'sharp';
      hadValidPpt = false;
    }
  }

  function sampleFrame(srcTex, wPx, hPx, opts = {}) {
    const nowT = Number.isFinite(opts.t) ? opts.t : nowFn();
    lastSampleAt = nowT;
    frameSerial += 1;
    const ringSlot = frameSerial % ringCap;
    recentPops -= frameRing[ringSlot];
    frameRing[ringSlot] = 0;

    // 1. Poll any finished async PBOs synchronously unless caller defers readback outside draw-ahead.
    const deferReadback = Boolean(opts.deferReadback);
    if (!deferReadback) {
      pollPendingPBOs(nowT, ringSlot);
    }

    const activeHint = pendingHint || (opts.causeHint ? String(opts.causeHint) : '');
    if (pendingHintFrames > 0) {
      pendingHintFrames -= 1;
      if (pendingHintFrames === 0) pendingHint = '';
    }

    if (!gpuReady || !glCtx || !srcTex || !(wPx > 0) || !(hPx > 0)) return;
    const g = glCtx;
    if (typeof g.isContextLost === 'function' && g.isContextLost()) {
      gpuReady = false;
      return;
    }

    // Zero gl.getParameter / gl.isEnabled calls per frame (they trigger synchronous GetIntegerv WaitForCmd in Chrome).
    g.disable(g.SCISSOR_TEST);
    g.disable(g.BLEND);
    g.disable(g.DEPTH_TEST);
    g.disable(g.CULL_FACE);

    g.bindVertexArray(vao);

    // 2a. Pass A: 64x64 RGBA8 downsample (luma + Sobel edge + opponent chroma)
    const currIdx = dsWriteSlot;
    const prevIdx = 1 - currIdx;
    const currTarget = dsSlots[currIdx];
    const prevTarget = dsSlots[prevIdx];

    g.bindFramebuffer(g.FRAMEBUFFER, currTarget.fbo);
    g.viewport(0, 0, DS_SIZE, DS_SIZE);
    g.useProgram(dsProg);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, srcTex);
    g.uniform1i(dsLocSrc, 0);
    g.uniform2f(dsLocTexel, 1 / wPx, 1 / hPx);
    g.drawArrays(g.TRIANGLES, 0, 3);

    // 2b. Pass B: 4x4 block reduction + async PBO readback when prev is valid.
    // When deferReadback is true and gl.MAX blend is available, accumulate max residual across up to
    // 4 consecutive frames in redTarget (always kicking PBO immediately on transition/causeHint).
    let didMaxBlend = false;
    if (prevValid && (deferReadback || !pboPending[pboWriteSlot])) {
      const [sx, sy] = parseShiftUv(opts.shiftUv);
      const zoomRatio = Number.isFinite(opts.zoomRatio) && opts.zoomRatio > 0.05 && opts.zoomRatio < 20
        ? opts.zoomRatio
        : 1.0;
      const warpZoom = Number.isFinite(opts.warpZoom) && opts.warpZoom > 0.05 && opts.warpZoom < 20
        ? opts.warpZoom
        : zoomRatio;
      const curSpeed = Number.isFinite(opts.speedPx) ? Math.max(0, opts.speedPx) : 0;
      const curFlowPx = Number.isFinite(opts.flowPx) ? Math.max(0, opts.flowPx) : curSpeed;
      const curZooming = Boolean(opts.zooming);
      if (curZooming) lastZoomAt = nowT;
      const curMoving = Boolean(opts.moving);
      const curSliding = Boolean(opts.sliding);
      const curShuttering = Boolean(opts.shuttering);
      const maxBatchFrames = Number.isFinite(opts.maxBatchFrames)
        ? Math.max(1, Math.min(32, Math.round(opts.maxBatchFrames)))
        : 4;

      if (deferReadback && batchCount > 0 && (
        curMoving !== batchMoving
        || curSliding !== batchSliding
        || curShuttering !== batchShuttering
        || curZooming !== batchZooming
        || Math.abs(curSpeed - batchSpeedPx) > 12
        || Boolean(activeHint)
        || batchEpoch !== suppressEpoch
      )) {
        if (batchEpoch === suppressEpoch && !pboPending[pboWriteSlot]) {
          submitRedToPbo(g, {
            epoch: batchEpoch,
            speedPx: batchSpeedPx,
            flowPx: batchFlowPx,
            zooming: batchZooming,
            moving: batchMoving,
            sliding: batchSliding,
            shuttering: batchShuttering,
            causeHint: batchHint || 'visual-jump',
            ppt: batchPpt,
            discMask: batchDiscMask,
            aspect: batchAspect,
            isHyperbolicDisc: batchIsHyperbolicDisc,
          }, currIdx);
        }
        batchCount = 0;
        batchSliding = false;
        batchShuttering = false;
        batchZooming = false;
        batchFlowPx = 0;
        batchHint = '';
        batchDiscMask = null;
        batchAspect = 1;
        batchIsHyperbolicDisc = false;
      }

      const accumIntoBatch = deferReadback && hasMaxBlend && batchCount > 0;
      const curDiscMask = Array.isArray(opts.discMask) ? opts.discMask : null;
      const curAspect = Number.isFinite(opts.aspect) && opts.aspect > 0 ? opts.aspect : wPx / Math.max(1, hPx);
      const curIsHypDisc = Boolean(opts.isHyperbolicDisc);
      if (deferReadback) {
        if (accumIntoBatch) {
          didMaxBlend = true;
          g.enable(g.BLEND);
          g.blendEquation(g.MAX);
          g.blendFunc(g.ONE, g.ONE);
          batchCount += 1;
          batchSpeedPx = Math.max(batchSpeedPx, curSpeed);
          batchFlowPx = Math.max(batchFlowPx, curFlowPx);
          batchZooming = batchZooming || curZooming;
          batchMoving = batchMoving || curMoving;
          batchSliding = batchSliding || curSliding;
          batchShuttering = batchShuttering || curShuttering;
          if (activeHint && (!batchHint || QUALITY_HINT_RE.test(activeHint))) batchHint = activeHint;
          batchPpt = ppt;
          batchDiscMask = curDiscMask;
          batchAspect = curAspect;
          batchIsHyperbolicDisc = curIsHypDisc;
        } else {
          batchCount = 1;
          batchEpoch = suppressEpoch;
          batchSpeedPx = curSpeed;
          batchFlowPx = curFlowPx;
          batchZooming = curZooming;
          batchMoving = curMoving;
          batchSliding = curSliding;
          batchShuttering = curShuttering;
          batchHint = activeHint;
          batchPpt = ppt;
          batchDiscMask = curDiscMask;
          batchAspect = curAspect;
          batchIsHyperbolicDisc = curIsHypDisc;
        }
      }

      g.bindFramebuffer(g.FRAMEBUFFER, redTarget.fbo);
      g.viewport(0, 0, BLK_SIZE, BLK_SIZE);
      g.useProgram(redProg);
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, currTarget.tex);
      g.uniform1i(redLocCurr, 0);
      g.activeTexture(g.TEXTURE1);
      g.bindTexture(g.TEXTURE_2D, prevTarget.tex);
      g.uniform1i(redLocPrev, 1);
      g.uniform2f(redLocShift, sx, sy);
      g.uniform1f(redLocZoom, warpZoom);
      if (redLocRot !== null) g.uniform1f(redLocRot, Number.isFinite(opts.rotRad) ? opts.rotRad : 0);
      if (redLocAspect !== null) g.uniform1f(redLocAspect, Number.isFinite(opts.aspect) && opts.aspect > 0 ? opts.aspect : wPx / Math.max(1, hPx));
      if (redLocDiscMask !== null && typeof g.uniform3f === 'function') {
        const dm = Array.isArray(opts.discMask) ? opts.discMask : null;
        g.uniform3f(
          redLocDiscMask,
          dm && Number.isFinite(dm[0]) ? dm[0] : 0,
          dm && Number.isFinite(dm[1]) ? dm[1] : 0,
          dm && Number.isFinite(dm[2]) ? dm[2] : 0
        );
      }
      g.drawArrays(g.TRIANGLES, 0, 3);

      if (didMaxBlend) {
        g.disable(g.BLEND);
        if (g.FUNC_ADD) g.blendEquation(g.FUNC_ADD);
        if (g.ZERO !== undefined) g.blendFunc(g.ONE, g.ZERO);
      }

      if (!deferReadback) {
        submitRedToPbo(g, {
          epoch: suppressEpoch,
          speedPx: curSpeed,
          flowPx: curFlowPx,
          zooming: curZooming,
          moving: curMoving,
          sliding: curSliding,
          shuttering: curShuttering,
          causeHint: activeHint || 'visual-jump',
          ppt,
          discMask: curDiscMask,
          aspect: curAspect,
          isHyperbolicDisc: curIsHypDisc,
        }, currIdx);
      } else {
        const deferKick = Boolean(opts.deferKick);
        const shouldKick = !hasMaxBlend
          || (!deferKick && (batchCount >= maxBatchFrames || Boolean(activeHint)))
          || Boolean(opts.flushReadback);
        if (shouldKick && !pboPending[pboWriteSlot]) {
          if (submitRedToPbo(g, {
            epoch: batchEpoch,
            speedPx: batchSpeedPx,
            flowPx: batchFlowPx,
            zooming: batchZooming,
            moving: batchMoving,
            sliding: batchSliding,
            shuttering: batchShuttering,
            causeHint: batchHint || 'visual-jump',
            ppt: batchPpt,
            discMask: batchDiscMask,
            aspect: batchAspect,
            isHyperbolicDisc: batchIsHyperbolicDisc,
          }, currIdx)) {
            batchCount = 0;
            batchSliding = false;
            batchShuttering = false;
            batchZooming = false;
            batchFlowPx = 0;
            batchHint = '';
            batchDiscMask = null;
            batchAspect = 1;
            batchIsHyperbolicDisc = false;
          }
        }
      }
    }

    prevValid = true;
    dsWriteSlot = prevIdx;

    // Leave clean GL defaults without synchronous gl.getParameter() queries
    g.viewport(0, 0, wPx, hPx);
    g.activeTexture(g.TEXTURE0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.bindVertexArray(null);
    g.useProgram(null);
  }

  /**
   * Poll any pending signaled PBOs outside the draw-ahead frame task (zero WaitForCmd in draw).
   * If `opts.flush` or `opts.flushStale` (after >= 32 ms idle) is set and an accumulated batch
   * sits in `redTarget`, kicks an async PBO readback for the next poll turn.
   */
  function pollReadback(nowT = nowFn(), opts = {}) {
    const t = Number.isFinite(nowT) ? nowT : nowFn();
    const popsBefore = pops;
    pollPendingPBOs(t, frameSerial % ringCap);
    if (
      gpuReady
      && glCtx
      && batchCount > 0
      && !pboPending[pboWriteSlot]
      && (opts.flush || (opts.flushStale && t - lastSampleAt >= 32))
    ) {
      const g = glCtx;
      if (!(typeof g.isContextLost === 'function' && g.isContextLost())) {
        if (submitRedToPbo(g, {
          epoch: batchEpoch,
          speedPx: batchSpeedPx,
          flowPx: batchFlowPx,
          zooming: batchZooming,
          moving: batchMoving,
          sliding: batchSliding,
          shuttering: batchShuttering,
          causeHint: batchHint || 'visual-jump',
          ppt: batchPpt,
          discMask: batchDiscMask,
          aspect: batchAspect,
          isHyperbolicDisc: batchIsHyperbolicDisc,
        }, 1 - dsWriteSlot)) {
          batchCount = 0;
          batchSliding = false;
          batchShuttering = false;
          batchZooming = false;
          batchFlowPx = 0;
          batchHint = '';
          batchDiscMask = null;
          batchAspect = 1;
          batchIsHyperbolicDisc = false;
        }
        g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
        g.bindFramebuffer(g.FRAMEBUFFER, null);
      }
    }
    return {
      pending: Boolean(pboPending[0] || pboPending[1] || statsPending[0] || statsPending[1] || batchCount > 0),
      pboPending: Boolean(pboPending[0] || pboPending[1] || statsPending[0] || statsPending[1]),
      popsDelta: pops - popsBefore,
      pops,
    };
  }

  function hasPendingReadback() {
    return Boolean(pboPending[0] || pboPending[1] || statsPending[0] || statsPending[1] || batchCount > 0);
  }

  function hasPendingPbo() {
    return Boolean(pboPending[0] || pboPending[1] || statsPending[0] || statsPending[1]);
  }

  function sampleGhosting(opts = {}) {
    const step = Number.isFinite(opts.stepPx) && opts.stepPx > 0 ? opts.stepPx : 0;
    const defaultContrast = spatialValid
      ? clampVal(Math.max(meanEdge * 6.0, lumaStd * 3.5, 0.65), 0.65, 1.0)
      : 0.85;
    const g = computePerceptualGhosting({
      ...opts,
      edgeContrast: opts.edgeContrast !== undefined ? opts.edgeContrast : defaultContrast,
    });
    const sustained = step >= 1.5 && prevGhostStep >= 1.5;
    prevGhostStep = step;

    const effScore = sustained ? g.score : Math.min(g.score, 0.25);
    const effGrade = effScore >= 0.70 ? 'severe' : effScore >= 0.40 ? 'moderate' : effScore >= 0.15 ? 'mild' : 'none';
    ghostScore = ghostScore + 0.25 * (effScore - ghostScore);
    if (sustained) {
      if (g.score > ghostMax) {
        ghostMax = g.score;
        ghostGrade = g.grade;
      }
      if (g.stepPx > ghostStepPx) ghostStepPx = g.stepPx;
      if (g.copies > ghostCopies) ghostCopies = g.copies;
      if (g.mprtBlurPx > mprtBlurPx) mprtBlurPx = g.mprtBlurPx;
      if (g.velPxPerSec > scrollVelPx) scrollVelPx = g.velPxPerSec;
      if (g.score >= 0.40) ghostFrames += 1;
    } else if (g.score > ghostMax && ghostMax === 0) {
      ghostScore = Math.min(ghostScore, 0.25);
    }
    if (step >= 3.0) {
      movingFrames += 1;
      if (opts.blurActive) shutterCoveredFrames += 1;
    }
    const ghostT = Number.isFinite(opts.t) ? opts.t : nowFn();
    const gSlot = ghostRingPos;
    ghostRingPos = (ghostRingPos + 1) % GHOST_RING;
    ghostSerial += 1;
    gSerialBuf[gSlot] = ghostSerial;
    gScoreBuf[gSlot] = sustained && ghostT >= suppressUntil ? g.score : 0;
    gStepBuf[gSlot] = sustained && ghostT >= suppressUntil ? g.stepPx : 0;
    gCopiesBuf[gSlot] = sustained && ghostT >= suppressUntil ? g.copies : 1;
    gMprtBuf[gSlot] = sustained && ghostT >= suppressUntil ? g.mprtBlurPx : 0;
    gVelBuf[gSlot] = sustained && ghostT >= suppressUntil ? g.velPxPerSec : 0;
    gShutBuf[gSlot] = (step >= 3.0 ? 1 : 0) | (step >= 3.0 && opts.blurActive ? 2 : 0);

    if (sustained && ghostT >= suppressUntil && !severeGhostReported && ghostMax >= 0.70 && ghostFrames >= 4) {
      severeGhostReported = true;
      recordAnomaly('severe-ghosting', {
        t: ghostT,
        ghostMax: +ghostMax.toFixed(3),
        stepPx: +ghostStepPx.toFixed(2),
        copies: +ghostCopies.toFixed(2),
        velPxPerSec: Math.round(scrollVelPx),
        drawHz: Math.round(g.drawHz),
      });
    }
    return sustained ? g : { ...g, score: effScore, grade: effGrade };
  }

  function ghostWindowMax(sinceSerial = -1) {
    let maxSc = 0;
    let maxSt = 0;
    let maxCp = 1;
    let maxMp = 0;
    let maxVl = 0;
    let mvCnt = 0;
    let shCnt = 0;
    let samples = 0;
    for (let i = 0; i < GHOST_RING; i++) {
      const s = gSerialBuf[i];
      if (s <= sinceSerial) continue;
      samples += 1;
      if (gScoreBuf[i] > maxSc) maxSc = gScoreBuf[i];
      if (gStepBuf[i] > maxSt) maxSt = gStepBuf[i];
      if (gCopiesBuf[i] > maxCp) maxCp = gCopiesBuf[i];
      if (gMprtBuf[i] > maxMp) maxMp = gMprtBuf[i];
      if (gVelBuf[i] > maxVl) maxVl = gVelBuf[i];
      const f = gShutBuf[i];
      if (f & 1) mvCnt += 1;
      if (f & 2) shCnt += 1;
    }
    const gradeOut = maxSc >= 0.70 ? 'severe' : maxSc >= 0.40 ? 'moderate' : maxSc >= 0.15 ? 'mild' : 'none';
    return {
      serial: ghostSerial,
      samples,
      maxScore: maxSc,
      grade: gradeOut,
      stepPx: maxSt,
      copies: maxCp,
      mprtBlurPx: maxMp,
      scrollVelPx: maxVl,
      shutterCoveredPct: mvCnt > 0 ? Math.round((shCnt * 100) / mvCnt) : 100,
    };
  }

  function sampleCanvasPixels(rgbaBytes, w, h, opts = {}) {
    const parsed = analyzePixelGrid(rgbaBytes, w, h);
    if (!parsed) return null;
    const nowT = Number.isFinite(opts.t) ? opts.t : nowFn();
    if (opts.source) source = String(opts.source || '');
    applySpatialSnapshot(
      parsed,
      nowT,
      opts.isHyperbolicDisc ? { isHyperbolicDisc: true } : null,
      {
        skipZoomPop: true,
        skipBlank: Boolean(opts.skipBlank),
        source: opts.source || source,
      },
    );
    return parsed;
  }

  function noteTransition(kind, detail = {}) {
    const t = Number.isFinite(detail.t) ? detail.t : nowFn();
    const kStr = String(kind || '');
    if (detail && detail.abrupt === true) {
      if (t >= suppressUntil) {
        recordPop({
          t,
          kind: kStr || 'transition',
          abrupt: true,
          score: Number.isFinite(detail.score) ? detail.score : 0.5,
          ...detail,
        });
      } else {
        pushNearMiss({
          seq: ++nearSeq,
          t,
          kind: kStr || 'transition',
          score: Number.isFinite(detail.score) ? detail.score : 0.5,
          thresh: 0,
          dL: 0,
          dHF: 0,
          dFine: 0,
          speedPx: 0,
          ppt,
          suppressed: true,
          reason: 'suppress-window',
        });
      }
      return;
    }
    if (pendingHint && QUALITY_HINT_RE.test(pendingHint) && !QUALITY_HINT_RE.test(kStr) && pendingHintFrames > 0) {
      return;
    }
    pendingHint = kStr;
    pendingHintFrames = HINT_TTL_FRAMES;
  }

  function suppress(ms = 350) {
    const t = nowFn();
    const dur = Math.max(0, Number.isFinite(ms) ? ms : 350);
    suppressUntil = Math.max(suppressUntil, t + dur);
    suppressEpoch += 1;
    prevValid = false;
    batchCount = 0;
    batchEpoch = suppressEpoch;
    batchSliding = false;
    batchShuttering = false;
    batchZooming = false;
    batchFlowPx = 0;
    batchHint = '';
    pendingHint = '';
    pendingHintFrames = 0;
    fineHist[0] = 0; fineHist[1] = 0; fineHist[2] = 0;
    fineHistCount = 0;
    prevValidLumaStd = 0;
    blankStreak = 0;
    whiteSwathStreak = 0;
    centerBlurStreak = 0;
    seamStreak = 0;
    prevGhostStep = 0;
  }

  function injectPop(detail = {}) {
    const t = Number.isFinite(detail.t) ? detail.t : nowFn();
    return recordPop({
      t,
      kind: detail.kind || 'synthetic',
      score: Number.isFinite(detail.score) ? detail.score : 0.5,
      dL: Number.isFinite(detail.dL) ? detail.dL : 0.25,
      dHF: Number.isFinite(detail.dHF) ? detail.dHF : 0.25,
      dFine: Number.isFinite(detail.dFine) ? detail.dFine : 0,
      speedPx: Number.isFinite(detail.speedPx) ? detail.speedPx : 0,
      ppt: detail.ppt !== undefined ? detail.ppt : ppt,
      ...detail,
    });
  }

  function reset() {
    pops = 0;
    recentPops = 0;
    lastPopAt = -Infinity;
    events.length = 0;
    nearMisses.length = 0;
    anomalies.length = 0;
    lastAnomalyAt.clear();
    anomalyCount = 0;
    blankFrames = 0;
    blankStreak = 0;
    whiteSwathStreak = 0;
    centerBlurStreak = 0;
    seamStreak = 0;
    prevGhostStep = 0;
    ghostScore = 0;
    ghostMax = 0;
    ghostGrade = 'none';
    ghostStepPx = 0;
    ghostCopies = 1;
    mprtBlurPx = 0;
    scrollVelPx = 0;
    ghostFrames = 0;
    movingFrames = 0;
    shutterCoveredFrames = 0;
    severeGhostReported = false;
    prevGhostStep = 0;
    lastScore = 0;
    maxScore = 0;
    maxDL = 0;
    maxDHF = 0;
    maxDFine = 0;
    frameRing.fill(0);
    pendingHint = '';
    pendingHintFrames = 0;
  }

  function resetMetrics() {
    ppt = null;
    pptEma = null;
    worstPpt = null;
    simPpt = null;
    grade = 'sharp';
    hadValidPpt = false;
    spatialValid = false;
    prevValidLumaStd = 0;
    fineHist[0] = 0; fineHist[1] = 0; fineHist[2] = 0;
    fineHistCount = 0;
  }

  function get() {
    return {
      pops,
      recentPops,
      grade,
      ppt,
      pptEma,
      worstPpt,
      simPpt,
      simRes,
      dyeRes,
      drsScale,
      canvasW,
      canvasH,
      displayFilter,
      bloomLevels,
      childActive,
      childSpan,
      childBlend,
      filamentSharpness,
      source,
      readbacks,
      lastScore,
      maxScore,
      maxDL,
      maxDHF,
      maxDFine,
      events: events.slice(),
      nearMisses: nearMisses.slice(),
      anomalies: anomalies.slice(),
      anomalyCount,
      blankFrames,
      ghost: {
        score: ghostScore,
        maxScore: ghostMax,
        grade: ghostGrade,
        stepPx: ghostStepPx,
        copies: ghostCopies,
        mprtBlurPx,
        scrollVelPx,
        ghostFrames,
        movingFrames,
        shutterCoveredPct: movingFrames > 0 ? Math.round((shutterCoveredFrames * 100) / movingFrames) : 100,
      },
      spatial: {
        valid: spatialValid,
        lumaMean,
        lumaStd,
        blackFrac,
        whiteFrac,
        flatFrac,
        meanEdge,
        meanFine,
        imgSharpness,
        centerSharpness,
        edgeSharpness,
        centerBlurRatio,
        seamScore,
      },
      lastPopAt,
      gpuReady,
    };
  }

  function detachGL() {
    failedGl = null;
    disposeGL();
  }

  return {
    sampleMetrics,
    attachGL,
    sampleFrame,
    sampleGhosting,
    ghostWindowMax,
    sampleCanvasPixels,
    pollReadback,
    hasPendingReadback,
    hasPendingPbo,
    noteTransition,
    recordAnomaly,
    suppress,
    injectPop,
    reset,
    resetMetrics,
    dispose: detachGL,
    get,
  };
}

/**
 * Compact visual status for the fidelity mark beside the sync mark.
 */
export function fidelityMark(st, now = performance.now()) {
  const pops = st && Number.isFinite(st.pops) ? st.pops : 0;
  const lastPopAt = st && typeof st.lastPopAt === 'number' && !Number.isNaN(st.lastPopAt)
    ? st.lastPopAt
    : -Infinity;
  const grade = (st && st.grade) || 'sharp';
  return {
    popsText: pops === 1 ? '1 pop' : `${pops} pops`,
    popTone: pops > 0 ? (now - lastPopAt < RECENT_MARK_MS ? 'bad' : 'warn') : 'muted',
    grade,
    gradeTone: grade === 'blurry' ? 'bad' : grade === 'soft' ? 'warn' : 'muted',
  };
}

/**
 * Concise tooltip text summarizing pops, recent causes, sharpness grade, ppt, and active sim/child resolution.
 */
export function fidelityTitle(st) {
  if (!st) return 'Fidelity: no samples yet.';
  const pops = Number.isFinite(st.pops) ? st.pops : 0;
  const popStr = pops === 1 ? '1 pop' : `${pops} pops`;
  const evs = Array.isArray(st.events) ? st.events : [];
  const causes = [];
  for (let i = evs.length - 1; i >= 0 && causes.length < 3; i--) {
    const k = evs[i] && evs[i].kind;
    if (k && !causes.includes(k)) causes.push(k);
  }
  const popPart = pops > 0 && causes.length
    ? `${popStr} (recent: ${causes.join(', ')})`
    : popStr;

  const grade = st.grade || 'sharp';
  let sharpPart = `sharpness: ${grade}`;
  if (Number.isFinite(st.ppt) && st.ppt > 0) {
    sharpPart += ` (${st.ppt.toFixed(2)} px/texel`;
    if (Number.isFinite(st.worstPpt) && st.worstPpt > st.ppt + 0.05) {
      sharpPart += `, worst ${st.worstPpt.toFixed(2)}`;
    }
    sharpPart += ')';
  } else if (st.source) {
    sharpPart += ` (${st.source})`;
  }

  const parts = [`Fidelity: ${popPart}`, sharpPart];
  if (st.simRes > 0 || st.dyeRes > 0) {
    let resPart = `sim ${st.simRes || '?'} / dye ${st.dyeRes || '?'}`;
    if (st.childActive) {
      resPart += Number.isFinite(st.childSpan) && st.childSpan > 0
        ? ` + child (span ${st.childSpan.toFixed(2)})`
        : ' + child';
    }
    parts.push(resPart);
  } else if (st.childActive) {
    parts.push(
      Number.isFinite(st.childSpan) && st.childSpan > 0
        ? `child active (span ${st.childSpan.toFixed(2)})`
        : 'child active'
    );
  }
  if (Number.isFinite(st.filamentSharpness)) {
    parts.push(`filament ${st.filamentSharpness.toFixed(2)}`);
  }
  if (st.ghost && st.ghost.maxScore >= 0.40) {
    parts.push(`ghost ${st.ghost.grade} (${st.ghost.stepPx.toFixed(1)}px)`);
  }
  if (Array.isArray(st.anomalies) && st.anomalies.length > 0) {
    const ak = [];
    for (let i = st.anomalies.length - 1; i >= 0 && ak.length < 2; i--) {
      const k = st.anomalies[i] && st.anomalies[i].kind;
      if (k && !ak.includes(k)) ak.push(k);
    }
    if (ak.length) parts.push(`anomalies: ${ak.join(', ')}`);
  }
  return parts.join('; ') + '.';
}

function psuToSO21Mat(g) {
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
