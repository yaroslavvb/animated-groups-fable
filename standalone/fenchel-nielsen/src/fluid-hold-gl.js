// fluid-hold-gl.js — a hand on the fluid ("Time + Color"): the film that has the law, found by the fluid itself.
//
// The page lays its jets so that, with φ = (σ, τ) the assignment's map,
//     ink(g x, t + τ(g) T / m) = σ(g) · ink(x, t)        for every g of the surface's group
// holds for what is PUT IN. The fluid does not keep to it by itself: thin enough, it leaves the film that has the law
// for another (README, "Does the film come round?", and what the model fluid on Modal found, "A solver, tried off
// the page"). So here the flow is drawn, gently, towards what the law says it should be:
//
//     v(x, t)  ←  v + rate · ( A_g v(g⁻¹ x, t − τ(g) T / m) − v )        for the generators g that cost something
//
// the flow as it was one part of the period ago (or now, for a generator that only moves colours), carried by the
// generator. On a film that has the law the hand does nothing at all, so what it finds is a film of the fluid's own;
// a film with the law that the fluid alone would leave is held by it (delayed feedback, as Pyragas used it to hold
// unstable periodic orbits; here with the symmetry in it). The model fluid said: a strength of 0.1 to 1 a second
// finds the film where the film is not left too fast; a much stronger hand does not settle.
//
// Flat surfaces only (the fluid's torus, where a generator is a shuffle of the torus's own coordinates). The flow
// alone is held: the ink follows a flow that has the law.
//
// The flow's own past is kept in a ring of small pictures of it (half the fluid's grid each way), one every
// `every` seconds of the jets' clock, as far back as the longest part any generator costs.

import { GLSL_HEAD, QUAD_VS } from './gl-utils.js';

/**
 * How strongly the hand pulls unless told (a second⁻¹). The model fluid found its film with 0.1 to 1; in the page
 * itself, measured on the torus, `2222` and `∗632` (tools/tc-period.mjs, Thu 10 Dec 2026), the film came round
 * better the stronger the hand, up to the 1.6 that was tried. 1.2: strong, and inside what both have seen settle.
 */
export const HOLD_RATE = 1.2;
const MAX_GENS = 3, MAX_SLOTS = 36;

export const HOLD_VEL_FS = `${GLSL_HEAD}
uniform sampler2D uVelocity;
uniform sampler2D uPastA0, uPastB0, uPastA1, uPastB1, uPastA2, uPastB2;
uniform vec2 uMixW0, uMixW1, uMixW2;     // (how far from A to B, and the generator's weight: 0 while its past is not there yet)
uniform vec4 uGM0, uGM1, uGM2;           // (the generator's inverse, in the torus's coordinates: rows of its 2 x 2)
uniform vec2 uGT0, uGT1, uGT2;           // (and its shift)
uniform vec4 uGA0, uGA1, uGA2;           // (its linear part in the plane, by rows: the flow is turned by its transpose)
uniform int uRes;
uniform int uCopy;
uniform float uRate;
out vec4 o;
vec2 pull(sampler2D a, sampler2D b, vec2 mw, vec4 M, vec2 T, vec4 A, vec2 uv) {
  vec2 src = fract(vec2(M.x * uv.x + M.y * uv.y + T.x, M.z * uv.x + M.w * uv.y + T.y));
  vec2 v = mix(texture(a, src).xy, texture(b, src).xy, mw.x);
  return vec2(A.x * v.x + A.z * v.y, A.y * v.x + A.w * v.y);
}
void main() {
  vec2 uv = gl_FragCoord.xy / float(uRes);
  vec2 v = texture(uVelocity, uv).xy;
  if (uCopy == 1) { o = vec4(v, 0.0, 1.0); return; }
  vec2 sum = vec2(0.0);
  float w = 0.0;
  if (uMixW0.y > 0.0) { sum += uMixW0.y * pull(uPastA0, uPastB0, uMixW0, uGM0, uGT0, uGA0, uv); w += uMixW0.y; }
  if (uMixW1.y > 0.0) { sum += uMixW1.y * pull(uPastA1, uPastB1, uMixW1, uGM1, uGT1, uGA1, uv); w += uMixW1.y; }
  if (uMixW2.y > 0.0) { sum += uMixW2.y * pull(uPastA2, uPastB2, uMixW2, uGM2, uGT2, uGA2, uv); w += uMixW2.y; }
  o = vec4(w > 0.0 ? mix(v, sum / w, uRate) : v, 0.0, 1.0);
}`;

/**
 * Which two kept pictures stand round the time `at`, and how far from the first to the second: { a, b, mix } with a
 * and b places in the ring, or null where the ring does not reach back to `at` yet. `times[k]`: when the picture at
 * the place k was taken; `head`: the place the next one goes to; `count`: how many are kept. Pure.
 */
export function holdBracket(times, head, count, at) {
  if (count < 2) return null;
  const n = times.length, oldest = (head - count + n * 2) % n, newest = (head - 1 + n) % n;
  if (!(at >= times[oldest]) || !(at <= times[newest])) return null;
  let a = oldest;
  for (let i = 0; i < count - 1; i++) {
    const k = (oldest + i) % n, k1 = (k + 1) % n;
    if (times[k] <= at && at <= times[k1]) { a = k; break; }
  }
  const b = (a + 1) % n, span = times[b] - times[a];
  return { a, b, mix: span > 1e-9 ? Math.max(0, Math.min(1, (at - times[a]) / span)) : 0 };
}

/**
 * The hand. deps: { gl, compileProgram(vs, fs), createFbo(w, h, internal, format, type, filter, wrap) }.
 *   step(ctx, dt, hold)   one step of the fluid: keep a picture of the flow if it is time, and pull the flow.
 *                         `hold`: { part (s), list: [{ M, t, A, parts }] } of the fluid's piece (tc-kernel.js), or null.
 *   setClock(t)           the jets' clock (the period is the jets')
 *   setRate(k)            how strongly the hand pulls (a second⁻¹; 0: not at all); null: as it opens
 *   reset()               forget the flow's past (another piece of surface, another assignment)
 */
export function createHoldGL(deps) {
  const gl = deps.gl;
  let prog = null, failed = false, ring = [], times = new Float64Array(MAX_SLOTS), head = 0, count = 0, ringRes = 0, ringFmt = '';
  let clock = 0, lastShot = -1e9, rate = HOLD_RATE, pulls = 0, shots = 0, lastWeights = [0, 0, 0], lastKey = '';

  function program() {
    if (prog || failed) return prog;
    try { prog = deps.compileProgram(QUAD_VS, HOLD_VEL_FS); } catch { prog = null; failed = true; }
    return prog;
  }
  function drop() {
    for (const f of ring) { try { if (f && f.tex) gl.deleteTexture(f.tex); if (f && f.fbo) gl.deleteFramebuffer(f.fbo); } catch { /* a lost context */ } }
    ring = []; ringRes = 0; ringFmt = '';
    head = 0; count = 0; lastShot = -1e9;
  }
  function reset() { head = 0; count = 0; lastShot = -1e9; }

  /** The ring, made for the fluid's grid as it is now. */
  function ensureRing(ctx, slots) {
    const res = Math.max(32, ctx.SIM_RES >> 1), fmt = ctx.velFmt, key = `${fmt.internal}|${fmt.format}|${fmt.type}`;
    if (ring.length === slots && ringRes === res && ringFmt === key) return true;
    drop();
    try {
      for (let i = 0; i < slots; i++) ring.push(deps.createFbo(res, res, fmt.internal, fmt.format, fmt.type, fmt.filter || gl.LINEAR, gl.REPEAT));
    } catch { drop(); return false; }
    ringRes = res; ringFmt = key;
    times = new Float64Array(slots);              // (as many times as pictures: the ring goes round both alike)
    return true;
  }

  function step(ctx, dt, hold) {
    if (!hold || !Array.isArray(hold.list) || !hold.list.length || !(hold.part > 0)) { if (count) reset(); lastKey = ''; return false; }
    const key = hold.key || '';
    if (key !== lastKey) { reset(); lastKey = key; }
    if (!(rate > 0)) return false;
    const p = program();
    if (!p) return false;
    const list = hold.list.slice(0, MAX_GENS);
    let far = 0;
    for (const g of list) far = Math.max(far, (g.parts || 0) * hold.part);
    // (a picture of the flow about thirty times in the longest part: the flow changes little in a tenth of a second)
    const every = far > 0 ? Math.max(1 / 30, far / (MAX_SLOTS - 4)) : 1e9;
    const slots = far > 0 ? Math.min(MAX_SLOTS, Math.ceil(far / every) + 3) : 2;
    if (!ensureRing(ctx, slots)) return false;
    const u = p.u, velFbo = ctx.velFbo, SIM = ctx.SIM_RES;
    gl.useProgram(p.prog);
    // 1. the flow as it is now, kept (before the hand has touched it this step)
    if (far > 0 && clock - lastShot >= every - 1e-6) {
      gl.uniform1i(u.uRes, ringRes);
      gl.uniform1i(u.uCopy, 1);
      gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
      ctx.blit(ring[head].fbo, ringRes, ringRes);
      times[head] = clock; head = (head + 1) % ring.length; count = Math.min(ring.length, count + 1);
      lastShot = clock; shots++;
    }
    // 2. the pull
    let any = false;
    const names = [['uPastA0', 'uPastB0', 'uMixW0', 'uGM0', 'uGT0', 'uGA0'], ['uPastA1', 'uPastB1', 'uMixW1', 'uGM1', 'uGT1', 'uGA1'], ['uPastA2', 'uPastB2', 'uMixW2', 'uGM2', 'uGT2', 'uGA2']];
    gl.uniform1i(u.uRes, SIM);
    gl.uniform1i(u.uCopy, 0);
    gl.uniform1i(u.uVelocity, velFbo.read.attach(0));
    for (let i = 0; i < MAX_GENS; i++) {
      const g = list[i], nm = names[i];
      let w = 0, mixAB = 0, ua = 0, ub = 0;
      if (g) {
        const delay = (g.parts || 0) * hold.part;
        if (!(delay > 0)) { w = 1; ua = ub = 0; }                                   // (no time: the flow as it is now)
        else {
          const br = holdBracket(times, head, count, clock - delay);
          if (br && ring[br.a] && ring[br.b]) { w = 1; mixAB = br.mix; ua = ring[br.a].attach(1 + 2 * i); ub = ring[br.b].attach(2 + 2 * i); }
        }
      }
      lastWeights[i] = w;
      if (w > 0) any = true;
      // (a sampler that is not used still names a unit that holds a picture of the right kind: the flow's own)
      gl.uniform1i(u[nm[0]], w > 0 ? ua : 0);
      gl.uniform1i(u[nm[1]], w > 0 ? ub : 0);
      gl.uniform2f(u[nm[2]], mixAB, w);
      if (g) {
        gl.uniform4f(u[nm[3]], g.M[0], g.M[1], g.M[2], g.M[3]);
        gl.uniform2f(u[nm[4]], g.t[0], g.t[1]);
        gl.uniform4f(u[nm[5]], g.A[0], g.A[1], g.A[2], g.A[3]);
      }
    }
    if (!any) return false;
    gl.uniform1f(u.uRate, 1 - Math.exp(-rate * Math.max(0, Math.min(0.1, dt))));
    ctx.blit(velFbo.write.fbo, SIM, SIM);
    velFbo.swap();
    pulls++;
    return true;
  }

  return {
    step, reset,
    setClock: (t) => { if (Number.isFinite(t)) { if (t < clock - 1e-6) reset(); clock = t; } },
    setRate: (k) => { rate = k === null || k === undefined ? HOLD_RATE : Math.max(0, Math.min(4, Number(k) || 0)); return rate; },
    getRate: () => rate,
    dispose: () => { drop(); prog = null; failed = false; },
    lost: () => { ring = []; ringRes = 0; ringFmt = ''; prog = null; failed = false; head = 0; count = 0; lastShot = -1e9; },
    stats: () => ({ rate, clock, kept: count, slots: ring.length, res: ringRes, pulls, shots, weights: lastWeights.slice(), ready: !!prog }),
  };
}
