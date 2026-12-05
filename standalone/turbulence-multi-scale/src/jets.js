/**
 * Procedural continuous jet presets and Pavel-style vivid HSV color generators.
 * Pure ES module with zero DOM or WebGL dependencies.
 */

export const JET_PRESETS = {
  twin: { id: 'twin', label: 'Twin Shear' },
  tri: { id: 'tri', label: 'Tri-Vortex' },
  quad: { id: 'quad', label: 'Quad Cross' },
  none: { id: 'none', label: 'Free Draw' },
};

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
 * Generate a saturated Pavel-style random splat color (scaled by 0.15 by default).
 * @param {number} [scale=0.15]
 * @returns {{ r: number, g: number, b: number }}
 */
export function generatePavelColor(scale = 0.15) {
  const c = hsvToRgb(Math.random(), 1.0, 1.0);
  c.r *= scale;
  c.g *= scale;
  c.b *= scale;
  return c;
}

function evalJet(x, y, baseAngle, baseHue, phase, swayAngle, hueDrift, speed, radius, sat = 0.92, val = 1.2) {
  const angle = baseAngle + swayAngle;
  const { r, g, b } = hsvToRgb(baseHue + hueDrift, sat, val);
  return {
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    radius,
    r,
    g,
    b,
    phase,
  };
}

/**
 * Evaluate continuous jet emitters in world coordinates for the given preset and simulation time.
 * @param {'twin' | 'tri' | 'quad' | 'none'} presetName
 * @param {number} simTime
 * @param {{ strength?: number, sway?: number, colorCycle?: boolean }} [opts]
 * @returns {Array<{ x: number, y: number, vx: number, vy: number, radius: number, r: number, g: number, b: number, phase: number }>}
 */
export function evaluateJets(presetName, simTime, opts = {}) {
  const {
    strength = 1.0,
    sway = 1.0,
    colorCycle = true,
  } = opts || {};

  if (presetName === 'none') {
    return [];
  }

  if (presetName === 'twin') {
    const phase0 = simTime * 1.75;
    const phase1 = simTime * 1.93 + 2.35;
    const pulse0 = 1.08 + 0.30 * Math.sin(phase0);
    const pulse1 = 1.08 + 0.30 * Math.sin(phase1);
    const val0 = 1.35 + 0.30 * (0.5 + 0.5 * Math.sin(phase0));
    const val1 = 1.35 + 0.30 * (0.5 + 0.5 * Math.sin(phase1));
    const sway0 = sway * (0.21 * Math.sin(simTime * 1.13) + 0.10 * Math.sin(simTime * 2.47 + 0.7));
    const sway1 = sway * (0.21 * Math.sin(simTime * 1.29 + 1.8) + 0.10 * Math.sin(simTime * 2.71 + 2.9));
    const drift0 = colorCycle ? 0.045 * Math.sin(simTime * 0.23) : 0;
    const drift1 = colorCycle ? 0.045 * Math.sin(simTime * 0.19 + 2.1) : 0;
    return [
      evalJet(-0.28, -0.048, 0.11, 0.52, phase0, sway0, drift0, 1.30 * strength * pulse0, 0.022, 0.92, val0),
      evalJet(0.28, 0.048, Math.PI + 0.11, 0.94, phase1, sway1, drift1, 1.30 * strength * pulse1, 0.022, 0.92, val1),
    ];
  }

  if (presetName === 'tri') {
    const hues = [0.53, 0.89, 0.11];
    const rPos = 0.36;
    const jets = [];
    for (let i = 0; i < 3; i++) {
      const theta = i * ((2 * Math.PI) / 3);
      const x = rPos * Math.cos(theta);
      const y = rPos * Math.sin(theta);
      const baseAngle = theta + Math.PI + 0.28;
      const phase = simTime * (1.62 + 0.17 * i) + i * ((2 * Math.PI) / 3);
      const pulse = 1.08 + 0.30 * Math.sin(phase);
      const swayAngle = sway * (
        0.18 * Math.sin(simTime * (1.11 + 0.19 * i) + i * 2.1) +
        0.09 * Math.sin(simTime * (2.33 + 0.29 * i) + i * 1.3)
      );
      const drift = colorCycle ? 0.04 * Math.sin(simTime * 0.21 + i * 1.7) : 0;
      jets.push(evalJet(x, y, baseAngle, hues[i], phase, swayAngle, drift, 1.10 * strength * pulse, 0.021));
    }
    return jets;
  }

  if (presetName === 'quad') {
    const specs = [
      { x: -0.35, y: -0.055, angle: 0.10, hue: 0.52 },
      { x: 0.35, y: 0.055, angle: Math.PI + 0.10, hue: 0.92 },
      { x: 0.055, y: -0.35, angle: Math.PI * 0.5 + 0.10, hue: 0.38 },
      { x: -0.055, y: 0.35, angle: -Math.PI * 0.5 + 0.10, hue: 0.09 },
    ];
    return specs.map((s, i) => {
      const phase = simTime * (1.58 + 0.15 * i) + i * (Math.PI * 0.52);
      const pulse = 1.08 + 0.30 * Math.sin(phase);
      const swayAngle = sway * (
        0.17 * Math.sin(simTime * (1.09 + 0.17 * i) + i * 1.6) +
        0.085 * Math.sin(simTime * (2.27 + 0.23 * i) + i * 0.9)
      );
      const drift = colorCycle ? 0.04 * Math.sin(simTime * 0.22 + i * 1.5) : 0;
      return evalJet(s.x, s.y, s.angle, s.hue, phase, swayAngle, drift, 1.08 * strength * pulse, 0.019);
    });
  }

  return [];
}
