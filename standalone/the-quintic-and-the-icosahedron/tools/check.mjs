#!/usr/bin/env node
// check.mjs — the built page in a real browser, on a desktop and on a phone-sized screen.
//
//   node tools/check.mjs [--out DIR] [--url URL]
//
// Opens site/index.html (or --url: the live page, on GitHub Pages or in the Spacesheep viewer) in headless Chrome, plays every figure the way a reader would, and
// checks what the page then says. Writes screenshots to DIR (default: a folder in the system's temp directory) for a
// person to look at. Exits 1 if any check fails.
//
// Playwright is not a dependency of this repo: it is taken from the Codex runtime on this machine (PLAYWRIGHT_MJS to
// point elsewhere), and it drives the installed Google Chrome (CHROME to point elsewhere).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const argOf = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt; };
const OUT = path.resolve(argOf('--out', path.join(os.tmpdir(), 'quintic-check')));
const URL_ = argOf('--url', pathToFileURL(path.join(here, '..', 'site', 'index.html')).href);
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { chromium } = await import(PLAYWRIGHT);
fs.mkdirSync(OUT, { recursive: true });

const results = [];
let failed = 0;
const check = (screen, name, ok, detail = '') => { results.push({ screen, name, ok: !!ok, detail }); if (!ok) { failed++; console.log(`  FAIL [${screen}] ${name}${detail ? ': ' + detail : ''}`); } };

const SCREENS = [
  { name: 'desktop', viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, hasTouch: false, isMobile: false },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
];

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
for (const screen of SCREENS) {
  const context = await browser.newContext({ viewport: screen.viewport, deviceScaleFactor: screen.deviceScaleFactor, hasTouch: screen.hasTouch, isMobile: screen.isMobile });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL_, { waitUntil: 'load' });
  // `doc` is the tutorial's own document: the page, or the frame a viewer (Spacesheep's) shows it in. OFF is where
  // that frame stands in the window, for the few places that work out a point inside the document themselves.
  let doc = page;
  const OFF = [0, 0];
  const ours = (f) => f.evaluate(() => !!document.querySelector('[data-widget]')).catch(() => false);
  if (!(await ours(page))) {
    for (let t = 0; t < 80 && doc === page; t++) {
      for (const f of page.frames()) if (f !== page.mainFrame() && await ours(f)) doc = f;
      if (doc === page) await page.waitForTimeout(250);
    }
    if (doc === page) throw new Error(`the tutorial is not at ${URL_}, nor in a frame of it`);
    const fb = await (await doc.frameElement()).boundingBox();
    OFF[0] = fb.x; OFF[1] = fb.y;
    console.log(`  [${screen.name}] the page stands in a frame: ${doc.url().slice(0, 90)}`);
  }
  await doc.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 15000 });
  const S = screen.name, ok = (name, cond, detail) => check(S, name, cond, detail);
  const W = (id) => doc.locator(`[data-ss-id="${id}"]`);
  const idle = (id, key) => doc.waitForFunction(([i, k]) => { const w = document.querySelector(`[data-ss-id="${i}"]`); return w && w[k] && !w[k].busy; }, [id, key], { timeout: 40000 });
  const text = (loc) => loc.evaluate((e) => e.textContent.replace(/\s+/g, ' ').trim());
  const press = async (id, label) => { await W(id).getByRole('button', { name: label, exact: true }).click(); };
  // a figure is brought to the middle of the window before a place in it is pointed at: a viewer's own bar can lie over the top
  const centre = async (loc) => { await loc.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })); await page.waitForTimeout(200); };
  const shot = async (id, name) => { await W(id).scrollIntoViewIfNeeded(); await page.waitForTimeout(120); await W(id).screenshot({ path: path.join(OUT, `${S}-${name}.png`) }); };

  // ---- the page as a whole
  const facts = await doc.evaluate(() => ({
    widgets: [...document.querySelectorAll('[data-widget]')].map((w) => [w.dataset.ssId, w.classList.contains('is-live'), w.classList.contains('is-broken')]),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    rawMath: /\\\(|\\\[/.test(document.body.innerText),
    formulas: document.querySelectorAll('.mjx-i, .mjx-d').length,
    bodyFont: parseFloat(getComputedStyle(document.body).fontSize),
    title: document.title,
  }));
  ok('six figures are live', facts.widgets.length === 6 && facts.widgets.every((w) => w[1] && !w[2]), JSON.stringify(facts.widgets));
  ok('the page does not scroll sideways', facts.overflow <= 0, `${facts.overflow}px`);
  ok('no formula is left as source', !facts.rawMath && facts.formulas > 100, `${facts.formulas} formulas`);
  ok('body text is at least 16px', facts.bodyFont >= 16);
  await page.screenshot({ path: path.join(OUT, `${S}-top.png`) });

  // nothing wider than the screen, anywhere in the page (tables scroll inside their own box)
  const wide = await doc.evaluate(() => {
    const out = [], vw = document.documentElement.clientWidth;
    for (const e of document.querySelectorAll('main *')) {
      if (e.closest('.table-wrap') && !e.classList.contains('table-wrap')) continue;
      if (e.closest('.mjx-d') && !e.classList.contains('mjx-d')) continue;
      if (e.closest('svg') && e.tagName !== 'svg') continue;
      const r = e.getBoundingClientRect();
      if (r.width && (r.right > vw + 1 || r.left < -1)) out.push(`${e.tagName}.${e.className} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return out.slice(0, 8);
  });
  ok('nothing reaches past the edge of the screen', wide.length === 0, wide.join(' | '));

  // ---- 1. the dance of the five roots
  await W('w-dance').scrollIntoViewIfNeeded();
  ok('dance: starts with every root in its place', (await text(W('w-dance').locator('.say'))) === 'Every root is back where it began.');
  await press('w-dance', '↺ east'); await idle('w-dance', '__dance');
  ok('dance: a loop round the east pin swaps roots 1 and 2', /^One swap: 1 ↔ 2\.$/.test(await text(W('w-dance').locator('.say'))), await text(W('w-dance').locator('.say')));
  await press('w-dance', '↺ north'); await idle('w-dance', '__dance');
  ok('dance: east then north is a turn of three', /^A turn of three: /.test(await text(W('w-dance').locator('.say'))), await text(W('w-dance').locator('.say')));
  await shot('w-dance', 'dance-after-two-loops');
  await press('w-dance', '↺ east'); await idle('w-dance', '__dance');
  const goals = await W('w-dance').locator('li[data-goal]').evaluateAll((l) => l.map((e) => e.classList.contains('is-done')));
  ok('dance: east, north, east ticks all three things to try', goals.every(Boolean), JSON.stringify(goals));
  ok('dance: three arrangements met besides the first', (await text(W('w-dance').locator('.met'))) === '4 of 120', await text(W('w-dance').locator('.met')));
  // the other order lands the roots differently (the page says so in step 2)
  const order = await doc.evaluate(() => {
    const d = document.querySelector('[data-ss-id="w-dance"]').__dance, R = d.roots, C = R.constructor;
    const a = new C('dance', 5); a.walk(0); a.walk(1);
    const b = new C('dance', 5); b.walk(1); b.walk(0);
    return [a.shuffle.join(''), b.shuffle.join('')];
  });
  ok('dance: east then north differs from north then east', order[0] !== order[1], order.join(' vs '));
  // drag the dot round the west pin with the pointer and drop it in its ring
  await press('w-dance', 'Start again');
  await centre(W('w-dance').locator('.cv-a'));
  const box = await W('w-dance').locator('.cv-a').boundingBox();
  const at = (x, y) => [box.x + box.width / 2 + x / 0.95 * box.width / 2, box.y + box.height / 2 - y / 0.95 * box.height / 2];   // 0.95: the half-width of the picture of a, for the quintic
  if (!screen.hasTouch) {
    const pin = [-0.8 * Math.pow(5, -0.25), 0];
    await page.mouse.move(...at(0, 0)); await page.mouse.down();
    for (let i = 0; i <= 10; i++) await page.mouse.move(...at((pin[0] + 0.16) * i / 10, 0));
    for (let i = 0; i <= 48; i++) { const t = 2 * Math.PI * i / 48; await page.mouse.move(...at(pin[0] + 0.16 * Math.cos(t), 0.16 * Math.sin(t))); }
    for (let i = 10; i >= 0; i--) await page.mouse.move(...at((pin[0] + 0.16) * i / 10, 0));
    await page.mouse.up();
    ok('dance: dragging the dot round the west pin swaps roots 1 and 4', (await text(W('w-dance').locator('.say'))) === 'One swap: 1 ↔ 4.', await text(W('w-dance').locator('.say')));
    await shot('w-dance', 'dance-dragged');
  } else {
    // a finger on the dot must move it and not scroll the page
    const scrolled = async () => (await doc.evaluate(() => window.scrollY)) + (doc === page ? 0 : await page.mainFrame().evaluate(() => window.scrollY));
    const y0 = await scrolled();
    const client = await context.newCDPSession(page);
    const p = (x, y) => { const q = at(x, y); return { x: q[0], y: q[1] }; };
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p(0, 0)] });
    for (let i = 1; i <= 12; i++) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p(0, -0.3 * i / 12)] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const moved = await doc.evaluate(() => document.querySelector('[data-ss-id="w-dance"]').__dance.roots.a);
    ok('dance: a finger drags the dot (and the page stays put)', Math.abs(moved[1] + 0.3) < 0.03 && Math.abs((await scrolled()) - y0) < 2, JSON.stringify(moved));
    await shot('w-dance', 'dance-dragged');
    await press('w-dance', 'Start again');
  }

  // ---- 2. a radical is a dial
  await W('w-dial').scrollIntoViewIfNeeded();
  await W('w-dial').locator('.degrees button[data-n="3"]').click();
  await press('w-dial', '↺ once round the pin'); await idle('w-dial', '__dance');
  ok('dial: one loop is one click', (await text(W('w-dial').locator('.say'))) === 'Every value has moved one corner on: one click.', await text(W('w-dial').locator('.say')));
  await press('w-dial', '↺ once round the pin'); await idle('w-dial', '__dance');
  ok('dial: two loops are two clicks', (await text(W('w-dial').locator('.say'))) === 'Every value has moved 2 corners on: 2 clicks.', await text(W('w-dial').locator('.say')));
  await shot('w-dial', 'dial-cube-root');
  await press('w-dial', '↺ once round the pin'); await idle('w-dial', '__dance');
  ok('dial: three loops of a cube root are none', (await text(W('w-dial').locator('.say'))) === 'Every value is where it began.');
  await W('w-dial').locator('.degrees button[data-n="5"]').click();
  await press('w-dial', '↻ once back'); await idle('w-dial', '__dance');
  ok('dial: a fifth root, once back, is four clicks on', (await text(W('w-dial').locator('.say'))) === 'Every value has moved 4 corners on: 4 clicks.', await text(W('w-dial').locator('.say')));

  // ---- 3. the cubic and its two dials
  await W('w-tower').scrollIntoViewIfNeeded();
  await press('w-tower', '↺ east'); await idle('w-tower', '__dance');
  ok('tower: one loop flips the square root', (await text(W('w-tower').locator('.say-s'))) === 'flipped' && /^One swap: 1 ↔ 2\.$/.test(await text(W('w-tower').locator('.say'))), await text(W('w-tower').locator('.say')));
  const ring = await doc.evaluate(() => { const R = document.querySelector('[data-ss-id="w-tower"]').__dance.roots, f = R.formulaRoot(); return { x: f.x, miss: f.miss, index: f.index }; });
  ok('tower: the formula, which gave 1, now gives 0', Math.hypot(ring.x[0], ring.x[1]) < 1e-6 && ring.miss < 1e-6 && ring.index === 1, JSON.stringify(ring));
  await press('w-tower', 'Start again');
  await press('w-tower', 'Four loops'); await idle('w-tower', '__dance');
  const four = [await text(W('w-tower').locator('.say-s')), await text(W('w-tower').locator('.say-u')), await text(W('w-tower').locator('.say'))];
  ok('tower: after the four loops the square root is back, the cube root has clicked, the roots have turned', four[0] === 'where it began' && /^a third of a turn (on|back)$/.test(four[1]) && /^A turn of three: /.test(four[2]), four.join(' / '));
  await shot('w-tower', 'tower-four-loops');

  // ---- 5. the painted solids
  await W('w-paint').scrollIntoViewIfNeeded();
  await centre(W('w-paint').locator('.cv-solid'));
  // a tap on a pole in sight turns the solid
  const pole = await doc.evaluate(() => { const v = document.querySelector('[data-ss-id="w-paint"]').__paint.view, s = v.polesInSight().filter((q) => q.pole.order === 5)[0], r = v.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; });
  if (screen.hasTouch) await page.touchscreen.tap(pole.x + OFF[0], pole.y + OFF[1]); else await page.mouse.click(pole.x + OFF[0], pole.y + OFF[1]);
  await page.waitForTimeout(150); await idle('w-paint', '__paint');
  ok('paint: a tap on a corner turns the five paints round', /^A turn of five: /.test(await text(W('w-paint').locator('.say'))), await text(W('w-paint').locator('.say')));
  await shot('w-paint', 'paint-one-turn');
  await press('w-paint', 'Undo'); await idle('w-paint', '__paint');
  ok('paint: Undo puts every paint back', (await text(W('w-paint').locator('.say'))) === 'Every paint is in its own place.');
  await press('w-paint', 'Find them all');
  await doc.waitForFunction(() => document.querySelector('[data-ss-id="w-paint"]').classList.contains('is-all'), null, { timeout: 60000 });
  await idle('w-paint', '__paint');
  const board = await W('w-paint').evaluate((w) => ({ even: w.querySelectorAll('.block.even .cell').length, odd: w.querySelectorAll('.block.odd .cell').length, seenEven: w.querySelectorAll('.block.even .cell.is-seen').length, seenOdd: w.querySelectorAll('.block.odd .cell.is-seen').length, count: w.querySelector('.count').textContent }));
  ok('paint: the 60 turns light the 60 even squares and no odd one', board.even === 60 && board.odd === 60 && board.seenEven === 60 && board.seenOdd === 0 && board.count === 'Turns found: 60 of 60. Of the other 60 orderings: 0.', JSON.stringify(board));
  await shot('w-paint', 'paint-all-sixty');
  for (const [tab, n] of [['octahedron', 24], ['prism', 6]]) {
    await W('w-paint').locator(`.tabs button[data-tab="${tab}"]`).click();
    await press('w-paint', 'Find them all');
    await doc.waitForFunction(() => document.querySelector('[data-ss-id="w-paint"]').classList.contains('is-all'), null, { timeout: 60000 });
    await idle('w-paint', '__paint');
    const b = await W('w-paint').evaluate((w) => ({ cells: w.querySelectorAll('.cell').length, seen: w.querySelectorAll('.cell.is-seen').length }));
    ok(`paint: the ${tab}'s ${n} turns light all ${n} squares`, b.cells === n && b.seen === n, JSON.stringify(b));
    await shot('w-paint', `paint-${tab}`);
  }
  await W('w-paint').locator('.tabs button[data-tab="icosahedron"]').click();

  // ---- 6. find a layer
  await W('w-layers').scrollIntoViewIfNeeded();
  const chip = (label) => W('w-layers').locator('.kinds button', { hasText: label }).first();
  await chip('fifth-turns').click(); await page.waitForTimeout(700);
  const v1 = await text(W('w-layers').locator('.verdict'));
  ok('layers: fifth-turns alone are not closed, and the page says which kind is missing', /^Not closed\. A fifth-turn done twice \(a\) is a two-fifth turn \(c\), and two-fifth turns are not in the family\./.test(v1) && (await text(W('w-layers').locator('.add'))) === 'Add the two-fifth turns', v1);
  await shot('w-layers', 'layers-fifth-turns');
  // keep adding what is missing: it ends with all sixty
  let steps = 0;
  while (await W('w-layers').locator('.add').isVisible() && steps++ < 6) { await W('w-layers').locator('.add').click(); await page.waitForTimeout(650); if (steps === 1) await shot('w-layers', 'layers-second-witness'); }
  ok('layers: adding the missing kind again and again ends with all sixty turns', /^That is all 60 turns\./.test(await text(W('w-layers').locator('.verdict'))), `${steps} steps: ` + await text(W('w-layers').locator('.verdict')));
  await press('w-layers', 'Try the rest for me');
  ok('layers: all 14 families of the icosahedron break', (await text(W('w-layers').locator('.tally-t'))) === 'All 14 families tried, and not one is closed. The icosahedron has no layer.', await text(W('w-layers').locator('.tally-t')));
  await press('w-layers', 'Clear');
  ok('layers: the do-nothing turn alone is closed but no layer', /^Doing nothing, alone, is closed\./.test(await text(W('w-layers').locator('.verdict'))), await text(W('w-layers').locator('.verdict')));
  await shot('w-layers', 'layers-icosahedron-done');
  await W('w-layers').locator('.tabs button[data-tab="octahedron"]').click();
  await chip('half-turns about corners').click(); await page.waitForTimeout(300);
  const v4 = await text(W('w-layers').locator('.verdict'));
  ok('layers: the octahedron\'s three half-turns about corners are closed, 4 turns, two dials down', /^Closed, and the same from every side: 4 turns\. No single dial reaches them from the 24\. It takes two: a square root, then a cube root \(24 → 12 → 4\)\.\s*Below it the peeling goes on: 4 → 2 → 1\.$/.test(v4), v4);
  await chip('third-turns').click(); await page.waitForTimeout(300);
  const v12 = await text(W('w-layers').locator('.verdict'));
  ok('layers: with the third-turns, a layer of 12', /^Closed: a layer of 12 turns\. One dial with 2 positions, a square root, peels the 24 turns down to these 12\./.test(v12), v12);
  await shot('w-layers', 'layers-octahedron-12');
  await press('w-layers', 'Try the rest for me');
  ok('layers: of the octahedron\'s 14 families two are closed', (await text(W('w-layers').locator('.tally-t'))) === 'All 14 families tried: 2 are closed.', await text(W('w-layers').locator('.tally-t')));
  await W('w-layers').locator('.tabs button[data-tab="prism"]').click();
  await chip('third-turns').click(); await page.waitForTimeout(300);
  ok('layers: the prism\'s third-turns are a layer of 3', /^Closed: a layer of 3 turns\. One dial with 2 positions, a square root, peels the 6 turns down to these 3\./.test(await text(W('w-layers').locator('.verdict'))), await text(W('w-layers').locator('.verdict')));
  await shot('w-layers', 'layers-prism');
  await W('w-layers').locator('.tabs button[data-tab="icosahedron"]').click();
  await chip('half-turns').click(); await page.waitForTimeout(700);
  await shot('w-layers', 'layers-half-turns');

  // ---- 8. the values of a root as copies of a point
  await W('w-orbit').scrollIntoViewIfNeeded();
  const points = () => doc.evaluate(() => document.querySelector('[data-ss-id="w-orbit"]').__orbit.points);
  ok('orbit: a fifth root has five values', (await points()) === 5);
  await shot('w-orbit', 'orbit-five');
  await press('w-orbit', 'onto the axis'); await page.waitForTimeout(800);
  ok('orbit: on the axis the five are one', (await points()) === 1);
  await W('w-orbit').locator('.tabs button[data-tab="sixty"]').click();
  await W('w-orbit').locator('[data-for="sixty"] button[data-go="free"]').click(); await page.waitForTimeout(800);
  ok('orbit: the icosahedron\'s root has sixty values', (await points()) === 60, String(await points()));
  await shot('w-orbit', 'orbit-sixty');
  for (const [label, n] of [['a corner', 12], ['a face', 20], ['an edge', 30]]) {
    await press('w-orbit', label); await page.waitForTimeout(800);
    ok(`orbit: at ${label} the sixty meet: ${n} points`, (await points()) === n, String(await points()));
  }
  await shot('w-orbit', 'orbit-edge');
  // a tap on the solid moves the point there
  await centre(W('w-orbit').locator('.cv-solid'));
  const cv = await W('w-orbit').locator('.cv-solid').boundingBox();
  const tapAt = [cv.x + cv.width * 0.56, cv.y + cv.height * 0.47];
  if (screen.hasTouch) await page.touchscreen.tap(...tapAt); else await page.mouse.click(...tapAt);
  await page.waitForTimeout(600);
  ok('orbit: a tap on the solid moves the point off the edge', (await points()) === 60, String(await points()));

  // ---- the fine print opens; tap targets on a phone
  const closedHeights = await doc.evaluate(() => { const d = [...document.querySelectorAll('details.more')]; d.forEach((x) => { x.open = true; }); return d.length; });
  ok('the fine print: thirteen folds, all open', closedHeights === 13, String(closedHeights));
  const after = await doc.evaluate(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, small: [...document.querySelectorAll('button, summary')].filter((b) => b.offsetParent && !b.classList.contains('handle') && (b.getBoundingClientRect().height < 43.5)).map((b) => b.textContent.trim().slice(0, 24) + ' ' + Math.round(b.getBoundingClientRect().height)) }));
  ok('with the fine print open the page still does not scroll sideways', after.overflow <= 0, `${after.overflow}px`);
  ok('every button and fold is at least 44px tall', after.small.length === 0, after.small.join(' | '));
  const boxed = await doc.evaluate(() => [...document.querySelectorAll('.table-wrap, .mjx-d')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => (b.dataset.ssId || b.getAttribute('aria-label') || b.className).slice(0, 40) + ' ' + (b.scrollWidth - b.clientWidth)));
  ok('no table and no formula has to be scrolled sideways', boxed.length === 0, boxed.join(' | '));
  await page.screenshot({ path: path.join(OUT, `${S}-full.png`), fullPage: true });
  ok('no errors in the console', errors.length === 0, errors.slice(0, 4).join(' | '));
  await context.close();
}
await browser.close();

const passed = results.filter((r) => r.ok).length;
console.log(`${passed} of ${results.length} checks passed; screenshots in ${OUT}`);
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
process.exit(failed ? 1 : 0);
