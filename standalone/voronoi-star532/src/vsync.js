// vsync.js — Ground-truth frame-sync & skip monitor for desktop Chrome, Safari, iOS, and Android.
//
// On Chrome for Android, PerformanceObserver('element') delivers Android SurfaceFlinger's own
// presentationTime (0–4 ms after hardware present). There `by = 'shown'` counts real on-screen
// skips (`held`: presented > 5 ms past due, or `lost`: two frames merged into one refresh), while
// handover latency is recorded as diagnostic context rather than a false-positive skip trigger.
// On desktop Chrome / Safari / iOS, `by = 'handover'` counts late draw-ahead handovers (> 32% beat)
// and late frame-clock beats.

const CLOCK_RATES = [24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240];
const LATE_SHARE = 0.32;
const SHOWN_LATE_MS = 5.0;
const GRACE_FRAMES = 3;
const MERGE_FRAMES = 4;
const RECENT_MS = 1500;
const BREAK_MS = 1000;
const TRUST_REACH = 40;

function snapClockHz(est, capHz) {
  let best = 60, diff = Infinity;
  for (let i = 0; i < CLOCK_RATES.length; i++) {
    const r = CLOCK_RATES[i];
    if (r > capHz) continue;
    const d = Math.abs(r - est);
    if (d < diff) { diff = d; best = r; }
  }
  return diff / best <= 0.08 ? best : Math.min(capHz, Math.round(est));
}

function defaultMaxClockHz() {
  if (typeof navigator === 'undefined') return Infinity;
  const ua = String(navigator.userAgent || '');
  if (/iPad|iPhone|iPod/.test(ua)) return 120;
  if (/Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1) return 120;
  return Infinity;
}

export function isAndroidChrome(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return false;
  const ua = String(nav.userAgent || '');
  return /\bAndroid\b/i.test(ua) && /\bChrome\/\d+/i.test(ua);
}

/**
 * Tiny invisible Element Timing mark that asks Chrome/Edge when each frame actually reached
 * the screen (presentationTime). Lives in a `contain: strict` 8x8 fixed box so it causes
 * zero layout or style invalidation on the main stage.
 */
export function createPresentationProbe(onShown, { doc = typeof document !== 'undefined' ? document : null, prefix = 's532f' } = {}) {
  const PO = typeof PerformanceObserver === 'function' ? PerformanceObserver : null;
  if (!doc || !PO || !(PO.supportedEntryTypes || []).includes('element')) return null;
  let host = null, on = false, k = 0, color = 'rgb(10,14,20)';
  const pool = [];
  function ensure() {
    if (host || !doc.body) return !!host;
    host = doc.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:0;top:0;width:4px;height:4px;overflow:hidden;contain:strict;will-change:transform;transform:translateZ(0);pointer-events:none;z-index:2147483000';
    for (let i = 0; i < 8; i++) {
      const el = doc.createElement('span');
      el.textContent = '.';
      el.style.cssText = `position:absolute;left:0;top:0;font:4px/4px monospace;color:${color}`;
      pool.push(el);
    }
    doc.body.appendChild(host);
    return true;
  }
  try {
    new PO((list) => {
      for (const e of list.getEntries()) {
        const id = e.identifier;
        if (!id || !id.startsWith(prefix)) continue;
        const t = e.presentationTime || e.renderTime || 0;
        if (t > 0) onShown(parseInt(id.slice(prefix.length), 10), t);
      }
    }).observe({ type: 'element', buffered: false });
  } catch {
    return null;
  }
  return {
    get on() { return on; },
    set(v) {
      on = !!v;
      if (!on && host) { host.remove(); host = null; pool.length = 0; }
    },
    tint(r, g, b) {
      color = `rgb(${r},${g},${b > 127 ? b - 1 : b + 1})`;
      for (const el of pool) el.style.color = color;
    },
    mark(serial) {
      if (!on || !ensure()) return;
      const el = pool[k++ & 7];
      el.remove();
      el.setAttribute('elementtiming', prefix + serial);
      host.appendChild(el);
    },
  };
}

export function createSyncMonitor({ ring = 512, trust: trust0 = false, android = isAndroidChrome() } = {}) {
  const capHz = defaultMaxClockHz();
  let clockLast = 0, clockHz = 60;
  const clockBuf = new Float64Array(60);
  const clockSort = new Float64Array(60);
  let clockN = 0, clockHead = 0, clockTick = 0;

  const tRaf = new Float64Array(ring);
  const tPres = new Float64Array(ring);
  const dueArr = new Float64Array(ring);
  const handArr = new Float32Array(ring).fill(-1);
  const linked = new Uint8Array(ring);
  const judged = new Uint8Array(ring);
  const posArr = new Uint8Array(ring);
  const handDownArr = new Uint8Array(ring);
  const divArr = new Uint8Array(ring);

  let frameSerial = 0;
  let streakStart = 0;
  let lastDrawT = 0;
  let idleClockT = 0;
  let idleClockPrev = 0;
  let lastDtClock = 0;
  let lastHasHand = false;
  let lastBeatMs = 1000 / 60;
  let lastShownSerial = -1e9;
  let lastHandedSerial = -1e9;
  let shownCount = 0;
  let trust = !!trust0;

  let fpsEma = 0;
  let jsEma = 0;
  let handEma = 0;
  let handWorst = 0;
  let skips = 0;
  let pageLateCount = 0;
  let lastSkipAt = -1e9;
  let lastSkipSerial = -100;
  let events = [];

  const has = (s) => s > 0 && s <= frameSerial && s > frameSerial - ring;
  const timesComing = () => frameSerial - lastShownSerial <= TRUST_REACH || frameSerial - streakStart <= TRUST_REACH;
  const trusted = () => trust && timesComing();

  function clock(t) {
    if (!Number.isFinite(t) || t <= 0) return;
    if (clockLast > 0) {
      const dt = t - clockLast;
      if (dt >= 3.4 && dt <= 60) {
        clockBuf[clockHead] = dt;
        clockHead = (clockHead + 1) % 60;
        if (clockN < 60) clockN++;
        clockTick++;
        if (clockN >= 12 && clockTick >= 4) {
          clockTick = 0;
          const s = clockSort.subarray(0, clockN);
          s.set(clockBuf.subarray(0, clockN));
          s.sort();
          const p15 = s[Math.floor(clockN * 0.15)];
          if (p15 > 3.4) clockHz = snapClockHz(1000 / p15, capHz);
        }
      }
    }
    clockLast = t;
  }

  function recordSkip(t, serial, kind, detail, { count = true } = {}) {
    if (!count) { pageLateCount++; return false; }
    if (serial - streakStart < GRACE_FRAMES) return false;
    if (serial - lastSkipSerial <= MERGE_FRAMES) {
      lastSkipAt = Math.max(lastSkipAt, t);
      return false;
    }
    skips++;
    lastSkipAt = Math.max(lastSkipAt, t);
    lastSkipSerial = serial;
    events.push({ t, serial, kind, detail });
    if (events.length > 24) events.shift();
    return true;
  }

  function handed(t, tookMs) {
    if (!Number.isFinite(tookMs) || tookMs < 0) return;
    handEma = handEma > 0 ? 0.85 * handEma + 0.15 * tookMs : tookMs;
    if (tookMs > handWorst) handWorst = tookMs;
    if (frameSerial > 0 && has(frameSerial)) {
      handArr[frameSerial % ring] = tookMs;
      lastHandedSerial = frameSerial;
    }
    const beatMs = Math.max(lastBeatMs, 1000 / Math.max(24, clockHz));
    // On Android Chrome (triple-buffered Choreographer), rAF starts ~1.5-2.0 ms after hardware vsync
    // so healthy 120 Hz touch handovers take 2.0-4.9 ms while real SurfaceFlinger skips start > 6.2 ms.
    const limitMs = android ? Math.max(6.2, 0.38 * beatMs) : LATE_SHARE * beatMs;
    if (lastDrawT > 0 && t - lastDrawT < 120 && tookMs > limitMs) {
      recordSkip(t, frameSerial, 'handover', `handed over ${tookMs.toFixed(1)} ms after frame time`, { count: !trusted() });
    }
  }

  // Detect genuine Chrome Android 120 -> 60 Hz clock step-down after finger lift:
  // either (a) frame b itself already arrived at 60 Hz with a neighboring 60 Hz beat, OR
  // (b) frame b was the exact last touch-down frame right before lift-off and Chrome's next
  // two frames immediately stepped down to steady 60 Hz (16.7 ms) with no finger down.
  function isAndroidClockStepDown(b, dP) {
    if (!android || !has(b) || !has(b - 1)) return false;
    const ib = b % ring;
    if (divArr[ib] > 1) return false;
    // Never excuse a real > 20 ms skip (e.g. 24-28 ms held frame!)
    if (dP > 20.5) return false;
    const is60 = (dt) => dt >= 14.5 && dt <= 19.0;
    const dtCur = tRaf[ib] - tRaf[(b - 1) % ring];
    const hasNext = has(b + 1);
    const dtNext = hasNext ? tRaf[(b + 1) % ring] - tRaf[ib] : 0;
    const hasNext2 = has(b + 2);
    const dtNext2 = hasNext2 ? tRaf[(b + 2) % ring] - tRaf[(b + 1) % ring] : 0;
    if (!handDownArr[ib] && is60(dtCur)) {
      if (hasNext && is60(dtNext)) return true;
      if (has(b - 2) && is60(tRaf[(b - 1) % ring] - tRaf[(b - 2) % ring])) return true;
    }
    // Exact lift-off transition frame: finger lifts right after frame b, Chrome switches panel to 60 Hz
    if (hasNext && !handDownArr[(b + 1) % ring] && is60(dtNext) && (!hasNext2 || is60(dtNext2))) {
      return true;
    }
    return false;
  }

  function judge(b) {
    if (!has(b)) return;
    const ib = b % ring;
    if (judged[ib] || !(tPres[ib] > 0) || !linked[ib]) return;
    let a = b - 1, want = dueArr[ib];
    for (; a >= b - 3 && has(a) && !(tPres[a % ring] > 0); a--) {
      if (!linked[a % ring]) return;
      want += dueArr[a % ring];
    }
    if (a < b - 3 || !has(a) || !(tPres[a % ring] > 0)) return;
    judged[ib] = 1;
    shownCount++;
    if (posArr[ib] <= GRACE_FRAMES) return;

    const dP = tPres[ib] - tPres[a % ring];
    // On Android Chrome when a finger lifts and Chrome drops its clock from 120 Hz to 60 Hz,
    // steady 16.7 ms beats after lift-off are a deliberate refresh-rate step-down, not a skipped frame.
    if (want < 13.0 && isAndroidClockStepDown(b, dP)) {
      want = 1000 / 60;
    }

    const over = dP - want;
    if (dP <= 1.0) {
      recordSkip(tRaf[a % ring], a, 'lost', 'two frames merged onto one refresh', { count: trust });
    } else if (over > SHOWN_LATE_MS) {
      const h = handArr[ib];
      const note = h >= 0 ? ` (handover ${h.toFixed(1)} ms)` : '';
      recordSkip(tRaf[ib], b, 'held', `${Math.round(over)} ms late on screen (stood ${dP.toFixed(1)} ms vs ${want.toFixed(1)} ms)${note}`, { count: trust });
    }
  }

  function presented(serial, presMs) {
    if (!has(serial) || !(presMs > 0)) return false;
    const i = serial % ring;
    const was = skips;
    tPres[i] = presMs;
    if (serial > lastShownSerial) lastShownSerial = serial;
    judge(serial);
    for (let k = 1; k <= 3; k++) judge(serial + k);
    return skips !== was;
  }

  function frame(t, { dueMs, workMs, div = 1, hz = clockHz, hasHand = false } = {}) {
    frameSerial++;
    const i = frameSerial % ring;
    const beatMs = dueMs || (div * 1000) / Math.max(24, hz);
    const follows = lastDrawT > 0 && t - lastDrawT > 0 && t - lastDrawT <= BREAK_MS;

    tRaf[i] = t;
    tPres[i] = 0;
    handArr[i] = -1;
    linked[i] = follows ? 1 : 0;
    judged[i] = 0;
    handDownArr[i] = hasHand ? 1 : 0;
    divArr[i] = Math.max(1, Math.min(255, Math.round(div || 1)));
    posArr[i] = follows ? Math.min(255, posArr[(frameSerial - 1) % ring] + 1) : 0;

    if (!follows) {
      streakStart = frameSerial;
      dueArr[i] = 0;
      lastDtClock = 0;
      fpsEma = 1000 / beatMs;
    } else {
      // Measure frame-clock continuity from the most recent frame clock tick — whether a frame
      // was drawn or the page was legitimately idle (e.g. finger holding still mid-drag).
      const seen = Math.max(lastDrawT, idleClockT < t ? idleClockT : idleClockPrev);
      const still = Math.max(0, seen - lastDrawT);
      const dtClock = t - seen;
      dueArr[i] = still + beatMs;
      if (dtClock > 1) {
        const dtDraw = t - lastDrawT;
        const instFps = 1000 / Math.max(1, dtDraw);
        fpsEma = fpsEma > 0 ? 0.85 * fpsEma + 0.15 * instFps : instFps;
        // On Android Chrome, the panel switches dynamically between 60 Hz (16.7 ms) at rest/coast
        // and 120 Hz (8.33 ms) during active touch. Excuse steady 60 Hz beats (14.5-19.0 ms) during
        // lift-off (!hasHand) or the initial touch-down ramp from a 60 Hz beat; any mid-120 Hz
        // drop (8.3 -> 16.7 ms while hand stays down) and all > 19 ms stalls are still flagged.
        const android60Step = android && div === 1 && dtClock >= 14.5 && dtClock <= 19.0
          && (!hasHand || !lastHasHand || (lastDtClock >= 14.5 && lastDtClock <= 19.0));
        if (!trusted() && dtClock > beatMs * 1.48 && !android60Step) {
          recordSkip(t, frameSerial, 'clock', `frame interval ${dtClock.toFixed(1)} ms vs ${beatMs.toFixed(1)} ms beat`, { count: true });
        }
        lastDtClock = dtClock;
      }
    }
    lastDrawT = t;
    idleClockT = 0;
    idleClockPrev = 0;
    lastHasHand = !!hasHand;
    lastBeatMs = beatMs;
    if (Number.isFinite(workMs) && workMs >= 0) {
      jsEma = jsEma > 0 ? 0.85 * jsEma + 0.15 * workMs : workMs;
    }
    return frameSerial;
  }

  /** Record an on-time frame clock tick where nothing moved (e.g. finger paused/catching mid-drag). */
  function idleTick(t) {
    if (!Number.isFinite(t) || t <= 0 || lastDrawT <= 0) return;
    if (t > idleClockT) {
      idleClockPrev = idleClockT;
      idleClockT = t;
    }
  }

  function idle() {
    lastDrawT = 0;
    idleClockT = 0;
    idleClockPrev = 0;
    lastDtClock = 0;
    lastHasHand = false;
    fpsEma = 0;
  }

  function setTrust(v) {
    if (!!v !== trust) streakStart = frameSerial;
    trust = !!v;
  }

  function reset() {
    skips = 0;
    pageLateCount = 0;
    lastSkipAt = -1e9;
    lastSkipSerial = -100;
    events = [];
    handWorst = 0;
    streakStart = frameSerial;
  }

  function frames(since = 0) {
    const out = [];
    const start = Math.max(1, frameSerial - ring + 1, since + 1);
    for (let s = start; s <= frameSerial; s++) {
      const i = s % ring;
      out.push([s, tRaf[i], linked[i] ? dueArr[i] : 0, tPres[i], handArr[i]]);
    }
    return out;
  }

  function get(now = typeof performance !== 'undefined' ? performance.now() : 0) {
    const moving = lastDrawT > 0 && now - lastDrawT < 350;
    const recentSkip = now - lastSkipAt < RECENT_MS;
    const by = trusted() ? 'shown' : (frameSerial - lastHandedSerial <= 90 ? 'handover' : 'clock');
    return {
      moving,
      fps: moving ? Math.round(fpsEma) : 0,
      clockHz,
      skips,
      shown: shownCount,
      by,
      trust,
      pageLate: pageLateCount,
      recentSkip,
      jsMs: jsEma,
      handoverMs: handEma,
      handoverWorstMs: handWorst,
      frames: frameSerial,
      beatMs: lastBeatMs,
      events: events.slice(),
    };
  }

  return { clock, handed, presented, frame, idleTick, idle, reset, setTrust, frames, get, skipCount: () => skips };
}
