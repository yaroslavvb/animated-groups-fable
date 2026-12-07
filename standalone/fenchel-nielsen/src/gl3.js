// gl3.js — draws a pose of the figure (figure.js) with WebGL2: balls with holes, spikes, open necks; picks; labels.
//
//   const S = createStage3(canvas, labelLayer, { onTap(key | null), onChange() });
//   S.setPose(pose, deco)     deco: { color(f) -> [r,g,b], name(f), order(f) (a cone point's, for its mark), port(key) -> { name, color } (an end of a handle), selected: Set(keys), cutNo(c) -> text, cutSide(c) -> piece id,
//                                     loop: { piece, a, b, n, total, cap: [x, y, z, angle] | null } | null }   (the arc from a to b in the plane across n; the loop Cut will pinch)
//   S.eye()                   the direction from the figure to the eye
//   S.view                    where the eye is, in the numbers the page's address holds: { az, el, zoom, roll } (read whole, or set whole)
//   S.frame(centre, radius, immediate)   what must stay in view (eased)
//   S.render()                draw now;  S.resetView();  S.ok (false without WebGL2)
//   S.blurInfo()              what the shutter did at the last frame (blur3.js);  S.setMotion({ rate, shutter })
//
// A ball is one unit sphere mesh, moved and scaled; where an end stands on it the fragments are dropped (a clean
// round hole at every size), and the end's own surface (a spike, a neck: surfaces of revolution about the end's axis)
// is built on the CPU each frame and meets the ball along that hole's rim. Both sides of every surface are shaded:
// the outside teal, the inside sand, as on the Classification page.

import { createMotionPacer, parseMotionConfig } from '../../two-features-two-handles/src/motion-60hz.js';
import { marked, markPath } from './marks.js';
import { createTurner, viewOf, azElRollOf, axesOf, qmul, qconj, qpow, qunit, qangle } from './turn.js';
import { createBlur3, createGuard } from './blur3.js';
import { requestFrame, cancelFrame } from './ahead.js';
import { perf as defaultPerf } from './perf.js';
import { onPacerReset, attachFastStepUpPacer } from './loop.js';
import { defineFlag, flag, onFlagsChange } from './flags.js';
import { defineKnob, knob, onKnobsChange } from './knobs.js';
import { roundPoint, HOME_EYE } from './round-plate.js';
import { releaseKeep, stampOf } from './release.js';
import { createWheelKind, wheelZoom } from './wheel-kind.js';
import { classifyGpu, readGlRenderer, detectGovernorDevice } from './governor.js';

defineFlag('gl3.fastLabels', true, {
  desc: 'Zero-layout-thrash 3D label updates via translate3d, cached state, and occluded-node pooling during motion',
});
defineFlag('gl3.twistDeadzone', true, {
  desc: 'Pinch-vs-twist dominance deadzone in Safari gesturechange and 2-finger touch so twisting does not drift zoom',
});
defineFlag('gl3.fastSliderMesh', true, {
  desc: 'Use coarse 3D surface tessellation while scrubbing sliders and snap back to full mesh at rest',
});
defineKnob('gl3.meshLod', ['full', 'coarse'], 'full');

export const MAXE = 24;
const VS_BALL = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uVP; uniform vec3 uC; uniform float uR; uniform mat3 uF;
out vec3 vDir; out vec3 vWorld;
void main() { vec3 d = uF * aPos; vDir = d; vWorld = uC + uR * d; gl_Position = uVP * vec4(vWorld, 1.0); }`;
const FS_COMMON = `
uniform vec3 uEye; uniform vec3 uFront; uniform vec3 uBack; uniform vec3 uLight;
vec3 shade(vec3 base, vec3 n, vec3 world) {
  vec3 v = normalize(uEye - world);
  float wrap = 0.5 + 0.5 * dot(n, uLight);
  vec3 h = normalize(uLight + v);
  float spec = pow(max(dot(n, h), 0.0), 48.0) * 0.16;
  float rim = smoothstep(0.42, 0.0, abs(dot(n, v)));
  vec3 c = base * (0.60 + 0.46 * wrap) + spec;
  return mix(c, c * 0.70, rim);
}`;
const FS_BALL = `#version 300 es
precision highp float;
in vec3 vDir; in vec3 vWorld; out vec4 o;
uniform int uN; uniform vec3 uDir[${MAXE}]; uniform float uCos[${MAXE}]; uniform vec4 uRing[${MAXE}]; uniform float uBand[${MAXE}];
uniform vec3 uLoopA; uniform vec3 uLoopN; uniform vec2 uLoop; uniform vec4 uCap; uniform vec3 uInk; uniform vec3 uCut;
${FS_COMMON}
void main() {
  vec3 d = normalize(vDir);
  vec3 base = gl_FrontFacing ? uFront : uBack;
  for (int i = 0; i < ${MAXE}; i++) {
    if (i >= uN) break;
    float c = dot(d, uDir[i]);
    if (c > uCos[i]) discard;
    if (uBand[i] > 0.0) {
      // a band round the end's foot, in the end's colour: from the foot out to uBand radians beyond it
      float a = acos(clamp(c, -1.0, 1.0)), a0 = acos(clamp(uCos[i], -1.0, 1.0)), w = fwidth(a) * 1.2;
      float k = smoothstep(a0 + uBand[i] + w, a0 + uBand[i], a) * uRing[i].a;
      base = mix(base, uRing[i].rgb, k);
    }
  }
  if (uLoop.x > 0.5 && gl_FrontFacing) {
    // the arc between the two chosen ends, dashed (uLoopN: the plane it lies in; uLoop.y: how long it is)
    float t = 0.022, line = 0.0, loopLine = 0.0;
    float off = asin(clamp(dot(d, uLoopN), -1.0, 1.0)), wo = fwidth(off) * 1.2;
    vec3 p = normalize(d - uLoopN * dot(d, uLoopN));
    float along = acos(clamp(dot(p, uLoopA), -1.0, 1.0));
    if (dot(cross(uLoopA, p), uLoopN) > 0.0 && along < uLoop.y) line = smoothstep(t + wo, t, abs(off)) * step(0.5, fract(along / 0.11));
    // the loop that Cut will pinch: the circle round uCap.xyz at the angle uCap.w from it (0: none to show yet)
    float a = acos(clamp(dot(d, uCap.xyz), -1.0, 1.0)), wa = fwidth(a) * 1.2;
    if (uCap.w > 0.0) {
      vec3 e1 = normalize(cross(uCap.xyz, abs(uCap.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0))), e2 = cross(uCap.xyz, e1);
      float nd = floor(6.2831853 * sin(uCap.w) / 0.11 + 0.5);
      loopLine = smoothstep(t * 0.8 + wa, t * 0.8, abs(a - uCap.w)) * step(0.5, fract(atan(dot(d, e2), dot(d, e1)) * nd / 6.2831853));
    }
    // (the arc between the two chosen in ink; the loop Cut will pinch in the colour of the Cut button)
    base = mix(base, uInk, line * 0.9);
    base = mix(base, uCut, loopLine * 0.95);
  }
  vec3 n = gl_FrontFacing ? d : -d;
  o = vec4(shade(base, n, vWorld), 1.0);
}`;
const VS_PATCH = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec4 aCol; layout(location=3) in vec2 aT;
uniform mat4 uVP;
out vec3 vN; out vec3 vWorld; out vec4 vCol; out vec2 vT;
void main() { vN = aNrm; vWorld = aPos; vCol = aCol; vT = aT; gl_Position = uVP * vec4(aPos, 1.0); }`;
const FS_PATCH = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vWorld; in vec4 vCol; in vec2 vT; out vec4 o;
${FS_COMMON}
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 base = gl_FrontFacing ? uFront : uBack;
  // vT.x: 0 at the tip of a spike or the rim of a neck, 1 at the foot; vT.y: 0 a spike, 1 a neck, 2 faded open rim, 3 solid colour
  float w = fwidth(vT.x) * 1.2;
  if (vT.y < 0.5) base = mix(base, vCol.rgb, smoothstep(0.36 + w, 0.24, vT.x) * vCol.a);
  else if (vT.y > 2.5) { base = vCol.rgb; n = normalize(vN); if (dot(n, normalize(uEye - vWorld)) < 0.0) n = -n; }      // a pane of glass or solid rim/seam: its own colour, lit from whichever side it is seen
  else if (vT.y > 1.5) {
    float fade = smoothstep(0.34, 0.0, vT.x) * vCol.a;
    vec3 lit = shade(base, n, vWorld);
    o = vec4(mix(lit, vCol.rgb, fade * 0.72), 1.0);
    return;
  }
  else base = mix(base, vCol.rgb, smoothstep(0.17 + w, 0.17, vT.x) * (gl_FrontFacing ? 1.0 : 0.55) * vCol.a);
  o = vec4(shade(base, n, vWorld), 1.0);
}`;
const VS_BEAD = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uVP; uniform vec3 uC; uniform float uR;
out vec3 vDir; out vec3 vWorld;
void main() { vDir = aPos; vWorld = uC + uR * aPos; gl_Position = uVP * vec4(vWorld, 1.0); }`;
const FS_BEAD = `#version 300 es
precision highp float;
in vec3 vDir; in vec3 vWorld; out vec4 o; uniform vec3 uCol;
${FS_COMMON}
void main() { o = vec4(shade(uCol, normalize(vDir), vWorld), 1.0); }`;

function icosphere(level) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; });
  let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let l = 0; l < level; l++) {
    const mid = new Map(), next = [];
    const m = (a, b) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; if (mid.has(k)) return mid.get(k); const p = [verts[a][0] + verts[b][0], verts[a][1] + verts[b][1], verts[a][2] + verts[b][2]], n = Math.hypot(...p); verts.push([p[0] / n, p[1] / n, p[2] / n]); mid.set(k, verts.length - 1); return verts.length - 1; };
    for (const [a, b, c] of faces) { const ab = m(a, b), bc = m(b, c), ca = m(c, a); next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    faces = next;
  }
  return { pos: new Float32Array(verts.flat()), idx: new Uint32Array(faces.flat()) };
}

const hex3 = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const safeNorm = (a, fb = [0, 1, 0]) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-8 && Number.isFinite(l) ? [a[0] / l, a[1] / l, a[2] / l] : fb; };
const perp3 = (a) => safeNorm(cross(a, Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), [1, 0, 0]);
const mirrorCol = (th) => (th && th.mirror ? th.mirror : [0.85, 0.23, 0.20]);
const fadeCol = (th) => (th && th.ink && th.ink[0] + th.ink[1] + th.ink[2] > 1.5 ? [0.16, 0.19, 0.23] : [0.91, 0.93, 0.94]);
const smooth01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const crossProfile = (th) => 1 - 2 * Math.pow(Math.abs(Math.sin(th)), 3.2);
const OVER_EXT = 0.006;

const SECTOR_TABLES = new Map();
function sectorTable(n) {
  let t = SECTOR_TABLES.get(n);
  if (!t) {
    const cs = new Float64Array(n), sn = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      const ph = (2 * Math.PI * j) / n;
      cs[j] = Math.cos(ph);
      sn[j] = Math.sin(ph);
    }
    t = { cs, sn };
    SECTOR_TABLES.set(n, t);
  }
  return t;
}
for (const n of [8, 16, 20, 24, 28, 32, 40, 48]) sectorTable(n);

/** Extrude a sleek circular-section 3D tube of radius `r` along polyline `rawPts` (`closed`: loop). */
const MOUTH_LIFT = 0.055;
function extrudeCurve(G, rawPts, closed, r, col, sides = 8) {
  // (r: one thickness, or one for every point of rawPts: a mirror thins along a horn)
  const pts = [], rs = Array.isArray(r) ? [] : null;
  for (let qi = 0; qi < rawPts.length; qi++) {
    const q = rawPts[qi];
    if (!pts.length || Math.hypot(q[0] - pts[pts.length - 1][0], q[1] - pts[pts.length - 1][1], q[2] - pts[pts.length - 1][2]) > 1e-6) { pts.push(q); if (rs) rs.push(r[qi]); }
  }
  if (closed && pts.length > 2) {
    const first = pts[0], last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) < 1e-6) pts.pop();
  }
  const n = pts.length;
  if (n < 2) return;
  const T = [];
  for (let i = 0; i < n; i++) {
    const a = closed ? pts[(i + n - 1) % n] : pts[Math.max(0, i - 1)];
    const b = closed ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
    T.push(safeNorm(sub(b, a), [1, 0, 0]));
  }
  let nv = perp3(T[0]);
  const rings = n + (closed ? 1 : 0);
  G.room(rings * sides, (rings - 1) * sides * 6);
  const base = G.pn();
  const { cs: csTab, sn: snTab } = sectorTable(sides);
  const c4 = [col[0], col[1], col[2], 1];
  for (let i = 0; i < rings; i++) {
    const k = i % n, tg = T[k];
    if (i > 0) {
      const d = dot(nv, tg);
      nv = safeNorm(sub(nv, scale(tg, d)), perp3(tg));
    }
    const bv = safeNorm(cross(tg, nv), perp3(tg)), p = pts[k], rk = rs ? rs[k] : r;
    for (let j = 0; j < sides; j++) {
      const cs = csTab[j], sn = snTab[j];
      const u = [nv[0] * cs + bv[0] * sn, nv[1] * cs + bv[1] * sn, nv[2] * cs + bv[2] * sn];
      G.put([p[0] + u[0] * rk, p[1] + u[1] * rk, p[2] + u[2] * rk], u, c4, 0, 3);
    }
  }
  for (let i = 0; i + 1 < rings; i++) for (let j = 0; j < sides; j++) {
    const p0 = base + i * sides + j, p1 = base + i * sides + ((j + 1) % sides), q0 = p0 + sides, q1 = p1 + sides;
    G.tri(p0, p1, q0); G.tri(p1, q1, q0);
  }
}

/** Emit a revolved local spike or cusp horn seated at `base` pointing along unit `dir`. */
function emitLocalSpike(G, base, dir, r0, h, col, cusp = false) {
  const e1 = perp3(dir), e2 = safeNorm(cross(dir, e1), [0, 0, 1]);
  const m = cusp ? 24 : 14, sectors = 32, c4 = [col[0], col[1], col[2], 1];
  const rings = [];
  if (cusp) {
    const T0 = 0.06, L = Math.log(1 / T0);
    for (let i = 0; i <= m; i++) {
      const s = 1 - i / m, t = Math.exp(-L * s), r = Math.max(1e-4, r0 * t), z = h * Math.pow(s, 1.5);
      const dz = (-1.5 * h * Math.sqrt(s)) / (t * L), dr = r0;
      const l = Math.hypot(dz, dr) || 1;
      rings.push({ A: z, B: r, nA: dr / l, nB: -dz / l, t: Math.min(1, 1 - s) });
    }
  } else {
    for (let i = 0; i <= m; i++) {
      const t = i / m, r = Math.max(i === 0 ? 1e-4 : 0, r0 * t), z = h * Math.pow(1 - t, 1.5);
      const dz = -1.5 * h * Math.sqrt(Math.max(0, 1 - t)), dr = r0;
      const l = Math.hypot(dz, dr) || 1;
      rings.push({ A: z, B: r, nA: dr / l, nB: -dz / l, t });
    }
  }
  G.room(rings.length * sectors, (rings.length - 1) * sectors * 6);
  const v0 = G.pn(), { cs: csTab, sn: snTab } = sectorTable(sectors);
  for (const rg of rings) for (let j = 0; j < sectors; j++) {
    const cs = csTab[j], sn = snTab[j];
    const u = [e1[0] * cs + e2[0] * sn, e1[1] * cs + e2[1] * sn, e1[2] * cs + e2[2] * sn];
    G.put([base[0] + dir[0] * rg.A + u[0] * rg.B, base[1] + dir[1] * rg.A + u[1] * rg.B, base[2] + dir[2] * rg.A + u[2] * rg.B],
      safeNorm([dir[0] * rg.nA + u[0] * rg.nB, dir[1] * rg.nA + u[1] * rg.nB, dir[2] * rg.nA + u[2] * rg.nB], dir), c4, rg.t, 0);
  }
  for (let k = 0; k + 1 < rings.length; k++) for (let j = 0; j < sectors; j++) {
    const p0 = v0 + k * sectors + j, p1 = v0 + k * sectors + ((j + 1) % sectors), q0 = p0 + sectors, q1 = p1 + sectors;
    G.tri(p0, q0, p1); G.tri(p1, q0, q1);
  }
}

/**
 * Emit a pinched cross-cap / Roman-cap dome on ball `p` at crosscap end `e`, plus its crisp red/accent
 * self-intersection seam capsule and two Whitney-umbrella pinch beads.
 */
function emitCrosscap(G, p, e, deco, th, beads, sel, coarseMesh = false) {
  const dir = e.dir, fRaw = e.front ? sub(e.front, scale(dir, dot(e.front, dir))) : perp3(dir);
  const e1 = safeNorm(fRaw, perp3(dir)), e2 = safeNorm(cross(dir, e1), perp3(dir));
  const R = p.R, thB = e.thB, H = e.H, kAmp = e.k, rc = e.rc || R * Math.sin(thB);
  const seamCol = sel ? th.hi : mirrorCol(th), c4 = [seamCol[0], seamCol[1], seamCol[2], 0.95];
  const M = coarseMesh ? 10 : 18, N = coarseMesh ? 24 : 48, TAU2 = 2 * Math.PI;
  const posAt = (t, thA) => {
    const tt = Math.min(1, Math.max(0, t));
    // Orient lobes along +-e2 (side-by-side) and the deep cleft along +-e1 (facing FRONT) so the red seam reads clearly
    const prof = crossProfile(thA - Math.PI / 2);
    const phi = t <= 1 ? thB * Math.pow(tt, 0.72) : thB + (t - 1) * thB;
    const g = t <= 1 ? Math.pow(Math.max(0, 1 - tt * tt), 1.45) : 0;
    const puff = t <= 1 ? Math.sin(Math.PI * tt) * 0.24 * rc * (0.5 + 0.5 * prof) : 0;
    const rad = R * Math.sin(phi) + puff, z = R * Math.cos(phi) + g * (H + kAmp * prof);
    const cs = Math.cos(thA), sn = Math.sin(thA);
    const u = [e1[0] * cs + e2[0] * sn, e1[1] * cs + e2[1] * sn, e1[2] * cs + e2[2] * sn];
    return [p.c[0] + dir[0] * z + u[0] * rad, p.c[1] + dir[1] * z + u[1] * rad, p.c[2] + dir[2] * z + u[2] * rad];
  };
  const rings = M + 2;
  G.room(rings * N, (rings - 1) * N * 6);
  const base = G.pn();
  const dt = 0.015, dth = 0.025;
  for (let i = 0; i < rings; i++) {
    const t = i <= M ? i / M : 1 + OVER_EXT / Math.max(0.05, thB);
    const tn = Math.max(0.03, Math.min(1, t));
    for (let j = 0; j < N; j++) {
      const thA = (TAU2 * j) / N, pt = posAt(t, thA);
      const p1 = posAt(tn + dt, thA), p0 = posAt(Math.max(0.005, tn - dt), thA);
      const q1 = posAt(tn, thA + dth), q0 = posAt(tn, thA - dth);
      const nrm = safeNorm(cross(sub(p1, p0), sub(q1, q0)), dir);
      G.put(pt, nrm, c4, Math.min(1, Math.min(1, t) * 2.0), 1);
    }
  }
  for (let i = 0; i + 1 < rings; i++) for (let j = 0; j < N; j++) {
    const p0 = base + i * N + j, p1 = base + i * N + ((j + 1) % N), q0 = p0 + N, q1 = p1 + N;
    G.tri(p0, q0, p1); G.tri(p1, q0, q1);
  }
  // Crisp red/accent self-intersection seam capsule & pinch-point beads
  const sA = add(p.c, scale(dir, R + H - kAmp)), sB = add(p.c, scale(dir, R + H + kAmp));
  const seamR = Math.max(0.024, 0.056 * rc);
  extrudeCurve(G, [sA, sB], false, seamR, seamCol, 8);
  const beadR = Math.max(0.032, 0.068 * rc);
  beads.push({ c: sA, r: beadR, col: seamCol }, { c: sB, r: beadR, col: seamCol });
}

/**
 * Emit a domed 3D mirror plate piece (piece.shape === 'plate'): exact corners, ideal tongues, flared half-funnels,
 * bright red mirror boundary rims, interior cone spikes, and live dashed orthogeodesic arc curves.
 */
function emitPlate(G, p, deco, th, beads) {
  const pl = p.plate;
  if (!pl || !pl.contour || pl.contour.length < 3) return;
  const contour = pl.contour, N = contour.length, red = mirrorCol(th), fCol = fadeCol(th);
  const toW = (u, v, h) => [p.c[0] - u, p.c[1] + h, p.c[2] + v];
  // Check if there is a single centered interior cone (meshed directly into the polar dome for seamless underside too)
  const centerCone = pl.interiorCones.length === 1 && Math.hypot(pl.interiorCones[0].u, pl.interiorCones[0].v) < 1e-4 ? pl.interiorCones[0] : null;
  const cConeCol = centerCone ? (centerCone.f !== undefined && deco.color ? deco.color(centerCone.f) : th.ink) : th.ink;
  // (a piece of the sphere itself, `pl.round`: its rows run along the great circles from its middle to its edge,
  // and each point has the sphere's own normal)
  const ball = pl.round || null;
  const M = ball ? 24 : centerCone ? 20 : 14;
  const grid = Array.from({ length: M + 1 }, () => new Array(N));
  const gridT = Array.from({ length: M + 1 }, () => new Array(N));
  const gridN = ball ? Array.from({ length: M + 1 }, () => new Array(N)) : null;
  const thMax = 1.28, sinMax = Math.sin(thMax), Rcap = 1 / sinMax, zOff = Rcap * Math.cos(thMax);
  let maxR2 = 0.25;
  for (const q of contour) maxR2 = Math.max(maxR2, q.u * q.u + q.v * q.v);
  // (how much of MOUTH_LIFT each point of the edge has: all of it at a mouth, less over the six points to either side)
  const lift = new Float32Array(N);
  for (let j = 0; j < N; j++) if (contour[j].ideal) for (let d = -6; d <= 6; d++) { const k = (j + d + N) % N, w = 1 - Math.abs(d) / 7; if (w > lift[k]) lift[k] = w * w * (3 - 2 * w); }

  for (let i = 0; i <= M; i++) {
    const s = i / M;
    const r = centerCone ? Math.pow(s, 1.35) : s;
    for (let j = 0; j < N; j++) {
      const bj = contour[j];
      let u, v, h, tv = 1;
      if (ball) {
        const q = roundPoint(ball, bj, s);
        u = q.u; v = q.v; h = q.h;
        gridN[i][j] = [-q.n[0], q.n[2], q.n[1]];
      } else if (pl.hemisphere) {
        const thA = thMax * s, rad = Math.sin(thA) / sinMax;
        u = rad * bj.u; v = rad * bj.v;
        h = (Rcap * Math.cos(thA) - zOff) * (pl.dome / Math.max(0.1, Rcap - zOff));
      } else {
        u = r * bj.u; v = r * bj.v;
        // Smooth radial-paraboloid dome tucked gently to 0 at boundary (avoids corner-ray shading creases)
        h = pl.dome * Math.max(0, 1 - 0.55 * ((u * u + v * v) / maxR2)) * (1 - Math.pow(r, 3.2));
        // (at a mouth of a corner at infinity the sheet's edge rides MOUTH_LIFT over its two mirrors, and the horn's
        // own sheet takes it on from there: so much of each mirror shows beside the sheet all the way out)
        if (lift[j] > 0 && r > 0.72) h += MOUTH_LIFT * lift[j] * Math.pow((r - 0.72) / 0.28, 2);
        if (centerCone) {
          const d = Math.hypot(u, v);
          if (d < centerCone.r0) {
            const frac = d / Math.max(1e-5, centerCone.r0);
            h += centerCone.h * Math.pow(1 - frac, 1.5);
            tv = frac;
          }
        }
      }
      grid[i][j] = toW(u, v, h);
      gridT[i][j] = tv;
    }
  }
  G.room((M + 1) * N, M * N * 6);
  const base = G.pn();
  const bodyCol = centerCone ? [cConeCol[0], cConeCol[1], cConeCol[2], 1] : [th.ink[0], th.ink[1], th.ink[2], 0];
  for (let i = 0; i <= M; i++) {
    for (let j = 0; j < N; j++) {
      let nrm;
      if (ball) nrm = gridN[i][j];
      else if (i === 0) {
        if (centerCone) {
          const bj = contour[j], bl = Math.hypot(bj.u, bj.v) || 1;
          const sl = Math.sqrt(Math.max(1, (centerCone.order === Infinity ? 12 : centerCone.order) ** 2 - 1));
          nrm = safeNorm([(bj.u / bl) * sl, 1, -(bj.v / bl) * sl], [0, 1, 0]);
        } else nrm = [0, 1, 0];
      } else {
        const pi0 = grid[Math.max(0, i - 1)][j], pi1 = grid[Math.min(M, i + 1)][j];
        const pj0 = grid[i][(j + N - 1) % N], pj1 = grid[i][(j + 1) % N];
        // Radial outward (pi1-pi0) x CCW (pj1-pj0) points toward +y (screen front!)
        nrm = safeNorm(cross(sub(pi1, pi0), sub(pj1, pj0)), [0, 1, 0]);
      }
      G.put(grid[i][j], nrm, bodyCol, gridT[i][j], 0);
    }
  }
  for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) {
    const p0 = base + i * N + j, p1 = base + i * N + ((j + 1) % N), q0 = p0 + N, q1 = p1 + N;
    G.tri(p0, q0, p1); G.tri(p1, q0, q1);
  }
  // Off-center interior cone spikes
  for (const ic of pl.interiorCones) {
    if (ic === centerCone) continue;
    const cc = ic.f !== undefined && deco.color ? deco.color(ic.f) : th.ink;
    emitLocalSpike(G, ic.base, ic.dir, ic.r0, ic.h, cc, !!ic.cusp);
  }
  // Flared open half-funnel skirts + side mirror rails ('*|*|*' etc.)
  for (const hf of pl.halfFunnels || []) {
    const Kbell = 12, Ns = 12, scaleR = Math.max(0.14, hf.hw * 0.44);
    const bellGrid = Array.from({ length: Kbell + 1 }, () => new Array(Ns + 1));
    const railL = [], railR = [];
    for (let k = 0; k <= Kbell; k++) {
      const t = k / Kbell, out = scaleR * 1.55 * t, widen = 1 + 0.55 * (Math.cosh(1.15 * t) - 1);
      const lift = 0.08 * out;
      for (let sIdx = 0; sIdx <= Ns; sIdx++) {
        const s = (2 * sIdx) / Ns - 1;
        const u = hf.R_hf * hf.rHat[0] + out * hf.rHat[0] + s * hf.hw * widen * hf.tHat[0];
        const v = hf.R_hf * hf.rHat[1] + out * hf.rHat[1] + s * hf.hw * widen * hf.tHat[1];
        const pt = toW(u, v, lift * (1 - s * s));
        bellGrid[k][sIdx] = pt;
        if (sIdx === 0) railL.push(pt);
        if (sIdx === Ns) railR.push(pt);
      }
    }
    G.room((Kbell + 1) * (Ns + 1), Kbell * Ns * 6);
    const b0 = G.pn(), fc4 = [fCol[0], fCol[1], fCol[2], 1];
    for (let k = 0; k <= Kbell; k++) for (let sIdx = 0; sIdx <= Ns; sIdx++) {
      const pk0 = bellGrid[Math.max(0, k - 1)][sIdx], pk1 = bellGrid[Math.min(Kbell, k + 1)][sIdx];
      const ps0 = bellGrid[k][Math.max(0, sIdx - 1)], ps1 = bellGrid[k][Math.min(Ns, sIdx + 1)];
      const nrm = safeNorm(cross(sub(pk1, pk0), sub(ps1, ps0)), [0, 1, 0]);
      G.put(bellGrid[k][sIdx], nrm, fc4, 1 - k / Kbell, 2);
    }
    for (let k = 0; k < Kbell; k++) for (let sIdx = 0; sIdx < Ns; sIdx++) {
      const a = b0 + k * (Ns + 1) + sIdx, b = a + 1, c = a + (Ns + 1), d = c + 1;
      G.tri(a, c, b); G.tri(b, c, d);
    }
    const sel = deco.selected && deco.selected.has(hf.key);
    extrudeCurve(G, railL, false, 0.026, sel ? th.hi : red, 8);
    extrudeCurve(G, railR, false, 0.026, sel ? th.hi : red, 8);
  }
  // Bright red mirror boundary rim runs (automatically splits across open ideal tips & half-funnel mouths)
  const allMirror = contour.every((q) => q.mirror);
  if (allMirror) {
    extrudeCurve(G, contour.map((q) => toW(q.u, q.v, q.h || 0)), true, 0.028, red, 8);
  } else {
    // (a run of mirror: the contour's points from `from` to `to`. Where it ends at a mouth of a corner at infinity it
    // runs on along that side of the horn, thinning: figure.js, hornsOf)
    const RAIL = 0.028, hornAt = new Map((pl.horns || []).map((hn) => [hn.gap, hn]));
    const rail = (from, count) => {
      const pts = [], rs = [], to = (from + count) % N;
      const before = hornAt.get((from + N - 1) % N), after = hornAt.get(to);
      if (before) for (let k = before.rows.length - 1; k >= 1; k--) { const w = before.rows[k]; pts.push(toW(w.b[0], w.b[1], 0)); rs.push(RAIL * w.thin); }
      for (let k = 0; k <= count; k++) { const q = contour[(from + k) % N]; pts.push(toW(q.u, q.v, 0)); rs.push(RAIL); }
      if (after) for (let k = 1; k < after.rows.length; k++) { const w = after.rows[k]; pts.push(toW(w.a[0], w.a[1], 0)); rs.push(RAIL * w.thin); }
      if (pts.length >= 2) extrudeCurve(G, pts, false, rs, red, 8);
    };
    // (begun after a gap, so that no run is cut in two where the contour's count starts over)
    let j0 = 0;
    while (j0 < N && contour[j0].mirror) j0++;
    for (let s = 1; s <= N; ) {
      const from = (j0 + s) % N;
      if (!contour[from].mirror) { s++; continue; }
      let count = 0;
      while (count < N && contour[(from + count) % N].mirror) count++;
      rail(from, count);
      s += count;
    }
  }
  // The horns' own sheet, between their two mirrors: at the mouth flat, riding over them as the plate's edge does
  // there; further out half a pipe that stands on them
  for (const hn of pl.horns || []) {
    const rows = hn.rows, K = rows.length - 1, S = 8;
    const at = (k, i) => { const w = rows[k], th = (Math.PI * i) / S, x = Math.cos(th); return toW(w.mid[0] + hn.side[0] * w.half * x, w.mid[1] + hn.side[1] * w.half * x, MOUTH_LIFT * (1 - w.curl) + w.half * Math.sin(th) * w.curl); };
    G.room((K + 1) * (S + 1), K * S * 6);
    const b0 = G.pn(), body = [th.ink[0], th.ink[1], th.ink[2], 0];
    for (let k = 0; k <= K; k++) for (let i = 0; i <= S; i++) {
      const pk0 = at(Math.max(0, k - 1), i), pk1 = at(Math.min(K, k + 1), i), ps0 = at(k, Math.max(0, i - 1)), ps1 = at(k, Math.min(S, i + 1));
      G.put(at(k, i), safeNorm(cross(sub(pk1, pk0), sub(ps1, ps0)), [0, 1, 0]), body, 1, 0);
    }
    for (let k = 0; k < K; k++) for (let i = 0; i < S; i++) {
      const a = b0 + k * (S + 1) + i, b = a + 1, c = a + (S + 1), d = c + 1;
      G.tri(a, c, b); G.tri(b, c, d);
    }
  }
  // Corner beads on finite corners
  for (const cp of pl.cornerPts || []) {
    if (!cp.ideal) beads.push({ c: add(p.c, cp.p), r: 0.046, col: red });
  }
  // Live dashed orthogeodesic arc curves across the domed plate
  for (const arc of pl.arcs || []) {
    const sel = deco.selected && deco.selected.has(arc.key);
    const col = sel ? th.hi : (th.cut || th.ink);
    const pts = arc.pts || [];
    for (let k = 0; k + 1 < pts.length; k += 2) {
      const a = add(p.c, pts[k]), b = add(p.c, pts[k + 1]);
      extrudeCurve(G, [[a[0], a[1] + 0.016, a[2]], [b[0], b[1] + 0.016, b[2]]], false, 0.016, col, 6);
      extrudeCurve(G, [[a[0], a[1] - 0.016, a[2]], [b[0], b[1] - 0.016, b[2]]], false, 0.016, col, 6);
    }
  }
}

/**
 * Emit a parametric 3D tube / annulus / Mobius / frieze strip / rosette piece (piece.shape === 'tube').
 */
function emitTube(G, p, deco, th, beads) {
  const tb = p.tube;
  if (!tb) return;
  const red = mirrorCol(th), fCol = fadeCol(th), fc4 = [fCol[0], fCol[1], fCol[2], 1];
  const off = (q) => add(p.c, q);
  const emitSurfaceGrid = (pts, closedU, closedV, colFn, tFn, kind) => {
    const NU = pts.length, NV = pts[0].length;
    G.room(NU * NV, (closedU ? NU : NU - 1) * (closedV ? NV : NV - 1) * 6);
    const base = G.pn();
    for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) {
      const i0 = closedU ? (i + NU - 1) % NU : Math.max(0, i - 1), i1 = closedU ? (i + 1) % NU : Math.min(NU - 1, i + 1);
      const j0 = closedV ? (j + NV - 1) % NV : Math.max(0, j - 1), j1 = closedV ? (j + 1) % NV : Math.min(NV - 1, j + 1);
      const nrm = safeNorm(cross(sub(pts[i1][j], pts[i0][j]), sub(pts[i][j1], pts[i][j0])), [0, 1, 0]);
      G.put(pts[i][j], nrm, colFn(i, j), tFn(i, j), kind);
    }
    const maxI = closedU ? NU : NU - 1, maxJ = closedV ? NV : NV - 1;
    for (let i = 0; i < maxI; i++) for (let j = 0; j < maxJ; j++) {
      const inxt = (i + 1) % NU, jnxt = (j + 1) % NV;
      const a = base + i * NV + j, b = base + inxt * NV + j, c = base + i * NV + jnxt, d = base + inxt * NV + jnxt;
      G.tri(a, b, c); G.tri(b, d, c);
    }
  };

  if (tb.variant === 'hyperboloid') {
    const NU = 48;
    if (tb.style === 'cylinder') {
      const NV = 20, pts = Array.from({ length: NU }, (_, i) => {
        const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
        return Array.from({ length: NV }, (_, j) => {
          const s = (2 * j) / (NV - 1) - 1;
          return off([tb.waistR * cs, tb.waistR * sn, tb.halfH * s]);
        });
      });
      emitSurfaceGrid(pts, true, false, () => fc4, (_, j) => 1 - Math.abs((2 * j) / (NV - 1) - 1), 2);
      return;
    }
    // Double-flared hyperbolic collar ('ff') mirrored across z = 0 using BELL.rings
    const br = tb.bell.rings, halfN = br.length, rows = [];
    for (let k = halfN - 1; k >= 1; k--) rows.push({ A: -tb.waistR * br[k].A, B: tb.waistR * br[k].B, s: -k / (halfN - 1) });
    for (let k = 0; k < halfN; k++) rows.push({ A: tb.waistR * br[k].A, B: tb.waistR * br[k].B, s: k / (halfN - 1) });
    const NV = rows.length;
    const pts = Array.from({ length: NU }, (_, i) => {
      const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
      return rows.map((rg) => off([rg.B * cs, rg.B * sn, rg.A]));
    });
    emitSurfaceGrid(pts, true, false, () => fc4, (_, j) => 1 - Math.abs(rows[j].s), 2);
    // Waist geodesic ring at z = 0
    const waistPts = Array.from({ length: 48 }, (_, i) => { const ph = (2 * Math.PI * i) / 48; return off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), 0]); });
    extrudeCurve(G, waistPts, true, 0.022, th.ink, 8);
    return;
  }

  if (tb.variant === 'annulus') {
    const NU = 56, NV = 18;
    if (tb.style === 'funnel') {
      // Lower mirror rim -> waist -> upper flared open bell ('f*')
      const br = tb.bell.rings, rows = [];
      for (let k = 0; k < 8; k++) { const u = k / 8; rows.push({ A: -tb.halfH * (1 - u), B: tb.waistR, t: 1 }); }
      for (let k = 0; k < br.length; k++) rows.push({ A: tb.waistR * br[k].A, B: tb.waistR * br[k].B, t: 1 - k / (br.length - 1) });
      const pts = Array.from({ length: NU }, (_, i) => {
        const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
        return rows.map((rg) => off([rg.B * cs, rg.B * sn, rg.A]));
      });
      emitSurfaceGrid(pts, true, false, () => fc4, (_, j) => rows[j].t, 2);
      const botRim = Array.from({ length: NU }, (_, i) => { const ph = (2 * Math.PI * i) / NU; return off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), -tb.halfH]); });
      extrudeCurve(G, botRim, true, 0.028, red, 8);
      return;
    }
    // Open cylinder with two red mirror rims ('**'), toothed upper rim ('*3*'), or dual toothed rims ('*22*22')
    const kc = (tb.corners || []).length, kc2 = (tb.corners2 || []).length, amp = 0.36, twOff = 2 * Math.PI * (tb.tw || 0);
    const toothOf = (ph, list) => {
      const k = list.length;
      if (!k) return 0;
      const w = ((ph % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const x = ((w * k) / (2 * Math.PI)) % 1;
      const idx = Math.min(k - 1, Math.floor((w * k) / (2 * Math.PI)));
      if (list[idx] === Infinity) return 0.12 * Math.pow(1 - 2 * Math.abs(x - 0.5), 2);
      return amp * (1 - 2 * Math.abs(x - 0.5));
    };
    const pts = Array.from({ length: NU }, (_, i) => {
      const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
      const zTop = tb.halfH + toothOf(ph, tb.corners || []);
      const zBot = -tb.halfH - toothOf(ph - twOff, tb.corners2 || []);
      return Array.from({ length: NV }, (_, j) => {
        const s = j / (NV - 1);
        return off([tb.waistR * cs, tb.waistR * sn, zBot + (zTop - zBot) * s]);
      });
    });
    const bodyCol = [th.ink[0], th.ink[1], th.ink[2], 0];
    emitSurfaceGrid(pts, true, false, () => bodyCol, () => 1, 0);
    const botRim = pts.map((col) => col[0]), topRim = pts.map((col) => col[NV - 1]);
    extrudeCurve(G, botRim, true, 0.028, red, 8);
    extrudeCurve(G, topRim, true, 0.028, red, 8);
    for (let q = 0; q < kc; q++) {
      if (tb.corners[q] === Infinity) continue;
      const ph = ((q + 0.5) * 2 * Math.PI) / kc;
      beads.push({ c: off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), tb.halfH + amp]), r: 0.048, col: red });
    }
    for (let q = 0; q < kc2; q++) {
      if (tb.corners2[q] === Infinity) continue;
      const ph = ((q + 0.5) * 2 * Math.PI) / kc2 + twOff;
      beads.push({ c: off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), -tb.halfH - amp]), r: 0.048, col: red });
    }
    if (kc2 > 0) {
      const waistPts = Array.from({ length: NU }, (_, i) => { const ph = (2 * Math.PI * i) / NU; return off([tb.waistR * Math.cos(ph), tb.waistR * Math.sin(ph), 0]); });
      extrudeCurve(G, waistPts, true, 0.020, th.ink, 8);
    }
    return;
  }

  if (tb.variant === 'mobius') {
    const NU = 96, NV = 16, tilt = 62 * (Math.PI / 180), ct = Math.cos(tilt), st = Math.sin(tilt);
    const ptM = (u, s) => {
      const thA = u / 2, w0 = s * tb.halfH;
      const w = tb.flare[0] ? w0 * (1 + 0.36 * s * s) : w0;
      const rad = tb.waistR + w * Math.cos(thA);
      const lx = rad * Math.cos(u), ly = rad * Math.sin(u), lz = w * Math.sin(thA);
      return off([lx, ly * ct - lz * st, ly * st + lz * ct]);
    };
    const pts = Array.from({ length: NU + 1 }, (_, i) => {
      const u = (2 * Math.PI * i) / NU;
      return Array.from({ length: NV }, (_, j) => ptM(u, (2 * j) / (NV - 1) - 1));
    });
    const isMirror = tb.style === 'mirror';
    // One-sided Möbius surface uses uniform th.front (kind=3) so there is zero artificial teal/sand seam!
    emitSurfaceGrid(pts, false, false, (_, j) => {
      const s = Math.abs((2 * j) / (NV - 1) - 1);
      const rgb = isMirror ? th.front : mix3(th.front, fCol, smooth01(0.64, 1.0, s) * 0.68);
      return [rgb[0], rgb[1], rgb[2], 1];
    }, () => 1, 3);
    if (isMirror) {
      // Single closed red mirror boundary tracing u in [0, 4*pi]
      const rim = [];
      for (let i = 0; i < 2 * NU; i++) rim.push(ptM((2 * Math.PI * i) / NU, 1));
      extrudeCurve(G, rim, true, 0.028, red, 8);
    }
    return;
  }

  if (tb.variant === 'rosette') {
    // A rosette's surface, out to a rim that fades (it runs on for ever): figure.js, buildTubePose. The world's z is
    // up the screen and its y towards the eye.
    const R = tb.reach, eps = 1e-3;
    if (tb.style === 'cone') {
      const NU = 48, NV = 26, NT = 12, sA = tb.sinA, cA = tb.cosA, ap = tb.apex;
      const ptC = (i, s) => { const ph = (2 * Math.PI * i) / NU; return off([ap[0] + s * sA * Math.cos(ph), ap[1] + s * sA * Math.sin(ph), ap[2] - s * cA]); };
      // (rows from the rim up to the point, so that the outside of the cone is its front. The side, fading to its
      // rim; then the point's own part, in the feature's colour at the very point.)
      const cone = (tb.cones || [])[0], s1 = cone ? cone.h / Math.max(1e-6, cA) : 0.3 * R;
      const side = Array.from({ length: NU }, (_, i) => Array.from({ length: NV }, (_, j) => ptC(i, R - (R - s1) * (j / (NV - 1)))));
      emitSurfaceGrid(side, true, false, () => fc4, (_, j) => j / (NV - 1), 2);
      const cc = deco.selected && cone && deco.selected.has(cone.key) ? th.hi : cone && cone.f !== undefined && deco.color ? deco.color(cone.f) : th.ink;
      const c4 = [cc[0], cc[1], cc[2], 1];
      const tip = Array.from({ length: NU }, (_, i) => Array.from({ length: NT }, (_, j) => ptC(i, s1 - (s1 - eps) * (j / (NT - 1)))));
      emitSurfaceGrid(tip, true, false, () => c4, (_, j) => 1 - j / (NT - 1), 0);
      return;
    }
    if (tb.style === 'wedge') {
      // (flat, facing the eye: the corner below, a mirror up either side, pi / n between them)
      const w = Math.PI / tb.n, NU = Math.max(4, 2 * Math.ceil(24 / tb.n)), NV = 22, ap = tb.apex;
      const ptW = (a, rho) => off([ap[0] - rho * Math.sin(a), ap[1], ap[2] + rho * Math.cos(a)]);
      const pts = Array.from({ length: NU + 1 }, (_, i) => { const a = -w / 2 + (w * i) / NU; return Array.from({ length: NV }, (_, j) => ptW(a, eps + (R - eps) * (j / (NV - 1)))); });
      emitSurfaceGrid(pts, false, false, () => fc4, (_, j) => 1 - j / (NV - 1), 2);
      extrudeCurve(G, [ptW(-w / 2, 0), ptW(-w / 2, R)], false, 0.028, red, 8);
      extrudeCurve(G, [ptW(w / 2, 0), ptW(w / 2, R)], false, 0.028, red, 8);
      beads.push({ c: ptW(0, 0), r: 0.05, col: red });
      return;
    }
    // (the plane: a disc that faces the eye. With one mirror: the half of it beside the mirror, which stands upright)
    const half = tb.style === 'half', NU = half ? 28 : 56, NV = 16;
    const ptD = (i, rho) => { const a = half ? -Math.PI / 2 + (Math.PI * i) / NU : (2 * Math.PI * i) / NU; return off([-rho * Math.cos(a), 0, -rho * Math.sin(a)]); };
    const pts = Array.from({ length: half ? NU + 1 : NU }, (_, i) => Array.from({ length: NV }, (_, j) => ptD(i, eps + (R - eps) * (j / (NV - 1)))));
    emitSurfaceGrid(pts, !half, false, () => fc4, (_, j) => 1 - j / (NV - 1), 2);
    if (half) extrudeCurve(G, [off([0, 0, -R]), off([0, 0, R])], false, 0.028, red, 8);
    return;
  }

  // variant === 'strip' (5 non-cylindrical friezes: ∞*, *∞∞, 22∞, 2*∞, *22∞)
  if (tb.style === 'half-cylinder') {
    const NU = 48, NV = 20;
    const pts = Array.from({ length: NU }, (_, i) => {
      const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
      return Array.from({ length: NV }, (_, j) => {
        const s = j / (NV - 1);
        return off([tb.halfH * (0.85 - 1.85 * s), tb.waistR * sn, tb.waistR * cs]);
      });
    });
    emitSurfaceGrid(pts, true, false, () => fc4, (_, j) => 1 - j / (NV - 1), 2);
    extrudeCurve(G, pts.map((col) => col[0]), true, 0.028, red, 8);
    return;
  }
  if (tb.style === 'half-pillow') {
    // 22∞: a tube pressed shut at its near end (s = 0) that opens into a round one and runs out (s = 1). Its two
    // cone points are the two ends of the seam, and they are drawn as that: the pillow's own corners, each drawn out
    // to a point along its cone's `dir` (figure.js, tubeGeometry), the pillow round the corner going with it less
    // and less out to EAR_REACH. His note of Sun 6 Dec 2026, 11:57: "there's some caps, but they're overlapping the
    // pillow, which looks unpleasant": each cone point was a round spike of its own, set on the corner.
    // The grid is closer near the seam (s = (j / (NV - 1))^1.7). It is put down in two parts with the same points
    // and the same normals along the row they share: the near end, where a corner's point is told in its feature's
    // colour as a spike's is (kind 0: t is how far from the point), and the rest, which fades where the tube runs
    // out (kind 2). Along the shared row neither tints.
    const NU = 64, NV = 34, J0 = 14;
    const PILLOW_SEAM_AT = tb.seamAt || 0.85, PILLOW_SEAM_HALF = tb.seamHalf || 0.92, EAR_REACH = tb.earReach || 0.36, EAR_TINT = tb.earTint || 0.34;
    const sOf = (j) => Math.pow(j / (NV - 1), 1.7);
    const ears = (tb.cones || []).filter((ic) => ic.corner).map((ic) => ({ c: ic.corner, d: sub(ic.tip, ic.corner), tip: ic.tip, col: ic.f !== undefined && deco.color ? deco.color(ic.f) : th.ink }));
    const loc = Array.from({ length: NU }, (_, i) => {
      const ph = (2 * Math.PI * i) / NU, cs = Math.cos(ph), sn = Math.sin(ph);
      return Array.from({ length: NV }, (_, j) => {
        const s = sOf(j);
        // Plump rounded closed pillow nose on left (s=0) smoothly opening into cylinder on right (s=1)
        const nose = Math.sqrt(Math.max(0, Math.min(1, s * 6)));
        const open = 0.28 * nose + 0.72 * Math.pow(smooth01(0, 1, s), 0.65);
        const zScale = PILLOW_SEAM_HALF + (1 - PILLOW_SEAM_HALF) * nose;
        const q = [tb.halfH * (PILLOW_SEAM_AT - (1 + PILLOW_SEAM_AT) * s), 0.42 * open * sn, tb.waistR * zScale * cs];
        for (const e of ears) {
          const d = Math.hypot(q[0] - e.c[0], q[1] - e.c[1], q[2] - e.c[2]);
          if (d >= EAR_REACH) continue;
          const w = (1 - d / EAR_REACH) * (1 - d / EAR_REACH);
          return [q[0] + w * e.d[0], q[1] + w * e.d[1], q[2] + w * e.d[2]];
        }
        return q;
      });
    });
    const pts = loc.map((col) => col.map(off));
    // (at the two ends of the seam the grid's own two ways are one: there the normal is the way the corner points)
    const endN = (i) => { const e = ears.length === 2 ? ears[i < NU / 4 || i >= (3 * NU) / 4 ? 0 : 1] : null; return e ? safeNorm(e.d, [1, 0, 0]) : [1, 0, 0]; };
    const nrmAt = (i, j) => safeNorm(cross(sub(pts[(i + 1) % NU][j], pts[(i + NU - 1) % NU][j]), sub(pts[i][Math.min(NV - 1, j + 1)], pts[i][Math.max(0, j - 1)])), endN(i));
    const part = (ja, jb, kind, colFn, tFn) => {
      const rows = jb - ja + 1;
      G.room(NU * rows, NU * (rows - 1) * 6);
      const base = G.pn();
      for (let i = 0; i < NU; i++) for (let j = ja; j <= jb; j++) G.put(pts[i][j], nrmAt(i, j), colFn(i, j), tFn(i, j), kind);
      for (let i = 0; i < NU; i++) for (let j = 0; j + 1 < rows; j++) {
        const a = base + i * rows + j, b = base + ((i + 1) % NU) * rows + j;
        G.tri(a, b, a + 1); G.tri(b, b + 1, a + 1);
      }
    };
    const earOf = (i, j) => { let best = null, bd = Infinity; for (const e of ears) { const q = loc[i][j], d = Math.hypot(q[0] - e.tip[0], q[1] - e.tip[1], q[2] - e.tip[2]); if (d < bd) { bd = d; best = e; } } return best ? { e: best, d: bd } : null; };
    part(0, J0, 0, (i, j) => { const n = earOf(i, j); return n ? [n.e.col[0], n.e.col[1], n.e.col[2], 1] : fc4; }, (i, j) => { const n = earOf(i, j); return n ? Math.min(1, n.d / EAR_TINT) : 1; });
    part(J0, NV - 1, 2, () => fc4, (_, j) => 1 - sOf(j));
    return;
  }
  // Curved horizontal ribbon styles: 'parallel' (*∞∞), 'cone-strip' (2*∞), 'corner-strip' (*22∞)
  const NU = 32, NV = 18, u0 = tb.style === 'parallel' ? -tb.halfH : -0.85 * tb.halfH, u1 = tb.halfH;
  const toW = (u, v, h) => off([-u, h, v]);
  // (2∗∞, his note of Sat 5 Dec 2026, 22:54, "check if it's correct". The strip's near end is folded shut about
  // the cone point, so its two long edges are one mirror, which runs round that end and has no corner. It was drawn
  // with a square end, a mirror across the end and along one long edge only. Now the end is round, and the cone
  // point stands at the middle of the round: as far from the mirror as half the strip is wide, as on the surface)
  const round = tb.style === 'cone-strip', NR = 9, uc = u0 + tb.waistR, TH0 = 0.12;
  const uOf = (i) => (!round ? u0 + (u1 - u0) * (i / (NU - 1)) : i < NR ? uc - tb.waistR * Math.cos(TH0 + (Math.PI / 2 - TH0) * (i / NR)) : uc + (u1 - uc) * ((i - NR) / (NU - 1 - NR)));
  const wOf = (u) => (round && u < uc ? Math.sqrt(Math.max(0, tb.waistR * tb.waistR - (uc - u) * (uc - u))) : tb.waistR);
  const pts = Array.from({ length: NU }, (_, i) => {
    const u = uOf(i), w = wOf(u);
    return Array.from({ length: NV }, (_, j) => {
      const sv = (2 * j) / (NV - 1) - 1, v = sv * w;
      const h = 0.16 * (w / tb.waistR) * (1 - sv * sv);
      return toW(u, v, h);
    });
  });
  emitSurfaceGrid(pts, false, false, () => fc4, (i) => {
    const su = round ? (uOf(i) - u0) / (u1 - u0) : i / (NU - 1);
    return tb.style === 'parallel' ? 1 - Math.abs(2 * su - 1) : 1 - su;
  }, 2);
  const topEdge = pts.map((col) => col[NV - 1]), botEdge = pts.map((col) => col[0]), leftEdge = pts[0];
  if (tb.style === 'parallel') {
    extrudeCurve(G, topEdge, false, 0.028, red, 8);
    extrudeCurve(G, botEdge, false, 0.028, red, 8);
  } else if (tb.style === 'corner-strip') {
    extrudeCurve(G, topEdge, false, 0.028, red, 8);
    extrudeCurve(G, leftEdge, false, 0.028, red, 8);
    extrudeCurve(G, botEdge, false, 0.028, red, 8);
    beads.push({ c: leftEdge[0], r: 0.046, col: red }, { c: leftEdge[NV - 1], r: 0.046, col: red });
  } else {
    // 'cone-strip' (2*∞): one mirror, in along one long edge, round the near end and out along the other; the cone
    // point of order 2 in the round of it; faded where the strip runs out
    extrudeCurve(G, [...topEdge].reverse().concat([toW(u0, 0, 0)], botEdge), false, 0.028, red, 8);
    for (const ic of tb.cones || []) {
      const cc = ic.f !== undefined && deco.color ? deco.color(ic.f) : th.ink;
      emitLocalSpike(G, off(ic.base), ic.dir, ic.r0, ic.h, cc, false);
    }
  }
}

/**
 * Pure WebGL-free mesh generator for extended primitives (crosscaps, mirror plates, tubes/strips) —
 * shares exact code with createStage3 and lets unit tests verify finite geometry, unit normals, and indices.
 */
export function buildExtendedMesh(pose, deco = {}, theme = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.80, 0.16] }) {
  const verts = [], idx = [], beads = [];
  const G = {
    room() {},
    pn: () => verts.length / 12,
    put(p, n, col, t, kind) { const v = verts.length / 12; verts.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], col[3], t, kind); return v; },
    tri(a, b, c) { idx.push(a, b, c); },
  };
  for (const p of (pose && pose.pieces) || []) {
    if (p.shape === 'plate') { emitPlate(G, p, deco, theme, beads); continue; }
    if (p.shape === 'tube') { emitTube(G, p, deco, theme, beads); continue; }
    for (const e of p.ends || []) {
      if (e.kind === 'cross') emitCrosscap(G, p, e, deco, theme, beads, !!(deco.selected && deco.selected.has(e.key)));
    }
  }
  return { verts, idx, beads };
}

/** The marks' smear (createStage3, placeLabels): the shortest way that is smeared, css px; a mark's own size along
 * its way; and the faintest a smeared mark is drawn (it is not let vanish on the fastest turn). */
/** How long a handle's cuffs take to come or go, ms (createStage3, S.setCuff). */
export const CUFF_MS = 360;
export const MARK_SMEAR_MIN = 1.5, MARK_SIZE = 13, MARK_FAINTEST = 0.16;

export function createStage3(canvas, labelLayer, { onTap = () => {}, onChange = () => {}, onFrame = null, onIdle = null, onStill = null, pacer: extPacer = null, loop: extLoop = null, perf: perfHooks = defaultPerf, isWheelZoomKey = () => false, sideKeysShift = () => false } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  const stage3GpuClass = gl ? classifyGpu(readGlRenderer(gl), detectGovernorDevice()).gpuClass : 'desktop_high';
  const S = { ok: !!gl, gl: gl || null, canvas, pose: null, deco: null, tubeLines: [], theme: { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16], hi: [1.0, 0.80, 0.16] }, times: { meshMs: 0, drawMs: 0, labelMs: 0 } };
  // Where the eye is: any view at all (turn.js), and how near. Until Thu 3 Dec 2026 it was an azimuth and an
  // elevation, the elevation stopped short of each pole (his note that day: "I can't rotate the shape freely, when I
  // scroll vertically it rotates until hitting some kind of wall at which point rotation stops").
  // S.view tells it in the numbers the page's address holds: the eye's azimuth and elevation, the zoom, and how far
  // the picture is turned about the line of sight (`roll`, counter-clockwise; 0 for every view the page could show
  // before). It is read whole and set whole: S.view = { az, el, zoom, roll }.
  const EYE0 = { az: HOME_EYE.az, el: HOME_EYE.el, zoom: 1 }, clampZoom = (x) => Math.max(0.45, Math.min(3.5, x));
  const turner = createTurner(viewOf(EYE0.az, EYE0.el));
  // (viewSet: the view was set from outside, not turned by a hand: the next frame is drawn sharp, with no smear from where the eye was)
  // (setting it draws nothing, as before: the page asks for the frame when the rest of what it shows is ready)
  // (a view that is set stands still: a run or a swipe still being played out ends there. stopMotion is given its
  // work where the run and the smoother are, further down; a stage that cannot draw never has any)
  let zoom = EYE0.zoom, told = null, toldQ = null, toldZoom = 0, viewSet = true, stopMotion = () => {};
  Object.defineProperty(S, 'view', {
    enumerable: true,
    get() {
      if (!told || toldQ !== turner.q || toldZoom !== zoom) { toldQ = turner.q; toldZoom = zoom; told = { ...azElRollOf(toldQ), zoom }; }
      return told;
    },
    set(v) {
      if (!v) return;
      const num = (x, d) => (Number.isFinite(x) ? x : d);
      stopMotion();
      turner.set(viewOf(num(v.az, EYE0.az), Math.max(-Math.PI / 2, Math.min(Math.PI / 2, num(v.el, EYE0.el))), num(v.roll, 0)));
      zoom = clampZoom(num(v.zoom, EYE0.zoom)); viewSet = true;
    },
  });
  /** The direction from the figure to the eye. */
  S.eye = () => axesOf(turner.q).e;
  /** The view as it is held: the unit quaternion [x, y, z, w] that takes the world to the eye (turn.js). A copy, for the checks. */
  Object.defineProperty(S, 'q', { enumerable: false, get: () => turner.q.slice() });
  // (with no WebGL, or shaders that will not compile, the page still asks these of the stage)
  S.rect = () => ({ left: 0, top: 0, width: 2, height: 2 }); S.wheeling = () => false; S.invalidateRect = () => {};
  S.blurInfo = () => ({ ok: false, blurActive: false, travel: 0, taps: 0, shutter: 0, draws: 0, smears: 0 }); S.setMotion = () => null;
  S.loopState = () => ({ wantTick: false, dirty: false, animating: false, autonomous: false, smeared: false, grace: false });
  S.tick = () => false;
  S.stop = () => {};
  S.camera = () => null;                // (a stage that cannot draw has no eye to lend: unfoldview.js then looks from its own)
  // (the page hands the stage its colours as it opens. A stage that cannot draw had no setTheme, so in a browser with
  // no WebGL2 the page stopped there and never came up: found on Sat 5 Dec 2026. It keeps the colours and draws nothing)
  S.setTheme = (t) => { Object.assign(S.theme, t); };
  if (!gl) { S.setPose = S.frame = S.render = S.resetView = () => {}; S.pick = () => null; return S; }
  const compile = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i), name = info.name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  };
  let ball, patch, bead;
  try { ball = compile(VS_BALL, FS_BALL); patch = compile(VS_PATCH, FS_PATCH); bead = compile(VS_BEAD, FS_BEAD); } catch (e) { S.ok = false; S.error = String(e.message || e); S.setPose = S.frame = S.render = S.resetView = () => {}; S.pick = () => null; return S; }
  const NOOP_GPU = () => {};
  const gl3SyncPx = new Uint8Array(4);
  const gl3Finish = () => {
    try {
      if (gl && (!gl.isContextLost || !gl.isContextLost())) {
        if (typeof gl.finish === 'function') gl.finish();
        if (typeof gl.readPixels === 'function') {
          const prevFb = typeof gl.getParameter === 'function' ? gl.getParameter(gl.FRAMEBUFFER_BINDING) : null;
          if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, gl3SyncPx);
          if (prevFb) gl.bindFramebuffer(gl.FRAMEBUFFER, prevFb);
        }
      }
    } catch { /* context lost */ }
  };
  const spanMesh = perfHooks && typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('gl3.mesh') : -1;
  const spanDraw = perfHooks && typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('gl3.draw') : -1;
  const spanBlur = perfHooks && typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('blur') : -1;
  const spanLabels = perfHooks && typeof perfHooks.registerStage === 'function' ? perfHooks.registerStage('gl3.labels') : -1;
  if (perfHooks && typeof perfHooks.registerGl === 'function') perfHooks.registerGl('gl3', gl);
  const ico = icosphere(4), icoHull = icosphere(3), icoSmall = icosphere(2);
  const mkMesh = (m) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.pos, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, n: m.idx.length }; };
  const ballMesh = mkMesh(ico), hullMesh = mkMesh(icoHull), beadMesh = mkMesh(icoSmall);
  // the ends' surfaces: one growing buffer
  const pvao = gl.createVertexArray(), pvb = gl.createBuffer(), pib = gl.createBuffer();
  gl.bindVertexArray(pvao); gl.bindBuffer(gl.ARRAY_BUFFER, pvb);
  const STRIDE = 12 * 4;
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, STRIDE, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, STRIDE, 24);
  gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, STRIDE, 40);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pib); gl.bindVertexArray(null);
  let pverts = new Float32Array(12 * 4096), pidx = new Uint32Array(6 * 4096), pn = 0, pi = 0;
  let pvbCap = 0, pibCap = 0;
  const room = (nv, ni) => {
    if ((pn + nv) * 12 > pverts.length) { const a = new Float32Array(Math.max(pverts.length * 2, (pn + nv) * 12)); a.set(pverts); pverts = a; }
    if (pi + ni > pidx.length) { const a = new Uint32Array(Math.max(pidx.length * 2, pi + ni)); a.set(pidx); pidx = a; }
  };
  const putRaw = (px, py, pz, nx, ny, nz, r, g, b, a, t, kind) => {
    const o = pn * 12;
    pverts[o] = px; pverts[o + 1] = py; pverts[o + 2] = pz;
    pverts[o + 3] = nx; pverts[o + 4] = ny; pverts[o + 5] = nz;
    pverts[o + 6] = r; pverts[o + 7] = g; pverts[o + 8] = b; pverts[o + 9] = a;
    pverts[o + 10] = t; pverts[o + 11] = kind;
    return pn++;
  };
  const put = (p, n, col, t, kind) => putRaw(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], col[3], t, kind);
  /** A surface of revolution about the axis `a` through c: rings[k] = { A (along the axis), B (from it), nA, nB (normal), t }. */
  function revolve(c, a, rings, col, kind, sectors, flip = false, offA = 0, scaleR = 1, fixedT = -1) {
    const ax = a[0], ay = a[1], az = a[2];
    let e1x, e1y, e1z;
    if (Math.abs(az) < 0.9) { e1x = ay; e1y = -ax; e1z = 0; }
    else { e1x = 0; e1y = az; e1z = -ay; }
    const e1l = Math.hypot(e1x, e1y, e1z) || 1;
    e1x /= e1l; e1y /= e1l; e1z /= e1l;
    const e2x = ay * e1z - az * e1y, e2y = az * e1x - ax * e1z, e2z = ax * e1y - ay * e1x;
    const nr = rings.length;
    const { cs: csTab, sn: snTab } = sectorTable(sectors);
    room(nr * sectors, (nr - 1) * sectors * 6);
    const base = pn;
    const cx = c[0], cy = c[1], cz = c[2], c0 = col[0], c1 = col[1], c2 = col[2], c3 = col[3];
    for (let ri = 0; ri < nr; ri++) {
      const r = rings[ri];
      const rA = offA + scaleR * r.A, rB = scaleR * r.B, nA = r.nA, nB = r.nB, rt = fixedT >= 0 ? fixedT : r.t;
      const px0 = cx + ax * rA, py0 = cy + ay * rA, pz0 = cz + az * rA;
      const nx0 = ax * nA, ny0 = ay * nA, nz0 = az * nA;
      for (let j = 0; j < sectors; j++) {
        const cs = csTab[j], sn = snTab[j];
        const ux = e1x * cs + e2x * sn, uy = e1y * cs + e2y * sn, uz = e1z * cs + e2z * sn;
        putRaw(px0 + ux * rB, py0 + uy * rB, pz0 + uz * rB, nx0 + ux * nB, ny0 + uy * nB, nz0 + uz * nB, c0, c1, c2, c3, rt, kind);
      }
    }
    for (let k = 0; k + 1 < nr; k++) for (let j = 0; j < sectors; j++) {
      const p0 = base + k * sectors + j, p1 = base + k * sectors + ((j + 1) % sectors), q0 = p0 + sectors, q1 = p1 + sectors;
      if (flip) { pidx[pi++] = p0; pidx[pi++] = p1; pidx[pi++] = q0; pidx[pi++] = p1; pidx[pi++] = q1; pidx[pi++] = q0; }
      else { pidx[pi++] = p0; pidx[pi++] = q0; pidx[pi++] = p1; pidx[pi++] = p1; pidx[pi++] = q0; pidx[pi++] = q1; }
    }
  }
  const OVER = 0.006;      // the ends' surfaces run this far (radians) onto the ball past the hole's rim, so that no crack shows
  const _hornBuf = Array.from({ length: 32 }, () => ({ A: 0, B: 0, nA: 0, nB: 0, t: 0 }));
  const _hornBufCoarse = Array.from({ length: 18 }, () => ({ A: 0, B: 0, nA: 0, nB: 0, t: 0 }));
  const _spikeBuf = Array.from({ length: 18 }, () => ({ A: 0, B: 0, nA: 0, nB: 0, t: 0 }));
  const _spikeBufCoarse = Array.from({ length: 12 }, () => ({ A: 0, B: 0, nA: 0, nB: 0, t: 0 }));
  const _neckBuf = Array.from({ length: 20 }, () => ({ A: 0, B: 0, nA: 0, nB: 0, t: 0 }));
  const _neckBufCoarse = Array.from({ length: 12 }, () => ({ A: 0, B: 0, nA: 0, nB: 0, t: 0 }));
  const _glassBuf = [{ A: 0, B: 0, nA: 1, nB: 0, t: 0.5 }, { A: 0, B: 1e-4, nA: 1, nB: 0, t: 0.5 }];
  const _col4 = new Float32Array(4);
  /**
   * A cusp's horn: its foot leaves the ball as a spike's does, and from there its radius falls off as e^(-s) while
   * its height rises as s^1.5 (s from 0 at the foot to 1 at the top), down to a twentieth of the foot's: a hair, left open.
   */
  function hornRings(R, th0, h, coarseMesh = false) {
    const m = coarseMesh ? 16 : 30, buf = coarseMesh ? _hornBufCoarse : _hornBuf, T0 = 0.05, L = Math.log(1 / T0);
    for (let i = 0; i <= m + 1; i++) {
      const s = i <= m ? 1 - i / m : 0, t = i <= m ? Math.exp(-L * s) : 1 + OVER / th0, th = th0 * t, z = i <= m ? h * Math.pow(s, 1.5) : 0, rad = R + z;
      // (d z / d t, t the angle from the axis in units of the foot's: s = ln(1 / t) / L)
      const dz = i <= m ? (-1.5 * h * Math.sqrt(s)) / (t * L) : 0;
      const dA = dz * Math.cos(th) - rad * Math.sin(th) * th0, dB = dz * Math.sin(th) + rad * Math.cos(th) * th0, l = Math.hypot(dA, dB) || 1;
      const rg = buf[i];
      rg.A = rad * Math.cos(th); rg.B = Math.max(1e-4, rad * Math.sin(th)); rg.nA = dB / l; rg.nB = -dA / l; rg.t = Math.min(1, 1 - s);
    }
    return buf;
  }
  function spikeRings(R, th0, h, cusp = false, coarseMesh = false) {
    if (cusp) return hornRings(R, th0, h, coarseMesh);
    const m = coarseMesh ? 10 : 16, buf = coarseMesh ? _spikeBufCoarse : _spikeBuf;
    for (let i = 0; i <= m + 1; i++) {
      const t = i <= m ? i / m : 1 + OVER / th0, tt = Math.min(1, t), th = th0 * t, z = h * Math.pow(1 - tt, 1.5), rad = R + z;
      const dz = i <= m ? -1.5 * h * Math.sqrt(Math.max(0, 1 - tt)) : 0;
      const dA = dz * Math.cos(th) - rad * Math.sin(th) * th0, dB = dz * Math.sin(th) + rad * Math.cos(th) * th0, l = Math.hypot(dA, dB) || 1;
      const rg = buf[i];
      rg.A = rad * Math.cos(th); rg.B = Math.max(i === 0 ? 1e-4 : 0, rad * Math.sin(th)); rg.nA = dB / l; rg.nB = -dA / l; rg.t = tt;
    }
    return buf;
  }
  function neckRings(R, e, coarseMesh = false) {
    // from the ball (a little past the foot's circle) along a smooth profile to the rim
    const thB = e.thB, m = coarseMesh ? 10 : 18, buf = coarseMesh ? _neckBufCoarse : _neckBuf;
    const p0x = R * Math.cos(thB), p0y = R * Math.sin(thB), p1x = e.rimH, p1y = e.rimR;
    const t0x = Math.sin(thB), t0y = -Math.cos(thB);
    const chx = p1x - p0x, chy = p1y - p0y, L = Math.hypot(chx, chy);
    let t1x = L > 1e-6 ? chx / L : t0x, t1y = L > 1e-6 ? chy / L : t0y;
    t1x = t1x + (1 - t1x) * e.blend; t1y = t1y * (1 - e.blend);
    const l1 = Math.hypot(t1x, t1y) || 1; t1x /= l1; t1y /= l1;
    const rg0 = buf[0];
    rg0.A = R * Math.cos(thB + OVER); rg0.B = R * Math.sin(thB + OVER); rg0.nA = Math.cos(thB + OVER); rg0.nB = Math.sin(thB + OVER); rg0.t = 1;
    for (let i = 0; i <= m; i++) {
      const t = i / m, h00 = 2 * t * t * t - 3 * t * t + 1, h10 = t * t * t - 2 * t * t + t, h01 = -2 * t * t * t + 3 * t * t, h11 = t * t * t - t * t;
      const d00 = 6 * t * t - 6 * t, d10 = 3 * t * t - 4 * t + 1, d01 = -6 * t * t + 6 * t, d11 = 3 * t * t - 2 * t;
      const A = h00 * p0x + h10 * t0x * L + h01 * p1x + h11 * t1x * L, B = h00 * p0y + h10 * t0y * L + h01 * p1y + h11 * t1y * L;
      let dA = d00 * p0x + d10 * t0x * L + d01 * p1x + d11 * t1x * L, dB = d00 * p0y + d10 * t0y * L + d01 * p1y + d11 * t1y * L;
      if (L < 1e-6) { dA = t0x; dB = t0y; }
      const l = Math.hypot(dA, dB) || 1;
      const rg = buf[i + 1];
      rg.A = A; rg.B = Math.max(0, B); rg.nA = -dB / l; rg.nB = dA / l; rg.t = 1 - t;
    }
    return buf;
  }

  /**
   * A handle: the tube along t.path from port to port, cut open at its waist (the middle), where each half ends in an
   * inked rim with a bead. The bead of the o+ half stands off the other's by the twist.
   */
  function tube(t, deco, th, beads, coarseMesh = false) {
    const P = t.path, n = P.length, rho = t.rho, GAPH = 0.085 * cuff, SECT = coarseMesh ? 16 : 28, HALF_K = coarseMesh ? 12 : 22;
    // arc length, tangents, and a frame carried along without turning
    const acc = [0];
    for (let i = 1; i < n; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
    const total = acc[n - 1], T = [], N = [];
    for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; T.push(norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]])); }
    let nn = t.a.front;
    for (let i = 0; i < n; i++) { const d = dot(nn, T[i]); nn = norm([nn[0] - T[i][0] * d, nn[1] - T[i][1] * d, nn[2] - T[i][2] * d]); N.push(nn); }
    const at = (sArc) => {
      // the point, tangent and frame at the arc length sArc
      let i = 1;
      while (i < n - 1 && acc[i] < sArc) i++;
      const u = Math.max(0, Math.min(1, (sArc - acc[i - 1]) / Math.max(1e-9, acc[i] - acc[i - 1]))), mixv = (a, b) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
      const c = mixv(P[i - 1], P[i]), tg = norm(mixv(T[i - 1], T[i]));
      let nv = mixv(N[i - 1], N[i]);
      const d = dot(nv, tg);
      nv = norm([nv[0] - tg[0] * d, nv[1] - tg[1] * d, nv[2] - tg[2] * d]);
      return { c, tg, nv, bv: cross(tg, nv) };
    };
    const half = (from, to, key, piece) => {
      // rings from the port (s = from) to the waist's rim (s = to); t = 0 at the rim, where the ink is
      const K = HALF_K, sel = deco.selected && deco.selected.has(key), col = sel ? th.hi : th.ink, line = [];
      const { cs: csTab, sn: snTab } = sectorTable(SECT);
      const c0 = col[0], c1 = col[1], c2 = col[2];
      room((K + 1) * SECT, K * SECT * 6);
      const base = pn;
      for (let k = 0; k <= K; k++) {
        const sArc = from + ((to - from) * k) / K, f = at(sArc), tt = Math.min(1, Math.abs(to - sArc) / 0.5);
        line.push(f.c);
        const cx = f.c[0], cy = f.c[1], cz = f.c[2];
        const nv0 = f.nv[0], nv1 = f.nv[1], nv2 = f.nv[2];
        const bv0 = f.bv[0], bv1 = f.bv[1], bv2 = f.bv[2];
        for (let j = 0; j < SECT; j++) {
          const cs = csTab[j], sn = snTab[j];
          const ux = nv0 * cs + bv0 * sn, uy = nv1 * cs + bv1 * sn, uz = nv2 * cs + bv2 * sn;
          putRaw(cx + ux * rho, cy + uy * rho, cz + uz * rho, ux, uy, uz, c0, c1, c2, cuff, tt, 1);
        }
      }
      const flip = to > from;
      for (let k = 0; k < K; k++) for (let j = 0; j < SECT; j++) {
        const p0 = base + k * SECT + j, p1 = base + k * SECT + ((j + 1) % SECT), q0 = p0 + SECT, q1 = p1 + SECT;
        if (flip) { pidx[pi++] = p0; pidx[pi++] = p1; pidx[pi++] = q0; pidx[pi++] = p1; pidx[pi++] = q1; pidx[pi++] = q0; }
        else { pidx[pi++] = p0; pidx[pi++] = q0; pidx[pi++] = p1; pidx[pi++] = p1; pidx[pi++] = q0; pidx[pi++] = q1; }
      }
      S.tubeLines.push({ key, line, rho, piece });
      return sel;
    };
    const mid = total / 2, selA = half(0, mid - GAPH, t.a.key, t.a.piece), selB = half(total, mid + GAPH, t.b.key, t.b.piece);
    const ra = at(mid - GAPH), rb = at(mid + GAPH), ang = -2 * Math.PI * t.tw, ca = Math.cos(ang), sa = Math.sin(ang);
    // The handle's Twist: one thin line along the tube, from end to end, that goes round the tube by the twist on its
    // way, so it lies a little aslant, as the cut does on the torus of The twist of o; straight at Twist 0. It is there
    // only while that Twist is being moved (his note from the page's board, Tue 1 Dec 2026: "the twist on the handle
    // should be a slight diagonal line, similar to how the twist of o is done ..., it should only appear when I'm
    // adjusting the twist"). Before that, since 30 Nov, each half of the tube carried a broad band in its end's
    // colour at all times.
    const pa = deco.port ? deco.port(t.a.key) : null, pb = deco.port ? deco.port(t.b.key) : null, colA = pa ? pa.color : th.ink, colB = pb ? pb.color : th.ink;
    if (deco.twisting !== undefined && deco.twisting !== null && String(deco.twisting) === String(t.c)) {
      const s0 = Math.min(0.06, mid * 0.2), s1 = total - s0, col = th.hi, M = 3, DW = 0.055, r2 = rho * 1.025;
      const run = (from, to) => {
        const K = 20;
        room((K + 1) * M, K * (M - 1) * 6);
        const base = pn;
        for (let k = 0; k <= K; k++) {
          const sAt = from + ((to - from) * k) / K, f = at(sAt), phi0 = (ang * (sAt - s0)) / (s1 - s0);
          for (let j = 0; j < M; j++) { const ph = phi0 + DW * ((2 * j) / (M - 1) - 1), cs = Math.cos(ph), sn = Math.sin(ph), u = [f.nv[0] * cs + f.bv[0] * sn, f.nv[1] * cs + f.bv[1] * sn, f.nv[2] * cs + f.bv[2] * sn]; put([f.c[0] + u[0] * r2, f.c[1] + u[1] * r2, f.c[2] + u[2] * r2], u, [col[0], col[1], col[2], 1], 1, 3); }
        }
        for (let k = 0; k < K; k++) for (let j = 0; j < M - 1; j++) { const a2 = base + k * M + j, b2 = a2 + 1, c = a2 + M, d = c + 1; pidx[pi++] = a2; pidx[pi++] = b2; pidx[pi++] = c; pidx[pi++] = b2; pidx[pi++] = d; pidx[pi++] = c; }
      };
      run(s0, mid - GAPH); run(mid + GAPH, s1);
    }
    if (cuff > 0.02) {
      beads.push({ c: [ra.c[0] + ra.nv[0] * rho, ra.c[1] + ra.nv[1] * rho, ra.c[2] + ra.nv[2] * rho], r: 0.052 * cuff, col: selA ? th.hi : colA });
      beads.push({ c: [rb.c[0] + (rb.nv[0] * ca + rb.bv[0] * sa) * rho, rb.c[1] + (rb.nv[1] * ca + rb.bv[1] * sa) * rho, rb.c[2] + (rb.nv[2] * ca + rb.bv[2] * sa) * rho], r: 0.052 * cuff, col: selB ? th.hi : colB });
    }
    t.mid = at(mid).c;
    t.nearA = at(Math.min(0.45, mid * 0.5)); t.nearB = at(total - Math.min(0.45, mid * 0.5));
  }

  /**
   * A crown: beyond the gap of its neck, a cup that widens to a rim with a point for every corner. The rim is the
   * mirror (drawn like glass); the cup turns about the neck with the twist.
   *
   * A corner AT INFINITY has no point: there the two edges of the mirror run on side by side for ever, ever nearer.
   * The cup has a TONGUE in its place, standing on the rim: a strip of the cup's own sheet that narrows as a cusp's
   * horn does (its half width falls as e^(-s) while its height rises as s^1.5, down to a twentieth of its foot's)
   * and ends open, a hair. As it rises it curls from the cup's own round into half a pipe: half of that horn, cut
   * along its length, as a corner at infinity is half of a cusp. (Left flat it was a line when seen on edge.)
   */
  function crown(p, e, deco, th, beads, sel) {
    const k = e.corners.length, K = 7, rho = e.rimR, h0 = e.rimH + 0.17, body = 0.3, amp = 0.3;
    const f0 = e.front, b0 = cross(e.dir, f0), ca = Math.cos(e.roll || 0), sa = Math.sin(e.roll || 0);
    const e1 = [f0[0] * ca + b0[0] * sa, f0[1] * ca + b0[1] * sa, f0[2] * ca + b0[2] * sa], e2 = cross(e.dir, e1);
    const TAU2 = 2 * Math.PI, far = e.corners.map((o) => o === Infinity), mid = (i) => ((i + 0.5) * TAU2) / k, rimR = 1.42 * rho;
    // (the tongue: `half` is half of its foot along the rim, as an angle: 0.16 at the rim, less where the corners stand close)
    const TG = { half: Math.min(0.16 / rimR, (0.8 * Math.PI) / k), H: 0.75, L: Math.log(20), m: 10, rows: 12 };
    const sOf = (d) => (Math.abs(d) >= TG.half ? 0 : Math.min(1, Math.log(TG.half / Math.max(1e-9, Math.abs(d))) / TG.L)), zTop = (d) => TG.H * Math.pow(sOf(d), 1.5);
    const sectorOf = (phi) => Math.min(k - 1, Math.max(0, Math.floor((phi * k) / TAU2)));
    // the rim's height over the body: a point for a corner; where a tongue stands the rim itself is level
    const tooth = (phi) => { if (far[sectorOf(phi)]) return 0; const x = ((phi * k) / TAU2) % 1; return 1 - 2 * Math.abs(x - 0.5); };
    // (how far above a point of the rim the sheet's edge is, where a tongue stands on it: the glass follows the edge up the tongue)
    const over = (phi) => { const i = sectorOf(phi); return far[i] ? zTop(phi - mid(i)) : 0; };
    const radAt = (phi) => { const cs = Math.cos(phi), sn = Math.sin(phi); return [e1[0] * cs + e2[0] * sn, e1[1] * cs + e2[1] * sn, e1[2] * cs + e2[2] * sn]; };
    const pt = (u, phi) => { const top = body + amp * tooth(phi), h = h0 + top * u, r = rho * (1 + 0.42 * Math.pow(u, 1.5)), rad = radAt(phi); return { p: [p.c[0] + e.dir[0] * h + rad[0] * r, p.c[1] + e.dir[1] * h + rad[1] * r, p.c[2] + e.dir[2] * h + rad[2] * r], n: rad, top }; };
    // the angles the cup is made at: evenly round, and finer where a tongue stands (its own columns stand on these)
    let phis = [];
    for (let j = 0, n = 2 * k * Math.max(2, Math.ceil(20 / k)); j < n; j++) phis.push((TAU2 * j) / n);
    for (let i = 0; i < k; i++) if (far[i]) { phis.push(mid(i)); for (let j = 0; j <= TG.m; j++) { const d = TG.half * Math.exp((-TG.L * j) / TG.m); phis.push(mid(i) - d, mid(i) + d); } }
    phis.sort((a, b) => a - b);
    phis = phis.filter((a, j) => j === 0 || a - phis[j - 1] > 1e-9);
    const SECT = phis.length;
    const g = th.glass || [0.8, 0.86, 0.92], ink = sel ? th.hi : th.ink;
    // two bands: the lower inked at the gap (like the far rim of any cut), the upper edged in glass
    for (const [u0, u1, col, rimAt] of [[0, 0.5, ink, 0], [0.5, 1, g, 1]]) {
      room((K + 1) * SECT, K * SECT * 6);
      const base = pn;
      for (let r = 0; r <= K; r++) for (let j = 0; j < SECT; j++) { const u = u0 + ((u1 - u0) * r) / K, q = pt(u, phis[j]); put(q.p, q.n, [col[0], col[1], col[2], 1], Math.min(1, rimAt ? ((1 - u) + over(phis[j]) / q.top) * 2.4 : u * 2.4), 1); }
      for (let r = 0; r < K; r++) for (let j = 0; j < SECT; j++) { const p0 = base + r * SECT + j, p1 = base + r * SECT + ((j + 1) % SECT), q0 = p0 + SECT, q1 = p1 + SECT; pidx[pi++] = p0; pidx[pi++] = p1; pidx[pi++] = q0; pidx[pi++] = p1; pidx[pi++] = q1; pidx[pi++] = q0; }
    }
    // the tongues: each on the cup's own points of the rim under it, column by column up to its edge
    for (let i = 0; i < k; i++) {
      if (!far[i]) continue;
      const cols = phis.filter((a) => Math.abs(a - mid(i)) <= TG.half + 1e-9), nc = cols.length, R = TG.rows;
      room(nc * (R + 1), (nc - 1) * R * 6);
      const base = pn;
      const rm = radAt(mid(i)), tm = cross(e.dir, rm), bend0 = 2 * TG.half;
      for (const a of cols) {
        const d = a - mid(i), zt = zTop(d);
        for (let r = 0; r <= R; r++) {
          // (the sheet goes on as the cup ends: outward at the cup's own slope at first, then straight up)
          const z = (zt * r) / R, h = h0 + body + z, rr = rimR + 2.1 * rho * 0.12 * (1 - Math.exp(-z / 0.12));
          // Across, at this height: an arc of a circle as long as the tongue is wide there. On the rim it is the
          // cup's own (it turns by 2 half); a third of the way up the horn's own measure it turns by pi, half a pipe.
          const sz = Math.pow(Math.min(1, z / TG.H), 2 / 3), w = TG.half * Math.exp(-TG.L * sz), q = Math.min(1, sz / 0.35), bend = bend0 + (Math.PI - bend0) * q * q * (3 - 2 * q);
          const rc = (2 * w * rr) / bend, al = (d * rr) / rc, sn = Math.sin(al), cs = Math.cos(al);
          // how far the edge is: above, or to the side
          const edge = Math.max(0, Math.min(zt - z, (w - Math.abs(d)) * rr));
          put([p.c[0] + e.dir[0] * h + rm[0] * (rr - rc * (1 - cs)) + tm[0] * rc * sn, p.c[1] + e.dir[1] * h + rm[1] * (rr - rc * (1 - cs)) + tm[1] * rc * sn, p.c[2] + e.dir[2] * h + rm[2] * (rr - rc * (1 - cs)) + tm[2] * rc * sn],
            [rm[0] * cs + tm[0] * sn, rm[1] * cs + tm[1] * sn, rm[2] * cs + tm[2] * sn], [g[0], g[1], g[2], 1], Math.min(1, (edge / body) * 2.4), 1);
        }
      }
      for (let c = 0; c + 1 < nc; c++) for (let r = 0; r < R; r++) { const p0 = base + c * (R + 1) + r, p1 = p0 + (R + 1), q0 = p0 + 1, q1 = p1 + 1; pidx[pi++] = p0; pidx[pi++] = p1; pidx[pi++] = q0; pidx[pi++] = p1; pidx[pi++] = q1; pidx[pi++] = q0; }
    }
    // the bead on the cup's side of the gap (it faces the neck's own bead when the twist is 0), and one at every point
    // (a corner at infinity has no point to put one at)
    beads.push({ c: [p.c[0] + e.dir[0] * h0 + e1[0] * rho, p.c[1] + e.dir[1] * h0 + e1[1] * rho, p.c[2] + e.dir[2] * h0 + e1[2] * rho], r: 0.036, col: ink });
    const who = deco.port ? deco.port(e.key) : null, cc = who && who.color ? who.color : th.ink;
    for (let i = 0; i < k; i++) if (!far[i]) beads.push({ c: pt(1, mid(i)).p, r: 0.05, col: cc });
    e.top = [p.c[0] + e.dir[0] * (h0 + body + amp + 0.22), p.c[1] + e.dir[1] * (h0 + body + amp + 0.22), p.c[2] + e.dir[2] * (h0 + body + amp + 0.22)];
  }

  // ---- camera, cached bounds, cached mesh, and 120 Hz wheel smoother
  let target = [0, 0, 0], radius = 2, goal = { c: [0, 0, 0], r: 2 }, dirty = true, raf = 0;
  let rectLeft = 0, rectTop = 0, rectW = 2, rectH = 2, sizeDirty = true, rectDirty = true;
  let meshDirty = true, cachedBallDraws = [], cachedBeads = [];
  // A handle's cuffs (the cut at its waist: the gap, the two inked rims, the two beads) are there only while the
  // scissors are on; without them a handle is a smooth tube. His note, Sat 5 Dec 2026, 00:02: "the handles should
  // only have cuff rotators only when cut mode is activated. When cut mode is not active, they should just be smooth
  // handles. And when I press the cut mode, they should animate ... smoothly go to what they currently are".
  // cuff: 0 the smooth tube, 1 the cuffs as they were; it goes from one to the other in CUFF_MS (S.setCuff).
  let cuff = 1, cuffFrom = 1, cuffTo = 1, cuffAt = -1;
  const IDENT3 = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const DEFAULT_CAP = new Float32Array([0, 0, 1, 0]);
  gl.useProgram(ball.p); gl.uniformMatrix3fv(ball.u.uF, false, IDENT3); gl.useProgram(null);
  const FOV = 0.5;
  const mkCamSlot = () => ({
    VP: new Float32Array(16), P: new Float32Array(16),
    eye: new Float32Array(3), r: new Float32Array(3), u: new Float32Array(3), e: new Float32Array(3), f: new Float32Array(3), tg: new Float32Array(3),
    q: null, dist: 0,
  });
  const _camCur = mkCamSlot(), _camStart = mkCamSlot(), _camMoment = mkCamSlot();
  const _scratchV = new Float32Array(16), _scratchLight = new Float32Array(3);
  const _scratchQ = [0, 0, 0, 1], _scratchTg = [0, 0, 0];
  const _lastA = { q: null, dist: 0, tg: new Float32Array(3), t: 0, shape: 0, w: 0, h: 0 };
  const _lastB = { q: null, dist: 0, tg: new Float32Array(3), t: 0, shape: 0, w: 0, h: 0 };
  const ballDrawPool = [];
  function axesInto(q, r, u, e) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const xx = x * x, yy = y * y, zz = z * z;
    const xy = x * y, xz = x * z, yz = y * z;
    const wx = w * x, wy = w * y, wz = w * z;
    r[0] = 1 - 2 * (yy + zz); r[1] = 2 * (xy - wz); r[2] = 2 * (xz + wy);
    u[0] = 2 * (xy + wz); u[1] = 1 - 2 * (xx + zz); u[2] = 2 * (yz - wx);
    e[0] = 2 * (xz - wy); e[1] = 2 * (yz + wx); e[2] = 1 - 2 * (xx + yy);
  }
  function syncRect() {
    const rect = canvas.getBoundingClientRect();
    rectLeft = rect.left; rectTop = rect.top;
    rectDirty = false;
    if (sizeDirty || Math.abs(rect.width - rectW) > 0.25 || Math.abs(rect.height - rectH) > 0.25) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(2, Math.round(rect.width * dpr)), h = Math.max(2, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      rectW = rect.width; rectH = rect.height;
      sizeDirty = false;
    }
  }
  function ensureSize() {
    if (sizeDirty || rectW <= 2 || rectH <= 2) syncRect();
  }
  function getRect() {
    if (rectDirty || sizeDirty || rectW <= 2 || rectH <= 2) syncRect();
    return { left: rectLeft, top: rectTop, width: rectW, height: rectH };
  }
  S.rect = getRect;
  /** The canvas may have moved on the page (the page says so when what stands above it changed its size): its place is read anew at its next use. */
  S.invalidateRect = () => { rectDirty = true; };
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', () => { sizeDirty = true; rectDirty = true; request(); }, { passive: true });
    window.addEventListener('scroll', () => { rectDirty = true; }, { passive: true });
  }
  /**
   * The eye's matrices. As the figure stands now: matrices(). Or for another view q from `dist` away that looks at
   * tg, through a projection P already made (the eye as it was when the shutter opened is drawn through the frame's own).
   */
  function matrices(q = turner.q, dist = 0, tg = target, P = null, slot = _camCur) {
    axesInto(q, slot.r, slot.u, slot.e);
    const r = slot.r, u = slot.u, e = slot.e;
    if (!P) {
      const w = canvas.width, h = canvas.height, aspect = w / Math.max(1, h);
      const fit = Math.max(1, 1 / Math.min(1, aspect));
      dist = ((radius * fit) / Math.sin(FOV / 2)) * 1.02 / zoom;
      const near = Math.max(0.05, dist - radius * 3), farP = dist + radius * 3, ft = 1 / Math.tan(FOV / 2);
      P = slot.P;
      P[0] = ft / aspect; P[1] = 0; P[2] = 0; P[3] = 0;
      P[4] = 0; P[5] = ft; P[6] = 0; P[7] = 0;
      P[8] = 0; P[9] = 0; P[10] = (farP + near) / (near - farP); P[11] = -1;
      P[12] = 0; P[13] = 0; P[14] = (2 * farP * near) / (near - farP); P[15] = 0;
    } else if (P !== slot.P) {
      slot.P.set(P);
      P = slot.P;
    }
    slot.tg[0] = tg[0]; slot.tg[1] = tg[1]; slot.tg[2] = tg[2];
    slot.f[0] = -e[0]; slot.f[1] = -e[1]; slot.f[2] = -e[2];
    const ex = tg[0] + e[0] * dist, ey = tg[1] + e[1] * dist, ez = tg[2] + e[2] * dist;
    slot.eye[0] = ex; slot.eye[1] = ey; slot.eye[2] = ez;
    const V = _scratchV;
    V[0] = r[0]; V[1] = u[0]; V[2] = e[0]; V[3] = 0;
    V[4] = r[1]; V[5] = u[1]; V[6] = e[1]; V[7] = 0;
    V[8] = r[2]; V[9] = u[2]; V[10] = e[2]; V[11] = 0;
    V[12] = -(r[0] * ex + r[1] * ey + r[2] * ez);
    V[13] = -(u[0] * ex + u[1] * ey + u[2] * ez);
    V[14] = -(e[0] * ex + e[1] * ey + e[2] * ez);
    V[15] = 1;
    const VP = slot.VP;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      VP[i * 4 + j] = P[j] * V[i * 4] + P[4 + j] * V[i * 4 + 1] + P[8 + j] * V[i * 4 + 2] + P[12 + j] * V[i * 4 + 3];
    }
    slot.dist = dist;
    slot.q = q;
    return slot;
  }
  let cam = null;
  /** css px of a world point, and its depth along the view; null behind the eye */
  function project(p) {
    const m = cam.VP, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    if (w <= 1e-6) return null;
    return { x: (x / w * 0.5 + 0.5) * rectW, y: (1 - (y / w * 0.5 + 0.5)) * rectH, w };
  }
  S.project = project;

  const labels = new Map();
  const wantLabels = new Set();
  const _projScratch = { x: 0, y: 0, w: 0 };
  // The marks' own shutter (his note of Sun 6 Dec 2026, 07:03: "I'm seeing ghosting for the generator symbols ...
  // It's missing motion blur"). A mark is an element of the page, set down once a frame: sharp, while the figure
  // beside it is the picture of a shutter held open, so that on a fast turn the eye saw a row of sharp copies of each
  // mark. Now, in a frame that is smeared, a mark is drawn over the way it went while the shutter was open (from
  // where the eye at the shutter's opening saw it to where the eye sees it now): stretched along that way by its
  // length, about the way's middle, and fainter by as much as it is longer, as a thing of its size smeared over that
  // way is. A way shorter than MARK_SMEAR_MIN px is not smeared. smearVP: the eye at the opening, or null.
  let smearVP = null, smearedMarks = 0, longestMark = 0;
  const _projStart = { x: 0, y: 0 };
  function projectStart(px, py, pz, out) {
    const m = smearVP;
    const x = m[0] * px + m[4] * py + m[8] * pz + m[12];
    const y = m[1] * px + m[5] * py + m[9] * pz + m[13];
    const w = m[3] * px + m[7] * py + m[11] * pz + m[15];
    if (w <= 1e-6) return null;
    out.x = (x / w * 0.5 + 0.5) * rectW;
    out.y = (1 - (y / w * 0.5 + 0.5)) * rectH;
    return out;
  }
  const LABEL_BLACK = [0, 0, 0];
  function projectInto(px, py, pz, out) {
    const m = cam.VP;
    const x = m[0] * px + m[4] * py + m[8] * pz + m[12];
    const y = m[1] * px + m[5] * py + m[9] * pz + m[13];
    const w = m[3] * px + m[7] * py + m[11] * pz + m[15];
    if (w <= 1e-6) return null;
    out.x = (x / w * 0.5 + 0.5) * rectW;
    out.y = (1 - (y / w * 0.5 + 0.5)) * rectH;
    out.w = w;
    return out;
  }
  function placeLabels(keepHidden = false) {
    if (!labelLayer || !S.pose) return;
    smearedMarks = 0; longestMark = 0;
    const fast = !!flag('gl3.fastLabels');
    wantLabels.clear();
    const deco = S.deco || {};
    const ex = cam.eye[0], ey = cam.eye[1], ez = cam.eye[2];
    const pieces = S.pose.pieces;
    // sym: the order of a cone point, whose mark stands at its tip (marks.js: a lens, a triangle, a square ...),
    // before its name when the page names it (his note, Thu 3 Dec 2026: names only while cutting, and "use
    // crystallographic symbols ... to mark the location of those features")
    const show = (key, text, px, py, pz, cls, rgb, away, sym = 0) => {
      const n = marked(sym) ? sym : 0;
      if (!text && !n) return;                                             // (the page names nothing just now)
      const q = projectInto(px, py, pz, _projScratch);
      if (!q) return;
      wantLabels.add(key);
      let el = labels.get(key);
      if (!el) {
        el = document.createElement('span');
        el.className = 'fig-label';
        el._c = { text: undefined, sym: -1, cls: 'fig-label', rgb24: -2, qx: NaN, qy: NaN, rawX: NaN, rawY: NaN, opNum: NaN, vis: true, mode: -1 };
        labelLayer.appendChild(el);
        labels.set(key, el);
      }
      const c = el._c;
      if (c.vis === false) {
        c.vis = true;
        el.style.visibility = '';
      }
      if (c.text !== text || c.sym !== n) {
        c.text = text; c.sym = n;
        el.textContent = text;
        if (n) el.insertAdjacentHTML('afterbegin', `<svg class="fig-mark" viewBox="-9 -9 18 18" width="13" height="13" aria-hidden="true" focusable="false"><path d="${markPath(n, 6)}"/></svg>`);
      }
      const fullCls = cls ? 'fig-label ' + cls : 'fig-label';
      if (c.cls !== fullCls) { c.cls = fullCls; el.className = fullCls; }
      const rgb24 = rgb ? ((Math.round(rgb[0] * 255) << 16) | (Math.round(rgb[1] * 255) << 8) | Math.round(rgb[2] * 255)) : -1;
      if (c.rgb24 !== rgb24) {
        c.rgb24 = rgb24;
        el.style.color = rgb24 < 0 ? '' : `rgb(${(rgb24 >> 16) & 255},${(rgb24 >> 8) & 255},${rgb24 & 255})`;
      }
      const qx = Math.round(q.x * 4) * 0.25, qy = Math.round(q.y * 4) * 0.25;
      const q0 = smearVP ? projectStart(px, py, pz, _projStart) : null;
      const sdx = q0 ? q.x - q0.x : 0, sdy = q0 ? q.y - q0.y : 0, way = q0 ? Math.hypot(sdx, sdy) : 0;
      if (way >= MARK_SMEAR_MIN) {
        // (as wide as the mark, and its name where it has one, is along the way: a mark alone is MARK_SIZE px)
        const size = MARK_SIZE + (text ? 8 * text.length + 3 : 0), k = 1 + way / size;
        const mx = Math.round((q.x - sdx / 2) * 4) * 0.25, my = Math.round((q.y - sdy / 2) * 4) * 0.25, ang = Math.atan2(sdy, sdx);
        if (c.mode !== 2) el.style.transition = 'none';                    // (a smear's faintness is this frame's, not eased into)
        c.mode = 2; c.qx = NaN; c.qy = NaN; c.rawX = qx; c.rawY = qy; c.way = way;
        el.style.transform = `translate(${mx}px, ${my}px) translate(-50%, -50%) rotate(${ang.toFixed(4)}rad) scaleX(${k.toFixed(3)}) rotate(${(-ang).toFixed(4)}rad)`;
        const op = (away ? 0.28 : 1) * Math.max(MARK_FAINTEST, 1 / k);
        c.opNum = op; el.style.opacity = op.toFixed(3);
        smearedMarks++; if (way > longestMark) longestMark = way;
        return;
      }
      if (c.mode === 2) { el.style.transition = ''; c.way = 0; c.opNum = NaN; }
      if (fast) {
        if (c.mode !== 1 || c.qx !== qx || c.qy !== qy) {
          c.qx = qx; c.qy = qy; c.rawX = qx; c.rawY = qy; c.mode = 1;
          el.style.transform = `translate3d(${qx}px, ${qy}px, 0) translate(-50%, -50%)`;
        }
      } else if (c.mode !== 0 || c.qx !== qx || c.qy !== qy) {
        c.qx = qx; c.qy = qy; c.rawX = qx; c.rawY = qy; c.mode = 0;
        el.style.transform = `translate(${qx}px, ${qy}px) translate(-50%, -50%)`;
      }
      const opNum = away ? 0.28 : 1;
      if (Number.isNaN(c.opNum) || Math.abs(c.opNum - opNum) >= 0.02) { c.opNum = opNum; el.style.opacity = opNum === 1 ? '1' : String(opNum); }
    };
    // (what stands behind another piece's ball has no label: it would sit on that ball)
    const covered = (px, py, pz, self) => {
      const vx = px - ex, vy = py - ey, vz = pz - ez;
      const far = Math.hypot(vx, vy, vz);
      if (!(far > 1e-9)) return false;
      const dx = vx / far, dy = vy / far, dz = vz / far;
      for (let i = 0; i < pieces.length; i++) {
        const q = pieces[i];
        if (q.id === self || (q.shape && q.shape !== 'ball')) continue;
        const ocx = ex - q.c[0], ocy = ey - q.c[1], ocz = ez - q.c[2];
        const b = ocx * dx + ocy * dy + ocz * dz;
        const disc = b * b - (ocx * ocx + ocy * ocy + ocz * ocz - q.R * q.R);
        if (disc > 0) {
          const hit = -b - Math.sqrt(disc);
          if (hit > 0 && hit < far - 0.05) return true;
        }
      }
      return false;
    };
    for (let pi0 = 0; pi0 < pieces.length; pi0++) {
      const p = pieces[pi0];
      if (p.shape === 'plate' && p.plate) {
        const cones = p.plate.interiorCones || [];
        for (let ci = 0; ci < cones.length; ci++) {
          const ic = cones[ci];
          const c = ic.f !== undefined && deco.color ? deco.color(ic.f) : LABEL_BLACK;
          const txt = ic.f !== undefined && deco.name ? deco.name(ic.f) : '';
          show(ic.key, txt, p.c[0] + ic.tip[0] + ic.dir[0] * 0.16, p.c[1] + ic.tip[1] + ic.dir[1] * 0.16, p.c[2] + ic.tip[2] + ic.dir[2] * 0.16, deco.selected && deco.selected.has(ic.key) ? 'is-on' : '', c, false, ic.order || (ic.f !== undefined && deco.order ? deco.order(ic.f) : 0));
        }
        continue;
      }
      if (p.shape === 'tube' && p.tube) {
        const cones = p.tube.cones || [];
        for (let ci = 0; ci < cones.length; ci++) {
          const ic = cones[ci];
          const c = ic.f !== undefined && deco.color ? deco.color(ic.f) : LABEL_BLACK;
          const txt = ic.f !== undefined && deco.name ? deco.name(ic.f) : '';
          show(ic.key, txt, p.c[0] + ic.tip[0] + ic.dir[0] * 0.16, p.c[1] + ic.tip[1] + ic.dir[1] * 0.16, p.c[2] + ic.tip[2] + ic.dir[2] * 0.16, deco.selected && deco.selected.has(ic.key) ? 'is-on' : '', c, false, ic.order || (ic.f !== undefined && deco.order ? deco.order(ic.f) : 0));
        }
        continue;
      }
      const pex = ex - p.c[0], pey = ey - p.c[1], pez = ez - p.c[2];
      const pel = Math.hypot(pex, pey, pez) || 1;
      const fnx = pex / pel, fny = pey / pel, fnz = pez / pel;
      const ends = p.ends;
      for (let ei = 0; ei < ends.length; ei++) {
        const e = ends[ei];
        const facing = e.dir[0] * fnx + e.dir[1] * fny + e.dir[2] * fnz;
        if (e.kind === 'spike') {
          if (covered(e.tip[0], e.tip[1], e.tip[2], p.id)) continue;
          const c = deco.color ? deco.color(e.f) : LABEL_BLACK;
          const off = 0.2 * radius * 0.16 + 0.13;
          show(e.key, deco.name ? deco.name(e.f) : '', e.tip[0] + e.dir[0] * off, e.tip[1] + e.dir[1] * off, e.tip[2] + e.dir[2] * off, deco.selected && deco.selected.has(e.key) ? 'is-on' : '', c, facing < -0.25, deco.order ? deco.order(e.f) : 0);
        } else if (e.kind === 'cross') {
          const who = deco.port ? deco.port(e.key) : null;
          if (!who) continue;
          const src = e.top || e.rimC;
          const ax = src[0] + e.dir[0] * 0.16, ay = src[1] + e.dir[1] * 0.16, az = src[2] + e.dir[2] * 0.16;
          if (!covered(ax, ay, az, p.id)) show(e.key, who.name, ax, ay, az, deco.selected && deco.selected.has(e.key) ? 'is-on' : '', who.color || LABEL_BLACK, facing < -0.25);
        } else if (e.kind === 'mirror' || e.kind === 'crown') {
          // (an open funnel's name stands clear of its bell)
          const who = deco.port ? deco.port(e.key) : null;
          if (!who) continue;
          let ax, ay, az;
          if (e.kind === 'crown' && e.top) { ax = e.top[0]; ay = e.top[1]; az = e.top[2]; }
          else { const d0 = e.flare && e.bell ? e.bell.len * e.rimR + 0.2 : 0.2; ax = e.rimC[0] + e.dir[0] * d0; ay = e.rimC[1] + e.dir[1] * d0; az = e.rimC[2] + e.dir[2] * d0; }
          if (!covered(ax, ay, az, p.id)) show(e.key, who.name, ax, ay, az, deco.selected && deco.selected.has(e.key) ? 'is-on' : '', who.color || LABEL_BLACK, facing < -0.25);
        } else if (e.kind !== 'port' && deco.cutNo && e.open > 0.6 && S.pose.byId && p.id === (deco.cutSide ? deco.cutSide(e.c) : p.id)) {
          // on the side of the rim that faces the eye (seen from the side, that is the middle of the gap)
          const rx = ex - e.rimC[0], ry = ey - e.rimC[1], rz = ez - e.rimC[2];
          const rl = Math.hypot(rx, ry, rz) || 1;
          const tx = rx / rl, ty = ry / rl, tz = rz / rl;
          const al = tx * e.dir[0] + ty * e.dir[1] + tz * e.dir[2];
          const ox = tx - e.dir[0] * al, oy = ty - e.dir[1] * al, oz = tz - e.dir[2] * al;
          const ol = Math.hypot(ox, oy, oz);
          const sc = ol > 1e-6 ? (0.85 * e.rimR) / ol : 0;
          const ax = e.rimC[0] + e.dir[0] * 0.085 + ox * sc;
          const ay = e.rimC[1] + e.dir[1] * 0.085 + oy * sc;
          const az = e.rimC[2] + e.dir[2] * 0.085 + oz * sc;
          if (covered(ax, ay, az, p.id)) continue;
          show(e.key, deco.cutNo(e.c), ax, ay, az, 'is-cut' + (deco.selected && deco.selected.has(e.key) ? ' is-on' : ''), null, false);
        }
      }
    }
    const tubes = S.pose.tubes || [];
    for (let ti = 0; ti < tubes.length; ti++) {
      const t = tubes[ti];
      if (!t.mid) continue;
      for (let side = 0; side < 2; side++) {
        const e = side === 0 ? t.a : t.b, f = side === 0 ? t.nearA : t.nearB;
        const who = deco.port ? deco.port(e.key) : null;
        if (!who || !f) continue;
        const off = t.rho + 0.17;
        show(e.key, who.name, f.c[0] + f.nv[0] * off, f.c[1] + f.nv[1] * off, f.c[2] + f.nv[2] * off, deco.selected && deco.selected.has(e.key) ? 'is-on' : '', who.color || LABEL_BLACK, false);
      }
      if (deco.cutNo) show('w' + t.c, deco.cutNo(t.c), t.mid[0], t.mid[1], t.mid[2], 'is-cut', null, false);
    }
    for (const [k, el] of labels) {
      if (!wantLabels.has(k)) {
        if (fast && keepHidden) {
          if (el._c.vis !== false) { el._c.vis = false; el.style.visibility = 'hidden'; }
        } else {
          el.remove();
          labels.delete(k);
        }
      }
    }
  }

  const WHEEL_TAU = 26, WHEEL_EPS = 1e-4;
  // (what is still to be played out: H, the front of the figure to the right; V, down; Ro, the picture turned
  // counter-clockwise; Zm, nearer. All in radians but Zm, which is a logarithm.)
  let wRemH = 0, wRemV = 0, wRemRo = 0, wRemZm = 0, wLeadH = 0, wLeadV = 0, wLeadRo = 0, wLeadZm = 0;
  const wStop = () => { wRemH = wRemV = wRemRo = wRemZm = wLeadH = wLeadV = wLeadRo = wLeadZm = 0; wheeling = false; wPrev = 0; };
  let wPrev = 0, wFrameMs = 16.6667, wFrameN = 0, wheeling = false;
  const pacer = extPacer || attachFastStepUpPacer(createMotionPacer(parseMotionConfig(
    typeof location !== 'undefined' ? location.search : '',
    typeof location !== 'undefined' ? location.hash : '',
  )));
  if (!extPacer) {
    pacer.probeDisplayHz(14);
    onPacerReset(({ probe = 14 } = {}) => {
      pacer.resetDisplayRate();
      if (probe > 0) pacer.probeDisplayHz(probe);
    });
  }
  function stepWheel(now, dtOverrideMs = NaN) {
    if (!wheeling) return false;
    let dt = wFrameMs;
    if (Number.isFinite(dtOverrideMs) && dtOverrideMs > 0) {
      dt = Math.min(50, Math.max(2, dtOverrideMs));
    } else if (wPrev && Number.isFinite(now)) {
      const raw = now - wPrev;
      if (raw >= 3 && raw <= 35) {
        const k = wFrameN < 6 ? 0.5 : 0.15;
        wFrameMs = wFrameN === 0 ? raw : wFrameMs * (1 - k) + raw * k;
        wFrameN++;
      }
      dt = raw > 0 ? Math.min(40, Math.max(2, raw)) : wFrameMs;
    }
    const at = Number.isFinite(now) ? now : performance.now();
    wPrev = at;
    const a = 1 - Math.exp(-dt / WHEEL_TAU);
    const mH = wRemH * a, mV = wRemV * a, mRo = wRemRo * a, mZm = wRemZm * a;
    wRemH -= mH; wRemV -= mV; wRemRo -= mRo; wRemZm -= mZm;
    wLeadH += mH; wLeadV += mV; wLeadRo += mRo; wLeadZm += mZm;
    let sH = wLeadH * a, sV = wLeadV * a, sRo = wLeadRo * a, sZm = wLeadZm * a;
    wLeadH -= sH; wLeadV -= sV; wLeadRo -= sRo; wLeadZm -= sZm;
    const more = Math.abs(wRemH) + Math.abs(wRemV) + Math.abs(wRemRo) + Math.abs(wRemZm) + Math.abs(wLeadH) + Math.abs(wLeadV) + Math.abs(wLeadRo) + Math.abs(wLeadZm) >= WHEEL_EPS;
    if (!more) {
      sH += wRemH + wLeadH; sV += wRemV + wLeadV; sRo += wRemRo + wLeadRo; sZm += wRemZm + wLeadZm;
      wStop();
    }
    if (sH || sV) turner.turn(sH, sV, at);
    if (sRo) turner.roll(sRo);
    if (sZm) zoom = clampZoom(zoom * Math.exp(sZm));
    return more;
  }

  let meshBuiltCoarse = false, meshSnapTimer = 0, lastPoseChangeAt = 0;
  onKnobsChange((changed) => {
    if ('gl3.meshLod' in changed) { meshDirty = true; request(); }
  });
  onFlagsChange((changed) => {
    if ('gl3.fastSliderMesh' in changed) { meshDirty = true; request(); }
    if ('gl3.fastLabels' in changed) request();
  });

  function rebuildMesh(coarseMesh = false) {
    meshDirty = false;
    meshBuiltCoarse = !!coarseMesh;
    pn = 0; pi = 0;
    cachedBallDraws.length = 0;
    cachedBeads.length = 0;
    if (S.tubeLines) S.tubeLines.length = 0; else S.tubeLines = [];
    shape = 0;
    if (!S.pose) return;
    const deco = S.deco || {}, th = S.theme;
    const spikeSect = coarseMesh ? 24 : 40;
    const neckSect = coarseMesh ? 24 : 48;
    const glassSect = coarseMesh ? 20 : 40;
    const G = { room, pn: () => pn, put, tri(a, b, c) { pidx[pi++] = a; pidx[pi++] = b; pidx[pi++] = c; } };
    let bdIdx = 0;
    for (const p of S.pose.pieces) {
      if (p.shape === 'plate') { emitPlate(G, p, deco, th, cachedBeads); continue; }
      if (p.shape === 'tube') { emitTube(G, p, deco, th, cachedBeads); continue; }
      let bd = ballDrawPool[bdIdx];
      if (!bd) {
        bd = { c: null, R: 0, n: 0, dirs: new Float32Array(3 * MAXE), coss: new Float32Array(MAXE), rings: new Float32Array(4 * MAXE), bands: new Float32Array(MAXE), lp: null };
        ballDrawPool[bdIdx] = bd;
      }
      bdIdx++;
      const n = Math.min(MAXE, p.ends.length), dirs = bd.dirs, coss = bd.coss, rings = bd.rings, bands = bd.bands;
      for (let i = 0; i < n; i++) {
        const e = p.ends[i];
        dirs[3 * i] = e.dir[0]; dirs[3 * i + 1] = e.dir[1]; dirs[3 * i + 2] = e.dir[2];
        const sel = deco.selected && deco.selected.has(e.key);
        if (e.kind === 'spike') {
          coss[i] = Math.cos(e.th0);
          const c = deco.color ? deco.color(e.f) : th.ink;
          rings[4 * i] = th.hi[0]; rings[4 * i + 1] = th.hi[1]; rings[4 * i + 2] = th.hi[2]; rings[4 * i + 3] = 1;
          bands[i] = sel ? 0.1 : 0;
          _col4[0] = c[0]; _col4[1] = c[1]; _col4[2] = c[2]; _col4[3] = 1;
          revolve(p.c, e.dir, spikeRings(p.R, e.th0, e.h, e.cusp, coarseMesh), _col4, 0, spikeSect);
        } else if (e.kind === 'cross') {
          coss[i] = Math.cos(e.thB);
          const c = sel ? th.hi : mirrorCol(th);
          rings[4 * i] = c[0]; rings[4 * i + 1] = c[1]; rings[4 * i + 2] = c[2]; rings[4 * i + 3] = sel ? 1 : 0;
          bands[i] = sel ? 0.07 : 0;
          emitCrosscap(G, p, e, deco, th, cachedBeads, sel, coarseMesh);
        } else {
          coss[i] = Math.cos(e.thB);
          const c = sel ? th.hi : th.ink;
          rings[4 * i] = c[0]; rings[4 * i + 1] = c[1]; rings[4 * i + 2] = c[2]; rings[4 * i + 3] = sel ? 1 : 0;
          bands[i] = sel ? 0.06 : 0;
          const port = e.kind === 'port', mirror = e.kind === 'mirror';
          _col4[0] = c[0]; _col4[1] = c[1]; _col4[2] = c[2]; _col4[3] = port ? 0 : Math.min(1, e.blend * 1.4);
          revolve(p.c, e.dir, neckRings(p.R, e, coarseMesh), _col4, 1, neckSect, true);
          if (mirror && e.flare && e.bell) {
            // an open funnel: no pane of glass. Beyond the rim the surface flares into a bell (figure.js, BELL), in the
            // funnel's own colour, and is left open
            const who = deco.port ? deco.port(e.key) : null, fc = (who && who.color) || th.ink;
            _col4[0] = fc[0]; _col4[1] = fc[1]; _col4[2] = fc[2]; _col4[3] = 1;
            revolve(p.c, e.dir, e.bell.rings, _col4, 1, neckSect, true, e.rimH, e.rimR, 0);
          } else if (mirror) {
            const g = th.glass || [0.8, 0.86, 0.92];
            _glassBuf[0].A = e.rimH - 0.012; _glassBuf[0].B = e.rimR;
            _glassBuf[1].A = e.rimH - 0.012;
            _col4[0] = g[0]; _col4[1] = g[1]; _col4[2] = g[2]; _col4[3] = 1;
            revolve(p.c, e.dir, _glassBuf, _col4, 3, glassSect);
          }
          if (!port && !mirror && e.open > 0.05) cachedBeads.push({ c: e.mark, r: 0.036 * e.open, col: sel ? th.hi : th.ink });
          if (e.kind === 'crown') crown(p, e, deco, th, cachedBeads, sel);
        }
      }
      bd.c = p.c; bd.R = p.R; bd.n = n;
      bd.lp = deco.loop && deco.loop.piece === p.id ? deco.loop : null;
      cachedBallDraws.push(bd);
    }
    for (const t of S.pose.tubes || []) tube(t, deco, th, cachedBeads, coarseMesh);
    // (a number for the figure's own shape, whatever its colours: for as long as it stays, only the eye has moved)
    let sig = pn * 31 + pi + 7 * cachedBeads.length;
    for (const bd of cachedBallDraws) sig = sig * 1.37 + bd.c[0] + 2 * bd.c[1] + 3 * bd.c[2] + 5 * bd.R;
    for (let o = 0, m = pn * 12; o < m; o += 12) sig += pverts[o] * 1.1 + pverts[o + 1] * 1.3 + pverts[o + 2] * 1.7;
    shape = sig;
    const vn = pn * 12;
    gl.bindVertexArray(pvao);
    gl.bindBuffer(gl.ARRAY_BUFFER, pvb);
    if (vn > pvbCap) { pvbCap = pverts.length; gl.bufferData(gl.ARRAY_BUFFER, pverts, gl.DYNAMIC_DRAW); }
    else if (vn > 0) gl.bufferSubData(gl.ARRAY_BUFFER, 0, pverts, 0, vn);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pib);
    if (pi > pibCap) { pibCap = pidx.length; gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, pidx, gl.DYNAMIC_DRAW); }
    else if (pi > 0) gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, pidx, 0, pi);
    gl.bindVertexArray(null);
  }

  // ---- the shutter (blur3.js)
  // A frame in which only the eye has moved is the picture of a shutter held open for two frames: the figure as it
  // was at several moments of that time, added up, and those copies joined into a smear along the way each point
  // went. His note, Thu 3 Dec 2026: "the blurring lessons from the poincare disk animations should be applied to
  // surface visualizer as well". The frames were on the 60 Hz grid already (the pacer, below); a drag with a mouse
  // is kept on it too now, for as long as the hand is down (it used to draw at whatever refresh a move came on).
  // What is not smeared: a frame in which the figure's own shape changes (a slider, Cut, Join: drawn sharp, as
  // before), a view that is set and not turned (an address, Reset view, a key), and anything that goes less than
  // SMEAR_MIN px. The names are not drawn here and stay sharp, as in the pattern.
  // A slow turn (less than STEP css px in one exposure) is one moment, as fine as the canvas; a faster one is several,
  // drawn small (blur3.js says why), and stays small until it has slowed to 0.6 of that, so that a turn at about
  // that speed does not go from the one to the other and back.
  // Frames first: when the frames that follow smeared ones come late too often (five of sixty), less is drawn from
  // then on, and more is tried again a step at a time after a calm while (the guard, blur3.js). All of it comes back
  // at once when the canvas changes its size or the page sets the shutter anew.
  const blur = createBlur3(gl, compile, { perf: perfHooks }), guard = createGuard();
  const SMEAR_MIN = 0.35, STEP = 4;   // px: the least way that is smeared; and (css px) the way to each further moment drawn
  let shape = 0;                // a number that changes when the figure's own shape does (rebuildMesh)
  let last = null, ref = null;  // the eye at the latest frame drawn, and at the latest frame drawn before this one's time
  let smeared = false, warm = true, probe = null, draws = 0, smears = 0, lastFar = 0, lastTaps = 0, lastK = 0, lastSmall = false;
  let coarse = false, before = null;   // (coarse: is the turn drawn small now; before: how the frame before this one was smeared, if it was, and came by the clock)
  /** The furthest that anything on the sphere the figure is framed by goes on the screen between two eyes (canvas px). */
  function travel(a, b) {
    const hw = canvas.width / 2, hh = canvas.height / 2;
    const aVP = a.VP, bVP = b.VP, tx = a.tg[0], ty = a.tg[1], tz = a.tg[2];
    let far = 0;
    for (let k = 0; k < 3; k++) {
      const ax = k === 0 ? a.r : k === 1 ? a.u : a.f;
      for (let sg = -1; sg <= 1; sg += 2) {
        const px = tx + ax[0] * sg * radius, py = ty + ax[1] * sg * radius, pz = tz + ax[2] * sg * radius;
        const aw = aVP[3] * px + aVP[7] * py + aVP[11] * pz + aVP[15];
        const bw = bVP[3] * px + bVP[7] * py + bVP[11] * pz + bVP[15];
        const axc = (aVP[0] * px + aVP[4] * py + aVP[8] * pz + aVP[12]) / aw;
        const ayc = (aVP[1] * px + aVP[5] * py + aVP[9] * pz + aVP[13]) / aw;
        const bxc = (bVP[0] * px + bVP[4] * py + bVP[8] * pz + bVP[12]) / bw;
        const byc = (bVP[1] * px + bVP[5] * py + bVP[9] * pz + bVP[13]) / bw;
        const d = Math.hypot((axc - bxc) * hw, (ayc - byc) * hh);
        if (d > far) far = d;
      }
    }
    return far;
  }
  /** The eye a part t of the way from the eye a to the eye b (t beyond 1: further on, the same way), seen through the projection P. */
  function eyeBetween(a, b, t, P, slot = _camMoment) {
    const near = Math.max(0.5, Math.min(2, Math.pow(b.dist / a.dist, t)));
    const aq = a.q, bq = b.q;
    const dx = -bq[3] * aq[0] + bq[0] * aq[3] - bq[1] * aq[2] + bq[2] * aq[1];
    const dy = -bq[3] * aq[1] + bq[0] * aq[2] + bq[1] * aq[3] - bq[2] * aq[0];
    const dz = -bq[3] * aq[2] - bq[0] * aq[1] + bq[1] * aq[0] + bq[2] * aq[3];
    const dw = bq[3] * aq[3] + bq[0] * aq[0] + bq[1] * aq[1] + bq[2] * aq[2];
    const s = dw < 0 ? -1 : 1, w = Math.min(1, s * dw), l = Math.hypot(dx, dy, dz);
    let px = 0, py = 0, pz = 0, pw = 1;
    if (l >= 1e-12) {
      const ang = Math.atan2(l, w) * t, k = (s * Math.sin(ang)) / l;
      px = dx * k; py = dy * k; pz = dz * k; pw = Math.cos(ang);
    }
    let rx = pw * aq[0] + px * aq[3] + py * aq[2] - pz * aq[1];
    let ry = pw * aq[1] - px * aq[2] + py * aq[3] + pz * aq[0];
    let rz = pw * aq[2] + px * aq[1] - py * aq[0] + pz * aq[3];
    let rw = pw * aq[3] - px * aq[0] - py * aq[1] - pz * aq[2];
    const rl = Math.hypot(rx, ry, rz, rw);
    if (rl > 1e-300) { rx /= rl; ry /= rl; rz /= rl; rw /= rl; } else { rx = 0; ry = 0; rz = 0; rw = 1; }
    _scratchQ[0] = rx; _scratchQ[1] = ry; _scratchQ[2] = rz; _scratchQ[3] = rw;
    _scratchTg[0] = a.tg[0] + t * (b.tg[0] - a.tg[0]);
    _scratchTg[1] = a.tg[1] + t * (b.tg[1] - a.tg[1]);
    _scratchTg[2] = a.tg[2] + t * (b.tg[2] - a.tg[2]);
    return matrices(_scratchQ, a.dist * near, _scratchTg, P, slot);
  }
  /** The eye when the shutter opened: as far before `now` as `was` is, `rho` times over (a radian at the most in one exposure). */
  function eyeBefore(now, was, rho) {
    const aq = now.q, bq = was.q;
    const dx = -aq[3] * bq[0] + aq[0] * bq[3] - aq[1] * bq[2] + aq[2] * bq[1];
    const dy = -aq[3] * bq[1] + aq[0] * bq[2] + aq[1] * bq[3] - aq[2] * bq[0];
    const dz = -aq[3] * bq[2] - aq[0] * bq[1] + aq[1] * bq[0] + aq[2] * bq[3];
    const dw = aq[3] * bq[3] + aq[0] * bq[0] + aq[1] * bq[1] + aq[2] * bq[2];
    const ang = 2 * Math.atan2(Math.hypot(dx, dy, dz), Math.abs(dw)) * rho;
    return eyeBetween(now, was, ang > 1 ? rho / ang : rho, now.P, _camStart);
  }
  /** The figure as the eye c sees it, sharp: onto the canvas, or (small) into the shutter's small drawing. */
  function paint(c, small = false) {
    if (small) blur.begin(); else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    if (!S.pose) return;
    const th = S.theme;
    const lx = -c.f[0] + c.u[0] * 0.75 - c.r[0] * 0.5;
    const ly = -c.f[1] + c.u[1] * 0.75 - c.r[1] * 0.5;
    const lz = -c.f[2] + c.u[2] * 0.75 - c.r[2] * 0.5;
    const ll = Math.hypot(lx, ly, lz) || 1;
    _scratchLight[0] = lx / ll; _scratchLight[1] = ly / ll; _scratchLight[2] = lz / ll;
    const common = (pr) => { gl.uniformMatrix4fv(pr.u.uVP, false, c.VP); gl.uniform3fv(pr.u.uEye, c.eye); gl.uniform3fv(pr.u.uFront, th.front); gl.uniform3fv(pr.u.uBack, th.back); gl.uniform3fv(pr.u.uLight, _scratchLight); };
    // the balls
    const bMesh = meshBuiltCoarse ? hullMesh : ballMesh;
    gl.useProgram(ball.p); common(ball); gl.uniform3fv(ball.u.uInk, th.ink); gl.uniform3fv(ball.u.uCut, th.cut || th.ink);
    gl.bindVertexArray(bMesh.vao);
    for (const bd of cachedBallDraws) {
      gl.uniform3fv(ball.u.uC, bd.c); gl.uniform1f(ball.u.uR, bd.R);
      gl.uniform1i(ball.u.uN, bd.n); gl.uniform3fv(ball.u.uDir, bd.dirs); gl.uniform1fv(ball.u.uCos, bd.coss); gl.uniform4fv(ball.u.uRing, bd.rings); gl.uniform1fv(ball.u.uBand, bd.bands);
      const lp = bd.lp;
      gl.uniform2f(ball.u.uLoop, lp ? 1 : 0, lp ? lp.total : 0);
      if (lp) { gl.uniform3fv(ball.u.uLoopA, lp.a); gl.uniform3fv(ball.u.uLoopN, lp.n); gl.uniform4fv(ball.u.uCap, lp.cap || DEFAULT_CAP); }
      gl.drawElements(gl.TRIANGLES, bMesh.n, gl.UNSIGNED_INT, 0);
    }
    // the ends (cached VBO)
    if (pi > 0) {
      gl.useProgram(patch.p); common(patch);
      gl.bindVertexArray(pvao);
      gl.drawElements(gl.TRIANGLES, pi, gl.UNSIGNED_INT, 0);
    }
    // a bead on each rim
    gl.useProgram(bead.p); common(bead); gl.bindVertexArray(beadMesh.vao);
    for (const b of cachedBeads) { gl.uniform3fv(bead.u.uC, b.c); gl.uniform1f(bead.u.uR, b.r); gl.uniform3fv(bead.u.uCol, b.col); gl.drawElements(gl.TRIANGLES, beadMesh.n, gl.UNSIGNED_INT, 0); }
    gl.bindVertexArray(null);
  }
  /** One exposure, from the eye `start` to the eye `cam`: K moments of it drawn (small, or the one as fine as the canvas) and added up, and joined along each point's way. */
  function expose(start, K, taps, small) {
    if (perfHooks) perfHooks.startSpan(spanDraw);
    try {
      for (let k = 0; k < K; k++) { paint(eyeBetween(start, cam, (k + 0.5) / K, cam.P, _camMoment), small); if (small) blur.end(k, K); else blur.take(); }
    } finally {
      if (perfHooks) perfHooks.endSpan(spanDraw, gl3Finish);
    }
    if (perfHooks) perfHooks.startSpan(spanBlur);
    try {
      blur.hull(cam, start.VP);
      const u = blur.prog.u;
      gl.bindVertexArray(hullMesh.vao);
      for (const bd of cachedBallDraws) { gl.uniform4f(u.uBall, bd.c[0], bd.c[1], bd.c[2], bd.R); gl.drawElements(gl.TRIANGLES, hullMesh.n, gl.UNSIGNED_INT, 0); }
      if (pi > 0) { gl.uniform4f(u.uBall, 0, 0, 0, 0); gl.bindVertexArray(pvao); gl.drawElements(gl.TRIANGLES, pi, gl.UNSIGNED_INT, 0); }
      gl.bindVertexArray(beadMesh.vao);
      for (const b of cachedBeads) { gl.uniform4f(u.uBall, b.c[0], b.c[1], b.c[2], b.r); gl.drawElements(gl.TRIANGLES, beadMesh.n, gl.UNSIGNED_INT, 0); }
      gl.bindVertexArray(null);
      blur.gather(taps, K, small);
    } finally {
      if (perfHooks) perfHooks.endSpan(spanBlur, gl3Finish);
    }
  }
  /**
   * What the shutter did at the latest frame: was it smeared (blurActive), how far anything went (travel, canvas px),
   * in how many moments and taps, and were the moments drawn small (small; size: how small). most, fine: what the
   * guard on late frames allows now (the most moments; is a slow turn drawn as fine as the canvas).
   */
  S.blurInfo = () => ({ ok: blur.ok, many: blur.many, blurActive: smeared, travel: lastFar, moments: lastK, taps: lastTaps, small: lastSmall, size: [blur.mw, blur.mh], most: guard.most, fine: guard.fine, away: guard.away, shutter: pacer.getConfig().shutter, draws, smears });
  /** The pace and the shutter, as the page sets them for the pattern: { rate: '60hz' | 'native', shutter: 0 to 2 (frames) }; and `moments`, the most drawn for one exposure (1 to MOST). Whatever the guard on late frames had taken away is given back. */
  S.setMotion = (cfg) => { pacer.setConfig(cfg); guard.reset(cfg && Number.isFinite(cfg.moments) ? cfg.moments : undefined); request(); return pacer.snapshot(); };
  // For the checks. S.expose(to) draws the view `to` sharp, now; S.expose(to, from) draws it as the shutter shows
  // it when the eye was at `from` as it opened. S.viewBetween(a, b, s): the view a part s of the way from a to b.
  /** The marks at the latest frame (for the checks): how many were drawn as a smear, and the longest way, css px. */
  S.markInfo = () => ({ smeared: smearedMarks, longest: longestMark, min: MARK_SMEAR_MIN, size: MARK_SIZE, faintest: MARK_FAINTEST });
  S.expose = (to, from = null) => { S.view = to; probe = from; S.render(performance.now()); };
  S.viewBetween = (a, b, s) => {
    const qa = viewOf(a.az, a.el, a.roll || 0), qb = viewOf(b.az, b.el, b.roll || 0);
    return { ...azElRollOf(qunit(qmul(qpow(qmul(qb, qconj(qa)), s), qa))), zoom: a.zoom * Math.pow(b.zoom / a.zoom, s) };
  };

  let lastPoseAt = 0, poseIdleTicks = 0;
  let wantTick = false, lastRenderedAt = -1;
  const POSE_GRACE_MS = 45;
  const poseGraceActive = (at) => lastPoseAt > 0 && at >= lastPoseAt && (at - lastPoseAt) < POSE_GRACE_MS && poseIdleTicks < 8;
  const isEasing = () => Math.abs(goal.r - radius) > 1e-4 || Math.abs(goal.c[0] - target[0]) > 1e-4 || Math.abs(goal.c[1] - target[1]) > 1e-4 || Math.abs(goal.c[2] - target[2]) > 1e-4;
  const isHeld = () => pts.size > 0 && moved > 5;
  const isAnim = () => wheeling || !!run || isEasing() || isHeld();

  function draw(now, fromRaf = false, extPace = null) {
    raf = 0;
    wantTick = false;
    const at = Number.isFinite(now) ? now : performance.now();
    let dtOverrideMs = NaN, pace = extPace;
    if (fromRaf) {
      const easing = isEasing();
      // (a hand that is down and has begun to drag: the frames keep to their grid for as long as it is down)
      const held = isHeld();
      const anim = wheeling || !!run || easing || held;
      const isAutonomous = !!run && pts.size === 0;
      const poseGrace = poseGraceActive(at);
      // (the sharp frame that follows a smeared one waits for its turn on the grid, as the frames before it did)
      const p = extPace || pacer.step(now, { force: !anim && dirty && !smeared, policy: isAutonomous ? 'step' : 'catch' });
      if (!p.draw) {
        if (anim || dirty || smeared || poseGrace) alive();
        else { lastPoseAt = 0; poseIdleTicks = 0; if (!extLoop) pacer.resetCadence(); if (onIdle) onIdle(); }
        return;
      }
      if (!dirty && !wheeling && !run && !easing && !smeared) {              // (a hand that holds still: its turn passes, and nothing is drawn)
        if (held) {
          if (onIdle) onIdle();
          alive();
        } else if (poseGrace) {
          poseIdleTicks++;
          if (onStill) onStill(at);                                       // (the frame clock came, and nothing was drawn: the frame after it is not late for that)
          alive();
        } else {
          lastPoseAt = 0; poseIdleTicks = 0;
          if (onIdle) onIdle();
          if (!extLoop) pacer.resetCadence();
        }
        return;
      }
      dtOverrideMs = p.stepSec * 1000; pace = p;
      // (did this frame come on time after a smeared one?)
      // (and how many frames of the grid after it: the guard tells a slow card from frames late whatever is drawn)
      if (before && !p.fresh) guard.heed(before, p.gap > p.div, p.gap / p.div);
    }
    before = null;
    dirty = false;
    lastRenderedAt = at;
    ensureSize();
    const wasMoving = isAnim();
    stepRun(now, dtOverrideMs);
    const stillWheeling = stepWheel(now, dtOverrideMs);
    // ease the frame
    const k = 0.18;
    let moving = stillWheeling || !!run;
    for (let i = 0; i < 3; i++) { const d = goal.c[i] - target[i]; if (Math.abs(d) > 1e-4) { target[i] += d * k; moving = true; } else target[i] = goal.c[i]; }
    { const d = goal.r - radius; if (Math.abs(d) > 1e-4) { radius += d * k; moving = true; } else radius = goal.r; }
    cam = matrices();
    if (!S.pose) {
      if (perfHooks) perfHooks.startSpan(spanDraw);
      try { paint(cam); } finally { if (perfHooks) perfHooks.endSpan(spanDraw, gl3Finish); }
      last = ref = null; smeared = coarse = false; probe = null;
      S.times.meshMs = 0; S.times.drawMs = 0; S.times.labelMs = 0;
      lastPoseAt = 0; poseIdleTicks = 0;
      if (onIdle) onIdle();
      return;
    }
    if (cuff !== cuffTo) {
      if (cuffAt < 0) cuffAt = at;
      const u = Math.min(1, Math.max(0, (at - cuffAt) / CUFF_MS));
      cuff = u >= 1 ? cuffTo : cuffFrom + (cuffTo - cuffFrom) * u * u * (3 - 2 * u);
      meshDirty = true;
      if (cuff !== cuffTo) request();
    }
    const knobCoarse = knob('gl3.meshLod') === 'coarse';
    const allowFastSlider = stage3GpuClass !== 'desktop_high';
    const wantCoarse = knobCoarse || (allowFastSlider && !!flag('gl3.fastSliderMesh') && meshDirty && (fromRaf || !!extPace) && lastPoseChangeAt > 0 && at >= lastPoseChangeAt && (at - lastPoseChangeAt) < 120);
    const hadMesh = meshDirty || (meshBuiltCoarse !== wantCoarse && !meshDirty && (knobCoarse || (!fromRaf && !extPace)));
    const tMesh0 = hadMesh ? performance.now() : 0;
    if (hadMesh) {
      if (meshDirty) lastPoseChangeAt = at;
      if (meshSnapTimer) { clearTimeout(meshSnapTimer); meshSnapTimer = 0; }
      if (perfHooks) perfHooks.startSpan(spanMesh);
      try {
        rebuildMesh(wantCoarse);
        S.times.meshMs = performance.now() - tMesh0;
      } finally {
        if (perfHooks) perfHooks.endSpan(spanMesh, gl3Finish);
      }
      if (wantCoarse && !knobCoarse) {
        meshSnapTimer = setTimeout(() => {
          meshSnapTimer = 0;
          lastPoseChangeAt = 0;
          if (meshBuiltCoarse && knob('gl3.meshLod') !== 'coarse') { meshDirty = true; request(); }
        }, 150);
      }
    } else {
      S.times.meshMs = 0;
    }
    const tDraw0 = performance.now();
    // the shutter: from where the eye was at the frame before, if nothing but the eye has moved since
    const w = canvas.width, h = canvas.height, cfg = pacer.getConfig();
    if (blur.w && (blur.w !== w || blur.h !== h)) guard.reset();
    if (last && at - last.t > 2) ref = last;                                // (a frame drawn twice over is measured from the frame before it both times)
    if (viewSet) ref = null;
    const isThumb = Math.min(rectW, rectH) < 350;
    const canStartBlur = !!(probe || (cfg.shutter > 0 && ref && ref.shape === shape && ref.w === w && ref.h === h && (ref.q !== cam.q || ref.dist !== cam.dist || ref.tg[0] !== cam.tg[0] || ref.tg[1] !== cam.tg[1] || ref.tg[2] !== cam.tg[2])));
    if (canStartBlur || (!hadMesh && !isThumb && (warm || (blur.w > 0 && (blur.w !== w || blur.h !== h))))) {
      blur.size(w, h, rectW, rectH);
    }
    let start = null, taps = 12, far = 0, K = 1, small = false;
    const warming = warm && !probe && !hadMesh && !isThumb && blur.ok;
    if (warm && hadMesh && !isThumb && !moving && !isAnim()) {
      setTimeout(() => { if (warm && !dirty && !moving && !isAnim() && S.pose && Math.min(rectW, rectH) >= 350) request(); }, 180);
    }
    if (!blur.ok || warming) start = null;
    else if (probe) { coarse = false; start = matrices(viewOf(probe.az, probe.el, probe.roll || 0), (cam.dist * zoom) / clampZoom(probe.zoom), cam.tg, cam.P, _camStart); far = travel(cam, start); if (far < SMEAR_MIN) start = null; }
    else if (canStartBlur) {
      const fT = pacer.frameMs() / 1000;
      let stepSec, openSec;
      if (pace) { stepSec = pace.stepSec; openSec = pace.openSec; taps = pace.taps; }
      else { const n = Math.round((at - ref.t) / 1000 / fT); stepSec = (n >= 1 && n <= 6 ? n : 1) * fT; openSec = Math.max(cfg.shutter * fT, stepSec); taps = openSec > 1.5 * fT ? 12 : 8; }
      if (stepSec > 1e-6 && openSec > 0) { const s0 = eyeBefore(cam, ref, openSec / stepSec); far = travel(cam, s0); if (far >= SMEAR_MIN) start = s0; }
    }
    if (start) {
      // (one moment for every STEP css px that anything goes, where moments can be added up at all; and small ones)
      const step = STEP * Math.max(1, w / Math.max(1, rectW));
      K = blur.many ? Math.max(1, Math.min(guard.most, Math.ceil(far / step))) : 1;
      small = coarse = blur.small && (K >= 2 || !guard.fine || (coarse && far >= 0.6 * step));
    } else coarse = false;
    if (warming) {
      // (the first frame goes through every pass, with no way to go, and ends as the sharp frame it is: all is made ready before the first swipe)
      if (blur.small) expose(cam, blur.many ? 2 : 1, 12, true);
      expose(cam, 1, 12, false);
      warm = false;
    } else if (start) {
      expose(start, K, taps, small);
    } else {
      if (perfHooks) perfHooks.startSpan(spanDraw);
      try { paint(cam); } finally { if (perfHooks) perfHooks.endSpan(spanDraw, gl3Finish); }
    }
    smeared = !!start;
    if (smeared && pace) before = { K, small };
    probe = null; viewSet = false;
    const nextLast = ref === _lastA ? _lastB : _lastA;
    nextLast.q = cam.q; nextLast.dist = cam.dist;
    nextLast.tg[0] = cam.tg[0]; nextLast.tg[1] = cam.tg[1]; nextLast.tg[2] = cam.tg[2];
    nextLast.t = at; nextLast.shape = shape; nextLast.w = w; nextLast.h = h;
    last = nextLast;
    draws++; if (smeared) smears++;
    lastFar = far; lastTaps = start ? taps : 0; lastK = start ? K : 0; lastSmall = !!start && small;
    const tLabel0 = performance.now();
    S.times.drawMs = tLabel0 - tDraw0;
    if (perfHooks) perfHooks.startSpan(spanLabels);
    try {
      smearVP = start ? start.VP : null;
      placeLabels((moving || smeared) && !hadMesh);
      S.times.labelMs = performance.now() - tLabel0;
    } finally {
      if (perfHooks) perfHooks.endSpan(spanLabels, NOOP_GPU);
    }
    onChange();
    const activeMotion = wasMoving || moving || smeared || hadMesh;
    if ((fromRaf || extPace) && activeMotion && onFrame) onFrame(at, pace);
    if (hadMesh) { lastPoseAt = at; poseIdleTicks = 0; }
    else if (moving || smeared) { lastPoseAt = 0; poseIdleTicks = 0; }
    if (moving || smeared) request();
    else if (pts.size > 0 && moved > 5) alive();
    else if (poseGraceActive(at)) alive();
    else { lastPoseAt = 0; poseIdleTicks = 0; if (!extLoop) pacer.resetCadence(); if (onIdle) onIdle(); }
  }
  const drawRaf = (now) => draw(now, true);
  /** A frame is asked for: alive() one more turn of the loop (a hand is down, and the grid is kept); request() one in which there is something to draw. */
  function alive() {
    if (extLoop) {
      wantTick = true;
      extLoop.request('surface');
      return;
    }
    if (!raf) raf = requestFrame(drawRaf);
  }
  function request() { dirty = true; alive(); }
  S.loopState = (at) => ({
    wantTick,
    dirty,
    animating: isAnim(),
    autonomous: !!run && pts.size === 0,
    smeared,
    grace: poseGraceActive(at),
  });
  S.tick = (now, pace) => {
    if (!wantTick) return false;
    if (Number.isFinite(now) && lastRenderedAt === now) {
      wantTick = false;
      return false;
    }
    draw(now, true, pace);
    return wantTick;
  };
  S.render = (now, pace = null) => {
    wantTick = false;
    if (raf) { cancelFrame(raf); raf = 0; }
    if (!pace) {
      lastPoseAt = 0; poseIdleTicks = 0;
      if (onIdle) onIdle();
    }
    draw(now, false, pace);
  };
  S.request = request;
  S.wheeling = () => wheeling || !!run || smeared;
  S.setPose = (pose, deco, opts = null) => { S.pose = pose; if (deco) S.deco = deco; meshDirty = true; if (!opts || !opts.defer) request(); };
  S.setTheme = (t) => { Object.assign(S.theme, t); meshDirty = true; request(); };
  /** The handles' cuffs come (on) or go, in CUFF_MS; at once with `now`. S.cuff(): how far they are out, and where they are going. */
  S.setCuff = (on, now = false) => {
    const to = on ? 1 : 0;
    if (to === cuffTo && !(now && cuff !== to)) return;
    cuffFrom = cuff; cuffTo = to; cuffAt = -1;
    if (now) cuff = to;
    meshDirty = true; request();
  };
  S.cuff = () => ({ at: cuff, to: cuffTo, ms: CUFF_MS });
  // (opts.cut: a frame set at a stroke by what is no motion of the eye, as Unfold's scrubber sets it, where it differs
  // from the frame held: the next frame is drawn sharp, with no smear from where the eye was)
  S.frame = (c, r, immediate = false, opts = null) => {
    goal = { c: c.slice(), r };
    if (immediate) { if (opts && opts.cut && (radius !== r || target[0] !== c[0] || target[1] !== c[1] || target[2] !== c[2])) viewSet = true; target = c.slice(); radius = r; }
    if (!opts || !opts.defer) request();
  };
  /**
   * The eye as it stands now, for a picture laid over this one and seen through the same camera (unfoldview.js):
   * the view (S.q), what it looks at and how wide (the frame as eased so far), the zoom, the angle of view and the
   * room left round the frame. dist = radius * fit * margin / sin(fov / 2) / zoom, fit = max(1, height / width).
   */
  S.camera = () => ({ q: turner.q.slice(), target: target.slice(), radius, zoom, fov: FOV, margin: 1.02 });
  S.resetView = () => { lastPoseAt = 0; poseIdleTicks = 0; run = null; wStop(); if (onIdle) onIdle(); S.view = EYE0; request(); };
  S.zoomBy = (factor) => {
    if (!Number.isFinite(factor) || !(factor > 0)) return;
    wRemZm += Math.log(factor);
    run = null;
    if (!wheeling) { wheeling = true; wPrev = 0; }
    request();
  };
  S.stop = () => {
    if (raf) { cancelFrame(raf); raf = 0; }
    if (meshSnapTimer) { clearTimeout(meshSnapTimer); meshSnapTimer = 0; }
    if (meshBuiltCoarse) meshDirty = true;
    wantTick = false;
    dirty = false;
    lastPoseAt = 0;
    poseIdleTicks = 0;
    run = null;
    wStop();
    pts.clear();
    trail = [];
    gForget();
    target = goal.c.slice();
    radius = goal.r;
    smeared = false;
    coarse = false;
    before = null;
    last = ref = null;
    probe = null;
    if (!extLoop) pacer.resetCadence();
    if (onIdle) onIdle();
  };

  // ---- picking: the end under a tap
  S.pick = (x, y) => {
    if (!S.pose || !cam) return null;
    ensureSize();
    let best = null;
    // the ray through the pixel, to test what a ball hides
    const nx = (x / rectW) * 2 - 1, ny = 1 - (y / rectH) * 2, tanH = Math.tan(FOV / 2), aspect = rectW / Math.max(1, rectH);
    const dir = norm(add(add(cam.f, scale(cam.r, nx * tanH * aspect)), scale(cam.u, ny * tanH)));
    const hidden = (p, self) => {
      const tp = dot([p[0] - cam.eye[0], p[1] - cam.eye[1], p[2] - cam.eye[2]], dir);
      for (const q of S.pose.pieces) {
        if (q.id === self || (q.shape && q.shape !== 'ball')) continue;
        const oc = [cam.eye[0] - q.c[0], cam.eye[1] - q.c[1], cam.eye[2] - q.c[2]], b = dot(oc, dir), c2 = dot(oc, oc) - q.R * q.R, disc = b * b - c2;
        if (disc > 0 && -b - Math.sqrt(disc) < tp - 0.05 && -b - Math.sqrt(disc) > 0) return true;
      }
      return false;
    };
    const seg = (a, b) => { const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / l2)); return Math.hypot(x - a.x - t * vx, y - a.y - t * vy); };
    // an end of a handle: by its half of the tube
    for (const tl of S.tubeLines || []) {
      const end = S.pose.byId[tl.piece] && S.pose.byId[tl.piece].ends.find((q) => q.key === tl.key);
      if (!end) continue;
      for (const q of tl.line) {
        const a = project(q), b = project(add(q, scale(cam.r, tl.rho)));
        if (!a || !b) continue;
        const dd = Math.hypot(x - a.x, y - a.y) - Math.max(9, Math.hypot(b.x - a.x, b.y - a.y) + 3);
        if (dd > 0 || hidden(q, -1)) continue;
        if (!best || a.w < best.depth) best = { key: tl.key, depth: a.w, end };
      }
    }
    for (const p of S.pose.pieces) {
      if (p.shape === 'plate' && p.plate) {
        for (const ic of p.plate.interiorCones || []) {
          const a = project(add(p.c, ic.base)), b = project(add(p.c, ic.tip));
          if (!a || !b) continue;
          const d = seg(a, b) - 14;
          if (d <= 0 && (!best || b.w < best.depth)) best = { key: ic.key, depth: b.w, end: { key: ic.key, f: ic.f, kind: 'spike' } };
        }
        continue;
      }
      if (p.shape === 'tube' && p.tube) {
        for (const ic of p.tube.cones || []) {
          const a = project(add(p.c, ic.base)), b = project(add(p.c, ic.tip));
          if (!a || !b) continue;
          const d = seg(a, b) - 14;
          if (d <= 0 && (!best || b.w < best.depth)) best = { key: ic.key, depth: b.w, end: { key: ic.key, f: ic.f, kind: 'spike' } };
        }
        continue;
      }
      for (const e of p.ends) {
        let d, depth, at;
        if (e.kind === 'port') continue;
        if (e.kind === 'spike') {
          const a = project(add(p.c, scale(e.dir, p.R * 0.96))), b = project(e.tip);
          if (!a || !b) continue;
          d = seg(a, b) - 14; depth = b.w; at = e.tip;
        } else if (e.kind === 'cross') {
          const mid = e.rimC || e.top, wide = e.rc || e.rimR;
          const a = project(mid), b = project(add(mid, scale(cam.r, wide)));
          if (!a || !b) continue;
          d = Math.hypot(x - a.x, y - a.y) - Math.max(14, Math.hypot(b.x - a.x, b.y - a.y) + 6); depth = a.w; at = mid;
        } else {
          // (an open funnel is tapped on its bell: round the middle of it, as wide as its lip)
          const bell = e.flare && e.bell ? e.bell : null, mid = bell ? add(e.rimC, scale(e.dir, 0.6 * bell.len * e.rimR)) : e.rimC, wide = bell ? bell.wide * e.rimR : e.rimR;
          const a = project(mid), b = project(add(mid, scale(cam.r, wide)));
          if (!a || !b) continue;
          d = Math.hypot(x - a.x, y - a.y) - Math.max(12, Math.hypot(b.x - a.x, b.y - a.y) + 6); depth = a.w; at = mid;
        }
        if (d > 0) continue;
        if (hidden(at, p.id)) continue;
        // an end pointing away, on the far side of its own ball, is not what was tapped
        if (dot(e.dir, norm([cam.eye[0] - p.c[0], cam.eye[1] - p.c[1], cam.eye[2] - p.c[2]])) < -0.35) continue;
        if (!best || depth < best.depth) best = { key: e.key, depth, end: e };
      }
    }
    return best ? best.end : null;
  };

  // ---- turning: drag, two fingers on a trackpad (sliding, and in Safari turning), pinch, a finger on the glass
  // A finger or pencil on a touch screen turns the figure as two fingers sliding on a trackpad do. What it asks for
  // goes into the same store (wRem...) and is played out by the same filter (stepWheel), and when it lets go while it
  // moves the figure runs on and slows down, as a swipe on a trackpad does with the system's momentum. A mouse drags
  // strictly 1:1 while held down, and when let go while moving continues with the same inertia (RUN_TAU = 500 ms).
  // Two fingers on the glass pinch to zoom and turn to turn, as on Safari's trackpad
  // (the turn after TWIST_SLACK: two fingers that pinch turn a little without meaning to).
  // Every one of them turns the figure through the turner (turn.js): a move of the hand to the right or down takes
  // the front of the figure that way, about the axis of the screen across the move, with no wall anywhere; a twist
  // of two fingers turns the picture as the fingers turn.
  // The run: the pointer's mean speed over its last 90 ms, by the share release.js gives of it: all where the hand
  // let go as it moved at one speed, less where it was slowing down, less the longer it had stood before it let go
  // (his note of Sun 6 Dec 2026, 13:03: "it basically stops and then starts going again"; until then the mean
  // speed, whole, after any rest under 70 ms). None where that is slower than RUN_MIN px a ms; RUN_MAX at most. It
  // falls to 1/e in RUN_TAU ms: 0.998 a millisecond, the rate of a scroll on the iPad. A
  // pointer that comes down stops the figure where it is, and that touch/click chooses nothing, unless the figure was
  // all but at rest (slower than CATCH_SPEED px a ms, with less than CATCH_LEFT px of its way still to be played out):
  // a tap/click on a figure that looks still chooses normally. None where motion is to be reduced.
  const pts = new Map();
  const TURN = 0.008, RUN_TAU = 500, RUN_MIN = 0.08, RUN_MAX = 3, RUN_END = 0.02, CATCH_SPEED = 0.15, CATCH_LEFT = 12, TWIST_SLACK = 0.12, TWIST_APART = 48, PINCH_SLACK = 0.045, PINCH_SLACK_TWIST = 0.08;
  const calm = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let moved = 0, pinch0 = 0, downAt = null, run = null, trail = [], caught = false, pinchD = 0, pinchA = null, twistGone = 0, twistOn = false, pinchGone = 0, pinchOn = false;
  const kick = () => { if (!wheeling) { wheeling = true; wPrev = 0; } request(); };
  stopMotion = () => { run = null; wStop(); if (onIdle) onIdle(); };
  canvas.addEventListener('pointerdown', (ev) => {
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* a pointer a test made up: the drag works without */ }
    const soft = ev.pointerType === 'touch' || ev.pointerType === 'pen', busy = !!run || wheeling;
    const fast = (run ? Math.hypot(run.vx, run.vy) : 0) > CATCH_SPEED || (Math.abs(wRemH) + Math.abs(wRemV) + Math.abs(wLeadH) + Math.abs(wLeadV)) / TURN > CATCH_LEFT || Math.abs(wRemRo) + Math.abs(wLeadRo) > 0.05 || Math.abs(wRemZm) + Math.abs(wLeadZm) > 0.05;
    if (busy) { lastPoseAt = 0; poseIdleTicks = 0; run = null; wStop(); if (onIdle) onIdle(); request(); }   // (it stops where it is)
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, soft, pen: ev.pointerType === 'pen', x0: ev.clientX, y0: ev.clientY });
    // (a hand that comes down begins its stroke anew: turn.js)
    if (pts.size === 1) { moved = 0; caught = busy && fast; rectDirty = true; turner.rest(); const t = performance.now(); downAt = { x: ev.clientX, y: ev.clientY, t }; trail = [{ x: ev.clientX, y: ev.clientY, t, s: stampOf(ev) }]; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); pinch0 = pinchD / zoom; pinchA = null; twistGone = 0; twistOn = false; pinchGone = 0; pinchOn = false; trail = []; }
  });
  canvas.addEventListener('pointermove', (ev) => {
    const p = pts.get(ev.pointerId);
    if (!p) return;
    const dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    p.x = ev.clientX; p.y = ev.clientY;
    if (pts.size === 1) {
      // (a pen's way is how far it is from where it came down: its tip trembles, and a tap of it is a tap. pattern-gestures.js)
      if (p.pen) moved = Math.max(moved, Math.abs(p.x - p.x0) + Math.abs(p.y - p.y0)); else moved += Math.abs(dx) + Math.abs(dy);
      if (moved <= 5) return;
      if (p.soft) {
        const t = performance.now();
        trail.push({ x: p.x, y: p.y, t, s: stampOf(ev) });
        while (trail.length > 2 && t - trail[0].t > 120) trail.shift();
        wRemH += dx * TURN; wRemV += dy * TURN; kick();
      } else {
        const t = performance.now();
        trail.push({ x: p.x, y: p.y, t, s: stampOf(ev) });
        while (trail.length > 2 && t - trail[0].t > 120) trail.shift();
        turner.turn(dx * TURN, dy * TURN, t); request();
      }
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      moved = 99;
      if (a.soft && b.soft) {
        // (how the two fingers stand to one another, clockwise on the screen; not read while they are close together)
        const ang = d > TWIST_APART ? Math.atan2(b.y - a.y, b.x - a.x) : null;
        if (ang !== null && pinchA !== null) {
          let da = ang - pinchA;
          da -= 2 * Math.PI * Math.round(da / (2 * Math.PI));
          if (twistOn) wRemRo -= da;                                       // (clockwise on the screen: the picture turns clockwise)
          else { twistGone += da; if (Math.abs(twistGone) > TWIST_SLACK) twistOn = true; }
        }
        pinchA = ang;
        if (d > 1 && pinchD > 1) {
          const dZm = Math.log(d / pinchD);
          if (!flag('gl3.twistDeadzone') || pinchOn) {
            wRemZm += dZm;
          } else {
            pinchGone += dZm;
            const thr = twistOn ? PINCH_SLACK_TWIST : PINCH_SLACK;
            if (Math.abs(pinchGone) > thr) {
              pinchOn = true;
              wRemZm += pinchGone;
              pinchGone = 0;
            }
          }
        }
        pinchD = d;
        kick();
      } else { zoom = clampZoom(d / pinch0); request(); }
    }
  });
  /**
   * A pointer lets go while it moves: the figure runs on. True if it does. `up`: the letting go's own time.
   * All the times here are the events' own (`s`), not the times the page came to hear of them.
   */
  const fling = (direct = false, up = NaN) => {
    if (calm || trail.length < 2) return false;
    const end = trail[trail.length - 1];
    let from = trail.length - 1;
    for (let i = trail.length - 2; i >= 0 && end.s - trail[i].s <= 90; i--) from = i;
    if (from === trail.length - 1) from = trail.length - 2;                 // (moves that come far apart, as where a frame takes long: the one before the last)
    const first = trail[from], dt = end.s - first.s;
    if (dt < 8) return false;
    // (the share of its mean speed the run sets out with: none where the hand had slowed to a stop, or had stood)
    const keep = releaseKeep(trail, from, up).keep;
    let vx = (keep * (end.x - first.x)) / dt, vy = (keep * (end.y - first.y)) / dt;
    const s = Math.hypot(vx, vy);
    if (s < RUN_MIN) return false;
    if (s > RUN_MAX) { vx *= RUN_MAX / s; vy *= RUN_MAX / s; }
    run = { vx, vy, prev: 0, direct };
    if (direct) request();
    else kick();
    return true;
  };
  /** One frame of a run (now: the frame's time, ms; dtOverrideMs: paced nominal step): direct inertia updates S.view without filter startup lag. */
  function stepRun(now, dtOverrideMs = NaN) {
    if (!run) return;
    const t = Number.isFinite(now) ? now : performance.now();
    const dt = Number.isFinite(dtOverrideMs) && dtOverrideMs > 0
      ? Math.min(50, Math.max(2, dtOverrideMs))
      : (run.prev ? Math.min(50, Math.max(2, t - run.prev)) : wFrameMs);
    run.prev = t;
    const k = Math.exp(-dt / RUN_TAU), far = RUN_TAU * (1 - k);
    if (run.direct) {
      // (a mouse's or a pencil's run turns the figure at once, as its drag did: there is no smoother to start up.
      // There is no pole to run against any more: it runs on round the figure until it has slowed down.)
      turner.turn(run.vx * far * TURN, run.vy * far * TURN, t);
      run.vx *= k; run.vy *= k;
      if (Math.hypot(run.vx, run.vy) < RUN_END) run = null;
      return;
    }
    wRemH += run.vx * far * TURN; wRemV += run.vy * far * TURN;
    run.vx *= k; run.vy *= k;
    if (Math.hypot(run.vx, run.vy) < RUN_END) run = null;
    if (!wheeling) { wheeling = true; wPrev = 0; }
  }
  const up = (ev) => {
    const p = pts.get(ev.pointerId);
    pts.delete(ev.pointerId);
    if (!p) return;
    if (pts.size === 1) { trail = []; return; }     // (of two fingers one is left: it turns on from where it is, and its speed is measured from here)
    if (pts.size !== 0) return;
    if (moved <= 5) { if (downAt && ev.type === 'pointerup' && !caught) { const rect = getRect(); onTap(S.pick(ev.clientX - rect.left, ev.clientY - rect.top)); } }
    else if (ev.type === 'pointerup') fling(!p.soft, stampOf(ev));
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  const wheelOf = createWheelKind();
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    run = null;
    // (a mouse's wheel zooms with no key held, as on the pattern since his note of Mon 7 Dec 2026, 10:14; two fingers
    //  on a trackpad turn the figure as before)
    const mouse = wheelOf.kind(ev) === 'mouse' && !ev.ctrlKey && !ev.altKey && !ev.metaKey && !ev.shiftKey && !isWheelZoomKey();
    const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 120 : 1;
    const dx = Math.max(-1600, Math.min(1600, ev.deltaX * unit)), dy = Math.max(-1600, Math.min(1600, ev.deltaY * unit));
    const wantZoom = mouse || !!(ev.ctrlKey || ev.altKey || ev.metaKey || isWheelZoomKey());
    if (wantZoom) {
      const trackpadPinch = ev.ctrlKey && !ev.altKey && !ev.metaKey && !isWheelZoomKey() && ev.deltaMode === 0 && Math.abs(dy) < 40;
      const dZm = mouse ? wheelZoom(ev) : trackpadPinch ? -dy * 0.012 : Math.max(-0.28, Math.min(0.28, -dy * 0.0025));
      wRemZm += dZm;
    } else {
      wRemH -= dx * 0.0045;
      wRemV -= dy * 0.0045;
    }
    if (!wheeling) { wheeling = true; wPrev = 0; }
    request();
  }, { passive: false });
  // Safari tells of a trackpad's pinch, and of two fingers turning on it (a twist), in gesture events of its own;
  // Chrome and Firefox send a pinch as a wheel with ctrl (above) and are told nothing of a twist. His note, Wed 2 Dec
  // 2026: "add a two-finger rotation. I should be able to use two fingers on my trackpad to rotate the 3D diagram".
  // Two fingers sliding turned it already (the wheel, above). Here a twist turns it too: the picture turns as the
  // fingers turn, about the line of sight, by the angle they turn. (Until 3 Dec 2026 a twist turned the figure about
  // its upright axis, the only turn of that kind a view with a fixed up could make; a slide cannot make this one, so
  // with it the hand can reach every view.) And a pinch zooms the figure, where in Safari it used to zoom the whole page.
  // ev.scale and ev.rotation (degrees, clockwise positive) are counted from the start of the gesture; what moves the
  // figure is what they changed by since they were last seen. A pinch and a twist made together may come as one run
  // of events or as two that overlap, each with the other's number at rest (1, or 0): so each has its own count, a
  // number at rest is not read, and the counts begin anew only when no run is under way. A number that leaps (a run
  // whose start or end was not seen here) is taken up from where it is, and moves nothing. Both go through the
  // wheel's smoother, a frame at a time. Two fingers on a touch screen are pointers (above); their gesture events
  // are let go.
  const DEG = Math.PI / 180, PINCH_LEAP = 0.35, TWIST_LEAP = 40;
  const G_ZM_INIT = 0.025, G_ZM_DEAD = 0.045, G_ZM_LOCKED = 0.08, G_RO_DEAD = 4, G_RO_LOCKED = 7;
  let gRuns = 0, gScale = 1, gRot = 0;
  let gPendZm = 0, gPendRo = 0, gZmOn = false, gRoOn = false;
  const gForget = () => { gRuns = 0; gScale = 1; gRot = 0; gPendZm = 0; gPendRo = 0; gZmOn = false; gRoOn = false; };
  canvas.addEventListener('gesturestart', (ev) => { ev.preventDefault(); if (gRuns <= 0) gForget(); gRuns++; }, { passive: false });
  canvas.addEventListener('gesturechange', (ev) => {
    ev.preventDefault();
    if (pts.size >= 2) return;
    const sc = Number.isFinite(ev.scale) && ev.scale > 0 && ev.scale !== 1 ? ev.scale : null, ro = Number.isFinite(ev.rotation) && ev.rotation !== 0 ? ev.rotation : null;
    if (gRuns <= 0) { gRuns = 1; gScale = sc || 1; gRot = ro || 0; gPendZm = 0; gPendRo = 0; gZmOn = false; gRoOn = false; return; }
    let dZm = 0, dRo = 0;
    if (sc !== null) { const d = Math.log(sc / gScale); gScale = sc; if (Math.abs(d) < PINCH_LEAP) dZm = d; }
    if (ro !== null) { const d = ro - gRot; gRot = ro; if (Math.abs(d) < TWIST_LEAP) dRo = d; }
    let any = false;
    if (!flag('gl3.twistDeadzone')) {
      if (dZm) { wRemZm += dZm; any = true; }
      if (dRo) { wRemRo -= dRo * DEG; any = true; }
    } else {
      const hasZm = dZm !== 0, hasRo = dRo !== 0;
      const competingRo = gRoOn || hasRo || Math.abs(gPendRo) > 1e-4;
      const competingZm = gZmOn || hasZm || Math.abs(gPendZm) > 1e-4;
      if (hasZm) {
        if (gZmOn) {
          wRemZm += dZm;
          any = true;
        } else {
          gPendZm += dZm;
          const thr = gRoOn ? G_ZM_LOCKED : competingRo ? G_ZM_DEAD : G_ZM_INIT;
          if (Math.abs(gPendZm) >= thr) {
            gZmOn = true;
            wRemZm += gPendZm;
            gPendZm = 0;
            any = true;
          }
        }
      }
      if (hasRo) {
        if (gRoOn || !competingZm) {
          gRoOn = true;
          wRemRo -= (gPendRo + dRo) * DEG;
          gPendRo = 0;
          any = true;
        } else {
          gPendRo += dRo;
          const thr = gZmOn ? G_RO_LOCKED : G_RO_DEAD;
          if (Math.abs(gPendRo) >= thr) {
            gRoOn = true;
            wRemRo -= gPendRo * DEG;
            gPendRo = 0;
            any = true;
          }
        }
      }
    }
    if (!any) return;
    run = null;
    if (!wheeling) { wheeling = true; wPrev = 0; }
    request();
  }, { passive: false });
  canvas.addEventListener('gestureend', (ev) => { ev.preventDefault(); gRuns = Math.max(0, gRuns - 1); if (gRuns <= 0) gForget(); }, { passive: false });
  // (a run whose end never came here is not waited for: the pointer gone from the figure, or the window from the front, ends it)
  canvas.addEventListener('pointerleave', gForget);
  if (typeof window !== 'undefined') window.addEventListener('blur', gForget);
  canvas.addEventListener('keydown', (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    // (as before: Left and Right turn the figure as a hand moving that way does; Up and Down move the eye up and
    // down, so the figure's front goes the other way. A key's step is a jump, and is drawn sharp.
    // Where the page has the plain Left and Right for something of its own, they turn the figure with Shift only.)
    if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && !ev.shiftKey && sideKeysShift()) return;
    const step = 0.09, t = performance.now();
    if (ev.key === 'ArrowLeft') turner.turn(-step, 0, t); else if (ev.key === 'ArrowRight') turner.turn(step, 0, t); else if (ev.key === 'ArrowUp') turner.turn(0, step, t); else if (ev.key === 'ArrowDown') turner.turn(0, -step, t);
    else if (ev.key === '+' || ev.key === '=') zoom = clampZoom(zoom * 1.12); else if (ev.key === '-' || ev.key === '_') zoom = clampZoom(zoom / 1.12); else if (ev.key === '0' || ev.key === 'Home') S.view = EYE0; else return;
    viewSet = true;
    ev.preventDefault(); ev.stopPropagation(); request();
  });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { sizeDirty = true; rectDirty = true; request(); }).observe(canvas);
  S.hex3 = hex3;
  return S;
}
export { hex3 };
