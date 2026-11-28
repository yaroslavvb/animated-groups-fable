// gl-comma-field.mjs — how true a large comma's edge is on the disc's graphics card (src/sym/gl/pattern-gl.js, change 12).
//   node tools/gl-comma-field.mjs [--root .] [--page dist/index.html] [--sig 'o*632'] [--w 1512 --h 900 --dpr 2]
//        [--view mid|far|tip] [--clip 150,110] [--shots PREFIX] [--debug 1] [--old 1]
//        [--viewjson FILE] [--at X,Y] [--saveview FILE]
//   WHERE=mini ... in the mini's Chrome (this Mac's own GPU otherwise; one browser).
// The pattern at that size, at rest, and the comma nearest the middle of the disc: its middle (mid), or with its farthest
// vertex (far) or its tail's tip (tip, the sharpest corner) brought to the middle of the disc, the largest it is drawn.
// Printed, one JSON object: the card, the fine field's format (R16F, or R8 over a narrow band), the point (page px) and
// device px per texel of the comma's atlas there, the view (the pane's getView()).
//   --shots PREFIX  PREFIX-rest.png: a clip round the point at rest; PREFIX-move.png: the same frame drawn at 3/4 and
//                   stretched, as a moving frame is on this Mac (the M4 draws its moving frames in full).
//   --old 1         drawn as before change 12 by the shader's OLD_FIELD (the distance from the atlas's 8-bit R). The bake's
//                   inside test is the new one either way: for the picture of an older build, run this on that build
//                   with --viewjson (a view saved here by --saveview) and --at (the point printed here).
//   --debug 1       over every pixel of the disc within 3 px of a large comma's edge (the shader's SDF branch), the edge's
//                   error in device px against the outline worked out at the pixel in the shader (DEBUG_ERR), for the old
//                   field as this card filters it and for the fine field: max, rms, the largest error of a pixel's
//                   coverage; and the old field as the card's filter gives it against bilinear filtering done in the
//                   shader from four texels (DEBUG_FIELD), in 8-bit levels.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const root = path.resolve(opt.root || '.'), pageRel = opt.page || 'dist/index.html', sig = opt.sig || 'o*632';
const w = +(opt.w || 1512), h = +(opt.h || 900), dpr = +(opt.dpr || 2), view = opt.view || 'mid';
const [cw, ch] = (opt.clip || '150,110').split(',').map(Number);
const given = opt.viewjson ? JSON.parse(fs.readFileSync(opt.viewjson, 'utf8')) : null;
const B = await openBrowser({ root, where: process.env.WHERE || 'local' });
const out = { sig, size: [w, h, dpr], view, where: B.where };
try {
  const ctx = await B.browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(B.url(pageRel) + '#sym&k=' + encodeURIComponent(sig).replace(/\*/g, '%2A'), { waitUntil: 'load' });
  await page.waitForTimeout(900);
  // the pattern's own program switched in, the pane's hint and button hidden (they fade by the clock)
  await page.evaluate(async () => {
    const g = document.querySelector('canvas.pat-gl'), R = g && g.__pgl;
    for (let i = 0; i < 40 && R && R.info().spec && !R.info().spec.on; i++) await new Promise((f) => setTimeout(f, 100));
    document.querySelectorAll('#pane2 > :not(canvas)').forEach((e) => { e.style.visibility = 'hidden'; });
  });
  const at = await page.evaluate(async ({ view, given }) => {
    const g = document.querySelector('canvas.pat-gl'), R = g.__pgl, pat = window.__surfaces.tabs.sym.pattern;
    const c = g.getContext('webgl2'), e = c.getExtension('WEBGL_debug_renderer_info');
    const card = e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : null;
    if (given) { pat.setView(given); await new Promise((f) => setTimeout(f, 400)); }
    const inf = R.info(true);
    if (!inf.layers) return { card, hooks: false, viewState: pat.getView() };      // an older build: no outline to find the point by
    const app = (G, flip, wv) => { const u = wv[0], v = flip ? -wv[1] : wv[1]; const nr = G[0] * u - G[1] * v + G[2], ni = G[0] * v + G[1] * u + G[3]; const dr = G[2] * u + G[3] * v + G[0], di = G[2] * v - G[3] * u - G[1]; const d2 = dr * dr + di * di; return [(nr * dr + ni * di) / d2, (ni * dr - nr * di) / d2]; };
    const inv = (G, flip) => (flip ? [G[0], G[1], -G[2], G[3]] : [G[0], -G[1], -G[2], -G[3]]);
    const V = inv(inf.uniforms.invV, inf.uniforms.invFlip), vF = inf.uniforms.invFlip;
    let best = null;
    for (const ci of inf.commaInst) {
      const qD = app(inv(ci.M, ci.flip), ci.flip, [0, 0]), ws = app(V, vF, qD), r2 = ws[0] * ws[0] + ws[1] * ws[1];
      if (!best || r2 < best.r2) best = { ci, r2 };
    }
    const L = inf.layers[best.ci.layer], n = L.count, vx = (i) => [L.verts[2 * ((i + n) % n)], L.verts[2 * ((i + n) % n) + 1]];
    let k = -1;
    if (view === 'far') { let m = -1; for (let i = 0; i < n; i++) { const p = vx(i), r = Math.hypot(p[0], p[1]); if (r > m) { m = r; k = i; } } }
    if (view === 'tip') {      // the sharpest corner of the outline
      let m = 2;
      for (let i = 0; i < n; i++) {
        const a = vx(i - 1), b = vx(i), d = vx(i + 1), u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - b[0], d[1] - b[1]];
        const cs = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v));
        if (cs < m) { m = cs; k = i; }
      }
    }
    const local = k >= 0 ? vx(k) : [0, 0];
    if (k >= 0 && !given) {      // bring it to the middle of the view: V' = (the boost taking V.P to the origin) . V
      const qD = app(inv(best.ci.M, best.ci.flip), best.ci.flip, local), r2 = qD[0] * qD[0] + qD[1] * qD[1];
      const P = [2 * qD[0] / (1 - r2), 2 * qD[1] / (1 - r2), (1 + r2) / (1 - r2)];
      const vw = pat.getView(), M = vw.V;
      const q = [M[0] * P[0] + M[1] * P[1] + M[2] * P[2], M[3] * P[0] + M[4] * P[1] + M[5] * P[2], M[6] * P[0] + M[7] * P[1] + M[8] * P[2]];
      const [x, y, z] = q, kk = 1 / (z + 1), Bm = [1 + x * x * kk, x * y * kk, -x, x * y * kk, 1 + y * y * kk, -y, -x, -y, z];
      const Vn = [];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) Vn.push(Bm[3 * i] * M[j] + Bm[3 * i + 1] * M[3 + j] + Bm[3 * i + 2] * M[6 + j]);
      pat.setView({ V: Vn, base: vw.base, turned: vw.turned });
      await new Promise((f) => setTimeout(f, 400));
    }
    const inf2 = R.info(true), [cxL, cyL, Rc, d] = inf2.uniforms.geom, rect = g.getBoundingClientRect();
    const V2 = inv(inf2.uniforms.invV, inf2.uniforms.invFlip);
    const qD2 = app(inv(best.ci.M, best.ci.flip), best.ci.flip, local), ws = app(V2, inf2.uniforms.invFlip, qD2);
    const rw = ws[0] * ws[0] + ws[1] * ws[1], rl = local[0] * local[0] + local[1] * local[1];
    return {
      card, hooks: true, fine: inf2.fine || null, layer: best.ci.layer, vertex: k, local: local.map((x) => +x.toFixed(4)),
      rBox: +L.rBox.toFixed(4), ws: ws.map((x) => +x.toFixed(4)), page: [rect.left + cxL + ws[0] * Rc, rect.top + cyL - ws[1] * Rc].map((x) => +x.toFixed(1)),
      pxPerTexel: +(((2 * L.rBox) / 256) * Rc * d * (1 - rw) / (1 - rl)).toFixed(2), viewState: pat.getView(),
    };
  }, { view, given });
  if (opt.at) at.page = opt.at.split(',').map(Number);
  if (opt.saveview) fs.writeFileSync(opt.saveview, JSON.stringify(at.viewState));
  delete at.viewState;
  Object.assign(out, at);
  if (!at.page) throw new Error('no point: give --at X,Y for a build without the renderer\'s outline hooks');
  const clip = { x: Math.round(at.page[0] - cw / 2), y: Math.round(at.page[1] - ch / 2), width: cw, height: ch };
  out.clip = clip;
  if (opt.shots) {
    const defines = opt.old === '1' ? ['OLD_FIELD'] : [];
    fs.mkdirSync(path.dirname(path.resolve(opt.shots)), { recursive: true });
    const set = (o) => page.evaluate((o) => { const R = document.querySelector('canvas.pat-gl').__pgl; if (o) R.setDebug(o); else R.setDebug(); R.rerender(); }, o);
    if (defines.length) await set({ defines });
    await page.screenshot({ path: opt.shots + '-rest.png', clip });
    await set({ defines, scale: 0.75 });
    await page.screenshot({ path: opt.shots + '-move.png', clip });
    await set(null);
  }
  if (opt.debug === '1' && at.hooks) {
    out.err = await page.evaluate(() => {
      const g = document.querySelector('canvas.pat-gl'), R = g.__pgl, c = g.getContext('webgl2');
      const read = (defines) => {
        R.setDebug({ defines }); R.rerender();
        const W = g.width, H = g.height, buf = new Uint8Array(W * H * 4);
        c.bindFramebuffer(c.FRAMEBUFFER, null);
        c.readPixels(0, 0, W, H, c.RGBA, c.UNSIGNED_BYTE, buf);
        return buf;
      };
      const cov = (s) => { const t = Math.min(1, Math.max(0, (s - 0.65) / -1.3)); return t * t * (3 - 2 * t); };
      const res = {};
      let b = read(['DEBUG_ERR']);
      const acc = { old: { n: 0, max: 0, ss: 0, cov: 0 }, fine: { n: 0, max: 0, ss: 0, cov: 0 } };
      for (let i = 0; i < b.length; i += 4) {
        if (b[i + 3] !== 255) continue;
        const sOld = (b[i] / 255 - 0.5) * 8, sFine = (b[i + 1] / 255 - 0.5) * 8, sEx = (b[i + 2] / 255 - 0.5) * 8;
        if (Math.abs(sEx) > 3) continue;
        for (const [k, s] of [['old', sOld], ['fine', sFine]]) {
          const a = acc[k], e = s - sEx;
          a.n++; a.ss += e * e; a.max = Math.max(a.max, Math.abs(e)); a.cov = Math.max(a.cov, Math.abs(cov(s) - cov(sEx)));
        }
      }
      for (const k of ['old', 'fine']) { const a = acc[k]; res[k] = { pixels: a.n, maxPx: +a.max.toFixed(3), rmsPx: +Math.sqrt(a.ss / Math.max(1, a.n)).toFixed(3), maxCovErr: +a.cov.toFixed(3) }; }
      b = read(['DEBUG_FIELD']);
      let n = 0, onLevel = 0, manOnLevel = 0, dmax = 0, dss = 0;
      for (let i = 0; i < b.length; i += 4) {
        if (b[i + 1] < 77 || b[i + 1] > 178) continue;      // the old field within 0.2 of the edge's 0.5 (+-0.044 rBox)
        const hw = b[i + 1] + (b[i] / 255 - 0.5), man = b[i + 3] + (b[i + 2] / 255 - 0.5);
        n++; const dlt = hw - man; dmax = Math.max(dmax, Math.abs(dlt)); dss += dlt * dlt;
        if (Math.abs(b[i] / 255 - 0.5) < 0.01) onLevel++;
        if (Math.abs(b[i + 2] / 255 - 0.5) < 0.01) manOnLevel++;
      }
      res.oldFilter = { pixels: n, hwMinusBilinearMaxLevels: +dmax.toFixed(3), rmsLevels: +Math.sqrt(dss / Math.max(1, n)).toFixed(3), hwOnALevel: +(onLevel / Math.max(1, n)).toFixed(3), bilinearOnALevel: +(manOnLevel / Math.max(1, n)).toFixed(3) };
      R.setDebug(); R.rerender();
      return res;
    });
  }
  out.errors = errs;
} finally { await B.close(); }
console.log(JSON.stringify(out));
