// gl-profile.mjs — where the disc renderer's graphics-card time goes (src/sym/gl/pattern-gl.js). Each signature is drawn
// again and again at its first view, with sections of the shader left out (variants built for the measurement only:
// setDebug on the renderer), at full resolution (as at rest) and at a smaller scale (as while a hand moves, with the
// blit), and timed by the card's own timer (EXT_disjoint_timer_query_webgl2). The variants take turns, a few frames
// each, over several rounds, so that a change in the card's clock falls on all of them alike; p50 of all the frames.
// A section's cost is (fold + it) - (fold alone); the fold's is (fold alone) - (nothing).
//   node tools/gl-profile.mjs --root . --page dist/index.html [--sigs '*2334,*237'] [--set sections|start|without|shape|full]
//        [--scales 1,0.75] [--rounds 4] [--frames 12] [--view x,y] [--sustain N] [--json out.json]
// --sustain N: instead of the card's timer, N frames drawn back to back and waited for (gl.finish), ms per frame by
//       the wall clock: the card's cost with its clock up, whatever the timer and the card's power saving make of a
//       frame drawn once every 16.7 ms.
//   WHERE=mini node tools/gl-profile.mjs ...      the mini's Chrome (Apple M4)
// --set sections: full, nothing, fold, fold + each section; start: with and without the start pass (full, fold);
//       full: the page as it draws. --view x,y: first slide the view by (x, y) px of wheel, as a hand would, and rest.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const sigs = (opt.sigs || '*2334,*237,3333,o2,***,oo').split(',');
const frames = Number(opt.frames || 12), rounds = Number(opt.rounds || 4);
const scales = (opt.scales || '1,0.75').split(',').map(Number);
const view = opt.view ? opt.view.split(',').map(Number) : null;
const LOOPS = ['commas', 'edges', 'segs', 'marks'];
const SETS = {
  sections: {
    full: {}, nothing: { skip: ['fold', ...LOOPS] }, fold: { skip: LOOPS },
    ...Object.fromEntries(LOOPS.map((s) => ['fold+' + s, { skip: LOOPS.filter((t) => t !== s) }])),
  },
  start: { full: {}, 'full-nostart': { noStart: true }, fold: { skip: LOOPS }, 'fold-nostart': { skip: LOOPS, noStart: true }, nothing: { skip: ['fold', ...LOOPS] } },
  // leave one out: what each section costs in the whole shader (full - full without it)
  without: { full: {}, ...Object.fromEntries(LOOPS.map((s) => ['-' + s, { skip: [s] }])), fold: { skip: LOOPS }, nothing: { skip: ['fold', ...LOOPS] } },
  full: { full: {} },
  clock: { full: {}, fold: { skip: LOOPS }, nothing: { skip: ['fold', ...LOOPS] } },
  fixed: { full: {}, 'full-nostart': { noStart: true }, 'full-noblit': { noBlit: true }, nothing: { skip: ['fold', ...LOOPS] }, 'nothing-nostart': { skip: ['fold', ...LOOPS], noStart: true }, 'nothing-noblit': { skip: ['fold', ...LOOPS], noBlit: true } },
  // the shape of the shader: loops bounded by their counts (@DYN), the halo and glow compiled out (NO_HALO), and
  // "spec": both, with the sections a pattern has nothing for compiled out too (no glide axes or lines, no marks)
  mix: {
    old: { noStart: true, noGrid: true }, full: {}, nogrid: { noGrid: true }, 'dyn+nohalo': { defines: ['@DYN', 'NO_HALO'] }, fold: { skip: LOOPS }, nothing: { skip: ['fold', ...LOOPS] },
    ...Object.fromEntries(LOOPS.map((s) => ['-' + s, { skip: [s] }])),
  },
  shape: { full: {}, dyn: { defines: ['@DYN'] }, nohalo: { defines: ['NO_HALO'] }, 'dyn+nohalo': { defines: ['@DYN', 'NO_HALO'] }, spec: { defines: ['@DYN', 'NO_HALO'], spec: true }, nothing: { skip: ['fold', ...LOOPS] } },
};
const VARIANTS = SETS[opt.set || 'sections'];
const B = await openBrowser({ root: path.resolve(opt.root), where: process.env.WHERE || 'local' });
const rows = [];
try {
  const ctx = await B.browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  for (const sig of sigs) {
    await page.goto(B.url(opt.page) + '#sym&k=' + encodeURIComponent(sig).replace(/\*/g, '%2A'), { waitUntil: 'load' });
    await page.waitForTimeout(900);
    if (view) {
      await page.evaluate(([vx, vy]) => {
        const el = document.getElementById('pattern'), r = el.getBoundingClientRect();
        el.dispatchEvent(new WheelEvent('wheel', { deltaX: vx, deltaY: vy, deltaMode: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
      }, view);
      await page.waitForTimeout(900);
    }
    const r = await page.evaluate(async ({ variants, scales, frames, rounds, sustain }) => {
      const P = window.__surfaces.tabs.sym.pattern;
      const g = document.querySelector('canvas.pat-gl'), R = g && g.__pgl;
      if (!R) return { error: 'no renderer on the canvas' };
      if (!sustain && !P.gpuTiming(true)) return { error: 'no timer' };
      const c = g.getContext('webgl2'), e = c && c.getExtension('WEBGL_debug_renderer_info');
      const card = e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : null;
      const raf = () => new Promise((f) => requestAnimationFrame(f));
      const run = async (n) => { for (let i = 0; i < n; i++) { R.rerender(); await raf(); } };
      // the program for this pattern (sections it has nothing for left out) is built in the background: wait for it
      for (let i = 0; i < 60 && R.info().spec && !R.info().spec.on; i++) await new Promise((f) => setTimeout(f, 100));
      const counts = R.info().counts;
      for (const [name, v] of Object.entries(variants)) if (v.spec) variants[name] = { ...v, skip: [...(v.skip || []), ...(counts[2] ? [] : ['segs']), ...(counts[3] ? [] : ['marks'])] };
      for (const v of Object.values(variants)) { R.setDebug(v); await run(2); }      // built and drawn once before anything is timed
      const acc = {};
      for (let k = 0; k < rounds; k++) for (const s of scales) for (const [name, v] of Object.entries(variants)) {
        R.setDebug({ ...v, scale: s });
        if (sustain) {
          // the card flat out: `sustain` frames back to back, then wait for all of them (a pixel read back: Chrome's
          // finish() does not wait); ms per frame by the wall clock
          const px = new Uint8Array(4), sync = () => c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px);
          for (let i = 0; i < 3; i++) R.rerender();
          sync();
          const timed = P.gpuTiming(true);
          P.gpuTimes();
          const t0 = performance.now();
          for (let i = 0; i < sustain; i++) R.rerender();
          sync();
          (acc[s + ' ' + name] = acc[s + ' ' + name] || []).push((performance.now() - t0) / sustain);
          if (timed) { for (let i = 0; i < 4; i++) { R.rerender(); await raf(); } (acc['timer ' + s + ' ' + name] = acc['timer ' + s + ' ' + name] || []).push(...(P.gpuTimes() || []).slice(0, sustain)); }
          P.gpuTiming(false);
          await raf();
          continue;
        }
        await run(5); P.gpuTimes();
        await run(frames);
        (acc[s + ' ' + name] = acc[s + ' ' + name] || []).push(...(P.gpuTimes() || []));
      }
      R.setDebug();
      P.gpuTiming(false);
      const out = {};
      for (const [key, t] of Object.entries(acc)) { t.sort((a, b) => a - b); out[key] = t.length ? { n: t.length, p50: t[t.length >> 1], p95: t[Math.min(t.length - 1, Math.floor(0.95 * t.length))] } : null; }
      return { card, info: R.info(), out };
    }, { variants: VARIANTS, scales, frames, rounds, sustain: Number(opt.sustain || 0) });
    rows.push({ sig, ...r });
    if (r.error) { console.log(sig, r.error); continue; }
    const f = (x) => (x ? x.p50.toFixed(2) : '-');
    console.log(`\n${sig}  edges/commas/segs/marks ${JSON.stringify(r.info.counts)}  comma grid ${JSON.stringify(r.info.grid)}  canvas px ${JSON.stringify(r.info.px)}  ${(r.card || '').replace(/ANGLE \(|, Unspecified Version\)/g, '').slice(0, 50)}`);
    for (const s of scales) {
      const o = (n) => r.out[s + ' ' + n];
      console.log(`  scale ${s}: p50 ms  ${Object.keys(VARIANTS).map((n) => `${n} ${f(o(n))}`).join(' | ')}  (full p95 ${o('full') ? o('full').p95.toFixed(2) : '-'})`);
      if (r.out['timer ' + s + ' full']) console.log(`           the card's timer over the same frames: ${Object.keys(VARIANTS).map((n) => `${n} ${f(r.out['timer ' + s + ' ' + n])}`).join(' | ')}`);
      if (o('fold') && o('nothing') && o('fold+commas')) {
        const d = (n) => (o(n) && o('fold') ? (o(n).p50 - o('fold').p50).toFixed(2) : '-');
        console.log(`           sections: nothing ${f(o('nothing'))}  fold ${(o('fold').p50 - o('nothing').p50).toFixed(2)}  ${LOOPS.map((x) => `${x} ${d('fold+' + x)}`).join('  ')}`);
      }
      if (o('full') && o('-commas')) {
        console.log(`           leave one out (full - without): ${LOOPS.map((x) => `${x} ${o('-' + x) ? (o('full').p50 - o('-' + x).p50).toFixed(2) : '-'}`).join('  ')}  all loops ${o('fold') ? (o('full').p50 - o('fold').p50).toFixed(2) : '-'}`);
      }
    }
  }
  if (errs.length) console.log('page errors', JSON.stringify(errs.slice(0, 5)));
  if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(rows, null, 1));
} finally { await B.close(); }
