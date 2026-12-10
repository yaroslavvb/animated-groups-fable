import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLAYWRIGHT =
  process.env.PLAYWRIGHT_MJS ||
  `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME =
  process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { chromium } = await import(PLAYWRIGHT);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML_PATH = path.resolve(ROOT, '../../docs/reducible-generators.html');
const htmlBytes = fs.readFileSync(HTML_PATH);

const SHOT_DIR = process.env.SHOT_DIR || '';

const EXPECTED_GROUP_IDS = [
  '*632', '*532', '*432', '*332', '*225', '*223', '*237', '*238', '*245', '*552', '*23i',
  '*433', '*335', '2*32',
  '23*', '2223', '2225',
  '*2223', '*2225', '*2233',
];

const STEPPER_TEST_IDS = ['*632', '*238', '2223', '23*', '*23i', '*225', '*2223'];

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

async function waitFrames(page, count = 2) {
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let left = n;
        const tick = () => {
          left -= 1;
          if (left <= 0) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    count,
  );
}

async function inspectCanvases(page) {
  return page.evaluate(() => {
    const inspect = (id) => {
      const c = document.getElementById(id);
      if (!c) return { exists: false, nonBgCount: 0, ratio: 0, width: 0, height: 0, url: '' };
      const rect = c.getBoundingClientRect();
      if (c.width === 0 || c.height === 0 || rect.width === 0 || rect.height === 0) {
        return {
          exists: true,
          nonBgCount: 0,
          ratio: 0,
          width: rect.width,
          height: rect.height,
          url: '',
        };
      }
      const ctx = c.getContext('2d');
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      // Sample background from top-left pixel
      const r0 = d[0];
      const g0 = d[1];
      const b0 = d[2];
      const a0 = d[3];
      let nonBg = 0;
      let totalSamples = 0;
      for (let i = 0; i < d.length; i += 16) {
        totalSamples += 1;
        const diff =
          Math.abs(d[i] - r0) +
          Math.abs(d[i + 1] - g0) +
          Math.abs(d[i + 2] - b0) +
          Math.abs(d[i + 3] - a0);
        if (diff > 14) nonBg += 1;
      }
      return {
        exists: true,
        nonBgCount: nonBg,
        ratio: totalSamples > 0 ? nonBg / totalSamples : 0,
        width: rect.width,
        height: rect.height,
        url: c.toDataURL(),
      };
    };
    return { orig: inspect('canvas-orig'), red: inspect('canvas-red') };
  });
}

async function maybeShot(page, name) {
  if (!SHOT_DIR) return;
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const outPath = path.join(SHOT_DIR, name);
  await page.screenshot({ path: outPath, fullPage: true });
  console.log(`saved screenshot: ${outPath}`);
}

try {
  // ---- 1. Desktop 1280 x 800: Default load (#g=*632 / default) ----
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#canvas-orig');
  await waitFrames(page, 3);

  const activeDefaultId = await page.getAttribute('.group-chip.is-active', 'data-group-id');
  assert.equal(activeDefaultId, '*632', `Expected default active group *632, got ${activeDefaultId}`);
  const heroSig = (await page.textContent('.group-sig-hero')).trim();
  assert.equal(heroSig, '∗632');

  const defaultCanvases = await inspectCanvases(page);
  assert.ok(defaultCanvases.orig.nonBgCount > 250 && defaultCanvases.orig.ratio > 0.03,
    `Default left canvas non-blank: ${JSON.stringify({ n: defaultCanvases.orig.nonBgCount, r: defaultCanvases.orig.ratio })}`);
  assert.ok(defaultCanvases.red.nonBgCount > 250 && defaultCanvases.red.ratio > 0.03,
    `Default right canvas non-blank: ${JSON.stringify({ n: defaultCanvases.red.nonBgCount, r: defaultCanvases.red.ratio })}`);

  // Verify default multi-step recovery is active so trace is visible
  const defaultCounter = (await page.textContent('.step-counter')).trim();
  assert.match(defaultCounter, /^Step [1-9]\d* \/ [1-9]\d*$/, `Default *632 active trace: ${defaultCounter}`);
  await maybeShot(page, 'desktop-632.png');

  // Verify explicit #g=*632 URL load too
  await page.goto(`${url}#g=*632`, { waitUntil: 'load' });
  await page.waitForSelector('.group-chip.is-active[data-group-id="*632"]');
  await waitFrames(page, 2);

  // ---- 2. ALL 20 GROUPS matrix ----
  const chipIds = await page.locator('.group-chip[data-group-id]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-group-id')),
  );
  assert.deepEqual(chipIds, EXPECTED_GROUP_IDS, 'All 20 expected group buttons present in order');

  for (const id of EXPECTED_GROUP_IDS) {
    const btn = page.locator(`.group-chip[data-group-id="${id}"]`);
    await btn.click();
    await waitFrames(page, 2);

    const isActive = await btn.evaluate((el) => el.classList.contains('is-active'));
    assert.ok(isActive, `Group button ${id} became active`);

    const recCount = await page.locator('#stepper-panel .recovery-tab').count();
    assert.ok(recCount >= 3, `Group ${id} shows >= 3 recovery tabs (got ${recCount})`);

    const proofBadge = await page.locator('#group-info-bar .meta-pill.is-proof').textContent();
    assert.ok(proofBadge && proofBadge.includes('Proof ✓'), `Group ${id} proof badge valid: ${proofBadge}`);

    const c = await inspectCanvases(page);
    assert.ok(c.orig.width > 200 && c.orig.height > 200, `${id} left canvas nonzero bbox ${c.orig.width}x${c.orig.height}`);
    assert.ok(c.red.width > 200 && c.red.height > 200, `${id} right canvas nonzero bbox ${c.red.width}x${c.red.height}`);
    assert.ok(c.orig.nonBgCount > 200 && c.orig.ratio > 0.02, `${id} left canvas non-blank (ratio=${c.orig.ratio.toFixed(4)})`);
    assert.ok(c.red.nonBgCount > 200 && c.red.ratio > 0.02, `${id} right canvas non-blank (ratio=${c.red.ratio.toFixed(4)})`);

    if (id === '*238') {
      await maybeShot(page, 'desktop-hyperbolic-238.png');
    }
    if (id === '*532') {
      await maybeShot(page, 'desktop-spherical-532.png');
    }
  }

  // ---- 3. Interactive reconstruction stepper on 7 representative groups ----
  for (const id of STEPPER_TEST_IDS) {
    await page.locator(`.group-chip[data-group-id="${id}"]`).click();
    await waitFrames(page, 2);

    // Select a synthesized recovery tab (prefer multi-step if available)
    const synthTabs = page.locator('#stepper-panel .recovery-tab').filter({ hasText: 'Synthesized' });
    const synthCount = await synthTabs.count();
    assert.ok(synthCount >= 1, `${id} has at least 1 synthesized recovery tab`);
    await synthTabs.first().click();
    await waitFrames(page, 2);

    const endCounter = (await page.textContent('.step-counter')).trim();
    const m = endCounter.match(/^Step (\d+) \/ (\d+)$/);
    assert.ok(m, `${id} valid step counter: ${endCounter}`);
    const totalSteps = Number(m[2]);
    assert.ok(totalSteps >= 1, `${id} synthesized recovery has >= 1 step (got ${totalSteps})`);
    assert.equal(Number(m[1]), totalSteps, `${id} selecting tab starts at final step ${totalSteps}`);

    const snapEnd = (await inspectCanvases(page)).red.url;

    // Reset -> Step 0 / N
    await page.locator('#btn-reset').click();
    await waitFrames(page, 2);
    assert.equal((await page.textContent('.step-counter')).trim(), `Step 0 / ${totalSteps}`);
    const snap0 = (await inspectCanvases(page)).red.url;
    assert.notEqual(snap0, snapEnd, `${id} right canvas redraws on Reset (0 vs ${totalSteps})`);

    // Next -> Step 1 / N
    await page.locator('#btn-next').click();
    await waitFrames(page, 2);
    assert.equal((await page.textContent('.step-counter')).trim(), `Step 1 / ${totalSteps}`);
    const snap1 = (await inspectCanvases(page)).red.url;
    assert.notEqual(snap1, snap0, `${id} right canvas redraws on Next (0 -> 1)`);

    // Click last step chip -> Step N / N
    await page.locator(`#stepper-panel .step-chip[data-step-idx="${totalSteps}"]`).click();
    await waitFrames(page, 2);
    assert.equal((await page.textContent('.step-counter')).trim(), `Step ${totalSteps} / ${totalSteps}`);
    const snapChip = (await inspectCanvases(page)).red.url;
    if (totalSteps > 1) {
      assert.notEqual(snapChip, snap1, `${id} right canvas redraws on step chip click (1 -> ${totalSteps})`);
    }

    // Prev -> Step N-1 / N
    await page.locator('#btn-prev').click();
    await waitFrames(page, 2);
    assert.equal((await page.textContent('.step-counter')).trim(), `Step ${totalSteps - 1} / ${totalSteps}`);
    const snapPrev = (await inspectCanvases(page)).red.url;
    assert.notEqual(snapPrev, snapChip, `${id} right canvas redraws on Prev (${totalSteps} -> ${totalSteps - 1})`);
  }

  // ---- 4. Synchronized drag on spherical *225 & *532 ----
  for (const sphId of ['*225', '*532']) {
    await page.locator(`.group-chip[data-group-id="${sphId}"]`).click();
    await waitFrames(page, 2);
    await page.locator('#canvas-orig').scrollIntoViewIfNeeded();
    await waitFrames(page, 1);
    const before = await inspectCanvases(page);
    const box = await page.locator('#canvas-orig').boundingBox();
    assert.ok(box && box.width > 100 && box.height > 100, `${sphId} orig canvas box valid`);

    const sx = box.x + box.width * 0.5;
    const sy = box.y + box.height * 0.5;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 85, sy - 42, { steps: 6 });
    await page.mouse.up();
    await waitFrames(page, 2);

    const after = await inspectCanvases(page);
    assert.notEqual(after.orig.url, before.orig.url, `${sphId} left sphere rotated on drag`);
    assert.notEqual(after.red.url, before.red.url, `${sphId} right sphere rotated in sync on drag`);
  }

  // ---- 5. Mobile viewport 390 x 844 ----
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  phone.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`phone console.error: ${msg.text()}`);
  });
  phone.on('pageerror', (err) => errors.push(`phone pageerror: ${err.message}`));

  await phone.goto(url, { waitUntil: 'load' });
  await phone.waitForSelector('#canvas-orig');
  await waitFrames(phone, 3);

  const phoneMetrics = await phone.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const iw = window.innerWidth;
    const origRect = document.getElementById('canvas-orig').getBoundingClientRect();
    const redRect = document.getElementById('canvas-red').getBoundingClientRect();
    const paneOrig = document.getElementById('pane-orig').getBoundingClientRect();
    const paneRed = document.getElementById('pane-red').getBoundingClientRect();
    return { sw, iw, origRect, redRect, paneOrig, paneRed };
  });

  assert.ok(
    phoneMetrics.sw <= 390,
    `Mobile zero horizontal overflow: scrollWidth=${phoneMetrics.sw} <= 390`,
  );
  assert.ok(
    phoneMetrics.origRect.width > 260 && phoneMetrics.origRect.height > 200,
    `Mobile left canvas nonzero size: ${phoneMetrics.origRect.width}x${phoneMetrics.origRect.height}`,
  );
  assert.ok(
    phoneMetrics.redRect.width > 260 && phoneMetrics.redRect.height > 200,
    `Mobile right canvas nonzero size: ${phoneMetrics.redRect.width}x${phoneMetrics.redRect.height}`,
  );
  assert.ok(
    phoneMetrics.paneRed.top >= phoneMetrics.paneOrig.bottom - 1,
    `Mobile panes stacked cleanly: paneOrig.bottom=${phoneMetrics.paneOrig.bottom}, paneRed.top=${phoneMetrics.paneRed.top}`,
  );

  const phoneCanvases = await inspectCanvases(phone);
  assert.ok(phoneCanvases.orig.nonBgCount > 200 && phoneCanvases.orig.ratio > 0.02, 'Mobile left canvas non-blank');
  assert.ok(phoneCanvases.red.nonBgCount > 200 && phoneCanvases.red.ratio > 0.02, 'Mobile right canvas non-blank');

  await maybeShot(phone, 'mobile-390x844.png');

  assert.deepEqual(errors, [], `Expected 0 console/page errors, got: ${JSON.stringify(errors)}`);
  console.log(
    `Browser verification passed: 20/20 groups, 7-group stepper, spherical *225/*532 synced drag, 390x844 mobile layout, 0 errors.`,
  );
} finally {
  await browser.close();
  server.close();
}
