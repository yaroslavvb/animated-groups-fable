// perf-monitor.js — VSYNC refresh-rate regression, sync state machine, stutter/jitter detector, and sparkline renderer.

/** Display sync and stutter diagnostic states modeled after VSYNC verification tools. */
export const STATUS = Object.freeze({
  SYNCING: Object.freeze({ code: 'SYNCING', label: 'SYNCING', category: 'syncing' }),
  SYNCING_MORE: Object.freeze({ code: 'SYNCING_MORE', label: 'SYNCING MORE', category: 'syncing' }),
  GOOD: Object.freeze({ code: 'GOOD', label: 'READY', category: 'good' }),
  STUTTER_CAUTION: Object.freeze({ code: 'STUTTER_CAUTION', label: 'PERFORMANCE WARNING', category: 'warning' }),
  STUTTER_DETECTED: Object.freeze({ code: 'STUTTER_DETECTED', label: 'STUTTER WARNING', category: 'warning' }),
  STUTTER_MAJOR: Object.freeze({ code: 'STUTTER_MAJOR', label: 'MAJOR STUTTERING', category: 'error' }),
  HIGH_CPU: Object.freeze({ code: 'HIGH_CPU', label: 'HIGH CPU', category: 'warning' }),
  PERFORMANCE: Object.freeze({ code: 'PERFORMANCE', label: 'POOR PERFORMANCE', category: 'error' }),
  SYNCFAIL: Object.freeze({ code: 'SYNCFAIL', label: 'SYNC FAILURE', category: 'error' }),
});

const STANDARD_HZ = new Set([60, 75, 100, 120, 144, 165, 200, 240, 280, 300, 360, 480, 540, 600, 720, 960, 1000]);

const RING_CAP = 64;

const medianOf = (arr) => {
  if (!arr || !arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length & 1 ? s[m] : 0.5 * (s[m - 1] + s[m]);
};

const ringPush = (ring, head, count, val) => {
  ring[head] = val;
  return [(head + 1) % RING_CAP, count < RING_CAP ? count + 1 : RING_CAP];
};

const ringPct = (ring, head, count, p, scratch) => {
  if (count <= 0) return null;
  const start = (head - count + RING_CAP) % RING_CAP;
  for (let i = 0; i < count; i++) {
    const v = ring[(start + i) % RING_CAP];
    let j = i - 1;
    while (j >= 0 && scratch[j] > v) {
      scratch[j + 1] = scratch[j];
      j--;
    }
    scratch[j + 1] = v;
  }
  return scratch[Math.min(count - 1, Math.floor((count - 1) * p))];
};

/**
 * Precision display refresh-rate estimator using tight 5-frame cycle filtering,
 * adaptive timer-quantum bounds, and ordinary least-squares phase regression.
 */
export class RefreshRateCalculator {
  constructor(opts = {}) {
    this.validateMs = opts.validateMs ?? 100;
    this.maxStore = opts.maxStore ?? 1800;
    this.lowestValidHz = opts.lowestValidHz ?? 8;
    this.minAgeMs = opts.minAgeMs ?? 500;
    this.tightGroupMs = opts.tightGroupMs ?? 4;
    this.tightGroupPerc = opts.tightGroupPerc ?? 0.2;
    this.msChange = opts.msChange ?? 4;
    this.msChangePerc = opts.msChangePerc ?? 0.2;
    this.warmupCycles = opts.warmupCycles ?? 20;
    this.nowFn = opts.nowFn || (() => performance.now());
    this._timerQuantum = opts.timerQuantum ?? 0;
    this._warmupLeft = this.warmupCycles;
    this._intervalLP = 0;
    this.reset('init');
  }

  /** Reset accumulated phase samples while optionally retaining calibrated timer quantum. */
  reset(reason = '') {
    this._lastResetReason = reason;
    this._cycleCount = 0;
    this._seen = 0;
    this._nSkipBase = 0;
    this._nSkip = 0;
    this._tUpdate = -Infinity;
    this._L0 = this._L1 = this._L2 = this._L3 = this._L4 = null;
    this._D = [];
    this._S = [];
    this._periodMs = 0;
    this._validated = false;
    this._drift = null;
    this._tvsync = 0;
    this._sumMs = 0;
    this._nMs = 0;
    this._nChange = 0;
    this._lastHz = 0;
    this._firstDetectHz = 0;
    this._firstDetectTs = 0;
    this._intervalLP = 0;
    this._warmupLeft = Math.min(this._warmupLeft, 5);
  }

  /** Skip the next `count` samples (e.g. across a known stutter cycle). */
  ignoreNextCycle(count = 1) {
    this._nSkip = Math.max(this._nSkip, count);
  }

  /** Measure or return the finest positive clock step of `nowFn` in ms. */
  getTimerQuantum() {
    if (this._timerQuantum > 0) return this._timerQuantum;
    try {
      const steps = [];
      const t0 = this.nowFn();
      let prev = t0;
      let guard = 0;
      while (steps.length < 100 && prev - t0 < 2.5 && guard++ < 100000) {
        let cur = this.nowFn();
        while (cur === prev && cur - t0 < 2.5 && guard++ < 100000) cur = this.nowFn();
        const dt = cur - prev;
        prev = cur;
        if (dt > 0) steps.push(dt);
      }
      if (!steps.length) {
        this._timerQuantum = 1;
        return 1;
      }
      const med = medianOf(steps);
      const filtered = steps.filter((d) => d >= 0.5 * med && d <= 1.5 * med);
      let q = filtered.length ? Math.min(...filtered) : Math.min(...steps);
      if (!Number.isFinite(q) || q <= 0) q = 1;
      q = Math.max(0.005, Math.min(1, q));
      this._timerQuantum = 0.001 * Math.round(q / 0.001);
      return this._timerQuantum;
    } catch {
      this._timerQuantum = 1;
      return 1;
    }
  }

  getMaxHzDetectPossible() {
    return 1000 / this.getTimerQuantum() / 2;
  }

  _getUnverifiedInterval() {
    if (this._nMs > 0) return this._sumMs / this._nMs;
    const ds = [];
    if (this._L4 !== null && this._L3 !== null) ds.push(this._L4 - this._L3);
    if (this._L3 !== null && this._L2 !== null) ds.push(this._L3 - this._L2);
    if (this._L2 !== null && this._L1 !== null) ds.push(this._L2 - this._L1);
    if (this._L1 !== null && this._L0 !== null) ds.push(this._L1 - this._L0);
    return ds.length ? medianOf(ds) : 0;
  }

  getUnverifiedFrequency() {
    const iv = this._getUnverifiedInterval();
    return iv > 0 ? 1000 / iv : 0;
  }

  _computeThresholds() {
    const iv = this._getUnverifiedInterval();
    if (iv > 0) this._intervalLP = this._intervalLP ? 0.8 * this._intervalLP + 0.2 * iv : iv;
    const ref = this._intervalLP || iv || this._periodMs || 0;
    const q = this.getTimerQuantum();
    let tight = ref > 0 ? Math.min(this.tightGroupMs, ref * this.tightGroupPerc) : this.tightGroupMs;
    let change = ref > 0 ? Math.min(this.msChange, ref * this.msChangePerc) : this.msChange;
    if (q > 0) {
      if (tight < q) tight = q;
      if (change < q) change = q;
    }
    return { tight, change };
  }

  _decimate() {
    const dNext = [], sNext = [];
    for (let i = 0; i < this._D.length; i += 2) {
      dNext.push(this._D[i]);
      sNext.push(this._S[i]);
    }
    this._D = dNext;
    this._S = sNext;
    this._nSkipBase = 2 * this._nSkipBase + 1;
  }

  _validate() {
    const n = this._D.length;
    if (n < 3 || !this._periodMs) return false;
    let sumX = 0, sumY = 0, sumXX = 0, sumXY = 0, cyc = 0;
    for (let i = 0; i < n; i++) {
      if (i > 0) cyc += Math.round((this._S[i] - this._S[i - 1]) / this._periodMs);
      const y = this._D[i] - this._D[0];
      sumX += cyc;
      sumY += y;
      sumXX += cyc * cyc;
      sumXY += cyc * y;
    }
    const denom = n * sumXX - sumX * sumX;
    if (denom <= 0) return false;
    const slope = (n * sumXY - sumX * sumY) / denom;
    if (!(slope > 0) || slope >= 1000 / this.lowestValidHz) return false;
    const intercept = (sumXX * sumY - sumX * sumXY) / denom;
    this._periodMs = slope;
    const anchor = this._D[0] + intercept;
    const half = slope * 0.5;
    let driftMax = 0, driftMin = 0;
    for (let i = 1; i < n; i++) {
      const r = (((this._D[i] - anchor + half) % slope) + slope) % slope - half;
      if (r < driftMin) driftMin = r;
      if (r > driftMax) driftMax = r;
    }
    if (driftMax - driftMin < half) {
      this._tvsync = anchor + driftMin;
      this._drift = { min: driftMin, max: driftMax };
      this._validated = true;
      return true;
    }
    this.reset('Excessive Hz drift');
    return false;
  }

  /** Record one animation frame timestamp in milliseconds. */
  countCycle(ts) {
    const t = ts ?? this.nowFn();
    this._cycleCount++;
    this._L0 = this._L1;
    this._L1 = this._L2;
    this._L2 = this._L3;
    this._L3 = this._L4;
    this._L4 = t;
    this._seen++;
    if (this._seen < 5) return;

    const d0 = this._L1 - this._L0;
    const d1 = this._L2 - this._L1;
    const d2 = this._L3 - this._L2;
    const d3 = this._L4 - this._L3;
    const span = Math.max(d0, d1, d2, d3) - Math.min(d0, d1, d2, d3);
    const { tight, change } = this._computeThresholds();

    const warmupDone = --this._warmupLeft < 0;
    const skipDone = --this._nSkip < 0;
    if (span < tight && warmupDone && skipDone) {
      const dt4 = (this._L4 - this._L0) / 4;
      if (dt4 > 0 && dt4 < 1000 / this.lowestValidHz) {
        const meanMs = this._nMs > 0 ? this._sumMs / this._nMs : 0;
        const shifted = this._nMs > 10 && Math.abs(dt4 - meanMs) > change;
        this._nChange = shifted ? this._nChange + 1 : 0;
        if (!shifted) {
          this._sumMs += dt4;
          this._nMs++;
          if (!this._periodMs && this._nMs > Math.max(24, Math.round(60 * span))) {
            this._periodMs = this._sumMs / this._nMs;
            const hzInit = 1000 / this._periodMs;
            this._lastHz = hzInit;
            if (!this._firstDetectTs) {
              this._firstDetectHz = hzInit;
              this._firstDetectTs = t;
            }
          }
        }
        if (this._nChange > 20) {
          this.reset(`Change in Hz detected ${meanMs.toFixed(3)} -> ${dt4.toFixed(3)}`);
          return;
        }
        if (this._D.length >= this.maxStore) this._decimate();
        this._D.push(this._L2);
        this._S.push((this._L0 + this._L1 + this._L2 + this._L3 + this._L4) / 5);
        this._nSkip = this._nSkipBase;
        if (this._periodMs && t - this._tUpdate >= this.validateMs) {
          this._tUpdate = t;
          this._validate();
        }
      }
    }
  }

  getCurrentFrequency() {
    if (!this._periodMs) return 0;
    const hz = 1000 / this._periodMs;
    return hz > this.getMaxHzDetectPossible() ? 0 : hz;
  }

  getFilteredHz(now = this.nowFn(), minAge = this.minAgeMs) {
    const hz = this.getCurrentFrequency();
    if (!hz) {
      this._lastHz = 0;
      return 0;
    }
    if (!this._lastHz) {
      this._lastHz = hz;
      this._firstDetectHz = hz;
      this._firstDetectTs = now;
      return minAge <= 0 ? hz : 0;
    }
    this._lastHz = hz;
    return now - this._firstDetectTs >= minAge ? hz : 0;
  }

  getAgeOfDetect(now = this.nowFn()) {
    return this._lastHz ? Math.max(0, now - this._firstDetectTs) : 0;
  }

  getDrift() {
    return this._drift ? { min: this._drift.min, max: this._drift.max } : null;
  }

  getSampleCount() {
    return this._D.length;
  }

  getVsyncOffset(t = this.nowFn()) {
    if (!this._validated || !this._periodMs) return 0;
    return (((t - this._tvsync + 2) % this._periodMs) + this._periodMs) % this._periodMs - 2;
  }

  getScanoutPct(t = this.nowFn()) {
    if (!this._validated || !this._periodMs) return 0;
    let dt = t - this._tvsync;
    while (dt < 0) dt += this._periodMs;
    return (dt % this._periodMs) / this._periodMs;
  }
}

/**
 * Combines frame cadence / stutter classification, refresh-rate locking,
 * input-to-render latency tracking, and WebGL GPU timer query aggregation.
 */
export class SyncJitterMonitor {
  constructor(opts = {}) {
    this.maxHistory = opts.maxHistory ?? 240;
    this.minGoodHz = opts.minGoodHz ?? 48;
    this.fpsMin = opts.fpsMin ?? 15;
    this.fpsRecovery = opts.fpsRecovery ?? 20;
    this.cpuConsumeLimitMs = opts.cpuConsumeLimitMs ?? 700;
    this.syncFailSeconds = opts.syncFailSeconds ?? 12;
    this.hertz = new RefreshRateCalculator(opts);
    this._lagRing = new Float64Array(RING_CAP);
    this._gpuRing = new Float64Array(RING_CAP);
    this._renderRing = new Float64Array(RING_CAP);
    this._inputRing = new Float64Array(RING_CAP);
    this._rDtRing = new Float64Array(RING_CAP);
    this._absPhaseRing = new Float64Array(RING_CAP);
    this._evenRDtRing = new Float64Array(64);
    this._oddRDtRing = new Float64Array(64);
    this._evenPDtRing = new Float64Array(64);
    this._oddPDtRing = new Float64Array(64);
    this._olsX = new Float64Array(120);
    this._olsY = new Float64Array(120);
    this._sortScratch = new Float64Array(256);
    this._histRing = Array.from({ length: this.maxHistory }, () => ({
      t: 0, dt: 0, idealMs: 0, jitterMs: 0, renderMs: 0, gpuMs: null,
      rafLatencyMs: 0, stutter: false, microJerk: false, phaseErrMs: 0, glScale: 1,
    }));
    this._histHead = 0;
    this._histCount = 0;
    this.reset();
  }

  reset(reason = 'Initializing...', hard = true) {
    if (hard) this.hertz.reset(reason);
    this.status = STATUS.SYNCING;
    this.message = reason;
    this.frameCount = 0;
    this.fps = 0;
    this.fpsDecimal = 0;
    this.refreshRate = 0;
    this.refreshDisplayed = 0;
    this.goodSeconds = 0;
    this.syncSeconds = 0;
    this.fpsSync = 0;
    this.frameStart = 0;
    this.prevFrameStart = 0;
    this.lastDt = 0;
    this.idealMs = 16.6667;
    this.jitterMs = 0;
    this.lastRenderMs = 0;
    this.lastRafLatencyMs = 0;
    this.lastInputLatencyMs = null;
    this.lastGpuMs = null;
    this.lastScale = 1;
    this.pendingInputTs = null;
    this.lastSecondTs = 0;
    this.secCount = 0;
    this.frameTimeTotal = 0;
    this.jitterCount = 0;
    this.jitterProblem = 0;
    this.jitterAmountTotal = 0;
    this.jitterMajor = 0;
    this.largeNegCount = 0;
    this.largePosCount = 0;
    this.largeNegTotal = 0;
    this.largePosTotal = 0;
    this.totalStutters = 0;
    this.totalDroppedFrames = 0;
    this.rafSkips = 0;
    this.lateSkips = 0;
    this.gpuSkips = 0;
    this.microJerks = 0;
    this.phaseSlips = 0;
    this.beatActive = false;
    this.eoRafMs = 0;
    this.eoPerfMs = 0;
    this.lastPhaseErrMs = 0;
    this.maxAbsPhaseMs = 0;
    this.medPhaseP95Ms = 0;
    this.maxLagDevMs = 0;
    this.medLagMs = 0;
    this.medGpuMs = null;
    this.medRenderMs = 0;
    this.cleanStreakFrames = 0;
    this.bestCleanStreakFrames = 0;
    this._prevRafTs = 0;
    this._lastRafDt = 0;
    this._lastLagDev = 0;
    this._lastPhaseErr = 0;
    this._lagHead = 0; this._lagCount = 0;
    this._gpuHead = 0; this._gpuCount = 0;
    this._renderHead = 0; this._renderCount = 0;
    this._inputHead = 0; this._inputCount = 0;
    this._rDtHead = 0; this._rDtCount = 0;
    this._absPhaseHead = 0; this._absPhaseCount = 0;
    this._evenRHead = 0; this._evenRCount = 0;
    this._oddRHead = 0; this._oddRCount = 0;
    this._evenPHead = 0; this._evenPCount = 0;
    this._oddPHead = 0; this._oddPCount = 0;
    this._olsHead = 0; this._olsCount = 0; this._olsIdx = 0;
    this._olsLastTs = 0; this._olsPeriod = 0; this._olsIntercept = 0;
    this._histHead = 0; this._histCount = 0;
    this.fpsHistory = [];
    this.cpuHistory = [];
    this.history = [];
    this.stutterEvents = [];
    this._resyncMode = null;
    this._resyncMsg = '';
    this._browserFroze = false;
    this._browserMoved = false;
    this._fastShiftCount = 0;
    this._fastShiftSum = 0;
  }

  _clearOlsPhase() {
    this._olsHead = 0; this._olsCount = 0; this._olsIdx = 0;
    this._olsLastTs = 0; this._olsPeriod = 0; this._olsIntercept = 0;
    this._rDtHead = 0; this._rDtCount = 0;
    this._absPhaseHead = 0; this._absPhaseCount = 0;
    this._evenRHead = 0; this._evenRCount = 0;
    this._oddRHead = 0; this._oddRCount = 0;
    this._evenPHead = 0; this._evenPCount = 0;
    this._oddPHead = 0; this._oddPCount = 0;
    this.beatActive = false;
    this.eoRafMs = 0;
    this.eoPerfMs = 0;
    this.lastPhaseErrMs = 0;
  }

  /** Return OLS-locked display refresh period in ms (or idealMs fallback). */
  lockedPeriodMs() {
    return this._olsPeriod > 0 ? this._olsPeriod : (this.idealMs > 0 ? this.idealMs : 0);
  }

  resync(reason = 'Resynchronizing...', hard = true) {
    this._resyncMode = hard ? 'hard' : 'soft';
    this._resyncMsg = reason;
    this.goodSeconds = 0;
    this.cleanStreakFrames = 0;
    this._prevRafTs = 0;
    this._lastRafDt = 0;
    this._lastLagDev = 0;
    this._clearOlsPhase();
    this._fastShiftCount = 0;
    this._fastShiftSum = 0;
    this.status = STATUS.SYNCING;
    this.message = reason;
    if (hard) this.hertz.reset(reason);
    else this.hertz.ignoreNextCycle(2);
  }

  onResize() {
    this._browserMoved = true;
    this.resync('Window resize detected, resynchronizing...', true);
  }

  onVisibilityChange(hidden) {
    if (hidden) {
      this._browserFroze = true;
      this.resync('Tab hidden, paused sync...', true);
    } else {
      this.resync('Tab visible, resynchronizing...', true);
    }
  }

  /** Record user input timestamp for next-frame input-to-render latency measurement. */
  recordInput(eventTs, now = performance.now()) {
    if (Number.isFinite(eventTs) && eventTs > 0 && now >= eventTs && now - eventTs < 500) {
      this.pendingInputTs = eventTs;
    } else {
      this.pendingInputTs = now;
    }
  }

  /** Mark start of animation callback; captures frame delta, OLS VSYNC phase, and rAF/input queue latency. */
  beginFrame(now, rafTs = now) {
    this.prevFrameStart = this.frameStart;
    this.frameStart = now;
    this.lastDt = this.prevFrameStart > 0 ? Math.max(0, now - this.prevFrameStart) : 0;
    const validRaf = Number.isFinite(rafTs) && rafTs > 0;
    this._lastRafDt = validRaf && this._prevRafTs > 0 ? Math.max(0, rafTs - this._prevRafTs) : this.lastDt;
    if (validRaf) this._prevRafTs = rafTs;
    const ts = validRaf ? rafTs : now;

    // Sliding OLS VSYNC regression + phase residual
    const rDt = this._lastRafDt;
    if (rDt > 0 && rDt < 200) {
      [this._rDtHead, this._rDtCount] = ringPush(this._rDtRing, this._rDtHead, this._rDtCount, rDt);
    }
    let phaseErr = 0;
    if (this._olsCount === 0) {
      this._olsIdx = 0;
      this._olsLastTs = ts;
      this._olsX[0] = 0;
      this._olsY[0] = ts;
      this._olsHead = 1 % 120;
      this._olsCount = 1;
    } else {
      const gap = ts - this._olsLastTs;
      const seedT = this._olsPeriod > 0 ? this._olsPeriod : (this.idealMs > 0 ? this.idealMs : (rDt > 2 && rDt < 100 ? rDt : 0));
      if (gap > 250 || gap <= 0) {
        this._clearOlsPhase();
        this._olsIdx = 0;
        this._olsLastTs = ts;
        this._olsX[0] = 0;
        this._olsY[0] = ts;
        this._olsHead = 1 % 120;
        this._olsCount = 1;
      } else if (seedT > 0) {
        const step = Math.max(1, Math.round(gap / seedT));
        this._olsIdx += step;
        this._olsLastTs = ts;
        if (this._olsPeriod > 0 && this._olsCount >= 24) {
          phaseErr = ts - (this._olsIntercept + this._olsIdx * this._olsPeriod);
          [this._absPhaseHead, this._absPhaseCount] = ringPush(
            this._absPhaseRing, this._absPhaseHead, this._absPhaseCount, Math.abs(phaseErr),
          );
        }
        this._olsX[this._olsHead] = this._olsIdx;
        this._olsY[this._olsHead] = ts;
        this._olsHead = (this._olsHead + 1) % 120;
        if (this._olsCount < 120) this._olsCount++;
        if (this._olsCount >= 16) {
          let sx = 0, sy = 0;
          const n = this._olsCount;
          const ox = this._olsX;
          const oy = this._olsY;
          const base = ox[0], baseY = oy[0];
          for (let i = 0; i < n; i++) { sx += ox[i] - base; sy += oy[i] - baseY; }
          const mx = sx / n, my = sy / n;
          let sxx = 0, sxy = 0;
          for (let i = 0; i < n; i++) {
            const dx = (ox[i] - base) - mx;
            const dy = (oy[i] - baseY) - my;
            sxx += dx * dx;
            sxy += dx * dy;
          }
          if (sxx > 0) {
            const slope = sxy / sxx;
            if (slope >= 2 && slope <= 100) {
              this._olsPeriod = slope;
              this._olsIntercept = (baseY + my) - slope * (base + mx);
            }
          }
        }
      }
    }
    this._lastPhaseErr = phaseErr;
    this.lastPhaseErrMs = phaseErr;

    const rafLat = validRaf && now >= rafTs && now - rafTs < 250 ? now - rafTs : 0;
    this.lastRafLatencyMs = rafLat;
    const medLag = this._lagCount >= 12
      ? ((this.frameCount & 7) === 0 || this._lagCount <= 16
        ? ringPct(this._lagRing, this._lagHead, this._lagCount, 0.5, this._sortScratch)
        : this.medLagMs)
      : rafLat;
    this.medLagMs = medLag;
    const lagDev = this._lagCount >= 16 ? rafLat - medLag : 0;
    this._lastLagDev = lagDev;
    if (this._lagCount >= 16 && lagDev > this.maxLagDevMs) this.maxLagDevMs = lagDev;
    [this._lagHead, this._lagCount] = ringPush(this._lagRing, this._lagHead, this._lagCount, rafLat);
    if (this.pendingInputTs !== null) {
      const il = now - this.pendingInputTs;
      this.pendingInputTs = null;
      if (il >= 0 && il < 500) {
        this.lastInputLatencyMs = il;
        [this._inputHead, this._inputCount] = ringPush(this._inputRing, this._inputHead, this._inputCount, il);
      }
    }
  }

  _preferredLookbehind(hz) {
    if (STANDARD_HZ.has(hz)) return 2;
    return hz < 58 || hz > 250 ? 5 : 3;
  }

  _varianceOfFPS(lookbehind) {
    const n = Math.min(lookbehind, this.fpsHistory.length);
    if (!n) return 999;
    let lo = Infinity, hi = -Infinity;
    for (let i = this.fpsHistory.length - n; i < this.fpsHistory.length; i++) {
      const v = this.fpsHistory[i];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return hi - lo;
  }

  _avgCpu(n) {
    if (!this.cpuHistory.length) return 0;
    const k = Math.min(n, this.cpuHistory.length);
    let sum = 0;
    for (let i = this.cpuHistory.length - k; i < this.cpuHistory.length; i++) sum += this.cpuHistory[i];
    return sum / k;
  }

  _isSyncingOrError() {
    return this.status === STATUS.SYNCING
      || this.status === STATUS.SYNCING_MORE
      || this.status === STATUS.SYNCFAIL
      || this.status === STATUS.PERFORMANCE
      || this.status === STATUS.HIGH_CPU;
  }

  /** Finish frame timing, evaluate jitter/stutter state, and run 1-second VSYNC verification. */
  endFrame(nowEnd, { gpuSamples = [], glScale = 1 } = {}) {
    this.frameCount++;
    this.lastScale = glScale;
    let maxNewGpu = 0;
    for (let i = 0; i < gpuSamples.length; i++) {
      const g = gpuSamples[i];
      if (Number.isFinite(g) && g > 0 && g < 500) {
        this.lastGpuMs = g;
        if (g > maxNewGpu) maxNewGpu = g;
        [this._gpuHead, this._gpuCount] = ringPush(this._gpuRing, this._gpuHead, this._gpuCount, g);
      }
    }
    if (maxNewGpu > 0 && this._gpuCount > 0) {
      this.medGpuMs = ringPct(this._gpuRing, this._gpuHead, this._gpuCount, 0.5, this._sortScratch);
    }

    const renderMs = Math.max(0, nowEnd - this.frameStart);
    this.lastRenderMs = renderMs;
    [this._renderHead, this._renderCount] = ringPush(this._renderRing, this._renderHead, this._renderCount, renderMs);
    if ((this.frameCount & 7) === 0 || this._renderCount <= 16) {
      this.medRenderMs = ringPct(this._renderRing, this._renderHead, this._renderCount, 0.5, this._sortScratch) ?? renderMs;
    }
    this.frameTimeTotal += renderMs;

    const dt = this.lastDt;
    const olsHz = this.hertz.getCurrentFrequency();
    const unverifiedHz = this.hertz.getUnverifiedFrequency();
    const estHz = olsHz > 0 ? olsHz : (this.fpsDecimal > 1 ? this.fpsDecimal : unverifiedHz);
    const idealMs = estHz > 0 ? 1000 / estHz : 16.6667;
    this.idealMs = idealMs;

    // Even/odd parity separation (beat detection) and micro-jerk evaluation
    const rDt = this._lastRafDt;
    if (rDt > 0 && idealMs > 0 && rDt < idealMs * 1.45) {
      if ((this.frameCount & 1) === 0) {
        [this._evenRHead, this._evenRCount] = ringPush(this._evenRDtRing, this._evenRHead, this._evenRCount, rDt);
        if (dt > 0 && dt < idealMs * 1.45) {
          [this._evenPHead, this._evenPCount] = ringPush(this._evenPDtRing, this._evenPHead, this._evenPCount, dt);
        }
      } else {
        [this._oddRHead, this._oddRCount] = ringPush(this._oddRDtRing, this._oddRHead, this._oddRCount, rDt);
        if (dt > 0 && dt < idealMs * 1.45) {
          [this._oddPHead, this._oddPCount] = ringPush(this._oddPDtRing, this._oddPHead, this._oddPCount, dt);
        }
      }
    }
    if ((this.frameCount & 15) === 0) {
      if (this._evenRCount >= 4 && this._oddRCount >= 4) {
        const er = ringPct(this._evenRDtRing, this._evenRHead, this._evenRCount, 0.5, this._sortScratch) ?? 0;
        const or = ringPct(this._oddRDtRing, this._oddRHead, this._oddRCount, 0.5, this._sortScratch) ?? 0;
        this.eoRafMs = Math.abs(er - or);
      }
      if (this._evenPCount >= 4 && this._oddPCount >= 4) {
        const ep = ringPct(this._evenPDtRing, this._evenPHead, this._evenPCount, 0.5, this._sortScratch) ?? 0;
        const op = ringPct(this._oddPDtRing, this._oddPHead, this._oddPCount, 0.5, this._sortScratch) ?? 0;
        this.eoPerfMs = Math.abs(ep - op);
      }
      this.beatActive = this.eoRafMs > 0.85 || this.eoPerfMs > 0.85;
      if (this._absPhaseCount > 0) {
        this.medPhaseP95Ms = ringPct(this._absPhaseRing, this._absPhaseHead, this._absPhaseCount, 0.95, this._sortScratch) ?? 0;
      }
    }

    const jitterMs = dt > 0 && estHz > 0 ? dt - idealMs : 0;
    this.jitterMs = jitterMs;
    if (estHz > 0 && Math.abs(jitterMs) >= 1) {
      if (jitterMs < 0) { this.largeNegCount++; this.largeNegTotal += -jitterMs; }
      else { this.largePosCount++; this.largePosTotal += jitterMs; }
    }

    let isStutter = false;
    const paused = (this.fps > 0 && this.fps <= this.fpsMin && this.frameCount > 30 && dt > 250)
      || (dt > 0 && Math.abs(dt - idealMs) > 200)
      || (this.lastSecondTs > 0 && this.frameStart - this.lastSecondTs >= 1500);

    if (dt > 0 && estHz > 0 && dt < idealMs * 0.65 && dt >= 1) {
      const avgFast = this._fastShiftCount > 0 ? this._fastShiftSum / this._fastShiftCount : dt;
      if (Math.abs(dt - avgFast) <= Math.max(2.5, avgFast * 0.25)) {
        this._fastShiftCount++;
        this._fastShiftSum += dt;
      } else {
        this._fastShiftCount = 1;
        this._fastShiftSum = dt;
      }
      if (this._fastShiftCount >= 12 && 1000 / (this._fastShiftSum / this._fastShiftCount) >= this.minGoodHz) {
        this.reset('Framerate changed, resynchronizing...', true);
        return;
      }
    } else {
      this._fastShiftCount = 0;
      this._fastShiftSum = 0;
    }

    // 3-signal R/L/G skip detector (rAF gap, late commit/lag spike, Metal GPU overrun)
    const detectActive = this.frameCount > 30 && this.fps > 0 && estHz > 0 && !paused && !(this._fastShiftCount > 0);
    const isRafSkip = detectActive && rDt > idealMs * 1.38;
    const isLateSkip = detectActive && !isRafSkip && (
      this._lastLagDev > Math.max(3.5, idealMs * 0.42)
      || dt > idealMs * 1.42
      || (dt > 0 && dt < idealMs * 0.55)
    );
    const isGpuSkip = detectActive && maxNewGpu > idealMs * 0.80;
    if (isRafSkip) this.rafSkips++;
    if (isLateSkip) this.lateSkips++;
    if (isGpuSkip) this.gpuSkips++;
    if (detectActive) {
      if (isRafSkip || isLateSkip || isGpuSkip) {
        this.cleanStreakFrames = 0;
      } else {
        this.cleanStreakFrames++;
        if (this.cleanStreakFrames > this.bestCleanStreakFrames) {
          this.bestCleanStreakFrames = this.cleanStreakFrames;
        }
      }
    }

    if (paused && this.frameCount > 2) {
      if (!this._browserFroze || !this._browserMoved) {
        this._browserFroze = true;
        this.resync('Browser pause detected, resynchronizing...', true);
      }
    } else if (dt > 0 && this.fps > 0 && estHz > 0 && Math.abs(jitterMs) > idealMs * 0.5 && !(this._fastShiftCount > 0)) {
      isStutter = true;
      const isFaster = dt < idealMs;
      const ratio = Math.abs(jitterMs) / idealMs;
      const missed = isFaster ? 0 : Math.max(1, Math.round(dt / idealMs) - 1);
      this.jitterAmountTotal += ratio;
      if (ratio > 1) this.jitterMajor += ratio;
      this.jitterCount++;
      this.totalStutters++;
      this.totalDroppedFrames += missed;
      this.jitterProblem++;
      this.goodSeconds = 0;
      if (!isFaster) this.hertz.ignoreNextCycle(1);
      this.stutterEvents.push({ t: this.frameStart, dt, idealMs, jitterMs, missed });
      if (this.stutterEvents.length > 20) this.stutterEvents.shift();

      if (!this._isSyncingOrError() && !this._resyncMode) {
        if (this.jitterProblem <= 10 && this.jitterCount <= 10 && ratio <= 1 && this.jitterAmountTotal / this.jitterCount < 1) {
          this.status = STATUS.STUTTER_CAUTION;
          this.message = `Performance warning (${this.jitterCount})`;
        } else if (this.jitterCount <= 10 && this.jitterProblem <= 10) {
          this.status = STATUS.STUTTER_DETECTED;
          this.message = `Stutter detected (${this.totalStutters})`;
        } else {
          this.status = STATUS.STUTTER_MAJOR;
          this.message = `Major stuttering (${this.totalStutters})`;
        }
      }
    } else if (this.jitterProblem > 0) {
      this.jitterProblem--;
    }

    const olsT = this._olsPeriod > 0 ? this._olsPeriod : idealMs;
    const hasOls = this._olsPeriod > 0 && this._olsCount >= 24;
    if (detectActive && hasOls) {
      const absPh = Math.abs(this._lastPhaseErr);
      if (absPh > this.maxAbsPhaseMs) this.maxAbsPhaseMs = absPh;
    }
    const rDtThresh = Math.max(1.65, olsT * 0.20);
    const pDtThresh = Math.max(2.5, olsT * 0.30);
    const phaseThresh = Math.max(1.35, olsT * 0.16);
    const isPhaseSlip = detectActive && hasOls && Math.abs(this._lastPhaseErr) > phaseThresh;
    const isIntervalJerk = detectActive && !isStutter && (
      (rDt > 0 && Math.abs(rDt - olsT) > rDtThresh)
      || (dt > 0 && Math.abs(dt - olsT) > pDtThresh)
      || (this._lastLagDev > Math.max(2.6, olsT * 0.31))
    );
    const isBeatJerk = detectActive && !isStutter && this.beatActive && (
      (rDt > 0 && Math.abs(rDt - olsT) > 0.65)
      || (dt > 0 && Math.abs(dt - olsT) > 0.75)
    );
    const isMicroJerk = isPhaseSlip || isIntervalJerk || isBeatJerk;
    if (isPhaseSlip) this.phaseSlips++;
    if (isMicroJerk) this.microJerks++;

    if (!paused) this.hertz.countCycle(this.frameStart);

    const entry = this._histRing[this._histHead];
    entry.t = this.frameStart;
    entry.dt = dt;
    entry.idealMs = idealMs;
    entry.jitterMs = jitterMs;
    entry.renderMs = renderMs;
    entry.gpuMs = this.lastGpuMs;
    entry.rafLatencyMs = this.lastRafLatencyMs;
    entry.stutter = isStutter;
    entry.microJerk = isMicroJerk;
    entry.phaseErrMs = this._lastPhaseErr;
    entry.glScale = glScale;
    this._histHead = (this._histHead + 1) % this.maxHistory;
    if (this._histCount < this.maxHistory) this._histCount++;

    if (this._resyncMode) {
      const hard = this._resyncMode === 'hard';
      this._resyncMode = null;
      this.syncSeconds = 0;
      this.status = STATUS.SYNCING;
      if (this._resyncMsg) this.message = this._resyncMsg;
      if (hard) {
        this.fpsSync = 0;
        this.secCount = 0;
        this.lastSecondTs = this.frameStart;
        this.jitterCount = 0;
        this.jitterProblem = 0;
        this.jitterAmountTotal = 0;
        this.jitterMajor = 0;
        this.largeNegCount = this.largePosCount = 0;
        this.largeNegTotal = this.largePosTotal = 0;
        this.frameTimeTotal = 0;
        return;
      }
    }

    if (this.lastSecondTs === 0) {
      this.lastSecondTs = this.frameStart;
      this.secCount = 1;
      return;
    }

    this.secCount++;
    const elapsed = this.frameStart - this.lastSecondTs;
    if (elapsed >= 1000) {
      const measuredFps = this.secCount * (1000 / elapsed);
      this.fpsDecimal = measuredFps;
      this.fps = Math.round(measuredFps);
      this.fpsHistory.push(0 | this.fps);
      this.cpuHistory.push(Math.round(this.frameTimeTotal));
      if (this.fpsHistory.length > 30) this.fpsHistory.shift();
      if (this.cpuHistory.length > 30) this.cpuHistory.shift();

      this.fpsSync++;
      this.syncSeconds++;
      const avgNeg = this.largeNegCount > 0 ? this.largeNegTotal / this.largeNegCount : 0;
      const avgPos = this.largePosCount > 0 ? this.largePosTotal / this.largePosCount : 0;

      let canLock = this.jitterCount === 0 && measuredFps >= this.fpsMin;
      if (avgPos > 1.5 && 3 * avgPos < avgNeg) {
        canLock = false;
        this.resync('Unusual stuttering detected, resynchronizing...', false);
      } else if ((this.jitterCount === 0 && this.refreshDisplayed > 0 && Math.abs(this.refreshDisplayed - Math.round(measuredFps)) >= 2)
        || (this.refreshDisplayed > 0 && measuredFps >= this.minGoodHz && Math.abs(this.refreshDisplayed - Math.round(measuredFps)) >= Math.max(6, Math.round(this.refreshDisplayed * 0.2)))) {
        canLock = false;
        this.refreshDisplayed = 0;
        this.reset('Framerate changed, resynchronizing...', true);
      } else if (this._avgCpu(3) > this.cpuConsumeLimitMs) {
        canLock = false;
        this.status = STATUS.HIGH_CPU;
        this.message = 'High CPU frame render time';
      } else if (this.fps < this.fpsMin && !this._browserFroze) {
        canLock = false;
        this.status = STATUS.PERFORMANCE;
        this.message = 'Low frame rate (<15 FPS)';
      } else if (this.status === STATUS.PERFORMANCE && this.fps <= this.fpsRecovery) {
        canLock = false;
      } else if ((this.status === STATUS.SYNCING || this.status === STATUS.SYNCING_MORE) && this.syncSeconds > this.syncFailSeconds) {
        canLock = false;
        this.status = STATUS.SYNCFAIL;
        this.message = this.fps < 48 ? 'Low framerate or unstable VSYNC' : 'Unable to lock VSYNC';
      }

      if (canLock) {
        const olsNow = this.hertz.getFilteredHz(this.frameStart, 200);
        this.refreshRate = Math.round(olsNow > 0 ? olsNow : measuredFps);
        this.goodSeconds++;
        const lookbehind = this._preferredLookbehind(this.refreshRate);
        if (this.goodSeconds >= lookbehind && this._varianceOfFPS(lookbehind) <= 1) {
          this._browserMoved = false;
          this._browserFroze = false;
          this.refreshDisplayed = this.refreshRate;
          this.status = STATUS.GOOD;
          this.message = 'VSYNC locked';
        }
      } else {
        this.goodSeconds = 0;
      }

      this.lastSecondTs = this.frameStart;
      this.secCount = 0;
      this.jitterMajor = 0;
      this.jitterCount = 0;
      this.jitterAmountTotal = 0;
      this.largeNegCount = this.largePosCount = 0;
      this.largeNegTotal = this.largePosTotal = 0;
      this.frameTimeTotal = 0;
    }
  }

  /** Return immutable snapshot of current refresh-rate, stutter, micro-jerk, latency, and GPU metrics. */
  snapshot() {
    const now = this.frameStart || this.hertz.nowFn();
    const filteredHz = this.hertz.getFilteredHz(now, this.hertz.minAgeMs);
    const hz = filteredHz > 0 ? filteredHz : this.hertz.getCurrentFrequency();
    const hLen = this._histCount;
    const cap = this.maxHistory;
    const base = this._histCount < cap ? 0 : this._histHead;
    if (this.history.length !== hLen) this.history.length = hLen;
    let jCount = 0;
    let jMax = 0;
    const jStart = Math.max(0, hLen - 120);
    for (let i = 0; i < hLen; i++) {
      const f = this._histRing[(base + i) % cap];
      this.history[i] = f;
      if (i >= jStart && f.dt > 0) {
        const aj = Math.abs(f.jitterMs);
        if (aj > jMax) jMax = aj;
        if (jCount < this._sortScratch.length) {
          let k = jCount - 1;
          while (k >= 0 && this._sortScratch[k] > aj) {
            this._sortScratch[k + 1] = this._sortScratch[k];
            k--;
          }
          this._sortScratch[k + 1] = aj;
          jCount++;
        }
      }
    }
    const jP95 = jCount > 0 ? this._sortScratch[Math.min(jCount - 1, Math.floor((jCount - 1) * 0.95))] : 0;
    const estHz = hz > 0 ? hz : (this.fpsDecimal > 1 ? this.fpsDecimal : 0);
    const phaseP95Ms = ringPct(this._absPhaseRing, this._absPhaseHead, this._absPhaseCount, 0.95, this._sortScratch) ?? this.medPhaseP95Ms;
    const renderP50Ms = ringPct(this._renderRing, this._renderHead, this._renderCount, 0.5, this._sortScratch) ?? 0;
    const rafLatencyP50Ms = ringPct(this._lagRing, this._lagHead, this._lagCount, 0.5, this._sortScratch) ?? 0;
    this.medRenderMs = renderP50Ms;
    this.medLagMs = rafLatencyP50Ms;
    return {
      status: this.status,
      message: this.message,
      hz,
      hzDisplay: hz > 0 ? `${hz.toFixed(4)} Hz` : 'Calculating…',
      unverifiedHz: this.hertz.getUnverifiedFrequency(),
      refreshDisplayed: this.refreshDisplayed,
      fps: this.fps,
      fpsDecimal: this.fpsDecimal,
      idealMs: this.idealMs,
      olsPeriodMs: this._olsPeriod,
      dtMs: this.lastDt,
      jitterMs: this.jitterMs,
      jitterP95Ms: jP95,
      jitterMaxMs: jMax,
      stutters: this.totalStutters,
      droppedFrames: this.totalDroppedFrames,
      microJerks: this.microJerks,
      phaseSlips: this.phaseSlips,
      beatActive: this.beatActive,
      eoRafMs: this.eoRafMs,
      eoPerfMs: this.eoPerfMs,
      phaseErrMs: this.lastPhaseErrMs,
      phaseP95Ms,
      maxAbsPhaseMs: this.maxAbsPhaseMs,
      rafSkips: this.rafSkips,
      lateSkips: this.lateSkips,
      gpuSkips: this.gpuSkips,
      medLagMs: this.medLagMs,
      maxLagDevMs: this.maxLagDevMs,
      cleanStreakSec: estHz > 0 ? this.cleanStreakFrames / estHz : 0,
      bestCleanStreakSec: estHz > 0 ? this.bestCleanStreakFrames / estHz : 0,
      goodSeconds: this.goodSeconds,
      renderMs: this.lastRenderMs,
      renderP50Ms,
      renderP95Ms: ringPct(this._renderRing, this._renderHead, this._renderCount, 0.95, this._sortScratch) ?? 0,
      rafLatencyMs: this.lastRafLatencyMs,
      rafLatencyP50Ms,
      inputLatencyMs: this.lastInputLatencyMs,
      inputLatencyP95Ms: ringPct(this._inputRing, this._inputHead, this._inputCount, 0.95, this._sortScratch),
      gpuMs: this.lastGpuMs,
      gpuP50Ms: ringPct(this._gpuRing, this._gpuHead, this._gpuCount, 0.5, this._sortScratch),
      gpuP95Ms: ringPct(this._gpuRing, this._gpuHead, this._gpuCount, 0.95, this._sortScratch),
      glScale: this.lastScale,
      drift: this.hertz.getDrift(),
      samples: this.hertz.getSampleCount(),
      frameCount: this.frameCount,
      history: this.history,
    };
  }
}

const graphCache = new WeakMap();
const hudBuf = new Uint8Array(128);
const hudNumBuf = new Uint8Array(24);

function writeAscii(dst, pos, str) {
  for (let i = 0; i < str.length && pos < dst.length; i++) dst[pos++] = str.charCodeAt(i);
  return pos;
}

function writeFixed(dst, pos, val, decimals) {
  if (!(val >= 0 && val < 1e7)) {
    if (pos < dst.length) dst[pos++] = 45;
    return pos;
  }
  let mult = 1;
  for (let i = 0; i < decimals; i++) mult *= 10;
  let n = Math.round(val * mult);
  let len = 0;
  do {
    hudNumBuf[len++] = 48 + (n % 10);
    n = (n / 10) | 0;
    if (decimals > 0 && len === decimals) hudNumBuf[len++] = 46;
  } while ((n > 0 || (decimals > 0 && len <= decimals + 1)) && len < hudNumBuf.length);
  for (let i = len - 1; i >= 0 && pos < dst.length; i--) dst[pos++] = hudNumBuf[i];
  return pos;
}

/**
 * The graph's one line of numbers, written into `dst` as ASCII (no string is made: it is drawn every quarter second
 * while the page runs); the count of bytes written. It is the live readout while Zero-DOM is on, when the cards
 * above it stand still.
 *   wide:   120.00Hz  DT 8.33ms  LAG 0.4ms  JS 0.3ms  DROP 0  SK 0 M0 0R/0L/0G
 *   narrow: 120.00Hz D8.3 L0.4 J0.3 DR0 S0 M0 0R/0L/0G
 * DROP (DR): the frames dropped, monitor.totalDroppedFrames: the refreshes the page got no frame on, summed over the
 * stutters SK (S) counts (his note of Wed 2 Dec 2026: "instrument the two features, two handles to have a count of
 * dropped frames", to read in Safari). M: the small jerks. R/L/G: frames late by the frame clock, by the page, by the GPU.
 */
export function writeHudLine(dst, monitor, hzNow, narrow) {
  let pos = 0;
  if (hzNow > 0) {
    pos = writeFixed(dst, pos, hzNow, 2);
    pos = writeAscii(dst, pos, 'Hz');
  } else {
    pos = writeAscii(dst, pos, 'SYNC');
  }
  pos = writeAscii(dst, pos, narrow ? ' D' : '  DT ');
  pos = writeFixed(dst, pos, monitor.lastDt, narrow ? 1 : 2);
  pos = writeAscii(dst, pos, narrow ? ' L' : 'ms  LAG ');
  pos = writeFixed(dst, pos, monitor.medLagMs, 1);
  if (monitor.medGpuMs !== null) {
    pos = writeAscii(dst, pos, narrow ? ' G' : 'ms  GPU ');
    pos = writeFixed(dst, pos, monitor.medGpuMs, 1);
  } else {
    pos = writeAscii(dst, pos, narrow ? ' J' : 'ms  JS ');
    pos = writeFixed(dst, pos, monitor.medRenderMs, 1);
  }
  pos = writeAscii(dst, pos, narrow ? ' DR' : 'ms  DROP ');
  pos = writeFixed(dst, pos, monitor.totalDroppedFrames, 0);
  pos = writeAscii(dst, pos, narrow ? ' S' : '  SK ');
  pos = writeFixed(dst, pos, monitor.totalStutters, 0);
  pos = writeAscii(dst, pos, ' M');
  pos = writeFixed(dst, pos, monitor.microJerks, 0);
  pos = writeAscii(dst, pos, ' ');
  pos = writeFixed(dst, pos, monitor.rafSkips, 0);
  pos = writeAscii(dst, pos, 'R/');
  pos = writeFixed(dst, pos, monitor.lateSkips, 0);
  pos = writeAscii(dst, pos, 'L/');
  pos = writeFixed(dst, pos, monitor.gpuSkips, 0);
  pos = writeAscii(dst, pos, 'G');
  return pos;
}

function makeScratchCanvas(w, h) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

function ensureGraphState(canvas, W, H, dpr, dark, ideal, hasHud) {
  let st = graphCache.get(canvas);
  if (!st) {
    st = { atlas: null, atlasDpr: 0, atlasDark: null, cellW: 7, cellH: 13, bg: null, bgKey: '' };
    graphCache.set(canvas, st);
  }
  if (!st.atlas || st.atlasDpr !== dpr || st.atlasDark !== dark) {
    const fontPx = Math.max(10, Math.round(10.5 * dpr));
    const cW = Math.ceil(fontPx * 0.63);
    const cH = Math.ceil(fontPx * 1.32);
    const cols = 16, rows = 6;
    const pals = dark
      ? ['#e8edf5', '#94a3b8', '#52d287', '#f0a830', '#ff5c5c']
      : ['#161b22', '#5b6470', '#168a4c', '#b45309', '#d62828'];
    const ac = makeScratchCanvas(cols * cW, rows * cH * pals.length);
    if (ac) {
      const actx = ac.getContext('2d');
      actx.font = `700 ${fontPx}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      actx.textBaseline = 'top';
      const yPad = Math.max(1, Math.floor((cH - fontPx) * 0.5));
      for (let p = 0; p < pals.length; p++) {
        actx.fillStyle = pals[p];
        const yOff = p * rows * cH;
        for (let code = 32; code <= 126; code++) {
          const idx = code - 32;
          actx.fillText(String.fromCharCode(code), (idx & 15) * cW + 1, yOff + (idx >> 4) * cH + yPad);
        }
      }
      st.atlas = ac;
      st.atlasDpr = dpr;
      st.atlasDark = dark;
      st.cellW = cW;
      st.cellH = cH;
    }
  }
  const idealBucket = Math.round(ideal * 10);
  const bgKey = `${W}x${H}@${dpr}:${dark ? 1 : 0}:${idealBucket}:${hasHud ? 1 : 0}`;
  if (!st.bg || st.bgKey !== bgKey) {
    const wPx = Math.round(W * dpr), hPx = Math.round(H * dpr);
    const bg = makeScratchCanvas(wPx, hPx);
    if (bg) {
      const b = bg.getContext('2d');
      b.setTransform(dpr, 0, 0, dpr, 0, 0);
      b.clearRect(0, 0, W, H);
      const hudH = hasHud ? 19 : 0;
      if (hasHud) {
        b.fillStyle = dark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.03)';
        b.fillRect(0, 0, W, hudH);
        b.fillStyle = dark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.10)';
        b.fillRect(0, hudH - 1, W, 1);
      }
      const gTop = hudH + 2;
      const gBot = H - 2;
      const yMax = Math.max(ideal * 2.4, 36);
      const yOf = (ms) => gBot - (Math.min(ms, yMax) / yMax) * Math.max(8, gBot - gTop);

      b.lineWidth = 1;
      b.setLineDash([3, 3]);
      b.strokeStyle = dark ? 'rgba(240, 168, 48, 0.35)' : 'rgba(180, 110, 0, 0.28)';
      for (const bound of [0.5 * ideal, 1.5 * ideal]) {
        const y = Math.round(yOf(bound)) + 0.5;
        b.beginPath();
        b.moveTo(0, y);
        b.lineTo(W, y);
        b.stroke();
      }
      b.setLineDash([]);
      b.strokeStyle = dark ? 'rgba(72, 200, 120, 0.45)' : 'rgba(20, 130, 70, 0.35)';
      const yIdeal = Math.round(yOf(ideal)) + 0.5;
      b.beginPath();
      b.moveTo(0, yIdeal);
      b.lineTo(W, yIdeal);
      b.stroke();

      b.font = '10px -apple-system, BlinkMacSystemFont, system-ui, monospace';
      b.fillStyle = dark ? 'rgba(235, 240, 245, 0.65)' : 'rgba(30, 35, 45, 0.6)';
      b.textBaseline = 'top';
      b.fillText(`${yMax.toFixed(0)} ms`, 4, gTop);
      b.textBaseline = 'bottom';
      b.fillText(`${ideal.toFixed(1)} ms target`, 4, H - 1);

      st.bg = bg;
      st.bgKey = bgKey;
    }
  }
  return st;
}

/**
 * How wide a letter of a line of `len` letters is drawn, where a letter is `cell` wide and the line has `room`: its
 * own width while the line fits, and narrower when it does not, so that the line is never cut (on a phone the counts
 * at its end were, once the dropped frames were written into it).
 */
export const fitAdvance = (cell, len, room) => (len > 0 && room > 0 && len * cell > room ? room / len : cell);

function drawAtlasBuf(ctx, st, buf, len, x, y, pal, dpr, room = Infinity) {
  if (!st || !st.atlas) return;
  const cwPx = st.cellW, chPx = st.cellH;
  const cwCss = fitAdvance(cwPx / dpr, len, room), chCss = chPx / dpr;
  const yOff = pal * 6 * chPx;
  let cx = x;
  for (let i = 0; i < len; i++) {
    const code = buf[i];
    if (code > 32 && code <= 126) {
      const idx = code - 32;
      ctx.drawImage(st.atlas, (idx & 15) * cwPx, yOff + (idx >> 4) * chPx, cwPx, chPx, cx, y, cwCss, chCss);
    }
    cx += cwCss;
  }
}

/** Render live scrolling frame-interval, jitter threshold, GPU time, and CPU render sparkline. */
export function drawJitterGraph(canvas, monitor, dark, cachedSize = null) {
  if (!canvas || !monitor) return;
  const rect = cachedSize && cachedSize.w > 0 && cachedSize.h > 0 ? null : canvas.getBoundingClientRect();
  const W = Math.max(120, Math.round(rect ? (rect.width || canvas.clientWidth || 320) : cachedSize.w));
  const H = Math.max(52, Math.round(rect ? (rect.height || canvas.clientHeight || 68) : cachedSize.h));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const wPx = Math.round(W * dpr), hPx = Math.round(H * dpr);
  if (canvas.width !== wPx || canvas.height !== hPx) {
    canvas.width = wPx;
    canvas.height = hPx;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const canCache = typeof ctx.drawImage === 'function'
    && (typeof OffscreenCanvas === 'function' || (typeof document !== 'undefined' && !!document.createElement));
  const hasHud = canCache && H >= 78;
  const hudH = hasHud ? 19 : 0;
  const gTop = hudH + 2;
  const gBot = H - 2;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const hist = monitor._histRing;
  const n = monitor._histCount;
  const cap = monitor.maxHistory;
  const hBase = n < cap ? 0 : monitor._histHead;
  const ideal = monitor.idealMs > 0 ? monitor.idealMs : 16.6667;
  const yMax = Math.max(ideal * 2.4, 36);
  const yOf = (ms) => gBot - (Math.min(ms, yMax) / yMax) * Math.max(8, gBot - gTop);

  let st = null;
  if (canCache) {
    st = ensureGraphState(canvas, W, H, dpr, dark, ideal, hasHud);
  }
  if (st && st.bg) {
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(st.bg, 0, 0, W, H);
  } else {
    ctx.clearRect(0, 0, W, H);
    // Background guide lines: target idealMs (green) and ±50% stutter thresholds (amber dashed)
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = dark ? 'rgba(240, 168, 48, 0.35)' : 'rgba(180, 110, 0, 0.28)';
    for (const bound of [0.5 * ideal, 1.5 * ideal]) {
      const y = Math.round(yOf(bound)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = dark ? 'rgba(72, 200, 120, 0.45)' : 'rgba(20, 130, 70, 0.35)';
    const yIdeal = Math.round(yOf(ideal)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, yIdeal);
    ctx.lineTo(W, yIdeal);
    ctx.stroke();

    ctx.font = '10px -apple-system, BlinkMacSystemFont, system-ui, monospace';
    ctx.fillStyle = dark ? 'rgba(235, 240, 245, 0.65)' : 'rgba(30, 35, 45, 0.6)';
    ctx.textBaseline = 'top';
    ctx.fillText(`${yMax.toFixed(0)} ms`, 4, gTop);
    ctx.textBaseline = 'bottom';
    ctx.fillText(`${ideal.toFixed(1)} ms target`, 4, H - 1);
  }

  if (hasHud && st && st.atlas) {
    const hzNow = monitor.hertz.getCurrentFrequency() || monitor.fpsDecimal || 0;
    const cat = monitor.status ? monitor.status.category : 'syncing';
    ctx.fillStyle = cat === 'good' ? (dark ? '#52d287' : '#168a4c')
      : cat === 'warning' ? (dark ? '#f0a830' : '#b45309')
      : cat === 'error' ? (dark ? '#ff5c5c' : '#d62828')
      : '#38bdf8';
    ctx.fillRect(5, 6, 7, 7);

    const pos = writeHudLine(hudBuf, monitor, hzNow, W < 540);

    const textY = Math.max(1, Math.round((hudH - st.cellH / dpr) * 0.5));
    drawAtlasBuf(ctx, st, hudBuf, pos, 16, textY, 0, dpr, W - 20);
  }

  if (n > 0) {
    const step = W / cap;
    const xOff = (cap - n) * step;
    const bw = Math.max(1.2, step - 0.5);

    // Batch frame-dt bars in 3 color passes instead of per-bar fillStyle churn
    for (let pass = 0; pass < 3; pass++) {
      ctx.fillStyle = pass === 2
        ? (dark ? '#ff5c5c' : '#d62828')
        : pass === 1
          ? (dark ? '#f0a830' : '#d97706')
          : (dark ? 'rgba(82, 210, 135, 0.72)' : 'rgba(22, 138, 76, 0.65)');
      for (let i = 0; i < n; i++) {
        const f = hist[(hBase + i) % cap];
        if (!(f.dt > 0)) continue;
        const cls = f.dt >= 2 * ideal ? 2 : (f.stutter || f.microJerk) ? 1 : 0;
        if (cls !== pass) continue;
        const y = yOf(f.dt);
        ctx.fillRect(xOff + i * step, y, bw, gBot - y);
      }
    }

    // GPU time line (blue)
    let started = false;
    ctx.strokeStyle = dark ? '#56b4e9' : '#0072b2';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const g = hist[(hBase + i) % cap].gpuMs;
      if (g === null || !Number.isFinite(g)) continue;
      const x = xOff + (i + 0.5) * step;
      const y = yOf(g);
      if (!started) { ctx.moveTo(x, y); started = true; }
      else ctx.lineTo(x, y);
    }
    if (started) ctx.stroke();

    // JS render time line (purple)
    ctx.strokeStyle = dark ? '#c084fc' : '#7c3aed';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = xOff + (i + 0.5) * step;
      const y = yOf(hist[(hBase + i) % cap].renderMs);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}
