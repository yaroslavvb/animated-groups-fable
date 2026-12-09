// one-scale.test.js — the Multiscale box (his note of Tue 8 Dec 2026: "Currently it's multiscale ... get a checkbox
// next "viscosity setting" that's enabled by default ... when I uncheck the checkbox it uses a single scale, and when
// I zoom in, instead of adding more turbulence, I just get nice flowing lines"): what one scale runs on, how the page
// is wired for it, and what an address says of it. What the windows do with it is in the three fluid-*zoom-gl tests.
// His note of the same day, 22:39: "make "not multiscale" the default". The page opens at one scale, its box
// unticked, and an address says multi=1 while the box is ticked.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ONE_SCALE, MULTISCALE_DEFAULT } from '../src/fluid-quality.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('one scale runs on a gentler pull to the parent\'s ink, the parent\'s ink read smooth, and its flow as a mean', () => {
  assert.ok(Object.isFrozen(ONE_SCALE));
  // (the eddies' windows pull at 0.85 a second on a flat and a hyperbolic surface, 2.6 on a sphere)
  assert.ok(ONE_SCALE.anchorRate > 0 && ONE_SCALE.anchorRate < 0.85, `a pull, and a gentler one: ${ONE_SCALE.anchorRate}`);
  // (some pull is needed: the seep that fills bare ground is laid in the parent alone, and reaches a window only so)
  assert.ok(1 / ONE_SCALE.anchorRate <= 5, 'what the parent alone is given reaches the window within five seconds');
  assert.equal(ONE_SCALE.parentCrisp, 0, 'no sharpening of the parent\'s ink: its ripple is what a smooth flow draws into stripes');
  assert.ok(ONE_SCALE.velBox > 0 && ONE_SCALE.velBox <= 1.5, 'the flow as the mean over about one parent cell');
});

test('the three windows take all their one-scale numbers from fluid-quality.js', () => {
  for (const f of ['src/fluid-zoom-gl.js', 'src/fluid-hyp-zoom-gl.js', 'src/fluid-sphere-zoom-gl.js']) {
    const src = read(f);
    assert.match(src, /import \{[^}]*\bONE_SCALE\b[^}]*\} from '\.\/fluid-quality\.js';/, `${f} imports ONE_SCALE`);
    assert.match(src, /let multiscale = true;/, `${f}: a window is multiscale until told`);
    assert.match(src, /if \(typeof t\.multiscale === 'boolean'\) multiscale = t\.multiscale;/, `${f}: setTuning takes the choice`);
    assert.match(src, /ONE_SCALE\.anchorRate/, `${f}: the pull`);
    assert.match(src, /ONE_SCALE\.velBox/, `${f}: the mean`);
    assert.match(src, /uniform float uAnchorRate;/, `${f}: the pull is a number handed to the shader, not written in it`);
    assert.doesNotMatch(src, /max\((0\.85|2\.6) \* uDt, uDyeLock\)/, `${f}: no pull written into a shader`);
  }
});

test('the page has the Multiscale box above the Viscosity line, not ticked, and wires it to the fluid, the address and the keyboard', () => {
  const html = read('src/page.template.html'), css = read('src/page.css'), js = ['src/page.js', 'src/page-ui-input.js', 'src/page-api.js'].map(read).join('\n'), loop = read('src/fluid-loop.js');
  assert.equal(MULTISCALE_DEFAULT, false, 'the page opens at one scale');
  assert.match(html, /<label class="print-multi" id="print-multi"[^>]*hidden>\s*<input type="checkbox" id="multi-check">\s*<span class="print-multi-lab">Multiscale<\/span>/, 'the box as the page is written: not ticked');
  const at = (s) => html.indexOf(s);
  assert.ok(at('id="print-multi"') > at('data-print="pebbles"'), 'after the prints');
  assert.ok(at('id="print-multi"') < at('id="print-visc"'), 'and above the Viscosity line, which stays the list\'s last');
  assert.match(html.slice(at('id="print-visc"')), /^[\s\S]*?<\/div>\s*<\/div>/, 'the Viscosity line closes the list');
  assert.match(css, /\.print-multi\s*\{/);
  assert.match(css, /\.print-multi\[hidden\] \{ display: none; \}/);
  assert.match(css, /\.print-menu\.tuning \.print-opt, \.print-menu\.tuning \.print-multi \{ visibility: hidden; \}/, 'out of the way with the prints while the slider is held');
  assert.match(css, /@media \(pointer: coarse\) \{ \.print-multi \{ min-height: 44px;/, 'as high as a finger needs');
  // the page: state, fluid, address, the list's own round
  assert.ok(js.includes("typeof fluid.setMultiscale === 'function'"));
  assert.ok(js.includes("typeof fluid.getMultiscale === 'function'"));
  assert.ok(js.includes('jetsMultiscale: getMultiscale(),'));
  assert.ok(js.includes("setMultiscale(typeof look.multi === 'boolean' ? look.multi : MULTISCALE_DEFAULT, { syncAddr: false })"), 'an address that says nothing of it opens as the page does');
  assert.ok(js.includes('let jetsMultiscale = MULTISCALE_DEFAULT;'));
  assert.ok(js.includes("multiscale: (on) => (on === undefined ? getMultiscale() : setMultiscale(on)),"), 'fn.fluid.multiscale');
  assert.ok(js.includes("printMultiEl.hidden = isBad || print.kind !== 'jets';"), 'the box is the Jets\', as the slider is');
  assert.ok(js.includes('...(multiStop ? [multiCheckEl] : []), ...(viscStop() ? [viscRangeEl] : [])'), 'the keyboard: the prints, the box, the slider');
  assert.ok(js.includes("multiCheckEl.addEventListener('change'"));
  // the loop hands it on with every tuning it gives the fluid
  assert.ok(loop.includes('let jetsMultiscale = MULTISCALE_DEFAULT;'));
  assert.ok(loop.includes("jetsMultiscale = typeof on === 'boolean' ? on : MULTISCALE_DEFAULT;"), 'told nothing, the loop is as the page opens');
  assert.equal((loop.match(/multiscale: jetsMultiscale/g) || []).length, 4, 'the Jets\' engine twice (a rosette, any other), the Fluid print, the state');
  assert.doesNotMatch(loop, /setTuning\([^)]*\{ viscosity: jetsViscosity \}\)/, 'no tuning leaves the choice out');
});

test('an address says multi=1 while the Jets\' box is ticked, and nothing of it at one scale, as the page opens', () => {
  const m = makeModel(parseSignature('3333'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const base = {
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane',
    opensIn: () => 'plane', simple: false, print: { kind: 'jets', theta: [0, 0, 0, 0] }, defaultPrintOf: () => 'jets', marksOn: false, marksDefault: false,
    jetsLook: 'glow', jetsViscosity: 0.5, jetsMultiscale: true, patZoom: 1, stageView: { az: 0, el: 0, zoom: 1, roll: 0 }, eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', hasWorkEl: true, decomposing: false, aboutToken: '', toyAsked: false, toy: false,
    zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  };
  const has = (a) => /(^|&)multi=/.test(a);
  assert.equal(has(fullAddress({ ...base, jetsMultiscale: false })), false, 'one scale, as the page opens: not said');
  assert.equal(has(fullAddress({ ...base, jetsMultiscale: undefined })), false, 'not known: not said');
  const many = fullAddress(base);
  assert.match(many, /(^|&)multi=1(&|$)/, `the box ticked is said: ${many}`);
  assert.equal(has(fullAddress({ ...base, print: { kind: 'chain', theta: [0, 0, 0, 0] } })), false, 'another print says nothing of it');
  // it stands with the viscosity, after the print
  const both = fullAddress({ ...base, jetsViscosity: 0.25 });
  assert.match(both, /print=jets&visc=0\.25&multi=1/);

  const opts = { prints: ['jets', 'chain'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', clampPatZoom: (z) => z, defaultTabOf: () => 'pattern' };
  assert.equal(lookOf('#k=3333&print=jets', m, opts).multi, null, 'an address that says nothing');
  assert.equal(lookOf('#k=3333&print=jets&multi=0', m, opts).multi, false);
  assert.equal(lookOf('#k=3333&print=jets&multi=1', m, opts).multi, true);
  assert.equal(lookOf('#' + many, m, opts).multi, true, 'what the page writes, it reads');
  // (an address of the afternoon of Tue 8 Dec 2026, when the page opened multiscale and said multi=0: read as it was meant)
  assert.equal(lookOf('#k=3333&p=01a.a23&c=1.3_0_0&print=jets&multi=0&z=4', m, opts).multi, false);
});
