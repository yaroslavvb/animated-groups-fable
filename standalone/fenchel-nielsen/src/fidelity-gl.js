// fidelity-gl.js — WebGL2 2-pass downsample/reduce + async 2-slot PBO readback pipeline for fidelity.js.

import { QUAD_VS, DOWNSAMPLE_FS, REDUCE_FS, STATS_FS } from './fidelity-math.js';
import { linkProgram } from './gl-utils.js';

const DS_SIZE = 64;
const BLK_SIZE = 4;
const PBO_BYTES = BLK_SIZE * BLK_SIZE * 4; // 64 bytes

function safeGetParam(gl, pname) {
  try {
    return gl.getParameter(pname);
  } catch {
    return undefined;
  }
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

/**
 * Create the WebGL2 PBO readback pipeline controller used by `createFidelityTracker`.
 */
export function createFidelityGL({
  useSpatialStats = false,
  isQualityHint = () => false,
  getEpoch = () => 0,
  getPpt = () => null,
  onRedBytes = () => {},
  onStatsBytes = () => {},
} = {}) {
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

  function resetBatch(epoch = getEpoch()) {
    batchCount = 0;
    batchEpoch = epoch;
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
  }

  function snapshotBatchMeta() {
    return {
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
    };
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
    resetBatch();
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
      dsProg = linkProgram(gl, QUAD_VS, DOWNSAMPLE_FS, 'fidelity-ds');
      redProg = linkProgram(gl, QUAD_VS, REDUCE_FS, 'fidelity-red');
      if (useSpatialStats) statsProg = linkProgram(gl, QUAD_VS, STATS_FS, 'fidelity-stats');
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
      gl.bufferData(gl.PIXEL_PACK_BUFFER, PBO_BYTES, gl.STREAM_COPY || gl.STREAM_READ);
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
        gl.bufferData(gl.PIXEL_PACK_BUFFER, PBO_BYTES, gl.STREAM_COPY || gl.STREAM_READ);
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
    batchEpoch = getEpoch();
    return true;
  }

  function detachGL() {
    failedGl = null;
    disposeGL();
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

  function submitRedToPbo(g, meta, statsCurrIdx = -1, pboOpts = null) {
    const slot = pboWriteSlot;
    if (pboPending[slot]) return false;
    g.bindFramebuffer(g.FRAMEBUFFER, redTarget.fbo);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, pbos[slot]);
    g.readPixels(0, 0, BLK_SIZE, BLK_SIZE, g.RGBA, g.UNSIGNED_BYTE, 0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    syncs[slot] = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (statsCurrIdx >= 0 && !(pboOpts && pboOpts.skipStats)) submitStatsToPbo(g, statsCurrIdx, meta);
    if (!(pboOpts && pboOpts.flush === false) && typeof g.flush === 'function') g.flush();
    pboPending[slot] = true;
    pboSeq[slot] = nextPboSeq++;
    pboMeta[slot] = meta;
    pboWriteSlot = 1 - slot;
    return true;
  }

  function pollPendingPBOs(nowT, ringSlot) {
    if (!gpuReady || !glCtx) return;
    const g = glCtx;
    const curEpoch = getEpoch();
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
      g.bindBuffer(g.PIXEL_PACK_BUFFER, pbos[slot]);
      g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, readBuf);
      g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
      if (!meta || meta.epoch !== curEpoch) continue;
      onRedBytes(readBuf, meta, nowT, ringSlot);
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
        g.bindBuffer(g.PIXEL_PACK_BUFFER, statsPbos[s]);
        g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, statsReadBuf);
        g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
        if (!meta || meta.epoch !== curEpoch) continue;
        onStatsBytes(statsReadBuf, nowT, meta);
      }
    }
  }

  function sampleFrame(srcTex, wPx, hPx, opts, nowT, ringSlot, activeHint) {
    lastSampleAt = nowT;
    const deferReadback = Boolean(opts.deferReadback);
    if (!deferReadback) {
      pollPendingPBOs(nowT, ringSlot);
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

    const curEpoch = getEpoch();
    const curPpt = getPpt();
    let didMaxBlend = false;
    if (opts.skipCompare) {
      resetBatch(curEpoch);
    } else if (prevValid && (deferReadback || !pboPending[pboWriteSlot])) {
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
      const curMoving = Boolean(opts.moving);
      const curSliding = Boolean(opts.sliding);
      const curShuttering = Boolean(opts.shuttering);
      const maxBatchFrames = Number.isFinite(opts.maxBatchFrames)
        ? Math.max(1, Math.min(32, Math.round(opts.maxBatchFrames)))
        : 4;

      const pboOpts = {
        flush: opts.flushReadback ? true : (opts.flushPbo !== false),
        skipStats: Boolean(opts.skipStats),
      };
      if (deferReadback && batchCount > 0 && (
        curMoving !== batchMoving
        || curSliding !== batchSliding
        || curShuttering !== batchShuttering
        || curZooming !== batchZooming
        || (Math.abs(curSpeed - batchSpeedPx) > 64 && batchCount >= 4)
        || Boolean(activeHint)
        || batchEpoch !== curEpoch
      )) {
        if (batchEpoch === curEpoch && !pboPending[pboWriteSlot]) {
          submitRedToPbo(g, snapshotBatchMeta(), prevIdx, pboOpts);
        }
        resetBatch(curEpoch);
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
          if (activeHint && (!batchHint || isQualityHint(activeHint))) batchHint = activeHint;
          batchPpt = curPpt;
          batchDiscMask = curDiscMask;
          batchAspect = curAspect;
          batchIsHyperbolicDisc = curIsHypDisc;
        } else {
          batchCount = 1;
          batchEpoch = curEpoch;
          batchSpeedPx = curSpeed;
          batchFlowPx = curFlowPx;
          batchZooming = curZooming;
          batchMoving = curMoving;
          batchSliding = curSliding;
          batchShuttering = curShuttering;
          batchHint = activeHint;
          batchPpt = curPpt;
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
      if (redLocAspect !== null) g.uniform1f(redLocAspect, curAspect);
      if (redLocDiscMask !== null && typeof g.uniform3f === 'function') {
        g.uniform3f(
          redLocDiscMask,
          curDiscMask && Number.isFinite(curDiscMask[0]) ? curDiscMask[0] : 0,
          curDiscMask && Number.isFinite(curDiscMask[1]) ? curDiscMask[1] : 0,
          curDiscMask && Number.isFinite(curDiscMask[2]) ? curDiscMask[2] : 0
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
          epoch: curEpoch,
          speedPx: curSpeed,
          flowPx: curFlowPx,
          zooming: curZooming,
          moving: curMoving,
          sliding: curSliding,
          shuttering: curShuttering,
          causeHint: activeHint || 'visual-jump',
          ppt: curPpt,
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
          if (submitRedToPbo(g, snapshotBatchMeta(), currIdx, pboOpts)) {
            resetBatch(curEpoch);
          }
        }
      }
    }

    prevValid = true;
    dsWriteSlot = prevIdx;

    g.viewport(0, 0, wPx, hPx);
    g.activeTexture(g.TEXTURE0);
    g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.bindVertexArray(null);
    g.useProgram(null);
  }

  function pollReadback(t, ringSlot, opts = {}) {
    pollPendingPBOs(t, ringSlot);
    if (
      gpuReady
      && glCtx
      && batchCount > 0
      && !pboPending[pboWriteSlot]
      && (opts.flush || (opts.flushStale && t - lastSampleAt >= 32))
    ) {
      const g = glCtx;
      if (!(typeof g.isContextLost === 'function' && g.isContextLost())) {
        if (submitRedToPbo(g, snapshotBatchMeta(), 1 - dsWriteSlot)) {
          resetBatch(getEpoch());
        }
        g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
        g.bindFramebuffer(g.FRAMEBUFFER, null);
      }
    }
  }

  return {
    attachGL,
    detachGL,
    disposeGL,
    sampleFrame,
    pollReadback,
    onSuppress(epoch) {
      prevValid = false;
      resetBatch(epoch);
    },
    clearBatch() {
      resetBatch(getEpoch());
    },
    isGpuReady: () => gpuReady,
    hasPendingReadback: () => Boolean(pboPending[0] || pboPending[1] || statsPending[0] || statsPending[1] || batchCount > 0),
    hasPendingPbo: () => Boolean(pboPending[0] || pboPending[1] || statsPending[0] || statsPending[1]),
  };
}
