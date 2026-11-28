// gl-field-time.mjs — what change 12 of src/sym/gl/pattern-gl.js costs the graphics card: the pattern's own program as
// it draws ("new": the fine field and the exact tip), without the tip ("notip": NO_TIP), and with the comma's distance
// read from the atlas's 8-bit R as before ("old": OLD_FIELD; the comma code then as it was, the rest the same), each
// built for the measurement (setDebug) with the pattern's own #defines. The variants take turns, a few frames each, over
// several rounds (a change in the card's clock falls on all of them alike), timed by the card's timer
// (EXT_disjoint_timer_query_webgl2), at full resolution (as at rest) and at 3/4 with the blit (as a moving frame on the
// Intel MacBook); p50 and p95 of all the frames, and new - old. (The bake, whose inside test change 12 also mended, is
// the new one under all three: it is paid once, as a pattern is chosen, not in a frame.)
//   node tools/gl-field-time.mjs --root . --page dist/index.html [--sigs 'o*632,oo,o2'] [--w 1512 --h 900 --dpr 2]
//        [--rounds 6] [--frames 12] [--scales 1,0.75] [--view far] [--sustain N]
// --sustain N: instead of the card's timer, N frames drawn back to back and waited for (a pixel read back), ms a frame by
//       the wall clock: the card with its clock up (drawn once a display frame, the UHD 630 idles at a low clock between).
// The variants' order turns from round to round (none is always the first after a change of scale).
//   WHERE=mini ... the mini's Chrome (Apple M4). Run under the lock: bash .../gpulock.sh intel|mini node tools/...
// --view far: first the comma nearest the middle brought there by its farthest vertex (as tools/gl-comma-field.mjs).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const sigs = (opt.sigs || 'o*632,oo,o2').split(',');
const w = +(opt.w || 1512), h = +(opt.h || 900), dpr = +(opt.dpr || 2);
const frames = Number(opt.frames || 12), rounds = Number(opt.rounds || 6);
const scales = (opt.scales || '1,0.75').split(',').map(Number);
const B = await openBrowser({ root: path.resolve(opt.root || '.'), where: process.env.WHERE || 'local' });
const rows = [];
try {
  const ctx = await B.browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  for (const sig of sigs) {
    await page.goto(B.url(opt.page || 'dist/index.html') + '#sym&k=' + encodeURIComponent(sig).replace(/\*/g, '%2A'), { waitUntil: 'load' });
    await page.waitForTimeout(900);
    const r = await page.evaluate(async ({ scales, frames, rounds, far, sustain }) => {
      const P = window.__surfaces.tabs.sym.pattern, g = document.querySelector('canvas.pat-gl'), R = g && g.__pgl;
      if (!R) return { error: 'no renderer' };
      for (let i = 0; i < 60 && R.info().spec && !R.info().spec.on; i++) await new Promise((f) => setTimeout(f, 100));
      if (far) {      // the comma nearest the middle, its farthest vertex brought to the middle
        const inf = R.info(true);
        const app = (G, flip, wv) => { const u = wv[0], v = flip ? -wv[1] : wv[1]; const nr = G[0] * u - G[1] * v + G[2], ni = G[0] * v + G[1] * u + G[3]; const dr = G[2] * u + G[3] * v + G[0], di = G[2] * v - G[3] * u - G[1]; const d2 = dr * dr + di * di; return [(nr * dr + ni * di) / d2, (ni * dr - nr * di) / d2]; };
        const inv = (G, flip) => (flip ? [G[0], G[1], -G[2], G[3]] : [G[0], -G[1], -G[2], -G[3]]);
        const V = inv(inf.uniforms.invV, inf.uniforms.invFlip);
        let best = null;
        for (const ci of inf.commaInst) { const ws = app(V, inf.uniforms.invFlip, app(inv(ci.M, ci.flip), ci.flip, [0, 0])), r2 = ws[0] * ws[0] + ws[1] * ws[1]; if (!best || r2 < best.r2) best = { ci, r2 }; }
        const L = inf.layers[best.ci.layer];
        let k = 0, m = -1;
        for (let i = 0; i < L.count; i++) { const rr = Math.hypot(L.verts[2 * i], L.verts[2 * i + 1]); if (rr > m) { m = rr; k = i; } }
        const qD = app(inv(best.ci.M, best.ci.flip), best.ci.flip, [L.verts[2 * k], L.verts[2 * k + 1]]), q2 = qD[0] * qD[0] + qD[1] * qD[1];
        const Pp = [2 * qD[0] / (1 - q2), 2 * qD[1] / (1 - q2), (1 + q2) / (1 - q2)], vw = P.getView(), M = vw.V;
        const q = [0, 1, 2].map((i) => M[3 * i] * Pp[0] + M[3 * i + 1] * Pp[1] + M[3 * i + 2] * Pp[2]);
        const [x, y, z] = q, kk = 1 / (z + 1), Bm = [1 + x * x * kk, x * y * kk, -x, x * y * kk, 1 + y * y * kk, -y, -x, -y, z];
        const Vn = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Vn.push(Bm[3 * i] * M[j] + Bm[3 * i + 1] * M[3 + j] + Bm[3 * i + 2] * M[6 + j]);
        P.setView({ V: Vn, base: vw.base, turned: vw.turned });
        await new Promise((f) => setTimeout(f, 500));
      }
      if (!P.gpuTiming(true)) return { error: 'no timer' };
      const c = g.getContext('webgl2'), e = c.getExtension('WEBGL_debug_renderer_info');
      const card = e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : null;
      const spec = (R.info().spec && R.info().spec.defs) || ['NO_HALO'];
      const variants = { new: { defines: spec.slice() }, notip: { defines: [...spec, 'NO_TIP'] }, old: { defines: [...spec, 'OLD_FIELD'] } };
      const raf = () => new Promise((f) => requestAnimationFrame(f));
      const run = async (n) => { for (let i = 0; i < n; i++) { R.rerender(); await raf(); } };
      for (const v of Object.values(variants)) { R.setDebug(v); await run(3); }
      const acc = {}, names = Object.keys(variants);
      const px = new Uint8Array(4), sync = () => c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px);
      // each round takes the variants in another order (a rotation), so that none is always first after a change of scale
      for (let k = 0; k < rounds; k++) for (const s of scales) for (let j = 0; j < names.length; j++) {
        const name = names[(j + k) % names.length], v = variants[name];
        R.setDebug({ ...v, scale: s });
        if (sustain) {      // the card flat out: frames back to back, waited for by a pixel read back; ms a frame by the clock
          for (let i = 0; i < 3; i++) R.rerender();
          sync();
          const t0 = performance.now();
          for (let i = 0; i < sustain; i++) R.rerender();
          sync();
          (acc[s + ' ' + name] = acc[s + ' ' + name] || []).push((performance.now() - t0) / sustain);
          await raf();
          continue;
        }
        await run(6); P.gpuTimes();
        await run(frames);
        await new Promise((f) => setTimeout(f, 150)); R.rerender(); await raf();
        (acc[s + ' ' + name] = acc[s + ' ' + name] || []).push(...(P.gpuTimes() || []));
      }
      R.setDebug(); R.rerender();
      P.gpuTiming(false);
      const out = {};
      for (const [key, t] of Object.entries(acc)) { t.sort((a, b) => a - b); out[key] = t.length ? { n: t.length, p50: +t[t.length >> 1].toFixed(3), p95: +t[Math.min(t.length - 1, Math.floor(0.95 * t.length))].toFixed(3) } : null; }
      return { card, spec, px: R.info().px, out };
    }, { scales, frames, rounds, far: opt.view === 'far', sustain: Number(opt.sustain || 0) });
    rows.push({ sig, ...r });
    if (r.error) { console.log(sig, r.error); continue; }
    for (const s of scales) {
      const o = (n) => r.out[s + ' ' + n];
      console.log(`${sig.padEnd(7)} ${(r.card || '').replace(/ANGLE \(|, Unspecified Version\)/g, '').slice(0, 44).padEnd(44)} canvas ${JSON.stringify(r.px)} scale ${s}: p50/p95 ms  ${Object.keys(r.out).filter((k) => k.startsWith(s + ' ')).map((k) => `${k.split(' ')[1]} ${r.out[k].p50}/${r.out[k].p95}`).join('  ')}  | new - old ${(o('new').p50 - o('old').p50).toFixed(3)} ms (${(100 * (o('new').p50 / o('old').p50 - 1)).toFixed(1)}%)`);
    }
  }
  if (errs.length) console.log('page errors', JSON.stringify(errs.slice(0, 5)));
  if (opt.json) fs.writeFileSync(opt.json, JSON.stringify(rows, null, 1));
} finally { await B.close(); }
