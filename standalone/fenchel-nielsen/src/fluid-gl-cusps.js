// fluid-gl-cusps.js — Hyperbolic cusp visibility probing and adaptive pacing schedule for fluid-gl.js.

import { flag } from './flags.js';
import { MAX_FLUID_WALLS } from './fluid-shaders-sim.js';

/**
 * Whether a packet is a well's ink far up a cusp, which the cusp's own solver alone draws: ink with no push, marked
 * `deep`, and every one of its copies past where the display shows nothing but the cusp's ink (s less the ink's
 * radius above 1.0; the display's blend of the disc's grid into the cusp's ink ends at s = 0.95). The disc's grid
 * never shows such ink, so it does not take the packet; and nor does the zoom window that stands in for the disc's
 * grid (fluid-hyp-zoom-gl.js), or a zoom near a cusp would have ink the surface's own grid has not.
 *   cusps      the domain's cusps, each with `Finv` (a 3 by 3 matrix in rows: the cusp's own chart). The first four
 *              have a solver.
 *   count      how many of the packet's copies are laid; dyeRadius: the radius its ink is laid with
 */
export function isPureCuspWell(pkt, cusps, count, dyeRadius) {
  if (!pkt || !pkt.inkOnly || !(pkt.deep > 0) || !Array.isArray(cusps) || cusps.length === 0) return false;
  const copies = pkt.copies || [];
  if (!(count > 0) || count > copies.length) return false;
  const nC = Math.min(4, cusps.length);
  const sCutoff = 1.0 + dyeRadius;
  for (let i = 0; i < count; i++) {
    const cq = copies[i].q;
    let maxS = -1e9;
    for (let ci = 0; ci < nC; ci++) {
      const m = cusps[ci].Finv;
      const den = (m[3] * cq[0] + m[4] * cq[1] + m[5] * cq[2])
        + (m[6] * cq[0] + m[7] * cq[1] + m[8] * cq[2]);
      if (den > 1e-6) {
        const s = -Math.log(den);
        if (s > maxS) maxS = s;
      }
    }
    if (!(maxS > sCutoff)) return false;
  }
  return true;
}

export function createCuspState() {
  return {
    visValid: false,
    warmupFrames: 0,
    tick: 0,
    visMaxS: new Float32Array(4),
    visCov60: new Float32Array(4),
    visCov45: new Float32Array(4),
    zoomed: [false, false, false, false],
    pacingScratch: [0, 1, 2, 3].map(() => ({
      stepVel: true,
      stepDye: true,
      dtVel: 1 / 60,
      dtDye: 1 / 60,
      velScale: 1,
      dyeAdvect: null,
    })),
  };
}

export function updateCuspVisibility(state, domain, G, cx, cy, Rpx, W, H, M, inradiusCosh, maxFoldSteps, sampleN = 15) {
  const cusps = domain && domain.cusps;
  const nC = cusps ? Math.min(4, cusps.length) : 0;
  const { visMaxS, visCov60, visCov45 } = state;
  for (let i = 0; i < 4; i++) {
    visMaxS[i] = -1e9;
    visCov60[i] = 0;
    visCov45[i] = 0;
  }
  if (nC === 0 || !(W > 0) || !(H > 0)) {
    state.visValid = false;
    return;
  }
  const walls = domain.walls || [];
  const wallCount = Math.min(MAX_FLUID_WALLS, walls.length);
  const chartId = G.chartId;
  const N = Math.max(5, sampleN | 0);
  let validSamples = 0;

  for (let iy = 0; iy < N; iy++) {
    const py = ((iy + 0.5) / N) * H;
    if (chartId === 1 && py >= G.y0) continue;
    for (let ix = 0; ix < N; ix++) {
      const px = ((ix + 0.5) / N) * W;
      let qPicX, qPicY, qPicZ;
      if (chartId === 1) {
        const ux = (px - cx) / G.S;
        const uy = Math.max(0.002, (G.y0 - py) / G.S);
        const r2 = ux * ux + uy * uy;
        const rx = ux / uy;
        const ry = (r2 - 1) / (2 * uy);
        qPicZ = (r2 + 1) / (2 * uy);
        qPicX = G.cosA * rx + G.sinA * ry;
        qPicY = -G.sinA * rx + G.cosA * ry;
      } else if (chartId === 2) {
        const kx = (px - cx) / Rpx;
        const ky = -(py - cy) / Rpx;
        const r2 = kx * kx + ky * ky;
        if (r2 >= 0.998) continue;
        qPicZ = 1 / Math.sqrt(1 - r2);
        qPicX = kx * qPicZ;
        qPicY = ky * qPicZ;
      } else {
        const zx = (px - cx) / Rpx;
        const zy = -(py - cy) / Rpx;
        const r2 = zx * zx + zy * zy;
        if (r2 >= 0.998) continue;
        const k = 1 / (1 - r2);
        qPicX = 2 * zx * k;
        qPicY = 2 * zy * k;
        qPicZ = (1 + r2) * k;
      }
      validSamples++;
      let qx = M[0] * qPicX + M[1] * qPicY + M[2] * qPicZ;
      let qy = M[3] * qPicX + M[4] * qPicY + M[5] * qPicZ;
      let qz = Math.sqrt(1 + qx * qx + qy * qy);
      for (let step = 0; step < maxFoldSteps && qz > inradiusCosh; step++) {
        let best = -1;
        let bestZn = qz * (1 - 1e-5);
        for (let wi = 0; wi < wallCount; wi++) {
          const w = walls[wi].w;
          const zn = qz * w[2] - qx * w[0] - qy * w[1];
          if (zn < bestZn) {
            bestZn = zn;
            best = wi;
          }
        }
        if (best < 0) break;
        const g = walls[best].gInv;
        const nx = g[0] * qx + g[1] * qy + g[2] * qz;
        const ny = g[3] * qx + g[4] * qy + g[5] * qz;
        qx = nx;
        qy = ny;
        qz = Math.sqrt(1 + nx * nx + ny * ny);
      }
      let bestC = -1;
      let bestS = -1e9;
      for (let ci = 0; ci < nC; ci++) {
        const m = cusps[ci].Finv;
        const ply = m[3] * qx + m[4] * qy + m[5] * qz;
        const plz = m[6] * qx + m[7] * qy + m[8] * qz;
        const den = ply + plz;
        if (den > 1e-6) {
          const s = -Math.log(den);
          if (s > bestS) {
            bestS = s;
            bestC = ci;
          }
        }
      }
      if (bestC >= 0) {
        if (bestS > visMaxS[bestC]) visMaxS[bestC] = bestS;
        if (bestS > 0.60) visCov60[bestC]++;
        if (bestS > 0.45) visCov45[bestC]++;
      }
    }
  }

  const invValid = validSamples > 0 ? 1 / validSamples : 0;
  for (let ci = 0; ci < nC; ci++) {
    visCov60[ci] *= invValid;
    visCov45[ci] *= invValid;
  }

  // Also project each cusp's canonical s = ln(2.5) ~ 0.916 interior point through M^-1 = J M^T J
  // so a small on-screen cusp spike that lands between grid probes is never misclassified as off-screen.
  const lx = 0.1;
  const ly = 1.0625;
  const lz = 1.4625;
  for (let ci = 0; ci < nC; ci++) {
    const F = cusps[ci].F;
    if (!F) continue;
    const dx = F[0] * lx + F[1] * ly + F[2] * lz;
    const dy = F[3] * lx + F[4] * ly + F[5] * lz;
    const dz = F[6] * lx + F[7] * ly + F[8] * lz;
    const pxH = M[0] * dx + M[3] * dy - M[6] * dz;
    const pyH = M[1] * dx + M[4] * dy - M[7] * dz;
    const pzH = -M[2] * dx - M[5] * dy + M[8] * dz;
    if (!(pzH >= 1)) continue;
    let sx = -1;
    let sy = -1;
    if (chartId === 1) {
      const rx = G.cosA * pxH - G.sinA * pyH;
      const ry = G.sinA * pxH + G.cosA * pyH;
      const den = pzH - ry;
      if (den > 1e-6) {
        const uy = 1 / den;
        const ux = rx * uy;
        sx = cx + ux * G.S;
        sy = G.y0 - uy * G.S;
      }
    } else if (chartId === 2) {
      sx = cx + (pxH / pzH) * Rpx;
      sy = cy - (pyH / pzH) * Rpx;
    } else {
      const inv = 1 / (1 + pzH);
      sx = cx + pxH * inv * Rpx;
      sy = cy - pyH * inv * Rpx;
    }
    if (sx >= 0 && sx <= W && sy >= 0 && sy <= H) {
      if (visMaxS[ci] < 0.92) visMaxS[ci] = 0.92;
    }
  }
  state.visValid = true;
}

export function readCuspCadence(optsObj, readKnob, isTouch, isPhone, activeMovingTouch, cuspCount, gpuHot = false) {
  const raw = optsObj && optsObj.cuspCadence ? optsObj.cuspCadence : readKnob('fluid.cuspCadence');
  const base = (raw === 'half' || raw === 'zoom' || raw === 'off') ? raw : 'auto';
  const playOrPaint = !!(optsObj && (optsObj.playing || optsObj.painting));
  const touchOn = !playOrPaint && (optsObj && 'movingTouch' in optsObj ? !!(isTouch && optsObj.movingTouch) : activeMovingTouch);
  if (touchOn && base === 'auto') return 'half';
  const fastPan = !playOrPaint && !!(optsObj && (optsObj.swipeFast || (Number.isFinite(optsObj.motionAlpha) && optsObj.motionAlpha >= 0.35)));
  if (base === 'auto' && cuspCount >= 2 && (isPhone || fastPan || (gpuHot && !playOrPaint))) return 'half';
  return base;
}

export function isCuspZoomed(state, ci) {
  if (!state.visValid) return false;
  const prev = !!(state.zoomed && state.zoomed[ci]);
  const next = prev
    ? (state.visCov60[ci] >= 0.40 && state.visMaxS[ci] >= 2.6)
    : (state.visCov60[ci] >= 0.55 && state.visMaxS[ci] >= 3.2);
  if (state.zoomed) state.zoomed[ci] = next;
  return next;
}

export function anyCuspZoomed(state, cuspCount) {
  const nC = Math.min(4, cuspCount || 0);
  if (nC <= 0 || !state.visValid) return false;
  for (let ci = 0; ci < nC; ci++) {
    if (isCuspZoomed(state, ci)) return true;
  }
  return false;
}

export function anyCuspVisible(state, cuspCount) {
  if (!state.visValid) return true;
  const nC = Math.min(4, cuspCount || 0);
  for (let ci = 0; ci < nC; ci++) {
    if (state.visMaxS[ci] > 0.55) return true;
  }
  return false;
}

export function buildCuspPacing(
  state,
  dt,
  cuspCount,
  cuspCadence = 'auto',
  highMotion = false,
  holdCusps = false,
  hasLastViewH = false,
  sliderActive = false,
  preferStagger = false
) {
  const nC = cuspCount || 0;
  if (nC <= 0) return null;
  if (cuspCadence === 'off') return null;
  const { visMaxS, visCov60, pacingScratch } = state;
  const cuspTick = state.tick;
  const lazyEnabled = flag('fluid.lazyCusp') !== false;
  if (sliderActive && lazyEnabled) {
    const visKnownSlider = !!state.visValid;
    for (let ci = 0; ci < nC; ci++) {
      const pc = pacingScratch[ci];
      const maxS = visKnownSlider ? visMaxS[ci] : 1.0;
      const cov60 = visKnownSlider ? visCov60[ci] : 1.0;
      const zoomed = isCuspZoomed(state, ci);
      pc.stepVel = zoomed;
      pc.stepDye = zoomed || !visKnownSlider || (maxS > 0.45 && cov60 >= 0.025);
      pc.dtVel = dt;
      pc.dtDye = dt;
      pc.velScale = 1;
      pc.dyeAdvect = zoomed ? null : 'semilag';
    }
    return pacingScratch;
  }
  if (cuspCadence === 'zoom') {
    // Only reached when at least one cusp is zoomed close on screen (cov60 >= 0.25 && maxS >= 2.2).
    for (let ci = 0; ci < nC; ci++) {
      const pc = pacingScratch[ci];
      if (isCuspZoomed(state, ci)) {
        pc.stepVel = true;
        pc.stepDye = true;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = highMotion ? 'semilag' : null;
      } else if (!holdCusps && !highMotion && visMaxS[ci] > 0.45) {
        const doVel = ((cuspTick + ci) % 3) === 0;
        pc.stepVel = doVel;
        pc.stepDye = true;
        pc.dtVel = Math.min(1 / 20, dt * 3);
        pc.dtDye = dt;
        pc.velScale = 3;
        pc.dyeAdvect = 'semilag';
      } else {
        pc.stepVel = false;
        pc.stepDye = false;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = 'semilag';
      }
    }
    return pacingScratch;
  }
  const useLazy = !!(flag('fluid.lazyCusp') && state.visValid && state.warmupFrames >= 6);
  if (cuspCadence === 'half') {
    // Round-robin stagger: at most 1 cusp steps velocity+pressure per frame (stride = max(2, nC)),
    // keeping semilag+seep dye at full rate on visible cusps so there are zero FBO spikes or 30 Hz strobes.
    const rrStride = Math.max(2, nC);
    const activeSlot = cuspTick % rrStride;
    for (let ci = 0; ci < nC; ci++) {
      const pc = pacingScratch[ci];
      const maxS = useLazy ? visMaxS[ci] : 1.0;
      if (isCuspZoomed(state, ci)) {
        pc.stepVel = true;
        pc.stepDye = true;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = highMotion ? 'semilag' : null;
      } else if (holdCusps) {
        pc.stepVel = false;
        pc.stepDye = maxS > 0.45;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = 'semilag';
      } else if (highMotion && useLazy && maxS <= 0.55) {
        pc.stepVel = false;
        pc.stepDye = false;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = 'semilag';
      } else if (maxS > 0.45) {
        const doVel = activeSlot === ci;
        pc.stepVel = doVel;
        pc.stepDye = true;
        pc.dtVel = Math.min(1 / 20, dt * rrStride);
        pc.dtDye = dt;
        pc.velScale = rrStride;
        pc.dyeAdvect = 'semilag';
      } else {
        const doWarm = activeSlot === ci && ((Math.floor(cuspTick / rrStride) & 1) === 0);
        pc.stepVel = doWarm;
        pc.stepDye = doWarm;
        pc.dtVel = Math.min(1 / 20, dt * rrStride * 2);
        pc.dtDye = Math.min(1 / 20, dt * rrStride * 2);
        pc.velScale = 1;
        pc.dyeAdvect = 'semilag';
      }
    }
    return pacingScratch;
  }
  if (lazyEnabled && nC >= 2) {
    // Multi-cusp orbifolds (e.g. ∞∞f, iif, iii, iiii, *iii): cap unzoomed velocity+pressure to <= 1 cusp/frame
    // round-robin (or every 2nd cycle when hypZoomGL owns the center) while keeping 60 Hz semilag dye on
    // visible cusps so there are zero 104-FBO GPU overruns or 30 Hz strobing.
    const visKnownMulti = !!state.visValid;
    const rrStride = hasLastViewH ? nC * 2 : nC;
    const activeSlot = cuspTick % rrStride;
    for (let ci = 0; ci < nC; ci++) {
      const pc = pacingScratch[ci];
      const maxS = visKnownMulti ? visMaxS[ci] : 1.0;
      const cov60 = visKnownMulti ? visCov60[ci] : 1.0;
      if (isCuspZoomed(state, ci)) {
        pc.stepVel = true;
        pc.stepDye = true;
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = highMotion ? 'semilag' : null;
      } else if (holdCusps || (highMotion && visKnownMulti && (maxS <= 0.55 || cov60 < 0.025))) {
        pc.stepVel = false;
        pc.stepDye = holdCusps && (!visKnownMulti || (maxS > 0.45 && cov60 >= 0.025));
        pc.dtVel = dt;
        pc.dtDye = dt;
        pc.velScale = 1;
        pc.dyeAdvect = 'semilag';
      } else if (!visKnownMulti || maxS > 0.45) {
        const doVel = activeSlot === ci;
        pc.stepVel = doVel;
        pc.stepDye = true;
        pc.dtVel = Math.min(1 / 20, dt * rrStride);
        pc.dtDye = dt;
        pc.velScale = rrStride;
        pc.dyeAdvect = 'semilag';
      } else {
        const doWarm = (cuspTick % nC) === ci && ((Math.floor(cuspTick / nC) & 1) === 0);
        pc.stepVel = doWarm;
        pc.stepDye = doWarm;
        pc.dtVel = Math.min(1 / 20, dt * nC * 2);
        pc.dtDye = Math.min(1 / 20, dt * nC * 2);
        pc.velScale = 1;
        pc.dyeAdvect = 'semilag';
      }
    }
    return pacingScratch;
  }
  if (lazyEnabled && nC === 1 && (preferStagger || hasLastViewH)) {
    // Single-cusp orbifolds on touch/tablet (e.g. 24∞ on iPad) or while hypZoomGL is active:
    // stagger unzoomed cusp velocity/pressure every 2nd frame (4th when touch+hypZoom) while keeping
    // 60 Hz semilag dye on visible cusps so FBO passes stay <= 46 without 30 Hz strobing.
    const visKnownSingle = !!state.visValid;
    const pc = pacingScratch[0];
    const maxS = visKnownSingle ? visMaxS[0] : 1.0;
    const cov60 = visKnownSingle ? visCov60[0] : 1.0;
    if (isCuspZoomed(state, 0)) {
      pc.stepVel = true;
      pc.stepDye = true;
      pc.dtVel = dt;
      pc.dtDye = dt;
      pc.velScale = 1;
      pc.dyeAdvect = highMotion ? 'semilag' : null;
    } else if (holdCusps || (highMotion && visKnownSingle && (maxS <= 0.55 || cov60 < 0.025))) {
      pc.stepVel = false;
      pc.stepDye = holdCusps && (!visKnownSingle || (maxS > 0.45 && cov60 >= 0.025));
      pc.dtVel = dt;
      pc.dtDye = dt;
      pc.velScale = 1;
      pc.dyeAdvect = 'semilag';
    } else if (!visKnownSingle || maxS > 0.45) {
      const stride = (hasLastViewH && preferStagger) ? 4 : 2;
      const doVel = (cuspTick % stride) === 0;
      pc.stepVel = doVel;
      pc.stepDye = true;
      pc.dtVel = Math.min(1 / 20, dt * stride);
      pc.dtDye = dt;
      pc.velScale = stride;
      pc.dyeAdvect = 'semilag';
    } else {
      const doWarm = (cuspTick & 3) === 0;
      pc.stepVel = doWarm;
      pc.stepDye = doWarm;
      pc.dtVel = Math.min(1 / 20, dt * 4);
      pc.dtDye = Math.min(1 / 20, dt * 4);
      pc.velScale = 1;
      pc.dyeAdvect = 'semilag';
    }
    return pacingScratch;
  }
  if (!useLazy && !highMotion && !holdCusps) return null;
  const visKnown = !!state.visValid;
  for (let ci = 0; ci < nC; ci++) {
    const pc = pacingScratch[ci];
    const maxS = visKnown ? visMaxS[ci] : 1.0;
    const cov60 = visKnown ? visCov60[ci] : 1.0;
    if (holdCusps && !isCuspZoomed(state, ci)) {
      pc.stepVel = false;
      pc.stepDye = maxS > 0.45 && cov60 >= 0.025;
      pc.dtVel = dt;
      pc.dtDye = dt;
      pc.velScale = 1;
      pc.dyeAdvect = 'semilag';
    } else if (highMotion && visKnown && (maxS <= 0.55 || cov60 < 0.025)) {
      // Pause offscreen/sub-threshold cusp sub-solvers during fast motion; crisp settle resumes smoothly.
      pc.stepVel = false;
      pc.stepDye = false;
      pc.dtVel = dt;
      pc.dtDye = dt;
      pc.velScale = 1;
      pc.dyeAdvect = 'semilag';
    } else if (maxS > 0.45 && cov60 >= 0.06) {
      // Prominently visible cusp (e.g. 23i, 25i UHP): full 1x velocity + MacCormack dye every frame.
      pc.stepVel = true;
      pc.stepDye = true;
      pc.dtVel = dt;
      pc.dtDye = dt;
      pc.velScale = 1;
      pc.dyeAdvect = highMotion ? 'semilag' : null;
    } else if (useLazy && maxS > 0.45) {
      // Peripheral/small cusp (e.g. iii, *iii, iiii, 22*i): stagger velocity+pressure across frames
      // while keeping 60 Hz dye advection (semilag + fused seep) so there is zero 30 Hz strobe.
      const velStride = (nC >= 3 || cov60 < 0.025) ? 3 : 2;
      const doVel = ((cuspTick + ci) % velStride) === 0;
      pc.stepVel = doVel;
      pc.stepDye = true;
      pc.dtVel = Math.min(1 / 20, dt * velStride);
      pc.dtDye = dt;
      pc.velScale = velStride;
      pc.dyeAdvect = 'semilag';
    } else if (useLazy) {
      // Completely off-screen cusp: slow keep-warm cadence (every 4th frame).
      const doWarm = ((cuspTick + ci) % 4) === 0;
      pc.stepVel = doWarm;
      pc.stepDye = doWarm;
      pc.dtVel = Math.min(1 / 20, dt * 4);
      pc.dtDye = Math.min(1 / 20, dt * 4);
      pc.velScale = 1;
      pc.dyeAdvect = 'semilag';
    } else {
      pc.stepVel = true;
      pc.stepDye = true;
      pc.dtVel = dt;
      pc.dtDye = dt;
      pc.velScale = 1;
      pc.dyeAdvect = highMotion ? 'semilag' : null;
    }
  }
  return pacingScratch;
}
