// fluid-gl-step.js — Simulation step, splat batching, fold LUT baking, and domain remap helpers for fluid-gl.js.

import { flag } from './flags.js';
import { knobDefs } from './knobs.js';
import {
  MAX_FLUID_WALLS,
  MAX_SPLAT_COPIES,
  MAX_BATCH_COPIES,
  MAX_BATCH_JETS,
} from './fluid-shaders-sim.js';
import { resolveViscosityTuning } from './fluid-quality.js';
import { toColMajor3, DEFAULT_E_SYMS } from './fluid-gl-programs.js';
import {
  anyCuspZoomed as anyCuspZoomedState,
  buildCuspPacing as buildCuspPacingState,
  isPureCuspWell,
} from './fluid-gl-cusps.js';

export function warmInitial2DPso(ctx, kindHint) {
  const { gl, emptyVao, dyeTmpFbo, dyeFbo, shutSharpFbo, shutTmpFbo, shutTmpSrgb, flowTapsBuf } = ctx;
  const flowFluidHP = ctx.flowFluidHP;
  const displayHFastP = ctx.displayHFastP;
  const remapP = ctx.remapP;
  // Warm up Apple Metal / ANGLE PSOs for FLOW_FLUID_H_FS, DISPLAY_H_FAST_FS, DISPLAY_E_FS, FLOW_PLANE_FAST_FS,
  // and REMAP_FS with 2x2 dummy draws so Safari/iPad never blocks compiling a Metal PSO on the first scroll or zoom.
  try {
    if (ctx.ensureShutFbos(2, 2)) {
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(emptyVao);
      if (remapP) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dyeTmpFbo.fbo);
        gl.viewport(0, 0, 2, 2);
        gl.useProgram(remapP.prog);
        if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) gl.uniform1i(remapP.u.uMode, 1);
        if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
        gl.uniform1i(remapP.u.uIsVel, 0);
        gl.uniform1i(remapP.u.uRes, 2);
        gl.uniform1i(remapP.u.uSrc, dyeFbo.read.attach(0));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (kindHint !== 'E' && flowFluidHP && displayHFastP) {
        gl.useProgram(flowFluidHP.prog);
        gl.uniform1i(flowFluidHP.u.uChart, 0);
        gl.uniform4f(flowFluidHP.u.uRect, 1, 1, 1, 0);
        gl.uniform4f(flowFluidHP.u.uUhp, 1, 1, 1, 0);
        gl.uniform2f(flowFluidHP.u.uCssSize, 2, 2);
        gl.uniform2f(flowFluidHP.u.uDstInv, 0.5, 0.5);
        if (flowFluidHP.u.uSrcScale !== undefined && flowFluidHP.u.uSrcScale !== null) gl.uniform2f(flowFluidHP.u.uSrcScale, 1, 1);
        gl.uniform1f(flowFluidHP.u.uDpr, 1);
        gl.uniform1f(flowFluidHP.u.uSrcFlipY, 0);
        gl.uniform1f(flowFluidHP.u.uSrcLinear, shutTmpSrgb ? 1 : 0);
        gl.uniform1f(flowFluidHP.u.uDstLinear, shutTmpSrgb ? 1 : 0);
        gl.uniform1f(flowFluidHP.u.uApplyRim, 0);
        gl.uniform1i(flowFluidHP.u.uTaps, 1);
        flowTapsBuf[0] = 1; flowTapsBuf[1] = 0; flowTapsBuf[2] = 0; flowTapsBuf[3] = 0;
        gl.uniform4fv(flowFluidHP.u.uTapsMat, flowTapsBuf);
        gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
        gl.uniform1i(flowFluidHP.u.uSrc, shutSharpFbo.attach(0));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
        gl.uniform1i(flowFluidHP.u.uSrc, shutTmpFbo.attach(0));
        gl.uniform1f(flowFluidHP.u.uSrcLinear, shutTmpSrgb ? 1 : 0);
        gl.uniform1f(flowFluidHP.u.uDstLinear, 0);
        gl.uniform1f(flowFluidHP.u.uApplyRim, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, 2, 2);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(0, 0, 1, 1);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.SCISSOR_TEST);
      }
      const fpFast = ctx.flowPlaneFastP;
      if (kindHint === 'E' && fpFast) {
        gl.useProgram(fpFast.prog);
        gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
        gl.viewport(0, 0, 2, 2);
        gl.uniform1i(fpFast.u.uSrc, shutSharpFbo.attach(0));
        if (fpFast.u.uCssSize) gl.uniform2f(fpFast.u.uCssSize, 2, 2);
        if (fpFast.u.uDstInv) gl.uniform2f(fpFast.u.uDstInv, 0.5, 0.5);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      ctx.setVp(0, 0);
    }
  } catch { /* ignore warmup errors on mock/minimal GL */ }
}

export function uploadWalls(ctx, walls) {
  const gl = ctx.gl;
  const wallBuf = ctx.wallBuf;
  const count = Math.min(MAX_FLUID_WALLS, walls ? walls.length : 0);
  wallBuf.fill(0);
  const stride0 = 0;
  const stride1 = MAX_FLUID_WALLS * 4;
  const stride2 = MAX_FLUID_WALLS * 8;
  const stride3 = MAX_FLUID_WALLS * 12;
  let minWz = Infinity;
  for (let i = 0; i < count; i++) {
    const wall = walls[i];
    const o = i * 4;
    const w = wall.w;
    const gInv = wall.gInv;
    if (w[2] < minWz) minWz = w[2];
    wallBuf[stride0 + o] = w[0];
    wallBuf[stride0 + o + 1] = w[1];
    wallBuf[stride0 + o + 2] = w[2];
    wallBuf[stride0 + o + 3] = wall.flip ? -1.0 : 1.0;

    wallBuf[stride1 + o] = gInv[0];
    wallBuf[stride1 + o + 1] = gInv[3];
    wallBuf[stride1 + o + 2] = gInv[6];
    wallBuf[stride1 + o + 3] = wall.colorSwap || 0;

    wallBuf[stride2 + o] = gInv[1];
    wallBuf[stride2 + o + 1] = gInv[4];
    wallBuf[stride2 + o + 2] = gInv[7];
    wallBuf[stride2 + o + 3] = 0.0;

    wallBuf[stride3 + o] = gInv[2];
    wallBuf[stride3 + o + 1] = gInv[5];
    wallBuf[stride3 + o + 2] = gInv[8];
    wallBuf[stride3 + o + 3] = 0.0;
  }
  ctx.inradiusCosh = count === 0
    ? 1e9
    : Math.max(1.0, Math.sqrt(0.5 * (1.0 + Math.max(1.0, minWz))) - 1e-3);
  gl.bindBuffer(gl.UNIFORM_BUFFER, ctx.wallUbo);
  gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ctx.wallUbo);
  gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  return count;
}

export function bakeFold(ctx, domain, { sim = true, dye = true } = {}) {
  const gl = ctx.gl;
  const bakeFoldP = ctx.bakeFoldP;
  const isE = domain.kind === 'E';
  const wallCount = isE ? 0 : Math.min(MAX_FLUID_WALLS, domain.walls ? domain.walls.length : 0);
  gl.useProgram(bakeFoldP.prog);
  ctx.setDomainModeUniforms(bakeFoldP.u);
  gl.uniform1i(bakeFoldP.u.uWallCount, wallCount);
  gl.uniform1i(bakeFoldP.u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  if (bakeFoldP.u.uInradiusCosh !== undefined && bakeFoldP.u.uInradiusCosh !== null) {
    gl.uniform1f(bakeFoldP.u.uInradiusCosh, ctx.inradiusCosh);
  }
  if (sim) {
    gl.uniform1i(bakeFoldP.u.uRes, ctx.SIM_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 1);
    ctx.blit(ctx.foldSimFbo.fbo, ctx.SIM_RES, ctx.SIM_RES);
  }
  if (dye) {
    gl.uniform1i(bakeFoldP.u.uRes, ctx.DYE_RES);
    gl.uniform1i(bakeFoldP.u.uIsVel, 0);
    ctx.blit(ctx.foldDyeFbo.fbo, ctx.DYE_RES, ctx.DYE_RES);
  }
}

export function runRemap(ctx, oldDomain, newDomain, remapM) {
  const gl = ctx.gl;
  const remapP = ctx.ensureRemapP();
  const oldWallCount = Math.min(MAX_FLUID_WALLS, oldDomain.walls ? oldDomain.walls.length : 0);
  const oldBox = ctx.domainBox(oldDomain);
  const newBox = ctx.domainBox(newDomain);
  const M = remapM || [1, 0, 0, 0, 1, 0, 0, 0, 1];
  gl.useProgram(remapP.prog);
  if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) {
    gl.uniform1i(remapP.u.uMode, 0);
  }
  gl.uniform1i(remapP.u.uWallCount, oldWallCount);
  gl.uniform1i(remapP.u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  if (remapP.u.uOldInradiusCosh !== undefined && remapP.u.uOldInradiusCosh !== null) {
    gl.uniform1f(remapP.u.uOldInradiusCosh, ctx.inradiusCosh);
  }
  if (remapP.u.uOldFoldDye !== undefined && remapP.u.uOldFoldDye !== null) {
    gl.uniform1i(remapP.u.uOldFoldDye, ctx.foldDyeFbo.attach(1));
  }
  gl.uniform2f(remapP.u.uNewDomCenter, newBox.cx, newBox.cy);
  gl.uniform2f(remapP.u.uNewDomHalf, newBox.hx, newBox.hy);
  gl.uniform2f(remapP.u.uOldDomCenter, oldBox.cx, oldBox.cy);
  gl.uniform2f(remapP.u.uOldDomHalf, oldBox.hx, oldBox.hy);
  gl.uniformMatrix3fv(remapP.u.uRemapM, false, toColMajor3(M, ctx.mat3Scratch));

  gl.uniform1i(remapP.u.uSrc, ctx.velFbo.read.attach(0));
  gl.uniform1i(remapP.u.uRes, ctx.SIM_RES);
  gl.uniform1i(remapP.u.uIsVel, 1);
  ctx.blit(ctx.velFbo.write.fbo, ctx.SIM_RES, ctx.SIM_RES);
  ctx.velFbo.swap();

  gl.uniform1i(remapP.u.uSrc, ctx.dyeFbo.read.attach(0));
  gl.uniform1i(remapP.u.uRes, ctx.DYE_RES);
  gl.uniform1i(remapP.u.uIsVel, 0);
  ctx.blit(ctx.dyeFbo.write.fbo, ctx.DYE_RES, ctx.DYE_RES);
  ctx.dyeFbo.swap();
}

export function runRemapE(ctx, remap) {
  if (!remap) return;
  const remapP = ctx.ensureRemapP();
  if (!remapP) return;
  const gl = ctx.gl;
  const { U, Uinv } = remap;
  gl.useProgram(remapP.prog);
  if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) {
    gl.uniform1i(remapP.u.uMode, 1);
  }
  if (remapP.u.uEuclidU !== undefined && remapP.u.uEuclidU !== null) {
    gl.uniform4f(remapP.u.uEuclidU, U[0], U[1], U[2], U[3]);
  }

  // Velocity is stored in world Cartesian (vx, vy), so only torus UV coordinates remap.
  gl.uniform1i(remapP.u.uSrc, ctx.velFbo.read.attach(0));
  gl.uniform1i(remapP.u.uRes, ctx.SIM_RES);
  gl.uniform1i(remapP.u.uIsVel, 1);
  ctx.blit(ctx.velFbo.write.fbo, ctx.SIM_RES, ctx.SIM_RES);
  ctx.velFbo.swap();

  gl.uniform1i(remapP.u.uSrc, ctx.pressureFbo.read.attach(0));
  gl.uniform1i(remapP.u.uRes, ctx.SIM_RES);
  gl.uniform1i(remapP.u.uIsVel, 1);
  ctx.blit(ctx.pressureFbo.write.fbo, ctx.SIM_RES, ctx.SIM_RES);
  ctx.pressureFbo.swap();

  gl.uniform1i(remapP.u.uSrc, ctx.dyeFbo.read.attach(0));
  gl.uniform1i(remapP.u.uRes, ctx.DYE_RES);
  gl.uniform1i(remapP.u.uIsVel, 0);
  ctx.blit(ctx.dyeFbo.write.fbo, ctx.DYE_RES, ctx.DYE_RES);
  ctx.dyeFbo.swap();

  ctx.sparks.remapE(remapP, Uinv, ctx.DYE_RES, ctx.dyeTmpFbo);
}

export function runSyncVel(ctx) {
  const gl = ctx.gl;
  const syncVelP = ctx.syncVelP;
  const mode = ctx.modeOfDomain(ctx.currentDomain);
  gl.useProgram(syncVelP.prog);
  gl.uniform1i(syncVelP.u.uVelocity, ctx.velFbo.read.attach(0));
  gl.uniform1i(syncVelP.u.uFoldSim, ctx.foldSimFbo.attach(1));
  ctx.setDomainModeUniforms(syncVelP.u);
  gl.uniform1i(syncVelP.u.uMode, mode);
  gl.uniform1i(syncVelP.u.uRes, ctx.SIM_RES);
  ctx.blit(ctx.velFbo.write.fbo, ctx.SIM_RES, ctx.SIM_RES);
  ctx.velFbo.swap();
}

export function runSyncDye(ctx) {
  const gl = ctx.gl;
  const syncDyeP = ctx.ensureSyncDyeP();
  const mode = ctx.modeOfDomain(ctx.currentDomain);
  gl.useProgram(syncDyeP.prog);
  gl.uniform1i(syncDyeP.u.uDye, ctx.dyeFbo.read.attach(0));
  gl.uniform1i(syncDyeP.u.uFoldDye, ctx.foldDyeFbo.attach(1));
  ctx.setDomainModeUniforms(syncDyeP.u);
  gl.uniform1i(syncDyeP.u.uMode, mode);
  gl.uniform1i(syncDyeP.u.uRes, ctx.DYE_RES);
  ctx.blit(ctx.dyeFbo.write.fbo, ctx.DYE_RES, ctx.DYE_RES);
  ctx.dyeFbo.swap();
}

export function applySplatPacket(ctx, pkt, dyeOnly = false) {
  const currentDomain = ctx.currentDomain;
  if (!pkt || !currentDomain || pkt.kind !== currentDomain.kind) return;
  const gl = ctx.gl;
  const splatVelP = ctx.ensureSplatVelP();
  const splatDyeP = ctx.ensureSplatDyeP();
  const radius = pkt.radius || currentDomain.splatRadius || 0.14;
  const color = pkt.color || [0.3, 0.85, 0.8];
  const dyeRadius = pkt.dyeRadius || radius;
  const push = !pkt.inkOnly;

  if (pkt.kind === 'E') {
    const uv = pkt.uv || [0.5, 0.5];
    const v = pkt.v || [0, 0];

    if (push && !dyeOnly) {
      gl.useProgram(splatVelP.prog);
      gl.uniform1i(splatVelP.u.uTarget, ctx.velFbo.read.attach(0));
      gl.uniform1i(splatVelP.u.uRes, ctx.SIM_RES);
      ctx.setDomainModeUniforms(splatVelP.u);
      gl.uniform1f(splatVelP.u.uSplatRadius, radius);
      gl.uniform2f(splatVelP.u.uSplatUV, uv[0], uv[1]);
      gl.uniform2f(splatVelP.u.uSplatVelE, v[0], v[1]);
      ctx.blit(ctx.velFbo.write.fbo, ctx.SIM_RES, ctx.SIM_RES);
      ctx.velFbo.swap();
    }

    gl.useProgram(splatDyeP.prog);
    gl.uniform1i(splatDyeP.u.uTarget, ctx.dyeFbo.read.attach(0));
    gl.uniform1i(splatDyeP.u.uRes, ctx.DYE_RES);
    ctx.setDomainModeUniforms(splatDyeP.u);
    gl.uniform1f(splatDyeP.u.uSplatRadius, dyeRadius);
    gl.uniform2f(splatDyeP.u.uSplatUV, uv[0], uv[1]);
    gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
    gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
    ctx.blit(ctx.dyeFbo.write.fbo, ctx.DYE_RES, ctx.DYE_RES);
    ctx.dyeFbo.swap();
    return;
  }

  const copies = pkt.copies || [];
  const count = Math.min(MAX_SPLAT_COPIES, copies.length);
  if (count === 0) return;
  const splatQBuf = ctx.splatQBuf;
  const splatVBuf = ctx.splatVBuf;
  for (let i = 0; i < count; i++) {
    const cp = copies[i];
    splatQBuf[i * 3] = cp.q[0];
    splatQBuf[i * 3 + 1] = cp.q[1];
    splatQBuf[i * 3 + 2] = cp.q[2];
    splatVBuf[i * 2] = cp.v[0];
    splatVBuf[i * 2 + 1] = cp.v[1];
  }

  if (push && !dyeOnly) {
    gl.useProgram(splatVelP.prog);
    gl.uniform1i(splatVelP.u.uTarget, ctx.velFbo.read.attach(0));
    gl.uniform1i(splatVelP.u.uRes, ctx.SIM_RES);
    ctx.setDomainModeUniforms(splatVelP.u);
    gl.uniform3fv(splatVelP.u.uSplatQ, splatQBuf);
    gl.uniform2fv(splatVelP.u.uSplatV, splatVBuf);
    gl.uniform1i(splatVelP.u.uSplatCount, count);
    gl.uniform1f(splatVelP.u.uSplatRadius, radius);
    ctx.blit(ctx.velFbo.write.fbo, ctx.SIM_RES, ctx.SIM_RES);
    ctx.velFbo.swap();
  }

  gl.useProgram(splatDyeP.prog);
  gl.uniform1i(splatDyeP.u.uTarget, ctx.dyeFbo.read.attach(0));
  gl.uniform1i(splatDyeP.u.uRes, ctx.DYE_RES);
  ctx.setDomainModeUniforms(splatDyeP.u);
  gl.uniform3fv(splatDyeP.u.uSplatQ, splatQBuf);
  gl.uniform1i(splatDyeP.u.uSplatCount, count);
  gl.uniform1f(splatDyeP.u.uSplatRadius, dyeRadius);
  gl.uniform3f(splatDyeP.u.uSplatColor, color[0], color[1], color[2]);
  gl.uniform1f(splatDyeP.u.uSplatHard, push ? 0 : 1);
  ctx.blit(ctx.dyeFbo.write.fbo, ctx.DYE_RES, ctx.DYE_RES);
  ctx.dyeFbo.swap();
}

export function applySplatBatch(ctx, queue, fuseSync, dyeOnly = false) {
  const currentDomain = ctx.currentDomain;
  if (!currentDomain || !queue || queue.length === 0) return false;
  const gl = ctx.gl;
  const kind = currentDomain.kind;
  const mode = ctx.modeOfDomain(currentDomain);
  const splatUboBuf = ctx.splatUboBuf;
  const OFF_Q = 0;
  const OFF_V = MAX_BATCH_COPIES * 4;
  const OFF_COL = MAX_BATCH_COPIES * 8;
  const OFF_RNG = OFF_COL + MAX_BATCH_JETS * 4;

  const flushChunk = (jetCount, copyCount, hasPush) => {
    if (jetCount <= 0) return;
    gl.bindBuffer(gl.UNIFORM_BUFFER, ctx.splatUbo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, splatUboBuf);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, ctx.splatUbo);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);

    if (hasPush && !dyeOnly) {
      const batchSplatVelP = ctx.batchSplatVelP;
      gl.useProgram(batchSplatVelP.prog);
      gl.uniform1i(batchSplatVelP.u.uTarget, ctx.velFbo.read.attach(0));
      gl.uniform1i(batchSplatVelP.u.uFoldSim, ctx.foldSimFbo.attach(1));
      gl.uniform1i(batchSplatVelP.u.uRes, ctx.SIM_RES);
      gl.uniform1i(batchSplatVelP.u.uBatchCount, copyCount);
      gl.uniform1i(batchSplatVelP.u.uJetCount, jetCount);
      gl.uniform1i(batchSplatVelP.u.uFuseSync, fuseSync ? 1 : 0);
      ctx.setDomainModeUniforms(batchSplatVelP.u);
      ctx.blit(ctx.velFbo.write.fbo, ctx.SIM_RES, ctx.SIM_RES);
      ctx.velFbo.swap();
    }

    const batchSplatDyeP = ctx.batchSplatDyeP;
    gl.useProgram(batchSplatDyeP.prog);
    gl.uniform1i(batchSplatDyeP.u.uTarget, ctx.dyeFbo.read.attach(0));
    gl.uniform1i(batchSplatDyeP.u.uFoldDye, ctx.foldDyeFbo.attach(1));
    gl.uniform1i(batchSplatDyeP.u.uRes, ctx.DYE_RES);
    gl.uniform1i(batchSplatDyeP.u.uJetCount, jetCount);
    gl.uniform1i(batchSplatDyeP.u.uFuseSync, fuseSync ? 1 : 0);
    ctx.setDomainModeUniforms(batchSplatDyeP.u);
    ctx.blit(ctx.dyeFbo.write.fbo, ctx.DYE_RES, ctx.DYE_RES);
    ctx.dyeFbo.swap();
  };

  let didAny = false;
  let jetCount = 0;
  let copyCount = 0;
  let hasPush = false;

  if (kind === 'E') {
    const syms = Array.isArray(currentDomain.syms) && currentDomain.syms.length > 0 ? currentDomain.syms : DEFAULT_E_SYMS;
    const symCount = Math.min(12, syms.length);
    const isFrieze = !!currentDomain.frieze;
    for (let qIdx = 0; qIdx < queue.length; qIdx++) {
      const pkt = queue[qIdx];
      if (!pkt || pkt.kind !== 'E') continue;
      if (jetCount >= MAX_BATCH_JETS || copyCount + symCount > MAX_BATCH_COPIES) {
        flushChunk(jetCount, copyCount, hasPush);
        didAny = true;
        jetCount = 0;
        copyCount = 0;
        hasPush = false;
      }
      const push = !pkt.inkOnly;
      if (push && !dyeOnly) hasPush = true;
      const radius = pkt.radius || currentDomain.splatRadius || 0.14;
      const dyeRadius = pkt.dyeRadius || radius;
      const color = pkt.color || [0.3, 0.85, 0.8];
      const uv = pkt.uv || [0.5, 0.5];
      const v = pkt.v || [0, 0];
      const startIdx = copyCount;
      for (let k = 0; k < symCount; k++) {
        const s = syms[k];
        let uvx = s.M[0] * uv[0] + s.M[1] * uv[1] + s.t[0];
        let uvy = s.M[2] * uv[0] + s.M[3] * uv[1] + s.t[1];
        uvx -= Math.floor(uvx);
        if (!isFrieze) uvy -= Math.floor(uvy);
        const vx = push ? (s.A[0] * v[0] + s.A[1] * v[1]) : 0;
        const vy = push ? (s.A[2] * v[0] + s.A[3] * v[1]) : 0;
        const o4 = copyCount * 4;
        splatUboBuf[OFF_Q + o4] = uvx;
        splatUboBuf[OFF_Q + o4 + 1] = uvy;
        splatUboBuf[OFF_Q + o4 + 2] = radius;
        splatUboBuf[OFF_Q + o4 + 3] = dyeRadius;
        splatUboBuf[OFF_V + o4] = vx;
        splatUboBuf[OFF_V + o4 + 1] = vy;
        splatUboBuf[OFF_V + o4 + 2] = 0;
        splatUboBuf[OFF_V + o4 + 3] = 0;
        copyCount++;
      }
      const j4 = jetCount * 4;
      splatUboBuf[OFF_COL + j4] = color[0];
      splatUboBuf[OFF_COL + j4 + 1] = color[1];
      splatUboBuf[OFF_COL + j4 + 2] = color[2];
      splatUboBuf[OFF_COL + j4 + 3] = push ? 0 : 1;
      splatUboBuf[OFF_RNG + j4] = startIdx;
      splatUboBuf[OFF_RNG + j4 + 1] = copyCount;
      splatUboBuf[OFF_RNG + j4 + 2] = radius;
      splatUboBuf[OFF_RNG + j4 + 3] = dyeRadius;
      jetCount++;
    }
    if (jetCount > 0) {
      flushChunk(jetCount, copyCount, hasPush);
      didAny = true;
    }
    return didAny && mode === 1;
  }

  const cuspGL = ctx.cuspGL;
  const cuspsForCull = (kind === 'H' && cuspGL && cuspGL.count() > 0 && Array.isArray(currentDomain.cusps))
    ? currentDomain.cusps
    : null;

  for (let qIdx = 0; qIdx < queue.length; qIdx++) {
    const pkt = queue[qIdx];
    if (!pkt || pkt.kind !== kind) continue;
    const copies = pkt.copies || [];
    const count = Math.min(MAX_SPLAT_COPIES, copies.length);
    if (count === 0) continue;
    const push = !pkt.inkOnly;
    const radius = pkt.radius || currentDomain.splatRadius || 0.14;
    const dyeRadius = pkt.dyeRadius || radius;
    if (cuspsForCull && isPureCuspWell(pkt, cuspsForCull, count, dyeRadius)) continue;
    if (jetCount >= MAX_BATCH_JETS || copyCount + count > MAX_BATCH_COPIES) {
      flushChunk(jetCount, copyCount, hasPush);
      didAny = true;
      jetCount = 0;
      copyCount = 0;
      hasPush = false;
    }
    if (push && !dyeOnly) hasPush = true;
    const color = pkt.color || [0.3, 0.85, 0.8];
    const startIdx = copyCount;
    for (let i = 0; i < count; i++) {
      const cp = copies[i];
      const o4 = copyCount * 4;
      splatUboBuf[OFF_Q + o4] = cp.q[0];
      splatUboBuf[OFF_Q + o4 + 1] = cp.q[1];
      splatUboBuf[OFF_Q + o4 + 2] = cp.q[2];
      splatUboBuf[OFF_Q + o4 + 3] = radius;
      splatUboBuf[OFF_V + o4] = (push && !dyeOnly) ? cp.v[0] : 0;
      splatUboBuf[OFF_V + o4 + 1] = (push && !dyeOnly) ? cp.v[1] : 0;
      splatUboBuf[OFF_V + o4 + 2] = dyeRadius;
      // (a colour symmetry: the permutation of the inks this copy lays its ink under, color-sym.js; 0 is none)
      splatUboBuf[OFF_V + o4 + 3] = cp.c || 0;
      copyCount++;
    }
    const j4 = jetCount * 4;
    splatUboBuf[OFF_COL + j4] = color[0];
    splatUboBuf[OFF_COL + j4 + 1] = color[1];
    splatUboBuf[OFF_COL + j4 + 2] = color[2];
    splatUboBuf[OFF_COL + j4 + 3] = push ? 0 : 1;
    splatUboBuf[OFF_RNG + j4] = startIdx;
    splatUboBuf[OFF_RNG + j4 + 1] = copyCount;
    splatUboBuf[OFF_RNG + j4 + 2] = radius;
    splatUboBuf[OFF_RNG + j4 + 3] = dyeRadius;
    jetCount++;
  }
  if (jetCount > 0) {
    flushChunk(jetCount, copyCount, hasPush);
    didAny = true;
  }
  return didAny;
}

function stepSphereFrame(ctx, dt, stepOpts, state) {
  const sg = ctx.ensureSphereGL();
  if (!sg) return false;
  const { isPlaying, isPainting, playOrPaint, surrogateOn, mAlpha, tierNow, forceStep } = state;
  const { isPhone, isTouch, splatQueue, pendingParentSphereSplats, pendingTransitions, perfHooks } = ctx;
  const gpuClassS = (stepOpts && stepOpts.gpuClass) || ctx.glGpuClass;
  const isZoomingS = !!(stepOpts && stepOpts.zooming);
  const swipeFastS = !isZoomingS && !playOrPaint && !!(stepOpts && stepOpts.swipeFast);
  const isTouchOrPhoneS = !playOrPaint && (isPhone || !!(stepOpts && stepOpts.movingTouch));
  const disableTier0S = gpuClassS === 'desktop_high' && tierNow === 0 && !isTouchOrPhoneS;
  const holdSphereChild = !playOrPaint && flag('fluid.swipeSurrogate') !== false && surrogateOn && !isZoomingS && !disableTier0S
    && (mAlpha > 0.35 || (swipeFastS && mAlpha > 0.20));
  let kItersS = stepOpts && Number.isFinite(stepOpts.pressureIters) ? stepOpts.pressureIters : undefined;
  if (kItersS === undefined) {
    const rawK = ctx.readKnob('fluid.pressureIters');
    if (Number.isFinite(rawK)) {
      const kd = knobDefs()['fluid.pressureIters'];
      // On phone, fluid.pressureIters defaults to H/E baseIters (10); keep Sphere's native 12 at Tier 0 unless overridden.
      const unchangedPhoneDef = isPhone && kd && !kd.isForced && rawK === kd.def && rawK === ctx.PRESSURE_ITERS;
      if (!unchangedPhoneDef) kItersS = (sg.simFaceRes >= 160 && (!kd || !kd.isForced)) ? Math.min(rawK, 10) : rawK;
    }
  }
  const kdAdvS = knobDefs()['fluid.dyeAdvect'];
  const advUnforcedS = !(stepOpts && stepOpts.dyeAdvect) && (!kdAdvS || !kdAdvS.isForced);
  const kAdvS = stepOpts && stepOpts.dyeAdvect
    ? stepOpts.dyeAdvect
    : ((advUnforcedS && (sg.dyeFaceRes || 512) >= 768) ? 'semilag' : ctx.readKnob('fluid.dyeAdvect'));
  const useFuseS = !!flag('fluid.fusePasses');
  const hadSplats = splatQueue.length > 0;
  const sphereZoomGL = ctx.sphereZoomGL;
  const childCoveredS = !!(sphereZoomGL && sphereZoomGL.isActive() && sphereZoomGL.blendWeight() > 0.25 && !isPainting);
  const sphereChildDeep = !!(childCoveredS && sphereZoomGL.blendWeight() > 0.70);
  const runParentSphereStep = !childCoveredS || (sphereChildDeep ? (ctx.stepCount & 3) === 0 : (ctx.stepCount & 1) === 0) || forceStep;
  const parentSphereIters = sphereChildDeep
    ? Math.min(Number.isFinite(kItersS) ? kItersS : 10, 4)
    : (childCoveredS ? Math.min(Number.isFinite(kItersS) ? kItersS : 10, 6) : kItersS);
  const parentSphereDt = sphereChildDeep
    ? Math.min(1 / 20, dt * 4)
    : (childCoveredS ? Math.min(1 / 20, dt * 2) : dt);

  let ok = true;
  if (runParentSphereStep) {
    const parentSplats = hadSplats
      ? splatQueue
      : (pendingParentSphereSplats.length ? pendingParentSphereSplats.slice() : null);
    if (perfHooks) {
      perfHooks.startSpan(ctx.spanAdvect);
      if (parentSplats && parentSplats.length) perfHooks.addCount('fluidSplats', parentSplats.length);
    }
    try {
      ok = sg.step({
        dt: parentSphereDt,
        splats: parentSplats,
        velFade: ctx.velFade,
        dyeFade: ctx.dyeFade,
        curlStrength: ctx.curlStrength,
        viscosity: ctx.viscosity,
        seepRate: ctx.seepRate,
        seepCap: ctx.seepCap,
        seepReach: ctx.seepReach,
        pressureIters: parentSphereIters,
        dyeAdvect: kAdvS,
        useFuse: useFuseS,
        motionAlpha: mAlpha,
        tier: tierNow,
        gpuClass: gpuClassS,
        swipeFast: swipeFastS,
        zooming: isZoomingS,
        playing: isPlaying,
        painting: isPainting,
        forceStep,
      });
      pendingParentSphereSplats.length = 0;
      ctx.setVp(0, 0);
      ctx.setLastWritten(typeof sg.lastWrittenFbo === 'function' ? sg.lastWrittenFbo() : null, !!sg.isFloat);
    } finally {
      if (perfHooks) perfHooks.endSpan(ctx.spanAdvect, ctx.finishFluidGl);
    }
  } else if (hadSplats) {
    pendingParentSphereSplats.length = 0;
    for (let i = 0; i < splatQueue.length && i < 16; i++) {
      pendingParentSphereSplats.push(splatQueue[i]);
    }
  }
  if (hadSplats) {
    if (sphereZoomGL && sphereZoomGL.isActive()) {
      sphereZoomGL.applySplatBatch(splatQueue, { dyeOnly: state.dyeOnly });
    }
    splatQueue.length = 0;
    ctx.wake(18);
  }
  if (sphereZoomGL && sphereZoomGL.isActive()) {
    const sParentTex = typeof sg.dyeTex === 'function' ? sg.dyeTex() : null;
    const sParentVelTex = typeof sg.velTex === 'function' ? sg.velTex() : null;
    const lastViewS = ctx.lastViewS;
    if (lastViewS && !lastViewS.synced) {
      lastViewS.synced = true;
      sphereZoomGL.syncWindow(ctx.currentDomain, {
        B: lastViewS.B,
        wantHalfR: lastViewS.wantHalfR,
        zoom: lastViewS.zoom,
        parentPpt: lastViewS.parentPpt,
        parentVelTex: sParentVelTex,
        parentDyeTex: sParentTex,
        simTime: ctx.simTime,
        dt,
        forceFadeOut: !!lastViewS.forceFadeOut,
        suppress: !!lastViewS.suppress,
        dyeOnly: state.dyeOnly,
      });
      const tr = typeof sphereZoomGL.didTransition === 'function' ? sphereZoomGL.didTransition() : null;
      if (tr) pendingTransitions.push(tr);
    }
    const sphereSuppressed = !!((lastViewS && lastViewS.suppress)
      || (typeof sphereZoomGL.isSuppressed === 'function' && sphereZoomGL.isSuppressed()));
    const sphereMustStep = typeof sphereZoomGL.needsStep === 'function' && sphereZoomGL.needsStep();
    const staggerSkipChild = sphereChildDeep && runParentSphereStep && !forceStep && !playOrPaint && !sphereMustStep;
    if (sphereSuppressed) {
      sphereZoomGL.step({ suppress: true });
    } else if (staggerSkipChild) {
      ctx.skippedSphereChildDt = Math.min(1 / 20, ctx.skippedSphereChildDt + dt);
    } else if (sphereZoomGL.isActive() && (!holdSphereChild || sphereMustStep || playOrPaint)) {
      const childItersS = Math.min(
        Number.isFinite(kItersS) ? kItersS : 10,
        tierNow >= 2 ? 6 : (gpuClassS === 'desktop_igpu' || gpuClassS === 'mobile_mid' || gpuClassS === 'mobile_low' || tierNow >= 1 ? 6 : 8),
      );
      const childAdvectS = (holdSphereChild || isTouch || tierNow >= 1 || sphereZoomGL.dyeRes >= 1024) ? 'semilag' : kAdvS;
      const childStepDt = ctx.skippedSphereChildDt > 0 ? Math.min(1 / 20, dt + ctx.skippedSphereChildDt) : dt;
      ctx.skippedSphereChildDt = 0;
      sphereZoomGL.step({
        dt: childStepDt,
        simTime: ctx.simTime,
        velFade: ctx.velFade,
        dyeFade: ctx.dyeFade,
        curlStrength: ctx.curlStrength,
        viscosity: ctx.viscosity,
        parentDyeTex: sParentTex,
        parentVelTex: sParentVelTex,
        parentSimRes: sg.simFaceRes,
        dyeAdvect: childAdvectS,
        pressureIters: childItersS,
        dyeOnly: state.dyeOnly,
      });
      ctx.setVp(0, 0);
    }
  }
  ctx.decayEnergy(dt);
  ctx.stepCount++;
  return ok;
}

function stepTwoDFrame(ctx, dt, stepOpts, state) {
  if (!ctx.ensure2DResources()) return false;
  ctx.setPassState();

  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const { isPhone, isTouch, splatQueue, pendingTransitions, perfHooks, cuspState, sparks } = ctx;
  const { playOrPaint, surrogateOn, mAlpha, tierNow, forceStep, dyeOnly } = state;
  const gpuClassNow = (stepOpts && stepOpts.gpuClass) || ctx.glGpuClass;
  const isTouchOrPhone = !playOrPaint && (isPhone || !!(stepOpts && stepOpts.movingTouch));
  const isZooming = !!(stepOpts && stepOpts.zooming);
  const gpuHot = !!ctx.gpuHot;
  const disableTier0Surrogate = gpuClassNow === 'desktop_high' && tierNow === 0 && !isTouchOrPhone && !gpuHot;
  const swipeFast = !isZooming && !playOrPaint && !!(stepOpts && stepOpts.swipeFast);
  const hasPx60 = !!(stepOpts && Number.isFinite(stepOpts.px60));
  const px60 = hasPx60 ? stepOpts.px60 : 0;
  const movingTouchNow = !!(stepOpts && stepOpts.movingTouch);
  if (!(movingTouchNow || swipeFast)) {
    ctx.fastTouchDragActive = false;
  } else if (!hasPx60 || px60 >= 5.5) {
    ctx.fastTouchDragActive = true;
  } else if (px60 <= 3.8) {
    ctx.fastTouchDragActive = false;
  }
  const fastTouchDrag = !hasPx60 || ctx.fastTouchDragActive;
  const swipeSurrogateOn = flag('fluid.swipeSurrogate') !== false && surrogateOn && !isZooming && !playOrPaint;
  const swipeSurrogateActive = swipeSurrogateOn && (
    (!disableTier0Surrogate && fastTouchDrag && (mAlpha > 0.42 || (swipeFast && mAlpha > 0.18) || (gpuHot && mAlpha > 0.22)))
    || (disableTier0Surrogate && swipeFast && px60 >= 12 && mAlpha > 0.55)
  );
  ctx.lastSwipeSurrogateActive = swipeSurrogateActive;
  if (swipeSurrogateActive) ctx.swipeSurrogateFrames++;

  const hypZoomGL = ctx.hypZoomGL;
  const zoomGL = ctx.zoomGL;
  if (swipeSurrogateActive && !forceStep && (ctx.surrogate2DTick++ & 1) === 1) {
    ctx.surrogate2DAccumDt = Math.min(1 / 20, ctx.surrogate2DAccumDt + dt);
    if (splatQueue.length > 48) splatQueue.splice(0, splatQueue.length - 48);
    const modeEarly = ctx.modeOfDomain(currentDomain);
    const childZoom = modeEarly === 0 ? hypZoomGL : (modeEarly === 1 ? zoomGL : null);
    if (childZoom && childZoom.isActive() && typeof childZoom.needsStep === 'function' && childZoom.needsStep()) {
      childZoom.step({
        dt: Math.min(1 / 20, dt + ctx.surrogate2DAccumDt),
        simTime: ctx.simTime,
        velFade: ctx.velFade,
        dyeFade: ctx.dyeFade,
        curlStrength: ctx.curlStrength,
        viscosity: ctx.viscosity,
        parentVelTex: ctx.velFbo.read,
        parentDyeTex: ctx.dyeFbo.read,
        parentDyeRes: ctx.DYE_RES,
        dyeAdvect: 'semilag',
        pressureIters: (gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low') && tierNow >= 1 ? (tierNow >= 2 ? 6 : 8) : undefined,
        dyeOnly,
      });
      ctx.setVp(0, 0);
    }
    ctx.decayEnergy(dt);
    ctx.stepCount++;
    return modeEarly >= 0;
  }

  const effDt2D = ctx.surrogate2DAccumDt > 0 ? Math.min(1 / 20, dt + ctx.surrogate2DAccumDt) : dt;
  ctx.surrogate2DAccumDt = 0;

  const kIters = stepOpts && Number.isFinite(stepOpts.pressureIters)
    ? stepOpts.pressureIters
    : ctx.readKnob('fluid.pressureIters');
  let pressureIters = Number.isFinite(kIters) && kIters >= 1 ? Math.round(kIters) : ctx.PRESSURE_ITERS;
  const highMotion = !playOrPaint && surrogateOn && !disableTier0Surrogate && mAlpha > 0.35;
  const holdChildPde = !playOrPaint && swipeSurrogateActive && mAlpha > 0.35;
  if (highMotion && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    pressureIters = Math.min(pressureIters, 5);
  }
  const kdIters2D = knobDefs()['fluid.pressureIters'];
  const kdAdv2D = knobDefs()['fluid.dyeAdvect'];
  const unforcedIters2D = !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && (!kdIters2D || !kdIters2D.isForced);
  const unforcedAdv2D = !(stepOpts && stepOpts.dyeAdvect) && (!kdAdv2D || !kdAdv2D.isForced);
  if (isPhone && unforcedIters2D) {
    pressureIters = Math.min(pressureIters, tierNow >= 2 ? 4 : (tierNow >= 1 ? 5 : 8));
  }
  if ((gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low')
    && tierNow >= 1 && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    pressureIters = Math.min(pressureIters, tierNow >= 2 ? 4 : (isPhone ? 5 : 6));
  }
  const cuspGL = ctx.cuspGL;
  const cuspCount = cuspGL ? cuspGL.count() : 0;
  const wallCount2D = currentDomain.walls ? currentDomain.walls.length : 0;
  const activeZoomChild = (hypZoomGL && hypZoomGL.isActive()) || (zoomGL && zoomGL.isActive());
  if (unforcedIters2D && gpuClassNow === 'tablet_high') {
    pressureIters = Math.min(pressureIters, 10);
    if (ctx.lastShut && (ctx.lastRenderChart === 'uhp' || ctx.SIM_RES >= 224 || (ctx.lastCanvasW * ctx.lastCanvasH) > 2.0e6)) {
      pressureIters = Math.min(pressureIters, 8);
    }
  }
  if (unforcedIters2D && gpuClassNow === 'desktop_high' && cuspCount >= 2 && (ctx.SIM_RES >= 224 || ctx.DYE_RES >= 1024)) {
    pressureIters = Math.min(pressureIters, 10);
  }
  const tabletWideUhpShut = !!(gpuClassNow === 'tablet_high' && !isPhone && currentDomain.kind === 'H' && ctx.lastRenderChart === 'uhp' && !!ctx.lastShut && (ctx.lastCanvasW * ctx.lastCanvasH) > 1.8e6);
  if (unforcedIters2D && tabletWideUhpShut) {
    pressureIters = Math.min(pressureIters, 8);
  }
  if (gpuHot && unforcedIters2D) {
    pressureIters = Math.min(pressureIters, 6);
  }
  if (unforcedIters2D && isPhone && ctx.DYE_RES >= 384 && !!ctx.lastShut) {
    pressureIters = Math.min(pressureIters, 6);
  }
  if (activeZoomChild && !(stepOpts && Number.isFinite(stepOpts.pressureIters))) {
    pressureIters = Math.min(pressureIters, (isTouch && cuspCount >= 1) ? 4 : ((isTouch || cuspCount >= 1 || ctx.SIM_RES >= 224) ? 6 : 8));
  }
  const childIters2D = Math.min(
    Number.isFinite(kIters) ? kIters : 10,
    tierNow >= 2 ? 6 : ((gpuClassNow === 'desktop_igpu' || gpuClassNow === 'mobile_mid' || gpuClassNow === 'mobile_low' || tierNow >= 1) ? 6 : 8),
  );
  if (isPhone && currentDomain.kind === 'E' && currentDomain.rosette && ctx.SIM_RES > ctx.BASE_SIM_RES
    && !(stepOpts && Number.isFinite(stepOpts.pressureIters)) && ctx.readKnob('fluid.stepRate') !== 2 && !highMotion) {
    pressureIters = Math.max(pressureIters, 16);
  }
  const activeMotion1024 = ctx.DYE_RES >= 1024 && (!!ctx.lastShut || mAlpha > 0.05 || highMotion);
  if (activeMotion1024 && unforcedIters2D) {
    pressureIters = Math.min(pressureIters, 10);
  }
  const parentSemilagWithChild = !!(activeZoomChild && ctx.DYE_RES >= 512 && !(stepOpts && stepOpts.dyeAdvect));
  const parentSemilagActive1024 = activeMotion1024 && unforcedAdv2D;
  const parentSemilagPhoneShut = !!(isPhone && ctx.DYE_RES >= 256 && !!ctx.lastShut && unforcedAdv2D);
  const parentSemilagTabletUhpShut = !!(tabletWideUhpShut && unforcedAdv2D);
  const parentSemilagGpuHot = !!(gpuHot && unforcedAdv2D);
  const kAdv = stepOpts && stepOpts.dyeAdvect
    ? stepOpts.dyeAdvect
    : ((highMotion || parentSemilagWithChild || parentSemilagActive1024 || parentSemilagPhoneShut || parentSemilagTabletUhpShut || parentSemilagGpuHot) ? 'semilag' : ctx.readKnob('fluid.dyeAdvect'));
  const dyeAdvect = kAdv === 'semilag' ? 'semilag' : 'maccormack';
  const childBaseAdvect = stepOpts && stepOpts.dyeAdvect
    ? stepOpts.dyeAdvect
    : (highMotion ? 'semilag' : ctx.readKnob('fluid.dyeAdvect'));
  const childDyeAdvect = childBaseAdvect === 'semilag' ? 'semilag' : 'maccormack';
  const cuspCadence = ctx.readCuspCadence(stepOpts);
  ctx.lastCuspCadence = cuspCadence;
  const useBatchSplat = !!flag('fluid.batchSplat');
  const useFuse = !!flag('fluid.fusePasses');
  const mode = ctx.modeOfDomain(currentDomain);
  const hasCuspsOnDomain = mode === 0 && cuspCount > 0;
  const cuspBypassed = !hasCuspsOnDomain || cuspCadence === 'off' || (cuspCadence === 'zoom' && !anyCuspZoomedState(cuspState, cuspCount));
  const hasActiveCusps = hasCuspsOnDomain && !cuspBypassed;
  const sliderActive = !!(stepOpts && stepOpts.sliderActive);
  const cuspPacing = hasActiveCusps
    ? buildCuspPacingState(cuspState, dt, cuspCount, cuspCadence, highMotion, holdChildPde && isPhone, !!ctx.lastViewH, sliderActive, isTouch)
    : null;
  if (hasActiveCusps) {
    cuspState.tick++;
    cuspState.warmupFrames++;
  }

  if (splatQueue.length > 0) {
    if (tierNow >= 2) {
      sparks.kill();
    } else if (sparks.isOk()) {
      for (let i = 0; i < splatQueue.length; i++) {
        if (splatQueue[i].sparks > 0) sparks.spawn(splatQueue[i]);
      }
    }
    if (perfHooks) {
      perfHooks.startSpan(ctx.spanSplat);
      perfHooks.addCount('fluidSplats', splatQueue.length);
    }
    try {
      if (useBatchSplat) {
        applySplatBatch(ctx, splatQueue, useFuse, dyeOnly);
        if (!useFuse) {
          if (!dyeOnly) runSyncVel(ctx);
          runSyncDye(ctx);
        }
      } else {
        for (let i = 0; i < splatQueue.length; i++) {
          applySplatPacket(ctx, splatQueue[i], dyeOnly);
        }
        if (!dyeOnly) runSyncVel(ctx);
        runSyncDye(ctx);
      }
      if (hasActiveCusps) {
        if (useBatchSplat && typeof cuspGL.applySplatBatch === 'function') {
          cuspGL.applySplatBatch(splatQueue, { useFuse, pacing: cuspPacing });
        } else {
          for (let i = 0; i < splatQueue.length; i++) {
            cuspGL.applySplatPacket(splatQueue[i], { useFuse });
          }
        }
        ctx.setPassState();
        ctx.setVp(0, 0);
        if (typeof cuspGL.lastWrittenFbo === 'function') {
          ctx.setLastWritten(cuspGL.lastWrittenFbo() || ctx.lastWrittenFbo, ctx.simIsFloat);
        }
      }
      if (mode === 0 && hypZoomGL && hypZoomGL.isActive()) {
        hypZoomGL.applySplatBatch(splatQueue, {
          cusps: cuspGL && cuspGL.count() > 0 && Array.isArray(currentDomain.cusps) ? currentDomain.cusps : null,
          dyeOnly,
        });
      }
      if (mode === 1 && zoomGL && zoomGL.isActive()) {
        zoomGL.applySplatBatch(splatQueue);
      }
      splatQueue.length = 0;
      ctx.wake(18);
    } finally {
      if (perfHooks) perfHooks.endSpan(ctx.spanSplat, ctx.finishFluidGl);
    }
  }

  const SIM_RES = ctx.SIM_RES;
  const DYE_RES = ctx.DYE_RES;
  const velFbo = ctx.velFbo;
  const dyeFbo = ctx.dyeFbo;
  const dyeTmpFbo = ctx.dyeTmpFbo;
  const pressureFbo = ctx.pressureFbo;
  const vt2D = resolveViscosityTuning({
    velFade: ctx.velFade,
    curl: ctx.curlStrength,
    viscosity: ctx.viscosity,
    simRes: SIM_RES,
  });

  if (!dyeOnly) {
    if (perfHooks) perfHooks.startSpan(ctx.spanPressure);
    try {
      const curlP = ctx.curlP;
      gl.useProgram(curlP.prog);
      gl.uniform1i(curlP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(curlP.u.uRes, SIM_RES);
      ctx.setDomainModeUniforms(curlP.u);
      ctx.blit(ctx.curlFbo.fbo, SIM_RES, SIM_RES);

      const vorticityP = ctx.vorticityP;
      gl.useProgram(vorticityP.prog);
      gl.uniform1i(vorticityP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(vorticityP.u.uCurl, ctx.curlFbo.attach(1));
      if (vorticityP.u.uFoldSim !== undefined && vorticityP.u.uFoldSim !== null) {
        gl.uniform1i(vorticityP.u.uFoldSim, ctx.foldSimFbo.attach(2));
      }
      if (vorticityP.u.uFuseSync !== undefined && vorticityP.u.uFuseSync !== null) {
        gl.uniform1i(vorticityP.u.uFuseSync, useFuse ? 1 : 0);
      }
      gl.uniform1i(vorticityP.u.uRes, SIM_RES);
      ctx.setDomainModeUniforms(vorticityP.u);
      gl.uniform1f(vorticityP.u.uCurlStrength, vt2D.curl);
      if (vorticityP.u.uVelSmooth !== undefined && vorticityP.u.uVelSmooth !== null) {
        gl.uniform1f(vorticityP.u.uVelSmooth, vt2D.velSmooth);
      }
      gl.uniform1f(vorticityP.u.uDt, dt);
      ctx.blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();

      if (!useFuse) runSyncVel(ctx);

      const divP = ctx.divP;
      gl.useProgram(divP.prog);
      gl.uniform1i(divP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(divP.u.uRes, SIM_RES);
      ctx.setDomainModeUniforms(divP.u);
      ctx.blit(ctx.divFbo.fbo, SIM_RES, SIM_RES);

      if (!useFuse) {
        const clearP = ctx.ensureClearP();
        gl.useProgram(clearP.prog);
        gl.uniform1i(clearP.u.uPressure, pressureFbo.read.attach(0));
        gl.uniform1i(clearP.u.uRes, SIM_RES);
        gl.uniform1f(clearP.u.uValue, 0.8);
        ctx.blit(pressureFbo.write.fbo, SIM_RES, SIM_RES);
        pressureFbo.swap();
      }

      const pressureP = ctx.pressureP;
      gl.useProgram(pressureP.prog);
      gl.uniform1i(pressureP.u.uDivergence, ctx.divFbo.attach(1));
      gl.uniform1i(pressureP.u.uFoldSim, ctx.foldSimFbo.attach(2));
      if (pressureP.u.uFuseSync !== undefined && pressureP.u.uFuseSync !== null) {
        gl.uniform1i(pressureP.u.uFuseSync, useFuse ? 1 : 0);
      }
      gl.uniform1i(pressureP.u.uRes, SIM_RES);
      ctx.setDomainModeUniforms(pressureP.u);
      for (let i = 0; i < pressureIters; i++) {
        if (pressureP.u.uPrevScale !== undefined && pressureP.u.uPrevScale !== null) {
          gl.uniform1f(pressureP.u.uPrevScale, (useFuse && i === 0) ? 0.8 : 1.0);
        }
        gl.uniform1i(pressureP.u.uPressure, pressureFbo.read.attach(0));
        ctx.blit(pressureFbo.write.fbo, SIM_RES, SIM_RES);
        pressureFbo.swap();
      }

      const gradSubP = ctx.gradSubP;
      gl.useProgram(gradSubP.prog);
      gl.uniform1i(gradSubP.u.uPressure, pressureFbo.read.attach(0));
      gl.uniform1i(gradSubP.u.uVelocity, velFbo.read.attach(1));
      if (gradSubP.u.uFoldSim !== undefined && gradSubP.u.uFoldSim !== null) {
        gl.uniform1i(gradSubP.u.uFoldSim, ctx.foldSimFbo.attach(2));
      }
      if (gradSubP.u.uFuseSync !== undefined && gradSubP.u.uFuseSync !== null) {
        gl.uniform1i(gradSubP.u.uFuseSync, useFuse ? 1 : 0);
      }
      gl.uniform1i(gradSubP.u.uRes, SIM_RES);
      ctx.setDomainModeUniforms(gradSubP.u);
      ctx.blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();

      if (!useFuse) runSyncVel(ctx);
    } finally {
      if (perfHooks) perfHooks.endSpan(ctx.spanPressure, ctx.finishFluidGl);
    }
  }

  if (perfHooks) perfHooks.startSpan(ctx.spanAdvect);
  try {
    if (!dyeOnly) {
      const velDissip = Math.pow(vt2D.velFade, effDt2D * 60.0);
      const advectVelP = ctx.advectVelP;
      gl.useProgram(advectVelP.prog);
      gl.uniform1i(advectVelP.u.uVelocity, velFbo.read.attach(0));
      if (advectVelP.u.uFoldSim !== undefined && advectVelP.u.uFoldSim !== null) {
        gl.uniform1i(advectVelP.u.uFoldSim, ctx.foldSimFbo.attach(1));
      }
      if (advectVelP.u.uFuseSync !== undefined && advectVelP.u.uFuseSync !== null) {
        gl.uniform1i(advectVelP.u.uFuseSync, useFuse ? 1 : 0);
      }
      gl.uniform1i(advectVelP.u.uRes, SIM_RES);
      ctx.setDomainModeUniforms(advectVelP.u);
      gl.uniform1f(advectVelP.u.uDt, effDt2D);
      gl.uniform1f(advectVelP.u.uDissip, velDissip);
      ctx.blit(velFbo.write.fbo, SIM_RES, SIM_RES);
      velFbo.swap();

      if (!useFuse) runSyncVel(ctx);
    }

    const dyeDissip = Math.pow(ctx.dyeFade, effDt2D * 60.0);
    const effDyeAdvect = dyeOnly ? 'semilag' : dyeAdvect;
    const dyeAdvectDt = dyeOnly ? 0.0 : effDt2D;
    const effSeep = (!dyeOnly && ctx.seepRate > 0 && ctx.seepCap > 0) ? (1.0 - Math.pow(1.0 - ctx.seepRate, effDt2D * 60.0)) : 0.0;
    const reachScaled = Math.max(1, Math.round((ctx.seepReach * DYE_RES) / 512));
    const fuseAdvectSeep = effDyeAdvect === 'semilag' && useFuse;

    const advectDyeP = ctx.advectDyeP;
    gl.useProgram(advectDyeP.prog);
    gl.uniform1i(advectDyeP.u.uVelocity, velFbo.read.attach(0));
    gl.uniform1i(advectDyeP.u.uDye, dyeFbo.read.attach(1));
    if (advectDyeP.u.uFoldDye !== undefined && advectDyeP.u.uFoldDye !== null) {
      gl.uniform1i(advectDyeP.u.uFoldDye, ctx.foldDyeFbo.attach(2));
    }
    if (advectDyeP.u.uFuseSync !== undefined && advectDyeP.u.uFuseSync !== null) {
      gl.uniform1i(advectDyeP.u.uFuseSync, useFuse ? 1 : 0);
    }
    gl.uniform1i(advectDyeP.u.uRes, DYE_RES);
    ctx.setDomainModeUniforms(advectDyeP.u);
    gl.uniform1f(advectDyeP.u.uDt, dyeAdvectDt);
    gl.uniform1f(advectDyeP.u.uDissip, effDyeAdvect === 'semilag' ? dyeDissip : 1.0);
    if (advectDyeP.u.uSeepRate !== undefined && advectDyeP.u.uSeepRate !== null) {
      gl.uniform1f(advectDyeP.u.uSeepRate, fuseAdvectSeep ? effSeep : 0.0);
      gl.uniform1f(advectDyeP.u.uSeepCap, ctx.seepCap);
      gl.uniform1i(advectDyeP.u.uSeepReach, reachScaled);
    }

    const macCormackDyeP = ctx.macCormackDyeP;
    if (effDyeAdvect === 'semilag') {
      ctx.blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();
    } else if (useFuse) {
      ctx.blit(dyeTmpFbo.fbo, DYE_RES, DYE_RES);

      gl.useProgram(macCormackDyeP.prog);
      gl.uniform1i(macCormackDyeP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(macCormackDyeP.u.uDye, dyeFbo.read.attach(1));
      gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
      if (macCormackDyeP.u.uFoldDye !== undefined && macCormackDyeP.u.uFoldDye !== null) {
        gl.uniform1i(macCormackDyeP.u.uFoldDye, ctx.foldDyeFbo.attach(3));
      }
      if (macCormackDyeP.u.uFuseSync !== undefined && macCormackDyeP.u.uFuseSync !== null) {
        gl.uniform1i(macCormackDyeP.u.uFuseSync, 1);
      }
      gl.uniform1i(macCormackDyeP.u.uRes, DYE_RES);
      ctx.setDomainModeUniforms(macCormackDyeP.u);
      gl.uniform1f(macCormackDyeP.u.uDt, effDt2D);
      gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
      if (macCormackDyeP.u.uSeepRate !== undefined && macCormackDyeP.u.uSeepRate !== null) {
        gl.uniform1f(macCormackDyeP.u.uSeepRate, effSeep);
        gl.uniform1f(macCormackDyeP.u.uSeepCap, ctx.seepCap);
        gl.uniform1i(macCormackDyeP.u.uSeepReach, reachScaled);
      }
      ctx.blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();
    } else {
      ctx.blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);

      const syncDyeP = ctx.ensureSyncDyeP();
      gl.useProgram(syncDyeP.prog);
      gl.uniform1i(syncDyeP.u.uDye, dyeFbo.write.attach(0));
      gl.uniform1i(syncDyeP.u.uFoldDye, ctx.foldDyeFbo.attach(1));
      ctx.setDomainModeUniforms(syncDyeP.u);
      gl.uniform1i(syncDyeP.u.uMode, mode);
      gl.uniform1i(syncDyeP.u.uRes, DYE_RES);
      ctx.blit(dyeTmpFbo.fbo, DYE_RES, DYE_RES);

      gl.useProgram(macCormackDyeP.prog);
      gl.uniform1i(macCormackDyeP.u.uVelocity, velFbo.read.attach(0));
      gl.uniform1i(macCormackDyeP.u.uDye, dyeFbo.read.attach(1));
      gl.uniform1i(macCormackDyeP.u.uDyeHat, dyeTmpFbo.attach(2));
      if (macCormackDyeP.u.uFuseSync !== undefined && macCormackDyeP.u.uFuseSync !== null) {
        gl.uniform1i(macCormackDyeP.u.uFuseSync, 0);
      }
      gl.uniform1i(macCormackDyeP.u.uRes, DYE_RES);
      ctx.setDomainModeUniforms(macCormackDyeP.u);
      gl.uniform1f(macCormackDyeP.u.uDt, effDt2D);
      gl.uniform1f(macCormackDyeP.u.uDissip, dyeDissip);
      if (macCormackDyeP.u.uSeepRate !== undefined && macCormackDyeP.u.uSeepRate !== null) {
        gl.uniform1f(macCormackDyeP.u.uSeepRate, 0.0);
        gl.uniform1f(macCormackDyeP.u.uSeepCap, ctx.seepCap);
        gl.uniform1i(macCormackDyeP.u.uSeepReach, reachScaled);
      }
      ctx.blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();
    }

    if (!useFuse && effSeep > 0) {
      const seepDyeP = ctx.ensureSeepDyeP();
      gl.useProgram(seepDyeP.prog);
      gl.uniform1i(seepDyeP.u.uDye, dyeFbo.read.attach(0));
      if (seepDyeP.u.uFoldDye !== undefined && seepDyeP.u.uFoldDye !== null) {
        gl.uniform1i(seepDyeP.u.uFoldDye, ctx.foldDyeFbo.attach(1));
      }
      if (seepDyeP.u.uFuseSync !== undefined && seepDyeP.u.uFuseSync !== null) {
        gl.uniform1i(seepDyeP.u.uFuseSync, 0);
      }
      ctx.setDomainModeUniforms(seepDyeP.u);
      gl.uniform1i(seepDyeP.u.uMode, mode);
      gl.uniform1i(seepDyeP.u.uRes, DYE_RES);
      gl.uniform1f(seepDyeP.u.uRate, effSeep);
      gl.uniform1f(seepDyeP.u.uCap, ctx.seepCap);
      gl.uniform1i(seepDyeP.u.uReach, reachScaled);
      ctx.blit(dyeFbo.write.fbo, DYE_RES, DYE_RES);
      dyeFbo.swap();
    }

    if (!useFuse) runSyncDye(ctx);

    if (tierNow < 2) sparks.step(effDt2D);
    else sparks.kill();

    if (hasActiveCusps) {
      const anyCuspZoomed = anyCuspZoomedState(cuspState, cuspCount);
      const baseCuspIters = Number.isFinite(kIters) ? kIters : (isPhone ? 6 : 10);
      const cuspIters = anyCuspZoomed ? baseCuspIters : Math.min(baseCuspIters, isTouch ? 4 : 8);
      const multiCuspIters = (cuspCount >= 2 && !anyCuspZoomed && !(stepOpts && Number.isFinite(stepOpts.pressureIters)))
        ? Math.min(cuspIters, isTouch ? 4 : 6)
        : cuspIters;
      const cuspAdvect = dyeOnly ? 'semilag' : ((anyCuspZoomed || (!highMotion && !isTouch && tierNow === 0)) ? dyeAdvect : 'semilag');
      cuspGL.step(effDt2D, velFbo.read, dyeFbo.read, DYE_RES, {
        useFuse,
        pressureIters: multiCuspIters,
        dyeAdvect: cuspAdvect,
        pacing: cuspPacing,
      });
      ctx.setVp(0, 0);
      ctx.setLastWritten((typeof cuspGL.lastWrittenFbo === 'function' && cuspGL.lastWrittenFbo()) || dyeFbo.read.fbo, ctx.simIsFloat);
    }
    if (mode === 0 && hypZoomGL && hypZoomGL.isActive()) {
      const lastViewH = ctx.lastViewH;
      if (lastViewH && !lastViewH.synced) {
        lastViewH.synced = true;
        hypZoomGL.syncWindow(currentDomain, {
          M: lastViewH.M,
          C: lastViewH.C,
          Cinv: lastViewH.Cinv,
          wantHalfR: lastViewH.wantHalfR,
          zoom: lastViewH.zoom,
          parentPpt: lastViewH.parentPhysPpt,
          parentVelTex: velFbo.read,
          parentDyeTex: dyeFbo.read,
          parentDyeRes: DYE_RES,
          simTime: ctx.simTime,
          dt: effDt2D,
          forceFadeOut: !!lastViewH.forceFadeOut,
          dyeOnly,
        });
        const tr = typeof hypZoomGL.didTransition === 'function' ? hypZoomGL.didTransition() : null;
        if (tr) pendingTransitions.push(tr);
      }
      let cuspFullCov = false;
      if (hasActiveCusps && anyCuspZoomedState(cuspState, cuspCount) && cuspState.visCov60) {
        for (let ci = 0; ci < Math.min(4, cuspCount); ci++) {
          if (cuspState.visCov60[ci] >= 0.95) { cuspFullCov = true; break; }
        }
      }
      const hypMustStep = typeof hypZoomGL.needsStep === 'function' && hypZoomGL.needsStep();
      const hypHotMotion = gpuHot && !playOrPaint && (mAlpha > 0.15 || !!ctx.lastShut);
      const hypSkipHotStep = hypHotMotion && (hypMustStep || (ctx.stepCount & 1) === 1) && !forceStep;
      if (hypZoomGL.isActive() && !cuspFullCov && !hypSkipHotStep && (!holdChildPde || hypMustStep || playOrPaint)) {
        hypZoomGL.step({
          dt: effDt2D,
          simTime: ctx.simTime,
          velFade: ctx.velFade,
          dyeFade: ctx.dyeFade,
          curlStrength: ctx.curlStrength,
          viscosity: ctx.viscosity,
          parentVelTex: velFbo.read,
          parentDyeTex: dyeFbo.read,
          parentDyeRes: DYE_RES,
          dyeAdvect: (dyeOnly || highMotion || isTouch || tierNow >= 1 || hypZoomGL.dyeRes >= 1536) ? 'semilag' : childDyeAdvect,
          pressureIters: gpuHot ? Math.min(childIters2D, 4) : Math.min(childIters2D, (isTouch && cuspCount >= 1) ? 4 : 5),
          dyeOnly,
        });
        ctx.setVp(0, 0);
        ctx.setLastWritten(hypZoomGL.lastWrittenFbo() || dyeFbo.read.fbo, ctx.simIsFloat);
      }
    }
    if (mode === 1 && zoomGL && zoomGL.isActive()) {
      const lastViewE = ctx.lastViewE;
      if (lastViewE && !lastViewE.synced) {
        lastViewE.synced = true;
        zoomGL.syncWindow(currentDomain, {
          camX: lastViewE.camX,
          camY: lastViewE.camY,
          wantSpan: lastViewE.wantSpan,
          zoom: lastViewE.zoom,
          parentVelTex: velFbo.read,
          parentDyeTex: dyeFbo.read,
          parentDyeRes: DYE_RES,
          simTime: ctx.simTime,
          dt: effDt2D,
          forceFadeOut: !!lastViewE.forceFadeOut,
        });
        const tr = typeof zoomGL.didTransition === 'function' ? zoomGL.didTransition() : null;
        if (tr) pendingTransitions.push(tr);
      }
      const zoomMustStep = typeof zoomGL.needsStep === 'function' && zoomGL.needsStep();
      if (zoomGL.isActive() && (!holdChildPde || zoomMustStep || playOrPaint)) {
        zoomGL.step({
          dt: effDt2D,
          simTime: ctx.simTime,
          velFade: ctx.velFade,
          dyeFade: ctx.dyeFade,
          curlStrength: ctx.curlStrength,
          viscosity: ctx.viscosity,
          parentVelTex: velFbo.read,
          parentDyeTex: dyeFbo.read,
          parentDyeRes: DYE_RES,
          dyeAdvect: (dyeOnly || highMotion || isTouch || tierNow >= 1) ? 'semilag' : childDyeAdvect,
          pressureIters: childIters2D,
        });
        ctx.setVp(0, 0);
        ctx.setLastWritten(zoomGL.lastWrittenFbo() || dyeFbo.read.fbo, ctx.simIsFloat);
      }
    }
  } finally {
    if (perfHooks) perfHooks.endSpan(ctx.spanAdvect, ctx.finishFluidGl);
  }

  ctx.decayEnergy(dt);
  ctx.stepCount++;
  return mode >= 0;
}

const stepStateScratch = {
  isPlaying: false,
  isPainting: false,
  playOrPaint: false,
  surrogateOn: true,
  mAlpha: 0,
  tierNow: 0,
  forceStep: false,
  dyeOnly: false,
};

export function stepFluidFrame(ctx, dtSec = 1 / 60, stepOpts = null) {
  if (!ctx.ready || ctx.lost || !ctx.active || !ctx.currentDomain) return false;
  ctx.gpuMonitor.beginGpuFrameCounters();
  ctx.updateMovingTouchState(stepOpts);
  ctx.updateGpuHot();
  ctx.updateDrs(stepOpts);
  const dt = Math.max(1 / 240, Math.min(1 / 20, Number.isFinite(dtSec) ? dtSec : 1 / 60));
  const isPlaying = !!(stepOpts && stepOpts.playing);
  const isPainting = !!(stepOpts && stepOpts.painting);
  const playOrPaint = isPlaying || isPainting;
  const surrogateOn = flag('fluid.motionSurrogate') !== false;
  const mAlpha = surrogateOn && !playOrPaint && stepOpts && Number.isFinite(stepOpts.motionAlpha)
    ? Math.max(0, Math.min(1, stepOpts.motionAlpha))
    : 0;
  const tierNow = stepOpts && Number.isFinite(stepOpts.tier) ? Math.max(0, Math.round(stepOpts.tier)) : 0;
  const forceStep = !!(stepOpts && stepOpts.forceStep);
  const dyeOnly = !!(stepOpts && stepOpts.dyeOnly !== undefined ? stepOpts.dyeOnly : ctx.dyeOnly);
  if (stepOpts && typeof stepOpts.dyeOnly === 'boolean') ctx.dyeOnly = stepOpts.dyeOnly;
  ctx.lastStepDt = dt;
  ctx.simTime += dt;

  stepStateScratch.isPlaying = isPlaying;
  stepStateScratch.isPainting = isPainting;
  stepStateScratch.playOrPaint = playOrPaint;
  stepStateScratch.surrogateOn = surrogateOn;
  stepStateScratch.mAlpha = mAlpha;
  stepStateScratch.tierNow = tierNow;
  stepStateScratch.forceStep = forceStep;
  stepStateScratch.dyeOnly = dyeOnly;

  const ok = ctx.currentDomain.kind === 'S'
    ? stepSphereFrame(ctx, dt, stepOpts, stepStateScratch)
    : stepTwoDFrame(ctx, dt, stepOpts, stepStateScratch);

  ctx.gpuMonitor.snapshot(false);
  return ok;
}
