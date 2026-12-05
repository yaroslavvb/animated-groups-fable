/**
 * Two-fluid laminar-to-turbulent boundary flow presets, Reynolds number regime
 * classification, and optical dye channel swatch helpers.
 * Pure ES module with zero DOM or WebGL dependencies.
 */

export const FLOW_PRESETS = {
  mixing: { id: 'mixing', label: 'Mixing Layer', presetId: 1, openMode: 1, shearFactor: 1.0 },
  counter: { id: 'counter', label: 'Counter-Shear', presetId: 2, openMode: 2, shearFactor: 1.35 },
  wake: { id: 'wake', label: 'Splitter Wake', presetId: 3, openMode: 1, shearFactor: 0.95 },
  none: { id: 'none', label: 'Free Draw', presetId: 0, openMode: 0, shearFactor: 0.0 },
};

export const RE_CRITICAL = 720;
export const RE_TURBULENT = 1650;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Compute Reynolds number, smooth cubic turbulence onset factor in [0, 1],
 * and regime classification for the current flow speed, viscosity, and preset.
 * @param {number} flowSpeed
 * @param {number} [viscosity=1.0]
 * @param {'mixing' | 'counter' | 'wake' | 'none'} [presetName='mixing']
 * @returns {{ reynolds: number, turbFactor: number, name: 'laminar' | 'transitional' | 'turbulent' | 'free', label: string }}
 */
export function computeFlowRegime(flowSpeed, viscosity = 1.0, presetName = 'mixing') {
  if (presetName === 'none') {
    return { reynolds: 0, turbFactor: 1.0, name: 'free', label: 'Free Draw' };
  }
  const preset = FLOW_PRESETS[presetName] || FLOW_PRESETS.mixing;
  const reynolds = Math.round(
    (1100 * Math.max(0, flowSpeed) * preset.shearFactor) / Math.max(0.15, viscosity)
  );
  const t = clamp((reynolds - RE_CRITICAL) / (RE_TURBULENT - RE_CRITICAL), 0, 1);
  const turbFactor = t * t * (3 - 2 * t);

  let name;
  let label;
  if (reynolds < RE_CRITICAL) {
    name = 'laminar';
    label = 'Laminar';
  } else if (reynolds < 1500) {
    name = 'transitional';
    label = 'Transitional';
  } else {
    name = 'turbulent';
    label = 'Turbulent';
  }

  return { reynolds, turbFactor, name, label };
}

/**
 * Base channel horizontal speed in world units per second.
 * @param {number} flowSpeed
 * @returns {number}
 */
export function computeBaseSpeed(flowSpeed) {
  return 0.48 * Math.max(0, flowSpeed);
}

/**
 * Effective kinematic viscosity parameter for the implicit Laplacian solver.
 * @param {number} viscosity
 * @returns {number}
 */
export function computeKinematicViscosity(viscosity) {
  return 0.0015 * Math.max(0.15, viscosity);
}

/**
 * Convert HSV color (h in R wrapped to [0, 1), s in [0, 1], v >= 0) to RGB.
 * @param {number} h
 * @param {number} s
 * @param {number} v
 * @returns {{ r: number, g: number, b: number }}
 */
export function hsvToRgb(h, s, v) {
  const hh = ((h % 1) + 1) % 1;
  const i = Math.floor(hh * 6);
  const f = hh * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  let r = 0;
  let g = 0;
  let b = 0;
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    case 5: r = v; g = p; b = q; break;
  }
  return { r, g, b };
}

/**
 * Generate alternating signed two-fluid dye channel weights { r: diff, g: total, b: streak }
 * for Free Draw splats so strokes render richly in the two-fluid colormap.
 * @param {number} [index=0]
 * @returns {{ r: number, g: number, b: number }}
 */
export function generateTwoFluidSplatColor(index = 0) {
  const idx = Math.abs(Math.floor(index)) % 3;
  if (idx === 0) return { r: 0.92, g: 1.0, b: 0.45 };
  if (idx === 1) return { r: -0.92, g: 1.0, b: 0.45 };
  return { r: 0.25, g: 1.0, b: 0.65 };
}
