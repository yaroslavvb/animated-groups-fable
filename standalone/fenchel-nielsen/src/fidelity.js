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

  float cb = clamp(0.5 + 0.5 * (c.b - lMC), 0.0, 1.0);
  float cr = clamp(0.5 + 0.5 * (c.r - lMC), 0.0, 1.0);
  o = vec4(clamp(lMC, 0.0, 1.0), edge, cb, cr);
}`;

const REDUCE_FS = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uCurr;
uniform sampler2D uPrev;
uniform vec2 uShiftUv;
uniform float uZoomRatio;
out vec4 o;

void main() {
  ivec2 blk = ivec2(floor(gl_FragCoord.xy));
  ivec2 base = blk * 16;
  float invZoom = 1.0 / max(0.05, uZoomRatio);
  float sumL2 = 0.0;
  float sumHF2 = 0.0;
  float sumC2 = 0.0;
  float count = 0.0;
  for (int iy = 0; iy < 16; iy++) {
    for (int ix = 0; ix < 16; ix++) {
      vec2 uv = (vec2(base) + vec2(float(ix), float(iy)) + 0.5) / 64.0;
      vec2 prevUv = 0.5 + (uv - uShiftUv - 0.5) * invZoom;
      if (prevUv.x < 0.015 || prevUv.x > 0.985 || prevUv.y < 0.015 || prevUv.y > 0.985) continue;
      vec4 c = texelFetch(uCurr, base + ivec2(ix, iy), 0);
      vec4 p = textureLod(uPrev, prevUv, 0.0);
      float dl = c.r - p.r;
      float dhf = c.g - p.g;
      float dcb = c.b - p.b;
      float dcr = c.a - p.a;
      sumL2 += dl * dl;
      sumHF2 += dhf * dhf;
      sumC2 += 0.5 * (dcb * dcb + dcr * dcr);
      count += 1.0;
    }
  }
  if (count <= 0.0) {
    o = vec4(0.0);
    return;
  }
  float rmsL = sqrt(sumL2 / count);
  float rmsHF = sqrt(sumHF2 / count);
  float rmsC = sqrt(sumC2 / count);
  o = vec4(clamp(rmsL, 0.0, 1.0), clamp(rmsHF, 0.0, 1.0), clamp(rmsC, 0.0, 1.0), count / 256.0);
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
export function createFidelityTracker({ log = 24, ring = 120, nowFn = () => performance.now() } = {}) {
  const maxLog = Math.max(0, Math.floor(Number(log) || 0));
  const ringCap = Math.max(1, Math.floor(Number(ring) || 120));
  const frameRing = new Uint16Array(ringCap);

  let frameSerial = 0;
  let pops = 0;
  let recentPops = 0;
  let lastPopAt = -Infinity;
  const events = [];

  let grade = 'sharp';
  let ppt = null;
  let pptEma = null;
  let worstPpt = null;
  let hadValidPpt = false;
  let simRes = 0;
  let dyeRes = 0;
  let childActive = false;
  let childSpan = 0;
  let filamentSharpness = null;
  let source = '';

  let suppressUntil = -Infinity;
  let suppressEpoch = 0;
  let pendingHint = '';
  let pendingHintFrames = 0;

  // GL state
  let glCtx = null;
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
  const readBuf = new Uint8Array(PBO_BYTES);

  function pushEvent(ev) {
    if (maxLog <= 0) return;
    events.push(ev);
    if (events.length > maxLog) events.shift();
  }

  function recordPop(ev, slot = frameSerial % ringCap) {
    pops += 1;
    lastPopAt = Math.max(lastPopAt, ev.t);
    frameRing[slot] += 1;
    recentPops += 1;
    pushEvent(ev);
    return ev;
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
    dsWriteSlot = 0;
    pboWriteSlot = 0;
    dsLocSrc = null;
    dsLocTexel = null;
    redLocCurr = null;
    redLocPrev = null;
    redLocShift = null;
    redLocZoom = null;
  }

  function attachGL(gl, emptyVao) {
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

    dsProg = linkProgram(gl, QUAD_VS, DOWNSAMPLE_FS);
    redProg = linkProgram(gl, QUAD_VS, REDUCE_FS);
    if (!dsProg || !redProg || !vao) {
      disposeGL();
      return false;
    }

    dsLocSrc = gl.getUniformLocation(dsProg, 'uSrc');
    dsLocTexel = gl.getUniformLocation(dsProg, 'uTexel');
    redLocCurr = gl.getUniformLocation(redProg, 'uCurr');
    redLocPrev = gl.getUniformLocation(redProg, 'uPrev');
    redLocShift = gl.getUniformLocation(redProg, 'uShiftUv');
    redLocZoom = gl.getUniformLocation(redProg, 'uZoomRatio');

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

      let sumL2 = 0;
      let sumHF2 = 0;
      let sumW = 0;
      for (let i = 0; i < 16; i++) {
        const off = i * 4;
        const w = readBuf[off + 3] / 255;
        if (w <= 0) continue;
        const bl = readBuf[off] / 255;
        const bhf = readBuf[off + 1] / 255;
        sumL2 += w * bl * bl;
        sumHF2 += w * bhf * bhf;
        sumW += w;
      }
      const dL = sumW > 0 ? Math.sqrt(sumL2 / sumW) : 0;
      const dHF = sumW > 0 ? Math.sqrt(sumHF2 / sumW) : 0;
      const speed = Math.max(0, meta.speedPx || 0);
      const score = Math.max(dL * 2.2, dHF * 1.1) / (1 + 0.015 * speed);
      const thresh = meta.moving ? 0.18 : 0.14;

      if (nowT >= suppressUntil && (nowT - lastPopAt) >= REFRACTORY_MS && score > thresh) {
        recordPop({
          t: nowT,
          kind: meta.causeHint || 'visual-jump',
          score,
          dL,
          dHF,
          speedPx: speed,
          ppt: meta.ppt,
        }, ringSlot);
      }
    }
  }

  function sampleMetrics({
    ppt: rawPpt = null,
    worstPpt: rawWorstPpt = null,
    source: src = '',
    simRes: sRes = 0,
    dyeRes: dRes = 0,
    childActive: cActive = false,
    childSpan: cSpan = 0,
    filamentSharpness: filSharp = null,
  } = {}) {
    source = String(src || '');
    simRes = Number.isFinite(sRes) ? sRes : 0;
    dyeRes = Number.isFinite(dRes) ? dRes : 0;
    childActive = Boolean(cActive);
    childSpan = Number.isFinite(cSpan) ? cSpan : 0;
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
    frameSerial += 1;
    const ringSlot = frameSerial % ringCap;
    recentPops -= frameRing[ringSlot];
    frameRing[ringSlot] = 0;

    // 1. Poll any finished async PBOs first (never blocking)
    pollPendingPBOs(nowT, ringSlot);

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

    // Save critical GL state so caller's render loop is undisturbed
    const prevProg = safeGetParam(g, g.CURRENT_PROGRAM);
    const prevFbo = safeGetParam(g, g.FRAMEBUFFER_BINDING);
    const prevVao = safeGetParam(g, g.VERTEX_ARRAY_BINDING);
    const prevVp = safeGetParam(g, g.VIEWPORT);
    const prevActiveTex = safeGetParam(g, g.ACTIVE_TEXTURE);
    const wasScissor = safeIsEnabled(g, g.SCISSOR_TEST);
    const wasBlend = safeIsEnabled(g, g.BLEND);
    const wasDepth = safeIsEnabled(g, g.DEPTH_TEST);
    const wasCull = safeIsEnabled(g, g.CULL_FACE);

    if (wasScissor) g.disable(g.SCISSOR_TEST);
    if (wasBlend) g.disable(g.BLEND);
    if (wasDepth) g.disable(g.DEPTH_TEST);
    if (wasCull) g.disable(g.CULL_FACE);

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

    // 2b. Pass B: 4x4 block reduction + async PBO readback when prev is valid & a PBO slot is free
    if (prevValid && !pboPending[pboWriteSlot]) {
      const [sx, sy] = parseShiftUv(opts.shiftUv);
      const zoomRatio = Number.isFinite(opts.zoomRatio) && opts.zoomRatio > 0.05 && opts.zoomRatio < 20
        ? opts.zoomRatio
        : 1.0;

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
      g.drawArrays(g.TRIANGLES, 0, 3);

      const slot = pboWriteSlot;
      g.bindBuffer(g.PIXEL_PACK_BUFFER, pbos[slot]);
      g.readPixels(0, 0, BLK_SIZE, BLK_SIZE, g.RGBA, g.UNSIGNED_BYTE, 0);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
      syncs[slot] = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (typeof g.flush === 'function') g.flush();
      pboPending[slot] = true;
      pboSeq[slot] = nextPboSeq++;
      pboMeta[slot] = {
        epoch: suppressEpoch,
        speedPx: Number.isFinite(opts.speedPx) ? Math.max(0, opts.speedPx) : 0,
        moving: Boolean(opts.moving),
        causeHint: activeHint || 'visual-jump',
        ppt,
      };
      pboWriteSlot = 1 - slot;
    }

    prevValid = true;
    dsWriteSlot = prevIdx;

    // Restore caller GL state
    if (wasScissor) g.enable(g.SCISSOR_TEST);
    if (wasBlend) g.enable(g.BLEND);
    if (wasDepth) g.enable(g.DEPTH_TEST);
    if (wasCull) g.enable(g.CULL_FACE);
    if (prevVp && prevVp.length === 4) g.viewport(prevVp[0], prevVp[1], prevVp[2], prevVp[3]);
    if (prevActiveTex !== undefined) g.activeTexture(prevActiveTex);
    g.bindFramebuffer(g.FRAMEBUFFER, prevFbo !== undefined ? prevFbo : null);
    g.bindVertexArray(prevVao !== undefined ? prevVao : null);
    g.useProgram(prevProg !== undefined ? prevProg : null);
  }

  function noteTransition(kind, detail = {}) {
    const t = Number.isFinite(detail.t) ? detail.t : nowFn();
    if (detail && detail.abrupt === true) {
      if (t >= suppressUntil) {
        recordPop({ t, kind: kind || 'transition', ...detail });
      }
      return;
    }
    pendingHint = String(kind || '');
    pendingHintFrames = HINT_TTL_FRAMES;
  }

  function suppress(ms = 350) {
    const t = nowFn();
    const dur = Math.max(0, Number.isFinite(ms) ? ms : 350);
    suppressUntil = Math.max(suppressUntil, t + dur);
    suppressEpoch += 1;
    prevValid = false;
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
      childActive,
      childSpan,
      filamentSharpness,
      source,
      events: events.slice(),
      lastPopAt,
      gpuReady,
    };
  }

  return {
    sampleMetrics,
    attachGL,
    sampleFrame,
    noteTransition,
    suppress,
    injectPop,
    reset,
    resetMetrics,
    dispose: disposeGL,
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
