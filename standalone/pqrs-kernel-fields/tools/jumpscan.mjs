#!/usr/bin/env node
// jumpscan.mjs — does a picture JUMP while a slider is dragged, or when another control is pressed without moving?
// A fine film whose frames are compared inside the page (numbers only come back); the frames round a jump are saved.
//
//   node tools/jumpscan.mjs <page[#hash]> --slider '<sel>' --from -0.5 --to 0.5 --steps 400 --canvas '<sel>'
//        [--press '<sel>'[,'<sel>'...]] [--disc 0.85] [--threshold 24] [--factor 3] [--out <dir>] [--name scan]
//        [--viewport desktop] [--scale 1] [--wait 900] [--pause 0] [--before steps.json] [--no-hold] [--where auto|mini|local]
//
//   --slider   the range input that is dragged (Playwright selector); the mouse button is held on its thumb during
//              the sweep (as a person's drag; --no-hold: plain input + change events)
//   --canvas   the canvas whose own pixels are compared (laid on white). WebGL canvases are opened with
//              preserveDrawingBuffer forced, so the read is exact.
//   --press    after the sweep and the release: press each of these sliders WITHOUT moving it (mouse down and up on
//              its thumb) and compare the picture before and after. Nothing should change (his rule).
//   --disc f   compare only within f x (half the smaller side) of the canvas's middle (a Poincare disc's rim is noise)
//   --factor   a pair of frames is a JUMP if its mean difference > factor x the median mean of the sweep + 0.5
//              (default 3). With fine steps a continuous motion gives small, even differences; a discontinuity does
//              not shrink with the step. Use steps fine enough that the median mean is small (say under 3 of 255).
//   --before   steps (shot.mjs format: click / set / press / wait / eval / goto) run before the sweep
// Writes <out>/<name>.tsv (i, value, max, mean, changed, jump), <out>/<name>.json, and for each jump the two frames
// <name>-jump-<i>-a.png / -b.png. Prints the jumps. Exit code 1 if there is a jump or a press that changed the
// picture (changed > 0.1 % of the pixels beyond the threshold), else 0: it can serve as a gate.
import fs from 'node:fs';
import path from 'node:path';
import { openBrowser, ROOT } from './browser.mjs';
import { viewportOf, newPage, settle, setRange, downOn, pressRange, canvasPNG } from './pagekit.mjs';

const S = process.env.PQRS_S || '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields';
const argv = process.argv.slice(2);
const opt = {}, pos = [];
for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--no-hold') opt.nohold = true; else if (a.startsWith('--')) opt[a.slice(2)] = argv[++i]; else pos.push(a); }
if (!pos[0] || !opt.slider || !opt.canvas) { console.error('usage: node tools/jumpscan.mjs <page[#hash]> --slider <sel> --from a --to b --steps n --canvas <sel> [...]  (see the head of this file)'); process.exit(2); }
const t0 = pos[0];
const target = /^https?:/.test(t0) ? t0 : path.isAbsolute(t0.split('#')[0]) ? path.relative(ROOT, t0.split('#')[0]) + (t0.includes('#') ? t0.slice(t0.indexOf('#')) : '') : t0;
const from = Number(opt.from ?? -0.5), to = Number(opt.to ?? 0.5), N = Number(opt.steps || 200);
const threshold = Number(opt.threshold ?? 24), disc = opt.disc ? Number(opt.disc) : 0, factor = Number(opt.factor ?? 3);
const outDir = path.resolve(opt.out || path.join(S, 'shots/scratch')), name = opt.name || 'scan';
const pause = Number(opt.pause ?? 0);
const vp = viewportOf(opt.viewport || 'desktop', Number(opt.scale || 1));
fs.mkdirSync(outDir, { recursive: true });

// in the page: keep the previous frame, compare the canvas with it
const GRAB = ([sel, thr, discF, keep]) => {
  const c = document.querySelector(sel);
  const st = (window.__scan = window.__scan || {});
  if (!st.t) { st.t = document.createElement('canvas'); st.x = st.t.getContext('2d', { willReadFrequently: true }); }
  if (st.t.width !== c.width || st.t.height !== c.height) { st.t.width = c.width; st.t.height = c.height; st.prev = null; }
  st.x.fillStyle = '#fff'; st.x.fillRect(0, 0, c.width, c.height); st.x.drawImage(c, 0, 0);
  const cur = st.x.getImageData(0, 0, c.width, c.height).data, prev = st.prev;
  let res = null;
  if (prev) {
    const W = c.width, H = c.height, cx = W / 2, cy = H / 2, R2 = discF ? (discF * Math.min(W, H) / 2) ** 2 : Infinity;
    let n = 0, sum = 0, over = 0, max = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (discF && (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > R2) continue;
      const i = 4 * (y * W + x);
      const d = Math.max(Math.abs(cur[i] - prev[i]), Math.abs(cur[i + 1] - prev[i + 1]), Math.abs(cur[i + 2] - prev[i + 2]));
      n++; sum += d; if (d > thr) over++; if (d > max) max = d;
    }
    res = { max, mean: sum / n, changed: over / n, px: n, w: W, h: H };
  }
  if (keep) st.prev = cur;
  return res;
};
const savePrev = () => { const st = window.__scan; const c = document.createElement('canvas'); c.width = st.t.width; c.height = st.t.height; c.getContext('2d').putImageData(new ImageData(st.prev, c.width, c.height), 0, 0); return c.toDataURL('image/png'); };
const png = (url) => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');

const B = await openBrowser({ where: opt.where || process.env.PQRS_BROWSER || 'auto' });
const errors = [], rows = [], presses = [];
let jumps = [];
try {
  const { page } = await newPage(B.browser, vp, { preserve: true, errors });
  await page.goto(B.url(target), { waitUntil: 'load' });
  await settle(page, Number(opt.wait ?? 900));
  if (opt.before) {
    for (const s of JSON.parse(fs.existsSync(opt.before) ? fs.readFileSync(opt.before, 'utf8') : opt.before)) {
      if (s.goto) { await page.goto('about:blank'); await page.goto(B.url(s.goto.startsWith('#') ? target.split('#')[0] + s.goto : s.goto), { waitUntil: 'load' }); await settle(page, 900); }
      else if (s.click) await page.locator(s.click).first().click();
      else if (s.set) await setRange(page, s.set, s.value, { change: s.change !== false });
      else if (s.press) await pressRange(page, s.press);
      else if (s.eval) console.log('EVAL ' + JSON.stringify(await page.evaluate(`(async () => (${s.eval}))()`).catch((e) => ({ evalError: String(e) })) ?? null));
      await settle(page, Number(s.wait ?? 120));
    }
  }
  const hold = !opt.nohold;
  await setRange(page, opt.slider, from, { change: !hold });
  await settle(page, 200);
  if (hold) await downOn(page, opt.slider);
  await settle(page, 100);
  await page.evaluate(GRAB, [opt.canvas, threshold, disc, true]);
  const framesA = new Map();                         // frames kept until we know whether the next pair is a jump
  const meansSoFar = [];
  for (let i = 1; i <= N; i++) {
    const v = Number((from + ((to - from) * i) / N).toFixed(6));
    const got = await setRange(page, opt.slider, v, { change: !hold });
    await settle(page, pause);
    const r = await page.evaluate(GRAB, [opt.canvas, threshold, disc, false]);
    // provisional test against the running median, so that the "before" frame can still be saved from the page
    const sorted = meansSoFar.slice().sort((a, b) => a - b), med = sorted.length ? sorted[sorted.length >> 1] : r.mean;
    if (meansSoFar.length >= 5 && r.mean > factor * med + 0.5 && framesA.size < 12) {
      fs.writeFileSync(path.join(outDir, `${name}-jump-${String(i).padStart(4, '0')}-a.png`), png(await page.evaluate(savePrev)));
      fs.writeFileSync(path.join(outDir, `${name}-jump-${String(i).padStart(4, '0')}-b.png`), await canvasPNG(page, opt.canvas));
      framesA.set(i, true);
    }
    meansSoFar.push(r.mean);
    rows.push({ i, value: Number(got), max: r.max, mean: +r.mean.toFixed(4), changed: +r.changed.toFixed(6) });
    await page.evaluate(GRAB, [opt.canvas, threshold, disc, true]);
  }
  if (hold) { await page.mouse.up(); await page.locator(opt.slider).first().dispatchEvent('change'); }
  await settle(page, 300);
  const rel = await page.evaluate(GRAB, [opt.canvas, threshold, disc, true]);
  presses.push({ what: 'release of the dragged slider', max: rel.max, mean: +rel.mean.toFixed(4), changed: +rel.changed.toFixed(6) });
  for (const sel of opt.press ? opt.press.split(',') : []) {
    fs.writeFileSync(path.join(outDir, `${name}-press-${presses.length}-a.png`), await canvasPNG(page, opt.canvas));
    const pr = await pressRange(page, sel);
    await settle(page, 400);
    const r = await page.evaluate(GRAB, [opt.canvas, threshold, disc, true]);
    fs.writeFileSync(path.join(outDir, `${name}-press-${presses.length}-b.png`), await canvasPNG(page, opt.canvas));
    presses.push({ what: 'press without moving: ' + sel, sliderMoved: pr.moved, max: r.max, mean: +r.mean.toFixed(4), changed: +r.changed.toFixed(6) });
  }
} finally { await B.close(); }

const means = rows.map((r) => r.mean).sort((a, b) => a - b), median = means[means.length >> 1] ?? 0;
for (const r of rows) r.jump = r.mean > factor * median + 0.5;
jumps = rows.filter((r) => r.jump);
fs.writeFileSync(path.join(outDir, name + '.tsv'), 'i\tvalue\tmax\tmean\tchanged\tjump\n' + rows.map((r) => [r.i, r.value, r.max, r.mean, r.changed, r.jump ? 1 : 0].join('\t')).join('\n') + '\n');
const report = { page: target, slider: opt.slider, from, to, steps: N, canvas: opt.canvas, disc, threshold, factor, viewport: vp, browser: B.where,
  medianMean: median, maxMean: means[means.length - 1] ?? 0, jumps, presses, pageErrors: [...new Set(errors)] };
fs.writeFileSync(path.join(outDir, name + '.json'), JSON.stringify(report, null, 1));
console.log(`${N} steps of ${((to - from) / N).toFixed(5)} on ${opt.slider}: median mean difference ${median.toFixed(3)} of 255, largest ${report.maxMean.toFixed(3)}`);
console.log(jumps.length ? `JUMPS (${jumps.length}): ` + jumps.map((r) => `into value ${r.value}: mean ${r.mean}, changed ${(100 * r.changed).toFixed(1)} %`).join('; ') : 'no jump in the sweep');
let bad = jumps.length > 0;
for (const p of presses) { const moved = p.changed > 0.001; if (moved) bad = true; console.log(`${moved ? 'CHANGED' : 'still  '} ${p.what}: max ${p.max}, mean ${p.mean}, changed ${(100 * p.changed).toFixed(3)} %`); }
if (report.pageErrors.length) console.log('PAGE ERRORS:\n  ' + report.pageErrors.slice(0, 8).join('\n  '));
console.log(`WROTE ${path.join(outDir, name + '.tsv')} and .json (browser: ${B.where})`);
process.exit(bad ? 1 : 0);
