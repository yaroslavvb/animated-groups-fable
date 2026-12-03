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
//   - loading another pattern leaves the canvas the size the layout gave it (the page's renderer resizes it);
//   - skipped refreshes (the model itself is held by test/skips.test.js; here: the lab draws by it). With the page
//     missing every 7th refresh, each pane's last second has the gap, the jump and the lag the model says, the
//     blur that reaches over a skip is the unskipped blur between skips and not just after one, and the timelines
//     are drawn. With the screen passing over every other refresh, a pane drawn on every refresh loses half its
//     frames, a pane at half the rate on the refreshes the screen keeps is the unskipped one to the last bit, and
//     one on the other refreshes shows each frame a refresh late. What a still eye adds up of a still picture is
//     the picture; of a spin, copies where the frames were sharp.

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
for (const name of ['spin', 'lines', 'weave', 'slow', 'stall', 'screen', 'phases']) {
  info = await run((name) => { const L = window.__lab; L.manual(120); L.preset(name); L.ticks(8); return L.info(); }, name);
  const seen = [];
  for (let i = 0; i < info.panes.length; i++) seen.push((await run((i) => window.__lab.detail(i), i)).alpha);
  ok(info.panes.every((p) => p.drawn > 0) && seen.every((a) => a > 200) && info.canvas[0] > 1000, `"${name}": ${info.panes.length} panes drawn`, info.panes.map((p) => `${p.rate}.${p.tech}`).join(' '));
  await shot('preset-' + name);
}
await run(() => { window.__lab.set({ scene: '3333', look: 'page' }); });

console.log('skipped refreshes');
{
  const near = (a, b) => Math.abs(a - b) < 0.02;
  // on: refreshes until the lab's count is r mod m
  const align = async (m, r) => { for (let i = 0; i <= m; i++) { const t = await run(() => window.__lab.info().tick); if (((t % m) + m) % m === r) return t; await run(() => window.__lab.ticks(1)); } return -1; };
  const all = async (fn) => { const out = []; for (let i = 0; i < 6; i++) out.push(await run(fn, i)); return out; };
  const spin = { scene: '3333', look: 'page', motion: 'spin', turns: 1.2, slide: 6, count: 6, res: 'auto', sh: '1', gate: 0 };

  // ---- the page misses every 7th refresh; panes drawn on every refresh
  const P6 = [['full', 'sharp'], ['full', 'flowFix'], ['full', 'flow'], ['full', 'sharpStep'], ['full', 'flowStep'], ['full', 'noskip']];
  info = await setup({ ...spin, panes: P6, skips: 'e7', who: 'page', view: 'frames', strips: true }, 140);
  let M = await all((i) => window.__lab.measures(i));
  ok(near(M[0].gap, 2) && near(M[0].jump, 2), 'the page misses a turn. Sharp frames that catch up: copies two frames apart', `gap ${f(M[0].gap)}, jump ${f(M[0].jump)}`);
  ok(near(M[1].gap, 1), 'a blur blind to the skip: a hole one frame long', `gap ${f(M[1].gap)}`);
  ok(near(M[2].gap, 0) && near(M[2].jump, 2), 'the blur along the motion reaches over the skip: no hole', `gap ${f(M[2].gap)}, jump ${f(M[2].jump)}`);
  ok(near(M[3].gap, 1) && near(M[3].jump, 1) && M[3].behind > 5, 'sharp frames that never jump: copies one frame apart; the pane falls behind', `gap ${f(M[3].gap)}, behind ${f(M[3].behind)}`);
  ok(near(M[4].gap, 0) && near(M[4].jump, 1), 'the blur that never jumps: no hole, no jump', `gap ${f(M[4].gap)}, jump ${f(M[4].jump)}`);
  ok(near(M[5].gap, 0) && near(M[5].hold, 1) && near(M[5].jump, 1), 'the pane spared the skips: untouched', `hold ${f(M[5].hold)}`);
  await align(7, 3);
  const calm = await run(() => window.__lab.diff(2, 5));
  await align(7, 0);                                           // the turn after the missed one
  const after = await run(() => window.__lab.diff(2, 5)), blind = await run(() => window.__lab.diff(1, 5));
  ok(calm.max <= 1 && after.mean > 0.5 && blind.max <= 1, 'between skips the blur is the unskipped blur; the frame after a skip has the longer smear, and the blind one has not', `between ${f(calm.max)}; after: mean ${f(after.mean)}, blind ${f(blind.max)}`);
  const behind = await run(() => window.__lab.diff(4, 5));
  ok(behind.mean > 2, 'the pane that never jumps shows an earlier moment', `mean ${f(behind.mean)}`);
  const strips = await all((i) => window.__lab.strip(i));
  ok(strips.every((x) => x.inked > 0.05) && strips.slice(0, 5).every((x) => x.red > 0) && strips[5].red === 0, 'a timeline under each pane, the skips marked on it (none under the spared one)', strips.map((x) => `${(100 * x.inked).toFixed(0)} %`).join(' '));
  await shot('skips-page');

  // ---- half the screen's rate: a turn missed is drawn a refresh late, and the grid is kept
  info = await setup({ ...spin, panes: [['base', 'sharp'], ['base', 'flowFix'], ['base', 'flow'], ['base', 'sharpStep'], ['base', 'flowStep'], ['base', 'noskip']], skips: 'e8', who: 'page', view: 'frames', strips: true }, 140);
  M = await all((i) => window.__lab.measures(i));
  // ('e8' misses the refreshes that are 7 mod 8: odd ones, which are not these panes' turns)
  ok(M.every((m) => near(m.hold, 1)), 'a missed refresh that is not a pane\'s turn costs it nothing', M.map((m) => f(m.hold)).join(' '));
  info = await setup({ ...spin, panes: [['baseB', 'sharp'], ['baseB', 'flowFix'], ['baseB', 'flow'], ['baseB', 'sharpStep'], ['baseB', 'flowStep'], ['baseB', 'noskip']], skips: 'e8', who: 'page', view: 'frames', strips: true }, 140);
  M = await all((i) => window.__lab.measures(i));
  ok(near(M[0].gap, 1.5) && near(M[1].gap, 0.5) && near(M[2].gap, 0) && near(M[3].gap, 1) && near(M[3].behind, 0) && near(M[4].gap, 0), 'at half the rate a missed turn is drawn a refresh late: gaps 1.5, 0.5, none; never jumping, 1 and none, and nothing is owed', M.slice(0, 5).map((m) => f(m.gap)).join(' '));

  // ---- the screen passes over every other refresh (the odd ones), and the page is not told
  const S6 = [['full', 'sharp'], ['full', 'flow2'], ['base', 'flow'], ['base', 'noskip'], ['baseB', 'flow'], ['baseB', 'noskip']];
  info = await setup({ ...spin, panes: S6, skips: 'e2', who: 'screen', view: 'frames', strips: true }, 122);
  M = await all((i) => window.__lab.measures(i));
  ok(M[0].lost > 50 && near(M[0].gap, 2) && near(M[1].gap, 0), 'the screen passes over every other refresh. A frame every refresh: half are never shown; sharp copies two apart, a two-frame blur without a hole', `${M[0].lost} lost; gaps ${f(M[0].gap)}, ${f(M[1].gap)}`);
  ok(M[2].lost === 0 && M[4].lost === 0 && near(M[2].hold, 1) && near(M[4].hold, 1), 'a frame every second refresh: none is lost', `${M[2].lost}, ${M[4].lost}`);
  await align(2, 0);
  const keptEven = await run(() => window.__lab.diff(2, 3)), lateEven = await run(() => window.__lab.diff(4, 5));
  await align(2, 1);
  const keptOdd = await run(() => window.__lab.diff(2, 3)), lateOdd = await run(() => window.__lab.diff(4, 5));
  ok(keptEven.max <= 1 && keptOdd.max <= 1, 'drawn on the refreshes the screen keeps, it is the unskipped pane to the last bit', `${f(keptEven.max)}, ${f(keptOdd.max)}`);
  ok(lateOdd.mean > 0.5 && lateEven.max <= 1, 'drawn on the others, each frame comes a refresh late', `at a passed-over refresh: mean ${f(lateOdd.mean)}; at the next: ${f(lateEven.max)}`);
  await shot('skips-screen');

  // ---- the pattern measured on the M5, as the setting gives it
  info = await run(() => { const L = window.__lab; L.manual(120); L.preset('screen'); L.ticks(150); return L.info(); });
  M = await all((i) => window.__lab.measures(i));
  ok(info.panes.map((p) => `${p.rate}.${p.tech}`).join(' ') === 'full.sharp full.flow full.flow2 base.sharp base.flow baseB.flow', '"A screen that skips": the panes', info.panes.map((p) => `${p.rate}.${p.tech}`).join(' '));
  ok(M[0].lost > 10 && near(M[1].gap, 1) && near(M[2].gap, 0) && M[3].lost === 0 && near(M[4].gap, 0) && near(M[4].hold, 1.5) && near(M[5].hold, 1), 'every refresh: frames lost, a hole under a one-frame blur, none under two; half the rate: none lost, late on one phase, untouched on the other', `${M[0].lost} lost in the last second; holds ${f(M[4].hold)}, ${f(M[5].hold)}`);

  // ---- what a still eye adds up
  const keep = () => run(() => { window.__keep = window.__lab.pixels(0).data.slice(); });
  const versus = () => run(() => { const a = window.__keep, b = window.__lab.pixels(0).data; let max = 0, sum = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); sum += d; if (d > max) max = d; } return { max, mean: sum / a.length }; });
  await setup({ ...spin, motion: 'hand', count: 2, panes: [['base', 'sharp'], ['base', 'flow']], skips: 'none', who: 'page', view: 'frames', strips: false }, 6);
  await keep();
  await run(() => { window.__lab.set({ view: 'eye' }); window.__lab.ticks(40); });
  const stillEye = await versus();
  ok(stillEye.max <= 2, 'what a still eye adds up of a still picture is the picture', `largest difference ${f(stillEye.max)}`);
  await setup({ ...spin, count: 2, panes: [['base', 'sharp'], ['base', 'flow']], skips: 'none', who: 'page', view: 'frames', strips: false }, 60);
  await keep();
  const frameDetail = await run(() => window.__lab.detail(0));
  await run(() => { window.__lab.set({ view: 'eye' }); window.__lab.ticks(60); });
  const eyeSharp = await run(() => window.__lab.detail(0)), eyeBlur = await run(() => window.__lab.detail(1)), sumVsFrame = await versus();
  ok(sumVsFrame.mean > 2 && eyeSharp.detail < 0.85 * frameDetail.detail && eyeSharp.detail > 1.1 * eyeBlur.detail, 'of a spin: sharp frames add up to copies (edges kept, fainter), blurred frames to a smooth smear', `detail: one sharp frame ${f(frameDetail.detail)}, the sum of sharp frames ${f(eyeSharp.detail)}, of blurred ${f(eyeBlur.detail)}`);
  await shot('eye-spin');
  await run(() => { window.__lab.set({ skips: 'none', who: 'page', view: 'frames', strips: false }); });
}

console.log('rates');
info = await setup({ motion: 'spin', turns: 1, count: 3, panes: [['full', 'sharp'], ['base', 'sharp'], ['half', 'sharp']], res: 'auto' }, 24);
ok(info.panes[0].div === 1 && info.panes[1].div === 2 && info.panes[2].div === 4, 'on a 120 Hz display: 120, 60 and 30 Hz panes', info.panes.map((p) => `${p.rate} every ${p.div}`).join(', '));
ok(info.rates.join(' ') === 'full base baseB half halfB', 'and each of the slower two on either set of refreshes', info.rates.join(' '));
const drawn = info.panes.map((p) => p.drawn);
info = await run(() => { window.__lab.ticks(24); return window.__lab.info(); });
ok(info.panes[0].drawn - drawn[0] === 24 && info.panes[1].drawn - drawn[1] === 12 && info.panes[2].drawn - drawn[2] === 6, 'in 24 refreshes they are drawn 24, 12 and 6 times', info.panes.map((p, i) => p.drawn - drawn[i]).join(', '));
info = await run(() => { const L = window.__lab; L.manual(60); L.set({ count: 3, panes: [['full', 'sharp'], ['base', 'sharp'], ['half', 'sharp']] }); L.ticks(8); return L.info(); });
ok(info.panes[0].div === 1 && info.panes[1].div === 1 && info.panes[2].div === 2, 'on a 60 Hz display: 60, 60 and 30 Hz panes', info.panes.map((p) => `${p.rate} every ${p.div}`).join(', '));
ok(info.rates.join(' ') === 'full half halfB', 'there only the 30 Hz pane has other refreshes to take', info.rates.join(' '));

ok(errors.length === 0, 'no error on the console', errors.slice(0, 3).join(' | '));
console.log(`\n${passed} ok, ${failed} failed`);
await browser.close();
process.exit(failed ? 1 : 0);
