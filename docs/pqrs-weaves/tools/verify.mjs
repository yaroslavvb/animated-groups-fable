#!/usr/bin/env node
// verify.mjs — Automated Playwright + headless Chrome verification for PQRS Weaves.
// Serves docs/ over an in-process HTTP server and verifies desktop (1280x900) and
// mobile (390x844), all 5 solutions + baseline, presets, 3D Relief, and Twist continuity across tw=0.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const DOCS_DIR = path.resolve(REPO_ROOT, 'docs');
const DEFAULT_SHOTS_DIR = '/Users/solid/.gemini/antigravity/brain/db057234-051c-4433-b2c8-a26fc218e6c8';

const PW_PATH = process.env.PLAYWRIGHT_MJS
  || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME_PATH = process.env.CHROME
  || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const argv = process.argv.slice(2);
const getFlag = (name, dflt) => {
  const idx = argv.indexOf(name);
  return idx >= 0 && argv[idx + 1] ? argv[idx + 1] : dflt;
};
const SHOTS_DIR = path.resolve(getFlag('--shots', process.env.VERIFY_SHOTS_DIR || DEFAULT_SHOTS_DIR));
const ONLY_VP = getFlag('--only', null);
const BUNDLE_PATH = getFlag('--bundle', null);
const BUDGET_MS = 1000 * Number(getFlag('--budget', '300'));

const SOLUTIONS = [
  { id: 'stratified', label: /Stratified/i, shot: 'weave-sol1-stratified.png' },
  { id: 'plain-cloth', label: /Plain Cloth/i, shot: 'weave-sol2-plain-cloth.png' },
  { id: 'kagome-offset', label: /Kagome/i, shot: 'weave-sol3-kagome.png' },
  { id: 'modular-fan', label: /Modular Fan/i, shot: 'weave-sol4-modular-fan.png' },
  { id: 'voronoi-chainmail', label: /Voronoi/i, shot: 'weave-sol5-voronoi.png' },
  { id: 'baseline', label: /Original/i, shot: 'weave-baseline.png' },
];

const PRESETS = ['2222', '3333', '2223', '2233', '2345', '4444'];

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 900, mobile: false },
  { name: 'mobile', width: 390, height: 844, mobile: true },
].filter((v) => !ONLY_VP || v.name === ONLY_VP);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const tally = { ok: 0, FAIL: 0 };
const failures = [];

function record(verdict, where, name, detail = '') {
  tally[verdict]++;
  const msg = `${verdict} [${where}] ${name}${detail ? ': ' + detail : ''}`;
  console.log(msg);
  if (verdict === 'FAIL') failures.push(msg);
}

// ---- PNG Decoding & Pixel Metrics ----
function decodePng(buf) {
  let p = 8, width = 0, height = 0, depth = 0, type = 0, interlace = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const name = buf.toString('latin1', p + 4, p + 8);
    const body = buf.subarray(p + 8, p + 8 + len);
    if (name === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      depth = body[8];
      type = body[9];
      interlace = body[12];
    } else if (name === 'IDAT') {
      idat.push(body);
    } else if (name === 'IEND') {
      break;
    }
    p += 12 + len;
  }
  if (depth !== 8 || (type !== 2 && type !== 6) || interlace) {
    throw new Error(`Unsupported PNG format: depth=${depth}, type=${type}, interlace=${interlace}`);
  }
  const bpp = type === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const data = new Uint8Array(width * height * 3);
  let prev = new Uint8Array(stride);
  let cur = new Uint8Array(stride);
  let q = 0;
  for (let y = 0; y < height; y++) {
    const f = raw[q++];
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let v = raw[q++];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 255;
    }
    for (let x = 0, o = 3 * y * width; x < width; x++) {
      data[o++] = cur[x * bpp];
      data[o++] = cur[x * bpp + 1];
      data[o++] = cur[x * bpp + 2];
    }
    const tmp = prev;
    prev = cur;
    cur = tmp;
  }
  return { width, height, data };
}

function drawnMetrics(img) {
  const bins = new Map();
  const d = img.data;
  const n = img.width * img.height;
  for (let i = 0; i < n; i++) {
    const r = d[3 * i], g = d[3 * i + 1], b = d[3 * i + 2];
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    let e = bins.get(k);
    if (!e) { e = [0, 0, 0, 0]; bins.set(k, e); }
    e[0]++; e[1] += r; e[2] += g; e[3] += b;
  }
  const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0];
  const bg = [top[1] / top[0], top[2] / top[0], top[3] / top[0]];
  let off = 0;
  for (let i = 0; i < n; i++) {
    if (
      Math.abs(d[3 * i] - bg[0]) > 12 ||
      Math.abs(d[3 * i + 1] - bg[1]) > 12 ||
      Math.abs(d[3 * i + 2] - bg[2]) > 12
    ) {
      off++;
    }
  }
  return { share: off / Math.max(1, n), colours: bins.size };
}

function changedFraction(a, b, tol = 16) {
  if (a.width !== b.width || a.height !== b.height) return 1;
  const n = a.width * a.height;
  const A = a.data, B = b.data;
  let c = 0;
  for (let i = 0; i < 3 * n; i += 3) {
    if (Math.abs(A[i] - B[i]) > tol || Math.abs(A[i + 1] - B[i + 1]) > tol || Math.abs(A[i + 2] - B[i + 2]) > tol) {
      c++;
    }
  }
  return c / Math.max(1, n);
}

const pct = (x) => `${(100 * x).toFixed(2)}%`;

// ---- Static HTTP Server for docs/ ----
function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
        let filePath = path.resolve(rootDir, '.' + (reqPath.startsWith('/') ? reqPath : '/' + reqPath));
        if (!filePath.startsWith(rootDir)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
          filePath = path.join(filePath, 'index.html');
        }
        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
          if (reqPath === '/favicon.ico') {
            res.writeHead(204);
            res.end();
            return;
          }
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
        if (req.method === 'HEAD') {
          res.end();
        } else {
          fs.createReadStream(filePath).pipe(res);
        }
      } catch (err) {
        res.writeHead(500);
        res.end(String(err));
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function attachErrorListeners(page, bucket) {
  page.on('pageerror', (err) => {
    bucket.push(`pageerror: ${err?.message || String(err)}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!/favicon/i.test(txt)) bucket.push(`console.error: ${txt}`);
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !/favicon\.ico$/i.test(res.url())) {
      bucket.push(`HTTP ${res.status()}: ${res.url()}`);
    }
  });
}

async function saveWindowShot(page, filename) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const fullPath = path.join(SHOTS_DIR, filename);
  await page.screenshot({ path: fullPath, fullPage: false, timeout: 15000 });
  return fullPath;
}

async function stageLocator(page) {
  const candidates = ['.pqv-stage', '.pqw-stage', '.weave-stage', 'main .stage'];
  for (const sel of candidates) {
    const loc = page.locator(sel).first();
    if (await loc.count()) return loc;
  }
  return page.locator('canvas').first();
}

async function stagePng(page) {
  const loc = await stageLocator(page);
  const buf = await loc.screenshot({ timeout: 15000 });
  return decodePng(buf);
}

async function clickSolution(page, sol) {
  const byData = page.locator(`[data-solution="${sol.id}"], [data-sol="${sol.id}"]`).first();
  if (await byData.count()) {
    await byData.scrollIntoViewIfNeeded();
    await byData.click();
    return true;
  }
  const byBtn = page.locator('button', { hasText: sol.label }).first();
  if (await byBtn.count()) {
    await byBtn.scrollIntoViewIfNeeded();
    await byBtn.click();
    return true;
  }
  return false;
}

async function clickPreset(page, sig) {
  const byData = page.locator(`[data-sig="${sig}"], [data-preset="${sig}"]`).first();
  if (await byData.count()) {
    await byData.scrollIntoViewIfNeeded();
    await byData.click();
    return true;
  }
  const byBtn = page.locator('button', { hasText: new RegExp(`^\\s*${sig}\\s*$`) }).first();
  if (await byBtn.count()) {
    await byBtn.scrollIntoViewIfNeeded();
    await byBtn.click();
    return true;
  }
  return false;
}

async function getTwistSlider(page, cardIdx = 0) {
  const card = page.locator('.pqv-card, .pqw-card, [data-card]').nth(cardIdx);
  if (await card.count()) {
    const sliders = card.locator('input[type="range"]');
    if ((await sliders.count()) >= 2) return sliders.nth(1);
  }
  return page.locator('input[type="range"][data-param="tw"], input[type="range"][aria-label*="Twist" i]').first();
}

async function setRangeValue(locator, valueStr) {
  await locator.scrollIntoViewIfNeeded();
  await locator.evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, valueStr);
}

async function checkLayout(page, where, isMobile) {
  const overflow = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  if (overflow.scrollW <= overflow.innerW + 1) {
    record('ok', where, 'overflow', `scrollWidth=${overflow.scrollW} <= innerWidth=${overflow.innerW}`);
  } else {
    record('FAIL', where, 'overflow', `horizontal overflow: scrollWidth=${overflow.scrollW} > innerWidth=${overflow.innerW}`);
  }

  if (isMobile) {
    const smallTargets = await page.evaluate(() => {
      const sels = [
        '.pqv-back', '.pqv-navlink', '.pqv-btn', '.pqv-chip',
        '.pqv-step-btn', '.pqv-art-select', '.pqv-art-toggle',
        '.pqw-back', '.pqw-btn', '.pqw-chip', '.pqw-tab', '.pqw-step-btn',
        'button', 'nav a',
      ];
      const seen = new Set();
      const bad = [];
      for (const s of sels) {
        for (const el of document.querySelectorAll(s)) {
          if (seen.has(el)) continue;
          seen.add(el);
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          if (r.height < 43.5) {
            bad.push({
              tag: el.tagName.toLowerCase(),
              cls: String(el.className || ''),
              text: (el.textContent || '').trim().slice(0, 24),
              w: Math.round(r.width * 10) / 10,
              h: Math.round(r.height * 10) / 10,
            });
          }
        }
      }
      return bad;
    });
    if (smallTargets.length === 0) {
      record('ok', where, 'tap-targets', 'all interactive buttons/links >= 44px height');
    } else {
      record('FAIL', where, 'tap-targets', `targets < 44px: ${JSON.stringify(smallTargets.slice(0, 8))}`);
    }
  }
}

async function verifyViewport(context, baseUrl, vp) {
  const where = `weaves-${vp.name}`;
  const page = await context.newPage();
  const errors = [];
  attachErrorListeners(page, errors);

  await page.goto(`${baseUrl}/pqrs-weaves/`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('canvas', { timeout: 15000 });
  await page.waitForTimeout(500);

  // 1. Initial render & layout check
  const initMetrics = drawnMetrics(await stagePng(page));
  if (initMetrics.share >= 0.015 && initMetrics.colours >= 5) {
    record('ok', where, 'boot-render', `drawn=${pct(initMetrics.share)} in ${initMetrics.colours} bins`);
  } else {
    record('FAIL', where, 'boot-render', `drawn=${pct(initMetrics.share)} in ${initMetrics.colours} bins`);
  }
  await checkLayout(page, where, vp.mobile);

  if (vp.mobile) {
    await saveWindowShot(page, 'weave-mobile.png');
  }

  // 2. Check all 5 solutions + baseline switch cleanly
  for (const sol of SOLUTIONS) {
    const clicked = await clickSolution(page, sol);
    if (!clicked) {
      record('FAIL', where, `solution-${sol.id}`, 'tab/button not found');
      continue;
    }
    await page.waitForTimeout(350);
    const m = drawnMetrics(await stagePng(page));
    if (m.share >= 0.015 && m.colours >= 4) {
      record('ok', where, `solution-${sol.id}`, `drawn=${pct(m.share)} in ${m.colours} bins`);
    } else {
      record('FAIL', where, `solution-${sol.id}`, `blank/sparse canvas: drawn=${pct(m.share)} in ${m.colours} bins`);
    }
    if (!vp.mobile) {
      await saveWindowShot(page, sol.shot);
    }
  }

  if (!vp.mobile) {
    // 3. Switch back to Solution 3 (Offset Kagome) or Solution 2 and test presets
    await clickSolution(page, SOLUTIONS[1]);
    await page.waitForTimeout(250);
    for (const sig of PRESETS) {
      const okClick = await clickPreset(page, sig);
      if (!okClick) {
        record('FAIL', where, `preset-${sig}`, 'preset chip not found');
        continue;
      }
      await page.waitForTimeout(300);
      const m = drawnMetrics(await stagePng(page));
      if (m.share >= 0.015 && m.colours >= 4) {
        record('ok', where, `preset-${sig}`, `drawn=${pct(m.share)} in ${m.colours} bins`);
      } else {
        record('FAIL', where, `preset-${sig}`, `drawn=${pct(m.share)} in ${m.colours} bins`);
      }
      if (sig === '2233') {
        await saveWindowShot(page, 'weave-preset-2233.png');
      }
    }

    // 4. Test 3D Relief mode on 3333
    await clickPreset(page, '3333');
    await clickSolution(page, SOLUTIONS[2]); // Offset Kagome
    await page.waitForTimeout(300);
    const before3d = await stagePng(page);
    const reliefBtn = page.locator('button', { hasText: /3D Relief/i }).first();
    if (await reliefBtn.count()) {
      await reliefBtn.scrollIntoViewIfNeeded();
      await reliefBtn.click();
      await page.waitForTimeout(400);
      const after3d = await stagePng(page);
      const diff3d = changedFraction(before3d, after3d);
      if (diff3d > 0.01) {
        record('ok', where, '3d-relief', `canvas changed ${pct(diff3d)}`);
        await saveWindowShot(page, 'weave-3d-relief.png');
      } else {
        record('FAIL', where, '3d-relief', `canvas barely changed (${pct(diff3d)})`);
      }
      // Toggle back off for twist test
      await reliefBtn.click();
      await page.waitForTimeout(250);
    } else {
      record('FAIL', where, '3d-relief', '3D Relief button not found');
    }

    // 5. Twist continuity test across tw = 0 (-0.04 -> 0 -> +0.04, checking -0.044->-0.040 baseline motion vs -0.002->+0.002 across tw=0)
    await clickPreset(page, '3333');
    await clickSolution(page, SOLUTIONS[1]);
    await page.waitForTimeout(250);
    await saveWindowShot(page, 'weave-3333-plain-cloth.png');

    for (const sol of SOLUTIONS) {
      await clickSolution(page, sol);
      await page.waitForTimeout(250);
      const twSlider = await getTwistSlider(page, 0);
      if (!(await twSlider.count())) {
        record('FAIL', where, `twist-zero-${sol.id}`, 'twist slider not found');
        continue;
      }
      await setRangeValue(twSlider, '-0.044');
      await page.waitForTimeout(180);
      const imgNeg44 = await stagePng(page);

      await setRangeValue(twSlider, '-0.040');
      await page.waitForTimeout(180);
      const imgNeg4 = await stagePng(page);

      await setRangeValue(twSlider, '-0.002');
      await page.waitForTimeout(180);
      const imgNegTiny = await stagePng(page);

      await setRangeValue(twSlider, '0.000');
      await page.waitForTimeout(180);
      const imgZero = await stagePng(page);

      await setRangeValue(twSlider, '0.002');
      await page.waitForTimeout(180);
      const imgPosTiny = await stagePng(page);

      await setRangeValue(twSlider, '0.040');
      await page.waitForTimeout(180);
      const imgPos4 = await stagePng(page);

      const dAway = changedFraction(imgNeg44, imgNeg4, 16);
      const dCross = changedFraction(imgNegTiny, imgPosTiny, 16);
      const dLeft = changedFraction(imgNeg4, imgZero, 16);
      const dRight = changedFraction(imgZero, imgPos4, 16);
      const excessJump = dCross - dAway;

      if (sol.isBaseline || sol.id === 'baseline') {
        record('ok', where, `twist-zero-${sol.id}`, `baseline jumps at tw=0: away=${pct(dAway)}, cross=${pct(dCross)} (excess +${pct(excessJump)}), -0.04->0=${pct(dLeft)}, 0->+0.04=${pct(dRight)}`);
      } else if (excessJump < 0.025 && dCross < 0.13) {
        record('ok', where, `twist-zero-${sol.id}`, `continuous across tw=0: away=${pct(dAway)}, cross=${pct(dCross)} (excess ${excessJump >= 0 ? '+' : ''}${pct(excessJump)}), -0.04->0=${pct(dLeft)}, 0->+0.04=${pct(dRight)}`);
      } else {
        record('FAIL', where, `twist-zero-${sol.id}`, `pixel jump across tw=0: away=${pct(dAway)}, cross=${pct(dCross)} (excess +${pct(excessJump)})`);
      }
    }

    // 6. Verify Diagnostics Strip & Trade-Off Comparison Matrix + scrolled screenshot
    const diagInfo = await page.evaluate(() => {
      const chips = [...document.querySelectorAll('.pqw-dchip')].map((el) => el.textContent.trim()).filter(Boolean);
      const hasSvg = Boolean(document.querySelector('.pqw-zprofile svg'));
      const rows = [...document.querySelectorAll('.pqw-matrix tbody tr')];
      return { chips, hasSvg, rowCount: rows.length };
    });
    if (diagInfo.chips.length >= 4 && diagInfo.hasSvg && diagInfo.rowCount === 6) {
      record('ok', where, 'diagnostics-matrix', `${diagInfo.chips.length} diagnostic chips, SVG Z-profile, ${diagInfo.rowCount} matrix rows`);
    } else {
      record('FAIL', where, 'diagnostics-matrix', JSON.stringify(diagInfo));
    }
    const matrixEl = page.locator('.pqw-matrix').first();
    if (await matrixEl.count()) {
      await matrixEl.scrollIntoViewIfNeeded();
      await page.waitForTimeout(200);
      await saveWindowShot(page, 'weave-diagnostics-matrix.png');
    }

    // 7. Verify docs/index.html has link to pqrs-weaves/
    const homePage = await context.newPage();
    const homeErrors = [];
    attachErrorListeners(homePage, homeErrors);
    await homePage.goto(`${baseUrl}/index.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const hasLink = await homePage.evaluate(() => {
      return [...document.querySelectorAll('a[href]')].some((a) => (a.getAttribute('href') || '').includes('pqrs-weaves'));
    });
    if (hasLink && homeErrors.length === 0) {
      record('ok', where, 'docs-index-link', 'docs/index.html links to pqrs-weaves/ with 0 errors');
    } else {
      record('FAIL', where, 'docs-index-link', `hasLink=${hasLink}, errors=${homeErrors.join('; ')}`);
    }
    await homePage.close();
  }

  if (errors.length === 0) {
    record('ok', where, 'errors', '0 console/page/HTTP errors');
  } else {
    record('FAIL', where, 'errors', errors.join(' | '));
  }
  await page.close();
}

async function verifyBundle(browser, bundleFile) {
  const where = 'spacesheep-bundle';
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  attachErrorListeners(page, errors);

  await page.goto(pathToFileURL(path.resolve(bundleFile)).href, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('canvas', { timeout: 15000 });
  await page.waitForTimeout(500);

  const m = drawnMetrics(await stagePng(page));
  if (m.share >= 0.015 && m.colours >= 5) {
    record('ok', where, 'render', `drawn=${pct(m.share)} in ${m.colours} bins`);
  } else {
    record('FAIL', where, 'render', `drawn=${pct(m.share)} in ${m.colours} bins`);
  }

  if (errors.length === 0) {
    record('ok', where, 'errors', '0 console/page/HTTP errors');
  } else {
    record('FAIL', where, 'errors', errors.join(' | '));
  }
  await context.close();
}

async function main() {
  if (!fs.existsSync(PW_PATH)) throw new Error(`Playwright not found at ${PW_PATH}`);
  if (!fs.existsSync(CHROME_PATH)) throw new Error(`Chrome not found at ${CHROME_PATH}`);

  const { chromium } = await import(pathToFileURL(PW_PATH).href);
  const { server, baseUrl } = await startStaticServer(DOCS_DIR);
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      '--no-sandbox',
    ],
  });

  const timer = setTimeout(() => {
    console.error(`TIMEOUT after ${BUDGET_MS}ms`);
    process.exit(2);
  }, BUDGET_MS);
  timer.unref();

  try {
    if (BUNDLE_PATH) {
      await verifyBundle(browser, BUNDLE_PATH);
    } else {
      for (const vp of VIEWPORTS) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          isMobile: vp.mobile,
          hasTouch: vp.mobile,
          deviceScaleFactor: vp.mobile ? 2 : 1,
        });
        await verifyViewport(context, baseUrl, vp);
        await context.close();
      }
    }
  } finally {
    clearTimeout(timer);
    await browser.close();
    server.close();
  }

  console.log(`\nSummary: ${tally.ok} passed, ${tally.FAIL} failed.`);
  if (failures.length) {
    console.error('Failures:\n' + failures.map((f) => '  - ' + f).join('\n'));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
