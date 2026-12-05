// vsync.js — Lightweight, accurate frame-sync & skip monitor for desktop Chrome, Safari, iOS, and Android.
//
// Tracks:
//   - Display clock Hz (measured directly from rAF beat intervals)
//   - Actual drawn FPS (smoothed EMA while moving)
//   - Skips: late frame-clock beats or late draw-ahead handovers (> 32% of refresh beat)
//   - Handover latency (ms after rAF timestamp) and JS work time (ms)

const CLOCK_RATES = [24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240];
const LATE_SHARE = 0.32;
const GRACE_FRAMES = 3;
const MERGE_FRAMES = 4;
const RECENT_MS = 1500;
const BREAK_MS = 1000;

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

export function createSyncMonitor() {
  const capHz = defaultMaxClockHz();
  let clockLast = 0, clockHz = 60;
  const clockGaps = [];

  let frameSerial = 0;
  let streakStart = 0;
  let lastDrawT = 0;
  let lastBeatMs = 1000 / 60;
  let fpsEma = 0;
  let jsEma = 0;
  let handEma = 0;
  let handWorst = 0;
  let skips = 0;
  let lastSkipAt = -1e9;
  let lastSkipSerial = -100;
  let events = [];

  function clock(t) {
    if (!Number.isFinite(t) || t <= 0) return;
    if (clockLast > 0) {
      const dt = t - clockLast;
      if (dt >= 3.4 && dt <= 60) {
        clockGaps.push(dt);
        if (clockGaps.length > 60) clockGaps.shift();
        if (clockGaps.length >= 12) {
          const s = clockGaps.slice().sort((a, b) => a - b);
          const p15 = s[Math.floor(s.length * 0.15)];
          if (p15 > 3.4) clockHz = snapClockHz(1000 / p15, capHz);
        }
      }
    }
    clockLast = t;
  }

  function recordSkip(t, kind, detail) {
    if (frameSerial - streakStart < GRACE_FRAMES) return;
    if (frameSerial - lastSkipSerial <= MERGE_FRAMES) {
      lastSkipAt = t;
      return;
    }
    skips++;
    lastSkipAt = t;
    lastSkipSerial = frameSerial;
    events.push({ t, serial: frameSerial, kind, detail });
    if (events.length > 24) events.shift();
  }

  function handed(t, tookMs) {
    if (!Number.isFinite(tookMs) || tookMs < 0) return;
    handEma = handEma > 0 ? 0.85 * handEma + 0.15 * tookMs : tookMs;
    if (tookMs > handWorst) handWorst = tookMs;
    const beatMs = 1000 / Math.max(24, clockHz);
    if (lastDrawT > 0 && t - lastDrawT < 120 && tookMs > LATE_SHARE * beatMs) {
      recordSkip(t, 'handover', `handed over ${tookMs.toFixed(1)} ms after frame time`);
    }
  }

  function frame(t, { dueMs, workMs, div = 1, hz = clockHz } = {}) {
    frameSerial++;
    const beatMs = dueMs || (div * 1000) / Math.max(24, hz);
    if (lastDrawT <= 0 || t - lastDrawT > BREAK_MS) {
      streakStart = frameSerial;
      fpsEma = 1000 / beatMs;
    } else {
      const dt = t - lastDrawT;
      if (dt > 1) {
        const instFps = 1000 / dt;
        fpsEma = fpsEma > 0 ? 0.85 * fpsEma + 0.15 * instFps : instFps;
        if (dt > beatMs * 1.48) {
          recordSkip(t, 'clock', `frame interval ${dt.toFixed(1)} ms vs ${beatMs.toFixed(1)} ms beat`);
        }
      }
    }
    lastDrawT = t;
    lastBeatMs = beatMs;
    if (Number.isFinite(workMs) && workMs >= 0) {
      jsEma = jsEma > 0 ? 0.85 * jsEma + 0.15 * workMs : workMs;
    }
  }

  function idle() {
    lastDrawT = 0;
    fpsEma = 0;
  }

  function reset() {
    skips = 0;
    lastSkipAt = -1e9;
    lastSkipSerial = -100;
    events = [];
    handWorst = 0;
    streakStart = frameSerial;
  }

  function get(now = typeof performance !== 'undefined' ? performance.now() : 0) {
    const moving = lastDrawT > 0 && now - lastDrawT < 350;
    const recentSkip = now - lastSkipAt < RECENT_MS;
    return {
      moving,
      fps: moving ? Math.round(fpsEma) : 0,
      clockHz,
      skips,
      recentSkip,
      jsMs: jsEma,
      handoverMs: handEma,
      handoverWorstMs: handWorst,
      frames: frameSerial,
      beatMs: lastBeatMs,
      events: events.slice(),
    };
  }

  return { clock, handed, frame, idle, reset, get };
}
