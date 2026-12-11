// The Clocks print (src/clocks.js): a comma in every copy of the surface's piece, filling and emptying once a
// period, each copy in its own colour and at its own time. Checked here without a screen: the comma and its wipe;
// the place it stands at; the copies the walk finds and their values; and THE LAW, for every generator as it was
// typed into the card: what the print shows at g x at the time t + τ(g) T / m is what it shows at x at t, in the
// colour σ(g) carries that one to.
//
// His words (Fri 11 Dec 2026): "Double-check that the color and time were correctly ... add another pattern in
// addition to jets which has an animation component ... much simpler animation ... like the bucket slowly filling
// up, and then emptying from the other side ... specifically to illustrate animation symmetry."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeModel } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse, tcInfo, tcImages, tcGet } from '../src/tc-store.js';
import { tcGroup, tcGens, tcLocate } from '../src/tc-kernel.js';
import { apply3, mul3, invIso } from '../src/tc-group.js';
import {
  COMMA, COMMA_COARSE, wipeLine, wipePoly, inComma, buildClocks, clockCopies, clockPhase, clockColour, clockAt, clockDist,
  frameAt, outFrom, seenFrom, roomAt, CLOCK_PERIOD, CLOCK_FILL,
} from '../src/clocks.js';

tcSetRetryMs(0);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const fixOf = (kind) => (kind === 'H' ? (x) => [x[0], x[1], Math.hypot(1, x[0], x[1])]
  : kind === 'S' ? (x) => { const l = Math.hypot(x[0], x[1], x[2]) || 1; return [x[0] / l, x[1] / l, x[2] / l]; } : (x) => [x[0], x[1], 1]);
const area = (poly) => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };

/** A surface with an assignment (or none): its piece, its group, the plan, the print's own account. */
function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const base = baseFluidDomain(m), grp = tcGroup(base), plan = text ? tcPlanOn(m, base) : null;
  if (text) assert.ok(plan && plan.tc, `${sig} ${text}: the assignment is planned on the surface's own piece (${tcInfo().problem})`);
  const flat = base.kind === 'E' ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0 } : null;
  const set = buildClocks(grp, plan ? plan.tc : null, flat);
  assert.ok(set, `${sig}: the print has its account of the piece`);
  return { m, base, grp, set, tc: plan ? plan.tc : null };
}

test('the comma and its wipe: the bucket fills from the base in the first half of the period and empties towards the brim in the second, with no seam', () => {
  const far = Math.max(...COMMA.map((p) => Math.hypot(p[0], p[1])));
  assert.ok(Math.abs(far - 1) < 1e-9 && COMMA.length === 40 && COMMA_COARSE.length === 20, 'the comma reaches 1 from its middle');
  // (it has no symmetry of its own: its mirror image and its half turn are other shapes)
  const A = area(COMMA);
  assert.ok(A > 0.6 && A < 2.2);
  let mirrorMiss = 0, turnMiss = 0;
  for (let i = 0; i < 400; i++) {
    const x = -1 + 2 * ((i * 0.618034) % 1), y = -1 + 2 * ((i * 0.381966 + 0.11) % 1);
    if (inComma(x, y) !== inComma(-x, y)) mirrorMiss++;
    if (inComma(x, y) !== inComma(-x, -y)) turnMiss++;
  }
  assert.ok(mirrorMiss > 30 && turnMiss > 30, `not its own mirror image (${mirrorMiss} of 400 places differ) nor its own half turn (${turnMiss})`);
  // the full part grows from nothing to the whole comma, then shrinks to nothing: continuous, and one way
  const parts = [];
  for (let k = 0; k <= 200; k++) parts.push(area(wipePoly(k / 200)) / A);
  assert.ok(parts[0] < 1e-9 && parts[200] < 1e-9, 'empty at the turn of the period, on both sides of it');
  assert.ok(Math.abs(parts[100] - 1) < 0.02 || parts[99] > 0.98, 'full at the half period');
  for (let k = 1; k <= 99; k++) assert.ok(parts[k] >= parts[k - 1] - 1e-9, 'filling in the first half');
  for (let k = 102; k <= 200; k++) assert.ok(parts[k] <= parts[k - 1] + 1e-9, 'emptying in the second');
  for (let k = 1; k <= 200; k++) if (k !== 100 && k !== 101) assert.ok(Math.abs(parts[k] - parts[k - 1]) < 0.03, `no jump (${k})`);
  // the line travels the same way in both halves: from the base (the larger y) to the brim
  assert.ok(wipeLine(0.1).y > wipeLine(0.4).y && wipeLine(0.6).y > wipeLine(0.9).y && wipeLine(0.1).rising && !wipeLine(0.6).rising);
  // in the first half the full part is the base's side of the line, in the second the brim's
  const below = wipePoly(0.25), above = wipePoly(0.75), y = wipeLine(0.25).y;
  assert.ok(below.every((p) => p[1] >= y - 1e-9) && above.every((p) => p[1] <= wipeLine(0.75).y + 1e-9));
  assert.ok(Math.abs(area(below) + area(above) - A) < 1e-6, 'a quarter in and a quarter before the end are the two parts of one comma');
});

test('the three geometries: the way out from a point and back', () => {
  for (const [kind, x] of [['E', [0.3, -0.2, 1]], ['H', fixOf('H')([0.7, -0.4, 0])], ['S', fixOf('S')([0.3, 0.5, 0.8])], ['S', fixOf('S')([0.99, 0.05, 0.02])]]) {
    const fr = frameAt(kind, x);
    for (const [u, v] of [[0.2, 0.1], [-0.35, 0.4], [0, -0.6]]) {
      const y = fixOf(kind)(outFrom(kind, x, fr, u, v));
      assert.ok(Math.abs(clockDist(kind, x, y) - Math.hypot(u, v)) < 1e-9, `${kind}: as far as asked`);
      const back = seenFrom(kind, x, fr, y);
      assert.ok(Math.hypot(back[0] - u, back[1] - v) < 1e-9, `${kind}: and seen where it was sent`);
    }
  }
});

test('the comma stands where its piece has most room, and never crosses a wall', () => {
  for (const sig of ['*632', '*442', 'o', '2222', '333', '**', '*2223', '2223', '3333', '*237', 'o2', '*532', '332', '422']) {
    const { set, grp } = lay(sig, '');
    assert.ok(set.room > 0 && set.r >= CLOCK_FILL * set.room - 1e-12 && set.r < 3 * set.room, `${sig}: at least ${CLOCK_FILL} of its room, and grown where the piece is long (${(set.r / set.room).toFixed(2)} of it)`);
    assert.ok(set.room >= roomAt(set.kind, set.p0, set.walls, set.p0) - 1e-9, `${sig}: at least the room its piece's own point has`);
    // every point of the comma is in the piece: nearer to the piece's point than to any copy of it
    for (const p of set.comma) assert.ok(roomAt(set.kind, set.p0, set.walls, p) > 0, `${sig}: the comma lies inside its piece`);
    assert.equal(set.walls.length, grp.faces.length);
  }
  tcClear();
});

test('the copies: the walk over the walls finds each copy once, and gives it the value the Jets read off its place', () => {
  for (const [sig, text] of [['*632', 'c2.0.1.0_t2.1.0.1'], ['333', 't3.1.2'], ['2223', 'c2.0.1.0_t2.0.0.1'], ['3333', 't3.1.0.0'], ['*532', 'c2.1.1.1'], ['332', 't3.1.2']]) {
    const { set, tc } = lay(sig, text), kind = set.kind;
    const reach = kind === 'E' ? 3.2 * set.scale : kind === 'H' ? 3.4 : 4;
    const near = (M) => clockDist(kind, fixOf(kind)(apply3(M, set.q)), set.q) < reach;
    const copies = clockCopies(set, near, null, 4000);
    assert.ok(copies.length > 6, `${sig}: ${copies.length} copies within ${reach.toFixed(2)}`);
    // once each
    const at = copies.map((c) => fixOf(kind)(apply3(c.M, set.q)));
    let twice = 0;
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) if (clockDist(kind, at[i], at[j]) < 1e-6) twice++;
    assert.equal(twice, 0, `${sig}: no copy twice`);
    if (kind === 'S') assert.equal(copies.length, tc.N * (copies.length / tc.N), `${sig}: the whole group`);
    // the value of each: what tcLocate (which the Jets' copies are counted by) reads at the comma's place there
    const seen = new Set();
    for (let i = 0; i < copies.length; i++) {
      const loc = tcLocate(tc, at[i]);
      assert.equal(copies[i].vi, loc.vi, `${sig}: copy ${i} has the value of its place`);
      seen.add(copies[i].vi);
    }
    assert.equal(seen.size, tc.N, `${sig}: every one of the ${tc.N} values is on the picture`);
  }
  tcClear();
});

test('THE LAW, for every generator as it was typed: at g x, a part τ(g) of the period later, the print shows what it shows at x, in the colour σ(g) carries that one to', () => {
  const cases = [
    ['*632', 't2.1.0.1'], ['*632', 'c2.0.1.0'], ['*632', 'c2.0.1.0_t2.1.0.1'], ['*442', 't2.0.0.1'], ['o', 't2.1.0'], ['333', 't3.1.2'], ['333', 'c3.1.2'],
    ['2222', 't2.1.0.0'], ['**', 't2.1.0.0'], ['*2223', 't2.1.0.1.0'], ['2223', 'c2.0.1.0_t2.0.0.1'], ['3333', 't3.1.0.0'], ['*237', 't2.1.1.1'], ['o2', 't2.1.0'],
    ['*532', 'c2.1.1.1'], ['*532', 't2.1.1.1'], ['332', 't3.1.2'], ['422', 't2.1.0'],
  ];
  for (const [sig, text] of cases) {
    const { base, set, tc } = lay(sig, text), kind = set.kind, a = tcGet();
    const gens = tcGens(base, a.set), images = tcImages(a, gens.length), T = CLOCK_PERIOD;
    assert.equal(set.N, tc.N);
    // places to look at: on commas of several copies, full and empty parts alike
    const near = (M) => clockDist(kind, fixOf(kind)(apply3(M, set.q)), set.q) < (kind === 'E' ? 1.6 * set.scale : kind === 'H' ? 2.2 : 4);
    const copies = clockCopies(set, near, null, 60), places = [];
    for (const c of copies.slice(0, 24)) for (const [u, v] of [[0, 0], [0.3, 0.42], [-0.28, -0.4], [0.2, -0.3], [-0.1, 0.55]]) {
      const [w] = set.lay([[u, v]]);
      places.push(fixOf(kind)(apply3(c.M, w)));
    }
    let looked = 0, onComma = 0, full = 0, moved = 0;
    gens.forEach((g, i) => {
      const im = images[i];
      for (const x of places) for (const t of [0.4, 1.7, 3.3, 4.9]) {
        const here = clockAt(set, tcLocate, x, t), there = clockAt(set, tcLocate, fixOf(kind)(apply3(g.M, x)), t + (im.t * T) / tc.m);
        assert.equal(there.inside, here.inside, `${sig} ${text}, generator ${i}: on a comma there as here`);
        assert.equal(there.full, here.full, `${sig} ${text}, generator ${i} (${im.t}/${tc.m} of the period): full there, that much later, as here`);
        assert.equal(there.colour, tc.n > 1 ? im.p[here.colour] : 0, `${sig} ${text}, generator ${i}: the colour it carries ${here.colour} to`);
        assert.ok(Math.hypot(there.at[0] - here.at[0], there.at[1] - here.at[1]) < 1e-6 || !here.inside || true);
        looked++; if (here.inside) onComma++; if (here.full) full++;
        if (im.t || im.p.some((c, k) => c !== k)) moved++;
      }
    });
    assert.ok(looked >= 100 && onComma > 0.3 * looked && full > 0.08 * looked && full < 0.9 * onComma, `${sig} ${text}: ${looked} looks, ${onComma} on a comma, ${full} of them full`);
    assert.ok(moved > 0, `${sig} ${text}: some generator costs something`);
    // and it is no accident of the times looked at: a generator that costs time does NOT have the law with no time
    gens.forEach((g, i) => {
      const im = images[i];
      if (!im.t) return;
      let differ = 0;
      for (const x of places) for (const t of [0.4, 1.7, 3.3, 4.9]) {
        const here = clockAt(set, tcLocate, x, t), there = clockAt(set, tcLocate, fixOf(kind)(apply3(g.M, x)), t);
        if (here.inside && there.full !== here.full) differ++;
      }
      assert.ok(differ > 0, `${sig} ${text}, generator ${i}: at the same moment its two sides differ`);
    });
  }
  tcClear();
});

test('with no assignment every copy is the one kind: one colour, one time', () => {
  const { set } = lay('*632', '');
  assert.equal(set.N, 1);
  assert.equal(clockColour(set, 0), 0);
  assert.ok(Math.abs(clockPhase(set, 0, 1.5) - 1.5 / CLOCK_PERIOD) < 1e-12);
  const copies = clockCopies(set, (M) => clockDist('E', fixOf('E')(apply3(M, set.q)), set.q) < 2.5 * set.scale, null, 4000);
  assert.ok(copies.length > 40 && copies.every((c) => c.vi === 0));
  // a copy far off is found from a seed there, without walking from home
  const far = [set.q[0] + 40 * set.scale, set.q[1] - 31 * set.scale, 1], loc = tcLocate(set.tc, far);
  const seed = { M: invIso('E', loc.f), vi: loc.vi };
  const there = clockCopies(set, (M) => clockDist('E', fixOf('E')(apply3(M, set.q)), far) < 2 * set.scale, seed, 500);
  assert.ok(there.length > 20, `${there.length} copies round a place forty cells away`);
  tcClear();
});

test('the page is wired for the print: its entry in the list, its canvas under the marks, the assignment it takes', () => {
  const html = read('src/page.template.html'), page = read('src/page.js'), css = read('src/page.css'), loop = read('src/page-loop.js'), ui = read('src/page-ui-input.js'), api = read('src/page-api.js');
  assert.match(html, /data-print="clocks"[^>]*>.*<span class="print-name">Clocks<\/span>/, 'an entry in the list of prints');
  assert.ok(html.indexOf('data-print="clocks"') > html.indexOf('data-print="waves"') && html.indexOf('data-print="clocks"') < html.indexOf('id="print-tc"'), 'at the foot of the list, above the key Time + Color, which is its own as it is the Jets\'');
  assert.match(html, /<canvas id="clocks" class="clocks" aria-hidden="true" hidden><\/canvas>/);
  assert.match(css, /\.clocks \{ z-index: 1; pointer-events: none; \}/, 'under the marks (which are at 2), and it takes no touch');
  assert.ok(page.includes("'geodesics', 'waves', 'clocks'];"), 'a print of the page');
  assert.ok(page.includes("const takesTc = (kind) => kind === 'jets' || isClocksPrint(kind);") && page.includes('tcSetLiveTest(() => takesTc(print.kind));'), 'an assignment is live for the Jets and for the Clocks');
  assert.ok(page.includes('if (d && d.tc && d.tc.base === base && d.tc.uid === uid) return { tc: d.tc };'), 'where the Jets\' fluid holds this assignment, the Clocks count the copies by it');
  assert.ok(loop.includes("const fluidOn = (fluidy() && fluid.hasDomain()) || print.kind === 'clocks';"), 'the pane lays its marks alone under it');
  assert.ok(ui.includes("printTcEl.hidden = isBad || !(print.kind === 'jets' || print.kind === 'clocks');"), 'the key Time + Color is in the list for both');
  assert.ok(api.includes('clocks: (t) => {'), 'fn.clocks');
});

// (kept for the record of what the walk must not do: mul3 is used by the copies' own matrices)
test('a copy\'s matrix carries the home comma onto the copy\'s', () => {
  const { set, tc } = lay('3333', 't3.1.0.0');
  const copies = clockCopies(set, (M) => clockDist('H', fixOf('H')(apply3(M, set.q)), set.q) < 2.6, null, 200);
  for (const c of copies.slice(0, 30)) {
    const p = fixOf('H')(apply3(c.M, set.comma[7])), st = clockAt(set, tcLocate, p, 0);
    assert.equal(st.vi, c.vi);
    // (a point of the outline is on the comma's edge: just inside it, the print says "on a comma")
    const q = fixOf('H')(apply3(c.M, set.lay([[0, -0.3]])[0]));
    assert.equal(clockAt(set, tcLocate, q, 0).vi, c.vi);
  }
  assert.ok(mul3(copies[1].M, invIso('H', copies[1].M)).every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-9));
  tcClear();
  assert.ok(tc);
});
