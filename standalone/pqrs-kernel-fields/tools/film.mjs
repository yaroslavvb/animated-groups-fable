#!/usr/bin/env node
// film.mjs — films of named paths through the page, for the visual judges: one picture of BOTH panes per step (PNG),
// a contact sheet, and the frame-to-frame numbers. Same browser door and same measures as tools/check.mjs.
//
//   node tools/film.mjs [file | url] --path twist0|wrap|length|play|all [--sig 3333] [--card 1|2|3]
//        [--viewport desktop|phone] [--scale css|device] [--out <dir>] [--steps N] [--every K] [--look pinwheels]
//        [--lines] [--where auto|mini|local]
//   default page: site/index.html of this page; default out: S/build/gate/films/<sig>-card<k>-<path>-<viewport>/
//
// THE PATHS (card k is grabbed first: its slider pressed, the card becomes the cut):
//   twist0   its Twist held and dragged from -0.05 to +0.05 through 0, in steps of the slider's own 0.001 (100 steps)
//   wrap     its Twist taken to +0.42, then Play (the page's clock driven: Playwright's fake clock, 16 ms a frame)
//            through +1/2, where it comes in at -1/2, on to -0.42: every frame
//   length   its Length held and dragged across its slider's range (its track) in 120 steps
//   play     Play for one whole turn (6.4 s of page time, 400 frames): every K-th frame kept (--every, default 2)
//   all      the four, one after the other (each in its own folder)
//
// WHAT IS WRITTEN, in the out folder:
//   frames/f0000.png …   the union of the two panes as the screen shows them (Pattern left, Surface right)
//   steps.tsv            per frame: its number, the value moved (Twist or Length), every card's Length and Twist,
//                        the step measure of each pane (mean over the pane of the largest channel difference, 0..255;
//                        the Pattern pane within 0.85 of its disc), the share of pixels changed by more than 24, and
//                        the flags of the gate's rules (J: over 3 x the median + 0.5; S: over 2.5 x the larger
//                        neighbour + 0.5; L: over 3 x the median of the 30 frames round it + 0.5)
//   summary.json         the path, the page, the browser, the medians, the largest steps and where
//   sheet.png            24 frames spread over the film, and the two frames of its largest step in each pane (marked)
// The flags are information for the judges; the verdict is tools/check.mjs's (which refines flagged steps).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser, ROOT } from './browser.mjs';
import { viewportOf } from './pagekit.mjs';
import { sheet } from './sheet.mjs';
import * as G from './gate-page.mjs';
import * as M from './gate-measures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const S = process.env.PQRS_S || '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields';
const argv = process.argv.slice(2);
const VALUED = ['--path', '--sig', '--card', '--viewport', '--scale', '--out', '--steps', '--every', '--look', '--where'];
const flag = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
const positional = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && VALUED.includes(argv[i - 1])));
const target = positional[0] || path.resolve(HERE, '../site/index.html');
const PATH = flag('--path', 'all'), SIG = flag('--sig', '3333'), CARD = Math.max(1, Math.min(3, Number(flag('--card', 1)))) - 1;
const VP = viewportOf(flag('--viewport', 'desktop')), SCALE = flag('--scale', 'css'), EVERY = Math.max(1, Number(flag('--every', 2)));
const LOOK = flag('--look', null), LINES = argv.includes('--lines');
const PATHS = PATH === 'all' ? ['twist0', 'wrap', 'length', 'play'] : PATH.split(',');
for (const p of PATHS) if (!['twist0', 'wrap', 'length', 'play'].includes(p)) { console.error(`film.mjs: no path "${p}" (twist0, wrap, length, play, all)`); process.exit(2); }

// ---- the target, as tools/check.mjs takes it
let root = ROOT, rel = null, address = null;
if (/^https?:/i.test(target)) address = target;
else {
  const file = path.resolve(/^file:/i.test(target) ? fileURLToPath(target) : target.split('#')[0]);
  if (!fs.existsSync(file)) { console.error(`film.mjs: no page at ${file}`); process.exit(2); }
  if (file.startsWith(ROOT + path.sep)) rel = path.relative(ROOT, file); else { root = path.dirname(file); rel = path.basename(file); }
}
const B = await openBrowser({ root, where: flag('--where', process.env.PQRS_BROWSER || 'auto') });
const base = (address || B.url(rel)).split('#')[0];
const pageUrl = `${base}#k=${SIG}`;
const f3 = (x) => (Number.isFinite(x) ? x.toFixed(3) : String(x));
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : String(x));

/** Open the page at the signature, with the look and the lines if asked, the card's slider grabbed (pressed). */
async function setUp(clock) {
  const P = await G.openPage(B, pageUrl, VP, { clock });
  if (clock) { const now = await P.page.evaluate(() => Date.now()); await P.page.clock.pauseAt(now + 200); P.clockOn = true; await P.page.clock.runFor(400); }
  const chip = P.F.locator(`${G.SEL.chips}[${G.SEL.chipAttr}="${SIG}"]`).first();
  if (await chip.count()) { await chip.click(); await G.park(P); if (clock) await P.page.clock.runFor(900); else await P.page.waitForTimeout(900); }
  if (LOOK) { const b = P.F.locator(`${G.SEL.kfLook}[data-look="${LOOK}"]`).first(); if (await b.count()) { await b.click(); await G.park(P); } }
  if (LINES) { const l = P.F.locator(`label:has(${G.SEL.kfLines})`).first(); if (await l.count()) { await l.click(); await G.park(P); } }
  if (clock) await P.page.clock.runFor(300); else await P.page.waitForTimeout(400);
  return P;
}

/** A film being taken: each frame's PNG and numbers, its step measures against the frame before (only the last
 *  frame is kept decoded: 400 decoded frames would not fit). */
function newFilm(geo) {
  const rows = [];
  let prev = null, regP = null;
  return {
    rows,
    add(cap, value, nums) {
      if (!regP) regP = G.patRegion(geo, cap);
      rows.push({ i: rows.length, png: cap.png, value, nums, dp: prev ? M.dist(prev.pat, cap.pat, regP) : 0, ds: prev ? M.dist(prev.surf, cap.surf) : 0, cp: prev ? M.changedShare(prev.pat, cap.pat, 24, regP) : 0, cs: prev ? M.changedShare(prev.surf, cap.surf, 24) : 0 });
      prev = cap;
    },
  };
}

/** Write the film: frames, steps.tsv, summary.json, sheet.png. */
async function writeFilm(name, P, geo, film, meta) {
  const out = path.resolve(flag('--out', path.join(S, 'build/gate/films')), `${SIG}-card${CARD + 1}-${name}-${VP.name}`);
  fs.rmSync(path.join(out, 'frames'), { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
  const rows = film.rows, frames = rows;
  for (const r of rows) { r.file = path.join(out, 'frames', `f${String(r.i).padStart(4, '0')}.png`); fs.writeFileSync(r.file, r.png); r.png = null; }
  const flags = {};
  for (const [pane, k] of [['pat', 'dp'], ['surf', 'ds']]) {
    const ds = rows.slice(1).map((r) => r[k]);
    const J = M.jumpRule(ds, { moved: ds.map((d) => d > 0.02) }), Sp = M.spikeRule(ds), L = M.localRule(ds);
    flags[pane] = { median: J.median, limit: J.limit, max: J.max, worst: J.worst + 1, J: J.jumps.map((x) => x + 1), S: Sp.map((x) => x + 1), L: L.jumps.map((x) => x + 1) };
  }
  const fl = (pane, i) => ['J', 'S', 'L'].filter((k) => flags[pane][k].includes(i)).join('') || '-';
  const head = ['i', 'value', ...[0, 1, 2].flatMap((c) => [`L${c + 1}`, `tw${c + 1}`]), 'd_pattern', 'd_surface', 'changed_pattern', 'changed_surface', 'flags_pattern', 'flags_surface'];
  fs.writeFileSync(path.join(out, 'steps.tsv'), head.join('\t') + '\n' + rows.map((r) => [r.i, f3(r.value), ...(r.nums || []).flatMap((n) => [n[0], n[1]].map((v) => (Number.isFinite(v) ? v.toFixed(5) : ''))), r.dp.toFixed(4), r.ds.toFixed(4), r.cp.toFixed(5), r.cs.toFixed(5), r.i ? fl('pat', r.i) : '', r.i ? fl('surf', r.i) : ''].join('\t')).join('\n') + '\n');
  // the sheet: 24 frames spread over the film, then the largest step of each pane (its two frames, marked)
  const pick = [...new Set(Array.from({ length: Math.min(24, frames.length) }, (_, k) => Math.round((k * (frames.length - 1)) / Math.max(1, Math.min(24, frames.length) - 1))))];
  const files = pick.map((i) => rows[i].file), caps = pick.map((i) => `${i}: ${meta.what} ${f3(rows[i].value)}  P ${f2(rows[i].dp)} S ${f2(rows[i].ds)}`), mark = [];
  for (const pane of ['pat', 'surf']) {
    const w = flags[pane].worst;
    if (w > 0 && w < rows.length) for (const i of [w - 1, w]) { files.push(rows[i].file); caps.push(`${pane === 'pat' ? 'Pattern' : 'Surface'}'s largest step ${i === w ? 'after' : 'before'}: ${i} (${f3(rows[i].value)}) ${i === w ? `d ${f2(rows[i][pane === 'pat' ? 'dp' : 'ds'])}` : ''}`); mark.push(files.length - 1); }
  }
  await sheet({ out: path.join(out, 'sheet.png'), files, captions: caps, cols: 4, cell: VP.phone ? 360 : 420, title: `${meta.title} — ${SIG}, card ${CARD + 1}, ${VP.name} (${SCALE} pixels), ${frames.length} frames; marked: the largest step of each pane`, mark, font: 12 });
  const summary = { path: name, page: pageUrl, browser: B.where, viewport: VP, scale: SCALE, sig: SIG, card: CARD + 1, frames: frames.length, ...meta, flags, made: new Date().toISOString(), errors: [...new Set(P.errors)] };
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 1));
  const say = (pane, lab) => `${lab} median ${f2(flags[pane].median)}, largest ${f2(flags[pane].max)} at frame ${flags[pane].worst} (limit ${f2(flags[pane].limit)}), flagged J ${flags[pane].J.length} S ${flags[pane].S.length} L ${flags[pane].L.length}`;
  console.log(`film ${name}: ${frames.length} frames -> ${out}\n  ${say('pat', 'Pattern')}; ${say('surf', 'Surface')}${summary.errors.length ? `\n  page errors: ${summary.errors.slice(0, 3).join(' | ')}` : ''}`);
}

/** A held drag of the card's slider through values (each value a frame; the first is the start). */
async function heldFilm(name, which, valuesOf, meta) {
  const P = await setUp(false);
  try {
    let cards = await G.readCards(P);
    const j = G.sliderIndex(cards[CARD], which), loc = G.sliderLoc(P, cards, CARD, which);
    await G.bringPanes(P, { card: CARD, slider: j });
    await G.holdDown(P, loc);
    const range = await loc.evaluate((e) => ({ min: Number(e.min), max: Number(e.max) }));
    const values = valuesOf(range);
    await G.stepTo(P, CARD, j, values[0]);
    await P.page.waitForTimeout(300);
    const geo = await G.panesOf(P);
    if (!geo.inView) throw new Error('the panes and the card are not on the screen together');
    const film = newFilm(geo);
    for (const v of values) {
      const info = await G.stepTo(P, CARD, j, v);
      film.add(await G.capture(P, geo, { scale: SCALE }), info.nums[CARD][which === 'tw' ? 1 : 0], info.nums);
    }
    await G.letGo(P, loc); await G.park(P);
    await writeFilm(name, P, geo, film, meta);
  } finally { await P.ctx.close(); }
}

/** Play, the clock driven: frames until stop(frameInfo) says so (or max frames); every `every`-th frame kept. */
async function playFilm(name, { from = null, every = 1, maxFrames = 400, stop = null }, meta) {
  const P = await setUp(true);
  try {
    let cards = await G.readCards(P);
    const j = G.sliderIndex(cards[CARD], 'tw');
    if (from !== null) {                                     // the Twist taken there first: a held drag, let go
      const loc = G.sliderLoc(P, cards, CARD, 'tw');
      await G.bringPanes(P, { card: CARD, slider: j });
      await G.holdDown(P, loc);
      await G.setHeld(P, loc, from);
      await P.page.clock.runFor(64);
      await G.letGo(P, loc); await G.park(P);
      await P.page.clock.runFor(600);
      cards = await G.readCards(P);
    }
    const geo = await G.bringPanes(P, { card: CARD, slider: j });
    if (!geo.inView) throw new Error('the panes and the card are not on the screen together');
    const film = newFilm(geo);
    const keep = async () => { const info = await G.readNow(P); film.add(await G.capture(P, geo, { scale: SCALE }), info.nums[CARD][1], info.nums); return info; };
    await keep();
    await P.F.locator(G.SEL.cards).nth(CARD).locator(G.SEL.playBtn).first().click();
    await G.park(P);
    let turned = 0, last = film.rows[0].value;
    for (let f = 1; f <= maxFrames; f++) {
      await P.page.clock.runFor(16);
      if (f % every) continue;
      const info = await keep();
      const tw = info.nums[CARD][1];
      let d = tw - last; if (d < -0.5) d += 1; turned += d; last = tw;
      if (stop && stop({ tw, turned, f })) break;
    }
    await writeFilm(name, P, geo, film, { ...meta, turned });
  } finally { await P.ctx.close(); }
}

try {
  for (const p of PATHS) {
    if (p === 'twist0') {
      const n = Number(flag('--steps', 100));
      await heldFilm('twist0', 'tw', () => Array.from({ length: n + 1 }, (_, i) => Number((-0.05 + (0.1 * i) / n).toFixed(4))), { what: 'Twist', title: 'Twist through 0 (held drag, steps of 0.001)' });
    } else if (p === 'length') {
      const n = Number(flag('--steps', 120));
      await heldFilm('length', 'L', (r) => Array.from({ length: n + 1 }, (_, i) => Number((r.min + ((r.max - r.min) * i) / n).toFixed(4))), { what: 'Length', title: 'Length along its track (held drag)' });
    } else if (p === 'wrap') {
      await playFilm('wrap', { from: 0.42, every: 1, maxFrames: 700, stop: ({ tw, turned }) => turned > 0.1 && tw > -0.45 && tw < -0.41 }, { what: 'Twist', title: 'Play through +1/2 (it comes in at -1/2): every frame of 16 ms' });
    } else if (p === 'play') {
      await playFilm('play', { every: EVERY, maxFrames: 400 }, { what: 'Twist', title: `Play for one turn (6.4 s of page time), every ${EVERY === 1 ? '' : EVERY + '-th '}frame` });
    }
  }
} finally { await B.close(); }
