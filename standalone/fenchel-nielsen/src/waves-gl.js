// waves-gl.js — draws the Ripples print (waves.js): every pixel on its own, in WebGL2.
//
// A pixel is a point of the picture. The shader finds that point of the surface as the fluid's display does (the
// chart's own map from the screen, then the fold onto the fluid's ground: fluid-shaders-display.js; a flat surface
// is brought into its lattice's cell, a sphere is left as it is), and adds up the rings that pass there, each from a
// copy of a pebble that waves.js lists for this moment (packWaves). Nothing is kept from frame to frame, and there
// is no grid: a ring is as fine at any zoom, in any chart.
//
// The chart maps here are the fluid's, written out again: the fluid's engine is not asked for anything (it does not
// run under this print), and its shaders can change without this picture changing. tools/check.mjs compares what
// is drawn with waves.js's own sum at points the page itself places (window.fn.waves().at).
//
// The canvas is this file's own, put in beside the fluid's, under the page's marks.
//
//   createWavesGL(overlayCanvas) -> { canvas, isActive(), setVisible(on), render(args), redraw(), stats() }
//   render({ W, H, dpr, dark, set, t, domain, picToDom, view, tier })   view: disc.js's paintView()

import { PEIRCE_GLSL } from './sphere-chart.js';
import { WAVE_ROOM, WAVE_TUNE, packWaves } from './waves.js';
import { JET_INKS } from './jets.js';

const MAX_WALLS = 48;
const INKS = JET_INKS.length;

const VS = `#version 300 es
precision highp float;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
layout(std140) uniform SrcBlock {
  vec4 uSrcA[${WAVE_ROOM}];
  vec4 uSrcB[${WAVE_ROOM}];
};
uniform int uCount;
uniform vec4 uRing;        // (from one crest to the next, half a crest's width, how many crests, each one's part of the one before)
uniform vec3 uInk[${INKS}];
uniform float uDark;
uniform float uDpr;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform vec4 uLook;        // (a crest's half width at most, in pixels of the screen; the wake's part; how strong the whole is drawn)
out vec4 o;
`;

// The rings at the point x of the ground. `upp`: the surface's measure of one pixel of the screen there. A crest
// is drawn no wider than so many pixels (a zoom finds the lines as fine as before). One narrower than a pixel is
// drawn a pixel wide and as much fainter, and no wider than half the way to the next: far off (by the rim of a disc)
// the rings run together into an even haze, and nothing flickers. Behind a pebble's first ring the water it has
// passed over is lit faintly (the wake): the disc of all that is nearer the pebble than that ring.
const ringsOf = (measure, dist) => `
vec4 rings(vec3 x, float upp) {
  float gap = uRing.x;
  float want = min(uRing.y, uLook.x * upp);
  float w = min(max(want, 0.8 * upp), 0.5 * gap);
  float thin = min(1.0, want / w);
  vec4 acc = vec4(0.0);
  for (int i = 0; i < ${WAVE_ROOM}; i++) {
    if (i >= uCount) break;
    vec4 A = uSrcA[i];
    vec4 B = uSrcB[i];
    float h = ${measure};
    if (h < B.x || h > B.y) continue;
    float d = ${dist};
    float back = A.w - d;
    float k = clamp(floor(back / gap + 0.5), 0.0, uRing.z - 1.0);
    float e = (back - k * gap) / w;
    float bump = max(0.0, 1.0 - e * e);
    float born = smoothstep(0.0, 1.0, (A.w - k * gap) / (0.6 * gap));
    float a = B.z * (bump * bump * pow(uRing.w, k) * born * thin + uLook.y * smoothstep(-w, w, back));
    acc += vec4(uInk[int(B.w + 0.5)] * a, a);
  }
  return acc;
}
// The water: the page's own ground, the rings in their inks, and a glint on the side of a crest that faces the light.
vec4 water(vec4 acc, float cov, float soft, float globe) {
  vec3 ground = (uDark > 0.5 ? vec3(0.035, 0.055, 0.062) : vec3(0.953, 0.980, 0.973)) * globe;
  float amt = clamp(uLook.z * acc.a, 0.0, 1.0);
  float relief = min(1.5, acc.a);
  float dx = dFdx(relief);
  float dy = dFdy(relief);
  vec3 col = ground;
  if (acc.a > 1e-4) {
    vec3 ink = clamp(acc.rgb / acc.a, 0.0, 1.0);
    vec3 nrm = normalize(vec3(-dx * 9.0, dy * 9.0, 1.0));
    float ndl = max(0.0, dot(nrm, vec3(0.38832158, 0.56090895, 0.73349632)));
    float s2 = ndl * ndl;
    float s4 = s2 * s2;
    float s8 = s4 * s4;
    float spec = s8 * s8 * s2;
    if (uDark > 0.5) {
      col = mix(ground, ink * (1.0 + 0.22 * smoothstep(0.25, 0.9, amt)), amt);
      col += vec3(0.20, 0.24, 0.26) * spec * amt;
    } else {
      col = mix(ground, pow(ink, vec3(1.18)) * 0.90, amt);
      col += vec3(0.10) * spec * amt;
    }
    col = clamp(col, 0.0, 1.0);
  }
  col = mix(ground, col, soft);
  return vec4(col * cov, cov);
}`;

const FS_H = HEAD + `
layout(std140) uniform WallBlock {
  vec4 uWallW[${MAX_WALLS}];
  vec4 uWallInv0[${MAX_WALLS}];
  vec4 uWallInv1[${MAX_WALLS}];
  vec4 uWallInv2[${MAX_WALLS}];
};
uniform int uChart;
uniform vec4 uUhp;
uniform mat3 uPicToDom;
uniform int uWallCount;
uniform int uMaxFoldSteps;
uniform float uInradiusCosh;
vec3 fromDisc(vec2 z) {
  float r2 = dot(z, z);
  float k = 1.0 / max(1e-5, 1.0 - r2);
  return vec3(2.0 * z.x * k, 2.0 * z.y * k, (1.0 + r2) * k);
}
vec3 screenToQPic(vec2 pos) {
  if (uChart == 1) {
    vec2 uhp = vec2((pos.x - uCenter.x) / uUhp.y, max(0.002, (uUhp.x - pos.y) / uUhp.y));
    float r2 = dot(uhp, uhp);
    float rx = uhp.x / uhp.y;
    float ry = (r2 - 1.0) / (2.0 * uhp.y);
    float pz = (r2 + 1.0) / (2.0 * uhp.y);
    return vec3(uUhp.z * rx + uUhp.w * ry, -uUhp.w * rx + uUhp.z * ry, pz);
  }
  if (uChart == 2) {
    vec2 k = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(k, k);
    if (r2 >= 0.9995) {
      k *= inversesqrt(r2) * sqrt(0.9995);
      r2 = 0.9995;
    }
    float pz = inversesqrt(max(1e-4, 1.0 - r2));
    return vec3(k * pz, pz);
  }
  vec2 z = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
  float r2 = dot(z, z);
  if (r2 >= 0.9995) z *= inversesqrt(r2) * sqrt(0.9995);
  return fromDisc(z);
}
int worstWall(vec3 q) {
  float bestZn = q.z * (1.0 - 1e-5);
  int best = -1;
  for (int i = 0; i < ${MAX_WALLS}; i++) {
    if (i >= uWallCount) break;
    vec3 w = uWallW[i].xyz;
    float zn = q.z * w.z - q.x * w.x - q.y * w.y;
    if (zn < bestZn) {
      bestZn = zn;
      best = i;
    }
  }
  return best;
}
vec3 overWall(vec3 q, int i) {
  vec2 qxy = uWallInv0[i].xy * q.x + uWallInv1[i].xy * q.y + uWallInv2[i].xy * q.z;
  return vec3(qxy, sqrt(1.0 + dot(qxy, qxy)));
}
` + ringsOf(
    '0.5 * (dot(x.xy - A.xy, x.xy - A.xy) - (dot(x.xy - A.xy, x.xy + A.xy) / (x.z + A.z)) * (dot(x.xy - A.xy, x.xy + A.xy) / (x.z + A.z)))',
    '2.0 * asinh(sqrt(max(0.0, 0.5 * h)))',
  ) + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float distRim = uChart == 1 ? (pos.y - uUhp.x) : (length(pos - uCenter) - uRpx);
  float cov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
  if (cov <= 0.002) discard;
  float soft = smoothstep(0.0, 2.0, -distRim * uDpr);
  // (the plane's measure of one pixel here: each chart's own)
  float upp;
  if (uChart == 1) {
    upp = 1.0 / (max(0.5, uUhp.x - pos.y) * uDpr);
  } else {
    vec2 z = (pos - uCenter) / uRpx;
    float left = max(5e-4, 1.0 - dot(z, z));
    upp = (uChart == 2 ? 1.0 : 2.0) / (uRpx * left * uDpr);
  }
  vec3 q = uPicToDom * screenToQPic(pos);
  q.z = sqrt(1.0 + q.x * q.x + q.y * q.y);
  for (int step = 0; step < ${MAX_WALLS}; step++) {
    if (step >= uMaxFoldSteps || q.z <= uInradiusCosh) break;
    int best = worstWall(q);
    if (best < 0) break;
    q = overWall(q, best);
  }
  o = water(rings(q, upp), cov, soft, 1.0);
}`;

const FS_E = HEAD + `
uniform float uScaleE;
uniform vec4 uVi0;
uniform vec4 uVi1;
uniform vec4 uInv;
uniform vec2 uE1;
uniform vec2 uE2;
uniform int uFrieze;
uniform float uStripHalf;
uniform float uRosette;
uniform int uEuclidChart;
uniform vec4 uEuclidParam;
uniform mat3 uRiemannT;
` + ringsOf('dot(x.xy - A.xy, x.xy - A.xy)', 'sqrt(h)') + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float cov = 1.0;
  float soft = 1.0;
  float globe = 1.0;
  float far = 1.0;
  float scale = max(1.0, uScaleE);          // (pixels of the page to one of the plane's own measure, here)
  vec2 wp = vec2(0.0);
  if (uEuclidChart == 0) {
    wp = vec2((pos.x - uCenter.x) / uScaleE, -(pos.y - uCenter.y) / uScaleE);
  } else if (uEuclidChart == 1) {
    float distRim = length(pos - uCenter) - uRpx;
    cov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (cov <= 0.002) discard;
    soft = smoothstep(0.0, 2.0, -distRim * uDpr);
    vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(u, u);
    if (r2 > 0.9994) {
      u *= inversesqrt(r2) * sqrt(0.9994);
      r2 = 0.9994;
    }
    float left = max(6e-4, 1.0 - r2);
    wp = uEuclidParam.x * u * inversesqrt(left);
    scale = (uRpx / max(1e-3, uEuclidParam.x)) * left;
    if (left < 0.03) far = smoothstep(0.002, 0.030, left);
  } else if (uEuclidChart == 2) {
    float distRim = length(pos - uCenter) - uRpx;
    cov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (cov <= 0.002) discard;
    soft = smoothstep(0.0, 2.0, -distRim * uDpr);
    vec2 u = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(u, u);
    if (r2 >= 1.0) {
      u *= inversesqrt(r2) * 0.9999;
      r2 = dot(u, u);
    }
    vec3 pScreen = vec3(u, sqrt(max(0.0, 1.0 - r2)));
    globe = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
    vec3 qRiem = uRiemannT * pScreen;
    float denom = max(1e-4, 1.0 + qRiem.z);
    wp = uEuclidParam.x * qRiem.xy / denom;
    scale = (uRpx / max(1e-3, uEuclidParam.x)) * denom * (0.82 + 0.18 * pScreen.z);
    if (uFrieze == 0 && uRosette <= 0.0 && denom < 0.025) far = smoothstep(0.002, 0.025, denom);
  } else if (uEuclidChart == 3) {
    vec2 d = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
    float r = length(d);
    if (r < 2.0) discard;
    cov *= smoothstep(1.5, 3.0, r);
    wp = vec2(uEuclidParam.x * atan(d.x, d.y), uEuclidParam.x * log(r / uEuclidParam.y));
    scale = r / max(1e-3, uEuclidParam.x);
  } else {
    vec2 dLp = vec2(pos.x - uCenter.x, -(pos.y - uCenter.y));
    float theta = dLp.x / uEuclidParam.x;
    float r = exp(clamp(uEuclidParam.y + dLp.y / uEuclidParam.x, -10.0, 6.0));
    wp = vec2(r * sin(theta), r * cos(theta));
    scale = uEuclidParam.x / max(1e-4, r);
  }
  vec2 roCenter = uRosette > 0.0 ? 0.5 * (uE1 + uE2) : vec2(0.0);
  vec2 xm = (uEuclidChart == 4)
    ? vec2(uVi0.x * wp.x + uVi0.y * wp.y, uVi1.x * wp.x + uVi1.y * wp.y) + roCenter
    : vec2(uVi0.x * wp.x + uVi0.y * wp.y + uVi0.z, uVi1.x * wp.x + uVi1.y * wp.y + uVi1.z);
  if (uFrieze != 0) {
    // (a frieze's band has two edges: the picture of it ends there, as the fluid's does)
    float stripDist = abs(xm.y) - uStripHalf;
    float pxFade = max(0.03 * uStripHalf, 2.5 / max(1.0, scale));
    cov *= smoothstep(pxFade, -0.5 * pxFade, stripDist);
    if (uEuclidChart != 2 && cov <= 0.002) discard;
    soft = min(soft, smoothstep(0.0, 2.0 * pxFade, -stripDist));
  }
  vec2 uv = vec2(uInv.x * xm.x + uInv.y * xm.y, uInv.z * xm.x + uInv.w * xm.y + (uFrieze != 0 ? 0.5 : 0.0));
  if (uRosette <= 0.0) {
    uv.x = fract(uv.x);
    if (uFrieze == 0) uv.y = fract(uv.y);
  }
  vec3 x = vec3(uv.x * uE1 + uv.y * uE2, 1.0);
  float upp = 1.0 / max(1e-4, scale * uDpr);
  o = water(rings(x, upp) * far, cov, soft, globe);
}`;

const FS_S = HEAD + `
uniform int uSphereChart;
uniform float uSphereScale;
uniform vec2 uPeircePan;
uniform mat3 uPicToDom;
` + PEIRCE_GLSL + ringsOf('0.5 * dot(x - A.xyz, x - A.xyz)', '2.0 * asin(min(1.0, sqrt(max(0.0, 0.5 * h))))') + `
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float cov = 1.0;
  float soft = 1.0;
  float globe = 1.0;
  float upp = 1.0;
  vec3 pScreen;
  if (uSphereChart == 0) {
    float distRim = length(pos - uCenter) - uRpx;
    cov = clamp(0.5 - distRim * uDpr, 0.0, 1.0);
    if (cov <= 0.002) discard;
    soft = smoothstep(0.0, 2.0, -distRim * uDpr);
    vec2 uv = vec2((pos.x - uCenter.x) / uRpx, -(pos.y - uCenter.y) / uRpx);
    float r2 = dot(uv, uv);
    if (r2 >= 1.0) {
      uv *= inversesqrt(r2) * 0.9999;
      r2 = dot(uv, uv);
    }
    pScreen = vec3(uv, sqrt(max(0.0, 1.0 - r2)));
    globe = mix(0.80, 1.04, clamp(0.32 + 0.62 * pScreen.z + 0.14 * (-pScreen.x + pScreen.y), 0.0, 1.0));
    // (a globe is seen edge on at its limb: a pixel there is a long way round)
    upp = 1.0 / (uRpx * uDpr * max(0.04, pScreen.z));
  } else if (uSphereChart == 1) {
    vec2 uv = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    float r2 = dot(uv, uv);
    pScreen = vec3(2.0 * uv, 1.0 - r2) / (1.0 + r2);
    upp = 2.0 / (uSphereScale * uDpr * (1.0 + r2));
  } else {
    vec2 baseZ = vec2((pos.x - uCenter.x) / uSphereScale, -(pos.y - uCenter.y) / uSphereScale);
    pScreen = peirceToS2(baseZ - uPeircePan);
    float prod = max(1e-4, (pScreen.y * pScreen.y + pScreen.z * pScreen.z) * (pScreen.x * pScreen.x + pScreen.z * pScreen.z));
    upp = 1.41421356 * pow(prod, 0.25) / (uSphereScale * uDpr);
  }
  vec3 x = normalize(uPicToDom * pScreen);
  o = water(rings(x, upp), cov, soft, globe);
}`;

const SOURCES = { H: FS_H, E: FS_E, S: FS_S };
const UNIFORMS = {
  all: ['uCount', 'uRing', 'uInk', 'uDark', 'uDpr', 'uSize', 'uInvPxScale', 'uCenter', 'uRpx', 'uLook'],
  H: ['uChart', 'uUhp', 'uPicToDom', 'uWallCount', 'uMaxFoldSteps', 'uInradiusCosh'],
  E: ['uScaleE', 'uVi0', 'uVi1', 'uInv', 'uE1', 'uE2', 'uFrieze', 'uStripHalf', 'uRosette', 'uEuclidChart', 'uEuclidParam', 'uRiemannT'],
  S: ['uSphereChart', 'uSphereScale', 'uPeircePan', 'uPicToDom'],
};
const EUCLID_ID = { plane: 0, proj: 1, riemann: 2, ring: 3, logpolar: 4 };
const DEFAULT_RIEMANN = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** How many pixels a frame may have (a phone's picture is drawn smaller than a desk's, as the fluid's is). */
function areaMost() {
  const coarse = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return coarse ? 2.2e6 : 4.2e6;
}

/**
 * The Ripples' own renderer. `overlayCanvas`: the page's canvas of marks; this one's canvas is put in under it.
 * Without a document (the tests) everything is there and nothing draws.
 */
export function createWavesGL(overlayCanvas) {
  const log = { frames: 0, count: 0, w: 0, h: 0, kind: '', chart: '', ms: 0, failed: '' };
  if (typeof document === 'undefined' || !overlayCanvas) {
    return { canvas: null, isReady: () => false, isActive: () => false, setVisible: () => {}, render: () => false, redraw: () => false, stats: () => ({ ...log, ready: false, active: false }) };
  }
  const canvas = document.createElement('canvas');
  canvas.className = 'waves-gl';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('data-ss-comments', 'off');
  canvas.style.visibility = 'hidden';
  if (overlayCanvas.parentElement) overlayCanvas.parentElement.insertBefore(canvas, overlayCanvas);

  let gl = null, tried = false, ready = false, lost = false, active = false;
  let vao = null, wallUbo = null, srcUbo = null, last = null, wallsOf = null, wallCount = 0, inradiusCosh = 1;
  const progs = {};
  const A = new Float32Array(4 * WAVE_ROOM), B = new Float32Array(4 * WAVE_ROOM), src = new Float32Array(8 * WAVE_ROOM);
  const wallBuf = new Float32Array(MAX_WALLS * 16), mat = new Float32Array(9), inkBuf = new Float32Array(3 * INKS), onePx = new Uint8Array(4);

  function compile(type, text) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, text);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const why = gl.getShaderInfoLog(sh) || 'no log';
      gl.deleteShader(sh);
      throw new Error(why);
    }
    return sh;
  }
  function programFor(kind) {
    if (progs[kind] !== undefined) return progs[kind];
    progs[kind] = null;
    try {
      const prog = gl.createProgram(), vs = compile(gl.VERTEX_SHADER, VS), fs = compile(gl.FRAGMENT_SHADER, SOURCES[kind]);
      gl.attachShader(prog, vs); gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs); gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'no log');
      const u = {};
      for (const name of [...UNIFORMS.all, ...UNIFORMS[kind]]) u[name] = gl.getUniformLocation(prog, name);
      const srcAt = gl.getUniformBlockIndex(prog, 'SrcBlock');
      if (srcAt !== gl.INVALID_INDEX) gl.uniformBlockBinding(prog, srcAt, 1);
      if (kind === 'H') { const wallAt = gl.getUniformBlockIndex(prog, 'WallBlock'); if (wallAt !== gl.INVALID_INDEX) gl.uniformBlockBinding(prog, wallAt, 0); }
      progs[kind] = { prog, u };
    } catch (err) {
      log.failed = `${kind}: ${String(err && err.message ? err.message : err).slice(0, 300)}`;
      if (typeof console !== 'undefined') console.warn('The Ripples\' shader did not build:', log.failed);
    }
    return progs[kind];
  }
  function init() {
    if (tried) return ready;
    tried = true;
    gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) { log.failed = 'no WebGL2'; return false; }
    vao = gl.createVertexArray();
    wallUbo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferData(gl.UNIFORM_BUFFER, wallBuf.byteLength, gl.DYNAMIC_DRAW);
    srcUbo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, srcUbo);
    gl.bufferData(gl.UNIFORM_BUFFER, src.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    wallsOf = null;
    ready = true;
    return true;
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; ready = false; });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false; tried = false; ready = false; vao = null; wallUbo = null; srcUbo = null; wallsOf = null;
    for (const k of Object.keys(progs)) delete progs[k];
    if (active && init() && last) api.render(last);
  });

  /** A hyperbolic ground's walls, as the shader folds across them (the fluid's own layout: fluid-shaders-sim.js). */
  function packWalls(domain) {
    if (wallsOf === domain) return;
    wallsOf = domain;
    const walls = (domain && domain.walls) || [];
    wallCount = Math.min(MAX_WALLS, walls.length);
    let least = Infinity;
    wallBuf.fill(0);
    for (let i = 0; i < wallCount; i++) {
      const w = walls[i].w, g = walls[i].gInv, o = 4 * i;
      if (w[2] < least) least = w[2];
      wallBuf[o] = w[0]; wallBuf[o + 1] = w[1]; wallBuf[o + 2] = w[2]; wallBuf[o + 3] = walls[i].flip ? -1 : 1;
      for (let c = 0; c < 3; c++) {
        const at = MAX_WALLS * 4 * (c + 1) + o;
        wallBuf[at] = g[c]; wallBuf[at + 1] = g[3 + c]; wallBuf[at + 2] = g[6 + c]; wallBuf[at + 3] = 0;
      }
    }
    // (within the circle that touches the nearest wall, a point is on the ground and is not folded at all)
    inradiusCosh = wallCount > 0 && least < Infinity ? Math.max(1, Math.sqrt(0.5 * (least + 1)) * (1 - 1e-4)) : 1;
    gl.bindBuffer(gl.UNIFORM_BUFFER, wallUbo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, wallBuf);
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  }
  const colMajor = (M) => { mat[0] = M[0]; mat[1] = M[3]; mat[2] = M[6]; mat[3] = M[1]; mat[4] = M[4]; mat[5] = M[7]; mat[6] = M[2]; mat[7] = M[5]; mat[8] = M[8]; return mat; };

  const api = {
    canvas,
    isReady: () => ready && !lost,
    isActive: () => active && ready && !lost,
    setVisible(on) {
      active = !!on && init();
      canvas.style.visibility = active ? '' : 'hidden';
      return active;
    },
    /** One frame. -> whether it was drawn. */
    render(args) {
      if (!active || !ready || lost || !args || !args.set || !args.domain || !args.view) return false;
      const { W, H, dpr = 1, dark = true, set, domain, picToDom, view } = args;
      if (!(W > 0) || !(H > 0) || !set.waves) return false;
      const K = domain.kind, p = programFor(K);
      if (!p) return false;
      last = args;
      const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
      const raw = W * H * dpr * dpr, most = areaMost();
      // (where the page's governor has found the device slow, the picture is drawn at fewer pixels, as the fluid's is)
      const tier = Number.isFinite(args.tier) ? args.tier : 0, slow = tier >= 2 ? 0.62 : tier >= 1 ? 0.8 : 1;
      const eff = dpr * (raw > most ? Math.sqrt(most / raw) : 1) * clampScale(WAVE_TUNE.scale) * slow;
      const wPx = Math.max(2, Math.round(W * eff)), hPx = Math.max(2, Math.round(H * eff));
      if (canvas.width !== wPx || canvas.height !== hPx) { canvas.width = wPx; canvas.height = hPx; }
      const u = p.u;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(p.prog);

      // ---- this moment's rings
      const count = packWaves(set, args.t === undefined ? null : args.t, A, B);
      for (let i = 0; i < count; i++) {
        const o = 4 * i;
        src[o] = A[o]; src[o + 1] = A[o + 1]; src[o + 2] = A[o + 2]; src[o + 3] = A[o + 3];
        const b = 4 * WAVE_ROOM + o;
        src[b] = B[o]; src[b + 1] = B[o + 1]; src[b + 2] = B[o + 2]; src[b + 3] = B[o + 3];
      }
      gl.bindBuffer(gl.UNIFORM_BUFFER, srcUbo);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, src);
      gl.bindBuffer(gl.UNIFORM_BUFFER, null);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, srcUbo);
      gl.uniform1i(u.uCount, count);
      gl.uniform4f(u.uRing, set.gap, set.width, Math.max(1, Math.round(WAVE_TUNE.crests)), WAVE_TUNE.fall);
      // (on a dark ground the brighter of an ink's two tones, on a light one the deeper)
      for (let i = 0; i < INKS; i++) { const c = dark ? JET_INKS[i].b : JET_INKS[i].a; inkBuf[3 * i] = c[0]; inkBuf[3 * i + 1] = c[1]; inkBuf[3 * i + 2] = c[2]; }
      gl.uniform3fv(u.uInk, inkBuf);
      gl.uniform1f(u.uDark, dark ? 1 : 0);
      gl.uniform4f(u.uLook, Math.max(0.5, Number(WAVE_TUNE.px) || 3.2) * (wPx / W), Math.max(0, Number(WAVE_TUNE.wake) || 0), Number.isFinite(WAVE_TUNE.gain) ? WAVE_TUNE.gain : 1, 0);
      gl.uniform1f(u.uDpr, wPx / W);
      gl.uniform2f(u.uSize, W, H);
      gl.uniform2f(u.uInvPxScale, W / wPx, H / hPx);

      // ---- where a pixel is on the surface: the chart, and the ground
      let chart = view.chart || '';
      if (K === 'H') {
        const G = view.geom;
        if (!G || !picToDom || !picToDom.M) return false;
        packWalls(domain);
        gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, wallUbo);
        gl.uniform2f(u.uCenter, G.cx, G.cy);
        gl.uniform1f(u.uRpx, G.Rpx);
        gl.uniform1i(u.uChart, G.chartId);
        gl.uniform4f(u.uUhp, G.y0, G.S, G.cosA, G.sinA);
        gl.uniformMatrix3fv(u.uPicToDom, false, colMajor(picToDom.M));
        gl.uniform1i(u.uWallCount, wallCount);
        gl.uniform1i(u.uMaxFoldSteps, MAX_WALLS);
        gl.uniform1f(u.uInradiusCosh, inradiusCosh);
      } else if (K === 'E') {
        const Ge = view.euclidGeom, Vi = picToDom && picToDom.Vi;
        if (!Vi) return false;
        const id = Ge ? Ge.chartId : (EUCLID_ID[chart] || 0);
        gl.uniform2f(u.uCenter, Ge ? Ge.cx : view.cx, Ge ? Ge.cy : view.cy);
        gl.uniform1f(u.uRpx, Ge ? Ge.Rpx : view.Rpx);
        gl.uniform1f(u.uScaleE, view.scaleE);
        gl.uniform1i(u.uEuclidChart, id);
        if (id === 1) gl.uniform4f(u.uEuclidParam, Ge.projR, 0, 0, 0);
        else if (id === 2) gl.uniform4f(u.uEuclidParam, Ge.stereoR, 0, 0, 0);
        else if (id === 3) gl.uniform4f(u.uEuclidParam, Ge.ringKappa, Ge.ringMid, 0, 0);
        else if (id === 4) gl.uniform4f(u.uEuclidParam, Ge.lpScale, Ge.lpLogCenter, 0, 0);
        else gl.uniform4f(u.uEuclidParam, 0, 0, 0, 0);
        mat.set((Ge && Ge.riemannView) || DEFAULT_RIEMANN);
        gl.uniformMatrix3fv(u.uRiemannT, false, mat);
        gl.uniform4f(u.uVi0, Vi[0], Vi[1], Vi[2], 0);
        gl.uniform4f(u.uVi1, Vi[3], Vi[4], Vi[5], 0);
        gl.uniform4f(u.uInv, domain.inv[0], domain.inv[1], domain.inv[2], domain.inv[3]);
        gl.uniform2f(u.uE1, domain.e1[0], domain.e1[1]);
        gl.uniform2f(u.uE2, domain.e2[0], domain.e2[1]);
        gl.uniform1i(u.uFrieze, domain.frieze ? 1 : 0);
        gl.uniform1f(u.uStripHalf, domain.stripHalf || 0);
        gl.uniform1f(u.uRosette, domain.rosette ? 1 : 0);
      } else {
        const Gs = view.sphereGeom, V = picToDom && picToDom.view;
        if (!Gs || !V) return false;
        gl.uniform2f(u.uCenter, Gs.cx, Gs.cy);
        gl.uniform1f(u.uRpx, Gs.Rpx);
        gl.uniform1i(u.uSphereChart, Gs.chartId);
        gl.uniform1f(u.uSphereScale, Gs.S);
        gl.uniform2f(u.uPeircePan, Gs.ox, Gs.oy);
        // (the picture's view takes the sphere to the screen; its transpose brings a point of the screen back)
        mat.set(V);
        gl.uniformMatrix3fv(u.uPicToDom, false, mat);
        chart = Gs.chart;
      }
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      // (for measuring: a pixel read back makes the frame's time the time the graphics card took over it)
      if (WAVE_TUNE.time) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, onePx);
      log.frames++; log.count = count; log.w = wPx; log.h = hPx; log.kind = K; log.chart = chart;
      log.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
      return true;
    },
    /** The last frame again (a snapshot reads the canvas in the turn it was drawn in). */
    redraw() { return last ? api.render(last) : false; },
    stats: () => ({ ...log, ready: ready && !lost, active: active && ready && !lost, room: WAVE_ROOM }),
  };
  return api;
}

function clampScale(x) { return Number.isFinite(x) && x > 0 ? Math.max(0.25, Math.min(1, x)) : 1; }
