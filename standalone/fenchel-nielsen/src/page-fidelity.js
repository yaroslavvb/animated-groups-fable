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

export function createPageFidelity(deps) {
  const {
    rootEl,
    fpsBtn,
    fpsCanvas,
    c2El,
    c3El,
    isDark,
    getModel,
    getPrint,
    getDisc,
    getFluid,
    getChainGl,
    getMotionPacer,
    getStage,
    getPaneBridge,
    getPane,
    getPlayCtrl,
    getFluidInitStats,
    getFstate,
    getLodGov,
    getGlide,
    getPendingSlide,
    getSlideUntil,
    getSlideSettleFrames,
    decSlideSettleFrames,
    getFrameDrawCount,
    getLastFrameBlurred,
    getLastWheelAt,
    isInTick,
    isShown2,
    isShown3,
    fluidy,
    activeChart,
    activeEuclidChart,
    isRosette,
    getPatZoom,
    getUhpAngle,
    getRiemannView,
    getLpPanY,
    getTimes,
    fitMain,
    request,
    onKnobsRefresh,
    onTierInvalidate,
  } = deps;

  let skipLog = null;
  let idleSleepCtrl = null;
  let lastActiveAt = 0, idleTicks = 0;
  let fidelityLastZoom = 1;
  let lastGlRendererSeen = '';
  let lastIdleFidelitySampleAt = 0;
  let lastFidZoomAt = -1e9;
  let skippedIdleFidelity = false;
  let lastResKey = '';
  let frameResChanged = false;
  let prevGovTier = -1;
  let prevNonFluidDrs = 1.0;
  let prevNonFluidPrint = '';
  let prevNonFluidPath = '';
  let prevProbeRenderPath = '';
  let prevDomainAtlasPpt = 1;
  let prevProbeMoving = false;
  let prevProbeBlur = false;
  let prevProbeDrs = 1.0;
  let mobileFidBatchSeq = 0;

  const isMobileFidelityDevice = () => {
    const fi = getFluidInitStats();
    return !!(fi && (fi.isMobile || fi.isPhone))
      || /Android|iPhone|iPad|iPod/i.test(typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '');
  };

  const isFidelitySteadyIdleNow = () => {
    const playCtrl = getPlayCtrl();
    const fluid = getFluid();
    const disc = getDisc();
    const fstate = getFstate();
    return !(playCtrl && playCtrl.getPlay() && playCtrl.getPlay().kind === 'go')
      && !(fluid && fluidy() && fluid.isPainting && fluid.isPainting())
      && !fstate.didMove
      && !fstate.zoomChanged
      && !fstate.hadSlide
      && !fstate.hadPhase
      && !fstate.restSnap
      && !(disc && (disc.moving() || disc.holding()))
      && !getGlide()
      && !getPendingSlide();
  };

  function syncLateGlDevice(glHint = null) {
    if (lastGlRendererSeen) return;
    const fluid = getFluid();
    const chainGl = getChainGl();
    const paneBridge = getPaneBridge();
    const stage = getStage();
    const fCtx = fluid && typeof fluid.getGlContext === 'function' ? fluid.getGlContext() : null;
    const gl = glHint
      || (fCtx && fCtx.gl)
      || (fluid && fluid.gl && fluid.gl.gl)
      || chainGl
      || (paneBridge ? paneBridge.getGl() : null)
      || (stage && stage.ok && c3El && c3El.getContext ? c3El.getContext('webgl2') : null);
    if (!gl) return;
    const renderer = readGlRenderer(gl);
    if (!renderer) return;
    lastGlRendererSeen = renderer;
    if (governor) {
      if (typeof governor.reclassify === 'function') {
        governor.reclassify(gl);
        governor.reclassify(renderer);
      }
      try { meter.setQualityNow(governor.snapshot()); } catch { /* ignore */ }
      if (onKnobsRefresh) onKnobsRefresh(getKnobs());
    }
    if (skipLog && typeof skipLog.refreshDevice === 'function') skipLog.refreshDevice();
  }

  const meter = createPageMeter({
    rootEl,
    fpsBtn,
    fpsCanvas,
    isDark,
    getModel,
    getPrint,
    getDisc,
    getFluid,
    getChainGl,
    getMotionPacer,
    getGovernor: () => governor,
    getSkipLog: () => skipLog,
    getTimes,
    getC2El: () => c2El,
    getC3El: () => c3El,
    getFrameDrawCount,
    isInTick,
    isShown2,
    isShown3,
    fluidy,
    activeChart,
    fitMain,
    onEndPatternStreak: () => { lastActiveAt = 0; idleTicks = 0; },
    onGlReady: (gl) => syncLateGlDevice(gl),
    getIsMobile: () => isMobileFidelityDevice(),
    isFidelitySteadyIdle: () => isFidelitySteadyIdleNow(),
    isMoving: () => {
      const disc = getDisc();
      const playCtrl = getPlayCtrl();
      return !!(disc.moving() || disc.holding() || getGlide() || playCtrl.getPlay() || getPendingSlide());
    },
    requestSurfaceRedraw: () => {
      if (isShown3()) {
        const stage = getStage();
        if (deps.markDirty3) deps.markDirty3();
        if (stage && typeof stage.request === 'function') stage.request();
        request('probe');
      }
    },
  });

  const {
    latencyMeter,
    syncMon,
    fidelity,
    screenLink,
    markViewSwitch,
    checkViewSwitch,
    maybeScheduleNonFluidProbe,
    maybeScheduleSurfaceProbe,
    triggerImmediateProbe,
    scheduleGlErrorCheck,
    noteGpuMetrics,
    ensureFidelityGlAttached,
    scheduleFidelityReadback,
    schedulePaintLatency,
    sizeLatencyCanvas,
    meterFace,
    paintLatency,
    recordFrame,
    endStreak,
    setTopline,
    syncStats,
    setScreenWatch,
    initScreenWatch,
    paintAfterProbe,
  } = meter;

  const initStats = getFluidInitStats();
  const governor = createGovernor({
    getGl: () => {
      const fluid = getFluid();
      const chainGl = getChainGl();
      const paneBridge = getPaneBridge();
      const stage = getStage();
      const fCtx = fluid && typeof fluid.getGlContext === 'function' ? fluid.getGlContext() : null;
      return (fCtx && fCtx.gl) || (fluid && fluid.gl && fluid.gl.gl) || chainGl || paneBridge.getGl() || (stage && stage.ok && c3El && c3El.getContext ? c3El.getContext('webgl2') : null);
    },
    isPhone: initStats ? !!initStats.isPhone : undefined,
    isTouch: initStats ? !!initStats.isMobile : undefined,
    baseIters: initStats && Number.isFinite(initStats.pressureIters) ? initStats.pressureIters : undefined,
    onTierChange: (snap) => {
      const prevTier = prevGovTier;
      meter.setQualityNow(snap || meter.getQualityNow());
      if (snap && Number.isFinite(snap.tier)) prevGovTier = snap.tier;
      if (prevTier >= 0 && snap && snap.tier !== prevTier) {
        fidelity.noteTransition('tier-change', {
          fromTier: prevTier,
          toTier: snap.tier,
          reason: snap.reason,
          mode: snap.mode,
          abrupt: false,
        });
        if (skipLog && typeof skipLog.recordTierChange === 'function') {
          skipLog.recordTierChange({
            kind: 'tier',
            fromTier: prevTier,
            toTier: snap.tier,
            reason: snap.reason,
            mode: snap.mode,
            gpuClass: snap.gpuClass,
            recentGpuSkipPct: snap.recentGpuSkipPct,
          });
        }
      }
      meter.markMetaDirty();
      paintLatency(true);
      if (onKnobsRefresh) onKnobsRefresh(getKnobs());
      if (getModel() && onTierInvalidate) onTierInvalidate();
    },
  });
  if (onKnobsRefresh) onKnobsRefresh(getKnobs());
  meter.setQualityNow(governor.snapshot());
  prevGovTier = meter.getQualityNow() && Number.isFinite(meter.getQualityNow().tier) ? meter.getQualityNow().tier : 0;

  /**
   * The level is held where an address or a check says, or given back to the page. The governor tells of a change of
   * level only, and who holds it may change while the level stays: the line's note is written anew either way.
   */
  function holdTier(next) {
    const snap = governor.setTier(next);
    try { meter.setQualityNow(governor.snapshot()); } catch { /* as it was */ }
    meter.markMetaDirty();
    paintLatency(true);
    return snap;
  }

  function activeGpuMetrics() {
    const fluid = getFluid();
    const disc = getDisc();
    if (fluidy() && fluid && typeof fluid.hasDomain === 'function' && fluid.hasDomain() && typeof fluid.isActive === 'function' && fluid.isActive()) {
      return typeof fluid.getGpuMetrics === 'function' ? fluid.getGpuMetrics() : null;
    }
    return disc && typeof disc.getGpuMetrics === 'function' ? disc.getGpuMetrics() : null;
  }

  function sampleNonFluidFidelity() {
    const disc = getDisc();
    const m = getModel();
    const print = getPrint();
    const fstate = getFstate();
    const lodGov = getLodGov();
    const lastFrameBlurred = getLastFrameBlurred();
    const li = disc.lodInfo ? disc.lodInfo() : { drsScale: 1, patScale: 1 };
    const sc = Math.max(0.25, Math.min(li.drsScale || 1, li.patScale || 1));
    const pKind = print ? print.kind : '';
    const pathNow = typeof disc.renderPath === 'function' ? disc.renderPath() : '';
    const bInfo = disc.blurInfo ? disc.blurInfo() : null;
    const faceSize = bInfo && Number.isFinite(bInfo.sphereFaceSize) ? bInfo.sphereFaceSize : 0;
    const canvasW = c2El ? (c2El.width || 0) : 0;
    const canvasH = c2El ? (c2El.height || 0) : 0;
    const dpr = Math.min(2, typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1);
    const rpx = typeof disc.Rpx === 'function' ? disc.Rpx() : 0;
    let ppt = 1 / sc;
    if (m && m.kind === 'S' && pathNow === 'sphere-gl' && faceSize > 0 && rpx > 0) {
      ppt = Math.max(ppt, (2 * rpx * dpr) / faceSize);
    }
    const gradeBefore = fidelity.get().grade;
    fidelity.sampleMetrics({
      ppt,
      drsScale: sc,
      source: pKind,
      canvasW,
      canvasH,
      dyeRes: faceSize || 0,
    });
    if (fidelity.get().grade !== gradeBefore) {
      meter.markMetaDirty();
      schedulePaintLatency(true);
    }
    if (pKind !== prevNonFluidPrint) {
      prevNonFluidPrint = pKind;
      prevNonFluidDrs = sc;
      prevNonFluidPath = pathNow;
    } else {
      if (pathNow && prevNonFluidPath && pathNow !== prevNonFluidPath) {
        fidelity.noteTransition('render-path-switch', {
          fromPath: prevNonFluidPath,
          toPath: pathNow,
        });
      }
      prevNonFluidPath = pathNow;
      if (Math.abs(sc - prevNonFluidDrs) >= 0.15) {
        const fromDrs = +prevNonFluidDrs.toFixed(2);
        const toDrs = +sc.toFixed(2);
        const drsDuringMotion = !!(fstate.didMove || fstate.keepMoving || fstate.animating || fstate.restSnap || lastFrameBlurred);
        fidelity.noteTransition('drs-snap', {
          fromScale: fromDrs,
          toScale: toDrs,
          abrupt: false,
          duringMotion: drsDuringMotion,
        });
        if (skipLog && typeof skipLog.recordTierChange === 'function') {
          skipLog.recordTierChange({
            kind: 'drs-snap',
            fromDrs,
            toDrs,
            reason: (fstate.restSnap || lodGov.justRestored) ? 'rest-snap' : 'lod-drs',
          });
        }
      }
    }
    prevNonFluidDrs = sc;
  }

  function afterFrameFidelity(ctx, { blurNow, activeDraw, camAcc, cameraSnap }) {
    const t = ctx.t, p = ctx.pace;
    const m = getModel();
    const print = getPrint();
    const disc = getDisc();
    const fluid = getFluid();
    const stage = getStage();
    const paneBridge = getPaneBridge();
    const pane = getPane();
    const playCtrl = getPlayCtrl();
    const fstate = getFstate();
    const lodGov = getLodGov();
    const glide = getGlide();
    const pendingSlide = getPendingSlide();
    const patZoom = getPatZoom();
    const shown2Now = isShown2();
    const shown3Now = isShown3();
    const fluidInitStats = getFluidInitStats();

    if (activeDraw) {
      recordFrame('pattern', t, p);
      lastActiveAt = t;
      idleTicks = 0;
    } else if (lastActiveAt > 0 && idleTicks < 2 && t - lastActiveAt < 45) {
      idleTicks++;
      syncMon.idle(t);
    } else if (lastActiveAt > 0) {
      endStreak('pattern');
    }

    governor.sample(t, syncMon, { isFluid: fluidy() });

    const isFluidNow = !!(fluidy() && fluid.hasDomain() && fluid.isActive() && shown2Now);
    const box = (isFluidNow || activeDraw) ? disc.rect() : null;
    const fidSnap = camAcc.fid;
    const slidingNow = !!(fstate.hadSlide || fstate.hadPhase || fidSnap.slideDelta > 0 || performance.now() < getSlideUntil() || getSlideSettleFrames() > 0);
    let camMotion = null;
    if (isFluidNow || activeDraw) {
      const curW = box && box.width > 0 ? box.width : 800;
      const curH = box && box.height > 0 ? box.height : 600;
      camMotion = computeCameraFidelityMotion({
        kind: m ? m.kind : 'H',
        chart: activeChart(),
        W: curW,
        H: curH,
        Rpx: typeof disc.Rpx === 'function' ? disc.Rpx() : 0,
        scaleE: disc.scaleE,
        zoom: patZoom || 1,
        prevZoom: fidelityLastZoom || 1,
        dtSec: ctx.dtSec || 1 / 60,
        uhpAngle: getUhpAngle(),
        frameAccH: fidSnap.H,
        frameAccE: fidSnap.E,
        sphereView: m && m.kind === 'S' && m.st ? m.st.view : null,
        prevSphereView: fidSnap.prevSphereView,
        peircePan: m && m.kind === 'S' && m.st ? m.st.peircePan : null,
        prevPeircePan: fidSnap.prevPeircePan,
        riemannView: getRiemannView(),
        prevRiemannView: fidSnap.prevRiemannView,
        lpPanY: getLpPanY(),
        prevLpPanY: fidSnap.prevLpPanY,
        euclidSubtype: m ? (euclidSubtype(m) || 'wallpaper') : 'wallpaper',
        cellScale: disc.cellScale,
        hadSlide: slidingNow,
        slideDelta: fidSnap.slideDelta,
      });
      const ghostStepPx = Math.max(camMotion.flowPx, camMotion.zoomPx);
      if ((fstate.didMove || fstate.zoomChanged) && (ghostStepPx > 0.1 || fstate.zoomChanged)) {
        const stSync = syncStats();
        const bInfo = (paneBridge.on && pane && pane.state().glInfo)
          ? pane.state().glInfo
          : (disc.blurInfo ? disc.blurInfo() : null);
        const flStats = fstate.fluidShutNow && fluid.stats ? fluid.stats() : null;
        const fluidTaps = flStats
          ? ((flStats.flowTaps && (flStats.flowTaps.effective || flStats.flowTaps.n2)) || (flStats.shut && flStats.shut.taps) || 8)
          : 0;
        const fluidPasses = flStats && flStats.flowTaps && flStats.flowTaps.passes
          ? flStats.flowTaps.passes
          : (flStats && flStats.flowTaps ? 2 : 1);
        const fluidJitter = flStats && flStats.flowTaps ? !!flStats.flowTaps.jitter : fstate.fluidShutNow;
        const ghostRes = fidelity.sampleGhosting({
          stepPx: ghostStepPx,
          zoomPx: camMotion.zoomPx,
          t: ctx.t,
          dtMs: (ctx.dtSec || 1 / 60) * 1000,
          drawHz: stSync.drawHz || 60,
          screenHz: stSync.clockHz || 60,
          dpr: typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1,
          isPhone: !!(fluidInitStats && fluidInitStats.isPhone),
          blurActive: blurNow || fstate.fluidShutNow,
          unblurredMarks: !fstate.fluidShutNow && !!(bInfo && bInfo.unblurredMarks),
          blurTaps: fstate.fluidShutNow ? fluidTaps : (bInfo ? (bInfo.effectiveTaps || bInfo.blurTaps || 0) : 0),
          blurPasses: fstate.fluidShutNow ? fluidPasses : (bInfo ? (bInfo.blurPasses || 0) : 0),
          blurJitter: fstate.fluidShutNow ? fluidJitter : !!(bInfo && bInfo.blurJitter),
        });
        if (ghostRes && ghostRes.counted) {
          meter.markMetaDirty();
          schedulePaintLatency(ghostRes.ghostFrames === 1);
          if (skipLog && typeof skipLog.recordGhosting === 'function') skipLog.recordGhosting();
        }
      }
    }

    checkViewSwitch();

    const chartNow = activeChart();
    const isHyperbolicDisc = Boolean(m && m.kind === 'H' && chartNow === 'disc');
    const isUhPlane = Boolean(m && m.kind === 'H' && chartNow === 'uhp');
    let discMask = camMotion ? camMotion.discMask : null;
    if (!discMask && shown2Now) {
      const probeBox = box || disc.rect();
      const curW = probeBox && probeBox.width > 0 ? probeBox.width : 800;
      const curH = probeBox && probeBox.height > 0 ? probeBox.height : 600;
      const effRpx = typeof disc.Rpx === 'function' ? disc.Rpx() : 0;
      const isCircular = !!m && (
        (m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein'))
        || (m.kind === 'S' && chartNow === 'globe')
        || (m.kind === 'E' && (chartNow === 'riemann' || chartNow === 'proj'))
      );
      discMask = (isCircular && effRpx > 0)
        ? [effRpx / curW, effRpx / curH, (m.kind === 'S' || chartNow === 'riemann') ? 0.5 : 1.0]
        : null;
    }

    const zoomActiveGlobal = !!(fstate.zoomChanged || (camMotion && Math.abs((camMotion.zoomRatio || 1) - 1) > 1e-3));
    if (zoomActiveGlobal) lastFidZoomAt = ctx.t;
    const fidZoomingNow = !!(zoomActiveGlobal || (ctx.t - lastFidZoomAt) < 160);
    if (typeof fidelity.sampleDragCadence === 'function') {
      const popsBefore = fidelity.get().pops;
      const zoomActive = zoomActiveGlobal;
      const wheelActive = !zoomActive && (ctx.t - getLastWheelAt()) < 220;
      fidelity.sampleDragCadence({
        holding: !!disc.holding(),
        moving: !!fstate.didMove,
        wheeling: wheelActive,
        playing: !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go'),
        coasting: !!(disc.moving() && !disc.holding()),
        sliding: slidingNow,
        zooming: zoomActive,
        stepPx: camMotion && Number.isFinite(camMotion.flowPx) ? camMotion.flowPx : 0,
        dtMs: (ctx.dtSec || 1 / 60) * 1000,
        t: ctx.t,
      });
      if (fidelity.get().pops > popsBefore) {
        meter.markMetaDirty();
        schedulePaintLatency(true);
        if (skipLog) skipLog.onPopsChanged();
      }
    }

    const gpuMFrame = activeGpuMetrics();
    const resKeyNow = `${c2El ? c2El.width : 0}x${c2El ? c2El.height : 0}|${lodGov.drsTier}|${gpuMFrame ? `${gpuMFrame.renderW}x${gpuMFrame.renderH}|${gpuMFrame.simRes}|${gpuMFrame.dyeRes}|${gpuMFrame.childRes}` : ''}`;
    frameResChanged = (lastResKey !== '' && resKeyNow !== lastResKey) || !!(gpuMFrame && gpuMFrame.fboAllocThisFrame > 0);
    lastResKey = resKeyNow;

    if (isFluidNow) {
      ensureFidelityGlAttached(fluid);
      if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
      const fm = fluid.getFidelityMetrics();
      if (fm) fidelity.sampleMetrics(fm);
      let hadQualityTransition = false;
      for (const tr of fluid.consumeTransitions()) {
        if (!slidingNow || tr.abrupt || tr.kind !== 'init') fidelity.noteTransition(tr.kind, tr);
        if (QUALITY_TRANSITION_KINDS.has(tr.kind) && !(tr.kind === 'child-init' && tr.initial)) {
          hadQualityTransition = true;
          frameResChanged = true;
          if (skipLog && typeof skipLog.recordTierChange === 'function') skipLog.recordTierChange(tr);
        }
      }
      const sceneTex = fluid.getSceneTex();
      if (sceneTex && fm && fm.wPx > 0 && fm.hPx > 0 && camMotion) {
        const curW = box && box.width > 0 ? box.width : fm.wPx;
        const curH = box && box.height > 0 ? box.height : fm.hPx;
        const zoomRatio = camMotion.zoomRatio;
        const velFallbackPx = lodGov ? lodGov.velEma * 400 * (ctx.dtSec || 1 / 60) : 0;
        const speedPx = Math.max(camMotion.speedPx, fstate.fluidRunning ? Math.max(4, velFallbackPx) : 0);
        const isMovingNow = !!(fstate.didMove || slidingNow || fstate.fluidRunning || Math.abs(zoomRatio - 1) > 1e-3 || camMotion.flowPx > 0.25);
        const playingFid = !!(playCtrl.getPlay() && playCtrl.getPlay().kind === 'go');
        const paintingFid = !!(fluidy() && fluid.isPainting && fluid.isPainting());
        const activeFidCapture = !!(
          playingFid
          || paintingFid
          || fstate.didMove
          || fstate.zoomChanged
          || Math.abs(zoomRatio - 1) > 1e-3
          || slidingNow
          || hadQualityTransition
          || fstate.restSnap
          || disc.moving()
          || disc.holding()
          || glide
        );
        const mobileFid = isMobileFidelityDevice();
        if (!mobileFid || activeFidCapture || (t - lastIdleFidelitySampleAt >= 1200)) {
          lastIdleFidelitySampleAt = t;
          const skipCompare = skippedIdleFidelity && !hadQualityTransition;
          skippedIdleFidelity = false;
          fidelity.sampleFrame(sceneTex, fm.wPx, fm.hPx, {
            shiftUv: camMotion.shiftUv,
            rotRad: camMotion.rotRad,
            aspect: curW / Math.max(1, curH),
            discMask: camMotion.discMask,
            isHyperbolicDisc,
            isUhPlane,
            speedPx,
            flowPx: camMotion.flowPx,
            zoomRatio,
            warpZoom: camMotion.warpZoom,
            moving: isMovingNow,
            zooming: fidZoomingNow,
            sliding: slidingNow,
            shuttering: !!(fstate.fluidShutNow || blurNow),
            dtMs: (ctx.dtSec || 1 / 60) * 1000,
            deferReadback: true,
            deferKick: !!(mobileFid && !activeFidCapture && !hadQualityTransition),
            flushPbo: !(mobileFid && activeFidCapture),
            skipStats: Boolean(mobileFid && activeFidCapture && !hadQualityTransition && ((++mobileFidBatchSeq % 3) !== 0)),
            maxBatchFrames: mobileFid ? (activeFidCapture ? 24 : 16) : 8,
            skipCompare,
          });
          if (fidelity.hasPendingReadback()) scheduleFidelityReadback(hadQualityTransition);
        } else {
          skippedIdleFidelity = true;
        }
      }
      if (getSlideSettleFrames() > 0 && !pendingSlide) decSlideSettleFrames();
      schedulePaintLatency(false);
    } else if (activeDraw || (fstate.drewNonFluid2 && shown2Now)) {
      if (gpuMFrame) noteGpuMetrics(gpuMFrame, t);
      sampleNonFluidFidelity();
      schedulePaintLatency(false);
    }
    lodGov.justRestored = false;
    const drewNonFluid2ThisFrame = !!fstate.drewNonFluid2;
    fstate.drewNonFluid2 = false;

    const drewSurface3ThisFrame = !!fstate.drewSurface3;
    fstate.drewSurface3 = false;
    if (!isFluidNow && shown2Now) {
      const drewProbeFrame = Boolean(activeDraw || drewNonFluid2ThisFrame);
      if (drewProbeFrame) {
        const cStats = disc.commaStats ? disc.commaStats() : null;
        if (cStats && Number.isFinite(cStats.maxSpanFrac) && cStats.maxSpanFrac > 0.85) {
          fidelity.recordAnomaly('comma-screen-fill', {
            maxSpanFrac: +cStats.maxSpanFrac.toFixed(3),
            severity: 'high',
            source: print ? print.kind : '',
          });
        }
        const renderPathNow = typeof disc.renderPath === 'function' ? disc.renderPath() : '2d';
        const bInfoNow = disc.blurInfo ? disc.blurInfo() : null;
        if (renderPathNow === 'domain-gl') {
          if (bInfoNow && Number.isFinite(bInfoNow.atlasPpt) && bInfoNow.atlasPpt > 0) {
            prevDomainAtlasPpt = bInfoNow.atlasPpt;
          }
        } else if (prevProbeRenderPath === 'domain-gl' && (renderPathNow === 'chain-gl' || renderPathNow === '2d')) {
          if (prevDomainAtlasPpt > 0 && prevDomainAtlasPpt < 0.72) {
            fidelity.recordAnomaly('zoom-quality-pop', {
              fromPath: 'domain-gl',
              toPath: renderPathNow,
              atlasPpt: +prevDomainAtlasPpt.toFixed(3),
              severity: prevDomainAtlasPpt < 0.5 ? 'high' : 'medium',
              source: print ? print.kind : '',
            });
          }
          prevDomainAtlasPpt = 1;
        }
        const renderPathChanged = prevProbeRenderPath !== '' && renderPathNow !== prevProbeRenderPath;
        prevProbeRenderPath = renderPathNow;
        const movingNow = !!(fstate.didMove || fstate.zoomChanged || fstate.hadSlide || fstate.hadPhase);
        const motionOnset = movingNow && !prevProbeMoving;
        prevProbeMoving = movingNow;
        const blurChanged = blurNow !== prevProbeBlur;
        prevProbeBlur = blurNow;
        const liProbe = disc.lodInfo ? disc.lodInfo() : { drsScale: 1, patScale: 1 };
        const drsNow = Math.max(0.25, Math.min(liProbe.drsScale || 1, liProbe.patScale || 1));
        const drsChanged = Math.abs(drsNow - prevProbeDrs) >= 0.05;
        prevProbeDrs = drsNow;
        const isCircularOrRosette = Boolean(
          m && (
            (m.kind === 'H' && (chartNow === 'disc' || chartNow === 'klein'))
            || (m.kind === 'S' && chartNow === 'globe')
            || (m.kind === 'E' && (chartNow === 'riemann' || chartNow === 'proj' || isRosette(m)))
          )
        );
        maybeScheduleNonFluidProbe({
          source: print ? print.kind : '',
          renderPath: renderPathNow,
          renderPathChanged,
          motionOnset,
          moving: movingNow,
          restSnap: !!fstate.restSnap,
          blurChanged,
          drsChanged,
          blurActive: blurNow,
          drsScale: drsNow,
          discMask,
          isHyperbolicDisc,
          isUhPlane,
          isCircularOrRosette,
          stepPx: camMotion ? Math.max(camMotion.flowPx || 0, camMotion.zoomPx || 0) : 0,
          zooming: fidZoomingNow,
          sliding: slidingNow,
          t,
        });
      }
      if (typeof disc.clearGlFrameDrawn === 'function') disc.clearGlFrameDrawn();
    } else if (shown3Now && !shown2Now) {
      if (drewSurface3ThisFrame) {
        const st3Now = stage && typeof stage.loopState === 'function' ? stage.loopState(t) : null;
        maybeScheduleSurfaceProbe({
          moving: !!(st3Now && st3Now.animating),
          drawn: true,
          t,
        });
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
    const {
      app,
      search,
      hash,
      perf,
      loop,
      cardsEl,
      getCatalogOpenSnap,
      getUiFlags,
      getAddrLast,
      getPhasesLen,
      onSleep,
      onWake,
    } = tDeps;

    skipLog = createSkipLogger({
      app,
      defaultEndpoint: DEFAULT_TELEMETRY_ENDPOINT,
      search,
      hash,
      getSync: () => syncStats(),
      getSyncWindowMax: (sinceSerial) => syncMon.windowMax(sinceSerial),
      getLatency: () => latencyMeter.stats(),
      getPerfStages: () => perf.summary(180).stages,
      getFidelity: () => fidelity.get(),
      getGhostWindowMax: (sinceSerial) => fidelity.ghostWindowMax(sinceSerial),
      getGovernor: () => (governor ? governor.snapshot() : null),
      getMarkFace: () => meterFace().text,
      getPacer: () => {
        const mp = getMotionPacer();
        return mp ? mp.snapshot() : null;
      },
      getFluidStats: () => {
        const fl = getFluid();
        return fl && fl.stats ? fl.stats() : null;
      },
      getZoom: () => getPatZoom(),
      getWheelKind: () => {
        const d = getDisc();
        return d && typeof d.wheelKind === 'function' ? d.wheelKind() : '';
      },
      getPlaySummary: () => {
        const pc = getPlayCtrl();
        return pc && typeof pc.playSummary === 'function' ? pc.playSummary() : null;
      },
      getPaintState: () => {
        const fl = getFluid();
        return fl && typeof fl.painted === 'function' ? fl.painted() : null;
      },
      getUiState: () => {
        const d = getDisc();
        const r2 = d && typeof d.rect === 'function' ? d.rect() : null;
        const catSnap = getCatalogOpenSnap();
        const ui = getUiFlags();
        const fl = getFluid();
        return {
          mainTab: ui.mainTab,
          theme: isDark() ? 'dark' : 'light',
          framed: !!ui.framedElsewhere,
          marksOn: ui.marksOn,
          full: !!ui.full,
          visc: ui.visc,
          multiscale: ui.multiscale,
          fluidMode: fluidy() ? (fl.getMode() || '') : '',
          toplineOn: !meter.isToplineOff(),
          quality: meter.qualityName() || '',
          cssPx: r2 && r2.width > 0 ? `${Math.round(r2.width)}x${Math.round(r2.height)}` : '',
          catalogOpen: !!catSnap,
          catalogCat: catSnap ? (catSnap.cat || '') : '',
          printMenuOpen: !!ui.printMenuOpen,
          printTuning: !!ui.printTuning,
          viewsNoteOpen: !!ui.viewsNoteOpen,
          infoOpen: !!ui.infoOpen,
          zipOpen: !!ui.zipOpen,
          unfoldOpen: !!ui.unfoldOpen,
          focused: typeof document !== 'undefined' && typeof document.hasFocus === 'function' ? !!document.hasFocus() : undefined,
          hidden: typeof document !== 'undefined' ? !!document.hidden : undefined,
          idleSleep: !!(idleSleepCtrl && idleSleepCtrl.isSleeping()),
        };
      },
      getBuildId: () => (typeof window !== 'undefined' && window.__FN_BUILD__ ? String(window.__FN_BUILD__) : ''),
      getAddressHash: () => {
        const last = getAddrLast();
        return last ? '#' + last : (typeof location !== 'undefined' ? (location.hash || '') : '');
      },
      getView: () => {
        const m = getModel();
        const print = getPrint();
        const fl = getFluid();
        const pc = getPlayCtrl();
        const ui = getUiFlags();
        return {
          sig: m ? sigText(m) : '',
          kind: m ? m.kind : '',
          print: print.kind,
          chart: m ? activeChart() : '',
          mode: ui.unfoldOpen ? 'unfold' : ui.zipOpen ? 'zip' : ui.full ? 'full' : (fluidy() ? fl.getMode() : ui.mainTab),
          jetsLook: print.kind === 'jets' ? (fl.getJetsLook() || '') : '',
          zoom: getPatZoom(),
          tier: governor ? governor.tier : 0,
          toy: !!ui.toy,
          decomposing: !!ui.decomposing,
          playing: !!(pc.getPlay() && pc.getPlay().kind === 'go'),
          url: typeof location !== 'undefined' ? (location.hash || '') : '',
        };
      },
      getDeviceClass: () => {
        const snap = governor ? governor.snapshot() : null;
        return (snap && snap.gpuClass) || '';
      },
      getGpuMetrics: () => activeGpuMetrics(),
      getSurfaceStats: () => {
        const st = getStage();
        return isShown3() && st && typeof st.meshStats === 'function' ? st.meshStats() : null;
      },
      onTabReturn: (info) => {
        if (!info) return;
        const print = getPrint();
        const kind = info.kind || (info.reload ? 'tab-return-reload' : 'tab-return');
        fidelity.recordAnomaly(kind, {
          tabReturnMs: Number.isFinite(info.hiddenMs) ? Math.round(info.hiddenMs) : 0,
          severity: info.reload ? 'high' : 'low',
          source: print ? print.kind : '',
        });
        if (isShown3()) {
          const st = getStage();
          if (deps.markDirty3) deps.markDirty3();
          if (st && typeof st.request === 'function') st.request();
          request('tab-return');
        }
        triggerImmediateProbe();
      },
      getFramePhase: () => {
        const rec = perf && typeof perf.ring === 'function' ? perf.ring(1)[0] : null;
        let stageName = '';
        let topMs = 0;
        if (rec && rec.stages) {
          for (const [k, v] of Object.entries(rec.stages)) {
            if (v > topMs) { topMs = v; stageName = k; }
          }
        }
        const times = getTimes();
        const jsMs = rec && Number.isFinite(rec.scriptTotalMs)
          ? +rec.scriptTotalMs.toFixed(2)
          : +((times.scene + times.paint + times.weave + times.collars) || 0).toFixed(2);
        const gpuM = activeGpuMetrics();
        const fl = getFluid();
        const pc = getPlayCtrl();
        const d = getDisc();
        const st = getStage();
        const fstate = getFstate();
        const phase = (fluidy() && fl.isPainting && fl.isPainting()) ? 'paint'
          : (pc.getPlay() && pc.getPlay().kind === 'go') ? 'play'
          : (getGlide() || pc.getPlay()) ? 'glide'
          : fstate.zoomChanged ? 'zoom'
          : d.holding() ? 'drag'
          : d.moving() ? 'swipe'
          : (getPendingSlide() || fstate.hadSlide) ? 'slide'
          : (getPhasesLen() > 0 || (isShown3() && st.loopState(performance.now()).wantTick)) ? 'surface'
          : (fluidy() && fl.isRunning && fl.isRunning()) ? 'fluid'
          : 'rest';
        return {
          phase,
          jsMs,
          stage: stageName,
          resChanged: !!(frameResChanged || (gpuM && gpuM.fboAllocThisFrame > 0)),
        };
      },
      getGpuRenderer: () => {
        const snap = governor ? governor.snapshot() : null;
        return (snap && snap.renderer) || '';
      },
    });
    skipLog.attachGestureCapture({
      patternEl: c2El,
      surfaceEl: c3El,
      cardsEl,
      isPainting: () => getFluid().isPainting(),
    });
    skipLog.onViewChange('init');
    syncLateGlDevice();

    const explicitIdleMs = parseIdleSleepMs(search, hash, null);
    const screenSyncOn = parseSyncConfig(search, hash).screen === true;
    const idleTimeoutMs = explicitIdleMs !== null ? explicitIdleMs : (screenSyncOn ? 0 : undefined);
    idleSleepCtrl = createUnfocusedIdleController({
      ...(idleTimeoutMs !== undefined ? { timeoutMs: idleTimeoutMs } : {}),
      onSleep: ({ afterMs }) => {
        endStreak();
        screenLink.pause();
        if (skipLog) {
          skipLog.recordEvent('idle-sleep', { ms: Math.round(afterMs) });
          skipLog.flush('idle-sleep');
        }
        loop.setPaused(true);
        if (onSleep) onSleep();
      },
      onWake: ({ reason }) => {
        loop.setPaused(false);
        screenLink.resume();
        governor.resetWindow();
        if (onWake) onWake();
        if (skipLog) skipLog.recordEvent('idle-wake', { reason });
      },
    });
    return { skipLog, idleSleepCtrl };
  }

  return {
    meter,
    governor,
    holdTier,
    syncLateGlDevice,
    activeGpuMetrics,
    sampleNonFluidFidelity,
    afterFrameFidelity,
    initTelemetry,
    getSkipLog: () => skipLog,
    getIdleSleepCtrl: () => idleSleepCtrl,
    getLastActiveAt: () => lastActiveAt,
    getIdleTicks: () => idleTicks,
    clearPatternStreak: () => { lastActiveAt = 0; idleTicks = 0; },
    notePatternIdleTick: (t) => { idleTicks++; syncMon.idle(t); },
    resetFidelityZoom: (z = 1) => { fidelityLastZoom = z; },
    getFrameResChanged: () => frameResChanged,
    getLastGlRendererSeen: () => lastGlRendererSeen,
    isMobileFidelityDevice,
    latencyMeter,
    syncMon,
    fidelity,
    screenLink,
    markViewSwitch,
    sizeLatencyCanvas,
    meterFace,
    paintLatency,
    recordFrame,
    endStreak,
    setTopline,
    syncStats,
    setScreenWatch,
    initScreenWatch,
    paintAfterProbe,
  };
}
