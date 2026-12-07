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
const QUALITY_HINT_RE = /^(?:tier-change|child-drop|child-init|dye-res|render-res|drs-snap|quality-switch|bloom-levels|octave)$/;
const NEAR_MISS_CAP = 16;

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

export const FIDELITY_SHADERS = Object.freeze({
  QUAD_VS,
  DOWNSAMPLE_FS,
  REDUCE_FS,
});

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
export function createFidelityTracker({ log = 24, ring = 120, nowFn = () => performance.now(), onPop = null } = {}) {
  const maxLog = Math.max(0, Math.floor(Number(log) || 0));
  const ringCap = Math.max(1, Math.floor(Number(ring) || 120));
  const onPopCb = typeof onPop === 'function' ? onPop : null;
  const frameRing = new Uint16Array(ringCap);

  let frameSerial = 0;
  let pops = 0;
  let popSeq = 0;
  let nearSeq = 0;
  let recentPops = 0;
  let lastPopAt = -Infinity;
  const events = [];
  const nearMisses = [];

  let grade = 'sharp';
  let ppt = null;
  let pptEma = null;
  let worstPpt = null;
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
  const dsSlots = [null, null]; // { tex, fbo }
  let redTarget = null; // { tex, fbo }
  const pbos = [null, null];
  const syncs = [null, null];
  const pboPending = [false, false];
  const pboMeta = [null, null];
  const pboSeq = [0, 0];
  let nextPboSeq = 1;
  let pboWriteSlot = 0;
  let dsWriteSlot = 0;
  let prevValid = false;
  let hasMaxBlend = false;
  let batchCount = 0;
  let batchEpoch = 0;
  let batchSpeedPx = 0;
  let batchMoving = false;
  let batchSliding = false;
  let batchShuttering = false;
  let batchHint = '';
  let batchPpt = null;
  let lastSampleAt = -Infinity;
  const readBuf = new Uint8Array(PBO_BYTES);

  function pushEvent(ev) {
    if (maxLog <= 0) return;
    events.push(ev);
    if (events.length > maxLog) events.shift();
  }

  function pushNearMiss(item) {
    nearMisses.push(item);
    if (nearMisses.length > NEAR_MISS_CAP) nearMisses.shift();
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
        if (dsSlots[i]) {
          try { g.deleteFramebuffer(dsSlots[i].fbo); } catch {}
          try { g.deleteTexture(dsSlots[i].tex); } catch {}
          dsSlots[i] = null;
        }
        pboPending[i] = false;
        pboMeta[i] = null;
        pboSeq[i] = 0;
      }
      if (redTarget) {
        try { g.deleteFramebuffer(redTarget.fbo); } catch {}
        try { g.deleteTexture(redTarget.tex); } catch {}
        redTarget = null;
      }
      if (dsProg) { try { g.deleteProgram(dsProg); } catch {} dsProg = null; }
      if (redProg) { try { g.deleteProgram(redProg); } catch {} redProg = null; }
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
    batchMoving = false;
    batchSliding = false;
    batchShuttering = false;
    batchHint = '';
    batchPpt = null;
    dsWriteSlot = 0;
    pboWriteSlot = 0;
    dsLocSrc = null;
    dsLocTexel = null;
    redLocCurr = null;
    redLocPrev = null;
    redLocShift = null;
    redLocZoom = null;
    redLocDiscMask = null;
    redLocRot = null;
    redLocAspect = null;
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
      if (!dsProg || !redProg || !vao) {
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

    dsSlots[0] = makeTexFbo(gl, DS_SIZE);
    dsSlots[1] = makeTexFbo(gl, DS_SIZE);
    redTarget = makeTexFbo(gl, BLK_SIZE);
    if (!dsSlots[0] || !dsSlots[1] || !redTarget) {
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

  function submitRedToPbo(g, meta) {
    const slot = pboWriteSlot;
    if (pboPending[slot]) return false;
    g.bindFramebuffer(g.FRAMEBUFFER, redTarget.fbo);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, pbos[slot]);
    g.readPixels(0, 0, BLK_SIZE, BLK_SIZE, g.RGBA, g.UNSIGNED_BYTE, 0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    syncs[slot] = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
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
      const isQualityHint = QUALITY_HINT_RE.test(meta.causeHint || '');
      const hfWeight = meta.shuttering ? 0.65 : 1.1;
      const fineWeight = isQualityHint
        ? (meta.shuttering ? 0.85 : 1.25)
        : (meta.shuttering ? 0.55 : 1.05);
      const slideMult = isQualityHint
        ? (meta.sliding ? 1.8 : 1.0)
        : (meta.sliding ? 2.75 : 1.0);
      const denom = isQualityHint
        ? (slideMult + 0.012 * Math.min(speed, 25) + (meta.shuttering ? 0.12 : 0))
        : (slideMult + 0.028 * speed + (meta.shuttering ? 0.24 : 0));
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
  }

  function sampleMetrics({
    ppt: rawPpt = null,
    worstPpt: rawWorstPpt = null,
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
      const curSpeed = Number.isFinite(opts.speedPx) ? Math.max(0, opts.speedPx) : 0;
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
        || Math.abs(curSpeed - batchSpeedPx) > 12
        || Boolean(activeHint)
        || batchEpoch !== suppressEpoch
      )) {
        if (batchEpoch === suppressEpoch && !pboPending[pboWriteSlot]) {
          submitRedToPbo(g, {
            epoch: batchEpoch,
            speedPx: batchSpeedPx,
            moving: batchMoving,
            sliding: batchSliding,
            shuttering: batchShuttering,
            causeHint: batchHint || 'visual-jump',
            ppt: batchPpt,
          });
        }
        batchCount = 0;
        batchSliding = false;
        batchShuttering = false;
        batchHint = '';
      }

      const accumIntoBatch = deferReadback && hasMaxBlend && batchCount > 0;
      if (deferReadback) {
        if (accumIntoBatch) {
          didMaxBlend = true;
          g.enable(g.BLEND);
          g.blendEquation(g.MAX);
          g.blendFunc(g.ONE, g.ONE);
          batchCount += 1;
          batchSpeedPx = Math.max(batchSpeedPx, curSpeed);
          batchMoving = batchMoving || curMoving;
          batchSliding = batchSliding || curSliding;
          batchShuttering = batchShuttering || curShuttering;
          if (activeHint && (!batchHint || QUALITY_HINT_RE.test(activeHint))) batchHint = activeHint;
          batchPpt = ppt;
        } else {
          batchCount = 1;
          batchEpoch = suppressEpoch;
          batchSpeedPx = curSpeed;
          batchMoving = curMoving;
          batchSliding = curSliding;
          batchShuttering = curShuttering;
          batchHint = activeHint;
          batchPpt = ppt;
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
      g.uniform1f(redLocZoom, zoomRatio);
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
          moving: curMoving,
          sliding: curSliding,
          shuttering: curShuttering,
          causeHint: activeHint || 'visual-jump',
          ppt,
        });
      } else {
        const deferKick = Boolean(opts.deferKick);
        const shouldKick = !hasMaxBlend
          || (!deferKick && (batchCount >= maxBatchFrames || Boolean(activeHint)))
          || Boolean(opts.flushReadback);
        if (shouldKick && !pboPending[pboWriteSlot]) {
          if (submitRedToPbo(g, {
            epoch: batchEpoch,
            speedPx: batchSpeedPx,
            moving: batchMoving,
            sliding: batchSliding,
            shuttering: batchShuttering,
            causeHint: batchHint || 'visual-jump',
            ppt: batchPpt,
          })) {
            batchCount = 0;
            batchSliding = false;
            batchShuttering = false;
            batchHint = '';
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
          moving: batchMoving,
          sliding: batchSliding,
          shuttering: batchShuttering,
          causeHint: batchHint || 'visual-jump',
          ppt: batchPpt,
        })) {
          batchCount = 0;
          batchSliding = false;
          batchShuttering = false;
          batchHint = '';
        }
        g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
        g.bindFramebuffer(g.FRAMEBUFFER, null);
      }
    }
    return {
      pending: Boolean(pboPending[0] || pboPending[1] || batchCount > 0),
      pboPending: Boolean(pboPending[0] || pboPending[1]),
      popsDelta: pops - popsBefore,
      pops,
    };
  }

  function hasPendingReadback() {
    return Boolean(pboPending[0] || pboPending[1] || batchCount > 0);
  }

  function hasPendingPbo() {
    return Boolean(pboPending[0] || pboPending[1]);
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
    batchHint = '';
    pendingHint = '';
    pendingHintFrames = 0;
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
    grade = 'sharp';
    hadValidPpt = false;
  }

  function get() {
    return {
      pops,
      recentPops,
      grade,
      ppt,
      pptEma,
      worstPpt,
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
    pollReadback,
    hasPendingReadback,
    hasPendingPbo,
    noteTransition,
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
      rotRad = Xv.k * safeDt;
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
    speedPx: Number.isFinite(speedPx) ? speedPx : 0,
    flowPx: Number.isFinite(flowPx) ? flowPx : 0,
  };
}
