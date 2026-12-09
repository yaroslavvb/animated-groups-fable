#!/usr/bin/env node
// check.mjs — the built page in a real browser, on a desktop and on a phone-sized screen.
//
//   node tools/check.mjs [--out DIR] [--url URL]
//
// Opens site/index.html (or --url: the live page, on GitHub Pages or in the Spacesheep viewer) in one headless
// Chrome, plays every figure the way a reader would, and checks what the page then says against the mathematics.
// Writes pictures to DIR (default: a folder in the system's temp directory) for a person to look at. Exits 1 if any
// check fails.
//
// Playwright is not a dependency of this repo: it is taken from the Codex runtime on this machine (PLAYWRIGHT_MJS to
// point elsewhere), and it drives the installed Google Chrome (CHROME to point elsewhere).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argOf = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt; };
const OUT = path.resolve(argOf('--out', path.join(os.tmpdir(), 'quintic-elliptic-check')));
const URL_ = argOf('--url', pathToFileURL(path.join(here, '..', 'site', 'index.html')).href);
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { chromium } = await import(PLAYWRIGHT);
fs.mkdirSync(OUT, { recursive: true });

let failed = 0, passed = 0;
const SCREENS = [
  { name: 'desktop', viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, hasTouch: false, isMobile: false },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
];
const PHI = (1 + Math.sqrt(5)) / 2;
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const cdist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
for (const screen of SCREENS) {
  const S = screen.name;
  const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`  FAIL [${S}] ${name}${detail ? ': ' + detail : ''}`); } };
  const context = await browser.newContext({ viewport: screen.viewport, deviceScaleFactor: screen.deviceScaleFactor, hasTouch: screen.hasTouch, isMobile: screen.isMobile });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL_, { waitUntil: 'load' });
  // `doc` is the tutorial's own document: the page, or the frame a viewer (Spacesheep's) shows it in
  let doc = page;
  const ours = (f) => f.evaluate(() => !!document.querySelector('[data-widget]')).catch(() => false);
  if (!(await ours(page))) {
    for (let t = 0; t < 80 && doc === page; t++) {
      for (const f of page.frames()) if (f !== page.mainFrame() && await ours(f)) doc = f;
      if (doc === page) await page.waitForTimeout(250);
    }
    if (doc === page) throw new Error(`the tutorial is not at ${URL_}, nor in a frame of it`);
    console.log(`  [${S}] the page stands in a frame: ${doc.url().slice(0, 90)}`);
  }
  await doc.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 20000 });
  await page.waitForTimeout(400);
  const W = (name) => doc.locator(`[data-widget="${name}"]`);
  const say = async (name) => (await W(name).locator('[data-say]').innerText()).replace(/\s+/g, ' ').trim();
  const idle = async (name) => { await doc.waitForFunction((n) => !document.querySelector(`[data-widget="${n}"]`).classList.contains('is-busy'), name, { timeout: 15000 }); await page.waitForTimeout(120); };
  const fig = (name, fn, arg) => doc.evaluate(([n, body, a]) => (new Function('f', 'a', `return (${body})(f, a)`))(window.__figures[n], a), [name, fn.toString(), arg]);
  const shot = async (name, file) => { await W(name).scrollIntoViewIfNeeded(); await page.waitForTimeout(250); await W(name).screenshot({ path: path.join(OUT, `${S}-${file}.png`) }); };
  // a point of a canvas, as a point of the window
  const at = async (name, cv, xy) => { const b = await W(name).locator(`[data-cv${cv ? `="${cv}"` : ''}]`).boundingBox(); return [b.x + xy[0], b.y + xy[1]]; };
  const drag = async (from, stops) => { await page.mouse.move(from[0], from[1]); await page.mouse.down(); for (const s of stops) await page.mouse.move(s[0], s[1], { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(150); };

  // ---------- the page as a whole ----------
  const whole = await doc.evaluate(() => ({
    h1: document.querySelectorAll('h1').length, steps: document.querySelectorAll('h2 .n').length,
    live: [...document.querySelectorAll('[data-widget]')].map((b) => `${b.dataset.widget}:${b.dataset.live}`),
    wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    rawTex: /\\\(|\\\[|\\frac|\$\$/.test(document.querySelector('main').innerText),
    math: document.querySelectorAll('.mjx-i svg, .mjx-d svg').length,
    flat: [...document.querySelectorAll('canvas')].filter((c) => c.clientWidth < 40 || c.clientHeight < 40 || !c.width).length,
    small: [...document.querySelectorAll('.btn, details.more > summary, .agm-in input')].filter((b) => b.getBoundingClientRect().height < 43.5).map((b) => b.textContent.trim().slice(0, 30)),
    ids: (() => { const seen = new Set(), twice = []; for (const e of document.querySelectorAll('[data-ss-id]')) { if (seen.has(e.dataset.ssId)) twice.push(e.dataset.ssId); seen.add(e.dataset.ssId); } return twice; })(),
    height: document.documentElement.scrollHeight,
  }));
  ok('one title', whole.h1 === 1, String(whole.h1));
  ok('ten numbered steps', whole.steps === 10, String(whole.steps));
  ok('all eight figures started', whole.live.length === 8 && whole.live.every((l) => l.endsWith(':1')), whole.live.join(' '));
  ok('nothing wider than the screen', whole.wide <= 1, `${whole.wide}px`);
  ok('no formula left as raw TeX', !whole.rawTex);
  ok('formulas are drawn', whole.math > 100, String(whole.math));
  ok('every canvas has a size', whole.flat === 0, String(whole.flat));
  ok('everything to tap is 44px tall', whole.small.length === 0, whole.small.join(' | '));
  ok('no data-ss-id twice', whole.ids.length === 0, whole.ids.join(' '));

  // ---------- 1. the roots dance ----------
  await W('dance').scrollIntoViewIfNeeded();
  await W('dance').locator('[data-loop="sigma"]').click();
  await idle('dance');
  ok('loop sigma gives (1 4 3 5 2)', (await say('dance')).includes('(1 4 3 5 2)'), await say('dance'));
  await shot('dance', 'dance-after-sigma');
  await W('dance').locator('[data-reset]').click();
  ok('start again puts the roots back', (await say('dance')).includes('every root is in its own place'), await say('dance'));
  await W('dance').locator('[data-loop="gamma"]').click();
  await idle('dance');
  ok('loop gamma gives (1 5 3)', (await say('dance')).includes('(1 5 3)'), await say('dance'));
  await W('dance').locator('[data-reset]').click();
  {
    // by hand: once round 0, counter-clockwise, and home again
    const ring = await fig('dance', (f) => Array.from({ length: 41 }, (_x, k) => f.planeB.toPx([0.5 * Math.cos(2 * Math.PI * k / 40), 0.5 * Math.sin(2 * Math.PI * k / 40)])));
    const pts = []; for (const r of ring) pts.push(await at('dance', 'b', r));
    await drag(pts[0], pts.slice(1));
    ok('a loop round 0 drawn by hand gives (1 4 3 5 2) too', (await say('dance')).includes('(1 4 3 5 2)'), await say('dance'));
    // and a loop that goes round neither cross changes nothing
    await W('dance').locator('[data-reset]').click();
    const small = await fig('dance', (f) => Array.from({ length: 25 }, (_x, k) => f.planeB.toPx([0.5 + 0.3 * (1 - Math.cos(2 * Math.PI * k / 24)), 0.3 * Math.sin(2 * Math.PI * k / 24)])));
    const pts2 = []; for (const r of small) pts2.push(await at('dance', 'b', r));
    await drag(pts2[0], pts2.slice(1));
    ok('a loop round neither cross changes nothing', (await say('dance')).includes('every root is in its own place'), await say('dance'));
  }

  // ---------- 2. the five octahedra ----------
  await W('octa').scrollIntoViewIfNeeded();
  const cyc = (text) => (text.match(/\(([\d ]+)\)/g) || []).map((c) => c.replace(/[()]/g, '').trim().split(' ').length).sort().join('+');
  for (const [kind, want] of [['5', '5'], ['3', '3'], ['2', '2+2']]) {
    await W('octa').locator('[data-reset]').click();
    await W('octa').locator(`[data-turn="${kind}"]`).click();
    await idle('octa');
    ok(`a turn of 1/${kind} shuffles the octahedra in cycles ${want}`, cyc(await say('octa')) === want, await say('octa'));
  }
  ok('two shuffles met after one turn', (await W('octa').locator('[data-met]').innerText()).startsWith('2 of 60'));
  for (let k = 0; k < 6; k++) { await W('octa').locator(`[data-turn="${[5, 3, 2][k % 3]}"]`).click(); await idle('octa'); }
  const even = await fig('octa', (f) => { const p = f.shuffle; let s = 1; for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) if (p[i] > p[j]) s = -s; return s; });
  ok('after several turns the shuffle is still even', even === 1);
  await shot('octa', 'octa-after-turns');

  // ---------- 3. the three polynomials ----------
  await W('forms').scrollIntoViewIfNeeded();
  for (const [z, word] of [[[1 / PHI, 0], 'A corner: V = 0'], [[0.33826 * Math.cos(Math.PI / 5), 0.33826 * Math.sin(Math.PI / 5)], 'F = 0'], [[0.28408, 0], 'E = 0']]) {
    const from = await W('forms').locator('[data-handle="z"]').boundingBox();
    const to = await at('forms', 'z', await fig('forms', (f, a) => f.plane.toPx(a), z));
    await drag([from.x + from.width / 2, from.y + from.height / 2], [[to[0] + 3, to[1] + 2], to]);
    ok(`dropping the point at z = ${z.map((v) => v.toFixed(3))} says ${word}`, (await say('forms')).includes(word), await say('forms'));
  }
  {
    const from = await W('forms').locator('[data-handle="s"]').boundingBox(), c = await at('forms', 's', [0, 0]), w = (await W('forms').locator('[data-cv="s"]').boundingBox()).width;
    const before = await fig('forms', (f) => f.point);
    await drag([from.x + from.width / 2, from.y + from.height / 2], [[c[0] + w * 0.4, c[1] + w * 0.45], [c[0] + w * 0.45, c[1] + w * 0.5]]);
    const after = await fig('forms', (f) => f.point);
    ok('the point can be dragged on the sphere', Math.hypot(before[0] - after[0], before[1] - after[1], before[2] - after[2]) > 0.05);
  }
  await shot('forms', 'forms-after');

  // ---------- 4. a point is five roots ----------
  await W('point').scrollIntoViewIfNeeded();
  {
    const b0 = await fig('point', (f) => f.B), x0 = await fig('point', (f) => f.x);
    const handle = await W('point').locator('[data-handle]').boundingBox(), origin = await at('point', 's', [0, 0]);
    const dots = await fig('point', (f) => f.orbitPx());
    const hx = handle.x + handle.width / 2 - origin[0], hy = handle.y + handle.height / 2 - origin[1];
    const far = dots.filter((d) => Math.hypot(d[0] - hx, d[1] - hy) > 42).sort((a, b) => Math.hypot(a[0] - hx, a[1] - hy) - Math.hypot(b[0] - hx, b[1] - hy))[0];
    ok('there is a dot to tap', !!far);
    if (far) {
      await W('point').locator('[data-cv="s"]').click({ position: { x: far[0], y: far[1] } });
      await idle('point');
      const b1 = await fig('point', (f) => f.B), x1 = await fig('point', (f) => f.x), text = await say('point');
      ok('a tap on one of the 60 dots keeps B', cdist(b0, b1) < 1e-9 * Math.hypot(b0[0], b0[1]), `${b0} -> ${b1}`);
      ok('and says the roots are in a new order', text.includes('in a new order'), text);
      const size = Math.max(...x0.map((x) => Math.hypot(x[0], x[1])));
      ok('the same five roots, on other numbers', x1.every((x) => x0.some((y) => cdist(x, y) < 1e-8 * size)) && x1.some((x, i) => cdist(x, x0[i]) > 1e-3 * size));
    }
    await shot('point', 'point-after-jump');
  }

  // ---------- 6. the torus ----------
  await W('torsion').scrollIntoViewIfNeeded();
  const pickBasis = async (p, q) => {
    for (const pt of [p, q]) { const xy = await fig('torsion', (f, a) => f.pxOf(a[0], a[1]), pt); await W('torsion').locator('[data-cv="t"]').click({ position: { x: xy[0], y: xy[1] } }); await page.waitForTimeout(80); }
    await page.waitForTimeout(650);
    return { text: await say('torsion'), lit: await fig('torsion', (f) => f.lit) };
  };
  {
    let r = await pickBasis([2, 3], [1, 2]);
    ok('p = (2, 3), q = (1, 2): 2·2 − 3·1 = 1, a primitive basis', r.text.includes('A primitive basis') && r.lit >= 0, r.text);
    const first = r.lit;
    r = await pickBasis([3, 2], [4, 3]);
    ok('−p, −q light the same point', r.text.includes('A primitive basis') && r.lit === first, `${first} vs ${r.lit}`);
    r = await pickBasis([1, 2], [2, 4]);
    ok('q a multiple of p: not a basis', r.text.includes('Not a basis') && r.lit < 0, r.text);
    r = await pickBasis([1, 0], [0, 2]);
    ok('determinant 2: a basis, not primitive', r.text.includes('not a primitive one') && r.lit < 0, r.text);
    await W('torsion').locator('[data-reset]').click();
    await shot('torsion', 'torsion');
  }

  // ---------- 8. Ramanujan's fraction ----------
  await W('fricke').scrollIntoViewIfNeeded();
  {
    const zeta = [Math.cos(2 * Math.PI / 5), Math.sin(2 * Math.PI / 5)];
    const z0 = await fig('fricke', (f) => f.z);
    await W('fricke').locator('[data-move="T"]').click(); await idle('fricke');
    const z1 = await fig('fricke', (f) => f.z);
    ok('T turns z by a fifth of a turn', cdist(z1, cmul(zeta, z0)) < 1e-9, `${z0} -> ${z1}`);
    ok('and the page says so', (await say('fricke')).includes('a fifth of a turn'));
    await W('fricke').locator('[data-move="S"]').click(); await idle('fricke');
    const z2 = await fig('fricke', (f) => f.z);
    ok('S sends z to (1 − φz)/(φ + z)', cdist(z2, cdiv([1 - PHI * z1[0], -PHI * z1[1]], [PHI + z1[0], z1[1]])) < 1e-9, `${z1} -> ${z2}`);
    await shot('fricke', 'fricke-after-moves');
    await W('fricke').locator('[data-at="i"]').click(); await page.waitForTimeout(700);
    const zi = await fig('fricke', (f) => f.z);
    ok('r(i) is Ramanujan\'s value', cdist(zi, [Math.sqrt((5 + Math.sqrt(5)) / 2) - (Math.sqrt(5) + 1) / 2, 0]) < 1e-12, String(zi));
    await W('fricke').locator('[data-at="rho"]').click(); await page.waitForTimeout(700);
    const zr = await fig('fricke', (f) => f.z);
    ok('r(e^(2πi/3)) is a face middle', Math.abs(Math.hypot(zr[0], zr[1]) - 0.3382612127) < 1e-9, String(zr));
    // drag tau
    const h = await W('fricke').locator('[data-handle]').boundingBox(), t0 = await fig('fricke', (f) => f.tau);
    await drag([h.x + h.width / 2, h.y + h.height / 2], [[h.x + h.width / 2 + 40, h.y + h.height / 2 - 30], [h.x + h.width / 2 + 60, h.y + h.height / 2 - 50]]);
    const t1 = await fig('fricke', (f) => f.tau);
    ok('tau can be dragged', cdist(t0, t1) > 0.2, `${t0} -> ${t1}`);
  }

  // ---------- 9. Gauss's mean ----------
  await W('agm').scrollIntoViewIfNeeded();
  {
    let text = await say('agm');
    ok('M(1, √2) = 1.19814023473559', text.includes('1.19814023473559'), text);
    ok('π / M(1, √2) = 2.622057554292', text.includes('2.622057554292'), text);
    const rows = await W('agm').locator('tbody tr').count();
    ok('the mean of 1 and √2 takes 4 steps', rows === 5, String(rows));
    await W('agm').locator('[data-a]').fill('3'); await W('agm').locator('[data-b]').fill('5');
    text = await say('agm');
    let a = 3, b = 5; for (let k = 0; k < 30; k++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
    ok('M(3, 5) as computed here', text.includes(a.toPrecision(15)), `${text} vs ${a.toPrecision(15)}`);
    await W('agm').locator('[data-b]').fill('minus one');
    ok('a word in place of a number is refused politely', (await say('agm')).includes('two positive numbers'));
    await W('agm').locator('[data-preset]').click();
    await shot('agm', 'agm');
  }

  // ---------- 10. the algorithm ----------
  await W('solve').scrollIntoViewIfNeeded();
  {
    let worst = 0, bad = '';
    for (const w of [[0.5, 0], [-0.5, 0.3], [-2, -0.7], [1.5, 1.2], [-0.3, -0.9], [0.1, 0.05], [-1.05, 0.02], [-0.5, 1e-9], [-0.5, -1e-9]]) {
      const r = await fig('solve', (f, a) => { f.w = a; return { x: f.out && f.out.x, d: f.direct }; }, w);
      if (!r.x) { bad = `no answer at ${w}`; continue; }
      const size = Math.max(...r.d.map((x) => Math.hypot(x[0], x[1]))), used = new Set();
      for (const x of r.x) { let k = -1, m = Infinity; r.d.forEach((y, i) => { const dd = cdist(x, y); if (dd < m) { m = dd; k = i; } }); used.add(k); worst = Math.max(worst, m / size); }
      if (used.size !== 5) bad = `two roots on one at ${w}`;
    }
    ok('the algorithm and the plain solver agree', !bad && worst < 1e-8, `${bad} worst ${worst}`);
    await fig('solve', (f) => { f.w = [0.5, 0]; });
    // the figure is taller than a phone's screen: bring the handle itself on screen before taking hold of it
    await W('solve').locator('[data-handle]').scrollIntoViewIfNeeded(); await page.waitForTimeout(150);
    const h = await W('solve').locator('[data-handle]').boundingBox();
    await drag([h.x + h.width / 2, h.y + h.height / 2], [[h.x + h.width / 2 - 30, h.y + h.height / 2 - 40], [h.x + h.width / 2 - 70, h.y + h.height / 2 - 60]]);
    const w1 = await fig('solve', (f) => f.w);
    ok('B can be dragged', cdist(w1, [0.5, 0]) > 0.2, String(w1));
    const rowsText = await W('solve').locator('[data-steps]').innerText();
    ok('all five rows are filled', ['B =', 'j = 1728', 'ω₁', 'z = r(τ)', 'balances'].every((s) => rowsText.includes(s)), rowsText.replace(/\s+/g, ' ').slice(0, 200));
    await shot('solve', 'solve-after-drag');
  }

  // ---------- the folds, open ----------
  const folds = await doc.evaluate(() => { const all = [...document.querySelectorAll('details.more')]; all.forEach((d) => { d.open = true; }); return all.length; });
  await page.waitForTimeout(300);
  const wide2 = await doc.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(`with all ${folds} folds open nothing is wider than the screen`, wide2 <= 1, `${wide2}px`);
  let n = 0;
  for (const id of await doc.evaluate(() => [...document.querySelectorAll('[data-ss-section]')].map((s) => s.dataset.ssId))) {
    const sec = doc.locator(`[data-ss-id="${id}"]`);
    await sec.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await sec.screenshot({ path: path.join(OUT, `${S}-section-${String(++n).padStart(2, '0')}-${id}.png`) });
  }
  ok('no error in the console', errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

// ---------- dark, and with motion turned down ----------
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL_, { waitUntil: 'load' });
  let doc = page;
  if (!(await page.evaluate(() => !!document.querySelector('[data-widget]')).catch(() => false))) {
    for (let t = 0; t < 80 && doc === page; t++) { for (const f of page.frames()) if (f !== page.mainFrame() && await f.evaluate(() => !!document.querySelector('[data-widget]')).catch(() => false)) doc = f; if (doc === page) await page.waitForTimeout(250); }
  }
  await doc.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 20000 });
  const ok = (name, cond, detail = '') => { if (cond) passed++; else { failed++; console.log(`  FAIL [dark] ${name}${detail ? ': ' + detail : ''}`); } };
  const dark = await doc.evaluate(() => ({ flag: getComputedStyle(document.documentElement).getPropertyValue('--is-dark').trim(), ground: getComputedStyle(document.body).backgroundColor }));
  ok('the page follows a dark device', dark.flag === '1' && dark.ground !== 'rgb(255, 255, 255)', JSON.stringify(dark));
  await doc.locator('[data-widget="dance"] [data-loop="sigma"]').click();
  await page.waitForTimeout(300);
  ok('with motion turned down a loop still ends in its shuffle', (await doc.locator('[data-widget="dance"] [data-say]').innerText()).includes('(1 4 3 5 2)'));
  await doc.locator('[data-widget="octa"] [data-turn="5"]').click();
  await page.waitForTimeout(300);
  ok('and a turn still shuffles the octahedra', /\(\d \d \d \d \d\)/.test(await doc.locator('[data-widget="octa"] [data-say]').innerText()));
  ok('no error in the console', errors.length === 0, errors.slice(0, 3).join(' | '));
  for (const name of await doc.evaluate(() => [...document.querySelectorAll('[data-widget]')].map((b) => b.dataset.widget))) {
    const box = doc.locator(`[data-widget="${name}"]`);
    await box.scrollIntoViewIfNeeded(); await page.waitForTimeout(350);
    await box.screenshot({ path: path.join(OUT, `dark-${name}.png`) });
  }
  await doc.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, 'dark-top.png') });
  await context.close();
}
await browser.close();
console.log(`${passed} checks passed, ${failed} failed. Pictures in ${OUT}`);
process.exit(failed ? 1 : 0);
