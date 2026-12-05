// pacer.js — Display refresh detector & selectable rate grid (Native / 60 Hz / 30 Hz)
// with fast 60<->120 Hz step-up/step-down tracking and shutter exposure calculation.

const STANDARD_HZ = [24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240];
const FRESH_GAP_FRAMES = 6;

function snapHz(rawHz) {
  let best = 60, diff = Infinity;
  for (let i = 0; i < STANDARD_HZ.length; i++) {
    const d = Math.abs(STANDARD_HZ[i] - rawHz);
    if (d < diff) { diff = d; best = STANDARD_HZ[i]; }
  }
  return diff / best <= 0.08 ? best : Math.round(rawHz);
}

export function createPacer({ rate = 'native', shutter = 0 } = {}) {
  let targetRate = rate === '60hz' || rate === '30hz' ? rate : 'native';
  let shutterFrames = Number.isFinite(shutter) ? Math.max(0, Math.min(2, shutter)) : 0;

  let hz = 60;
  let nominalMs = 1000 / 60;
  let lastTs = 0;
  let tick = 0;
  let lastDrawTick = -1e9;
  let lastDrawTs = 0;
  let started = false;
  const ringBuf = new Float64Array(48);
  const ringSort = new Float64Array(48);
  let ringN = 0, ringHead = 0, ringTick = 0;
  let fastStreak = 0, slowStreak = 0;
  let prevHasHand = false;
  let liftAlignUntil = 0;

  function observeTs(ts, { hasHand = false } = {}) {
    if (!Number.isFinite(ts) || ts <= 0) return 1;
    if (!lastTs) { lastTs = ts; return 1; }
    const dt = ts - lastTs;
    lastTs = ts;
    if (!(dt > 0)) return 0;
    if (dt > 250) { fastStreak = 0; slowStreak = 0; return 1; }
    if (dt < 3.4) return 0; // sub-frame burst guard

    // Fast 60 <-> 120 Hz detector (for touch-driven 120 Hz bursts on Android / ProMotion)
    if (dt >= 6.5 && dt <= 10.5) {
      fastStreak++;
      slowStreak = 0;
      if (fastStreak >= 3 && hz < 100) {
        hz = 120;
        nominalMs = 1000 / 120;
        ringN = 0; ringHead = 0; ringTick = 0;
      }
    } else if (dt >= 14.0 && dt <= 20.0) {
      slowStreak++;
      fastStreak = 0;
      // After a finger lifts on Android, Chrome steps down from 120 -> 60 Hz immediately;
      // step down on the first 16.7 ms beat when targetRate === '60hz' (avoids 8.3+16.7=25 ms skip),
      // on 2 consecutive beats when !hasHand in Native mode, and 8 beats while a hand is down.
      const needSlow = hasHand ? 8 : (targetRate === '60hz' ? 1 : 2);
      if (slowStreak >= needSlow && hz > 75) {
        hz = 60;
        nominalMs = 1000 / 60;
        ringN = 0; ringHead = 0; ringTick = 0;
        liftAlignUntil = 0;
      }
    } else {
      fastStreak = 0;
      slowStreak = 0;
    }

    if (dt <= 45) {
      ringBuf[ringHead] = dt;
      ringHead = (ringHead + 1) % 48;
      if (ringN < 48) ringN++;
      ringTick++;
      if (ringN >= 12 && ringTick >= 4) {
        ringTick = 0;
        const s = ringSort.subarray(0, ringN);
        s.set(ringBuf.subarray(0, ringN));
        s.sort();
        const q = s[Math.floor(ringN * 0.25)];
        if (q > 3.5 && q < 45) {
          const cand = snapHz(1000 / q);
          if (cand >= 48 && cand <= 240) {
            hz = cand;
            nominalMs = 1000 / hz;
          }
        }
      }
    }
    return Math.max(1, Math.min(12, Math.round(dt / nominalMs)));
  }

  function currentDiv() {
    if (targetRate === 'native') return 1;
    if (targetRate === '30hz') return Math.max(1, Math.round(hz / 30));
    return Math.max(1, Math.floor(hz / 60 + 0.02));
  }

  function step(ts, { force = false, policy = 'catch', hasHand = false } = {}) {
    const ticks = observeTs(ts, { hasHand });
    const div = currentDiv();
    const targetMs = div * nominalMs;
    const frameT = targetMs / 1000;
    tick += ticks;

    // On Android 120 Hz panels in 60 Hz mode (div >= 2), Chrome drops back from 120 -> 60 Hz
    // shortly after finger lift; drawing on each 120 Hz tail beat (up to 160 ms until Chrome
    // drops to 60 Hz) guarantees the 120->60 transition arrives in 16.7 ms instead of 8.3+16.7=25 ms.
    if (prevHasHand && !hasHand && targetRate === '60hz' && div >= 2 && Number.isFinite(ts)) {
      liftAlignUntil = ts + 160;
    } else if (hasHand || div < 2) {
      liftAlignUntil = 0;
    }
    prevHasHand = !!hasHand;
    const liftAlign = liftAlignUntil > 0 && Number.isFinite(ts) && ts <= liftAlignUntil;

    let due = !started || liftAlign || Math.floor(tick / div) > Math.floor(lastDrawTick / div);
    if (started && !force && !liftAlign && lastDrawTs > 0 && Number.isFinite(ts) && div >= 2) {
      const elapsed = ts - lastDrawTs;
      const minElapsed = targetMs - 0.5 * nominalMs;
      if (elapsed >= targetMs * 0.92) due = true;
      else if (elapsed > 0 && elapsed < minElapsed) due = false;
    }

    if (!due && !force) {
      return {
        draw: false,
        fresh: false,
        ticks,
        tick,
        gap: 0,
        div,
        hz,
        drawHz: hz / div,
        nominalMs,
        frameT,
        stepSec: 0,
        openSec: 0,
      };
    }

    const gap = started && lastDrawTs > 0 && Number.isFinite(ts)
      ? Math.max(1, Math.round((ts - lastDrawTs) / nominalMs))
      : div;
    const fresh = !started || gap > FRESH_GAP_FRAMES * div;
    let stepSec, openSec;
    if (policy === 'step') {
      stepSec = frameT;
      openSec = shutterFrames > 0 ? shutterFrames * frameT : 0;
    } else {
      const movedTicks = fresh ? div : Math.max(1, gap);
      stepSec = (movedTicks * nominalMs) / 1000;
      if (shutterFrames <= 0) openSec = 0;
      else if (fresh) openSec = shutterFrames * frameT;
      else openSec = Math.min(1.5 * shutterFrames * frameT, Math.max(shutterFrames * frameT, stepSec));
    }

    lastDrawTick = tick;
    if (Number.isFinite(ts) && ts > 0) lastDrawTs = ts;
    started = true;

    return {
      draw: true,
      fresh,
      ticks,
      tick,
      gap,
      div,
      hz,
      drawHz: hz / div,
      nominalMs,
      frameT,
      stepSec,
      openSec,
    };
  }

  return {
    step,
    observeTs,
    hz: () => hz,
    div: currentDiv,
    drawHz: () => hz / currentDiv(),
    nominalMs: () => nominalMs,
    frameMs: () => currentDiv() * nominalMs,
    setRate(r) {
      targetRate = r === '60hz' || r === '30hz' ? r : 'native';
      lastDrawTick = tick;
    },
    getRate: () => targetRate,
    setShutter(s) { shutterFrames = Number.isFinite(s) ? Math.max(0, Math.min(2, s)) : 0; },
    getShutter: () => shutterFrames,
    resetCadence() { started = false; lastDrawTs = 0; lastDrawTick = -1e9; liftAlignUntil = 0; prevHasHand = false; },
  };
}
