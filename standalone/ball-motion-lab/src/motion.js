const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Pure Watson Window-of-Visibility ghosting & motion-blur model matching
 * Fenchel-Nielsen's perceptual ghosting telemetry.
 */
export function evaluateBallMotion({
  speedPxPerSec = 900,
  drawHz = 60,
  shutterFrames = 1.0,
  filterMode = 'tent2',
  tapsPerPass = 12,
  edgeContrast = 0.9,
} = {}) {
  const hz = Math.max(20, Number(drawHz) || 60);
  const dtSec = 1 / hz;
  const stepPx = Math.max(0, Number(speedPxPerSec) || 0) * dtSec;
  const shut = clamp(Number(shutterFrames) || 0, 0, 2);
  const openSpan = stepPx * shut;

  let effectiveTaps = 1;
  let passes = 0;
  let jitter = false;
  if (filterMode === 'none' || shut <= 0.01) {
    effectiveTaps = 1;
    passes = 0;
  } else if (filterMode === 'box1') {
    passes = 1;
    effectiveTaps = Math.max(2, Math.round(tapsPerPass));
  } else if (filterMode === 'jitter1') {
    passes = 1;
    effectiveTaps = Math.max(2, Math.round(tapsPerPass));
    jitter = true;
  } else {
    // 2-pass coprime tent blur
    passes = 2;
    const n1 = Math.max(3, Math.round(tapsPerPass));
    effectiveTaps = n1 * (n1 + 1);
  }

  const ppd = 45;
  const t = clamp((stepPx - 1.5) / 7.5, 0, 1);
  const sepVis = t * t * (3 - 2 * t);
  let shutterAtten = 1.0;
  if (passes > 0 && effectiveTaps >= 2) {
    const tapGap = Math.max(stepPx, openSpan) / effectiveTaps;
    const coverage = 1 - clamp((tapGap - 1.5) / 1.5, 0, 1);
    const idealAtten = 1 / (1 + 0.30 * Math.min(effectiveTaps, 48));
    shutterAtten = 1 - coverage * (1 - idealAtten);
    if (passes === 1 && jitter) shutterAtten = Math.max(shutterAtten, 0.55);
  }
  const rateFactor = Math.pow(60 / hz, 0.65);
  const contrastW = clamp(0.35 + 0.85 * clamp(edgeContrast, 0, 1), 0.35, 1.2);

  let combTerm = 0;
  if (passes > 0 && stepPx >= 6 && hz <= 65 && edgeContrast >= 0.75) {
    const tapGap = effectiveTaps >= 1 ? Math.max(stepPx, openSpan) / effectiveTaps : stepPx;
    const gapOrigin = passes === 1 ? 0.85 : 1.5;
    const gapSpan = passes === 1 ? 1.2 : 1.0;
    const combGap = clamp((tapGap - gapOrigin) / gapSpan, 0, 1) * 0.45;
    const strobeWeight = passes >= 2 ? clamp((tapGap - 1.0) / 0.5, 0, 1) : 1;
    const strobeSpeed = 0.28 * (60 / hz) * clamp((stepPx - 11) / 8, 0, 1) * strobeWeight;
    combTerm = combGap + strobeSpeed;
  }

  const score = clamp(sepVis * shutterAtten * rateFactor * contrastW + combTerm, 0, 2.0);
  const grade = score >= 0.70 ? 'severe' : score >= 0.40 ? 'moderate' : score >= 0.15 ? 'mild' : 'none';
  return {
    stepPx,
    openSpan,
    drawHz: hz,
    velDegPerSec: speedPxPerSec / ppd,
    effectiveTaps,
    passes,
    jitter,
    shutterAtten,
    combTerm,
    score,
    grade,
  };
}

/**
 * Compute discrete sample offsets u in [0, 1] along one exposure interval for visualization.
 */
export function sampleOffsets({ filterMode = 'tent2', tapsPerPass = 12, pixelHash = 0.5 } = {}) {
  const n1 = Math.max(2, Math.min(32, Math.round(tapsPerPass)));
  if (filterMode === 'none') return [0];
  if (filterMode === 'box1' || filterMode === 'jitter1') {
    const ph = filterMode === 'jitter1' ? clamp(pixelHash, 0, 0.999) : 0.5;
    const out = [];
    for (let i = 0; i < n1; i++) out.push((i + ph) / n1);
    return out;
  }
  const n2 = n1 + 1;
  const out = [];
  for (let i = 0; i < n1; i++) {
    const u1 = (i + 0.5) / n1 - 0.5;
    for (let j = 0; j < n2; j++) {
      const u2 = (j + 0.5) / n2;
      out.push(0.5 * (u1 + 0.5) + 0.5 * u2);
    }
  }
  return out;
}
