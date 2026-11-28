// gl-foldstats.mjs — how many steps the disc renderer's fold walk takes, pixel by pixel (the shader's walk, replayed in
// JavaScript on the renderer's own tables and the last frame's view), and how many it would take from a nearby start:
// the fold of the middle of a block of cell x cell pixels, carried over to each pixel of the block.
//   WHERE=mini node tools/gl-foldstats.mjs --root . --page dist/index.html [--sigs '*2334,*237'] [--cell 16]
import path from 'node:path';
import os from 'node:os';
const { openBrowser } = await import(path.join(os.homedir(), 'git/animated-groups-fable/standalone/the-folding/tools/browser.mjs'));
const args = process.argv.slice(2), opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
const sigs = (opt.sigs || '*2334,*237,3333,o2,***,oo').split(',');
const cell = Number(opt.cell || 16);
const B = await openBrowser({ root: path.resolve(opt.root), where: process.env.WHERE || 'local' });
try {
  const ctx = await B.browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  for (const sig of sigs) {
    await page.goto(B.url(opt.page) + '#sym&k=' + encodeURIComponent(sig).replace(/\*/g, '%2A'), { waitUntil: 'load' });
    await page.waitForTimeout(900);
    const r = await page.evaluate((cell) => {
      const R0 = document.querySelector('canvas.pat-gl').__pgl, I = R0.info(true), U = I.uniforms, F = I.fold, n = I.counts[0];
      const E = (blk, i) => [F[(blk * 32 + i) * 4], F[(blk * 32 + i) * 4 + 1], F[(blk * 32 + i) * 4 + 2], F[(blk * 32 + i) * 4 + 3]];
      const eNorm = [], eInvM = [], eMeta = [];
      for (let i = 0; i < n; i++) { eNorm.push(E(0, i)); eInvM.push(E(1, i)); eMeta.push(E(2, i)); }
      const clampDisc = (w) => { const r2 = w[0] * w[0] + w[1] * w[1]; return r2 >= 0.999999 ? [w[0] * 0.999999 / Math.sqrt(r2), w[1] * 0.999999 / Math.sqrt(r2)] : w; };
      const d2k = (w) => { const s = 2 / (1 + w[0] * w[0] + w[1] * w[1]); return [w[0] * s, w[1] * s]; };
      const k2d = (k) => { const s = 1 / (1 + Math.sqrt(Math.max(1e-12, 1 - k[0] * k[0] - k[1] * k[1]))); return [k[0] * s, k[1] * s]; };
      const ap = (g, flip, w) => {
        const u = w[0], v = flip > 0.5 ? -w[1] : w[1];
        const nr = g[0] * u - g[1] * v + g[2], ni = g[0] * v + g[1] * u + g[3], dr = g[2] * u + g[3] * v + g[0], di = g[2] * v - g[3] * u - g[1];
        const d2 = Math.max(1e-20, dr * dr + di * di);
        return [(nr * dr + ni * di) / d2, (ni * dr - nr * di) / d2];
      };
      const mul = (g1, f1, g2, f2) => {
        const s = f1 > 0.5 ? -1 : 1, ar2 = g2[0], ai2 = s * g2[1], br2 = g2[2], bi2 = s * g2[3];
        const r = [(g1[0] * ar2 - g1[1] * ai2) + (g1[2] * br2 + g1[3] * bi2), (g1[0] * ai2 + g1[1] * ar2) + (g1[3] * br2 - g1[2] * bi2),
          (g1[0] * br2 - g1[1] * bi2) + (g1[2] * ar2 + g1[3] * ai2), (g1[0] * bi2 + g1[1] * br2) + (g1[3] * ar2 - g1[2] * ai2)];
        const k = 1 / Math.sqrt(Math.max(1e-12, r[0] * r[0] + r[1] * r[1] - r[2] * r[2] - r[3] * r[3]));
        return [[r[0] * k, r[1] * k, r[2] * k, r[3] * k], Math.abs(f1 - f2)];
      };
      const walk = (qD, T, Tf) => {
        let pD = I.atD, lastEdge = -1, zeroRun = 0, steps = 0;
        for (let step = 0; step < 56; step++) {
          const qK = d2k(qD), pK = d2k(pD);
          let minSq = 1e9, best = -1, bestT = 1e9, fb = -1, fbT = 1e9;
          for (let i = 0; i < n; i++) {
            const N = eNorm[i], sq = N[0] * qK[0] + N[1] * qK[1] + N[2];
            minSq = Math.min(minSq, sq);
            if (sq < -1e-7) {
              const sp = Math.max(0, N[0] * pK[0] + N[1] * pK[1] + N[2]), t = sp / (sp - sq);
              if (i === lastEdge) { if (t < fbT) { fbT = t; fb = i; } } else if (t < bestT) { bestT = t; best = i; }
            }
          }
          if (minSq >= -1e-6) return { steps, ok: true, qD, T, Tf };
          if (best < 0) { if (fb < 0) break; best = fb; bestT = fbT; }
          if (bestT < 1e-6) { zeroRun++; if (zeroRun > 10) { pD = [pD[0] + (I.atD[0] - pD[0]) * 1e-4, pD[1] + (I.atD[1] - pD[1]) * 1e-4]; zeroRun = 0; lastEdge = -1; steps++; continue; } } else zeroRun = 0;
          const M = eInvM[best], fl = eMeta[best][0];
          qD = clampDisc(ap(M, fl, qD));
          [T, Tf] = mul(M, fl, T, Tf);
          pD = clampDisc(ap(M, fl, k2d([pK[0] + (qK[0] - pK[0]) * bestT, pK[1] + (qK[1] - pK[1]) * bestT])));
          lastEdge = Math.round(eMeta[best][1]);
          steps++;
        }
        return { steps, ok: false, qD, T, Tf };
      };
      const [cx, cy, R] = U.geom, [sx, sy] = U.invPxScale, [tw, th] = U.target;
      const wsOf = (fx, fy) => { const x = fx * sx, y = U.viewportH - fy * sy; return [(x - cx) / R, -(y - cy) / R]; };
      const qOf = (ws) => { const r2 = ws[0] * ws[0] + ws[1] * ws[1], rs = Math.sqrt(r2); return [r2 >= 0.999 ? [ws[0] * 0.999499 / rs, ws[1] * 0.999499 / rs] : ws, rs]; };
      const hist = new Array(57).fill(0), hist2 = new Array(57).fill(0);
      let px = 0, fails = 0, failsInner = 0, sum = 0, sum2 = 0, differ = 0, fails2 = 0;
      for (let by = 0; by < th; by += cell) for (let bx = 0; bx < tw; bx += cell) {
        const c = qOf(wsOf(bx + cell / 2, by + cell / 2));
        const start = c[1] < 0.996 ? walk(clampDisc(ap(U.invV, U.invFlip, c[0])), U.invV, U.invFlip) : null;
        for (let y = by; y < Math.min(th, by + cell); y++) for (let x = bx; x < Math.min(tw, bx + cell); x++) {
          const [w, rs] = qOf(wsOf(x + 0.5, y + 0.5));
          if (rs >= 0.996) continue;
          px++;
          const a = walk(clampDisc(ap(U.invV, U.invFlip, w)), U.invV, U.invFlip);
          hist[a.steps]++; sum += a.steps;
          if (!a.ok) { fails++; if (rs < 0.992) failsInner++; }
          if (start && start.ok) {
            const b = walk(clampDisc(ap(start.T, start.Tf, w)), start.T, start.Tf);
            hist2[b.steps]++; sum2 += b.steps;
            if (!b.ok) fails2++;
            if (a.ok && b.ok && Math.hypot(a.qD[0] - b.qD[0], a.qD[1] - b.qD[1]) > 1e-4) differ++;
          }
        }
      }
      const pct = (h, p) => { let acc = 0; const tot = h.reduce((s, x) => s + x, 0); for (let i = 0; i < h.length; i++) { acc += h[i]; if (acc >= p * tot) return i; } return h.length - 1; };
      return { n, px, mean: +(sum / px).toFixed(2), p50: pct(hist, 0.5), p90: pct(hist, 0.9), p99: pct(hist, 0.99), max: hist.reduce((m, x, i) => (x ? i : m), 0), fails, failsInner,
        fromCell: { mean: +(sum2 / px).toFixed(2), p90: pct(hist2, 0.9), p99: pct(hist2, 0.99), max: hist2.reduce((m, x, i) => (x ? i : m), 0), fails: fails2, differ } };
    }, cell);
    console.log(sig.padEnd(7), JSON.stringify(r));
  }
} finally { await B.close(); }
