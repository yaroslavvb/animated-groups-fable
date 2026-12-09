// fluid-gl-render.js — Focused render-pass helpers for fluid-gl.js:
// spherical cubemap branch, Euclidean display branch, hyperbolic display / static-UV /
// Lie-group 2-pass tent shutter composite, legacy display fallback, and render telemetry.

import { unproject as unprojectHyp } from './chart.js';
import { sphereChartGeom, PEIRCE_TILE, PEIRCE_PERIOD } from './sphere-chart.js';
import { defaultRiemannView, clampLpPanY, unprojectEuclid, euclidScaleAt } from './euclid-chart.js';
import { flag } from './flags.js';
import { mul as hypMul, rot as hypRot, ty as hypTy, inv as hypInv, toDisc as hypToDisc } from './hyp.js';
import { MAX_FLUID_WALLS } from './fluid-shaders-sim.js';
import {
  CHILD_PPT_THRESHOLD,
  SPHERE_CHILD_PPT_THRESHOLD,
  computeHypChildPlan,
  computeSphereChildPlan,
  computeViewportPptGrid,
} from './fluid-quality.js';
import { so21StepToPSU, genLog, psuMaxTravel, eLog, eMaxTravelPx, buildPlaneLattice } from '../../two-features-two-handles/src/motion-60hz.js';
import { resolveBlurPlan } from './chain-gl-geom.js';
import {
  applyMat3H,
  toColMajor3,
  invO21Mul,
  fillFlowTapMatsH,
  uhpFlowTravelPx,
} from './fluid-gl-programs.js';
import {
  updateCuspVisibility,
  anyCuspZoomed,
  anyCuspVisible,
} from './fluid-gl-cusps.js';

const COS_PI_12 = 0.9659258262890683;
const IDENTITY_MAT3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const CUSP_DYE_UNIFORMS = ['uCuspDye0', 'uCuspDye1', 'uCuspDye2', 'uCuspDye3'];

// Pre-allocated scratch containers reused across render() frames (zero hot-path allocations).
const invO21Scratch = new Float64Array(9);
const uhpProbesBase = [
  [0, 0], [0, 0], [0, 0], [0, 0],
  [0, 0], [0, 0], [0, 0], [0, 0],
];
const hypSyncScratch = { hypPlan: null, parentGridH: null, hypChildOn: false };
const hypUvScratch = { showCusps: false, needCuspUv: false, canCacheUv: false };

function setMeshUniforms(gl, u, cx, cy, W, H, meshMode, meshR, meshYMax) {
  gl.uniform1i(u.uMeshMode, meshMode);
  gl.uniform2f(u.uCenter, cx, cy);
  gl.uniform2f(u.uSize, W, H);
  if (u.uMeshR !== undefined && u.uMeshR !== null) gl.uniform1f(u.uMeshR, meshR);
  if (u.uMeshYMax !== undefined && u.uMeshYMax !== null) gl.uniform1f(u.uMeshYMax, meshYMax);
}

function bindHypChildDisplay(ctx, u, hypOn = false, nTaps = 0, mAlphaR = 0, activePlay = false) {
  if (!u) return;
  const gl = ctx.gl;
  const hypZoomGL = ctx.hypZoomGL;
  const mat3Scratch = ctx.mat3Scratch;
  if (hypOn && hypZoomGL && hypZoomGL.isActive()) {
    const hr = hypZoomGL.halfR();
    const tapOver = (!activePlay && nTaps >= 6) ? Math.max(0, (nTaps - 5) / 3) : 0;
    const mThresh = activePlay ? 0.78 : 0.45;
    const mDenom = activePlay ? 0.22 : 0.40;
    const mOver = mAlphaR > mThresh ? Math.max(0, (mAlphaR - mThresh) / mDenom) : 0;
    const targetShutFade = Math.max(0, 1 - Math.min(1, Math.max(tapOver, mOver)));
    if (!Number.isFinite(ctx.hypShutFade)) ctx.hypShutFade = targetShutFade;
    else ctx.hypShutFade += (targetShutFade - ctx.hypShutFade) * 0.25;
    const bw = hypZoomGL.blendWeight() * ctx.hypShutFade;
    ctx.lastHypEffBlend = bw;
    if (u.uHypChildDye !== undefined && u.uHypChildDye !== null) {
      gl.uniform1i(u.uHypChildDye, hypZoomGL.dyeTex().attach(6));
    }
    if (u.uHypChildParams !== undefined && u.uHypChildParams !== null) {
      gl.uniform2f(u.uHypChildParams, hr > 0 ? 0.5 / hr : 0, bw);
    }
    if (u.uHypChildDyeRes !== undefined && u.uHypChildDyeRes !== null) {
      gl.uniform1f(u.uHypChildDyeRes, hypZoomGL.dyeRes);
    }
    if (u.uHypChildInvC !== undefined && u.uHypChildInvC !== null) {
      const invC = typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : IDENTITY_MAT3;
      gl.uniformMatrix3fv(u.uHypChildInvC, false, toColMajor3(invC, mat3Scratch));
    }
  } else {
    ctx.lastHypEffBlend = 0;
    if (u.uHypChildDye !== undefined && u.uHypChildDye !== null) gl.uniform1i(u.uHypChildDye, 0);
    if (u.uHypChildParams !== undefined && u.uHypChildParams !== null) gl.uniform2f(u.uHypChildParams, 0, 0);
    if (u.uHypChildDyeRes !== undefined && u.uHypChildDyeRes !== null) gl.uniform1f(u.uHypChildDyeRes, 0);
    if (u.uHypChildInvC !== undefined && u.uHypChildInvC !== null) {
      gl.uniformMatrix3fv(u.uHypChildInvC, false, toColMajor3(IDENTITY_MAT3, mat3Scratch));
    }
  }
}

function bindCuspDisplay(gl, cuspGL, u, hasCusps, show = true) {
  if (hasCusps && show) {
    cuspGL.bindForDisplay(u, 0);
  } else {
    if (u.uCuspCount !== undefined && u.uCuspCount !== null) gl.uniform1i(u.uCuspCount, 0);
    for (let i = 0; i < CUSP_DYE_UNIFORMS.length; i++) {
      const name = CUSP_DYE_UNIFORMS[i];
      if (u[name] !== undefined && u[name] !== null) gl.uniform1i(u[name], 0);
    }
  }
}

function bindEuclidChartUniforms(ctx, frame, u) {
  if (!u) return;
  const gl = ctx.gl;
  const mat3Scratch = ctx.mat3Scratch;
  const { Ge, euclidChartId, Rpx, curDpr, cx, cy, subtypeE, shut, before } = frame;
  if (u.uEuclidChart !== undefined && u.uEuclidChart !== null) {
    gl.uniform1i(u.uEuclidChart, euclidChartId);
  }
  if (u.uRpx !== undefined && u.uRpx !== null) gl.uniform1f(u.uRpx, Ge ? Ge.Rpx : Rpx);
  if (u.uDpr !== undefined && u.uDpr !== null) gl.uniform1f(u.uDpr, curDpr);
  if (u.uCenter !== undefined && u.uCenter !== null) gl.uniform2f(u.uCenter, Ge ? Ge.cx : cx, Ge ? Ge.cy : cy);
  if (u.uEuclidParam !== undefined && u.uEuclidParam !== null && Ge) {
    if (euclidChartId === 1) gl.uniform4f(u.uEuclidParam, Ge.projR, 0, 0, 0);
    else if (euclidChartId === 2) gl.uniform4f(u.uEuclidParam, Ge.stereoR, 0, 0, 0);
    else if (euclidChartId === 3) gl.uniform4f(u.uEuclidParam, Ge.ringKappa, Ge.ringMid, 0, 0);
    else if (euclidChartId === 4) gl.uniform4f(u.uEuclidParam, Ge.lpScale, Ge.lpLogCenter, 0, 0);
    else gl.uniform4f(u.uEuclidParam, 0, 0, 0, 0);
  }
  if (u.uRiemannT !== undefined && u.uRiemannT !== null) {
    mat3Scratch.set((Ge && Ge.riemannView) || defaultRiemannView(subtypeE || 'wallpaper'));
    gl.uniformMatrix3fv(u.uRiemannT, false, mat3Scratch);
  }
  if (u.uRiemannTPrev !== undefined && u.uRiemannTPrev !== null) {
    const rvPrev = (shut && before && Array.isArray(before.riemannView) && before.riemannView.length === 9)
      ? before.riemannView
      : ((Ge && Ge.riemannView) || defaultRiemannView(subtypeE || 'wallpaper'));
    mat3Scratch.set(rvPrev);
    gl.uniformMatrix3fv(u.uRiemannTPrev, false, mat3Scratch);
  }
  if (u.uLpPanYPrev !== undefined && u.uLpPanYPrev !== null) {
    const lpCenterCur = Ge ? Ge.lpLogCenter : 0;
    const lpCenterPrev = (Ge && shut && before && Number.isFinite(before.lpPanY))
      ? Ge.lpLogR0 + clampLpPanY(before.lpPanY)
      : lpCenterCur;
    gl.uniform1f(u.uLpPanYPrev, lpCenterPrev);
  }
}

function recordRenderTransitionsAndMetrics(
  ctx,
  frame,
  simRes,
  dyeRes,
  filterName,
  effBloom,
  childActive,
  childSpan,
  childBlend,
  ppt,
  centerPpt,
  worstPpt,
  source,
  parentWorstPpt = worstPpt
) {
  const { W, H, wPx, hPx, tierR, activeDrs } = frame;
  const { prevRenderInfo, pendingTransitions } = ctx;
  const domainSeq = ctx.domainSeq;
  if (ctx.renderCount >= 2 && prevRenderInfo.domainSeq === domainSeq) {
    const prevArea = prevRenderInfo.wPx * prevRenderInfo.hPx;
    const curArea = wPx * hPx;
    if (prevArea > 0 && prevRenderInfo.W === W && prevRenderInfo.H === H && Math.max(curArea / prevArea, prevArea / curArea) >= 1.20) {
      pendingTransitions.push({
        kind: 'render-res',
        fromPx: `${prevRenderInfo.wPx}x${prevRenderInfo.hPx}`,
        toPx: `${wPx}x${hPx}`,
        areaRatio: +(curArea / prevArea).toFixed(2),
        tier: tierR,
        abrupt: false,
      });
    }
    if ((prevRenderInfo.displayFilter && prevRenderInfo.displayFilter !== filterName)
      || (prevRenderInfo.bloomLevels && prevRenderInfo.bloomLevels !== effBloom)) {
      pendingTransitions.push({
        kind: 'quality-switch',
        fromTier: prevRenderInfo.tier,
        toTier: tierR,
        fromFilter: prevRenderInfo.displayFilter,
        toFilter: filterName,
        fromBloom: prevRenderInfo.bloomLevels,
        toBloom: effBloom,
        abrupt: false,
      });
    }
    if (!prevRenderInfo.childActive && childActive && !pendingTransitions.some((x) => x && x.kind === 'child-init')) {
      pendingTransitions.push({
        kind: 'child-init',
        tier: tierR,
        prevBlend: +prevRenderInfo.childBlend.toFixed(3),
        toBlend: +childBlend.toFixed(3),
        initial: ctx.rendersSinceDomain <= 45,
        abrupt: false,
      });
    } else if (prevRenderInfo.childActive && !childActive) {
      const trKind = prevRenderInfo.childBlend > 0.15 ? 'child-drop' : 'child-exit';
      if (!pendingTransitions.some((x) => x && x.kind === trKind)) {
        pendingTransitions.push({
          kind: trKind,
          tier: tierR,
          prevBlend: +prevRenderInfo.childBlend.toFixed(3),
          abrupt: false,
        });
      }
    }
  }
  prevRenderInfo.W = W; prevRenderInfo.H = H;
  prevRenderInfo.wPx = wPx; prevRenderInfo.hPx = hPx;
  prevRenderInfo.dyeRes = dyeRes;
  prevRenderInfo.simRes = simRes;
  prevRenderInfo.tier = tierR;
  prevRenderInfo.displayFilter = filterName;
  prevRenderInfo.bloomLevels = effBloom;
  prevRenderInfo.drsScale = activeDrs;
  prevRenderInfo.childActive = childActive;
  prevRenderInfo.childBlend = childBlend;
  prevRenderInfo.domainSeq = domainSeq;

  const pWorst = Number.isFinite(parentWorstPpt) && parentWorstPpt > 0 ? parentWorstPpt : worstPpt;
  const effWorstForSim = (!ctx.multiscale && childActive) ? pWorst : worstPpt;
  const rawDpr = Number.isFinite(frame.args && frame.args.dpr) && frame.args.dpr > 0 ? frame.args.dpr : frame.curDpr;
  const canvasUpscale = frame.curDpr > 0 ? Math.max(1, rawDpr / frame.curDpr) : 1;
  ctx.lastFidelityMetrics = {
    ppt,
    centerPpt,
    worstPpt,
    parentWorstPpt: pWorst,
    simPpt: effWorstForSim * (dyeRes / Math.max(32, simRes)),
    canvasUpscale,
    simRes,
    dyeRes,
    drsScale: activeDrs,
    canvasW: wPx,
    canvasH: hPx,
    displayFilter: filterName,
    bloomLevels: effBloom,
    tier: tierR,
    childActive,
    childSpan,
    childBlend,
    wPx,
    hPx,
    source,
  };
}

export function renderSphericalBranch(ctx, frame) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, chart, zoom, dark, picToDom, before,
    useBilinear, tierR, zooming, shut, nTaps, shutOpen, turnVal, shutFilter,
    bloomLevels, mAlphaR,
  } = frame;
  const { isPhone, isTouch, prevRenderInfo, pendingTransitions } = ctx;
  const currentDomain = ctx.currentDomain;
  const renderCount = ctx.renderCount;
  const activeMovingTouch = ctx.activeMovingTouch;
  const simTime = ctx.simTime;

  ctx.lastSceneTex = null;
  const sg = ctx.ensureSphereGL();
  if (!sg) return false;
  const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
  const lowTierS = ctx.readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
  const spPlan = computeSphereChildPlan(chart, {
    W,
    H,
    zoom,
    peircePan: picToDom && picToDom.peircePan,
    view: picToDom && picToDom.view,
    Gs,
  });
  const activePlayOrPaint = !!(frame.playing || frame.painting);
  const parentGridS = computeViewportPptGrid(currentDomain, chart, {
    W,
    H,
    zoom,
    dpr: curDpr,
    dyeRes: 2 * (sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES),
    peircePan: picToDom && picToDom.peircePan,
    view: picToDom && picToDom.view,
  });
  let sphereChildOn = false;
  const sphereFlagOn = !!flag('fluid.sphereZoom');
  const existingSphereZoom = ctx.sphereZoomGL;
  const sphereWasActive = !!(existingSphereZoom && existingSphereZoom.isActive());
  const enterPptS = (chart === 'peirce' && zoom < 1.35)
    ? Math.min(parentGridS.worstPpt, parentGridS.centerPpt * 1.35)
    : parentGridS.worstPpt;
  const wantSphereEnter = !lowTierS && sphereFlagOn && (zoom >= 1.48 || enterPptS > Math.max(SPHERE_CHILD_PPT_THRESHOLD, 1.85));
  if (wantSphereEnter || (sphereFlagOn && !lowTierS && sphereWasActive)) {
    const szReady = !!(existingSphereZoom && (existingSphereZoom.isReady() || (ctx.hasParallelCompile && existingSphereZoom.pollReady())));
    const allowColdDeferS = !activePlayOrPaint;
    const deferColdChildS = !szReady && (zooming || (allowColdDeferS && (shut || activeMovingTouch || ((isPhone || isTouch) && (renderCount < 6 || (isPhone && (renderCount & 1) === 1))))));
    if (deferColdChildS) {
      if (!existingSphereZoom && ctx.hasParallelCompile && !(isPhone || isTouch)) {
        const szBg = ctx.ensureSphereZoomGL({ staggered: true });
        if (szBg) szBg.pollReady();
      }
      ctx.lastViewS = null;
      const szCur = ctx.sphereZoomGL;
      sphereChildOn = !!(szCur && szCur.isActive());
    } else {
      ctx.lastViewS = {
        B: spPlan.B,
        wantHalfR: spPlan.wantHalfR,
        zoom,
        parentPpt: parentGridS.worstPpt,
        forceFadeOut: false,
      };
      const szg = ctx.sphereZoomGL || ctx.ensureSphereZoomGL({ staggered: isPhone || isTouch || ctx.hasParallelCompile });
      if (szg) {
        if (!szg.isReady()) {
          if (ctx.hasParallelCompile && !isPhone && !isTouch) szg.pollReady();
          else szg.warmStep(1);
        }
        if (szg.isReady()) {
          if (renderCount >= 6 && (!shut || activePlayOrPaint) && (!activeMovingTouch || activePlayOrPaint) && typeof szg.isSplatReady === 'function' && !szg.isSplatReady()) {
            szg.warmStep(1);
          }
          const sParentTex = typeof sg.dyeTex === 'function' ? sg.dyeTex() : null;
          const sParentVelTex = typeof sg.velTex === 'function' ? sg.velTex() : null;
          sphereChildOn = szg.syncWindow(currentDomain, {
            B: spPlan.B,
            wantHalfR: spPlan.wantHalfR,
            zoom,
            parentPpt: enterPptS,
            parentVelTex: sParentVelTex,
            parentDyeTex: sParentTex,
            simTime,
            dt: ctx.lastStepDt,
          });
          const tr = typeof szg.didTransition === 'function' ? szg.didTransition() : null;
          if (tr) pendingTransitions.push(tr);
          ctx.setVp(0, 0);
        }
      }
    }
  } else {
    if (existingSphereZoom && existingSphereZoom.isActive()) {
      if (!sphereFlagOn) {
        ctx.lastViewS = null;
        const prevBlend = typeof existingSphereZoom.blendWeight === 'function' ? existingSphereZoom.blendWeight() : 0;
        if (prevBlend > 0.15) {
          pendingTransitions.push({
            kind: 'child-drop',
            prevBlend: +prevBlend.toFixed(3),
            tier: tierR,
            abrupt: prevBlend >= 0.45 && lowTierS,
            score: Math.min(0.95, 0.35 + prevBlend * 0.4),
          });
        }
        existingSphereZoom.invalidate();
      } else {
        const sParentTex = typeof sg.dyeTex === 'function' ? sg.dyeTex() : null;
        const sParentVelTex = typeof sg.velTex === 'function' ? sg.velTex() : null;
        ctx.lastViewS = {
          B: spPlan.B,
          wantHalfR: spPlan.wantHalfR,
          zoom,
          parentPpt: parentGridS.worstPpt,
          forceFadeOut: true,
        };
        sphereChildOn = existingSphereZoom.syncWindow(currentDomain, {
          B: spPlan.B,
          wantHalfR: spPlan.wantHalfR,
          zoom,
          parentPpt: enterPptS,
          parentVelTex: sParentVelTex,
          parentDyeTex: sParentTex,
          simTime,
          dt: ctx.lastStepDt,
          forceFadeOut: true,
        });
        const tr = typeof existingSphereZoom.didTransition === 'function' ? existingSphereZoom.didTransition() : null;
        if (tr) pendingTransitions.push(tr);
        ctx.setVp(0, 0);
      }
    } else {
      ctx.lastViewS = null;
    }
    if (!lowTierS && sphereFlagOn && renderCount >= (ctx.hasParallelCompile ? 1 : 6) && !zooming && !shut && !activeMovingTouch && (!isPhone || (renderCount & 1) === 0)) {
      const szg = ctx.sphereZoomGL || ctx.ensureSphereZoomGL({ staggered: isPhone || isTouch || ctx.hasParallelCompile });
      if (szg && (!szg.isReady() || (typeof szg.isSplatReady === 'function' && !szg.isSplatReady()))) {
        if (ctx.hasParallelCompile && !isPhone && !isTouch) szg.pollReady();
        else szg.warmStep(1);
      }
    }
  }
  if (!zooming && (!shut || activePlayOrPaint) && !activeMovingTouch && renderCount >= (ctx.hasParallelCompile ? 1 : (isPhone || isTouch ? 6 : 2)) && typeof sg.warmStep === 'function') {
    sg.warmStep(1);
  }

  const bp = (bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  const bloomActive = !!(bp && bp.beginScene(wPx, hPx));
  const targetFbo = bloomActive ? bp.sceneFbo() : null;
  const ok = sg.render({
    wPx,
    hPx,
    W,
    H,
    cx,
    cy,
    Rpx,
    chart,
    zoom,
    dark,
    picToDom,
    before,
    nTaps,
    open: shutOpen,
    turn: turnVal,
    filter: useBilinear,
    simTime,
    targetFbo,
    tier: tierR,
  });
  ctx.lastFlowTaps = (ok && shut && typeof sg.lastBlurStats === 'function') ? sg.lastBlurStats() : null;
  const sphereZoomGL = ctx.sphereZoomGL;
  let sphereComposited = false;
  if (ok && sphereChildOn && sphereZoomGL && sphereZoomGL.isActive() && sphereZoomGL.blendWeight() > 0.002) {
    sphereComposited = !!sphereZoomGL.composite({
      targetFbo: targetFbo ? targetFbo.fbo : null,
      wPx,
      hPx,
      W,
      H,
      cx,
      cy,
      Rpx,
      curDpr,
      chart,
      zoom,
      dark,
      picToDom,
      simTime,
      filter: shutFilter,
      open: shutOpen,
      motionAlpha: mAlphaR,
      nTaps,
      activePlay: !!frame.playing,
    });
    ctx.setVp(0, 0);
  }
  if (ok && bloomActive) {
    bp.endAndComposite({ dark, wPx, hPx, levels: bloomLevels, motionAlpha: mAlphaR, paintShine: ctx.paintShine });
    ctx.lastSceneTex = bp.sceneTex();
  }
  const sChildBlendRaw = (ok && sphereChildOn && sphereComposited && sphereZoomGL && sphereZoomGL.isActive())
    ? (typeof sphereZoomGL.effectiveBlendWeight === 'function' ? sphereZoomGL.effectiveBlendWeight() : sphereZoomGL.blendWeight())
    : 0;
  const sChildActive = !!(sphereChildOn && sphereComposited && sphereZoomGL && sphereZoomGL.isActive()
    && (prevRenderInfo.childActive ? sChildBlendRaw > 0.02 : sChildBlendRaw > 0.15));
  const lastViewS = ctx.lastViewS;
  const fidelityGridS = computeViewportPptGrid(currentDomain, chart, {
    W,
    H,
    zoom,
    dpr: curDpr,
    dyeRes: 2 * (sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES),
    peircePan: picToDom && picToDom.peircePan,
    view: picToDom && picToDom.view,
    sphereChild: sChildActive
      ? {
          active: true,
          B: lastViewS ? lastViewS.B : spPlan.B,
          halfR: sphereZoomGL.halfR(),
          dyeRes: sphereZoomGL.dyeRes,
          blendWeight: sChildBlendRaw,
        }
      : null,
  });
  const sFilterName = useBilinear ? 'bilinear' : 'catmull';
  const sEffBloom = bloomActive ? bloomLevels : 0;
  const sChildBlend = sChildActive ? sChildBlendRaw : 0;
  const sDyeRes = 2 * (sg.dyeFaceRes || ctx.SPHERE_DYE_FACE_RES);
  const sSimRes = 2 * (sg.simFaceRes || ctx.SPHERE_SIM_FACE_RES);
  recordRenderTransitionsAndMetrics(
    ctx,
    frame,
    sSimRes,
    sDyeRes,
    sFilterName,
    sEffBloom,
    sChildActive,
    sChildActive ? 2 * sphereZoomGL.halfR() : 0,
    sChildBlend,
    fidelityGridS.worstPpt,
    fidelityGridS.centerPpt,
    fidelityGridS.worstPpt,
    'fluid-s'
  );
  ctx.setVp(wPx, hPx);
  ctx.setLastWritten(null, false);
  return ok;
}

export function renderLegacyDisplayBranch(ctx, frame) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, scaleE, chart, zoom, G, euclidChartId,
    picToDom, dark, before, useBilinear, kindNow, shut, nTaps, shutOpen, turnVal, cuspCadenceR,
  } = frame;
  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const cuspGL = ctx.cuspGL;
  const hasCusps = kindNow === 'H' && !!(cuspGL && cuspGL.count() > 0);

  ctx.lastSceneTex = null;
  ctx.ensureDisplayP();
  const displayP = ctx.displayP;
  const bp = (frame.bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  const bloomActive = !!(bp && bp.beginScene(wPx, hPx));
  if (!bloomActive) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    ctx.syncViewport(wPx, hPx);
  } else {
    ctx.setVp(0, 0);
  }
  if (kindNow === 'E' && (currentDomain.frieze || euclidChartId !== 0)) {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  gl.useProgram(displayP.prog);
  gl.uniform1i(displayP.u.uDye, ctx.shownDye().attach(0));
  ctx.setDomainModeUniforms(displayP.u);
  gl.uniform1i(displayP.u.uDyeRes, ctx.DYE_RES);
  gl.uniform1i(displayP.u.uChart, G.chartId);
  gl.uniform4f(displayP.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
  gl.uniform2f(displayP.u.uCenter, cx, cy);
  gl.uniform1f(displayP.u.uRpx, Rpx);
  gl.uniform1f(displayP.u.uDpr, curDpr);
  gl.uniform2f(displayP.u.uSize, W, H);
  gl.uniform2f(displayP.u.uInvPxScale, W / wPx, H / hPx);
  gl.uniform1f(displayP.u.uDark, dark ? 1.0 : 0.0);
  if (displayP.u.uFilter !== undefined && displayP.u.uFilter !== null) {
    gl.uniform1i(displayP.u.uFilter, useBilinear);
  }
  gl.uniform1i(displayP.u.uTaps, nTaps);
  gl.uniform1f(displayP.u.uOpen, shutOpen);
  gl.uniform1f(displayP.u.uTurn, turnVal);

  if (kindNow === 'E') {
    const Vi = (picToDom && picToDom.Vi) || IDENTITY_MAT3;
    bindEuclidChartUniforms(ctx, frame, displayP.u);
    gl.uniform1f(displayP.u.uScaleE, scaleE);
    gl.uniform4f(displayP.u.uVi0, Vi[0], Vi[1], Vi[2], 0);
    gl.uniform4f(displayP.u.uVi1, Vi[3], Vi[4], Vi[5], 0);
    if (shut) {
      const Vp = before.Vi || Vi;
      gl.uniform4f(displayP.u.uVi0p, Vp[0], Vp[1], Vp[2], 0);
      gl.uniform4f(displayP.u.uVi1p, Vp[3], Vp[4], Vp[5], 0);
    }
  } else if (kindNow === 'S') {
    const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
    const V = (picToDom && picToDom.view) || IDENTITY_MAT3;
    const Vt = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
    gl.uniform1i(displayP.u.uSphereChart, Gs.chartId);
    gl.uniform1f(displayP.u.uSphereScale, Gs.S);
    gl.uniform2f(displayP.u.uPeircePan, Gs.ox, Gs.oy);
    gl.uniformMatrix3fv(displayP.u.uPicToDom, false, toColMajor3(Vt, ctx.mat3Scratch));
    if (shut) {
      const B = before.view;
      gl.uniformMatrix3fv(displayP.u.uPicToDomPrev, false, toColMajor3([B[0], B[3], B[6], B[1], B[4], B[7], B[2], B[5], B[8]], ctx.mat3Scratch));
      const bp = before.peircePan || [Gs.ox, Gs.oy];
      let dux = bp[0] - Gs.ox, duy = bp[1] - Gs.oy;
      if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD; else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
      if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD; else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
      gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox + dux, Gs.oy + duy);
    } else {
      gl.uniform2f(displayP.u.uPeircePanPrev, Gs.ox, Gs.oy);
    }
  } else {
    const M = (picToDom && picToDom.M) || IDENTITY_MAT3;
    const wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
    gl.uniformMatrix3fv(displayP.u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
    if (shut) gl.uniformMatrix3fv(displayP.u.uPicToDomPrev, false, toColMajor3(before.M, ctx.mat3Scratch));
    gl.uniform1i(displayP.u.uWallCount, wallCount);
    gl.uniform1i(displayP.u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
  }

  if (kindNow === 'H' && hasCusps && cuspCadenceR === 'zoom') {
    const M = (picToDom && picToDom.M) || IDENTITY_MAT3;
    updateCuspVisibility(ctx.cuspState, currentDomain, G, cx, cy, Rpx, W, H, M, ctx.inradiusCosh, ctx.MAX_FOLD_STEPS, frame.activeMovingTouch ? 9 : 15);
  }
  const showCuspsFallback = hasCusps && cuspCadenceR !== 'off' && (cuspCadenceR !== 'zoom' || anyCuspZoomed(ctx.cuspState, cuspGL.count()));
  bindCuspDisplay(gl, cuspGL, displayP.u, hasCusps, showCuspsFallback);

  gl.bindVertexArray(ctx.emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (bloomActive) {
    bp.endAndComposite({ dark, wPx, hPx });
    ctx.setVp(0, 0);
    ctx.lastSceneTex = bp.sceneTex();
  }
  gl.bindVertexArray(null);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, null);
  ctx.setLastWritten(null, false);
  return true;
}

export function renderEuclideanBranch(ctx, frame, out) {
  const {
    args, W, H, wPx, hPx, cx, cy, Rpx, curDpr, scaleE, chart, zoom, Ge, euclidChartId, subtypeE,
    picToDom, dark, before, useBilinear, zooming, shut, nTaps, shutOpen, turnVal, shutFilter,
  } = frame;
  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const { isPhone, isTouch, prevRenderInfo, pendingTransitions } = ctx;
  const renderCount = ctx.renderCount;
  const activeMovingTouch = ctx.activeMovingTouch;
  const simTime = ctx.simTime;
  const DYE_RES = ctx.DYE_RES;

  const Vi = (picToDom && picToDom.Vi) || IDENTITY_MAT3;
  const lowTierE = ctx.readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
  const eMax = Math.max(
    Math.hypot(currentDomain.e1[0], currentDomain.e1[1]),
    Math.hypot(currentDomain.e2[0], currentDomain.e2[1])
  );
  let camX = Vi[2];
  let camY = Vi[5];
  let wantSpan;
  if (euclidChartId === 2 && Ge) {
    const uc = unprojectEuclid(Ge, cx, cy);
    if (uc && uc.z) {
      let wx = Vi[0] * uc.z[0] + Vi[1] * uc.z[1] + Vi[2];
      let wy = Vi[3] * uc.z[0] + Vi[4] * uc.z[1] + Vi[5];
      const wMax = 1.5 * (Ge.stereoR || 2.1);
      const wl = Math.hypot(wx, wy);
      if (wl > wMax && wl > 1e-6) { wx *= wMax / wl; wy *= wMax / wl; }
      camX = wx;
      camY = wy;
    }
    const cScale = (uc && uc.z && euclidScaleAt(Ge, uc.z)) || ((2 * Rpx) / Math.max(1e-4, Ge.stereoR || 2.1));
    wantSpan = Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, cScale)));
  } else {
    const rotated = Math.abs(Vi[1]) > 0.05;
    const rawWantSpan = (rotated ? Math.hypot(W, H) * 1.06 : Math.max(W, H) * 1.12) / Math.max(1e-4, scaleE);
    wantSpan = euclidChartId === 0
      ? (currentDomain.rosette ? Math.min(eMax * 0.91, rawWantSpan) : rawWantSpan)
      : Math.max(0.25, Math.min(eMax * 0.92, (0.75 * Math.hypot(W, H)) / Math.max(1e-4, Ge ? Ge.originScale : scaleE)));
  }
  const parentGridE = computeViewportPptGrid(currentDomain, chart, {
    W,
    H,
    zoom,
    dpr: curDpr,
    dyeRes: DYE_RES,
    cx,
    cy,
    Rpx,
    scaleE,
    subtype: subtypeE,
    cellScale: args.cellScale || 1,
    riemannView: args.riemannView,
    lpPanY: args.lpPanY || 0,
    Vi,
  });
  const activePlayOrPaintE = !!(frame.playing || frame.painting);
  const ringR0 = (euclidChartId === 3 && Ge) ? (Ge.ringMid * Math.exp(-(currentDomain.stripHalf || 1.5) / Math.max(1e-4, Ge.ringKappa))) : 0;
  const ringOffscreen = euclidChartId === 3 && ringR0 > 0.5 * Math.hypot(W, H);
  const canChildE = !ringOffscreen && (euclidChartId !== 0 || zoom > 1.25 || wantSpan < eMax * 0.92);
  const canStayChildE = !ringOffscreen && (euclidChartId !== 0 || zoom > 1.08 || wantSpan < eMax * 1.12);
  const existingZoomGL = ctx.zoomGL;
  const zoomWasActive = !!(existingZoomGL && existingZoomGL.isActive());
  const enterChildPptE = euclidChartId === 2 ? 1.25 : CHILD_PPT_THRESHOLD;
  const wantChildE = !lowTierE && canChildE && (zoom > 1.25 || parentGridE.worstPpt > enterChildPptE || (euclidChartId === 0 && currentDomain.rosette && wantSpan < eMax * 0.92));
  let zoomChildOn = false;
  if (wantChildE || (!lowTierE && zoomWasActive && canStayChildE)) {
    const needChild = existingZoomGL || canChildE;
    const zgReady = !!(existingZoomGL && (existingZoomGL.isReady() || (ctx.hasParallelCompile && existingZoomGL.pollReady())));
    const allowColdDeferE = !activePlayOrPaintE;
    const deferColdChildE = !zgReady && (zooming || (allowColdDeferE && (shut || activeMovingTouch || ((isPhone || isTouch) && (renderCount < 6 || (isPhone && (renderCount & 1) === 1))))));
    if (deferColdChildE) {
      // Hold cold zoom child FBO creation/reseeds steady during active pinch/wheel/swipe.
      // If KHR_parallel_shader_compile is available, start compiling child shaders off the main thread.
      if (needChild && !existingZoomGL && ctx.hasParallelCompile && !(isPhone || isTouch)) {
        const zgBg = ctx.ensureZoomGL({ staggered: true });
        if (zgBg) zgBg.pollReady();
      }
      ctx.lastViewE = null;
      const zgCur = ctx.zoomGL;
      if (zgCur && zgCur.isActive()) {
        const rc = zgCur.rect();
        const halfS = 0.5 * rc.span;
        zoomChildOn = rc.span > 0
          && wantSpan <= rc.span * 0.98
          && Math.abs(camX - (rc.originX + halfS)) + 0.5 * wantSpan <= halfS
          && Math.abs(camY - (rc.originY + halfS)) + 0.5 * wantSpan <= halfS;
      }
    } else {
      ctx.lastViewE = { camX, camY, wantSpan, zoom, forceFadeOut: false, synced: false };
      if (needChild) {
        const zg = ctx.zoomGL || ctx.ensureZoomGL({ staggered: isPhone || isTouch || ctx.hasParallelCompile });
        if (zg) {
          if (!zg.isReady()) {
            if (ctx.hasParallelCompile && !isPhone && !isTouch) zg.pollReady();
            else zg.warmStep(1);
          }
          if (zg.isReady()) {
            if (renderCount >= 6 && (!shut || activePlayOrPaintE) && (!activeMovingTouch || activePlayOrPaintE) && typeof zg.isSplatReady === 'function' && !zg.isSplatReady()) {
              zg.warmStep(1);
            }
            ctx.lastViewE.synced = true;
            zoomChildOn = zg.syncWindow(currentDomain, {
              camX,
              camY,
              wantSpan,
              zoom,
              parentVelTex: ctx.velFbo.read,
              parentDyeTex: ctx.shownDye(),
              parentDyeRes: DYE_RES,
              simTime,
              dt: ctx.lastStepDt,
            });
            const tr = typeof zg.didTransition === 'function' ? zg.didTransition() : null;
            if (tr) pendingTransitions.push(tr);
            ctx.setVp(0, 0);
          }
        }
      }
    }
  } else {
    if (existingZoomGL && existingZoomGL.isActive()) {
      ctx.lastViewE = { camX, camY, wantSpan, zoom, forceFadeOut: true, synced: true };
      zoomChildOn = existingZoomGL.syncWindow(currentDomain, {
        camX,
        camY,
        wantSpan,
        zoom,
        parentVelTex: ctx.velFbo.read,
        parentDyeTex: ctx.shownDye(),
        parentDyeRes: DYE_RES,
        simTime,
        dt: ctx.lastStepDt,
        forceFadeOut: true,
      });
      const tr = typeof existingZoomGL.didTransition === 'function' ? existingZoomGL.didTransition() : null;
      if (tr) pendingTransitions.push(tr);
      ctx.setVp(0, 0);
    } else {
      ctx.lastViewE = null;
    }
    if (!lowTierE && renderCount >= (ctx.hasParallelCompile ? 1 : 6) && !zooming && (!shut || activePlayOrPaintE) && !activeMovingTouch && (!isPhone || (renderCount & 1) === 0)) {
      const zg = ctx.zoomGL || ctx.ensureZoomGL({ staggered: true });
      if (zg && (!zg.isReady() || (typeof zg.isSplatReady === 'function' && !zg.isSplatReady()))) {
        if (ctx.hasParallelCompile && !isPhone && !isTouch) zg.pollReady();
        else zg.warmStep(1);
      }
    }
  }

  out.bloomPassRef = (frame.bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  out.bloomActive = !!(out.bloomPassRef && out.bloomPassRef.beginScene(wPx, hPx));
  if (!out.bloomActive) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    ctx.syncViewport(wPx, hPx);
    if (currentDomain.frieze || euclidChartId !== 0) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  } else {
    ctx.setVp(0, 0);
  }

  const invE = currentDomain.inv;
  const invPxX = W / wPx;
  const invPxY = H / hPx;
  const sx = invPxX / scaleE;
  const ox = -cx / scaleE;
  const sy = invPxY / scaleE;
  const oy = (cy - H) / scaleE;
  const ax = invE[0] * Vi[0] + invE[1] * Vi[3];
  const ay = invE[0] * Vi[1] + invE[1] * Vi[4];
  const at = invE[0] * Vi[2] + invE[1] * Vi[5];
  const bx = invE[2] * Vi[0] + invE[3] * Vi[3];
  const by = invE[2] * Vi[1] + invE[3] * Vi[4];
  const bt = invE[2] * Vi[2] + invE[3] * Vi[5];
  const skipSymFold = !!(flag('fluid.fusePasses') && !currentDomain.frieze);
  const displayEP = ctx.displayEP;
  const mainOutFbo = out.bloomActive ? out.bloomPassRef.sceneFbo().fbo : null;

  let canFlowBlurE = false;
  let flowXE = null;
  let flowTravelE = 0;
  let latticeE = null;
  if (euclidChartId === 0 && shut && frame.useFastShutter && before && before.Vi && picToDom && picToDom.Vi) {
    const Vp = before.Vi;
    const detV = Vi[0] * Vi[4] - Vi[1] * Vi[3];
    if (Math.abs(detV) > 1e-12) {
      const invD = 1 / detV;
      const iv0 = Vi[4] * invD, iv1 = -Vi[1] * invD, iv2 = -(Vi[4] * Vi[2] - Vi[1] * Vi[5]) * invD;
      const iv3 = -Vi[3] * invD, iv4 = Vi[0] * invD, iv5 = -(-Vi[3] * Vi[2] + Vi[0] * Vi[5]) * invD;
      const c = iv0 * Vp[0] + iv1 * Vp[3];
      const s = iv3 * Vp[0] + iv4 * Vp[3];
      const tx = iv0 * Vp[2] + iv1 * Vp[5] + iv2;
      const ty = iv3 * Vp[2] + iv4 * Vp[5] + iv5;
      flowXE = eLog([c, s, tx, ty], 1.0);
      flowTravelE = eMaxTravelPx(flowXE, shutOpen, W, H, cx, cy, scaleE);
      if (flowTravelE >= 0.75 && ctx.ensureFlowPlaneFastP() && ctx.ensureShutFbos(wPx, hPx)) {
        if (!currentDomain.rosette && currentDomain.e1) {
          const e1 = currentDomain.e1, e2 = currentDomain.e2;
          const v1 = [scaleE * (iv0 * e1[0] + iv1 * e1[1]), scaleE * (iv3 * e1[0] + iv4 * e1[1])];
          const v2 = e2 ? [scaleE * (iv0 * e2[0] + iv1 * e2[1]), scaleE * (iv3 * e2[0] + iv4 * e2[1])] : null;
          latticeE = buildPlaneLattice(v1, v2);
        }
        canFlowBlurE = true;
      }
    }
  } else if (euclidChartId === 3 && Ge && shut && frame.useFastShutter && before && before.Vi && picToDom && picToDom.Vi) {
    const Vp = before.Vi;
    if (Math.abs(Vi[0] - Vp[0]) < 1e-6 && Ge.ringKappa > 0) {
      const dTh = (Vp[2] - Vi[2]) / ((Vi[0] || 1) * Ge.ringKappa);
      const ringR1 = Ge.ringMid * Math.exp((currentDomain.stripHalf || 1.5) / Ge.ringKappa);
      flowXE = { k: -0.5 * dTh, br: 0, bi: 0 };
      flowTravelE = Math.abs(dTh) * ringR1 * shutOpen;
      if (flowTravelE >= 0.75 && ctx.ensureFlowPlaneFastP() && ctx.ensureShutFbos(wPx, hPx)) {
        canFlowBlurE = true;
      }
    }
  }

  const shownDyeObjE = ctx.shownDye();
  const canMipE = !!(euclidChartId === 2 && !zoomChildOn && shownDyeObjE && shownDyeObjE.tex && typeof gl.generateMipmap === 'function' && gl.LINEAR_MIPMAP_LINEAR && frame.tierR < 2);
  let didMipE = false;
  if (canMipE) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, shownDyeObjE.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    didMipE = true;
  }

  const bindDisplayE = (tapsVal, openVal, turnArg) => {
    gl.useProgram(displayEP.prog);
    setMeshUniforms(gl, displayEP.u, cx, cy, W, H, 0, 0, H);
    bindEuclidChartUniforms(ctx, frame, displayEP.u);
    gl.uniform1i(displayEP.u.uDye, shownDyeObjE.attach(0));
    ctx.setDomainModeUniforms(displayEP.u, skipSymFold);
    gl.uniform1i(displayEP.u.uDyeRes, DYE_RES);
    gl.uniform2f(displayEP.u.uInvPxScale, invPxX, invPxY);
    gl.uniform1f(displayEP.u.uDark, dark ? 1.0 : 0.0);
    gl.uniform1i(displayEP.u.uFilter, shutFilter);
    if (displayEP.u.uUseMip !== undefined && displayEP.u.uUseMip !== null) gl.uniform1f(displayEP.u.uUseMip, didMipE ? 1.0 : 0.0);
    if (displayEP.u.uSimTime !== undefined && displayEP.u.uSimTime !== null) gl.uniform1f(displayEP.u.uSimTime, simTime);
    gl.uniform1f(displayEP.u.uScaleE, scaleE);
    gl.uniform4f(displayEP.u.uVi0, Vi[0], Vi[1], Vi[2], 0);
    gl.uniform4f(displayEP.u.uVi1, Vi[3], Vi[4], Vi[5], 0);
    gl.uniform1i(displayEP.u.uTaps, tapsVal);
    gl.uniform1f(displayEP.u.uOpen, openVal);
    gl.uniform1f(displayEP.u.uTurn, turnArg);
    if (displayEP.u.uScreenToUvX !== undefined && displayEP.u.uScreenToUvX !== null) {
      gl.uniform3f(displayEP.u.uScreenToUvX, ax * sx, ay * sy, ax * ox + ay * oy + at);
    }
    if (displayEP.u.uScreenToUvY !== undefined && displayEP.u.uScreenToUvY !== null) {
      gl.uniform3f(displayEP.u.uScreenToUvY, bx * sx, by * sy, bx * ox + by * oy + bt + (currentDomain.frieze ? 0.5 : 0.0));
    }
    if (tapsVal > 1) {
      const Vp = before.Vi || Vi;
      gl.uniform4f(displayEP.u.uVi0p, Vp[0], Vp[1], Vp[2], 0);
      gl.uniform4f(displayEP.u.uVi1p, Vp[3], Vp[4], Vp[5], 0);
      const axp = invE[0] * Vp[0] + invE[1] * Vp[3];
      const ayp = invE[0] * Vp[1] + invE[1] * Vp[4];
      const atp = invE[0] * Vp[2] + invE[1] * Vp[5];
      const bxp = invE[2] * Vp[0] + invE[3] * Vp[3];
      const byp = invE[2] * Vp[1] + invE[3] * Vp[4];
      const btp = invE[2] * Vp[2] + invE[3] * Vp[5];
      if (displayEP.u.uScreenToUvXp !== undefined && displayEP.u.uScreenToUvXp !== null) {
        gl.uniform3f(displayEP.u.uScreenToUvXp, axp * sx, ayp * sy, axp * ox + ayp * oy + atp);
      }
      if (displayEP.u.uScreenToUvYp !== undefined && displayEP.u.uScreenToUvYp !== null) {
        gl.uniform3f(displayEP.u.uScreenToUvYp, bxp * sx, byp * sy, bxp * ox + byp * oy + btp + (currentDomain.frieze ? 0.5 : 0.0));
      }
    }
    if (displayEP.u.uSkipSymFold !== undefined && displayEP.u.uSkipSymFold !== null) {
      gl.uniform1i(displayEP.u.uSkipSymFold, skipSymFold ? 1 : 0);
    }
    const zoomGL = ctx.zoomGL;
    if (displayEP.u.uChildRect !== undefined && displayEP.u.uChildRect !== null) {
      if (zoomChildOn && zoomGL && zoomGL.isActive()) {
        const rc = zoomGL.rect();
        gl.uniform1i(displayEP.u.uChildDye, zoomGL.dyeTex().attach(1));
        gl.uniform4f(displayEP.u.uChildRect, rc.originX, rc.originY, rc.invSpan, zoomGL.blendWeight());
        gl.uniform1f(displayEP.u.uChildDyeRes, zoomGL.dyeRes);
      } else {
        gl.uniform1i(displayEP.u.uChildDye, 0);
        gl.uniform4f(displayEP.u.uChildRect, 0, 0, 0, 0);
        gl.uniform1f(displayEP.u.uChildDyeRes, 0);
      }
    }
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  try {
    if (canFlowBlurE) {
      const shutSharpFbo = ctx.shutSharpFbo;
      const shutTmpFbo = ctx.shutTmpFbo;
      const shutTmpSrgb = ctx.shutTmpSrgb;
      const lowBlurE = isPhone || frame.tapCap <= 4 || frame.tierR >= 1 || ctx.readKnob('fluid.displayFilter') === 'bilinear' || lowTierE;
      const planE = resolveBlurPlan({
        kind: 'E',
        X: flowXE,
        open: shutOpen,
        frameT: 1.0,
        lattice: latticeE,
        tent: true,
      }, flowTravelE, {
        kTaps: lowBlurE ? 8 : 12,
        kPasses: 2,
        adaptive: true,
        allowTent: true,
        isTouch: isPhone || isTouch,
      });
      const T = planE.tentT || (shutOpen > 1.25 ? 0.5 * shutOpen : shutOpen);
      const n1 = planE.taps1;
      const n2 = planE.taps2;
      ctx.lastFlowTaps = { n1, n2, total: n1 + n2, effective: n1 * n2, passes: 2, jitter: false, tentTravel: flowTravelE };

      gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
      ctx.syncViewport(wPx, hPx);
      if (currentDomain.frieze || currentDomain.rosette || euclidChartId !== 0) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
      bindDisplayE(0, 0, 0);
      if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 1);

      const fp = ctx.flowPlaneFastP;
      const fu = fp.u;
      const flowTapsBuf = ctx.flowTapsBuf;
      const latMode = latticeE ? (latticeE.mode || 0) : 0;
      const kx = flowXE.k || 0, br = flowXE.br || 0, bi = flowXE.bi || 0;
      const pureTrans = Math.abs(kx) < 1e-6;
      const runPlanePass = (srcTexObj, dstFboObj, tau0, tau1, taps, srcLin, dstLin) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dstFboObj);
        gl.useProgram(fp.prog);
        gl.bindVertexArray(ctx.emptyVao);
        gl.uniform1i(fu.uSrc, srcTexObj.attach(0));
        gl.uniform1f(fu.uSrcFlipY, 0.0);
        gl.uniform1f(fu.uSrcLinear, srcLin ? 1.0 : 0.0);
        gl.uniform1f(fu.uDstLinear, dstLin ? 1.0 : 0.0);
        gl.uniform4f(fu.uRect, cx, H - cy, scaleE, latMode);
        gl.uniform2f(fu.uCssSize, W, H);
        gl.uniform2f(fu.uDstInv, 1 / wPx, 1 / hPx);
        if (latticeE && latMode > 0) {
          gl.uniform4f(fu.uLatE, latticeE.e1[0], latticeE.e1[1], latticeE.e2 ? latticeE.e2[0] : 0, latticeE.e2 ? latticeE.e2[1] : 0);
          gl.uniform4f(fu.uLatInv, latticeE.inv ? latticeE.inv[0] : 0, latticeE.inv ? latticeE.inv[1] : 0, latticeE.inv ? latticeE.inv[2] : 0, latticeE.inv ? latticeE.inv[3] : 0);
        } else {
          gl.uniform4f(fu.uLatE, 0, 0, 0, 0);
          gl.uniform4f(fu.uLatInv, 0, 0, 0, 0);
        }
        gl.uniform1i(fu.uTaps, taps);
        gl.uniform2f(fu.uJit, 0, 0);
        gl.uniform1i(fu.uPureTrans, pureTrans ? 1 : 0);
        const dt = (tau1 - tau0) / taps;
        if (pureTrans) {
          gl.uniform4f(fu.uJitStep, dt * br * scaleE, dt * bi * scaleE, 0, 0);
          for (let j = 0; j < taps; j++) {
            const tau = tau0 + (j + 0.5) * dt;
            const o4 = j * 4;
            flowTapsBuf[o4] = 1; flowTapsBuf[o4 + 1] = 0;
            flowTapsBuf[o4 + 2] = tau * br * scaleE;
            flowTapsBuf[o4 + 3] = tau * bi * scaleE;
          }
        } else {
          gl.uniform4f(fu.uJitStep, 2 * kx * dt, br, bi, dt);
          for (let j = 0; j < taps; j++) {
            const tau = tau0 + (j + 0.5) * dt;
            const th = 2 * kx * tau;
            const cc = Math.cos(th), ss = Math.sin(th);
            const A = Math.abs(th) > 1e-4 ? ss / th : 1 - (th * th) / 6;
            const B = Math.abs(th) > 1e-4 ? (1 - cc) / th : 0.5 * th;
            const o4 = j * 4;
            flowTapsBuf[o4] = cc; flowTapsBuf[o4 + 1] = ss;
            flowTapsBuf[o4 + 2] = tau * (br * A - bi * B);
            flowTapsBuf[o4 + 3] = tau * (br * B + bi * A);
          }
        }
        gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      runPlanePass(shutSharpFbo, shutTmpFbo.fbo, -0.5 * T, 0.5 * T, n1, false, shutTmpSrgb);
      runPlanePass(shutTmpFbo, mainOutFbo, 0, T, n2, shutTmpSrgb, false);
      if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 2);
    } else {
      ctx.lastFlowTaps = shut ? { n1: nTaps, n2: 0, total: nTaps, effective: nTaps, passes: 1, jitter: true } : null;
      bindDisplayE(nTaps, shutOpen, turnVal);
    }
  } finally {
    if (didMipE) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, shownDyeObjE.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
  }
  const zoomGL = ctx.zoomGL;
  const eChildBlendRaw = (zoomChildOn && zoomGL && zoomGL.isActive()) ? zoomGL.blendWeight() : 0;
  const eChildActive = !!(zoomChildOn && zoomGL && zoomGL.isActive()
    && (prevRenderInfo.childActive ? eChildBlendRaw > 0.02 : eChildBlendRaw > 0.15));
  const fidelityGridE = eChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        W,
        H,
        zoom,
        dpr: curDpr,
        dyeRes: DYE_RES,
        cx,
        cy,
        Rpx,
        scaleE,
        subtype: subtypeE,
        cellScale: args.cellScale || 1,
        riemannView: args.riemannView,
        lpPanY: args.lpPanY || 0,
        Vi,
        euclidChild: {
          active: true,
          ...zoomGL.rect(),
          dyeRes: zoomGL.dyeRes,
          blendWeight: zoomGL.blendWeight(),
        },
      })
    : parentGridE;
  out.fidelityChildActive = eChildActive;
  out.fidelityChildSpan = eChildActive ? zoomGL.rect().span : 0;
  out.fidelityCenterPpt = fidelityGridE.centerPpt;
  out.fidelityWorstPpt = fidelityGridE.worstPpt;
  out.fidelityPpt = fidelityGridE.worstPpt;
  out.fidelityParentWorstPpt = parentGridE.worstPpt;
}

export function renderLegacySphereFastBranch(ctx, frame) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, chart, zoom, picToDom, dark, before,
    shut, nTaps, shutOpen, turnVal, shutFilter,
  } = frame;
  const gl = ctx.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  ctx.syncViewport(wPx, hPx);
  const Gs = sphereChartGeom(chart, W, H, picToDom && picToDom.peircePan, zoom);
  if (Gs.chartId === 0) {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  const V = (picToDom && picToDom.view) || IDENTITY_MAT3;
  ctx.mat3Scratch.set(V);
  const meshR = (Rpx + 3.0 / curDpr) / COS_PI_12;
  ctx.ensureDisplaySP();
  const displaySP = ctx.displaySP;
  gl.useProgram(displaySP.prog);
  setMeshUniforms(gl, displaySP.u, cx, cy, W, H, Gs.chartId === 0 ? 1 : 0, meshR, H);
  gl.uniform1i(displaySP.u.uDye, ctx.dyeFbo.read.attach(0));
  gl.uniform1i(displaySP.u.uDyeRes, ctx.DYE_RES);
  gl.uniform1i(displaySP.u.uSphereChart, Gs.chartId);
  gl.uniform1f(displaySP.u.uSphereScale, Gs.S);
  gl.uniform2f(displaySP.u.uPeircePan, Gs.ox, Gs.oy);
  gl.uniform1f(displaySP.u.uRpx, Rpx);
  gl.uniform1f(displaySP.u.uDpr, curDpr);
  gl.uniform2f(displaySP.u.uInvPxScale, W / wPx, H / hPx);
  gl.uniformMatrix3fv(displaySP.u.uPicToDom, false, ctx.mat3Scratch);
  gl.uniform1i(displaySP.u.uTaps, nTaps);
  gl.uniform1f(displaySP.u.uOpen, shutOpen);
  gl.uniform1f(displaySP.u.uTurn, turnVal);
  if (shut) {
    ctx.mat3Scratch.set(before.view);
    gl.uniformMatrix3fv(displaySP.u.uPicToDomPrev, false, ctx.mat3Scratch);
    const bp = before.peircePan || [Gs.ox, Gs.oy];
    let dux = bp[0] - Gs.ox, duy = bp[1] - Gs.oy;
    if (dux > PEIRCE_TILE) dux -= PEIRCE_PERIOD; else if (dux < -PEIRCE_TILE) dux += PEIRCE_PERIOD;
    if (duy > PEIRCE_TILE) duy -= PEIRCE_PERIOD; else if (duy < -PEIRCE_TILE) duy += PEIRCE_PERIOD;
    gl.uniform2f(displaySP.u.uPeircePanPrev, Gs.ox + dux, Gs.oy + duy);
  } else {
    gl.uniform2f(displaySP.u.uPeircePanPrev, Gs.ox, Gs.oy);
  }
  gl.uniform1f(displaySP.u.uDark, dark ? 1.0 : 0.0);
  gl.uniform1i(displaySP.u.uFilter, shutFilter);
  if (displaySP.u.uMsCascade !== undefined && displaySP.u.uMsCascade !== null) gl.uniform1f(displaySP.u.uMsCascade, ctx.multiscale ? 1.0 : 0.0);
  if (displaySP.u.uSimTime !== undefined && displaySP.u.uSimTime !== null) gl.uniform1f(displaySP.u.uSimTime, ctx.simTime);
  gl.bindVertexArray(ctx.emptyVao);
  gl.drawArrays(gl.TRIANGLES, 0, Gs.chartId === 0 ? 30 : 3);
}

function syncHyperbolicChild(ctx, frame, M, lowTierH) {
  const { W, H, chart, uhpAngle, zoom, G, curDpr, tierR, zooming, shut } = frame;
  const { isPhone, isTouch, pendingTransitions } = ctx;
  const currentDomain = ctx.currentDomain;
  const renderCount = ctx.renderCount;
  const activeMovingTouch = ctx.activeMovingTouch;
  const DYE_RES = ctx.DYE_RES;
  const simTime = ctx.simTime;
  const maxDH = Math.max(ctx.domHx, ctx.domHy);

  const activePlayOrPaintH = !!(frame.playing || frame.painting);
  let hypPlan = computeHypChildPlan(chart, { W, H, uhpAngle, zoom, G });
  if (G.chartId === 1) {
    const vBot = Math.max(0.04, (G.y0 - H) / Math.max(10, G.S));
    const vTop = Math.max(vBot + 0.25, (G.y0 - 4) / Math.max(10, G.S));
    const vCenter = Math.max(1.0, Math.sqrt(vBot * vTop), (!isPhone && zoom <= 1.25 ? 0.76 : 0.72) * vTop);
    const C = hypMul(hypRot(-G.uhpAngle), hypTy(Math.log(vCenter)));
    const Cinv = hypInv(C);
    const extraMid = !isPhone && zoom <= 1.25;
    const xLeft = Math.min(8, 0.02 * W);
    const xRight = Math.max(W - 8, 0.98 * W);
    uhpProbesBase[0][0] = 0.5 * W; uhpProbesBase[0][1] = 4;
    uhpProbesBase[1][0] = xLeft;   uhpProbesBase[1][1] = 4;
    uhpProbesBase[2][0] = xRight;  uhpProbesBase[2][1] = 4;
    uhpProbesBase[3][0] = xLeft;   uhpProbesBase[3][1] = 0.35 * H;
    uhpProbesBase[4][0] = xRight;  uhpProbesBase[4][1] = 0.35 * H;
    let probeCount = 5;
    if (extraMid) {
      uhpProbesBase[5][0] = xLeft;  uhpProbesBase[5][1] = 0.50 * H;
      uhpProbesBase[6][0] = xRight; uhpProbesBase[6][1] = 0.50 * H;
      probeCount = 7;
    }
    uhpProbesBase[probeCount][0] = 0.5 * W;
    uhpProbesBase[probeCount][1] = Math.min(H - 6, G.y0 - 6);
    probeCount++;
    let maxCoord = 0.22;
    for (let i = 0; i < probeCount; i++) {
      const px = uhpProbesBase[i][0];
      const py = uhpProbesBase[i][1];
      const unp = unprojectHyp(G, px, py);
      if (!unp) continue;
      const vPt = (G.y0 - py) / Math.max(10, G.S);
      if (vPt < 0.25 * vCenter) continue;
      const qL = applyMat3H(Cinv, unp.p);
      qL[2] = Math.hypot(1, qL[0], qL[1]);
      const zL = hypToDisc(qL);
      const m = Math.max(Math.abs(zL[0]), Math.abs(zL[1]));
      if (m > maxCoord) maxCoord = m;
    }
    const wantHalfR = Math.max(0.015, Math.min(0.92, maxCoord * 1.05));
    hypPlan = { C, Cinv, wantHalfR, vCenter, discPxScale: 2 * G.S * vCenter };
  }
  const wantHalfR = hypPlan.wantHalfR;
  const parentGridH = computeViewportPptGrid(currentDomain, chart, {
    W,
    H,
    zoom,
    uhpAngle,
    dpr: curDpr,
    dyeRes: DYE_RES,
    M,
    maxFoldSteps: ctx.MAX_FOLD_STEPS,
  });
  const parentPhysPptH = parentGridH.worstPpt;
  const hypFlagOn = !!flag('fluid.hypZoom');
  const existingHypZoom = ctx.hypZoomGL;
  const hypWasActive = !!(existingHypZoom && existingHypZoom.isActive());
  const isUhpH = chart === 'uhp';
  const cuspCount = ctx.cuspGL ? ctx.cuspGL.count() : 0;
  const highCuspTabletUhp = isTouch && !isPhone && isUhpH && cuspCount >= 1 && zoom <= 1.1;
  const enterPptH = highCuspTabletUhp ? 1.95 : (isPhone ? (zoom <= 1.2 ? 2.75 : 2.50) : (isTouch ? 2.05 : 1.85));
  const stayPptH = highCuspTabletUhp ? 1.65 : (enterPptH - 0.30);
  const deferSwipeEnterH = !hypWasActive && shut && !activePlayOrPaintH && zoom <= 1.25;
  const hypCuspMinPpt = highCuspTabletUhp ? 1.95 : CHILD_PPT_THRESHOLD;
  const hypCuspStayPpt = highCuspTabletUhp ? 1.65 : 1.22;
  const wantHypEnter = !lowTierH && hypFlagOn && !deferSwipeEnterH && (zoom > 1.38 || (isUhpH && parentGridH.worstPpt > hypCuspMinPpt) || parentGridH.worstPpt > enterPptH);
  const wantHypStay = !lowTierH && hypFlagOn && (zoom > 1.18 || (isUhpH && parentGridH.worstPpt > hypCuspStayPpt) || parentGridH.worstPpt > stayPptH);
  let hypChildOn = false;
  if (wantHypEnter || (hypFlagOn && !lowTierH && hypWasActive && wantHypStay)) {
    const hzgReady = !!(existingHypZoom && (existingHypZoom.isReady() || (ctx.hasParallelCompile && existingHypZoom.pollReady())));
    const allowColdDeferH = !activePlayOrPaintH;
    const deferColdChildH = !hzgReady && (zooming || (allowColdDeferH && (shut || activeMovingTouch || ((isPhone || isTouch) && (renderCount < 6 || (isPhone && (renderCount & 1) === 1))))));
    if (deferColdChildH) {
      if (!existingHypZoom && ctx.hasParallelCompile && !(isPhone || isTouch)) {
        const hzBg = ctx.ensureHypZoomGL({ staggered: true });
        if (hzBg) hzBg.pollReady();
      }
      ctx.lastViewH = null;
      const hzgCur = ctx.hypZoomGL;
      hypChildOn = !!(hzgCur && hzgCur.isActive());
    } else {
      ctx.lastViewH = {
        M,
        C: hypPlan.C,
        Cinv: hypPlan.Cinv,
        wantHalfR,
        zoom,
        parentPhysPpt: parentPhysPptH,
        synced: false,
      };
      const hzg = ctx.hypZoomGL || ctx.ensureHypZoomGL({ staggered: isPhone || isTouch || ctx.hasParallelCompile });
      if (hzg) {
        if (!hzg.isReady()) {
          if (ctx.hasParallelCompile && !isPhone && !isTouch) hzg.pollReady();
          else hzg.warmStep(1);
        }
        if (hzg.isReady()) {
          if (renderCount >= 6 && (!shut || activePlayOrPaintH) && (!activeMovingTouch || activePlayOrPaintH) && typeof hzg.isSplatReady === 'function' && !hzg.isSplatReady()) {
            hzg.warmStep(1);
          }
          ctx.lastViewH.synced = true;
          hypChildOn = hzg.syncWindow(currentDomain, {
            M,
            C: hypPlan.C,
            Cinv: hypPlan.Cinv,
            wantHalfR,
            zoom,
            parentPpt: ctx.lastViewH.parentPhysPpt,
            parentVelTex: ctx.velFbo.read,
            parentDyeTex: ctx.shownDye(),
            parentDyeRes: DYE_RES,
            simTime,
            dt: ctx.lastStepDt,
          });
          const tr = typeof hzg.didTransition === 'function' ? hzg.didTransition() : null;
          if (tr) pendingTransitions.push(tr);
          ctx.setVp(0, 0);
        }
      }
    }
  } else {
    if (existingHypZoom && existingHypZoom.isActive()) {
      if (!hypFlagOn) {
        ctx.lastViewH = null;
        const prevBlend = typeof existingHypZoom.blendWeight === 'function' ? existingHypZoom.blendWeight() : 0;
        if (prevBlend > 0.15) {
          pendingTransitions.push({
            kind: 'child-drop',
            prevBlend: +prevBlend.toFixed(3),
            tier: tierR,
            abrupt: prevBlend >= 0.45 && lowTierH,
            score: Math.min(0.95, 0.35 + prevBlend * 0.4),
          });
        }
        existingHypZoom.invalidate();
      } else {
        ctx.lastViewH = {
          M,
          C: hypPlan.C,
          Cinv: hypPlan.Cinv,
          wantHalfR,
          zoom: 1.0,
          parentPhysPpt: 0,
          forceFadeOut: true,
          synced: true,
        };
        hypChildOn = existingHypZoom.syncWindow(currentDomain, {
          M,
          C: hypPlan.C,
          Cinv: hypPlan.Cinv,
          wantHalfR,
          zoom: 1.0,
          parentPpt: 0,
          parentVelTex: ctx.velFbo.read,
          parentDyeTex: ctx.shownDye(),
          parentDyeRes: DYE_RES,
          simTime,
          dt: ctx.lastStepDt,
          forceFadeOut: true,
        });
        const tr = typeof existingHypZoom.didTransition === 'function' ? existingHypZoom.didTransition() : null;
        if (tr) pendingTransitions.push(tr);
        ctx.setVp(0, 0);
      }
    } else {
      ctx.lastViewH = null;
    }
    if (!lowTierH && hypFlagOn && renderCount >= (ctx.hasParallelCompile ? 1 : 6) && !zooming && (!shut || activePlayOrPaintH) && !activeMovingTouch && (!isPhone || (renderCount & 1) === 0)) {
      const hzg = ctx.hypZoomGL || ctx.ensureHypZoomGL({ staggered: isPhone || isTouch || ctx.hasParallelCompile });
      if (hzg && (!hzg.isReady() || (typeof hzg.isSplatReady === 'function' && !hzg.isSplatReady()))) {
        if (ctx.hasParallelCompile && !isPhone && !isTouch) hzg.pollReady();
        else hzg.warmStep(1);
      }
    }
  }

  hypSyncScratch.hypPlan = hypPlan;
  hypSyncScratch.parentGridH = parentGridH;
  hypSyncScratch.hypChildOn = hypChildOn;
  return hypSyncScratch;
}

function maybeBakeStaticDisplayUv(ctx, frame, M, wallCount, meshMode, meshR, meshYMax, drawVerts, isUhp, hasCusps) {
  const { W, H, wPx, hPx, cx, cy, Rpx, curDpr, G, shut, cuspCadenceR } = frame;
  const gl = ctx.gl;
  const uvCache = ctx.uvCache;
  const staticUvKey = uvCache.key;
  const domainSeq = ctx.domainSeq;
  const cuspGL = ctx.cuspGL;
  const cuspState = ctx.cuspState;

  // Check whether hyperbolic screen->domain folding map is identical to previous frame
  const sameKey = !shut &&
    staticUvKey[0] === domainSeq &&
    staticUvKey[1] === wPx && staticUvKey[2] === hPx &&
    staticUvKey[3] === W && staticUvKey[4] === H &&
    staticUvKey[5] === G.chartId &&
    staticUvKey[6] === G.y0 && staticUvKey[7] === G.S &&
    staticUvKey[8] === G.cosA && staticUvKey[9] === G.sinA &&
    staticUvKey[10] === cx && staticUvKey[11] === cy && staticUvKey[12] === Rpx &&
    staticUvKey[13] === M[0] && staticUvKey[14] === M[1] && staticUvKey[15] === M[2] &&
    staticUvKey[16] === M[3] && staticUvKey[17] === M[4] && staticUvKey[18] === M[5] &&
    staticUvKey[19] === M[6] && staticUvKey[20] === M[7] && staticUvKey[21] === M[8];
  if (sameKey) {
    uvCache.streak++;
  } else {
    staticUvKey[0] = domainSeq;
    staticUvKey[1] = wPx; staticUvKey[2] = hPx;
    staticUvKey[3] = W; staticUvKey[4] = H;
    staticUvKey[5] = G.chartId;
    staticUvKey[6] = G.y0; staticUvKey[7] = G.S;
    staticUvKey[8] = G.cosA; staticUvKey[9] = G.sinA;
    staticUvKey[10] = cx; staticUvKey[11] = cy; staticUvKey[12] = Rpx;
    staticUvKey[13] = M[0]; staticUvKey[14] = M[1]; staticUvKey[15] = M[2];
    staticUvKey[16] = M[3]; staticUvKey[17] = M[4]; staticUvKey[18] = M[5];
    staticUvKey[19] = M[6]; staticUvKey[20] = M[7]; staticUvKey[21] = M[8];
    uvCache.streak = 0;
    uvCache.valid = false;
  }

  if (hasCusps && (!sameKey || !cuspState.visValid)) {
    updateCuspVisibility(cuspState, ctx.currentDomain, G, cx, cy, Rpx, W, H, M, ctx.inradiusCosh, ctx.MAX_FOLD_STEPS, frame.activeMovingTouch ? 9 : 15);
  }
  const cuspCount = hasCusps ? cuspGL.count() : 0;
  const showCusps = hasCusps && cuspCadenceR !== 'off' && (cuspCadenceR !== 'zoom' || anyCuspZoomed(cuspState, cuspCount));
  const anyCuspVis = showCusps ? anyCuspVisible(cuspState, cuspCount) : false;
  const displayUvCuspFmt = ctx.displayUvCuspFmt;
  const displayUvFmt = ctx.displayUvFmt;
  const needCuspUv = showCusps && !!displayUvCuspFmt;
  const canCacheUv = !showCusps
    ? !!displayUvFmt
    : (needCuspUv || (!anyCuspVis && !!displayUvFmt));
  const activeUvFmt = needCuspUv ? displayUvCuspFmt : displayUvFmt;
  if (uvCache.fbo && uvCache.fbo.isCusp !== needCuspUv) uvCache.valid = false;

  if (!shut && canCacheUv && (uvCache.streak >= 1 || uvCache.bakedDomainSeq !== domainSeq) && !uvCache.valid && (!isUhp || meshYMax > 0)) {
    if (!uvCache.fbo || uvCache.fbo.w !== wPx || uvCache.fbo.h !== hPx || uvCache.fbo.isCusp !== needCuspUv) {
      if (uvCache.fbo) {
        gl.deleteFramebuffer(uvCache.fbo.fbo);
        gl.deleteTexture(uvCache.fbo.tex);
      }
      uvCache.fbo = ctx.createFbo(wPx, hPx, activeUvFmt.internal, activeUvFmt.format, activeUvFmt.type, gl.NEAREST);
      uvCache.fbo.isCusp = needCuspUv;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, uvCache.fbo.fbo);
    ctx.syncViewport(wPx, hPx);
    const bakeDisplayUvP = ctx.bakeDisplayUvP;
    gl.useProgram(bakeDisplayUvP.prog);
    setMeshUniforms(gl, bakeDisplayUvP.u, cx, cy, W, H, meshMode, meshR, meshYMax);
    gl.uniform1i(bakeDisplayUvP.u.uChart, G.chartId);
    gl.uniform4f(bakeDisplayUvP.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
    gl.uniform1f(bakeDisplayUvP.u.uRpx, Rpx);
    gl.uniform1f(bakeDisplayUvP.u.uDpr, curDpr);
    gl.uniform2f(bakeDisplayUvP.u.uInvPxScale, W / wPx, H / hPx);
    gl.uniformMatrix3fv(bakeDisplayUvP.u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
    gl.uniform1i(bakeDisplayUvP.u.uWallCount, wallCount);
    gl.uniform1i(bakeDisplayUvP.u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
    gl.uniform1f(bakeDisplayUvP.u.uInradiusCosh, ctx.inradiusCosh);
    gl.uniform2f(bakeDisplayUvP.u.uDomCenter, ctx.domCx, ctx.domCy);
    gl.uniform2f(bakeDisplayUvP.u.uDomHalf, ctx.domHx, ctx.domHy);
    if (bakeDisplayUvP.u.uHasFunnel !== undefined && bakeDisplayUvP.u.uHasFunnel !== null) {
      gl.uniform1i(bakeDisplayUvP.u.uHasFunnel, ctx.currentDomain && ctx.currentDomain.hasFunnel ? 1 : 0);
    }
    if (needCuspUv && typeof cuspGL.bindBakeUniforms === 'function') {
      cuspGL.bindBakeUniforms(bakeDisplayUvP.u);
    } else if (bakeDisplayUvP.u.uCuspCount !== undefined && bakeDisplayUvP.u.uCuspCount !== null) {
      gl.uniform1i(bakeDisplayUvP.u.uCuspCount, 0);
    }
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
    if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 1);
    uvCache.valid = true;
    uvCache.bakedDomainSeq = domainSeq;
    // Pre-allocate full-size shutter FBOs while at rest so the very first fast swipe/turn
    // never stalls deleting and reallocating two full-resolution Retina textures mid-gesture.
    ctx.ensureShutFbos(Math.max(64, wPx), Math.max(64, hPx));
  }

  hypUvScratch.showCusps = showCusps;
  hypUvScratch.needCuspUv = needCuspUv;
  hypUvScratch.canCacheUv = canCacheUv;
  return hypUvScratch;
}

export function renderHyperbolicShutterComposite(
  ctx,
  frame,
  M,
  wallCount,
  meshMode,
  meshR,
  meshYMax,
  drawVerts,
  mainOutFbo,
  hasCusps,
  showCusps,
  hypChildOn,
  useMip = false
) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, G, dark, before, tierR,
    useFastShutter, tapCap, shut, nTaps, shutOpen, turnVal, shutFilter, baseShutScale, mAlphaR,
  } = frame;
  const gl = ctx.gl;
  const isPhone = ctx.isPhone;
  const DYE_RES = ctx.DYE_RES;
  const simTime = ctx.simTime;

  let flowX = null;
  let flowTravelPx = 0;
  if (shut && useFastShutter && before && before.M && M) {
    const Sstep = invO21Mul(M, before.M, invO21Scratch);
    flowX = genLog(so21StepToPSU(Sstep), 1.0);
    flowTravelPx = G.chartId === 1
      ? uhpFlowTravelPx(G, W, H, flowX, shutOpen)
      : (G.chartId === 2 ? 2.0 : 1.0) * psuMaxTravel(flowX, shutOpen) * Rpx;
  }
  const lowBlur = isPhone || tapCap <= 4 || tierR >= 1 || (ctx.isTouch && !isPhone && G.chartId === 1 && wPx * hPx > 2.2e6) || ctx.readKnob('fluid.displayFilter') === 'bilinear' || ctx.readKnob('fluid.stepRate') === 2;
  // Allocate shutter FBOs at full device baseline (baseShutScale) once at rest and scale the active
  // viewport + uSrcScale during movingTouch (0.75x on tablet, 0.67x on phone) for zero FBO reallocation
  // and smooth restoration at rest without any pixel-intensity discontinuity.
  const baseW = Math.max(64, Math.round(wPx * baseShutScale));
  const baseH = Math.max(64, Math.round(hPx * baseShutScale));
  const curShutScale = ctx.curShutScale;
  const shutW = Math.max(64, Math.min(baseW, Math.round(wPx * curShutScale)));
  const shutH = Math.max(64, Math.min(baseH, Math.round(hPx * curShutScale)));
  const canFlowBlur = !!(
    shut && useFastShutter && flowX && flowTravelPx >= 0.35
    && ctx.ensureFlowFluidHP() && ctx.ensureShutFbos(baseW, baseH)
  );
  if (canFlowBlur) {
    const shutSharpFbo = ctx.shutSharpFbo;
    const shutTmpFbo = ctx.shutTmpFbo;
    const shutTmpSrgb = ctx.shutTmpSrgb;
    // 1. Render ONE sharp frame (single fold/px) with opaque disc interior into shutSharpFbo.
    gl.bindFramebuffer(gl.FRAMEBUFFER, shutSharpFbo.fbo);
    ctx.syncViewport(shutW, shutH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const dispH = ctx.displayHFastP;
    gl.useProgram(dispH.prog);
    setMeshUniforms(gl, dispH.u, cx, cy, W, H, meshMode, meshR, meshYMax);
    gl.uniform1i(dispH.u.uDye, ctx.shownDye().attach(0));
    gl.uniform1i(dispH.u.uChart, G.chartId);
    gl.uniform4f(dispH.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
    gl.uniform1f(dispH.u.uRpx, Rpx);
    gl.uniform1f(dispH.u.uDpr, curDpr * (shutW / Math.max(1, wPx)));
    gl.uniform2f(dispH.u.uInvPxScale, W / shutW, H / shutH);
    gl.uniformMatrix3fv(dispH.u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
    gl.uniform1i(dispH.u.uTaps, 0);
    gl.uniform1f(dispH.u.uOpen, 0.0);
    gl.uniform1f(dispH.u.uTurn, 0.0);
    gl.uniform1f(dispH.u.uDark, dark ? 1.0 : 0.0);
    gl.uniform1i(dispH.u.uWallCount, wallCount);
    gl.uniform1i(dispH.u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
    gl.uniform1f(dispH.u.uInradiusCosh, ctx.inradiusCosh);
    gl.uniform2f(dispH.u.uDomCenter, ctx.domCx, ctx.domCy);
    gl.uniform2f(dispH.u.uDomHalf, ctx.domHx, ctx.domHy);
    gl.uniform1i(dispH.u.uDyeRes, DYE_RES);
    gl.uniform1i(dispH.u.uFilter, shutFilter);
    if (dispH.u.uUseMip !== undefined && dispH.u.uUseMip !== null) gl.uniform1f(dispH.u.uUseMip, useMip ? 1.0 : 0.0);
    if (dispH.u.uHasFunnel !== undefined && dispH.u.uHasFunnel !== null) gl.uniform1i(dispH.u.uHasFunnel, ctx.currentDomain && ctx.currentDomain.hasFunnel ? 1 : 0);
    if (dispH.u.uMsCascade !== undefined && dispH.u.uMsCascade !== null) gl.uniform1f(dispH.u.uMsCascade, ctx.multiscale ? 1.0 : 0.0);
    if (dispH.u.uOpaqueRim !== undefined && dispH.u.uOpaqueRim !== null) gl.uniform1f(dispH.u.uOpaqueRim, 1.0);
    if (dispH.u.uFlowGen !== undefined && dispH.u.uFlowGen !== null) gl.uniform4f(dispH.u.uFlowGen, 0, 0, 0, 0);
    if (dispH.u.uSimTime !== undefined && dispH.u.uSimTime !== null) gl.uniform1f(dispH.u.uSimTime, simTime);
    bindCuspDisplay(gl, ctx.cuspGL, dispH.u, hasCusps, showCusps);
    bindHypChildDisplay(ctx, dispH.u, hypChildOn, 0, 0);
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, drawVerts);

    // 2. Coprime 2-pass exact Lie-group tent blur (PSU(1,1) Disc/Klein, PSL(2,R) UHP).
    const tentT = shutOpen > 1.25 ? 0.5 * shutOpen : shutOpen;
    const tentTravel = flowTravelPx * (tentT / Math.max(1e-6, shutOpen));
    const n1 = Math.max(5, Math.min(lowBlur ? 13 : 20, Math.round(4 + (lowBlur ? 1.18 : 2.10) * Math.sqrt(Math.max(0, tentTravel)))));
    const n2 = n1 + 1;
    ctx.lastFlowTaps = { n1, n2, total: n1 + n2, effective: n1 * n2, passes: 2, jitter: false, tentTravel };
    const fp = ctx.flowFluidHP;
    const fu = fp.u;
    const isUhpF = G.chartId === 1;
    const srcScaleX = shutW / baseW;
    const srcScaleY = shutH / baseH;
    const flowTapsBuf = ctx.flowTapsBuf;
    gl.useProgram(fp.prog);
    gl.uniform1i(fu.uChart, G.chartId);
    gl.uniform4f(fu.uRect, cx, H - cy, Rpx, 0);
    gl.uniform4f(fu.uUhp, H - G.y0, G.S, G.cosA, G.sinA);
    gl.uniform2f(fu.uCssSize, W, H);
    gl.uniform2f(fu.uDstInv, 1 / shutW, 1 / shutH);
    if (fu.uSrcScale !== undefined && fu.uSrcScale !== null) gl.uniform2f(fu.uSrcScale, srcScaleX, srcScaleY);
    gl.uniform1f(fu.uDpr, curDpr);
    gl.uniform1f(fu.uSrcFlipY, 0.0);

    // Pass 1: [-0.5*T, +0.5*T] -> shutTmpFbo (at shutW x shutH)
    gl.bindFramebuffer(gl.FRAMEBUFFER, shutTmpFbo.fbo);
    gl.uniform1i(fu.uSrc, shutSharpFbo.attach(0));
    gl.uniform1f(fu.uSrcLinear, 0.0);
    gl.uniform1f(fu.uDstLinear, shutTmpSrgb ? 1.0 : 0.0);
    gl.uniform1f(fu.uApplyRim, 0.0);
    gl.uniform1i(fu.uTaps, n1);
    fillFlowTapMatsH(flowTapsBuf, flowX, -0.5 * tentT, 0.5 * tentT, n1, isUhpF, G.cosA, G.sinA);
    gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 2: [0, T] -> mainOutFbo (bloom scene FBO or screen null, full wPx x hPx)
    gl.bindFramebuffer(gl.FRAMEBUFFER, mainOutFbo);
    ctx.syncViewport(wPx, hPx);
    gl.uniform2f(fu.uDstInv, 1 / wPx, 1 / hPx);
    gl.uniform1i(fu.uSrc, shutTmpFbo.attach(0));
    gl.uniform1f(fu.uSrcLinear, shutTmpSrgb ? 1.0 : 0.0);
    gl.uniform1f(fu.uDstLinear, 0.0);
    gl.uniform1f(fu.uApplyRim, 1.0);
    gl.uniform1i(fu.uTaps, n2);
    fillFlowTapMatsH(flowTapsBuf, flowX, 0, tentT, n2, isUhpF, G.cosA, G.sinA);
    gl.uniform4fv(fu.uTapsMat, flowTapsBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (ctx.perfHooks && typeof ctx.perfHooks.addCount === 'function') ctx.perfHooks.addCount('fboPasses', 2);
  } else {
    ctx.lastFlowTaps = shut ? { n1: nTaps, n2: 0, total: nTaps, effective: nTaps, passes: 1, jitter: true } : null;
    const dispH = useFastShutter ? ctx.displayHFastP : ctx.ensureDisplayHP();
    gl.useProgram(dispH.prog);
    setMeshUniforms(gl, dispH.u, cx, cy, W, H, meshMode, meshR, meshYMax);
    gl.uniform1i(dispH.u.uDye, ctx.shownDye().attach(0));
    gl.uniform1i(dispH.u.uChart, G.chartId);
    gl.uniform4f(dispH.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
    gl.uniform1f(dispH.u.uRpx, Rpx);
    gl.uniform1f(dispH.u.uDpr, curDpr);
    gl.uniform2f(dispH.u.uInvPxScale, W / wPx, H / hPx);
    gl.uniformMatrix3fv(dispH.u.uPicToDom, false, toColMajor3(M, ctx.mat3Scratch));
    gl.uniform1i(dispH.u.uTaps, nTaps);
    gl.uniform1f(dispH.u.uOpen, shutOpen);
    gl.uniform1f(dispH.u.uTurn, turnVal);
    if (shut) gl.uniformMatrix3fv(dispH.u.uPicToDomPrev, false, toColMajor3(before.M, ctx.mat3Scratch));
    gl.uniform1f(dispH.u.uDark, dark ? 1.0 : 0.0);
    gl.uniform1i(dispH.u.uWallCount, wallCount);
    gl.uniform1i(dispH.u.uMaxFoldSteps, ctx.MAX_FOLD_STEPS);
    gl.uniform1f(dispH.u.uInradiusCosh, ctx.inradiusCosh);
    gl.uniform2f(dispH.u.uDomCenter, ctx.domCx, ctx.domCy);
    gl.uniform2f(dispH.u.uDomHalf, ctx.domHx, ctx.domHy);
    gl.uniform1i(dispH.u.uDyeRes, DYE_RES);
    gl.uniform1i(dispH.u.uFilter, shutFilter);
    if (dispH.u.uUseMip !== undefined && dispH.u.uUseMip !== null) gl.uniform1f(dispH.u.uUseMip, useMip ? 1.0 : 0.0);
    if (dispH.u.uHasFunnel !== undefined && dispH.u.uHasFunnel !== null) gl.uniform1i(dispH.u.uHasFunnel, ctx.currentDomain && ctx.currentDomain.hasFunnel ? 1 : 0);
    if (dispH.u.uMsCascade !== undefined && dispH.u.uMsCascade !== null) gl.uniform1f(dispH.u.uMsCascade, ctx.multiscale ? 1.0 : 0.0);
    if (dispH.u.uOpaqueRim !== undefined && dispH.u.uOpaqueRim !== null) gl.uniform1f(dispH.u.uOpaqueRim, 0.0);
    if (dispH.u.uFlowGen !== undefined && dispH.u.uFlowGen !== null) {
      if (flowX) {
        const fd = flowX.br * flowX.br + flowX.bi * flowX.bi - flowX.k * flowX.k;
        gl.uniform4f(dispH.u.uFlowGen, flowX.k || 0, flowX.br || 0, flowX.bi || 0, fd);
      } else {
        gl.uniform4f(dispH.u.uFlowGen, 0, 0, 0, 0);
      }
    }
    if (dispH.u.uSimTime !== undefined && dispH.u.uSimTime !== null) gl.uniform1f(dispH.u.uSimTime, simTime);
    bindCuspDisplay(gl, ctx.cuspGL, dispH.u, hasCusps, showCusps);
    bindHypChildDisplay(ctx, dispH.u, hypChildOn, nTaps, mAlphaR, !!frame.playing);
    gl.bindVertexArray(ctx.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
  }
}

export function renderHyperbolicBranch(ctx, frame, out) {
  const {
    W, H, wPx, hPx, cx, cy, Rpx, curDpr, chart, uhpAngle, zoom, G,
    picToDom, dark, useBilinear, shut,
  } = frame;
  const gl = ctx.gl;
  const currentDomain = ctx.currentDomain;
  const cuspGL = ctx.cuspGL;
  const hasCusps = !!(cuspGL && cuspGL.count() > 0);
  const DYE_RES = ctx.DYE_RES;

  const M = (picToDom && picToDom.M) || IDENTITY_MAT3;
  const wallCount = Math.min(MAX_FLUID_WALLS, currentDomain.walls ? currentDomain.walls.length : 0);
  const lowTierH = ctx.readKnob('fluid.stepRate') === 2 || (flag('perf.governor') !== true && useBilinear === 1);
  const { hypPlan, parentGridH, hypChildOn } = syncHyperbolicChild(ctx, frame, M, lowTierH);

  const isUhp = G.chartId === 1;
  const meshMode = isUhp ? 2 : 1;
  const meshR = isUhp ? 0 : (Rpx + 3.0 / curDpr) / COS_PI_12;
  const meshYMax = isUhp ? Math.max(0, Math.min(H, G.y0 + 3.0 / curDpr)) : H;
  const drawVerts = isUhp ? 6 : 30;

  const { showCusps, needCuspUv, canCacheUv } = maybeBakeStaticDisplayUv(
    ctx,
    frame,
    M,
    wallCount,
    meshMode,
    meshR,
    meshYMax,
    drawVerts,
    isUhp,
    hasCusps
  );

  out.bloomPassRef = (frame.bloomLevels > 0 && flag('fluid.bloom')) ? ctx.ensureBloomPass() : null;
  out.bloomActive = !!(out.bloomPassRef && out.bloomPassRef.beginScene(wPx, hPx));
  const mainOutFbo = out.bloomActive ? out.bloomPassRef.sceneFbo().fbo : null;
  if (!out.bloomActive) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    ctx.syncViewport(wPx, hPx);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  } else {
    ctx.setVp(0, 0);
  }

  const uvCache = ctx.uvCache;
  if (!isUhp || meshYMax > 0) {
    const shownDyeFbo = ctx.shownDye();
    const canMip = !!(shownDyeFbo && shownDyeFbo.tex && typeof gl.generateMipmap === 'function' && gl.LINEAR_MIPMAP_LINEAR && !hypChildOn && !(ctx.isPhone && ctx.activeMovingTouch) && !(ctx.isTouch && isUhp && shut) && frame.tierR < 2);
    let didMip = false;
    if (canMip) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, shownDyeFbo.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      didMip = true;
    }
    try {
      if (!shut && canCacheUv && uvCache.valid && uvCache.fbo && uvCache.fbo.isCusp === needCuspUv) {
        const displayCachedHP = ctx.displayCachedHP;
        gl.useProgram(displayCachedHP.prog);
        setMeshUniforms(gl, displayCachedHP.u, cx, cy, W, H, meshMode, meshR, meshYMax);
        gl.uniform1i(displayCachedHP.u.uDye, shownDyeFbo.attach(0));
        if (needCuspUv) {
          bindCuspDisplay(gl, cuspGL, displayCachedHP.u, hasCusps, true);
        } else {
          bindCuspDisplay(gl, cuspGL, displayCachedHP.u, false, false);
        }
        bindHypChildDisplay(ctx, displayCachedHP.u, hypChildOn, 0, 0);
        gl.uniform1i(displayCachedHP.u.uDisplayUv, uvCache.fbo.attach(5));
        gl.uniform1i(displayCachedHP.u.uChart, G.chartId);
        gl.uniform4f(displayCachedHP.u.uUhp, G.y0, G.S, G.cosA, G.sinA);
        gl.uniform1f(displayCachedHP.u.uRpx, Rpx);
        gl.uniform1f(displayCachedHP.u.uDpr, curDpr);
        gl.uniform2f(displayCachedHP.u.uInvPxScale, W / wPx, H / hPx);
        gl.uniform1f(displayCachedHP.u.uDark, dark ? 1.0 : 0.0);
        gl.uniform1i(displayCachedHP.u.uDyeRes, DYE_RES);
        gl.uniform1i(displayCachedHP.u.uFilter, useBilinear);
        if (displayCachedHP.u.uUseMip !== undefined && displayCachedHP.u.uUseMip !== null) gl.uniform1f(displayCachedHP.u.uUseMip, didMip ? 1.0 : 0.0);
        if (displayCachedHP.u.uDomCenter !== undefined && displayCachedHP.u.uDomCenter !== null) gl.uniform2f(displayCachedHP.u.uDomCenter, ctx.domCx, ctx.domCy);
        if (displayCachedHP.u.uDomHalf !== undefined && displayCachedHP.u.uDomHalf !== null) gl.uniform2f(displayCachedHP.u.uDomHalf, ctx.domHx, ctx.domHy);
        if (displayCachedHP.u.uHasFunnel !== undefined && displayCachedHP.u.uHasFunnel !== null) gl.uniform1i(displayCachedHP.u.uHasFunnel, currentDomain && currentDomain.hasFunnel ? 1 : 0);
        if (displayCachedHP.u.uMsCascade !== undefined && displayCachedHP.u.uMsCascade !== null) gl.uniform1f(displayCachedHP.u.uMsCascade, ctx.multiscale ? 1.0 : 0.0);
        if (displayCachedHP.u.uSimTime !== undefined && displayCachedHP.u.uSimTime !== null) gl.uniform1f(displayCachedHP.u.uSimTime, ctx.simTime);
        gl.bindVertexArray(ctx.emptyVao);
        gl.drawArrays(gl.TRIANGLES, 0, drawVerts);
      } else {
        renderHyperbolicShutterComposite(
          ctx,
          frame,
          M,
          wallCount,
          meshMode,
          meshR,
          meshYMax,
          drawVerts,
          mainOutFbo,
          hasCusps,
          showCusps,
          hypChildOn,
          didMip
        );
      }
    } finally {
      if (didMip) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, shownDyeFbo.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      }
    }
  }

  const hypZoomGL = ctx.hypZoomGL;
  const hChildBlendRaw = (hypChildOn && hypZoomGL && hypZoomGL.isActive())
    ? (Number.isFinite(ctx.lastHypEffBlend) ? ctx.lastHypEffBlend : hypZoomGL.blendWeight())
    : 0;
  const hChildActive = !!(hypChildOn && hypZoomGL && hypZoomGL.isActive()
    && (ctx.prevRenderInfo.childActive ? hChildBlendRaw > 0.02 : hChildBlendRaw > 0.15));
  const fidelityGridH = hChildActive
    ? computeViewportPptGrid(currentDomain, chart, {
        W,
        H,
        zoom,
        uhpAngle,
        dpr: curDpr,
        dyeRes: DYE_RES,
        M,
        maxFoldSteps: ctx.MAX_FOLD_STEPS,
        hypChild: {
          active: true,
          halfR: hypZoomGL.halfR(),
          dyeRes: hypZoomGL.dyeRes,
          blendWeight: hChildBlendRaw,
          invC: typeof hypZoomGL.childInvC === 'function' ? hypZoomGL.childInvC() : hypPlan.Cinv,
        },
      })
    : parentGridH;
  out.fidelityChildActive = hChildActive;
  out.fidelityChildSpan = hChildActive ? 2 * hypZoomGL.halfR() : 0;
  out.fidelityCenterPpt = fidelityGridH.centerPpt;
  out.fidelityWorstPpt = fidelityGridH.worstPpt;
  out.fidelityPpt = fidelityGridH.worstPpt;
  out.fidelityParentWorstPpt = parentGridH.worstPpt;
}

export function finishTwoDRender(ctx, frame, out) {
  const { wPx, hPx, dark, useBilinear, kindNow, zooming, resized2D, shut, bloomLevels, mAlphaR } = frame;
  const gl = ctx.gl;

  if (out.bloomActive && out.bloomPassRef) {
    out.bloomPassRef.endAndComposite({ dark, wPx, hPx, levels: bloomLevels, motionAlpha: mAlphaR, paintShine: ctx.paintShine });
    ctx.setVp(0, 0);
    ctx.lastSceneTex = out.bloomPassRef.sceneTex();
  }
  if (!resized2D && !zooming && !shut && !ctx.activeMovingTouch) {
    const warmedCore = (ctx.hasParallelCompile && typeof ctx.warmCorePendingStep === 'function')
      ? ctx.warmCorePendingStep()
      : false;
    if (!warmedCore && ctx.renderCount >= 6) {
      ctx.warmLazyProgramsStep();
      const shutSharpFbo = ctx.shutSharpFbo;
      const shutTmpFbo = ctx.shutTmpFbo;
      if (ctx.renderCount >= 8 && kindNow !== 'S' && (!shutSharpFbo || !shutTmpFbo || shutSharpFbo.w < wPx || shutSharpFbo.h < hPx)) {
        ctx.ensureShutFbos(Math.max(64, wPx), Math.max(64, hPx));
      }
    }
  }
  const filterName = useBilinear ? 'bilinear' : 'catmull';
  const effBloom = out.bloomActive ? bloomLevels : 0;
  const hypZoomGL = ctx.hypZoomGL;
  const zoomGL = ctx.zoomGL;
  const curChildBlend = out.fidelityChildActive
    ? (kindNow === 'H' && hypZoomGL && typeof hypZoomGL.blendWeight === 'function'
      ? (Number.isFinite(ctx.lastHypEffBlend) ? ctx.lastHypEffBlend : hypZoomGL.blendWeight())
      : (kindNow === 'E' && zoomGL && typeof zoomGL.blendWeight === 'function' ? zoomGL.blendWeight() : 0))
    : 0;
  recordRenderTransitionsAndMetrics(
    ctx,
    frame,
    ctx.SIM_RES,
    ctx.DYE_RES,
    filterName,
    effBloom,
    out.fidelityChildActive,
    out.fidelityChildSpan,
    curChildBlend,
    out.fidelityPpt,
    out.fidelityCenterPpt,
    out.fidelityWorstPpt,
    kindNow === 'H' ? 'fluid-h' : 'fluid-e',
    out.fidelityParentWorstPpt
  );

  gl.bindVertexArray(null);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, null);
  ctx.setLastWritten(null, false);
  return true;
}
