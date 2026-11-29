#!/usr/bin/env node
// verify.mjs — Automated Playwright + headless Chrome verification for PQRS Visualizations.
// Serves docs/ over an in-process HTTP server and verifies all 7 pages on desktop (1280x900)
// and mobile (390x844), saving full-window screenshots for visual inspection.

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const DOCS_DIR = path.resolve(REPO_ROOT, 'docs');
const DEFAULT_SHOTS_DIR = '/Users/solid/.gemini/antigravity/brain/15e06de3-ceb6-4874-9fda-82d84f94040f';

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
const BUDGET_MS = 1000 * Number(getFlag('--budget', '300'));

const VISUALIZERS = [
  { id: 'poincare', file: 'poincare-series.html', shot: 'poincare-3333.png', shot2222: 'poincare-2222.png' },
  { id: 'eigenmodes', file: 'eigenmodes.html', shot: 'eigenmodes-desktop.png', shot2222: 'eigenmodes-2222.png' },
  { id: 'escher', file: 'escher-tiles.html', shot: 'escher-desktop.png', shot2222: 'escher-2222.png' },
  { id: 'weave', file: 'geodesic-weave.html', shot: 'weave-desktop.png', shot2222: 'weave-2222.png' },
  { id: 'pde', file: 'orbifold-pde.html', shot: 'pde-desktop.png', shot2222: 'pde-2222.png' },
  { id: 'foliation', file: 'quadratic-foliation.html', shot: 'foliation-desktop.png', shot2222: 'foliation-2222.png' },
];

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

// ---- Helpers ----
function parseNum(text) {
  const cleaned = String(text).replace(/−/g, '-').replace(/[^0-9.+\-eE]/g, ' ').trim();
  if (!cleaned) return NaN;
  const val = parseFloat(cleaned);
  return Number.isFinite(val) ? val : NaN;
}

async function saveWindowShot(page, filename) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const fullPath = path.join(SHOTS_DIR, filename);
  await page.screenshot({ path: fullPath, fullPage: false, timeout: 15000 });
  return fullPath;
}

async function stagePng(page) {
  const buf = await page.locator('.pqv-stage').first().screenshot({ timeout: 15000 });
  return decodePng(buf);
}

async function readCards(page) {
  return page.evaluate(() => {
    return [...document.querySelectorAll('.pqv-card')].map((c) => ({
      key: c.dataset.key || '',
      active: c.dataset.active === 'true',
      texts: [...c.querySelectorAll('.pqv-sval')].map((o) => o.textContent.trim()),
      sliders: [...c.querySelectorAll('input[type="range"]')].map((r) => ({
        value: Number(r.value),
        min: Number(r.min),
        max: Number(r.max),
      })),
    }));
  });
}

function cardNumbers(card) {
  return card.texts.map(parseNum);
}

function cardsEqual(a, b) {
  const na = cardNumbers(a), nb = cardNumbers(b);
  return na.length === nb.length && na.every((v, i) => Math.abs(v - nb[i]) < 1e-6);
}

async function dragSlider(page, locator, frac = 0) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('Slider boundingBox unavailable');
  const r = await locator.evaluate((el) => ({
    value: Number(el.value),
    min: Number(el.min),
    max: Number(el.max),
  }));
  const span = (r.max - r.min) || 1;
  const at = (r.value - r.min) / span;
  const by = frac !== 0 ? frac : (at < 0.5 ? 0.22 : -0.22);
  const thumb = Math.min(24, box.height);
  const run = Math.max(10, box.width - thumb);
  const x0 = box.x + thumb / 2 + Math.max(0, Math.min(1, at)) * run;
  const x1 = Math.max(box.x + 4, Math.min(box.x + box.width - 4, x0 + by * run));
  const y = box.y + box.height / 2;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(x0 + ((x1 - x0) * i) / 10, y);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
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
        'header nav a', '.hub-card a', '.card-link',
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
          if (r.height < 43.5 || (el.classList.contains('pqv-step-btn') && r.width < 43.5)) {
            bad.push({
              tag: el.tagName.toLowerCase(),
              cls: el.className,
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
      record('ok', where, 'tap-targets', 'all interactive buttons/steppers/links >= 44px');
    } else {
      record('FAIL', where, 'tap-targets', `targets < 44px: ${JSON.stringify(smallTargets.slice(0, 6))}`);
    }
  }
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

// ---- Hub & Site Nav Verification ----
async function verifyHub(context, baseUrl, vp) {
  const where = `hub-${vp.name}`;
  const page = await context.newPage();
  const errors = [];
  attachErrorListeners(page, errors);

  await page.goto(`${baseUrl}/pqrs-visualizations/index.html`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForTimeout(300);

  const linkCheck = await page.evaluate((expectedFiles) => {
    const anchors = [...document.querySelectorAll('a[href]')];
    const hrefs = anchors.map((a) => ({
      raw: a.getAttribute('href'),
      resolved: a.href,
      text: a.textContent.trim(),
    }));
    const missing = expectedFiles.filter((f) => !hrefs.some((h) => h.raw && h.raw.includes(f)));
    const navAnchors = hrefs.filter((h) => h.raw && !h.raw.startsWith('#') && !h.raw.startsWith('http'));
    return { title: document.title, h1: document.querySelector('h1')?.textContent?.trim() || '', missing, navAnchors };
  }, VISUALIZERS.map((v) => v.file));

  if (linkCheck.missing.length === 0) {
    record('ok', where, 'viz-links', `all 6 visualizer links present (title="${linkCheck.title}")`);
  } else {
    record('FAIL', where, 'viz-links', `missing links: ${linkCheck.missing.join(', ')}`);
  }

  // Verify every relative link resolves with HTTP 200
  const broken = [];
  const checkedUrls = new Set();
  for (const a of linkCheck.navAnchors) {
    if (checkedUrls.has(a.resolved)) continue;
    checkedUrls.add(a.resolved);
    const resp = await page.request.get(a.resolved);
    if (resp.status() !== 200) broken.push(`${a.raw} -> ${resp.status()}`);
  }
  if (broken.length === 0 && checkedUrls.size >= 6) {
    record('ok', where, 'links-200', `all ${checkedUrls.size} internal links returned HTTP 200`);
  } else {
    record('FAIL', where, 'links-200', broken.length ? broken.join('; ') : `only ${checkedUrls.size} links checked`);
  }

  // Also check docs/index.html and docs/pqrs.html nav link on desktop
  if (!vp.mobile) {
    for (const docPage of ['index.html', 'pqrs.html']) {
      const checkPage = await context.newPage();
      const docErrors = [];
      attachErrorListeners(checkPage, docErrors);
      await checkPage.goto(`${baseUrl}/${docPage}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await checkPage.waitForTimeout(250);
      const hasHubNav = await checkPage.evaluate(() => {
        const navLinks = [...document.querySelectorAll('header nav a, nav a')];
        return navLinks.some((a) => (a.getAttribute('href') || '').includes('pqrs-visualizations'));
      });
      if (hasHubNav && docErrors.length === 0) {
        record('ok', where, `nav-${docPage}`, 'header nav links to pqrs-visualizations/ with 0 errors');
      } else {
        record('FAIL', where, `nav-${docPage}`, `hasHubNav=${hasHubNav}, errors=${docErrors.join('; ')}`);
      }
      await checkPage.close();
    }
  }

  await checkLayout(page, where, vp.mobile);
  await saveWindowShot(page, vp.mobile ? 'hub-mobile.png' : 'hub-desktop.png');

  if (errors.length === 0) {
    record('ok', where, 'errors', '0 console/page/HTTP errors');
  } else {
    record('FAIL', where, 'errors', errors.join(' | '));
  }
  await page.close();
}

// ---- Individual Visualizer Verification ----
async function verifyVisualizer(context, baseUrl, viz, vp) {
  const where = `${viz.id}-${vp.name}`;
  const page = await context.newPage();
  const errors = [];
  attachErrorListeners(page, errors);

  await page.goto(`${baseUrl}/pqrs-visualizations/${viz.file}`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.pqv-stage canvas', { timeout: 15000 });
  await page.waitForSelector('.pqv-card', { timeout: 15000 });
  await page.waitForTimeout(550);

  // 1. Boot at 2222 with non-blank multi-color canvas
  const bootInfo = await page.evaluate(() => ({
    badge: document.querySelector('.pqv-badge')?.textContent?.trim() || '',
    steppers: [...document.querySelectorAll('.pqv-step-val')].map((s) => s.textContent.trim()),
    cardCount: document.querySelectorAll('.pqv-card').length,
  }));
  const img2222 = await stagePng(page);
  const draw2222 = drawnMetrics(img2222);
  const bootOk = bootInfo.badge.includes('2222')
    && bootInfo.steppers.join('') === '2222'
    && bootInfo.cardCount === 3
    && draw2222.share >= 0.015
    && draw2222.colours >= 5;
  if (bootOk) {
    record('ok', where, 'boot-2222', `badge="${bootInfo.badge}", drawn=${pct(draw2222.share)} in ${draw2222.colours} bins`);
  } else {
    record('FAIL', where, 'boot-2222', `badge="${bootInfo.badge}", steppers=${bootInfo.steppers.join('')}, drawn=${pct(draw2222.share)} in ${draw2222.colours} bins`);
  }
  if (!vp.mobile && viz.shot2222) {
    await saveWindowShot(page, viz.shot2222);
  }

  // 2. Layout & mobile tap targets at 2222
  await checkLayout(page, where, vp.mobile);

  // 3. Step P/Q/R/S `+` buttons: 2222 -> 2223 -> 3333
  await page.locator('button[aria-label="Increase S order"]').click();
  await page.waitForTimeout(450);
  const step2223 = await page.evaluate(() => ({
    badge: document.querySelector('.pqv-badge')?.textContent?.trim() || '',
    steppers: [...document.querySelectorAll('.pqv-step-val')].map((s) => s.textContent.trim()),
  }));
  const img2223 = await stagePng(page);
  const draw2223 = drawnMetrics(img2223);
  const diff2223 = changedFraction(img2222, img2223);
  if (step2223.steppers.join('') === '2223' && draw2223.share >= 0.015 && diff2223 > 0.005) {
    record('ok', where, 'step-2223', `badge="${step2223.badge}", canvas changed ${pct(diff2223)}`);
  } else {
    record('FAIL', where, 'step-2223', `steppers=${step2223.steppers.join('')}, drawn=${pct(draw2223.share)}, diff=${pct(diff2223)}`);
  }

  for (const feat of ['P', 'Q', 'R']) {
    await page.locator(`button[aria-label="Increase ${feat} order"]`).click();
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(550);
  const step3333 = await page.evaluate(() => ({
    badge: document.querySelector('.pqv-badge')?.textContent?.trim() || '',
    steppers: [...document.querySelectorAll('.pqv-step-val')].map((s) => s.textContent.trim()),
  }));
  const img3333 = await stagePng(page);
  const draw3333 = drawnMetrics(img3333);
  const diff3333 = changedFraction(img2223, img3333);
  if (step3333.steppers.join('') === '3333' && draw3333.share >= 0.015 && diff3333 > 0.005) {
    record('ok', where, 'step-3333', `badge="${step3333.badge}", drawn=${pct(draw3333.share)} in ${draw3333.colours} bins, canvas changed ${pct(diff3333)}`);
  } else {
    record('FAIL', where, 'step-3333', `steppers=${step3333.steppers.join('')}, drawn=${pct(draw3333.share)}, diff=${pct(diff3333)}`);
  }

  // Save desktop 3333 screenshot (and mobile sample for poincare)
  if (!vp.mobile && viz.shot) {
    await saveWindowShot(page, viz.shot);
  }
  if (vp.mobile && viz.id === 'poincare') {
    await saveWindowShot(page, 'mobile-sample.png');
  }

  // 4. Drag Length & Twist on each of the 3 partition cards (in 3333)
  for (let cardIdx = 0; cardIdx < 3; cardIdx++) {
    for (const [sliderIdx, paramName] of [[0, 'length'], [1, 'twist']]) {
      const beforeCards = await readCards(page);
      const beforeShot = await stagePng(page);
      const cardLoc = page.locator('.pqv-card').nth(cardIdx);
      const sliderLoc = cardLoc.locator('input[type="range"]').nth(sliderIdx);

      await dragSlider(page, sliderLoc, 0);
      await page.waitForTimeout(300);
      let afterCards = await readCards(page);
      if (cardsEqual(beforeCards[cardIdx], afterCards[cardIdx])) {
        await sliderLoc.focus();
        for (let k = 0; k < 25; k++) await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(300);
        afterCards = await readCards(page);
      }

      const afterShot = await stagePng(page);
      const diff = changedFraction(beforeShot, afterShot);

      const allFinite = afterCards.every((c) => cardNumbers(c).every((v) => Number.isFinite(v)));
      const selfMoved = !cardsEqual(beforeCards[cardIdx], afterCards[cardIdx]);
      const othersMoved = afterCards.filter((c, idx) => idx !== cardIdx && !cardsEqual(beforeCards[idx], c)).length;
      const activeRight = afterCards[cardIdx].active && afterCards.filter((c) => c.active).length === 1;

      const problems = [];
      if (!allFinite) problems.push('NaN/non-finite readout');
      if (!activeRight) problems.push(`card ${cardIdx} not uniquely active`);
      if (!selfMoved) problems.push('own readout did not change');
      if (othersMoved < 2) problems.push(`only ${othersMoved}/2 other cards updated`);
      if (diff <= 0.002) problems.push(`canvas pixels unchanged (${pct(diff)})`);

      if (problems.length === 0) {
        record('ok', where, `card-${cardIdx}-${paramName}`, `${beforeCards[cardIdx].key}: both others updated, canvas ${pct(diff)}`);
      } else {
        record('FAIL', where, `card-${cardIdx}-${paramName}`, `${beforeCards[cardIdx].key}: ${problems.join('; ')}`);
      }
    }
  }

  // 5. Anti-lopsided clamp test: push card 0 Length to min and verify finite & drawn
  const len0 = page.locator('.pqv-card').nth(0).locator('input[type="range"]').nth(0);
  await dragSlider(page, len0, -0.95);
  await page.waitForTimeout(250);
  const clampedCards = await readCards(page);
  const clampedDrawn = drawnMetrics(await stagePng(page));
  const clampedOk = clampedCards.every((c) => cardNumbers(c).every((v) => Number.isFinite(v))) && clampedDrawn.share >= 0.015;
  if (clampedOk) {
    record('ok', where, 'anti-lopsided-clamp', `all readouts finite, canvas drawn ${pct(clampedDrawn.share)}`);
  } else {
    record('FAIL', where, 'anti-lopsided-clamp', `finite=${clampedCards.map((c) => c.texts.join('/')).join(' | ')}, drawn=${pct(clampedDrawn.share)}`);
  }

  // Reset to clean 3333 via preset chip before artistic checks
  await page.locator('.pqv-chip[data-sig="3333"]').click();
  await page.waitForTimeout(350);

  // 6. Artistic controls change canvas pixels
  const artBefore = await stagePng(page);
  let artTested = 0;
  let artChanges = 0;

  // Test a select or segmented control
  const selectCount = await page.locator('.pqv-art-select').count();
  const segCount = await page.locator('.pqv-art-seg').count();
  if (segCount > 0) {
    const seg = page.locator('.pqv-art-seg').first();
    const altBtn = seg.locator('button.pqv-chip[aria-pressed="false"]').first();
    if (await altBtn.count()) {
      await altBtn.scrollIntoViewIfNeeded();
      await altBtn.click();
      await page.waitForTimeout(300);
      artTested++;
      const d = changedFraction(artBefore, await stagePng(page));
      if (d > 0.002) artChanges++;
    }
  } else if (selectCount > 0) {
    const sel = page.locator('.pqv-art-select').first();
    await sel.scrollIntoViewIfNeeded();
    const curVal = await sel.inputValue();
    const nextVal = await sel.evaluate((el, cur) => {
      const opt = [...el.options].find((o) => o.value !== cur);
      return opt ? opt.value : cur;
    }, curVal);
    await sel.selectOption(nextVal);
    await page.waitForTimeout(300);
    artTested++;
    const d = changedFraction(artBefore, await stagePng(page));
    if (d > 0.002) artChanges++;
  }

  // Test an artistic slider
  const artSliders = page.locator('.pqv-art-slider');
  const sliderCount = await artSliders.count();
  if (sliderCount > 0) {
    const preSlider = await stagePng(page);
    const s = artSliders.nth(Math.min(1, sliderCount - 1));
    await dragSlider(page, s, 0);
    await page.waitForTimeout(300);
    artTested++;
    const d = changedFraction(preSlider, await stagePng(page));
    if (d > 0.002) artChanges++;
  }

  // Test last select (often Color Palette) if there are multiple selects
  if (selectCount > 1) {
    const prePal = await stagePng(page);
    const pal = page.locator('.pqv-art-select').last();
    await pal.scrollIntoViewIfNeeded();
    const curVal = await pal.inputValue();
    const nextVal = await pal.evaluate((el, cur) => {
      const opt = [...el.options].find((o) => o.value !== cur);
      return opt ? opt.value : cur;
    }, curVal);
    await pal.selectOption(nextVal);
    await page.waitForTimeout(300);
    artTested++;
    const d = changedFraction(prePal, await stagePng(page));
    if (d > 0.002) artChanges++;
  }

  if (artTested >= 2 && artChanges === artTested) {
    record('ok', where, 'artistic-controls', `${artChanges}/${artTested} artistic controls visibly changed canvas`);
  } else {
    record('FAIL', where, 'artistic-controls', `only ${artChanges}/${artTested} artistic controls changed canvas`);
  }

  if (errors.length === 0) {
    record('ok', where, 'errors', '0 console/page/HTTP errors');
  } else {
    record('FAIL', where, 'errors', errors.join(' | '));
  }

  await page.close();
}

// ---- Flip-Stillness Regression Suite (Wave C) ----
async function captureLayerPngs(page) {
  await page.evaluate(() => {
    const ov = document.querySelector('.pqv-overlay-canvas');
    const hint = document.querySelector('.pqv-hint');
    if (ov) ov.style.visibility = 'hidden';
    if (hint) hint.style.visibility = 'hidden';
  });
  const baseBuf = await page.locator('.pqv-stage').first().screenshot({ timeout: 15000 });
  await page.evaluate(() => {
    const base = document.querySelector('.pqv-base-canvas');
    const ov = document.querySelector('.pqv-overlay-canvas');
    if (base) base.style.visibility = 'hidden';
    if (ov) ov.style.visibility = 'visible';
  });
  const ovBuf = await page.locator('.pqv-stage').first().screenshot({ timeout: 15000 });
  await page.evaluate(() => {
    const base = document.querySelector('.pqv-base-canvas');
    const ov = document.querySelector('.pqv-overlay-canvas');
    const hint = document.querySelector('.pqv-hint');
    if (base) base.style.visibility = '';
    if (ov) ov.style.visibility = '';
    if (hint) hint.style.visibility = '';
  });
  return { base: decodePng(baseBuf), overlay: decodePng(ovBuf) };
}

async function setRangeValue(locator, valueStr) {
  await locator.scrollIntoViewIfNeeded();
  await locator.evaluate((el, v) => {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, valueStr);
}

async function clickThumbWithoutMoving(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('Slider boundingBox unavailable');
  const r = await locator.evaluate((el) => ({
    value: Number(el.value),
    min: Number(el.min),
    max: Number(el.max),
  }));
  const at = (r.value - r.min) / ((r.max - r.min) || 1);
  const thumb = 18;
  const run = Math.max(1, box.width - thumb);
  const x = box.x + thumb / 2 + Math.max(0, Math.min(1, at)) * run;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(60);
  await page.mouse.up();
  await page.mouse.move(2, 2);
}

async function verifyFlipStillness(context, baseUrl, viz, sigs) {
  const page = await context.newPage();
  const errors = [];
  attachErrorListeners(page, errors);

  await page.goto(`${baseUrl}/pqrs-visualizations/${viz.file}`, { waitUntil: 'networkidle', timeout: 30000 });
  await page.waitForSelector('.pqv-stage canvas', { timeout: 15000 });
  await page.waitForSelector('.pqv-card', { timeout: 15000 });
  await page.waitForTimeout(500);

  // Pause PDE animation on orbifold-pde.html before comparing frames
  const playToggle = page.locator('.pqv-art-toggle', { hasText: /Play/i }).first();
  if (await playToggle.count()) {
    const checked = await playToggle.getAttribute('aria-checked');
    if (checked === 'true') {
      await playToggle.click();
      await page.waitForTimeout(200);
    }
  }

  for (const sig of sigs) {
    const where = `${viz.id}-stillness-${sig}`;
    await page.locator(`.pqv-chip[data-sig="${sig}"]`).click();
    await page.waitForTimeout(350);

    // Ensure Overlay is ON so we test overlay stillness too
    const ovBtn = page.locator('.pqv-tool-btns button', { hasText: 'Overlay' }).first();
    if ((await ovBtn.getAttribute('aria-pressed')) !== 'true') {
      await ovBtn.click();
      await page.waitForTimeout(150);
    }

    // 1. Set card 1 (PQ|RS) twist to 0.12
    const tw0 = page.locator('.pqv-card').nth(0).locator('input[type="range"]').nth(1);
    await setRangeValue(tw0, '0.120');
    await page.waitForTimeout(300);

    // 2. Click / pointerdown+pointerup on card 2 (PR|QS) twist slider WITHOUT changing value -> 0.00% diff
    const beforeTouchCards = await readCards(page);
    const beforeTouch = await captureLayerPngs(page);
    const tw1 = page.locator('.pqv-card').nth(1).locator('input[type="range"]').nth(1);
    await clickThumbWithoutMoving(page, tw1);
    await page.waitForTimeout(250);
    const afterTouchCards = await readCards(page);
    const afterTouch = await captureLayerPngs(page);

    const touchBaseDiff = changedFraction(beforeTouch.base, afterTouch.base, 1);
    const touchOvDiff = changedFraction(beforeTouch.overlay, afterTouch.overlay, 1);
    const touchValSame = cardsEqual(beforeTouchCards[1], afterTouchCards[1]);

    if (touchValSame && touchBaseDiff === 0 && touchOvDiff === 0) {
      record('ok', where, 'touch-no-change', 'base=0.00%, overlay=0.00%');
    } else {
      record(
        'FAIL',
        where,
        'touch-no-change',
        `valSame=${touchValSame}, base=${pct(touchBaseDiff)}, overlay=${pct(touchOvDiff)}`
      );
    }

    // 3. Switch card 1 -> card 2 -> card 3 with tiny +0.001 twist nudges
    //    Compare against a same-card +0.002 twist nudge baseline (isolating flip jump from physical shear):
    //    assert excess jump < 3.5% on base canvas and < 1.5% on overlay canvas.
    let prev = afterTouch;
    const transitions = [
      [0, 1, 'C1->C2'],
      [1, 2, 'C2->C3'],
    ];
    for (const [fromIdx, toIdx, label] of transitions) {
      const cardsNow = await readCards(page);
      const sl = cardsNow[toIdx].sliders[1];
      const stepDir = sl.value + 0.003 <= sl.max ? 1 : -1;
      const nextTw = sl.value + stepDir * 0.001;
      const targetLoc = page.locator('.pqv-card').nth(toIdx).locator('input[type="range"]').nth(1);
      await setRangeValue(targetLoc, nextTw.toFixed(3));
      await page.waitForTimeout(300);

      const cardsNext = await readCards(page);
      const cur = await captureLayerPngs(page);
      const flipBase = changedFraction(prev.base, cur.base, 8);
      const flipOv = changedFraction(prev.overlay, cur.overlay, 8);
      const switched = cardsNext[toIdx].active && !cardsNext[fromIdx].active;

      // Same-card +0.002 nudge (no flip) to measure physical twist shear alone
      const sameTw = nextTw + stepDir * 0.002;
      await setRangeValue(targetLoc, sameTw.toFixed(3));
      await page.waitForTimeout(300);
      const afterSame = await captureLayerPngs(page);
      const sameBase = changedFraction(cur.base, afterSame.base, 8);
      const sameOv = changedFraction(cur.overlay, afterSame.overlay, 8);

      const excessBase = flipBase - sameBase;
      const excessOv = flipOv - sameOv;

      if (switched && excessBase < 0.035 && excessOv < 0.015) {
        record(
          'ok',
          where,
          `flip-${label}`,
          `flip=(${pct(flipBase)}, ${pct(flipOv)}), same2=(${pct(sameBase)}, ${pct(sameOv)}), excess=(${pct(excessBase)} < 3.5%, ${pct(excessOv)} < 1.5%)`
        );
      } else {
        record(
          'FAIL',
          where,
          `flip-${label}`,
          `switched=${switched}, flip=(${pct(flipBase)}, ${pct(flipOv)}), same2=(${pct(sameBase)}, ${pct(sameOv)}), excess=(${pct(excessBase)}, ${pct(excessOv)})`
        );
      }
      prev = afterSame;
    }
  }

  if (errors.length === 0) {
    record('ok', `${viz.id}-stillness`, 'errors', '0 console/page/HTTP errors');
  } else {
    record('FAIL', `${viz.id}-stillness`, 'errors', errors.join(' | '));
  }
  await page.close();
}

// ---- Escher Twist=0 Continuity Regression Check ----
async function verifyEscherTwistContinuity(context, baseUrl) {
  for (const [modeIdx, modeName] of [[0, 'voronoi'], [1, 'tetra']]) {
    const where = `escher-tw0-${modeName}`;
    const page = await context.newPage();
    const errors = [];
    attachErrorListeners(page, errors);

    await page.goto(
      `${baseUrl}/pqrs-visualizations/escher-tiles.html#k=3222&m=0123&l=1.510&tw=-0.005`,
      { waitUntil: 'networkidle', timeout: 30000 }
    );
    await page.waitForSelector('.pqv-stage canvas', { timeout: 15000 });
    await page.waitForSelector('.pqv-card', { timeout: 15000 });
    await page.waitForTimeout(350);

    const modeBtn = page.locator('.pqv-art-seg[aria-label="Tiling Mode"] button').nth(modeIdx);
    if ((await modeBtn.getAttribute('aria-pressed')) !== 'true') {
      await modeBtn.click();
      await page.waitForTimeout(350);
    }

    const tw0 = page.locator('.pqv-card').nth(0).locator('input[type="range"]').nth(1);
    const imgNeg = (await captureLayerPngs(page)).base;

    await setRangeValue(tw0, '0.005');
    await page.waitForTimeout(350);
    const imgPos = (await captureLayerPngs(page)).base;

    await setRangeValue(tw0, '0.015');
    await page.waitForTimeout(350);
    const imgNext = (await captureLayerPngs(page)).base;

    const crossZero = changedFraction(imgNeg, imgPos, 8);
    const sameSide = changedFraction(imgPos, imgNext, 8);

    if (crossZero <= sameSide + 0.06 && errors.length === 0) {
      record(
        'ok',
        where,
        'twist-0-continuity',
        `cross(-0.005->+0.005)=${pct(crossZero)} <= same(+0.005->+0.015)+6% (${pct(sameSide + 0.06)})`
      );
    } else {
      record(
        'FAIL',
        where,
        'twist-0-continuity',
        `crossZero=${pct(crossZero)}, sameSide=${pct(sameSide)}, errors=${errors.join('; ') || 'none'}`
      );
    }
    await page.close();
  }
}

// ---- Main ----
const { server, baseUrl } = await startStaticServer(DOCS_DIR);
const { chromium } = await import(pathToFileURL(PW_PATH).href);
const browser = await chromium.launch({
  executablePath: CHROME_PATH,
  headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-webgl'],
});

const watchdog = setTimeout(async () => {
  record('FAIL', 'runner', 'timeout', `exceeded ${BUDGET_MS / 1000}s budget`);
  try { await browser.close(); } catch {}
  try { server.close(); } catch {}
  process.exit(1);
}, BUDGET_MS);

try {
  console.log(`Serving ${DOCS_DIR} at ${baseUrl}`);
  console.log(`Saving screenshots to ${SHOTS_DIR}`);

  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
      isMobile: vp.mobile,
      hasTouch: vp.mobile,
    });
    await verifyHub(ctx, baseUrl, vp);
    for (const viz of VISUALIZERS) {
      await verifyVisualizer(ctx, baseUrl, viz, vp);
    }
    if (!vp.mobile) {
      for (const viz of VISUALIZERS) {
        await verifyFlipStillness(ctx, baseUrl, viz, ['2222', '3333', '2345']);
      }
      await verifyEscherTwistContinuity(ctx, baseUrl);
    }
    await ctx.close();
  }
} finally {
  clearTimeout(watchdog);
  await browser.close();
  server.close();
}

console.log(`\nSUMMARY: ${tally.ok} passed, ${tally.FAIL} failed.`);
if (tally.FAIL > 0) {
  console.error('FAILURES:\n' + failures.map((f) => '  - ' + f).join('\n'));
  process.exit(1);
}
