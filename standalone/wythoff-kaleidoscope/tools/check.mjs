#!/usr/bin/env node
// check.mjs — Headless Chrome verification for Wythoff Kaleidoscope.
//   node tools/check.mjs               tests local site/index.html
//   node tools/check.mjs --url <url>   tests a live URL
//   node tools/check.mjs --shots <dir> saves verification PNG screenshots

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', 'site');
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];

let server = null;
let base = opt.url;
if (!base) {
  server = http.createServer((req, res) => {
    if (req.url.startsWith('/favicon')) { res.writeHead(204).end(); return; }
    fs.readFile(path.join(root, 'index.html'), (err, buf) => {
      if (err) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/index.html`;
}

const { chromium } = await import(PLAYWRIGHT);
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
});

let failed = 0, passed = 0;
const errors = [];
const ok = (cond, name, extra = '') => {
  if (cond) passed++; else failed++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${extra ? '  ' + extra : ''}`);
};

const sha = (buf) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);

async function shot(page, name) {
  const buf = await page.locator('#gl').screenshot();
  if (opt.shots) {
    fs.mkdirSync(opt.shots, { recursive: true });
    await page.screenshot({ path: path.join(opt.shots, name + '.png') });
  }
  return sha(buf);
}

try {
  const ctx = await browser.newContext({ viewport: { width: 1180, height: 860 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__wythoff && window.__wythoff.state);
  await page.waitForTimeout(250);

  const st0 = await page.evaluate(() => window.__wythoff.state());
  ok(st0.geom === 'S' && st0.info.name === 'Rhombicosidodecahedron', 'default *532 Rhombicosidodecahedron', st0.info.vConfig);

  const hSolid = await shot(page, '01-532-solid');

  // Switch *532 across modes and charts
  await page.evaluate(() => window.__wythoff.setMode('dual'));
  await page.waitForTimeout(80);
  const hSolidDual = await shot(page, '02-532-solid-dual');
  ok(hSolidDual !== hSolid, '3D solid Dual differs from Primal');

  await page.evaluate(() => { window.__wythoff.setMode('both'); window.__wythoff.setPreset('snub'); });
  await page.waitForTimeout(80);
  const hSnubBoth = await shot(page, '03-532-snub-both');
  ok(hSnubBoth !== hSolidDual, '3D solid Snub+Both distinct');

  await page.evaluate(() => { window.__wythoff.setMode('primal'); window.__wythoff.setPreset('M2'); window.__wythoff.setView('sphere'); });
  await page.waitForTimeout(80);
  const hSphere = await shot(page, '04-532-sphere');
  ok(hSphere !== hSolid, 'Sphere view distinct from 3D Solid');

  await page.evaluate(() => window.__wythoff.setView('stereo'));
  await page.waitForTimeout(80);
  const hStereo = await shot(page, '05-532-stereo');
  ok(hStereo !== hSphere, 'Stereographic view distinct from Sphere');

  // Euclidean *442 Cairo pentagonal (Snub + Dual) and *632
  await page.evaluate(() => { window.__wythoff.setSig('*442'); window.__wythoff.setPreset('snub'); window.__wythoff.setMode('dual'); });
  await page.waitForTimeout(80);
  const stCairo = await page.evaluate(() => window.__wythoff.state());
  ok(stCairo.info.name === 'Cairo pentagonal tiling', '*442 Snub+Dual is Cairo pentagonal tiling');
  const hCairo = await shot(page, '06-442-cairo');
  ok(hCairo !== hStereo, 'Cairo pentagonal tiling renders distinctly');

  await page.evaluate(() => { window.__wythoff.setSig('*632'); window.__wythoff.setMode('primal'); window.__wythoff.setPreset('I'); });
  await page.waitForTimeout(80);
  const h632 = await shot(page, '07-632-omnitrunc');
  ok(h632 !== hCairo, '*632 omnitruncated renders distinctly');

  // Hyperbolic *237 across Disc, Klein, UHP, Snub, Dual
  await page.evaluate(() => { window.__wythoff.setSig('*237'); window.__wythoff.setMode('primal'); window.__wythoff.setPreset('M2'); });
  await page.waitForTimeout(80);
  const h237Disc = await shot(page, '08-237-disc');
  ok(h237Disc !== h632, '*237 Poincare Disc renders distinctly');

  await page.evaluate(() => window.__wythoff.setView('klein'));
  await page.waitForTimeout(80);
  const h237Klein = await shot(page, '09-237-klein');
  ok(h237Klein !== h237Disc, '*237 Klein Disc differs from Poincare Disc');

  await page.evaluate(() => window.__wythoff.setView('uhp'));
  await page.waitForTimeout(80);
  const h237Uhp = await shot(page, '10-237-uhp');
  ok(h237Uhp !== h237Klein, '*237 Upper Half-Plane differs from Klein');

  await page.evaluate(() => { window.__wythoff.setView('disc'); window.__wythoff.setPreset('snub'); window.__wythoff.setMode('both'); });
  await page.waitForTimeout(80);
  const h237Snub = await shot(page, '11-237-snub-both');
  ok(h237Snub !== h237Disc, '*237 Snub+Both differs from non-snub');

  // Ideal triangles *23∞ and *∞∞∞
  await page.evaluate(() => { window.__wythoff.setSig('*23i'); window.__wythoff.setMode('primal'); });
  await page.waitForTimeout(80);
  const h23i = await shot(page, '12-23i-disc');
  ok(h23i !== h237Disc, '*23∞ ideal modular triangle renders');

  await page.evaluate(() => { window.__wythoff.setSig('*iii'); window.__wythoff.setPreset('I'); });
  await page.waitForTimeout(80);
  const hiii = await shot(page, '13-iii-disc');
  ok(hiii !== h23i, '*∞∞∞ all-ideal triangle renders');

  // Drag inside Fundamental Triangle pad -> changes weights and canvas
  const padBox = await page.locator('.tri-svg').boundingBox();
  await page.mouse.move(padBox.x + padBox.width * 0.5, padBox.y + padBox.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(padBox.x + padBox.width * 0.62, padBox.y + padBox.height * 0.40, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const stAfterDrag = await page.evaluate(() => window.__wythoff.state());
  ok(Math.abs(stAfterDrag.w[0] - 1 / 3) > 0.01, 'Triangle pad drag updates generator weights', stAfterDrag.w.map((x) => x.toFixed(3)).join(','));
  ok(page.url().includes('#k='), 'URL hash tracks live state', page.url().split('#')[1] || '');

  // Mobile layout check (390x844) + dark theme
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { window.__wythoff.setSig('*532'); window.__wythoff.setDark(true); });
  await page.waitForTimeout(150);
  const mobileMetrics = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    stageRect: document.getElementById('stage').getBoundingClientRect(),
  }));
  ok(mobileMetrics.scrollW <= mobileMetrics.clientW + 1, 'Mobile 390px has no horizontal overflow', `${mobileMetrics.scrollW} <= ${mobileMetrics.clientW}`);
  ok(mobileMetrics.stageRect.width > 300 && mobileMetrics.stageRect.height > 250, 'Mobile stage well-sized', `${Math.round(mobileMetrics.stageRect.width)}x${Math.round(mobileMetrics.stageRect.height)}`);
  await shot(page, '14-mobile-dark');

  ok(errors.length === 0, 'Zero console/page errors', errors.join(' | '));
  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await browser.close();
  if (server) server.close();
}
