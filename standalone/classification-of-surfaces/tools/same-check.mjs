// same-check.mjs — is the pattern pane's picture the same as another build's, signature by signature?
//   node tools/same-check.mjs --old DIR_WITH_index.html --new . [--nogl 1] [--sel 1] [--only '*632,o'] [--keep DIR]
//        [--card 1] [--sel kinds] [--drag dx,dy] [--hyper 1] [--wait ms] [--debug '{"noStart":true}']
//   WHERE=mini ... in the mini's Chrome. One browser serves both builds (the old page is handed to it by a route).
//        [--oldnogl 1] [--newnogl 1] [--olddirect 1] [--newdirect 0] [--cards 1] [--oldpage dist/index.html]
// (Fri 27 Nov 2026, with the ball's card: --oldnogl / --newnogl take WebGL 2 from one side only; --olddirect 1 draws the
// old build with direct(true) too; --newdirect 0 compares this build as it normally draws; --cards 1 (or --card 1)
// compares a pattern even when this build has it on a graphics card; --oldpage: the old page's path inside --old.)
// For every offered signature: the old build's pane and this build's pane (a plane pattern both drawn tile by tile
// and from its sheet), as screenshots at 1280 x 800, 2x, with the pane's hint and button hidden (they fade by the
// clock). Printed per signature: how many pixels differ by more than 2 and by more than 40 in any channel, the mean
// and the largest difference. Hyperbolic patterns are the graphics card's, and are skipped unless --card 1 compares
// them too (or --nogl 1 takes WebGL 2 away, and then they are drawn tile by tile and compared). --sel i: with the
// i-th character of the signature chosen; --sel kinds: each signature with nothing chosen and then with one character
// of each kind it has chosen (the first star, digit, cross, ring). --drag dx,dy: also after a slide by a wheel of
// (dx, dy) px, made in the old build and handed to the new one with setView, so both show the same view. --hyper 1:
// only the hyperbolic signatures. --wait: ms to let a pattern settle (250); a renderer that builds a program for the
// pattern in the background is also waited for until it draws with it (src/sym/gl/pattern-gl.js, info().spec.on).
// --debug: the new build's renderer set so for the comparison (its setDebug, for measurements: noStart, noGrid,
// defines ['NO_PRETEST'], ...). (An old build: git show <commit>:<path>/dist/index.html.)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));      // one headless Chrome: here, or with WHERE=mini in the pool on the mini
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const noglInit = "(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return t === 'webgl2' ? null : g.call(this, t, ...a); }; })()";
// one browser for both builds: it serves the new build's folder, and the old page (one self-contained file) is handed
// to it by a route
const oldPage = path.join(path.resolve(opt.old), opt.oldpage || 'index.html');
const oldDirect = opt.olddirect === '1', newDirect = opt.newdirect !== '0', cmpCards = opt.card === '1' || opt.cards === '1';
const B = await openBrowser({ root: path.resolve(opt.new), where: process.env.WHERE || 'local' });
let cmpPage = null;
// two screenshots compared in a page of the browser (it decodes them): how many pixels differ by more than 2, by more than 40, the mean and the largest difference
const diff = async (a, b) => cmpPage.evaluate(async ([A64, B64]) => {
  const load = async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
  const A = await load(A64), B = await load(B64);
  if (A.width !== B.width || A.height !== B.height) return { size: [A.width, A.height, B.width, B.height] };
  let n = 0, big = 0, sum = 0, max = 0;
  for (let i = 0; i < A.data.length; i += 4) {
    const d = Math.max(Math.abs(A.data[i] - B.data[i]), Math.abs(A.data[i + 1] - B.data[i + 1]), Math.abs(A.data[i + 2] - B.data[i + 2]));
    if (d > 2) n++;
    if (d > 40) big++;
    if (d > max) max = d;
    sum += d;
  }
  return { over2: n, over40: big, mean: +(sum / (A.data.length / 4)).toFixed(3), max };
}, [a.toString('base64'), b.toString('base64')]);
try {
  const mk = async (page0, file, nogl) => {
    const ctx = await B.browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    if (file) await ctx.route('**/' + page0, (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(file) }));
    if (opt.nogl || nogl) await ctx.addInitScript(noglInit);
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    await page.goto(B.url(page0) + '#sym&k=%2A632', { waitUntil: 'load' });
    await page.waitForTimeout(800);
    await page.addStyleTag({ content: '#pane2 > :not(canvas) { visibility: hidden !important; }' });      // the hint and the reset button fade by the clock: only the canvases are compared
    return { page, errs };
  };
  const O = await mk('__old_build__/index.html', oldPage, opt.oldnogl === '1'), N = await mk('dist/index.html', null, opt.newnogl === '1');
  console.log('modes', JSON.stringify({ old: { direct: oldDirect, nogl: !!(opt.nogl || opt.oldnogl) }, new: { direct: newDirect, nogl: !!(opt.nogl || opt.newnogl) }, cards: cmpCards }));
  // --debug '{"noStart":true}': the new build's renderer set so for the comparison (setDebug, for measurements)
  if (opt.debug) await N.page.evaluate((d) => { window.__sameDebug = d; }, JSON.parse(opt.debug));
  cmpPage = await (await B.browser.newContext()).newPage();
  await cmpPage.goto('about:blank');
  const list = await N.page.evaluate(async () => {
    const T = window.__surfaces.tabs.sym, out = [];
    for (let i = 0; i < 80; i++) { const t = T.text(); T.hop(-1); if (T.text() === t) break; }
    for (let i = 0; i < 120; i++) { out.push(T.text()); const t = T.text(); T.hop(1); if (T.text() === t) break; }
    return out;
  });
  const clip = await N.page.evaluate(() => { const r = document.getElementById('pane2').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; });
  const drag = opt.drag ? opt.drag.split(',').map(Number) : null;
  // go to a signature, choose a character (null: none), and either slide by a wheel (old build: dx, dy) or take a view (new build: setView)
  const settle = Number(opt.wait || 250);
  const go = async (pg, k, direct, sel, slide, view) => pg.evaluate(async ([k, direct, sel, slide, view, settle]) => {
    const T = window.__surfaces.tabs.sym, wait = (ms) => new Promise((f) => setTimeout(f, ms));
    T.go(k);
    if (sel !== null) T.select(Math.min(sel, T.model().tokens.length - 1));
    if (T.pattern.direct) T.pattern.direct(direct);
    await wait(settle);
    // a renderer that builds a program for the pattern in the background (this build): wait for it, and draw with it
    const R = document.querySelector('canvas.pat-gl') && document.querySelector('canvas.pat-gl').__pgl;
    if (R && R.info && R.info().spec) { for (let i = 0; i < 50 && !R.info().spec.on; i++) await wait(100); T.pattern.redraw(); await wait(100); }
    if (R && window.__sameDebug) { R.setDebug(window.__sameDebug); T.pattern.redraw(); await wait(150); }
    if (slide) {
      const el = document.getElementById('pattern'), r = el.getBoundingClientRect();
      el.dispatchEvent(new WheelEvent('wheel', { deltaX: slide[0], deltaY: slide[1], deltaMode: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
      await wait(900);
    }
    if (view) { T.pattern.setView(view); await wait(300); }
    const s = T.pattern.state();
    return { kind: s.kind, gl: !!s.gl, sphereGL: !!s.sphereGL, sheet: !!s.sheet, view: T.pattern.getView(), spec: R && R.info ? R.info().spec : null };
  }, [k, direct, sel, slide, view, settle]);
  const kindsOf = (k) => {
    const out = [[null, 'none']];
    if (opt.sel === 'kinds') for (const [re, name] of [[/\*/, 'star'], [/[0-9]/, 'digit'], [/x/, 'cross'], [/o/, 'ring']]) { const i = k.search(re); if (i >= 0) out.push([i, name]); }
    else if (opt.sel !== undefined) out[0] = [Number(opt.sel), 'sel ' + opt.sel];
    return out;
  };
  const rows = [];
  for (const k of (opt.only ? opt.only.split(',') : list)) {
    for (const [sel, selName] of kindsOf(k)) {
      for (const slide of drag ? [null, drag] : [null]) {
        const so = await go(O.page, k, oldDirect, sel, slide, null), a = await O.page.screenshot({ clip });
        if (opt.hyper && so.kind !== 'H') break;
        const sd = await go(N.page, k, newDirect, sel, null, slide ? so.view : null), b = await N.page.screenshot({ clip });
        const row = { k, sel: selName, view: slide ? 'slid' : 'first', kind: sd.kind, gl: sd.gl, sphereGL: sd.sphereGL, oldGl: so.gl, ...(sd.spec ? { spec: sd.spec.on ? sd.spec.defs.join('+') : 'not drawing' } : {}), oldVsDirect: (sd.gl || sd.sphereGL) && !cmpCards ? 'card' : await diff(a, b) };
        if (sd.kind === 'E' && newDirect) { const ss = await go(N.page, k, false, sel, null, null), c = await N.page.screenshot({ clip }); row.sheet = ss.sheet; row.directVsSheet = await diff(b, c); if (opt.keep) { fs.writeFileSync(path.join(opt.keep, 'same-' + k.replace(/\*/g, 's') + '-direct.png'), b); fs.writeFileSync(path.join(opt.keep, 'same-' + k.replace(/\*/g, 's') + '-sheet.png'), c); } }
        rows.push(row);
        console.log(JSON.stringify(row));
        const tag = 'same-' + k.replace(/\*/g, 's') + (sel === null ? '' : '-' + selName) + (slide ? '-slid' : '');
        if (opt.keep && (cmpCards ? row.oldVsDirect.over2 > 0 : (row.oldVsDirect.over40 > 50 || (row.directVsSheet && row.directVsSheet.over2 > 0)))) { fs.writeFileSync(path.join(opt.keep, tag + '-old.png'), a); fs.writeFileSync(path.join(opt.keep, tag + '-new.png'), b); }
      }
    }
  }
  const cmp = rows.filter((r) => typeof r.oldVsDirect === 'object' && r.oldVsDirect.max !== undefined);
  if (cmp.length) console.log('summary', JSON.stringify({ compared: cmp.length, identical: cmp.filter((r) => r.oldVsDirect.max === 0).length, maxOver2: Math.max(...cmp.map((r) => r.oldVsDirect.over2)), maxOver40: Math.max(...cmp.map((r) => r.oldVsDirect.over40)), maxMean: Math.max(...cmp.map((r) => r.oldVsDirect.mean)), max: Math.max(...cmp.map((r) => r.oldVsDirect.max)) }));
  console.log('errors', JSON.stringify([...O.errs, ...N.errs].slice(0, 4)));
} finally { await B.close(); }
