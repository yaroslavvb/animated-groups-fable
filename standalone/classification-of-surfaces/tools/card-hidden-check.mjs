// card-hidden-check.mjs — once a disc pattern is left, does its renderer (src/sym/gl/pattern-gl.js) stop? (change 11
// there, Sat 28 Nov 2026: a disc left for a ball, a plane or no pattern while it still moved kept the renderer's frame
// loop running every frame, and takeSpec polling; one left before its own program was switched in had it switched in
// hidden, two frames drawn into the hidden canvas.)
//   node tools/card-hidden-check.mjs --root . --page dist/index.html        WHERE=mini: the mini's Chrome
// requestAnimationFrame and setTimeout are counted from before the page loads (the renderer's loop is the callback whose
// source has '.inGesture()' and '.gap(', takeSpec's the one with 'specSwitch'), and every render of the disc's renderer
// is recorded with whether its canvas was shown. Each case in a fresh page:
//   1. *237 scrolled, then *532 (a ball), *632 (a plane) or *23 (no pattern) at once: no loop, no takeSpec, 2-5 s later;
//   2. *632, then *237 chosen and scrolled at once (its own program not yet in), then *532: the same;
//   3. cold shader caches (window.__pglSalt): *237 left 30 ms after it came: no render into the hidden canvas, its own
//      program not switched in while hidden, and switched in once *237 is chosen again;
//   4. controls: *237 scrolled and left to rest: the loop ends, its program in; kept on screen (cold): switched in while
//      shown. The loop runs only where the card offers its timer (EXT_disjoint_timer_query_webgl2): Chrome ('timer').
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const B = await openBrowser({ root: path.resolve(opt.root || '.'), where: process.env.WHERE || 'local' });
const enc = (k) => encodeURIComponent(k).replace(/\*/g, '%2A');
const INIT = `(() => {
  const W = window, c = { tick: 0, spec: 0 }, memo = new WeakMap();
  const kind = (f) => { if (typeof f !== 'function') return ''; let k = memo.get(f); if (k === undefined) { const s = Function.prototype.toString.call(f); k = s.includes('.inGesture()') && s.includes('.gap(') ? 'tick' : s.includes('specSwitch') ? 'spec' : ''; memo.set(f, k); } return k; };
  const oR = W.requestAnimationFrame.bind(W), oT = W.setTimeout.bind(W);
  W.requestAnimationFrame = (cb) => { if (kind(cb) === 'tick') c.tick++; return oR(cb); };
  W.setTimeout = (cb, ms, ...a) => { if (kind(cb) === 'spec') c.spec++; return oT(cb, ms, ...a); };
  W.__hc = c;
})()`;
const BODY = `
  const T = window.__surfaces.tabs.sym, sleep = (ms) => new Promise((f) => setTimeout(f, ms));
  const card = document.querySelector('canvas.pat-gl'), R = card && card.__pgl, renders = [];
  if (R) { const o = R.render; R.render = function (f) { renders.push({ t: performance.now(), shown: card.style.display !== 'none' }); return o.call(this, f); }; }
  const el = document.getElementById('pattern');
  const wheel = async (ms) => { const rc = el.getBoundingClientRect(), t0 = performance.now(); while (performance.now() - t0 < ms) { el.dispatchEvent(new WheelEvent('wheel', { deltaX: 1, deltaY: 4, clientX: rc.left + rc.width / 2, clientY: rc.top + rc.height / 2, bubbles: true, cancelable: true })); await sleep(8); } };
  const count = async (ms) => { const a = { ...window.__hc }; await sleep(ms); return { tick: window.__hc.tick - a.tick, spec: window.__hc.spec - a.spec }; };
  const spec = () => { const s = R && R.info().spec; return s ? s.on : null; };
  const timer = (() => { const g = document.createElement('canvas').getContext('webgl2'); return !!(g && g.getExtension('EXT_disjoint_timer_query_webgl2')); })();
`;
const results = [];
const ok = (name, pass, detail) => { results.push({ name, pass: !!pass }); console.log((pass ? 'PASS ' : 'FAIL ') + name + ' ' + JSON.stringify(detail)); };
const run = async (hash, salt, body) => {
  const ctx = await B.browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(INIT);
  if (salt) await ctx.addInitScript(`window.__pglSalt = ${1 + Math.floor(Math.random() * 1e8)};`);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(B.url(opt.page || 'dist/index.html') + '#sym&k=' + enc(hash), { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(`(async () => { ${BODY} ${body} })()`);
  await ctx.close();
  return { ...r, errs };
};
try {
  for (const to of ['*532', '*632', '*23']) {
    const r = await run('*237', false, `await sleep(1000); await wheel(500); T.go(${JSON.stringify(to)}); await sleep(2000); return { timer, ...(await count(3000)) };`);
    ok(`*237 scrolled, then ${to} at once: the loop and takeSpec stop`, r.tick === 0 && r.spec === 0 && !r.errs.length, r);
  }
  {
    const r = await run('*632', false, `T.go('*237'); await wheel(500); const mid = spec(); T.go('*532'); await sleep(2000); return { timer, mid, ...(await count(3000)) };`);
    ok('*632 -> *237 scrolled at once (its program not yet in), then *532: the loop and takeSpec stop', r.tick === 0 && r.spec === 0 && !r.errs.length, r);
  }
  {
    const r = await run('*632', true, `T.go('*237'); await sleep(30); const t = performance.now(); T.go('*532'); await wheel(1000); await sleep(1500);
      const hidden = renders.filter((x) => !x.shown && x.t > t).length, away = spec(); T.go('*237');
      for (let i = 0; i < 60 && !spec(); i++) await sleep(50);
      return { hidden, away, back: spec() };`);
    ok('cold: *237 left after 30 ms: nothing drawn hidden, not switched in hidden, switched in when chosen again', r.hidden === 0 && r.away === false && r.back === true && !r.errs.length, r);
  }
  {
    const r = await run('*237', false, `await sleep(1000); await wheel(500); await sleep(1500); return { timer, on: spec(), ...(await count(2000)) };`);
    ok('control: *237 scrolled and left to rest: the loop ends, its program in', r.tick === 0 && r.on === true && !r.errs.length, r);
  }
  {
    const r = await run('*632', true, `T.go('*237'); const t0 = performance.now(); for (let i = 0; i < 60 && !spec(); i++) await sleep(50);
      const ms = Math.round(performance.now() - t0), shown = spec(); T.go('*532'); await sleep(300); return { shown, ms };`);
    ok('control, cold: *237 kept on screen: switched in while shown', r.shown === true && !r.errs.length, r);
  }
} finally { await B.close(); }
const failed = results.filter((r) => !r.pass);
console.log('summary', JSON.stringify({ checks: results.length, failed: failed.map((r) => r.name) }));
process.exit(failed.length ? 1 : 0);
