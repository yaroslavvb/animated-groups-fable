// "Time + Color", the hand on the fluid (src/fluid-hold-gl.js): the flow drawn towards what the assignment's law
// says it should be, so that the film found is the one that has the law. What is checked here without a GPU: what
// the fluid's piece hands the engine (each generator as a shuffle of the torus's own coordinates, with the part of the
// period it costs) is the law the jets are laid by; the ring of kept pictures gives the right two for a time; and the
// engine is wired for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse, tcInfo } from '../src/tc-store.js';
import { buildJets } from '../src/jets.js';
import { holdBracket, HOLD_VEL_FS, HOLD_VEL_H_FS, HOLD_LUT_H_FS, HOLD_VEL_S_SPEC, HOLD_RATE, HOLD_RATE_H, HOLD_RATE_S } from '../src/fluid-hold-gl.js';
import { buildFaceShader } from '../src/fluid-sphere-shaders.js';
import { apply3, mul3 } from '../src/tc-group.js';

tcSetRetryMs(0);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const wrapD = (x) => x - Math.round(x);

function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  assert.ok(d && d.tc, `${sig} ${text}: the fluid's piece is made (${tcInfo().problem})`);
  return { d, jets: buildJets(m, d).jets };
}

test('what the fluid\'s piece hands the hand is the law the jets are laid by', () => {
  for (const [sig, text, entries] of [['*632', 't2.1.0.1', 2], ['o', 't2.1.0', 1], ['*442', 't2.0.0.1', 1], ['333', 't3.1.2', 2], ['2222', 't2.1.0.0', 1], ['**', 't2.1.0.0', 1], ['*632', 'c2.0.1.0_t2.1.0.1', 3], ['*632', 'c2.1.0.1', 2]]) {
    const { d, jets } = lay(sig, text), h = d.tc.hold, m = d.tc.m;
    assert.ok(h && h.list.length === entries, `${sig} ${text}: ${entries} generators cost something (${h ? h.list.length : 0})`);
    assert.ok(Math.abs(h.part - d.tc.period / m) < 1e-12, 'one part of the period');
    const len = (du, dv) => Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]), sc = Math.hypot(d.e1[0], d.e1[1]);
    for (const g of h.list) {
      assert.ok(g.M.every(Number.isInteger) && Math.abs(g.M[0] * g.M[3] - g.M[1] * g.M[2]) === 1, 'a shuffle of the torus: whole numbers, one to one');
      assert.ok(g.parts >= 0 && g.parts < m);
      for (const j of jets) {
        // the place that g⁻¹ carries the jet to holds a jet of the same nozzle, `parts` of the period earlier, headed as g⁻¹ heads it
        const u = [g.M[0] * j.uv[0] + g.M[1] * j.uv[1] + g.t[0], g.M[2] * j.uv[0] + g.M[3] * j.uv[1] + g.t[1]];
        const head = [g.A[0] * j.ahead[0] + g.A[1] * j.ahead[1], g.A[2] * j.ahead[0] + g.A[3] * j.ahead[1]];
        const want = (((j.tph || 0) - g.parts / m) % 1 + 1) % 1;
        // (and in the colour that g carries to this jet's: "ink(g x) = σ(g) ink(x)")
        const found = jets.some((o) => o.src === j.src && Math.abs(wrapD((o.tph || 0) - want)) < 1e-9 && g.p[(o.tccNow || 0) % g.p.length] === (j.tccNow || 0) && d.syms.some((s) => {
          const du = wrapD(s.M[0] * u[0] + s.M[1] * u[1] + s.t[0] - o.uv[0]), dv = wrapD(s.M[2] * u[0] + s.M[3] * u[1] + s.t[1] - o.uv[1]);
          if (len(du, dv) > 1e-6 * sc) return false;
          const hx = s.A[0] * head[0] + s.A[1] * head[1], hy = s.A[2] * head[0] + s.A[3] * head[1];
          return Math.hypot(hx - o.ahead[0], hy - o.ahead[1]) < 1e-6;
        }));
        assert.ok(found, `${sig} ${text}: the jet ${j.name} has its copy ${g.parts}/${m} of a period earlier under a generator`);
      }
    }
  }
  tcClear();
});

// (the hyperbolic plane: a point folded into the fluid's piece over its walls, as the engine's table does it, with the
// motion that did it; the two unit directions of the chart at a point; Minkowski's product)
const onH = (q) => [q[0], q[1], Math.hypot(1, q[0], q[1])];
const mdot = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
function foldH(d, x) {
  let q = onH(x), M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let s = 0; s < 200; s++) {
    let best = null, bz = q[2] * (1 - 1e-9);
    for (const wl of d.walls) { const zn = q[2] * wl.w[2] - q[0] * wl.w[0] - q[1] * wl.w[1]; if (zn < bz) { bz = zn; best = wl; } }
    if (!best) return { q, M };
    q = onH(apply3(best.gInv, q)); M = mul3(best.gInv, M);
  }
  return null;
}
const frameH = (q) => {
  const zx = q[0] / (1 + q[2]), zy = q[1] / (1 + q[2]), k = 1 / (1 - zx * zx - zy * zy);
  return [[k * (1 + zx * zx - zy * zy), k * 2 * zx * zy, k * 2 * zx], [k * 2 * zx * zy, k * (1 - zx * zx + zy * zy), k * 2 * zy]];
};
/** A direction at q (its two parts in the chart's own frame), carried by the motion M to the point M q: its parts there. */
function carryDir(q, dir, M) {
  const [e1, e2] = frameH(q), v = [0, 1, 2].map((i) => dir[0] * e1[i] + dir[1] * e2[i]);
  const w = apply3(M, v), [f1, f2] = frameH(onH(apply3(M, q)));
  return [mdot(w, f1), mdot(w, f2)];
}

test('the hyperbolic plane: what the fluid\'s piece hands the hand is the law the jets are laid by', () => {
  for (const [sig, text, entries] of [['*2223', 't2.1.0.1.0', 2], ['2223', 't2.0.0.1', 1], ['*237', 't2.1.1.1', 3], ['3333', 't3.1.0.0', 1], ['o2', 't2.1.0', 1], ['2223', 'c2.0.1.0_t2.0.0.1', 2]]) {
    const { d, jets } = lay(sig, text), h = d.tc.hold, m = d.tc.m;
    assert.equal(d.kind, 'H');
    assert.ok(h && h.kind === 'H' && h.list.length === Math.min(3, entries), `${sig} ${text}: ${entries} generators cost something (${h ? h.list.length : 0})`);
    assert.ok(Math.abs(h.part - d.tc.period / m) < 1e-12, 'one part of the period');
    // every jet, brought into the fluid's piece
    const home = jets.map((j) => { const f = foldH(d, j.q); assert.ok(f, 'a jet folds into the piece'); return { j, q: f.q, dir: carryDir(onH(j.q), j.ahead, f.M) }; });
    for (const g of h.list) {
      assert.ok(g.G.length === 9 && g.parts >= 0 && g.parts < m);
      for (const a of home) {
        // the place that g⁻¹ carries the jet to holds a jet of the same nozzle, `parts` of the period earlier, headed as g⁻¹ heads it
        const f = foldH(d, apply3(g.G, a.q));
        assert.ok(f, 'the place folds into the piece');
        const dir = carryDir(a.q, a.dir, mul3(f.M, g.G));
        const want = (((a.j.tph || 0) - g.parts / m) % 1 + 1) % 1;
        const found = home.some((o) => o.j.src === a.j.src && Math.abs(wrapD((o.j.tph || 0) - want)) < 1e-9 && g.p[(o.j.tccNow || 0) % g.p.length] === (a.j.tccNow || 0)
          && Math.acosh(Math.max(1, -mdot(o.q, f.q))) < 1e-5 && Math.hypot(o.dir[0] - dir[0], o.dir[1] - dir[1]) < 1e-5);
        assert.ok(found, `${sig} ${text}: the jet ${a.j.name} (copy ${a.j.tcv}) has its copy ${g.parts}/${m} of a period earlier under a generator`);
      }
    }
  }
  tcClear();
});

test('the sphere: what the fluid\'s piece hands the hand is the law the jets are laid by', () => {
  for (const [sig, text, entries] of [['*532', 't2.1.1.1', 3], ['332', 't3.1.2', 2], ['422', 't2.1.0', 1], ['*332', 'c2.1.1.1', 3]]) {
    const { d, jets } = lay(sig, text), h = d.tc.hold, m = d.tc.m;
    assert.equal(d.kind, 'S');
    assert.ok(h && h.kind === 'S' && h.list.length === entries, `${sig} ${text}: ${entries} generators cost something (${h ? h.list.length : 0})`);
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (const g of h.list) {
      // g⁻¹ is a turn or a mirror of the sphere: its transpose undoes it
      const GGt = mul3(g.G, [g.G[0], g.G[3], g.G[6], g.G[1], g.G[4], g.G[7], g.G[2], g.G[5], g.G[8]]);
      assert.ok(GGt.every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-9), 'a turn or a mirror');
      for (const j of jets) {
        const c = j.copies[0], q = apply3(g.G, c.p), head = apply3(g.G, c.a);
        const want = (((j.tph || 0) - g.parts / m) % 1 + 1) % 1;
        // (the jet's copies under the symmetries that cost nothing: one of them stands there, headed so)
        const found = jets.some((o) => o.src === j.src && Math.abs(wrapD((o.tph || 0) - want)) < 1e-9 && g.p[(o.tccNow || 0) % g.p.length] === (j.tccNow || 0)
          && d.group.some((k) => dist(apply3(k, o.copies[0].p), q) < 1e-6 && dist(apply3(k, o.copies[0].a), head) < 1e-6));
        assert.ok(found, `${sig} ${text}: the jet ${j.name} (copy ${j.tcv}) has its copy ${g.parts}/${m} of a period earlier under a generator`);
      }
    }
  }
  tcClear();
});

test('no assignment, or one whose every generator costs nothing: no hand', () => {
  const m = makeModel('*632');
  tcClear();
  assert.equal(buildFluidDomain(m).tc, undefined);
  for (const sig of ['*532', '2223']) { tcClear(); assert.equal(buildFluidDomain(makeModel(sig)).tc, undefined, `${sig}: no assignment`); }
  tcClear();
});

test('the ring of kept pictures: the two that stand round a time', () => {
  const times = new Float64Array(6);
  // pictures at 0, 0.1, ..., written round the ring
  let head = 0, count = 0;
  const put = (t) => { times[head] = t; head = (head + 1) % 6; count = Math.min(6, count + 1); };
  assert.equal(holdBracket(times, head, count, 0), null, 'nothing kept');
  put(0);
  assert.equal(holdBracket(times, head, count, 0), null, 'one picture is no pair');
  put(0.1); put(0.2); put(0.3);
  let b = holdBracket(times, head, count, 0.25);
  assert.ok(b && times[b.a] === 0.2 && times[b.b] === 0.3 && Math.abs(b.mix - 0.5) < 1e-9);
  assert.equal(holdBracket(times, head, count, 0.31), null, 'later than the latest');
  assert.equal(holdBracket(times, head, count, -0.01), null, 'earlier than the earliest');
  put(0.4); put(0.5); put(0.6); put(0.7);                   // (the ring has gone round: 0 and 0.1 are written over)
  assert.equal(holdBracket(times, head, count, 0.15), null, 'no longer kept');
  b = holdBracket(times, head, count, 0.62);
  assert.ok(b && Math.abs(times[b.a] - 0.6) < 1e-12 && Math.abs(times[b.b] - 0.7) < 1e-12 && Math.abs(b.mix - 0.2) < 1e-9);
  b = holdBracket(times, head, count, 0.2);
  assert.ok(b && times[b.a] === 0.2 && b.mix === 0, 'the earliest kept, exactly');
});

test('the engine is wired for the hand: a flat piece, a hyperbolic one and a sphere ask for it, the loop gives it the jets\' clock, the page can set its strength', () => {
  const gl = read('src/fluid-gl.js'), step = read('src/fluid-gl-step.js'), loop = read('src/fluid-loop.js'), api = read('src/page-api.js'), kern = read('src/tc-kernel.js');
  assert.ok(HOLD_RATE > 0.05 && HOLD_RATE <= 2, `a hand of ${HOLD_RATE} a second (the model fluid: 0.1 to 1 finds the film, 4 does not settle; the page: the stronger the better, up to the 1.6 tried)`);
  for (const u of ['uVelocity', 'uPastA0', 'uPastB0', 'uPastA1', 'uPastB1', 'uPastA2', 'uPastB2', 'uMixW0', 'uMixW1', 'uMixW2', 'uGM0', 'uGT0', 'uGA0', 'uRes', 'uCopy', 'uRate']) {
    assert.ok(HOLD_VEL_FS.includes(u), `the shader has ${u}`);
  }
  for (const u of ['uVelocity', 'uFoldSim', 'uLut0', 'uLut1', 'uLut2', 'uPastA0', 'uPastB0', 'uPastA2', 'uPastB2', 'uMixW0', 'uMixW2', 'uRate']) {
    assert.ok(HOLD_VEL_H_FS.includes(u), `the hyperbolic pull has ${u}`);
  }
  for (const u of ['uWallCount', 'uMaxFoldSteps', 'uInradiusCosh', 'uDomCenter', 'uDomHalf', 'uRes', 'uPreM', 'uPreDet', 'WallBlock']) {
    assert.ok(HOLD_LUT_H_FS.includes(u), `the table's shader has ${u}`);
  }
  assert.ok(gl.includes("if (d.kind === 'E') return !d.frieze && !d.rosette && !h.kind ? h : null;"), 'a flat piece with an assignment that costs something');
  assert.ok(gl.includes("if (d.kind === 'H') return h.kind === 'H' && Array.isArray(d.walls) && d.walls.length && !(d.cusps && d.cusps.length) ? h : null;"), 'and a hyperbolic one');
  assert.ok(gl.includes('return holdGL.step(ctx, dt, h, currentDomain);'), 'the piece itself goes with it: its walls and its box are what a table is baked for');
  assert.ok(step.includes("if (typeof ctx.holdStep === 'function' && ctx.holdStep(effDt2D)) { ctx.setPassState(); runSyncVel(ctx); }"), 'before the flow is worked on (by the time this step advances), and then the piece\'s own symmetries again');
  assert.equal((loop.match(/fluidGL\.setHoldClock\(jetClock\)/g) || []).length, 2, 'the jets\' clock, wherever the fluid is stepped with the jets');
  assert.ok(api.includes('hold: (k) =>'), 'fn.fluid.hold');
  assert.ok(kern.includes('tc.hold = tcHoldOf(gens, images, tc.period / m, inv, E1, E2, uid);'), 'the fluid\'s piece carries it');
  assert.equal((kern.match(/tc\.hold = tcHoldCurved\(kind, gens, images, tc\.period \/ m, uid\);/g) || []).length, 2, 'a hyperbolic piece and a sphere too');
  assert.ok(HOLD_RATE_H >= HOLD_RATE && HOLD_RATE_H <= 4 && HOLD_RATE_S >= HOLD_RATE && HOLD_RATE_S <= 4, 'the stronger hands of the hyperbolic plane and the sphere');
  // the sphere: its own engine steps the hand, with the jets' clock, and leaves its eddies of noise out under an assignment
  const sph = read('src/fluid-sphere-gl.js'), shd = read('src/fluid-sphere-shaders.js');
  for (const w of [1, 3, 6]) {
    const fs = buildFaceShader(HOLD_VEL_S_SPEC, w);
    for (const u of ['uVelocity', 'uPastA0', 'uPastB2', 'uMixW0', 'uG0', 'uG2', 'uRes', 'uCopy', 'uRate']) assert.ok(fs.includes(u), `the sphere's pull, ${w} faces a pass, has ${u}`);
  }
  assert.ok(sph.includes('if (sphereHold.step({ hold, dt: effDt, velCube, simRes: SIM_RES, fmt: vecFmt, mrtW }) && useFold) runSyncVel(ps, mrtW);'), 'before the flow is worked on, and then the piece\'s own symmetries again');
  assert.ok(sph.includes('calm = !!hold && sphereHold.getRate() > 0;') && sph.includes('gl.uniform1f(ps.vorticityP.u.uCalm, calm ? 1 : 0);')
    && shd.includes('if (uCurlStrength > 0.0 && sp0 > 0.05 && uCalm < 0.5) {'), 'no eddies of noise while the hand holds the flow to an assignment (told a strength of 0, the fluid is alone again, eddies and all)');
  assert.ok(step.includes('holdClock: ctx.holdClock,') && step.includes('holdRate: ctx.holdRate,'), 'the jets\' clock and the strength reach the sphere\'s step');
});
