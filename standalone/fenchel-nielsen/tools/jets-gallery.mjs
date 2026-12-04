#!/usr/bin/env node
// jets-gallery.mjs — every pre-coded surface in the Jets print, to look at.
//
//   node tools/jets-gallery.mjs <outdir> [--steps 900] [--dark 1] [--site dir] [--w 1280 --h 900] [--only 3333,oo]
//
// Opens each in headless Chrome, lets the jets stream for `steps` steps of the fluid (900: 15 s), and writes
// gallery-NN.png (20 to a sheet) and stats.json; prints a row a surface: its jets, errors, how much of the picture
// is inked. Exits 1 if a page logged an error. A minute and a half for all of them on the mini.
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
const steps = Number(opt.steps || 900), size = 250, cols = 5, per = 20;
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
    const info = await page.evaluate((n) => {
      const st = window.fn.state(), j = window.fn.jets ? window.fn.jets() : null, t = performance.now();
      const ran = j && j.on ? window.fn.jetsStep(n) : 0;
      return { kind: st.kind, print: st.print, fluidActive: st.fluidActive, on: !!(j && j.on), jets: j ? j.jets.map((x) => x.kind + (x.order && x.order !== 'inf' && x.order > 1 ? x.order : '')) : [], inks: j ? j.jets.map((x) => x.ink) : [], ran, ms: Math.round(performance.now() - t) };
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
    if (errs.length) bad++;
    const row = { sig, ...info, cover: Math.round(cover * 1000) / 10, errs };
    stats.push(row); shots.push({ sig, buf });
    console.log(sig.padEnd(9), info.kind, 'jets', String(info.jets.length).padStart(2), 'ran', String(info.ran).padStart(4), String(info.ms).padStart(5) + 'ms', 'ink', (row.cover + '%').padStart(6), errs.length ? 'ERRORS ' + errs.join(' | ') : '', info.jets.join(' '));
    await page.close();
  }
  const sheet = await ctx.newPage();
  for (let k = 0; k * per < shots.length; k++) {
    const part = shots.slice(k * per, (k + 1) * per);
    const htmlS = `<body style="margin:0;background:${opt.dark ? '#111' : '#fff'};font:13px system-ui;color:${opt.dark ? '#ddd' : '#222'}"><div style="display:grid;grid-template-columns:repeat(${cols},${size}px);gap:6px;padding:6px">${part.map((s) => `<div><img src="data:image/png;base64,${s.buf.toString('base64')}" style="width:${size}px;height:${size}px;object-fit:contain;display:block"><div style="text-align:center;padding:2px 0 4px">${s.sig.replace(/</g, '&lt;')}</div></div>`).join('')}</div></body>`;
    await sheet.setViewportSize({ width: cols * (size + 6) + 6, height: Math.ceil(part.length / cols) * (size + 30) + 12 });
    await sheet.setContent(htmlS);
    await sheet.screenshot({ path: path.join(outDir, `gallery-${String(k + 1).padStart(2, '0')}.png`), fullPage: true });
  }
  fs.writeFileSync(path.join(outDir, 'stats.json'), JSON.stringify(stats, null, 1));
  const none = stats.filter((s) => s.kind !== 'B' && !s.jets.length), thin = stats.filter((s) => s.kind !== 'B' && s.cover < 12);
  console.log('surfaces', stats.length, '| with errors', bad, '| geometric without jets', none.map((s) => s.sig).join(' ') || 'none', '| thin (< 12% inked)', thin.map((s) => s.sig + ':' + s.cover).join(' ') || 'none');
} finally { await browser.close(); server.close(); }
process.exit(bad ? 1 : 0);
