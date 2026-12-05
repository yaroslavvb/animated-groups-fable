// fluid-faithfulness-metrics.mjs — Principled, mathematically grounded PDE & visual faithfulness metrics
// for incompressible orbifold Navier–Stokes solvers across S² (octahedral & cubemap), E² (wallpapers & friezes),
// and H² (Poincaré disc Dirichlet domains). Pure ES module: runs in both Node (unit tests / analysis) and Browser.

const EPS = 1e-6;

/**
 * Principled PASS / WARN / FAIL thresholds for every faithfulness test family.
 * Each entry has `{ pass, warn, fail, higherIsWorse, unit, rationale }`.
 * Margin-to-violation is defined as `value / fail` (values < 1 pass/warn with margin `1 - value/fail`;
 * values >= 1 violate the faithfulness condition by factor `value/fail`).
 */
export const THRESHOLDS = Object.freeze({
  // T1: Incompressibility (Covariant Divergence Residual)
  // For an unprojected random 2D vector field, RMS(div)/RMS(||∇v||_F) ≈ 1/√2 ≈ 0.707.
  // Under continuous Jets forcing with 14 Jacobi sweeps, a healthy solver keeps RMS ratio < 0.25 and peak < 12;
  // broken metrics/Christoffel terms/pole sinks drive RMS >= 0.40 or peak >= 25.
  divNormRms:     { pass: 0.25, warn: 0.40, fail: 0.40, unit: 'ratio', rationale: 'Normalized covariant divergence RMS(∇·v) / RMS(‖∇v‖_F); random field ≈ 0.71, exact incompressible = 0.' },
  divNormMax:     { pass: 12.0, warn: 25.0, fail: 25.0, unit: 'ratio', rationale: 'Peak covariant divergence max|∇·v| / RMS(‖∇v‖_F); catches localized pole sinks and wall singularities.' },
  tangencyErr:    { pass: 0.01, warn: 0.05, fail: 0.05, unit: 'ratio', rationale: '3D sphere tangent-plane leakage RMS(|v·p|) / RMS(‖v‖) (cubemap solver).' },

  // T2: Temporal Smoothness / Period-2 Oscillation (Nyquist Aliasing)
  // Smooth linear motion has d1/d2 = 0.50, nyquistPower ≈ 0; white noise has d1/d2 = 0.71, nyquistPower = 0.50;
  // period-2 instability (amplification < -1) has d1/d2 >= 1.0 and nyquistPower -> 1.0.
  velD1OverD2:    { ideal: 0.50, pass: 0.70, warn: 0.95, fail: 0.95, unit: 'ratio', rationale: 'Velocity step ratio mean(d1)/mean(d2); smooth flow = 0.50, period-2 aliasing >= 1.0.' },
  velNyquist:     { ideal: 0.0,  pass: 0.15, warn: 0.35, fail: 0.35, unit: 'frac',  rationale: 'Energy-weighted period-2 Nyquist power fraction in velocity ∈ [0,1]; smooth = 0, alternating = 1.' },
  velP2Frac:      { ideal: 0.0,  pass: 0.05, warn: 0.15, fail: 0.15, unit: 'frac',  rationale: 'Fraction of active domain cells with velocity d2 < 0.7·d1 (period-2 oscillating cells).' },
  divNyquist:     { ideal: 0.0,  pass: 0.25, warn: 0.50, fail: 0.50, unit: 'frac',  rationale: 'Energy-weighted period-2 Nyquist power fraction in divergence ∈ [0,1].' },
  screenD1OverD2: { ideal: 0.50, pass: 0.75, warn: 1.00, fail: 1.00, unit: 'ratio', rationale: 'Rendered canvas pixel ratio mean(d1)/mean(d2); detects visible 30 Hz period-2 flicker.' },
  screenNyquist:  { ideal: 0.0,  pass: 0.20, warn: 0.40, fail: 0.40, unit: 'frac',  rationale: 'Energy-weighted period-2 Nyquist power fraction on rendered screen pixels ∈ [0,1].' },
  screenP2Frac:   { ideal: 0.0,  pass: 0.05, warn: 0.15, fail: 0.15, unit: 'frac',  rationale: 'Fraction of visible picture pixels with d2 < 0.7·d1 (period-2 flicker).' },
  screenP4Frac:   { ideal: 0.0,  pass: 0.005, warn: 0.02, fail: 0.02, unit: 'frac', rationale: 'Fraction of visible picture pixels strobing at period-4 (15 Hz at 60 fps, a4 > 3/255 & d1 > 1.3·d4).' },
  screenP4MaxAmp: { ideal: 0.0,  pass: 6.0,  warn: 12.0, fail: 12.0, unit: 'rgb',   rationale: 'Peak 15 Hz period-4 strobe amplitude in 8-bit RGB (0–255) on visible screen pixels (e.g. deepWells strobe ≈ 28).' },

  // T3: Spatial Regularity (Anti-Checkerboarding, Seam Continuity & Screen-Space Resolution/Blurriness)
  checkerVel:     { ideal: 0.0,  pass: 0.12, warn: 0.25, fail: 0.25, unit: 'frac',  rationale: 'Grid-scale 2-cell checkerboard energy ratio in velocity ∈ [0,1]; smooth ≈ 0, (-1)^(i+j) = 1.' },
  checkerPress:   { ideal: 0.0,  pass: 0.25, warn: 0.50, fail: 0.50, unit: 'frac',  rationale: 'Grid-scale odd-even pressure decoupling ratio ∈ [0,1].' },
  seamRatioVel:   { ideal: 1.0,  pass: 2.2,  warn: 4.0,  fail: 4.0,  unit: 'x',     rationale: 'RMS velocity jump across chart seams/poles/walls relative to same-step interior gradient jump; seamless ≈ 1.0.' },
  seamRatioDye:   { ideal: 1.0,  pass: 2.2,  warn: 4.0,  fail: 4.0,  unit: 'x',     rationale: 'RMS dye jump across chart seams/poles/walls relative to same-step interior gradient jump; seamless ≈ 1.0.' },
  centerDyePxP90: { ideal: 1.0,  pass: 2.5,  warn: 5.0,  fail: 5.0,  unit: 'px/tx', rationale: 'Screen pixels spanned by 1 dye texel (p90 in central 50% viewport); <=1 is infinite-precision crisp, >=5 is visibly blurry/blocky.' },
  dyePxP90:       { ideal: 1.0,  pass: 3.0,  warn: 6.0,  fail: 6.0,  unit: 'px/tx', rationale: 'Screen pixels spanned by 1 dye texel (p90 across full visible viewport).' },
  centerSimPxP90: { ideal: 2.0,  pass: 8.0,  warn: 16.0, fail: 16.0, unit: 'px/tx', rationale: 'Screen pixels spanned by 1 velocity texel (p90 in central 50% viewport); >=16 produces blocky/stair-stepped flow.' },
  visibleDeadFrac:{ ideal: 0.0,  pass: 0.005, warn: 0.03, fail: 0.03, unit: 'frac', rationale: 'Fraction of visible screen pixels lying inside the r²>=0.94 dead velocity cutoff.' },

  // T4: Orbifold Symmetry (Group Equivariance & Stabilizer Boundary Faithfulness)
  symVelErr:      { pass: 0.08, warn: 0.20, fail: 0.20, unit: 'ratio', rationale: 'Group equivariance residual RMS‖v(gp) - dg·v(p)‖ / RMS‖v‖ across generators g ∈ G.' },
  symDyeErr:      { pass: 0.08, warn: 0.20, fail: 0.20, unit: 'ratio', rationale: 'Group invariance residual RMS‖c(gp) - c(p)‖ / RMS‖c‖ across generators g ∈ G.' },
  mirrorFluxErr:  { pass: 0.08, warn: 0.20, fail: 0.20, unit: 'ratio', rationale: 'Normal velocity leakage RMS|v·n| / RMS‖v‖ on reflection mirrors (exact no-penetration = 0).' },
  coneVelErr:     { pass: 0.12, warn: 0.25, fail: 0.25, unit: 'ratio', rationale: 'Velocity magnitude RMS‖v(p_fix)‖ / RMS‖v‖ at cone points and kaleidoscope corners (exact = 0).' },

  // T5: Exact Analytical / Conservation Benchmarks (unforced, velFade=1, dyeFade=1, curl=0, seep=0)
  benchDivRms:    { pass: 0.05, warn: 0.15, fail: 0.15, unit: 'ratio', rationale: 'Unforced analytical divergence-free flow normalized divergence residual.' },
  benchVelL2Err:  { pass: 0.08, warn: 0.20, fail: 0.20, unit: 'ratio', rationale: 'L2 velocity drift from exact steady Euler solution (solid-body rotation / Taylor-Green).' },
  benchKeDrift:   { pass: 0.15, warn: 0.30, fail: 0.30, unit: 'frac',  rationale: 'Relative kinetic energy drift |E(T) - E(0)| / E(0) over 1 s of inviscid stepping.' },
  benchDyeDrift:  { pass: 0.05, warn: 0.15, fail: 0.15, unit: 'frac',  rationale: 'Relative area-weighted ink mass drift |M(T) - M(0)| / M(0) under pure advection (no pole sinks).' },
  benchNyquist:   { pass: 0.10, warn: 0.25, fail: 0.25, unit: 'frac',  rationale: 'Period-2 Nyquist energy during unforced analytical benchmark.' },

  // T6: Stability Across Parameters
  speedClampFrac: { ideal: 0.0,  pass: 0.001, warn: 0.01, fail: 0.01, unit: 'frac',  rationale: 'Fraction of cells hitting the hard speed clamp (28.0); >0 signals numerical blowup.' },
  chartColorErr:  { ideal: 0.0,  pass: 0.08,  warn: 0.18, fail: 0.18, unit: 'ratio', rationale: 'Pointwise rendered color discrepancy between Poincaré disc and UHP/Klein charts at matching H² points.' },
  twistBlurLoss:  { ideal: 0.0,  pass: 0.20,  warn: 0.40, fail: 0.40, unit: 'frac',  rationale: 'Fractional drop in central rendered sharpness (1 - sharpAfter/sharpBefore) after 30-step Twist slider drag (REMAP_FS diffusion).' },

  // T7: Singularity / Cusp & Funnel Resolution & Truncation
  texelStretch:   { ideal: 1.0,  pass: 4.0,   warn: 10.0, fail: 10.0, unit: 'x',     rationale: 'Max-to-min physical texel length ratio across active domain (p99/p10); >10x means severe metric compression (cusp/pole starvation).' },
  deadDomainFrac: { ideal: 0.0,  pass: 0.02,  warn: 0.10, fail: 0.10, unit: 'frac',  rationale: 'Fraction of fundamental domain F cells truncated by the r²>=0.94 dead velocity cutoff.' },
  rimWallJump:    { ideal: 1.0,  pass: 2.5,   warn: 5.0,  fail: 5.0,  unit: 'x',     rationale: 'Velocity jump at the r²>=0.94 cutoff wall relative to interior gradient; causes stair-stepped cusp/funnel boundaries.' },
});

/** Classify a single metric against THRESHOLDS[key]. Returns { status, value, ideal, pass, fail, ratio, margin }. */
export function gradeMetric(key, value) {
  const th = THRESHOLDS[key];
  if (!th || !Number.isFinite(value)) {
    return { status: 'na', value: value ?? null, ideal: th ? (th.ideal || 0) : 0, pass: th ? th.pass : null, fail: th ? th.fail : null, ratio: 0, margin: 1 };
  }
  const ideal = th.ideal || 0;
  const span = th.fail - ideal;
  const ratio = span > 0 ? Math.max(0, value - ideal) / span : (value > ideal ? Infinity : 0);
  const status = value < th.pass ? 'PASS' : value < th.fail ? 'WARN' : 'FAIL';
  return { status, value, ideal, pass: th.pass, fail: th.fail, ratio, margin: 1 - ratio };
}

/** Combine multiple grade objects into worst status and maximum violation ratio. */
export function combineGrades(grades) {
  let worst = 'PASS';
  let maxRatio = 0;
  let worstKey = null;
  for (const [key, g] of Object.entries(grades)) {
    if (!g || g.status === 'na') continue;
    if (g.ratio > maxRatio) { maxRatio = g.ratio; worstKey = key; }
    if (g.status === 'FAIL') worst = 'FAIL';
    else if (g.status === 'WARN' && worst !== 'FAIL') worst = 'WARN';
  }
  return { status: worst, maxRatio, margin: 1 - maxRatio, worstKey };
}

// =================================================================================================
// Geometry helpers: S² (octahedral + GLES 3.0 cubemap), E², H²
// =================================================================================================

export function octDecode(u, v) {
  const fx = u * 2 - 1;
  const fy = v * 2 - 1;
  let x = fx;
  let y = fy;
  const z = 1 - Math.abs(fx) - Math.abs(fy);
  if (z < 0) {
    const t = -z;
    x += x >= 0 ? -t : t;
    y += y >= 0 ? -t : t;
  }
  const invLen = 1 / Math.max(1e-12, Math.hypot(x, y, z));
  return [x * invLen, y * invLen, z * invLen];
}

export function octEncode(p) {
  const s = Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]);
  const invS = 1 / Math.max(1e-6, s);
  let ux = p[0] * invS;
  let uy = p[1] * invS;
  if (p[2] < 0) {
    const nx = (1 - Math.abs(uy)) * (ux >= 0 ? 1 : -1);
    const ny = (1 - Math.abs(ux)) * (uy >= 0 ? 1 : -1);
    ux = nx;
    uy = ny;
  }
  return [0.5 * ux + 0.5, 0.5 * uy + 0.5];
}

export function octWrapUV(u, v) {
  if (u < 0) { u = -u; v = 1 - v; }
  else if (u > 1) { u = 2 - u; v = 1 - v; }
  if (v < 0) { v = -v; u = 1 - u; }
  else if (v > 1) { v = 2 - v; u = 1 - u; }
  return [Math.max(0, Math.min(1, u)), Math.max(0, Math.min(1, v))];
}

/** Exact match to OCT_GLSL octBasis(p) in fluid-gl.js (including the 1e-4 clamp at South Pole). */
export function octBasisGLSL(p) {
  const d = Math.max(1e-4, 1 + p[2]);
  const e1 = [1 - (p[0] * p[0]) / d, -(p[0] * p[1]) / d, -p[0]];
  const e2 = [-(p[0] * p[1]) / d, 1 - (p[1] * p[1]) / d, -p[1]];
  return [e1, e2];
}

/** Singularity-free right-handed orthonormal frame (e1, e2, p) on S². */
export function sphereFrame(p) {
  const ref = Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let e1x = ref[1] * p[2] - ref[2] * p[1];
  let e1y = ref[2] * p[0] - ref[0] * p[2];
  let e1z = ref[0] * p[1] - ref[1] * p[0];
  const l1 = Math.hypot(e1x, e1y, e1z) || 1;
  e1x /= l1; e1y /= l1; e1z /= l1;
  const e2x = p[1] * e1z - p[2] * e1y;
  const e2y = p[2] * e1x - p[0] * e1z;
  const e2z = p[0] * e1y - p[1] * e1x;
  return [[e1x, e1y, e1z], [e2x, e2y, e2z]];
}

/** Exact GLES 3.0 Table 8.19 cube face direction from (face 0..5, u, v ∈ [0,1]). */
export function cubeDir(face, u, v) {
  const s = 2 * u - 1;
  const t = 2 * v - 1;
  let x, y, z;
  switch (face) {
    case 0: x =  1; y = -t; z = -s; break; // +X
    case 1: x = -1; y = -t; z =  s; break; // -X
    case 2: x =  s; y =  1; z =  t; break; // +Y
    case 3: x =  s; y = -1; z = -t; break; // -Y
    case 4: x =  s; y = -t; z =  1; break; // +Z
    default: x = -s; y = -t; z = -1; break; // -Z
  }
  const invL = 1 / Math.hypot(x, y, z);
  return [x * invL, y * invL, z * invL];
}

/** Exact GLES 3.0 cube map lookup: 3D direction p -> { face, u, v }. */
export function dirToCube(p) {
  const ax = Math.abs(p[0]), ay = Math.abs(p[1]), az = Math.abs(p[2]);
  let face, sc, tc, ma;
  if (ax >= ay && ax >= az) {
    ma = ax;
    if (p[0] >= 0) { face = 0; sc = -p[2]; tc = -p[1]; }
    else           { face = 1; sc =  p[2]; tc = -p[1]; }
  } else if (ay >= ax && ay >= az) {
    ma = ay;
    if (p[1] >= 0) { face = 2; sc = p[0]; tc =  p[2]; }
    else           { face = 3; sc = p[0]; tc = -p[2]; }
  } else {
    ma = az;
    if (p[2] >= 0) { face = 4; sc =  p[0]; tc = -p[1]; }
    else           { face = 5; sc = -p[0]; tc = -p[1]; }
  }
  return { face, u: 0.5 * (sc / ma + 1), v: 0.5 * (tc / ma + 1) };
}

/** Exact spherical triangle solid angle via van Oosterom–Strackee formula. */
export function sphereTriArea(a, b, c) {
  const num = Math.abs(
    a[0] * (b[1] * c[2] - b[2] * c[1]) +
    a[1] * (b[2] * c[0] - b[0] * c[2]) +
    a[2] * (b[0] * c[1] - b[1] * c[0])
  );
  const den = 1
    + (a[0] * b[0] + a[1] * b[1] + a[2] * b[2])
    + (b[0] * c[0] + b[1] * c[1] + b[2] * c[2])
    + (c[0] * a[0] + c[1] * a[1] + c[2] * a[2]);
  return 2 * Math.atan2(num, den);
}

/** Exact solid angle of octahedral texel (i,j) on an N×N grid. Sums to 4π. */
export function octTexelArea(i, j, N) {
  const p00 = octDecode(i / N, j / N);
  const p10 = octDecode((i + 1) / N, j / N);
  const p01 = octDecode(i / N, (j + 1) / N);
  const p11 = octDecode((i + 1) / N, (j + 1) / N);
  return sphereTriArea(p00, p10, p11) + sphereTriArea(p00, p11, p01);
}

/** Exact solid angle of cubemap texel (i,j) on face f of an N×N face. Sums to 4π across all 6 faces. */
export function cubeTexelArea(face, i, j, N) {
  const p00 = cubeDir(face, i / N, j / N);
  const p10 = cubeDir(face, (i + 1) / N, j / N);
  const p01 = cubeDir(face, i / N, (j + 1) / N);
  const p11 = cubeDir(face, (i + 1) / N, (j + 1) / N);
  return sphereTriArea(p00, p10, p11) + sphereTriArea(p00, p11, p01);
}

/** Bilinear sample of an RGBA Float32Array (stride 4) at uv ∈ [0,1]^2. */
export function sample2D(buf, w, h, u, v, wrapS = 'clamp', wrapT = 'clamp') {
  let uu = u, vv = v;
  if (wrapS === 'oct') {
    [uu, vv] = octWrapUV(uu, vv);
  } else {
    if (wrapS === 'repeat') uu = uu - Math.floor(uu);
    else uu = Math.max(0, Math.min(1, uu));
    if (wrapT === 'repeat') vv = vv - Math.floor(vv);
    else vv = Math.max(0, Math.min(1, vv));
  }
  const fx = uu * w - 0.5;
  const fy = vv * h - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const idx = (x, y) => {
    let xx = x, yy = y;
    if (wrapS === 'oct') {
      if (xx < 0) { xx = -1 - xx; yy = h - 1 - yy; }
      else if (xx >= w) { xx = 2 * w - 1 - xx; yy = h - 1 - yy; }
      if (yy < 0) { yy = -1 - yy; xx = w - 1 - xx; }
      else if (yy >= h) { yy = 2 * h - 1 - yy; xx = w - 1 - xx; }
      xx = Math.max(0, Math.min(w - 1, xx));
      yy = Math.max(0, Math.min(h - 1, yy));
    } else {
      if (wrapS === 'repeat') xx = ((xx % w) + w) % w;
      else xx = Math.max(0, Math.min(w - 1, xx));
      if (wrapT === 'repeat') yy = ((yy % h) + h) % h;
      else yy = Math.max(0, Math.min(h - 1, yy));
    }
    return (yy * w + xx) * 4;
  };
  const i00 = idx(x0, y0), i10 = idx(x0 + 1, y0), i01 = idx(x0, y0 + 1), i11 = idx(x0 + 1, y0 + 1);
  const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
  return [
    w00 * buf[i00]     + w10 * buf[i10]     + w01 * buf[i01]     + w11 * buf[i11],
    w00 * buf[i00 + 1] + w10 * buf[i10 + 1] + w01 * buf[i01 + 1] + w11 * buf[i11 + 1],
    w00 * buf[i00 + 2] + w10 * buf[i10 + 2] + w01 * buf[i01 + 2] + w11 * buf[i11 + 2],
    w00 * buf[i00 + 3] + w10 * buf[i10 + 3] + w01 * buf[i01 + 3] + w11 * buf[i11 + 3],
  ];
}

/**
 * Seamless bilinear sample of a 6-face cubemap (`faces`: Array[6] of RGBA Float32Array, each N×N).
 * Out-of-face texel taps near edges are reprojected via their true 3D cube direction onto the neighboring face,
 * matching hardware GL_TEXTURE_CUBE_MAP seamless filtering!
 */
export function sampleCube(faces, N, p) {
  const { face, u, v } = dirToCube(p);
  const fx = u * N - 0.5;
  const fy = v * N - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const tap = (xi, yi) => {
    if (xi >= 0 && xi < N && yi >= 0 && yi < N) {
      const k = (yi * N + xi) * 4;
      const b = faces[face];
      return [b[k], b[k + 1], b[k + 2], b[k + 3]];
    }
    const q = cubeDir(face, (xi + 0.5) / N, (yi + 0.5) / N);
    const c = dirToCube(q);
    const cx = Math.max(0, Math.min(N - 1, Math.floor(c.u * N)));
    const cy = Math.max(0, Math.min(N - 1, Math.floor(c.v * N)));
    const k = (cy * N + cx) * 4;
    const b = faces[c.face];
    return [b[k], b[k + 1], b[k + 2], b[k + 3]];
  };
  const s00 = tap(x0, y0), s10 = tap(x0 + 1, y0), s01 = tap(x0, y0 + 1), s11 = tap(x0 + 1, y0 + 1);
  const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
  return [
    w00 * s00[0] + w10 * s10[0] + w01 * s01[0] + w11 * s11[0],
    w00 * s00[1] + w10 * s10[1] + w01 * s01[1] + w11 * s11[1],
    w00 * s00[2] + w10 * s10[2] + w01 * s01[2] + w11 * s11[2],
    w00 * s00[3] + w10 * s10[3] + w01 * s01[3] + w11 * s11[3],
  ];
}

/**
 * Sample 3D tangent velocity v3 ∈ T_p S² at unit vector p from either:
 * - octahedral 2D buffer (`vel.isCubemap === false`, RG16F stored in RGBA Float32Array), or
 * - cubemap 6-face buffers (`vel.isCubemap === true`, RGBA16F with (vx,vy,vz) in RGB).
 * Note: For octahedral, we decode bilinearly sampled (vx,vy) via octBasisGLSL(p) — matching how the
 * octahedral solver interprets its own velocity texture!
 */
export function sampleSphereVel3(vel, p) {
  if (vel.isCubemap) {
    const s = sampleCube(vel.faces, vel.w, p);
    return [s[0], s[1], s[2]];
  }
  const [u, v] = octEncode(p);
  const s = sample2D(vel.data, vel.w, vel.h, u, v, 'oct', 'oct');
  const [e1, e2] = octBasisGLSL(p);
  return [
    s[0] * e1[0] + s[1] * e2[0],
    s[0] * e1[1] + s[1] * e2[1],
    s[0] * e1[2] + s[1] * e2[2],
  ];
}

export function sampleSphereDye(dye, p) {
  if (dye.isCubemap) return sampleCube(dye.faces, dye.w, p);
  const [u, v] = octEncode(p);
  return sample2D(dye.data, dye.w, dye.h, u, v, 'oct', 'oct');
}

/** Generate N uniformly distributed Fibonacci points on S². */
export function fibonacciSphere(n) {
  const pts = new Array(n);
  const ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = ga * i;
    pts[i] = [Math.cos(th) * r, y, Math.sin(th) * r];
  }
  return pts;
}

// =================================================================================================
// Hyperbolic (H²) helpers (Poincaré disc + hyperboloid O(2,1) pushforward)
// =================================================================================================

export function fromDisc(x, y) {
  const r2 = x * x + y * y;
  const k = 1 / Math.max(1e-9, 1 - r2);
  return [2 * x * k, 2 * y * k, (1 + r2) * k];
}

export function toDisc(q) {
  const k = 1 / Math.max(1, 1 + q[2]);
  return [q[0] * k, q[1] * k];
}

export function mdot(a, b) {
  return a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
}

export function applyMat3(M, p) {
  return [
    M[0] * p[0] + M[1] * p[1] + M[2] * p[2],
    M[3] * p[0] + M[4] * p[1] + M[5] * p[2],
    M[6] * p[0] + M[7] * p[1] + M[8] * p[2],
  ];
}

export function poincareBasis(x, y) {
  const r2 = x * x + y * y;
  const s = 1 / Math.max(1e-9, 1 - r2);
  const xx = x * x, yy = y * y, xy2 = 2 * x * y;
  return [
    [s * (1 + xx - yy), s * xy2, s * 2 * x],
    [s * xy2, s * (1 - xx + yy), s * 2 * y],
  ];
}

/** Exact hyperbolic pushforward of orthonormal Poincaré tangent velocity v at zFrom under O(2,1) matrix M. */
export function pushforwardHypVel(M, zFrom, vFrom) {
  const [e1, e2] = poincareBasis(zFrom[0], zFrom[1]);
  const v3 = [
    vFrom[0] * e1[0] + vFrom[1] * e2[0],
    vFrom[0] * e1[1] + vFrom[1] * e2[1],
    vFrom[0] * e1[2] + vFrom[1] * e2[2],
  ];
  const vp = applyMat3(M, v3);
  const qTo = applyMat3(M, fromDisc(zFrom[0], zFrom[1]));
  qTo[2] = Math.hypot(1, qTo[0], qTo[1]);
  const zTo = toDisc(qTo);
  const [f1, f2] = poincareBasis(zTo[0], zTo[1]);
  return { zTo, qTo, vTo: [mdot(vp, f1), mdot(vp, f2)] };
}

/** Build boolean active-cell mask for H² from foldSim RGBA Float32Array (N×N). */
export function buildHypMasks(foldSim, N) {
  const interior = new Uint8Array(N * N);      // inside F, r² < 0.94, not texture border
  const strictInterior = new Uint8Array(N * N); // interior AND all 4 neighbors non-dead (f.x > -1.5)
  const active = new Uint8Array(N * N);        // interior OR folded ghost (f.x > -1.5)
  const rimAdj = new Uint8Array(N * N);        // interior cell directly adjacent to a dead (-2) cell
  const wallAdj = new Uint8Array(N * N);       // interior cell adjacent to a folded ghost cell
  if (!foldSim) {
    interior.fill(1); strictInterior.fill(1); active.fill(1);
    return { interior, strictInterior, active, rimAdj, wallAdj };
  }
  for (let i = 0; i < N * N; i++) {
    const fx = foldSim[i * 4];
    const fz = foldSim[i * 4 + 2];
    const fw = foldSim[i * 4 + 3];
    const dead = fx < -1.5;
    const folded = fz * fz + fw * fw >= 0.25;
    if (!dead) active[i] = 1;
    if (!dead && !folded) interior[i] = 1;
  }
  for (let y = 1; y < N - 1; y++) {
    for (let x = 1; x < N - 1; x++) {
      const i = y * N + x;
      if (!interior[i]) continue;
      const nL = i - 1, nR = i + 1, nB = i - N, nT = i + N;
      const allActive = active[nL] && active[nR] && active[nB] && active[nT];
      if (allActive) strictInterior[i] = 1;
      else rimAdj[i] = 1;
      if (!interior[nL] || !interior[nR] || !interior[nB] || !interior[nT]) {
        if (allActive) wallAdj[i] = 1;
      }
    }
  }
  return { interior, strictInterior, active, rimAdj, wallAdj };
}

// =================================================================================================
// T1: Incompressibility (Exact Covariant Divergence Residual)
// =================================================================================================

/**
 * Compute exact Riemannian covariant divergence & velocity gradient norm on S², E², or H².
 *
 * @param {object} params
 * @param {'S'|'E'|'H'} params.kind
 * @param {object} params.vel - { isCubemap, w, h, data?, faces? }
 * @param {object} [params.divFbo] - optional shader divergence FBO { isCubemap, w, h, data?, faces? }
 * @param {object} params.geom - geometry uniforms:
 *   - E: { inv: [a,b,c,d], frieze: boolean }
 *   - H: { domCenter: [cx,cy], domHalf: [hx,hy], foldSim: Float32Array }
 *   - S: {}
 */
export function computeDivergenceMetrics({ kind, vel, divFbo = null, geom = {} }) {
  let sumDiv2 = 0, sumGrad2 = 0, sumVel2 = 0;
  let maxAbsDiv = 0, maxSpeed = 0, clampCount = 0, nanCount = 0;
  let sumTang2 = 0;
  const absDivs = [];
  let count = 0;

  // Also track rim-adjacent divergence separately on H² to isolate r²>=0.94 cutoff spikes.
  let rimSumDiv2 = 0, rimMaxAbsDiv = 0, rimCount = 0;

  if (kind === 'S') {
    if (vel.isCubemap) {
      const N = vel.w;
      const delta = 2 / (2 * N); // ~1 texel geodesic step
      const c = Math.cos(delta), s = Math.sin(delta), inv2s = 1 / (2 * s);
      // Sample every texel on all 6 faces (or stride 1 for N<=96; 6*96*96 = 55k is ~15ms in JS).
      const stride = N > 96 ? 2 : 1;
      for (let f = 0; f < 6; f++) {
        const buf = vel.faces[f];
        for (let j = 0; j < N; j += stride) {
          const v = (j + 0.5) / N;
          for (let i = 0; i < N; i += stride) {
            const u = (i + 0.5) / N;
            const k = (j * N + i) * 4;
            const vx = buf[k], vy = buf[k + 1], vz = buf[k + 2];
            if (!Number.isFinite(vx + vy + vz)) { nanCount++; continue; }
            const p = cubeDir(f, u, v);
            const spd = Math.hypot(vx, vy, vz);
            if (spd > maxSpeed) maxSpeed = spd;
            if (spd > 27.5) clampCount++;
            sumVel2 += spd * spd;
            const vp = vx * p[0] + vy * p[1] + vz * p[2];
            sumTang2 += vp * vp;

            const [e1, e2] = sphereFrame(p);
            const pR = [c * p[0] + s * e1[0], c * p[1] + s * e1[1], c * p[2] + s * e1[2]];
            const pL = [c * p[0] - s * e1[0], c * p[1] - s * e1[1], c * p[2] - s * e1[2]];
            const pT = [c * p[0] + s * e2[0], c * p[1] + s * e2[1], c * p[2] + s * e2[2]];
            const pB = [c * p[0] - s * e2[0], c * p[1] - s * e2[1], c * p[2] - s * e2[2]];
            const vR = sampleSphereVel3(vel, pR);
            const vL = sampleSphereVel3(vel, pL);
            const vT = sampleSphereVel3(vel, pT);
            const vB = sampleSphereVel3(vel, pB);
            const dv1x = vR[0] - vL[0], dv1y = vR[1] - vL[1], dv1z = vR[2] - vL[2];
            const dv2x = vT[0] - vB[0], dv2y = vT[1] - vB[1], dv2z = vT[2] - vB[2];
            const j11 = (dv1x * e1[0] + dv1y * e1[1] + dv1z * e1[2]) * inv2s;
            const j21 = (dv1x * e2[0] + dv1y * e2[1] + dv1z * e2[2]) * inv2s;
            const j12 = (dv2x * e1[0] + dv2y * e1[1] + dv2z * e1[2]) * inv2s;
            const j22 = (dv2x * e2[0] + dv2y * e2[1] + dv2z * e2[2]) * inv2s;
            const div = j11 + j22;
            const ad = Math.abs(div);
            sumDiv2 += div * div;
            sumGrad2 += j11 * j11 + j12 * j12 + j21 * j21 + j22 * j22;
            if (ad > maxAbsDiv) maxAbsDiv = ad;
            absDivs.push(ad);
            count++;
          }
        }
      }
    } else {
      // Octahedral 2D sphere velocity: evaluate coordinate-free extrinsic covariant divergence on S²!
      const N = vel.w;
      const buf = vel.data;
      // Pre-decode texels to 3D velocity once for speed & exactness.
      const delta = 2 / N;
      const c = Math.cos(delta), s = Math.sin(delta), inv2s = 1 / (2 * s);
      const stride = N > 128 ? 2 : 1;
      for (let j = 0; j < N; j += stride) {
        const v = (j + 0.5) / N;
        for (let i = 0; i < N; i += stride) {
          const u = (i + 0.5) / N;
          const k = (j * N + i) * 4;
          const vx = buf[k], vy = buf[k + 1];
          if (!Number.isFinite(vx + vy)) { nanCount++; continue; }
          const p = octDecode(u, v);
          const spd = Math.hypot(vx, vy);
          if (spd > maxSpeed) maxSpeed = spd;
          if (spd > 27.5) clampCount++;
          sumVel2 += spd * spd;

          const [e1, e2] = sphereFrame(p);
          const pR = [c * p[0] + s * e1[0], c * p[1] + s * e1[1], c * p[2] + s * e1[2]];
          const pL = [c * p[0] - s * e1[0], c * p[1] - s * e1[1], c * p[2] - s * e1[2]];
          const pT = [c * p[0] + s * e2[0], c * p[1] + s * e2[1], c * p[2] + s * e2[2]];
          const pB = [c * p[0] - s * e2[0], c * p[1] - s * e2[1], c * p[2] - s * e2[2]];
          const vR = sampleSphereVel3(vel, pR);
          const vL = sampleSphereVel3(vel, pL);
          const vT = sampleSphereVel3(vel, pT);
          const vB = sampleSphereVel3(vel, pB);
          const dv1x = vR[0] - vL[0], dv1y = vR[1] - vL[1], dv1z = vR[2] - vL[2];
          const dv2x = vT[0] - vB[0], dv2y = vT[1] - vB[1], dv2z = vT[2] - vB[2];
          const j11 = (dv1x * e1[0] + dv1y * e1[1] + dv1z * e1[2]) * inv2s;
          const j21 = (dv1x * e2[0] + dv1y * e2[1] + dv1z * e2[2]) * inv2s;
          const j12 = (dv2x * e1[0] + dv2y * e1[1] + dv2z * e1[2]) * inv2s;
          const j22 = (dv2x * e2[0] + dv2y * e2[1] + dv2z * e2[2]) * inv2s;
          const div = j11 + j22;
          const ad = Math.abs(div);
          sumDiv2 += div * div;
          sumGrad2 += j11 * j11 + j12 * j12 + j21 * j21 + j22 * j22;
          if (ad > maxAbsDiv) maxAbsDiv = ad;
          absDivs.push(ad);
          count++;
        }
      }
      // Also always probe right around the South Pole (0,0,-1) even if stride skipped corner texels!
      for (const sp of [[0, 0, -1], [0.02, 0, -0.9998], [0, 0.02, -0.9998], [-0.02, -0.02, -0.9996]]) {
        const l = Math.hypot(sp[0], sp[1], sp[2]);
        const p = [sp[0] / l, sp[1] / l, sp[2] / l];
        const [e1, e2] = sphereFrame(p);
        const pR = [c * p[0] + s * e1[0], c * p[1] + s * e1[1], c * p[2] + s * e1[2]];
        const pL = [c * p[0] - s * e1[0], c * p[1] - s * e1[1], c * p[2] - s * e1[2]];
        const pT = [c * p[0] + s * e2[0], c * p[1] + s * e2[1], c * p[2] + s * e2[2]];
        const pB = [c * p[0] - s * e2[0], c * p[1] - s * e2[1], c * p[2] - s * e2[2]];
        const vR = sampleSphereVel3(vel, pR), vL = sampleSphereVel3(vel, pL);
        const vT = sampleSphereVel3(vel, pT), vB = sampleSphereVel3(vel, pB);
        const j11 = ((vR[0] - vL[0]) * e1[0] + (vR[1] - vL[1]) * e1[1] + (vR[2] - vL[2]) * e1[2]) * inv2s;
        const j22 = ((vT[0] - vB[0]) * e2[0] + (vT[1] - vB[1]) * e2[1] + (vT[2] - vB[2]) * e2[2]) * inv2s;
        const ad = Math.abs(j11 + j22);
        if (ad > maxAbsDiv) maxAbsDiv = ad;
      }
    }
  } else if (kind === 'E') {
    const N = vel.w;
    const buf = vel.data;
    const [a, b, c, d] = geom.inv || [1, 0, 0, 1];
    const frieze = !!geom.frieze;
    const yLo = frieze ? Math.ceil(0.10 * N) : 0;
    const yHi = frieze ? Math.floor(0.90 * N) : N;
    const halfN = 0.5 * N;
    for (let j = yLo; j < yHi; j++) {
      const jm = frieze ? Math.max(0, j - 1) : (j + N - 1) % N;
      const jp = frieze ? Math.min(N - 1, j + 1) : (j + 1) % N;
      for (let i = 0; i < N; i++) {
        const im = (i + N - 1) % N;
        const ip = (i + 1) % N;
        const kC = (j * N + i) * 4;
        const vx = buf[kC], vy = buf[kC + 1];
        if (!Number.isFinite(vx + vy)) { nanCount++; continue; }
        const spd = Math.hypot(vx, vy);
        if (spd > maxSpeed) maxSpeed = spd;
        if (spd > 27.5) clampCount++;
        sumVel2 += spd * spd;

        const kL = (j * N + im) * 4, kR = (j * N + ip) * 4;
        const kB = (jm * N + i) * 4, kT = (jp * N + i) * 4;
        const dvxDu = (buf[kR] - buf[kL]) * halfN;
        const dvyDu = (buf[kR + 1] - buf[kL + 1]) * halfN;
        const dvxDv = (buf[kT] - buf[kB]) * halfN;
        const dvyDv = (buf[kT + 1] - buf[kB + 1]) * halfN;
        const j11 = a * dvxDu + c * dvxDv;
        const j12 = b * dvxDu + d * dvxDv;
        const j21 = a * dvyDu + c * dvyDv;
        const j22 = b * dvyDu + d * dvyDv;
        const div = j11 + j22;
        const ad = Math.abs(div);
        sumDiv2 += div * div;
        sumGrad2 += j11 * j11 + j12 * j12 + j21 * j21 + j22 * j22;
        if (ad > maxAbsDiv) maxAbsDiv = ad;
        absDivs.push(ad);
        count++;
      }
    }
  } else {
    // H² (Poincaré disc with conformal factor λ = 2 / (1 - |z|²))
    const N = vel.w;
    const buf = vel.data;
    const [cx, cy] = geom.domCenter || [0, 0];
    const [hx, hy] = geom.domHalf || [0.96, 0.96];
    const dx = (2 * hx) / N;
    const dy = (2 * hy) / N;
    const inv2dx = 0.5 / dx;
    const inv2dy = 0.5 / dy;
    const masks = geom.masks || buildHypMasks(geom.foldSim, N);
    const lam = (x, y) => 2 / (1 - Math.min(0.985, x * x + y * y));

    for (let j = 1; j < N - 1; j++) {
      const y = cy + (((j + 0.5) / N) * 2 - 1) * hy;
      const yB = y - dy, yT = y + dy;
      for (let i = 1; i < N - 1; i++) {
        const idx = j * N + i;
        if (!masks.interior[idx]) continue;
        const x = cx + (((i + 0.5) / N) * 2 - 1) * hx;
        const kC = idx * 4;
        const vx = buf[kC], vy = buf[kC + 1];
        if (!Number.isFinite(vx + vy)) { nanCount++; continue; }
        const spd = Math.hypot(vx, vy);
        if (spd > maxSpeed) maxSpeed = spd;
        if (spd > 27.5) clampCount++;
        sumVel2 += spd * spd;

        const kL = (idx - 1) * 4, kR = (idx + 1) * 4;
        const kB = (idx - N) * 4, kT = (idx + N) * 4;
        const lC = lam(x, y);
        const lL = lam(x - dx, y), lR = lam(x + dx, y);
        const lB = lam(x, yB), lT = lam(x, yT);
        const invL = 1 / lC;
        const invL2 = invL * invL;
        // Exact covariant divergence: (1/λ²)(∂x(λ vx) + ∂y(λ vy))
        const dLvxDx = (lR * buf[kR] - lL * buf[kL]) * inv2dx;
        const dLvyDy = (lT * buf[kT + 1] - lB * buf[kB + 1]) * inv2dy;
        const div = invL2 * (dLvxDx + dLvyDy);
        // Exact spin-connection covariant gradient tensor
        const dvxDx = (buf[kR] - buf[kL]) * inv2dx;
        const dvxDy = (buf[kT] - buf[kB]) * inv2dy;
        const dvyDx = (buf[kR + 1] - buf[kL + 1]) * inv2dx;
        const dvyDy = (buf[kT + 1] - buf[kB + 1]) * inv2dy;
        const j11 = invL * dvxDx + y * vy;
        const j22 = invL * dvyDy + x * vx;
        const j21 = invL * dvyDx - y * vx;
        const j12 = invL * dvxDy - x * vy;
        const ad = Math.abs(div);

        if (masks.strictInterior[idx]) {
          sumDiv2 += div * div;
          sumGrad2 += j11 * j11 + j12 * j12 + j21 * j21 + j22 * j22;
          if (ad > maxAbsDiv) maxAbsDiv = ad;
          absDivs.push(ad);
          count++;
        } else {
          rimSumDiv2 += div * div;
          if (ad > rimMaxAbsDiv) rimMaxAbsDiv = ad;
          rimCount++;
        }
      }
    }
  }

  absDivs.sort((a, b) => a - b);
  const p99Div = absDivs.length ? absDivs[Math.min(absDivs.length - 1, Math.floor(0.99 * absDivs.length))] : 0;
  const divRms = count > 0 ? Math.sqrt(sumDiv2 / count) : 0;
  const gradRms = count > 0 ? Math.sqrt(sumGrad2 / count) : 0;
  const velRms = count > 0 ? Math.sqrt(sumVel2 / count) : 0;
  const tangencyErr = vel.isCubemap && velRms > EPS ? Math.sqrt(sumTang2 / count) / velRms : 0;

  // Also summarize shader's own divFbo (raw) for direct comparison with coordinator diagnostics (e.g. 681 on `1`, 5.9 on `2*2`).
  let fboDivRms = 0, fboDivMax = 0;
  if (divFbo) {
    const bufs = divFbo.isCubemap ? divFbo.faces : [divFbo.data];
    let s2 = 0, n = 0, mx = 0;
    for (const b of bufs) {
      if (!b) continue;
      for (let i = 0; i < b.length; i += 4) {
        const d = b[i];
        if (!Number.isFinite(d)) continue;
        const ad = Math.abs(d);
        s2 += d * d;
        if (ad > mx) mx = ad;
        n++;
      }
    }
    fboDivRms = n > 0 ? Math.sqrt(s2 / n) : 0;
    fboDivMax = mx;
  }

  const denom = Math.max(gradRms, 1e-4);
  return {
    count,
    divRms,
    divMax: maxAbsDiv,
    divP99: p99Div,
    gradRms,
    velRms,
    maxSpeed,
    speedClampFrac: count > 0 ? clampCount / count : 0,
    nanCount,
    divNormRms: gradRms > 1e-5 ? divRms / denom : 0,
    divNormP99: gradRms > 1e-5 ? p99Div / denom : 0,
    divNormMax: gradRms > 1e-5 ? maxAbsDiv / denom : 0,
    tangencyErr,
    fboDivRms,
    fboDivMax,
    rimCount,
    rimDivRms: rimCount > 0 ? Math.sqrt(rimSumDiv2 / rimCount) : 0,
    rimDivMax: rimMaxAbsDiv,
  };
}

// =================================================================================================
// T2: Temporal Smoothness / Period-2 Oscillation (Nyquist Aliasing) + DFT Spectrum
// =================================================================================================

/**
 * Analyze K consecutive temporal snapshots (e.g. K = 8) of a vector/scalar/RGB field.
 *
 * @param {Float32Array[]|Uint8Array[]} frames - K snapshots of equal length (stride `stride`, using `channels` channels)
 * @param {object} opts
 * @param {number} [opts.stride=4] - elements per sample in each frame array
 * @param {number} [opts.channels=2] - number of active channels to include in norms (2 for 2D vel, 3 for 3D vel/RGB, 1 for div)
 * @param {Uint8Array|null} [opts.mask=null] - optional per-sample active mask (length = frame.length / stride)
 * @param {number} [opts.noiseFloor=0] - minimum mean d1 to count a sample as "moving" (0 = auto 1e-3 * fieldRms)
 */
export function computeTemporalMetrics(frames, { stride = 4, channels = 2, mask = null, noiseFloor = 0, p4AmpFloor = 0, returnPerCell = false } = {}) {
  const K = frames.length;
  if (K < 3 || !frames[0] || !frames[0].length) {
    return { d1OverD2: 0, nyquistPower: 0, p4Power: 0, p4Count: 0, p4Frac: 0, p4MaxAmp: 0, p2Frac: 0, p2MovingFrac: 0, reversalRate: 0, movingFrac: 0, meanD1: 0, meanD2: 0, fieldRms: 0, activeCount: 0 };
  }
  const N = Math.floor(frames[0].length / stride);

  // Compute field RMS on frame 0 to set scale-aware noise floor when noiseFloor === 0.
  let sumField2 = 0, activeCount = 0;
  for (let idx = 0; idx < N; idx++) {
    if (mask && !mask[idx]) continue;
    activeCount++;
    const off = idx * stride;
    let v2 = 0;
    for (let c = 0; c < channels; c++) { const v = frames[0][off + c]; v2 += v * v; }
    sumField2 += v2;
  }
  const fieldRms = activeCount > 0 ? Math.sqrt(sumField2 / activeCount) : 0;
  const floor = noiseFloor > 0 ? noiseFloor : Math.max(1e-5, 1e-3 * fieldRms);
  const a4Thresh = p4AmpFloor > 0 ? p4AmpFloor : Math.max(1e-4, 0.05 * fieldRms);
  const perCellNyq = returnPerCell ? new Float32Array(N) : null;

  let sumD1 = 0, sumD2 = 0;
  let sumNyqNum = 0, sumNyqDen = 0;
  let movingCount = 0, p2Count = 0, p4Count = 0, revCount = 0;
  let maxP2Amp = 0, p4MaxAmp = 0;
  let sumP2Dft = 0, sumP4Dft = 0, sumAcDft = 0;
  const nTriples = K - 2;
  const doDft = K >= 4 && K % 4 === 0;

  for (let idx = 0; idx < N; idx++) {
    if (mask && !mask[idx]) continue;
    const off = idx * stride;

    let cellD1 = 0, cellD2 = 0;
    let cellRevs = 0;
    let cellNyqNum = 0, cellNyqDen = 0;

    for (let t = 1; t < K - 1; t++) {
      const prev = frames[t - 1], curr = frames[t], next = frames[t + 1];
      let d1aSq = 0, d1bSq = 0, d2Sq = 0, diffSq = 0, dotAB = 0;
      for (let c = 0; c < channels; c++) {
        const p = prev[off + c], q = curr[off + c], r = next[off + c];
        const a = q - p;
        const b = r - q;
        const s = r - p;
        const dd = b - a;
        d1aSq += a * a;
        d1bSq += b * b;
        d2Sq += s * s;
        diffSq += dd * dd;
        dotAB += a * b;
      }
      const d1a = Math.sqrt(d1aSq), d1b = Math.sqrt(d1bSq);
      cellD1 += 0.5 * (d1a + d1b);
      cellD2 += Math.sqrt(d2Sq);
      cellNyqNum += diffSq;
      cellNyqDen += 2 * (d1aSq + d1bSq);
      if (d1a > 1e-12 && d1b > 1e-12 && dotAB < -0.3 * d1a * d1b) cellRevs++;
    }

    const avgD1 = cellD1 / nTriples;
    const avgD2 = cellD2 / nTriples;
    sumD1 += avgD1;
    sumD2 += avgD2;
    sumNyqNum += cellNyqNum;
    sumNyqDen += cellNyqDen;
    if (perCellNyq && cellNyqDen > 1e-12 && avgD1 > floor) perCellNyq[idx] = cellNyqNum / cellNyqDen;

    if (avgD1 > floor) {
      movingCount++;
      if (avgD2 < 0.7 * avgD1) {
        p2Count++;
        if (avgD1 > maxP2Amp) maxP2Amp = avgD1;
      }
      if (cellRevs >= Math.ceil(nTriples * 0.5)) revCount++;
    }

    if (doDft && avgD1 > floor) {
      // Exact DFT power at Nyquist (k = K/2, period 2) and period 4 (k = K/4, 15 Hz strobe) vs total AC power.
      let cellA4Max = 0, cellP4FracE = 0;
      for (let c = 0; c < channels; c++) {
        let mean = 0, sumSq = 0, nyq = 0, p4Re = 0, p4Im = 0;
        for (let t = 0; t < K; t++) {
          const val = frames[t][off + c];
          mean += val;
          sumSq += val * val;
          nyq += (t & 1 ? -val : val);
          const ph = t & 3;
          if (ph === 0) p4Re += val;
          else if (ph === 1) p4Im -= val;
          else if (ph === 2) p4Re -= val;
          else p4Im += val;
        }
        mean /= K;
        const acEnergy = Math.max(0, sumSq - K * mean * mean);
        if (acEnergy > 1e-12) {
          sumAcDft += acEnergy;
          sumP2Dft += (nyq * nyq) / K;
          const e4 = (2 * (p4Re * p4Re + p4Im * p4Im)) / K;
          sumP4Dft += e4;
          // Single-sided Fourier peak amplitude at period 4: 2 * |F[K/4]| / K
          const a4 = (2 * Math.hypot(p4Re, p4Im)) / K;
          if (a4 > cellA4Max) { cellA4Max = a4; cellP4FracE = e4 / acEnergy; }
        }
      }
      // Genuine period-4 periodicity: harmonic k=K/4 must dominate the cell's AC spectrum (>= 35% of AC energy;
      // a 1:3 duty-cycle strobe has 66.7%, a pure sinusoid has 100%, a single-pass filament has < 15%)
      // AND 4-frame repeat error d4 must be much smaller than 1-frame jump d1!
      if (K >= 8 && cellA4Max > a4Thresh && cellP4FracE >= 0.35) {
        let sumD4 = 0;
        const n4 = K - 4;
        for (let t = 0; t < n4; t++) {
          let s4 = 0;
          for (let c = 0; c < channels; c++) {
            const d = frames[t + 4][off + c] - frames[t][off + c];
            s4 += d * d;
          }
          sumD4 += Math.sqrt(s4);
        }
        const avgD4 = sumD4 / n4;
        if (avgD1 > 1.3 * avgD4) {
          p4Count++;
          if (cellA4Max > p4MaxAmp) p4MaxAmp = cellA4Max;
        }
      }
    }
  }

  const meanD1 = activeCount > 0 ? sumD1 / activeCount : 0;
  const meanD2 = activeCount > 0 ? sumD2 / activeCount : 0;
  const d1OverD2 = meanD1 > floor * 0.1 && meanD2 + meanD1 > 1e-12 ? meanD1 / Math.max(1e-12, meanD2) : 0;
  const nyquistPower = sumNyqDen > 1e-12 ? sumNyqNum / sumNyqDen : 0;

  return {
    activeCount,
    movingCount,
    movingFrac: activeCount > 0 ? movingCount / activeCount : 0,
    fieldRms,
    meanD1,
    meanD2,
    d1OverD2,
    nyquistPower,
    dftP2Power: sumAcDft > 1e-12 ? sumP2Dft / sumAcDft : 0,
    p4Power: sumAcDft > 1e-12 ? sumP4Dft / sumAcDft : 0,
    p4Count,
    p4Frac: activeCount > 0 ? p4Count / activeCount : 0,
    p4MaxAmp,
    p2Count,
    p2Frac: activeCount > 0 ? p2Count / activeCount : 0,
    p2MovingFrac: movingCount > 0 ? p2Count / movingCount : 0,
    reversalRate: movingCount > 0 ? revCount / movingCount : 0,
    maxP2AmpNorm: fieldRms > EPS ? maxP2Amp / fieldRms : 0,
    ...(perCellNyq ? { perCellNyq } : {}),
  };
}

/**
 * Compute rendered canvas spatial sharpness directly on 8-bit RGBA display pixels (stride 4, w×h).
 * Measures normalized gradient energy RMS(|∇I|) / (std(I) + eps) across the full picture,
 * central 50% viewport (where the eye looks), and outer 50–90% ring (catching center blur vs sharp rim!).
 */
export function computeScreenSharpness(rgba, w, h, kind = 'H', chart = 'disc') {
  if (!rgba || w < 8 || h < 8) {
    return { sharpnessFull: 0, sharpnessCenter: 0, sharpnessRim: 0, centerToRimSharpness: 1, stdFull: 0 };
  }
  const cx = w * 0.5, cy = h * 0.5, R = 0.45 * Math.min(w, h);
  const y0 = Math.max(12, Math.round(h * 0.03)); // WebGL readPixels is bottom-up
  const lum = (x, y) => {
    const k = (y * w + x) * 4;
    return 0.299 * rgba[k] + 0.587 * rgba[k + 1] + 0.114 * rgba[k + 2];
  };
  let fN = 0, fSum = 0, fSum2 = 0, fG2 = 0;
  let cN = 0, cSum = 0, cSum2 = 0, cG2 = 0;
  let rN = 0, rSum = 0, rSum2 = 0, rG2 = 0;

  for (let y = 2; y < h - 2; y += 2) {
    for (let x = 2; x < w - 2; x += 2) {
      const a = rgba[(y * w + x) * 4 + 3];
      if (a < 220) continue;
      let rn = 0;
      if (kind === 'E') {
        rn = Math.hypot((x - cx) / (0.5 * w), (y - cy) / (0.5 * h));
      } else if (kind === 'H' && chart === 'uhp') {
        if (y <= y0 + 4) continue;
        rn = Math.hypot((x - cx) / (0.5 * w), (y - cy) / (0.5 * h));
      } else {
        rn = Math.hypot(x - cx, y - cy) / Math.max(1, R);
        if (rn >= 0.96) continue;
      }
      const l = lum(x, y);
      const gx = 0.5 * (lum(x + 1, y) - lum(x - 1, y));
      const gy = 0.5 * (lum(x, y + 1) - lum(x, y - 1));
      const g2 = gx * gx + gy * gy;
      fN++; fSum += l; fSum2 += l * l; fG2 += g2;
      if (rn < 0.5) { cN++; cSum += l; cSum2 += l * l; cG2 += g2; }
      else if (rn < 0.92) { rN++; rSum += l; rSum2 += l * l; rG2 += g2; }
    }
  }
  const calc = (n, s, s2, g2) => {
    if (n < 10) return { sharp: 0, std: 0 };
    const mean = s / n;
    const std = Math.sqrt(Math.max(0, s2 / n - mean * mean));
    const gRms = Math.sqrt(g2 / n);
    return { sharp: std > 2.0 ? gRms / std : 0, std };
  };
  const F = calc(fN, fSum, fSum2, fG2);
  const C = calc(cN, cSum, cSum2, cG2);
  const Rim = calc(rN, rSum, rSum2, rG2);
  return {
    sharpnessFull: F.sharp,
    sharpnessCenter: C.sharp,
    sharpnessRim: Rim.sharp,
    centerToRimSharpness: Rim.sharp > 1e-4 ? C.sharp / Rim.sharp : 1,
    stdFull: F.std,
  };
}

// =================================================================================================
// T3: Spatial Regularity (Anti-Checkerboarding & Seam / Pole / Domain Wall Continuity)
// =================================================================================================

/** Compute grid-scale 2-cell checkerboard energy ratio ∈ [0,1] on a 2D or 6-face cubemap field. */
export function computeCheckerboard(field, { channels = 2, mask = null, wrapX = false, wrapY = false } = {}) {
  const bufs = field.isCubemap ? field.faces : [field.data];
  const W = field.w, H = field.h;
  let sumC2 = 0, sumE2 = 0, count = 0;
  for (let bIdx = 0; bIdx < bufs.length; bIdx++) {
    const buf = bufs[bIdx];
    if (!buf) continue;
    const y0 = wrapY ? 0 : 1, y1 = wrapY ? H : H - 1;
    const x0 = wrapX ? 0 : 1, x1 = wrapX ? W : W - 1;
    for (let j = y0; j < y1; j++) {
      const jm = (j + H - 1) % H, jp = (j + 1) % H;
      for (let i = x0; i < x1; i++) {
        const im = (i + W - 1) % W, ip = (i + 1) % W;
        const idx = j * W + i;
        if (mask && (!mask[idx] || !mask[j * W + im] || !mask[j * W + ip] || !mask[jm * W + i] || !mask[jp * W + i])) continue;
        const kC = idx * 4, kL = (j * W + im) * 4, kR = (j * W + ip) * 4, kB = (jm * W + i) * 4, kT = (jp * W + i) * 4;
        let c2 = 0, e2 = 0;
        for (let ch = 0; ch < channels; ch++) {
          const vC = buf[kC + ch], vL = buf[kL + ch], vR = buf[kR + ch], vB = buf[kB + ch], vT = buf[kT + ch];
          const avg = 0.25 * (vL + vR + vB + vT);
          const diff = vC - avg;
          c2 += diff * diff;
          e2 += 0.25 * ((vL - vC) ** 2 + (vR - vC) ** 2 + (vB - vC) ** 2 + (vT - vC) ** 2);
        }
        sumC2 += c2;
        sumE2 += e2;
        count++;
      }
    }
  }
  return { ratio: sumE2 > 1e-12 ? sumC2 / sumE2 : 0, count };
}

/**
 * Compute T3 spatial regularity:
 * - checkerboard ratios on velocity and pressure,
 * - seam / pole / wall continuity ratio (RMS jump across seams / RMS interior jump over the SAME geodesic step).
 */
export function computeSpatialMetrics({ kind, vel, pressure = null, dye = null, geom = {} }) {
  const N = vel.w;
  const velCh = vel.isCubemap ? 3 : 2;
  const masks = kind === 'H' ? (geom.masks || buildHypMasks(geom.foldSim, N)) : null;
  const mask3 = kind === 'H' ? masks.strictInterior : null;
  const wrapX = kind === 'E';
  const wrapY = kind === 'E' && !geom.frieze;

  let friezeMask = null;
  if (kind === 'E' && geom.frieze) {
    friezeMask = new Uint8Array(N * N);
    const yLo = Math.ceil(0.10 * N), yHi = Math.floor(0.90 * N);
    for (let j = yLo; j < yHi; j++) for (let i = 0; i < N; i++) friezeMask[j * N + i] = 1;
  }

  const checkerVel = computeCheckerboard(vel, { channels: velCh, mask: mask3 || friezeMask, wrapX, wrapY }).ratio;
  const checkerPress = pressure ? computeCheckerboard(pressure, { channels: 1, mask: mask3 || friezeMask, wrapX, wrapY }).ratio : 0;

  let seamRatioVel = 1.0, seamRatioDye = 1.0;
  let seamDetail = {};

  if (kind === 'S') {
    const delta = 2 / (vel.isCubemap ? 2 * N : N);
    const halfD = 0.5 * delta;
    const stepPair = (p, dir) => {
      const c = Math.cos(halfD), s = Math.sin(halfD);
      return [
        [c * p[0] + s * dir[0], c * p[1] + s * dir[1], c * p[2] + s * dir[2]],
        [c * p[0] - s * dir[0], c * p[1] - s * dir[1], c * p[2] - s * dir[2]],
      ];
    };
    const jumpStats = (pairs) => {
      let sv2 = 0, sd2 = 0;
      for (const [pA, pB] of pairs) {
        const vA = sampleSphereVel3(vel, pA), vB = sampleSphereVel3(vel, pB);
        sv2 += (vA[0] - vB[0]) ** 2 + (vA[1] - vB[1]) ** 2 + (vA[2] - vB[2]) ** 2;
        if (dye) {
          const dA = sampleSphereDye(dye, pA), dB = sampleSphereDye(dye, pB);
          sd2 += (dA[0] - dB[0]) ** 2 + (dA[1] - dB[1]) ** 2 + (dA[2] - dB[2]) ** 2 + (dA[3] - dB[3]) ** 2;
        }
      }
      const n = Math.max(1, pairs.length);
      return { vRms: Math.sqrt(sv2 / n), dRms: Math.sqrt(sd2 / n) };
    };

    // Baseline interior jumps at random smooth Fibonacci points on S².
    const intPairs = [];
    for (const p of fibonacciSphere(256)) {
      const [e1] = sphereFrame(p);
      intPairs.push(stepPair(p, e1));
    }
    const base = jumpStats(intPairs);

    // 1. Octahedral seams & South Pole (0,0,-1) (z <= 0 with x = 0 or y = 0, plus direct South Pole cuts).
    const octPairs = [];
    for (let k = 0; k < 48; k++) {
      const th = -0.96 * Math.PI * 0.5 + (k / 47) * (0.92 * Math.PI * 0.5); // south hemisphere latitudes
      const ct = Math.cos(th), st = Math.sin(th); // st < 0
      octPairs.push(stepPair([0, ct, st], [1, 0, 0]));
      octPairs.push(stepPair([0, -ct, st], [1, 0, 0]));
      octPairs.push(stepPair([ct, 0, st], [0, 1, 0]));
      octPairs.push(stepPair([-ct, 0, st], [0, 1, 0]));
    }
    // Direct South Pole crossing pairs at 8 azimuths
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 8;
      octPairs.push(stepPair([0, 0, -1], [Math.cos(a), Math.sin(a), 0]));
    }
    const oct = jumpStats(octPairs);

    // 2. Cubemap 12 face edges (|x|=|y|, |y|=|z|, |z|=|x|).
    const cubePairs = [];
    for (let k = 0; k < 16; k++) {
      const t = -0.9 + (k / 15) * 1.8;
      for (const sgn of [-1, 1]) {
        const mk = (x, y, z, nx, ny, nz) => {
          const l = Math.hypot(x, y, z);
          const p = [x / l, y / l, z / l];
          // tangent normal across edge
          const dp = nx * p[0] + ny * p[1] + nz * p[2];
          let tx = nx - dp * p[0], ty = ny - dp * p[1], tz = nz - dp * p[2];
          const tl = Math.hypot(tx, ty, tz) || 1;
          return stepPair(p, [tx / tl, ty / tl, tz / tl]);
        };
        cubePairs.push(mk(1, sgn, t, 1, -sgn, 0));
        cubePairs.push(mk(-1, sgn, t, -1, -sgn, 0));
        cubePairs.push(mk(t, 1, sgn, 0, 1, -sgn));
        cubePairs.push(mk(t, -1, sgn, 0, -1, -sgn));
        cubePairs.push(mk(sgn, t, 1, sgn, 0, -1));
        cubePairs.push(mk(sgn, t, -1, sgn, 0, 1));
      }
    }
    const cube = jumpStats(cubePairs);

    const octVelR = base.vRms > EPS ? oct.vRms / base.vRms : 1;
    const cubeVelR = base.vRms > EPS ? cube.vRms / base.vRms : 1;
    const octDyeR = dye && base.dRms > EPS ? oct.dRms / base.dRms : 1;
    const cubeDyeR = dye && base.dRms > EPS ? cube.dRms / base.dRms : 1;
    seamRatioVel = Math.max(octVelR, cubeVelR);
    seamRatioDye = Math.max(octDyeR, cubeDyeR);
    seamDetail = { octVelRatio: octVelR, cubeVelRatio: cubeVelR, octDyeRatio: octDyeR, cubeDyeRatio: cubeDyeR };
  } else if (kind === 'E') {
    const buf = vel.data;
    const frieze = !!geom.frieze;
    const yLo = frieze ? Math.ceil(0.10 * N) : 0;
    const yHi = frieze ? Math.floor(0.90 * N) : N;
    let intV2 = 0, intCnt = 0, seamV2 = 0, seamCnt = 0;
    for (let j = yLo; j < yHi; j++) {
      for (let i = 0; i < N; i++) {
        const k0 = (j * N + i) * 4;
        const kR = (j * N + ((i + 1) % N)) * 4;
        const dv2 = (buf[kR] - buf[k0]) ** 2 + (buf[kR + 1] - buf[k0 + 1]) ** 2;
        if (i === N - 1) { seamV2 += dv2; seamCnt++; }
        else { intV2 += dv2; intCnt++; }
        if (!frieze) {
          const kT = (((j + 1) % N) * N + i) * 4;
          const dv2y = (buf[kT] - buf[k0]) ** 2 + (buf[kT + 1] - buf[k0 + 1]) ** 2;
          if (j === N - 1) { seamV2 += dv2y; seamCnt++; }
          else { intV2 += dv2y; intCnt++; }
        }
      }
    }
    const baseV = intCnt > 0 ? Math.sqrt(intV2 / intCnt) : 0;
    const seamV = seamCnt > 0 ? Math.sqrt(seamV2 / seamCnt) : 0;
    seamRatioVel = baseV > EPS ? seamV / baseV : 1;

    if (dye && dye.data) {
      const db = dye.data, DN = dye.w;
      const dyLo = frieze ? Math.ceil(0.10 * DN) : 0;
      const dyHi = frieze ? Math.floor(0.90 * DN) : DN;
      let intD2 = 0, intDC = 0, seamD2 = 0, seamDC = 0;
      const step = Math.max(1, Math.floor(DN / 128));
      for (let j = dyLo; j < dyHi; j += step) {
        for (let i = 0; i < DN; i += step) {
          const k0 = (j * DN + i) * 4;
          const kR = (j * DN + ((i + 1) % DN)) * 4;
          const dd2 = (db[kR] - db[k0]) ** 2 + (db[kR + 1] - db[k0 + 1]) ** 2 + (db[kR + 2] - db[k0 + 2]) ** 2 + (db[kR + 3] - db[k0 + 3]) ** 2;
          intD2 += dd2; intDC++;
        }
        // seam at i = DN - 1 -> 0
        const k0 = (j * DN + (DN - 1)) * 4, kR = (j * DN) * 4;
        seamD2 += (db[kR] - db[k0]) ** 2 + (db[kR + 1] - db[k0 + 1]) ** 2 + (db[kR + 2] - db[k0 + 2]) ** 2 + (db[kR + 3] - db[k0 + 3]) ** 2;
        seamDC++;
      }
      if (!frieze) {
        for (let i = 0; i < DN; i += step) {
          const k0 = ((DN - 1) * DN + i) * 4, kT = i * 4;
          seamD2 += (db[kT] - db[k0]) ** 2 + (db[kT + 1] - db[k0 + 1]) ** 2 + (db[kT + 2] - db[k0 + 2]) ** 2 + (db[kT + 3] - db[k0 + 3]) ** 2;
          seamDC++;
        }
      }
      const baseD = intDC > 0 ? Math.sqrt(intD2 / intDC) : 0;
      const seamD = seamDC > 0 ? Math.sqrt(seamD2 / seamDC) : 0;
      seamRatioDye = baseD > EPS ? seamD / baseD : 1;
    }
  } else {
    // H²: compare jumps across Dirichlet wall seams (interior <-> folded ghost) and rim cutoff (interior <-> dead -2)
    // vs interior-interior jumps normalized by local hyperbolic step size ds = λ * Δx!
    const buf = vel.data;
    const [cx, cy] = geom.domCenter || [0, 0];
    const [hx, hy] = geom.domHalf || [0.96, 0.96];
    const dx = (2 * hx) / N, dy = (2 * hy) / N;
    const lam = (i, j) => {
      const x = cx + (((i + 0.5) / N) * 2 - 1) * hx;
      const y = cy + (((j + 0.5) / N) * 2 - 1) * hy;
      return 2 / (1 - Math.min(0.985, x * x + y * y));
    };
    let intG2 = 0, intCnt = 0;
    let wallG2 = 0, wallCnt = 0;
    let rimG2 = 0, rimCnt = 0;
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const idx = j * N + i;
        if (!masks.interior[idx]) continue;
        const lC = lam(i, j);
        const kC = idx * 4;
        const nbrs = [
          [idx + 1, dx * lC], [idx - 1, dx * lC],
          [idx + N, dy * lC], [idx - N, dy * lC],
        ];
        for (const [nIdx, ds] of nbrs) {
          const kN = nIdx * 4;
          const dv2 = ((buf[kN] - buf[kC]) ** 2 + (buf[kN + 1] - buf[kC + 1]) ** 2) / Math.max(1e-6, ds * ds);
          if (masks.interior[nIdx]) { intG2 += dv2; intCnt++; }
          else if (masks.active[nIdx]) { wallG2 += dv2; wallCnt++; }
          else { rimG2 += dv2; rimCnt++; }
        }
      }
    }
    const baseG = intCnt > 0 ? Math.sqrt(intG2 / intCnt) : 0;
    const wallG = wallCnt > 0 ? Math.sqrt(wallG2 / wallCnt) : 0;
    const rimG = rimCnt > 0 ? Math.sqrt(rimG2 / rimCnt) : 0;
    seamRatioVel = baseG > EPS && wallCnt > 0 ? wallG / baseG : 1;
    const rimRatioVel = baseG > EPS && rimCnt > 0 ? rimG / baseG : 0;
    seamDetail = { wallCount: wallCnt, wallVelRatio: seamRatioVel, rimCount: rimCnt, rimVelRatio: rimRatioVel };

    // Dye seam across Dirichlet walls on H² (using foldDye if provided, otherwise sampling at wallAdj positions)
    if (dye && dye.data) {
      const db = dye.data, DN = dye.w;
      let intD2 = 0, intDC = 0, wallD2 = 0, wallDC = 0;
      const scale = DN / N;
      for (let j = 1; j < N - 1; j++) {
        for (let i = 1; i < N - 1; i++) {
          const idx = j * N + i;
          if (!masks.interior[idx]) continue;
          const dj = Math.min(DN - 2, Math.max(1, Math.round((j + 0.5) * scale)));
          const di = Math.min(DN - 2, Math.max(1, Math.round((i + 0.5) * scale)));
          const kC = (dj * DN + di) * 4;
          const checkNbr = (nIdx, ox, oy) => {
            const kN = ((dj + oy) * DN + (di + ox)) * 4;
            const dd2 = (db[kN] - db[kC]) ** 2 + (db[kN + 1] - db[kC + 1]) ** 2 + (db[kN + 2] - db[kC + 2]) ** 2 + (db[kN + 3] - db[kC + 3]) ** 2;
            if (masks.interior[nIdx]) { intD2 += dd2; intDC++; }
            else if (masks.active[nIdx]) { wallD2 += dd2; wallDC++; }
          };
          checkNbr(idx + 1, 1, 0);
          checkNbr(idx + N, 0, 1);
        }
      }
      const baseD = intDC > 0 ? Math.sqrt(intD2 / intDC) : 0;
      const wallD = wallDC > 0 ? Math.sqrt(wallD2 / wallDC) : 0;
      seamRatioDye = baseD > EPS && wallDC > 0 ? wallD / baseD : 1;
    }
  }

  return { checkerVel, checkerPress, seamRatioVel, seamRatioDye, seamDetail };
}

// =================================================================================================
// T4: Orbifold Symmetry (Group Equivariance & Stabilizer Boundary Faithfulness)
// =================================================================================================

function det3(M) {
  return (
    M[0] * (M[4] * M[8] - M[5] * M[7]) -
    M[1] * (M[3] * M[8] - M[5] * M[6]) +
    M[2] * (M[3] * M[7] - M[4] * M[6])
  );
}

function mat3DiffI(M) {
  return Math.hypot(M[0] - 1, M[1], M[2], M[3], M[4] - 1, M[5], M[6], M[7], M[8] - 1);
}

function mat3Mul(A, B) {
  const C = new Array(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
    }
  }
  return C;
}

/** Extract unique unit mirror normals & rotation axes from a finite O(3) group. */
export function extractSphereStabilizers(group) {
  const mirrors = [];
  const axes = [];
  const addUnique = (arr, v) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    if (l < 1e-6) return;
    const u = [v[0] / l, v[1] / l, v[2] / l];
    for (const e of arr) {
      if (Math.abs(e[0] * u[0] + e[1] * u[1] + e[2] * u[2]) > 1 - 1e-4) return;
    }
    arr.push(u);
  };
  for (const g of group || []) {
    if (mat3DiffI(g) < 1e-4) continue;
    const d = det3(g);
    const tr = g[0] + g[4] + g[8];
    if (d < 0) {
      // Reflection iff g^2 = I and tr ≈ +1 (eigenvalues +1, +1, -1).
      const g2 = mat3Mul(g, g);
      if (mat3DiffI(g2) < 1e-3 && Math.abs(tr - 1) < 0.1) {
        // Column of (I - g) with largest norm gives the (-1)-eigenvector (mirror normal).
        let best = [0, 0, 0], bestL = 0;
        for (let c = 0; c < 3; c++) {
          const col = [(c === 0 ? 1 : 0) - g[c], (c === 1 ? 1 : 0) - g[3 + c], (c === 2 ? 1 : 0) - g[6 + c]];
          const l = Math.hypot(col[0], col[1], col[2]);
          if (l > bestL) { bestL = l; best = col; }
        }
        addUnique(mirrors, best);
      }
    } else {
      // Nontrivial rotation in SO(3): axis from antisymmetric part or (I + g) for 180° half-turns.
      const skew = [g[7] - g[5], g[2] - g[6], g[3] - g[1]];
      if (Math.hypot(skew[0], skew[1], skew[2]) > 1e-4) {
        addUnique(axes, skew);
      } else {
        // 180° rotation: largest column of (I + g).
        let best = [0, 0, 0], bestL = 0;
        for (let c = 0; c < 3; c++) {
          const col = [(c === 0 ? 1 : 0) + g[c], (c === 1 ? 1 : 0) + g[3 + c], (c === 2 ? 1 : 0) + g[6 + c]];
          const l = Math.hypot(col[0], col[1], col[2]);
          if (l > bestL) { bestL = l; best = col; }
        }
        addUnique(axes, best);
      }
    }
  }
  return { mirrors, axes };
}

/**
 * Compute T4 orbifold symmetry metrics (equivariance + mirror normal flux + cone/corner velocity vanishing).
 */
export function computeSymmetryMetrics({ kind, vel, dye = null, geom = {} }) {
  let symVelErr = null, symDyeErr = null;
  let mirrorFluxErr = null, coneVelErr = null;
  let mirrorCount = 0, coneCount = 0, genCount = 0;

  if (kind === 'S') {
    const group = geom.group || [];
    const nonId = group.filter((g) => mat3DiffI(g) > 1e-4);
    genCount = nonId.length;
    const pts = fibonacciSphere(256);

    // RMS velocity and dye magnitude across S² for normalization.
    let vNorm2 = 0, dNorm2 = 0;
    for (const p of pts) {
      const vp = sampleSphereVel3(vel, p);
      vNorm2 += vp[0] * vp[0] + vp[1] * vp[1] + vp[2] * vp[2];
      if (dye) {
        const dp = sampleSphereDye(dye, p);
        dNorm2 += dp[0] * dp[0] + dp[1] * dp[1] + dp[2] * dp[2] + dp[3] * dp[3];
      }
    }
    const vRms = Math.sqrt(vNorm2 / pts.length);
    const dRms = dye ? Math.sqrt(dNorm2 / pts.length) : 0;

    if (nonId.length > 0) {
      // Sample up to 16 evenly spaced non-identity group elements (including mirrors and rotations).
      const step = Math.max(1, Math.floor(nonId.length / 16));
      const picked = [];
      for (let i = 0; i < nonId.length && picked.length < 16; i += step) picked.push(nonId[i]);
      let sv2 = 0, sd2 = 0, cnt = 0;
      for (const g of picked) {
        for (const p of pts) {
          const gp = applyMat3(g, p);
          const vp = sampleSphereVel3(vel, p);
          const gvp = applyMat3(g, vp);
          const vgp = sampleSphereVel3(vel, gp);
          sv2 += (vgp[0] - gvp[0]) ** 2 + (vgp[1] - gvp[1]) ** 2 + (vgp[2] - gvp[2]) ** 2;
          if (dye) {
            const dp = sampleSphereDye(dye, p);
            const dgp = sampleSphereDye(dye, gp);
            sd2 += (dgp[0] - dp[0]) ** 2 + (dgp[1] - dp[1]) ** 2 + (dgp[2] - dp[2]) ** 2 + (dgp[3] - dp[3]) ** 2;
          }
          cnt++;
        }
      }
      symVelErr = vRms > EPS ? Math.sqrt(sv2 / cnt) / vRms : 0;
      symDyeErr = dye && dRms > EPS ? Math.sqrt(sd2 / cnt) / dRms : null;
    }

    const { mirrors, axes } = extractSphereStabilizers(group);
    mirrorCount = mirrors.length;
    if (mirrors.length > 0) {
      let mf2 = 0, mc = 0;
      const mPick = mirrors.slice(0, 15);
      for (const n of mPick) {
        const [u1, u2] = sphereFrame(n);
        for (let k = 0; k < 48; k++) {
          const a = (k * 2 * Math.PI) / 48;
          const p = [Math.cos(a) * u1[0] + Math.sin(a) * u2[0], Math.cos(a) * u1[1] + Math.sin(a) * u2[1], Math.cos(a) * u1[2] + Math.sin(a) * u2[2]];
          const vp = sampleSphereVel3(vel, p);
          const flux = vp[0] * n[0] + vp[1] * n[1] + vp[2] * n[2];
          mf2 += flux * flux;
          mc++;
        }
      }
      mirrorFluxErr = vRms > EPS ? Math.sqrt(mf2 / mc) / vRms : 0;
    }

    coneCount = axes.length * 2;
    if (axes.length > 0) {
      let cf2 = 0, cc = 0;
      for (const a of axes) {
        for (const sgn of [1, -1]) {
          const p = [sgn * a[0], sgn * a[1], sgn * a[2]];
          const vp = sampleSphereVel3(vel, p);
          cf2 += vp[0] * vp[0] + vp[1] * vp[1] + vp[2] * vp[2];
          cc++;
        }
      }
      coneVelErr = vRms > EPS ? Math.sqrt(cf2 / cc) / vRms : 0;
    }
  } else if (kind === 'E') {
    const syms = geom.syms || [];
    const frieze = !!geom.frieze;
    const wrapT = frieze ? 'clamp' : 'repeat';
    const nonId = syms.filter((s) => Math.hypot(s.M[0] - 1, s.M[1], s.M[2], s.M[3] - 1, s.t[0], s.t[1]) > 1e-4);
    genCount = nonId.length;

    const gridPts = [];
    const yLo = frieze ? 0.14 : 0.03, yHi = frieze ? 0.86 : 0.97;
    for (let j = 0; j < 16; j++) {
      const v = yLo + ((j + 0.5) / 16) * (yHi - yLo);
      for (let i = 0; i < 16; i++) gridPts.push([(i + 0.5) / 16, v]);
    }
    let vNorm2 = 0, dNorm2 = 0;
    for (const [u, v] of gridPts) {
      const vp = sample2D(vel.data, vel.w, vel.h, u, v, 'repeat', wrapT);
      vNorm2 += vp[0] * vp[0] + vp[1] * vp[1];
      if (dye && dye.data) {
        const dp = sample2D(dye.data, dye.w, dye.h, u, v, 'repeat', wrapT);
        dNorm2 += dp[0] ** 2 + dp[1] ** 2 + dp[2] ** 2 + dp[3] ** 2;
      }
    }
    const vRms = Math.sqrt(vNorm2 / gridPts.length);
    const dRms = dye ? Math.sqrt(dNorm2 / gridPts.length) : 0;

    if (nonId.length > 0) {
      let sv2 = 0, sd2 = 0, cnt = 0;
      for (const s of nonId) {
        const { M, t, A } = s;
        for (const [u, v] of gridPts) {
          let u2 = M[0] * u + M[1] * v + t[0];
          let v2 = M[2] * u + M[3] * v + t[1];
          u2 -= Math.floor(u2);
          if (!frieze) v2 -= Math.floor(v2);
          else if (v2 < 0.10 || v2 > 0.90) continue;
          const vp = sample2D(vel.data, vel.w, vel.h, u, v, 'repeat', wrapT);
          const Av = [A[0] * vp[0] + A[1] * vp[1], A[2] * vp[0] + A[3] * vp[1]];
          const vgp = sample2D(vel.data, vel.w, vel.h, u2, v2, 'repeat', wrapT);
          sv2 += (vgp[0] - Av[0]) ** 2 + (vgp[1] - Av[1]) ** 2;
          if (dye && dye.data) {
            const dp = sample2D(dye.data, dye.w, dye.h, u, v, 'repeat', wrapT);
            const dgp = sample2D(dye.data, dye.w, dye.h, u2, v2, 'repeat', wrapT);
            sd2 += (dgp[0] - dp[0]) ** 2 + (dgp[1] - dp[1]) ** 2 + (dgp[2] - dp[2]) ** 2 + (dgp[3] - dp[3]) ** 2;
          }
          cnt++;
        }
      }
      symVelErr = cnt > 0 && vRms > EPS ? Math.sqrt(sv2 / cnt) / vRms : 0;
      symDyeErr = cnt > 0 && dye && dRms > EPS ? Math.sqrt(sd2 / cnt) / dRms : null;
    }

    // Mirrors & cone points in E²:
    let mf2 = 0, mc = 0, cf2 = 0, cc = 0;
    const seenCones = [];
    for (const s of nonId) {
      const { M, t, A } = s;
      const detA = A[0] * A[3] - A[1] * A[2];
      if (detA < 0) {
        // Reflection in E²: eigenvector of A with eigenvalue -1 is the world mirror normal n.
        const c0 = [1 - A[0], -A[2]], c1 = [-A[1], 1 - A[3]];
        const nRaw = Math.hypot(c0[0], c0[1]) >= Math.hypot(c1[0], c1[1]) ? c0 : c1;
        const nL = Math.hypot(nRaw[0], nRaw[1]);
        if (nL < 1e-5) continue;
        const n = [nRaw[0] / nL, nRaw[1] / nL];
        // Find fixed points of u -> M u + t (mod 1) on a dense scan (distinguishes mirrors from pure glides!).
        let foundFixed = false;
        for (let j = 0; j < 48; j++) {
          const v = frieze ? 0.14 + (j / 47) * 0.72 : (j + 0.5) / 48;
          for (let i = 0; i < 48; i++) {
            const u = (i + 0.5) / 48;
            let du = (M[0] * u + M[1] * v + t[0]) - u;
            let dv = (M[2] * u + M[3] * v + t[1]) - v;
            du -= Math.round(du);
            if (!frieze) dv -= Math.round(dv);
            if (Math.hypot(du, dv) < 0.015) {
              // Project onto exact fixed point: midpoint of (u,v) and image
              const uf = u + 0.5 * du, vf = v + 0.5 * dv;
              // Verify fixed point (for a glide, midpoint still shifts!)
              let du2 = (M[0] * uf + M[1] * vf + t[0]) - uf;
              let dv2 = (M[2] * uf + M[3] * vf + t[1]) - vf;
              du2 -= Math.round(du2);
              if (!frieze) dv2 -= Math.round(dv2);
              if (Math.hypot(du2, dv2) < 1e-4) {
                foundFixed = true;
                const vp = sample2D(vel.data, vel.w, vel.h, uf, vf, 'repeat', wrapT);
                const flux = vp[0] * n[0] + vp[1] * n[1];
                mf2 += flux * flux;
                mc++;
              }
            }
          }
        }
        if (foundFixed) mirrorCount++;
      } else {
        // Rotation in E²: solve (M - I) uv = k - t for integer k ∈ {-2..2}².
        const a00 = M[0] - 1, a01 = M[1], a10 = M[2], a11 = M[3] - 1;
        const detMI = a00 * a11 - a01 * a10;
        if (Math.abs(detMI) < 1e-4) continue;
        for (let kx = -2; kx <= 2; kx++) {
          for (let ky = -2; ky <= 2; ky++) {
            const rx = kx - t[0], ry = ky - t[1];
            let u = (a11 * rx - a01 * ry) / detMI;
            let v = (-a10 * rx + a00 * ry) / detMI;
            u -= Math.floor(u);
            if (!frieze) v -= Math.floor(v);
            else if (v < 0.12 || v > 0.88) continue;
            // Verify it's actually a fixed point mod 1
            let du = (M[0] * u + M[1] * v + t[0]) - u;
            let dv = (M[2] * u + M[3] * v + t[1]) - v;
            du -= Math.round(du);
            if (!frieze) dv -= Math.round(dv);
            if (Math.hypot(du, dv) > 1e-4) continue;
            if (seenCones.some(([su, sv]) => {
              let dx = su - u; dx -= Math.round(dx);
              let dy = sv - v; if (!frieze) dy -= Math.round(dy);
              return Math.hypot(dx, dy) < 1e-3;
            })) continue;
            seenCones.push([u, v]);
            const vp = sample2D(vel.data, vel.w, vel.h, u, v, 'repeat', wrapT);
            cf2 += vp[0] * vp[0] + vp[1] * vp[1];
            cc++;
          }
        }
      }
    }
    coneCount = seenCones.length;
    if (mc > 0) mirrorFluxErr = vRms > EPS ? Math.sqrt(mf2 / mc) / vRms : 0;
    if (cc > 0) coneVelErr = vRms > EPS ? Math.sqrt(cf2 / cc) / vRms : 0;
  } else {
    // H²: test wall-pairing equivariance directly via O(2,1) pushforward across Dirichlet walls,
    // plus mirror walls (wall.flip && g^2 = I) and finite cone/corner points!
    const N = vel.w;
    const [cx, cy] = geom.domCenter || [0, 0];
    const [hx, hy] = geom.domHalf || [0.96, 0.96];
    const walls = geom.walls || [];
    const masks = geom.masks || buildHypMasks(geom.foldSim, N);
    const zToUv = (z) => [(z[0] - cx) / (2 * hx) + 0.5, (z[1] - cy) / (2 * hy) + 0.5];
    const uvToZ = (u, v) => [cx + (2 * u - 1) * hx, cy + (2 * v - 1) * hy];

    let vNorm2 = 0, vNormC = 0, dNorm2 = 0, dNormC = 0;
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const idx = j * N + i;
        if (!masks.interior[idx]) continue;
        const k = idx * 4;
        vNorm2 += vel.data[k] ** 2 + vel.data[k + 1] ** 2;
        vNormC++;
      }
    }
    const vRms = vNormC > 0 ? Math.sqrt(vNorm2 / vNormC) : 0;
    if (dye && dye.data) {
      const DN = dye.w;
      const step = Math.max(1, Math.floor(DN / 64));
      for (let j = 0; j < DN; j += step) {
        for (let i = 0; i < DN; i += step) {
          const k = (j * DN + i) * 4;
          dNorm2 += dye.data[k] ** 2 + dye.data[k + 1] ** 2 + dye.data[k + 2] ** 2 + dye.data[k + 3] ** 2;
          dNormC++;
        }
      }
    }
    const dRms = dNormC > 0 ? Math.sqrt(dNorm2 / dNormC) : 0;

    // 1. Wall-pairing equivariance: for every folded ghost cell adjacent to an interior cell,
    // verify vel(ghost) matches exact O(2,1) pushforward of vel(folded interior point)!
    // Also independently verify across each wall generator g_i in `walls` on points straddling wall i!
    genCount = walls.length;
    let sv2 = 0, sd2 = 0, cnt = 0;
    for (let wi = 0; wi < walls.length; wi++) {
      const wall = walls[wi];
      // Find interior cells whose folded neighbor across wall wi lies within the grid (r² < 0.92).
      // Sample along a small halo outside wall wi: points q with mdot(q, w) > -q.z (i.e. across wall wi) near wall wi.
      // Faster & exact: scan interior wall-adjacent cells and apply wall.g to push across the wall!
      const w = wall.w;
      let wSamples = 0;
      for (let j = 2; j < N - 2 && wSamples < 24; j += 2) {
        for (let i = 2; i < N - 2 && wSamples < 24; i += 2) {
          const idx = j * N + i;
          if (!masks.wallAdj[idx]) continue;
          const u = (i + 0.5) / N, v = (j + 0.5) / N;
          const z = uvToZ(u, v);
          if (z[0] * z[0] + z[1] * z[1] >= 0.90) continue;
          const q = fromDisc(z[0], z[1]);
          // Check if q is close to THIS wall bisector: zn = q.z*w.z - q.x*w.x - q.y*w.y ≈ q.z
          const zn = q[2] * w[2] - q[0] * w[0] - q[1] * w[1];
          if (Math.abs(zn - q[2]) > 0.25 * q[2]) continue;
          const pf = pushforwardHypVel(wall.g, z, [vel.data[idx * 4], vel.data[idx * 4 + 1]]);
          if (pf.zTo[0] * pf.zTo[0] + pf.zTo[1] * pf.zTo[1] >= 0.92) continue;
          const [u2, v2] = zToUv(pf.zTo);
          if (u2 < 0.02 || u2 > 0.98 || v2 < 0.02 || v2 > 0.98) continue;
          // Ensure target texel is not dead (-2)
          const ti = Math.floor(u2 * N), tj = Math.floor(v2 * N);
          if (!masks.active[tj * N + ti]) continue;
          const vImg = sample2D(vel.data, N, N, u2, v2, 'clamp', 'clamp');
          sv2 += (vImg[0] - pf.vTo[0]) ** 2 + (vImg[1] - pf.vTo[1]) ** 2;
          if (dye && dye.data) {
            const d0 = sample2D(dye.data, dye.w, dye.h, u, v, 'clamp', 'clamp');
            const dImg = sample2D(dye.data, dye.w, dye.h, u2, v2, 'clamp', 'clamp');
            sd2 += (dImg[0] - d0[0]) ** 2 + (dImg[1] - d0[1]) ** 2 + (dImg[2] - d0[2]) ** 2 + (dImg[3] - d0[3]) ** 2;
          }
          cnt++;
          wSamples++;
        }
      }
    }
    if (cnt > 0) {
      symVelErr = vRms > EPS ? Math.sqrt(sv2 / cnt) / vRms : 0;
      symDyeErr = dye && dRms > EPS ? Math.sqrt(sd2 / cnt) / dRms : null;
    }

    // 2. Mirror walls on H² (wall.flip && g^2 ≈ I): sample points right on the mirror bisector!
    let mf2 = 0, mc = 0;
    for (const wall of walls) {
      if (!wall.flip) continue;
      const g2 = mat3Mul(wall.g, wall.g);
      if (mat3DiffI(g2) > 1e-2) continue;
      mirrorCount++;
      // Normal vector in R^{2,1} of the mirror geodesic: n3 = w - (0,0,1), spacelike (mdot(n3,n3) > 0)!
      const n3 = [wall.w[0], wall.w[1], wall.w[2] - 1];
      const nNorm = Math.sqrt(Math.max(1e-12, mdot(n3, n3)));
      const nUnit = [n3[0] / nNorm, n3[1] / nNorm, n3[2] / nNorm];
      // Find wallAdj cells sitting right beside this mirror, project each onto the mirror geodesic.
      let mSamples = 0;
      for (let j = 2; j < N - 2 && mSamples < 24; j++) {
        for (let i = 2; i < N - 2 && mSamples < 24; i++) {
          const idx = j * N + i;
          if (!masks.wallAdj[idx]) continue;
          const u = (i + 0.5) / N, v = (j + 0.5) / N;
          const z = uvToZ(u, v);
          if (z[0] * z[0] + z[1] * z[1] >= 0.90) continue;
          const q = fromDisc(z[0], z[1]);
          const distSigned = mdot(q, nUnit);
          if (Math.abs(distSigned) > 0.08 * q[2]) continue;
          // Project q onto the mirror geodesic (mdot(qProj, nUnit) = 0)
          const qp = [q[0] - distSigned * nUnit[0], q[1] - distSigned * nUnit[1], q[2] - distSigned * nUnit[2]];
          const qLen = Math.sqrt(Math.max(1e-9, qp[2] * qp[2] - qp[0] * qp[0] - qp[1] * qp[1]));
          const qOn = [qp[0] / qLen, qp[1] / qLen, qp[2] / qLen];
          const zOn = toDisc(qOn);
          if (zOn[0] * zOn[0] + zOn[1] * zOn[1] >= 0.91) continue;
          const [um, vm] = zToUv(zOn);
          if (um < 0.02 || um > 0.98 || vm < 0.02 || vm > 0.98) continue;
          const [e1, e2] = poincareBasis(zOn[0], zOn[1]);
          // Tangent unit normal to mirror at qOn in (e1, e2) basis is (mdot(nUnit, e1), mdot(nUnit, e2))!
          const nx = mdot(nUnit, e1), ny = mdot(nUnit, e2);
          const nl = Math.hypot(nx, ny) || 1;
          const vOn = sample2D(vel.data, N, N, um, vm, 'clamp', 'clamp');
          const flux = (vOn[0] * nx + vOn[1] * ny) / nl;
          mf2 += flux * flux;
          mc++;
          mSamples++;
        }
      }
    }
    if (mc > 0) mirrorFluxErr = vRms > EPS ? Math.sqrt(mf2 / mc) / vRms : 0;

    // 3. Finite cone/corner points on H² (passed via geom.coneDiscPts = [[zx, zy], ...] folded into F)
    const conePts = geom.coneDiscPts || [];
    let cf2 = 0, cc = 0;
    for (const z of conePts) {
      if (z[0] * z[0] + z[1] * z[1] >= 0.90) continue;
      const [uc, vc] = zToUv(z);
      if (uc < 0.02 || uc > 0.98 || vc < 0.02 || vc > 0.98) continue;
      const ti = Math.floor(uc * N), tj = Math.floor(vc * N);
      if (!masks.active[tj * N + ti]) continue;
      const vcVal = sample2D(vel.data, N, N, uc, vc, 'clamp', 'clamp');
      cf2 += vcVal[0] ** 2 + vcVal[1] ** 2;
      cc++;
    }
    coneCount = cc;
    if (cc > 0) coneVelErr = vRms > EPS ? Math.sqrt(cf2 / cc) / vRms : 0;
  }

  return { symVelErr, symDyeErr, mirrorFluxErr, coneVelErr, genCount, mirrorCount, coneCount };
}

// =================================================================================================
// T5: Exact Area-Weighted Integrals (Kinetic Energy, Dye Mass, Analytical L2 Velocity Error)
// =================================================================================================

/**
 * Compute exact area-weighted kinetic energy E = 0.5 ∫ ‖v‖² dA, dye mass M = ∫ α dA,
 * total domain area, and optional L2 error against an analytical velocity function `velExact(p)`.
 */
export function computeConservationIntegrals({ kind, vel, dye = null, geom = {}, velExact = null }) {
  let area = 0, ke = 0, err2 = 0, ref2 = 0;
  let dyeMass = 0, dyeArea = 0;

  if (kind === 'S') {
    if (vel.isCubemap) {
      const N = vel.w;
      for (let f = 0; f < 6; f++) {
        const b = vel.faces[f];
        for (let j = 0; j < N; j++) {
          const v = (j + 0.5) / N;
          for (let i = 0; i < N; i++) {
            const u = (i + 0.5) / N;
            const dA = cubeTexelArea(f, i, j, N);
            const k = (j * N + i) * 4;
            const vx = b[k], vy = b[k + 1], vz = b[k + 2];
            area += dA;
            ke += 0.5 * (vx * vx + vy * vy + vz * vz) * dA;
            if (velExact) {
              const p = cubeDir(f, u, v);
              const ex = velExact(p);
              err2 += ((vx - ex[0]) ** 2 + (vy - ex[1]) ** 2 + (vz - ex[2]) ** 2) * dA;
              ref2 += (ex[0] ** 2 + ex[1] ** 2 + ex[2] ** 2) * dA;
            }
          }
        }
      }
      if (dye && dye.isCubemap) {
        const DN = dye.w;
        const step = Math.max(1, Math.floor(DN / 128));
        for (let f = 0; f < 6; f++) {
          const b = dye.faces[f];
          for (let j = 0; j < DN; j += step) {
            for (let i = 0; i < DN; i += step) {
              // Exact area of stride×stride block
              const p00 = cubeDir(f, i / DN, j / DN);
              const p10 = cubeDir(f, Math.min(DN, i + step) / DN, j / DN);
              const p01 = cubeDir(f, i / DN, Math.min(DN, j + step) / DN);
              const p11 = cubeDir(f, Math.min(DN, i + step) / DN, Math.min(DN, j + step) / DN);
              const dA = sphereTriArea(p00, p10, p11) + sphereTriArea(p00, p11, p01);
              const ci = Math.min(DN - 1, i + (step >> 1)), cj = Math.min(DN - 1, j + (step >> 1));
              const a = b[(cj * DN + ci) * 4 + 3];
              dyeArea += dA;
              dyeMass += a * dA;
            }
          }
        }
      }
    } else {
      const N = vel.w, b = vel.data;
      for (let j = 0; j < N; j++) {
        const v = (j + 0.5) / N;
        for (let i = 0; i < N; i++) {
          const u = (i + 0.5) / N;
          const dA = octTexelArea(i, j, N);
          const p = octDecode(u, v);
          const [e1, e2] = octBasisGLSL(p);
          const k = (j * N + i) * 4;
          const vx = b[k] * e1[0] + b[k + 1] * e2[0];
          const vy = b[k] * e1[1] + b[k + 1] * e2[1];
          const vz = b[k] * e1[2] + b[k + 1] * e2[2];
          area += dA;
          ke += 0.5 * (vx * vx + vy * vy + vz * vz) * dA;
          if (velExact) {
            const ex = velExact(p);
            err2 += ((vx - ex[0]) ** 2 + (vy - ex[1]) ** 2 + (vz - ex[2]) ** 2) * dA;
            ref2 += (ex[0] ** 2 + ex[1] ** 2 + ex[2] ** 2) * dA;
          }
        }
      }
      if (dye && dye.data) {
        const DN = dye.w, bD = dye.data;
        const step = Math.max(1, Math.floor(DN / 256));
        for (let j = 0; j < DN; j += step) {
          for (let i = 0; i < DN; i += step) {
            const p00 = octDecode(i / DN, j / DN);
            const p10 = octDecode(Math.min(DN, i + step) / DN, j / DN);
            const p01 = octDecode(i / DN, Math.min(DN, j + step) / DN);
            const p11 = octDecode(Math.min(DN, i + step) / DN, Math.min(DN, j + step) / DN);
            const dA = sphereTriArea(p00, p10, p11) + sphereTriArea(p00, p11, p01);
            const ci = Math.min(DN - 1, i + (step >> 1)), cj = Math.min(DN - 1, j + (step >> 1));
            dyeArea += dA;
            dyeMass += bD[(cj * DN + ci) * 4 + 3] * dA;
          }
        }
      }
    }
  } else if (kind === 'E') {
    const N = vel.w, b = vel.data;
    const e1 = geom.e1 || [1, 0], e2 = geom.e2 || [0, 1];
    const cellArea = Math.abs(e1[0] * e2[1] - e1[1] * e2[0]) / (N * N);
    for (let j = 0; j < N; j++) {
      const v = (j + 0.5) / N;
      for (let i = 0; i < N; i++) {
        const u = (i + 0.5) / N;
        const k = (j * N + i) * 4;
        const vx = b[k], vy = b[k + 1];
        area += cellArea;
        ke += 0.5 * (vx * vx + vy * vy) * cellArea;
        if (velExact) {
          const ex = velExact([u, v]);
          err2 += ((vx - ex[0]) ** 2 + (vy - ex[1]) ** 2) * cellArea;
          ref2 += (ex[0] ** 2 + ex[1] ** 2) * cellArea;
        }
      }
    }
    if (dye && dye.data) {
      const DN = dye.w, bD = dye.data;
      const dCell = Math.abs(e1[0] * e2[1] - e1[1] * e2[0]) / (DN * DN);
      for (let j = 0; j < DN; j++) {
        for (let i = 0; i < DN; i++) {
          dyeArea += dCell;
          dyeMass += bD[(j * DN + i) * 4 + 3] * dCell;
        }
      }
    }
  } else {
    // H²: integral over fundamental domain F with exact hyperbolic area element λ(z)² dx dy!
    const N = vel.w, b = vel.data;
    const [cx, cy] = geom.domCenter || [0, 0];
    const [hx, hy] = geom.domHalf || [0.96, 0.96];
    const dx = (2 * hx) / N, dy = (2 * hy) / N;
    const masks = geom.masks || buildHypMasks(geom.foldSim, N);
    for (let j = 0; j < N; j++) {
      const y = cy + (((j + 0.5) / N) * 2 - 1) * hy;
      for (let i = 0; i < N; i++) {
        const idx = j * N + i;
        if (!masks.interior[idx]) continue;
        const x = cx + (((i + 0.5) / N) * 2 - 1) * hx;
        const r2 = x * x + y * y;
        if (r2 >= 0.94) continue;
        const l = 2 / (1 - r2);
        const dA = l * l * dx * dy;
        const k = idx * 4;
        const vx = b[k], vy = b[k + 1];
        area += dA;
        ke += 0.5 * (vx * vx + vy * vy) * dA;
        if (velExact) {
          const ex = velExact([x, y]);
          err2 += ((vx - ex[0]) ** 2 + (vy - ex[1]) ** 2) * dA;
          ref2 += (ex[0] ** 2 + ex[1] ** 2) * dA;
        }
      }
    }
    if (dye && dye.data) {
      const DN = dye.w, bD = dye.data;
      const step = Math.max(1, Math.floor(DN / 160));
      const ddx = (2 * hx * step) / DN, ddy = (2 * hy * step) / DN;
      for (let j = 0; j < DN; j += step) {
        const y = cy + (((j + 0.5 * step) / DN) * 2 - 1) * hy;
        const sj = Math.min(N - 1, Math.floor(((j + 0.5 * step) / DN) * N));
        for (let i = 0; i < DN; i += step) {
          const si = Math.min(N - 1, Math.floor(((i + 0.5 * step) / DN) * N));
          if (!masks.interior[sj * N + si]) continue;
          const x = cx + (((i + 0.5 * step) / DN) * 2 - 1) * hx;
          const r2 = x * x + y * y;
          if (r2 >= 0.94) continue;
          const l = 2 / (1 - r2);
          const dA = l * l * ddx * ddy;
          const ci = Math.min(DN - 1, i + (step >> 1)), cj = Math.min(DN - 1, j + (step >> 1));
          dyeArea += dA;
          dyeMass += bD[(cj * DN + ci) * 4 + 3] * dA;
        }
      }
    }
  }

  return {
    area,
    ke,
    dyeMass,
    dyeArea,
    velL2Err: ref2 > 1e-12 ? Math.sqrt(err2 / ref2) : null,
  };
}

// =================================================================================================
// T7: Singularity / Cusp & Funnel Resolution & Truncation Metrics
// =================================================================================================

/**
 * Compute geometric texel resolution compression, dead-zone truncation (r²>=0.94 on H²),
 * and effective texel density across the active simulation domain.
 */
export function computeSingularityMetrics({ kind, vel, geom = {}, t3 = null }) {
  const N = vel.w;
  if (kind === 'S') {
    const sizes = [];
    if (vel.isCubemap) {
      for (let f = 0; f < 6; f++) {
        for (let j = 0; j < N; j += 2) {
          for (let i = 0; i < N; i += 2) {
            sizes.push(Math.sqrt(cubeTexelArea(f, i, j, N)));
          }
        }
      }
    } else {
      for (let j = 0; j < N; j += 2) {
        for (let i = 0; i < N; i += 2) {
          sizes.push(Math.sqrt(octTexelArea(i, j, N)));
        }
      }
    }
    sizes.sort((a, b) => a - b);
    const p10 = sizes[Math.floor(0.10 * sizes.length)] || 1e-6;
    const p50 = sizes[Math.floor(0.50 * sizes.length)] || 1e-6;
    const p99 = sizes[Math.min(sizes.length - 1, Math.floor(0.99 * sizes.length))] || p10;
    const maxS = sizes[sizes.length - 1] || p99;
    return {
      texelStretch: p99 / p10,
      maxTexelLen: maxS,
      medianTexelLen: p50,
      minTexelDensity: 1 / Math.max(1e-6, maxS),
      deadDomainFrac: 0,
      rimWallJump: 1.0,
      activeTexelCount: sizes.length,
    };
  }
  if (kind === 'E') {
    const e1 = geom.e1 || [1, 0], e2 = geom.e2 || [0, 1];
    const s1 = Math.hypot(e1[0], e1[1]) / N;
    const s2 = Math.hypot(e2[0], e2[1]) / N;
    const lo = Math.min(s1, s2), hi = Math.max(s1, s2);
    return {
      texelStretch: hi / Math.max(1e-6, lo),
      maxTexelLen: hi,
      medianTexelLen: 0.5 * (lo + hi),
      minTexelDensity: 1 / Math.max(1e-6, hi),
      deadDomainFrac: 0,
      rimWallJump: 1.0,
      activeTexelCount: N * N,
    };
  }

  // H²: evaluate conformal texel length Δs = λ(z) * (hx + hy) / N across F,
  // and count how much of F (using foldDye's interior indicator f.z > 0.5, or r² >= 0.94 inside F)
  // is truncated by the velocity dead zone (foldSim f.x < -1.5)!
  const [cx, cy] = geom.domCenter || [0, 0];
  const [hx, hy] = geom.domHalf || [0.96, 0.96];
  const hAvg = 0.5 * (hx + hy);
  const masks = geom.masks || buildHypMasks(geom.foldSim, N);
  const sizes = [];
  let fTotal = 0, fDead = 0;
  // Use foldSim to identify F cells: interior has !folded && !dead; dead inside F has f.x < -1.5 (and not on border 0/N-1)
  // Notice BAKE_FOLD_LUT_FS ONLY writes -2.0 when `steps == 0` (i.e. INSIDE fundamental domain F!) AND `(r2Raw >= 0.94 || onBorder)`.
  const fs = geom.foldSim;
  for (let j = 1; j < N - 1; j++) {
    const y = cy + (((j + 0.5) / N) * 2 - 1) * hy;
    for (let i = 1; i < N - 1; i++) {
      const idx = j * N + i;
      const x = cx + (((i + 0.5) / N) * 2 - 1) * hx;
      const r2 = x * x + y * y;
      if (masks.interior[idx]) {
        fTotal++;
        const lam = 2 / (1 - Math.min(0.985, r2));
        sizes.push(lam * (2 * hAvg) / N);
      } else if (fs && fs[idx * 4] < -1.5 && r2 < 0.996) {
        // Inside F (steps == 0) but truncated because r2Raw >= 0.94!
        fTotal++;
        fDead++;
      }
    }
  }
  sizes.sort((a, b) => a - b);
  const p10 = sizes.length ? sizes[Math.floor(0.10 * sizes.length)] : 1e-6;
  const p50 = sizes.length ? sizes[Math.floor(0.50 * sizes.length)] : 1e-6;
  const p99 = sizes.length ? sizes[Math.min(sizes.length - 1, Math.floor(0.99 * sizes.length))] : p10;
  const maxS = sizes.length ? sizes[sizes.length - 1] : p99;
  const rimWallJump = t3 && t3.seamDetail && t3.seamDetail.rimCount > 0 ? t3.seamDetail.rimVelRatio : 1.0;

  return {
    texelStretch: p99 / Math.max(1e-6, p10),
    maxTexelLen: maxS,
    medianTexelLen: p50,
    minTexelDensity: 1 / Math.max(1e-6, maxS),
    deadDomainFrac: fTotal > 0 ? fDead / fTotal : 0,
    rimWallJump,
    activeTexelCount: sizes.length,
    deadTexelCount: fDead,
    boxAspect: Math.max(hx, hy) / Math.max(1e-6, Math.min(hx, hy)),
  };
}

// =================================================================================================
// Overall Faithfulness Verdict Evaluation (T1–T4 + T7 for a live run)
// =================================================================================================

export function evaluateLiveRun({ t1, t2Vel, t2Div, t2Screen, t3, t4, t7 = null, screen = null }) {
  const grades = {
    // T1 (Incompressibility)
    divNormRms: gradeMetric('divNormRms', t1.divNormRms),
    divNormMax: gradeMetric('divNormMax', t1.divNormMax),
    ...(t1.tangencyErr > 0 ? { tangencyErr: gradeMetric('tangencyErr', t1.tangencyErr) } : {}),
    speedClampFrac: gradeMetric('speedClampFrac', t1.speedClampFrac),
    // T2 (Temporal Smoothness: Period-2 30 Hz + Period-4 15 Hz Strobe)
    velD1OverD2: gradeMetric('velD1OverD2', t2Vel.d1OverD2),
    velNyquist: gradeMetric('velNyquist', t2Vel.nyquistPower),
    velP2Frac: gradeMetric('velP2Frac', t2Vel.p2Frac),
    divNyquist: gradeMetric('divNyquist', t2Div.nyquistPower),
    screenD1OverD2: gradeMetric('screenD1OverD2', t2Screen.d1OverD2),
    screenNyquist: gradeMetric('screenNyquist', t2Screen.nyquistPower),
    screenP2Frac: gradeMetric('screenP2Frac', t2Screen.p2Frac),
    screenP4Frac: gradeMetric('screenP4Frac', t2Screen.p4Frac),
    screenP4MaxAmp: gradeMetric('screenP4MaxAmp', (t2Screen.p4Count || 0) >= 3 ? t2Screen.p4MaxAmp : 0),
    // T3 (Spatial Regularity + Screen-Space Resolution / Blurriness)
    checkerVel: gradeMetric('checkerVel', t3.checkerVel),
    checkerPress: gradeMetric('checkerPress', t3.checkerPress),
    seamRatioVel: gradeMetric('seamRatioVel', t3.seamRatioVel),
    seamRatioDye: gradeMetric('seamRatioDye', t3.seamRatioDye),
    ...(screen ? {
      centerDyePxP90: gradeMetric('centerDyePxP90', screen.centerDyePxP90),
      dyePxP90: gradeMetric('dyePxP90', screen.dyePxP90),
      centerSimPxP90: gradeMetric('centerSimPxP90', screen.centerSimPxP90),
      visibleDeadFrac: gradeMetric('visibleDeadFrac', screen.visibleDeadFrac),
    } : {}),
    // T4 (Orbifold Symmetry)
    symVelErr: gradeMetric('symVelErr', t4.symVelErr),
    symDyeErr: gradeMetric('symDyeErr', t4.symDyeErr),
    mirrorFluxErr: gradeMetric('mirrorFluxErr', t4.mirrorFluxErr),
    coneVelErr: gradeMetric('coneVelErr', t4.coneVelErr),
    // T7 (Singularity / Cusp & Funnel Resolution)
    ...(t7 ? {
      texelStretch: gradeMetric('texelStretch', t7.texelStretch),
      deadDomainFrac: gradeMetric('deadDomainFrac', t7.deadDomainFrac),
      ...(t7.rimWallJump > 1.0001 ? { rimWallJump: gradeMetric('rimWallJump', t7.rimWallJump) } : {}),
    } : {}),
  };

  const t1Grade = combineGrades({ divNormRms: grades.divNormRms, divNormMax: grades.divNormMax, tangencyErr: grades.tangencyErr });
  const t2Grade = combineGrades({
    velD1OverD2: grades.velD1OverD2, velNyquist: grades.velNyquist, velP2Frac: grades.velP2Frac,
    divNyquist: grades.divNyquist,
    screenD1OverD2: grades.screenD1OverD2, screenNyquist: grades.screenNyquist, screenP2Frac: grades.screenP2Frac,
    screenP4Frac: grades.screenP4Frac, screenP4MaxAmp: grades.screenP4MaxAmp,
  });
  const t3Grade = combineGrades({
    checkerVel: grades.checkerVel, checkerPress: grades.checkerPress,
    seamRatioVel: grades.seamRatioVel, seamRatioDye: grades.seamRatioDye,
    ...(screen ? {
      centerDyePxP90: grades.centerDyePxP90, dyePxP90: grades.dyePxP90,
      centerSimPxP90: grades.centerSimPxP90, visibleDeadFrac: grades.visibleDeadFrac,
    } : {}),
  });
  const t4Grade = combineGrades({
    symVelErr: grades.symVelErr, symDyeErr: grades.symDyeErr,
    mirrorFluxErr: grades.mirrorFluxErr, coneVelErr: grades.coneVelErr,
  });
  const t7Grade = t7 ? combineGrades({
    texelStretch: grades.texelStretch,
    deadDomainFrac: grades.deadDomainFrac,
    rimWallJump: grades.rimWallJump,
  }) : { status: 'na', maxRatio: 0, margin: 1, worstKey: null };

  // Screen-Space Faithfulness verdict: anchored strictly on what affects visible pixels on screen
  // (screen temporal flicker/strobe + screen blurriness/dead-zone + screen-weighted PDE/seam/symmetry).
  const screenGrade = combineGrades({
    screenD1OverD2: grades.screenD1OverD2,
    screenNyquist: grades.screenNyquist,
    screenP2Frac: grades.screenP2Frac,
    screenP4Frac: grades.screenP4Frac,
    screenP4MaxAmp: grades.screenP4MaxAmp,
    ...(screen ? {
      centerDyePxP90: grades.centerDyePxP90,
      dyePxP90: grades.dyePxP90,
      centerSimPxP90: grades.centerSimPxP90,
      visibleDeadFrac: grades.visibleDeadFrac,
      ...(screen.screenDivNormRms !== undefined ? { screenDivNormRms: gradeMetric('divNormRms', screen.screenDivNormRms) } : {}),
      ...(screen.screenVelNyq !== undefined ? { screenVelNyq: gradeMetric('velNyquist', screen.screenVelNyq) } : {}),
    } : {}),
    seamRatioDye: grades.seamRatioDye,
    symDyeErr: grades.symDyeErr,
  });

  const overall = combineGrades(grades);
  if (t1.nanCount > 0) {
    overall.status = 'FAIL';
    overall.maxRatio = Infinity;
    overall.margin = -Infinity;
    overall.worstKey = 'nanCount';
  }
  return { overall, screenVerdict: screenGrade, byTest: { T1: t1Grade, T2: t2Grade, T3: t3Grade, T4: t4Grade, T7: t7Grade }, grades };
}
