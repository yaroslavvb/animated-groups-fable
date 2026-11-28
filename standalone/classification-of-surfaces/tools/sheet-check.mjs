// sheet-check.mjs — is the plane's sheet laid where the pattern is? (src/sym/pattern.js draws a plane pattern once on
// a sheet and slides the sheet; this compares that with the tiles drawn afresh for the very same view.)
//   node tools/sheet-check.mjs [--root .] [--page dist/index.html]
// For each of the seventeen plane patterns, at a desk's size and a phone's: six two-finger slides, the last three as
// hard as a wheel can ask (three events of 240 px), each caught in mid-air; then at rest. Each time the canvas as the
// sheet gives it, then the same view drawn tile by tile (pattern.direct(true)), and the mean difference of the two.
// A sheet in mid-air lies between pixels and is a little soft: that reads about 1. A sheet one pixel out of place
// reads about 10 (the first line printed measures that). It fails at 4 in mid-air or 0.5 at rest.
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = { root: '.', page: 'dist/index.html' };
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const B = await openBrowser({ root: path.resolve(opt.root), where: process.env.WHERE || 'local' });
let failed = 0;
const inPage = async (which) => {
  const T = window.__surfaces.tabs.sym, P = T.pattern, el = document.getElementById('pattern'), ctx = el.getContext('2d'), r = el.getBoundingClientRect();
  const wait = (ms) => new Promise((f) => setTimeout(f, ms)), frame = () => new Promise((f) => requestAnimationFrame(f));
  const grab = () => ctx.getImageData(0, 0, el.width, el.height).data;
  const cmp = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i += 4) sum += Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); return +(sum / (a.length / 4)).toFixed(2); };
  if (which === 'calibrate') {
    T.go('*632'); await wait(300);
    const a = grab(), v = P.getView(), out = {};
    for (const px of [1, 3]) { const w = { V: v.V.slice(), base: v.base.slice(), turned: v.turned }; w.V[2] += px / 30; P.setView(w); P.direct(true); out[px + ' px out of place reads'] = cmp(a, grab()); P.direct(false); }
    P.resetView();
    return out;
  }
  const rows = [];
  for (const k of ['*632', '632', '*442', '442', '4*2', '*333', '333', '3*3', '*2222', '2222', '2*22', '22*', '22x', '**', '*x', 'xx', 'o']) {
    T.go(k); await wait(250);
    const row = { k, air: [], sheet: true };
    for (const [dx, dy] of [[7, 11], [-23, 5], [40, -60], [240, 180], [-240, -240], [-240, 60]]) {
      for (let j = 0; j < 3; j++) el.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: dy, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
      await frame(); await frame(); await frame();
      const s = P.state(), a = grab();
      P.direct(true); const b = grab(); P.direct(false);
      row.sheet = row.sheet && !!s.sheet; row.air.push(cmp(a, b));
      await wait(60);
    }
    await wait(700);
    const s2 = P.state(), a2 = grab(); P.direct(true); const b2 = grab(); P.direct(false);
    row.rest = cmp(a2, b2); row.sheet = row.sheet && !!s2.sheet;
    rows.push(row);
  }
  return rows;
};
try {
  for (const [w, h, dpr, name] of [[1280, 800, 2, 'desk 1280x800 @2x'], [390, 844, 3, 'phone 390x844 @3x']]) {
    const ctx = await B.browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: w < 500 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { failed++; console.log('PAGE ERROR', e.message); });
    await page.goto(B.url(opt.page) + '#sym&k=%2A632', { waitUntil: 'load' });
    await page.waitForTimeout(900);
    if (w > 500) console.log(JSON.stringify(await page.evaluate(inPage, 'calibrate')));
    for (const r of await page.evaluate(inPage, 'run')) {
      const worst = Math.max(...r.air), bad = !r.sheet || worst > 4 || r.rest > 0.5;
      if (bad) failed++;
      console.log(name.padEnd(20), r.k.padEnd(6), r.sheet ? 'sheet' : 'NO SHEET', 'mid-air', r.air.join(' '), '| at rest', r.rest, bad ? '  <-- FAIL' : '');
    }
    await ctx.close();
  }
} finally { await B.close(); }
console.log(failed ? `FAILED: ${failed}` : 'ok');
process.exit(failed ? 1 : 0);
