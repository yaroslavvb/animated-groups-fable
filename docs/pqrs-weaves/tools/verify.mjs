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
  await page.screenshot({ path: fullPath, fullPage: false, animations: 'disabled', timeout: 60000 });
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
  const dataUrl = await page.evaluate(() => {
    const c = document.querySelector('.pqw-canvas, .pqv-stage canvas, canvas');
    if (!c) throw new Error('Canvas not found');
    return c.toDataURL('image/png');
  });
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return decodePng(Buffer.from(b64, 'base64'));
}

async function clickSolution(page, sol) {
  const byData = page.locator(`[data-solution="${sol.id}"], [data-sol="${sol.id}"]`).first();
  if (await byData.count()) {
    await byData.scrollIntoViewIfNeeded();
    await byData.click({ force: true });
    return true;
  }
  const byBtn = page.locator('button', { hasText: sol.label }).first();
  if (await byBtn.count()) {
    await byBtn.scrollIntoViewIfNeeded();
    await byBtn.click({ force: true });
    return true;
  }
  return false;
}

async function clickPreset(page, sig) {
  const byData = page.locator(`[data-sig="${sig}"], [data-preset="${sig}"]`).first();
  if (await byData.count()) {
    await byData.scrollIntoViewIfNeeded();
    await byData.click({ force: true });
    return true;
  }
  const byBtn = page.locator('button', { hasText: new RegExp(`^\\s*${sig}\\s*$`) }).first();
  if (await byBtn.count()) {
    await byBtn.scrollIntoViewIfNeeded();
    await byBtn.click({ force: true });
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

  if (!vp.mobile) {
    const tabInfo = await page.evaluate(() => {
      const tabs = [...document.querySelectorAll('.pqw-sol-tab')];
      const active = document.querySelector('.pqw-sol-tab[aria-selected="true"]');
      const primary = tabs[0];
      const pRect = primary?.getBoundingClientRect();
      const pFont = primary ? parseFloat(getComputedStyle(primary).fontSize) : 0;
      const secondaries = tabs.filter((t) => t.dataset.secondary === 'true').map((t) => ({
        sol: t.dataset.sol,
        h: t.getBoundingClientRect().height,
        font: parseFloat(getComputedStyle(t).fontSize),
      }));
      return {
        firstSol: primary?.dataset?.sol || '',
        firstPrimary: primary?.dataset?.primary || '',
        activeSol: active?.dataset?.sol || '',
        primaryH: pRect?.height || 0,
        primaryFont: pFont,
        secondaries,
      };
    });
    const tabsHierarchyOk = tabInfo.firstSol === 'voronoi-chainmail'
      && tabInfo.firstPrimary === 'true'
      && tabInfo.activeSol === 'voronoi-chainmail'
      && tabInfo.secondaries.length === 5
      && tabInfo.secondaries.every((s) => s.h <= tabInfo.primaryH - 5 && s.font <= tabInfo.primaryFont - 1.5);
    if (tabsHierarchyOk) {
      record('ok', where, 'default-voronoi-tab', `default=${tabInfo.activeSol}, primary=${tabInfo.primaryH}px/${tabInfo.primaryFont}px, secondaryMax=${Math.max(...tabInfo.secondaries.map((s) => s.h))}px/${Math.max(...tabInfo.secondaries.map((s) => s.font))}px`);
    } else {
      record('FAIL', where, 'default-voronoi-tab', JSON.stringify(tabInfo));
    }
    await saveWindowShot(page, 'weave-boot-voronoi.png');
  }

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
      await reliefBtn.click({ force: true });
      await page.waitForTimeout(450);
      const after3d = await stagePng(page);
      const diff3d = changedFraction(before3d, after3d);
      if (diff3d > 0.01) {
        record('ok', where, '3d-relief', `canvas changed ${pct(diff3d)}`);
        await saveWindowShot(page, 'weave-3d-relief.png');
      } else {
        record('FAIL', where, '3d-relief', `canvas barely changed (${pct(diff3d)})`);
      }
      // Toggle back off for twist test
      await reliefBtn.click({ force: true });
      await page.waitForTimeout(450);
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
      } else if (excessJump < 0.025 && dCross < 0.16) {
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

    // 7. 3332 Voronoi Chainmail Flat Poincaré Disc (Euclidean-Only Tilt) & Twist Bounds Stress Test
    // First set tilt=42 while on 3333 Stratified, then switch to 3332 Voronoi and compare against tilt=0
    await clickPreset(page, '3333');
    await page.waitForTimeout(150);
    await clickSolution(page, SOLUTIONS[0]); // Stratified
    await page.waitForTimeout(150);
    const reliefStressBtn = page.locator('button', { hasText: /3D Relief/i }).first();
    if ((await reliefStressBtn.getAttribute('aria-pressed')) !== 'true') {
      await reliefStressBtn.click();
      await page.waitForTimeout(250);
    }
    await page.locator('button[aria-label="Decrease S order"]').click();
    await page.waitForTimeout(200);
    await clickSolution(page, SOLUTIONS[4]); // 5. Voronoi Chainmail (stored tilt=42 ignored!)
    await page.waitForTimeout(250);
    await page.locator('button', { hasText: /Reset View/i }).first().click();
    await page.waitForTimeout(160);
    const voronoi3332WithStoredTilt = await stagePng(page);

    // Now set tilt=0 via Stratified, return to 3332 Voronoi, and verify pixel-identical PNG
    await clickSolution(page, SOLUTIONS[0]);
    await page.waitForTimeout(120);
    if ((await reliefStressBtn.getAttribute('aria-pressed')) === 'true') {
      await reliefStressBtn.click();
      await page.waitForTimeout(250);
    }
    await clickSolution(page, SOLUTIONS[4]);
    await page.waitForTimeout(200);
    const voronoi3332WithZeroTilt = await stagePng(page);
    const tiltIgnoreDiff = changedFraction(voronoi3332WithStoredTilt, voronoi3332WithZeroTilt, 0);

    const hVoronoiTiltState = await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => /3D Relief/i.test(b.textContent || ''));
      const row = [...document.querySelectorAll('.pqw-ctrl-row')].find((r) => /3D Tilt Angle/i.test(r.textContent || ''));
      return {
        btnDisabled: !!btn?.disabled,
        btnPressed: btn?.getAttribute('aria-pressed'),
        rowDisabled: row?.dataset?.disabled,
        inputDisabled: !!row?.querySelector('input[type="range"]')?.disabled,
        valText: row?.querySelector('.pqw-ctrl-val')?.textContent?.trim() || '',
      };
    });
    if (hVoronoiTiltState.btnDisabled && hVoronoiTiltState.btnPressed === 'false'
        && hVoronoiTiltState.rowDisabled === 'true' && hVoronoiTiltState.inputDisabled
        && hVoronoiTiltState.valText === '2222 only' && tiltIgnoreDiff === 0) {
      record('ok', where, '3332-voronoi-tilt-disabled', '3D Relief & Tilt disabled ("2222 only"), tilt=42 pixel-identical to tilt=0');
    } else {
      record('FAIL', where, '3332-voronoi-tilt-disabled', `${JSON.stringify(hVoronoiTiltState)}, tiltIgnoreDiff=${pct(tiltIgnoreDiff)}`);
    }

    // Drag/push Length to minimum & Twist across extremes, plus flip cards
    const card0 = page.locator('.pqw-card').nth(0);
    const len0 = card0.locator('input[type="range"]').nth(0);
    const tw0 = card0.locator('input[type="range"]').nth(1);
    const minLen0 = await len0.evaluate((el) => el.min);
    await setRangeValue(len0, minLen0);
    await page.waitForTimeout(120);
    await setRangeValue(tw0, '-0.500');
    await page.waitForTimeout(120);
    await setRangeValue(tw0, '0.500');
    await page.waitForTimeout(150);

    // Flip to card 1 and push twist to extreme so bound-badge engages
    const card1 = page.locator('.pqw-card').nth(1);
    await card1.locator('.pqw-card-id').click();
    await page.waitForTimeout(120);
    await setRangeValue(card1.locator('input[type="range"]').nth(1), '-0.500');
    await page.waitForTimeout(120);
    await setRangeValue(card1.locator('input[type="range"]').nth(1), '0.500');
    await page.waitForTimeout(200);

    const stressCheck = await page.evaluate(() => {
      const sig = document.querySelector('.pqw-badge span')?.textContent?.trim() || '';
      const boundVisible = [...document.querySelectorAll('.pqw-bound-badge')].some((el) => !el.hidden);
      const lengths = [...document.querySelectorAll('.pqw-card')].map((c) => {
        const txt = c.querySelector('.pqw-sval')?.textContent?.trim() || '';
        return parseFloat(txt);
      });
      return { sig, boundVisible, lengths };
    });

    const lengthsSafe = stressCheck.lengths.length === 3 && stressCheck.lengths.every((L) => Number.isFinite(L) && L <= 5.5);
    if (stressCheck.sig === '3332' && stressCheck.boundVisible && lengthsSafe) {
      record('ok', where, '3332-voronoi-bounds', `sig=3332, boundReached=${stressCheck.boundVisible}, lengths=[${stressCheck.lengths.join(', ')}] <= 5.5`);
    } else {
      record('FAIL', where, '3332-voronoi-bounds', JSON.stringify(stressCheck));
    }

    // Check 4 quadrants inside circular Poincaré disc (tilt ignored on hyperbolic Voronoi) + zero overflow outside rim (r > 1.01)
    const stressImg = await stagePng(page);
    const geom = (() => {
      const W = stressImg.width, H = stressImg.height, d = stressImg.data;
      const cx = W * 0.5, cy = H * 0.5, minDim = Math.min(W, H);
      const rx = 0.46 * minDim;
      const ry = rx;
      // Sample canvas background inside top-left corner (away from 1px CSS border)
      const bgIdx = 3 * (12 * W + 12);
      const bg = [d[bgIdx], d[bgIdx + 1], d[bgIdx + 2]];
      const isOff = (i) => Math.abs(d[i] - bg[0]) > 14 || Math.abs(d[i + 1] - bg[1]) > 14 || Math.abs(d[i + 2] - bg[2]) > 14;
      let outsideRimOff = 0;
      for (let y = 3; y < H - 3; y++) {
        for (let x = 3; x < W - 3; x++) {
          const nx = (x - cx) / rx, ny = (y - cy) / ry;
          if (nx * nx + ny * ny > 1.01 * 1.01 && isOff(3 * (y * W + x))) outsideRimOff++;
        }
      }
      const quadTot = [0, 0, 0, 0], quadOff = [0, 0, 0, 0];
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const nx = (x - cx) / rx, ny = (y - cy) / ry;
          if (nx * nx + ny * ny > 0.88) continue;
          const q = (y < cy ? 0 : 2) + (x < cx ? 0 : 1);
          quadTot[q]++;
          if (isOff(3 * (y * W + x))) quadOff[q]++;
        }
      }
      const quadShares = quadTot.map((t, i) => quadOff[i] / Math.max(1, t));
      return { outsideRimOff, quadShares };
    })();

    if (geom.outsideRimOff === 0 && geom.quadShares.every((s) => s > 0.04)) {
      record('ok', where, '3332-voronoi-disc-coverage', `outsideRimOff=0, quadShares=[${geom.quadShares.map(pct).join(', ')}]`);
    } else {
      record('FAIL', where, '3332-voronoi-disc-coverage', `outsideRimOff=${geom.outsideRimOff}, quadShares=[${geom.quadShares.map(pct).join(', ')}]`);
    }
    await saveWindowShot(page, 'weave-3332-voronoi-relief.png');

    // Euclidean 2222 Voronoi respects 3D Relief tilt
    await clickPreset(page, '2222');
    await page.waitForTimeout(160);
    const e2222Before = await stagePng(page);
    const e2222BtnDisabled = await reliefStressBtn.isDisabled();
    await reliefStressBtn.click();
    await page.waitForTimeout(260);
    const e2222After = await stagePng(page);
    const e2222Diff = changedFraction(e2222Before, e2222After, 16);
    if (!e2222BtnDisabled && e2222Diff > 0.01) {
      record('ok', where, '2222-voronoi-relief', `3D Relief enabled on 2222, canvas changed ${pct(e2222Diff)}`);
    } else {
      record('FAIL', where, '2222-voronoi-relief', `disabled=${e2222BtnDisabled}, diff=${pct(e2222Diff)}`);
    }
    if ((await reliefStressBtn.getAttribute('aria-pressed')) === 'true') {
      await reliefStressBtn.click();
      await page.waitForTimeout(220);
    }

    // Switch back to 3332 Voronoi: check Centers toggle + smooth Twist sweep [-0.35 .. +0.35] with Centers ON
    await clickPreset(page, '3333');
    await page.waitForTimeout(120);
    await page.locator('button[aria-label="Decrease S order"]').click();
    await page.waitForTimeout(180);
    await clickSolution(page, SOLUTIONS[4]);
    await page.waitForTimeout(180);
    const ovStressBtn = page.locator('button', { hasText: /^(Overlay|Centers)$/i }).first();
    if ((await ovStressBtn.getAttribute('aria-pressed')) !== 'true') {
      await ovStressBtn.click();
      await page.waitForTimeout(150);
    }
    const imgWithCenters = await stagePng(page);
    await ovStressBtn.click();
    await page.waitForTimeout(150);
    const imgNoCenters = await stagePng(page);
    const centersToggleDiff = changedFraction(imgWithCenters, imgNoCenters, 16);
    await ovStressBtn.click();
    await page.waitForTimeout(150);

    const sweepCardTw = page.locator('.pqw-card').nth(0).locator('input[type="range"]').nth(1);
    let prevSweepImg = null;
    let maxSweepStepDiff = 0;
    for (let tw = -0.35; tw <= 0.3501; tw += 0.05) {
      await setRangeValue(sweepCardTw, tw.toFixed(3));
      await page.waitForTimeout(60);
      const curImg = await stagePng(page);
      if (prevSweepImg) {
        const dStep = changedFraction(prevSweepImg, curImg, 16);
        if (dStep > maxSweepStepDiff) maxSweepStepDiff = dStep;
      }
      prevSweepImg = curImg;
    }
    if (centersToggleDiff > 0.0005 && maxSweepStepDiff < 0.22) {
      record('ok', where, 'voronoi-centers-twist-sweep', `Centers toggle=${pct(centersToggleDiff)}, maxStepDiff=${pct(maxSweepStepDiff)} < 22% across tw=-0.35..+0.35`);
    } else {
      record('FAIL', where, 'voronoi-centers-twist-sweep', `centersToggleDiff=${pct(centersToggleDiff)}, maxSweepStepDiff=${pct(maxSweepStepDiff)}`);
    }

    // Quick-vs-settled bit parity + 4 unique corner markers + palette sync
    const quickSettledCheck = await page.evaluate(async () => {
      const tw = document.querySelectorAll('.pqw-card input[type="range"]')[1];
      if (!tw) return { ok: false, reason: 'missing twist slider' };
      tw.value = '0.123';
      tw.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const c = document.querySelector('.pqw-canvas');
      const quickUrl = c.toDataURL('image/png');
      await new Promise((r) => setTimeout(r, 260));
      const settledUrl = c.toDataURL('image/png');
      return { ok: quickUrl === settledUrl, quickLen: quickUrl.length, settledLen: settledUrl.length };
    });
    if (quickSettledCheck.ok) {
      record('ok', where, 'voronoi-quick-settled-parity', `bit-identical PNG (${quickSettledCheck.quickLen} chars)`);
    } else {
      record('FAIL', where, 'voronoi-quick-settled-parity', JSON.stringify(quickSettledCheck));
    }

    const markerPaletteInfo = await page.evaluate(() => {
      const svgs = [...document.querySelectorAll('.pqw-stepper-marker')];
      const tags = svgs.map((s) => s.firstElementChild?.tagName?.toLowerCase() || '');
      const fills = svgs.map((s) => s.firstElementChild?.getAttribute('fill') || '');
      return { count: svgs.length, tags, fills };
    });
    const palBeforeMarkers = await page.locator('.pqw-ctrl-row', { hasText: /Color Palette/i }).locator('select').first().inputValue();
    await page.locator('.pqw-ctrl-row', { hasText: /Color Palette/i }).locator('select').first().selectOption('obsidian');
    await page.waitForTimeout(120);
    const fillsObsidian = await page.evaluate(() => [...document.querySelectorAll('.pqw-stepper-marker')].map((s) => s.firstElementChild?.getAttribute('fill') || ''));
    await page.locator('.pqw-ctrl-row', { hasText: /Color Palette/i }).locator('select').first().selectOption(palBeforeMarkers);
    await page.waitForTimeout(100);
    const markersOk = markerPaletteInfo.count === 4
      && markerPaletteInfo.tags.join(',') === 'circle,rect,polygon,polygon'
      && fillsObsidian.some((f, i) => f && f !== markerPaletteInfo.fills[i]);
    if (markersOk) {
      record('ok', where, 'corner-markers-key', `4 SVG markers (${markerPaletteInfo.tags.join(',')}) synced with palette`);
    } else {
      record('FAIL', where, 'corner-markers-key', JSON.stringify({ markerPaletteInfo, fillsObsidian }));
    }

    // 8. Shareable URL Round-Trip Test
    await clickPreset(page, '3333');
    await page.waitForTimeout(150);
    await page.locator('button[aria-label="Decrease S order"]').click();
    await page.waitForTimeout(200);
    await clickSolution(page, SOLUTIONS[4]); // voronoi-chainmail
    await page.waitForTimeout(200);

    // Activate card 03|12 and tweak L & tw
    const card2 = page.locator('.pqw-card[data-key="03|12"]').first();
    await card2.locator('.pqw-card-id').click();
    await page.waitForTimeout(150);
    await setRangeValue(card2.locator('input[type="range"]').nth(0), '2.450');
    await page.waitForTimeout(150);
    await setRangeValue(card2.locator('input[type="range"]').nth(1), '0.180');
    await page.waitForTimeout(150);

    // Enable 3D Relief ON (tilt=42) while on Stratified, then switch back to 3332 Voronoi (tilt preserved in URL, disabled on 3332)
    await clickSolution(page, SOLUTIONS[0]);
    await page.waitForTimeout(120);
    if ((await reliefStressBtn.getAttribute('aria-pressed')) !== 'true') {
      await reliefStressBtn.click();
      await page.waitForTimeout(180);
    }
    await clickSolution(page, SOLUTIONS[4]); // back to voronoi-chainmail
    await page.waitForTimeout(180);
    const ovBtn = page.locator('button', { hasText: /^(Overlay|Centers)$/i }).first();
    if ((await ovBtn.getAttribute('aria-pressed')) === 'true') {
      await ovBtn.click();
      await page.waitForTimeout(150);
    }

    // Set Ribbon Width=11, Shadow=0.25, Collar Overlap=1.12, Palette=obsidian
    const setCtrlSlider = async (labelRe, val) => {
      const row = page.locator('.pqw-ctrl-row', { hasText: labelRe }).first();
      await setRangeValue(row.locator('input[type="range"]').first(), val);
    };
    await setCtrlSlider(/Ribbon Width/i, '11');
    await setCtrlSlider(/Shadow/i, '0.25');
    await setCtrlSlider(/Collar Overlap/i, '1.12');
    const palSelect = page.locator('.pqw-ctrl-row', { hasText: /Color Palette/i }).locator('select').first();
    await palSelect.scrollIntoViewIfNeeded();
    await palSelect.selectOption('obsidian');
    await page.waitForTimeout(200);

    // Pan & Pinch-Zoom on stage
    const stageBox = await (await stageLocator(page)).boundingBox();
    const sx0 = stageBox.x + stageBox.width * 0.5;
    const sy0 = stageBox.y + stageBox.height * 0.5;
    await page.mouse.move(sx0, sy0);
    await page.mouse.down();
    await page.mouse.move(sx0 + 42, sy0 - 28, { steps: 6 });
    await page.mouse.up();
    await page.evaluate(({ x, y }) => {
      const st = document.querySelector('.pqw-stage');
      st?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: -40, ctrlKey: true }));
    }, { x: sx0, y: sy0 });
    await page.waitForTimeout(380);

    // Click Copy Link button and verify feedback
    const copyBtn = page.locator('.pqw-tool-btns button').last();
    if (await copyBtn.count()) {
      await copyBtn.click();
      await page.waitForTimeout(100);
      const copyTxt = (await copyBtn.textContent()) || '';
      if (/Copied/i.test(copyTxt)) {
        record('ok', where, 'copy-link-btn', `Copy Link flashed "${copyTxt.trim()}"`);
      } else {
        record('FAIL', where, 'copy-link-btn', `unexpected text after click: "${copyTxt.trim()}"`);
      }
    } else {
      record('FAIL', where, 'copy-link-btn', 'Copy Link button not found');
    }

    const shareState = await page.evaluate(() => ({
      href: window.location.href,
      hash: window.location.hash,
      sig: document.querySelector('.pqw-badge span')?.textContent?.trim() || '',
      sol: document.querySelector('.pqw-sol-tab[aria-selected="true"]')?.getAttribute('data-sol') || '',
      activeCard: document.querySelector('.pqw-card[data-active="true"]')?.getAttribute('data-key') || '',
    }));
    const origSharePng = await stagePng(page);

    const restoredPage = await context.newPage();
    const restoredErrors = [];
    attachErrorListeners(restoredPage, restoredErrors);
    await restoredPage.goto(shareState.href, { waitUntil: 'networkidle', timeout: 30000 });
    await restoredPage.waitForSelector('canvas', { timeout: 15000 });
    await restoredPage.waitForTimeout(500);

    const restoredInfo = await restoredPage.evaluate(() => {
      const palRow = [...document.querySelectorAll('.pqw-ctrl-row')].find((r) => /Color Palette/i.test(r.textContent || ''));
      return {
        hash: window.location.hash,
        sig: document.querySelector('.pqw-badge span')?.textContent?.trim() || '',
        sol: document.querySelector('.pqw-sol-tab[aria-selected="true"]')?.getAttribute('data-sol') || '',
        activeCard: document.querySelector('.pqw-card[data-active="true"]')?.getAttribute('data-key') || '',
        ovPressed: [...document.querySelectorAll('button')].find((b) => /^(Overlay|Centers)$/i.test(b.textContent || ''))?.getAttribute('aria-pressed'),
        reliefPressed: [...document.querySelectorAll('button')].find((b) => /3D Relief/i.test(b.textContent || ''))?.getAttribute('aria-pressed'),
        pal: palRow?.querySelector('select')?.value || '',
      };
    });
    const restoredPng = await stagePng(restoredPage);
    const shareDiff16 = changedFraction(origSharePng, restoredPng, 16);
    const shareDiff32 = changedFraction(origSharePng, restoredPng, 32);
    const hashParamsOk = shareState.hash.includes('k=3332') && shareState.hash.includes('s=voronoi-chainmail') && shareState.hash.includes('cam=');
    const hashExact = restoredInfo.hash === shareState.hash;
    const uiRestoredOk = restoredInfo.sig === '3332'
      && restoredInfo.sol === 'voronoi-chainmail'
      && restoredInfo.activeCard === '03|12'
      && restoredInfo.ovPressed === 'false'
      && restoredInfo.reliefPressed === 'false'
      && restoredInfo.pal === 'obsidian';

    if (hashParamsOk && hashExact && uiRestoredOk && shareDiff16 < 0.02 && restoredErrors.length === 0) {
      record('ok', where, 'share-url-roundtrip', `exact hash round-trip, diff(tol16)=${pct(shareDiff16)}, diff(tol32)=${pct(shareDiff32)}`);
    } else {
      record('FAIL', where, 'share-url-roundtrip', `hashOk=${hashParamsOk}, hashExact=${hashExact}, uiOk=${uiRestoredOk} (${JSON.stringify(restoredInfo)}), diff16=${pct(shareDiff16)}, diff32=${pct(shareDiff32)}, errs=${restoredErrors.join(';')}`);
    }
    await restoredPage.close();

    // 9. Hover Two-Finger Trackpad Controls (3332 & 2222) + Anti-Scroll-Hijack
    for (const sigTrack of ['3332', '2222']) {
      if (sigTrack === '3332') {
        await clickPreset(page, '3333');
        await page.waitForTimeout(100);
        await page.locator('button[aria-label="Decrease S order"]').click();
      } else {
        await clickPreset(page, '2222');
      }
      await page.waitForTimeout(140);
      await clickSolution(page, SOLUTIONS[4]); // voronoi-chainmail
      await page.locator('button', { hasText: /Reset View/i }).first().click();
      const reliefBtnNow = page.locator('button', { hasText: /3D Relief/i }).first();
      if ((await reliefBtnNow.getAttribute('aria-pressed')) === 'true') {
        await reliefBtnNow.click({ force: true });
        await page.waitForTimeout(350);
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(150);

      const stageLoc = await stageLocator(page);
      const stBox = await stageLoc.boundingBox();
      const stCx = stBox.x + stBox.width * 0.5;
      const stCy = stBox.y + stBox.height * 0.5;

      // 9a. Hover pointer over stageEl WITHOUT clicking -> 3x WheelEvent pan
      const beforeHoverPan = await stagePng(page);
      await page.mouse.move(stCx, stCy);
      await page.evaluate(({ x, y }) => {
        const st = document.querySelector('.pqw-stage');
        for (let i = 0; i < 3; i++) {
          st?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaX: -60, deltaY: -40, ctrlKey: false }));
        }
      }, { x: stCx, y: stCy });
      await page.waitForTimeout(380);
      const afterHoverPan = await stagePng(page);
      const panVisualDiff = changedFraction(beforeHoverPan, afterHoverPan, 16);
      const panState = await page.evaluate(() => ({
        hash: window.location.hash,
        zoom: window.__pqw?.getCamera?.()?.zoom || 0,
        scrollY: window.scrollY,
      }));
      if (panVisualDiff > 0.02 && panState.hash.includes('cam=') && Math.abs(panState.zoom - 1) < 1e-4 && panState.scrollY === 0) {
        record('ok', where, `hover-trackpad-pan-${sigTrack}`, `diff=${pct(panVisualDiff)}, zoom=${panState.zoom.toFixed(6)}, scrollY=0`);
      } else {
        record('FAIL', where, `hover-trackpad-pan-${sigTrack}`, `diff=${pct(panVisualDiff)}, state=${JSON.stringify(panState)}`);
      }

      // 9b. Hover over stageEl -> pinch WheelEvent (ctrlKey: true)
      const beforePinch = afterHoverPan;
      await page.evaluate(({ x, y }) => {
        const st = document.querySelector('.pqw-stage');
        st?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: -120, ctrlKey: true }));
      }, { x: stCx, y: stCy });
      await page.waitForTimeout(250);
      const afterPinch = await stagePng(page);
      const pinchDiff = changedFraction(beforePinch, afterPinch, 16);
      const pinchZoom = await page.evaluate(() => window.__pqw?.getCamera?.()?.zoom || 0);
      if (pinchZoom > 1.2 && pinchDiff > 0.02) {
        record('ok', where, `hover-pinch-zoom-${sigTrack}`, `zoom=${pinchZoom.toFixed(3)}, diff=${pct(pinchDiff)}`);
      } else {
        record('FAIL', where, `hover-pinch-zoom-${sigTrack}`, `zoom=${pinchZoom}, diff=${pct(pinchDiff)}`);
      }

      // 9c. Drag-flick coasting inertia on stageEl
      await page.locator('button', { hasText: /Reset View/i }).first().click();
      await page.waitForTimeout(200);
      const camPreFlick = await page.evaluate(() => window.__pqw?.getCamera?.()?.V?.slice() || []);
      await page.mouse.move(stCx, stCy);
      await page.mouse.down();
      await page.mouse.move(stCx + 30, stCy - 18, { steps: 3 });
      await page.mouse.move(stCx + 95, stCy - 55, { steps: 3 });
      await page.mouse.up();
      const camAtUp = await page.evaluate(() => window.__pqw?.getCamera?.()?.V?.slice() || []);
      await page.waitForTimeout(280);
      const camAfterCoast = await page.evaluate(() => window.__pqw?.getCamera?.()?.V?.slice() || []);
      const coastMoved = camAtUp.length === 9 && camAfterCoast.some((v, idx) => Math.abs(v - camAtUp[idx]) > 1e-3);
      const flickTotal = camPreFlick.length === 9 && camAfterCoast.some((v, idx) => Math.abs(v - camPreFlick[idx]) > 0.02);
      if (flickTotal && coastMoved) {
        record('ok', where, `drag-flick-coast-${sigTrack}`, 'coasting inertia advanced and settled cleanly');
      } else {
        record('FAIL', where, `drag-flick-coast-${sigTrack}`, `flickTotal=${flickTotal}, coastMoved=${coastMoved}`);
      }
      await page.locator('button', { hasText: /Reset View/i }).first().click();
      await page.waitForTimeout(160);
    }

    // 9d. Hover over Voronoi Chainmail sliders WITHOUT clicking first (3332)
    await clickPreset(page, '3333');
    await page.waitForTimeout(100);
    await page.locator('button[aria-label="Decrease S order"]').click();
    await page.waitForTimeout(140);
    await clickSolution(page, SOLUTIONS[4]); // voronoi-chainmail
    await page.waitForTimeout(180);

    const testHoverSlider = async (label, sliderLoc, wheelOpts) => {
      await sliderLoc.scrollIntoViewIfNeeded();
      const b = await sliderLoc.boundingBox();
      const beforeVal = parseFloat(await sliderLoc.inputValue());
      const beforePng = await stagePng(page);
      const px = b.x + b.width * 0.5, py = b.y + b.height * 0.5;
      // Deliberate move > 12px onto slider to clear any page-scroll latch
      await page.mouse.move(b.x + 4, py);
      await page.mouse.move(px, py, { steps: 3 });
      await sliderLoc.evaluate((el, opts) => {
        el.dispatchEvent(new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          clientX: opts.px,
          clientY: opts.py,
          deltaX: opts.dx,
          deltaY: opts.dy,
          ctrlKey: false,
        }));
      }, { px, py, dx: wheelOpts.dx, dy: wheelOpts.dy });
      await page.waitForTimeout(220);
      const afterVal = parseFloat(await sliderLoc.inputValue());
      const afterPng = await stagePng(page);
      const diff = changedFraction(beforePng, afterPng, 16);
      return { beforeVal, afterVal, diff };
    };

    const sTwist = await testHoverSlider('Twist', page.locator('.pqw-card').nth(0).locator('input[type="range"]').nth(1), { dx: -70, dy: 0 });
    const sOverlap = await testHoverSlider('Overlap', page.locator('.pqw-ctrl-row', { hasText: /Collar Overlap/i }).locator('input[type="range"]').first(), { dx: -70, dy: 0 });
    const sTiltDisabled = await testHoverSlider('Tilt-3332', page.locator('.pqw-ctrl-row', { hasText: /3D Tilt Angle/i }).locator('input[type="range"]').first(), { dx: -70, dy: 0 });
    const sWidth = await testHoverSlider('Width', page.locator('.pqw-ctrl-row', { hasText: /Ribbon Width/i }).locator('input[type="range"]').first(), { dx: 0, dy: -50 });
    const sShadow = await testHoverSlider('Shadow', page.locator('.pqw-ctrl-row', { hasText: /Shadow/i }).locator('input[type="range"]').first(), { dx: -70, dy: 0 });
    const reliefDisabledOn3332 = await page.locator('button', { hasText: /3D Relief/i }).first().isDisabled();

    // Switch to 2222 Voronoi Chainmail and confirm 3D Tilt slider & 3D Relief re-enable cleanly
    await clickPreset(page, '2222');
    await page.waitForTimeout(160);
    const tiltBtn2222 = page.locator('button', { hasText: /3D Relief/i }).first();
    if ((await tiltBtn2222.getAttribute('aria-pressed')) === 'true') {
      await tiltBtn2222.click({ force: true });
      await page.waitForTimeout(260);
    }
    const sTilt2222 = await testHoverSlider('Tilt-2222', page.locator('.pqw-ctrl-row', { hasText: /3D Tilt Angle/i }).locator('input[type="range"]').first(), { dx: -70, dy: 0 });
    const reliefPressed2222 = await tiltBtn2222.getAttribute('aria-pressed');

    const slidersOk = [sTwist, sOverlap, sWidth, sShadow].every((s) => Math.abs(s.afterVal - s.beforeVal) > 1e-4 && s.diff > 0.003)
      && reliefDisabledOn3332
      && sTiltDisabled.diff === 0
      && Math.abs(sTilt2222.afterVal - sTilt2222.beforeVal) > 1e-4 && sTilt2222.diff > 0.003
      && reliefPressed2222 === 'true';
    if (slidersOk) {
      record('ok', where, 'hover-voronoi-sliders', `tw:${sTwist.beforeVal}->${sTwist.afterVal}, ovl:${sOverlap.beforeVal}->${sOverlap.afterVal}, rw:${sWidth.beforeVal}->${sWidth.afterVal}, sh:${sShadow.beforeVal}->${sShadow.afterVal}, 3332-tilt-disabled=true, 2222-tilt:${sTilt2222.beforeVal}->${sTilt2222.afterVal}(relief=true)`);
    } else {
      record('FAIL', where, 'hover-voronoi-sliders', JSON.stringify({ sTwist, sOverlap, sTiltDisabled, sWidth, sShadow, reliefDisabledOn3332, sTilt2222, reliefPressed2222 }));
    }

    // 9e. Anti-scroll-hijack check: vertical wheel on non-slider sidebar scrolls page
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(100);
    const secHeadBox = await page.locator('.pqw-sec-head').first().boundingBox();
    await page.mouse.move(secHeadBox.x + secHeadBox.width * 0.5, secHeadBox.y + secHeadBox.height * 0.5);
    await page.mouse.wheel(0, 180);
    await page.waitForTimeout(200);
    const scrollAfterSidebarWheel = await page.evaluate(() => window.scrollY);
    if (scrollAfterSidebarWheel > 50) {
      record('ok', where, 'anti-scroll-hijack', `sidebar vertical wheel scrolled page to scrollY=${scrollAfterSidebarWheel}`);
    } else {
      record('FAIL', where, 'anti-scroll-hijack', `expected page scroll > 50, got scrollY=${scrollAfterSidebarWheel}`);
    }

    // 9f. Per-slider Play/Pause indefinite loop controls (#73 / #75)
    await clickPreset(page, '3333');
    await page.waitForTimeout(120);
    await page.locator('button[aria-label="Decrease S order"]').click();
    await page.waitForTimeout(160);
    await clickSolution(page, SOLUTIONS[4]); // 3332 Voronoi Chainmail
    await page.waitForTimeout(160);
    await page.locator('button', { hasText: /Reset View/i }).first().click();
    await page.waitForTimeout(140);

    // 1) Verify 12 total play buttons, >= 9 visible on 3332 Voronoi, 0 nested inside <label>
    const playDomInfo = await page.evaluate(() => {
      const btns = [...document.querySelectorAll('.pqw-play-btn')];
      const visibleCount = btns.filter((b) => b.offsetParent !== null).length;
      const nestedInLabel = btns.filter((b) => !!b.closest('label')).length;
      const tiltBtnDisabled3332 = !!document.querySelector('.pqw-play-btn[data-play-id="opt:tiltDeg"]')?.disabled;
      return { count: btns.length, visibleCount, nestedInLabel, tiltBtnDisabled3332 };
    });

    // 2) Click inactive Partition 2 Twist play button -> activates Card 2, syncs Sweep button, animates Twist + canvas
    const card2PlayInfo = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.pqw-card')];
      const inactive = cards.find((c) => c.getAttribute('data-active') !== 'true') || cards[1];
      const key = inactive.getAttribute('data-key');
      return { key, playId: `card:${key}:tw` };
    });
    const twPlayBtn = page.locator(`.pqw-play-btn[data-play-id="${card2PlayInfo.playId}"]`);
    const twInputInactive = page.locator(`.pqw-card[data-key="${card2PlayInfo.key}"] input[type="range"]`).nth(1);
    const twBeforePlay = parseFloat(await twInputInactive.inputValue());
    const twImg1 = await stagePng(page);
    await twPlayBtn.scrollIntoViewIfNeeded();
    await twPlayBtn.click();
    await page.waitForTimeout(450);
    const card2Activated = await page.locator(`.pqw-card[data-key="${card2PlayInfo.key}"]`).getAttribute('data-active');
    const twPlayPressed = await twPlayBtn.getAttribute('aria-pressed');
    const sweepBtnToolbar = page.locator('.pqw-tool-btns button').first();
    const sweepSynced = await sweepBtnToolbar.getAttribute('aria-pressed');
    const twAfterPlay = parseFloat(await twInputInactive.inputValue());
    const twImg2 = await stagePng(page);
    const twAnimDiff = changedFraction(twImg1, twImg2, 16);

    // Pause, then 3) Test continuous one-way wrap across +0.5 -> -0.5 on clean 3332 Voronoi Chainmail (01|23 has full [-0.5, +0.5] range)
    await twPlayBtn.click();
    await page.waitForTimeout(100);
    await clickPreset(page, '2222');
    await page.waitForTimeout(80);
    await clickPreset(page, '3333');
    await page.waitForTimeout(100);
    await page.locator('button[aria-label="Decrease S order"]').click();
    await page.waitForTimeout(140);
    await clickSolution(page, SOLUTIONS[4]);
    await page.waitForTimeout(120);
    const wrapCard = page.locator('.pqw-card[data-key="01|23"]').first();
    await wrapCard.locator('.pqw-card-id').click();
    await page.waitForTimeout(100);
    const wrapTwInput = wrapCard.locator('input[type="range"]').nth(1);
    const wrapPlayBtn = page.locator('.pqw-play-btn[data-play-id="card:01|23:tw"]');
    await setRangeValue(wrapTwInput, '0.460');
    await page.waitForTimeout(120);
    await wrapPlayBtn.click();
    await page.waitForTimeout(650); // ~0.46 + 0.65*0.16 = +0.564 -> wraps to ~ -0.436 (< 0.2)
    const wrappedTw = parseFloat(await wrapTwInput.inputValue());
    const wrapStillPressed = await wrapPlayBtn.getAttribute('aria-pressed');
    await wrapPlayBtn.click();
    await page.waitForTimeout(100);
    const afterWrapPausePressed = await wrapPlayBtn.getAttribute('aria-pressed');
    const activeAfterTwPause = await page.evaluate(() => window.__pqw?.getActiveAnim?.());

    // 4) Partition Length play loop -> animates value & canvas, pointerdown stops cleanly
    const lenKey = '03|12';
    const lenPlayBtn = page.locator(`.pqw-play-btn[data-play-id="card:${lenKey}:L"]`);
    const lenSlider3 = page.locator(`.pqw-card[data-key="${lenKey}"] input[type="range"]`).nth(0);
    const lenBefore = parseFloat(await lenSlider3.inputValue());
    const lenImg1 = await stagePng(page);
    await lenPlayBtn.scrollIntoViewIfNeeded();
    await lenPlayBtn.click();
    await page.waitForTimeout(360);
    const activeLen = await page.evaluate(() => window.__pqw?.getActiveAnim?.());
    const lenAfter = parseFloat(await lenSlider3.inputValue());
    const lenImg2 = await stagePng(page);
    const lenAnimDiff = changedFraction(lenImg1, lenImg2, 16);
    await lenSlider3.dispatchEvent('pointerdown');
    await page.waitForTimeout(100);
    const activeAfterLenPtr = await page.evaluate(() => window.__pqw?.getActiveAnim?.());
    await lenSlider3.dispatchEvent('pointerup');

    // 5) Collar Overlap play loop on Voronoi -> animates value & canvas, switching to Stratified stops hidden opt
    const ovlPlayBtn = page.locator('.pqw-play-btn[data-play-id="opt:collarOverlap"]');
    const ovlSlider = page.locator('.pqw-ctrl-row', { hasText: /Collar Overlap/i }).locator('input[type="range"]').first();
    const ovlBefore = parseFloat(await ovlSlider.inputValue());
    const ovlImg1 = await stagePng(page);
    await ovlPlayBtn.scrollIntoViewIfNeeded();
    await ovlPlayBtn.click();
    await page.waitForTimeout(360);
    const activeOvl = await page.evaluate(() => window.__pqw?.getActiveAnim?.());
    const ovlAfter = parseFloat(await ovlSlider.inputValue());
    const ovlImg2 = await stagePng(page);
    const ovlAnimDiff = changedFraction(ovlImg1, ovlImg2, 16);
    await clickSolution(page, SOLUTIONS[0]); // Stratified hides collarOverlap -> stops loop
    await page.waitForTimeout(140);
    const activeAfterHideOpt = await page.evaluate(() => window.__pqw?.getActiveAnim?.());

    // 6) 3D Tilt Angle play button re-enables and animates on Euclidean 2222 Voronoi, then pauses cleanly
    await clickPreset(page, '2222');
    await page.waitForTimeout(140);
    await clickSolution(page, SOLUTIONS[4]); // 2222 Voronoi
    await page.waitForTimeout(160);
    const tiltPlayBtn = page.locator('.pqw-play-btn[data-play-id="opt:tiltDeg"]');
    const tiltPlayDisabled2222 = await tiltPlayBtn.isDisabled();
    const tiltImg1 = await stagePng(page);
    await tiltPlayBtn.scrollIntoViewIfNeeded();
    await tiltPlayBtn.click();
    await page.waitForTimeout(360);
    const activeTilt2222 = await page.evaluate(() => window.__pqw?.getActiveAnim?.());
    const tiltImg2 = await stagePng(page);
    const tiltAnimDiff = changedFraction(tiltImg1, tiltImg2, 16);
    await tiltPlayBtn.click();
    await page.waitForTimeout(100);
    const activeAfterTiltPause = await page.evaluate(() => window.__pqw?.getActiveAnim?.());

    const playLoopsOk = playDomInfo.count === 12
      && playDomInfo.visibleCount >= 9
      && playDomInfo.nestedInLabel === 0
      && playDomInfo.tiltBtnDisabled3332
      && card2Activated === 'true' && twPlayPressed === 'true' && sweepSynced === 'true'
      && Math.abs(twAfterPlay - twBeforePlay) > 1e-3 && twAnimDiff > 0.015
      && wrappedTw < 0.2 && wrapStillPressed === 'true' && afterWrapPausePressed === 'false' && activeAfterTwPause === null
      && activeLen === `card:${lenKey}:L` && Math.abs(lenAfter - lenBefore) > 1e-4 && lenAnimDiff > 0.005 && activeAfterLenPtr === null
      && activeOvl === 'opt:collarOverlap' && Math.abs(ovlAfter - ovlBefore) > 1e-4 && ovlAnimDiff > 0.005 && activeAfterHideOpt === null
      && !tiltPlayDisabled2222 && activeTilt2222 === 'opt:tiltDeg' && tiltAnimDiff > 0.01 && activeAfterTiltPause === null;

    if (playLoopsOk) {
      record('ok', where, 'slider-play-loops', `12 play btns (${playDomInfo.visibleCount} visible, 0 in label), wrap(0.46->${wrappedTw.toFixed(3)}), twDiff=${pct(twAnimDiff)}, lenDiff=${pct(lenAnimDiff)}, ovlDiff=${pct(ovlAnimDiff)}, 2222-tiltDiff=${pct(tiltAnimDiff)}`);
    } else {
      record('FAIL', where, 'slider-play-loops', JSON.stringify({
        playDomInfo, card2Activated, twPlayPressed, sweepSynced, twBeforePlay, twAfterPlay, twAnimDiff,
        wrappedTw, wrapStillPressed, afterWrapPausePressed, activeAfterTwPause,
        activeLen, lenBefore, lenAfter, lenAnimDiff, activeAfterLenPtr,
        activeOvl, ovlBefore, ovlAfter, ovlAnimDiff, activeAfterHideOpt,
        tiltPlayDisabled2222, activeTilt2222, tiltAnimDiff, activeAfterTiltPause,
      }));
    }

    // 9g. Sequential Twist animation validation across Card 1 -> Card 2 -> Card 3 (no ping-pong fallback)
    const seqDetails = [];
    let seqAllOk = true;
    for (const sigSeq of ['2222', '3333', '3332']) {
      if (sigSeq === '3332') {
        await clickPreset(page, '3333');
        await page.waitForTimeout(100);
        await page.locator('button[aria-label="Decrease S order"]').click();
      } else {
        await clickPreset(page, sigSeq);
      }
      await page.waitForTimeout(140);
      await clickSolution(page, SOLUTIONS[4]); // Voronoi Chainmail
      await page.waitForTimeout(150);

      for (let ci = 0; ci < 3; ci++) {
        const card = page.locator('.pqw-card').nth(ci);
        const key = await card.getAttribute('data-key');
        const twPlay = page.locator(`.pqw-play-btn[data-play-id="card:${key}:tw"]`);
        const twIn = card.locator('input[type="range"]').nth(1);
        await twPlay.scrollIntoViewIfNeeded();
        await twPlay.click();

        const samples = [];
        let animState = null;
        for (let s = 0; s < 5; s++) {
          await page.waitForTimeout(95);
          samples.push(parseFloat(await twIn.inputValue()));
          animState = await page.evaluate(() => window.__pqw?.getAnimState?.());
        }
        let rev = 0;
        let forwardMoves = 0;
        for (let s = 1; s < samples.length; s++) {
          let d = samples[s] - samples[s - 1];
          if (d < -0.5) d += 1.0; // forward wrap (+0.5 -> -0.5)
          if (d > 0.002) forwardMoves++;
          else if (d < -0.002) rev++;
        }
        const okCard = !!animState && animState.continuousTw === true && rev === 0 && forwardMoves >= 2;
        if (!okCard) seqAllOk = false;
        seqDetails.push({ sig: sigSeq, key, ci, continuousTw: animState?.continuousTw, rev, forwardMoves, samples });
      }
      // Pause Card 3 cleanly
      const activeId = await page.evaluate(() => window.__pqw?.getActiveAnim?.());
      if (activeId) {
        await page.locator(`.pqw-play-btn[data-play-id="${activeId}"]`).click();
        await page.waitForTimeout(80);
      }
    }
    // Also validate on 3333 Voronoi: playing Length on Card 1 -> then playing Twist on Card 3 stays continuous wrap
    await clickPreset(page, '3333');
    await page.waitForTimeout(120);
    await clickSolution(page, SOLUTIONS[4]);
    await page.waitForTimeout(140);
    const len1Key = await page.locator('.pqw-card').nth(0).getAttribute('data-key');
    const tw3Key = await page.locator('.pqw-card').nth(2).getAttribute('data-key');
    const len1Play = page.locator(`.pqw-play-btn[data-play-id="card:${len1Key}:L"]`);
    await len1Play.scrollIntoViewIfNeeded();
    await len1Play.click();
    await page.waitForTimeout(360);
    await len1Play.click();
    await page.waitForTimeout(80);
    const tw3Play = page.locator(`.pqw-play-btn[data-play-id="card:${tw3Key}:tw"]`);
    const tw3In = page.locator(`.pqw-card[data-key="${tw3Key}"] input[type="range"]`).nth(1);
    await tw3Play.scrollIntoViewIfNeeded();
    await tw3Play.click();
    const lenTwSamples = [];
    let lenTwAnimState = null;
    for (let s = 0; s < 5; s++) {
      await page.waitForTimeout(95);
      lenTwSamples.push(parseFloat(await tw3In.inputValue()));
      lenTwAnimState = await page.evaluate(() => window.__pqw?.getAnimState?.());
    }
    let lenTwRev = 0;
    let lenTwFwd = 0;
    for (let s = 1; s < lenTwSamples.length; s++) {
      let d = lenTwSamples[s] - lenTwSamples[s - 1];
      if (d < -0.5) d += 1.0;
      if (d > 0.002) lenTwFwd++;
      else if (d < -0.002) lenTwRev++;
    }
    await tw3Play.click();
    await page.waitForTimeout(80);
    const lenToTwOk = !!lenTwAnimState && lenTwAnimState.continuousTw === true && lenTwRev === 0 && lenTwFwd >= 2;
    if (!lenToTwOk) seqAllOk = false;
    seqDetails.push({ sig: '3333-L1-to-tw3', continuousTw: lenTwAnimState?.continuousTw, rev: lenTwRev, forwardMoves: lenTwFwd, samples: lenTwSamples });

    // Validate 2222 03|12:tw relaxes L from ~1.414 strictly closer to targetL (~1.000) while staying forward-only
    await clickPreset(page, '2222');
    await page.waitForTimeout(100);
    await clickSolution(page, SOLUTIONS[4]);
    await page.waitForTimeout(120);
    const c2222Tw3 = page.locator('.pqw-card[data-key="03|12"]');
    await c2222Tw3.locator('.pqw-card-id').click();
    await page.waitForTimeout(80);
    const startL2222 = parseFloat(await c2222Tw3.locator('input[type="range"]').nth(0).inputValue());
    const play2222Tw3 = page.locator('.pqw-play-btn[data-play-id="card:03|12:tw"]');
    const in2222Tw3 = c2222Tw3.locator('input[type="range"]').nth(1);
    await play2222Tw3.scrollIntoViewIfNeeded();
    await play2222Tw3.click();
    const s2222 = [];
    let anim2222 = null;
    for (let s = 0; s < 6; s++) {
      await page.waitForTimeout(95);
      s2222.push(parseFloat(await in2222Tw3.inputValue()));
      anim2222 = await page.evaluate(() => window.__pqw?.getAnimState?.());
    }
    let rev2222 = 0, fwd2222 = 0;
    for (let s = 1; s < s2222.length; s++) {
      let d = s2222[s] - s2222[s - 1];
      if (d < -0.5) d += 1.0;
      if (d > 0.002) fwd2222++;
      else if (d < -0.002) rev2222++;
    }
    await play2222Tw3.click();
    await page.waitForTimeout(80);
    const endL2222 = anim2222?.curL ?? startL2222;
    const tgtL2222 = anim2222?.targetL ?? 1.0;
    const glide2222Ok = !!anim2222 && anim2222.continuousTw === true && rev2222 === 0 && fwd2222 >= 2
      && Math.abs(endL2222 - tgtL2222) < Math.abs(startL2222 - tgtL2222) - 0.05;
    if (!glide2222Ok) seqAllOk = false;
    seqDetails.push({ sig: '2222-glide', continuousTw: anim2222?.continuousTw, rev: rev2222, forwardMoves: fwd2222, startL: startL2222, endL: endL2222, targetL: tgtL2222 });

    // Validate 4444 after (tw1=0, tw2=0) -> 03|12:tw recovers wrapSafe glide from L > 4.9 toward ~3.05 without stalling or reversing
    await clickPreset(page, '4444');
    await page.waitForTimeout(100);
    await clickSolution(page, SOLUTIONS[4]);
    await page.waitForTimeout(120);
    const c4444_1 = page.locator('.pqw-card[data-key="01|23"]');
    await c4444_1.locator('.pqw-card-id').click();
    await page.waitForTimeout(80);
    await setRangeValue(c4444_1.locator('input[type="range"]').nth(1), '0.000');
    await page.waitForTimeout(80);
    const c4444_2 = page.locator('.pqw-card[data-key="02|13"]');
    await c4444_2.locator('.pqw-card-id').click();
    await page.waitForTimeout(80);
    await setRangeValue(c4444_2.locator('input[type="range"]').nth(1), '0.000');
    await page.waitForTimeout(80);
    const c4444_3 = page.locator('.pqw-card[data-key="03|12"]');
    await c4444_3.locator('.pqw-card-id').click();
    await page.waitForTimeout(80);
    const startL4444 = parseFloat(await c4444_3.locator('input[type="range"]').nth(0).inputValue());
    const play4444Tw3 = page.locator('.pqw-play-btn[data-play-id="card:03|12:tw"]');
    const in4444Tw3 = c4444_3.locator('input[type="range"]').nth(1);
    await play4444Tw3.scrollIntoViewIfNeeded();
    await play4444Tw3.click();
    const s4444 = [];
    let anim4444 = null;
    for (let s = 0; s < 6; s++) {
      await page.waitForTimeout(95);
      s4444.push(parseFloat(await in4444Tw3.inputValue()));
      anim4444 = await page.evaluate(() => window.__pqw?.getAnimState?.());
    }
    let rev4444 = 0, fwd4444 = 0;
    for (let s = 1; s < s4444.length; s++) {
      let d = s4444[s] - s4444[s - 1];
      if (d < -0.5) d += 1.0;
      if (d > 0.002) fwd4444++;
      else if (d < -0.002) rev4444++;
    }
    await play4444Tw3.click();
    await page.waitForTimeout(80);
    const endL4444 = anim4444?.curL ?? startL4444;
    const tgtL4444 = anim4444?.targetL ?? 3.05;
    const glide4444Ok = !!anim4444 && anim4444.continuousTw === true && rev4444 === 0 && fwd4444 >= 2
      && startL4444 > 4.9 && endL4444 < startL4444 - 0.1 && Math.abs(tgtL4444 - 3.05) < 0.25;
    if (!glide4444Ok) seqAllOk = false;
    seqDetails.push({ sig: '4444-tw0-recover-glide', continuousTw: anim4444?.continuousTw, rev: rev4444, forwardMoves: fwd4444, startL: startL4444, endL: endL4444, targetL: tgtL4444 });

    if (seqAllOk) {
      record('ok', where, 'twist-anim-sequence', `12 sequential & optimal-L glide sequences (2222, 3333, 3332 cards 1->2->3, L1->tw3, 2222-glide, 4444-recover): all continuousTw=true, 0 reversals`);
    } else {
      record('FAIL', where, 'twist-anim-sequence', JSON.stringify(seqDetails));
    }

    // 10. 60 Hz Smoothness / Zero-Skip CDP Wheel Stream Audit across all 8 configs
    const cdp = await context.newCDPSession(page);
    const configs60 = [
      { name: 'voronoi-3332-2d', sig: '3332', sol: 'voronoi-chainmail', tilt: false },
      { name: 'voronoi-2222-2d', sig: '2222', sol: 'voronoi-chainmail', tilt: false },
      { name: 'voronoi-2222-3d', sig: '2222', sol: 'voronoi-chainmail', tilt: true },
      { name: 'stratified-3332-2d', sig: '3332', sol: 'stratified', tilt: false },
      { name: 'stratified-3332-3d', sig: '3332', sol: 'stratified', tilt: true },
      { name: 'plain-cloth-3332', sig: '3332', sol: 'plain-cloth', tilt: false },
      { name: 'kagome-offset-3332', sig: '3332', sol: 'kagome-offset', tilt: false },
      { name: 'modular-fan-3332', sig: '3332', sol: 'modular-fan', tilt: false },
    ];
    for (const cfg of configs60) {
      if (cfg.sig === '3332') {
        await clickPreset(page, '3333');
        await page.waitForTimeout(80);
        await page.locator('button[aria-label="Decrease S order"]').click({ force: true });
      } else {
        await clickPreset(page, cfg.sig);
      }
      await page.waitForTimeout(120);
      await page.evaluate((id) => window.__pqw?.selectSolution?.(id), cfg.sol);
      await page.waitForTimeout(150);
      const rBtn = page.locator('button', { hasText: /3D Relief/i }).first();
      const rState = (await rBtn.getAttribute('aria-pressed')) === 'true';
      if (rState !== cfg.tilt) {
        await rBtn.click({ force: true });
        await page.waitForTimeout(440);
      }
      await page.locator('button', { hasText: /Reset View/i }).first().click({ force: true });
      await page.waitForTimeout(420);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

      await page.evaluate(() => window.scrollTo(0, 0));
      const stLoc = await stageLocator(page);
      await stLoc.scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      const box60 = await stLoc.boundingBox();
      const wx = Math.round(box60.x + box60.width * 0.5);
      const wy = Math.round(box60.y + box60.height * 0.5);
      await page.mouse.move(wx, wy);

      await page.evaluate(() => window.__pqw?.trace?.start?.());
      const t0 = performance.now();
      for (let i = 0; i < 45; i++) {
        await cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseWheel',
          x: wx,
          y: wy,
          deltaX: 6,
          deltaY: -4,
        });
        const targetMs = (i + 1) * 16.67;
        const rem = targetMs - (performance.now() - t0);
        if (rem > 1) await new Promise((r) => setTimeout(r, rem));
      }
      await page.waitForTimeout(180);
      const tr = await page.evaluate(() => window.__pqw?.trace?.stop?.());
      const s = tr?.summary || {};
      const ok60 = tr
        && s.count >= 20
        && s.totalLayoutReads === 0
        && s.maxStepRotDeg < 0.01
        && s.jsP95 < 14
        && s.drops60 === 0;
      const msg = `count=${s.count}, hz=${s.hz?.toFixed?.(1)}, jsP50=${s.jsP50?.toFixed?.(2)}ms, jsP95=${s.jsP95?.toFixed?.(2)}ms, drops60=${s.drops60}, rot=${s.maxStepRotDeg?.toFixed?.(5)}deg, layoutReads=${s.totalLayoutReads}, scales=${JSON.stringify(s.scales)}`;
      if (ok60) {
        record('ok', where, `60hz-${cfg.name}`, msg);
      } else {
        record('FAIL', where, `60hz-${cfg.name}`, msg);
      }
    }
    await cdp.detach();

    // 11. Verify docs/index.html has link to pqrs-weaves/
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

  const metaUrl = await page.evaluate(() => document.querySelector('meta[name="pqw-canonical-url"]')?.getAttribute('content') || '');
  if (metaUrl === 'https://spacesheep.dev/@yaroslavvb/pqrs-weaves') {
    record('ok', where, 'canonical-meta', metaUrl);
  } else {
    record('FAIL', where, 'canonical-meta', `got="${metaUrl}"`);
  }

  // Test hash restore on bundled file
  const hashUrl = `${pathToFileURL(path.resolve(bundleFile)).href}#k=3332&s=voronoi-chainmail&tilt=42&pal=obsidian&ov=0`;
  const hashPage = await context.newPage();
  const hashErrors = [];
  attachErrorListeners(hashPage, hashErrors);
  await hashPage.goto(hashUrl, { waitUntil: 'networkidle', timeout: 30000 });
  await hashPage.waitForSelector('canvas', { timeout: 15000 });
  await hashPage.waitForTimeout(450);
  const hashInfo = await hashPage.evaluate(() => {
    const palRow = [...document.querySelectorAll('.pqw-ctrl-row')].find((r) => /Color Palette/i.test(r.textContent || ''));
    return {
      sig: document.querySelector('.pqw-badge span')?.textContent?.trim() || '',
      sol: document.querySelector('.pqw-sol-tab[aria-selected="true"]')?.getAttribute('data-sol') || '',
      pal: palRow?.querySelector('select')?.value || '',
    };
  });
  const hashMetrics = drawnMetrics(await stagePng(hashPage));
  if (hashInfo.sig === '3332' && hashInfo.sol === 'voronoi-chainmail' && hashInfo.pal === 'obsidian' && hashMetrics.share >= 0.015 && hashErrors.length === 0) {
    record('ok', where, 'hash-restore', `3332 voronoi obsidian restored cleanly (drawn=${pct(hashMetrics.share)})`);
  } else {
    record('FAIL', where, 'hash-restore', `${JSON.stringify(hashInfo)}, drawn=${pct(hashMetrics.share)}, errs=${hashErrors.join(';')}`);
  }
  await hashPage.close();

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
      '--use-gl=angle',
      '--use-angle=metal',
      '--enable-webgl',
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
