#!/usr/bin/env node
// check.mjs — the lab in a real browser, with the clock taken by hand.
//
//   node tools/check.mjs [url] [--shots dir] [--headed]
//
// Default url: the built site/index.html. Playwright comes from the Codex runtime (PLAYWRIGHT_MODULE overrides);
// the browser is the system's Google Chrome (BROWSER=webkit uses Playwright's WebKit where it is installed).
//
// What is held:
//   - the page starts with no error, every pane draws, the page's shader is found and the dither program links;
//   - with nothing moving every technique gives the sharp picture exactly;
//   - the three ways of making shutter blur agree: 32 pictures averaged (which knows nothing of the lab's
//     shortcuts), one picture smeared along the motion, and grain (once the grain is averaged over a few pixels);
//     this is the test of every sign and order of composition in lie.js and the shaders, for spin, slide and both;
//   - a re-posed frame is the frame that would have been shaded;
//   - "blur where: above N px" leaves a slow picture untouched;
//   - the same for the shutters of two frames (a box and a tent);
//   - the Weave in the plane: the same agreements. There a fast slide moves the print by tens of pixels a frame, so
//     32 even moments leave 32 copies (a comb a few pixels wide: what an accumulation of pictures does, and worth
//     seeing in the lab); pictures are compared after a 7 x 7 average, which the comb does not survive. The bands'
//     edges softened by rule have no moments at all and are held to both sampled pictures; and they are held to
//     what the theory says of a print that repeats: slid by a whole step a frame, a one-frame shutter leaves
//     nothing of the bands it crosses, and by half a step a two-frame shutter leaves nothing where one frame
//     leaves a good deal;
//   - loading another pattern leaves the canvas the size the layout gave it (the page's renderer resizes it).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? (args.splice(i, 2)[1] || '') : null; };
const shots = flag('--shots');
const headed = args.includes('--headed') ? (args.splice(args.indexOf('--headed'), 1), true) : false;
const url = args[0] || pathToFileURL(path.join(ROOT, 'site/index.html')).href;

const pwPath = process.env.PLAYWRIGHT_MODULE || path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs');
const pw = await import(pathToFileURL(pwPath).href);
const useWebkit = process.env.BROWSER === 'webkit';
const browser = useWebkit
  ? await pw.webkit.launch()
  : await pw.chromium.launch({ headless: !headed, executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 2000 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

let failed = 0, passed = 0;
const ok = (cond, what, detail = '') => { if (cond) { passed++; console.log(`  ok    ${what}${detail ? '  ' + detail : ''}`); } else { failed++; console.log(`  FAIL  ${what}${detail ? '  ' + detail : ''}`); } };
const f = (x) => (typeof x === 'number' ? x.toFixed(3) : String(x));
const shot = async (name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, name + '.png') }); } };

await page.goto(url);
await page.waitForFunction(() => window.__lab && window.__lab.ready(), null, { timeout: 30000 }).catch(() => {});
const started = await page.evaluate(() => !!(window.__lab && window.__lab.ready()));
ok(started, 'the lab starts and every pane draws');
if (!started) { console.log(errors.join('\n')); await browser.close(); process.exit(1); }

// ---- the real clock for a moment: what the browser gives
await page.waitForTimeout(1500);
const live = await page.evaluate(() => window.__lab.info());
console.log(`  (this browser: ${live.hz.toFixed(1)} Hz, ${live.late} late refreshes in the first second and a half; half-float mean: ${live.floatMean})`);
ok(live.dither, 'the dither program is made from the page\'s own shader', live.ditherWhy);
await shot('live');

// ---- the clock by hand
const run = (fn, arg) => page.evaluate(fn, arg);
const setup = async (patch, ticks = 12) => run(({ patch, ticks }) => { const L = window.__lab; L.manual(120); L.set(patch); L.ticks(ticks); return L.info(); }, { patch, ticks });
const SIX = [['base', 'sharp'], ['base', 'acc32'], ['base', 'flow'], ['base', 'dither4'], ['base', 'acc8'], ['base', 'trail']];

console.log('nothing moving');
let info = await setup({ motion: 'hand', count: 6, panes: SIX, res: 'full', sh: '1', gate: 0, scene: '3333', look: 'page' });
ok(info.panes.every((p) => p.visible), 'all six panes are in sight', info.panes.map((p) => p.visible).join(','));
for (const [j, name] of [[1, '32 pictures'], [2, 'smear'], [3, 'grain'], [4, '8 pictures'], [5, 'trail']]) {
  const d = await run((j) => window.__lab.diff(0, j), j);
  ok(d.max <= 1, `${name}: the sharp picture, to the last bit`, `largest difference ${f(d.max)}`);
}
const still = await run(() => window.__lab.detail(0));
ok(still.alpha > 150 && still.detail > 0.5, 'the pattern is there', `mean alpha ${f(still.alpha)}, detail ${f(still.detail)}`);

for (const [motion, turns, slide] of [['spin', 1.2, 0], ['slide', 0, 6], ['both', 0.7, 5], ['spin', 3, 0], ['slide', 0, 20]]) {
  console.log(`${motion}: ${turns} turns a second, slide ${slide}`);
  info = await setup({ motion, turns, slide, count: 6, panes: SIX, res: 'full', sh: '1', gate: 0, scene: '3333', look: 'page' });
  const sharp = await run(() => window.__lab.diff(0, 1));
  const smear = await run(() => window.__lab.diff(1, 2));
  const grain = await run(() => window.__lab.diff(1, 3, { blurPx: 3 }));
  const eight = await run(() => window.__lab.diff(1, 4));
  const dSharp = await run(() => window.__lab.detail(0)), dBlur = await run(() => window.__lab.detail(1)), dSmear = await run(() => window.__lab.detail(2));
  ok(sharp.mean > 4 * smear.mean && sharp.mean > 2, 'the blur is a real change', `sharp vs 32 pictures: mean ${f(sharp.mean)}`);
  ok(smear.mean < 1.6 && smear.over < 0.004, 'one picture smeared along the motion = 32 pictures averaged', `mean ${f(smear.mean)}, largest ${f(smear.max)}, ${(100 * smear.over).toFixed(2)} % of values off by more than 24`);
  ok(grain.mean < 2.2, 'grain, averaged over 7 x 7 pixels = 32 pictures averaged', `mean ${f(grain.mean)}`);
  // 8 pictures are 8 copies once a frame moves the picture by more than 8 line widths: held only after a 7 x 7 average
  const eightB = await run(() => window.__lab.diff(1, 4, { blurPx: 3 }));
  ok(eightB.mean < 4, '8 pictures against 32, averaged over 7 x 7 pixels', `mean ${f(eightB.mean)} (pixel for pixel: ${f(eight.mean)})`);
  ok(dBlur.detail < dSharp.detail && Math.abs(dSmear.detail - dBlur.detail) < 0.35 * dBlur.detail + 0.2, 'fine detail: the smear has as little as the reference', `sharp ${f(dSharp.detail)}, 32 pictures ${f(dBlur.detail)}, smear ${f(dSmear.detail)}`);
  await shot(`blur-${motion}-${turns}-${slide}`);
}

console.log('other shutters: 50 %, 30 %, two frames, a tent over two');
for (const sh of ['0.5', '0.3', '2', 'tent']) {
  info = await setup({ motion: 'both', turns: 1, slide: 6, count: 6, panes: SIX, res: 'full', sh, gate: 0 });
  const smear = await run(() => window.__lab.diff(1, 2)), grain = await run(() => window.__lab.diff(1, 3, { blurPx: 3 }));
  ok(smear.mean < 1.8, `at ${sh}: smear = 32 pictures`, `mean ${f(smear.mean)}`);
  ok(grain.mean < 2.4, `at ${sh}: grain = 32 pictures`, `mean ${f(grain.mean)}`);
  if (sh === 'tent') await shot('tent');
}
{
  // a tent is not the two-frame box: the two references differ, and each smear follows its own
  info = await setup({ motion: 'spin', turns: 1.5, count: 3, panes: [['base', 'flow2'], ['base', 'flowT'], ['base', 'acc32']], res: 'full', sh: 'tent', gate: 0 });
  const boxVsTent = await run(() => window.__lab.diff(0, 1)), tentRef = await run(() => window.__lab.diff(1, 2));
  ok(boxVsTent.mean > 2 * tentRef.mean && tentRef.mean < 1.8, 'the tent and the two-frame box are told apart', `box vs tent ${f(boxVsTent.mean)}; tent vs its reference ${f(tentRef.mean)}`);
}

console.log('the page\'s moving size, lines only, every orbifold');
for (const scene of ['3333', '2223', '333*', '333*3', '333x', 'o33']) {
  for (const look of ['page', 'lines']) {
    info = await setup({ motion: 'spin', turns: 1, slide: 0, count: 3, panes: [['base', 'sharp'], ['base', 'acc32'], ['base', 'flow']], res: 'auto', sh: '1', gate: 0, scene, look, width: 1.6 });
    if (info.canvas[0] < 1000) ok(false, `${scene} ${look}: the canvas kept its size`, info.canvas.join(' x '));
    const d = await run(() => window.__lab.detail(0)), smear = await run(() => window.__lab.diff(1, 2));
    ok(d.alpha > 150 && d.detail > 0.15 && smear.mean < 1.6, `${scene} ${look}`, `detail ${f(d.detail)}; smear vs 32 pictures: mean ${f(smear.mean)}; drawn at ${info.panes[0].w} px for ${info.panes[0].S} CSS px`);
  }
}
await shot('lines');

console.log('re-posed frames');
for (const [motion, turns, slide] of [['spin', 1.5, 0], ['slide', 0, 8], ['both', 1, 6]]) {
  // an odd number of refreshes after a start: the re-posed pane shows a carried picture, the sharp pane a shaded one
  info = await setup({ motion, turns, slide, count: 2, panes: [['full', 'sharp'], ['full', 'warp']], res: 'full', sh: '1', gate: 0, scene: '3333', look: 'page' }, 1);
  const first = await run(() => window.__lab.diff(0, 1));
  await run(() => window.__lab.ticks(1));
  const carried = await run(() => window.__lab.diff(0, 1));
  await run(() => window.__lab.ticks(1));
  const shaded = await run(() => window.__lab.diff(0, 1));
  ok(first.max <= 1 && shaded.max <= 1, `${motion}: a shaded frame is the sharp frame`, `largest ${f(first.max)}, ${f(shaded.max)}`);
  ok(carried.mean < 3.2, `${motion}: a carried frame is the sharp frame but for resampling`, `mean ${f(carried.mean)}, ${(100 * carried.over).toFixed(2)} % off by more than 24`);
}

console.log('blur only above N px a frame');
info = await setup({ motion: 'spin', turns: 0.05, slide: 0, count: 3, panes: [['base', 'sharp'], ['base', 'flow'], ['base', 'dither1']], res: 'full', sh: '1', gate: 8 });
{
  const a = await run(() => window.__lab.diff(0, 1)), b = await run(() => window.__lab.diff(0, 2));
  ok(a.max <= 1 && b.max <= 1, 'a slow spin (under 8 px a frame everywhere) is left sharp', `largest ${f(a.max)}, ${f(b.max)}`);
}
info = await setup({ motion: 'spin', turns: 2, slide: 0, count: 3, panes: [['base', 'sharp'], ['base', 'flow'], ['base', 'acc32']], res: 'full', sh: '1', gate: 8 });
{
  const a = await run(() => window.__lab.diff(0, 1));
  ok(a.mean > 2, 'a fast spin is blurred away from the middle', `mean ${f(a.mean)}`);
}

console.log('the Weave, in the plane');
const WEAVE6 = [['base', 'sharp'], ['base', 'acc32'], ['base', 'flow'], ['base', 'edge'], ['base', 'dither4'], ['base', 'trail']];
info = await setup({ scene: 'weave', motion: 'hand', count: 6, panes: WEAVE6, res: 'auto', sh: '1', gate: 0 });
ok(info.plane, 'the plane\'s shader is there', info.planeWhy);
ok(info.canvas[0] > 1000, 'the canvas kept its size', info.canvas.join(' x '));
for (const [j, name] of [[1, '32 moments'], [2, 'smear'], [3, 'edges by rule'], [4, 'grain'], [5, 'trail']]) {
  const d = await run((j) => window.__lab.diff(0, j), j);
  ok(d.max <= 1, `still: ${name} is the sharp picture`, `largest difference ${f(d.max)}`);
}
{
  const d = await run(() => window.__lab.detail(0));
  ok(d.alpha > 250 && d.detail > 1, 'the print is there', `detail ${f(d.detail)}`);
  await shot('weave-still');
}
// one step of the bands the slide crosses, in the lab's slide units: a frame of a 60 Hz pane moves (slide / 2) R / 60 px
const unitPx = info.unit, Rpx = info.R, slideOf = (share) => (share * unitPx * 60 * 2) / Rpx;
for (const [motion, share, turns, sh] of [['slide', 0.25, 0, '1'], ['slide', 0.5, 0, '1'], ['slide', 1, 0, '1'], ['slide', 1.7, 0, '1'], ['both', 0.4, 0.6, '1'], ['spin', 0, 1.5, '1'], ['slide', 0.5, 0, '2'], ['slide', 0.5, 0, 'tent'], ['both', 0.3, 0.4, 'tent'], ['slide', 0.5, 0, '0.5']]) {
  // by rule in 16 pieces: there the rule is the sampled picture. (In one piece, as the pane has it, it is that only
  // away from where two bands cross: measured below.)
  info = await setup({ scene: 'weave', motion, slide: slideOf(share || 0.1), turns: turns || 1, count: 6, panes: WEAVE6, res: 'auto', sh, gate: 0, pieces: 16 });
  const B = { blurPx: 3 };
  const sharp = await run(() => window.__lab.diff(0, 1)), smear = await run((B) => window.__lab.diff(1, 2, B), B), rule = await run((B) => window.__lab.diff(1, 3, B), B), rule2 = await run((B) => window.__lab.diff(2, 3, B), B), grain = await run((B) => window.__lab.diff(1, 4, B), B);
  const what = `${motion} ${share ? share + ' of a step a frame' : ''}${motion !== 'slide' ? ` ${turns} turns a second` : ''}, shutter ${sh}`;
  ok(sharp.mean > 3, `${what}: the blur is a real change`, `mean ${f(sharp.mean)}`);
  ok(smear.mean < 1.5, `${what}: 64 moments, each pixel's its own = 32 even moments`, `mean ${f(smear.mean)}`);
  ok(rule.mean < 2 && rule2.mean < 2, `${what}: edges by rule, in 16 pieces = both sampled pictures`, `mean ${f(rule.mean)} and ${f(rule2.mean)}, largest ${f(Math.max(rule.max, rule2.max))}`);
  {
    await run(() => { window.__lab.set({ pieces: 1 }); window.__lab.ticks(2); });
    const one = await run((B) => window.__lab.diff(1, 3, B), B);
    ok(one.mean < 14, `${what}: in one piece it differs only where bands cross`, `mean ${f(one.mean)}, largest ${f(one.max)}`);
  }
  ok(grain.mean < 2.5, `${what}: grain = 32 moments`, `mean ${f(grain.mean)}`);
  if (motion === 'slide' && share === 0.5 && sh === '1') await shot('weave-half-step');
}
{
  // the theory: slid by a whole step a frame, one frame of shutter leaves no trace of the bands it crosses
  // (a sideways slide: only the level bands are left, and the picture has no detail from left to right);
  // by half a step, one frame leaves 2/pi of their first wave and two frames none. Read off the picture made by
  // rule, which has no comb; the 32 even moments are 32 copies there, and their comb is the detail they keep.
  const horiz = async (share, sh) => { await setup({ scene: 'weave', motion: 'slide', slide: slideOf(share), count: 3, panes: [['base', 'sharp'], ['base', 'acc32'], ['base', 'edge']], res: 'auto', sh, gate: 0, pieces: 1 }); return [await run(() => window.__lab.detail(0)), await run(() => window.__lab.detail(1)), await run(() => window.__lab.detail(2))]; };
  const [s1, a1, e1] = await horiz(1, '1');
  ok(e1.detail < 0.03 * s1.detail, 'a whole step a frame, one frame of shutter: the crossed bands are gone', `detail left to right: sharp ${f(s1.detail)}, by rule ${f(e1.detail)} (32 even moments keep a comb: ${f(a1.detail)})`);
  const [s2, , e2] = await horiz(0.5, '1');
  const [, , e3] = await horiz(0.5, '2');
  const [, , e4] = await horiz(0.5, 'tent');
  ok(e2.detail > 4 * e3.detail && e3.detail < 0.03 * s2.detail, 'half a step a frame: one frame of shutter leaves the bands, two frames none', `sharp ${f(s2.detail)}; one frame ${f(e2.detail)}; two frames ${f(e3.detail)}`);
  ok(e4.detail < e2.detail && e4.detail > e3.detail, 'half a step a frame: a tent over two frames leaves less than one frame, more than two', `tent ${f(e4.detail)}`);
}
console.log('the settings offered at the top');
for (const name of ['spin', 'lines', 'weave', 'slow']) {
  info = await run((name) => { const L = window.__lab; L.manual(120); L.preset(name); L.ticks(8); return L.info(); }, name);
  const seen = [];
  for (let i = 0; i < info.panes.length; i++) seen.push((await run((i) => window.__lab.detail(i), i)).alpha);
  ok(info.panes.every((p) => p.drawn > 0) && seen.every((a) => a > 200) && info.canvas[0] > 1000, `"${name}": ${info.panes.length} panes drawn`, info.panes.map((p) => `${p.rate}.${p.tech}`).join(' '));
  await shot('preset-' + name);
}
await run(() => { window.__lab.set({ scene: '3333', look: 'page' }); });

console.log('rates');
info = await setup({ motion: 'spin', turns: 1, count: 3, panes: [['full', 'sharp'], ['base', 'sharp'], ['half', 'sharp']], res: 'auto' }, 24);
ok(info.panes[0].div === 1 && info.panes[1].div === 2 && info.panes[2].div === 4, 'on a 120 Hz display: 120, 60 and 30 Hz panes', info.panes.map((p) => `${p.rate} every ${p.div}`).join(', '));
const drawn = info.panes.map((p) => p.drawn);
info = await run(() => { window.__lab.ticks(24); return window.__lab.info(); });
ok(info.panes[0].drawn - drawn[0] === 24 && info.panes[1].drawn - drawn[1] === 12 && info.panes[2].drawn - drawn[2] === 6, 'in 24 refreshes they are drawn 24, 12 and 6 times', info.panes.map((p, i) => p.drawn - drawn[i]).join(', '));
info = await run(() => { const L = window.__lab; L.manual(60); L.set({ count: 3, panes: [['full', 'sharp'], ['base', 'sharp'], ['half', 'sharp']] }); L.ticks(8); return L.info(); });
ok(info.panes[0].div === 1 && info.panes[1].div === 1 && info.panes[2].div === 2, 'on a 60 Hz display: 60, 60 and 30 Hz panes', info.panes.map((p) => `${p.rate} every ${p.div}`).join(', '));

ok(errors.length === 0, 'no error on the console', errors.slice(0, 3).join(' | '));
console.log(`\n${passed} ok, ${failed} failed`);
await browser.close();
process.exit(failed ? 1 : 0);
