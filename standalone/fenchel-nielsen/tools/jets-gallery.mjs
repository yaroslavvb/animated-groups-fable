#!/usr/bin/env node
// jets-gallery.mjs — every pre-coded surface in the Jets print, to look at.
//
//   node tools/jets-gallery.mjs <outdir> [--steps 900] [--dark 1] [--bare 1] [--site dir] [--w 1280 --h 900] [--only 3333,oo]
//
// Opens each in headless Chrome, lets the jets stream for `steps` steps of the fluid (900: 15 s), and writes
// gallery-NN.png (20 to a sheet) and stats.json; prints a row a surface: its jets and wells, errors, how much of the
// picture is inked, and how much of it is still bare ground (counted on the fluid alone, the page's marks and keys
// hidden): `bare` the share of the picture where the ground shows, `dim` where the ink is under about a half, `hole`
// the radius of the largest disc of bare ground, in radii of the picture. Exits 1 if a page logged an error, or,
// with --bare <percent>, if a surface is left with more bare ground than that.
//
// The check of "no black space" (his ask of Fri 4 Dec 2026) is a minute of fluid on every surface:
//   node tools/jets-gallery.mjs <outdir> --steps 3600 --dark 1 --bare 1
// Four minutes for all of them on the mini at 15 s, twenty at a minute.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { precoded } from './jets-list.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const args = process.argv.slice(2), opt = {};
if (!args[0] || args[0].startsWith('--')) { console.log('usage: node tools/jets-gallery.mjs <outdir> [--steps 900] [--dark 1] [--site dir] [--only 3333,oo]'); process.exit(2); }
const outDir = path.resolve(args[0]);
for (let i = 1; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
fs.mkdirSync(outDir, { recursive: true });
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(opt.site || path.join(here, '..', 'site'));
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// (in --only a comma parts the surfaces, so a signature's own comma is written ; there: 2;3;13)
const list = opt.only ? opt.only.split(',').map((s) => s.replace(/;/g, ',')) : precoded();
const steps = Number(opt.steps || 900), size = 250, cols = 5, per = 20, bareMax = opt.bare === undefined ? null : Number(opt.bare), dark = !!opt.dark;
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/favicon')) { res.writeHead(204).end(); return; }
  const f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  fs.readFile(f, (err, buf) => { if (err) { res.writeHead(404).end(); return; } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(buf); });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-gpu', '--hide-scrollbars'] });
const stats = [], shots = [];
let bad = 0;
try {
  const ctx = await browser.newContext({ viewport: { width: Number(opt.w || 1280), height: Number(opt.h || 900) }, deviceScaleFactor: 1, colorScheme: opt.dark ? 'dark' : 'light' });
  const probe = await ctx.newPage();
  await probe.setContent('<canvas id="k"></canvas>');
  for (const sig of list) {
    const page = await ctx.newPage(), errs = [];
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
    await page.goto(`http://127.0.0.1:${server.address().port}/index.html#k=${encodeURIComponent(sig)}&print=jets`, { waitUntil: 'load' });
    await page.waitForTimeout(350);
    await page.addStyleTag({ content: 'html.only-fluid #stage2 > :not(.fluid-gl) { visibility: hidden !important }' });
    const info = await page.evaluate(async (n) => {
      const st = window.fn.state(), j = window.fn.jets ? window.fn.jets() : null, t = performance.now();
      // (in runs of 300 steps, a breath between them: a minute of fluid in one call holds the page too long)
      let ran = 0;
      while (j && j.on && ran < n) { const k = window.fn.jetsStep(Math.min(300, n - ran)); if (!k) break; ran += k; await new Promise((r) => setTimeout(r, 0)); }
      return { kind: st.kind, chart: st.chart, wells: j && j.wells ? j.wells.length : 0, print: st.print, fluidActive: st.fluidActive, on: !!(j && j.on), jets: j ? j.jets.map((x) => x.kind + (x.order && x.order !== 'inf' && x.order > 1 ? x.order : '')) : [], inks: j ? j.jets.map((x) => x.ink) : [], ran, ms: Math.round(performance.now() - t) };
    }, steps);
    await page.waitForTimeout(300);
    const buf = await page.locator('#stage2').screenshot();
    // how much of the stage carries ink: pixels that are clearly coloured (not the ground, not the grey of the page's own marks)
    const cover = await probe.evaluate(async (b64) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.getElementById('k'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let ink = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]); n++; if (mx - mn > 28) ink++; }
      return ink / n;
    }, buf.toString('base64'));
    // how much of it is bare ground: the fluid alone, inside the picture (a disc; a half-plane above its edge; the
    // rows of a flat picture that the fluid is drawn in, which for a frieze is a band)
    await page.evaluate(() => document.documentElement.classList.add('only-fluid'));
    await page.waitForTimeout(60);
    const bufBare = await page.locator('#stage2').screenshot();
    await page.evaluate(() => document.documentElement.classList.remove('only-fluid'));
    const ground = info.kind === 'B' || !info.on ? { bare: 0, dim: 0, hole: 0 } : await probe.evaluate(async ({ b64, kind, chart, dark }) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const cv = document.getElementById('k'); cv.width = img.width; cv.height = img.height;
      const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height).data, w = cv.width, h = cv.height;
      const cx = w / 2, cy = h / 2, R = (0.94 * Math.min(w, h)) / 2, y0 = h - Math.max(10, Math.min(14, Math.round(h * 0.03)));
      const lit = (y) => { let n = 0, k = 0; for (let x = 2; x < w - 2; x += 2) { const i = 4 * (y * w + x); k++; if (dark ? Math.max(d[i], d[i + 1], d[i + 2]) > 40 : Math.min(d[i], d[i + 1], d[i + 2]) < 225) n++; } return n > 0.5 * k; };
      let top = 0, bot = h - 1;
      if (kind === 'E') { while (top < h - 1 && !lit(top)) top++; while (bot > top && !lit(bot)) bot--; if (top > 4) top += 4; if (bot < h - 5) bot -= 4; }
      const inMask = (x, y) => (kind === 'E' ? y >= top && y <= bot : chart === 'uhp' && kind === 'H' ? y < y0 - 2 : (x - cx) * (x - cx) + (y - cy) * (y - cy) < (R - 2) * (R - 2));
      const q = 3, gw = Math.floor(w / q), gh = Math.floor(h / q), bare = new Uint8Array(gw * gh);
      let n = 0, nb = 0, nd = 0;
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        const x = gx * q + 1, y = gy * q + 1;
        if (!inMask(x, y)) continue;
        const i = 4 * (y * w + x), mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
        n++;
        if (dark ? mx < 60 : mn > 205) { bare[gy * gw + gx] = 1; nb++; }
        if (dark ? mx < 125 : mn > 150) nd++;
      }
      // the largest disc of bare ground: a chamfer distance to the nearest cell that is inked or outside the picture
      const INF = 1e9, dist = new Float32Array(gw * gh), a = 1, b = Math.SQRT2;
      for (let i = 0; i < gw * gh; i++) dist[i] = bare[i] ? INF : 0;
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const i = y * gw + x; if (!dist[i]) continue; let v = dist[i]; if (x > 0) v = Math.min(v, dist[i - 1] + a); if (y > 0) { v = Math.min(v, dist[i - gw] + a); if (x > 0) v = Math.min(v, dist[i - gw - 1] + b); if (x < gw - 1) v = Math.min(v, dist[i - gw + 1] + b); } dist[i] = v; }
      let hole = 0;
      for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) { const i = y * gw + x; if (!dist[i]) continue; let v = dist[i]; if (x < gw - 1) v = Math.min(v, dist[i + 1] + a); if (y < gh - 1) { v = Math.min(v, dist[i + gw] + a); if (x < gw - 1) v = Math.min(v, dist[i + gw + 1] + b); if (x > 0) v = Math.min(v, dist[i + gw - 1] + b); } dist[i] = v; if (v < INF && v > hole) hole = v; }
      return { bare: n ? nb / n : 0, dim: n ? nd / n : 0, hole: (hole * q) / R };
    }, { b64: bufBare.toString('base64'), kind: info.kind, chart: info.chart, dark });
    if (errs.length) bad++;
    const row = { sig, ...info, cover: Math.round(cover * 1000) / 10, bare: Math.round(ground.bare * 1000) / 10, dim: Math.round(ground.dim * 1000) / 10, hole: Math.round(ground.hole * 1000) / 1000, errs };
    stats.push(row); shots.push({ sig, buf, bare: row.bare });
    console.log(sig.padEnd(9), info.kind, 'jets', String(info.jets.length).padStart(2), 'wells', String(info.wells).padStart(2), 'ran', String(info.ran).padStart(4), String(info.ms).padStart(5) + 'ms', 'ink', (row.cover + '%').padStart(6), 'bare', (row.bare + '%').padStart(6), 'dim', (row.dim + '%').padStart(6), 'hole', String(row.hole).padStart(6), errs.length ? 'ERRORS ' + errs.join(' | ') : '', info.jets.join(' '));
    await page.close();
  }
  const sheet = await ctx.newPage();
  for (let k = 0; k * per < shots.length; k++) {
    const part = shots.slice(k * per, (k + 1) * per);
    const htmlS = `<body style="margin:0;background:${opt.dark ? '#111' : '#fff'};font:13px system-ui;color:${opt.dark ? '#ddd' : '#222'}"><div style="display:grid;grid-template-columns:repeat(${cols},${size}px);gap:6px;padding:6px">${part.map((s) => `<div><img src="data:image/png;base64,${s.buf.toString('base64')}" style="width:${size}px;height:${size}px;object-fit:contain;display:block"><div style="text-align:center;padding:2px 0 4px">${s.sig.replace(/</g, '&lt;')}${s.bare > 0 ? ' · bare ' + s.bare + ' %' : ''}</div></div>`).join('')}</div></body>`;
    await sheet.setViewportSize({ width: cols * (size + 6) + 6, height: Math.ceil(part.length / cols) * (size + 30) + 12 });
    await sheet.setContent(htmlS);
    await sheet.screenshot({ path: path.join(outDir, `gallery-${String(k + 1).padStart(2, '0')}.png`), fullPage: true });
  }
  fs.writeFileSync(path.join(outDir, 'stats.json'), JSON.stringify(stats, null, 1));
  const none = stats.filter((s) => s.kind !== 'B' && !s.jets.length), thin = stats.filter((s) => s.kind !== 'B' && s.cover < 12);
  const left = stats.filter((s) => s.kind !== 'B' && s.bare > (bareMax === null ? 1 : bareMax)).sort((a, b) => b.bare - a.bare);
  if (bareMax !== null && left.length) bad += left.length;
  const worst = [...stats].sort((a, b) => b.dim - a.dim)[0];
  console.log('surfaces', stats.length, '| with errors', stats.filter((s) => s.errs.length).length, '| geometric without jets', none.map((s) => s.sig).join(' ') || 'none', '| thin (< 12% inked)', thin.map((s) => s.sig + ':' + s.cover).join(' ') || 'none', `| bare ground over ${bareMax === null ? 1 : bareMax} % after ${steps} steps`, left.map((s) => s.sig + ':' + s.bare).join(' ') || 'none', '| dimmest', worst ? worst.sig + ':' + worst.dim : '-');
} finally { await browser.close(); server.close(); }
process.exit(bad ? 1 : 0);
