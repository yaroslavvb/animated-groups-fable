// chain-gl.js — WebGL2 instanced ribbon renderer + 2-pass flow blur for hyperbolic Voronoi chainmail
// and 2D-uploaded prints on <canvas class="chain-gl">.
//
// Inserts a WebGL2 canvas immediately before the 2D overlay canvas (#c2) inside .stage-disc and draws the circular
// ground disc plus every chainmail collar/rim tier in a handful of instanced triangle-strip draw calls, matching
// disc.js tier order, width scaling, dark borders, selection halos, and disc clipping with analytic SDF antialiasing.
// When `motion` is provided (2-frame 60 Hz shutter), renders sharp into an FBO (or uploads a 2D print canvas) and
// applies the 2-pass exact Lie-group flow blur (`FLOW_HYP_FS` or periodic `FLOW_PLANE_FS`) straight to screen.

import { createFlowBlurPass, psuMaxTravel, eMaxTravelPx } from '../../two-features-two-handles/src/motion-60hz.js';
import { subdivideH2 } from './smooth.js';

const GROUND_VS = `#version 300 es
precision highp float;
void main() {
  float x = float((gl_VertexID & 1) << 2) - 1.0;
  float y = float((gl_VertexID & 2) << 1) - 1.0;
  gl_Position = vec4(x, y, 0.0, 1.0);
}`;

const GROUND_FS = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform vec2 uInvPxScale;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec3 uGround;
out vec4 o;
void main() {
  vec2 pos = vec2(gl_FragCoord.x * uInvPxScale.x, uSize.y - gl_FragCoord.y * uInvPxScale.y);
  float d = length(pos - uCenter) - uRpx;
  float cov = clamp(0.5 - d * uDpr, 0.0, 1.0);
  if (cov <= 0.002) discard;
  o = vec4(uGround * cov, cov);
}`;

const RIBBON_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPrev;
layout(location=1) in vec3 aCurr;
layout(location=2) in vec3 aNext;
layout(location=3) in vec3 aMeta; // (side: -1/+1, endKind: -1/0/+1, capExt: -1/0/+1)
layout(location=4) in vec3 aT0;   // col 0 of T: (T0, T3, T6)
layout(location=5) in vec3 aT1;   // col 1 of T: (T1, T4, T7)
layout(location=6) in vec3 aT2;   // col 2 of T: (T2, T5, T8)

uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform float uRib2;
uniform float uWmax;
uniform vec2 uPass; // (minAdd, mulAdd)

out float vAcrossPx;
out float vCapPx;
out float vHalfW;
out float vVis;
out vec2 vCssPos;

vec2 proj(vec3 p, out float k) {
  k = uRpx / max(1e-4, 1.0 + p.z);
  return vec2(uCenter.x + k * p.x, uCenter.y - k * p.y);
}

void main() {
  mat3 T = mat3(aT0, aT1, aT2);
  float kPrev, kCurr, kNext;
  vec2 PPrev = proj(T * aPrev, kPrev);
  vec2 PCurr = proj(T * aCurr, kCurr);
  vec2 PNext = proj(T * aNext, kNext);

  float w = clamp(uRib2 * kCurr, 0.5, uWmax);
  float passW = w + max(uPass.x, w * uPass.y);
  float halfW = 0.5 * passW;
  float aaPad = halfW + 1.0 / uDpr;

  vec2 d1 = PCurr - PPrev;
  vec2 d2 = PNext - PCurr;
  float l1 = length(d1);
  float l2 = length(d2);
  vec2 u1 = l1 > 1e-4 ? d1 / l1 : (l2 > 1e-4 ? d2 / l2 : vec2(1.0, 0.0));
  vec2 u2 = l2 > 1e-4 ? d2 / l2 : u1;
  if (aMeta.y < -0.5) u1 = u2;
  else if (aMeta.y > 0.5) u2 = u1;

  vec2 n1 = vec2(-u1.y, u1.x);
  vec2 n2 = vec2(-u2.y, u2.x);
  vec2 sumN = n1 + n2;
  float ln = length(sumN);
  vec2 bn = ln > 1e-4 ? sumN / ln : n1;
  float denom = max(0.35, dot(bn, n1));
  float miter = min(1.8, 1.0 / denom);

  vec2 tangent = aMeta.y > 0.5 ? u2 : u1;
  vec2 pos = PCurr + bn * (aMeta.x * aaPad * miter) + tangent * (aMeta.z * aaPad);

  vAcrossPx = aMeta.x * aaPad;
  vCapPx = aMeta.z * aaPad;
  vHalfW = halfW;
  vVis = smoothstep(1.05, 1.28, kCurr);
  vCssPos = pos;

  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

const RIBBON_FS = `#version 300 es
precision highp float;
in float vAcrossPx;
in float vCapPx;
in float vHalfW;
in float vVis;
in vec2 vCssPos;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec4 uColor;

out vec4 o;
void main() {
  if (vVis <= 0.002) discard;
  float d = length(vec2(vCapPx, vAcrossPx)) - vHalfW;
  float cov = clamp(0.5 - d * uDpr, 0.0, 1.0);
  float rimCov = clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0);
  float a = cov * rimCov * uColor.a * vVis;
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

const DOT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner; // (-1,-1), (1,-1), (-1,1), (1,1)
layout(location=1) in vec3 aT0;
layout(location=2) in vec3 aT1;
layout(location=3) in vec3 aT2;

uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform float uRib2;
uniform float uWmax;
uniform vec2 uPass;
uniform vec3 uPt;

out vec2 vLocalPx;
out float vHalfW;
out float vVis;
out vec2 vCssPos;

void main() {
  mat3 T = mat3(aT0, aT1, aT2);
  vec3 p = T * uPt;
  float k = uRpx / max(1e-4, 1.0 + p.z);
  vec2 P = vec2(uCenter.x + k * p.x, uCenter.y - k * p.y);
  float w = clamp(uRib2 * k, 0.5, uWmax);
  float passW = w + max(uPass.x, w * uPass.y);
  float halfW = 0.5 * passW;
  float aaPad = halfW + 1.0 / uDpr;
  vec2 off = aCorner * aaPad;
  vec2 pos = P + off;
  vLocalPx = off;
  vHalfW = halfW;
  vVis = smoothstep(1.05, 1.28, k);
  vCssPos = pos;
  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

const DOT_FS = `#version 300 es
precision highp float;
in vec2 vLocalPx;
in float vHalfW;
in float vVis;
in vec2 vCssPos;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;
uniform vec4 uColor;

out vec4 o;
void main() {
  if (vVis <= 0.002) discard;
  float d = length(vLocalPx) - vHalfW;
  float cov = clamp(0.5 - d * uDpr, 0.0, 1.0);
  float rimCov = clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0);
  float a = cov * rimCov * uColor.a * vVis;
  if (a <= 0.002) discard;
  o = vec4(uColor.rgb * a, a);
}`;

const CONE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner; // (-1,-1), (1,-1), (-1,1), (1,1)
layout(location=1) in vec4 aDot;    // (cxCss, cyCss, radiusPx, strokeW)
layout(location=2) in vec4 aFill;   // (r, g, b, a)
layout(location=3) in vec4 aStroke; // (r, g, b, a)

uniform vec2 uSize;
uniform float uDpr;

out vec2 vLocalPx;
out float vRad;
out float vStrokeW;
out vec2 vCssPos;
out vec4 vFill;
out vec4 vStroke;

void main() {
  float pad = aDot.z + 0.5 * aDot.w + 1.0 / uDpr;
  vec2 off = aCorner * pad;
  vec2 pos = aDot.xy + off;
  vLocalPx = off;
  vRad = aDot.z;
  vStrokeW = aDot.w;
  vCssPos = pos;
  vFill = aFill;
  vStroke = aStroke;
  gl_Position = vec4((2.0 * pos.x) / uSize.x - 1.0, 1.0 - (2.0 * pos.y) / uSize.y, 0.0, 1.0);
}`;

const CONE_FS = `#version 300 es
precision highp float;
in vec2 vLocalPx;
in float vRad;
in float vStrokeW;
in vec2 vCssPos;
in vec4 vFill;
in vec4 vStroke;

uniform vec2 uCenter;
uniform float uRpx;
uniform float uDpr;

out vec4 o;
void main() {
  float dist = length(vLocalPx);
  float rimCov = clamp(0.5 - (length(vCssPos - uCenter) - uRpx) * uDpr, 0.0, 1.0);
  if (rimCov <= 0.002) discard;
  float fillCov = clamp(0.5 - (dist - vRad) * uDpr, 0.0, 1.0) * vFill.a;
  vec4 outC = vec4(vFill.rgb * fillCov, fillCov);
  if (vStrokeW > 0.01 && vStroke.a > 0.01) {
    float sCov = clamp(0.5 - (abs(dist - vRad) - 0.5 * vStrokeW) * uDpr, 0.0, 1.0) * vStroke.a;
    outC = vec4(vStroke.rgb * sCov, sCov) + outC * (1.0 - sCov);
  }
  outC *= rimCov;
  if (outC.a <= 0.002) discard;
  o = outC;
}`;

function parseHexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mixRgb(a, b, t) {
  return [a[0] * (1 - t) + b[0] * t, a[1] * (1 - t) + b[1] * t, a[2] * (1 - t) + b[2] * t];
}

function isCollapsedPoly(poly) {
  if (poly.open || poly.length < 3) return false;
  const q0 = poly[0];
  for (let i = 1; i < poly.length; i++) {
    const q = poly[i];
    if (Math.abs(q[0] - q0[0]) > 1e-5 || Math.abs(q[1] - q0[1]) > 1e-5 || Math.abs(q[2] - q0[2]) > 1e-5) {
      return false;
    }
  }
  return true;
}

function buildStripData(poly) {
  const m = poly.length;
  const open = !!poly.open;
  const pairs = open ? m : m + 1;
  const data = new Float32Array(pairs * 2 * 12);
  let ptr = 0;
  const pushPair = (prev, curr, next, endKind, capExt) => {
    for (let s = -1; s <= 1; s += 2) {
      data[ptr++] = prev[0]; data[ptr++] = prev[1]; data[ptr++] = prev[2];
      data[ptr++] = curr[0]; data[ptr++] = curr[1]; data[ptr++] = curr[2];
      data[ptr++] = next[0]; data[ptr++] = next[1]; data[ptr++] = next[2];
      data[ptr++] = s; data[ptr++] = endKind; data[ptr++] = capExt;
    }
  };
  if (open) {
    if (poly.prev) pushPair(poly.prev, poly[0], poly[1], 0, 0);
    else pushPair(poly[0], poly[0], poly[1], -1, 0);
    for (let j = 1; j < m - 1; j++) pushPair(poly[j - 1], poly[j], poly[j + 1], 0, 0);
    if (poly.next) pushPair(poly[m - 2], poly[m - 1], poly.next, 0, 0);
    else pushPair(poly[m - 2], poly[m - 1], poly[m - 1], 1, 0);
  } else {
    for (let i = 0; i <= m; i++) {
      const idx = i === m ? 0 : i;
      const prev = poly[(idx + m - 1) % m];
      const curr = poly[idx];
      const next = poly[(idx + 1) % m];
      pushPair(prev, curr, next, 0, 0);
    }
  }
  return { data, vertCount: pairs * 2 };
}

export function createChainGL(overlayCanvas) {
  if (typeof document === 'undefined' || !overlayCanvas) return null;
  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'chain-gl';
  glCanvas.setAttribute('aria-hidden', 'true');
  glCanvas.style.visibility = 'hidden';
  if (overlayCanvas.parentElement) {
    overlayCanvas.parentElement.insertBefore(glCanvas, overlayCanvas);
  }

  let gl = null;
  try {
    gl = glCanvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false });
  } catch {
    gl = null;
  }
  if (!gl) {
    glCanvas.remove();
    return null;
  }

  let lost = false;
  let active = false;
  let ready = false;
  let lastArgs = null;

  const compile = (vsSrc, fsSrc) => {
    const prog = gl.createProgram();
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(vs) || 'vs');
    gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || 'fs');
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
    gl.deleteShader(vs); gl.deleteShader(fs);
    const u = {};
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (info) u[info.name] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u };
  };

  let groundP, ribbonP, dotP, coneP;
  let emptyVao, instVbo, dotVbo, dotVao, coneVbo, coneVao;
  let flowBlur = null;
  let lastBlurActive = false, lastBlurTaps = 0, lastDrewCones = false;
  let instBuf = new Float32Array(256 * 9);
  let loInstBuf = new Float32Array(256 * 9);
  let coneBuf = new Float32Array(256 * 12);
  const polyCache = new Map();
  let lastCollarRef = null;

  function initResources() {
    groundP = compile(GROUND_VS, GROUND_FS);
    ribbonP = compile(RIBBON_VS, RIBBON_FS);
    dotP = compile(DOT_VS, DOT_FS);
    coneP = compile(CONE_VS, CONE_FS);

    emptyVao = gl.createVertexArray();
    instVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, instBuf.byteLength, gl.DYNAMIC_DRAW);

    dotVao = gl.createVertexArray();
    gl.bindVertexArray(dotVao);
    dotVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 3, gl.FLOAT, false, 36, k * 12);
      gl.vertexAttribDivisor(1 + k, 1);
    }

    coneVao = gl.createVertexArray();
    gl.bindVertexArray(coneVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, dotVbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    coneVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
    gl.bufferData(gl.ARRAY_BUFFER, coneBuf.byteLength, gl.DYNAMIC_DRAW);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(1 + k);
      gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, 48, k * 16);
      gl.vertexAttribDivisor(1 + k, 1);
    }
    gl.bindVertexArray(null);
    flowBlur = createFlowBlurPass(gl);
    polyCache.clear();
    lastCollarRef = null;
    lastBlurActive = false;
    lastBlurTaps = 0;
    lastDrewCones = false;
    ready = true;
  }

  try {
    initResources();
  } catch {
    glCanvas.remove();
    return null;
  }

  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    ready = false;
    active = false;
    glCanvas.style.visibility = 'hidden';
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    try { initResources(); } catch { ready = false; }
  });

  function clearPolyCache() {
    for (const entry of polyCache.values()) {
      if (entry.lo) {
        if (entry.lo.vao) gl.deleteVertexArray(entry.lo.vao);
        if (entry.lo.vbo) gl.deleteBuffer(entry.lo.vbo);
      }
      if (entry.hi) {
        if (entry.hi.vao) gl.deleteVertexArray(entry.hi.vao);
        if (entry.hi.vbo) gl.deleteBuffer(entry.hi.vbo);
      }
    }
    polyCache.clear();
  }

  function createStripVao(poly) {
    const { data, vertCount } = buildStripData(poly);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const stride = 48;
    for (let k = 0; k < 4; k++) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 3, gl.FLOAT, false, stride, k * 12);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    for (let k = 0; k < 3; k++) {
      gl.enableVertexAttribArray(4 + k);
      gl.vertexAttribPointer(4 + k, 3, gl.FLOAT, false, 36, k * 12);
      gl.vertexAttribDivisor(4 + k, 1);
    }
    gl.bindVertexArray(null);
    return { vao, vbo, vertCount };
  }

  function getPolyEntry(poly) {
    let entry = polyCache.get(poly);
    if (entry) return entry;
    if (isCollapsedPoly(poly)) {
      entry = { collapsed: true, pt: poly[0] };
      polyCache.set(poly, entry);
      return entry;
    }
    const lo = createStripVao(poly);
    const sub = subdivideH2(poly);
    let hi = null;
    let hiFactor = 0;
    if (sub.sub) {
      hi = createStripVao(sub.pts);
      hiFactor = 2.0 * Math.exp(Math.acosh(Math.max(1, sub.maxZ))) * sub.maxDs;
    }
    entry = { collapsed: false, lo, hi, hiFactor };
    polyCache.set(poly, entry);
    return entry;
  }

  function ensureInstCap(count) {
    const need = count * 9;
    if (need <= instBuf.length) return;
    let next = instBuf.length;
    while (next < need) next *= 2;
    instBuf = new Float32Array(next);
    loInstBuf = new Float32Array(next);
    gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
    gl.bufferData(gl.ARRAY_BUFFER, instBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function ensureConeCap(count) {
    const need = count * 12;
    if (need <= coneBuf.length) return;
    let next = coneBuf.length;
    while (next < need) next *= 2;
    coneBuf = new Float32Array(next);
    gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
    gl.bufferData(gl.ARRAY_BUFFER, coneBuf.byteLength, gl.DYNAMIC_DRAW);
  }

  function safeHexRgb(hex, fallback) {
    if (typeof hex === 'string' && hex.length >= 7 && hex[0] === '#') return parseHexRgb(hex);
    return fallback;
  }

  function drawFrame(args) {
    if (!ready || lost) return false;
    const { W, H, dpr, cx, cy, Rpx, ground, edge, dark, ribbon, collar, byF, rims, colors, selC, n, motion = null, cones = null, mark = null, ink = null } = args;
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
      glCanvas.width = wPx;
      glCanvas.height = hPx;
    }
    if (!active) {
      glCanvas.style.visibility = '';
      active = true;
    }
    if (lastCollarRef !== collar) {
      clearPolyCache();
      lastCollarRef = collar;
    }

    const useBlur = !!(motion && motion.open > 0 && flowBlur && flowBlur.isReady() && psuMaxTravel(motion.X, motion.open) * Rpx >= 0.35);
    if (useBlur) {
      flowBlur.beginSharp(wPx, hPx);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, wPx, hPx);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    // 1. Ground disc
    const gRgb = parseHexRgb(ground);
    gl.disable(gl.BLEND);
    gl.useProgram(groundP.prog);
    gl.bindVertexArray(emptyVao);
    gl.uniform2f(groundP.u.uSize, W, H);
    gl.uniform2f(groundP.u.uInvPxScale, W / wPx, H / hPx);
    gl.uniform2f(groundP.u.uCenter, cx, cy);
    gl.uniform1f(groundP.u.uRpx, Rpx);
    gl.uniform1f(groundP.u.uDpr, dpr);
    gl.uniform3f(groundP.u.uGround, gRgb[0], gRgb[1], gRgb[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Chainmail ribbons tier by tier (last cone point lowest)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const edgeRgb = parseHexRgb(edge);
    const hiCol = dark ? [1, 214 / 255, 64 / 255, 0.9] : [1, 196 / 255, 0, 0.95];
    const hasRims = !!(rims && rims.length);

    let rimByF = null;
    if (hasRims) {
      rimByF = Array.from({ length: n }, () => []);
      for (let i = 0; i < rims.length; i++) {
        const r = rims[i];
        if (r && r.f >= 0 && r.f < n) rimByF[r.f].push(r);
      }
    }

    for (let f = n - 1; f >= 0; f--) {
      const got = collar[f];
      if (!got) continue;
      const strands = got.strands ? got : [got];
      const baseList = byF[f] || [];
      const extraList = rimByF ? rimByF[f] : null;
      const totalAt = baseList.length + (extraList ? extraList.length : 0);
      if (!totalAt) continue;

      const activeStrands = [];
      for (let si = 0; si < strands.length; si++) {
        const poly = strands[si];
        const minLen = got.strands && poly && poly.open ? 2 : 3;
        if (!poly || poly.length < minLen) continue;
        const entry = getPolyEntry(poly);
        const reach = Number.isFinite(poly.reach) ? poly.reach : got.reach;
        const cullFactor = !poly.open && Number.isFinite(reach) ? 2.0 * Rpx * Math.exp(reach) : 0;
        activeStrands.push({ poly, entry, cullFactor });
      }
      if (!activeStrands.length) continue;

      const colRgb = parseHexRgb(colors[f]);
      const borderRgb = mixRgb(colRgb, edgeRgb, 0.62);
      const drawBatchPass = (poly, entry, geom, instCount, minAdd, mulAdd, r, g, b, a, uploadBuf) => {
        if (uploadBuf) {
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, uploadBuf);
        }
        const progObj = entry.collapsed ? dotP : ribbonP;
        gl.useProgram(progObj.prog);
        gl.bindVertexArray(entry.collapsed ? dotVao : geom.vao);
        gl.uniform2f(progObj.u.uSize, W, H);
        gl.uniform2f(progObj.u.uCenter, cx, cy);
        gl.uniform1f(progObj.u.uRpx, Rpx);
        gl.uniform1f(progObj.u.uDpr, dpr);
        gl.uniform1f(progObj.u.uRib2, (poly.rib || ribbon) * 2);
        gl.uniform1f(progObj.u.uWmax, poly.wmax || 11.0);
        if (entry.collapsed) {
          gl.uniform3f(progObj.u.uPt, entry.pt[0], entry.pt[1], entry.pt[2]);
        }
        gl.uniform2f(progObj.u.uPass, minAdd, mulAdd);
        gl.uniform4f(progObj.u.uColor, r, g, b, a);
        if (entry.collapsed) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instCount);
        else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, geom.vertCount, instCount);
      };

      const packForStrand = (sInfo) => {
        ensureInstCap(totalAt);
        const { cullFactor, entry } = sInfo;
        const hiThresh = entry.hi ? entry.hiFactor * Rpx : 0;
        let hiCount = 0;
        let loCount = 0;
        const packList = (list) => {
          for (let i = 0; i < list.length; i++) {
            const c = list[i];
            if (cullFactor > 0 && c.p && cullFactor / (1 + c.p[2]) < 0.9) continue;
            const useHi = !!(entry.hi && (!c.p || hiThresh / (1 + c.p[2]) >= 1.8));
            const T = c.T;
            const buf = useHi ? instBuf : loInstBuf;
            const o = (useHi ? hiCount++ : loCount++) * 9;
            buf[o] = T[0]; buf[o + 1] = T[3]; buf[o + 2] = T[6];
            buf[o + 3] = T[1]; buf[o + 4] = T[4]; buf[o + 5] = T[7];
            buf[o + 6] = T[2]; buf[o + 7] = T[5]; buf[o + 8] = T[8];
          }
        };
        packList(baseList);
        if (extraList && extraList.length) packList(extraList);
        return { hiCount, loCount };
      };

      const drawColorPasses = (batches) => {
        const runPass = (minAdd, mulAdd, r, g, b, a) => {
          for (let bi = 0; bi < batches.length; bi++) {
            const bInfo = batches[bi];
            drawBatchPass(bInfo.poly, bInfo.entry, bInfo.geom, bInfo.instCount, minAdd, mulAdd, r, g, b, a, bInfo.uploadBuf);
          }
        };
        if (selC.has(f)) runPass(4.0, 0.9, hiCol[0], hiCol[1], hiCol[2], hiCol[3]);
        runPass(1.1, 0.34, borderRgb[0], borderRgb[1], borderRgb[2], 1.0);
        runPass(0.0, 0.0, colRgb[0], colRgb[1], colRgb[2], 1.0);
      };

      if (activeStrands.length === 1) {
        const s0 = activeStrands[0];
        const { hiCount, loCount } = packForStrand(s0);
        if (!hiCount && !loCount) continue;
        if (hiCount && !loCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, instBuf.subarray(0, hiCount * 9));
          drawColorPasses([{ poly: s0.poly, entry: s0.entry, geom: s0.entry.hi, instCount: hiCount, uploadBuf: null }]);
        } else if (loCount && !hiCount) {
          gl.bindBuffer(gl.ARRAY_BUFFER, instVbo);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, loInstBuf.subarray(0, loCount * 9));
          drawColorPasses([{ poly: s0.poly, entry: s0.entry, geom: s0.entry.lo, instCount: loCount, uploadBuf: null }]);
        } else {
          drawColorPasses([
            { poly: s0.poly, entry: s0.entry, geom: s0.entry.lo, instCount: loCount, uploadBuf: loInstBuf.subarray(0, loCount * 9) },
            { poly: s0.poly, entry: s0.entry, geom: s0.entry.hi, instCount: hiCount, uploadBuf: instBuf.subarray(0, hiCount * 9) },
          ]);
        }
      } else {
        const loBatches = [];
        const hiBatches = [];
        for (let si = 0; si < activeStrands.length; si++) {
          const sInfo = activeStrands[si];
          const { hiCount, loCount } = packForStrand(sInfo);
          if (loCount) loBatches.push({ poly: sInfo.poly, entry: sInfo.entry, geom: sInfo.entry.lo, instCount: loCount, uploadBuf: loInstBuf.slice(0, loCount * 9) });
          if (hiCount) hiBatches.push({ poly: sInfo.poly, entry: sInfo.entry, geom: sInfo.entry.hi, instCount: hiCount, uploadBuf: instBuf.slice(0, hiCount * 9) });
        }
        const batches = loBatches.concat(hiBatches);
        if (!batches.length) continue;
        drawColorPasses(batches);
      }
    }

    // 3. During flow blur, render cone-point dots into sharpFbo so they blur along the exact same hyperbolic flow
    // (at rest, disc.js draws them on the 2D overlay identically as before).
    lastDrewCones = false;
    if (useBlur && cones && cones.length) {
      const inkRgb = safeHexRgb(ink, dark ? [0.91, 0.91, 0.93] : [0.133, 0.133, 0.165]);
      ensureConeCap(cones.length);
      let count = 0;
      const bigList = [];
      for (let i = 0; i < cones.length; i++) {
        const c = cones[i];
        if (c.port) continue;
        if (mark && mark.has(c.f)) { bigList.push(c); continue; }
        const k = Rpx / (1 + c.p[2]);
        const r = Math.max(0.7, Math.min(4.2, 0.045 * k));
        if (r < 0.9) continue;
        const o = count * 12;
        coneBuf[o] = cx + k * c.p[0];
        coneBuf[o + 1] = cy - k * c.p[1];
        coneBuf[o + 2] = mark ? r * 0.8 : r;
        coneBuf[o + 3] = 0;
        coneBuf[o + 4] = inkRgb[0]; coneBuf[o + 5] = inkRgb[1]; coneBuf[o + 6] = inkRgb[2]; coneBuf[o + 7] = 1;
        coneBuf[o + 8] = 0; coneBuf[o + 9] = 0; coneBuf[o + 10] = 0; coneBuf[o + 11] = 0;
        count++;
      }
      for (let i = 0; i < bigList.length; i++) {
        const c = bigList[i];
        const k = Rpx / (1 + c.p[2]);
        const r2 = Math.max(1.6, Math.min(8.5, 0.1 * k));
        const fc = safeHexRgb(colors[c.f], inkRgb);
        const o = count * 12;
        coneBuf[o] = cx + k * c.p[0];
        coneBuf[o + 1] = cy - k * c.p[1];
        coneBuf[o + 2] = r2;
        coneBuf[o + 3] = Math.max(0.6, r2 * 0.22);
        coneBuf[o + 4] = fc[0]; coneBuf[o + 5] = fc[1]; coneBuf[o + 6] = fc[2]; coneBuf[o + 7] = 1;
        coneBuf[o + 8] = inkRgb[0]; coneBuf[o + 9] = inkRgb[1]; coneBuf[o + 10] = inkRgb[2]; coneBuf[o + 11] = 1;
        count++;
      }
      if (count > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, coneVbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, coneBuf.subarray(0, count * 12));
        gl.useProgram(coneP.prog);
        gl.bindVertexArray(coneVao);
        gl.uniform2f(coneP.u.uSize, W, H);
        gl.uniform2f(coneP.u.uCenter, cx, cy);
        gl.uniform1f(coneP.u.uRpx, Rpx);
        gl.uniform1f(coneP.u.uDpr, dpr);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      }
      lastDrewCones = true;
    }

    if (useBlur) {
      flowBlur.applyBlur({
        kind: 'H',
        gW: W,
        gH: H,
        cxL: cx,
        cyL: cy,
        scalePx: Rpx,
        dstW: wPx,
        dstH: hPx,
        motion,
      });
      lastBlurActive = true;
      lastBlurTaps = motion.taps || 12;
    } else {
      lastBlurActive = false;
      lastBlurTaps = 0;
    }

    gl.bindVertexArray(null);
    return true;
  }

  /** Upload a sharp 2D pattern canvas (Weave, 2222, Prints, Funnels) and run the 2-pass WebGL2 flow blur. */
  function blurCanvas2D({ sourceCanvas, W, H, dpr, cx, cy, Rpx, scaleE, kind = 'H', motion = null }) {
    if (!ready || lost || !flowBlur || !flowBlur.isReady() || !sourceCanvas || !motion || !(motion.open > 0) || !W || !H) {
      lastBlurActive = false;
      lastBlurTaps = 0;
      lastDrewCones = false;
      return false;
    }
    const scalePx = kind === 'E' ? scaleE : Rpx;
    const travel = kind === 'E'
      ? eMaxTravelPx(motion.X, motion.open, W, H, cx, cy, scalePx)
      : psuMaxTravel(motion.X, motion.open) * scalePx;
    if (travel < 0.35) {
      lastBlurActive = false;
      lastBlurTaps = 0;
      lastDrewCones = false;
      return false;
    }
    const wPx = Math.max(2, Math.round(W * dpr));
    const hPx = Math.max(2, Math.round(H * dpr));
    if (glCanvas.width !== wPx || glCanvas.height !== hPx) {
      glCanvas.width = wPx;
      glCanvas.height = hPx;
    }
    if (!active) {
      glCanvas.style.visibility = '';
      active = true;
    }
    if (!flowBlur.uploadCanvas(sourceCanvas)) {
      lastBlurActive = false;
      lastBlurTaps = 0;
      lastDrewCones = false;
      return false;
    }
    flowBlur.applyBlur({
      kind,
      gW: W,
      gH: H,
      cxL: cx,
      cyL: cy,
      scalePx,
      dstW: wPx,
      dstH: hPx,
      motion,
    });
    lastArgs = null;
    lastBlurActive = true;
    lastBlurTaps = motion.taps || 12;
    lastDrewCones = true;
    return true;
  }

  return {
    canvas: glCanvas,
    isReady: () => ready && !lost,
    isActive: () => active,
    blurInfo: () => ({ blurActive: lastBlurActive, blurTaps: lastBlurTaps, drewCones: lastDrewCones }),
    setVisible(on) {
      const want = !!on;
      if (!want) {
        lastArgs = null;
        lastBlurActive = false;
        lastBlurTaps = 0;
        lastDrewCones = false;
      }
      if (active === want) return;
      active = want;
      glCanvas.style.visibility = want ? '' : 'hidden';
    },
    render(args) {
      lastArgs = args;
      return drawFrame(args);
    },
    blurCanvas2D,
    redraw() {
      if (active && lastArgs) drawFrame({ ...lastArgs, motion: null });
    },
  };
}
