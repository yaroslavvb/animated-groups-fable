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

import {
  QUAD_VS,
  DOWNSAMPLE_FS,
  REDUCE_FS,
  STATS_FS,
  FIDELITY_SHADERS,
  clampVal,
  computePerceptualGhosting,
  analyzePixelGrid,
  computeCameraFidelityMotion,
} from './fidelity-math.js';

export {
  FIDELITY_SHADERS,
  computePerceptualGhosting,
  analyzePixelGrid,
  computeCameraFidelityMotion,
} from './fidelity-math.js';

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
const CADENCE_WIN = 16;
const CADENCE_MIN_WIN = 8;
const CADENCE_STREAK_REQ = 10;
const CADENCE_PAUSE_MS = 180;
const CADENCE_ZERO_PX = 0.25;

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
  let empiricalBlurGrade = null;
  let ppt = null;
  let pptEma = null;
  let worstPpt = null;
  let curWorstPpt = null;
  let simPpt = null;
  let canvasUpscale = 1;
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
  let hadValidFrame = false;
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
  let bgLuma = 0;
  let satMean = 0;
  let rgMean = 0;
  let ybMean = 0;
  let fgCov = 0;
  let inkMass = 0;
  let lumaContrast = 0;
  let coreLuma = 0;
  let coreSat = 0;
  let coreCov = 0;
  let coreContrast = 0;
  let rimLuma = 0;
  let rimEdge = 0;
  let rimFine = 0;
  let rimSat = 0;
  let rimCov = 0;
  let rimContrast = 0;
  let outerRimLuma = 0;
  let outerRimSat = 0;
  let outerRimCov = 0;
  let outerRimContrast = 0;
  let borderFgFrac = 0;
  let hvAniso = 0;
  let diagAniso = 0;
  let topSharpness = 0;
  let botSharpness = 0;
  let topBlurRatio = 1;
  let topBlackFrac = 0;
  let botBlackFrac = 0;
  let blankStreak = 0;
  let partialBlankStreak = 0;
  let uhpTopBlurStreak = 0;
  let blankFrames = 0;
  let whiteSwathStreak = 0;
  let centerBlurStreak = 0;
  let seamStreak = 0;
  let anomalyCount = 0;
  let lastZoomAt = -Infinity;
  const fineHist = [0, 0, 0];
  let fineHistCount = 0;
  let prevApp = null;
  let prevApp2 = null;
  let lastAppPop = null;

  // Psychophysical scroll ghosting state (Watson 2013 Window of Visibility)
  let ghostScore = 0;
  let ghostMax = 0;
  let ghostGrade = 'none';
  let ghostStepPx = 0;
  let ghostCopies = 1;
  let mprtBlurPx = 0;
  let scrollVelPx = 0;
  let ghostFrames = 0;
  let totalGhostFrames = 0;
  let movingFrames = 0;
  let shutterCoveredFrames = 0;
  let severeGhostReported = false; // kept false; anomalies use ANOMALY_COOLDOWN_MS
  let prevGhostStep = 0;
  let lastGhostSampleAt = -Infinity;
  let lastGhostAt = -Infinity;
  let ghostRingPos = 0;
  let ghostSerial = 0;
  const GHOST_RING = 1024;
  const gSerialBuf = new Int32Array(GHOST_RING);
  const gScoreBuf = new Float32Array(GHOST_RING);
  const gStepBuf = new Float32Array(GHOST_RING);
  const gCopiesBuf = new Float32Array(GHOST_RING);
  const gMprtBuf = new Float32Array(GHOST_RING);
  const gVelBuf = new Float32Array(GHOST_RING);
  const gShutBuf = new Uint8Array(GHOST_RING);
  const gCumFramesBuf = new Int32Array(GHOST_RING);
  gSerialBuf.fill(-1);
  const ghostCheckpoints = new Map();

  // Held-finger drag cadence stutter detector state (60/120 Hz beat aliasing)
  const cadSteps = new Float32Array(CADENCE_WIN);
  let cadHead = 0;
  let cadCount = 0;
  let cadStreak = 0;
  let cadStillMs = 0;
  let cadLastT = -Infinity;
  let cadJerks = 0;
  let cadWorstCv = 0;
  let cadWorstZeroFrac = 0;

  // Non-held kinematic cadence stutter/impulse detector state (wheel / play / coast / slide)
  const KIN_WIN = 16;
  const kinSteps = new Float32Array(KIN_WIN);
  let kinHead = 0;
  let kinCount = 0;
  let kinStreak = 0;
  let kinStillMs = 0;
  let kinLastT = -Infinity;
  let kinMode = '';
  let kinEma = 0;
  let kinWarmFrames = 0;
  let kinZeroRun = 0;
  let prevKinStep = 0;
  let kinPendingImpulse = null;

  let suppressUntil = -Infinity;
  let suppressEpoch = 0;
  let keepBlankWatchActive = false;
  let pendingHint = '';
  let pendingHintFrames = 0;
  const drsSnapTimes = [];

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

  const GRADE_RANK = { sharp: 0, soft: 1, blurry: 2 };
  function effectiveGrade() {
    if (!empiricalBlurGrade) return grade;
    return (GRADE_RANK[empiricalBlurGrade] || 0) > (GRADE_RANK[grade] || 0)
      ? empiricalBlurGrade
      : grade;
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
      } else if ((hadValidFrame ? blankStreak >= 2 : blankStreak >= 6) && (nowT >= suppressUntil || keepBlankWatchActive)) {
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
      if (st.lumaStd >= 0.03) {
        prevValidLumaStd = st.lumaStd;
        hadValidFrame = true;
      }
    }

    const hasDiscMaskNow = Boolean(
      meta?.isHyperbolicDisc
      || (Array.isArray(meta?.discMask) && meta.discMask[0] > 0 && meta.discMask[1] > 0)
    );
    if (
      !hasDiscMaskNow
      && st.lumaStd >= 0.04
      && ((Number.isFinite(st.botBlackFrac) && st.botBlackFrac >= 0.90)
        || (Number.isFinite(st.topBlackFrac) && st.topBlackFrac >= 0.90))
    ) {
      partialBlankStreak += 1;
      if (partialBlankStreak >= 3 && nowT >= suppressUntil) {
        recordAnomaly('partial-blank', {
          t: nowT,
          topBlackFrac: Number.isFinite(st.topBlackFrac) ? +st.topBlackFrac.toFixed(3) : 0,
          botBlackFrac: Number.isFinite(st.botBlackFrac) ? +st.botBlackFrac.toFixed(3) : 0,
          lumaStd: +st.lumaStd.toFixed(4),
          source: opts.source || source,
        });
      }
    } else {
      partialBlankStreak = 0;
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

    const srcNameNow = String(opts.source || source || '');
    const isSphereSrcNow = srcNameNow === 'fluid-s';
    const physPpt = meta && Number.isFinite(meta.worstPpt) ? meta.worstPpt
      : (meta && Number.isFinite(meta.ppt) ? meta.ppt : (curWorstPpt !== null ? curWorstPpt : ppt));
    const simThreshold = isSphereSrcNow ? 3.0 : 3.2;
    const childCoveredSharp = childActive && (physPpt === null || physPpt <= 1.25);
    const simMismatch = simPpt !== null && simPpt > simThreshold && !childCoveredSharp && grade !== 'blurry';
    const physMismatch = physPpt !== null && physPpt > SOFT_MAX + GRADE_HYST && grade !== 'blurry';

    const isLightSparseGround = (st.lumaMean >= 0.78 && st.whiteFrac >= 0.65)
      || (st.lumaMean >= 0.74 && st.whiteFrac >= 0.45 && st.flatFrac >= 0.75)
      || (
        st.lumaMean >= 0.74
        && st.flatFrac >= 0.78
        && st.blackFrac < 0.15
        && !((simMismatch || physMismatch) && st.whiteFrac < 0.35 && st.meanEdge >= 0.035)
      );

    const isUhPlane = Boolean(opts?.isUhPlane || meta?.isUhPlane);
    const shutterActive = Boolean(meta?.shuttering);
    if (
      !shutterActive
      && isUhPlane
      && Number.isFinite(st.botSharpness)
      && Number.isFinite(st.topBlurRatio)
      && st.botSharpness >= 0.05
      && st.topBlurRatio < 0.42
      && st.lumaStd >= 0.04
    ) {
      uhpTopBlurStreak += 1;
      if (uhpTopBlurStreak >= 3) {
        recordAnomaly('uhp-top-blur', {
          t: nowT,
          topSharpness: +st.topSharpness.toFixed(4),
          botSharpness: +st.botSharpness.toFixed(4),
          topBlurRatio: +st.topBlurRatio.toFixed(3),
          source: opts.source || source,
        });
      }
    } else if (!shutterActive) {
      uhpTopBlurStreak = 0;
    }

    const gradeDisagrees = grade === 'sharp' || simMismatch || physMismatch;
    const centerPixelated = st.edgeSharpness >= 0.05 && st.centerBlurRatio > 0 && st.centerBlurRatio < 0.52;
    const nativeFluidSharp = isFluidSrc && physPpt !== null && physPpt <= 1.05 && !physMismatch && !simMismatch;
    const globalSharpnessThreshold = nativeFluidSharp ? 0.34 : ((simMismatch || physMismatch) ? 0.55 : 0.45);
    const lowLap = Number.isFinite(st.lapSharpness)
      && st.lapSharpness < 0.28
      && !(nativeFluidSharp && st.centerBlurRatio >= 0.75);
    const minMeanEdge = (physMismatch || (isSphereSrcNow && (simMismatch || (simPpt !== null && simPpt > 3.0))))
      ? 0.022
      : 0.05;
    const globalBlurry = st.meanEdge >= minMeanEdge && (st.imgSharpness < globalSharpnessThreshold || lowLap);

    if (
      !shutterActive
      && !meta?.isHyperbolicDisc
      && !isLightSparseGround
      && st.lumaStd >= 0.04
      && gradeDisagrees
      && (centerPixelated || globalBlurry)
    ) {
      centerBlurStreak += 1;
      const fastBlurDetect = (isSphereSrcNow && simMismatch && st.imgSharpness < 0.30)
        || (isSphereSrcNow && simPpt !== null && simPpt > 3.0 && st.imgSharpness < 0.35)
        || (physMismatch && st.imgSharpness < 0.30);
      const requiredBlurStreak = fastBlurDetect ? 2 : 3;
      const childBlurMismatch = childActive && (centerPixelated || physMismatch || simMismatch);
      const fluidEmpiricalBlur = isFluidSrc
        && !meta?.isHyperbolicDisc
        && (
          (!childCoveredSharp && (physPpt === null || physPpt > SHARP_MAX) && ((centerPixelated && st.centerBlurRatio < 0.40) || st.imgSharpness < 0.34))
          || (centerPixelated && st.centerBlurRatio < 0.35 && st.edgeSharpness >= 0.08)
        );
      if (centerBlurStreak >= requiredBlurStreak) {
        if (simMismatch || physMismatch || childBlurMismatch) {
          const severeBlur = (centerPixelated && st.centerBlurRatio < 0.35)
            || (Number.isFinite(st.lapSharpness) && st.lapSharpness < 0.18)
            || st.imgSharpness < 0.32;
          empiricalBlurGrade = severeBlur ? 'blurry' : 'soft';
        } else if (fluidEmpiricalBlur) {
          empiricalBlurGrade = (st.imgSharpness < 0.26 || st.centerBlurRatio < 0.32) ? 'blurry' : 'soft';
        } else if (uhpTopBlurStreak < 3) {
          empiricalBlurGrade = null;
        }
        recordAnomaly('center-pixelated', {
          t: nowT,
          centerBlurRatio: +st.centerBlurRatio.toFixed(3),
          centerSharpness: +st.centerSharpness.toFixed(4),
          edgeSharpness: +st.edgeSharpness.toFixed(4),
          imgSharpness: +st.imgSharpness.toFixed(3),
          reportedGrade: grade,
          ppt: ppt !== null ? +ppt.toFixed(2) : null,
          worstPpt: physPpt !== null ? +physPpt.toFixed(2) : null,
          simPpt: simPpt !== null ? +simPpt.toFixed(2) : null,
          source: opts.source || source,
        });
      } else if (!(simMismatch || physMismatch || childBlurMismatch || fluidEmpiricalBlur) && uhpTopBlurStreak < 3) {
        empiricalBlurGrade = null;
      }
    } else if (!shutterActive) {
      centerBlurStreak = 0;
      if (!centerPixelated && !globalBlurry && st.lumaStd >= 0.04 && uhpTopBlurStreak < 3) {
        empiricalBlurGrade = null;
      }
    }

    if (uhpTopBlurStreak >= 3) {
      if ((GRADE_RANK[empiricalBlurGrade] || 0) < GRADE_RANK.soft) {
        empiricalBlurGrade = 'soft';
      }
    }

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

    const circularOrRosette = Boolean(meta?.isCircularOrRosette || hasDiscMaskNow);
    const discFitsInside = !(Array.isArray(meta?.discMask) && (meta.discMask[0] >= 0.49 || meta.discMask[1] >= 0.49));
    if (
      circularOrRosette
      && discFitsInside
      && nowT >= suppressUntil
      && Number.isFinite(st.borderFgFrac)
      && st.borderFgFrac > 0.08
      && st.flatFrac > 0.65
    ) {
      recordAnomaly('border-stray-ink', {
        t: nowT,
        borderFgFrac: +st.borderFgFrac.toFixed(3),
        flatFrac: +st.flatFrac.toFixed(3),
        source: opts.source || source,
      });
    }
  }

  function evaluateAppearancePop(st, nowT, meta = null, opts = {}) {
    const curRenderPath = String(meta?.renderPath || '');
    const curApp = {
      t: nowT,
      renderPath: curRenderPath,
      lumaMean: st.lumaMean,
      lumaStd: st.lumaStd,
      lumaContrast: st.lumaContrast,
      bgLuma: st.bgLuma,
      meanEdge: st.meanEdge,
      meanFine: st.meanFine,
      fgCov: st.fgCov,
      inkMass: st.inkMass,
      satMean: st.satMean,
      rgMean: st.rgMean,
      ybMean: st.ybMean,
      blockRgb: st.blockRgb,
      blockChroma: st.blockChroma,
      rimLuma: st.rimLuma,
      rimSat: st.rimSat,
      rimCov: st.rimCov,
      rimContrast: st.rimContrast,
      outerRimLuma: st.outerRimLuma,
      outerRimSat: st.outerRimSat,
      outerRimCov: st.outerRimCov,
      outerRimContrast: st.outerRimContrast,
      hvAniso: st.hvAniso,
      diagAniso: st.diagAniso,
      botBlackFrac: st.botBlackFrac,
      topBlackFrac: st.topBlackFrac,
    };

    if (nowT < suppressUntil) {
      prevApp = curApp;
      prevApp2 = null;
      return;
    }
    if (!prevApp) {
      prevApp = curApp;
      prevApp2 = null;
      return;
    }

    const dtMs = nowT - prevApp.t;
    const srcName = String(opts?.source || source || '');
    const isFluid = srcName.startsWith('fluid');
    if (!(dtMs > 0) || (isFluid && dtMs > 250)) {
      prevApp2 = null;
      prevApp = curApp;
      return;
    }

    const prevRenderPath = String(prevApp.renderPath || '');
    const renderPathChanged = Boolean(curRenderPath && prevRenderPath && curRenderPath !== prevRenderPath);
    const hintStr = String(meta?.causeHint || pendingHint || '');
    const hasRealHint = Boolean(hintStr && hintStr !== 'visual-jump');
    const isQualityHint = QUALITY_HINT_RE.test(hintStr);
    const hasFluidHint = hasRealHint
      || Boolean(meta?.restSnap)
      || Boolean(meta?.motionOnset)
      || Boolean(meta?.blurChanged)
      || Boolean(meta?.drsChanged)
      || renderPathChanged;
    const pathOrSnap = renderPathChanged
      || Boolean(meta?.restSnap)
      || Boolean(meta?.motionOnset)
      || Boolean(meta?.blurChanged)
      || Boolean(meta?.drsChanged)
      || isQualityHint;
    const hasDiscMask = Boolean(
      meta?.isHyperbolicDisc
      || (Array.isArray(meta?.discMask) && meta.discMask[0] > 0 && meta.discMask[1] > 0)
    );

    const abruptBlankPop = prevApp.lumaStd >= 0.05
      && st.lumaStd < 0.015
      && (!isFluid || !meta?.zooming)
      && (st.blackFrac >= 0.88 || (st.flatFrac >= 0.96 && (st.lumaMean < 0.04 || st.lumaMean > 0.96)) || (st.lumaMean < 0.02 && prevApp.lumaMean >= 0.08));
    const partialBlankPop = !hasDiscMask
      && Number.isFinite(prevApp.botBlackFrac)
      && Number.isFinite(st.botBlackFrac)
      && prevApp.botBlackFrac < 0.45
      && st.botBlackFrac >= 0.88;

    const dL = st.lumaMean - prevApp.lumaMean;
    const dHF = st.meanEdge - prevApp.meanEdge;
    const dFine = st.meanFine - prevApp.meanFine;
    const hasFg = Number.isFinite(st.fgCov) && Number.isFinite(prevApp.fgCov);
    const dFg = hasFg ? st.fgCov - prevApp.fgCov : 0;
    const hasInk = Number.isFinite(st.inkMass) && Number.isFinite(prevApp.inkMass);
    const dInk = hasInk ? st.inkMass - prevApp.inkMass : 0;
    const hasSat = Number.isFinite(st.satMean) && Number.isFinite(prevApp.satMean);
    const dSat = hasSat ? st.satMean - prevApp.satMean : 0;
    const hasOpp = Number.isFinite(st.rgMean) && Number.isFinite(prevApp.rgMean)
      && Number.isFinite(st.ybMean) && Number.isFinite(prevApp.ybMean);
    const dRg = hasOpp ? st.rgMean - prevApp.rgMean : 0;
    const dYb = hasOpp ? st.ybMean - prevApp.ybMean : 0;
    const dOpp = hasOpp ? Math.hypot(dRg, dYb) : 0;
    let blkColorDelta = 0;
    let blkChromaDelta = 0;
    if (st.blockRgb && prevApp.blockRgb && st.blockChroma && prevApp.blockChroma) {
      for (let b = 0; b < 16; b++) {
        const o3 = b * 3;
        const o2 = b * 2;
        const cRgb = Math.hypot(
          st.blockRgb[o3] - prevApp.blockRgb[o3],
          st.blockRgb[o3 + 1] - prevApp.blockRgb[o3 + 1],
          st.blockRgb[o3 + 2] - prevApp.blockRgb[o3 + 2],
        );
        const cChr = Math.hypot(
          st.blockChroma[o2] - prevApp.blockChroma[o2],
          st.blockChroma[o2 + 1] - prevApp.blockChroma[o2 + 1],
        );
        if (cRgb > blkColorDelta) blkColorDelta = cRgb;
        if (cChr > blkChromaDelta) blkChromaDelta = cChr;
      }
    }
    const hasRim = st.rimLuma !== undefined
      && prevApp.rimLuma !== undefined
      && Number.isFinite(st.rimContrast)
      && Number.isFinite(prevApp.rimContrast);
    const dRimL = hasRim ? st.rimLuma - prevApp.rimLuma : 0;
    const dRimSat = hasRim && Number.isFinite(st.rimSat) && Number.isFinite(prevApp.rimSat)
      ? st.rimSat - prevApp.rimSat
      : 0;
    const dRimC = hasRim ? st.rimContrast - prevApp.rimContrast : 0;
    const dRimFg = hasRim && Number.isFinite(st.rimCov) && Number.isFinite(prevApp.rimCov)
      ? st.rimCov - prevApp.rimCov
      : 0;
    const hasOuterRim = Number.isFinite(st.outerRimContrast) && Number.isFinite(prevApp.outerRimContrast);
    const dOuterRimC = hasOuterRim ? st.outerRimContrast - prevApp.outerRimContrast : 0;
    const dOuterRimL = hasOuterRim && Number.isFinite(st.outerRimLuma) && Number.isFinite(prevApp.outerRimLuma)
      ? st.outerRimLuma - prevApp.outerRimLuma
      : 0;
    const dOuterRimSat = hasOuterRim && Number.isFinite(st.outerRimSat) && Number.isFinite(prevApp.outerRimSat)
      ? st.outerRimSat - prevApp.outerRimSat
      : 0;

    let best = null;
    let bestNear = null;

    const consider = (kind, score, thresh, sign, d1, dPrev) => {
      const ratio = thresh > 0 ? score / thresh : 0;
      if (isFluid && !hasFluidHint && kind !== 'blank-pop' && kind !== 'partial-blank-pop') {
        if (!prevApp2 || !Number.isFinite(dPrev)) return;
        if (Math.abs(d1 - dPrev) < 0.75 * Math.abs(d1)) return;
      }
      const cand = { kind, score, thresh, ratio, sign };
      if (!bestNear || ratio > bestNear.ratio) bestNear = cand;
      if (ratio >= 1.0 && (!best || ratio > best.ratio)) best = cand;
    };

    if (abruptBlankPop) {
      best = { kind: 'blank-pop', score: 1.0, thresh: 0.5, ratio: 2.0, sign: -1 };
      bestNear = best;
    } else if (partialBlankPop) {
      best = { kind: 'partial-blank-pop', score: st.botBlackFrac, thresh: 0.88, ratio: st.botBlackFrac / 0.88, sign: -1 };
      bestNear = best;
    } else if (
      prevApp.lumaStd < 0.015
      && st.lumaStd < 0.015
      && prevApp.lumaMean < 0.05
      && st.lumaMean < 0.05
    ) {
      prevApp2 = prevApp;
      prevApp = curApp;
      return;
    } else {
      const allowScaleAppearancePop = !meta?.zooming || renderPathChanged || Boolean(meta?.drsChanged);
      if (!isFluid && allowScaleAppearancePop && (hasFg || hasInk)) {
        const denseFullBleed = srcName === 'pebbles' || ((prevApp.fgCov ?? 0) >= 0.85 && (st.fgCov ?? 0) >= 0.85);
        if (!denseFullBleed || (Math.abs(dFg) >= 0.12 && Math.abs(dSat) >= 0.04)) {
          let rFg = 0;
          const minRelFg = pathOrSnap ? 0.14 : 0.16;
          if (hasFg) {
            const minAbsFg = pathOrSnap ? 0.055 : 0.065;
            const relFg = Math.abs(dFg) / Math.max(0.15, prevApp.fgCov);
            rFg = Math.min(Math.abs(dFg) / minAbsFg, relFg / minRelFg);
          }
          let rInk = 0;
          const minRelInk = pathOrSnap ? 0.18 : 0.24;
          const dBgL = Number.isFinite(st.bgLuma) && Number.isFinite(prevApp.bgLuma)
            ? Math.abs(st.bgLuma - prevApp.bgLuma)
            : 0;
          if (hasInk && dBgL <= 0.04 && (Math.min(prevApp.fgCov ?? 1, st.fgCov ?? 1) < 0.25 || Math.abs(dL) >= 0.008)) {
            const minAbsInk = pathOrSnap ? 0.008 : 0.014;
            const relInk = Math.abs(dInk) / Math.max(0.015, prevApp.inkMass);
            rInk = Math.min(Math.abs(dInk) / minAbsInk, relInk / minRelInk);
          }
          if (rInk > rFg) {
            const dPrevInk = prevApp2 && Number.isFinite(prevApp2.inkMass) ? prevApp.inkMass - prevApp2.inkMass : NaN;
            consider('thickness-pop', rInk * minRelInk, minRelInk, dInk >= 0 ? 1 : -1, dInk, dPrevInk);
          } else if (hasFg) {
            const dPrevFg = prevApp2 && Number.isFinite(prevApp2.fgCov) ? prevApp.fgCov - prevApp2.fgCov : NaN;
            consider('thickness-pop', rFg * minRelFg, minRelFg, dFg >= 0 ? 1 : -1, dFg, dPrevFg);
          }
        }
      }

      if (!isFluid && allowScaleAppearancePop && (hasSat || hasOpp)) {
        const steadyMoving = Boolean(meta?.moving && !pathOrSnap);
        const flatLumaAndEdge = Math.abs(dL) < 0.015 && Math.abs(dHF) < 0.015 && Math.abs(dFine) < 0.015;
        let rSat = 0;
        const minRelSat = steadyMoving ? (flatLumaAndEdge ? 0.45 : 0.28) : (pathOrSnap ? 0.15 : 0.18);
        if (hasSat) {
          const minAbsSat = steadyMoving ? (flatLumaAndEdge ? 0.08 : 0.04) : (pathOrSnap ? 0.020 : 0.024);
          const relSat = Math.abs(dSat) / Math.max(0.06, prevApp.satMean);
          rSat = Math.min(Math.abs(dSat) / minAbsSat, relSat / minRelSat);
        }
        const minOpp = steadyMoving ? (flatLumaAndEdge ? 0.14 : 0.075) : (pathOrSnap ? 0.022 : 0.032);
        const rOpp = hasOpp ? dOpp / minOpp : 0;
        const allowBlkChroma = !meta?.moving
          || (Number.isFinite(meta?.stepPx) && meta.stepPx < 0.05 && !meta?.sliding)
          || (!Number.isFinite(meta?.stepPx) && Boolean(pathOrSnap));
        const minBlkChroma = pathOrSnap ? 0.06 : 0.095;
        const rBlkChroma = (allowBlkChroma && blkChromaDelta > 0 && blkColorDelta >= minBlkChroma)
          ? blkChromaDelta / minBlkChroma
          : 0;
        const dPrevSat = prevApp2 && Number.isFinite(prevApp2.satMean) ? prevApp.satMean - prevApp2.satMean : NaN;
        if (rBlkChroma >= rSat && rBlkChroma >= rOpp && rBlkChroma > 0) {
          const signC = (dSat !== 0 ? dSat : (dRg + dYb)) >= 0 ? 1 : -1;
          consider('chroma-pop', blkChromaDelta, minBlkChroma, signC, blkChromaDelta, NaN);
        } else if (rOpp > rSat) {
          const signC = (dSat !== 0 ? dSat : (dRg + dYb)) >= 0 ? 1 : -1;
          consider('chroma-pop', dOpp, minOpp, signC, dOpp, NaN);
        } else if (hasSat) {
          consider('chroma-pop', rSat * minRelSat, minRelSat, dSat >= 0 ? 1 : -1, dSat, dPrevSat);
        }
      }

      const rimVisible = !(Array.isArray(meta?.discMask) && (meta.discMask[0] >= 0.49 || meta.discMask[1] >= 0.49));
      if (hasDiscMask && rimVisible && hasRim && !meta?.zooming && (st.rimContrast >= 0.03 || prevApp.rimContrast >= 0.03 || (hasOuterRim && (st.outerRimContrast >= 0.03 || prevApp.outerRimContrast >= 0.03)))) {
        const fluidMovingAdvect = isFluid && !hasFluidHint && meta?.moving;
        const minRelRimSat = pathOrSnap ? 0.15 : (fluidMovingAdvect ? 0.45 : 0.20);
        const relRimSat = Math.abs(dRimSat) / Math.max(0.05, prevApp.rimSat);
        const rRimSat = Math.min(Math.abs(dRimSat) / (fluidMovingAdvect ? 0.050 : 0.022), relRimSat / minRelRimSat);

        const minRelRimC = pathOrSnap ? 0.15 : (fluidMovingAdvect ? 0.45 : 0.18);
        const relRimC = Math.abs(dRimC) / Math.max(0.05, prevApp.rimContrast);
        const rRimC = Math.min(
          Math.abs(dRimC) / (fluidMovingAdvect ? 0.055 : 0.018),
          relRimC / minRelRimC,
          Math.max(Math.abs(dRimL) / (fluidMovingAdvect ? 0.050 : 0.015), Math.abs(dRimFg) / 0.06),
        );

        let rOuterRimC = 0;
        const minRelOuterC = pathOrSnap ? 0.14 : (fluidMovingAdvect ? 0.45 : 0.18);
        if (hasOuterRim) {
          const relOuterC = Math.abs(dOuterRimC) / Math.max(0.04, prevApp.outerRimContrast);
          rOuterRimC = Math.min(
            Math.abs(dOuterRimC) / (pathOrSnap ? 0.015 : (fluidMovingAdvect ? 0.055 : 0.018)),
            relOuterC / minRelOuterC,
            Math.max(Math.abs(dOuterRimL) / (fluidMovingAdvect ? 0.050 : 0.012), Math.abs(dOuterRimSat) / (fluidMovingAdvect ? 0.050 : 0.018)),
          );
        }

        if (rOuterRimC > rRimSat && rOuterRimC > rRimC) {
          const dPrevOuterC = prevApp2 && Number.isFinite(prevApp2.outerRimContrast)
            ? prevApp.outerRimContrast - prevApp2.outerRimContrast
            : NaN;
          consider('rim-intensity-pop', rOuterRimC * minRelOuterC, minRelOuterC, dOuterRimC >= 0 ? 1 : -1, dOuterRimC, dPrevOuterC);
        } else if (rRimSat >= rRimC) {
          const dPrevRimSat = prevApp2 && Number.isFinite(prevApp2.rimSat) ? prevApp.rimSat - prevApp2.rimSat : NaN;
          consider('rim-intensity-pop', rRimSat * minRelRimSat, minRelRimSat, dRimSat >= 0 ? 1 : -1, dRimSat, dPrevRimSat);
        } else {
          const dPrevRimC = prevApp2 && Number.isFinite(prevApp2.rimContrast)
            ? prevApp.rimContrast - prevApp2.rimContrast
            : NaN;
          consider('rim-intensity-pop', rRimC * minRelRimC, minRelRimC, dRimC >= 0 ? 1 : -1, dRimC, dPrevRimC);
        }
      }

      if (!isFluid && allowScaleAppearancePop) {
        const hasAux = Math.abs(dFg) >= 0.05 || Math.abs(dSat) >= 0.02 || pathOrSnap;
        const rLuma = Math.max(
          Math.abs(dL) / 0.045,
          hasAux
            ? Math.abs(dL) / 0.026
            : Math.min(Math.abs(dL) / 0.026, Math.max(Math.abs(dFg) / 0.05, Math.abs(dSat) / 0.02)),
        );
        const lThresh = hasAux ? 0.026 : 0.045;
        const dPrevL = prevApp2 ? prevApp.lumaMean - prevApp2.lumaMean : NaN;
        const lumaSign = (Number.isFinite(st.lumaContrast) && Number.isFinite(prevApp.lumaContrast)
          && Math.abs(st.lumaContrast - prevApp.lumaContrast) >= 0.015)
          ? (st.lumaContrast >= prevApp.lumaContrast ? 1 : -1)
          : (dL >= 0 ? 1 : -1);
        consider('luma-pop', rLuma * lThresh, lThresh, lumaSign, dL, dPrevL);
      } else if (!meta?.zooming && Math.abs(dL) >= 0.12) {
        const dPrevL = prevApp2 ? prevApp.lumaMean - prevApp2.lumaMean : NaN;
        const lumaSign = (Number.isFinite(st.lumaContrast) && Number.isFinite(prevApp.lumaContrast)
          && Math.abs(st.lumaContrast - prevApp.lumaContrast) >= 0.015)
          ? (st.lumaContrast >= prevApp.lumaContrast ? 1 : -1)
          : (dL >= 0 ? 1 : -1);
        consider('luma-pop', Math.abs(dL), 0.12, lumaSign, dL, dPrevL);
      }

      if (!isFluid && allowScaleAppearancePop) {
        const relFine = Math.abs(dFine) / Math.max(0.04, prevApp.meanFine);
        const auxCtx = pathOrSnap || Boolean(meta?.zooming);
        const rSharp = Math.min(
          Math.abs(dFine) / 0.028,
          relFine / 0.22,
          auxCtx ? Infinity : Math.max(Math.abs(dL) / 0.02, Math.abs(dSat) / 0.018),
        );
        const dPrevFine = prevApp2 ? prevApp.meanFine - prevApp2.meanFine : NaN;
        consider('sharpness-pop', rSharp * 0.22, 0.22, dFine >= 0 ? 1 : -1, dFine, dPrevFine);
      }

      if (
        !isFluid
        && Number.isFinite(st.diagAniso) && Number.isFinite(prevApp.diagAniso)
        && Number.isFinite(st.hvAniso) && Number.isFinite(prevApp.hvAniso)
      ) {
        const dDiag = st.diagAniso - prevApp.diagAniso;
        const dHv = st.hvAniso - prevApp.hvAniso;
        const dAniso = Math.max(Math.abs(dDiag), Math.abs(dHv));
        const rStruct = Math.min(dAniso / 0.24, Math.max(st.meanEdge, prevApp.meanEdge) / 0.04);
        const useDiag = Math.abs(dDiag) >= Math.abs(dHv);
        const dAnisoSigned = useDiag ? dDiag : dHv;
        const dPrevAniso = prevApp2
          ? (useDiag
            ? (Number.isFinite(prevApp2.diagAniso) ? prevApp.diagAniso - prevApp2.diagAniso : NaN)
            : (Number.isFinite(prevApp2.hvAniso) ? prevApp.hvAniso - prevApp2.hvAniso : NaN))
          : NaN;
        consider('structure-pop', rStruct * 0.24, 0.24, dAnisoSigned >= 0 ? 1 : -1, dAnisoSigned, dPrevAniso);
      }
    }

    if (best) {
      const sign = best.sign || 0;
      const isOpposite = sign !== 0 && lastAppPop !== null && sign === -lastAppPop.sign;
      const refWindowMs = isOpposite ? 40 : REFRACTORY_MS;
      const lastRefT = lastAppPop ? Math.max(lastAppPop.t, lastPopAt) : lastPopAt;
      const supByTime = nowT < suppressUntil;
      const supByRefractory = !supByTime && (nowT - lastRefT) < refWindowMs;
      const speedVal = Number.isFinite(meta?.stepPx) ? meta.stepPx : (Number.isFinite(meta?.speedPx) ? meta.speedPx : 0);
      const pptVal = meta?.ppt ?? ppt;

      if (best.score > maxScore) maxScore = best.score;
      if (Math.abs(dL) > maxDL) maxDL = Math.abs(dL);
      if (Math.abs(dHF) > maxDHF) maxDHF = Math.abs(dHF);
      if (Math.abs(dFine) > maxDFine) maxDFine = Math.abs(dFine);

      if (!supByTime && !supByRefractory) {
        const prevReversals = lastAppPop && Array.isArray(lastAppPop.recentReversals)
          ? lastAppPop.recentReversals.filter((rt) => nowT - rt <= 800)
          : [];
        const dtLastPop = lastAppPop ? nowT - lastAppPop.t : Infinity;
        if (isOpposite && dtLastPop <= 800) {
          prevReversals.push(nowT);
        }
        const flicker = Boolean(
          (isOpposite && dtLastPop <= 320 && !meta?.restSnap)
          || prevReversals.length >= 2
        );
        const midMotion = Boolean(meta?.moving || meta?.sliding || meta?.zooming || speedVal > 0);
        const popKind = (flicker && midMotion && !meta?.restSnap) ? 'flicker-pop' : best.kind;

        lastAppPop = {
          t: nowT,
          channel: best.kind,
          sign,
          recentReversals: prevReversals,
        };
        recordPop({
          t: nowT,
          kind: popKind,
          score: best.score,
          thresh: best.thresh,
          dL,
          dHF,
          dFine,
          dFg,
          dInk,
          dSat,
          dOpp,
          blkColorDelta,
          dRimL,
          dRimSat,
          dRimC,
          dOuterRimC,
          direction: sign >= 0 ? 'restore' : 'drop',
          flicker,
          renderPathFrom: prevRenderPath,
          renderPathTo: curRenderPath,
          speedPx: speedVal,
          ppt: pptVal,
        });
      } else {
        pushNearMiss({
          seq: ++nearSeq,
          t: nowT,
          kind: best.kind,
          score: best.score,
          thresh: best.thresh,
          dL,
          dHF,
          dFine,
          dFg,
          dInk,
          dSat,
          dOpp,
          blkColorDelta,
          dRimL,
          dRimSat,
          dRimC,
          dOuterRimC,
          speedPx: speedVal,
          ppt: pptVal,
          suppressed: true,
          reason: supByTime ? 'suppress-window' : 'refractory',
        });
      }
    } else if (bestNear && bestNear.ratio >= 0.65) {
      const speedVal = Number.isFinite(meta?.stepPx) ? meta.stepPx : (Number.isFinite(meta?.speedPx) ? meta.speedPx : 0);
      const pptVal = meta?.ppt ?? ppt;
      if (bestNear.score > maxScore) maxScore = bestNear.score;
      pushNearMiss({
        seq: ++nearSeq,
        t: nowT,
        kind: bestNear.kind,
        score: bestNear.score,
        thresh: bestNear.thresh,
        dL,
        dHF,
        dFine,
        dFg,
        dSat,
        dRimL,
        dRimSat,
        dRimC,
        speedPx: speedVal,
        ppt: pptVal,
        suppressed: false,
        reason: 'below-threshold',
      });
    }

    prevApp2 = prevApp;
    prevApp = curApp;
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
    bgLuma = Number.isFinite(st.bgLuma) ? st.bgLuma : 0;
    satMean = Number.isFinite(st.satMean) ? st.satMean : 0;
    rgMean = Number.isFinite(st.rgMean) ? st.rgMean : 0;
    ybMean = Number.isFinite(st.ybMean) ? st.ybMean : 0;
    fgCov = Number.isFinite(st.fgCov) ? st.fgCov : 0;
    inkMass = Number.isFinite(st.inkMass) ? st.inkMass : 0;
    lumaContrast = Number.isFinite(st.lumaContrast) ? st.lumaContrast : 0;
    coreLuma = Number.isFinite(st.coreLuma) ? st.coreLuma : 0;
    coreSat = Number.isFinite(st.coreSat) ? st.coreSat : 0;
    coreCov = Number.isFinite(st.coreCov) ? st.coreCov : 0;
    coreContrast = Number.isFinite(st.coreContrast) ? st.coreContrast : 0;
    rimLuma = Number.isFinite(st.rimLuma) ? st.rimLuma : 0;
    rimEdge = Number.isFinite(st.rimEdge) ? st.rimEdge : 0;
    rimFine = Number.isFinite(st.rimFine) ? st.rimFine : 0;
    rimSat = Number.isFinite(st.rimSat) ? st.rimSat : 0;
    rimCov = Number.isFinite(st.rimCov) ? st.rimCov : 0;
    rimContrast = Number.isFinite(st.rimContrast) ? st.rimContrast : 0;
    outerRimLuma = Number.isFinite(st.outerRimLuma) ? st.outerRimLuma : rimLuma;
    outerRimSat = Number.isFinite(st.outerRimSat) ? st.outerRimSat : rimSat;
    outerRimCov = Number.isFinite(st.outerRimCov) ? st.outerRimCov : rimCov;
    outerRimContrast = Number.isFinite(st.outerRimContrast) ? st.outerRimContrast : rimContrast;
    borderFgFrac = Number.isFinite(st.borderFgFrac) ? st.borderFgFrac : 0;
    hvAniso = Number.isFinite(st.hvAniso) ? st.hvAniso : 0;
    diagAniso = Number.isFinite(st.diagAniso) ? st.diagAniso : 0;
    topSharpness = Number.isFinite(st.topSharpness) ? st.topSharpness : 0;
    botSharpness = Number.isFinite(st.botSharpness) ? st.botSharpness : 0;
    topBlurRatio = Number.isFinite(st.topBlurRatio) ? st.topBlurRatio : 1;
    topBlackFrac = Number.isFinite(st.topBlackFrac) ? st.topBlackFrac : 0;
    botBlackFrac = Number.isFinite(st.botBlackFrac) ? st.botBlackFrac : 0;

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

    evaluateAppearancePop(st, nowT, meta, opts);
    evaluateVisualAnomalies(st, nowT, opts, meta);
  }

  function ingestSpatialStatsBytes(buf, nowT, meta = null) {
    const dm = meta
      && Array.isArray(meta.discMask)
      && Number.isFinite(meta.discMask[0])
      && Number.isFinite(meta.discMask[1])
      && meta.discMask[0] > 0
      && meta.discMask[1] > 0
      ? meta.discMask
      : null;
    const calc = (useMask) => {
      let sumW = 0;
      let sumL = 0;
      let sumL2 = 0;
      let sumE = 0;
      let sumF = 0;
      let sumFlat = 0;
      let blackW = 0;
      let whiteW = 0;
      let innerFine = 0;
      let innerW = 0;
      let outerFine = 0;
      let outerW = 0;
      for (let i = 0; i < 16; i++) {
        const bx = i & 3;
        const by = i >> 2;
        let w = 1;
        if (useMask && dm) {
          const u = (bx + 0.5) / 4;
          const v = (by + 0.5) / 4;
          const q = Math.hypot((u - 0.5) / dm[0], (v - 0.5) / dm[1]);
          if (q >= 1.04) continue;
          if (q > 0.72) {
            const t = (1.04 - q) / 0.32;
            w = t * t * (3 - 2 * t);
          }
        }
        const o = i * 4;
        const l = buf[o] / 255;
        const e = buf[o + 1] / 255;
        const f = buf[o + 2] / 255;
        const fl = buf[o + 3] / 255;
        sumW += w;
        sumL += l * w;
        sumL2 += l * l * w;
        sumE += e * w;
        sumF += f * w;
        sumFlat += fl * w;
        if (l < 0.03 && e < 0.015) blackW += w;
        if (l > 0.88 && f < 0.03) whiteW += w;
        if ((bx === 1 || bx === 2) && (by === 1 || by === 2)) {
          innerFine += f * w;
          innerW += w;
        } else {
          outerFine += f * w;
          outerW += w;
        }
      }
      return {
        sumW, sumL, sumL2, sumE, sumF, sumFlat,
        blackW, whiteW, innerFine, innerW, outerFine, outerW,
      };
    };
    let s = calc(true);
    if (s.sumW < 0.5) s = calc(false);
    const denom = Math.max(1e-6, s.sumW);
    const meanL = s.sumL / denom;
    const varL = Math.max(0, s.sumL2 / denom - meanL * meanL);
    const meanE = s.sumE / denom;
    const meanF = s.sumF / denom;
    const cSharp = s.innerW > 0 ? s.innerFine / s.innerW : meanF;
    const eSharp = s.outerW > 0 ? s.outerFine / s.outerW : meanF;

    let rimLumaSum = 0;
    let rimEdgeSum = 0;
    let rimFineSum = 0;
    let rimCnt = 0;
    let coreLumaSum = 0;
    let coreCnt = 0;
    let topFineSum = 0;
    let topCnt = 0;
    let botFineSum = 0;
    let botCnt = 0;
    for (let i = 0; i < 16; i++) {
      const bx = i & 3;
      const by = i >> 2;
      const o = i * 4;
      const l = buf[o] / 255;
      const e = buf[o + 1] / 255;
      const f = buf[o + 2] / 255;
      if (dm) {
        const u = (bx + 0.5) / 4;
        const v = (by + 0.5) / 4;
        const q = Math.hypot((u - 0.5) / dm[0], (v - 0.5) / dm[1]);
        if (q >= 0.68 && q <= 1.04) {
          rimLumaSum += l;
          rimEdgeSum += e;
          rimFineSum += f;
          rimCnt += 1;
        } else if (q < 0.68) {
          coreLumaSum += l;
          coreCnt += 1;
        }
      } else {
        if (bx === 0 || bx === 3 || by === 0 || by === 3) {
          rimLumaSum += l;
          rimEdgeSum += e;
          rimFineSum += f;
          rimCnt += 1;
        } else {
          coreLumaSum += l;
          coreCnt += 1;
        }
      }
      if (by === 0) {
        topFineSum += f;
        topCnt += 1;
      } else if (by === 3) {
        botFineSum += f;
        botCnt += 1;
      }
    }
    const rimLumaVal = rimCnt > 0 ? rimLumaSum / rimCnt : meanL;
    const rimEdgeVal = rimCnt > 0 ? rimEdgeSum / rimCnt : meanE;
    const rimFineVal = rimCnt > 0 ? rimFineSum / rimCnt : meanF;
    const coreLumaVal = coreCnt > 0 ? coreLumaSum / coreCnt : meanL;
    const topSharpVal = topCnt > 0 ? topFineSum / topCnt : meanF;
    const botSharpVal = botCnt > 0 ? botFineSum / botCnt : meanF;
    const topBlurRatioVal = topSharpVal / Math.max(0.015, botSharpVal);
    const blkLumas = [];
    for (let i = 0; i < 16; i++) {
      if (dm) {
        const bx = i & 3;
        const by = i >> 2;
        const q = Math.hypot(((bx + 0.5) / 4 - 0.5) / dm[0], ((by + 0.5) / 4 - 0.5) / dm[1]);
        if (q >= 1.04) continue;
      }
      blkLumas.push(buf[i * 4] / 255);
    }
    if (blkLumas.length === 0) {
      for (let i = 0; i < 16; i++) blkLumas.push(buf[i * 4] / 255);
    }
    blkLumas.sort((a, b) => a - b);
    const bgPctVal = meanL < 0.5 ? 0.15 : 0.85;
    const bgLumaVal = blkLumas[Math.min(blkLumas.length - 1, Math.max(0, Math.floor((blkLumas.length - 1) * bgPctVal)))];
    const rimContrastVal = Math.abs(rimLumaVal - bgLumaVal);

    applySpatialSnapshot({
      lumaMean: meanL,
      lumaStd: Math.sqrt(varL + 0.25 * meanE * meanE),
      blackFrac: s.blackW / denom,
      whiteFrac: s.whiteW / denom,
      flatFrac: s.sumFlat / denom,
      meanEdge: meanE,
      meanFine: meanF,
      imgSharpness: meanF / Math.max(0.015, meanE),
      centerSharpness: cSharp,
      edgeSharpness: eSharp,
      centerBlurRatio: cSharp / Math.max(0.015, eSharp),
      seamScore: 0,
      bgLuma: bgLumaVal,
      rimLuma: rimLumaVal,
      rimEdge: rimEdgeVal,
      rimFine: rimFineVal,
      rimContrast: rimContrastVal,
      coreLuma: coreLumaVal,
      topSharpness: topSharpVal,
      botSharpness: botSharpVal,
      topBlurRatio: topBlurRatioVal,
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
      const shutterMix = meta.shuttering
        ? (isQualityHint ? 1 : (0.65 + 0.35 * clampVal((speed - 5) / 10, 0, 1)))
        : 0;
      const hfWeight = 1.1 - 0.45 * shutterMix;
      const fineWeight = isQualityHint
        ? (1.25 - 0.40 * shutterMix)
        : (1.05 - 0.50 * shutterMix);
      const slideMult = isQualityHint
        ? (meta.sliding ? 1.4 : 1.0)
        : (meta.sliding ? 1.85 : 1.0);
      const shutterDenom = (isQualityHint ? 0.12 : 0.24) * shutterMix;
      const denom = isQualityHint
        ? (slideMult + 0.012 * Math.min(compSpeed, 25) + shutterDenom)
        : (slideMult + 0.028 * compSpeed + shutterDenom);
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
    canvasUpscale: rawUpscale = 1,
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
    const nextSrc = String(src || '');
    if (nextSrc !== source) {
      prevApp = null;
      prevApp2 = null;
      lastAppPop = null;
    }
    source = nextSrc;
    simRes = Number.isFinite(sRes) ? sRes : 0;
    dyeRes = Number.isFinite(dRes) ? dRes : 0;
    drsScale = Number.isFinite(dScale) && dScale > 0 ? dScale : 1;
    canvasW = Number.isFinite(cW) && cW > 0 ? Math.round(cW) : 0;
    canvasH = Number.isFinite(cH) && cH > 0 ? Math.round(cH) : 0;
    displayFilter = String(dFilter || '');
    bloomLevels = Number.isFinite(bLevels) && bLevels >= 0 ? Math.round(bLevels) : 0;
    simPpt = rawSimPpt !== null && Number.isFinite(rawSimPpt) && rawSimPpt > 0 ? rawSimPpt : null;
    canvasUpscale = Number.isFinite(rawUpscale) && rawUpscale >= 1 ? rawUpscale : 1;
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
      curWorstPpt = effWorst;
      worstPpt = worstPpt === null ? effWorst : Math.max(worstPpt, effWorst);
      grade = gradeWithHysteresis(grade, effWorst, hadValidPpt);
      hadValidPpt = true;
    } else {
      ppt = null;
      curWorstPpt = null;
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
    if (opts.skipCompare) {
      batchCount = 0;
      batchSliding = false;
      batchShuttering = false;
      batchZooming = false;
      batchFlowPx = 0;
      batchHint = '';
      batchDiscMask = null;
      batchAspect = 1;
      batchIsHyperbolicDisc = false;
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
          }, prevIdx);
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
    const ghostT = Number.isFinite(opts.t) ? opts.t : nowFn();
    if (lastGhostSampleAt > -1e8 && ghostT - lastGhostSampleAt > 180) {
      prevGhostStep = 0;
    }
    const step = Number.isFinite(opts.stepPx) && opts.stepPx > 0 ? opts.stepPx : 0;
    const defaultContrast = spatialValid
      ? clampVal(Math.max(meanEdge * 6.0, lumaStd * 3.5, 0.65), 0.65, 1.0)
      : 0.85;
    const g = computePerceptualGhosting({
      ...opts,
      edgeContrast: opts.edgeContrast !== undefined ? opts.edgeContrast : defaultContrast,
    });
    const sustained = step >= 1.5 && prevGhostStep >= 1.5;
    const singleJump = !opts.blurActive && step >= 18;
    const register = sustained || singleJump;
    const activeGhost = register && ghostT >= suppressUntil;
    prevGhostStep = step;
    lastGhostSampleAt = ghostT;

    const effScore = activeGhost ? g.score : Math.min(g.score, 0.25);
    const effGrade = effScore >= 0.70 ? 'severe' : effScore >= 0.40 ? 'moderate' : effScore >= 0.15 ? 'mild' : 'none';
    const counted = activeGhost && effScore >= 0.40;
    if (ghostT >= suppressUntil) {
      ghostScore = ghostScore + 0.25 * (effScore - ghostScore);
    }
    if (activeGhost) {
      if (effScore > ghostMax) {
        ghostMax = effScore;
        ghostGrade = effGrade;
      }
      if (g.stepPx > ghostStepPx) ghostStepPx = g.stepPx;
      if (g.copies > ghostCopies) ghostCopies = g.copies;
      if (g.mprtBlurPx > mprtBlurPx) mprtBlurPx = g.mprtBlurPx;
      if (g.velPxPerSec > scrollVelPx) scrollVelPx = g.velPxPerSec;
      if (counted) {
        ghostFrames += 1;
        totalGhostFrames += 1;
        lastGhostAt = Math.max(lastGhostAt, ghostT);
      }
    } else if (ghostT >= suppressUntil && g.score > ghostMax && ghostMax === 0) {
      ghostScore = Math.min(ghostScore, 0.25);
    }
    if (step >= 3.0) {
      movingFrames += 1;
      if (opts.blurActive) shutterCoveredFrames += 1;
    }
    for (const cp of ghostCheckpoints.values()) {
      if (activeGhost) {
        if (effScore > cp.maxScore) cp.maxScore = effScore;
        if (g.stepPx > cp.maxStep) cp.maxStep = g.stepPx;
        if (g.copies > cp.maxCopies) cp.maxCopies = g.copies;
        if (g.mprtBlurPx > cp.maxMprt) cp.maxMprt = g.mprtBlurPx;
        if (g.velPxPerSec > cp.maxVel) cp.maxVel = g.velPxPerSec;
      }
      if (step >= 3.0) {
        cp.mvCnt += 1;
        if (opts.blurActive) cp.shCnt += 1;
      }
    }
    const gSlot = ghostRingPos;
    ghostRingPos = (ghostRingPos + 1) % GHOST_RING;
    ghostSerial += 1;
    gSerialBuf[gSlot] = ghostSerial;
    gScoreBuf[gSlot] = activeGhost ? effScore : 0;
    gStepBuf[gSlot] = activeGhost ? g.stepPx : 0;
    gCopiesBuf[gSlot] = activeGhost ? g.copies : 1;
    gMprtBuf[gSlot] = activeGhost ? g.mprtBlurPx : 0;
    gVelBuf[gSlot] = activeGhost ? g.velPxPerSec : 0;
    gShutBuf[gSlot] = (step >= 3.0 ? 1 : 0) | (step >= 3.0 && opts.blurActive ? 2 : 0);
    gCumFramesBuf[gSlot] = totalGhostFrames;

    if (counted) {
      if (effScore >= 0.70) {
        recordAnomaly('severe-ghosting', {
          t: ghostT,
          ghostMax: +effScore.toFixed(3),
          stepPx: +g.stepPx.toFixed(2),
          copies: +g.copies.toFixed(2),
          velPxPerSec: Math.round(g.velPxPerSec),
          drawHz: Math.round(g.drawHz),
        });
      } else {
        const lastSevereAt = lastAnomalyAt.get('severe-ghosting');
        if (lastSevereAt === undefined || ghostT - lastSevereAt >= ANOMALY_COOLDOWN_MS) {
          recordAnomaly('moderate-ghosting', {
            t: ghostT,
            ghostMax: +effScore.toFixed(3),
            stepPx: +g.stepPx.toFixed(2),
            copies: +g.copies.toFixed(2),
            velPxPerSec: Math.round(g.velPxPerSec),
            drawHz: Math.round(g.drawHz),
          });
        }
      }
    }
    return activeGhost
      ? { ...g, counted, ghostFrames }
      : { ...g, score: effScore, grade: effGrade, counted: false, ghostFrames };
  }

  function ghostWindowMax(sinceSerial = -1) {
    let maxSc = 0;
    let maxSt = 0;
    let maxCp = 1;
    let maxMp = 0;
    let maxVl = 0;
    let mvCnt = 0;
    let shCnt = 0;
    let gFrames = 0;
    let samples = 0;
    let foundSinceInRing = sinceSerial < 0;
    let sinceCumFrames = 0;
    for (let i = 0; i < GHOST_RING; i++) {
      const s = gSerialBuf[i];
      if (s === sinceSerial && sinceSerial >= 0) {
        foundSinceInRing = true;
        sinceCumFrames = gCumFramesBuf[i];
      }
      if (s <= sinceSerial) continue;
      samples += 1;
      if (gScoreBuf[i] >= 0.40) gFrames += 1;
      if (gScoreBuf[i] > maxSc) maxSc = gScoreBuf[i];
      if (gStepBuf[i] > maxSt) maxSt = gStepBuf[i];
      if (gCopiesBuf[i] > maxCp) maxCp = gCopiesBuf[i];
      if (gMprtBuf[i] > maxMp) maxMp = gMprtBuf[i];
      if (gVelBuf[i] > maxVl) maxVl = gVelBuf[i];
      const f = gShutBuf[i];
      if (f & 1) mvCnt += 1;
      if (f & 2) shCnt += 1;
    }
    const cp = sinceSerial >= 0 ? ghostCheckpoints.get(sinceSerial) : null;
    if (sinceSerial < 0 && ghostSerial > GHOST_RING) {
      gFrames = totalGhostFrames;
      samples = ghostSerial;
      if (ghostMax > maxSc) maxSc = ghostMax;
      if (ghostStepPx > maxSt) maxSt = ghostStepPx;
      if (ghostCopies > maxCp) maxCp = ghostCopies;
      if (mprtBlurPx > maxMp) maxMp = mprtBlurPx;
      if (scrollVelPx > maxVl) maxVl = scrollVelPx;
      mvCnt = movingFrames;
      shCnt = shutterCoveredFrames;
    } else if (cp && ghostSerial - sinceSerial >= GHOST_RING) {
      gFrames = Math.max(gFrames, totalGhostFrames - cp.cumFrames);
      samples = ghostSerial - sinceSerial;
      if (cp.maxScore > maxSc) maxSc = cp.maxScore;
      if (cp.maxStep > maxSt) maxSt = cp.maxStep;
      if (cp.maxCopies > maxCp) maxCp = cp.maxCopies;
      if (cp.maxMprt > maxMp) maxMp = cp.maxMprt;
      if (cp.maxVel > maxVl) maxVl = cp.maxVel;
      mvCnt = cp.mvCnt;
      shCnt = cp.shCnt;
    } else if (foundSinceInRing) {
      gFrames = Math.max(gFrames, totalGhostFrames - sinceCumFrames);
    } else if (sinceSerial >= 0 && ghostSerial - sinceSerial >= GHOST_RING) {
      gFrames = Math.max(gFrames, totalGhostFrames);
      if (gFrames > 0 && maxSc < 0.40 && ghostMax >= 0.40) {
        maxSc = ghostMax;
        if (ghostStepPx > maxSt) maxSt = ghostStepPx;
        if (ghostCopies > maxCp) maxCp = ghostCopies;
        if (mprtBlurPx > maxMp) maxMp = mprtBlurPx;
        if (scrollVelPx > maxVl) maxVl = scrollVelPx;
      }
    }
    if (!ghostCheckpoints.has(ghostSerial)) {
      ghostCheckpoints.set(ghostSerial, {
        cumFrames: totalGhostFrames,
        maxScore: 0,
        maxStep: 0,
        maxCopies: 1,
        maxMprt: 0,
        maxVel: 0,
        mvCnt: 0,
        shCnt: 0,
      });
      if (ghostCheckpoints.size > 16) {
        const oldestKey = ghostCheckpoints.keys().next().value;
        ghostCheckpoints.delete(oldestKey);
      }
    }
    const gradeOut = maxSc >= 0.70 ? 'severe' : maxSc >= 0.40 ? 'moderate' : maxSc >= 0.15 ? 'mild' : 'none';
    return {
      serial: ghostSerial,
      samples,
      ghostFrames: gFrames,
      maxScore: maxSc,
      grade: gradeOut,
      stepPx: maxSt,
      copies: maxCp,
      mprtBlurPx: maxMp,
      scrollVelPx: maxVl,
      shutterCoveredPct: mvCnt > 0 ? Math.round((shCnt * 100) / mvCnt) : 100,
    };
  }

  function resetDragCadenceWindow() {
    cadHead = 0;
    cadCount = 0;
    cadStreak = 0;
    cadStillMs = 0;
    cadLastT = -Infinity;
  }

  function resetKinCadenceWindow() {
    kinHead = 0;
    kinCount = 0;
    kinStreak = 0;
    kinStillMs = 0;
    kinLastT = -Infinity;
    kinMode = '';
    kinEma = 0;
    kinWarmFrames = 0;
    kinZeroRun = 0;
    prevKinStep = 0;
    kinPendingImpulse = null;
  }

  function sampleDragCadence({
    holding = false,
    moving = false,
    wheeling = false,
    playing = false,
    coasting = false,
    sliding = false,
    zooming = false,
    stepPx = 0,
    dtMs = 16.67,
    t,
  } = {}) {
    const nowT = Number.isFinite(t) ? t : nowFn();
    const step = Number.isFinite(stepPx) && stepPx > 0 ? stepPx : 0;
    const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 16.67;

    if (!holding) {
      resetDragCadenceWindow();
      if (zooming) {
        resetKinCadenceWindow();
        return { active: false, jerk: false, cv: 0, zeroFrac: 0, meanStepPx: 0, maxStepPx: 0, streak: 0 };
      }
      const nextMode = wheeling ? 'wheel' : (playing ? 'play' : (coasting ? 'coast' : (sliding ? 'slide' : '')));
      if (!nextMode) {
        resetKinCadenceWindow();
        return { active: false, jerk: false, cv: 0, zeroFrac: 0, meanStepPx: 0, maxStepPx: 0, streak: 0 };
      }
      if (nextMode !== kinMode || (kinLastT > -1e8 && nowT - kinLastT > CADENCE_PAUSE_MS) || dt > CADENCE_PAUSE_MS) {
        resetKinCadenceWindow();
        kinMode = nextMode;
      }
      kinLastT = nowT;
      if (step < CADENCE_ZERO_PX) {
        if (kinCount === 0 && !moving) {
          return { active: false, jerk: false, cv: 0, zeroFrac: 0, meanStepPx: 0, maxStepPx: 0, streak: 0 };
        }
        kinStillMs += dt;
        if (kinStillMs > CADENCE_PAUSE_MS) {
          resetKinCadenceWindow();
          return { active: false, jerk: false, cv: 0, zeroFrac: 0, meanStepPx: 0, maxStepPx: 0, streak: 0 };
        }
      } else {
        kinStillMs = 0;
      }

      kinSteps[kinHead] = step;
      kinHead = (kinHead + 1) % KIN_WIN;
      if (kinCount < KIN_WIN) kinCount += 1;

      let kSum = 0;
      let kSum2 = 0;
      let kZeros = 0;
      let kMax = 0;
      for (let i = 0; i < kinCount; i++) {
        const v = kinSteps[i];
        kSum += v;
        kSum2 += v * v;
        if (v < CADENCE_ZERO_PX) kZeros += 1;
        if (v > kMax) kMax = v;
      }
      const kMean = kSum / kinCount;
      const kZeroFrac = kZeros / kinCount;
      const kVar = Math.max(0, kSum2 / kinCount - kMean * kMean);
      const kCv = kMean > 1e-6 ? Math.sqrt(kVar) / kMean : 0;
      const prevStepForLog = prevKinStep;

      if (kinMode === 'wheel') {
        let signFlips = 0;
        let prevDir = 0;
        const startIdx = (kinHead - kinCount + KIN_WIN) % KIN_WIN;
        for (let i = 1; i < kinCount; i++) {
          const prevV = kinSteps[(startIdx + i - 1) % KIN_WIN];
          const curV = kinSteps[(startIdx + i) % KIN_WIN];
          const diff = curV - prevV;
          const dir = diff > 1.5 ? 1 : (diff < -1.5 ? -1 : 0);
          if (dir !== 0) {
            if (prevDir !== 0 && dir !== prevDir) signFlips += 1;
            prevDir = dir;
          }
        }
        const zeroWheelStutter = kinCount >= 6
          && kMean >= 2.0
          && kZeroFrac >= 0.25
          && kMax >= 10
          && kCv >= 0.80;
        const sawtoothStutter = kinCount >= 6
          && kMean >= 3.0
          && kCv >= 0.65
          && kMax >= 12
          && signFlips >= 3;
        const isWheelStutter = zeroWheelStutter || sawtoothStutter;
        if (isWheelStutter) {
          kinStreak += 1;
        } else {
          kinStreak = 0;
        }
        let confirmedPendingImpulse = false;
        let impulseStepForLog = step;
        let impulseEmaForLog = kinEma;
        if (kinPendingImpulse) {
          if (step < kinPendingImpulse.step * 0.75) {
            confirmedPendingImpulse = true;
            impulseStepForLog = kinPendingImpulse.step;
            impulseEmaForLog = kinPendingImpulse.ema;
          }
          kinPendingImpulse = null;
        }
        const wheelFreezeJump = kinWarmFrames >= 4
          && kinEma >= 2.5
          && kinZeroRun >= 1
          && kinZeroRun <= 3
          && step >= Math.max(10, 2.2 * kinEma);
        const monotonicRamp = kZeroFrac === 0
          && prevStepForLog > 1.2 * kinEma
          && step >= prevStepForLog
          && step < 2.2 * prevStepForLog;
        const rawImpulseCond = kinWarmFrames >= 4
          && kinEma >= 2.0
          && step >= Math.max(10, 2.4 * kinEma)
          && Math.abs(step - prevStepForLog) >= Math.max(8, 1.8 * kinEma);
        const immediateImpulse = rawImpulseCond
          && (kZeroFrac > 0 || (step >= 4.2 * kinEma && step >= 3.2 * prevStepForLog));
        if (!immediateImpulse && rawImpulseCond && !monotonicRamp && kZeroFrac === 0) {
          kinPendingImpulse = { step, ema: kinEma, prev: prevStepForLog };
        }
        const wheelImpulseJump = immediateImpulse || confirmedPendingImpulse;
        if (step < CADENCE_ZERO_PX) {
          kinZeroRun += 1;
          if (kinZeroRun > 3) {
            kinWarmFrames = 0;
            kinEma = 0;
            kinPendingImpulse = null;
          }
        } else {
          kinZeroRun = 0;
          if (!wheelFreezeJump && !immediateImpulse) {
            kinEma = kinWarmFrames === 0 ? step : kinEma + 0.25 * (step - kinEma);
            kinWarmFrames += 1;
          }
        }
        prevKinStep = step;
        const wheelJerk = kinStreak >= 4 || wheelFreezeJump || wheelImpulseJump;
        if (wheelJerk && nowT >= suppressUntil) {
          const logStep = confirmedPendingImpulse && !immediateImpulse ? impulseStepForLog : step;
          const logEma = confirmedPendingImpulse && !immediateImpulse ? impulseEmaForLog : kinEma;
          recordAnomaly('wheel-cadence-jerk', {
            t: nowT,
            cv: +kCv.toFixed(3),
            zeroFrac: +kZeroFrac.toFixed(3),
            maxStepPx: +kMax.toFixed(2),
            meanStepPx: +kMean.toFixed(2),
            stepPx: +logStep.toFixed(2),
            emaPx: +logEma.toFixed(2),
            streak: kinStreak,
            impulseJump: wheelImpulseJump,
            sawtooth: sawtoothStutter,
          });
          if (nowT - lastPopAt >= REFRACTORY_MS) {
            recordPop({
              t: nowT,
              kind: 'wheel-jerk-pop',
              score: clampVal((wheelFreezeJump || wheelImpulseJump) ? logStep / Math.max(1, logEma) : kCv, 0.5, 3.0),
              thresh: wheelImpulseJump ? 2.4 : (wheelFreezeJump ? 2.2 : (sawtoothStutter && !zeroWheelStutter ? 0.65 : 0.80)),
              speedPx: Math.max(logStep, kMax),
              cv: kCv,
              zeroFrac: kZeroFrac,
              ppt,
            });
          }
        }
        return {
          active: true,
          jerk: wheelJerk,
          cv: kCv,
          zeroFrac: kZeroFrac,
          meanStepPx: kMean,
          maxStepPx: kMax,
          streak: kinStreak,
        };
      }

      const freezeJump = kinWarmFrames >= 8
        && kinEma >= 2.5
        && kinZeroRun >= 1
        && kinZeroRun <= 3
        && step >= Math.max(8, 2.2 * kinEma);
      const impulseJump = kinWarmFrames >= 8
        && kinEma >= 1.5
        && step >= Math.max(12, 2.8 * kinEma)
        && Math.abs(step - prevStepForLog) >= Math.max(10, 2.0 * kinEma);
      const motionJerk = freezeJump || impulseJump;
      if (motionJerk) {
        kinStreak += 1;
      } else {
        kinStreak = 0;
      }
      if (step < CADENCE_ZERO_PX) {
        kinZeroRun += 1;
        if (kinZeroRun > 3) {
          kinWarmFrames = 0;
          kinEma = 0;
        }
      } else {
        kinZeroRun = 0;
        if (!motionJerk) {
          kinEma = kinWarmFrames === 0 ? step : kinEma + 0.25 * (step - kinEma);
          kinWarmFrames += 1;
        }
      }
      prevKinStep = step;
      if (motionJerk && nowT >= suppressUntil) {
        recordAnomaly('motion-cadence-jerk', {
          t: nowT,
          mode: kinMode,
          freezeJump,
          impulseJump,
          stepPx: +step.toFixed(2),
          prevStepPx: +prevStepForLog.toFixed(2),
          emaPx: +kinEma.toFixed(2),
          cv: +kCv.toFixed(3),
          zeroFrac: +kZeroFrac.toFixed(3),
          maxStepPx: +kMax.toFixed(2),
        });
        if (nowT - lastPopAt >= REFRACTORY_MS) {
          recordPop({
            t: nowT,
            kind: 'cadence-jerk-pop',
            score: clampVal(step / Math.max(1, kinEma), 1.0, 4.0),
            thresh: freezeJump ? 2.2 : 2.8,
            speedPx: step,
            mode: kinMode,
            cv: kCv,
            zeroFrac: kZeroFrac,
            ppt,
          });
        }
      }
      return {
        active: true,
        jerk: motionJerk,
        cv: kCv,
        zeroFrac: kZeroFrac,
        meanStepPx: kMean,
        maxStepPx: kMax,
        streak: kinStreak,
      };
    }

    resetKinCadenceWindow();
    if ((cadLastT > -1e8 && nowT - cadLastT > CADENCE_PAUSE_MS) || dt > CADENCE_PAUSE_MS) {
      resetDragCadenceWindow();
    }
    cadLastT = nowT;
    if (step < CADENCE_ZERO_PX) {
      if (cadCount === 0 && !moving) {
        return { active: false, jerk: false, cv: 0, zeroFrac: 0, meanStepPx: 0, maxStepPx: 0, streak: 0 };
      }
      cadStillMs += dt;
      if (cadStillMs > CADENCE_PAUSE_MS) {
        resetDragCadenceWindow();
        return { active: false, jerk: false, cv: 0, zeroFrac: 0, meanStepPx: 0, maxStepPx: 0, streak: 0 };
      }
    } else {
      cadStillMs = 0;
    }

    cadSteps[cadHead] = step;
    cadHead = (cadHead + 1) % CADENCE_WIN;
    if (cadCount < CADENCE_WIN) cadCount += 1;

    if (cadCount < CADENCE_MIN_WIN) {
      return { active: true, jerk: false, cv: 0, zeroFrac: 0, meanStepPx: 0, maxStepPx: 0, streak: 0 };
    }

    let sum = 0;
    let sum2 = 0;
    let zeros = 0;
    let maxStepPx = 0;
    for (let i = 0; i < cadCount; i++) {
      const v = cadSteps[i];
      sum += v;
      sum2 += v * v;
      if (v < CADENCE_ZERO_PX) zeros += 1;
      if (v > maxStepPx) maxStepPx = v;
    }
    const meanStepPx = sum / cadCount;
    const zeroFrac = zeros / cadCount;
    const variance = Math.max(0, sum2 / cadCount - meanStepPx * meanStepPx);
    const cv = meanStepPx > 1e-6 ? Math.sqrt(variance) / meanStepPx : 0;

    const isStutter = meanStepPx >= 1.8
      && zeroFrac >= 0.22
      && maxStepPx >= 1.8 * meanStepPx
      && maxStepPx >= 6
      && cv >= 0.75;

    if (isStutter) {
      cadStreak += 1;
      if (cv > cadWorstCv) cadWorstCv = cv;
      if (zeroFrac > cadWorstZeroFrac) cadWorstZeroFrac = zeroFrac;
      if (cadStreak >= CADENCE_STREAK_REQ && nowT >= suppressUntil) {
        const emitted = recordAnomaly('drag-cadence-jerk', {
          t: nowT,
          cv: +cv.toFixed(3),
          zeroFrac: +zeroFrac.toFixed(3),
          maxStepPx: +maxStepPx.toFixed(2),
          meanStepPx: +meanStepPx.toFixed(2),
          streak: cadStreak,
        });
        if (emitted) cadJerks += 1;
      }
    } else {
      cadStreak = 0;
    }

    return {
      active: true,
      jerk: cadStreak >= CADENCE_STREAK_REQ,
      cv,
      zeroFrac,
      meanStepPx,
      maxStepPx,
      streak: cadStreak,
    };
  }

  function sampleCanvasPixels(rgbaBytes, w, h, opts = {}) {
    const parsed = analyzePixelGrid(rgbaBytes, w, h, {
      discMask: opts.discMask || null,
      flipY: Boolean(opts.flipY),
    });
    if (!parsed) return null;
    readbacks += 1;
    const nowT = Number.isFinite(opts.t) ? opts.t : nowFn();
    if (opts.source) {
      const nextSrc = String(opts.source || '');
      if (nextSrc !== source) {
        prevApp = null;
        prevApp2 = null;
        lastAppPop = null;
      }
      source = nextSrc;
    }
    const meta = {
      isHyperbolicDisc: Boolean(opts.isHyperbolicDisc),
      isUhPlane: Boolean(opts.isUhPlane),
      isCircularOrRosette: Boolean(opts.isCircularOrRosette),
      discMask: opts.discMask || null,
      moving: Boolean(opts.moving),
      motionOnset: Boolean(opts.motionOnset),
      restSnap: Boolean(opts.restSnap),
      blurChanged: Boolean(opts.blurChanged),
      drsChanged: Boolean(opts.drsChanged),
      zooming: Boolean(opts.zooming),
      sliding: Boolean(opts.sliding),
      blurActive: Boolean(opts.blurActive),
      renderPath: opts.renderPath ? String(opts.renderPath) : '',
      causeHint: opts.causeHint ? String(opts.causeHint) : '',
      drsScale: opts.drsScale,
      stepPx: opts.stepPx,
      ppt: opts.ppt !== undefined ? opts.ppt : ppt,
    };
    applySpatialSnapshot(
      parsed,
      nowT,
      meta,
      {
        skipZoomPop: true,
        skipBlank: Boolean(opts.skipBlank),
        isPixelProbe: true,
        isUhPlane: Boolean(opts.isUhPlane),
        source: opts.source || source,
      },
    );
    return parsed;
  }

  function noteTransition(kind, detail = {}) {
    const t = Number.isFinite(detail.t) ? detail.t : nowFn();
    const kStr = String(kind || '');
    if (kStr === 'drs-snap') {
      drsSnapTimes.push(t);
      const cutoff = t - 2500;
      while (drsSnapTimes.length > 0 && drsSnapTimes[0] < cutoff) drsSnapTimes.shift();
      if (drsSnapTimes.length >= 4 && t >= suppressUntil) {
        recordAnomaly('drs-flicker', {
          t,
          snapCount: drsSnapTimes.length,
          windowMs: Math.round(t - drsSnapTimes[0]),
          source,
        });
      }
    }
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

  function suppress(ms = 350, opts = null) {
    const keepBlankWatch = Boolean(opts && opts.keepBlankWatch);
    const t = nowFn();
    const dur = Math.max(0, Number.isFinite(ms) ? ms : 350);
    suppressUntil = Math.max(suppressUntil, t + dur);
    suppressEpoch += 1;
    keepBlankWatchActive = keepBlankWatch;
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
    drsSnapTimes.length = 0;
    fineHist[0] = 0; fineHist[1] = 0; fineHist[2] = 0;
    fineHistCount = 0;
    if (!keepBlankWatch) {
      prevValidLumaStd = 0;
      hadValidFrame = false;
    }
    empiricalBlurGrade = null;
    blankStreak = 0;
    partialBlankStreak = 0;
    uhpTopBlurStreak = 0;
    whiteSwathStreak = 0;
    centerBlurStreak = 0;
    seamStreak = 0;
    prevApp = null;
    prevApp2 = null;
    lastAppPop = null;
    prevGhostStep = 0;
    lastGhostSampleAt = -Infinity;
    resetDragCadenceWindow();
    resetKinCadenceWindow();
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

  function resetGhostState() {
    prevGhostStep = 0;
    lastGhostSampleAt = -Infinity;
    lastGhostAt = -Infinity;
    ghostScore = 0;
    ghostMax = 0;
    ghostGrade = 'none';
    ghostStepPx = 0;
    ghostCopies = 1;
    mprtBlurPx = 0;
    scrollVelPx = 0;
    ghostFrames = 0;
    totalGhostFrames = 0;
    movingFrames = 0;
    shutterCoveredFrames = 0;
    severeGhostReported = false;
    gSerialBuf.fill(-1);
    gScoreBuf.fill(0);
    gStepBuf.fill(0);
    gCopiesBuf.fill(1);
    gMprtBuf.fill(0);
    gVelBuf.fill(0);
    gShutBuf.fill(0);
    gCumFramesBuf.fill(0);
    ghostCheckpoints.clear();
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
    partialBlankStreak = 0;
    uhpTopBlurStreak = 0;
    whiteSwathStreak = 0;
    centerBlurStreak = 0;
    empiricalBlurGrade = null;
    hadValidFrame = false;
    seamStreak = 0;
    if (!spatialValid) prevApp = null;
    prevApp2 = null;
    lastAppPop = null;
    resetGhostState();
    lastScore = 0;
    maxScore = 0;
    maxDL = 0;
    maxDHF = 0;
    maxDFine = 0;
    frameRing.fill(0);
    pendingHint = '';
    pendingHintFrames = 0;
    drsSnapTimes.length = 0;
    keepBlankWatchActive = false;
    resetDragCadenceWindow();
    resetKinCadenceWindow();
    cadJerks = 0;
    cadWorstCv = 0;
    cadWorstZeroFrac = 0;
  }

  function resetMetrics() {
    ppt = null;
    pptEma = null;
    worstPpt = null;
    curWorstPpt = null;
    simPpt = null;
    grade = 'sharp';
    empiricalBlurGrade = null;
    centerBlurStreak = 0;
    partialBlankStreak = 0;
    uhpTopBlurStreak = 0;
    hadValidPpt = false;
    spatialValid = false;
    bgLuma = 0;
    satMean = 0;
    rgMean = 0;
    ybMean = 0;
    fgCov = 0;
    inkMass = 0;
    lumaContrast = 0;
    coreLuma = 0;
    coreSat = 0;
    coreCov = 0;
    coreContrast = 0;
    rimLuma = 0;
    rimEdge = 0;
    rimFine = 0;
    rimSat = 0;
    rimCov = 0;
    rimContrast = 0;
    outerRimLuma = 0;
    outerRimSat = 0;
    outerRimCov = 0;
    outerRimContrast = 0;
    borderFgFrac = 0;
    hvAniso = 0;
    diagAniso = 0;
    topSharpness = 0;
    botSharpness = 0;
    topBlurRatio = 1;
    topBlackFrac = 0;
    botBlackFrac = 0;
    prevValidLumaStd = 0;
    hadValidFrame = false;
    fineHist[0] = 0; fineHist[1] = 0; fineHist[2] = 0;
    fineHistCount = 0;
    prevApp = null;
    prevApp2 = null;
    lastAppPop = null;
    resetGhostState();
  }

  function get() {
    return {
      pops,
      recentPops,
      grade: effectiveGrade(),
      ppt,
      pptEma,
      worstPpt,
      simPpt,
      canvasUpscale,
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
        lastGhostAt,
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
        bgLuma,
        satMean,
        rgMean,
        ybMean,
        fgCov,
        inkMass,
        lumaContrast,
        coreLuma,
        coreSat,
        coreCov,
        coreContrast,
        rimLuma,
        rimEdge,
        rimFine,
        rimSat,
        rimCov,
        rimContrast,
        outerRimLuma,
        outerRimSat,
        outerRimCov,
        outerRimContrast,
        borderFgFrac,
        hvAniso,
        diagAniso,
        topSharpness,
        botSharpness,
        topBlurRatio,
        topBlackFrac,
        botBlackFrac,
      },
      dragCadence: {
        jerks: cadJerks,
        worstCv: +cadWorstCv.toFixed(3),
        worstZeroFrac: +cadWorstZeroFrac.toFixed(3),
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
    sampleDragCadence,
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
  const g = st && st.ghost && typeof st.ghost === 'object' ? st.ghost : null;
  const ghostScore = g && Number.isFinite(g.score) ? g.score : 0;
  const ghostMax = g && Number.isFinite(g.maxScore) ? g.maxScore : 0;
  const lastGhostAt = g && typeof g.lastGhostAt === 'number' && !Number.isNaN(g.lastGhostAt)
    ? g.lastGhostAt
    : (st && typeof st.lastGhostAt === 'number' && !Number.isNaN(st.lastGhostAt) ? st.lastGhostAt : -Infinity);
  const ghostGrade = (g && g.grade) || (ghostMax >= 0.70 ? 'severe' : ghostMax >= 0.40 ? 'moderate' : ghostMax >= 0.15 ? 'mild' : 'none');
  const ghostFrames = g && Number.isFinite(g.ghostFrames)
    ? Math.max(0, Math.round(g.ghostFrames))
    : (ghostMax >= 0.40 ? 1 : 0);
  const hasGhost = ghostFrames > 0;
  const ghostSevere = ghostGrade === 'severe' || ghostMax >= 0.70;
  const ghostText = hasGhost ? (ghostFrames === 1 ? '1 ghost' : `${ghostFrames} ghosts`) : '';
  const ghostTone = hasGhost ? (ghostSevere ? 'bad' : 'warn') : 'muted';
  return {
    popsText: pops === 1 ? '1 pop' : `${pops} pops`,
    popTone: pops > 0 ? (now - lastPopAt < RECENT_MARK_MS ? 'bad' : 'warn') : 'muted',
    grade,
    gradeTone: grade === 'blurry' ? 'bad' : grade === 'soft' ? 'warn' : 'muted',
    ghostFrames,
    ghostText,
    ghostTone,
    ghostGrade,
    ghostScore,
    ghostMax,
    lastGhostAt,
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
  const gFrames = st.ghost && Number.isFinite(st.ghost.ghostFrames) ? Math.max(0, Math.round(st.ghost.ghostFrames)) : 0;
  if (st.ghost && (gFrames > 0 || st.ghost.maxScore >= 0.40)) {
    const countPart = gFrames > 0 ? `${gFrames === 1 ? '1 ghost' : `${gFrames} ghosts`}, ` : '';
    const stepStr = Number.isFinite(st.ghost.stepPx) ? `, ${st.ghost.stepPx.toFixed(1)}px` : '';
    parts.push(`ghost: ${countPart}${st.ghost.grade || 'moderate'} (${st.ghost.maxScore.toFixed(2)}${stepStr})`);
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
