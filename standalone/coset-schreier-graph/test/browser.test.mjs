import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLAYWRIGHT =
  process.env.PLAYWRIGHT_MJS ||
  `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { chromium } = await import(PLAYWRIGHT);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML_PATH = path.resolve(ROOT, '../../docs/coset-schreier-graph.html');
const htmlBytes = fs.readFileSync(HTML_PATH);

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(htmlBytes);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const url = `http://127.0.0.1:${port}/`;

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox'],
});

const errors = [];
try {
  // ---- Desktop 1280 x 800 ----
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#hero-notation');

  // Lattice mode is default, wide on desktop, and every lattice node renders an interactive Schreier graph
  assert.equal(await page.locator('.workspace.is-lattice').count(), 1);
  assert.equal(await page.locator('.lattice-svg').count(), 1);
  assert.equal(await page.locator('.lat-node').count(), 13);
  assert.equal(await page.locator('.lat-node .lat-sg').count(), 13);
  const latBox = await page.locator('.lattice-svg').boundingBox();
  assert.ok(latBox && latBox.width >= 900, `Lattice SVG should be large on desktop: ${latBox?.width}`);

  const initNotation = await page.textContent('#hero-notation');
  assert.equal(initNotation.trim(), '∗238/∗248[3].1');
  const beadCount = await page.locator('#schreier-box .sg-bead').count();
  assert.equal(beadCount, 3);

  const canvasNonBlank = async () =>
    page.evaluate(() => {
      const c = document.getElementById('tiling-canvas');
      if (!c || c.width === 0 || c.height === 0) return { ratio: 0, url: '' };
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonBg = 0;
      const r0 = d[0], g0 = d[1], b0 = d[2], a0 = d[3];
      for (let i = 0; i < d.length; i += 16) {
        if (Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) + Math.abs(d[i + 3] - a0) > 15) {
          nonBg++;
        }
      }
      return { ratio: nonBg / (d.length / 16), url: c.toDataURL() };
    });

  const snap1 = await canvasNonBlank();
  assert.ok(snap1.ratio > 0.05, `Initial tiling canvas non-blank ratio ${snap1.ratio}`);

  // Click bead 2 directly inside the lattice Schreier graph -> jumps to *238/*248[3].3
  await page.locator('.lat-bead[data-lat-sub="*238/*248[3]"][data-lat-bead="2"]').click();
  assert.equal((await page.textContent('#hero-notation')).trim(), '∗238/∗248[3].3');
  assert.ok(page.url().includes('p=3'), `URL hash updated: ${page.url()}`);
  const snap3 = await canvasNonBlank();
  assert.notEqual(snap3.url, snap1.url, 'Canvas changed when clicking lattice bead 2 (.1 -> .3)');
  assert.ok((await page.textContent('[data-ss-id="details-panel"]')).includes('At bead 2'));

  // Click another lattice card (e.g. a 6-color subgroup) and verify selection updates
  await page.locator('.lat-node[data-sub="*238/*2224[6]"]').click();
  assert.ok((await page.textContent('#hero-notation')).trim().startsWith('∗238/∗2224[6]'));

  // Test Lattice Zoom toggle (Fit <-> 100%)
  await page.locator('[data-lat-zoom="fit"]').click();
  assert.equal(await page.locator('.lattice-svg.is-fit').count(), 1);
  await page.locator('[data-lat-zoom="100"]').click();
  assert.equal(await page.locator('.lattice-svg.is-fit').count(), 0);

  // Step Word Walker: click bead 0 on #schreier-box first, then step
  await page.locator('#schreier-box .sg-bead[data-bead="0"]').click();
  await page.locator('.gen-chip').first().click();
  assert.notEqual((await page.textContent('#walker-word')).trim(), 'e');
  await page.locator('#btn-walk-reset').click();
  assert.equal((await page.textContent('#walker-word')).trim(), 'e');

  // Wallpaper -> *632 -> 2-gen set switcher (updates both lattice Schreier graphs and detail stage) + Word Walker
  await page.locator('.fam-tab[data-fam="wp"]').click();
  await page.locator('.grp-pill[data-group="*632"]').click();
  const s632UrlBefore = await canvasNonBlank();
  await page.locator('.lattice-tools .genset-pill[data-gs="2gen"]').click();
  assert.ok(page.url().includes('gs=2gen'), `URL hash updated with gs=2gen: ${page.url()}`);
  assert.equal(await page.locator('[data-step-gen]').count(), 2);
  const actionTxt = await page.textContent('.action-table');
  assert.ok(actionTxt.includes('6-fold turn') && actionTxt.includes('mirror'), `Generator descriptions visible: ${actionTxt}`);
  await page.locator('[data-step-gen="r"]').click();
  assert.equal((await page.textContent('#walker-word')).trim(), 'r');
  const s632UrlAfter = await canvasNonBlank();
  assert.ok(s632UrlAfter.ratio > 0.05 && s632UrlBefore.ratio > 0.05);

  // Wallpaper -> *2222 (13-col wide lattice, 29 affine collapsed vs 101 total, 0 page overflow in both Lattice & Cards)
  await page.locator('.grp-pill[data-group="*2222"]').click();
  assert.equal(await page.locator('.lat-node').count(), 29);
  assert.equal(await page.locator('.lat-node .lat-sg').count(), 29);
  const deskOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  assert.ok(deskOverflow, 'No page-level horizontal overflow on wide *2222 lattice');
  assert.ok((await canvasNonBlank()).ratio > 0.05, 'Wallpaper *2222 canvas non-blank');
  await page.locator('[data-view="cards"]').click();
  assert.equal(await page.locator('.sub-card').count(), 29);
  await page.locator('#chk-aff').uncheck();
  assert.equal(await page.locator('.sub-card').count(), 101);
  await page.locator('#chk-aff').check();
  assert.equal(await page.locator('.sub-card').count(), 29);
  await page.locator('[data-view="lattice"]').click();
  assert.equal(await page.locator('.lat-node').count(), 29);

  // Polyhedral -> *532 -> *532/3*2[5]
  await page.locator('.fam-tab[data-fam="polyhedral"]').click();
  await page.locator('.grp-pill[data-group="*532"]').click();
  await page.locator('.lat-node[data-sub="*532/3*2[5]"]').click();
  assert.equal(await page.locator('#schreier-box .sg-bead').count(), 5);
  assert.ok((await canvasNonBlank()).ratio > 0.05, 'Polyhedral *532 sphere canvas non-blank');

  // Frieze -> *22∞
  await page.locator('.fam-tab[data-fam="frieze"]').click();
  await page.locator('.grp-pill[data-group="*22∞"]').click();
  assert.ok((await canvasNonBlank()).ratio > 0.05, 'Frieze *22∞ canvas non-blank');

  // Rosette -> *6
  await page.locator('.fam-tab[data-fam="rosette"]').click();
  await page.locator('.grp-pill[data-group="*6"]').click();
  assert.ok((await canvasNonBlank()).ratio > 0.05, 'Rosette *6 canvas non-blank');

  // Hyperbolic -> 237 empty state
  await page.locator('.fam-tab[data-fam="hyperbolic"]').click();
  await page.locator('.grp-pill[data-group="237"]').click();
  assert.equal(await page.locator('.empty-state').count(), 1);

  // ---- Phone 390 x 844 ----
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  phone.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`phone console.error: ${msg.text()}`);
  });
  phone.on('pageerror', (err) => errors.push(`phone pageerror: ${err.message}`));

  await phone.goto(url, { waitUntil: 'load' });
  await phone.waitForSelector('#hero-notation');
  const phoneCheck = await phone.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const iw = window.innerWidth;
    const heroRect = document.querySelector('[data-ss-id="hero-banner"]').getBoundingClientRect();
    const sgRect = document.querySelector('#schreier-box').getBoundingClientRect();
    const tileRect = document.getElementById('tiling-canvas').getBoundingClientRect();
    const latNodes = document.querySelectorAll('.lat-node .lat-sg').length;
    return { sw, iw, heroRect, sgRect, tileRect, latNodes };
  });
  assert.ok(phoneCheck.sw <= phoneCheck.iw, `Phone no horizontal overflow in Lattice mode: ${phoneCheck.sw} <= ${phoneCheck.iw}`);
  assert.equal(phoneCheck.latNodes, 13);
  assert.ok(phoneCheck.sgRect.width > 250 && phoneCheck.sgRect.right <= phoneCheck.iw + 1);
  assert.ok(phoneCheck.tileRect.width > 250 && phoneCheck.tileRect.height > 150);

  // Also check Cards view + *632 2-gen on 390px phone viewport
  await phone.goto(`${url}#fam=wp&g=*632&sub=*632/*333[6]&p=1&gs=2gen&v=cards`, { waitUntil: 'load' });
  await phone.waitForSelector('.genset-pill[data-gs="2gen"].is-active');
  const phoneOverflow = await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  assert.ok(phoneOverflow, 'Phone no horizontal overflow on *632 2-gen Cards view');

  assert.deepEqual(errors, []);
  console.log('Browser verification passed: desktop lattice (all 5 families, clickable lattice beads, zoom, 2-gen, *2222, cards, empty state) + 390px phone layout, 0 errors.');
} finally {
  await browser.close();
  server.close();
}
