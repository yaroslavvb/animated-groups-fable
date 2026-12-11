#!/usr/bin/env node
// tc-period.mjs [page file | url] [out dir] [spec.json] — "Time + Color": does the Jets' film come round, and has it
// the generators' symmetry in space and time? Measured in real time, in headless Chrome, on a real GPU (the mini:
// see README, "Time + Color", "Does the film come round?"). By hand; not part of the checks.
//
//   node tools/tc-period.mjs                              the local build (site/index.html), the README's table
//   node tools/tc-period.mjs site/index.html out my.json  other cases
//
// Each item of the spec { name, hash, gen (which generator's symmetry to measure, by its row in the card), warm (s),
// periods, w, h } is opened; the card is opened for a moment to read where the generator carries the piece's own
// point on the screen (a mirror: the line between; a slide: the shift; a turn: its centre, from the order), and
// closed. Then the picture is read back inside the page, twelve times a period (the Jets' own clock says when), for
// `periods` periods, small (160 px across) and blurred, and three numbers are taken for every period:
//   round    how much the picture differs from itself one period earlier
//   mirror   how much the picture, carried by the generator, differs from itself `tau` of a period earlier
//   half     how much the picture differs from itself half a period earlier: the scale of the motion, to compare with
// each the mean absolute difference of the pixels' colours (0..255). The first two small against the third: the
// film is periodic, and has the generator's symmetry in space and time. A mirror that costs nothing reads about 1.2
// on the second ("mirrored at the same moment"): that is the measure's floor.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const here = path.dirname(new URL(import.meta.url).pathname);
const [file = path.join(here, '..', 'site', 'index.html'), outDir = path.join(os.tmpdir(), 'tc-period'), specFile] = process.argv.slice(2);
const it = (name, hash, gen, warm = 14, periods = 2) => ({ name, hash, gen, warm, periods });
// (the README's table)
const TABLE = [
  it('632-a', 'k=*632&print=jets&tc=t2.1.0.1', 0), it('632-a-visc1', 'k=*632&print=jets&visc=1&tc=t2.1.0.1', 0), it('632-a-visc0', 'k=*632&print=jets&visc=0&tc=t2.1.0.1', 0),
  it('442-b', 'k=*442&print=jets&tc=t2.0.1.0', 1), it('442-a', 'k=*442&print=jets&tc=t2.1.0.0', 0), it('442-c', 'k=*442&print=jets&tc=t2.0.0.1', 2),
  it('ss-a', 'k=**&print=jets&tc=t2.1.0.0', 0), it('2222s-a', 'k=*2222&print=jets&tc=t2.1.0.0.0', 0), it('333s-a', 'k=*333&print=jets&tc=t2.1.1.1', 0),
  it('o-a', 'k=o&print=jets&tc=t2.1.0', 0), it('o-a-visc1', 'k=o&print=jets&visc=1&tc=t2.1.0', 0), it('2222-turn', 'k=2222&print=jets&tc=t2.1.0.0', 0), it('333-turn', 'k=333&print=jets&tc=t3.1.2', 0),
];
const spec = specFile ? JSON.parse(fs.readFileSync(specFile, 'utf8')) : TABLE;
fs.mkdirSync(outDir, { recursive: true });
let base = file, server = null;
if (!/^https?:/.test(file)) {
  const html = fs.readFileSync(file);
  server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/${path.basename(file)}`;
}
const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--hide-scrollbars', '--use-angle=metal'] });
for (const s of spec) {
  const ctx = await browser.newContext({ viewport: { width: s.w || 1280, height: s.h || 800 }, deviceScaleFactor: 1, colorScheme: 'dark' });
  // (the picture is read back inside the page: its drawing is kept after each frame for that)
  await ctx.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === 'webgl2' || type === 'webgl') attrs = { ...(attrs || {}), preserveDrawingBuffer: true };
      return orig.call(this, type, attrs);
    };
  });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', (e) => errs.push('PAGE: ' + String(e.message).slice(0, 300)));
  try {
    await page.goto(base + '#' + s.hash, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.fn && window.fn.state, null, { timeout: 30000 });
    await page.waitForTimeout(2500);
    // where the generator carries the piece's own point on the screen
    await page.evaluate(() => window.fn.tcCard('time'));
    await page.waitForTimeout(600);
    await page.hover(`.tc-gen[data-gen="${s.gen || 0}"] .tc-name`);
    await page.waitForTimeout(500);
    const info = await page.evaluate(() => { const t = window.fn.tc(); return { over: t.over, text: t.text, index: t.index, period: t.period, card: t.card.gens, m: t.m, problem: t.info.problem }; });
    await page.evaluate(() => window.fn.tcCard(false));
    await page.mouse.move(5, 5);
    const gen = info.card[s.gen || 0];
    console.log(`${s.name}: ${info.text} index ${info.index}; generator ${gen.name} (${gen.what}) time ${gen.time}/${info.m}, on the screen ${JSON.stringify(info.over.at.map(Math.round))} -> ${JSON.stringify(info.over.to.map(Math.round))} ${info.problem}`);
    if (s.debug) {
      console.log(await page.evaluate(() => JSON.stringify([...document.querySelectorAll('canvas')].map((c) => {
        const t = document.createElement('canvas'); t.width = 32; t.height = 32; const g = t.getContext('2d'); let lit = -1;
        try { g.drawImage(c, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; lit = 0; for (let i = 0; i < d.length; i += 4) lit += d[i] + d[i + 1] + d[i + 2]; } catch (e) { lit = String(e.message).slice(0, 40); }
        return { id: c.id, cls: c.className, w: c.width, h: c.height, cw: c.clientWidth, parent: c.parentElement && c.parentElement.id, hidden: c.hidden, lit };
      }))));
    }
    await page.waitForTimeout(1000 * (s.warm === undefined ? 20 : s.warm));
    const res = await page.evaluate(async ({ at, to, tau, periods, T, kindOf, order }) => {
      const c2 = document.querySelector('#stage2 canvas.fluid-gl'), W = 160, H = Math.round(160 * c2.clientHeight / c2.clientWidth);
      const small = document.createElement('canvas'); small.width = W; small.height = H;
      const g = small.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      // (the picture is first drawn at half its size and then at the small size, so that every pixel of it counts)
      const mid = document.createElement('canvas'); mid.width = 2 * W; mid.height = 2 * Math.round(160 * c2.clientHeight / c2.clientWidth);
      const gm = mid.getContext('2d'); gm.imageSmoothingEnabled = true; gm.imageSmoothingQuality = 'high';
      const sx = W / c2.clientWidth, sy = H / c2.clientHeight;
      const clock = () => window.fn.jets().clock;
      const frames = [], PER = 12, total = periods * PER + PER;
      const t0 = clock();
      await new Promise((done) => {
        const tick = () => {
          const t = clock();
          if (t - t0 >= frames.length * (T / PER)) { gm.drawImage(c2, 0, 0, mid.width, mid.height); g.filter = 'blur(1.6px)'; g.drawImage(mid, 0, 0, W, H); g.filter = 'none'; frames.push({ t, px: g.getImageData(0, 0, W, H).data }); }
          if (frames.length >= total) done(); else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      // the generator's line: the points as far from the piece's own point as from its copy
      const mx = 0.5 * (at[0] + to[0]) * sx, my = 0.5 * (at[1] + to[1]) * sy;
      let nx = (to[0] - at[0]) * sx, ny = (to[1] - at[1]) * sy; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const slide = kindOf === 'slide', turn = kindOf === 'turn', vx = (to[0] - at[0]) * sx, vy = (to[1] - at[1]) * sy;
      // (a turn by 2 pi / order about a centre: the earlier frame is read at the place turned back)
      let rot = null;
      const setTurn = (sense) => {
        const th = sense * 2 * Math.PI / order, half = 0.5 * Math.hypot(vx, vy), h = half / Math.tan(Math.abs(th) / 2);
        const cx = mx + sense * (-vy / (2 * half)) * h, cy = my + sense * (vx / (2 * half)) * h, c = Math.cos(-th), sn = Math.sin(-th);
        rot = { cx, cy, c, sn };
      };
      if (turn) setTurn(1);
      const diff = (A, B, map) => {
        let sum = 0, n = 0;
        for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2) {
          const i = 4 * (y * W + x);
          if (!map) { sum += Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); n += 3; continue; }
          // (the mirrored place falls between pixels: the four round it are weighed)
          // (q(g x, t) = q(x, t - tau T): this frame at g x against the earlier frame at x; so the earlier frame is read at g⁻¹ of this pixel)
          const d = (x + 0.5 - mx) * nx + (y + 0.5 - my) * ny;
          let u = slide ? x - vx : x - 2 * d * nx, v = slide ? y - vy : y - 2 * d * ny;
          if (rot) { const dx = x + 0.5 - rot.cx, dy = y + 0.5 - rot.cy; u = rot.cx + rot.c * dx - rot.sn * dy - 0.5; v = rot.cy + rot.sn * dx + rot.c * dy - 0.5; }
          const u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
          if (u0 < 8 || v0 < 8 || u0 + 1 >= W - 8 || v0 + 1 >= H - 8) continue;
          for (let ch = 0; ch < 3; ch++) {
            const at2 = (X, Y) => B[4 * (Y * W + X) + ch];
            const b = (1 - fu) * (1 - fv) * at2(u0, v0) + fu * (1 - fv) * at2(u0 + 1, v0) + (1 - fu) * fv * at2(u0, v0 + 1) + fu * fv * at2(u0 + 1, v0 + 1);
            sum += Math.abs(A[i + ch] - b); n++;
          }
        }
        return n ? sum / n : 0;
      };
      // (how well the line is known: the least difference over lines a little off it, at the first moment)
      const lineAt = (off, ang) => {
        const c = Math.cos(ang), sn = Math.sin(ang), n2x = c * nx - sn * ny, n2y = sn * nx + c * ny, m2x = mx + off * nx, m2y = my + off * ny;
        let sum = 0, n = 0; const A = frames[0].px;
        for (let y = 8; y < H - 8; y += 2) for (let x = 8; x < W - 8; x += 2) {
          const d = (x + 0.5 - m2x) * n2x + (y + 0.5 - m2y) * n2y, u = x - 2 * d * n2x, v = y - 2 * d * n2y, u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
          if (u0 < 8 || v0 < 8 || u0 + 1 >= W - 8 || v0 + 1 >= H - 8) continue;
          for (let ch = 0; ch < 3; ch++) {
            const at2 = (X, Y) => A[4 * (Y * W + X) + ch];
            sum += Math.abs(A[4 * (y * W + x) + ch] - ((1 - fu) * (1 - fv) * at2(u0, v0) + fu * (1 - fv) * at2(u0 + 1, v0) + (1 - fu) * fv * at2(u0, v0 + 1) + fu * fv * at2(u0 + 1, v0 + 1))); n++;
          }
        }
        return n ? sum / n : 0;
      };
      let bestLine = { v: lineAt(0, 0), off: 0, ang: 0 };
      for (let off = -2; off <= 2.001; off += 0.125) for (let ang = -0.03; ang <= 0.0301; ang += 0.01) { const v = lineAt(off, ang); if (v < bestLine.v) bestLine = { v, off, ang }; }
      const out = [], shift = Math.round(tau * PER);
      let sense = 0;
      if (turn) {
        const i = frames.length - 1, j = i - shift;
        setTurn(1); const d1 = diff(frames[i].px, frames[j].px, true);
        setTurn(-1); const d2 = diff(frames[i].px, frames[j].px, true);
        sense = d1 <= d2 ? 1 : -1; setTurn(sense);
      }
      for (let p = 1; p <= periods; p++) {
        let round = 0, mirror = 0, half = 0, plain = 0, k = 0, now = 0;
        for (let j = 0; j < PER; j++) {
          const i = p * PER + j;
          if (i >= frames.length) break;
          round += diff(frames[i].px, frames[i - PER].px, false);
          half += diff(frames[i].px, frames[i - PER / 2].px, false);
          now += diff(frames[i].px, frames[i].px, true);
          if (shift) { mirror += diff(frames[i].px, frames[i - shift].px, true); plain += diff(frames[i].px, frames[i - shift].px, false); }
          k++;
        }
        out.push({ p, round: round / k, mirror: shift ? mirror / k : null, unmirrored: shift ? plain / k : null, half: half / k, now: now / k });
      }
      let lit = 0; for (let i = 0; i < frames[0].px.length; i += 4) lit += frames[0].px[i] + frames[0].px[i + 1] + frames[0].px[i + 2];
      if (!lit) return { blank: true };
      // a picture of where the mirrored film differs: the latest frame, the frame `tau` earlier mirrored, and their difference
      let shots = null;
      if (shift) {
        const A = frames[frames.length - 1].px, B = frames[frames.length - 1 - shift].px;
        const mk = (fn) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const q = c.getContext('2d'), im = q.createImageData(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = fn(x, y), i = 4 * (y * W + x); im.data[i] = v[0]; im.data[i + 1] = v[1]; im.data[i + 2] = v[2]; im.data[i + 3] = 255; } q.putImageData(im, 0, 0); return c.toDataURL('image/png'); };
        const refl = (x, y) => {
          const d = (x + 0.5 - mx) * nx + (y + 0.5 - my) * ny, u = x - 2 * d * nx, v = y - 2 * d * ny, u0 = Math.floor(u), v0 = Math.floor(v), fu = u - u0, fv = v - v0;
          if (u0 < 0 || v0 < 0 || u0 + 1 >= W || v0 + 1 >= H) return null;
          return [0, 1, 2].map((ch) => { const at2 = (X, Y) => B[4 * (Y * W + X) + ch]; return (1 - fu) * (1 - fv) * at2(u0, v0) + fu * (1 - fv) * at2(u0 + 1, v0) + (1 - fu) * fv * at2(u0, v0 + 1) + fu * fv * at2(u0 + 1, v0 + 1); });
        };
        shots = {
          now: mk((x, y) => [0, 1, 2].map((ch) => A[4 * (y * W + x) + ch])),
          mirrored: mk((x, y) => refl(x, y) || [0, 0, 0]),
          diff: mk((x, y) => { const r = refl(x, y); return r ? [0, 1, 2].map((ch) => Math.min(255, 3 * Math.abs(A[4 * (y * W + x) + ch] - r[ch]))) : [0, 0, 40]; }),
        };
      }
      const jitter = frames.slice(1).map((f, i) => f.t - frames[i].t - T / PER);
      return { out, frames: frames.length, jitter: Math.max(...jitter.map(Math.abs)), span: frames[frames.length - 1].t - frames[0].t, shots, line: { at0: lineAt(0, 0), best: bestLine, size: [W, H], canvas: [c2.width, c2.height, c2.clientWidth, c2.clientHeight], box: (() => { const b = c2.getBoundingClientRect(), sb = document.getElementById('stage2').getBoundingClientRect(); return [b.left - sb.left, b.top - sb.top, b.width, b.height, sb.width, sb.height]; })() } };
    }, { at: info.over.at, to: info.over.to, tau: gen.time / info.m, periods: s.periods || 6, T: info.period || 6, kindOf: info.over.type, order: Number((gen.what.match(/^(\d+)-fold/) || [0, 2])[1]) });
    if (res.blank) { console.log(`${s.name}: the pictures read back blank`); await ctx.close(); continue; }
    console.log(`${s.name}: ${res.frames} pictures over ${res.span.toFixed(1)} s of the Jets' clock (worst timing ${res.jitter.toFixed(3)} s)`);
    if (res.shots) for (const [k, url] of Object.entries(res.shots)) fs.writeFileSync(path.join(outDir, `${s.name}-${k}.png`), Buffer.from(url.split(',')[1], 'base64'));
    for (const r of res.out) console.log(`   period ${r.p}: round ${r.round.toFixed(2)}  mirror ${r.mirror === null ? '-' : r.mirror.toFixed(2)}  (not mirrored ${r.unmirrored === null ? '-' : r.unmirrored.toFixed(2)})  half ${r.half.toFixed(2)}  mirrored at the same moment ${r.now.toFixed(2)}`);
    await (await page.$('#stage2')).screenshot({ path: path.join(outDir, s.name + '.png') });
    console.log(`${s.name}: errors: ${errs.length ? errs.join(' | ') : 'none'}`);
  } catch (e) { console.log(`${s.name}: FAILED ${String(e.message || e).slice(0, 300)}; errors: ${errs.join(' | ')}`); }
  await ctx.close();
}
await browser.close(); if (server) server.close();
