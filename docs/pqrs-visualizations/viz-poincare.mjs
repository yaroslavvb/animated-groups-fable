// viz-poincare.mjs — Poincaré Series / Radial Kernel Fields visualizer
// Evaluates F(z) = sum_{gamma, k} c_k * K_k(d(z, gamma z_k), phi) per pixel in a custom WebGL2 fragment shader.

import {
  GH, GE, solidOf, canonicalFaces, canonicalStar, featureOrder,
  kindOf, signatureOf, apply, inv, invH,
} from './pqrs-engine.mjs';
import { cameraMatrix } from './orbifold-mesh.mjs';
import { mountVisualizer } from './pqrs-shell.mjs';

const TAU = 2 * Math.PI;
const MAX_ORBIT_PTS = 896;
const TEX_WIDTH = 256;

// Distinct weights & phases per cone point (P, Q, R, S) + asymmetric interior seed
const CONE_AMPS = [1.05, 0.91, 0.80, 0.72];
const CONE_PHASES = [0.0, 1.48, 2.92, 4.38];
const SEED_BASE_PHASE = 5.32;
const SEED_BARY_BY_FEAT = [0.47, 0.31, 0.22, 0.17];

const STYLES = [
  { value: 'stained', label: 'Stained Glass' },
  { value: 'contour', label: 'Contour Waves' },
  { value: 'swirl', label: 'Chiral Swirl' },
  { value: 'bands', label: 'Phase Bands' },
];

const PALETTES = [
  { value: 'oceanic', label: 'Aegean Teal & Amber' },
  { value: 'indigo', label: 'Indigo & Vermilion' },
  { value: 'botanical', label: 'Emerald & Gold' },
  { value: 'obsidian', label: 'Obsidian & Rose' },
  { value: 'prism', label: 'Harmonic Phase' },
];

const STYLE_ID = { stained: 0, contour: 1, swirl: 2, bands: 3 };
const PALETTE_ID = { oceanic: 0, indigo: 1, botanical: 2, obsidian: 3, prism: 4 };

const ARTISTIC_PRESETS = [
  {
    label: 'Chiral Glass',
    values: { style: 'stained', alpha: 2.15, beta: 2.4, omega: 4.6, seedWeight: 0.75, palette: 'oceanic' },
  },
  {
    label: 'Rippling Wells',
    values: { style: 'contour', alpha: 1.65, beta: 1.4, omega: 8.4, seedWeight: 0.55, palette: 'indigo' },
  },
  {
    label: 'Vortex Lattice',
    values: { style: 'swirl', alpha: 1.85, beta: 4.5, omega: 3.2, seedWeight: 0.90, palette: 'obsidian' },
  },
  {
    label: 'Winding Sectors',
    values: { style: 'bands', alpha: 2.45, beta: -2.8, omega: 2.2, seedWeight: 0.65, palette: 'prism' },
  },
];

const VS_SRC = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec2 aPos;
out vec2 vNdc;
void main() {
  vNdc = aPos;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FS_SRC = `#version 300 es
precision highp float;
precision highp int;

in vec2 vNdc;

uniform int uKind;              // 0 = E, 1 = H
uniform vec3 uInvCam0;
uniform vec3 uInvCam1;
uniform vec3 uInvCam2;
uniform vec2 uInvScale;
uniform float uPixelWidth;

uniform sampler2D uOrbitTex;
uniform int uNumPts;
uniform vec2 uGenWeight[5];     // (amp, basePhase)

uniform float uAlpha;
uniform float uBeta;
uniform float uOmega;
uniform float uCutoffD;
uniform float uCoshCutoff;
uniform float uDist2Cutoff;
uniform int uStyle;             // 0=stained, 1=contour, 2=swirl, 3=bands
uniform int uPalette;           // 0..4

out vec4 fragColor;

vec3 paletteColor(float t, int pal) {
  float u = fract(t);
  if (pal == 1) {
    // Indigo & Vermilion
    vec3 a = vec3(0.08, 0.14, 0.36);
    vec3 b = vec3(0.95, 0.94, 0.90);
    vec3 c = vec3(0.84, 0.34, 0.04);
    vec3 d = vec3(0.06, 0.45, 0.70);
    if (u < 0.25) return mix(a, d, u * 4.0);
    if (u < 0.50) return mix(d, b, (u - 0.25) * 4.0);
    if (u < 0.75) return mix(b, c, (u - 0.50) * 4.0);
    return mix(c, a, (u - 0.75) * 4.0);
  }
  if (pal == 2) {
    // Emerald & Gold
    vec3 a = vec3(0.05, 0.24, 0.20);
    vec3 b = vec3(0.14, 0.58, 0.46);
    vec3 c = vec3(0.96, 0.95, 0.89);
    vec3 d = vec3(0.86, 0.62, 0.12);
    if (u < 0.25) return mix(a, b, u * 4.0);
    if (u < 0.50) return mix(b, c, (u - 0.25) * 4.0);
    if (u < 0.75) return mix(c, d, (u - 0.50) * 4.0);
    return mix(d, a, (u - 0.75) * 4.0);
  }
  if (pal == 3) {
    // Obsidian & Rose
    vec3 a = vec3(0.09, 0.08, 0.15);
    vec3 b = vec3(0.55, 0.18, 0.45);
    vec3 c = vec3(0.96, 0.54, 0.44);
    vec3 d = vec3(0.98, 0.93, 0.82);
    if (u < 0.25) return mix(a, b, u * 4.0);
    if (u < 0.50) return mix(b, c, (u - 0.25) * 4.0);
    if (u < 0.75) return mix(c, d, (u - 0.50) * 4.0);
    return mix(d, a, (u - 0.75) * 4.0);
  }
  if (pal == 4) {
    // Harmonic Phase
    float ang = u * 6.28318530718;
    return 0.56 + 0.40 * vec3(cos(ang), cos(ang - 2.0943951), cos(ang + 2.0943951));
  }
  // 0: Aegean Teal & Amber
  vec3 c0 = vec3(0.05, 0.28, 0.34);
  vec3 c1 = vec3(0.10, 0.55, 0.54);
  vec3 c2 = vec3(0.95, 0.94, 0.88);
  vec3 c3 = vec3(0.85, 0.48, 0.06);
  if (u < 0.25) return mix(c0, c1, u * 4.0);
  if (u < 0.50) return mix(c1, c2, (u - 0.25) * 4.0);
  if (u < 0.75) return mix(c2, c3, (u - 0.50) * 4.0);
  return mix(c3, c0, (u - 0.75) * 4.0);
}

void main() {
  vec2 p = vNdc * uInvScale;
  float alphaMask = 1.0;
  float rimFactor = 0.0;
  vec3 z;

  if (uKind == 1) {
    float r2 = dot(p, p);
    float r = sqrt(r2);
    if (r > 1.0 + uPixelWidth) discard;
    alphaMask = 1.0 - smoothstep(1.0 - uPixelWidth, 1.0 + uPixelWidth, r);
    rimFactor = smoothstep(1.0 - 1.5 * uPixelWidth, 1.0 - 0.3 * uPixelWidth, r) * alphaMask;
    float r2c = min(r2, 0.9985);
    float k = 1.0 / max(1e-4, 1.0 - r2c);
    vec3 c = vec3(2.0 * p.x * k, 2.0 * p.y * k, (1.0 + r2c) * k);
    z = vec3(dot(uInvCam0, c), dot(uInvCam1, c), dot(uInvCam2, c));
  } else {
    vec3 c = vec3(p.x, p.y, 1.0);
    z = vec3(dot(uInvCam0, c), dot(uInvCam1, c), 1.0);
  }

  vec2 F = vec2(0.0);
  for (int i = 0; i < 1024; i++) {
    if (i >= uNumPts) break;
    int t0 = i * 2;
    int t1 = t0 + 1;
    vec4 d0 = texelFetch(uOrbitTex, ivec2(t0 & 255, t0 >> 8), 0);
    vec4 d1 = texelFetch(uOrbitTex, ivec2(t1 & 255, t1 >> 8), 0);
    vec3 q = d0.xyz;
    float ord = d0.w;
    vec3 u1 = d1.xyz;
    int gen = int(d1.w + 0.5);

    float d;
    float phi;
    if (uKind == 1) {
      float ch = z.z * q.z - dot(z.xy, q.xy);
      if (ch > uCoshCutoff) continue;
      vec3 dz = z - q;
      float dd = dot(dz.xy, dz.xy) - dz.z * dz.z;
      d = dd < 4.0
        ? 2.0 * asinh(0.5 * sqrt(max(0.0, dd)))
        : acosh(max(1.0, ch));
      vec3 u2 = vec3(
        q.y * u1.z - q.z * u1.y,
        q.z * u1.x - q.x * u1.z,
        -(q.x * u1.y - q.y * u1.x)
      );
      float cx = dot(z.xy, u1.xy) - z.z * u1.z;
      float cy = dot(z.xy, u2.xy) - z.z * u2.z;
      phi = atan(cy, cx);
    } else {
      vec2 delta = z.xy - q.xy;
      float d2 = dot(delta, delta);
      if (d2 > uDist2Cutoff) continue;
      d = sqrt(d2);
      float cx = dot(delta, u1.xy);
      float cy = delta.y * u1.x - delta.x * u1.y;
      phi = atan(cy, cx);
    }

    float taper = 1.0 - smoothstep(0.84 * uCutoffD, uCutoffD, d);
    float env = exp(-uAlpha * d) * taper;
    vec2 gw = uGenWeight[gen];
    float radialPhase = gw.y + uOmega * d + uBeta * d;
    float swirlTerm = d / (d + 0.16);
    float angPhase = radialPhase + ord * phi;
    vec2 kIso = vec2(cos(radialPhase), sin(radialPhase));
    vec2 kChi = vec2(cos(angPhase), sin(angPhase));
    F += (gw.x * env) * (0.52 * kIso + 0.78 * swirlTerm * kChi);
  }

  float mag = length(F);
  float phase = atan(F.y, F.x) / 6.28318530718 + 0.5;
  float logMag = log(1.0 + mag * 2.4);
  vec3 rgb;

  if (uStyle == 0) {
    // Stained Glass: phase-colored cells with anti-aliased leading lines on phase quadrants & magnitude contours
    float lum = 0.42 + 0.58 * tanh(mag * 1.45);
    rgb = paletteColor(phase + 0.08 * logMag, uPalette) * lum;
    float fP = phase * 6.0;
    float dP = abs(fract(fP - 0.5) - 0.5) / max(1e-4, fwidth(fP));
    float leadP = 1.0 - smoothstep(0.55, 1.45, dP);
    float fM = logMag * 3.2;
    float dM = abs(fract(fM - 0.5) - 0.5) / max(1e-4, fwidth(fM));
    float leadM = 1.0 - smoothstep(0.55, 1.45, dM);
    float lead = clamp(max(leadP, 0.8 * leadM), 0.0, 1.0);
    rgb = mix(rgb, vec3(0.08, 0.08, 0.10), lead * 0.72);
  } else if (uStyle == 1) {
    // Contour Waves: smooth signed Re(F) + crisp topographic wave crests
    float u = 0.5 + 0.48 * tanh(F.x * 1.35);
    rgb = paletteColor(0.75 * u + 0.12 * phase, uPalette);
    float fW = logMag * 5.5;
    float dW = abs(fract(fW - 0.5) - 0.5) / max(1e-4, fwidth(fW));
    float lineW = 1.0 - smoothstep(0.55, 1.45, dW);
    float fZ = F.x * 2.2;
    float dZ = abs(F.x) / max(1e-4, fwidth(F.x));
    float zeroLine = 1.0 - smoothstep(0.6, 1.6, dZ);
    rgb = mix(rgb, vec3(0.07, 0.08, 0.10), max(lineW * 0.58, zeroLine * 0.78));
  } else if (uStyle == 2) {
    // Chiral Swirl: helical phase ribbons & glowing magnitude filaments
    float spiral = phase + 0.35 * logMag;
    float ribbon = 0.5 + 0.5 * cos((phase * 4.0 + logMag * 3.5) * 6.28318530718);
    rgb = paletteColor(spiral, uPalette) * (0.42 + 0.58 * tanh(mag * 1.3));
    rgb = mix(rgb, rgb * 1.32 + vec3(0.07), smoothstep(0.72, 0.98, ribbon) * 0.55);
    float fS = (phase * 4.0 + logMag * 3.5);
    float dS = abs(fract(fS - 0.5) - 0.5) / max(1e-4, fwidth(fS));
    float ridge = 1.0 - smoothstep(0.6, 1.5, dS);
    rgb = mix(rgb, vec3(0.06, 0.06, 0.08), ridge * 0.38);
  } else {
    // Phase Bands: quantized conformal phase sectors + magnitude steps
    float sectors = 12.0;
    float qPhase = (floor(phase * sectors) + 0.5) / sectors;
    float rings = 4.0;
    float bandM = floor(clamp(logMag, 0.0, 2.0) * rings) / rings;
    rgb = paletteColor(qPhase, uPalette) * (0.48 + 0.52 * (0.3 + 0.7 * bandM));
    float fSec = phase * sectors;
    float dSec = abs(fract(fSec - 0.5) - 0.5) / max(1e-4, fwidth(fSec));
    float lineSec = 1.0 - smoothstep(0.5, 1.4, dSec);
    rgb = mix(rgb, vec3(0.10, 0.10, 0.12), lineSec * 0.45);
  }

  if (uKind == 1) {
    rgb = mix(rgb, vec3(0.32, 0.32, 0.36), rimFactor * 0.55);
  }
  fragColor = vec4(rgb, alphaMask);
}`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const msg = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error('Poincaré shader compile error: ' + msg);
  }
  return s;
}

function linkProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const msg = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error('Poincaré program link error: ' + msg);
  }
  return p;
}

/** Computes the 5 home generators (P, Q, R, S + intrinsic asymmetric interior seed) intrinsically from canonicalStar. */
function getHomeGenerators(state) {
  const sol = solidOf(state);
  const star = canonicalStar(sol);
  const kind = star.kind;
  const G = kind === 'H' ? GH : GE;
  const conePts = [star.P[0], star.P[1], star.P[2], star.W[0]];
  const neighborIdx = [1, 2, 0, 0];
  const gens = [];

  const tangentToward = (pt, nb) => {
    if (kind === 'H') {
      const F = G.frame(pt, nb);
      return [F[0], F[3], F[6]];
    }
    const dx = nb[0] - pt[0];
    const dy = nb[1] - pt[1];
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len, 0];
  };

  for (let feat = 0; feat < 4; feat++) {
    const pt = conePts[feat];
    const nb = conePts[neighborIdx[feat]];
    gens.push({
      pt,
      e1: tangentToward(pt, nb),
      order: featureOrder(state, feat),
      gen: feat,
    });
  }

  // Intrinsic asymmetric interior seed point inside canonicalFaces(sol)[0] (opp = 3, features {0,1,2})
  const fc0 = canonicalFaces(sol)[0];
  const ws = fc0.f.map((f) => SEED_BARY_BY_FEAT[f]);
  const wSum = ws[0] + ws[1] + ws[2];
  const seedPt = G.norm([
    (ws[0] * fc0.P[0][0] + ws[1] * fc0.P[1][0] + ws[2] * fc0.P[2][0]) / wSum,
    (ws[0] * fc0.P[0][1] + ws[1] * fc0.P[1][1] + ws[2] * fc0.P[2][1]) / wSum,
    (ws[0] * fc0.P[0][2] + ws[1] * fc0.P[1][2] + ws[2] * fc0.P[2][2]) / wSum,
  ]);
  gens.push({
    pt: seedPt,
    e1: tangentToward(seedPt, conePts[0]),
    order: 1,
    gen: 4,
  });
  return gens;
}

/** Deduplicates orbit images of the 5 generators under `tiles` and sorts nearest to camera center. */
function buildOrbitPoints(state, tiles, camera) {
  const kind = kindOf(state);
  const isH = kind === 'H';
  const G = isH ? GH : GE;
  const gens = getHomeGenerators(state);
  const Vcam = cameraMatrix(kind, camera);
  const invV = isH ? invH(Vcam) : inv(Vcam);
  const camCenter = apply(invV, [0, 0, 1]);

  const seen = new Map();
  const pts = [];

  for (let gIdx = 0; gIdx < gens.length; gIdx++) {
    const { pt, e1, order, gen } = gens[gIdx];
    for (let ti = 0; ti < tiles.length; ti++) {
      const M = tiles[ti].M;
      const q = apply(M, pt);
      let u1;
      if (isH) {
        u1 = [
          M[0] * e1[0] + M[1] * e1[1] + M[2] * e1[2],
          M[3] * e1[0] + M[4] * e1[1] + M[5] * e1[2],
          M[6] * e1[0] + M[7] * e1[1] + M[8] * e1[2],
        ];
      } else {
        u1 = [
          M[0] * e1[0] + M[1] * e1[1],
          M[3] * e1[0] + M[4] * e1[1],
          0,
        ];
      }

      // Spatial deduplication per generator (cone points have order-p stabilizers)
      const qScale = isH ? 180 / Math.max(1, q[2]) : 200;
      const key = `${gIdx}:${Math.round(q[0] * qScale)},${Math.round(q[1] * qScale)}`;
      let dup = false;
      const bucket = seen.get(key);
      if (bucket) {
        for (let b = 0; b < bucket.length; b++) {
          if (G.dist(bucket[b], q) < 2e-3) {
            dup = true;
            break;
          }
        }
      }
      if (dup) continue;
      if (bucket) bucket.push(q);
      else seen.set(key, [q]);

      const dKey = isH
        ? q[2] * camCenter[2] - q[0] * camCenter[0] - q[1] * camCenter[1]
        : (q[0] - camCenter[0]) ** 2 + (q[1] - camCenter[1]) ** 2;

      pts.push({ q, u1, order, gen, dKey });
    }
  }

  pts.sort((a, b) => a.dKey - b.dKey);
  return pts.length > MAX_ORBIT_PTS ? pts.slice(0, MAX_ORBIT_PTS) : pts;
}

// ---- WebGL2 Custom Shader Pipeline ----
function createPoincareGL(canvas) {
  const gl = canvas.getContext('webgl2', {
    preserveDrawingBuffer: true,
    antialias: true,
    alpha: true,
  });
  if (!gl) return null;

  const prog = linkProgram(gl, VS_SRC, FS_SRC);
  const vao = gl.createVertexArray();
  const quadBuf = gl.createBuffer();
  const orbitTex = gl.createTexture();

  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const texHeight = Math.ceil((MAX_ORBIT_PTS * 2) / TEX_WIDTH);
  const texData = new Float32Array(TEX_WIDTH * texHeight * 4);
  gl.bindTexture(gl.TEXTURE_2D, orbitTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TEX_WIDTH, texHeight, 0, gl.RGBA, gl.FLOAT, texData);
  gl.bindTexture(gl.TEXTURE_2D, null);

  const loc = (name) => gl.getUniformLocation(prog, name);
  const locs = {
    uKind: loc('uKind'),
    uInvCam0: loc('uInvCam0'),
    uInvCam1: loc('uInvCam1'),
    uInvCam2: loc('uInvCam2'),
    uInvScale: loc('uInvScale'),
    uPixelWidth: loc('uPixelWidth'),
    uOrbitTex: loc('uOrbitTex'),
    uNumPts: loc('uNumPts'),
    uGenWeight: loc('uGenWeight'),
    uAlpha: loc('uAlpha'),
    uBeta: loc('uBeta'),
    uOmega: loc('uOmega'),
    uCutoffD: loc('uCutoffD'),
    uCoshCutoff: loc('uCoshCutoff'),
    uDist2Cutoff: loc('uDist2Cutoff'),
    uStyle: loc('uStyle'),
    uPalette: loc('uPalette'),
  };

  let uploadedCount = 0;

  function uploadOrbitPoints(pts) {
    uploadedCount = Math.min(pts.length, MAX_ORBIT_PTS);
    for (let i = 0; i < uploadedCount; i++) {
      const p = pts[i];
      const o0 = i * 8;
      texData[o0] = p.q[0];
      texData[o0 + 1] = p.q[1];
      texData[o0 + 2] = p.q[2];
      texData[o0 + 3] = p.order;
      texData[o0 + 4] = p.u1[0];
      texData[o0 + 5] = p.u1[1];
      texData[o0 + 6] = p.u1[2];
      texData[o0 + 7] = p.gen;
    }
    const rows = Math.max(1, Math.ceil((uploadedCount * 2) / TEX_WIDTH));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, orbitTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEX_WIDTH, rows, gl.RGBA, gl.FLOAT, texData);
  }

  function draw(ctx) {
    const { state, camera, artistic, canvas } = ctx;
    const w = canvas.width || 1;
    const h = canvas.height || 1;
    const kindStr = kindOf(state);
    const isH = kindStr === 'H';
    const Vcam = cameraMatrix(kindStr, camera);
    const invV = isH ? invH(Vcam) : inv(Vcam);

    const zoom = camera?.zoom || 1;
    const minDim = Math.min(w, h);
    const radiusPx = isH ? 0.46 * minDim : (0.46 * minDim) / 2.2;
    const invScaleX = (0.5 * w) / Math.max(1, zoom * radiusPx);
    const invScaleY = (0.5 * h) / Math.max(1, zoom * radiusPx);

    const alpha = artistic.alpha;
    const cutoffD = Math.min(7.2, 6.4 / Math.max(0.45, alpha));

    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND);

    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, orbitTex);
    gl.uniform1i(locs.uOrbitTex, 0);
    gl.uniform1i(locs.uKind, isH ? 1 : 0);
    gl.uniform3f(locs.uInvCam0, invV[0], invV[1], invV[2]);
    gl.uniform3f(locs.uInvCam1, invV[3], invV[4], invV[5]);
    gl.uniform3f(locs.uInvCam2, invV[6], invV[7], invV[8]);
    gl.uniform2f(locs.uInvScale, invScaleX, invScaleY);
    gl.uniform1f(locs.uPixelWidth, 1.5 / Math.max(1, zoom * radiusPx));
    gl.uniform1i(locs.uNumPts, uploadedCount);

    const gw = new Float32Array([
      CONE_AMPS[0], CONE_PHASES[0],
      CONE_AMPS[1], CONE_PHASES[1],
      CONE_AMPS[2], CONE_PHASES[2],
      CONE_AMPS[3], CONE_PHASES[3],
      artistic.seedWeight, SEED_BASE_PHASE,
    ]);
    gl.uniform2fv(locs.uGenWeight, gw);
    gl.uniform1f(locs.uAlpha, alpha);
    gl.uniform1f(locs.uBeta, artistic.beta);
    gl.uniform1f(locs.uOmega, artistic.omega);
    gl.uniform1f(locs.uCutoffD, cutoffD);
    gl.uniform1f(locs.uCoshCutoff, Math.cosh(cutoffD));
    gl.uniform1f(locs.uDist2Cutoff, cutoffD * cutoffD);
    gl.uniform1i(locs.uStyle, STYLE_ID[artistic.style] ?? 0);
    gl.uniform1i(locs.uPalette, PALETTE_ID[artistic.palette] ?? 0);

    gl.bindVertexArray(vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  return { uploadOrbitPoints, draw };
}

// ---- Clean Canvas2D Fallback ----
function paletteJS(u, pal) {
  const t = u - Math.floor(u);
  const mix3 = (a, b, s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];
  if (pal === 4) {
    const ang = t * TAU;
    return [0.56 + 0.4 * Math.cos(ang), 0.56 + 0.4 * Math.cos(ang - TAU / 3), 0.56 + 0.4 * Math.cos(ang + TAU / 3)];
  }
  const stops = pal === 1
    ? [[0.08, 0.14, 0.36], [0.06, 0.45, 0.70], [0.95, 0.94, 0.90], [0.84, 0.34, 0.04]]
    : pal === 2
    ? [[0.05, 0.24, 0.20], [0.14, 0.58, 0.46], [0.96, 0.95, 0.89], [0.86, 0.62, 0.12]]
    : pal === 3
    ? [[0.09, 0.08, 0.15], [0.55, 0.18, 0.45], [0.96, 0.54, 0.44], [0.98, 0.93, 0.82]]
    : [[0.05, 0.28, 0.34], [0.10, 0.55, 0.54], [0.95, 0.94, 0.88], [0.85, 0.48, 0.06]];
  const seg = Math.min(3, Math.floor(t * 4));
  return mix3(stops[seg], stops[(seg + 1) % 4], t * 4 - seg);
}

function drawCanvas2DFallback(ctx, orbitPts) {
  const { state, camera, artistic, canvas } = ctx;
  const c2d = canvas.getContext('2d');
  if (!c2d) return;
  const w = canvas.width || 1, h = canvas.height || 1;
  const kindStr = kindOf(state);
  const isH = kindStr === 'H';
  const Vcam = cameraMatrix(kindStr, camera);
  const invV = isH ? invH(Vcam) : inv(Vcam);
  const zoom = camera?.zoom || 1;
  const minDim = Math.min(w, h);
  const radiusPx = isH ? 0.46 * minDim : (0.46 * minDim) / 2.2;

  const rw = Math.max(48, Math.min(180, Math.round(w / 4)));
  const rh = Math.max(48, Math.min(180, Math.round(h / 4)));
  const img = c2d.createImageData(rw, rh);
  const data = img.data;
  const nPts = Math.min(orbitPts.length, 240);
  const alpha = artistic.alpha;
  const beta = artistic.beta;
  const omega = artistic.omega;
  const amps = [CONE_AMPS[0], CONE_AMPS[1], CONE_AMPS[2], CONE_AMPS[3], artistic.seedWeight];
  const phases = [CONE_PHASES[0], CONE_PHASES[1], CONE_PHASES[2], CONE_PHASES[3], SEED_BASE_PHASE];
  const pal = PALETTE_ID[artistic.palette] ?? 0;
  const style = STYLE_ID[artistic.style] ?? 0;

  for (let py = 0; py < rh; py++) {
    const sy = ((py + 0.5) / rh) * h;
    const planeY = -(sy - h * 0.5) / (zoom * radiusPx);
    for (let px = 0; px < rw; px++) {
      const sx = ((px + 0.5) / rw) * w;
      const planeX = (sx - w * 0.5) / (zoom * radiusPx);
      const off = 4 * (py * rw + px);
      let zx, zy, zz = 1;
      if (isH) {
        const r2 = planeX * planeX + planeY * planeY;
        if (r2 >= 1) { data[off + 3] = 0; continue; }
        const k = 1 / Math.max(1e-4, 1 - r2);
        const cz = (1 + r2) * k;
        const cx = 2 * planeX * k, cy = 2 * planeY * k;
        zx = invV[0] * cx + invV[1] * cy + invV[2] * cz;
        zy = invV[3] * cx + invV[4] * cy + invV[5] * cz;
        zz = invV[6] * cx + invV[7] * cy + invV[8] * cz;
      } else {
        zx = invV[0] * planeX + invV[1] * planeY + invV[2];
        zy = invV[3] * planeX + invV[4] * planeY + invV[5];
      }

      let fx = 0, fy = 0;
      for (let i = 0; i < nPts; i++) {
        const pt = orbitPts[i];
        const q = pt.q, u1 = pt.u1;
        let d, phi;
        if (isH) {
          const ch = Math.max(1, zz * q[2] - zx * q[0] - zy * q[1]);
          d = Math.acosh(ch);
          const u2x = q[1] * u1[2] - q[2] * u1[1];
          const u2y = q[2] * u1[0] - q[0] * u1[2];
          const u2z = -(q[0] * u1[1] - q[1] * u1[0]);
          phi = Math.atan2(zx * u2x + zy * u2y - zz * u2z, zx * u1[0] + zy * u1[1] - zz * u1[2]);
        } else {
          const dx = zx - q[0], dy = zy - q[1];
          d = Math.hypot(dx, dy);
          phi = Math.atan2(dy * u1[0] - dx * u1[1], dx * u1[0] + dy * u1[1]);
        }
        const env = Math.exp(-alpha * d);
        const rPh = phases[pt.gen] + (omega + beta) * d;
        const sw = d / (d + 0.16);
        const aPh = rPh + pt.order * phi;
        const w = amps[pt.gen] * env;
        fx += w * (0.52 * Math.cos(rPh) + 0.78 * sw * Math.cos(aPh));
        fy += w * (0.52 * Math.sin(rPh) + 0.78 * sw * Math.sin(aPh));
      }
      const mag = Math.hypot(fx, fy);
      const ph = Math.atan2(fy, fx) / TAU + 0.5;
      const lum = style === 1 ? 1.0 : 0.44 + 0.56 * Math.tanh(mag * 1.4);
      const u = style === 1 ? 0.5 + 0.45 * Math.tanh(fx * 1.3) : ph;
      const [r, g, b] = paletteJS(u, pal);
      data[off] = Math.round(r * lum * 255);
      data[off + 1] = Math.round(g * lum * 255);
      data[off + 2] = Math.round(b * lum * 255);
      data[off + 3] = 255;
    }
  }

  const tmp = document.createElement('canvas');
  tmp.width = rw;
  tmp.height = rh;
  tmp.getContext('2d').putImageData(img, 0, 0);
  c2d.clearRect(0, 0, w, h);
  c2d.imageSmoothingEnabled = true;
  c2d.drawImage(tmp, 0, 0, w, h);
}

// ---- Mount Visualizer ----
let poincareGL = null;
let cachedKey = '';
let lastTilesRef = null;
let cachedOrbitPts = [];

mountVisualizer({
  id: 'poincare-series',
  title: 'Poincaré Series · Radial Kernel Fields',
  subtitle: 'Equivariant complex kernel interference across orbifold orbits',
  description:
    'Sums radial-chiral kernels around every orbit image of P, Q, R, S plus an intrinsic asymmetric interior seed point. Distinct weights and swirl chirality break swap and mirror symmetries.',
  defaultOrders: [2, 2, 2, 2],
  useWebGL: true,
  artisticPresets: ARTISTIC_PRESETS,
  artisticControls: [
    {
      type: 'segmented',
      key: 'style',
      label: 'Render Style',
      options: STYLES,
      default: 'stained',
    },
    {
      type: 'slider',
      key: 'alpha',
      label: 'Decay Sharpness (α)',
      min: 0.9,
      max: 4.2,
      step: 0.05,
      default: 2.15,
    },
    {
      type: 'slider',
      key: 'beta',
      label: 'Swirl Chirality (β)',
      min: -6.0,
      max: 6.0,
      step: 0.1,
      default: 2.4,
    },
    {
      type: 'slider',
      key: 'omega',
      label: 'Wave Frequency (ω)',
      min: 0.0,
      max: 12.0,
      step: 0.2,
      default: 4.6,
    },
    {
      type: 'slider',
      key: 'seedWeight',
      label: 'Seed Asymmetry',
      min: 0.0,
      max: 1.5,
      step: 0.05,
      default: 0.75,
    },
    {
      type: 'select',
      key: 'palette',
      label: 'Color Palette',
      options: PALETTES,
      default: 'oceanic',
    },
  ],
  onRender(ctx) {
    const { state, tiles, camera, canvas, renderer } = ctx;
    if (!poincareGL && renderer?.isWebGL) {
      poincareGL = createPoincareGL(canvas);
    }

    const sig = `${signatureOf(state)}|${state.perm.join('')}|${state.L.toFixed(5)}|${state.tw.toFixed(5)}|${tiles.length}`;
    if (sig !== cachedKey || tiles !== lastTilesRef) {
      cachedKey = sig;
      lastTilesRef = tiles;
      cachedOrbitPts = buildOrbitPoints(state, tiles, camera);
      if (poincareGL) {
        poincareGL.uploadOrbitPoints(cachedOrbitPts);
      }
    }

    if (poincareGL) {
      poincareGL.draw(ctx);
    } else {
      drawCanvas2DFallback(ctx, cachedOrbitPts);
    }
  },
});
