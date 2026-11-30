#!/usr/bin/env node
// check.mjs — the browser gate of "PQRS kernel fields": the BUILT page in headless Chrome, at desktop 1280x900
// (scale 2) and phone 390x844 (scale 3, touch), through this job's browser door (tools/browser.mjs: a Chrome of the
// pool on the mini, else one on this Mac).
//
//   node tools/check.mjs [file | url] [--only desktop|phone] [--shots <dir>] [--checks a,b,...] [--quick]
//                        [--sigs 3333,2223] [--budget <seconds>] [--where auto|mini|local]
//       It takes about 30 min on the mini (tools/gate-remote.mjs: a Chrome of the mini, no tunnel) and about 55 min
//       from this Mac through the pool (default --budget 5400 s); --only, --checks and --sigs run parts of it.
//       default target: site/index.html of this page. A file inside the worktree is served from the worktree root,
//       another file from its own folder. --shots keeps the pictures the checks took (and every jump's two frames).
//       --checks runs only the named checks (names below); --quick: fewer steps (for work on the page: NOT the gate).
//       --sigs: the orbifolds of the NO JUMP sweeps (default: 3333,2223,2222 on the desktop, 3333 on the phone).
//
// Each check prints ONE line: "ok ...", "FAIL ..." or "skip ..." (its part of the page is not there: the reason
// follows). Exit code 1 if any line is FAIL (or the page cannot be opened), 0 otherwise.
//
// THE CHECKS (per viewport; the names are what --checks takes):
//   panes     both panes draw: a picture of each is not blank
//   presets   each preset chip opens: pressed, three cards with one cut, numbers, the address names it, both panes
//             draw; with the page's hook: the state is inside the region and the cut's Length on its track
//   typed     2346, 2299, 5789 typed in the field open (the same, for typed orders)
//   drags     each card's Twist and Length, dragged with the mouse: its number moves, BOTH other cards' numbers
//             change, and both panes' pixels change
//   colours   each card wears its partition's colour (PQ|RS #0072B2, PR|QS #D55E00, PS|QR #882E72), also after
//             each card was pressed
//   switch    a press on another card's slider WITHOUT moving it changes nothing: not one pixel of the Pattern pane,
//             the Surface pane or the cards differs by more than 1 of 255 (3333 after a Twist drag; 2345; 2223; 2222
//             with a Twist; and 3333 with another look when the kernel panel is there). First THE GAUGE: the start
//             picture against itself moved by one device pixel, i.e. what the every-pixel gate would see of a shift.
//   nojump    for each card: its Twist held and dragged across its whole range, -1/2 to +1/2, in 200 steps (through
//             0 and both ends), its Length across its slider's range (its track) in 120 steps, then a chain of small
//             Twist moves card 1, 2, 3, 1 (the first step after each change of card carries the flip): a picture of
//             BOTH panes at every step (one screenshot of their union, one pixel a css px). The rule is jumpscan's:
//             a step is suspect if its measure (the mean over the pane of the largest channel difference, 0..255;
//             the Pattern pane within 0.85 of its disc) is over 3 x the median of the steps that moved + 0.5, or
//             stands out from both neighbours (over 2.5 x the larger + 0.5). See "WHAT IS A JUMP" below.
//   play      each card's Play button, the page's clock DRIVEN (Playwright's fake clock: 500 frames of 16 ms = 8 s
//             of page time, a picture of both panes at every frame): the Twist goes round past +-1/2 at least once,
//             never goes back, rises at almost every frame; no frame-to-frame jump in either pane (the two rules
//             above) nor in any card's Length; then a press or a drag of a slider stops it, and it stays stopped
//   region    a Length dragged past either end of its slider stops there (with the hook: the slider's ends are the
//             track's); 60 random drags of random sliders (a fixed seed): never a NaN or an empty number, never a
//             state outside the region (the hook's state().allowed), and after 30 and 60 of them no slider is
//             frozen (each moves one way or the other when dragged)
//   look      (the kernel panel #kf-panel) each kernel slider swept over its range in 40 steps: the picture changes,
//             and continuously (the two rules); each style, each palette, each look preset applies (its button is
//             pressed, the sliders show the preset's numbers, the picture changes); the small reset brings the
//             opening look back; the address restores a look and the lines box, in a browser of its own
//   lines     the "Partition lines" box (#kf-lines) is off when the page opens; ticked, only thin lines are added
//             (and the Surface pane's thin loops appear: they follow the box; unticked, both panes are as they were)
//             to the Pattern pane (about 1 css px wide), the address says ln=; unticked, the pane is as it was
//   address   opening the address again (a browser of its own) restores orbifold, cut, numbers, look, lines, and
//             both panes' pictures (the turntable's view among them); the Pattern pane's picture is judged (the address holds its view)
//   tutorial  the Tutorial tab opens: sections, formulas typeset, no raw TeX, links only to the two allowed hosts
//   overflow  nothing is wider than the screen (Play and Tutorial)
//   layout    the panes side by side; on the phone: tap targets at least 44 px, sliders 44 px tall, field text 16 px
//   errors    no console error and no page error during all of the above
// and once ('words'): the page's text holds none of the letter sequences a publish refuses.
//
// WHAT IS A JUMP. A continuous change can be fast: the solid of the Surface pane is flat at Twist 0 and +-1/2 and
// its thickness grows like the square root of the Twist's distance from there, so the first step out of a flat state
// is 3 to 5 times an ordinary one (measured on PQRS pillows: 6.7 against a median of 1.4). A jump does not shrink
// when the step does; a continuous change does. So a suspect step is looked at again, finer:
//   1. COARSE: the sweep's steps, two rules on each pane's step measure (jumpscan's: > 3 x the median of the steps that
//      moved + 0.5; and > 2.5 x the larger neighbour + 0.5), and jumpscan's rule on each pane's MEAN COLOUR (a jump of
//      the palette shows there however fast the pattern moves). Such steps are suspects.
//   2. FINE WINDOWS: ten steps of the slider's own 0.001 (a Twist; a fifth of a step for a Length), approached from
//      below, round every suspect, and always at Twist 0, at both ends, and wherever the page's bookkeeping changed in
//      the sweep (window.__pqrs.state(): which loop is the cut, the triangle, the order of the cone points; the
//      solid's swaps). A fine step is suspect if it breaks both step rules (or the colour rule) within its window.
//   3. LEVELS through the page's hook (window.__pqrs.set({ tw | L }, { key, dragging: true })): an interval refined
//      five-fold four times, the largest fifth refined next, each level approached from below (the page's
//      bookkeeping has hysteresis: at Twist 0 the triangle depends on the side it came from). ALWAYS at Twist 0, +-1/2
//      and at the bookkeeping's changes (a small jump on the solid's fast cusp shows only here), and at every fine
//      suspect. A jump keeps its size from level to level (the last level's top >= 0.6 of the level before); the
//      square root's start keeps 0.45 (measured 0.49, 0.45 on pillows), a smooth change 0.2 to 0.3.
//   A step is a JUMP (FAIL) when the levels say so; coarse suspects that no fine window confirms are listed as
//   "steep" on the ok line. Without the hook a fine suspect is a FAIL (it cannot be refined below the slider's step).
//   Play cannot be refined (its frames are the finest steps there are): a frame over 3 x the median of the 30 frames
//   round it + 0.5, or over both neighbours, is a JUMP; frames over the run's own limit but not over these are steep.
//   What it does not see: a jump smaller than about twice the ordinary step of its pane away from Twist 0, +-1/2 and
//   the bookkeeping's changes, that does not move the pane's mean colour (planted on pillows: a 20-degree hue turn at
//   Twist 1/4 hid in the comma print's 10.6 a step before the colour rule was added).
//
// HOW PIXELS ARE READ. Never from a canvas: Chrome's screenshots of the page (CDP Page.captureScreenshot of the
// union of the two panes; Playwright element screenshots for the cards), PNG decoded in node (gate-measures.mjs).
// Sweeps and Play at one pixel a css px; the still checks (switch, lines, address) at the device's own pixels.
// Pictures are compared on one machine only (the mini's pool, or this Mac's Chrome, never one against the other).
// While a slider is swept the mouse button is held on its thumb (the page sees a grab, as from a person) and the
// value is set with input events; the Surface pane's labels are left as they are (what he sees).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser, ROOT } from './browser.mjs';
import { viewportOf } from './pagekit.mjs';
import * as G from './gate-page.mjs';
import * as M from './gate-measures.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { SEL } = G;

// ---- arguments ---------------------------------------------------------------------------------------------------
const argv = process.argv.slice(2);
const VALUED = ['--only', '--shots', '--budget', '--checks', '--sigs', '--where', '--seed'];
const flag = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
const positional = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && VALUED.includes(argv[i - 1])));
const target = positional[0] || path.resolve(HERE, '../site/index.html');
const only = flag('--only', null), shotsDir = flag('--shots', null), QUICK = argv.includes('--quick');
const budgetMs = 1000 * Number(flag('--budget', QUICK ? 1200 : 5400));   // the whole gate: ~30 min on the mini, ~55 through the pool
const CHECKS = flag('--checks', null) ? new Set(flag('--checks', '').split(',').map((s) => s.trim()).filter(Boolean)) : null;
const want = (name) => !CHECKS || CHECKS.has(name);
const SIGS = flag('--sigs', null) ? flag('--sigs', '').split(',') : null;
const SEED = Number(flag('--seed', 20261129));

// the steps of the sweeps (decision 5 and the brief: 200 Twist steps, 120 Length steps, 40 per kernel slider)
const N_TW = QUICK ? 50 : 200, N_L = QUICK ? 30 : 120, N_K = QUICK ? 12 : 40, WIN = QUICK ? 6 : 10, LEVELS = QUICK ? 3 : 4;
const PLAY_FRAMES = QUICK ? 150 : 500, FRAME_MS = 16;
const RULE = { factor: 3, add: 0.5 }, SPIKE = { k: 2.5, add: 0.5 };
const PART_HEX = { '01|23': '#0072B2', '02|13': '#D55E00', '03|12': '#882E72' };
const LOOK_PRESETS = {           // decision 1: [style, palette, alpha, omega, beta, mu]
  pinwheels: ['print', 'mint', 2.1, 0.5, 1, 1.0], beads: ['print', 'mint', 3.2, 0.3, 1, 0.9],
  wells: ['contours', 'emerald', 1.8, 1.2, 1, 0.6], glass: ['glass', 'emerald', 2.1, 0.5, 1, 1.0],
};
const DEFAULT_LOOK = { style: 'print', palette: 'mint', alpha: 2.1, omega: 0.5, beta: 1, mu: 1 };
const LOOK_HASH_KEYS = ['st', 'pal', 'a', 'w', 'b', 'mu', 'ln'];
const TUTORIAL_MIN_SECTIONS = 4, TUTORIAL_MIN_FORMULAS = 8;
// the three letter sequences a publish refuses (pillows SPEC 1.8), spelt in halves so that this file does not hold them
const REFUSED = ['rec' + 'order', 'rec' + 'ording', 'trans' + 'cri'];

// ---- the verdict lines ---------------------------------------------------------------------------------------------
const tally = { ok: 0, FAIL: 0, skip: 0 };
const DEBUG = !!process.env.GATE_DEBUG;
const dbg = (...a) => { if (DEBUG) console.error(`[gate ${((Date.now() - started) / 1000).toFixed(1)} s]`, ...a); };
function say(verdict, where, name, detail) {
  tally[verdict]++;
  console.log(`${verdict} ${where} ${name}${detail ? ': ' + detail : ''}`);
}
const pct = (x, digits = 2) => `${(100 * x).toFixed(digits)} %`;
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : String(x));
const f3 = (x) => (Number.isFinite(x) ? x.toFixed(3) : String(x));
const signed = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(3);
const rgbHex = (css) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css || ''); return m ? '#' + [m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase() : String(css); };
const names = { '01|23': 'PQ|RS', '02|13': 'PR|QS', '03|12': 'PS|QR' };
const nameOf = (key) => names[key] || key;

// ---- the target ----------------------------------------------------------------------------------------------------
let root = ROOT, rel = null, address = null, file = null;
if (/^https?:/i.test(target)) address = target;
else {
  file = path.resolve(/^file:/i.test(target) ? fileURLToPath(target) : target.split('#')[0]);
  if (!fs.existsSync(file)) {
    say('FAIL', 'page', 'open', `no built page at ${file} (the shell's owner builds it: npm run build)`);
    process.exit(1);
  }
  if (file.startsWith(ROOT + path.sep)) rel = path.relative(ROOT, file); else { root = path.dirname(file); rel = path.basename(file); }
}

const started = Date.now();
const B = await openBrowser({ root, where: flag('--where', process.env.PQRS_BROWSER || 'auto') });
const url = address || B.url(rel);
console.log(`check.mjs: ${url} (browser: ${B.where}${QUICK ? '; --quick: fewer steps, NOT the gate' : ''})`);
const watchdog = setTimeout(async () => {
  say('FAIL', 'page', 'time', `the check did not finish in ${budgetMs / 1000} s`);
  try { await B.close(); } catch (e) { /* closing anyway */ }
  process.exit(1);
}, budgetMs);

/** p, or an error after ms: a page whose script runs for ever must not stop the gate (pillows did, at Length 7). */
function withTimeout(p, ms, what) {
  let t;
  return Promise.race([Promise.resolve(p).finally(() => clearTimeout(t)), new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`the page did not answer for ${Math.round(ms / 1000)} s (${what})`)), ms); })]);
}
const LIMITS = { panes: 90, presets: 240, typed: 150, drags: 240, colours: 90, switch: 400, nojump: 3000, play: 900, region: 600, look: 900, lines: 150, address: 240, tutorial: 120, layout: 60, errors: 10 };

/** A seeded random number in [0, 1) (mulberry32): the random moves are the same at every run. */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

async function runViewport(vp) {
  const where = vp.name;
  let P = await G.openPage(B, url, vp);
  let shotNo = 0;
  const allErrors = () => P.errors;
  const errorsSeen = [];                                  // the errors of pages already closed
  const has = async (sel) => (await P.F.locator(sel).count()) > 0;
  const settle = (ms = 450) => P.page.waitForTimeout(ms);
  const save = (name, buf) => { if (!shotsDir) return; fs.mkdirSync(shotsDir, { recursive: true }); fs.writeFileSync(path.join(shotsDir, `${where}-${String(++shotNo).padStart(3, '0')}-${name}.png`), buf); };
  /** A Playwright screenshot of an element, decoded (device pixels). */
  async function shotEl(sel, label) {
    const buf = await P.F.locator(sel).first().screenshot({ timeout: 20000 });
    save(label, buf);
    return M.decodePng(buf);
  }
  /** Both panes in one picture (CDP), after bringing them into view (Q: another page than P). */
  async function shotPanes(label, scale = 'device', also = null, Q = null) {
    const geo = await G.bringPanes(Q || P, also);
    const cap = await G.capture(Q || P, geo, { scale });
    if (label) save(label, cap.png);
    return { geo, cap };
  }
  const readCards = () => G.readCards(P);
  const numbers = (cards) => cards.map((c) => G.numbersOf(c));
  const lineOf = (cards) => cards.map((c) => c.texts.join(' / ')).join(' | ');
  const hook = async (name) => G.hasHook(P, name);
  const pressChip = (sig) => G.pressChip(P, sig);
  const chipSigs = await P.F.locator(SEL.chips).evaluateAll((els, attr) => els.map((e) => e.getAttribute(attr)), SEL.chipAttr).catch(() => []);
  const gotPanes = (await has(SEL.patternPane)) && (await has(SEL.surfacePane));
  const gotCards = (await P.F.locator(SEL.cards).count()) >= 3;
  const kernel = await has(SEL.kfPanel);
  const hooks = await P.F.evaluate(() => (window.__pqrs ? Object.keys(window.__pqrs).filter((k) => typeof window.__pqrs[k] === 'function') : []));
  const H = (n) => hooks.includes(n);
  console.log(`[${where}] page hooks: ${hooks.length ? hooks.join(' ') : 'none'}; kernel panel: ${kernel ? 'yes' : 'no'}; chips ${chipSigs.join(' ')}`);
  /** The hook's region view of the state: { allowed, cutOff, off: [per card], tracks } or null. */
  const regionNow = async () => P.F.evaluate(() => {
    const h = window.__pqrs;
    if (!h || typeof h.state !== 'function') return null;
    const s = h.state(), c = typeof h.cards === 'function' ? h.cards() : null;
    return { allowed: s.allowed === undefined ? null : !!s.allowed, cards: c ? c.map((x) => ({ key: x.key, active: x.active, L: x.L, tw: x.tw, off: x.off === undefined ? null : !!x.off, track: x.track || null, lRange: x.lRange || null })) : null };
  });
  const regionText = (r) => (!r ? '' : `${r.allowed === null ? '' : r.allowed ? 'inside the region' : 'OUTSIDE the region'}${r.cards ? `; ${r.cards.map((c) => `${nameOf(c.key)}${c.active ? '*' : ''} ${c.off === null ? '' : c.off ? 'off its track' : 'on its track'}${c.track ? ` [${f3(c.track[0])}, ${f3(c.track[1])}]` : ''}`).join(', ')}` : ''}`);

  /** A fresh page in place of P (the old one may be stuck): its errors are kept. */
  async function reopen() {
    errorsSeen.push(...P.errors);
    try { await withTimeout(P.ctx.close(), 15000, 'closing the page'); } catch (e) { /* left to the browser's close */ }
    P = await G.openPage(B, url, vp);
  }
  /** Run one check; if it throws or runs past its limit: a FAIL line, and a fresh page for what follows. */
  async function guard(name, fn) {
    if (name !== 'tutorial' && !want(name)) return;
    const t0 = Date.now();
    try { await withTimeout(fn(), 1000 * (LIMITS[name] || 300) * (QUICK ? 1 : 1), `the check "${name}" ran past ${LIMITS[name] || 300} s`); }
    catch (err) {
      say('FAIL', where, name, `the check stopped after ${((Date.now() - t0) / 1000).toFixed(0)} s: ${String(err && err.message ? err.message : err).split('\n')[0].slice(0, 300)}`);
      await reopen();
    }
    dbg(`${name}: ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }

  // ---- panes -------------------------------------------------------------------------------------------------------
  async function panesDraw(label) {
    const { cap } = await shotPanes(label);
    const a = M.drawn(cap.pat), b = M.drawn(cap.surf);
    return { ok: M.isDrawn(a) && M.isDrawn(b), text: `pattern ${pct(a.share, 0)} drawn in ${a.colours} colours, surface ${pct(b.share, 0)} in ${b.colours}`, a, b, cap };
  }
  await guard('panes', async () => {
    if (!gotPanes) say('skip', where, 'panes', `no ${SEL.patternPane} or no ${SEL.surfacePane} in the page`);
    else {
      const p = await panesDraw('panes-first');
      say(p.ok ? 'ok' : 'FAIL', where, 'panes', p.text + (p.ok ? '' : ` (${M.isDrawn(p.a) ? 'the Surface' : 'the Pattern'} pane is blank)`));
    }
  });

  // ---- presets -----------------------------------------------------------------------------------------------------
  async function openedProblems(sig, hash, before, { typed = false } = {}) {
    const cards = gotCards ? await readCards() : [];
    const p = gotPanes ? await panesDraw(`${typed ? 'typed' : 'preset'}-${sig}`) : { ok: true, text: 'no panes' };
    const digits = (t) => t.split('').sort().join('');
    const m = /(?:^|[#&])k=(\d{4})(?:&|$)/.exec(hash);
    const named = (m && (typed ? digits(m[1]) === digits(sig) : m[1] === sig)) || (sig === '3333' && (hash === '' || hash === '#'));
    const problems = [];
    if (gotCards && (cards.length !== 3 || cards.filter((c) => c.active).length !== 1)) problems.push(`${cards.length} cards, ${cards.filter((c) => c.active).length} of them the cut`);
    if (gotCards && numbers(cards).some((n) => n.some((v) => !Number.isFinite(v)))) problems.push('a card shows no number');
    if (!named) problems.push(`the address does not name it (${hash || 'empty'})`);
    if (!p.ok) problems.push('a pane is blank');
    if (P.errors.length > before) problems.push(P.errors[before]);
    const r = await regionNow();
    if (r && r.allowed === false) problems.push('the state is outside the region (state().allowed is false)');
    if (r && r.cards) { const cut = r.cards.find((c) => c.active); if (cut && cut.off === true) problems.push(`the cut ${nameOf(cut.key)} opens with its Length off its track (${f3(cut.L)} outside [${cut.track ? cut.track.map(f3).join(', ') : '?'}])`); }
    return { problems, cards, p, r };
  }
  await guard('presets', async () => {
    if (!chipSigs.length) say('skip', where, 'presets', `no preset chip (${SEL.chips})`);
    else {
      const missing = G.PRESETS.filter((s) => !chipSigs.includes(s));
      if (missing.length) say('FAIL', where, 'presets', `no chip for ${missing.join(', ')} (decision 4: ${G.PRESETS.join(' ')})`);
      for (const sig of chipSigs) {
        const before = P.errors.length;
        await pressChip(sig);
        const pressed = await P.F.locator(`${SEL.chips}[${SEL.chipAttr}="${sig}"]`).first().getAttribute('aria-pressed');
        const hash = await G.hashNow(P);
        const { problems, cards, p, r } = await openedProblems(sig, hash, before);
        if (pressed !== 'true') problems.unshift('the chip is not pressed');
        say(problems.length ? 'FAIL' : 'ok', where, `preset ${sig}`, problems.length ? problems.join('; ') + ` [${p.text}]` : `${lineOf(cards)}; ${hash}; ${p.text}${r ? '; ' + regionText(r) : ''}`);
      }
    }
  });

  // ---- typed orders ------------------------------------------------------------------------------------------------
  await guard('typed', async () => {
    if (!(await has(SEL.field))) say('skip', where, 'typed', `no field ${SEL.field}`);
    else for (const sig of ['2346', '2299', '5789']) {
      const before = P.errors.length, field = P.F.locator(SEL.field).first();
      await field.scrollIntoViewIfNeeded();
      await field.fill(sig);
      await field.press('Enter');
      await G.park(P);
      await settle(1000);
      const hash = await G.hashNow(P);
      const { problems, cards, p, r } = await openedProblems(sig, hash, before, { typed: true });
      say(problems.length ? 'FAIL' : 'ok', where, `typed ${sig}`, problems.length ? problems.join('; ') + ` [${p.text}]` : `opens: ${hash}; ${lineOf(cards)}; ${p.text}${r ? '; ' + regionText(r) : ''}`);
      await field.fill('').catch(() => {});
    }
  });

  // ---- a Twist drag, a Length drag of each card: the other two cards and both panes follow -------------------------
  await guard('drags', async () => {
    if (!gotCards || !gotPanes) say('skip', where, 'drags', `no cards (${SEL.cards}) or no panes`);
    else {
      if (chipSigs.includes('3333')) await pressChip('3333');
      for (let i = 0; i < 3; i++) for (const which of ['tw', 'L']) {
        const word = which === 'tw' ? 'Twist' : 'Length';
        const c0 = await readCards(), n0 = numbers(c0);
        const s0 = await shotPanes(null, 'css', { card: i, slider: G.sliderIndex(c0[i], which) });
        const loc = G.sliderLoc(P, c0, i, which);
        let how = 'a mouse drag', d = await G.dragBy(P, loc, 0);
        await G.park(P); await settle(600);
        let c1 = await readCards();
        if (Math.abs(numbers(c1)[i][which === 'tw' ? 1 : 0] - n0[i][which === 'tw' ? 1 : 0]) < 1e-9) {
          how = 'a mouse drag the other way (the first moved nothing)';
          d = await G.dragBy(P, loc, (d.from - (await loc.evaluate((e) => Number(e.min)))) > 0.5 * ((await loc.evaluate((e) => Number(e.max))) - (await loc.evaluate((e) => Number(e.min)))) ? -0.22 : 0.22);
          await G.park(P); await settle(600);
          c1 = await readCards();
        }
        const n1 = numbers(c1), k = which === 'tw' ? 1 : 0;
        const s1 = await shotPanes(`drag-${i + 1}-${which}`, 'css', { card: i, slider: G.sliderIndex(c1[i], which) });
        const same = s0.geo.box.w === s1.geo.box.w && s0.geo.box.h === s1.geo.box.h;
        const dPat = same ? M.changedShare(s0.cap.pat, s1.cap.pat, 24) : 1, dSurf = same ? M.changedShare(s0.cap.surf, s1.cap.surf, 24) : 1;
        const others = [0, 1, 2].filter((j) => j !== i && n1[j].some((v, q) => Math.abs(v - n0[j][q]) > 1e-9)).length;
        const problems = [];
        if (Math.abs(n1[i][k] - n0[i][k]) < 1e-9) problems.push(`its ${word} did not move`);
        if (others < 2) problems.push(`only ${others} of the other two cards changed`);
        if (dPat < 0.005) problems.push(`the Pattern pane's pixels did not change (${pct(dPat)})`);
        if (dSurf < 0.005) problems.push(`the Surface pane's pixels did not change (${pct(dSurf)})`);
        if (!c1[i].active) problems.push('the card dragged is not the cut afterwards');
        say(problems.length ? 'FAIL' : 'ok', where, `drag ${nameOf(c0[i].key)} ${word}`, `${problems.length ? problems.join('; ') + ': ' : `by ${how}: Pattern ${pct(dPat, 1)}, Surface ${pct(dSurf, 1)} of the pixels changed; `}${lineOf(c0)}  ->  ${lineOf(c1)}`);
      }
    }
  });

  // ---- colours -----------------------------------------------------------------------------------------------------
  await guard('colours', async () => {
    if (!gotCards || !(await has(`${SEL.cards} ${SEL.cardSwatch}`))) say('skip', where, 'colours', `no cards or no ${SEL.cardSwatch}`);
    else {
      if (chipSigs.includes('3333')) await pressChip('3333');
      const look = async () => (await readCards()).map((c) => ({ key: c.key, hex: rgbHex(c.swatch) }));
      const c0 = await look(), problems = [];
      for (const c of c0) if (PART_HEX[c.key] && c.hex !== PART_HEX[c.key]) problems.push(`${nameOf(c.key)} wears ${c.hex}, not ${PART_HEX[c.key]}`);
      for (const i of [1, 2, 0]) {
        const cards = await readCards();
        await G.pressStill(P, G.sliderLoc(P, cards, i, 'tw'));
        await settle(300);
        const c1 = await look();
        if (JSON.stringify(c1) !== JSON.stringify(c0)) problems.push(`after a press on card ${i + 1} the colours read ${c1.map((c) => c.hex).join(', ')}`);
      }
      say(problems.length ? 'FAIL' : 'ok', where, 'colours', problems.length ? problems.join('; ') : `${c0.map((c) => `${nameOf(c.key)} ${c.hex}`).join(', ')}, whichever card was pressed last`);
    }
  });

  // ---- switch: a press without a move changes nothing ---------------------------------------------------------------
  async function switchOn(sig, pre = '') {
    if (sig && chipSigs.includes(sig)) await pressChip(sig);
    {                                                         // away from the symmetric opening state
      const c = await readCards(), k = Math.max(0, c.findIndex((x) => x.active));
      await G.dragBy(P, G.sliderLoc(P, c, k, 'tw'), 0.17);
      await G.park(P); await settle(800);
    }
    const first = await readCards(), start = Math.max(0, first.findIndex((c) => c.active));
    const order = [1, 2, 0].map((d) => (start + d) % 3);
    const tag = (label) => `${pre.trim() ? pre.trim() + '-' : ''}${label}-${sig}`;
    await G.park(P);
    let prevPat = await shotEl(SEL.patternPane, tag('switch-pattern-start'));
    let prevSurf = await shotEl(SEL.surfacePane, tag('switch-surface-start'));
    let prevCards = await shotEl(SEL.cardsBox, tag('switch-cards-start'));
    const gauge = M.changedShare(prevPat, M.shifted(prevPat, 1, 0), 1), gaugeS = M.changedShare(prevSurf, M.shifted(prevSurf, 1, 0), 1);
    say('ok', where, `${pre}switch ${sig} gauge`, `each start picture against itself one device pixel to the right: ${pct(gauge, 1)} of the Pattern pane's pixels and ${pct(gaugeS, 1)} of the Surface pane's differ by more than 1 of 255 (the gate below allows none)`);
    let n = 0;
    for (const i of order) {
      const which = n++ % 2 ? 'L' : 'tw', before = await readCards();
      let how = `its ${which === 'tw' ? 'Twist' : 'Length'} pressed and let go`;
      let pr = await G.pressStill(P, G.sliderLoc(P, before, i, which));
      await settle(500);
      let cards = await readCards();
      // what the cards SHOW must not change (their precise numbers may differ in the last bits: the engine recomputes
      // the other cards' loops from another cut; that is reported, not judged)
      const movedNums = () => JSON.stringify(cards.map((c) => c.texts)) !== JSON.stringify(before.map((c) => c.texts));
      const preciseDiff = () => Math.max(0, ...numbers(cards).flatMap((n, a) => n.map((v, b) => Math.abs(v - numbers(before)[a][b]))));
      if (pr.moved && H('set')) {
        // the press fell beside the thumb and moved it (the browser's doing, not the page's): numbers back, press again
        how = 'pressed again (the first press fell beside the thumb and moved it; the numbers were put back through the hook)';
        await P.F.evaluate(([key, L, tw]) => { window.__pqrs.set({ L, tw }, { key }); }, [before[i].key, G.numbersOf(before[i])[0], G.numbersOf(before[i])[1]]);
        await settle(500);
        prevPat = await shotEl(SEL.patternPane, tag(`switch-pattern-again-${i}`)); prevSurf = await shotEl(SEL.surfacePane, tag(`switch-surface-again-${i}`)); prevCards = await shotEl(SEL.cardsBox, tag(`switch-cards-again-${i}`));
        pr = await G.pressStill(P, G.sliderLoc(P, await readCards(), i, which));
        await settle(500);
        cards = await readCards();
      }
      const img = await shotEl(SEL.patternPane, tag(`switch-pattern-on-${i + 1}`));
      const surf = await shotEl(SEL.surfacePane, tag(`switch-surface-on-${i + 1}`));
      const cardsImg = await shotEl(SEL.cardsBox, tag(`switch-cards-on-${i + 1}`));
      const sizeOk = (a, b) => a.width === b.width && a.height === b.height;
      const raw = sizeOk(prevPat, img) ? M.changedShare(prevPat, img, 1) : 1, surfRaw = sizeOk(prevSurf, surf) ? M.changedShare(prevSurf, surf, 1) : 1, cardsRaw = sizeOk(prevCards, cardsImg) ? M.changedShare(prevCards, cardsImg, 1) : 1;
      const any = Math.max(sizeOk(prevPat, img) ? M.changedShare(prevPat, img, 0) : 1, sizeOk(prevSurf, surf) ? M.changedShare(prevSurf, surf, 0) : 1, sizeOk(prevCards, cardsImg) ? M.changedShare(prevCards, cardsImg, 0) : 1);
      const problems = [];
      if (pr.moved) problems.push(`the press moved the slider from ${pr.before} to ${pr.after}`);
      if (movedNums()) problems.push(`the press changed the numbers: ${lineOf(before)}  ->  ${lineOf(cards)}`);
      if (raw > 0) problems.push(`the Pattern pane changed: ${pct(raw, 4)} of its pixels differ by more than 1 of 255`);
      if (surfRaw > 0) problems.push(`the Surface pane changed: ${pct(surfRaw, 4)} of its pixels differ by more than 1 of 255`);
      // the cards are DOM drawn by the browser with shadows: one antialiased pixel at the foot of a tick under a
      // thumb's shadow was seen to move by 7 of 255 at 1 press in 12 on a card that was not pressed (pillows and this
      // page alike; dev/gate/exp-cardpixel.mjs). So the cards may have up to 4 pixels off by at most 16; the panes none.
      const cardsCount = sizeOk(prevCards, cardsImg) ? Math.round(cardsRaw * cardsImg.width * cardsImg.height) : Infinity;
      const cardsMax = sizeOk(prevCards, cardsImg) ? M.maxDiff(prevCards, cardsImg) : 255;
      if (cardsCount > 4 || cardsMax > 16) problems.push(`the cards changed their look: ${cardsCount} of their pixels differ by more than 1 of 255 (at most ${cardsMax})`);
      const cardsNote = cardsCount > 0 && cardsCount <= 4 && cardsMax <= 16 ? `; the cards: ${cardsCount} pixel${cardsCount > 1 ? 's' : ''} off by at most ${cardsMax} of 255 (the browser's antialiasing under a thumb's shadow, allowed)` : '';
      const pd = preciseDiff();
      const flipped = (cards[i].active ? `${nameOf(first[i].key)} is the cut now` : `${nameOf(first[i].key)} is not the cut (the page flips at the first move: see the chain of nojump)`) + (pd > 0 ? ` (the cards' precise numbers moved by ${pd.toExponential(1)} at most, not shown)` : '');
      const anyPanes = Math.max(sizeOk(prevPat, img) ? M.changedShare(prevPat, img, 0) : 1, sizeOk(prevSurf, surf) ? M.changedShare(prevSurf, surf, 0) : 1);
      say(problems.length ? 'FAIL' : 'ok', where, `${pre}switch ${sig} ${nameOf(first[i].key)}`, problems.length ? problems.join('; ') : `${how}: ${anyPanes === 0 ? 'not one pixel of either pane differs' : `no pixel of either pane differs by more than 1 of 255 (${pct(anyPanes, 2)} by exactly 1)`}${cardsNote}; ${flipped}`);
      prevPat = img; prevSurf = surf; prevCards = cardsImg;
    }
  }
  await guard('switch', async () => {
    if (!gotCards || !gotPanes) say('skip', where, 'switch', 'no cards or no panes');
    else {
      for (const sig of ['3333', '2345', '2223', '2222']) await switchOn(sig);
      if (kernel) {
        const b = P.F.locator(`${SEL.kfLook}[data-look="beads"]`).first();
        if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await G.park(P); await settle(600); await switchOn('3333', 'look '); }
        const r = P.F.locator(SEL.kfReset).first();
        if (await r.count()) { await r.scrollIntoViewIfNeeded(); await r.click(); await G.park(P); await settle(400); }
      }
    }
  });

  // ---- NO JUMP -----------------------------------------------------------------------------------------------------
  /**
   * A held sweep of card i's slider `which` through `values` (values[0] is where the drag starts: not compared;
   * null: where the slider is, untouched: the grab alone).
   * Returns { rows: [{ v, value, num, nums, sig, active, dp, ds, moved, png }], startPng, first, last, geo, regP }:
   * each row's png is the picture after its step (the one before is the previous row's, or startPng).
   */
  async function heldSweep(i, which, values) {
    const cards = await readCards();
    const j = G.sliderIndex(cards[i], which);
    await G.bringPanes(P, { card: i, slider: j });
    const loc = G.sliderLoc(P, cards, i, which);
    await G.holdDown(P, loc);
    let info = values[0] === null ? null : await G.stepTo(P, i, j, values[0]);
    await settle(values[0] === null ? 120 : 250);
    info = await G.stepTo(P, i, j, null);
    const geo = await G.panesOf(P);
    if (!geo.inView) { await G.letGo(P, loc); await G.park(P); return { error: `the panes and the card's slider are not on the screen together (the panes at ${Math.round(geo.box.y)}..${Math.round(geo.box.y + geo.box.h)} css px of ${vp.height})` }; }
    let prev = await G.capture(P, geo);
    const first = prev, regP = G.patRegion(geo, prev), k = which === 'tw' ? 1 : 0, rows = [], sig0 = info.sig;
    const c0 = { cp: M.meanColour(prev.pat, regP), cs: M.meanColour(prev.surf) };
    let lastNum = info.nums[i][k];
    for (let s = 1; s < values.length; s++) {
      info = await withTimeout(G.stepTo(P, i, j, values[s]), 30000, `card ${i + 1}'s ${which === 'tw' ? 'Twist' : 'Length'} set to ${values[s]}`);
      const cap = await withTimeout(G.capture(P, geo), 30000, 'a picture of the panes'), num = info.nums[i][k];
      rows.push({ v: values[s], value: info.value, num, nums: info.nums, sig: info.sig, active: info.active, dp: M.dist(prev.pat, cap.pat, regP), ds: M.dist(prev.surf, cap.surf), moved: Math.abs(num - lastNum) > 1e-9, png: cap.png, cp: M.meanColour(cap.pat, regP), cs: M.meanColour(cap.surf) });
      prev = cap; lastNum = num;
    }
    await G.letGo(P, loc); await G.park(P);
    // the release: the drag's last frame against the picture once the page has settled (a frame is a function of the
    // state: letting go must not redraw it otherwise, e.g. at another resolution)
    await settle(450);
    const released = await G.capture(P, geo);
    const rel = released.pat.width === prev.pat.width && released.pat.height === prev.pat.height
      ? { dp: M.dist(prev.pat, released.pat, regP), ds: M.dist(prev.surf, released.surf), any: Math.max(M.changedShare(prev.pat, released.pat, 1), M.changedShare(prev.surf, released.surf, 1)) }
      : { dp: 255, ds: 255, any: 1 };
    return { rows, startPng: first.png, first, last: prev, released, rel, geo, regP, sig0, c0 };
  }
  const pngBefore = (sw, rows, x) => (x > 0 ? rows[x - 1].png : sw.startPng);
  /** The steps whose pane's MEAN COLOUR jumps (jumpscan's rule on the colour series, + 0.25 of 255). */
  function colourSuspects(sw) {
    const out = {};
    for (const [pane, k] of [['pat', 'cp'], ['surf', 'cs']]) {
      const series = [sw.c0[k], ...sw.rows.map((r) => r[k])], steps = M.colourSteps(series);
      out[pane] = M.jumpRule(steps, { factor: 3, add: 0.25, moved: sw.rows.map((r) => r.moved) }).jumps;
    }
    return out;
  }
  /** Judge one list of steps (two panes): the steps that break jumpscan's rule and the ones that spike. */
  function judge(rows) {
    const out = {};
    for (const [pane, key] of [['pat', 'dp'], ['surf', 'ds']]) {
      const ds = rows.map((r) => r[key]), moved = rows.map((r) => r.moved || r[key] > 0.02);
      const rule = M.jumpRule(ds, { ...RULE, moved }), spikes = M.spikeRule(ds, SPIKE);
      out[pane] = { ...rule, spikes, ds };
    }
    return out;
  }
  /** A fine window: WIN steps from lo upward (approached from below), the slider's own resolution at most. */
  async function fineWindow(i, which, lo, hi, approach) {
    const vals = [];
    if (approach !== null && approach < lo - 1e-12) vals.push(approach);
    for (let s = 0; s <= WIN; s++) vals.push(Number((lo + ((hi - lo) * s) / WIN).toFixed(6)));
    const sw = await heldSweep(i, which, vals);
    if (sw.error) return sw;
    const cut = approach !== null && approach < lo - 1e-12 ? 1 : 0, rows = sw.rows.slice(cut);
    const j = judge(rows), cj = colourSuspects({ ...sw, rows, c0: cut ? { cp: sw.rows[0].cp, cs: sw.rows[0].cs } : sw.c0 });
    const suspects = [];
    for (const pane of ['pat', 'surf']) {
      const both = [...new Set([...j[pane].jumps.filter((x) => j[pane].spikes.includes(x)), ...cj[pane]])];
      for (const x of both) suspects.push({ pane, idx: x, a: x > 0 ? rows[x - 1].num : lo, b: rows[x].num, d: rows[x][pane === 'pat' ? 'dp' : 'ds'], limit: j[pane].limit, pngA: pngBefore(sw, sw.rows, x + cut), pngB: rows[x].png });
    }
    return { rows, j, suspects };
  }
  /**
   * LEVELS: [a, b] refined five-fold, level after level, through the page's hook (window.__pqrs.set), each level
   * approached from below (the sweep's side: the page's bookkeeping, e.g. the triangle chosen at Twist 0, depends on
   * the side it came from). The first level is shared by both panes; then each pane goes on with its own largest part.
   * Returns { pat: { tops, verdict, ratio, text }, surf: {...} } (gate-measures levelsVerdict: 'jump' if the last
   * level's top keeps >= 0.6 of the one before).
   */
  async function levelsAt(key, which, a, b, geo, regP, panes = ['pat', 'surf']) {
    const minV = which === 'tw' ? -0.5 : -Infinity;
    const partsOf = async (lo, hi) => {
      const w = (hi - lo) / 5;
      if (lo - (hi - lo) >= minV) await G.hookSet(P, key, which, lo - (hi - lo));
      await G.hookSet(P, key, which, lo);
      await settle(40);
      let prev = await withTimeout(G.capture(P, geo), 30000, 'a picture of the panes');
      const parts = { pat: [], surf: [] };
      for (let s = 1; s <= 5; s++) {
        await withTimeout(G.hookSet(P, key, which, lo + w * s), 30000, `the hook set ${which} = ${lo + w * s}`);
        const cap = await withTimeout(G.capture(P, geo), 30000, 'a picture of the panes');
        parts.pat.push(M.dist(prev.pat, cap.pat, regP)); parts.surf.push(M.dist(prev.surf, cap.surf));
        prev = cap;
      }
      return { parts, w };
    };
    // both panes walk the same intervals while their largest parts agree; where they part, each goes on alone
    const out = {}, track = {};
    for (const pane of panes) track[pane] = { lo: a, hi: b, tops: [], text: [] };
    let groups = [panes.slice()], level = 0, cache = new Map();
    while (level < LEVELS && groups.length) {
      const next = [];
      for (const g of groups) {
        const { lo, hi } = track[g[0]], keyI = `${lo}:${hi}`;
        const cur = cache.get(keyI) || await partsOf(lo, hi);
        cache.set(keyI, cur);
        const moved = new Map();
        for (const pane of g) {
          const parts = cur.parts[pane], t = parts.indexOf(Math.max(...parts)), T = track[pane];
          T.tops.push(parts[t]); T.text.push(parts.map(f2).join(' '));
          T.lo = lo + cur.w * t; T.hi = T.lo + cur.w;
          const k2 = `${T.lo}:${T.hi}`;
          if (!moved.has(k2)) moved.set(k2, []);
          moved.get(k2).push(pane);
        }
        next.push(...moved.values());
      }
      groups = next; level++;
    }
    for (const pane of panes) { const T = track[pane]; out[pane] = { ...M.levelsVerdict(T.tops), tops: T.tops, text: T.text.join(' | '), at: [T.lo, T.hi] }; }
    return out;
  }
  function saveJump(label, pngA, pngB) {
    if (!shotsDir || !pngA || !pngB) return;
    save(`${label}-a`, pngA); save(`${label}-b`, pngB);
  }
  /**
   * One card, one slider. 1. the coarse sweep (200 Twist steps -1/2..+1/2, or 120 Length steps over the slider):
   * suspects by the two rules on each pane's step measure, and by jumpscan's rule on each pane's MEAN COLOUR (a jump
   * of the palette shows there however fast the pattern moves). 2. fine windows (ten steps of the slider's own 0.001
   * for a Twist, a fifth of a step for a Length, approached from below) at Twist 0 and both ends / both ends of the
   * Length, at each change of the page's bookkeeping, and round each suspect: a fine step is suspect if it breaks
   * both rules (or the colour rule) within its window. 3. LEVELS through the hook ALWAYS at Twist 0 and +-1/2 (where
   * the solid is flat and the engine keeps its books: a small jump on the solid's fast cusp shows only there) and at
   * the bookkeeping's changes, and at each fine suspect. A JUMP (FAIL) is a level verdict 'jump'; a coarse suspect
   * that no fine window confirms is listed as steep. Without the hook a fine suspect is a FAIL (it cannot be refined).
   */
  async function nojumpOne(sig, i, which) {
    const cards0 = await readCards(), key = cards0[i].key, word = which === 'tw' ? 'Twist' : 'Length';
    const name = `nojump ${sig} ${nameOf(key)} ${word}`;
    let lo, hi;
    if (which === 'tw') { lo = -0.5; hi = 0.5; }
    else { const sl = cards0[i].sliders[G.sliderIndex(cards0[i], 'L')]; lo = sl.min; hi = sl.max; }
    const N = which === 'tw' ? N_TW : N_L, step0 = (hi - lo) / N;
    const vals = []; for (let s = 0; s <= N; s++) vals.push(Number((lo + step0 * s).toFixed(6)));
    const sw = await heldSweep(i, which, vals);
    if (sw.error) { say('FAIL', where, name, sw.error); return; }
    const rows = sw.rows, j = judge(rows);
    const stopped = rows.filter((r) => !r.moved).length, notActive = rows.filter((r) => !r.active[i]).length;
    const colourJumps = colourSuspects(sw);
    // where to look finer
    const fineStep = which === 'tw' ? 0.001 : Math.max(0.001, Math.round((step0 / 5) * 1000) / 1000);
    const centres = new Map();                              // lo of each window -> why
    const addWin = (at, why) => {
      let a = Math.max(lo, Math.min(hi - fineStep * WIN, at - fineStep * (WIN / 2)));
      a = Number(a.toFixed(6));
      for (const [b0] of centres) if (Math.abs(b0 - a) < fineStep * WIN * 0.6) { centres.get(b0).push(why); return; }
      centres.set(a, [why]);
    };
    if (which === 'tw') { addWin(0, 'Twist 0'); addWin(-0.5, '-1/2'); addWin(0.5, '+1/2'); }
    else { addWin(lo, 'the low end'); addWin(hi, 'the high end'); }
    const events = [];
    rows.forEach((r, s) => { const p = s > 0 ? rows[s - 1].sig : sw.sig0; if (p && r.sig !== p) events.push({ at: r.num, from: s > 0 ? rows[s - 1].num : vals[0] }); });
    for (const e of events.slice(0, 6)) addWin(e.at, 'bookkeeping');
    const coarse = [];
    for (const pane of ['pat', 'surf']) for (const x of new Set([...j[pane].jumps, ...j[pane].spikes, ...colourJumps[pane]])) coarse.push({ pane, idx: x, at: rows[x].num, d: rows[x][pane === 'pat' ? 'dp' : 'ds'], colour: colourJumps[pane].includes(x) });
    for (const c of coarse) { addWin(c.at - step0 / 2, 'suspect'); saveJump(`jump-${sig}-${i + 1}-${which}-coarse-${c.idx + 1}`, pngBefore(sw, rows, c.idx), rows[c.idx].png); }
    // the fine windows
    const fine = [];
    let fineMax = { pat: 0, surf: 0 };
    for (const [a, why] of centres) {
      const b = Math.min(hi, a + fineStep * WIN);
      const approach = a - fineStep * WIN > lo - 1e-12 ? Number((a - fineStep * WIN).toFixed(6)) : null;
      const fw = await fineWindow(i, which, a, b, approach);
      if (fw.error) { fine.push({ why, error: fw.error }); continue; }
      fineMax = { pat: Math.max(fineMax.pat, fw.j.pat.max), surf: Math.max(fineMax.surf, fw.j.surf.max) };
      fine.push({ a, b, why, fw });
    }
    const fineSuspects = fine.flatMap((f) => (f.fw ? f.fw.suspects.map((x) => ({ ...x, why: f.why })) : []));
    const steep = coarse.filter((c) => !fineSuspects.some((x) => x.pane === c.pane && x.a >= c.at - step0 - 1e-9 && x.b <= c.at + 1e-9));
    // the levels: at the event points always, and at every fine suspect
    const canRefine = H('set') && H('state');
    const points = [];
    if (which === 'tw') points.push({ a: -0.0025, b: 0.0025, why: 'Twist 0' }, { a: -0.5, b: -0.4975, why: '-1/2' }, { a: 0.4975, b: 0.5, why: '+1/2' });
    for (const e of events.slice(0, 3)) { const c = (e.from + e.at) / 2, h = Math.max(step0 / 2, 0.0025); points.push({ a: Math.max(lo, c - h), b: Math.min(hi, c + h), why: 'bookkeeping' }); }
    for (const x of fineSuspects.slice(0, 4)) points.push({ a: x.a, b: x.b, why: `fine suspect (${x.why.join(', ')})`, suspect: x });
    const jumps = [], levelText = [], refinedSteep = [];
    if (!canRefine) for (const x of fineSuspects) jumps.push({ pane: x.pane, a: x.a, b: x.b, why: x.why, d: x.d, limit: x.limit, why2: 'the page has no hook to refine it (window.__pqrs.set)' });
    else for (const pt of points) {
      const lv = await levelsAt(key, which, pt.a, pt.b, sw.geo, sw.regP, pt.suspect ? [pt.suspect.pane] : ['pat', 'surf']);
      for (const pane of Object.keys(lv)) {
        const v = lv[pane];
        if (v.verdict === 'jump') jumps.push({ pane, a: v.at[0], b: v.at[1], why: pt.why, lv: v, d: pt.suspect ? pt.suspect.d : NaN, limit: pt.suspect ? pt.suspect.limit : NaN });
        else if (pt.suspect) refinedSteep.push({ pane, a: pt.a, b: pt.b, lv: v });
      }
      if (!pt.suspect) levelText.push(`${pt.why} ${['pat', 'surf'].map((pane) => `${pane === 'pat' ? 'P' : 'S'} ${lv[pane].tops.map(f2).join('>')}`).join(', ')}`);
      if (pt.suspect) saveJump(`jump-${sig}-${i + 1}-${which}-fine-${f3(pt.a)}`, pt.suspect.pngA, pt.suspect.pngB);
    }
    const paneText = (p, lab) => `${lab} median ${f2(j[p].median)}, largest ${f2(j[p].max)} at ${signed(rows[Math.max(0, j[p].worst)].num)} (limit ${f2(j[p].limit)})`;
    const head = `${rows.length} steps ${signed(vals[0])}..${signed(rows[rows.length - 1].num)}${stopped ? ` (${stopped} stopped)` : ''}: ${paneText('pat', 'Pattern')}; ${paneText('surf', 'Surface')}`;
    const fineText = `fine windows (${fine.length}, step ${fineStep}) at ${fine.map((f) => `${f.a !== undefined ? signed(f.a) : '?'} (${[...new Set(f.why)].join(', ')})`).join(', ')}: largest fine step Pattern ${f2(fineMax.pat)}, Surface ${f2(fineMax.surf)}`;
    const problems = [];
    if (notActive) problems.push(`the card was not the cut at ${notActive} of the steps`);
    for (const f of fine) if (f.error) problems.push(`a fine window: ${f.error}`);
    for (const x of jumps) problems.push(`JUMP in the ${x.pane === 'pat' ? 'Pattern' : 'Surface'} pane at ${word} ${signed(x.a)}..${signed(x.b)} (${Array.isArray(x.why) ? x.why.join(', ') : x.why})${x.lv ? `: refined five-fold ${x.lv.tops.length} times through the hook, the largest part goes ${x.lv.tops.map(f2).join(' > ')} (the last keeps ${f2(x.lv.ratio)} of the one before; a continuous change keeps 0.45 at most)` : `: ${f2(x.d)} against the window's limit ${f2(x.limit)}; ${x.why2}`}`);
    const steepText = [...steep.map((c) => `${c.pane === 'pat' ? 'Pattern' : 'Surface'} ${f2(c.d)} at ${signed(c.at)}${c.colour ? ' (its mean colour)' : ''}`), ...refinedSteep.map((x) => `${x.pane === 'pat' ? 'Pattern' : 'Surface'} ${signed(x.a)}..${signed(x.b)} (refined: ${x.lv.tops.map(f2).join(' > ')})`)];
    if (sw.rel.dp > j.pat.limit || sw.rel.ds > j.surf.limit) problems.push(`letting go redrew the panes by a mean of ${f2(sw.rel.dp)} / ${f2(sw.rel.ds)}: more than a step's limit`);
    const relText = `letting go: ${sw.rel.any === 0 ? 'not one pixel changed' : `${pct(sw.rel.any, 3)} of the pixels changed (mean ${f2(sw.rel.dp)} / ${f2(sw.rel.ds)})`}`;
    say(problems.length ? 'FAIL' : 'ok', where, name, `${problems.length ? problems.join('; ') + ' || ' : ''}${head}; ${relText}; ${fineText}${events.length ? `; bookkeeping changed at ${events.length} step(s)` : ''}${levelText.length ? `; levels (the largest part, level by level): ${levelText.join('; ')}` : ''}${steepText.length ? `; steep but continuous: ${steepText.join(', ')}` : '; no suspect step'}`);
  }
  /**
   * The chain: 10 small Twist steps (0.002) on card 1, then 2, then 3, then 1 again. Between two stretches the
   * next card is grabbed (its slider pressed: the flip); that "step" moves no slider and must change nothing, and
   * the first move after it must read like its neighbours. One list of steps for the rules. It starts away from the
   * symmetric opening state (the cut's Twist dragged by 0.17 of its track, as for "switch") and each stretch runs
   * away from the nearest flat state (Twist 0, +-1/2), where the solid changes fastest (a steep step is not a jump,
   * and the chain cannot be refined: its first steps carry the flip).
   */
  async function chain() {
    const rows = [], grabs = [], releases = [];
    let last = null;
    {
      const c = await readCards(), k = Math.max(0, c.findIndex((x) => x.active));
      await G.dragBy(P, G.sliderLoc(P, c, k, 'tw'), 0.17);
      await G.park(P); await settle(700);
    }
    for (const i of [0, 1, 2, 0]) {
      const cards = await readCards(), tw = G.numbersOf(cards[i])[1];
      const frac = tw - Math.floor(tw * 2) / 2;                  // past the flat state below: 0 .. 1/2
      const dir = frac < 0.25 ? 1 : -1;                          // towards the middle between two flat states
      const vals = [null];                 // the grab alone: the slider is not set to where it is (that would round it)
      for (let s = 1; s <= 10; s++) vals.push(Number((tw + dir * 0.002 * s).toFixed(3)));
      const sw = await heldSweep(i, 'tw', vals);
      if (sw.error) return { error: sw.error };
      if (last && last.pat.width === sw.first.pat.width && last.pat.height === sw.first.pat.height) grabs.push({ card: i, dp: M.dist(last.pat, sw.first.pat, sw.regP), ds: M.dist(last.surf, sw.first.surf), any: Math.max(M.changedShare(last.pat, sw.first.pat, 1), M.changedShare(last.surf, sw.first.surf, 1)) });
      sw.rows.forEach((r, s) => rows.push({ ...r, card: i, first: s === 0, moved: true, pngA: s === 0 ? sw.startPng : sw.rows[s - 1].png, tws: r.nums.map((n) => n[1]) }));
      releases.push({ card: i, ...sw.rel });
      last = sw.released;
    }
    return { rows, grabs, releases, j: judge(rows) };
  }
  await guard('nojump', async () => {
    if (!gotCards || !gotPanes) say('skip', where, 'nojump', 'no cards or no panes');
    else {
      const sigs = (SIGS || (QUICK || vp.phone ? ['3333'] : ['3333', '2223', '2222'])).filter((s) => chipSigs.includes(s) || !chipSigs.length);
      for (const sig of sigs) {
        for (let i = 0; i < 3; i++) {
          await pressChip(sig);
          await nojumpOne(sig, i, 'tw');
          await nojumpOne(sig, i, 'L');
        }
        await pressChip(sig);
        const ch = await chain();
        if (ch.error) say('FAIL', where, `nojump ${sig} chain`, ch.error);
        else {
          const bad = [];
          for (const pane of ['pat', 'surf']) for (const x of new Set([...ch.j[pane].jumps, ...ch.j[pane].spikes])) saveJump(`chain-${sig}-${pane}-step-${x + 1}`, ch.rows[x].pngA, ch.rows[x].png);
          for (const pane of ['pat', 'surf']) for (const x of new Set([...ch.j[pane].jumps, ...ch.j[pane].spikes])) bad.push(`${pane === 'pat' ? 'Pattern' : 'Surface'} ${f2(ch.j[pane].ds[x])} at step ${x + 1} (card ${ch.rows[x].card + 1}${ch.rows[x].first ? ', the first move after the card was grabbed' : ''}; the Twists then ${ch.rows[x].tws.map(signed).join(', ')})`);
          for (const g of ch.grabs) if (g.any > 0) bad.push(`grabbing card ${g.card + 1} (no move) changed ${pct(g.any, 3)} of the panes' pixels (by a mean of ${f2(g.dp)} / ${f2(g.ds)})`);
          for (const r of ch.releases) if (r.dp > ch.j.pat.limit || r.ds > ch.j.surf.limit) bad.push(`letting go of card ${r.card + 1} redrew the panes by a mean of ${f2(r.dp)} / ${f2(r.ds)}: more than a step's limit`);
          const relText = `; letting go changed ${pct(Math.max(...ch.releases.map((r) => r.any)), 3)} of the pixels at most (by a mean of ${f2(Math.max(...ch.releases.map((r) => r.dp)))} / ${f2(Math.max(...ch.releases.map((r) => r.ds)))})`;
          say(bad.length ? 'FAIL' : 'ok', where, `nojump ${sig} chain`, `${ch.rows.length} Twist steps of 0.002 on cards 1, 2, 3, 1, each stretch begun by grabbing a card that is not the cut: Pattern median ${f2(ch.j.pat.median)} largest ${f2(ch.j.pat.max)} (limit ${f2(ch.j.pat.limit)}), Surface median ${f2(ch.j.surf.median)} largest ${f2(ch.j.surf.max)} (limit ${f2(ch.j.surf.limit)}); the ${ch.grabs.length} grabs changed ${ch.grabs.every((g) => g.any === 0) ? 'not one pixel' : 'pixels'}${relText}${bad.length ? '; JUMP: ' + bad.join(', ') : ''}`);
        }
      }
    }
  });

  // ---- PLAY, the page's clock driven -------------------------------------------------------------------------------
  await guard('play', async () => {
    if (!gotCards || !(await has(SEL.playBtn))) say('skip', where, 'play', `no cards or no ${SEL.playBtn}`);
    else {
      const Q = await G.openPage(B, url, vp, { clock: true });
      try {
        const now = await Q.page.evaluate(() => Date.now());
        await Q.page.clock.pauseAt(now + 200);
        Q.clockOn = true;
        await Q.page.clock.runFor(400);
        const stopHow = [
          { what: "a press (no move) on PR|QS's Length", card: 1, which: 'L', drag: 0 },
          { what: 'a drag of its own Twist', card: null, which: 'tw', drag: 0.12 },
          { what: "a drag of PQ|RS's Length", card: 0, which: 'L', drag: 0.08 },
        ];
        for (let i = 0; i < 3; i++) {
          const c0 = await G.readCards(Q), key = c0[i].key, name = `play ${nameOf(key)}`;
          const r0 = await Q.F.evaluate(() => (window.__pqrs && typeof window.__pqrs.cards === 'function' ? window.__pqrs.cards().map((c) => ({ off: c.off, track: c.track })) : null));
          const geo = await G.bringPanes(Q, { card: i, slider: G.sliderIndex(c0[i], 'tw') });
          const btn = Q.F.locator(SEL.cards).nth(i).locator(SEL.playBtn).first();
          if (!geo.inView) { say('FAIL', where, name, 'the panes and the card are not on the screen together'); continue; }
          let prev = await G.capture(Q, geo);
          const regP = G.patRegion(geo, prev);
          await btn.click(); await G.park(Q);
          const rows = [];
          for (let f = 0; f < PLAY_FRAMES; f++) {
            await withTimeout(Q.page.clock.runFor(FRAME_MS), 30000, `Play's frame ${f + 1}`);
            const info = await G.readNow(Q);            // (the clock is paused: never wait for a frame here)
            const cap = await withTimeout(G.capture(Q, geo), 30000, 'a picture of the panes');
            rows.push({ info, dp: M.dist(prev.pat, cap.pat, regP), ds: M.dist(prev.surf, cap.surf), pa: shotsDir ? prev.png : null, pb: shotsDir ? cap.png : null });
            prev = cap;
          }
          const tws = rows.map((r) => r.info.nums[i][1]), s = M.twistSeries(tws);
          const Ls = rows.map((r) => r.info.nums.map((n) => n[0]));
          const playingAll = await G.readCards(Q);
          // (rows[f].info.playing: the buttons at every frame)
          // Play has no finer steps than its frames. A frame over jumpscan's limit (3 x the run's median + 0.5) that is
          // not over the LOCAL limit (3 x the median of the 30 frames round it + 0.5) nor a spike over both its
          // neighbours is a steep stretch (the solid through a flat state): listed. Over the local limit or a spike: a JUMP.
          const jj = {};
          for (const [pane, k] of [['pat', 'dp'], ['surf', 'ds']]) {
            const ds = rows.map((r) => r[k]);
            const rule = M.jumpRule(ds, { ...RULE, moved: ds.map((d) => d > 0.02) }), spikes = M.spikeRule(ds, SPIKE), local = M.localRule(ds, { half: 15, ...RULE });
            const bad = [...new Set([...local.jumps, ...spikes])].sort((a, b) => a - b);
            jj[pane] = { ...rule, spikes, local, bad, steep: rule.jumps.filter((x) => !bad.includes(x)), ds };
          }
          // the Lengths: a glide at the start is allowed (onto the track), a jump never
          let worstL = 0, glide = 0;
          for (let f = 1; f < Ls.length; f++) Ls[f].forEach((L, q) => { const d = Math.abs(L - Ls[f - 1][q]) / Math.max(0.05, Math.abs(L)); if (d > worstL) worstL = d; if (q === i && d > 1e-9) glide = f; });
          // stop it: a press or a drag of a slider
          const how = stopHow[i], sc = how.card === null ? i : how.card, sl = G.sliderLoc(Q, await G.readCards(Q), sc, how.which);
          if (how.drag) await G.dragBy(Q, sl, how.drag, 6); else await G.pressStill(Q, sl);
          await G.park(Q);
          await Q.page.clock.runFor(64);
          const after1 = await G.readCards(Q);
          await Q.page.clock.runFor(500);
          const after2 = await G.readCards(Q);
          const problems = [];
          if (!rows.every((r) => r.info.active[i])) problems.push(`the card was not the cut at ${rows.filter((r) => !r.info.active[i]).length} frames`);
          const pressedNow = playingAll.map((c) => c.playing);
          if (pressedNow[i] !== true || pressedNow.filter(Boolean).length !== 1) problems.push(`while it played the buttons pressed were ${JSON.stringify(pressedNow)}`);
          if (s.falls) problems.push(`the Twist WENT BACK at ${s.falls} frames (by ${f3(-s.worstFall)} turn at most)`);
          const longEnough = PLAY_FRAMES * FRAME_MS >= 6400;   // a whole turn at 0.16 turns a second: 6.25 s
          if (s.wraps < 1 && longEnough) problems.push(`the Twist did not come round in ${(PLAY_FRAMES * FRAME_MS / 1000).toFixed(1)} s (from ${f3(tws[0])} to ${f3(tws[tws.length - 1])}, ${f3(s.turns)} turn)`);
          const risingFrames = PLAY_FRAMES - Math.max(0, glide);
          if (s.rises < 0.9 * risingFrames) problems.push(`the Twist rose at only ${s.rises} of ${risingFrames} frames after the glide`);
          for (const pane of ['pat', 'surf']) if (jj[pane].bad.length) problems.push(`a JUMP in the ${pane === 'pat' ? 'Pattern' : 'Surface'} pane at frame${jj[pane].bad.length > 1 ? 's' : ''} ${jj[pane].bad.slice(0, 6).map((x) => `${x + 1} (${f2(jj[pane].ds[x])} against a local limit ${f2(jj[pane].local.limits[x])}${jj[pane].spikes.includes(x) ? ', a spike' : ''}; Twist ${f3(x > 0 ? tws[x - 1] : tws[0])} -> ${f3(tws[x])})`).join(', ')} (the run's median ${f2(jj[pane].median)})`);
          if (worstL > 0.05) problems.push(`a Length jumped by ${pct(worstL, 1)} of itself between two frames`);
          if (after1.some((c) => c.playing)) problems.push(`${how.what} did not stop it (${JSON.stringify(after1.map((c) => c.playing))})`);
          if (JSON.stringify(numbers(after1)) !== JSON.stringify(numbers(after2))) problems.push(`stopped by ${how.what}, the numbers still moved: ${lineOf(after1)}  ->  ${lineOf(after2)}`);
          for (const pane of ['pat', 'surf']) for (const x of jj[pane].bad.slice(0, 3)) saveJump(`play-${i + 1}-${pane}-jump-${x + 1}`, rows[x].pa, rows[x].pb);
          const off = r0 && r0[i] && r0[i].off ? `its Length was off its track: it glided onto it in ${glide} frames; ` : glide ? `its Length moved for ${glide} frames; ` : '';
          say(problems.length ? 'FAIL' : 'ok', where, name, `${problems.length ? problems.join('; ') + ' || ' : ''}${PLAY_FRAMES} frames of ${FRAME_MS} ms (the page's clock driven): ${off}the Twist rose at ${s.rises}, went back at ${s.falls}, came round ${s.wraps} time${s.wraps === 1 ? '' : 's'}${longEnough ? '' : ' (--quick: too short to have to)'}, ${f3(s.turns)} turn in all (${f3(tws[0])} .. ${f3(tws[tws.length - 1])}); Pattern median ${f2(jj.pat.median)} largest ${f2(jj.pat.max)} (limit ${f2(jj.pat.limit)}), Surface median ${f2(jj.surf.median)} largest ${f2(jj.surf.max)} (limit ${f2(jj.surf.limit)})${['pat', 'surf'].some((p) => jj[p].steep.length) ? `; steep but not standing out locally: ${['pat', 'surf'].flatMap((p) => jj[p].steep.slice(0, 4).map((x) => `${p === 'pat' ? 'Pattern' : 'Surface'} frame ${x + 1} (${f2(jj[p].ds[x])}, Twist ${f3(tws[x])})`)).join(', ')}` : ''}; no Length moved by more than ${pct(worstL, 2)} of itself in a frame; ${how.what} stopped it`);
        }
        // a card OFF its track: Play first glides its Length onto the track (about 0.4 s, eased), then turns
        if (H('open') && H('cards')) {
          let found = null;
          for (const sig of ['2299', '2229', '2239', '2345']) {
            await Q.F.evaluate((t) => window.__pqrs.open(t), sig); await G.park(Q); await Q.page.clock.runFor(900);
            const cs = await Q.F.evaluate(() => window.__pqrs.cards().map((c) => ({ key: c.key, active: c.active, off: c.off, track: c.track, L: c.L })));
            const k = cs.findIndex((c) => c.off === true);
            if (k >= 0) { found = { sig, k, c: cs[k] }; break; }
          }
          if (!found) say('skip', where, 'play glide', 'no signature of 2299 2229 2239 2345 opens with a card off its track');
          else {
            const { sig, k, c } = found, geo = await G.bringPanes(Q, { card: k, slider: 1 });
            let prev = await G.capture(Q, geo);
            const regP = G.patRegion(geo, prev), rows = [];
            await Q.F.locator(SEL.cards).nth(k).locator(SEL.playBtn).first().click(); await G.park(Q);
            for (let f = 0; f < 120; f++) {
              await withTimeout(Q.page.clock.runFor(FRAME_MS), 30000, `Play's frame ${f + 1}`);
              const info = await G.readNow(Q), cap = await G.capture(Q, geo);
              rows.push({ L: info.nums[k][0], tw: info.nums[k][1], dp: M.dist(prev.pat, cap.pat, regP), ds: M.dist(prev.surf, cap.surf) });
              prev = cap;
            }
            const offAfter = await Q.F.evaluate((i) => window.__pqrs.cards()[i].off, k);
            const target = c.L > c.track[1] ? c.track[1] : c.track[0];
            let glideEnd = rows.findIndex((r) => Math.abs(r.L - target) < 1e-6 || (c.L > c.track[1] ? r.L <= target + 1e-9 : r.L >= target - 1e-9));
            const dLs = rows.slice(1).map((r, i) => Math.abs(r.L - rows[i].L)), firstStep = Math.abs(rows[0].L - c.L);
            const problems = [];
            if (glideEnd < 0) problems.push(`in ${rows.length} frames (1.9 s) its Length did not reach its track (${f3(c.L)} -> ${f3(rows[rows.length - 1].L)}, track end ${f3(target)})`);
            else if (glideEnd > 60) problems.push(`the glide took ${glideEnd + 1} frames (${((glideEnd + 1) * FRAME_MS / 1000).toFixed(2)} s; about 0.4 s wanted)`);
            const monotone = rows.every((r, i) => i === 0 || (c.L > c.track[1] ? r.L <= rows[i - 1].L + 1e-12 : r.L >= rows[i - 1].L - 1e-12));
            if (!monotone) problems.push('the Length went back and forth on its way to the track');
            if (offAfter) problems.push('after the glide the page still says the card is off its track');
            const twAfter = rows.slice(Math.max(0, glideEnd + 1)).map((r) => r.tw), sT = M.twistSeries(twAfter);
            if (sT.falls) problems.push(`after the glide the Twist went back at ${sT.falls} frames`);
            if (glideEnd >= 0 && sT.rises < 0.8 * (twAfter.length - 1)) problems.push(`after the glide the Twist rose at only ${sT.rises} of ${twAfter.length - 1} frames`);
            for (const [pane, key2] of [['pat', 'dp'], ['surf', 'ds']]) {
              const ds = rows.map((r) => r[key2]), bad = [...new Set([...M.localRule(ds, { half: 15, ...RULE }).jumps, ...M.spikeRule(ds, SPIKE)])];
              if (bad.length) problems.push(`a JUMP in the ${pane === 'pat' ? 'Pattern' : 'Surface'} pane at frame${bad.length > 1 ? 's' : ''} ${bad.slice(0, 4).map((x) => `${x + 1} (${f2(ds[x])}, Length ${f3(rows[x].L)})`).join(', ')}`);
            }
            const Lspike = M.spikeRule(dLs, { k: 3, add: 1e-4 });
            if (Lspike.length) problems.push(`the Length jumped at frame${Lspike.length > 1 ? 's' : ''} ${Lspike.slice(0, 4).map((x) => x + 2).join(', ')}`);
            say(problems.length ? 'FAIL' : 'ok', where, `play glide ${sig} ${nameOf(c.key)}`, `${problems.length ? problems.join('; ') + ' || ' : ''}off its track at Play's press (Length ${f3(c.L)}, track [${f3(c.track[0])}, ${f3(c.track[1])}]): ${glideEnd < 0 ? `the Length did not reach the track (${f3(c.L)} -> ${f3(rows[rows.length - 1].L)})` : `the Length glided ${f3(c.L)} -> ${f3(target)} in ${glideEnd + 1} frames (${((glideEnd + 1) * FRAME_MS / 1000).toFixed(2)} s; first frame ${f3(firstStep)}, largest frame ${f3(Math.max(...dLs))}), ${monotone ? 'one way' : 'NOT one way'}`}; then the Twist rose at ${sT.rises} of ${Math.max(0, twAfter.length - 1)} frames; no frame stands out in either pane`);
            await Q.F.evaluate(() => window.__pqrs.play(null));
          }
        }
      } finally { errorsSeen.push(...Q.errors); await Q.ctx.close(); }
    }
  });

  // ---- REGION ------------------------------------------------------------------------------------------------------
  await guard('region', async () => {
    if (!gotCards) say('skip', where, 'region', 'no cards');
    else for (const sig of ['3333', '2223']) {
      if (chipSigs.includes(sig)) await pressChip(sig);
      const problems = [], notes = [];
      // 1. a Length dragged past either end of its slider stops there
      const endChecks = [];
      let afterEnd = null;
      for (const end of [1, -1]) {
        dbg(`region ${sig}: Length past its ${end > 0 ? 'high' : 'low'} end`);
        const cards = await readCards(), i = Math.max(0, cards.findIndex((c) => c.active));
        const loc = G.sliderLoc(P, cards, i, 'L');
        const t = await G.holdDown(P, loc);
        const xEnd = end > 0 ? t.box.x + t.box.width + 80 : t.box.x - 80;
        for (let s = 1; s <= 10; s++) { await P.page.mouse.move(t.x + ((xEnd - t.x) * s) / 10, t.y); await P.page.waitForTimeout(25); }
        await settle(150);
        const held = await loc.evaluate((e) => ({ value: Number(e.value), min: Number(e.min), max: Number(e.max) }));
        const r = await regionNow();
        await P.page.mouse.up(); await G.park(P); await settle(300);
        const c1 = await readCards(), L = G.numbersOf(c1[i])[0], want0 = end > 0 ? held.max : held.min;
        const txtEnd = await P.F.evaluate((S) => (document.querySelector(S.cardsBox) || document.body).innerText, SEL);
        if (afterEnd === null && (/NaN|Infinity|undefined/.test(txtEnd) || !Number.isFinite(L))) afterEnd = `at the ${end > 0 ? 'high' : 'low'} end of ${nameOf(cards[i].key)}'s Length the cards read "${txtEnd.replace(/\s+/g, ' ').slice(0, 120)}"`;
        if (Math.abs(L - want0) > 0.0015 && Math.abs(held.value - want0) > 0.0015) problems.push(`${nameOf(cards[i].key)}'s Length dragged past its ${end > 0 ? 'high' : 'low'} end reads ${f3(L)}, the slider's end is ${f3(want0)}`);
        const tr = r && r.cards ? r.cards[i].track : null;
        if (tr && !r.cards[i].off && Math.abs(want0 - tr[end > 0 ? 1 : 0]) > 0.002) problems.push(`${nameOf(cards[i].key)}'s Length slider ends at ${f3(want0)}, its track at ${f3(tr[end > 0 ? 1 : 0])}`);
        if (r && r.allowed === false) problems.push(`at the ${end > 0 ? 'high' : 'low'} end of ${nameOf(cards[i].key)}'s Length the state is outside the region`);
        notes.push(`${nameOf(cards[i].key)}'s Length past its ${end > 0 ? 'high' : 'low'} end stops at ${f3(L)} (slider [${f3(held.min)}, ${f3(held.max)}]${tr ? `, track [${f3(tr[0])}, ${f3(tr[1])}]` : ''})`);
        endChecks.push(end);
      }
      // 2. random moves (seeded), each checked; the frozen test before them and after 30 and 60
      const rand = rng(SEED + sig.charCodeAt(0) + (vp.phone ? 7 : 0));
      let nanAt = null, outside = 0, worstText = '', frozen = [], moves = 0, emptyAt = null, stuck = null;
      const looksBad = async (m) => {
        const c1 = await readCards(), txt = await P.F.evaluate((S) => (document.querySelector(S.cardsBox) || document.body).innerText + ' ' + [...document.querySelectorAll(`${S.patternPane}, ${S.surfacePane}`)].map((e) => e.innerText).join(' '), SEL);
        if (nanAt === null && /NaN|Infinity|undefined/.test(txt)) { nanAt = m; worstText = txt.match(/.{0,30}(NaN|Infinity|undefined).{0,20}/s)[0].replace(/\s+/g, ' '); }
        if (emptyAt === null && numbers(c1).some((n) => n.some((v) => !Number.isFinite(v)))) emptyAt = m;
      };
      const frozenTest = async () => {
        const out = [];
        for (let i = 0; i < 3; i++) for (const which of ['L', 'tw']) {
          const cards = await readCards(), loc = G.sliderLoc(P, cards, i, which), k = which === 'tw' ? 1 : 0, v0 = G.numbersOf(cards[i])[k];
          let moved = false;
          for (const fr of [0.07, -0.07]) {
            await G.dragBy(P, loc, fr, 5); await G.park(P); await settle(200);
            const v1 = G.numbersOf((await readCards())[i])[k];
            if (Math.abs(v1 - v0) > 1e-9) { moved = true; break; }
          }
          if (!moved) out.push(`${nameOf(cards[i].key)} ${which === 'tw' ? 'Twist' : 'Length'} at ${f3(v0)}`);
        }
        return out;
      };
      if (afterEnd) problems.push(afterEnd);
      frozen = frozen.concat((await withTimeout(frozenTest(), 90000, 'the frozen test before the random drags')).map((x) => `${x} (before the random drags)`));
      for (let m = 1; m <= 60; m++) {
        const i = Math.floor(rand() * 3), which = rand() < 0.5 ? 'L' : 'tw';
        let fr = (rand() * 2 - 1) * 0.45; if (Math.abs(fr) < 0.03) fr = 0.03 * Math.sign(fr || 1);
        const beforeLine = lineOf(await readCards());
        dbg(`region ${sig} move ${m}: card ${i + 1} ${which} by ${f2(fr)}; before: ${beforeLine}`);
        try {
          await withTimeout((async () => {
            const cards = await readCards();
            await G.dragBy(P, G.sliderLoc(P, cards, i, which), fr, 6);
            await G.park(P); await settle(120);
          })(), 30000, `random drag ${m}: ${which === 'tw' ? 'Twist' : 'Length'} of card ${i + 1} by ${f2(fr)} of its track`);
        } catch (err) { stuck = `${err.message}; the cards before it: ${beforeLine}`; break; }
        moves++;
        await looksBad(m);
        const r = await regionNow();
        if (r && r.allowed === false) outside++;
        if (m === 30 || m === 60) frozen = frozen.concat((await withTimeout(frozenTest(), 90000, `the frozen test after ${m} drags`)).map((x) => `${x} (after ${m} moves)`));
      }
      if (nanAt !== null) problems.push(`after move ${nanAt} the page shows "${worstText}"`);
      if (emptyAt !== null) problems.push(`after move ${emptyAt} a card shows no number`);
      if (outside) problems.push(`${outside} of the ${moves} moves left the state outside the region (state().allowed false)`);
      if (frozen.length) problems.push(`FROZEN: ${frozen.join('; ')} moved neither way when dragged`);
      if (stuck) problems.push(`the page STOPPED ANSWERING: ${stuck}`);
      say(problems.length ? 'FAIL' : 'ok', where, `region ${sig}`, `${problems.length ? problems.join('; ') + ' || ' : ''}${notes.join('; ')}; ${moves} random drags (seed ${SEED}): ${nanAt === null && emptyAt === null ? 'never a NaN or an empty number' : 'NaN seen'}${H('state') ? `, ${outside ? outside + ' outside' : 'always inside'} the region` : ' (no hook: the region itself not read)'}; before them and after 30 and 60 of them every slider moved when dragged${frozen.length ? ' EXCEPT the frozen ones' : ''}`);
      if (stuck) await reopen();
    }
  });

  // ---- REGION, a card off its track: its slider can only bring it back; its Twist stops at the region's edge ----------
  await guard('region', async () => {
    if (!gotCards || !H('open') || !H('cards')) { say('skip', where, 'region off-track', 'no hook to open a signature or to read the cards\' tracks (window.__pqrs.open, .cards)'); return; }
    let found = null;
    for (const sig of ['2299', '2229', '2239', '2345', '3333']) {
      await P.F.evaluate((t) => window.__pqrs.open(t), sig); await G.park(P); await settle(900);
      const r = await regionNow();
      const k = r && r.cards ? r.cards.findIndex((c) => c.off === true && !c.active) : -1;
      if (k >= 0) { found = { sig, k, r }; break; }
    }
    if (!found) { say('skip', where, 'region off-track', 'no signature of 2299 2229 2239 2345 3333 opens with a card off its track'); return; }
    const { sig, k } = found, problems = [];
    const c0 = found.r.cards[k], cards = await readCards(), loc = G.sliderLoc(P, cards, k, 'L');
    const sl = cards[k].sliders[G.sliderIndex(cards[k], 'L')], L0 = G.numbersOf(cards[k])[0];
    const tr = c0.track, above = L0 > tr[1];
    // its slider reaches no further away from the track than where it is
    const far = above ? sl.max : sl.min;
    if (Math.abs(far - L0) > 0.0015) problems.push(`its Length ${f3(L0)} is off its track [${f3(tr[0])}, ${f3(tr[1])}] but its slider reaches ${f3(far)}, further away`);
    // a drag away from the track: the Length does not go further away
    await G.dragBy(P, loc, above ? 0.2 : -0.2, 6); await G.park(P); await settle(400);
    const L1 = G.numbersOf((await readCards())[k])[0];
    if ((above && L1 > L0 + 1e-9) || (!above && L1 < L0 - 1e-9)) problems.push(`a drag away from the track moved its Length further away (${f3(L0)} -> ${f3(L1)})`);
    // its Twist, dragged both ways: it may stop at the region's edge, but it is never outside it and never frozen
    const tw0 = G.numbersOf((await readCards())[k])[1];
    const twLoc = () => G.sliderLoc(P, cards, k, 'tw');
    await G.dragBy(P, twLoc(), 0.3, 8); await G.park(P); await settle(400);
    const tA = G.numbersOf((await readCards())[k])[1], rA = await regionNow();
    await G.dragBy(P, twLoc(), -0.3, 8); await G.park(P); await settle(400);
    const tB = G.numbersOf((await readCards())[k])[1], rB = await regionNow();
    if (rA && rA.allowed === false) problems.push(`its Twist dragged up left the state outside the region (Twist ${f3(tA)})`);
    if (rB && rB.allowed === false) problems.push(`its Twist dragged down left the state outside the region (Twist ${f3(tB)})`);
    if (Math.abs(tA - tw0) < 1e-9 && Math.abs(tB - tA) < 1e-9) problems.push(`its Twist is FROZEN at ${f3(tw0)}: neither a drag up nor one down moved it`);
    // a drag toward the track brings it back (the slider's other end is the track's)
    await G.dragBy(P, loc, above ? -0.25 : 0.25, 6); await G.park(P); await settle(400);
    const L2 = G.numbersOf((await readCards())[k])[0], r2 = await regionNow();
    if ((above && !(L2 < L1)) || (!above && !(L2 > L1))) problems.push(`a drag toward the track did not move its Length (${f3(L1)} -> ${f3(L2)})`);
    say(problems.length ? 'FAIL' : 'ok', where, `region off-track ${sig}`, `${problems.length ? problems.join('; ') + ' || ' : ''}${nameOf(c0.key)} opens off its track (Length ${f3(L0)}, track [${f3(tr[0])}, ${f3(tr[1])}], slider [${f3(sl.min)}, ${f3(sl.max)}]); dragged away it stays at ${f3(L1)}; its Twist ${f3(tw0)} -> ${f3(tA)} -> ${f3(tB)} (${rA && rA.allowed !== false && rB && rB.allowed !== false ? 'inside the region throughout' : 'see above'}); dragged toward the track it comes to ${f3(L2)}${r2 && r2.cards ? (r2.cards[k].off ? ' (still off)' : ' (on its track)') : ''}`);
  });

  // ---- LOOK: the kernel panel -------------------------------------------------------------------------------------
  const lookNow = (Q = null) => (Q || P).F.evaluate((S) => {
    const panel = document.querySelector(S.kfPanel);
    if (!panel) return null;
    const pressed = (sel, attr) => [...panel.querySelectorAll(sel)].filter((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true' || b.classList.contains('on') || b.dataset.on === '1').map((b) => b.getAttribute(attr));
    const sliders = {};
    for (const r of panel.querySelectorAll('input[data-k]')) sliders[r.dataset.k] = { value: Number(r.value), min: Number(r.min), max: Number(r.max), step: r.step };
    const lines = document.querySelector(S.kfLines);
    return { sliders, style: pressed('[data-style]', 'data-style'), palette: pressed('[data-palette]', 'data-palette'), look: pressed('[data-look]', 'data-look'), lines: lines ? !!lines.checked : null };
  }, SEL);
  async function clickIn(sel) {
    const b = P.F.locator(sel).first();
    if (!(await b.count())) return false;
    // a control the page shows as not to be pressed (aria-disabled: the reset of a look that is the opening one) is left
    if ((await b.getAttribute('aria-disabled')) === 'true' || (await b.isDisabled())) { dbg(`not clicked (disabled): ${sel}`); return false; }
    dbg(`click ${sel}`);
    await b.scrollIntoViewIfNeeded({ timeout: 10000 });
    try { await b.click({ timeout: 10000 }); }
    catch (err) { throw new Error(`a click on ${sel} did not happen: ${String(err.message).split('\n')[0]}`); }
    await G.park(P); await settle(500);
    return true;
  }
  await guard('look', async () => {
    if (!kernel) say('skip', where, 'look', `no kernel panel (${SEL.kfPanel})`);
    else {
      if (chipSigs.includes('3333')) await pressChip('3333');
      await clickIn(SEL.kfReset);
      // 1. each kernel slider, swept over its range in N_K steps, held
      for (const k of G.KERNEL_KEYS) {
        const sel = `${SEL.kfPanel} input[data-k="${k}"]`;
        if (!(await has(sel))) { say('FAIL', where, `look ${k}`, `no slider ${sel}`); continue; }
        const loc = P.F.locator(sel).first();
        const r = await loc.evaluate((e) => ({ min: Number(e.min), max: Number(e.max), value: Number(e.value) }));
        let geo = await G.bringPanes(P, sel), held = true;
        const sliderSeen = await loc.evaluate((e) => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= window.innerHeight; });
        if (geo.inView && sliderSeen) { await G.holdDown(P, loc); }
        else {
          // (the phone: the panel lies below the cards, the panes at the top) the slider is set with input events only,
          // as a drag sets it, the panes on the screen; the page is told nothing of a mouse
          held = false;
          geo = await G.bringPanes(P);
        }
        await G.setHeld(P, loc, r.min); await settle(300);
        geo = await G.panesOf(P);
        if (!geo.inView) { if (held) await G.letGo(P, loc); say('FAIL', where, `look ${k}`, 'the panes are not on the screen'); continue; }
        let prev = await G.capture(P, geo);
        const regP = G.patRegion(geo, prev), first = prev;
        const rows = [];
        for (let s = 1; s <= N_K; s++) {
          const v = Number((r.min + ((r.max - r.min) * s) / N_K).toFixed(6));
          await G.setHeld(P, loc, v);
          await G.frames(P);
          const cap = await G.capture(P, geo);
          rows.push({ v, dp: M.dist(prev.pat, cap.pat, regP), ds: M.dist(prev.surf, cap.surf), moved: true, pa: shotsDir ? prev.png : null, pb: shotsDir ? cap.png : null });
          prev = cap;
        }
        if (held) await G.letGo(P, loc); else await loc.dispatchEvent('change');
        await G.park(P); await settle(300);
        const hash = await G.hashNow(P);
        const j = judge(rows), whole = M.changedShare(first.pat, prev.pat, 24);
        const problems = [];
        for (const pane of ['pat', 'surf']) { const bad = [...new Set([...j[pane].jumps, ...j[pane].spikes])]; if (bad.length) problems.push(`a JUMP in the ${pane === 'pat' ? 'Pattern' : 'Surface'} pane at ${bad.slice(0, 4).map((x) => `${f3(rows[x].v)} (${f2(j[pane].ds[x])})`).join(', ')} (median ${f2(j[pane].median)}, limit ${f2(j[pane].limit)})`); }
        if (whole < 0.01) problems.push(`the whole sweep changed only ${pct(whole)} of the Pattern pane`);
        const hk = { alpha: 'a', omega: 'w', beta: 'b', mu: 'mu' }[k];
        if (!new RegExp(`(^|[#&])${hk}=`).test(hash)) problems.push(`at the end of its range the address does not hold ${hk}= (${hash})`);
        for (const pane of ['pat', 'surf']) for (const x of [...new Set([...j[pane].jumps, ...j[pane].spikes])].slice(0, 2)) saveJump(`look-${k}-${pane}-jump-${x + 1}`, rows[x].pa, rows[x].pb);
        say(problems.length ? 'FAIL' : 'ok', where, `look ${k}`, `${problems.length ? problems.join('; ') + ' || ' : ''}${N_K} steps ${f3(r.min)}..${f3(r.max)}${held ? '' : ' (set by input events: the panes and the slider are not on the screen together)'}: Pattern median ${f2(j.pat.median)} largest ${f2(j.pat.max)} (limit ${f2(j.pat.limit)}), Surface median ${f2(j.surf.median)} largest ${f2(j.surf.max)} (limit ${f2(j.surf.limit)}); ${pct(whole, 0)} of the Pattern pane changed over the range; ${hash}`);
        await clickIn(SEL.kfReset);
      }
      // 2. styles, palettes, presets, reset
      const styles = await P.F.locator(SEL.kfStyle).evaluateAll((els) => els.map((e) => e.getAttribute('data-style')));
      for (const st of styles) {
        const before = await shotPanes(null, 'css');
        await clickIn(`${SEL.kfStyle}[data-style="${st}"]`);
        const after = await shotPanes(`look-style-${st}`, 'css');
        const L = await lookNow(), hash = await G.hashNow(P);
        const palettes = await P.F.locator(SEL.kfPalette).evaluateAll((els) => els.filter((e) => e.offsetParent !== null).map((e) => e.getAttribute('data-palette')));
        const dP = M.changedShare(before.cap.pat, after.cap.pat, 24), dS = M.changedShare(before.cap.surf, after.cap.surf, 24);
        const problems = [];
        if (!(L.style.length === 1 && L.style[0] === st)) problems.push(`the style buttons pressed are [${L.style.join(', ')}]`);
        if (st !== DEFAULT_LOOK.style && !/(^|[#&])st=/.test(hash)) problems.push(`the address does not say st= (${hash})`);
        const palOk = [];
        for (const pal of palettes) {
          const b0 = await shotPanes(null, 'css');
          await clickIn(`${SEL.kfPalette}[data-palette="${pal}"]`);
          const b1 = await shotPanes(`look-palette-${st}-${pal}`, 'css'), L2 = await lookNow();
          const d = M.changedShare(b0.cap.pat, b1.cap.pat, 24);
          if (!(L2.palette.length === 1 && L2.palette[0] === pal)) problems.push(`${pal}: the palette buttons pressed are [${L2.palette.join(', ')}]`);
          palOk.push(`${pal} ${pct(d, 0)}`);
        }
        if (st !== DEFAULT_LOOK.style && dP < 0.02) problems.push(`the Pattern pane changed by only ${pct(dP)}`);
        say(problems.length ? 'FAIL' : 'ok', where, `look style ${st}`, `${problems.length ? problems.join('; ') + ' || ' : ''}pressed alone; Pattern ${pct(dP, 0)}, Surface ${pct(dS, 0)} of the pixels changed; palettes (share of the Pattern pane each changed): ${palOk.join(', ') || 'none shown'}; ${hash}`);
      }
      const looks = await P.F.locator(SEL.kfLook).evaluateAll((els) => els.map((e) => e.getAttribute('data-look')));
      for (const lk of looks) {
        await clickIn(SEL.kfReset);
        const b0 = await shotPanes(null, 'css');
        await clickIn(`${SEL.kfLook}[data-look="${lk}"]`);
        const b1 = await shotPanes(`look-preset-${lk}`, 'css'), L = await lookNow(), exp = LOOK_PRESETS[lk];
        const problems = [];
        if (exp) {
          const [st, pal, a, w, b, mu] = exp, vals = { alpha: a, omega: w, beta: b, mu };
          for (const k of G.KERNEL_KEYS) if (L.sliders[k] && Math.abs(L.sliders[k].value - vals[k]) > 0.011) problems.push(`${k} reads ${L.sliders[k].value}, the preset's is ${vals[k]}`);
          if (L.style[0] !== st) problems.push(`style ${L.style.join(',')} (the preset's: ${st})`);
          if (L.palette[0] !== pal) problems.push(`palette ${L.palette.join(',')} (the preset's: ${pal})`);
        } else problems.push(`a look preset "${lk}" that decision 1 does not name`);
        const d = M.changedShare(b0.cap.pat, b1.cap.pat, 24);
        if (lk !== 'pinwheels' && d < 0.02) problems.push(`the Pattern pane changed by only ${pct(d)}`);
        say(problems.length ? 'FAIL' : 'ok', where, `look preset ${lk}`, `${problems.length ? problems.join('; ') + ' || ' : ''}${L.style[0]} / ${L.palette[0]}, ${G.KERNEL_KEYS.map((k) => `${k} ${L.sliders[k] ? L.sliders[k].value : '?'}`).join(', ')}; ${pct(d, 0)} of the Pattern pane changed from the opening look`);
      }
      {
        await clickIn(`${SEL.kfLook}[data-look="wells"]`);
        await clickIn(SEL.kfReset);
        const L = await lookNow(), hash = await G.hashNow(P), problems = [];
        for (const k of G.KERNEL_KEYS) if (L.sliders[k] && Math.abs(L.sliders[k].value - DEFAULT_LOOK[k]) > 0.011) problems.push(`${k} reads ${L.sliders[k].value}`);
        if (L.style[0] !== DEFAULT_LOOK.style || L.palette[0] !== DEFAULT_LOOK.palette) problems.push(`${L.style[0]} / ${L.palette[0]}`);
        const left = LOOK_HASH_KEYS.filter((k) => k !== 'ln' && new RegExp(`(^|[#&])${k}=`).test(hash));
        if (left.length) problems.push(`the address still holds ${left.join(', ')} (${hash})`);
        say(problems.length ? 'FAIL' : 'ok', where, 'look reset', problems.length ? problems.join('; ') : `back to ${DEFAULT_LOOK.style} / ${DEFAULT_LOOK.palette}, ${G.KERNEL_KEYS.map((k) => `${k} ${L.sliders[k] ? L.sliders[k].value : '?'}`).join(', ')}; ${hash || 'empty address'}`);
      }
      // 3. the address restores a look and the lines box, in a browser of its own
      {
        await clickIn(`${SEL.kfLook}[data-look="glass"]`);
        const loc = P.F.locator(`${SEL.kfPanel} input[data-k="alpha"]`).first();
        if (await loc.count()) { await G.dragBy(P, loc, 0.15, 6); await G.park(P); await settle(400); }
        if (await has(SEL.kfLines)) { const lb = P.F.locator(`label:has(${SEL.kfLines})`).first(); if (await lb.count()) await lb.click(); else await P.F.locator(SEL.kfLines).first().check(); await G.park(P); await settle(500); }
        const L = await lookNow(), hash = await G.hashNow(P), top = P.page.url().split('#')[0];
        const pics = await shotPanes('look-address-before', 'device');
        const P2 = await G.openPage(B, top + hash, vp);
        await P2.page.waitForTimeout(600);
        const L2 = await lookNow(P2), pics2 = await shotPanes('look-address-after', 'device', null, P2);
        const problems = [];
        for (const k of G.KERNEL_KEYS) if (!L2.sliders[k] || Math.abs(L2.sliders[k].value - L.sliders[k].value) > 0.011) problems.push(`${k} came back as ${L2.sliders[k] ? L2.sliders[k].value : 'nothing'} (was ${L.sliders[k].value})`);
        if (L2.style[0] !== L.style[0]) problems.push(`style ${L2.style[0]} (was ${L.style[0]})`);
        if (L2.palette[0] !== L.palette[0]) problems.push(`palette ${L2.palette[0]} (was ${L.palette[0]})`);
        if (L2.lines !== L.lines) problems.push(`the lines box came back ${L2.lines ? 'ticked' : 'unticked'}`);
        const same = pics.cap.pat.width === pics2.cap.pat.width && pics.cap.pat.height === pics2.cap.pat.height;
        const dP = same ? M.dist(pics.cap.pat, pics2.cap.pat) : 255, dS = same ? M.dist(pics.cap.surf, pics2.cap.surf) : 255;
        if (dP > 2) problems.push(`the Pattern pane differs: mean ${f2(dP)} of 255`);
        errorsSeen.push(...P2.errors);
        await P2.ctx.close();
        say(problems.length ? 'FAIL' : 'ok', where, 'look address', `${problems.length ? problems.join('; ') + ' || ' : ''}${hash} opens on ${L2.style[0]} / ${L2.palette[0]}, ${G.KERNEL_KEYS.map((k) => `${k} ${L2.sliders[k] ? L2.sliders[k].value : '?'}`).join(', ')}, lines ${L2.lines ? 'on' : 'off'}; the panes differ from the ones it was taken from by a mean of ${f2(dP)} (Pattern) and ${f2(dS)} (Surface) of 255`);
        await clickIn(SEL.kfReset);
        if (await has(SEL.kfLines) && (await P.F.locator(SEL.kfLines).first().isChecked())) { const lb = P.F.locator(`label:has(${SEL.kfLines})`).first(); if (await lb.count()) await lb.click(); else await P.F.locator(SEL.kfLines).first().uncheck(); await G.park(P); await settle(400); }
      }
    }
  });

  // ---- LINES ---------------------------------------------------------------------------------------------------------
  await guard('lines', async () => {
    if (!(await has(SEL.kfLines))) say('skip', where, 'lines', `no ${SEL.kfLines}`);
    else {
      // in a page of its own, opened as a reader opens it
      const P2 = await G.openPage(B, url, vp);
      const keep = P; P = P2;
      try {
        const box = P.F.locator(SEL.kfLines).first(), label = P.F.locator(`label:has(${SEL.kfLines})`).first();
        const press = async () => { if (await label.count()) { await label.scrollIntoViewIfNeeded(); await label.click(); } else await box.click(); await G.park(P); await settle(700); };
        const off0 = !(await box.isChecked()), hash0 = await G.hashNow(P);
        const a = await shotPanes('lines-0-off', 'device');
        await press();
        const on = await box.isChecked(), hash1 = await G.hashNow(P);
        const b = await shotPanes('lines-1-on', 'device');
        await press();
        const c = await shotPanes('lines-2-off-again', 'device'), hash2 = await G.hashNow(P);
        const W = a.cap.pat.width, Hh = a.cap.pat.height, f = a.cap.f, disc = G.patRegion(a.geo, a.cap);
        // the lines: what ticking changed, less what ticking and unticking changed anyway, less the cone marks
        const onMask = M.diffMask(a.cap.pat, b.cap.pat, 12), toggled = M.diffMask(a.cap.pat, c.cap.pat, 12);
        const pr = await P.F.evaluate(() => (window.__pqrs && typeof window.__pqrs.probe === 'function' ? window.__pqrs.probe() : null)).catch(() => null);
        const cam = await P.F.evaluate(() => { try { const c = window.__pqrs.camera(); const fc = document.querySelector('#pat-wrap canvas.kf-field') || [...document.querySelectorAll('#pat-wrap canvas')].sort((x, y) => y.width * y.height - x.width * x.height)[0]; return c ? { kind: c.kind, cx: c.cx, cy: c.cy, R: c.R, k: fc.width / fc.clientWidth } : null; } catch (e) { return null; } }).catch(() => null);
        const st = await P.F.evaluate(() => { try { const s = window.__pqrs.state(); return { kind: s.kind, orders: s.orders }; } catch (e) { return null; } });
        const cones = pr && Array.isArray(pr) ? pr.filter((q) => q && Array.isArray(q.css)).map((q) => ({ f: q.f, n: q.n, x: q.css[0] * f, y: q.css[1] * f })) : [];
        const markR = 7 * f;                                    // a cone mark is about 14 css px across
        const mask = new Uint8Array(W * Hh);
        let count = 0, inDisc = 0;
        for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (disc[i]) inDisc++;
          if (!onMask[i] || toggled[i] || !disc[i]) continue;
          if (cones.some((q) => (x + 0.5 - q.x) ** 2 + (y + 0.5 - q.y) ** 2 < markR * markR)) continue;
          mask[i] = 1; count++;
        }
        const share = count / Math.max(1, inDisc), lw = M.lineWidth(mask, W, Hh), widthCss = lw.width / f;
        dbg(`lines: capture ${a.cap.img.width} x ${a.cap.img.height} px of a box ${a.geo.box.w} x ${a.geo.box.h} css px: f = ${f}`);
        // the Surface pane's thin loops follow the box (polish round, Sun 29 Nov 2026): ticked they appear, unticked the pane
        // is as it was
        const dSurf = M.changedShare(a.cap.surf, b.cap.surf, 12), backSurf = M.changedShare(a.cap.surf, c.cap.surf, 1), backSurfMax = M.maxDiff(a.cap.surf, c.cap.surf);
        const rim = new Uint8Array(W * Hh); for (let i = 0; i < W * Hh; i++) rim[i] = disc[i] ? 0 : 1;
        const backIn = M.changedShare(a.cap.pat, c.cap.pat, 1, disc), backInMax = M.maxDiff(a.cap.pat, c.cap.pat, disc), backRim = M.changedShare(a.cap.pat, c.cap.pat, 1, rim), backRimMax = M.maxDiff(a.cap.pat, c.cap.pat, rim);
        // the gap between each cone point and the nearest line, as a hyperbolic distance in the cone point's own radius
        // (cosh r = 1 + n A / 8 pi, A = 2 pi (sum (1 - 1/n) - 2)); decision 4: the lines are held 0.3 own radii off
        let gapText = '', gapBad = [];
        if (cones.length && cam && st && st.kind === 'H' && cam.kind === 'H') {
          const A = 2 * Math.PI * (st.orders.reduce((t, n) => t + (1 - 1 / n), 0) - 2);
          const toDisc = (x, y) => [((x / f) * cam.k - cam.cx) / cam.R, (cam.cy - (y / f) * cam.k) / cam.R];
          const hyp = (p, q) => { const ax = q[0] - p[0], ay = q[1] - p[1], bx = 1 - (p[0] * q[0] + p[1] * q[1]), by = -(p[0] * q[1] - p[1] * q[0]); return 2 * Math.atanh(Math.min(0.999999, Math.hypot(ax, ay) / Math.hypot(bx, by))); };
          const gaps = cones.map((q) => {
            const r = Math.acosh(1 + (q.n * A) / (8 * Math.PI)), w0 = toDisc(q.x, q.y);
            let best = Infinity;
            for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) if (mask[y * W + x]) { const dd = (x - q.x) ** 2 + (y - q.y) ** 2; if (dd < 4 * (60 * f) ** 2) { const h = hyp(w0, toDisc(x + 0.5, y + 0.5)); if (h < best) best = h; } }
            return { f: q.f, own: best / r };
          });
          gapText = `; the nearest line to each cone point (its copy nearest the middle) at ${gaps.map((g) => (Number.isFinite(g.own) ? g.own.toFixed(2) : 'none within 60 px')).join(', ')} of its own radius`;
          gapBad = gaps.filter((g) => Number.isFinite(g.own) && g.own < 0.2);
        }
        const problems = [];
        if (!off0) problems.push('the box is ticked when the page opens');
        if (/(^|[#&])ln=/.test(hash0)) problems.push(`the opening address names the lines (${hash0})`);
        if (!on) problems.push('a press on its label did not tick it');
        if (share < 0.0005) problems.push(`ticked, only ${pct(share, 3)} of the disc changed`);
        if (share > 0.25) problems.push(`ticked, ${pct(share, 1)} of the disc changed: not thin lines`);
        if (widthCss > 2.6) problems.push(`the lines are about ${widthCss.toFixed(1)} css px wide (${lw.width} device px)`);
        if (!/(^|[#&])ln=/.test(hash1)) problems.push(`ticked, the address does not say ln= (${hash1})`);
        if (/(^|[#&])ln=/.test(hash2)) problems.push(`unticked, the address still says ln= (${hash2})`);
        if (backIn > 0 || backRim > 0) problems.push(`unticked, the Pattern pane is not as it was: inside the disc ${pct(backIn, 3)} of the pixels differ by more than 1 of 255 (at most ${backInMax}), at its rim ${pct(backRim, 3)} (at most ${backRimMax})`);
        if (gapBad.length) problems.push(`the lines come within ${gapBad.map((g) => g.own.toFixed(2)).join(', ')} own radii of a cone point (decision 4: 0.3)`);
        if (!(dSurf > 0)) problems.push('ticked, the Surface pane did not change (its loops follow the box)');
        if (backSurf > 0) problems.push(`unticked, the Surface pane is not as it was: ${pct(backSurf, 3)} of its pixels differ by more than 1 of 255 (at most ${backSurfMax})`);
        say(problems.length ? 'FAIL' : 'ok', where, 'lines', `${problems.length ? problems.join('; ') + ' || ' : ''}off when the page opens; ticked: ${pct(share, 2)} of the disc changed (the cone marks and what the toggle changes anyway left out), lines about ${widthCss.toFixed(1)} css px wide (median run ${lw.width} device px), the Surface pane ${pct(dSurf, 2)}; ${hash1}; unticked: inside the disc ${pct(backIn, 3)}, at the rim ${pct(backRim, 3)} of the pixels differ by more than 1${gapText}`);
      } finally { P = keep; errorsSeen.push(...P2.errors); await P2.ctx.close(); }
    }
  });

  // ---- ADDRESS -------------------------------------------------------------------------------------------------------
  await guard('address', async () => {
    if (!gotCards) say('skip', where, 'address', 'no cards');
    else {
      if (chipSigs.includes('2345')) await pressChip('2345');
      {
        const c = await readCards();
        await G.pressStill(P, G.sliderLoc(P, c, 2, 'tw'));
        await G.dragBy(P, G.sliderLoc(P, await readCards(), 2, 'tw'), 0.13);
        await G.park(P); await settle(500);
      }
      if (kernel) { await clickIn(`${SEL.kfLook}[data-look="wells"]`); if (await has(SEL.kfLines)) { const lb = P.F.locator(`label:has(${SEL.kfLines})`).first(); if (await lb.count()) await lb.click(); await G.park(P); await settle(400); } }
      // turn the solid a little (the turntable's view is part of the address)
      {
        const sb = await P.F.locator(SEL.surfacePane).first().boundingBox();
        if (sb) { await P.page.mouse.move(sb.x + sb.width * 0.5, sb.y + sb.height * 0.5); await P.page.mouse.down(); for (let s = 1; s <= 8; s++) { await P.page.mouse.move(sb.x + sb.width * (0.5 + 0.02 * s), sb.y + sb.height * (0.5 - 0.006 * s)); await P.page.waitForTimeout(30); } await P.page.mouse.up(); await G.park(P); await settle(1500); }
      }
      const read = (Q) => Q.F.evaluate((S) => ({
        chip: (document.querySelector(`${S.chips}[aria-pressed="true"]`) || { getAttribute: () => null }).getAttribute(S.chipAttr),
        cards: [...document.querySelectorAll(S.cards)].map((x) => ({ key: x.getAttribute(S.cardKeyAttr), active: x.getAttribute(S.cardActiveAttr) === 'true', values: [...x.querySelectorAll(S.cardValue)].map((o) => o.textContent.trim()) })),
        lines: document.querySelector(S.kfLines) ? document.querySelector(S.kfLines).checked : null,
      }), SEL);
      const viewOf = (Q) => Q.F.evaluate(() => { try { const u = window.__pqrs && window.__pqrs.surface ? window.__pqrs.surface() : null; return u && u.view ? u.view : null; } catch (e) { return null; } });
      const was = await read(P), hash = await G.hashNow(P), top = P.page.url().split('#')[0], lookWas = kernel ? await lookNow() : null, viewWas = await viewOf(P);
      const pics = await shotPanes('address-before', 'device');
      const P2 = await G.openPage(B, top + hash, vp);
      await P2.page.waitForTimeout(1200);
      const now = await read(P2), hashAgain = await G.hashNow(P2), viewNow = await viewOf(P2);
      const pics2 = await shotPanes('address-after', 'device', null, P2), lookAgain = kernel ? await lookNow(P2) : null;
      const problems = [];
      if (!hash || hash.length < 3) problems.push('the address is empty after the changes');
      if (hash && !/^#[A-Za-z0-9_.=%&/-]*$/.test(hash)) problems.push(`the address has a letter outside [A-Za-z0-9_.=%&/-]: ${hash}`);
      if (now.chip !== was.chip) problems.push(`orbifold ${was.chip} came back as ${now.chip}`);
      const wasKey = (was.cards.find((x) => x.active) || {}).key, nowKey = (now.cards.find((x) => x.active) || {}).key;
      if (wasKey !== nowKey) problems.push(`the cut ${nameOf(wasKey)} came back as ${nameOf(nowKey)}`);
      let worst = 0;
      was.cards.forEach((x, i) => x.values.forEach((v, n) => { const d = Math.abs(G.num(v) - G.num(((now.cards[i] || {}).values || [])[n])); worst = Math.max(worst, Number.isFinite(d) ? d : 9); }));
      if (worst > 0.0021) problems.push(`a card's number came back off by ${worst.toFixed(4)}`);
      if (now.lines !== was.lines) problems.push(`the lines box came back ${now.lines ? 'ticked' : 'unticked'}`);
      if (lookWas && lookAgain) {
        for (const k of G.KERNEL_KEYS) if (lookWas.sliders[k] && (!lookAgain.sliders[k] || Math.abs(lookAgain.sliders[k].value - lookWas.sliders[k].value) > 0.011)) problems.push(`${k} came back as ${lookAgain.sliders[k] ? lookAgain.sliders[k].value : 'nothing'}`);
        if (lookAgain.style[0] !== lookWas.style[0] || lookAgain.palette[0] !== lookWas.palette[0]) problems.push(`the look came back as ${lookAgain.style[0]} / ${lookAgain.palette[0]} (was ${lookWas.style[0]} / ${lookWas.palette[0]})`);
      }
      // the address the reopened page writes for itself must say the same: every key, every value
      const keysOf = (h) => Object.fromEntries(String(h || '').replace(/^#/, '').split('&').filter(Boolean).map((kv) => kv.split('=')));
      const ka = keysOf(hash), kb = keysOf(hashAgain);
      const differ = [...new Set([...Object.keys(ka), ...Object.keys(kb)])].filter((k) => ka[k] !== kb[k]);
      if (differ.length) problems.push(`the reopened page's own address differs in ${differ.map((k) => `${k} (${ka[k] ?? 'none'} -> ${kb[k] ?? 'none'})`).join(', ')}`);
      // the turntable's view, as the page reports it
      const angle = (v, k) => (v && Number.isFinite(Number(v[k])) ? Number(v[k]) : null);
      for (const k of ['az', 'el']) { const a = angle(viewWas, k), b = angle(viewNow, k); if (a !== null && (b === null || Math.abs(a - b) > 0.6)) problems.push(`the Surface's view ${k} came back as ${b} (was ${f2(a)})`); }
      // the pictures (verification round, Sun 29 Nov 2026: the address holds the pattern's view and the solid's pose now):
      // the Pattern pane must come back, a mean of at most 0.5 of 255 (its "Drag to slide" pill may show again); the
      // Surface pane is reported (its labels are placed afresh when a page opens; its "Drag to turn" pill shows again)
      const same = pics.cap.pat.width === pics2.cap.pat.width && pics.cap.pat.height === pics2.cap.pat.height;
      const dP = same ? M.dist(pics.cap.pat, pics2.cap.pat) : 255, dS = same ? M.dist(pics.cap.surf, pics2.cap.surf) : 255;
      if (dP > 0.5) problems.push(`the Pattern pane did not come back: a mean of ${f2(dP)} of 255`);
      errorsSeen.push(...P2.errors);
      await P2.ctx.close();
      say(problems.length ? 'FAIL' : 'ok', where, 'address', `${problems.length ? problems.join('; ') + ' || ' : ''}${hash} opens again on ${now.chip}, cut ${nameOf(nowKey)}, numbers within ${worst.toFixed(4)}${lookAgain ? `, ${lookAgain.style[0]} / ${lookAgain.palette[0]}, lines ${now.lines ? 'on' : 'off'}` : ''}${viewNow ? `, view az ${f2(angle(viewNow, 'az'))} el ${f2(angle(viewNow, 'el'))}` : ''}; it writes ${differ.length ? 'another' : 'the same'} address; the pictures differ from the ones it was taken from by a mean of ${f2(dP)} (Pattern) and ${f2(dS)} (Surface) of 255 (the Pattern judged: at most 0.5; the Surface's labels are placed afresh at an opening)`);
      if (kernel) { await clickIn(SEL.kfReset); if (await has(SEL.kfLines) && (await P.F.locator(SEL.kfLines).first().isChecked())) { const lb = P.F.locator(`label:has(${SEL.kfLines})`).first(); if (await lb.count()) await lb.click(); await settle(300); } }
    }
  });

  // ---- the Tutorial tab, and nothing wider than the screen ----------------------------------------------------------
  const overflow = () => P.F.evaluate(() => {
    const client = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('body *')].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').map((e) => ({ e, r: e.getBoundingClientRect() })).filter((x) => x.r.right > client + 0.5 && x.r.width > 0)
      .filter((x) => !x.e.parentElement || x.e.parentElement.getBoundingClientRect().right <= client + 0.5)          // the outermost ones
      .slice(0, 3).map((x) => `${x.e.tagName.toLowerCase()}${x.e.id ? '#' + x.e.id : ''}${x.e.className && typeof x.e.className === 'string' ? '.' + x.e.className.trim().split(/\s+/).join('.') : ''} to ${Math.round(x.r.right)} px`);
    return { scroll: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), client, wide };
  });
  const widthPlay = await overflow();
  let widthTut = null;
  if (want('tutorial') || want('overflow')) await guard('tutorial', async () => {
    if (!(await has(SEL.tabTutorial)) || !(await has(SEL.tutorial))) { if (want('tutorial')) say('skip', where, 'tutorial', `no ${SEL.tabTutorial} or no ${SEL.tutorial}`); }
    else {
      await P.F.locator(SEL.tabTutorial).first().click();
      await settle(600);
      const t = await P.F.evaluate((S) => {
        const root = document.querySelector(S.tutorial), shown = !root.hidden && getComputedStyle(root).display !== 'none';
        const clone = root.cloneNode(true);
        for (const e of clone.querySelectorAll('script, style, annotation, .katex-mathml, svg title, svg desc, mjx-assistive-mml')) e.remove();
        const text = clone.textContent;
        const formulas = root.querySelectorAll('.mjx-d, .mjx-i, .katex, mjx-container').length;
        const wide = [...root.querySelectorAll('.mjx-d, .katex-display')].filter((d) => d.scrollWidth > d.clientWidth + 1).length;
        return { shown, wide, sections: root.querySelectorAll('h2').length, formulas, raw: (text.match(/\\\(|\\\[|\\frac|\\cosh|\\alpha|\\omega|\\beta|\\mu\b|\\sum|\$\$/g) || []).slice(0, 4), words: text.split(/\s+/).filter(Boolean).length, links: [...root.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')) };
      }, SEL);
      widthTut = await overflow();
      if (shotsDir) { fs.mkdirSync(shotsDir, { recursive: true }); await P.page.screenshot({ path: path.join(shotsDir, `${where}-tutorial.png`), fullPage: true }); }
      const hosts = t.links.filter((h) => !/^(#|https:\/\/(spacesheep\.dev\/@yaroslavvb\/|yaroslavvb\.github\.io\/animated-groups-fable\/))/.test(h));
      const problems = [];
      if (!t.shown) problems.push('the tab did not open');
      if (t.sections < TUTORIAL_MIN_SECTIONS) problems.push(`${t.sections} sections (h2), at least ${TUTORIAL_MIN_SECTIONS} wanted (the field, why it cannot jump, the reference, the region and the tracks, Play)`);
      if (t.formulas < TUTORIAL_MIN_FORMULAS) problems.push(`only ${t.formulas} typeset formulas`);
      if (t.raw.length) problems.push(`raw TeX is left in the text: ${t.raw.join(' ')}`);
      if (hosts.length) problems.push(`links off the two allowed hosts: ${hosts.join(', ')}`);
      if (want('tutorial')) say(problems.length ? 'FAIL' : 'ok', where, 'tutorial', problems.length ? problems.join('; ') : `${t.sections} sections, ${t.formulas} formulas typeset, ${t.wide ? `${t.wide} of them wider than their box (they scroll in it)` : 'none wider than its box'}, ${t.links.length} links, about ${t.words} words`);
      if (await has(SEL.tabPlay)) { await P.F.locator(SEL.tabPlay).first().click(); await settle(400); }
    }
  });
  if (want('overflow')) {
    const wide = [['Play', widthPlay], ['Tutorial', widthTut]].filter(([, w]) => w && w.scroll > w.client + 0.5);
    say(wide.length ? 'FAIL' : 'ok', where, 'overflow', wide.length ? wide.map(([n, w]) => `${n} is ${w.scroll} px wide on a ${w.client} px screen${w.wide && w.wide.length ? ` (${w.wide.join(', ')})` : ''}`).join('; ') : `Play ${widthPlay.scroll} of ${widthPlay.client} px${widthTut ? `, Tutorial ${widthTut.scroll} of ${widthTut.client} px` : ''}`);
  }

  // ---- layout ----------------------------------------------------------------------------------------------------------
  await guard('layout', async () => {
    if (!(await has(SEL.patternBox)) || !(await has(SEL.surfaceBox))) say('skip', where, 'layout', `no ${SEL.patternBox} or no ${SEL.surfaceBox}`);
    else {
      const L = await P.F.evaluate((S) => {
        const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
        const targets = [...document.querySelectorAll(S.tapTargets)];
        const lines = document.querySelector(S.kfLines);
        if (lines) targets.push(lines.closest('label') || lines);
        const small = targets.filter((e) => e.offsetParent !== null).map((e) => ({ what: (e.textContent || e.id || e.className || e.tagName).trim().slice(0, 18), ...box(e) })).filter((b) => b.h < 43.5 || b.w < 43.5);
        const ranges = [...document.querySelectorAll(`${S.cards} ${S.cardRange}, ${S.kfSlider}`)].filter((e) => e.offsetParent !== null).map((e) => box(e).h);
        const field = document.querySelector(S.field);
        return { a: box(document.querySelector(S.patternBox)), b: box(document.querySelector(S.surfaceBox)), vw: document.documentElement.clientWidth, small, sliderLow: ranges.length ? Math.min(...ranges) : null, fieldPx: field ? parseFloat(getComputedStyle(field).fontSize) : null };
      }, SEL);
      const problems = [];
      if (Math.abs(L.a.y - L.b.y) > 6 || L.b.x < L.a.x + L.a.w - 2) problems.push(`the panes are not side by side (Pattern at ${Math.round(L.a.x)}, ${Math.round(L.a.y)}, Surface at ${Math.round(L.b.x)}, ${Math.round(L.b.y)})`);
      if (Math.abs(L.a.w - L.b.w) > 0.12 * Math.max(L.a.w, L.b.w)) problems.push(`the panes are not equal (${Math.round(L.a.w)} and ${Math.round(L.b.w)} px)`);
      if (vp.phone) {
        if (L.small.length) problems.push(`tap targets under 44 px: ${L.small.slice(0, 4).map((b) => `${b.what} ${Math.round(b.w)}x${Math.round(b.h)}`).join(', ')}${L.small.length > 4 ? ` and ${L.small.length - 4} more` : ''}`);
        if (L.sliderLow !== null && L.sliderLow < 43.5) problems.push(`a slider is ${Math.round(L.sliderLow)} px tall`);
        if (L.fieldPx !== null && L.fieldPx < 16) problems.push(`the field's text is ${L.fieldPx} px`);
      }
      say(problems.length ? 'FAIL' : 'ok', where, 'layout', problems.length ? problems.join('; ') : `panes side by side, ${Math.round(L.a.w)} + ${Math.round(L.b.w)} of ${L.vw} px${vp.phone ? `; tap targets at least 44 px, sliders ${L.sliderLow === null ? 'none' : Math.round(L.sliderLow) + ' px'} tall, field text ${L.fieldPx} px` : ''}`);
    }
  });

  // ---- errors, over everything above ------------------------------------------------------------------------------------
  await guard('errors', async () => {
    const all = [...errorsSeen, ...allErrors()], unique = [...new Set(all)];
    say(unique.length ? 'FAIL' : 'ok', where, 'errors', unique.length ? `${all.length} (${unique.length} different): ${unique.slice(0, 3).map((e) => e.slice(0, 200)).join(' || ')}` : 'no console error, no page error');
  });
  try { await withTimeout(P.ctx.close(), 15000, 'closing the page'); } catch (e) { /* the browser's close takes it */ }
}

try {
  if (want('words')) {
    if (file) {
      const text = fs.readFileSync(file, 'utf8'), low = text.toLowerCase();
      const hits = REFUSED.filter((w) => low.includes(w)).map((w) => `"${w}" at byte ${low.indexOf(w)}: …${text.slice(Math.max(0, low.indexOf(w) - 24), low.indexOf(w) + 24).replace(/\s+/g, ' ')}…`);
      say(hits.length ? 'FAIL' : 'ok', 'file', 'words', hits.length ? `letter sequences a publish refuses: ${hits.join('; ')}` : `none of the three letter sequences a publish refuses in ${(Buffer.byteLength(text) / 1024).toFixed(0)} kB`);
    } else say('skip', 'file', 'words', 'the target is an address, not a file: run the check on the built file for this');
  }
  for (const name of ['desktop', 'phone']) if (!only || only === name) {
    try { await runViewport(viewportOf(name)); } catch (err) { say('FAIL', name, 'run', `the check itself stopped: ${String(err && err.stack ? err.stack : err).split('\n').slice(0, 3).join(' | ').slice(0, 400)}`); }
  }
} finally {
  clearTimeout(watchdog);
  await B.close();
}
console.log(`check.mjs: ${tally.ok} ok, ${tally.FAIL} FAIL, ${tally.skip} skip in ${((Date.now() - started) / 1000).toFixed(0)} s on ${url} (browser: ${B.where})`);
process.exit(tally.FAIL ? 1 : 0);
