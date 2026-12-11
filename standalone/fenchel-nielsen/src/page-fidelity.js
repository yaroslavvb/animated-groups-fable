// page-fidelity.js — Meter, governor, fidelity tracking, skip-log telemetry, and idle-sleep controller for page.js.

import { createGovernor, readGlRenderer } from './governor.js';
import { getKnobs } from './knobs.js';
import { createPageMeter, QUALITY_TRANSITION_KINDS } from './page-meter.js';
import { computeCameraFidelityMotion } from './fidelity.js';
import { createSkipLogger, DEFAULT_TELEMETRY_ENDPOINT } from './skip-log.js';
import { createUnfocusedIdleController, parseIdleSleepMs } from './idle-sleep.js';
import { parseSyncConfig } from './vsync.js';
import { sigText } from './model.js';
import { euclidSubtype } from './euclid-chart.js';

/**
 * True when an overlay 3D guest view (Unfold `#unfc` or Zip `#zipc`) owns `#stage3` and `#c3` is veiled/hidden.
 * Prevents probing the cleared/veiled `#c3` WebGL backbuffer and emitting false `content-vanished` anomalies.
 */
export function isSurfaceGuestActive({
  rootEl = null,
  c3El = null,
  uiFlags = null,
  stage = null,
  isGuestOpaque3 = null,
  unfView = null,
  zipView = null,
} = {}) {
  if (uiFlags && (uiFlags.unfoldOpen || uiFlags.zipOpen)) return true;
  if (unfView && typeof unfView.isOpen === 'function' && unfView.isOpen()) return true;
  if (zipView && typeof zipView.isOpen === 'function' && zipView.isOpen()) return true;
  if (typeof isGuestOpaque3 === 'function' && isGuestOpaque3()) return true;
  if (stage && typeof stage.veiled === 'function' && stage.veiled()?.on) return true;
  if (rootEl?.classList && (rootEl.classList.contains('unf-open') || rootEl.classList.contains('zip-open'))) return true;
  const host = c3El?.parentElement || null;
  const guest = host?.dataset?.guest || '';
  if (guest === 'unf' || guest === 'zip') return true;
  if (host && typeof host.querySelector === 'function') {
    const unf = host.querySelector('#unfview');
    const zip = host.querySelector('#zipview');
    if ((unf && !unf.hidden) || (zip && !zip.hidden)) return true;
  }
  return false;
}

export function resolveActiveSurfaceCanvas(opts = {}) {
  const { rootEl = null, c3El = null, uiFlags = null, unfView = null, zipView = null } = opts;
  const host = c3El?.parentElement || null;
  const guestAttr = host?.dataset?.guest || '';
  const unfOpen = Boolean(
    uiFlags?.unfoldOpen
    || (unfView && typeof unfView.isOpen === 'function' && unfView.isOpen())
    || rootEl?.classList?.contains('unf-open')
    || guestAttr === 'unf'
    || (host?.querySelector && (() => { const u = host.querySelector('#unfview'); return !!(u && !u.hidden); })()),
  );
  if (unfOpen) {
    const canvas = (host?.querySelector && host.querySelector('#unfc, #unf')) || null;
    return { canvas, guest: 'unf' };
  }
  const zipOpen = Boolean(
    uiFlags?.zipOpen
    || (zipView && typeof zipView.isOpen === 'function' && zipView.isOpen())
    || rootEl?.classList?.contains('zip-open')
    || guestAttr === 'zip'
    || (host?.querySelector && (() => { const z = host.querySelector('#zipview'); return !!(z && !z.hidden); })()),
  );
  if (zipOpen) {
    const canvas = (host?.querySelector && host.querySelector('#zipc')) || null;
    return { canvas, guest: 'zip' };
  }
  return { canvas: c3El || null, guest: null };
}

export function createPageFidelity(deps) {
  const {
    rootEl, fpsBtn, fpsHideBtn, fpsCanvas, c2El, c3El, isDark,
    getModel, getPrint, getDisc, getFluid, getChainGl, getMotionPacer, getStage, getPaneBridge, getPane,
    getPlayCtrl, getFluidInitStats, getFstate, getLodGov, getGlide, getPendingSlide, getSlideUntil,
    getSlideSettleFrames, decSlideSettleFrames, getFrameDrawCount, getLastFrameBlurred, getLastWheelAt,
    isInTick, isShown2, isShown3, fluidy, activeChart, isRosette,
    getPatZoom, getUhpAngle, getRiemannView, getLpPanY, getTimes, fitMain, request, onKnobsRefresh, onTierInvalidate,
  } = deps;

  let skipLog = null, idleSleepCtrl = null, lastActiveAt = 0, idleTicks = 0;
  let fidelityLastZoom = 1, lastGlRendererSeen = '', lastIdleFidelitySampleAt = 0, lastFidZoomAt = -1e9;
  let skippedIdleFidelity = false, lastResKey = '', frameResChanged = false, prevGovTier = -1;
  let prevNonFluidDrs = 1.0, prevNonFluidPpt = 1.0, prevNonFluidPrint = '', prevNonFluidPath = '';
  let prevLodReduced = null, prevFastCollar = null, prevInLodStill = null, prevNonFluidSliding = null, prevNonFluidZooming = false;
  let lastNonFluidTransitionKind = '';
  let prevProbeRenderPath = '', prevDomainAtlasPpt = 1, prevProbeMoving = false, prevProbeBlur = false, prevProbeDrs = 1.0;
  let mobileFidBatchSeq = 0, lastActiveDragMoveAt = -1e9, getUiFlagsFn = null;

  const isMobileFidelityDevice = () => {
    const fi = getFluidInitStats();
    if (fi && (fi.isMobile || fi.isPhone)) return true;
    const govSnap = governor ? governor.snapshot() : null;
    if (govSnap && (govSnap.isTouch || govSnap.isPhone || govSnap.gpuClass === 'tablet_high' || govSnap.gpuClass === 'mobile_mid' || govSnap.gpuClass === 'mobile_low')) {
      return true;
    }
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const ua = nav ? (nav.userAgent || '') : '';
    if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
    if (/Macintosh/i.test(ua) && (nav?.maxTouchPoints || 0) > 1) return true;
    return false;
  };

  function resolveCurrentGl(glHint = null) {
    if (glHint) return glHint;
    const fluid = getFluid(), chainGl = getChainGl(), paneBridge = getPaneBridge(), stage = getStage();
    const fCtx = fluid?.getGlContext?.();
    return fCtx?.gl || fluid?.gl?.gl || chainGl || paneBridge?.getGl() || (stage?.ok && c3El?.getContext ? c3El.getContext('webgl2') : null);
  }

  const isFidelitySteadyIdleNow = () => {
    const playCtrl = getPlayCtrl(), fluid = getFluid(), disc = getDisc(), fstate = getFstate();
    return !(playCtrl?.getPlay()?.kind === 'go')
      && !(fluid && fluidy() && fluid.isPainting?.())
      && !fstate.didMove && !fstate.zoomChanged && !fstate.hadSlide && !fstate.hadPhase && !fstate.restSnap
      && !disc?.moving() && !disc?.holding() && !getGlide() && !getPendingSlide();
  };

  function syncLateGlDevice(glHint = null) {
    if (lastGlRendererSeen) return;
    const gl = resolveCurrentGl(glHint);
    if (!gl) return;
    const renderer = readGlRenderer(gl);
    if (!renderer) return;
    lastGlRendererSeen = renderer;
    if (governor) {
      if (typeof governor.reclassify === 'function') { governor.reclassify(gl); governor.reclassify(renderer); }
      try { meter.setQualityNow(governor.snapshot()); } catch { /* ignore */ }
      onKnobsRefresh?.(getKnobs());
    }
    if (skipLog) skipLog.refreshDevice();
  }

  const surfaceGuestActiveNow = () => isSurfaceGuestActive({
    rootEl,
    c3El,
    uiFlags: getUiFlagsFn ? getUiFlagsFn() : null,
    stage: getStage(),
    isGuestOpaque3: deps.isGuestOpaque3,
    unfView: typeof deps.getUnfView === 'function' ? deps.getUnfView() : null,
    zipView: typeof deps.getZipView === 'function' ? deps.getZipView() : null,
  });

  const activeSurfaceCanvasNow = () => resolveActiveSurfaceCanvas({
    rootEl,
    c3El,
    uiFlags: getUiFlagsFn ? getUiFlagsFn() : null,
    unfView: typeof deps.getUnfView === 'function' ? deps.getUnfView() : null,
    zipView: typeof deps.getZipView === 'function' ? deps.getZipView() : null,
  });

  const meter = createPageMeter({
    rootEl, fpsBtn, fpsHideBtn, fpsCanvas, isDark,
    getModel, getPrint, getDisc, getFluid, getChainGl, getMotionPacer,
    getGovernor: () => governor, getSkipLog: () => skipLog, getTimes,
    getC2El: () => c2El, getC3El: () => c3El, getFrameDrawCount,
    isInTick, isShown2, isShown3, isSurfaceGuestActive: surfaceGuestActiveNow, fluidy, activeChart, fitMain,
    onEndPatternStreak: () => { lastActiveAt = 0; idleTicks = 0; },
    onGlReady: (gl) => syncLateGlDevice(gl),
    getIsMobile: () => isMobileFidelityDevice(),
    isFidelitySteadyIdle: () => isFidelitySteadyIdleNow(),
    isMoving: () => {
      const disc = getDisc(), playCtrl = getPlayCtrl();
      return !!(disc.moving() || disc.holding() || getGlide() || playCtrl.getPlay() || getPendingSlide());
    },
    requestSurfaceRedraw: () => {
      if (isShown3() && !surfaceGuestActiveNow()) { deps.markDirty3?.(); getStage()?.request?.(); request('probe'); }
    },
  });

  const {
    latencyMeter, syncMon, fidelity, screenLink,
    markViewSwitch, checkViewSwitch, maybeScheduleNonFluidProbe, maybeScheduleSurfaceProbe,
    triggerImmediateProbe, scheduleGlErrorCheck, noteGpuMetrics, ensureFidelityGlAttached,
    scheduleFidelityReadback, schedulePaintLatency, sizeLatencyCanvas, meterFace, paintLatency,
    recordFrame, endStreak, setTopline, syncStats, setScreenWatch, initScreenWatch, paintAfterProbe,
  } = meter;

  const initStats = getFluidInitStats();
  const governor = createGovernor({
    getGl: () => resolveCurrentGl(),
    isPhone: initStats?.isPhone ? true : undefined,
    isTouch: initStats?.isMobile ? true : undefined,
    baseIters: initStats && Number.isFinite(initStats.pressureIters) ? initStats.pressureIters : undefined,
    onTierChange: (snap) => {
      const prevTier = prevGovTier;
      meter.setQualityNow(snap || meter.getQualityNow());
      if (snap && Number.isFinite(snap.tier)) prevGovTier = snap.tier;
      if (prevTier >= 0 && snap && snap.tier !== prevTier) {
        fidelity.noteTransition('tier-change', { fromTier: prevTier, toTier: snap.tier, reason: snap.reason, mode: snap.mode, abrupt: false });
        skipLog?.recordTierChange?.({
          kind: 'tier', fromTier: prevTier, toTier: snap.tier, reason: snap.reason,
          mode: snap.mode, gpuClass: snap.gpuClass, recentGpuSkipPct: snap.recentGpuSkipPct,
        });
      }
      meter.markMetaDirty();
      paintLatency(true);
      onKnobsRefresh?.(getKnobs());
      if (getModel() && onTierInvalidate) onTierInvalidate();
    },
  });
  onKnobsRefresh?.(getKnobs());
  meter.setQualityNow(governor.snapshot());
  prevGovTier = Number.isFinite(meter.getQualityNow()?.tier) ? meter.getQualityNow().tier : 0;

  function holdTier(next) {
    const snap = governor.setTier(next);
    try { meter.setQualityNow(governor.snapshot()); } catch { /* as it was */ }
    meter.markMetaDirty();
    paintLatency(true);
    return snap;
  }

  function activeGpuMetrics() {
    const fluid = getFluid(), disc = getDisc();
    if (fluidy() && fluid?.hasDomain?.() && fluid?.isActive?.()) {
      if (fluid.isWaves?.()) {
        const wGl = fluid.apiSlice?.()?.waves?.()?.gl;
        return {
          source: 'waves-gl', gpuMs: Number.isFinite(wGl?.ms) ? wGl.ms : 0,
          fboPasses: 0, drawCalls: (wGl?.frames > 0 || getFrameDrawCount() > 0) ? 1 : 0,
          totalCompiles: 0, totalFboAllocs: 0, compiles: 0, fboAllocs: 0,
          timerSupported: false,
          renderW: wGl?.w || c2El?.width || 0, renderH: wGl?.h || c2El?.height || 0,
        };
      }
      const fGm = fluid.getGpuMetrics?.() || null;
      if (fGm) return fGm;
    }
    const dGm = disc?.getGpuMetrics?.() || null;
    if (dGm) return dGm;
    if (isShown3() && !isShown2()) {
      const surf = activeSurfaceCanvasNow();
      const surfEl = surf.canvas || c3El;
      return {
        source: surf.guest ? `gl3-${surf.guest}` : 'gl3', gpuMs: 0, fboPasses: 0, drawCalls: getFrameDrawCount() > 0 ? 1 : 0,
        totalCompiles: 0, totalFboAllocs: 0, compiles: 0, fboAllocs: 0,
        timerSupported: false,
        renderW: surfEl?.width || 0, renderH: surfEl?.height || 0,
      };
    }
    if (isShown2() && (c2El?.width > 0 || getFrameDrawCount() > 0)) {
      return {
        source: disc?.renderPath?.() || '2d', gpuMs: 0, fboPasses: 0, drawCalls: getFrameDrawCount() > 0 ? 1 : 0,
        totalCompiles: 0, totalFboAllocs: 0, compiles: 0, fboAllocs: 0,
        timerSupported: false,
        renderW: c2El?.width || 0, renderH: c2El?.height || 0,
      };
    }
    return null;
  }

  function sampleWavesFidelity() {
    const fluid = getFluid(), print = getPrint();
    const wGl = fluid?.apiSlice?.()?.waves?.()?.gl || null;
    const wScale = Number.isFinite(wGl?.scale) && wGl.scale > 0
      ? Math.max(0.25, Math.min(1, wGl.scale))
      : ((wGl?.w > 0 && c2El?.width > 0) ? Math.max(0.25, Math.min(1, wGl.w / c2El.width)) : 1);
    const wPpt = Number.isFinite(wGl?.ppt) && wGl.ppt > 0 ? wGl.ppt : (1 / wScale);
    const gradeBefore = fidelity.get().grade;
    fidelity.sampleMetrics({
      ppt: wPpt, simPpt: wPpt, drsScale: wScale, source: print ? print.kind : 'waves',
      canvasW: wGl?.w || c2El?.width || 0, canvasH: wGl?.h || c2El?.height || 0,
    });
    if (fidelity.get().grade !== gradeBefore) { meter.markMetaDirty(); schedulePaintLatency(true); }
    return { ppt: wPpt, simPpt: wPpt, drsScale: wScale };
  }

  function sampleNonFluidFidelity({ slidingNow = false } = {}) {
    const disc = getDisc(), m = getModel(), print = getPrint(), fstate = getFstate(), lodGov = getLodGov();
    const ls = disc?.lodState ? disc.lodState() : null;
    const li = disc?.lodInfo ? disc.lodInfo() : { drsScale: 1, patScale: 1 };
    const sc = Number.isFinite(ls?.scale) && ls.scale > 0
      ? Math.max(0.25, ls.scale)
      : Math.max(0.25, Math.min(li.drsScale || 1, li.patScale || 1));
    const pKind = print ? print.kind : 'chain', pathNow = ls?.renderPath || disc?.renderPath?.() || '';
    const bInfo = disc?.blurInfo?.() || null;
    const faceSize = bInfo?.sphereFaceSize;
    const faceSz = Number.isFinite(faceSize) ? faceSize : 0;
    const dpr = Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1);
    const rpx = disc?.Rpx?.() || 0;
    let ppt = Number.isFinite(ls?.ppt) && ls.ppt > 0
      ? ls.ppt
      : (Number.isFinite(li?.ppt) && li.ppt > 0 ? li.ppt : (1 / sc));
    if (!ls && !(Number.isFinite(li?.ppt) && li.ppt > 0)) {
      if (pathNow === 'domain-gl' && Number.isFinite(bInfo?.atlasPpt) && bInfo.atlasPpt > 0) {
        ppt = Math.max(ppt, 1 / bInfo.atlasPpt);
      }
      if (m?.kind === 'S' && pathNow === 'sphere-gl' && faceSz > 0 && rpx > 0) {
        ppt = Math.max(ppt, (2 * rpx * dpr) / faceSz);
      }
    }
    const simPpt = Number.isFinite(ls?.simPpt) && ls.simPpt > 0 ? ls.simPpt : ppt;
    const gradeBefore = fidelity.get().grade;
    fidelity.sampleMetrics({
      ppt, simPpt, drsScale: sc, source: pKind,
      canvasW: c2El?.width || 0, canvasH: c2El?.height || 0, dyeRes: faceSz,
    });
    if (fidelity.get().grade !== gradeBefore) { meter.markMetaDirty(); schedulePaintLatency(true); }

    const fastCollarNow = Boolean(ls?.coarseCollar || fstate?.fastCollar);
    const inLodStillNow = Boolean(fstate?.inLodStill);
    const reducedNow = ls
      ? Boolean(ls.reduced || fastCollarNow || inLodStillNow)
      : Boolean(fastCollarNow || inLodStillNow || sc < 0.97 || ppt > 1.12 || pathNow === 'reproj');
    const lodSourceNow = ls?.source || (fastCollarNow ? 'coarse-collar' : inLodStillNow ? 'lod-still' : pathNow === 'reproj' ? 'reproj' : sc < 0.97 ? 'drs' : 'full');

    lastNonFluidTransitionKind = '';
    if (pKind !== prevNonFluidPrint) {
      prevNonFluidPrint = pKind; prevNonFluidDrs = sc; prevNonFluidPpt = ppt; prevNonFluidPath = pathNow;
      prevLodReduced = reducedNow; prevFastCollar = fastCollarNow; prevInLodStill = inLodStillNow; prevNonFluidSliding = slidingNow;
    } else {
      if (pathNow && prevNonFluidPath && pathNow !== prevNonFluidPath) {
        fidelity.noteTransition('render-path-switch', { fromPath: prevNonFluidPath, toPath: pathNow });
        lastNonFluidTransitionKind = 'render-path-switch';
      }
      prevNonFluidPath = pathNow;
      const reducedChanged = prevLodReduced !== null && reducedNow !== prevLodReduced;
      const collarChanged = prevFastCollar !== null && fastCollarNow !== prevFastCollar;
      const lodStillChanged = prevInLodStill !== null && inLodStillNow !== prevInLodStill;
      const slidingChanged = prevNonFluidSliding !== null && slidingNow !== prevNonFluidSliding && (collarChanged || reducedChanged);
      const drsSnapJump = Math.abs(sc - prevNonFluidDrs) >= 0.15;
      const scaleOrPptJump = Math.abs(sc - prevNonFluidDrs) >= 0.08
        || (prevNonFluidPpt > 0 && Math.abs(ppt - prevNonFluidPpt) / Math.max(1, prevNonFluidPpt) >= 0.14);

      if (drsSnapJump) {
        const fromDrs = +prevNonFluidDrs.toFixed(2), toDrs = +sc.toFixed(2);
        const lastFrameBlurred = getLastFrameBlurred();
        const duringMotion = !!(fstate.didMove || fstate.keepMoving || fstate.animating || fstate.restSnap || lastFrameBlurred);
        fidelity.noteTransition('drs-snap', { fromScale: fromDrs, toScale: toDrs, abrupt: false, duringMotion });
        skipLog?.recordTierChange?.({ kind: 'drs-snap', fromDrs, toDrs, reason: (fstate.restSnap || lodGov.justRestored) ? 'rest-snap' : 'lod-drs' });
        lastNonFluidTransitionKind = 'lod-switch';
      } else if (reducedChanged || collarChanged || lodStillChanged || slidingChanged || scaleOrPptJump) {
        const trKind = (reducedChanged || collarChanged || lodStillChanged || slidingChanged) ? 'lod-switch' : 'quality-switch';
        const fromDrs = +prevNonFluidDrs.toFixed(2), toDrs = +sc.toFixed(2);
        const duringMotion = !!(fstate.didMove || fstate.keepMoving || fstate.animating || slidingNow);
        fidelity.noteTransition(trKind, {
          fromReduced: prevLodReduced, toReduced: reducedNow, fromScale: fromDrs, toScale: toDrs,
          fromPpt: +prevNonFluidPpt.toFixed(2), toPpt: +ppt.toFixed(2), lodSource: lodSourceNow, renderPath: pathNow, duringMotion,
        });
        skipLog?.recordTierChange?.({ kind: trKind, fromDrs, toDrs, reason: lodSourceNow });
        lastNonFluidTransitionKind = trKind;
      }
      prevLodReduced = reducedNow;
      prevFastCollar = fastCollarNow;
      prevInLodStill = inLodStillNow;
      prevNonFluidSliding = slidingNow;
    }
    prevNonFluidDrs = sc;
    prevNonFluidPpt = ppt;
    return { ppt, simPpt, drsScale: sc, transitionKind: lastNonFluidTransitionKind };
  }

  function afterFrameFidelity(ctx, { blurNow, activeDraw, camAcc, cameraSnap }) {
    const t = ctx.t, m = getModel(), print = getPrint(), disc = getDisc(), fluid = getFluid();
    const stage = getStage(), paneBridge = getPaneBridge(), pane = getPane(), playCtrl = getPlayCtrl();
    const fstate = getFstate(), lodGov = getLodGov(), glide = getGlide(), pendingSlide = getPendingSlide();
    const patZoom = getPatZoom(), shown2Now = isShown2(), shown3Now = isShown3(), fluidInitStats = getFluidInitStats();

    const holdingNow = !!disc.holding();
    if (holdingNow && fstate.didMove) lastActiveDragMoveAt = t;
    else if (!holdingNow) lastActiveDragMoveAt = -1e9;
    const midActiveDrag = holdingNow && lastActiveDragMoveAt > 0 && (t - lastActiveDragMoveAt) < 140;

    if (activeDraw) { recordFrame('pattern', t, ctx.pace); lastActiveAt = t; idleTicks = 0; }
    else if (lastActiveAt > 0 && idleTicks < 2 && t - lastActiveAt < 45) {
      idleTicks++;
      if (!midActiveDrag) syncMon.idle(t);
    }
    else if (lastActiveAt > 0 && !midActiveDrag) endStreak('pattern');

    governor.sample(t, syncMon, { isFluid: fluidy() });

    const isFluidNow = !!(fluidy() && fluid.hasDomain() && fluid.isActive() && shown2Now);
    const box = (isFluidNow || activeDraw) ? disc.rect() : null;
    const fidSnap = camAcc.fid;
    const slidingNow = !!(fstate.hadSlide || fstate.hadPhase || fidSnap.slideDelta > 0 || performance.now() < getSlideUntil() || getSlideSettleFrames() > 0);
    let camMotion = null;
    if (isFluidNow || activeDraw) {
      camMotion = computeCameraFidelityMotion({
        kind: m ? m.kind : 'H', chart: activeChart(),
        W: box?.width > 0 ? box.width : 800, H: box?.height > 0 ? box.height : 600,
        Rpx: disc.Rpx?.() || 0, scaleE: disc.scaleE, zoom: patZoom || 1, prevZoom: fidelityLastZoom || 1,
        dtSec: ctx.dtSec || 1 / 60, uhpAngle: getUhpAngle(), frameAccH: fidSnap.H, frameAccE: fidSnap.E,
        sphereView: m?.kind === 'S' ? m.st?.view : null, prevSphereView: fidSnap.prevSphereView,
        peircePan: m?.kind === 'S' ? m.st?.peircePan : null, prevPeircePan: fidSnap.prevPeircePan,
        riemannView: getRiemannView(), prevRiemannView: fidSnap.prevRiemannView,
        lpPanY: getLpPanY(), prevLpPanY: fidSnap.prevLpPanY,
        euclidSubtype: m ? (euclidSubtype(m) || 'wallpaper') : 'wallpaper', cellScale: disc.cellScale,
        hadSlide: slidingNow, slideDelta: fidSnap.slideDelta,
      });
      const ghostStepPx = Math.max(camMotion.flowPx, camMotion.zoomPx);
      if ((fstate.didMove || fstate.zoomChanged) && (ghostStepPx > 0.1 || fstate.zoomChanged)) {
        const stSync = syncStats();
        const bInfo = (paneBridge.on && pane?.state().glInfo) ? pane.state().glInfo : disc.blurInfo?.();
        const flStats = fstate.fluidShutNow && fluid.stats ? fluid.stats() : null;
        const fluidTaps = flStats ? (flStats.flowTaps?.effective || flStats.flowTaps?.n2 || flStats.shut?.taps || 8) : 0;
        const fluidPasses = flStats?.flowTaps?.passes || (flStats?.flowTaps ? 2 : 1);
        const fluidJitter = flStats?.flowTaps ? !!flStats.flowTaps.jitter : fstate.fluidShutNow;
        const uiSnap = getUiFlagsFn ? getUiFlagsFn() : null;
        const mShown = disc.marksShown?.() || null;
        const marksVisibleNow = mShown
          ? (!mShown.off && ((mShown.cones || 0) + (mShown.lines || 0) + (mShown.segs || 0) + (mShown.glides || 0) + (mShown.ideal || 0) > 0))
          : Boolean(uiSnap?.marksOn);
        const namesList = disc.names?.() || null;
        const namesVisibleNow = Array.isArray(namesList) && namesList.length > 0
          ? namesList.some((n) => n && (n.seen || (n.a || 0) > 0.05))
          : Boolean(uiSnap?.decomposing);
        const pathForGhost = disc.renderPath?.() || '';
        const unblurredGenNow = isFluidNow
          ? Boolean(marksVisibleNow || namesVisibleNow)
          : Boolean(
            bInfo?.unblurredMarks
            || namesVisibleNow
            || (marksVisibleNow && (!blurNow || (pathForGhost !== 'sphere-gl' && !bInfo?.drewCones)))
          );
        const ghostRes = fidelity.sampleGhosting({
          stepPx: ghostStepPx, zoomPx: camMotion.zoomPx, t, dtMs: (ctx.dtSec || 1 / 60) * 1000,
          drawHz: stSync.drawHz || 60, screenHz: stSync.clockHz || 60,
          dpr: typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1,
          isPhone: !!fluidInitStats?.isPhone, blurActive: blurNow || fstate.fluidShutNow,
          unblurredMarks: unblurredGenNow,
          ...(unblurredGenNow ? { ghostSource: 'generators' } : {}),
          blurTaps: fstate.fluidShutNow ? fluidTaps : (bInfo ? (bInfo.effectiveTaps || bInfo.blurTaps || 0) : 0),
          blurPasses: fstate.fluidShutNow ? fluidPasses : (bInfo?.blurPasses || 0),
          blurJitter: fstate.fluidShutNow ? fluidJitter : !!bInfo?.blurJitter,
        });
        if (ghostRes?.counted) {
          meter.markMetaDirty();
          schedulePaintLatency(ghostRes.ghostFrames === 1);
          skipLog?.recordGhosting?.();
        }
      }
    }

    checkViewSwitch();
    const chartNow = activeChart();
    const isHyperbolicDisc = Boolean(m?.kind === 'H' && chartNow === 'disc');
    const isUhPlane = Boolean(m?.kind === 'H' && chartNow === 'uhp');
    let discMask = camMotion ? camMotion.discMask : null;
    if (!discMask && shown2Now) {
      const probeBox = box || disc.rect(), effRpx = disc.Rpx?.() || 0;
      const isCircular = !!m && ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein'))
        || (m.kind === 'S' && chartNow === 'globe') || (m.kind === 'E' && (chartNow === 'riemann' || chartNow === 'proj')));
      discMask = (isCircular && effRpx > 0)
        ? [effRpx / (probeBox?.width > 0 ? probeBox.width : 800), effRpx / (probeBox?.height > 0 ? probeBox.height : 600), (m.kind === 'S' || chartNow === 'riemann') ? 0.5 : 1.0]
        : null;
    }

    const zoomActiveGlobal = !!(fstate.zoomChanged || (camMotion && Math.abs((camMotion.zoomRatio || 1) - 1) > 1e-3));
    const nonFluidZoomSettled = !isFluidNow && prevNonFluidZooming && !zoomActiveGlobal;
    prevNonFluidZooming = !isFluidNow && zoomActiveGlobal;
    if (zoomActiveGlobal) lastFidZoomAt = t;
    const fidZoomingNow = !!(zoomActiveGlobal || (t - lastFidZoomAt) < 160);
    let dragCadRes = null;
    if (typeof fidelity.sampleDragCadence === 'function') {
      const popsBefore = fidelity.get().pops;
      dragCadRes = fidelity.sampleDragCadence({
        holding: holdingNow, moving: !!fstate.didMove,
        wheeling: !zoomActiveGlobal && (t - getLastWheelAt()) < 220,
        playing: playCtrl.getPlay()?.kind === 'go', coasting: !!(disc.moving() && !holdingNow),
        sliding: slidingNow, zooming: zoomActiveGlobal,
        stepPx: camMotion && Number.isFinite(camMotion.flowPx) ? camMotion.flowPx : 0,
        dtMs: (ctx.dtSec || 1 / 60) * 1000, t,
      });
      if (fidelity.get().pops > popsBefore) { meter.markMetaDirty(); schedulePaintLatency(true); skipLog?.onPopsChanged(); }
    }
    if (typeof meter.noteDragCadenceFrame === 'function') {
      meter.noteDragCadenceFrame(t, {
        holding: holdingNow,
        moving: !!(fstate.didMove && !zoomActiveGlobal),
        drew: !!activeDraw,
        stepPx: camMotion && Number.isFinite(camMotion.flowPx) ? camMotion.flowPx : null,
        jerk: !!dragCadRes?.jerk,
      });
    }

    const gpuMFrame = activeGpuMetrics();
    const resKeyNow = `${c2El ? c2El.width : 0}x${c2El ? c2El.height : 0}|${lodGov.drsTier}|${gpuMFrame ? `${gpuMFrame.renderW}x${gpuMFrame.renderH}|${gpuMFrame.simRes}|${gpuMFrame.dyeRes}|${gpuMFrame.childRes}` : ''}`;
    frameResChanged = (lastResKey !== '' && resKeyNow !== lastResKey) || !!gpuMFrame?.fboAllocThisFrame;
    lastResKey = resKeyNow;

    if (isFluidNow) {
      const isWavesNow = !!(fluid.isWaves && fluid.isWaves());
      if (!isWavesNow) ensureFidelityGlAttached(fluid);
      if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
      const fm = !isWavesNow ? fluid.getFidelityMetrics() : null;
      if (fm) fidelity.sampleMetrics(fm);
      else if (isWavesNow) sampleWavesFidelity();
      else sampleNonFluidFidelity({ slidingNow });
      let hadQualityTransition = false;
      for (const tr of fluid.consumeTransitions()) {
        if (!slidingNow || tr.abrupt || tr.kind !== 'init') fidelity.noteTransition(tr.kind, tr);
        if (QUALITY_TRANSITION_KINDS.has(tr.kind) && !(tr.kind === 'child-init' && tr.initial)) {
          hadQualityTransition = true; frameResChanged = true;
          skipLog?.recordTierChange?.(tr);
        }
      }
      const sceneTex = !isWavesNow ? fluid.getSceneTex() : null;
      if (sceneTex && fm?.wPx > 0 && fm?.hPx > 0 && camMotion) {
        const curW = box?.width > 0 ? box.width : fm.wPx, curH = box?.height > 0 ? box.height : fm.hPx;
        const zoomRatio = camMotion.zoomRatio;
        const velFallbackPx = lodGov ? lodGov.velEma * 400 * (ctx.dtSec || 1 / 60) : 0;
        const activeFidCapture = Boolean(
          playCtrl.getPlay()?.kind === 'go' || (fluidy() && fluid.isPainting?.()) || fstate.didMove || fstate.zoomChanged
          || Math.abs(zoomRatio - 1) > 1e-3 || slidingNow || hadQualityTransition || fstate.restSnap
          || disc.moving() || disc.holding() || glide
        );
        const mobileFid = isMobileFidelityDevice();
        if (!mobileFid || activeFidCapture || (t - lastIdleFidelitySampleAt >= 1200)) {
          lastIdleFidelitySampleAt = t;
          const skipCompare = skippedIdleFidelity && !hadQualityTransition;
          skippedIdleFidelity = false;
          const fidStNow = fidelity.get();
          const hasValidSpatial = Boolean(fidStNow.spatial && fidStNow.spatial.valid);
          const kickIdx = typeof fidelity.pboKicks === 'function' ? fidelity.pboKicks() : (++mobileFidBatchSeq);
          fidelity.sampleFrame(sceneTex, fm.wPx, fm.hPx, {
            shiftUv: camMotion.shiftUv, rotRad: camMotion.rotRad, aspect: curW / Math.max(1, curH),
            discMask: camMotion.discMask, isHyperbolicDisc, isUhPlane,
            speedPx: Math.max(camMotion.speedPx, fstate.fluidRunning ? Math.max(4, velFallbackPx) : 0),
            flowPx: camMotion.flowPx, zoomRatio, warpZoom: camMotion.warpZoom,
            moving: !!(fstate.didMove || slidingNow || fstate.fluidRunning || Math.abs(zoomRatio - 1) > 1e-3 || camMotion.flowPx > 0.25),
            zooming: fidZoomingNow, sliding: slidingNow, shuttering: !!(fstate.fluidShutNow || blurNow),
            dtMs: (ctx.dtSec || 1 / 60) * 1000, deferReadback: true,
            deferKick: !!(mobileFid && !activeFidCapture && !hadQualityTransition),
            flushPbo: hadQualityTransition || !(mobileFid && activeFidCapture),
            flushReadback: hadQualityTransition,
            skipStats: Boolean(mobileFid && activeFidCapture && !hadQualityTransition && hasValidSpatial && ((kickIdx % 3) !== 0)),
            maxBatchFrames: hadQualityTransition ? 1 : (mobileFid ? (activeFidCapture ? 24 : 16) : 8), skipCompare,
          });
          if (fidelity.hasPendingReadback()) scheduleFidelityReadback(hadQualityTransition);
        } else skippedIdleFidelity = true;
      } else if (isWavesNow) {
        maybeScheduleNonFluidProbe({
          source: print ? print.kind : 'waves', renderPath: 'waves-gl',
          moving: !!(fstate.didMove || fstate.zoomChanged || slidingNow || fstate.fluidRunning),
          blurActive: !!(fstate.fluidShutNow || blurNow), drsScale: fidelity.get().drsScale || 1,
          ppt: fidelity.get().ppt || 1, discMask, isHyperbolicDisc, isUhPlane,
          isCircularOrRosette: Boolean(m && ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein')) || (m.kind === 'S' && chartNow === 'globe') || (m.kind === 'E' && (chartNow === 'riemann' || chartNow === 'proj' || isRosette(m))))),
          stepPx: camMotion ? Math.max(camMotion.flowPx || 0, camMotion.zoomPx || 0) : 0,
          zooming: fidZoomingNow, sliding: slidingNow, t,
        });
      }
      if (getSlideSettleFrames() > 0 && !pendingSlide) decSlideSettleFrames();
      schedulePaintLatency(false);
    } else if (shown2Now && (activeDraw || fstate.drewNonFluid2)) {
      if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
      sampleNonFluidFidelity({ slidingNow });
      schedulePaintLatency(false);
    } else if (shown3Now && !shown2Now && (activeDraw || fstate.drewSurface3 || fidelity.get().ppt === null)) {
      if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
      fidelity.sampleMetrics({
        ppt: 1, simPpt: 1, drsScale: 1, source: 'surface',
        canvasW: c3El?.width || 0, canvasH: c3El?.height || 0,
      });
      schedulePaintLatency(false);
    }
    lodGov.justRestored = false;
    const drewNonFluid2ThisFrame = !!fstate.drewNonFluid2; fstate.drewNonFluid2 = false;
    const drewSurface3ThisFrame = !!fstate.drewSurface3; fstate.drewSurface3 = false;

    if (!isFluidNow && shown2Now) {
      if (activeDraw || drewNonFluid2ThisFrame) {
        const cStats = disc.commaStats?.();
        if (cStats && Number.isFinite(cStats.maxSpanFrac) && cStats.maxSpanFrac > 0.85) {
          fidelity.recordAnomaly('comma-screen-fill', { maxSpanFrac: +cStats.maxSpanFrac.toFixed(3), severity: 'high', source: print ? print.kind : '' });
        }
        const renderPathNow = disc.renderPath?.() || '2d', bInfoNow = disc.blurInfo?.();
        if (renderPathNow === 'domain-gl') {
          if (Number.isFinite(bInfoNow?.atlasPpt) && bInfoNow.atlasPpt > 0) prevDomainAtlasPpt = bInfoNow.atlasPpt;
        } else if (prevProbeRenderPath === 'domain-gl' && (renderPathNow === 'chain-gl' || renderPathNow === '2d')) {
          if (prevDomainAtlasPpt > 0 && prevDomainAtlasPpt < 0.72) {
            fidelity.recordAnomaly('zoom-quality-pop', {
              fromPath: 'domain-gl', toPath: renderPathNow, atlasPpt: +prevDomainAtlasPpt.toFixed(3),
              severity: prevDomainAtlasPpt < 0.5 ? 'high' : 'medium', source: print ? print.kind : '',
            });
          }
          prevDomainAtlasPpt = 1;
        }
        const renderPathChanged = prevProbeRenderPath !== '' && renderPathNow !== prevProbeRenderPath;
        prevProbeRenderPath = renderPathNow;
        const movingNow = !!(fstate.didMove || fstate.zoomChanged || fstate.hadSlide || fstate.hadPhase);
        const motionOnset = movingNow && !prevProbeMoving; prevProbeMoving = movingNow;
        const blurChanged = blurNow !== prevProbeBlur; prevProbeBlur = blurNow;
        const liProbe = disc.lodInfo ? disc.lodInfo() : { drsScale: 1, patScale: 1 };
        const lsProbe = disc.lodState ? disc.lodState() : null;
        const drsNow = Number.isFinite(lsProbe?.scale) && lsProbe.scale > 0
          ? Math.max(0.25, lsProbe.scale)
          : Math.max(0.25, Math.min(liProbe.drsScale || 1, liProbe.patScale || 1));
        const drsChanged = Math.abs(drsNow - prevProbeDrs) >= 0.05; prevProbeDrs = drsNow;
        const lodChangedNow = Boolean(lastNonFluidTransitionKind) || drsChanged || renderPathChanged;
        const probeHint = lastNonFluidTransitionKind || (nonFluidZoomSettled ? 'quality-switch' : '');
        lastNonFluidTransitionKind = '';
        maybeScheduleNonFluidProbe({
          source: print ? print.kind : '', renderPath: renderPathNow, renderPathChanged, motionOnset,
          moving: movingNow, restSnap: !!fstate.restSnap, blurChanged, drsChanged,
          lodChanged: lodChangedNow, zoomSettled: nonFluidZoomSettled, causeHint: probeHint,
          blurActive: blurNow, drsScale: drsNow, ppt: fidelity.get().ppt || (1 / drsNow),
          discMask, isHyperbolicDisc, isUhPlane,
          isCircularOrRosette: Boolean(m && ((m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein')) || (m.kind === 'S' && chartNow === 'globe') || (m.kind === 'E' && (chartNow === 'riemann' || chartNow === 'proj' || isRosette(m))))),
          stepPx: camMotion ? Math.max(camMotion.flowPx || 0, camMotion.zoomPx || 0) : 0,
          zooming: fidZoomingNow, sliding: slidingNow, t,
        });
      }
      disc.clearGlFrameDrawn?.();
    } else if (shown3Now && !shown2Now && drewSurface3ThisFrame) {
      if (surfaceGuestActiveNow()) {
        meter.clearSurfaceProbe?.();
      } else {
        const st3Now = stage?.loopState?.(t);
        maybeScheduleSurfaceProbe({ moving: !!st3Now?.animating, drawn: true, t });
      }
    }

    if (isFluidNow || activeDraw) {
      camAcc.resetFidelity(cameraSnap);
      fidelityLastZoom = patZoom || 1;
      scheduleGlErrorCheck(performance.now());
    }
    return { isFluidNow, lastActiveAt, idleTicks };
  }

  function initTelemetry(tDeps) {
    const { app, search, hash, perf, loop, cardsEl, getCatalogOpenSnap, getUiFlags, getAddrLast, getPhasesLen, onSleep, onWake } = tDeps;
    getUiFlagsFn = typeof getUiFlags === 'function' ? getUiFlags : null;
    if (fidelity.get().ppt === null) {
      if (isShown3() && !isShown2()) {
        fidelity.sampleMetrics({ ppt: 1, simPpt: 1, drsScale: 1, source: 'surface', canvasW: c3El?.width || 0, canvasH: c3El?.height || 0 });
      } else if (fluidy()) {
        const fl0 = getFluid();
        const fm0 = fl0 && !(fl0.isWaves && fl0.isWaves()) ? fl0.getFidelityMetrics?.() : null;
        if (fm0) fidelity.sampleMetrics(fm0);
        else if (fl0?.isWaves?.()) sampleWavesFidelity();
        else fidelity.sampleMetrics({ ppt: 1, simPpt: 1, drsScale: 1, source: getPrint()?.kind || 'fluid', canvasW: c2El?.width || 0, canvasH: c2El?.height || 0 });
      } else {
        sampleNonFluidFidelity();
      }
    }
    skipLog = createSkipLogger({
      app, defaultEndpoint: DEFAULT_TELEMETRY_ENDPOINT, search, hash,
      getSync: () => syncStats(), getSyncWindowMax: (sinceSerial) => syncMon.windowMax(sinceSerial),
      getLatency: () => latencyMeter.stats(), getPerfStages: () => perf.summary(180).stages,
      getFidelity: () => fidelity.get(), getGhostWindowMax: (sinceSerial) => fidelity.ghostWindowMax(sinceSerial),
      getGovernor: () => governor?.snapshot() || null, getMarkFace: () => meterFace().text,
      getPacer: () => getMotionPacer()?.snapshot() || null, getFluidStats: () => getFluid()?.stats?.() || null,
      getZoom: () => getPatZoom(), getWheelKind: () => getDisc()?.wheelKind?.() || '',
      getPlaySummary: () => getPlayCtrl()?.playSummary?.() || null, getPaintState: () => getFluid()?.painted?.() || null,
      getUiState: () => {
        const d = getDisc(), r2 = d?.rect?.(), catSnap = getCatalogOpenSnap(), ui = getUiFlags(), fl = getFluid();
        return {
          mainTab: ui.mainTab, theme: isDark() ? 'dark' : 'light', framed: !!ui.framedElsewhere,
          marksOn: ui.marksOn, full: !!ui.full, visc: ui.visc, multiscale: ui.multiscale,
          fluidMode: fluidy() ? (fl.getMode() || '') : '', toplineOn: !meter.isToplineOff(),
          quality: meter.qualityName() || '',
          cssPx: r2?.width > 0 ? `${Math.round(r2.width)}x${Math.round(r2.height)}` : '',
          catalogOpen: !!catSnap, catalogCat: catSnap?.cat || '',
          printMenuOpen: !!ui.printMenuOpen, printTuning: !!ui.printTuning, viewsNoteOpen: !!ui.viewsNoteOpen,
          infoOpen: !!ui.infoOpen, zipOpen: !!ui.zipOpen, unfoldOpen: !!ui.unfoldOpen,
          focused: typeof document !== 'undefined' && typeof document.hasFocus === 'function' ? !!document.hasFocus() : undefined,
          hidden: typeof document !== 'undefined' ? !!document.hidden : undefined,
          idleSleep: !!idleSleepCtrl?.isSleeping(),
        };
      },
      getBuildId: () => (typeof window !== 'undefined' && window.__FN_BUILD__ ? String(window.__FN_BUILD__) : ''),
      getAddressHash: () => { const last = getAddrLast(); return last ? '#' + last : (typeof location !== 'undefined' ? (location.hash || '') : ''); },
      getView: () => {
        const m = getModel(), print = getPrint(), fl = getFluid(), pc = getPlayCtrl(), ui = getUiFlags();
        return {
          sig: m ? sigText(m) : '', kind: m ? m.kind : '', print: print.kind, chart: m ? activeChart() : '',
          mode: ui.unfoldOpen ? 'unfold' : ui.zipOpen ? 'zip' : ui.full ? 'full' : (fluidy() ? fl.getMode() : ui.mainTab),
          jetsLook: print.kind === 'jets' ? (fl.getJetsLook() || '') : '', zoom: getPatZoom(),
          tier: governor ? governor.tier : 0, toy: !!ui.toy, decomposing: !!ui.decomposing,
          playing: pc.getPlay()?.kind === 'go', url: typeof location !== 'undefined' ? (location.hash || '') : '',
        };
      },
      getDeviceClass: () => governor?.snapshot()?.gpuClass || '',
      getGpuMetrics: () => activeGpuMetrics(),
      getSurfaceStats: () => (isShown3() ? getStage()?.meshStats?.() || null : null),
      onTabReturn: (info) => {
        if (!info) return;
        const print = getPrint();
        fidelity.recordAnomaly(info.kind || (info.reload ? 'tab-return-reload' : 'tab-return'), {
          tabReturnMs: Number.isFinite(info.hiddenMs) ? Math.round(info.hiddenMs) : 0,
          severity: info.reload ? 'high' : 'low', source: print ? print.kind : '',
        });
        if (isShown3() && !surfaceGuestActiveNow()) { deps.markDirty3?.(); getStage()?.request?.(); request('tab-return'); }
        triggerImmediateProbe();
      },
      onNoopClick: (detail) => {
        const print = getPrint();
        fidelity.recordAnomaly('noop-click', {
          control: detail?.control || detail?.id || '',
          reason: detail?.reason || detail?.note || '',
          sig: detail?.sig || '',
          severity: 'low',
          source: print ? print.kind : '',
        });
      },
      getFramePhase: () => {
        const rec = perf?.ring?.(1)[0], times = getTimes(), gpuM = activeGpuMetrics();
        const fl = getFluid(), pc = getPlayCtrl(), d = getDisc(), st = getStage(), fstate = getFstate();
        let stageName = '', topMs = 0;
        if (rec?.stages) for (const [k, v] of Object.entries(rec.stages)) if (v > topMs) { topMs = v; stageName = k; }
        const jsMs = Number.isFinite(rec?.scriptTotalMs) ? +rec.scriptTotalMs.toFixed(2) : +((times.scene + times.paint + times.weave + times.collars) || 0).toFixed(2);
        const phase = (fluidy() && fl.isPainting?.()) ? 'paint' : (pc.getPlay()?.kind === 'go') ? 'play'
          : (getGlide() || pc.getPlay()) ? 'glide' : fstate.zoomChanged ? 'zoom' : d.holding() ? 'drag'
          : d.moving() ? 'swipe' : (getPendingSlide() || fstate.hadSlide) ? 'slide'
          : (getPhasesLen() > 0 || (isShown3() && st.loopState(performance.now()).wantTick)) ? 'surface'
          : (fluidy() && fl.isRunning?.()) ? 'fluid' : 'rest';
        return { phase, jsMs, stage: stageName, resChanged: !!(frameResChanged || gpuM?.fboAllocThisFrame) };
      },
      getGpuRenderer: () => governor?.snapshot()?.renderer || '',
    });
    skipLog.attachGestureCapture({ patternEl: c2El, surfaceEl: c3El, cardsEl, isPainting: () => getFluid().isPainting() });
    skipLog.onViewChange('init');
    syncLateGlDevice();

    const explicitIdleMs = parseIdleSleepMs(search, hash, null);
    const idleTimeoutMs = explicitIdleMs !== null ? explicitIdleMs : (parseSyncConfig(search, hash).screen === true ? 0 : undefined);
    idleSleepCtrl = createUnfocusedIdleController({
      ...(idleTimeoutMs !== undefined ? { timeoutMs: idleTimeoutMs } : {}),
      onSleep: ({ afterMs }) => {
        endStreak(); screenLink.pause();
        if (skipLog) { skipLog.recordEvent('idle-sleep', { ms: Math.round(afterMs) }); skipLog.flush('idle-sleep'); }
        loop.setPaused(true); onSleep?.();
      },
      onWake: ({ reason }) => {
        loop.setPaused(false); screenLink.resume(); governor.resetWindow(); onWake?.();
        skipLog?.recordEvent('idle-wake', { reason });
      },
    });
    return { skipLog, idleSleepCtrl };
  }

  return {
    meter, governor, holdTier, syncLateGlDevice, activeGpuMetrics, sampleNonFluidFidelity, afterFrameFidelity, initTelemetry,
    getSkipLog: () => skipLog, getIdleSleepCtrl: () => idleSleepCtrl,
    getLastActiveAt: () => lastActiveAt, getIdleTicks: () => idleTicks,
    clearPatternStreak: () => { lastActiveAt = 0; idleTicks = 0; },
    notePatternIdleTick: (t) => { idleTicks++; syncMon.idle(t); },
    resetFidelityZoom: (z = 1) => { fidelityLastZoom = z; },
    getFrameResChanged: () => frameResChanged, getLastGlRendererSeen: () => lastGlRendererSeen, isMobileFidelityDevice,
    latencyMeter, syncMon, fidelity, screenLink, markViewSwitch, sizeLatencyCanvas, meterFace, paintLatency,
    recordFrame, endStreak, setTopline, syncStats, setScreenWatch, initScreenWatch, paintAfterProbe,
  };
}
