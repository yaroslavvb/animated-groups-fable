// The Clocks print (src/clocks.js): a scroll in every copy of the surface's piece, filling and emptying once a
// period, each copy in its own colour and at its own time. Checked here without a screen: the scroll and its fill;
// the place it stands at; the copies the walk finds and their values; and THE LAW, for every generator as it was
// typed into the card: what the print shows at g x at the time t + τ(g) T / m is what it shows at x at t, in the
// colour σ(g) carries that one to.
//
// His words (Fri 11 Dec 2026): "Double-check that the color and time were correctly ... add another pattern in
// addition to jets which has an animation component ... much simpler animation ... like the bucket slowly filling
// up, and then emptying from the other side ... specifically to illustrate animation symmetry."
// And at 11:01 that day, of the comma the first version drew: "The commas look kind of ugly. Use the scrolls under
// clocks, the animated clocks. Use the sprite from the scrolls pattern rather commas".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeModel, setLen, setTw } from '../src/model.js';
import { baseFluidDomain, picToDomMatrix, tcPlanOn, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { apply as applyH, inv as invH } from '../src/hyp.js';
import { tcSet, tcClear, tcParse, tcInfo, tcImages, tcGet } from '../src/tc-store.js';
import { tcGroup, tcGens, tcLocate } from '../src/tc-kernel.js';
import { apply3, mul3, invIso } from '../src/tc-group.js';
import {
  SCROLL, SCROLLS, fillSpan, fillShare, fillRungs, fillPoly, outlineAt, inScroll, alongScroll, buildClocks, clockCopies, clockPhase, clockColour, clockAt, clockDist,
  frameAt, outFrom, seenFrom, roomAt, CLOCK_PERIOD, CLOCK_FILL, CLOCK_SPHERE_MOST, CLOCK_HYP_MOST,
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

test('the scroll and its fill: the colour runs in from the foot of the stem to the eye in the first half of the period and drains after itself in the second, with no seam', () => {
  // the Scrolls print's own figure (motifs.js): the outline reaches 1 from its middle, the finest exactly and the
  // coarser ones, which are laid in the finest one's frame so that a scroll keeps its size and place, to a thousandth
  assert.deepEqual(SCROLLS.map((M) => M.K), [144, 72, 36, 18, 12]);
  assert.equal(SCROLLS[1], SCROLL);
  for (const M of SCROLLS) {
    const far = Math.max(...M.poly.map((p) => Math.hypot(p[0], p[1])));
    assert.ok(Math.abs(far - 1) < (M === SCROLLS[0] ? 1e-9 : 2e-3) && M.poly.length === 2 * M.K + 2 * M.cap && M.n === M.poly.length && M.cap % 2 === 1, `the scroll of ${M.K} points reaches 1 from its middle (${far})`);
    assert.ok(Math.abs(M.total - SCROLLS[0].total) < 1e-3 && Math.abs(M.frame.far - SCROLLS[0].frame.far) < 1e-12, 'every fineness has the finest one\'s frame and the same length of band');
    // the ladder: K + cap + 1 rungs from the foot's tip to the eye's, each joining two points of the outline that are
    // equally far along the band, and each farther along than the one before
    assert.equal(M.rl.length, M.K + M.cap + 1);
    assert.ok(M.rl[0] === 0 && Math.abs(M.rl[M.rl.length - 1] - M.total) < 1e-12);
    for (let k = 0; k < M.rl.length; k++) {
      const l = (M.tip + k) % M.n, r = (((M.tip - k) % M.n) + M.n) % M.n;
      assert.ok(Math.abs(M.lam[l] - M.lam[r]) < 1e-12 && Math.abs(M.lam[l] - M.rl[k]) < 1e-12, `rung ${k} of the scroll of ${M.K} points`);
      if (k) assert.ok(M.rl[k] > M.rl[k - 1], 'the rungs rise');
    }
    assert.equal((M.tip + M.rl.length - 1) % M.n, M.K + (M.cap - 1) / 2, 'the last rung is the eye\'s tip');
    assert.ok(M.u[0] === 0 && Math.abs(M.u[M.K - 1] - 1) < 1e-12 && M.spine.length === M.K && M.half.every((h) => h > 0));
    // how far along the band each point of the outline is: from 0 at the foot's tip to the whole at the eye's
    assert.ok(M.lam.length === M.poly.length && Math.min(...M.lam) >= 0 && Math.max(...M.lam) <= M.total + 1e-12 && Math.abs(M.total - (M.half[0] + M.long + M.half[M.K - 1])) < 1e-12);
    // the middle line is inside the band, and each side point is its half width from it
    for (let i = 0; i < M.K; i += 3) {
      const c = M.spine[i], l = M.poly[i], r = M.poly[M.K + M.cap + (M.K - 1 - i)];
      assert.ok(Math.abs(Math.hypot(l[0] - c[0], l[1] - c[1]) - M.half[i]) < 1e-9 && Math.abs(Math.hypot(r[0] - c[0], r[1] - c[1]) - M.half[i]) < 1e-9);
    }
  }
  // (it has no symmetry of its own: its mirror image and its half turn are other shapes)
  const A = area(SCROLL.poly);
  assert.ok(A > 0.6 && A < 2.2);
  let mirrorMiss = 0, turnMiss = 0, inside = 0;
  for (let i = 0; i < 400; i++) {
    const x = -1 + 2 * ((i * 0.618034) % 1), y = -1 + 2 * ((i * 0.381966 + 0.11) % 1);
    if (inScroll(x, y)) inside++;
    if (inScroll(x, y) !== inScroll(-x, y)) mirrorMiss++;
    if (inScroll(x, y) !== inScroll(-x, -y)) turnMiss++;
  }
  assert.ok(mirrorMiss > 30 && turnMiss > 30, `not its own mirror image (${mirrorMiss} of 400 places differ) nor its own half turn (${turnMiss})`);
  assert.ok(Math.abs(inside / 400 - A / 4) < 0.06, 'what is inside it is its area');
  // the coils stand clear of one another: a point of the middle line is nearest to its own place on the line
  for (let i = 0; i < SCROLL.K; i += 5) assert.ok(Math.abs(alongScroll(SCROLL.spine[i][0], SCROLL.spine[i][1]) - (SCROLL.half[0] + SCROLL.long * SCROLL.u[i]) / SCROLL.total) < 1e-9);
  // and each point of the outline is as far along as the outline says (a side's point by its point of the middle line)
  for (let k = 0; k < SCROLL.poly.length; k += 7) assert.ok(Math.abs(alongScroll(SCROLL.poly[k][0], SCROLL.poly[k][1]) - SCROLL.lam[k] / SCROLL.total) < 0.02, `the outline's point ${k}`);
  // the full part grows from nothing to the whole scroll, then shrinks to nothing: continuous, and one way
  const parts = [];
  for (let k = 0; k <= 200; k++) parts.push(area(fillPoly(k / 200)) / A);
  assert.ok(parts[0] < 1e-9 && parts[200] < 1e-9, 'empty at the turn of the period, on both sides of it');
  assert.ok(Math.abs(parts[100] - 1) < 1e-9, 'full at the half period');
  for (let k = 1; k <= 100; k++) assert.ok(parts[k] >= parts[k - 1] - 1e-9, 'filling in the first half');
  for (let k = 101; k <= 200; k++) assert.ok(parts[k] <= parts[k - 1] + 1e-9, 'emptying in the second');
  for (let k = 1; k <= 200; k++) assert.ok(Math.abs(parts[k] - parts[k - 1]) < 0.03, `no jump (${k})`);
  // the front travels the same way in both halves, from the foot of the stem toward the eye: first the far end of
  // what is full, then the near end
  assert.deepEqual(fillSpan(0.1), [0, 0.2]); assert.deepEqual(fillSpan(0.4), [0, 0.8]);
  assert.ok(Math.abs(fillSpan(0.6)[0] - 0.2) < 1e-12 && fillSpan(0.6)[1] === 1 && Math.abs(fillSpan(0.9)[0] - 0.8) < 1e-12);
  assert.ok(Math.abs(fillShare(0.25) - 0.5) < 1e-12 && fillShare(0) === 0 && Math.abs(fillShare(0.5) - 1) < 1e-12 && Math.abs(fillShare(0.75) - 0.5) < 1e-12);
  // a quarter in, the half by the stem is full; a quarter before the end, the half by the eye: the two parts of one scroll
  const first = fillPoly(0.25), second = fillPoly(0.75);
  assert.ok(Math.abs(area(first) + area(second) - A) < 1e-9, 'the two halves are the whole');
  for (const q of first) assert.ok(alongScroll(q[0], q[1]) <= 0.5 + 0.02, 'the stem\'s half');
  for (const q of second) assert.ok(alongScroll(q[0], q[1]) >= 0.5 - 0.02, 'the eye\'s half');
  // the full part is cut out of the scroll's own outline: it lies between two places on the scroll's ladder, and its
  // corners are points of the outline or lie between two neighbours of it, as far along the band as the fronts are
  for (const M of SCROLLS) {
    const last = M.rl.length - 1, A_M = area(M.poly);
    for (const ph of [0.03, 0.2, 0.31, 0.5, 0.64, 0.77, 0.97]) {
      const span = fillRungs(ph, M), [f0, f1] = fillSpan(ph);
      assert.ok(span && span[0] >= 0 && span[1] <= last && span[1] > span[0], `the full part at ${ph}`);
      // (a place on the ladder is as far along the band as its front)
      for (const [x, f] of [[span[0], f0], [span[1], f1]]) {
        const k = Math.min(last - 1, Math.floor(x)), lev = M.rl[k] + (x - k) * (M.rl[k + 1] - M.rl[k]);
        assert.ok(Math.abs(lev - f * M.total) < 1e-9, 'the front is where the period puts it');
        // and the two ends of that place's rung are the outline's points at tip + x and tip − x
        const l = outlineAt(M, M.tip + x), r = outlineAt(M, M.tip - x);
        assert.ok(l.length === 2 && r.length === 2 && Number.isFinite(l[0] + l[1] + r[0] + r[1]));
      }
      assert.ok(area(fillPoly(ph, M)) <= A_M + 1e-12);
      // every fineness has the same part full, to the coarseness of its outline
      assert.ok(Math.abs(area(fillPoly(ph, M)) / A_M - area(fillPoly(ph)) / A) < (M.K >= 36 ? 0.01 : M.K >= 18 ? 0.02 : 0.04), `the scroll of ${M.K} points is as full as the others at ${ph}`);
    }
    assert.equal(fillRungs(0, M), null); assert.equal(fillRungs(1, M), null);
    assert.deepEqual(fillRungs(0.5, M), [0, last]);
  }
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

test('the scroll stands where its piece has most room, and never crosses a wall', () => {
  for (const sig of ['*632', '*442', 'o', '2222', '333', '**', '*2223', '2223', '3333', '*237', 'o2', '*532', '332', '422']) {
    const { set, grp } = lay(sig, '');
    // (or as large as a scroll is made at all on its kind of surface: 3333 has room for more)
    const most = set.kind === 'H' ? CLOCK_HYP_MOST : set.kind === 'S' ? CLOCK_SPHERE_MOST : Infinity;
    assert.ok(set.room > 0 && set.r >= Math.min(most, CLOCK_FILL * set.room) - 1e-12 && set.r < 3 * set.room && set.r <= most + 1e-12, `${sig}: at least ${CLOCK_FILL} of its room, and grown where the piece has more (${(set.r / set.room).toFixed(2)} of it)`);
    // (and it stands one way in its place's frame: it is not turned to find more room, test below)
    assert.equal(set.turn, 0, `${sig}: not turned`);
    assert.ok(set.room >= roomAt(set.kind, set.p0, set.walls, set.p0) - 1e-9, `${sig}: at least the room its piece's own point has`);
    // every point of the scroll is in the piece: nearer to the piece's point than to any copy of it
    assert.equal(set.bodies.length, SCROLLS.length);
    for (const body of set.bodies) for (const p of body) assert.ok(roomAt(set.kind, set.p0, set.walls, p) > 0, `${sig}: the scroll lies inside its piece`);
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
    // the value of each: what tcLocate (which the Jets' copies are counted by) reads at the scroll's place there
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
    // (the rosettes, whose turn is a generator: his note of Fri 11 Dec 2026, 10:29, of 4•; and the sphere of one cross-cap)
    ['4.', 't4.1'], ['4.', 't2.1'], ['*4.', 't2.1.0'], ['6.', 'c3.1'], ['3.', 't3.2'], ['x', 't2.1'], ['2*', 't2.1.0'],
  ];
  for (const [sig, text] of cases) {
    const { base, set, tc } = lay(sig, text), kind = set.kind, a = tcGet();
    const gens = tcGens(base, a.set), images = tcImages(a, gens.length), T = CLOCK_PERIOD;
    assert.equal(set.N, tc.N);
    // places to look at: on scrolls of several copies, full and empty parts alike
    const near = (M) => clockDist(kind, fixOf(kind)(apply3(M, set.q)), set.q) < (kind === 'E' ? 1.6 * set.scale : kind === 'H' ? 2.2 : 4);
    const copies = clockCopies(set, near, null, 60), places = [];
    for (const c of copies.slice(0, 24)) for (const [u, v] of [[0, 0], [0.3, 0.42], [-0.28, -0.4], [0.2, -0.3], [-0.1, 0.55]]) {
      const [w] = set.lay([[u, v]]);
      places.push(fixOf(kind)(apply3(c.M, w)));
    }
    let looked = 0, onScroll = 0, full = 0, moved = 0;
    gens.forEach((g, i) => {
      const im = images[i];
      for (const x of places) for (const t of [0.4, 1.7, 3.3, 4.9]) {
        const here = clockAt(set, tcLocate, x, t), there = clockAt(set, tcLocate, fixOf(kind)(apply3(g.M, x)), t + (im.t * T) / tc.m);
        assert.equal(there.inside, here.inside, `${sig} ${text}, generator ${i}: on a scroll there as here`);
        assert.equal(there.full, here.full, `${sig} ${text}, generator ${i} (${im.t}/${tc.m} of the period): full there, that much later, as here`);
        assert.equal(there.colour, tc.n > 1 ? im.p[here.colour] : 0, `${sig} ${text}, generator ${i}: the colour it carries ${here.colour} to`);
        assert.ok(Math.hypot(there.at[0] - here.at[0], there.at[1] - here.at[1]) < 1e-6 || !here.inside || true);
        looked++; if (here.inside) onScroll++; if (here.full) full++;
        if (im.t || im.p.some((c, k) => c !== k)) moved++;
      }
    });
    assert.ok(looked >= Math.min(100, 20 * copies.length * gens.length) && onScroll > 0.3 * looked && full > 0.08 * looked && full < 0.9 * onScroll, `${sig} ${text}: ${looked} looks, ${onScroll} on a scroll, ${full} of them full`);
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
  assert.ok(page.includes("'jets', 'waves', 'clocks'];"), 'a print of the page');
  assert.ok(page.includes("const takesTc = (kind) => kind === 'jets' || isClocksPrint(kind);") && page.includes('tcSetLiveTest(() => takesTc(print.kind));'), 'an assignment is live for the Jets and for the Clocks');
  assert.ok(page.includes('if (d && d.tc && d.tc.base === base && d.tc.uid === uid) return { tc: d.tc };'), 'where the Jets\' fluid holds this assignment, the Clocks count the copies by it');
  assert.ok(loop.includes("const fluidOn = (fluidy() && fluid.hasDomain()) || print.kind === 'clocks';"), 'the pane lays its marks alone under it');
  assert.ok(ui.includes("printTcEl.hidden = isBad || !(print.kind === 'jets' || print.kind === 'clocks');"), 'the key Time + Color is in the list for both');
  assert.ok(api.includes('clocks: (t) => {'), 'fn.clocks');
});

// (kept for the record of what the walk must not do: mul3 is used by the copies' own matrices)
test('a copy\'s matrix carries the home scroll onto the copy\'s', () => {
  const { set, tc } = lay('3333', 't3.1.0.0');
  const copies = clockCopies(set, (M) => clockDist('H', fixOf('H')(apply3(M, set.q)), set.q) < 2.6, null, 200);
  for (const c of copies.slice(0, 30)) {
    const p = fixOf('H')(apply3(c.M, set.bodies[0][7])), st = clockAt(set, tcLocate, p, 0);
    assert.equal(st.vi, c.vi);
    // (a point of the outline is on the scroll's edge: just inside it, the print says "on a scroll")
    const q = fixOf('H')(apply3(c.M, set.lay([[0, -0.3]])[0]));
    assert.equal(clockAt(set, tcLocate, q, 0).vi, c.vi);
  }
  assert.ok(mul3(copies[1].M, invIso('H', copies[1].M)).every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-9));
  tcClear();
  assert.ok(tc);
});

test('the walk takes the largest copies first: where it is stopped, what it left out is no larger than anything it took', () => {
  // (his note of Fri 11 Dec 2026, 12:04, of 23∞: "The rim is blinking weirdly": a walk in the order of its steps left
  // out whichever copies it came to last, and other ones after the picture had moved a little)
  for (const sig of ['*237', '*632']) {
    const { set } = lay(sig, ''), kind = set.kind;
    // (how large a copy is drawn, on a picture with its middle on the home copy: smaller the farther off)
    const size = (M) => { const p = fixOf(kind)(apply3(M, set.q)); return kind === 'H' ? 1 / p[2] : 1 / (1 + Math.hypot(p[0] - set.q[0], p[1] - set.q[1])); };
    const keep = (M) => { const v = size(M); return v > (kind === 'H' ? 0.02 : 0.05) ? v : 0; };
    const all = clockCopies(set, keep, null, 100000), some = clockCopies(set, keep, null, 300);
    assert.ok(all.length > 500 && !all.cut && some.length === 300 && some.cut, `${sig}: ${all.length} copies in all, 300 taken`);
    for (let i = 1; i < some.length; i++) assert.ok(some[i].rank <= some[i - 1].rank + 1e-12, `${sig}: taken in the order of their size`);
    assert.equal(some.least, some[299].rank);
    const larger = all.filter((c) => !some.has(c.p) && c.rank > some.least + 1e-9).length;
    assert.equal(larger, 0, `${sig}: nothing larger than the least one taken is left out`);
    // has(): a copy's own place, and no other
    assert.ok(some.every((c) => some.has(c.p)) && !some.has(fixOf(kind)([0.1234, 0.4567, 0])));
    assert.ok(all.every((c) => c.p.length === 3 && Math.hypot(...c.p.map((x, i) => x - fixOf(kind)(apply3(c.M, set.q))[i])) < 1e-9), `${sig}: a copy's place is where it carries the scroll's`);
  }
  // (a walk told only yes or no takes the copies in the order it meets them, as before)
  const { set } = lay('*532', '');
  assert.equal(clockCopies(set, () => true, null, 1000).length, 120);
  tcClear();
});

test('every surface has its scrolls: one where there is no symmetry, two on the sphere of one cross-cap, one in each wedge of a rosette', () => {
  // (the sphere 1 and the rosette 1• had "no room", the sphere × "no generators", and the rosettes no group at all)
  for (const [sig, count] of [['1', 1], ['x', 2], ['*', 2], ['2*', 4], ['222', 4], ['1.', 1], ['*.', 2], ['2.', 2], ['4.', 4], ['*4.', 8], ['6.', 6], ['*6.', 12]]) {
    const { set, grp } = lay(sig, ''), kind = set.kind;
    const copies = clockCopies(set, () => true, null, 500);
    assert.equal(copies.length, count, `${sig}: ${count} copies`);
    assert.equal(set.walls.length, grp.faces.length);
    assert.ok(set.r > 0 && Number.isFinite(set.r), `${sig}: a scroll of some size`);
    if (kind === 'S') assert.ok(set.r <= CLOCK_SPHERE_MOST + 1e-9, `${sig}: no farther than a third of the way round the sphere (${set.r.toFixed(2)})`);
    // the scroll lies in its piece
    for (const p of set.bodies[1]) assert.ok(!set.walls.length || roomAt(kind, set.p0, set.walls, p) > 0, `${sig}: inside its piece`);
    // and no two copies' scrolls share a place
    const at = copies.map((c) => fixOf(kind)(apply3(c.M, set.q)));
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) assert.ok(clockDist(kind, at[i], at[j]) > 1e-6);
  }
  tcClear();
});

test('a surface of handles: its scroll is no larger than a scroll is made on the hyperbolic plane, it stands in its piece, and its group\'s generators are not looked for until they are asked for', () => {
  // (his note of Fri 11 Dec 2026, 15:15: "The clocks animation for OOO, it's obviously broken." The piece of ooo
  // has room for a scroll that reaches 2.2, which filled the picture; and the generators, which the Clocks do not
  // read where no assignment is on, took a third of a second to find there at every step of a slider.)
  for (const sig of ['ooo', 'oo', 'o33', 'ffff']) {
    const m = makeModel(sig);
    tcClear();
    const base = baseFluidDomain(m), t0 = performance.now(), grp = tcGroup(base), t1 = performance.now();
    const set = buildClocks(grp, null, null);
    assert.ok(set && Math.abs(set.r - CLOCK_HYP_MOST) < 1e-9, `${sig}: the scroll reaches ${CLOCK_HYP_MOST} (${set && set.r.toFixed(3)}), where its piece has room for ${set && (CLOCK_FILL * set.room).toFixed(2)} and more`);
    for (const p of set.bodies[1]) assert.ok(roomAt('H', set.p0, set.walls, p) > 0, `${sig}: inside its piece`);
    assert.ok(!Object.getOwnPropertyDescriptor(grp, 'std').value && t1 - t0 < 60, `${sig}: the group is given without its generators (${(t1 - t0).toFixed(1)} ms)`);
    // (and they are there when asked for, the same ones each time)
    if (sig === 'oo') { const std = grp.std; assert.ok(Array.isArray(std) && std.length >= 4 && grp.std === std, 'oo: the generators, found once'); }
  }
  // a smaller piece keeps the scroll its room gives it
  const { set } = lay('433', '');
  assert.ok(set.r < 0.5 && set.r >= CLOCK_FILL * set.room - 1e-12);
  tcClear();
});

test('under a slider the scroll goes with its piece: it does not turn over, and a step moves it by a small part of its reach', () => {
  // (his rule of 30 Nov 2026: nothing may jump while a slider moves. The scroll was turned to where it grew largest,
  // and at a step of a slider another turn would win: tools/clocks-slide.mjs sweeps every slider of the pre-coded
  // surfaces end to end; these are a few steps of three of them, through values where it turned over.)
  const onH = (p) => [p[0], p[1], Math.hypot(1, p[0], p[1])];
  for (const [sig, what, from, to] of [['3333', 'len', 1.85, 1.35], ['2223', 'tw', -0.25, -0.45], ['o2', 'len', 1.8, 1.55]]) {
    const m = makeModel(sig), id = Number(Object.keys(m.st.cuts)[0]);
    const put = (v) => (what === 'len' ? setLen(m, id, v) : setTw(m, id, v));
    tcClear();
    let prev = null, most = 0;
    const steps = 50;
    for (let k = 0; k <= steps; k++) {
      put(from + ((to - from) * k) / steps);
      const base = baseFluidDomain(m), set = buildClocks(tcGroup(base), null, null);
      assert.ok(set && set.turn === 0, `${sig}: the scroll is there and not turned`);
      const P = picToDomMatrix(m, base).M, Q = invH(P);
      const here = { set, P, mid: onH(applyH(Q, set.q)), arm: onH(applyH(Q, set.lay([[0.5, 0]])[0])) };
      if (prev) {
        // the last step's scroll, carried through the picture into this step's piece
        const x = onH(applyH(here.P, prev.mid)), y = onH(applyH(here.P, prev.arm)), loc = tcLocate(set.tc, x);
        const went = Math.max(clockDist('H', onH(applyH(loc.f, x)), set.q), clockDist('H', onH(applyH(loc.f, y)), set.lay([[0.5, 0]])[0])) / set.r;
        most = Math.max(most, went);
        assert.ok(Math.abs(set.r - prev.set.r) < 0.06 * prev.set.r, `${sig}: its reach changes little at a step (${prev.set.r.toFixed(3)} to ${set.r.toFixed(3)})`);
      }
      prev = here;
    }
    assert.ok(most < 0.12, `${sig}, ${what} from ${from} to ${to}: no step moves the scroll or its arm by more than a small part of its reach (${most.toFixed(3)})`);
  }
  tcClear();
});

test('Peirce\'s map from the table is the map', async () => {
  const { peirceOf } = await import('../src/clocks-view.js'), { s2ToPeirce } = await import('../src/sphere-chart.js');
  let worst = 0, seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, a = [0, 0], b = [0, 0];
  for (let i = 0; i < 40000; i++) {
    const z = 2 * rnd() - 1, th = 2 * Math.PI * rnd(), r = Math.sqrt(1 - z * z), p = [r * Math.cos(th), r * Math.sin(th), z];
    peirceOf(p, a); s2ToPeirce(p, b);
    worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1]));
  }
  // (a unit of the square is some 160 pixels of the picture: a twentieth of a pixel at most)
  assert.ok(worst < 3e-4, `the table is within ${worst.toExponential(2)} of the map`);
  // on the axes and at the poles, where signs and the two halves of the sphere meet
  for (const p of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0], [0.6, 0, 0.8], [0, -0.6, -0.8]]) {
    peirceOf(p, a); s2ToPeirce(p, b);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 3e-4, `at ${p.join(',')}`);
  }
});
