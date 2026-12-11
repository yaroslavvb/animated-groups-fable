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
import { holdBracket, HOLD_VEL_FS, HOLD_RATE } from '../src/fluid-hold-gl.js';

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
        const found = jets.some((o) => o.src === j.src && Math.abs(wrapD((o.tph || 0) - want)) < 1e-9 && d.syms.some((s) => {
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

test('no assignment, or one whose every generator costs nothing: no hand', () => {
  const m = makeModel('*632');
  tcClear();
  assert.equal(buildFluidDomain(m).tc, undefined);
  // a rosette, a sphere and the hyperbolic plane have none yet either
  for (const [sig, text] of [['*532', 'c2.1.1.1'], ['*237', 'c2.1.1.1']]) {
    const mm = makeModel(sig);
    tcClear(); tcSet({ ...tcParse(text), sig: tcSigOf(mm) });
    const d = buildFluidDomain(mm);
    assert.ok(d && d.tc && !d.tc.hold, `${sig}: an assignment, and no hand on it`);
  }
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

test('the engine is wired for the hand: a flat piece asks for it, the loop gives it the jets\' clock, the page can set its strength', () => {
  const gl = read('src/fluid-gl.js'), step = read('src/fluid-gl-step.js'), loop = read('src/fluid-loop.js'), api = read('src/page-api.js'), kern = read('src/tc-kernel.js');
  assert.ok(HOLD_RATE > 0.05 && HOLD_RATE <= 2, `a hand of ${HOLD_RATE} a second (the model fluid: 0.1 to 1 finds the film, 4 does not settle; the page: the stronger the better, up to the 1.6 tried)`);
  for (const u of ['uVelocity', 'uPastA0', 'uPastB0', 'uPastA1', 'uPastB1', 'uPastA2', 'uPastB2', 'uMixW0', 'uMixW1', 'uMixW2', 'uGM0', 'uGT0', 'uGA0', 'uRes', 'uCopy', 'uRate']) {
    assert.ok(HOLD_VEL_FS.includes(u), `the shader has ${u}`);
  }
  assert.ok(gl.includes("const holdOf = (d) => (d && d.kind === 'E' && !d.frieze && !d.rosette && d.tc && d.tc.hold"), 'a flat piece with an assignment that costs something');
  assert.ok(step.includes("if (mode === 1 && typeof ctx.holdStep === 'function' && ctx.holdStep(effDt2D)) { ctx.setPassState(); runSyncVel(ctx); }"), 'before the flow is worked on (by the time this step advances), and then the piece\'s own symmetries again');
  assert.equal((loop.match(/fluidGL\.setHoldClock\(jetClock\)/g) || []).length, 2, 'the jets\' clock, wherever the fluid is stepped with the jets');
  assert.ok(api.includes('hold: (k) =>'), 'fn.fluid.hold');
  assert.ok(kern.includes('tc.hold = tcHoldOf(gens, images, tc.period / m, inv, E1, E2, uid);'), 'the fluid\'s piece carries it');
});
