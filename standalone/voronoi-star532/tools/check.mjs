#!/usr/bin/env node
// check.mjs — Headless Chrome verification & visual screenshot capture for standalone/voronoi-star532.
//
// Usage:
//   node tools/check.mjs                     # test local site/index.html
//   node tools/check.mjs --url <live-url>    # test live GitHub Pages or Spacesheep URL
//   node tools/check.mjs --shots <dir>       # save desktop + mobile screenshots for visual inspection

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) {
  if (!args[i].startsWith('--')) continue;
  const k = args[i].slice(2);
  opt[k] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
}

const here = path.dirname(new URL(import.meta.url).pathname);
const siteHtml = path.resolve(here, '..', 'site', 'index.html');

function resolvePlaywrightPath() {
  const candidates = [
    process.env.PLAYWRIGHT_MJS,
    path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'),
    '/Users/solid/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return pathToFileURL(c).href;
  return 'playwright';
}

const { chromium } = await import(resolvePlaywrightPath());
const chromeBin = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

let srv = null;
let baseUrl = opt.url;
if (!baseUrl) {
  const html = fs.readFileSync(siteHtml);
  srv = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${srv.address().port}/`;
}

if (opt.shots) fs.mkdirSync(opt.shots, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  executablePath: fs.existsSync(chromeBin) ? chromeBin : undefined,
  args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
});

let passed = 0, failed = 0;
function ok(cond, name, detail = '') {
  if (cond) passed++; else failed++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ' | ' + detail : ''}`);
}

const waitFrames = (page, n = 3) => page.evaluate((k) => new Promise((r) => {
  const step = () => (--k <= 0 ? r() : requestAnimationFrame(step));
  requestAnimationFrame(step);
}), n);

async function sampleCanvasColors(page) {
  return page.evaluate(() => {
    window.star532.renderNow();
    const c = document.getElementById('gl');
    const gl = c.getContext('webgl2');
    if (!gl) return { ok: false };
    const w = c.width, h = c.height;
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let blue = 0, orange = 0, green = 0, nonZero = 0, sumSat = 0, satN = 0;
    const stride = 6;
    for (let y = 0; y < h; y += stride) {
      for (let x = 0; x < w; x += stride) {
        const o = (y * w + x) * 4;
        const r = px[o], g = px[o + 1], b = px[o + 2], a = px[o + 3];
        if (a < 200) continue;
        nonZero++;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn;
        if (sat > 45) {
          sumSat += sat; satN++;
          if (b > r + 40 && b > g) blue++;
          else if (r > b + 50 && r > g + 20) orange++;
          else if (g > r + 40 && g > b - 20) green++;
        }
      }
    }
    return { ok: true, w, h, nonZero, blue, orange, green, meanSat: satN ? sumSat / satN : 0 };
  });
}

function det3(m) {
  return m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
}

try {
  // ---- Desktop checks (1280x900 @ 2x)
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      const loc = m.location && m.location().url ? m.location().url : '';
      if (!/favicon/i.test(m.text()) && !/favicon/i.test(loc)) errs.push(m.text());
    }
  });

  await page.goto(baseUrl + '#theme=light', { waitUntil: 'load' });
  await page.waitForFunction(() => window.star532 && window.star532.state().frames >= 1);
  await waitFrames(page, 4);

  const st0 = await page.evaluate(() => window.star532.state());
  ok(
    st0.palette === 'bright' && st0.blur === 'tent' && st0.blurMode === 'flow' && st0.rate === 'native' && st0.chart === 'globe' && st0.marks === true,
    'default state',
    JSON.stringify({ pal: st0.palette, blur: st0.blur, bm: st0.blurMode, rate: st0.rate, chart: st0.chart, marks: st0.marks, bakeMs: +st0.sdfBakeMs.toFixed(1) })
  );

  const cBrightLight = await sampleCanvasColors(page);
  ok(cBrightLight.ok && cBrightLight.blue > 50 && cBrightLight.orange > 50 && cBrightLight.green > 50, 'bright light renders all 3 Voronoi tiers', `B=${cBrightLight.blue} O=${cBrightLight.orange} G=${cBrightLight.green} sat=${cBrightLight.meanSat.toFixed(1)}`);
  if (opt.shots) await page.screenshot({ path: path.join(opt.shots, 'desktop-bright-light.png') });

  // Classic palette comparison
  await page.click('[data-pal="classic"]');
  await waitFrames(page, 3);
  const cClassicLight = await sampleCanvasColors(page);
  ok(cBrightLight.meanSat > cClassicLight.meanSat + 15, 'bright palette is more vivid than classic', `bright=${cBrightLight.meanSat.toFixed(1)} classic=${cClassicLight.meanSat.toFixed(1)}`);
  if (opt.shots) await page.screenshot({ path: path.join(opt.shots, 'desktop-classic-light.png') });

  // Bright Dark mode
  await page.click('[data-pal="bright"]');
  await page.click('#theme-btn');
  await waitFrames(page, 3);
  const cBrightDark = await sampleCanvasColors(page);
  ok(cBrightDark.blue > 50 && cBrightDark.orange > 50 && cBrightDark.green > 50 && cBrightDark.meanSat > 155, 'bright dark renders vivid luminous ribbons', `B=${cBrightDark.blue} O=${cBrightDark.orange} G=${cBrightDark.green} sat=${cBrightDark.meanSat.toFixed(1)}`);
  if (opt.shots) await page.screenshot({ path: path.join(opt.shots, 'desktop-bright-dark.png') });

  // Fast wheel scrolling rotates globe cleanly and keeps SO(3) orthonormal
  const viewBefore = (await page.evaluate(() => window.star532.state().view)).slice();
  const box = await page.locator('#gl').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 8; i++) {
    await page.mouse.wheel(320, 90);
    await waitFrames(page, 1);
  }
  await waitFrames(page, 12);
  const stAfterWheel = await page.evaluate(() => window.star532.state());
  const moved = stAfterWheel.view.some((v, i) => Math.abs(v - viewBefore[i]) > 1e-4);
  const d = det3(stAfterWheel.view);
  ok(moved && Math.abs(d - 1) < 1e-6, 'fast wheel scroll rotates globe and keeps SO(3) orthonormal', `det=${d.toFixed(7)} frames=${stAfterWheel.frames}`);

  // Play + Tent Flow (default low-ghosting sinc^2 blur) + 2f Exact blur
  await page.click('#reset-btn');
  await page.click('[data-blur="tent"]');
  await page.click('[data-bmode="flow"]');
  await page.evaluate(() => { window.star532.setSpeed(3.2); window.star532.setPlaying(true); });
  await waitFrames(page, 8);
  const stTent = await page.evaluate(() => ({ st: window.star532.state(), g: window.star532.ghosting() }));
  ok(stTent.st.playing && stTent.st.renderer.blurActive && stTent.st.renderer.blurKind === 'tent' && stTent.st.renderer.blurMode === 'flow' && stTent.st.renderer.passes === 2 && stTent.g.valleyPct === 0, 'Tent Flow sinc^2 blur active during fast Play', JSON.stringify({ r: stTent.st.renderer, g: stTent.g }));
  if (opt.shots) await page.screenshot({ path: path.join(opt.shots, 'desktop-dark-tent-flow.png') });

  await page.click('[data-blur="2f"]');
  await page.click('[data-bmode="exact"]');
  await waitFrames(page, 6);
  const stExact = await page.evaluate(() => window.star532.state());
  ok(stExact.renderer.blurActive && stExact.renderer.blurMode === 'exact' && stExact.renderer.passes === 1, '2f Exact analytic SO(3) blur active during fast Play', JSON.stringify(stExact.renderer));
  if (opt.shots) await page.screenshot({ path: path.join(opt.shots, 'desktop-dark-2f-exact.png') });

  // Pause snaps back sharp
  await page.click('#play-btn');
  await waitFrames(page, 6);
  const stPaused = await page.evaluate(() => window.star532.state());
  ok(!stPaused.playing && !stPaused.renderer.blurActive, 'pause snaps back to sharp frame', JSON.stringify(stPaused.renderer));

  // Stereographic chart
  await page.click('[data-blur="off"]');
  await page.click('#chart-btn');
  await waitFrames(page, 3);
  const stStereo = await page.evaluate(() => window.star532.state());
  const cStereo = await sampleCanvasColors(page);
  ok(stStereo.chart === 'stereo' && cStereo.blue > 40 && cStereo.orange > 40 && cStereo.green > 40, 'Stereographic chart renders all 3 tiers', `B=${cStereo.blue} O=${cStereo.orange} G=${cStereo.green}`);
  if (opt.shots) await page.screenshot({ path: path.join(opt.shots, 'desktop-dark-stereo.png') });

  // Marks toggle
  await page.click('#marks-btn');
  await waitFrames(page, 2);
  const stNoMarks = await page.evaluate(() => window.star532.state());
  await page.click('#marks-btn');
  await waitFrames(page, 2);
  const stWithMarks = await page.evaluate(() => window.star532.state());
  ok(stNoMarks.marks === false && stWithMarks.marks === true, 'Marks button toggles crystallographer marks cleanly');

  // Desktop viewport fit (zero vertical/horizontal overflow)
  const deskFit = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
    sh: document.documentElement.scrollHeight,
    ih: window.innerHeight,
    glRect: document.getElementById('gl').getBoundingClientRect(),
  }));
  ok(deskFit.sw <= deskFit.iw && deskFit.sh <= deskFit.ih + 2 && deskFit.glRect.height >= 600, 'desktop fits cleanly in 100dvh', `${deskFit.sw}x${deskFit.sh} vs ${deskFit.iw}x${deskFit.ih}, gl=${Math.round(deskFit.glRect.width)}x${Math.round(deskFit.glRect.height)}`);
  ok(errs.length === 0, 'zero console/page errors (desktop)', errs.join('; '));
  await ctx.close();

  // ---- Mobile-width visual check (390x844 @ 2x, dark bright)
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const mPage = await mCtx.newPage();
  const mErrs = [];
  mPage.on('pageerror', (e) => mErrs.push(e.message));
  mPage.on('console', (m) => {
    if (m.type() === 'error') {
      const loc = m.location && m.location().url ? m.location().url : '';
      if (!/favicon/i.test(m.text()) && !/favicon/i.test(loc)) mErrs.push(m.text());
    }
  });

  await mPage.goto(baseUrl + '#theme=dark', { waitUntil: 'load' });
  await mPage.waitForFunction(() => window.star532 && window.star532.state().frames >= 1);
  await waitFrames(mPage, 4);

  const mFit = await mPage.evaluate(() => {
    const glR = document.getElementById('gl').getBoundingClientRect();
    const barR = document.getElementById('bar').getBoundingClientRect();
    return {
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
      sh: document.documentElement.scrollHeight,
      ih: window.innerHeight,
      glW: Math.round(glR.width),
      glH: Math.round(glR.height),
      barBottom: Math.round(barR.bottom),
    };
  });
  ok(mFit.sw <= mFit.iw && mFit.barBottom <= mFit.ih + 2 && mFit.glW >= 360 && mFit.glH >= 420, 'mobile 390x844 layout fits cleanly with large canvas', JSON.stringify(mFit));
  const mColors = await sampleCanvasColors(mPage);
  ok(mColors.blue > 30 && mColors.orange > 30 && mColors.green > 30, 'mobile renders all 3 Voronoi tiers', `B=${mColors.blue} O=${mColors.orange} G=${mColors.green}`);
  ok(mErrs.length === 0, 'zero console/page errors (mobile)', mErrs.join('; '));
  if (opt.shots) await mPage.screenshot({ path: path.join(opt.shots, 'mobile-bright-dark.png') });
  await mCtx.close();
} finally {
  await browser.close();
  if (srv) srv.close();
}

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
