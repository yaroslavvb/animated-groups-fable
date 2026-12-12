// "Time + Color": the card's own words and readings (tc-ui.js), what a generator does as shapes over the picture
// (tc-over.js), the outline of a surface's piece (tc-group.js), and how the page is wired for the card.
//
// His words (Thu 10 Dec 2026): "replace multiscale checkbox (shoudl be fixed to off by default) by new control which
// allows me to specify coloring of the group ... When I click Time + Color, I have a dialog with two tabs ... Time,
// and another one called Color ... for each generator, I specify an offset ... a checkbox which unlocks generic color
// permutations ... a selector which lets me select the minimal generator set ... Hovering over the generator should
// help me visualize what the generator is doing geometrically."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { fracText, genLabel, setLabel, parseCycles, tcSummary, inkCss } from '../src/tc-ui.js';
import { tcGenShapes, motionSteps } from '../src/tc-over.js';
import { tcGroup, tcGenSets } from '../src/tc-kernel.js';
import { tcClear } from '../src/tc-store.js';
import { baseFluidDomain } from '../src/fluid-domain.js';
import { apply3, describeIso, dirichletCell, cellOutline, cellPoint, moveOf } from '../src/tc-group.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const fixOf = (kind) => (kind === 'H' ? (x) => [x[0], x[1], Math.hypot(1, x[0], x[1])]
  : kind === 'S' ? (x) => { const l = Math.hypot(x[0], x[1], x[2]) || 1; return [x[0] / l, x[1] / l, x[2] / l]; } : (x) => [x[0], x[1], 1]);
const gapOf = (kind, a, b) => (kind === 'H' ? Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]))
  : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) : Math.hypot(a[0] - b[0], a[1] - b[1]));

/** The group of the surface `sig` as the card has it: { kind, grp, sets }. */
function groupOf(sig) {
  tcClear();
  const base = baseFluidDomain(makeModel(sig)), grp = tcGroup(base);
  return { kind: grp.kind, grp, sets: tcGenSets(base) };
}

test('an offset in time is said as a part of the period', () => {
  assert.equal(fracText(0, 3), '0');
  assert.equal(fracText(1, 2), '½');
  assert.equal(fracText(2, 4), '½', 'in lowest terms');
  assert.equal(fracText(2, 3), '⅔');
  assert.equal(fracText(5, 12), '5/12', 'no single sign for it: written out');
  assert.equal(fracText(9, 12), '¾');
});

test('a generator and a set of generators in a few words', () => {
  const s632 = groupOf('*632').sets;
  assert.deepEqual(s632.map(setLabel), ['3 mirrors', 'mirror + 6-fold rotation'], '∗632: its three mirrors, or a mirror and a sixth of a turn');
  assert.deepEqual(s632[0].map((g) => g.name), ['a', 'b', 'c']);
  const s2223 = groupOf('2223').sets;
  assert.equal(setLabel(s2223[0]), '3-fold rotation + two 2-fold rotations', 'a count before a number is said in a word');
  assert.equal(setLabel(groupOf('o').sets[0]), '2 translations');
  assert.equal(setLabel(groupOf('xx').sets[0]), '2 glide reflections');
  assert.equal(genLabel({ type: 'roto', antipodal: true }), 'point reflection');
  assert.equal(genLabel({ type: 'roto', order: 4 }), '4-fold rotoreflection');
  assert.equal(genLabel({ type: 'turn' }), 'rotation');
});

test('a permutation typed in cycles', () => {
  assert.deepEqual(parseCycles('(1 2)(3 4 5)', 5), [1, 0, 3, 4, 2]);
  assert.deepEqual(parseCycles('(12)(345)', 5), [1, 0, 3, 4, 2], 'digits run together, where there are at most nine colours');
  assert.deepEqual(parseCycles('(1,3)', 3), [2, 1, 0]);
  assert.deepEqual(parseCycles('e', 3), [0, 1, 2]);
  assert.deepEqual(parseCycles('', 2), [0, 1]);
  assert.deepEqual(parseCycles(' ( 2 3 ) ', 3), [0, 2, 1]);
  assert.equal(parseCycles('(1 6)', 5), null, 'a colour that is not there');
  assert.equal(parseCycles('(1 2', 3), null);
  assert.equal(parseCycles('(1 2)(2 3)', 3), null, 'a colour in two cycles');
  assert.equal(parseCycles('1 2', 3), null);
});

test('what the key in the list of prints says of the assignment that is on', () => {
  const a = { sig: 'E|*632', set: 0, n: 2, generic: false, col: [1, 0, 1], perms: [], m: 1, time: [] };
  assert.equal(tcSummary(a), '2 colors');
  assert.equal(tcSummary({ ...a, m: 2, time: [0, 1, 0] }), '2 colors · period ÷ 2');
  assert.equal(tcSummary({ ...a, col: [0, 0, 0], m: 3, time: [1, 0, 2] }), 'period ÷ 3');
  assert.equal(tcSummary({ ...a, col: [0, 0, 0] }), '', 'colours that no generator moves are no colouring');
  assert.equal(tcSummary({ ...a, sig: '' }), '');
  assert.match(inkCss(2, 0), /^rgb\(\d+,\d+,\d+\)$/);
  assert.notEqual(inkCss(2, 0), inkCss(2, 1));
});

test('the outline of a surface\'s piece: every point of it as near to a copy of the piece\'s own point as to that point', () => {
  for (const sig of ['*632', '2222', 'o', '*532', '532', '*237', '2223']) {
    const { kind, grp } = groupOf(sig), fix = fixOf(kind);
    const cell = cellOutline(kind, grp.p0, grp.faces, 6);
    assert.ok(cell && cell.pts.length >= 3 * 6, `${sig}: an outline (${cell && cell.pts.length} points)`);
    const copies = grp.faces.map((M) => fix(apply3(M, grp.p0)));
    let worst = 0;
    for (const x of cell.pts) {
      const own = gapOf(kind, x, grp.p0), next = Math.min(...copies.map((c) => gapOf(kind, x, c)));
      worst = Math.max(worst, Math.abs(own - next));
      assert.ok(next > own - 1e-6, `${sig}: no copy is nearer than the piece's own point`);
    }
    assert.ok(worst < 1e-6, `${sig}: the outline runs where a copy is as near (${worst.toExponential(1)})`);
    assert.equal(cell.flag.length, 3, 'a mark of three points, not its own mirror image');
    for (const x of cell.flag) assert.ok(Math.min(...copies.map((c) => gapOf(kind, x, c))) > gapOf(kind, x, grp.p0), `${sig}: the mark lies inside the piece`);
    const c = dirichletCell(kind, grp.p0, grp.faces);
    assert.ok(c.poly.length >= 3);
    assert.ok(gapOf(kind, fix(cellPoint(kind, grp.p0, c, [0, 0])), grp.p0) < 1e-9, 'the chart is centred on the piece\'s own point');
  }
});

test('what a generator does, as shapes: the piece\'s copy is its image, and the way of its point ends on the point\'s copy', () => {
  for (const sig of ['*632', 'xx', 'o', '22x', '3*3', '*532', '532', '2*3', '*237', '2223', 'o2']) {
    const { kind, grp, sets } = groupOf(sig), fix = fixOf(kind);
    // (on the hyperboloid a point's distance from itself is the root of the rounding: a far point is told from itself by 1e-6)
    const tol = kind === 'E' ? 1e-7 * grp.scale : kind === 'H' ? 2e-5 : 1e-7;
    for (const set of sets) for (const g of set) {
      const sh = tcGenShapes(kind, grp.p0, grp.faces, g.M), label = `${sig} ${g.what.type}`;
      assert.ok(sh, `${label}: shapes`);
      assert.equal(sh.image.length, sh.home.length);
      sh.home.forEach((x, i) => assert.ok(gapOf(kind, fix(apply3(g.M, x)), sh.image[i]) < tol, `${label}: the copy is the image, point by point`));
      sh.flag.forEach((x, i) => assert.ok(gapOf(kind, fix(apply3(g.M, x)), sh.flagImage[i]) < tol, `${label}: and so is its mark`));
      const to = fix(apply3(g.M, grp.p0)), way = sh.hop ? sh.path.concat(sh.hop) : sh.path;
      assert.ok(gapOf(kind, sh.to, to) < tol);
      assert.ok(gapOf(kind, way[0], grp.p0) < tol, `${label}: the way begins on the piece's own point`);
      assert.ok(gapOf(kind, way[way.length - 1], to) < (kind === 'E' ? 1e-6 * grp.scale : kind === 'H' ? 1e-4 : 1e-6), `${label}: and ends on its copy`);
      const flips = !!describeIso(kind, g.M).flip;
      assert.equal(!!sh.hop, flips, `${label}: a hop across a mirror exactly where the motion turns the surface over`);
      if (g.what.type === 'mirror') {
        assert.equal(sh.path.length, 1, 'a mirror: no turn and no slide before the hop');
        assert.ok(sh.line && sh.line.length > 2 && !sh.dashed, 'its line, drawn whole');
        // (the line is the mirror: its points stay)
        for (const x of sh.line.filter((_, i) => i % 12 === 0)) assert.ok(moveOf(kind, g.M, fix(x)) < 1e-6 * (kind === 'E' ? grp.scale : 1) * (1 + (kind === 'H' ? x[2] : 0)), `${label}: the line stays`);
      }
      if (g.what.type === 'turn') {
        assert.ok(sh.centre && moveOf(kind, g.M, sh.centre) < 1e-6 * (kind === 'E' ? grp.scale : 1), `${label}: the centre stays`);
        assert.ok(!sh.line && !sh.hop);
        // (the way is an arc round the centre: every point of it as far from the centre)
        const r0 = gapOf(kind, sh.path[0], sh.centre);
        for (const x of sh.path) assert.ok(Math.abs(gapOf(kind, x, sh.centre) - r0) < 1e-6 * (kind === 'E' ? grp.scale : 1), `${label}: an arc`);
      }
      if (g.what.type === 'glide') assert.ok(sh.dashed && sh.line && sh.path.length > 1 && sh.hop, `${label}: the slide along the line, then the hop across it`);
      if (g.what.type === 'slide') assert.ok(sh.line && sh.path.length > 1 && !sh.hop);
    }
  }
});

test('a motion in two steps: the part a hand could make, then a mirror', () => {
  const { kind, grp, sets } = groupOf('xx'), g = sets[0][0];
  const st = motionSteps(kind, g.M, grp.p0);
  assert.equal(st.what.type, 'glide');
  assert.ok(st.flips);
  const half = st.part(0.5)(grp.p0), whole = st.part(1)(grp.p0);
  assert.ok(Math.abs(Math.hypot(half[0] - grp.p0[0], half[1] - grp.p0[1]) * 2 - Math.hypot(whole[0] - grp.p0[0], whole[1] - grp.p0[1])) < 1e-9, 'half of the slide is half as far');
});

test('the page: the key in the list of prints, the card, the canvas over the picture, and no Multiscale box', () => {
  const html = read('src/page.template.html'), css = read('src/page.css'), page = read('src/page.js'), ui = read('src/page-ui-input.js');
  assert.doesNotMatch(html, /print-multi|multi-check|Multiscale/, 'the Multiscale box is gone from the page');
  assert.match(html, /<button class="print-tc" type="button" id="print-tc" role="menuitem" aria-haspopup="dialog" aria-expanded="false" aria-controls="tc-pop"[^>]*hidden>/);
  // (the words are there for a reader of the screen, and a clock and three colours stand for them: his note of Fri
  //  11 Dec 2026, 11:42, "Replace the time plus color and viscosity words with appropriate icons in the jets selector")
  assert.match(html, /<span class="print-tc-ico" aria-hidden="true">(<svg[^>]*>.*?<\/svg>){3}<\/span><span class="print-tc-lab jsr">Time \+ Color<\/span>/);
  assert.match(html, /<label class="print-visc-lab" for="visc-range" title="Viscosity"><svg class="print-visc-ico"[^>]*>.*?<\/svg><span class="jsr">Viscosity<\/span><\/label>/);
  const at = (s) => html.indexOf(s);
  assert.ok(at('id="print-tc"') > at('data-print="pebbles"'), 'after the prints');
  assert.ok(at('id="print-tc"') < at('id="print-visc"'), 'and above the Viscosity line: where the box was');
  assert.match(html, /<canvas id="tc-over" class="tc-over" aria-hidden="true" hidden><\/canvas>/, 'the canvas a generator is drawn on');
  assert.ok(at('id="tc-over"') > at('id="c2"'), 'over the pattern');
  assert.match(html, /<div class="tc-pop" id="tc-pop" role="dialog" aria-label="Time \+ Color" hidden><\/div>/, 'the card, empty until it is opened');
  assert.match(css, /\.print-tc\[hidden\] \{ display: none; \}/);
  assert.match(css, /\.print-menu\.tuning \.print-opt, \.print-menu\.tuning \.print-tc \{ visibility: hidden; \}/, 'out of the way with the prints while the slider is held');
  assert.match(css, /\.tc-over \{[^}]*pointer-events: none;/, 'the drawing takes no touch from the picture under it');
  assert.match(css, /\.tc-pop\[hidden\] \{ display: none; \}/);
  assert.match(css, /@media \(max-width: 700px\) \{ \.tc-pop \{[^}]*bottom:/, 'a sheet at the foot of a phone');
  // the list of prints: the key is the Jets' and the Clocks' own, opens the card, and is a stop of the keyboard's round
  assert.ok(ui.includes("printTcEl.hidden = isBad || !(print.kind === 'jets' || print.kind === 'clocks');"));
  assert.ok(ui.includes("closest('#print-tc')) { closePrintMenu(false); if (deps.openTimeColor) deps.openTimeColor(); return; }"));
  assert.ok(ui.includes('...(tcStop ? [printTcEl] : []), ...(viscStop() ? [viscRangeEl] : [])'), 'the keyboard: the prints, the key, the slider');
  assert.ok(ui.includes("deps.isTimeColorOpen() ) { deps.closeTimeColor();") || ui.includes('deps.isTimeColorOpen()) { deps.closeTimeColor();'), 'Escape closes the card from outside it');
  // the page: the store's listener, the card, the overlay
  assert.ok(page.includes('tcSetLiveTest(() => takesTc(print.kind));') && page.includes("const takesTc = (kind) => kind === 'jets' || isClocksPrint(kind);"), 'an assignment is looked at under the Jets and under the Clocks');
  assert.ok(page.includes('const tcOverlay = createTcOverlay({'));
  assert.ok(page.includes('const tcDialog = createTcDialog({'));
  assert.ok(page.includes('openTimeColor: () => tcDialog.open(),'));
  assert.ok(page.includes('if (!takesTc(print.kind)) tcDialog.close(false);'), 'another print: the card closes');
  assert.ok(page.includes('if (!(how && how.rewrite) && fluid && fluidy()) { fluid.markDirty(); dirty2 = true; }'), 'the same assignment said anew is no change of the picture');
});

test('an address says tc= while an assignment is on under the Jets, and reads it back', () => {
  const m = makeModel(parseSignature('3333'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const base = {
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane',
    opensIn: () => 'plane', simple: false, print: { kind: 'jets', theta: [0, 0, 0, 0] }, defaultPrintOf: () => 'jets', marksOn: false, marksDefault: false,
    jetsLook: 'glow', jetsViscosity: 0.5, tc: 'g1_c3.1.0_t2.1.1', patZoom: 1, stageView: { az: 0, el: 0, zoom: 1, roll: 0 }, eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', hasWorkEl: true, decomposing: false, aboutToken: '', toyAsked: false, toy: false,
    zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  };
  const has = (a) => /(^|&)tc=/.test(a);
  const on = fullAddress(base);
  assert.match(on, /(^|&)tc=g1_c3\.1\.0_t2\.1\.1(&|$)/, `said: ${on}`);
  assert.equal(has(fullAddress({ ...base, tc: '' })), false, 'nothing on: not said');
  assert.equal(has(fullAddress({ ...base, tc: undefined })), false);
  assert.equal(has(fullAddress({ ...base, print: { kind: 'chain', theta: [0, 0, 0, 0] } })), false, 'another print says nothing of it');
  assert.match(fullAddress({ ...base, jetsViscosity: 0.25 }), /print=jets&visc=0\.25&tc=g1_c3\.1\.0_t2\.1\.1/, 'after the viscosity');
  // (only letters, digits, the dot and the underline: what an address inside a frame may carry)
  assert.match(base.tc, /^[a-z0-9._]+$/);

  const opts = { prints: ['jets', 'chain'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', clampPatZoom: (z) => z, defaultTabOf: () => 'pattern' };
  assert.equal(lookOf('#k=3333&print=jets', m, opts).tc, '', 'an address that says nothing');
  assert.equal(lookOf('#' + on, m, opts).tc, 'g1_c3.1.0_t2.1.1', 'what the page writes, it reads');
  assert.equal(lookOf('#k=3333&print=jets&tc=p3.102.012', m, opts).tc, 'p3.102.012');
  assert.equal(lookOf('#k=3333&print=jets&tc=<script>', m, opts).tc, '', 'anything else is not read');
  // (Multiscale has no place in an address since the box went: it is neither written nor read)
  assert.equal(/(^|&)multi=/.test(fullAddress({ ...base, jetsMultiscale: true })), false);
  assert.equal(lookOf('#k=3333&print=jets&multi=1', m, opts).multi, undefined);
});

// His note of Fri 11 Dec 2026, 11:36 ("if a period has no possible settings, gray it out"), with rule 6 of
// DESIGN_PRINCIPLES.md, "No dead press": a gray count sets nothing, hears a press and says why in a few words.
test('a gray count of the card hears a press: aria-disabled and never disabled, with its reason in a few words', () => {
  const src = read('src/tc-ui.js'), css = read('src/page.css');
  assert.match(src, /\$\{why \? ' aria-disabled="true" data-none="1"' : ''\}/, 'gray by aria-disabled, and marked');
  assert.match(src, /\$\{disabled \? ' disabled' : ''\}/, 'disabled only where the whole row is');
  assert.match(src, /No offsets in \$\{partWord\(x\)\} of the period on this surface/, 'the reason, in the words of the chips that can be pressed');
  assert.match(src, /t\.dataset\.none === '1' && t\.getAttribute\('aria-disabled'\) === 'true'[\s\S]{0,400}tellNoop\('tc-' \+ t\.dataset\.act, 'none'\)/, 'the press is told why, and recorded as one that changed nothing');
  assert.match(src, /else if \(whyNot\) note = whyNot \+ '\.'/, 'in the card\'s own line');
  assert.match(src, /filter\(\(b\) => !b\.disabled && b\.getAttribute\('aria-disabled'\) !== 'true'\)/, 'the arrow keys step over it');
  assert.match(css, /\.tc-chip:disabled, \.tc-chip\[aria-disabled="true"\] \{ opacity: 0\.45; cursor: default; \}/, 'and it looks as a chip that cannot be pressed looks');
});

// His answers of Fri 11 Dec 2026, typed in the session, to what was his to judge: "1. I like the icons 2. yes" (the
// second: what a gray count of the card says at a press, and for how long). Approved is pinned (DESIGN_PRINCIPLES.md,
// rule 11): these are the drawings and the words as he saw them, and a change to either fails here first.
test('approved on Fri 11 Dec 2026: the drawings for Time + Color and Viscosity, and what a gray count says, as he saw them', () => {
  const html = read('src/page.template.html'), src = read('src/tc-ui.js');
  assert.ok(html.includes('<span class="print-tc-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="19" height="19" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.2V12l3.2 2"/></svg><svg class="print-tc-plus" viewBox="0 0 10 10" width="8" height="8" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 1.5v7M1.5 5h7"/></svg><svg viewBox="0 0 24 24" width="19" height="19" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8.2" r="4.9"/><circle cx="7.9" cy="15.2" r="4.9"/><circle cx="16.1" cy="15.2" r="4.9"/></svg></span>'), 'a clock, a small plus and three circles for Time + Color, exactly');
  assert.ok(html.includes('<svg class="print-visc-ico" viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2c3.4 4.3 6.2 7.5 6.2 11.3a6.2 6.2 0 0 1-12.4 0c0-3.8 2.8-7 6.2-11.3z"/><path d="M9.3 15.2a2.9 2.9 0 0 0 2.3 2.6"/></svg>'), 'a drop for Viscosity, exactly');
  assert.match(src, /const PART_WORDS = \{ 2: 'halves', 3: 'thirds', 4: 'quarters', 5: 'fifths', 6: 'sixths', 8: 'eighths', 12: 'twelfths' \};/);
  assert.match(src, /`No offsets in \$\{partWord\(x\)\} of the period on this surface`/, '"No offsets in thirds of the period on this surface."');
  assert.match(src, /else if \(whyNot\) note = whyNot \+ '\.';/, 'in the card\'s own line, with a full stop');
  assert.match(src, /const WHY_MS = 2600;/, 'for 2.6 s');
});
