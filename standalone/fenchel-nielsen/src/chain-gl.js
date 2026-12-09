// chain-gl.js — WebGL2 instanced ribbon renderer + 2-pass flow blur for hyperbolic Voronoi chainmail
// and 2D-uploaded prints on <canvas class="chain-gl">, supporting Poincaré disc, upper half-plane, and Klein disc.
//
// Inserts a WebGL2 canvas immediately before the 2D overlay canvas (#c2) inside .stage-disc and draws the chart
// ground plus every chainmail collar/rim tier in a handful of instanced triangle-strip draw calls, matching
// disc.js tier order, width scaling, dark borders, selection halos, and boundary clipping with analytic SDF antialiasing.
// When `motion` is provided (2-frame 60 Hz shutter), renders sharp into an FBO (or uploads a 2D print canvas) and
// applies the 2-pass exact Lie-group flow blur (`FLOW_HYP_FS` / `FLOW_CHART_FS` or periodic `FLOW_PLANE_FS`) to screen.

import { createFlowBlurPass, psuMaxTravel, eMaxTravelPx, genDelta } from '../../two-features-two-handles/src/motion-60hz.js';
import { subdivideH2, subdivideE2 } from './smooth.js';
import { chartGeom } from './chart.js';
import { defineFlag, flag } from './flags.js';
import { defineKnob, knob } from './knobs.js';
import { createSphereCubemapPass } from './sphere-gl.js';
import { createGpuFenceTracker } from './gpu-monitor.js';
import {
  GROUND_VS,
  GROUND_FS,
  RIBBON_VS,
  RIBBON_FS,
  DOT_VS,
  DOT_FS,
  CONE_VS,
  CONE_FS,
  FUNNEL_VS,
  FUNNEL_FS,
  FUNNEL_CUFF_FS,
  LINE_VS,
  LINE_FS,
  FLAT_VS,
  FLAT_FS,
  WEAVE_VS,
  WEAVE_FS,
  COMMA_VS,
  COMMA_FS,
  KAGOME_POLY_VS,
  KAGOME_POLY_FS,
  FLOW_CHART_VS,
  FLOW_MAX_TAPS,
  FLOW_CHART_FS,
  FLOW_DISC_FAST_FS,
  FLOW_PLANE_FAST_FS,
  FLOW_CHART_SHADER,
} from './chain-gl-shaders.js';
import {
  resolveBlurPlan,
  rgbaOverGroundToLin,
  psuMul4,
  genExp4,
  uhpMob4,
  uhpMaxTravelPx,
  decimateClosedPoly,
  ID3,
  buildCommaMeshData,
  isCollapsedPoly,
  buildStripData,
  clampPatZoom,
  DRS_TIERS,
  BLUR_MAX_SIDE,
  PX_PER_CSS_MIN,
  blurCapOf,
  tier0BlurCapOf,
  blurOnsetRamp,
  euclidBakeZoomOf,
  tierScaleOf,
} from './chain-gl-geom.js';
import {
  CONE_FLOATS,
  LINE_FLOATS,
  WEAVE_FLOATS,
  WEAVE_SEGS,
  WEAVE_VERTS,
  LINE_STRIP_SEGS,
  LINE_STRIP_VERTS,
  renderSceneContent,
} from './chain-gl-layers.js';

export {
  FLOW_CHART_SHADER,
  resolveBlurPlan,
  rgbaOverGroundToLin,
  DRS_TIERS,
  BLUR_MAX_SIDE,
  PX_PER_CSS_MIN,
  blurCapOf,
  tier0BlurCapOf,
  euclidBakeZoomOf,
  tierScaleOf,
};

defineFlag('blur.fast', true, { desc: 'CPU-precomputed tap transforms (PSL(2,R) UHP, PSU(1,1) Disc/Klein, SE(2) Plane) in flow blur' });
defineFlag('blur.sharpSrgb', false, { desc: 'Render sharp blur FBOs directly into hardware SRGB8_ALPHA8 for single-tap linear decode' });
defineFlag('blur.adaptiveTaps', true, { desc: 'Scale flow-blur pass tap counts to actual screen travel while keeping >= 1.5 samples/px' });
defineFlag('blur.tent', true, { desc: 'Coprime 2-pass sinc^2 tent shutter ([-0.5T,+0.5T] * [0,T]) to eliminate bright-line multi-imprint ghosting' });
defineFlag('sphere.gl', true, { desc: 'Hardware WebGL2 spherical cubemap renderer with exact SO(3) coprime 2-pass tent motion blur' });
defineFlag('chain.cull', true, { desc: 'Exact scale-visibility and UHP viewport frustum culling for chainmail ribbons and cones' });
defineFlag('chain.stripLod', true, { desc: 'Decimated ribbon strip meshes (tiny/mid/lo/hi) for small hyperbolic collars' });
defineFlag('chain.arcStrip', true, { desc: 'Curved arc-hugging strips for hyperbolic geodesic lines instead of full AABB quads' });
defineFlag('weave.gl', true, { desc: 'Native WebGL2 analytic plain Weave renderer during motion' });
defineFlag('weave.glRest', true, { desc: 'Render plain Weave in WebGL2 at rest as well as in motion (unifies rest/scroll pipeline)' });
defineFlag('commas.gl', true, { desc: 'Native WebGL2 instanced smooth Commas renderer during motion' });
defineFlag('commas.glRest', true, { desc: 'Render Commas/Scrolls/Pinwheels in WebGL2 at rest as well as in motion' });
defineFlag('ripples.gl', true, { desc: 'Native WebGL2 instanced Ripples renderer during motion' });
defineFlag('ripples.glRest', true, { desc: 'Render Ripples in WebGL2 at rest as well as in motion' });
defineFlag('pebbles.gl', true, { desc: 'Native WebGL2 instanced Pebbles renderer during motion' });
defineFlag('pebbles.glRest', true, { desc: 'Render Pebbles in WebGL2 at rest as well as in motion' });
defineFlag('kagome.gl', true, { desc: 'Native WebGL2 Kagome weave renderer during motion' });
defineFlag('kagome.glRest', true, { desc: 'Render Kagome in WebGL2 at rest as well as in motion' });

defineKnob('chain.blurTaps', [12, 8, 6], 12);
defineKnob('chain.blurPasses', [2, 1], 2);

/**
 * Lightweight async WebGL2 GPU timer + compile/FBO counter tracker for non-fluid WebGL2 renderers
 * (`chain-gl`, `domain-gl`, `sphere-gl`). Uses a 2-slot non-blocking `EXT_disjoint_timer_query_webgl2`
 * ring sampling 1 query every `everyNthMoving` (default 4) moving frames with zero GPU stall.
 */
export function createChainGpuTimer(gl, { everyNthMoving = 4, ringSize = 2, historySize = 32, getDims = null, getMeta = null, now = undefined } = {}) {
  const qSize = Math.max(1, ringSize | 0);
  const hSize = Math.max(4, historySize | 0);
  const stride = Math.max(1, everyNthMoving | 0);
  const gpuQueries = new Array(qSize).fill(null);
  const gpuQueryInFlight = new Array(qSize).fill(false);
  const gpuMsRing = new Float64Array(hSize);
  const gpuSortScratch = new Float64Array(hSize);
  const gpuFence = createGpuFenceTracker(null, typeof now === 'function' ? { now } : undefined);
  let timerExt = null;
  let gpuQueryActive = false;
  let gpuQueryWriteIdx = 0;
  let gpuMsRingCount = 0;
  let gpuMsRingHead = 0;
  let lastGpuMs = 0;
  let lastGpuMsP95 = 0;
  let lastGpuMsMax = 0;
  let gpuSampleSeq = 0;
  let movingQueryTick = 0;
  let gpuFrameDepth = 0;
  let gpuBoundFbo = null;
  let frameFboPasses = 0;
  let frameDrawCalls = 0;
  let frameCompiles = 0;
  let frameFboAllocs = 0;
  let totalCompilesCount = 0;
  let totalFboAllocsCount = 0;

  const scratch = {
    source: 'chain-gl',
    gpuMs: 0,
    gpuMsP95: 0,
    gpuMsMax: 0,
    gpuSampleSeq: 0,
    gpuInFlight: 0,
    gpuQueueMs: 0,
    gpuQueueMsMax: 0,
    gpuFenceSeq: 0,
    fboPasses: 0,
    drawCalls: 0,
    renderW: 0,
    renderH: 0,
    simRes: 0,
    dyeRes: 0,
    childActive: false,
    childRes: 0,
    cuspCount: 0,
    bloomLevels: 0,
    shutTaps: 0,
    compiledThisFrame: 0,
    fboAllocThisFrame: 0,
    totalCompiles: 0,
    totalFboAllocs: 0,
  };

  function installHooks(targetGl) {
    if (!targetGl || targetGl.__fnChainMetricsHooked) return;
    targetGl.__fnChainMetricsHooked = true;
    gpuBoundFbo = null;
    if (typeof targetGl.bindFramebuffer === 'function') {
      const origBindFramebuffer = targetGl.bindFramebuffer;
      targetGl.bindFramebuffer = function (target, framebuffer) {
        if (target === targetGl.FRAMEBUFFER || target === targetGl.DRAW_FRAMEBUFFER) {
          gpuBoundFbo = framebuffer || null;
        }
        return origBindFramebuffer.call(this, target, framebuffer);
      };
    }
    for (const drawName of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      if (typeof targetGl[drawName] === 'function') {
        const origDraw = targetGl[drawName];
        targetGl[drawName] = function () {
          frameDrawCalls++;
          if (gpuBoundFbo !== null) frameFboPasses++;
          return origDraw.apply(this, arguments);
        };
      }
    }
    if (typeof targetGl.linkProgram === 'function') {
      const origLink = targetGl.linkProgram;
      targetGl.linkProgram = function () {
        frameCompiles++;
        totalCompilesCount++;
        return origLink.apply(this, arguments);
      };
    }
    if (typeof targetGl.createFramebuffer === 'function') {
      const origCreateFbo = targetGl.createFramebuffer;
      targetGl.createFramebuffer = function () {
        frameFboAllocs++;
        totalFboAllocsCount++;
        return origCreateFbo.apply(this, arguments);
      };
    }
  }

  function initTimer(targetGl) {
    gpuFence.reinit(targetGl);
    gpuQueryActive = false;
    gpuQueryWriteIdx = 0;
    gpuFrameDepth = 0;
    for (let i = 0; i < qSize; i++) {
      gpuQueries[i] = null;
      gpuQueryInFlight[i] = false;
    }
    timerExt = targetGl && typeof targetGl.getExtension === 'function'
      ? targetGl.getExtension('EXT_disjoint_timer_query_webgl2')
      : null;
    if (
      timerExt
      && typeof targetGl.createQuery === 'function'
      && typeof targetGl.beginQuery === 'function'
      && typeof targetGl.endQuery === 'function'
      && typeof targetGl.getQueryParameter === 'function'
      && typeof timerExt.TIME_ELAPSED_EXT === 'number'
    ) {
      try {
        for (let i = 0; i < qSize; i++) gpuQueries[i] = targetGl.createQuery();
      } catch {
        timerExt = null;
      }
    } else {
      timerExt = null;
    }
  }

  function poll() {
    if (!gl || !timerExt || !gl.QUERY_RESULT_AVAILABLE || !gl.QUERY_RESULT) return false;
    const disjoint = typeof timerExt.GPU_DISJOINT_EXT === 'number'
      ? !!gl.getParameter(timerExt.GPU_DISJOINT_EXT)
      : false;
    if (disjoint) {
      for (let i = 0; i < qSize; i++) gpuQueryInFlight[i] = false;
      return false;
    }
    let updated = false;
    for (let i = 0; i < qSize; i++) {
      if (!gpuQueryInFlight[i] || !gpuQueries[i]) continue;
      const avail = gl.getQueryParameter(gpuQueries[i], gl.QUERY_RESULT_AVAILABLE);
      if (!avail) continue;
      const ns = gl.getQueryParameter(gpuQueries[i], gl.QUERY_RESULT);
      gpuQueryInFlight[i] = false;
      if (Number.isFinite(ns) && ns >= 0) {
        const ms = ns * 1e-6;
        if (ms <= 5000) {
          lastGpuMs = ms;
          gpuSampleSeq += 1;
          gpuMsRing[gpuMsRingHead] = ms;
          gpuMsRingHead = (gpuMsRingHead + 1) % hSize;
          if (gpuMsRingCount < hSize) gpuMsRingCount++;
          updated = true;
        }
      }
    }
    if (updated && gpuMsRingCount > 0) {
      let mx = 0;
      for (let k = 0; k < gpuMsRingCount; k++) {
        const v = gpuMsRing[k];
        gpuSortScratch[k] = v;
        if (v > mx) mx = v;
      }
      for (let a = 1; a < gpuMsRingCount; a++) {
        const key = gpuSortScratch[a];
        let b = a - 1;
        while (b >= 0 && gpuSortScratch[b] > key) {
          gpuSortScratch[b + 1] = gpuSortScratch[b];
          b--;
        }
        gpuSortScratch[b + 1] = key;
      }
      const p95Idx = Math.min(gpuMsRingCount - 1, Math.floor((gpuMsRingCount - 1) * 0.95));
      lastGpuMsP95 = gpuSortScratch[p95Idx];
      lastGpuMsMax = mx;
    }
    return updated;
  }

  function refreshScratch() {
    const dims = typeof getDims === 'function' ? getDims() : null;
    const meta = typeof getMeta === 'function' ? getMeta() : null;
    const fst = gpuFence.stats();
    scratch.gpuMs = +lastGpuMs.toFixed(3);
    scratch.gpuMsP95 = +lastGpuMsP95.toFixed(3);
    scratch.gpuMsMax = +lastGpuMsMax.toFixed(3);
    scratch.gpuSampleSeq = gpuSampleSeq;
    scratch.gpuInFlight = fst.inFlight;
    scratch.gpuQueueMs = +fst.queueMs.toFixed(2);
    scratch.gpuQueueMsMax = +fst.queueMsMax.toFixed(2);
    scratch.gpuFenceSeq = fst.fenceSeq;
    scratch.fboPasses = frameFboPasses;
    scratch.drawCalls = frameDrawCalls;
    scratch.renderW = dims && dims.w > 0 ? dims.w : 0;
    scratch.renderH = dims && dims.h > 0 ? dims.h : 0;
    scratch.dyeRes = meta && meta.dyeRes > 0 ? meta.dyeRes : 0;
    scratch.shutTaps = meta && meta.shutTaps > 0 ? meta.shutTaps : 0;
    scratch.compiledThisFrame = frameCompiles;
    scratch.fboAllocThisFrame = frameFboAllocs;
    scratch.totalCompiles = totalCompilesCount;
    scratch.totalFboAllocs = totalFboAllocsCount;
    return scratch;
  }

  function beginFrame(isMoving = false) {
    if (gpuFrameDepth++ > 0) return false;
    frameFboPasses = 0;
    frameDrawCalls = 0;
    frameCompiles = 0;
    frameFboAllocs = 0;
    poll();
    gpuFence.poll();
    if (isMoving) {
      const sampleNow = (movingQueryTick % stride) === 0;
      movingQueryTick += 1;
      if (sampleNow && gl && timerExt && !gpuQueryActive && !gpuQueryInFlight[gpuQueryWriteIdx] && gpuQueries[gpuQueryWriteIdx]) {
        try {
          gl.beginQuery(timerExt.TIME_ELAPSED_EXT, gpuQueries[gpuQueryWriteIdx]);
          gpuQueryActive = true;
          return true;
        } catch {
          gpuQueryActive = false;
        }
      }
    }
    return false;
  }

  function endFrame() {
    if (gpuFrameDepth <= 0) return scratch;
    gpuFrameDepth -= 1;
    if (gpuFrameDepth > 0) return scratch;
    if (gl && timerExt && gpuQueryActive) {
      try {
        gl.endQuery(timerExt.TIME_ELAPSED_EXT);
        gpuQueryInFlight[gpuQueryWriteIdx] = true;
        gpuQueryWriteIdx = (gpuQueryWriteIdx + 1) % qSize;
      } catch { /* ignore */ }
      gpuQueryActive = false;
    }
    poll();
    gpuFence.push();
    return refreshScratch();
  }

  installHooks(gl);
  initTimer(gl);

  return {
    beginFrame,
    endFrame,
    poll,
    resetTimer: () => initTimer(gl),
    onContextLost: () => {
      gpuQueryActive = false;
      gpuFrameDepth = 0;
      for (let i = 0; i < qSize; i++) {
        gpuQueries[i] = null;
        gpuQueryInFlight[i] = false;
      }
      gpuFence.onContextLost();
    },
    getMetrics: () => {
      poll();
      return refreshScratch();
    },
    hasTimerExt: () => Boolean(timerExt),
  };
}

export function createChainGL(overlayCanvas) {
  if (typeof document === 'undefined' || !overlayCanvas) return null;
  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'chain-gl';
  glCanvas.setAttribute('aria-hidden', 'true');
  glCanvas.style.visibility = 'hidden';
  if (overlayCanvas.parentElement) {
    overlayCanvas.parentElement.insertBefore(glCanvas, overlayCanvas);
  }

  let gl = null;
  try {
    gl = glCanvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false });
  } catch {
    gl = null;
  }
  if (!gl) {
    glCanvas.remove();
    return null;
  }

  let lost = false;
  let active = false;
  let ready = false;
  let programsWarmed = false;
  let srgbFboCap = null;
  let lastArgs = null;

  // Lightweight async 32x32 default-FBO pixel probe via 4-stage box-filter pyramid (anti-aliased).
  const PROBE_MIP_SIZES = [256, 128, 64];
  const PROBE_SIZE = 32;
  const PROBE_BYTES = PROBE_SIZE * PROBE_SIZE * 4;
  const probeMipTex = [null, null, null];
  const probeMipFbo = [null, null, null];
  let probeFbo = null;
  let probeTex = null;
  const probePbos = [null, null];
  const probeSyncs = [null, null];
  const probePending = [false, false];
  const probeMeta = [null, null];
  const probeSeq = [0, 0];
  let nextProbeSeq = 1;
  let probeWriteSlot = 0;
  let probeFailed = false;
  let drewDefaultFboThisFrame = false;
  const probeBufs = [new Uint8Array(PROBE_BYTES), new Uint8Array(PROBE_BYTES)];

  function disposePixelProbe() {
    if (gl) {
      for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
        if (probeMipFbo[i]) { try { gl.deleteFramebuffer(probeMipFbo[i]); } catch {} }
        if (probeMipTex[i]) { try { gl.deleteTexture(probeMipTex[i]); } catch {} }
      }
      if (probeFbo) { try { gl.deleteFramebuffer(probeFbo); } catch {} }
      if (probeTex) { try { gl.deleteTexture(probeTex); } catch {} }
      for (let i = 0; i < 2; i++) {
        if (probeSyncs[i]) { try { gl.deleteSync(probeSyncs[i]); } catch {} }
        if (probePbos[i]) { try { gl.deleteBuffer(probePbos[i]); } catch {} }
      }
    }
    for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
      probeMipTex[i] = null;
      probeMipFbo[i] = null;
    }
    probeFbo = null;
    probeTex = null;
    probePbos[0] = null;
    probePbos[1] = null;
  }

  function resetPixelProbe() {
    drewDefaultFboThisFrame = false;
    for (let i = 0; i < 2; i++) {
      if (probeSyncs[i] && gl) {
        try { gl.deleteSync(probeSyncs[i]); } catch {}
      }
      probeSyncs[i] = null;
      probePending[i] = false;
      probeMeta[i] = null;
      probeSeq[i] = 0;
    }
    for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
      probeMipTex[i] = null;
      probeMipFbo[i] = null;
    }
    probeFbo = null;
    probeTex = null;
    probePbos[0] = null;
    probePbos[1] = null;
    probeWriteSlot = 0;
    probeFailed = false;
  }

  function makeProbeTarget(size) {
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) {
      if (tex) try { gl.deleteTexture(tex); } catch {}
      if (fbo) try { gl.deleteFramebuffer(fbo); } catch {}
      return null;
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      try { gl.deleteFramebuffer(fbo); } catch {}
      try { gl.deleteTexture(tex); } catch {}
      return null;
    }
    return { tex, fbo };
  }

  function ensurePixelProbe() {
    if (probeFailed || !gl || !ready || lost) return false;
    if (probeFbo && probeTex && probePbos[0] && probePbos[1]) return true;
    if (
      typeof gl.blitFramebuffer !== 'function'
      || typeof gl.fenceSync !== 'function'
      || typeof gl.clientWaitSync !== 'function'
      || typeof gl.getBufferSubData !== 'function'
      || !gl.PIXEL_PACK_BUFFER
      || !gl.READ_FRAMEBUFFER
      || !gl.DRAW_FRAMEBUFFER
      || !gl.SYNC_GPU_COMMANDS_COMPLETE
    ) {
      probeFailed = true;
      return false;
    }
    try {
      for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
        const mip = makeProbeTarget(PROBE_MIP_SIZES[i]);
        if (!mip) {
          disposePixelProbe();
          probeFailed = true;
          return false;
        }
        probeMipTex[i] = mip.tex;
        probeMipFbo[i] = mip.fbo;
      }
      const fin = makeProbeTarget(PROBE_SIZE);
      const p0 = gl.createBuffer();
      const p1 = gl.createBuffer();
      if (!fin || !p0 || !p1) {
        if (fin) { try { gl.deleteFramebuffer(fin.fbo); } catch {} try { gl.deleteTexture(fin.tex); } catch {} }
        if (p0) try { gl.deleteBuffer(p0); } catch {}
        if (p1) try { gl.deleteBuffer(p1); } catch {}
        disposePixelProbe();
        probeFailed = true;
        return false;
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p0);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, PROBE_BYTES, gl.STREAM_READ);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, p1);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, PROBE_BYTES, gl.STREAM_READ);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      probeTex = fin.tex;
      probeFbo = fin.fbo;
      probePbos[0] = p0;
      probePbos[1] = p1;
      return true;
    } catch {
      disposePixelProbe();
      probeFailed = true;
      return false;
    }
  }

  function kickPixelProbe(meta = null) {
    if (!ready || lost || !active || probeFailed || !drewDefaultFboThisFrame) return false;
    const w = glCanvas.width;
    const h = glCanvas.height;
    if (!(w >= PROBE_SIZE && h >= PROBE_SIZE)) return false;
    if (!ensurePixelProbe()) return false;
    const slot = probeWriteSlot;
    if (probePending[slot]) return false;
    try {
      let readFbo = null;
      let rw = w;
      let rh = h;
      for (let i = 0; i < PROBE_MIP_SIZES.length; i++) {
        const sz = PROBE_MIP_SIZES[i];
        if (rw > sz || rh > sz) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFbo);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, probeMipFbo[i]);
          gl.blitFramebuffer(0, 0, rw, rh, 0, 0, sz, sz, gl.COLOR_BUFFER_BIT, gl.LINEAR);
          if (readFbo === null) drewDefaultFboThisFrame = false;
          readFbo = probeMipFbo[i];
          rw = sz;
          rh = sz;
        }
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, probeFbo);
      gl.blitFramebuffer(0, 0, rw, rh, 0, 0, PROBE_SIZE, PROBE_SIZE, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      if (readFbo === null) drewDefaultFboThisFrame = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, probeFbo);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePbos[slot]);
      gl.readPixels(0, 0, PROBE_SIZE, PROBE_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      probeSyncs[slot] = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (typeof gl.flush === 'function') gl.flush();
      probeMeta[slot] = meta;
      probeSeq[slot] = nextProbeSeq++;
      probePending[slot] = true;
      probeWriteSlot = 1 - slot;
      return true;
    } catch {
      try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch {}
      try { gl.bindFramebuffer(gl.FRAMEBUFFER, null); } catch {}
      probeFailed = true;
      return false;
    }
  }

  function pollPixelProbe() {
    if (!ready || lost || !gl || probeFailed) {
      return { buf: null, w: PROBE_SIZE, h: PROBE_SIZE, pending: false, meta: null, results: [] };
    }
    const results = [];
    const order = probeSeq[0] <= probeSeq[1] ? [0, 1] : [1, 0];
    for (const slot of order) {
      if (!probePending[slot] || !probeSyncs[slot]) continue;
      const st = gl.clientWaitSync(probeSyncs[slot], 0, 0);
      if (st === gl.TIMEOUT_EXPIRED) continue;
      gl.deleteSync(probeSyncs[slot]);
      probeSyncs[slot] = null;
      probePending[slot] = false;
      const slotMeta = probeMeta[slot];
      probeMeta[slot] = null;
      probeSeq[slot] = 0;
      if (st === gl.ALREADY_SIGNALED || st === gl.CONDITION_SATISFIED) {
        try {
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, probePbos[slot]);
          gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, probeBufs[slot]);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
          results.push({ buf: probeBufs[slot], w: PROBE_SIZE, h: PROBE_SIZE, meta: slotMeta });
        } catch {
          try { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); } catch {}
        }
      }
    }
    const last = results.length > 0 ? results[results.length - 1] : null;
    return {
      buf: last ? last.buf : null,
      w: PROBE_SIZE,
      h: PROBE_SIZE,
      pending: Boolean(probePending[0] || probePending[1]),
      meta: last ? last.meta : null,
      results,
    };
  }

  function canRenderSrgbFbo() {
    if (srgbFboCap !== null) return srgbFboCap;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, 4, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    srgbFboCap = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return srgbFboCap;
  }

  const compile = (vsSrc, fsSrc) => {
    const prog = gl.createProgram();
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(vs) || 'vs');
    gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || 'fs');
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
    gl.deleteShader(vs); gl.deleteShader(fs);
    const u = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (info) {
        const loc = gl.getUniformLocation(prog, info.name);
        u[info.name] = loc;
        if (info.name.endsWith('[0]')) u[info.name.slice(0, -3)] = loc;
      }
    }
    return { prog, u };
  };

  let poolDpr = 1, blurScales = DRS_TIERS.slice(), sharpScales = DRS_TIERS.slice();
  let groundP, ribbonP, dotP, coneP, funnelP, funnelCuffP, lineP, flatP, weaveP, commaP, kagomePolyP, flowChartP, flowDiscFastP, flowPlaneFastP;
  let emptyVao, instVbo, loInstVbo, midInstVbo, tinyInstVbo, dotVbo, dotVao, coneVbo, coneVao, funnelVbo, funnelVao, lineVbo, lineVao, lineStripVbo, lineStripVao, flatVbo, flatVao;
  let weaveStripVbo, weaveInstVbo, weaveVao;
  let kagomeVbo, kagomeVao;
  let flowBlur = null;
  let spherePass = null;
  let lastSphereArgs = null;
  const chartSlots = []; // Pre-allocated blur tiers (0: 1.0x, 1: 0.75x, 2: 0.55x)
  const chartUploadSlots = []; // Pre-allocated 2D upload slots
  const sharpDrsSlots = []; // Pre-allocated sharp-DRS slots (1: 0.75x, 2: 0.55x)
  let externalTmpSlot = null; // Lazy tmp FBO+tex for applyBlurToFbo when caller omits tmpFbo/tmpTex
  let activeChartSlot = null;
  let chartSrcFlipped = false;
  let sharpAnchorSlot = null;
  let sharpAnchorMeta = null;
  let lastPreparedW = 0, lastPreparedH = 0, lastPreparedDpr = 0, lastPreparedSharpSrgb = null;
  let lastBlurActive = false, lastBlurTaps = 0, lastBlurEffectiveTaps = 0, lastBlurPasses = 0, lastDrewCones = false, lastDrsScale = 1.0;
  let lastSphereFaceSize = 0;
  const gpuTimer = createChainGpuTimer(gl, {
    everyNthMoving: 4,
    ringSize: 2,
    getDims: () => ({ w: glCanvas.width || 0, h: glCanvas.height || 0 }),
    getMeta: () => ({ dyeRes: lastSphereFaceSize || 0, shutTaps: lastBlurActive ? (lastBlurTaps || 0) : 0 }),
  });
  let lastDrewLines = false, lastDrewSegs = false, lastDrewIdeal = false, lastDrewOverlay = false;
  let lastBlurJitter = false;       // (did the last one-pass blur take its moments each pixel its own way? motion-60hz.js, 4)
  let lastMarksInTex = true;
  let lastPxPerCss = 0;             // (how many pixels to the CSS pixel the last picture was drawn at, before any blur)
  let instBuf = new Float32Array(256 * 9);
  let loInstBuf = new Float32Array(256 * 9);
  let midInstBuf = new Float32Array(256 * 9);
  let tinyInstBuf = new Float32Array(256 * 9);
  let coneBuf = new Float32Array(256 * CONE_FLOATS);
  let funnelBuf = new Float32Array(64 * 16);
  let lineBuf = new Float32Array(128 * LINE_FLOATS);
  let flatBuf = new Float32Array(24);
  let weaveBuf = new Float32Array(256 * WEAVE_FLOATS);
  let kagomeVtxBuf = new Float32Array(4096 * 3);
  const kagBuf = new Float64Array(400), kagY3 = [0, 0, 0], kagPB = [], kagKB = new Float64Array(24), kagEnx = new Float64Array(200), kagEny = new Float64Array(200);
  const kagCellPool = new Map();
  const tapsMatBuf = new Float32Array(FLOW_MAX_TAPS * 4);
  const polyCache = new Map();
  const fillPolyCache = new Map();
  const stripPool = [];
  let commaCache = new WeakMap();
  let dotBoundVbo = null, dotBoundOff = -1;
  let lastCollarRef = null;
  let lastKind = 'H';
  const _p3 = [0, 0, 0];
  const _pA = [0, 0, 0];
  const _pB = [0, 0, 0];
  const sceneParams = {};
  const layerCtx = {
    gl,
    groundP: null, ribbonP: null, dotP: null, coneP: null, funnelP: null, funnelCuffP: null,
    lineP: null, flatP: null, weaveP: null, commaP: null, kagomePolyP: null,
    emptyVao: null, instVbo: null, loInstVbo: null, midInstVbo: null, tinyInstVbo: null,
    coneVbo: null, coneVao: null, funnelVbo: null, funnelVao: null,
    lineVbo: null, lineVao: null, lineStripVao: null, flatVbo: null, flatVao: null,
    weaveInstVbo: null, weaveVao: null, kagomeVbo: null, kagomeVao: null,
    instBuf, loInstBuf, midInstBuf, tinyInstBuf, coneBuf, funnelBuf, lineBuf, flatBuf, weaveBuf, kagomeVtxBuf,
    kagBuf, kagY3, kagPB, kagKB, kagEnx, kagEny, kagCellPool,
    _p3, _pA, _pB,
    _frame: {},
    _sceneRes: { drewCones: false, drewLines: false, drewSegs: false, drewIdeal: false },
    _rimByF: [],
    _activeStrands: [],
    _fillStrands: [],
    _batches: [],
    _tinyBatches: [],
    _midBatches: [],
    _loBatches: [],
    _hiBatches: [],
    _kagPc: { side: 1, ends: 1 },
    _strandCounts: { tinyCount: 0, midCount: 0, loCount: 0, hiCount: 0 },
    setChartUniforms,
    ensureInstCap,
    ensureWeaveCap,
    ensureConeCap,
    ensureFunnelCap,
    ensureLineCap,
    ensureFlatCap,
    ensureKagomeCap,
    getPolyEntry,
    getFillPolyEntry,
    getCommaEntry,
    bindInstAttrib,
    bindDotInstAttrib,
    bindCommaInstAttrib,
    ribbonWmax: (poly, zWmax) => (poly.wmax || 11.0) * zWmax,
    strandWmaxPad: (poly, zWmax) => (poly.wmax || 11) * zWmax,
  };

  function syncLayerCtxResources() {
    layerCtx.groundP = groundP;
    layerCtx.ribbonP = ribbonP;
    layerCtx.dotP = dotP;
    layerCtx.coneP = coneP;
    layerCtx.funnelP = funnelP;
    layerCtx.funnelCuffP = funnelCuffP;
    layerCtx.lineP = lineP;
    layerCtx.flatP = flatP;
    layerCtx.weaveP = weaveP;
    layerCtx.commaP = commaP;
    layerCtx.kagomePolyP = kagomePolyP;
    layerCtx.emptyVao = emptyVao;
    layerCtx.instVbo = instVbo;
    layerCtx.loInstVbo = loInstVbo;
    layerCtx.midInstVbo = midInstVbo;
    layerCtx.tinyInstVbo = tinyInstVbo;
    layerCtx.coneVbo = coneVbo;
    layerCtx.coneVao = coneVao;
    layerCtx.funnelVbo = funnelVbo;
    layerCtx.funnelVao = funnelVao;
    layerCtx.lineVbo = lineVbo;
    layerCtx.lineVao = lineVao;
    layerCtx.lineStripVao = lineStripVao;
    layerCtx.flatVbo = flatVbo;
    layerCtx.flatVao = flatVao;
    layerCtx.weaveInstVbo = weaveInstVbo;
    layerCtx.weaveVao = weaveVao;
    layerCtx.kagomeVbo = kagomeVbo;
    layerCtx.kagomeVao = kagomeVao;
    layerCtx.instBuf = instBuf;
    layerCtx.loInstBuf = loInstBuf;
    layerCtx.midInstBuf = midInstBuf;
    layerCtx.tinyInstBuf = tinyInstBuf;
    layerCtx.coneBuf = coneBuf;
    layerCtx.funnelBuf = funnelBuf;
    layerCtx.lineBuf = lineBuf;
    layerCtx.flatBuf = flatBuf;
    layerCtx.weaveBuf = weaveBuf;
    layerCtx.kagomeVtxBuf = kagomeVtxBuf;
  }

  function makeChartTex(w, h, srgb = false) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return tex;
  }

  function ensureChartSlot(arr, idx, w, h, withTmp = true, sharpSrgb = false, attachSharpFbo = !sharpSrgb) {
    const rw = Math.max(2, w | 0);
    const rh = Math.max(2, h | 0);
    const wantSharpSrgb = !!sharpSrgb;
    const wantAttach = !!attachSharpFbo;
    let slot = arr[idx];
    if (!slot) {
      slot = {
        sharpFbo: gl.createFramebuffer(),
        tmpFbo: withTmp ? gl.createFramebuffer() : null,
        sharpTex: null,
        tmpTex: null,
        sharpSrgb: false,
        sharpReqSrgb: false,
        sharpAttached: false,
        tmpSrgb: false,
        w: 0,
        h: 0,
      };
      arr[idx] = slot;
    }
    if (
      slot.sharpTex
      && (!withTmp || slot.tmpTex)
      && slot.w === rw
      && slot.h === rh
      && slot.sharpReqSrgb === wantSharpSrgb
      && slot.sharpAttached === wantAttach
    ) return slot;
    if (slot.sharpTex) gl.deleteTexture(slot.sharpTex);
    if (slot.tmpTex) gl.deleteTexture(slot.tmpTex);
    slot.w = rw;
    slot.h = rh;
    const useSharpSrgb = wantSharpSrgb && (!wantAttach || canRenderSrgbFbo());
    slot.sharpReqSrgb = wantSharpSrgb;
    slot.sharpAttached = wantAttach;
    slot.sharpTex = makeChartTex(rw, rh, useSharpSrgb);
    if (wantAttach) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, slot.sharpFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.sharpTex, 0);
    }
    slot.sharpSrgb = useSharpSrgb;
    if (withTmp) {
      const useTmpSrgb = canRenderSrgbFbo();
      slot.tmpTex = makeChartTex(rw, rh, useTmpSrgb);
      gl.bindFramebuffer(gl.FRAMEBUFFER, slot.tmpFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.tmpTex, 0);
      slot.tmpSrgb = useTmpSrgb;
    } else {
      slot.tmpSrgb = false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return slot;
  }

  function ensureDrsPools(wPx, hPx, dpr = poolDpr) {
    if (wPx < 2 || hPx < 2) return;
    const wantSharpSrgb = !!flag('blur.sharpSrgb');
    if (lastPreparedW === wPx && lastPreparedH === hPx && lastPreparedDpr === dpr && lastPreparedSharpSrgb === wantSharpSrgb) return;
    lastPreparedW = wPx;
    lastPreparedH = hPx;
    lastPreparedDpr = dpr;
    lastPreparedSharpSrgb = wantSharpSrgb;
    sharpAnchorSlot = null;
    sharpAnchorMeta = null;
    poolDpr = dpr;
    const maxSide = Math.max(1, wPx, hPx);
    const blurCap = blurCapOf(wPx, hPx);
    const tier0Cap = tier0BlurCapOf(wPx, hPx);
    const tier0MaxSide = Math.round(tier0Cap * maxSide);
    blurScales = DRS_TIERS.map((_, i) => tierScaleOf(i, dpr, i === 0 ? tier0Cap : blurCap));
    sharpScales = DRS_TIERS.map((_, i) => tierScaleOf(i, dpr));
    if (flowBlur && flowBlur.prepareTiers) {
      flowBlur.prepareTiers(wPx, hPx, blurScales, tier0MaxSide);
    }
    for (let i = 0; i < DRS_TIERS.length; i++) {
      const cap = i === 0 ? tier0Cap : blurCap;
      ensureChartSlot(chartSlots, i, Math.round(wPx * cap * blurScales[i]), Math.round(hPx * cap * blurScales[i]), true, wantSharpSrgb, true);
      // (a tier that takes nothing off the picture needs no target of its own: the picture is drawn to the screen)
      if (i > 0 && sharpScales[i] < 1) {
        ensureChartSlot(sharpDrsSlots, i, Math.round(wPx * sharpScales[i]), Math.round(hPx * sharpScales[i]), false, false, true);
      }
    }
  }

  function ensureChartTargets(w, h) {
    activeChartSlot = ensureChartSlot(chartSlots, 0, w, h, true, !!flag('blur.sharpSrgb'), true);
    return activeChartSlot;
  }

  function beginChartSharp(w, h, slot = null) {
    const s = slot || ensureChartTargets(w, h);
    activeChartSlot = s;
    chartSrcFlipped = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.sharpFbo);
    gl.viewport(0, 0, s.w, s.h);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return s;
  }

  function uploadChartCanvas(sourceCanvas) {
    if (!sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) return false;
    const sw = Math.max(2, sourceCanvas.width | 0);
    const sh = Math.max(2, sourceCanvas.height | 0);
    let idx = chartUploadSlots.findIndex((s) => s && s.w === sw && s.h === sh);
    if (idx < 0) idx = chartUploadSlots.length < 4 ? chartUploadSlots.length : 0;
    const s = ensureChartSlot(chartUploadSlots, idx, sw, sh, true, true, false);
    activeChartSlot = s;
    chartSrcFlipped = true;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, s.sharpTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return true;
  }

  // (the one-pass blur takes each pixel's moments at places of its own, another set each frame: motion-60hz.js, 4)
  let jitTurn = 0;
  function fillHypTapMats(X, tau0, tau1, taps, jit, isUhp, cosA, sinA, reprojPsu = null) {
    const dt = (tau1 - tau0) / taps;
    const off = jit ? 0 : 0.5;
    for (let j = 0; j < taps; j++) {
      const tau = tau0 + (j + off) * dt;
      let m = isUhp ? uhpMob4(X, tau, cosA, sinA) : genExp4(X, tau);
      if (!isUhp && reprojPsu) m = psuMul4(reprojPsu, m);
      const o = j * 4;
      tapsMatBuf[o] = m[0]; tapsMatBuf[o + 1] = m[1]; tapsMatBuf[o + 2] = m[2]; tapsMatBuf[o + 3] = m[3];
    }
  }

  function runChartBlurPass(srcTex, dstFbo, dstW, dstH, { G, gW, gH, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, dpr = poolDpr, jit = false, reprojPsu = null, srcRect = null, scissor1x1 = false }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    if (scissor1x1) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1); }
    else gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(flowChartP.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    const u = flowChartP.u;
    gl.uniform1i(u.uSrc, 0);
    gl.uniform1f(u.uSrcFlipY, srcFlipY ? 1.0 : 0.0);
    if (u.uSrcLinear !== undefined && u.uSrcLinear !== null) gl.uniform1f(u.uSrcLinear, srcLinear ? 1.0 : 0.0);
    if (u.uDstLinear !== undefined && u.uDstLinear !== null) gl.uniform1f(u.uDstLinear, dstLinear ? 1.0 : 0.0);
    if (u.uApplyRim !== undefined && u.uApplyRim !== null) gl.uniform1f(u.uApplyRim, dstFbo === null ? 1.0 : 0.0);
    if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, dpr);
    gl.uniform1i(u.uChart, G.chartId);
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, G.Rpx, 0);
    if (u.uSrcRect !== undefined && u.uSrcRect !== null) {
      if (srcRect) gl.uniform4f(u.uSrcRect, srcRect[0], srcRect[1], srcRect[2], srcRect[3]);
      else gl.uniform4f(u.uSrcRect, 0, 0, 0, 0);
    }
    gl.uniform4f(u.uUhp, gH - G.y0, G.S, G.cosA, G.sinA);
    gl.uniform2f(u.uCssSize, gW, gH);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    if (!motion && reprojPsu) {
      gl.uniform4f(u.uLabGen, 0, 0, 0, 0);
      gl.uniform2f(u.uLabSpan, 0, 0);
      gl.uniform4f(u.uLabGate, 0, 0, 1 / 60, G.Rpx);
      gl.uniform1i(u.uTaps, 1);
      if (u.uJit) gl.uniform2f(u.uJit, 0, 0);
      if (u.uFast !== undefined && u.uFast !== null) gl.uniform1i(u.uFast, 1);
      tapsMatBuf[0] = reprojPsu[0]; tapsMatBuf[1] = reprojPsu[1]; tapsMatBuf[2] = reprojPsu[2]; tapsMatBuf[3] = reprojPsu[3];
      gl.uniform4fv(u.uTapsMat, tapsMatBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    const X = motion.X;
    gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, genDelta(X));
    gl.uniform2f(u.uLabSpan, tau0, tau1);
    const gate = motion.gate > 0 ? motion.gate : 0;
    gl.uniform4f(u.uLabGate, gate, gate > 0 ? 2 * gate : 0, motion.frameT || (1 / 60), G.Rpx);
    gl.uniform1i(u.uTaps, taps);
    if (u.uJit) { if (jit) jitTurn = (jitTurn + 1) & 63; gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0); }
    const useFast = !!flag('blur.fast') && gate <= 0 && u.uFast !== undefined && u.uTapsMat;
    if (u.uFast !== undefined && u.uFast !== null) gl.uniform1i(u.uFast, useFast ? 1 : 0);
    if (useFast) {
      fillHypTapMats(X, tau0, tau1, taps, jit, G.chartId === 1, G.cosA, G.sinA, reprojPsu);
      gl.uniform4fv(u.uTapsMat, tapsMatBuf);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runFastDiscBlurPass(srcTex, dstFbo, dstW, dstH, { G, gW, gH, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, dpr = poolDpr, jit = false, reprojPsu = null, srcRect = null, scissor1x1 = false }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    if (scissor1x1) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1); }
    else gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(flowDiscFastP.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    const u = flowDiscFastP.u;
    gl.uniform1i(u.uSrc, 0);
    gl.uniform1f(u.uSrcFlipY, srcFlipY ? 1.0 : 0.0);
    gl.uniform1f(u.uSrcLinear, srcLinear ? 1.0 : 0.0);
    gl.uniform1f(u.uDstLinear, dstLinear ? 1.0 : 0.0);
    if (u.uApplyRim !== undefined && u.uApplyRim !== null) gl.uniform1f(u.uApplyRim, dstFbo === null ? 1.0 : 0.0);
    if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, dpr);
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, G.Rpx, 0);
    if (u.uSrcRect !== undefined && u.uSrcRect !== null) {
      if (srcRect) gl.uniform4f(u.uSrcRect, srcRect[0], srcRect[1], srcRect[2], srcRect[3]);
      else gl.uniform4f(u.uSrcRect, 0, 0, 0, 0);
    }
    gl.uniform2f(u.uCssSize, gW, gH);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    if (!motion && reprojPsu) {
      gl.uniform4f(u.uLabGen, 0, 0, 0, 0);
      gl.uniform2f(u.uLabSpan, 0, 0);
      gl.uniform1i(u.uTaps, 1);
      gl.uniform2f(u.uJit, 0, 0);
      tapsMatBuf[0] = reprojPsu[0]; tapsMatBuf[1] = reprojPsu[1]; tapsMatBuf[2] = reprojPsu[2]; tapsMatBuf[3] = reprojPsu[3];
      gl.uniform4fv(u.uTapsMat, tapsMatBuf);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    const X = motion.X;
    gl.uniform4f(u.uLabGen, X.k || 0, X.br || 0, X.bi || 0, genDelta(X));
    gl.uniform2f(u.uLabSpan, tau0, tau1);
    gl.uniform1i(u.uTaps, taps);
    if (jit) jitTurn = (jitTurn + 1) & 63;
    gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0);
    fillHypTapMats(X, tau0, tau1, taps, jit, false, 1, 0, reprojPsu);
    gl.uniform4fv(u.uTapsMat, tapsMatBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runFastPlaneBlurPass(srcTex, dstFbo, dstW, dstH, { G, gW, gH, scalePx, motion, tau0, tau1, taps, srcFlipY, srcLinear = 0, dstLinear = 0, jit = false, scissor1x1 = false }) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
    gl.viewport(0, 0, dstW, dstH);
    if (scissor1x1) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, 1, 1); }
    else gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(flowPlaneFastP.prog);
    gl.bindVertexArray(emptyVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    const u = flowPlaneFastP.u;
    gl.uniform1i(u.uSrc, 0);
    gl.uniform1f(u.uSrcFlipY, srcFlipY ? 1.0 : 0.0);
    gl.uniform1f(u.uSrcLinear, srcLinear ? 1.0 : 0.0);
    gl.uniform1f(u.uDstLinear, dstLinear ? 1.0 : 0.0);
    const lat = motion.lattice;
    const latMode = lat ? (lat.mode || 0) : 0;
    gl.uniform4f(u.uRect, G.cx, gH - G.cy, scalePx, latMode);
    gl.uniform2f(u.uCssSize, gW, gH);
    gl.uniform2f(u.uDstInv, 1 / dstW, 1 / dstH);
    if (lat && latMode > 0) {
      gl.uniform4f(u.uLatE, lat.e1[0], lat.e1[1], lat.e2 ? lat.e2[0] : 0, lat.e2 ? lat.e2[1] : 0);
      gl.uniform4f(u.uLatInv, lat.inv ? lat.inv[0] : 0, lat.inv ? lat.inv[1] : 0, lat.inv ? lat.inv[2] : 0, lat.inv ? lat.inv[3] : 0);
    } else {
      gl.uniform4f(u.uLatE, 0, 0, 0, 0);
      gl.uniform4f(u.uLatInv, 0, 0, 0, 0);
    }
    gl.uniform1i(u.uTaps, taps);
    if (jit) jitTurn = (jitTurn + 1) & 63;
    gl.uniform2f(u.uJit, jit ? 1 : 0, jit ? jitTurn : 0);
    const X = motion.X;
    const k = X.k || 0, br = X.br || 0, bi = X.bi || 0;
    const pureTrans = Math.abs(k) < 1e-6;
    gl.uniform1i(u.uPureTrans, pureTrans ? 1 : 0);
    const dt = (tau1 - tau0) / taps;
    const off = jit ? 0 : 0.5;
    if (pureTrans) {
      gl.uniform4f(u.uJitStep, dt * br * scalePx, dt * bi * scalePx, 0, 0);
      for (let j = 0; j < taps; j++) {
        const tau = tau0 + (j + off) * dt;
        const o = j * 4;
        tapsMatBuf[o] = 1; tapsMatBuf[o + 1] = 0;
        tapsMatBuf[o + 2] = tau * br * scalePx;
        tapsMatBuf[o + 3] = tau * bi * scalePx;
      }
    } else {
      gl.uniform4f(u.uJitStep, 2 * k * dt, br, bi, dt);
      for (let j = 0; j < taps; j++) {
        const tau = tau0 + (j + off) * dt;
        const th = 2 * k * tau;
        const c = Math.cos(th), s = Math.sin(th);
        let A, B;
        if (Math.abs(th) > 1e-4) { A = s / th; B = (1 - c) / th; }
        else { A = 1 - (th * th) / 6; B = 0.5 * th; }
        const o = j * 4;
        tapsMatBuf[o] = c; tapsMatBuf[o + 1] = s;
        tapsMatBuf[o + 2] = tau * (br * A - bi * B);
        tapsMatBuf[o + 3] = tau * (br * B + bi * A);
      }
    }
    gl.uniform4fv(u.uTapsMat, tapsMatBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const isTouchDevice = (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
    || (typeof navigator !== 'undefined' && (navigator.maxTouchPoints | 0) > 0 && typeof window !== 'undefined' && !window.matchMedia?.('(pointer: fine)').matches);

  function blurPlanFor(motion, travelPx) {
    return resolveBlurPlan(motion, travelPx, {
      kTaps: knob('chain.blurTaps') || 12,
      kPasses: knob('chain.blurPasses') || 2,
      adaptive: !!flag('blur.adaptiveTaps') && travelPx > 0,
      allowTent: !!flag('blur.tent'),
      isTouch: isTouchDevice,
    });
  }

  function applyChartBlur({ G, gW, gH, dstW, dstH, dpr = poolDpr, motion, travelPx = 0, reprojPsu = null, srcRect = null }) {
    const s = activeChartSlot || chartSlots[0];
    if (!flowChartP || !s || !s.sharpTex || !s.tmpTex || !motion || !(motion.open > 0)) return false;
    const open = motion.open;
    const srcLinear = s.sharpSrgb ? 1 : 0;
    const plan = blurPlanFor(motion, travelPx);
    if (plan.passes === 1) {
      runChartBlurPass(s.sharpTex, null, dstW, dstH, {
        G, gW, gH, motion, tau0: 0, tau1: plan.openEff || open, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: 0, dpr, jit: plan.jitter, reprojPsu, srcRect,
      });
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return { passes: 1, taps: plan.taps1, effective: plan.taps1, jitter: plan.jitter };
    }
    if (plan.tent) {
      const T = plan.tentT || open;
      runChartBlurPass(s.sharpTex, s.tmpFbo, s.w, s.h, {
        G, gW, gH, motion, tau0: -0.5 * T, tau1: 0.5 * T, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: s.tmpSrgb ? 1 : 0, dpr, reprojPsu, srcRect,
      });
      runChartBlurPass(s.tmpTex, null, dstW, dstH, {
        G, gW, gH, motion, tau0: 0, tau1: T, taps: plan.taps2, srcFlipY: 0, srcLinear: s.tmpSrgb ? 1 : 0, dstLinear: 0, dpr,
      });
    } else {
      const half = open / (2 * plan.taps1);
      runChartBlurPass(s.sharpTex, s.tmpFbo, s.w, s.h, {
        G, gW, gH, motion, tau0: 0, tau1: open, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: s.tmpSrgb ? 1 : 0, dpr, reprojPsu, srcRect,
      });
      runChartBlurPass(s.tmpTex, null, dstW, dstH, {
        G, gW, gH, motion, tau0: -half, tau1: half, taps: plan.taps2, srcFlipY: 0, srcLinear: s.tmpSrgb ? 1 : 0, dstLinear: 0, dpr,
      });
    }
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { passes: 2, taps: plan.tent ? plan.taps2 : plan.taps1, effective: plan.taps1 * plan.taps2, jitter: false };
  }

  function applyFastBlur({ isEuclid, G, gW, gH, scalePx, dstW, dstH, dpr = poolDpr, motion, travelPx = 0, reprojPsu = null, srcRect = null }) {
    if (!isEuclid && G.chartId !== 0) {
      return applyChartBlur({ G, gW, gH, dstW, dstH, dpr, motion, travelPx, reprojPsu, srcRect });
    }
    const s = activeChartSlot || chartSlots[0];
    if (!s || !s.sharpTex || !s.tmpTex || !motion || !(motion.open > 0)) return false;
    const open = motion.open;
    const srcLinear = s.sharpSrgb ? 1 : 0;
    const plan = blurPlanFor(motion, travelPx);
    const runPass = isEuclid ? runFastPlaneBlurPass : runFastDiscBlurPass;
    if (plan.passes === 1) {
      runPass(s.sharpTex, null, dstW, dstH, {
        G, gW, gH, scalePx, motion, tau0: 0, tau1: plan.openEff || open, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: 0, dpr, jit: plan.jitter, reprojPsu, srcRect,
      });
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      return { passes: 1, taps: plan.taps1, effective: plan.taps1, jitter: plan.jitter };
    }
    if (plan.tent) {
      const T = plan.tentT || open;
      runPass(s.sharpTex, s.tmpFbo, s.w, s.h, {
        G, gW, gH, scalePx, motion, tau0: -0.5 * T, tau1: 0.5 * T, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: s.tmpSrgb ? 1 : 0, dpr, reprojPsu, srcRect,
      });
      runPass(s.tmpTex, null, dstW, dstH, {
        G, gW, gH, scalePx, motion, tau0: 0, tau1: T, taps: plan.taps2, srcFlipY: 0, srcLinear: s.tmpSrgb ? 1 : 0, dstLinear: 0, dpr,
      });
    } else {
      const half = open / (2 * plan.taps1);
      runPass(s.sharpTex, s.tmpFbo, s.w, s.h, {
        G, gW, gH, scalePx, motion, tau0: 0, tau1: open, taps: plan.taps1, srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear, dstLinear: s.tmpSrgb ? 1 : 0, dpr, reprojPsu, srcRect,
      });
      runPass(s.tmpTex, null, dstW, dstH, {
        G, gW, gH, scalePx, motion, tau0: -half, tau1: half, taps: plan.taps2, srcFlipY: 0, srcLinear: s.tmpSrgb ? 1 : 0, dstLinear: 0, dpr,
      });
    }
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { passes: 2, taps: plan.tent ? plan.taps2 : plan.taps1, effective: plan.taps1 * plan.taps2, jitter: false };
  }

  function setChartUniforms(u, G, isEuclid = false) {
    if (u.uChart !== undefined && u.uChart !== null) gl.uniform1i(u.uChart, isEuclid ? 3 : G.chartId);
    if (u.uUhp !== undefined && u.uUhp !== null) gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA);
  }

  function initResources() {
    groundP = compile(GROUND_VS, GROUND_FS);
    ribbonP = compile(RIBBON_VS, RIBBON_FS);
    dotP = compile(DOT_VS, DOT_FS);
    coneP = compile(CONE_VS, CONE_FS);
    funnelP = compile(FUNNEL_VS, FUNNEL_FS);
    funnelCuffP = compile(FUNNEL_VS, FUNNEL_CUFF_FS);
    lineP = compile(LINE_VS, LINE_FS);
    flatP = compile(FLAT_VS, FLAT_FS);
    weaveP = compile(WEAVE_VS, WEAVE_FS);
    commaP = compile(COMMA_VS, COMMA_FS);
    kagomePolyP = compile(KAGOME_POLY_VS, KAGOME_POLY_FS);
    flowChartP = compile(FLOW_CHART_VS, FLOW_CHART_FS);
    flowDiscFastP = compile(FLOW_CHART_VS, FLOW_DISC_FAST_FS);
    flowPlaneFastP = compile(FLOW_CHART_VS, FLOW_PLANE_FAST_FS);

    emptyVao = gl.createVertexArray();
    instVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, instBuf.byteLength, gl.DYNAMIC_DRAW);
    loInstVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, loInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, loInstBuf.byteLength, gl.DYNAMIC_DRAW);
    midInstVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, midInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, midInstBuf.byteLength, gl.DYNAMIC_DRAW);
    tinyInstVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tinyInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, tinyInstBuf.byteLength, gl.DYNAMIC_DRAW);

    dotVao = gl.createVertexArray();
    gl.bindVertexArray(dotVao);
    dotVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 3, gl.FLOAT, false, 36, k * 12);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    dotBoundVbo = instVbo;
    dotBoundOff = 0;

    coneVao = gl.createVertexArray();
    gl.bindVertexArray(coneVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    coneVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
    gl.bufferData(gl.ARRAY_BUFFER, coneBuf.byteLength, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, CONE_FLOATS * 4, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, CONE_FLOATS * 4, 48);
    gl.vertexAttribDivisor(4, 1);

    funnelVao = gl.createVertexArray();
    gl.bindVertexArray(funnelVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    funnelVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, funnelVbo);
    gl.bufferData(gl.ARRAY_BUFFER, funnelBuf.byteLength, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 4; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, 64, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }

    lineVao = gl.createVertexArray();
    gl.bindVertexArray(lineVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    lineVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferData(gl.ARRAY_BUFFER, lineBuf.byteLength, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 6; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, LINE_FLOATS * 4, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 2, gl.FLOAT, false, LINE_FLOATS * 4, 96);
    gl.vertexAttribDivisor(7, 1);

    const lsData = new Float32Array(LINE_STRIP_VERTS * 2);
    for (let i = 0; i <= LINE_STRIP_SEGS; i++) {
      const uVal = -1 + (2 * i) / LINE_STRIP_SEGS;
      lsData[4 * i] = uVal; lsData[4 * i + 1] = -1;
      lsData[4 * i + 2] = uVal; lsData[4 * i + 3] = 1;
    }
    lineStripVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lineStripVbo);
    gl.bufferData(gl.ARRAY_BUFFER, lsData, gl.STATIC_DRAW);
    lineStripVao = gl.createVertexArray();
    gl.bindVertexArray(lineStripVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineStripVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    for (let k = 0; k < 6; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, LINE_FLOATS * 4, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 2, gl.FLOAT, false, LINE_FLOATS * 4, 96);
    gl.vertexAttribDivisor(7, 1);

    const wsData = new Float32Array(WEAVE_VERTS * 2);
    for (let i = 0; i <= WEAVE_SEGS; i++) {
      const uVal = -1 + (2 * i) / WEAVE_SEGS;
      wsData[4 * i] = uVal; wsData[4 * i + 1] = -1;
      wsData[4 * i + 2] = uVal; wsData[4 * i + 3] = 1;
    }
    weaveStripVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveStripVbo);
    gl.bufferData(gl.ARRAY_BUFFER, wsData, gl.STATIC_DRAW);
    weaveInstVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, weaveBuf.byteLength, gl.DYNAMIC_DRAW);
    weaveVao = gl.createVertexArray();
    gl.bindVertexArray(weaveVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveStripVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, WEAVE_FLOATS * 4, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, WEAVE_FLOATS * 4, 16);
    gl.vertexAttribDivisor(2, 1);

    flatVao = gl.createVertexArray();
    gl.bindVertexArray(flatVao);
    flatVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, flatVbo);
    gl.bufferData(gl.ARRAY_BUFFER, flatBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);

    kagomeVao = gl.createVertexArray();
    gl.bindVertexArray(kagomeVao);
    kagomeVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, kagomeVbo);
    gl.bufferData(gl.ARRAY_BUFFER, kagomeVtxBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
    gl.bindVertexArray(null);

    flowBlur = createFlowBlurPass(gl);
    if (spherePass) { try { spherePass.dispose(); } catch { /* ignore */ } spherePass = null; }
    lastSphereArgs = null;
    chartSlots.length = 0;
    chartUploadSlots.length = 0;
    sharpDrsSlots.length = 0;
    activeChartSlot = null;
    chartSrcFlipped = false;
    sharpAnchorSlot = null;
    sharpAnchorMeta = null;
    lastPreparedW = 0;
    lastPreparedH = 0;
    lastPreparedSharpSrgb = null;
    commaCache = new WeakMap();
    if (externalTmpSlot) {
      if (externalTmpSlot.tex) gl.deleteTexture(externalTmpSlot.tex);
      if (externalTmpSlot.fbo) gl.deleteFramebuffer(externalTmpSlot.fbo);
      externalTmpSlot = null;
    }
    srgbFboCap = null;
    canRenderSrgbFbo();
    syncLayerCtxResources();
    programsWarmed = false;
    prewarmPrograms();

    polyCache.clear();
    fillPolyCache.clear();
    stripPool.length = 0;
    lastCollarRef = null;
    lastKind = 'H';
    lastBlurActive = false;
    lastBlurTaps = 0;
    lastBlurEffectiveTaps = 0;
    lastBlurPasses = 0;
    lastBlurJitter = false;
    lastDrewCones = false;
    lastDrewLines = false;
    lastDrewSegs = false;
    lastDrewIdeal = false;
    lastDrewOverlay = false;
    lastDrsScale = 1.0;
    ready = true;
  }

  function prewarmPrograms() {
    if (programsWarmed) return;
    // Warm up every ground, ribbon, dot, cone, comma, funnel, line, weave, kagome, and flow-blur PSO at init
    // so Safari Metal / ANGLE never stalls on first scroll or first print switch.
    const warmSlot = ensureChartTargets(2, 2);
    const warmG = chartGeom('disc', 2, 2, 0);
    beginChartSharp(2, 2, warmSlot);
    gl.disable(gl.BLEND);
    gl.useProgram(groundP.prog);
    gl.bindVertexArray(emptyVao);
    gl.uniform2f(groundP.u.uSize, 2, 2);
    gl.uniform2f(groundP.u.uInvPxScale, 1, 1);
    gl.uniform2f(groundP.u.uCenter, 1, 1);
    gl.uniform1f(groundP.u.uRpx, 1);
    gl.uniform1f(groundP.u.uDpr, 1);
    if (groundP.u.uOpaqueRim !== undefined && groundP.u.uOpaqueRim !== null) gl.uniform1f(groundP.u.uOpaqueRim, 0);
    gl.uniform3f(groundP.u.uGround, 0.05, 0.07, 0.07);
    setChartUniforms(groundP.u, warmG);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    flatBuf[0] = 0; flatBuf[1] = 0; flatBuf[2] = 2; flatBuf[3] = 0; flatBuf[4] = 1; flatBuf[5] = 2;
    gl.bindBuffer(gl.ARRAY_BUFFER, flatVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, flatBuf.subarray(0, 6));
    gl.useProgram(flatP.prog);
    gl.bindVertexArray(flatVao);
    gl.uniform2f(flatP.u.uSize, 2, 2);
    gl.uniform4f(flatP.u.uColor, 0, 0.4, 0.7, 0.1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    funnelBuf[0] = 1; funnelBuf[1] = 0; funnelBuf[2] = 0; funnelBuf[3] = 1;
    funnelBuf[4] = 0.5; funnelBuf[5] = 0.5; funnelBuf[6] = 0.5; funnelBuf[7] = 0.1;
    funnelBuf[8] = 1; funnelBuf[9] = 0.42; funnelBuf[10] = 0; funnelBuf[11] = 0;
    funnelBuf[12] = 0.5; funnelBuf[13] = 0.5; funnelBuf[14] = 0.5; funnelBuf[15] = 0.1;
    gl.bindBuffer(gl.ARRAY_BUFFER, funnelVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, funnelBuf.subarray(0, 16));
    gl.bindVertexArray(funnelVao);
    for (const progObj of [funnelP, funnelCuffP]) {
      gl.useProgram(progObj.prog);
      gl.uniform2f(progObj.u.uSize, 2, 2);
      gl.uniform2f(progObj.u.uCenter, 1, 1);
      gl.uniform1f(progObj.u.uRpx, 1);
      gl.uniform1f(progObj.u.uDpr, 1);
      setChartUniforms(progObj.u, warmG);
      if (progObj.u.uHiCol) gl.uniform4f(progObj.u.uHiCol, 1, 0.8, 0, 0.95);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
    }

    instBuf[0] = 1; instBuf[1] = 0; instBuf[2] = 0;
    instBuf[3] = 0; instBuf[4] = 1; instBuf[5] = 0;
    instBuf[6] = 0; instBuf[7] = 0; instBuf[8] = 1;
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, 9));

    const warmStrip = createStripVao([[0, 0, 1], [0.02, 0, 1], [0, 0.02, 1]]);
    gl.useProgram(ribbonP.prog);
    bindInstAttrib(warmStrip, instVbo, 0);
    gl.uniform2f(ribbonP.u.uSize, 2, 2);
    gl.uniform2f(ribbonP.u.uCenter, 1, 1);
    gl.uniform1f(ribbonP.u.uRpx, 1);
    gl.uniform1f(ribbonP.u.uDpr, 1);
    gl.uniform1f(ribbonP.u.uRib2, 0.15);
    gl.uniform1f(ribbonP.u.uWmax, 11);
    setChartUniforms(ribbonP.u, warmG);
    if (ribbonP.u.uFadeZ) gl.uniform2f(ribbonP.u.uFadeZ, 0, 0);
    if (ribbonP.u.uCenterPt) gl.uniform3f(ribbonP.u.uCenterPt, 0, 0, 1);
    gl.uniform2f(ribbonP.u.uPass, 0, 0);
    if (ribbonP.u.uThin) gl.uniform1f(ribbonP.u.uThin, 0);
    gl.uniform4f(ribbonP.u.uColor, 0, 0.4, 0.7, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, warmStrip.vertCount, 1);
    recycleStrip(warmStrip);

    gl.useProgram(dotP.prog);
    bindDotInstAttrib(instVbo, 0);
    gl.uniform2f(dotP.u.uSize, 2, 2);
    gl.uniform2f(dotP.u.uCenter, 1, 1);
    gl.uniform1f(dotP.u.uRpx, 1);
    gl.uniform1f(dotP.u.uDpr, 1);
    gl.uniform1f(dotP.u.uRib2, 0.15);
    gl.uniform1f(dotP.u.uWmax, 11);
    setChartUniforms(dotP.u, warmG);
    if (dotP.u.uFadeZ) gl.uniform2f(dotP.u.uFadeZ, 0, 0);
    gl.uniform3f(dotP.u.uPt, 0, 0, 1);
    gl.uniform2f(dotP.u.uPass, 0, 0);
    if (dotP.u.uThin) gl.uniform1f(dotP.u.uThin, 0);
    gl.uniform4f(dotP.u.uColor, 0, 0.4, 0.7, 1);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);

    const warmCommaMesh = buildCommaMeshData([[[0, 0, 1], [0.02, 0, 1], [0, 0.02, 1]]], ID3, true, false);
    if (warmCommaMesh.vertCount > 0) {
      const warmCommaSlot = createCommaMeshVao(warmCommaMesh.data, warmCommaMesh.vertCount);
      gl.useProgram(commaP.prog);
      gl.uniform2f(commaP.u.uSize, 2, 2);
      gl.uniform2f(commaP.u.uCenter, 1, 1);
      gl.uniform1f(commaP.u.uRpx, 1);
      gl.uniform1f(commaP.u.uDpr, 1);
      setChartUniforms(commaP.u, warmG);
      gl.uniform4f(commaP.u.uColor, 0, 0.4, 0.7, 1);
      bindCommaInstAttrib(warmCommaSlot, instVbo, 0);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, warmCommaSlot.vertCount, 1);
      gl.deleteVertexArray(warmCommaSlot.vao);
      gl.deleteBuffer(warmCommaSlot.vbo);
    }

    coneBuf.fill(0, 0, CONE_FLOATS);
    coneBuf[0] = 1; coneBuf[1] = 1; coneBuf[2] = 2; coneBuf[3] = 0.5;
    coneBuf[4] = 0.5; coneBuf[5] = 0.5; coneBuf[6] = 0.5; coneBuf[7] = 1;
    coneBuf[8] = 0.1; coneBuf[9] = 0.1; coneBuf[10] = 0.1; coneBuf[11] = 1;
    coneBuf[12] = 3; coneBuf[13] = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, coneBuf.subarray(0, CONE_FLOATS));
    gl.useProgram(coneP.prog);
    gl.bindVertexArray(coneVao);
    gl.uniform2f(coneP.u.uSize, 2, 2);
    gl.uniform2f(coneP.u.uCenter, 1, 1);
    gl.uniform1f(coneP.u.uRpx, 1);
    gl.uniform1f(coneP.u.uDpr, 1);
    if (coneP.u.uClipRim) gl.uniform1f(coneP.u.uClipRim, 1);
    setChartUniforms(coneP.u, warmG);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);

    lineBuf.fill(0, 0, LINE_FLOATS);
    lineBuf[0] = 1; lineBuf[3] = 0.65;
    lineBuf[4] = 0; lineBuf[5] = 0; lineBuf[6] = 2; lineBuf[7] = 2;
    lineBuf[8] = 0.5; lineBuf[9] = 0.5; lineBuf[10] = 0.5; lineBuf[11] = 0.5;
    lineBuf[15] = 1;
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, lineBuf.subarray(0, LINE_FLOATS));
    gl.useProgram(lineP.prog);
    gl.bindVertexArray(lineStripVao);
    gl.uniform2f(lineP.u.uSize, 2, 2);
    gl.uniform2f(lineP.u.uCenter, 1, 1);
    gl.uniform1f(lineP.u.uRpx, 1);
    gl.uniform1f(lineP.u.uDpr, 1);
    if (lineP.u.uArcStrip) gl.uniform1f(lineP.u.uArcStrip, 1.0);
    setChartUniforms(lineP.u, warmG);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, LINE_STRIP_VERTS, 1);
    gl.bindVertexArray(lineVao);
    if (lineP.u.uArcStrip) gl.uniform1f(lineP.u.uArcStrip, 0.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
    weaveBuf[0] = 1; weaveBuf[1] = 0; weaveBuf[2] = 0; weaveBuf[3] = 0.03;
    weaveBuf[4] = 0; weaveBuf[5] = 3.14; weaveBuf[6] = 0; weaveBuf[7] = 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, weaveBuf.subarray(0, WEAVE_FLOATS));
    gl.useProgram(weaveP.prog);
    gl.bindVertexArray(weaveVao);
    gl.uniform2f(weaveP.u.uSize, 2, 2);
    gl.uniform2f(weaveP.u.uCenter, 1, 1);
    gl.uniform1f(weaveP.u.uRpx, 1);
    gl.uniform1f(weaveP.u.uDpr, 1);
    gl.uniform1f(weaveP.u.uHalfMul, 1);
    gl.uniform1f(weaveP.u.uHalfAdd, 0);
    gl.uniform4f(weaveP.u.uColor, 0, 0.4, 0.7, 1);
    setChartUniforms(weaveP.u, warmG);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, WEAVE_VERTS, 1);
    kagomeVtxBuf[0] = 0; kagomeVtxBuf[1] = 0; kagomeVtxBuf[2] = 1;
    kagomeVtxBuf[3] = 2; kagomeVtxBuf[4] = 0; kagomeVtxBuf[5] = 1;
    kagomeVtxBuf[6] = 1; kagomeVtxBuf[7] = 2; kagomeVtxBuf[8] = 1;
    gl.bindBuffer(gl.ARRAY_BUFFER, kagomeVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, kagomeVtxBuf.subarray(0, 9));
    gl.useProgram(kagomePolyP.prog);
    gl.bindVertexArray(kagomeVao);
    gl.uniform2f(kagomePolyP.u.uSize, 2, 2);
    gl.uniform2f(kagomePolyP.u.uCenter, 1, 1);
    gl.uniform1f(kagomePolyP.u.uRpx, 1);
    gl.uniform1f(kagomePolyP.u.uDpr, 1);
    gl.uniform4f(kagomePolyP.u.uColor, 0, 0.4, 0.7, 1);
    setChartUniforms(kagomePolyP.u, warmG);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const warmMotion = { X: { k: 0, br: 0, bi: 0 }, gate: 0, frameT: 1 / 60, lattice: null };
    for (const ch of ['uhp', 'klein']) {
      runChartBlurPass(warmSlot.sharpTex, warmSlot.tmpFbo, 2, 2, {
        G: chartGeom(ch, 2, 2, 0), gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0,
      });
    }
    runFastDiscBlurPass(warmSlot.sharpTex, warmSlot.tmpFbo, 2, 2, {
      G: warmG, gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0,
    });
    runFastPlaneBlurPass(warmSlot.sharpTex, warmSlot.tmpFbo, 2, 2, {
      G: warmG, gW: 2, gH: 2, scalePx: 1, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0,
    });
    // Warm Pass-2 / screen-format Metal PSOs into default framebuffer (1x1 scissor) so first live frame/drag never stalls.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, 2, 2);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);
    gl.disable(gl.BLEND);
    gl.useProgram(groundP.prog);
    gl.bindVertexArray(emptyVao);
    gl.uniform2f(groundP.u.uSize, 2, 2);
    gl.uniform2f(groundP.u.uInvPxScale, 1, 1);
    gl.uniform2f(groundP.u.uCenter, 1, 1);
    gl.uniform1f(groundP.u.uRpx, 1);
    gl.uniform1f(groundP.u.uDpr, 1);
    if (groundP.u.uOpaqueRim !== undefined && groundP.u.uOpaqueRim !== null) gl.uniform1f(groundP.u.uOpaqueRim, 0);
    gl.uniform3f(groundP.u.uGround, 0.05, 0.07, 0.07);
    setChartUniforms(groundP.u, warmG);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const uhpWarmG = chartGeom('uhp', 2, 2, 0);
    runChartBlurPass(warmSlot.sharpTex, null, 2, 2, {
      G: uhpWarmG, gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0, dstLinear: 1, scissor1x1: true,
    });
    runFastDiscBlurPass(warmSlot.sharpTex, null, 2, 2, {
      G: warmG, gW: 2, gH: 2, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0, dstLinear: 1, scissor1x1: true,
    });
    runFastPlaneBlurPass(warmSlot.sharpTex, null, 2, 2, {
      G: warmG, gW: 2, gH: 2, scalePx: 1, motion: warmMotion, tau0: 0, tau1: 0, taps: 4, srcFlipY: 0, dstLinear: 1, scissor1x1: true,
    });
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    programsWarmed = true;
  }

  try {
    initResources();
  } catch {
    glCanvas.remove();
    return null;
  }

  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    ready = false;
    active = false;
    sharpAnchorSlot = null;
    sharpAnchorMeta = null;
    resetPixelProbe();
    gpuTimer.onContextLost();
    glCanvas.style.visibility = 'hidden';
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    resetPixelProbe();
    gpuTimer.resetTimer();
    try { initResources(); } catch { ready = false; }
  });

  function recycleStrip(slot) {
    if (!slot) return;
    if (stripPool.length < 512) stripPool.push(slot);
    else {
      if (slot.vao) gl.deleteVertexArray(slot.vao);
      if (slot.vbo) gl.deleteBuffer(slot.vbo);
    }
  }

  function recyclePolyCache() {
    for (const entry of polyCache.values()) {
      recycleStrip(entry.tiny);
      recycleStrip(entry.mid);
      recycleStrip(entry.lo);
      recycleStrip(entry.hi);
    }
    polyCache.clear();
    for (const entry of fillPolyCache.values()) {
      if (entry.slot) {
        gl.deleteVertexArray(entry.slot.vao);
        gl.deleteBuffer(entry.slot.vbo);
      }
    }
    fillPolyCache.clear();
  }

  function createStripVao(poly) {
    const { data, vertCount } = buildStripData(poly);
    let slot = stripPool.pop();
    if (!slot) {
      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const stride = 48;
      for (let k = 0; k < 4; k++) {
        gl.enableVertexAttribArray(k);
        gl.vertexAttribPointer(k, 3, gl.FLOAT, false, stride, k * 12);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
      for (let k = 0; k < 3; k++) {
        gl.enableVertexAttribArray(4 + k);
        gl.vertexAttribPointer(4 + k, 3, gl.FLOAT, false, 36, k * 12);
        gl.vertexAttribDivisor(4 + k, 1);
      }
      gl.bindVertexArray(null);
      slot = { vao, vbo, capBytes: 0, vertCount: 0, boundVbo: instVbo, boundOff: 0 };
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.vbo);
    if (data.byteLength > slot.capBytes) {
      slot.capBytes = Math.max(data.byteLength, slot.capBytes ? slot.capBytes * 2 : 0);
      gl.bufferData(gl.ARRAY_BUFFER, slot.capBytes, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    slot.vertCount = vertCount;
    return slot;
  }

  function bindInstAttrib(slot, targetVbo, targetOff) {
    gl.bindVertexArray(slot.vao);
    if (slot.boundVbo !== targetVbo || slot.boundOff !== targetOff) {
      gl.bindBuffer(gl.ARRAY_BUFFER, targetVbo);
      for (let k = 0; k < 3; k++) {
        gl.vertexAttribPointer(4 + k, 3, gl.FLOAT, false, 36, targetOff + k * 12);
      }
      slot.boundVbo = targetVbo;
      slot.boundOff = targetOff;
    }
  }

  function bindCommaInstAttrib(slot, targetVbo, targetOff) {
    gl.bindVertexArray(slot.vao);
    if (slot.boundVbo !== targetVbo || slot.boundOff !== targetOff) {
      gl.bindBuffer(gl.ARRAY_BUFFER, targetVbo);
      for (let k = 0; k < 3; k++) {
        gl.vertexAttribPointer(3 + k, 3, gl.FLOAT, false, 36, targetOff + k * 12);
      }
      slot.boundVbo = targetVbo;
      slot.boundOff = targetOff;
    }
  }

  function createCommaMeshVao(data, vertCount) {
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = 32;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(3 + k);
      gl.vertexAttribPointer(3 + k, 3, gl.FLOAT, false, 36, k * 12);
      gl.vertexAttribDivisor(3 + k, 1);
    }
    gl.bindVertexArray(null);
    return { vao, vbo, vertCount, boundVbo: instVbo, boundOff: 0 };
  }

  function getCommaEntry(polys, C, isHyp) {
    const frameKey = `${C[0].toFixed(6)},${C[1].toFixed(6)},${C[2].toFixed(6)},${C[3].toFixed(6)},${C[4].toFixed(6)},${C[5].toFixed(6)},${C[6].toFixed(6)},${C[7].toFixed(6)},${C[8].toFixed(6)}|${isHyp ? 1 : 0}`;
    let entry = commaCache.get(polys);
    if (entry && entry.frameKey === frameKey) return entry;
    if (entry) {
      if (entry.hi) { gl.deleteVertexArray(entry.hi.vao); gl.deleteBuffer(entry.hi.vbo); }
      if (entry.lo) { gl.deleteVertexArray(entry.lo.vao); gl.deleteBuffer(entry.lo.vbo); }
    }
    const hiMesh = buildCommaMeshData(polys, C, isHyp, true);
    const hi = hiMesh.vertCount > 0 ? createCommaMeshVao(hiMesh.data, hiMesh.vertCount) : null;
    let lo = null;
    if (isHyp) {
      const loMesh = buildCommaMeshData(polys, C, isHyp, false);
      lo = loMesh.vertCount > 0 ? createCommaMeshVao(loMesh.data, loMesh.vertCount) : null;
    }
    entry = { frameKey, hi, lo };
    commaCache.set(polys, entry);
    return entry;
  }

  function bindDotInstAttrib(targetVbo, targetOff) {
    gl.bindVertexArray(dotVao);
    if (dotBoundVbo !== targetVbo || dotBoundOff !== targetOff) {
      gl.bindBuffer(gl.ARRAY_BUFFER, targetVbo);
      for (let k = 0; k < 3; k++) {
        gl.vertexAttribPointer(1 + k, 3, gl.FLOAT, false, 36, targetOff + k * 12);
      }
      dotBoundVbo = targetVbo;
      dotBoundOff = targetOff;
    }
  }

  const POLY_CACHE_MAX = 64;

  function getPolyEntry(poly, isEuclid = false) {
    let entry = polyCache.get(poly);
    if (entry) {
      polyCache.delete(poly);
      polyCache.set(poly, entry);
      return entry;
    }
    while (polyCache.size >= POLY_CACHE_MAX) {
      const oldest = polyCache.entries().next().value;
      if (!oldest) break;
      polyCache.delete(oldest[0]);
      recycleStrip(oldest[1].tiny);
      recycleStrip(oldest[1].mid);
      recycleStrip(oldest[1].lo);
      recycleStrip(oldest[1].hi);
    }
    if (isCollapsedPoly(poly)) {
      const z0 = isEuclid ? 1 : Math.max(1, poly[0][2] || 1);
      const r0 = isEuclid ? 0 : Math.acosh(z0);
      entry = { collapsed: true, pt: poly[0], maxExtent: 0, maxR: r0, maxScaleMul: Math.exp(r0), sinhMaxR: Math.sinh(r0), expNegMaxR: Math.exp(-r0) };
      polyCache.set(poly, entry);
      return entry;
    }
    const lo = createStripVao(poly);
    let tiny = null;
    let mid = null;
    let hi = null;
    let hiFactor = 0;
    let maxExtent = 0;
    let maxR = 0;
    let maxScaleMul = 1;
    let sinhMaxR = 0;
    let expNegMaxR = 1;
    if (isEuclid) {
      for (let i = 0; i < poly.length; i++) {
        const r = Math.hypot(poly[i][0], poly[i][1]);
        if (r > maxExtent) maxExtent = r;
      }
      const sub = subdivideE2(poly);
      if (sub.sub) {
        hi = createStripVao(sub.pts);
        hiFactor = 1;
      }
    } else {
      const sub = subdivideH2(poly);
      let maxZ = sub.maxZ || 1;
      let sx = 0, sy = 0, sz = 0;
      for (let i = 0; i < poly.length; i++) {
        if (poly[i][2] > maxZ) maxZ = poly[i][2];
        sx += poly[i][0]; sy += poly[i][1]; sz += poly[i][2];
      }
      const mn = Math.sqrt(Math.max(1e-12, sz * sz - sx * sx - sy * sy));
      const centerPt = (!poly.open && mn > 1e-6) ? [sx / mn, sy / mn, sz / mn] : [0, 0, 1];
      maxR = Math.acosh(Math.max(1, maxZ));
      maxScaleMul = Math.exp(maxR);
      sinhMaxR = Math.sinh(maxR);
      expNegMaxR = 1 / maxScaleMul;
      maxExtent = 2.0 * maxZ;
      if (!poly.open && poly.length >= 24) {
        tiny = createStripVao(decimateClosedPoly(poly, 4));
        mid = createStripVao(decimateClosedPoly(poly, 2));
      }
      if (sub.sub) {
        hi = createStripVao(sub.pts);
        hiFactor = 2.0 * maxScaleMul * sub.maxDs;
      }
      entry = { collapsed: false, tiny, mid, lo, hi, hiFactor, maxExtent, maxR, maxScaleMul, sinhMaxR, expNegMaxR, centerPt };
      polyCache.set(poly, entry);
      return entry;
    }
    entry = { collapsed: false, tiny, mid, lo, hi, hiFactor, maxExtent, maxR, maxScaleMul, sinhMaxR, expNegMaxR, centerPt: [0, 0, 1] };
    polyCache.set(poly, entry);
    return entry;
  }

  function getFillPolyEntry(poly, isEuclid = false) {
    let entry = fillPolyCache.get(poly);
    if (entry) {
      fillPolyCache.delete(poly);
      fillPolyCache.set(poly, entry);
      return entry;
    }
    while (fillPolyCache.size >= POLY_CACHE_MAX) {
      const oldest = fillPolyCache.entries().next().value;
      if (!oldest) break;
      fillPolyCache.delete(oldest[0]);
      if (oldest[1].slot) {
        gl.deleteVertexArray(oldest[1].slot.vao);
        gl.deleteBuffer(oldest[1].slot.vbo);
      }
    }
    let maxExtent = 0, maxR = 0, maxScaleMul = 1, sinhMaxR = 0, expNegMaxR = 1;
    if (isEuclid) {
      for (let i = 0; i < poly.length; i++) {
        const r = Math.hypot(poly[i][0], poly[i][1]);
        if (r > maxExtent) maxExtent = r;
      }
    } else {
      let maxZ = 1;
      for (let i = 0; i < poly.length; i++) {
        if (poly[i][2] > maxZ) maxZ = poly[i][2];
      }
      maxR = Math.acosh(Math.max(1, maxZ));
      maxScaleMul = Math.exp(maxR);
      sinhMaxR = Math.sinh(maxR);
      expNegMaxR = 1 / maxScaleMul;
      maxExtent = 2.0 * maxZ;
    }
    const mesh = buildCommaMeshData([poly], ID3, !isEuclid, false);
    const slot = mesh.vertCount > 0 ? createCommaMeshVao(mesh.data, mesh.vertCount) : null;
    entry = { slot, maxExtent, maxR, maxScaleMul, sinhMaxR, expNegMaxR };
    fillPolyCache.set(poly, entry);
    return entry;
  }

  function ensureInstCap(count) {
    const need = count * 9;
    if (need <= instBuf.length) return;
    let next = instBuf.length;
    while (next < need) next *= 2;
    instBuf = new Float32Array(next);
    loInstBuf = new Float32Array(next);
    midInstBuf = new Float32Array(next);
    tinyInstBuf = new Float32Array(next);
    layerCtx.instBuf = instBuf;
    layerCtx.loInstBuf = loInstBuf;
    layerCtx.midInstBuf = midInstBuf;
    layerCtx.tinyInstBuf = tinyInstBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, instBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, loInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, loInstBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, midInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, midInstBuf.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, tinyInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, tinyInstBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureWeaveCap(count) {
    const need = count * WEAVE_FLOATS;
    if (need <= weaveBuf.length) return;
    let next = weaveBuf.length;
    while (next < need) next *= 2;
    weaveBuf = new Float32Array(next);
    layerCtx.weaveBuf = weaveBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, weaveInstVbo);
    gl.bufferData(gl.ARRAY_BUFFER, weaveBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureConeCap(count) {
    const need = count * CONE_FLOATS;
    if (need <= coneBuf.length) return;
    let next = coneBuf.length;
    while (next < need) next *= 2;
    coneBuf = new Float32Array(next);
    layerCtx.coneBuf = coneBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
    gl.bufferData(gl.ARRAY_BUFFER, coneBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureFunnelCap(count) {
    const need = count * 16;
    if (need <= funnelBuf.length) return;
    let next = funnelBuf.length;
    while (next < need) next *= 2;
    funnelBuf = new Float32Array(next);
    layerCtx.funnelBuf = funnelBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, funnelVbo);
    gl.bufferData(gl.ARRAY_BUFFER, funnelBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  // The lines are put in one at a time, and room is asked for before each: what is in the buffer already has to
  // come along when it grows. Until Fri 4 Dec 2026 it did not: in the one frame where the buffer grew, every line put
  // in before the growth was nothing, and only the last ones were drawn. They are the farthest, so a kaleidoscope of
  // many lines opened with its mirrors drawn in a band by the rim and nowhere else, and was right from the next
  // frame on (his note of that day, of *732: "there are some uncomfortably bright white lines on the corners, on the
  // sides of the disc ... And the rest is gray. But when I move once, everything becomes white. So there's a bug in
  // the original placement"). The same held for the flat strips below (ensureFlatCap).
  function ensureLineCap(count) {
    const need = count * LINE_FLOATS;
    if (need <= lineBuf.length) return;
    let next = lineBuf.length;
    while (next < need) next *= 2;
    const grown = new Float32Array(next);
    grown.set(lineBuf);
    lineBuf = grown;
    layerCtx.lineBuf = lineBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, lineVbo);
    gl.bufferData(gl.ARRAY_BUFFER, lineBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureFlatCap(floatsNeeded) {
    if (floatsNeeded <= flatBuf.length) return;
    let next = flatBuf.length;
    while (next < floatsNeeded) next *= 2;
    const grown = new Float32Array(next);
    grown.set(flatBuf);                              // (filled a strip at a time, as the lines are: see ensureLineCap)
    flatBuf = grown;
    layerCtx.flatBuf = flatBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, flatVbo);
    gl.bufferData(gl.ARRAY_BUFFER, flatBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureKagomeCap(floatsNeeded) {
    if (floatsNeeded <= kagomeVtxBuf.length) return;
    let next = kagomeVtxBuf.length;
    while (next < floatsNeeded) next *= 2;
    kagomeVtxBuf = new Float32Array(next);
    layerCtx.kagomeVtxBuf = kagomeVtxBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, kagomeVbo);
    gl.bufferData(gl.ARRAY_BUFFER, kagomeVtxBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom = 1) {
    let G = chartGeom(chart, W, H, uhpAngle, zoom);
    if (G.zoom === undefined) {
      const zm = clampPatZoom(zoom);
      if (zm !== 1) {
        const RpxBase = G.Rpx;
        const y0Base = G.y0;
        const SBase = G.S;
        const cyUhp = y0Base - SBase;
        const S = SBase * zm;
        const y0 = cyUhp + S;
        const zRpx = RpxBase * zm;
        const originScale = G.chartId === 1 ? S : G.chartId === 2 ? zRpx : zRpx / 2;
        G = { ...G, Rpx: zRpx, RpxBase, y0, y0Base, S, SBase, originScale, zoom: zm };
      }
    }
    if (cx !== undefined || cy !== undefined || Rpx !== undefined) {
      return {
        ...G,
        cx: cx ?? G.cx,
        cy: cy ?? G.cy,
        Rpx: Rpx ?? G.Rpx,
      };
    }
    return G;
  }

  function drawFrame(args) {
    if (!ready || lost) return false;
    const {
      W, H, dpr, cx, cy, Rpx, scaleE = 1, kind = 'H', ground, edge, dark, ribbon, collar, byF, rims, colors, selC, selK = null, n,
      motion = null, cones = null, mark = null, ink = null, mirrorInk = null, funnels = null, orders = null, frames = null, markUnit = null,
      lines = null, segs = null, glides = null, ideal = null,
      weave = null, woven = false, gap = 0.5, levelGap = 0, commas = null,
      chart = 'disc', uhpAngle = 0, zoom = 1, lod = 0, drsTier = 0, sceneR = 0,
    } = args;
    const isEuclid = kind === 'E';
    const G = resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom);
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
      glCanvas.width = wPx;
      glCanvas.height = hPx;
    }
    ensureDrsPools(wPx, hPx, dpr);
    if (!active) {
      glCanvas.style.visibility = '';
      active = true;
    }
    if (lastKind !== kind) {
      recyclePolyCache();
      lastKind = kind;
    }
    lastCollarRef = collar;

    const tierIdx = drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : 0;
    const chartScale = isEuclid ? scaleE : (G.chartId === 1 ? G.S : G.Rpx);
    const useFastBlur = !!flag('blur.fast') && (!motion || !(motion.gate > 0));
    const useChartBlur = !isEuclid && G.chartId !== 0;
    const blurCapable = useChartBlur
      ? !!flowChartP
      : (useFastBlur ? !!(flowDiscFastP && flowPlaneFastP) : !!(flowBlur && flowBlur.isReady()));
    const rawTravel = motion && motion.open > 0
      ? (isEuclid ? eMaxTravelPx(motion.X, motion.open, W, H, G.cx, G.cy, scaleE) : psuMaxTravel(motion.X, motion.open) * chartScale)
      : 0;
    let useBlur = !!(motion && motion.open > 0 && blurCapable && rawTravel >= 0.75);
    const travel = useBlur && !isEuclid && G.chartId === 1
      ? Math.max(rawTravel, uhpMaxTravelPx(G, W, H, motion.X, motion.open))
      : rawTravel;
    const blurRamp = useBlur ? blurOnsetRamp(travel) : 0;
    if (blurRamp <= 0.02) useBlur = false;
    const blurMotion = useBlur && blurRamp < 1 ? { ...motion, open: motion.open * blurRamp } : motion;
    const effTravel = travel * blurRamp;
    const useSlotBlur = useBlur && (useChartBlur || useFastBlur);
    const useCaptureSharp = !!(
      !useBlur && args.captureSharp && !isEuclid && (G.chartId === 0 || G.chartId === 2)
      && (G.chartId === 0 ? !!flowDiscFastP : !!flowChartP)
    );

    let targetW = wPx;
    let targetH = hPx;
    let sharpDrsSlot = null;
    if (useBlur) {
      if (!useSlotBlur) {
        const sz = flowBlur.beginSharpTier(tierIdx);
        if (sz) { targetW = sz.w; targetH = sz.h; }
        else flowBlur.beginSharp(wPx, hPx);
      } else {
        const slot = chartSlots[tierIdx] || chartSlots[0];
        const s = beginChartSharp(wPx, hPx, slot);
        targetW = s.w; targetH = s.h;
      }
    } else if (useCaptureSharp) {
      const slot = chartSlots[0];
      const s = beginChartSharp(wPx, hPx, slot);
      targetW = s.w; targetH = s.h;
    } else if (tierIdx > 0 && sharpScales[tierIdx] < 1 && sharpDrsSlots[tierIdx]) {
      sharpDrsSlot = sharpDrsSlots[tierIdx];
      targetW = sharpDrsSlot.w;
      targetH = sharpDrsSlot.h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, sharpDrsSlot.sharpFbo);
      gl.viewport(0, 0, targetW, targetH);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    const sharpLinear = !!((useSlotBlur || useCaptureSharp) && activeChartSlot && activeChartSlot.sharpSrgb);
    const fboDpr = dpr * (targetW / wPx);
    const chartRpx = isEuclid ? scaleE : G.Rpx;
    const useCull = !!flag('chain.cull');
    sceneParams.W = W;
    sceneParams.H = H;
    sceneParams.targetW = targetW;
    sceneParams.targetH = targetH;
    sceneParams.fboDpr = fboDpr;
    sceneParams.G = G;
    sceneParams.isEuclid = isEuclid;
    sceneParams.sharpLinear = sharpLinear;
    sceneParams.ground = ground;
    sceneParams.edge = edge;
    sceneParams.dark = dark;
    sceneParams.ribbon = ribbon;
    sceneParams.collar = collar;
    sceneParams.byF = byF;
    sceneParams.rims = rims;
    sceneParams.colors = colors;
    sceneParams.selC = selC;
    sceneParams.selK = selK;
    sceneParams.n = n;
    sceneParams.cones = cones;
    sceneParams.mark = mark;
    sceneParams.ink = ink;
    sceneParams.mirrorInk = mirrorInk;
    sceneParams.funnels = funnels;
    sceneParams.orders = orders;
    sceneParams.frames = frames;
    sceneParams.markUnit = markUnit;
    sceneParams.lines = lines;
    sceneParams.segs = segs;
    sceneParams.glides = glides;
    sceneParams.ideal = ideal;
    sceneParams.weave = weave;
    sceneParams.woven = woven;
    sceneParams.gap = gap;
    sceneParams.levelGap = levelGap;
    sceneParams.commas = commas;
    sceneParams.scaleE = scaleE;
    sceneParams.zoom = zoom;
    sceneParams.lod = lod;
    sceneParams.sceneR = sceneR;
    sceneParams.useBlur = useBlur;
    sceneParams.travel = travel;
    sceneParams.drawGround = true;
    sceneParams.drawCones = true;
    sceneParams.drawLines = true;
    sceneParams.useCull = useCull;
    const sceneRes = renderSceneContent(layerCtx, sceneParams);
    lastDrewCones = sceneRes.drewCones;
    lastDrewLines = sceneRes.drewLines;
    lastDrewSegs = sceneRes.drewSegs;
    lastDrewIdeal = sceneRes.drewIdeal;
    lastDrewOverlay = true;

    let savedAnchor = false;
    if (useBlur) {
      let info;
      if (!useSlotBlur) {
        info = flowBlur.applyBlur({
          kind: isEuclid ? 'E' : 'H',
          gW: W,
          gH: H,
          cxL: G.cx,
          cyL: G.cy,
          scalePx: chartRpx,
          dstW: wPx,
          dstH: hPx,
          motion: blurMotion,
        });
      } else {
        info = applyFastBlur({ isEuclid, G, gW: W, gH: H, scalePx: chartRpx, dstW: wPx, dstH: hPx, dpr, motion: blurMotion, travelPx: effTravel });
        if (!isEuclid && (G.chartId === 0 || G.chartId === 2) && activeChartSlot && activeChartSlot.sharpTex) {
          savedAnchor = true;
        }
      }
      lastBlurActive = true;
      lastBlurPasses = info && info.passes ? info.passes : (motion.passes === 1 ? 1 : 2);
      lastBlurJitter = !!(info && info.jitter);
      lastBlurTaps = info && info.taps ? info.taps : (motion.taps || 12);
      lastBlurEffectiveTaps = info && (info.effectiveTaps || info.effective) ? (info.effectiveTaps || info.effective) : lastBlurTaps;
    } else if (useCaptureSharp && activeChartSlot && activeChartSlot.sharpTex) {
      const s = activeChartSlot;
      const runPass = G.chartId === 0 ? runFastDiscBlurPass : runChartBlurPass;
      runPass(s.sharpTex, null, wPx, hPx, {
        G, gW: W, gH: H, motion: null, tau0: 0, tau1: 0, taps: 1,
        srcFlipY: 0, srcLinear: s.sharpSrgb ? 1 : 0, dstLinear: 0, dpr,
        reprojPsu: [1, 0, 0, 0], srcRect: [G.cx, H - G.cy, G.Rpx, 1],
      });
      gl.bindTexture(gl.TEXTURE_2D, null);
      savedAnchor = true;
      lastBlurActive = false;
      lastBlurPasses = 0;
      lastBlurTaps = 0;
      lastBlurEffectiveTaps = 0;
      lastBlurJitter = false;
    } else if (sharpDrsSlot) {
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sharpDrsSlot.sharpFbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.blitFramebuffer(0, 0, targetW, targetH, 0, 0, wPx, hPx, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      lastBlurActive = false;
      lastBlurPasses = 0;
      lastBlurTaps = 0;
      lastBlurEffectiveTaps = 0;
      lastBlurJitter = false;
    } else {
      lastBlurActive = false;
      lastBlurPasses = 0;
      lastBlurTaps = 0;
      lastBlurEffectiveTaps = 0;
      lastBlurJitter = false;
    }

    lastDrsScale = useBlur ? targetW / wPx : sharpDrsSlot ? sharpScales[tierIdx] : 1.0;
    lastPxPerCss = dpr * (targetW / wPx);
    if (savedAnchor) {
      sharpAnchorSlot = activeChartSlot;
      sharpAnchorMeta = {
        W, H, dpr, cx: G.cx, cy: G.cy, Rpx: G.Rpx, chartId: G.chartId, flipped: false,
        drewCones: lastDrewCones, drewLines: lastDrewLines, drewSegs: lastDrewSegs,
        drewIdeal: lastDrewIdeal, drewOverlay: lastDrewOverlay, drsScale: lastDrsScale, pxPerCss: lastPxPerCss,
      };
    } else {
      sharpAnchorSlot = null;
      sharpAnchorMeta = null;
    }

    gl.bindVertexArray(null);
    drewDefaultFboThisFrame = true;
    return true;
  }

  function ensureExternalTmp(w, h) {
    const rw = Math.max(2, w | 0);
    const rh = Math.max(2, h | 0);
    if (!externalTmpSlot) {
      externalTmpSlot = { fbo: gl.createFramebuffer(), tex: null, w: 0, h: 0, srgb: false };
    }
    if (externalTmpSlot.tex && externalTmpSlot.w === rw && externalTmpSlot.h === rh) return externalTmpSlot;
    if (externalTmpSlot.tex) gl.deleteTexture(externalTmpSlot.tex);
    externalTmpSlot.w = rw;
    externalTmpSlot.h = rh;
    const useSrgb = canRenderSrgbFbo();
    externalTmpSlot.tex = makeChartTex(rw, rh, useSrgb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, externalTmpSlot.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, externalTmpSlot.tex, 0);
    externalTmpSlot.srgb = useSrgb;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return externalTmpSlot;
  }

  const EMPTY_SET = new Set();

  function renderToFbo(targetFbo, width, height, opts = {}) {
    if (!ready || lost) return false;
    const rw = Math.max(2, width | 0);
    const rh = Math.max(2, height | 0);
    const W = Number.isFinite(opts.W) && opts.W > 0 ? opts.W : rw;
    const H = Number.isFinite(opts.H) && opts.H > 0 ? opts.H : rh;
    const fboDpr = Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr * (rw / Math.max(1e-6, W * opts.dpr)) : rw / W;
    const kind = opts.kind || 'H';
    const isEuclid = kind === 'E';
    const chart = opts.chart || 'disc';
    const uhpAngle = opts.uhpAngle || 0;
    const zoom = opts.zoom ?? 1;
    const scaleE = opts.scaleE ?? 1;
    const G = resolveChartGeom(chart, W, H, uhpAngle, opts.cx, opts.cy, opts.Rpx, zoom);
    const scOpt = opts.scene || null;
    const colors = opts.colors || [];
    const collar = opts.collar || NONE;
    const n = Number.isFinite(opts.n) ? opts.n : (collar.length || colors.length);
    let byF = opts.byF || null;
    if (!byF) {
      byF = Array.from({ length: n }, () => []);
      if (scOpt && scOpt.cones) {
        for (let i = 0; i < scOpt.cones.length; i++) {
          const c = scOpt.cones[i];
          if (c && c.f >= 0 && c.f < n) byF[c.f].push(c);
        }
      }
    }
    if (lastKind !== kind) {
      recyclePolyCache();
      lastKind = kind;
    }
    lastCollarRef = collar;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo || null);
    gl.viewport(0, 0, rw, rh);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    if (opts.clear !== false) {
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    sceneParams.W = W;
    sceneParams.H = H;
    sceneParams.targetW = rw;
    sceneParams.targetH = rh;
    sceneParams.fboDpr = fboDpr;
    sceneParams.G = G;
    sceneParams.isEuclid = isEuclid;
    sceneParams.sharpLinear = !!opts.srgb;
    sceneParams.ground = opts.ground || (opts.dark ? '#0c1211' : '#f3faf8');
    sceneParams.edge = opts.edge || (opts.dark ? '#111817' : '#1d1d24');
    sceneParams.dark = !!opts.dark;
    sceneParams.ribbon = opts.ribbon || 0.075;
    sceneParams.collar = collar;
    sceneParams.byF = byF;
    sceneParams.rims = opts.rims !== undefined ? opts.rims : (scOpt && scOpt.rims) || null;
    sceneParams.colors = colors;
    sceneParams.selC = opts.selC || EMPTY_SET;
    sceneParams.selK = opts.selK || null;
    sceneParams.n = n;
    sceneParams.cones = opts.cones !== undefined ? opts.cones : (scOpt && scOpt.cones) || null;
    sceneParams.mark = opts.mark || null;
    sceneParams.ink = opts.ink || null;
    sceneParams.mirrorInk = opts.mirrorInk || null;
    sceneParams.funnels = opts.funnels !== undefined ? opts.funnels : (scOpt && scOpt.funnels) || null;
    sceneParams.orders = opts.orders || null;
    sceneParams.frames = opts.frames || (opts.commas && opts.commas.frames) || null;
    sceneParams.markUnit = opts.markUnit || null;
    sceneParams.lines = opts.lines !== undefined ? opts.lines : (scOpt && scOpt.lines) || null;
    sceneParams.segs = opts.segs !== undefined ? opts.segs : (scOpt && scOpt.segs) || null;
    sceneParams.glides = opts.glides !== undefined ? opts.glides : (scOpt && scOpt.glides) || null;
    sceneParams.ideal = opts.ideal !== undefined ? opts.ideal : (scOpt && scOpt.ideal) || null;
    sceneParams.weave = opts.weave || null;
    sceneParams.woven = !!opts.woven;
    sceneParams.gap = opts.gap ?? 0.5;
    sceneParams.levelGap = opts.levelGap || 0;
    sceneParams.commas = opts.commas || null;
    sceneParams.scaleE = scaleE;
    sceneParams.zoom = isEuclid ? euclidBakeZoomOf(zoom, scaleE, opts.srgb, opts.clear) : zoom;
    sceneParams.lod = opts.lod || 0;
    sceneParams.sceneR = opts.sceneR || 0;
    sceneParams.useBlur = false;
    sceneParams.travel = 0;
    sceneParams.drawGround = opts.drawGround !== false;
    sceneParams.drawCones = !!opts.drawCones;
    sceneParams.drawLines = opts.drawLines !== false;
    sceneParams.useCull = opts.useCull !== false && !!flag('chain.cull');
    renderSceneContent(layerCtx, sceneParams);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return true;
  }

  function applyBlurToFbo(srcTex, dstFbo, width, height, opts = {}) {
    if (!ready || lost || !srcTex || !opts || !opts.motion || !(opts.motion.open > 0) || !width || !height) {
      return false;
    }
    const dstW = Math.max(2, width | 0);
    const dstH = Math.max(2, height | 0);
    const dpr = Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 1;
    const W = Number.isFinite(opts.W) && opts.W > 0 ? opts.W : dstW / dpr;
    const H = Number.isFinite(opts.H) && opts.H > 0 ? opts.H : dstH / dpr;
    const kind = opts.kind || 'H';
    const isEuclid = kind === 'E';
    const chart = opts.chart || 'disc';
    const uhpAngle = opts.uhpAngle || 0;
    const zoom = opts.zoom ?? 1;
    const scaleE = opts.scaleE ?? 1;
    const G = resolveChartGeom(chart, W, H, uhpAngle, opts.cx, opts.cy, opts.Rpx, zoom);
    const useChartBlur = !isEuclid && G.chartId !== 0;
    if (useChartBlur ? !flowChartP : !(flowDiscFastP && flowPlaneFastP)) return false;

    const motion = opts.motion;
    const scalePx = isEuclid ? scaleE : (G.chartId === 1 ? G.S : G.Rpx);
    const rawTravel = Number.isFinite(opts.travelPx)
      ? opts.travelPx
      : (isEuclid
        ? eMaxTravelPx(motion.X, motion.open, W, H, G.cx, G.cy, scalePx)
        : psuMaxTravel(motion.X, motion.open) * scalePx);
    const minTravel = Number.isFinite(opts.travelPx) ? 0.01 : 0.75;
    if (rawTravel < minTravel) return false;
    const travel = !isEuclid && G.chartId === 1
      ? Math.max(rawTravel, uhpMaxTravelPx(G, W, H, motion.X, motion.open))
      : rawTravel;

    const toScreen = !dstFbo && opts.activate !== false;
    if (toScreen) {
      if (glCanvas.width !== dstW || glCanvas.height !== dstH) {
        glCanvas.width = dstW;
        glCanvas.height = dstH;
      }
      if (!active) {
        glCanvas.style.visibility = '';
        active = true;
      }
    }

    const plan = blurPlanFor(motion, travel);
    const srcFlipY = opts.srcFlipY ? 1 : 0;
    const srcLinear = opts.srcLinear === undefined ? 1 : (opts.srcLinear ? 1 : 0);
    const dstLinear = opts.dstLinear ? 1 : 0;
    const reprojPsu = opts.reprojPsu || null;
    const srcRect = opts.srcRect || null;
    const runPass = useChartBlur ? runChartBlurPass : (isEuclid ? runFastPlaneBlurPass : runFastDiscBlurPass);

    if (plan.passes === 1) {
      runPass(srcTex, dstFbo || null, dstW, dstH, {
        G, gW: W, gH: H, scalePx, motion, tau0: 0, tau1: plan.openEff || motion.open, taps: plan.taps1,
        srcFlipY, srcLinear, dstLinear, dpr, jit: plan.jitter, reprojPsu, srcRect,
      });
    } else {
      const tmp = opts.tmpFbo && opts.tmpTex
        ? { fbo: opts.tmpFbo, tex: opts.tmpTex, w: opts.tmpW || dstW, h: opts.tmpH || dstH, srgb: opts.tmpLinear !== undefined ? !!opts.tmpLinear : true }
        : ensureExternalTmp(opts.tmpW || dstW, opts.tmpH || dstH);
      if (plan.tent) {
        const T = plan.tentT || motion.open;
        runPass(srcTex, tmp.fbo, tmp.w, tmp.h, {
          G, gW: W, gH: H, scalePx, motion, tau0: -0.5 * T, tau1: 0.5 * T, taps: plan.taps1,
          srcFlipY, srcLinear, dstLinear: tmp.srgb ? 1 : 0, dpr, reprojPsu, srcRect,
        });
        runPass(tmp.tex, dstFbo || null, dstW, dstH, {
          G, gW: W, gH: H, scalePx, motion, tau0: 0, tau1: T, taps: plan.taps2,
          srcFlipY: 0, srcLinear: tmp.srgb ? 1 : 0, dstLinear, dpr,
        });
      } else {
        const half = motion.open / (2 * plan.taps1);
        runPass(srcTex, tmp.fbo, tmp.w, tmp.h, {
          G, gW: W, gH: H, scalePx, motion, tau0: 0, tau1: motion.open, taps: plan.taps1,
          srcFlipY, srcLinear, dstLinear: tmp.srgb ? 1 : 0, dpr, reprojPsu, srcRect,
        });
        runPass(tmp.tex, dstFbo || null, dstW, dstH, {
          G, gW: W, gH: H, scalePx, motion, tau0: -half, tau1: half, taps: plan.taps2,
          srcFlipY: 0, srcLinear: tmp.srgb ? 1 : 0, dstLinear, dpr,
        });
      }
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    const outTaps = plan.passes === 1 ? plan.taps1 : (plan.tent ? plan.taps2 : plan.taps1);
    const outEffectiveTaps = plan.passes === 1 ? plan.taps1 : (plan.taps1 * plan.taps2);
    const outJitter = !!(plan.passes === 1 && plan.jitter);
    if (toScreen) {
      drewDefaultFboThisFrame = true;
      lastArgs = null;
      lastSphereArgs = null;
      sharpAnchorSlot = null;
      sharpAnchorMeta = null;
      lastBlurActive = true;
      lastBlurPasses = plan.passes;
      lastBlurJitter = outJitter;
      lastBlurTaps = outTaps;
      lastBlurEffectiveTaps = outEffectiveTaps;
      lastDrewCones = !!opts.drewCones;
      lastDrewLines = opts.drewLines !== false;
      lastDrewSegs = opts.drewSegs !== false;
      lastDrewIdeal = !!opts.drewIdeal;
      lastDrewOverlay = opts.drewOverlay !== false;
      lastDrsScale = opts.drsScale ?? 1.0;
      lastPxPerCss = opts.pxPerCss ?? dpr;
    }
    return {
      blurred: true,
      passes: plan.passes,
      taps: outTaps,
      blurTaps: outTaps,
      effective: outEffectiveTaps,
      effectiveTaps: outEffectiveTaps,
      jitter: outJitter,
    };
  }

  /** Upload a sharp 2D pattern canvas (Weave, 2222, Prints, Funnels) and run the WebGL2 flow blur. */
  function blurCanvas2D({ sourceCanvas, W, H, dpr, cx, cy, Rpx, scaleE, kind = 'H', chart = 'disc', uhpAngle = 0, zoom = 1, motion = null, patScale = 1.0 }) {
    sharpAnchorSlot = null;
    sharpAnchorMeta = null;
    const G = resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom);
    const useFastBlur = !!flag('blur.fast') && (!motion || !(motion.gate > 0));
    const useChartBlur = kind === 'H' && G.chartId !== 0;
    const blurCapable = useChartBlur
      ? !!flowChartP
      : (useFastBlur ? !!(flowDiscFastP && flowPlaneFastP) : !!(flowBlur && flowBlur.isReady()));
    if (!ready || lost || !blurCapable || !sourceCanvas || !motion || !(motion.open > 0) || !W || !H) {
      lastBlurActive = false;
      lastBlurTaps = 0;
      lastBlurEffectiveTaps = 0;
      lastBlurPasses = 0;
      lastBlurJitter = false;
      lastDrewCones = false;
      lastDrewLines = false;
      lastDrewSegs = false;
      lastDrewIdeal = false;
      lastDrewOverlay = false;
      lastDrsScale = 1.0;
      return false;
    }
    const scalePx = kind === 'E' ? scaleE : G.chartId === 1 ? G.S : G.Rpx;
    const rawTravel = kind === 'E'
      ? eMaxTravelPx(motion.X, motion.open, W, H, G.cx, G.cy, scalePx)
      : psuMaxTravel(motion.X, motion.open) * scalePx;
    if (rawTravel < 0.75) {
      lastBlurActive = false;
      lastBlurTaps = 0;
      lastBlurEffectiveTaps = 0;
      lastBlurPasses = 0;
      lastBlurJitter = false;
      lastDrewCones = false;
      lastDrewLines = false;
      lastDrewSegs = false;
      lastDrewIdeal = false;
      lastDrewOverlay = false;
      lastDrsScale = 1.0;
      return false;
    }
    const travel = kind === 'H' && G.chartId === 1
      ? Math.max(rawTravel, uhpMaxTravelPx(G, W, H, motion.X, motion.open))
      : rawTravel;
    const ramp2d = blurOnsetRamp(travel);
    if (ramp2d <= 0.02) {
      lastBlurActive = false;
      lastBlurTaps = 0;
      lastBlurEffectiveTaps = 0;
      lastBlurPasses = 0;
      lastBlurJitter = false;
      lastDrewCones = false;
      lastDrewLines = false;
      lastDrewSegs = false;
      lastDrewIdeal = false;
      lastDrewOverlay = false;
      lastDrsScale = 1.0;
      return false;
    }
    const motion2d = ramp2d < 1 ? { ...motion, open: motion.open * ramp2d } : motion;
    const effTravel2d = travel * ramp2d;
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
      glCanvas.width = wPx;
      glCanvas.height = hPx;
    }
    ensureDrsPools(wPx, hPx, dpr);
    if (!active) {
      glCanvas.style.visibility = '';
      active = true;
    }
    let info;
    if (useChartBlur || useFastBlur) {
      if (!uploadChartCanvas(sourceCanvas)) {
        lastBlurActive = false;
        lastBlurTaps = 0;
        lastBlurEffectiveTaps = 0;
        lastBlurPasses = 0;
        lastBlurJitter = false;
        lastMarksInTex = true;
        lastDrewCones = false;
        lastDrewLines = false;
        lastDrewSegs = false;
        lastDrewIdeal = false;
        lastDrewOverlay = false;
        lastDrsScale = 1.0;
        return false;
      }
      info = applyFastBlur({ isEuclid: kind === 'E', G, gW: W, gH: H, scalePx: kind === 'E' ? scaleE : G.Rpx, dstW: wPx, dstH: hPx, dpr, motion: motion2d, travelPx: effTravel2d });
    } else {
      if (!flowBlur.uploadCanvas(sourceCanvas)) {
        lastBlurActive = false;
        lastBlurTaps = 0;
        lastBlurEffectiveTaps = 0;
        lastBlurPasses = 0;
        lastBlurJitter = false;
        lastMarksInTex = true;
        lastDrewCones = false;
        lastDrewLines = false;
        lastDrewSegs = false;
        lastDrewIdeal = false;
        lastDrewOverlay = false;
        lastDrsScale = 1.0;
        return false;
      }
      info = flowBlur.applyBlur({
        kind,
        gW: W,
        gH: H,
        cxL: G.cx,
        cyL: G.cy,
        scalePx: kind === 'E' ? scaleE : G.Rpx,
        dstW: wPx,
        dstH: hPx,
        motion: motion2d,
      });
    }
    lastArgs = null;
    lastBlurActive = true;
    lastBlurPasses = info && info.passes ? info.passes : (motion.passes === 1 ? 1 : 2);
    lastBlurJitter = !!(info && info.jitter);
    lastBlurTaps = info && info.taps ? info.taps : (motion.taps || 12);
    lastBlurEffectiveTaps = info && (info.effectiveTaps || info.effective) ? (info.effectiveTaps || info.effective) : lastBlurTaps;
    lastDrewCones = true;
    lastDrewLines = false;
    lastDrewSegs = false;
    lastDrewIdeal = false;
    lastDrewOverlay = false;
    lastDrsScale = patScale;
    lastPxPerCss = sourceCanvas.width / Math.max(1, W);
    drewDefaultFboThisFrame = true;
    return true;
  }

  return {
    canvas: glCanvas,
    isReady: () => ready && !lost,
    isActive: () => active,
    getGL: () => (ready && !lost ? gl : null),
    getEmptyVao: () => (ready && !lost ? emptyVao : null),
    prewarmAll(wPx = 0, hPx = 0, dpr = poolDpr) {
      if (!ready || lost) return false;
      if (!programsWarmed) prewarmPrograms();
      if (wPx >= 2 && hPx >= 2) ensureDrsPools(wPx, hPx, dpr);
      return true;
    },
    getBlurTarget(wPx, hPx, drsTier = 0, dpr = poolDpr) {
      if (!ready || lost || !(wPx >= 2 && hPx >= 2)) return null;
      ensureDrsPools(wPx, hPx, dpr);
      const tierIdx = drsTier >= 2 ? 2 : drsTier >= 1 ? 1 : 0;
      return chartSlots[tierIdx] || chartSlots[0] || null;
    },
    renderToFbo,
    applyBlurToFbo,
    blurInfo: () => ({
      blurActive: lastBlurActive,
      blurTaps: lastBlurTaps,
      effectiveTaps: lastBlurEffectiveTaps,
      blurPasses: lastBlurPasses,
      passes: lastBlurPasses,
      blurJitter: lastBlurActive && lastBlurPasses === 1 && lastBlurJitter,
      jitter: lastBlurActive && lastBlurPasses === 1 && lastBlurJitter,
      marksInTex: lastMarksInTex,
      drewCones: lastDrewCones,
      drewLines: lastDrewLines,
      drewSegs: lastDrewSegs,
      drewIdeal: lastDrewIdeal,
      drewOverlay: lastDrewOverlay,
      drsScale: lastDrsScale,
      pxPerCss: lastPxPerCss,
      sphereFaceSize: lastSphereFaceSize,
    }),
    setVisible(on) {
      const want = !!on;
      if (!want) {
        lastArgs = null;
        lastSphereArgs = null;
        lastSphereFaceSize = 0;
        sharpAnchorSlot = null;
        sharpAnchorMeta = null;
        lastBlurActive = false;
        lastBlurTaps = 0;
        lastBlurEffectiveTaps = 0;
        lastBlurPasses = 0;
        lastBlurJitter = false;
        lastMarksInTex = true;
        lastDrewCones = false;
        lastDrewLines = false;
        lastDrewSegs = false;
        lastDrewIdeal = false;
        lastDrewOverlay = false;
        lastDrsScale = 1.0;
      }
      if (active === want) return;
      active = want;
      glCanvas.style.visibility = want ? '' : 'hidden';
    },
    hasSharpAnchor: () => !!(ready && !lost && sharpAnchorSlot && sharpAnchorSlot.sharpTex && sharpAnchorMeta),
    invalidateSharpAnchor() {
      sharpAnchorSlot = null;
      sharpAnchorMeta = null;
    },
    /** Reproject the cached sharp Disc/Klein anchor texture by an exact PSU(1,1) motion (+ optional zoom rect) and optional motion blur. */
    reproject({ W, H, dpr, cx, cy, Rpx, chart = 'disc', uhpAngle = 0, zoom = 1, motion = null, reprojPsu = null }) {
      if (!ready || lost || !sharpAnchorSlot || !sharpAnchorSlot.sharpTex || !sharpAnchorMeta || !reprojPsu || !W || !H) {
        return false;
      }
      const meta = sharpAnchorMeta;
      if (meta.W !== W || meta.H !== H || meta.dpr !== dpr) return false;
      const G = resolveChartGeom(chart, W, H, uhpAngle, cx, cy, Rpx, zoom);
      if (G.chartId !== meta.chartId || (G.chartId !== 0 && G.chartId !== 2)) return false;
      if (G.chartId === 0 ? !flowDiscFastP : !flowChartP) return false;
      const wPx = Math.max(2, Math.round(W * dpr));
      const hPx = Math.max(2, Math.round(H * dpr));
      if (glCanvas.width !== wPx || glCanvas.height !== hPx) return false;
      if (!active) {
        glCanvas.style.visibility = '';
        active = true;
      }
      activeChartSlot = sharpAnchorSlot;
      chartSrcFlipped = !!meta.flipped;
      const srcRect = [meta.cx, H - meta.cy, meta.Rpx, 1.0];
      const useBlur = !!(motion && motion.open > 0 && (!motion.gate || motion.gate <= 0));
      const travel = useBlur ? psuMaxTravel(motion.X, motion.open) * G.Rpx : 0;
      gpuTimer.beginFrame(true);
      try {
        if (useBlur && travel >= 0.75) {
          const rRamp = blurOnsetRamp(travel);
          const rMotion = rRamp < 1 ? { ...motion, open: motion.open * rRamp } : motion;
          const info = applyFastBlur({
            isEuclid: false, G, gW: W, gH: H, scalePx: G.Rpx, dstW: wPx, dstH: hPx, dpr, motion: rMotion, travelPx: travel * rRamp, reprojPsu, srcRect,
          });
          if (!info) return false;
          lastBlurActive = true;
          lastBlurPasses = info.passes || (motion.passes === 1 ? 1 : 2);
          lastBlurJitter = !!info.jitter;
          lastBlurTaps = info.taps || (motion.taps || 12);
          lastBlurEffectiveTaps = (info.effectiveTaps || info.effective) || lastBlurTaps;
        } else {
          const runPass = G.chartId === 0 ? runFastDiscBlurPass : runChartBlurPass;
          runPass(sharpAnchorSlot.sharpTex, null, wPx, hPx, {
            G, gW: W, gH: H, motion: null, tau0: 0, tau1: 0, taps: 1,
            srcFlipY: chartSrcFlipped ? 1 : 0, srcLinear: sharpAnchorSlot.sharpSrgb ? 1 : 0, dstLinear: 0, dpr,
            reprojPsu, srcRect,
          });
          gl.bindVertexArray(null);
          gl.bindTexture(gl.TEXTURE_2D, null);
          lastBlurActive = false;
          lastBlurPasses = 0;
          lastBlurTaps = 0;
          lastBlurEffectiveTaps = 0;
          lastBlurJitter = false;
        }
      } finally {
        gpuTimer.endFrame();
      }
      lastDrewCones = meta.drewCones;
      lastDrewLines = meta.drewLines;
      lastDrewSegs = meta.drewSegs;
      lastDrewIdeal = meta.drewIdeal;
      lastDrewOverlay = meta.drewOverlay;
      lastDrsScale = meta.drsScale;
      lastPxPerCss = meta.pxPerCss;
      lastSphereFaceSize = 0;
      drewDefaultFboThisFrame = true;
      return true;
    },
    render(args) {
      lastSphereArgs = null;
      lastSphereFaceSize = 0;
      lastArgs = args;
      const isMoving = Boolean(args && args.motion && args.motion.open > 0);
      gpuTimer.beginFrame(isMoving);
      try {
        return drawFrame(args);
      } finally {
        gpuTimer.endFrame();
      }
    },
    renderSphere(args) {
      sharpAnchorSlot = null;
      sharpAnchorMeta = null;
      if (!ready || lost || !flag('sphere.gl') || !args || !args.W || !args.H) return false;
      if (!spherePass) spherePass = createSphereCubemapPass(gl, emptyVao);
      if (!spherePass) return false;
      const { W, H, dpr } = args;
      const wPx = Math.max(2, Math.round(W * dpr));
      const hPx = Math.max(2, Math.round(H * dpr));
      if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
        glCanvas.width = wPx;
        glCanvas.height = hPx;
      }
      if (!active) {
        glCanvas.style.visibility = '';
        active = true;
      }
      const lowTier = (knob('chain.blurPasses') || 2) === 1;
      const isMoving = Boolean(args && args.motion && args.motion.open > 0);
      gpuTimer.beginFrame(isMoving);
      let info = null;
      try {
        info = spherePass.render({ ...args, lowTier });
      } finally {
        gpuTimer.endFrame();
      }
      if (!info) return false;
      lastArgs = null;
      lastSphereArgs = args;
      lastSphereFaceSize = info.faceSize || (spherePass ? spherePass.faceSize : 0) || 0;
      lastBlurActive = !!info.blurActive;
      lastBlurPasses = info.blurPasses || 0;
      lastBlurTaps = info.blurTaps || 0;
      lastBlurEffectiveTaps = info.effectiveTaps || lastBlurTaps;
      lastBlurJitter = !!info.blurJitter;
      lastMarksInTex = info.marksInTex !== false;
      lastDrewCones = true;
      lastDrewLines = true;
      lastDrewSegs = true;
      lastDrewIdeal = false;
      lastDrewOverlay = true;
      lastDrsScale = 1.0;
      lastPxPerCss = dpr;
      drewDefaultFboThisFrame = true;
      return true;
    },
    prepare2DTargets(w, h, fullW = w, fullH = h, dpr = poolDpr, patSizes = null) {
      if (ready && !lost) {
        if (fullW >= 2 && fullH >= 2) ensureDrsPools(fullW, fullH, dpr);
        if (Array.isArray(patSizes) && patSizes.length) {
          if (flowBlur && flowBlur.prepareUploadSizes) flowBlur.prepareUploadSizes(patSizes);
          else if (flowBlur && flowBlur.prepareTargets && w >= 2 && h >= 2) flowBlur.prepareTargets(w, h);
          let idx = 0;
          for (let i = 0; i < patSizes.length; i++) {
            const pair = patSizes[i];
            if (!pair) continue;
            const sw = Math.round(pair[0]);
            const sh = Math.round(pair[1]);
            if (sw >= 2 && sh >= 2) {
              ensureChartSlot(chartUploadSlots, idx++, sw, sh, true, true);
            }
          }
        } else if (w >= 2 && h >= 2) {
          if (flowBlur && flowBlur.prepareUploadTiers) flowBlur.prepareUploadTiers(w, h, [1.0, 0.78, 0.60]);
          else if (flowBlur && flowBlur.prepareTargets) flowBlur.prepareTargets(w, h);
          const patScales = [1.0, 0.78, 0.60];
          for (let i = 0; i < patScales.length; i++) {
            ensureChartSlot(chartUploadSlots, i, Math.round(w * patScales[i]), Math.round(h * patScales[i]), true, true);
          }
        }
      }
    },
    blurCanvas2D(args) {
      lastSphereFaceSize = 0;
      const isMoving = Boolean(args && args.motion && args.motion.open > 0);
      gpuTimer.beginFrame(isMoving);
      try {
        return blurCanvas2D(args);
      } finally {
        gpuTimer.endFrame();
      }
    },
    beginGpuFrame: (isMoving = false) => gpuTimer.beginFrame(isMoving),
    endGpuFrame: () => gpuTimer.endFrame(),
    getGpuMetrics: () => gpuTimer.getMetrics(),
    resetGpuMonitor: () => gpuTimer.resetTimer(),
    warmSphereMarks: (args) => (spherePass && spherePass.warmMarks ? spherePass.warmMarks({ ...args, lowTier: (knob('chain.blurPasses') || 2) === 1 }) : false),
    kickPixelProbe,
    pollPixelProbe,
    hasPixelProbePending: () => Boolean(probePending[0] || probePending[1]),
    markDefaultFboDrawn: () => { drewDefaultFboThisFrame = true; },
    clearDefaultFboDrawn: () => { drewDefaultFboThisFrame = false; },
    redraw() {
      if (!active) return;
      if (lastSphereArgs && spherePass) {
        if (spherePass.render({ ...lastSphereArgs, motion: null, lowTier: (knob('chain.blurPasses') || 2) === 1 })) {
          drewDefaultFboThisFrame = true;
        }
        return;
      }
      if (lastArgs) drawFrame({ ...lastArgs, motion: null, lod: 0, drsTier: 0 });
    },
  };
}
