#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS_DIR, '..');
const REPO_ROOT = path.resolve(ROOT, '../..');

const PLAYWRIGHT_PATH = path.join(
  process.env.HOME || '',
  '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'
);
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function argOf(flag, fallback = null) {
  const i = process.argv.indexOf(flag);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const cliUrl = argOf('--url', null);
const shotsDir = path.resolve(
  argOf('--shots', path.join(os.tmpdir(), 'turbulence-multi-scale-shots'))
);

const failures = [];
function assert(cond, msg) {
  if (!cond) {
    failures.push(msg);
    console.error(`ASSERTION FAILED: ${msg}`);
  }
}

function startStaticServer() {
  const sitePath = path.join(ROOT, 'site/index.html');
  const docsPath = path.join(REPO_ROOT, 'docs/turbulence-multi-scale.html');
  const htmlPath = fs.existsSync(sitePath) ? sitePath : docsPath;
  if (!fs.existsSync(htmlPath)) {
    throw new Error(`Built HTML not found at ${sitePath} or ${docsPath}. Run "npm run build" first.`);
  }
  const html = fs.readFileSync(htmlPath);
  const server = http.createServer((req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(html);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}/`,
      });
    });
  });
}

function checkNoErrors(errors, label) {
  assert(
    errors.console.length === 0,
    `${label}: unexpected console errors (${errors.console.length}): ${errors.console.join(' | ')}`
  );
  assert(
    errors.page.length === 0,
    `${label}: unexpected page errors (${errors.page.length}): ${errors.page.join(' | ')}`
  );
}

function assertFluidHealthy(sharpness, stats, label, opts = {}) {
  const {
    minMeanLuma = 0.03,
    minMaxLuma = 0.35,
    minGradEnergy = 0.01,
    minViewLevel = 0,
  } = opts;
  assert(stats.glError === 0, `${label}: WebGL error glError=${stats.glError}`);
  assert(sharpness.nanCount === 0, `${label}: nanCount=${sharpness.nanCount} (expected 0)`);
  assert(
    stats.viewLevel >= minViewLevel,
    `${label}: viewLevel=${stats.viewLevel} < expected ${minViewLevel}`
  );
  assert(
    sharpness.meanLuma > minMeanLuma,
    `${label}: meanLuma=${sharpness.meanLuma.toFixed(4)} <= ${minMeanLuma}`
  );
  assert(
    sharpness.maxLuma > minMaxLuma,
    `${label}: maxLuma=${sharpness.maxLuma.toFixed(4)} <= ${minMaxLuma}`
  );
  assert(
    sharpness.gradEnergy > minGradEnergy,
    `${label}: gradEnergy=${sharpness.gradEnergy.toFixed(5)} <= ${minGradEnergy}`
  );
}

async function attachErrorListeners(page) {
  const errors = { console: [], page: [] };
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const loc = msg.location ? msg.location() : null;
      const url = loc && loc.url ? loc.url : '';
      if (/favicon\.ico/i.test(url) || /favicon/i.test(msg.text())) return;
      errors.console.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    errors.page.push(err.message || String(err));
  });
  return errors;
}

async function waitForReady(page) {
  await page.waitForFunction(
    () => Boolean(window.__turbulence && window.__turbulence.state().stats.frameIndex >= 2),
    null,
    { timeout: 15000 }
  );
}

async function main() {
  fs.mkdirSync(shotsDir, { recursive: true });
  const { chromium } = await import(PLAYWRIGHT_PATH);

  const srv = cliUrl ? null : await startStaticServer();
  const targetUrl = cliUrl || srv.url;

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
      '--hide-scrollbars',
    ],
  });

  const report = {
    url: targetUrl,
    shotsDir,
    desktop: {},
    mobile: {},
  };

  try {
    // =========================================================================
    // DESKTOP 1280x800@2x
    // =========================================================================
    const desktopCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      hasTouch: false,
    });
    const page = await desktopCtx.newPage();
    const errors = await attachErrorListeners(page);

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    await waitForReady(page);
    await page.waitForTimeout(250);

    // 1. Default Twin Shear at 1x
    const z1 = await page.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const st = window.__turbulence.stepFrames(10, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assert(z1.st.preset === 'twin', `Expected default preset 'twin', got '${z1.st.preset}'`);
    assert(z1.st.stats.viewLevel === 0, `Expected viewLevel 0 at 1x, got ${z1.st.stats.viewLevel}`);
    assertFluidHealthy(z1.sharp, z1.st.stats, 'desktop-1x', { minViewLevel: 0 });
    await page.screenshot({ path: path.join(shotsDir, '01-zoom-1x.png') });
    report.desktop.zoom1x = { stats: z1.st.stats, sharpness: z1.sharp };

    // Frame timing at 1x (24 stepped frames with render)
    const timing1x = await page.evaluate(() => {
      const N = 24;
      const t0 = performance.now();
      for (let i = 0; i < N; i++) {
        window.__turbulence.stepFrames(1, 1 / 60);
      }
      const gl = document.getElementById('sim-canvas')?.getContext('webgl2');
      if (gl) gl.finish();
      const dtMs = (performance.now() - t0) / N;
      return { avgFrameMs: Number(dtMs.toFixed(3)), steppedLevels: window.__turbulence.state().stats.steppedLevels };
    });
    report.desktop.timing1x = timing1x;

    // 2. Zoom 12x centered on (0, 0)
    const z12 = await page.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 12 });
      const st = window.__turbulence.stepFrames(28, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assertFluidHealthy(z12.sharp, z12.st.stats, 'desktop-12x', { minViewLevel: 3, minGradEnergy: 0.012 });
    await page.screenshot({ path: path.join(shotsDir, '02-zoom-12x.png') });
    report.desktop.zoom12x = { stats: z12.st.stats, sharpness: z12.sharp };

    // 3. Zoom 120x centered on (0, 0)
    const z120 = await page.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 120 });
      const st = window.__turbulence.stepFrames(28, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assertFluidHealthy(z120.sharp, z120.st.stats, 'desktop-120x', { minViewLevel: 6, minGradEnergy: 0.012 });
    await page.screenshot({ path: path.join(shotsDir, '03-zoom-120x.png') });
    report.desktop.zoom120x = { stats: z120.st.stats, sharpness: z120.sharp };

    // 4. Zoom 1200x centered on (0, 0) + frame timing
    const z1200 = await page.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1200 });
      const st = window.__turbulence.stepFrames(28, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assertFluidHealthy(z1200.sharp, z1200.st.stats, 'desktop-1200x', { minViewLevel: 10, minGradEnergy: 0.012 });
    await page.screenshot({ path: path.join(shotsDir, '04-zoom-1200x.png') });
    report.desktop.zoom1200x = { stats: z1200.st.stats, sharpness: z1200.sharp };

    const timing1200x = await page.evaluate(() => {
      const N = 24;
      let steppedSum = 0;
      const t0 = performance.now();
      for (let i = 0; i < N; i++) {
        const st = window.__turbulence.stepFrames(1, 1 / 60);
        steppedSum += st.stats.steppedLevels;
      }
      const gl = document.getElementById('sim-canvas')?.getContext('webgl2');
      if (gl) gl.finish();
      const dtMs = (performance.now() - t0) / N;
      return {
        avgFrameMs: Number(dtMs.toFixed(3)),
        avgSteppedLevels: Number((steppedSum / N).toFixed(2)),
      };
    });
    report.desktop.timing1200x = timing1200x;

    // 5. Zoom back out to 1x and verify deep levels (> 2) are evicted cleanly
    const evicted = await page.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const st = window.__turbulence.stepFrames(6, 1 / 60);
      return st.stats;
    });
    assert(evicted.viewLevel === 0, `Eviction check: expected viewLevel 0, got ${evicted.viewLevel}`);
    assert(
      evicted.activeLevels <= 3,
      `Eviction check: expected activeLevels <= 3 (levels > 2 evicted), got ${evicted.activeLevels}`
    );
    assert(evicted.glError === 0, `Eviction check: glError=${evicted.glError}`);
    report.desktop.eviction = evicted;

    // 6. Real two-finger touch pinch-zoom (PointerEvent dual-pointer pinch) + anchor preservation
    const pinchRes = await page.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const canvas = document.getElementById('sim-canvas');
      const cssW = window.innerWidth;
      const cssH = window.innerHeight;
      const aspect = cssW / cssH;
      const vw0 = (aspect >= 1 ? aspect : 1) / 1.0;
      const vh0 = (aspect < 1 ? 1 / aspect : 1) / 1.0;

      // Off-center anchor midpoint (well inside Level 0 so clampCamera does not clip)
      const m0x = 580;
      const m0y = 360;
      const worldAnchor = {
        x: (m0x / cssW - 0.5) * vw0,
        y: (0.5 - m0y / cssH) * vh0,
      };

      const fire = (type, id, x, y) => {
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: id,
            pointerType: 'touch',
            clientX: x,
            clientY: y,
            isPrimary: id === 101,
            bubbles: true,
            cancelable: true,
          })
        );
      };

      const d0 = 40;
      fire('pointerdown', 101, m0x - d0, m0y);
      fire('pointerdown', 102, m0x + d0, m0y);

      const zooms = [window.__turbulence.state().cam.zoom];
      const steps = 6;
      const targetHalfSep = 160;
      const m1x = 610;
      const m1y = 385;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const d = d0 + (targetHalfSep - d0) * t;
        const mx = m0x + (m1x - m0x) * t;
        const my = m0y + (m1y - m0y) * t;
        fire('pointermove', 101, mx - d, my);
        fire('pointermove', 102, mx + d, my);
        zooms.push(window.__turbulence.state().cam.zoom);
      }

      fire('pointerup', 102, m1x + targetHalfSep, m1y);
      fire('pointerup', 101, m1x - targetHalfSep, m1y);

      const camAfter = window.__turbulence.state().cam;
      const vw1 = (aspect >= 1 ? aspect : 1) / camAfter.zoom;
      const vh1 = (aspect < 1 ? 1 / aspect : 1) / camAfter.zoom;
      const mappedScreenX = ((worldAnchor.x - camAfter.cx) / vw1 + 0.5) * cssW;
      const mappedScreenY = (0.5 - (worldAnchor.y - camAfter.cy) / vh1) * cssH;
      const anchorErrPx = Math.hypot(mappedScreenX - m1x, mappedScreenY - m1y);

      return { zooms, camAfter, anchorErrPx };
    });
    for (let i = 1; i < pinchRes.zooms.length; i++) {
      assert(
        pinchRes.zooms[i] > pinchRes.zooms[i - 1],
        `Pinch zoom did not increase monotonically at step ${i}: ${pinchRes.zooms.join(', ')}`
      );
    }
    assert(pinchRes.camAfter.zoom > 3.0, `Expected pinch zoom > 3.0, got ${pinchRes.camAfter.zoom}`);
    assert(
      pinchRes.anchorErrPx < 1e-4,
      `Pinch anchor drifted by ${pinchRes.anchorErrPx} px (expected < 1e-4)`
    );
    report.desktop.pinch = pinchRes;

    // 7. Trackpad pinch (wheel with ctrlKey: true, damped spring)
    const trackpadRes = await page.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const canvas = document.getElementById('sim-canvas');
      const before = window.__turbulence.state().cam.zoom;
      for (let i = 0; i < 6; i++) {
        canvas.dispatchEvent(
          new WheelEvent('wheel', {
            clientX: 640,
            clientY: 400,
            deltaY: -45,
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          })
        );
      }
      window.__turbulence.stepFrames(12, 1 / 60);
      const after = window.__turbulence.state().cam.zoom;
      return { before, after };
    });
    assert(
      trackpadRes.after > trackpadRes.before * 2.0,
      `Trackpad ctrl+wheel pinch did not zoom enough: ${trackpadRes.before} -> ${trackpadRes.after}`
    );
    report.desktop.trackpadPinch = trackpadRes;

    // 7b. Logarithmic zoom slider (#zoom-slider)
    const sliderRes = await page.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const slider = document.getElementById('zoom-slider');
      slider.value = '750';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      window.__turbulence.stepFrames(15, 1 / 60);
      return { exists: Boolean(slider), zoom: window.__turbulence.state().cam.zoom };
    });
    assert(sliderRes.exists && sliderRes.zoom > 1000, `Zoom slider failed: ${JSON.stringify(sliderRes)}`);
    report.desktop.zoomSlider = sliderRes;

    // 7c. Continuous Zoom Smoothness Sweep (1.0x -> 16.0x over 90 frames) + octave filmstrip
    await page.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      window.__turbulence.stepFrames(20, 1 / 60);
    });
    const sweepRes = { maxStepMeanLumaDelta: 0, frames: 90, filmstrip: {} };
    let prevMeanLuma = null;
    const filmTargets = [
      { zoom: 1.5, name: '09-smooth-1.5x.png' },
      { zoom: 2.0, name: '10-smooth-2.0x.png' },
      { zoom: 2.7, name: '11-smooth-2.7x.png' },
      { zoom: 3.6, name: '12-smooth-3.6x.png' },
    ];
    let nextFilmIdx = 0;
    for (let i = 0; i < 90; i++) {
      const z = Math.pow(16.0, i / 89);
      const frameInfo = await page.evaluate((zoomVal) => {
        window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: zoomVal });
        const st = window.__turbulence.stepFrames(1, 1 / 60);
        const sharp = window.__turbulence.sampleSharpness();
        return { zoom: zoomVal, stats: st.stats, sharp };
      }, z);
      if (prevMeanLuma !== null) {
        const d = Math.abs(frameInfo.sharp.meanLuma - prevMeanLuma);
        if (d > sweepRes.maxStepMeanLumaDelta) sweepRes.maxStepMeanLumaDelta = d;
      }
      prevMeanLuma = frameInfo.sharp.meanLuma;
      while (nextFilmIdx < filmTargets.length && z >= filmTargets[nextFilmIdx].zoom) {
        const ft = filmTargets[nextFilmIdx];
        await page.screenshot({ path: path.join(shotsDir, ft.name) });
        sweepRes.filmstrip[ft.name] = {
          zoom: Number(z.toFixed(3)),
          lo: frameInfo.stats.lo,
          hi: frameInfo.stats.hi,
          blend: Number(frameInfo.stats.blend.toFixed(3)),
          meanLuma: Number(frameInfo.sharp.meanLuma.toFixed(4)),
          gradEnergy: Number(frameInfo.sharp.gradEnergy.toFixed(5)),
        };
        nextFilmIdx++;
      }
    }
    assert(
      sweepRes.maxStepMeanLumaDelta < 0.05,
      `Zoom smoothness sweep jumped: maxStepMeanLumaDelta=${sweepRes.maxStepMeanLumaDelta}`
    );
    report.desktop.smoothSweep = sweepRes;

    // 8. 1-finger / mouse stir drag
    await page.evaluate(() => {
      window.__turbulence.setConfig({ paused: false, preset: 'none' });
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      window.__turbulence.stepFrames(2, 1 / 60);
    });
    const beforeStir = await page.evaluate(() => window.__turbulence.sampleSharpness());
    assert(beforeStir.maxLuma === 0, `Expected clear canvas before stir check, got ${beforeStir.maxLuma}`);

    await page.mouse.move(420, 340);
    await page.mouse.down({ button: 'left' });
    await page.mouse.move(640, 460, { steps: 10 });
    await page.mouse.move(860, 340, { steps: 10 });
    await page.mouse.up({ button: 'left' });

    const afterStir = await page.evaluate(() => {
      window.__turbulence.stepFrames(4, 1 / 60);
      return {
        sharp: window.__turbulence.sampleSharpness(),
        stats: window.__turbulence.state().stats,
      };
    });
    assert(
      afterStir.sharp.nonZeroFrac > 0.02 &&
        afterStir.sharp.maxLuma > 0.05 &&
        afterStir.sharp.gradEnergy > 0.0005,
      `Mouse stir drag did not inject visible fluid: nonZeroFrac=${afterStir.sharp.nonZeroFrac}, maxLuma=${afterStir.sharp.maxLuma}, gradEnergy=${afterStir.sharp.gradEnergy}`
    );
    assert(afterStir.stats.glError === 0, `Stir glError=${afterStir.stats.glError}`);
    report.desktop.stir = { before: beforeStir, after: afterStir.sharp };

    // Restore Twin Shear preset before Settings & Tri-Vortex screenshots
    await page.evaluate(() => {
      window.__turbulence.setPreset('twin');
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      window.__turbulence.stepFrames(80, 1 / 60);
    });

    // 9. Settings drawer open (05-settings-open.png)
    await page.click('#btn-settings');
    await page.waitForTimeout(100);
    const drawerCheck = await page.evaluate(() => {
      const drawer = document.getElementById('settings-drawer');
      const r = drawer.getBoundingClientRect();
      return {
        hidden: drawer.hidden,
        width: r.width,
        height: r.height,
        right: r.right,
        bottom: r.bottom,
        innerW: window.innerWidth,
        innerH: window.innerHeight,
      };
    });
    assert(!drawerCheck.hidden, 'Settings drawer remained hidden after clicking #btn-settings');
    assert(
      drawerCheck.width > 200 && drawerCheck.right <= drawerCheck.innerW && drawerCheck.bottom <= drawerCheck.innerH,
      `Settings drawer clipped or malformed: ${JSON.stringify(drawerCheck)}`
    );
    await page.screenshot({ path: path.join(shotsDir, '05-settings-open.png') });
    report.desktop.drawer = drawerCheck;

    // 10. Tri-Vortex preset (06-tri-vortex.png)
    await page.click('#preset-chips [data-preset="tri"]');
    await page.click('#btn-close-settings');
    const triRes = await page.evaluate(() => {
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const st = window.__turbulence.stepFrames(90, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assert(triRes.st.preset === 'tri', `Expected preset 'tri', got '${triRes.st.preset}'`);
    assertFluidHealthy(triRes.sharp, triRes.st.stats, 'desktop-tri-vortex', { minViewLevel: 0 });
    await page.screenshot({ path: path.join(shotsDir, '06-tri-vortex.png') });
    report.desktop.triVortex = { stats: triRes.st.stats, sharpness: triRes.sharp };

    checkNoErrors(errors, 'desktop');
    await desktopCtx.close();

    // =========================================================================
    // MOBILE 390x844@2x
    // =========================================================================
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const mPage = await mobileCtx.newPage();
    const mErrors = await attachErrorListeners(mPage);

    await mPage.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    await waitForReady(mPage);
    await mPage.waitForTimeout(250);

    const mobileLayout = await mPage.evaluate(() => {
      const cRect = document.getElementById('sim-canvas').getBoundingClientRect();
      const topHud = document.querySelector('.hud-top-left').getBoundingClientRect();
      const botHud = document.querySelector('.hud-bottom-left').getBoundingClientRect();
      const btns = [...document.querySelectorAll('.control-bar button')].map((b) => {
        const r = b.getBoundingClientRect();
        return {
          id: b.id,
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          w: r.width,
          h: r.height,
        };
      });
      return {
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        docScrollW: document.documentElement.scrollWidth,
        bodyScrollW: document.body.scrollWidth,
        canvas: { w: cRect.width, h: cRect.height },
        topHud: { left: topHud.left, right: topHud.right, top: topHud.top, bottom: topHud.bottom },
        botHud: { left: botHud.left, right: botHud.right, top: botHud.top, bottom: botHud.bottom },
        btns,
      };
    });

    assert(
      mobileLayout.canvas.w === 390 && mobileLayout.canvas.h === 844,
      `Mobile canvas not full viewport: ${JSON.stringify(mobileLayout.canvas)}`
    );
    assert(
      mobileLayout.docScrollW <= mobileLayout.innerW && mobileLayout.bodyScrollW <= mobileLayout.innerW,
      `Mobile horizontal overflow: doc=${mobileLayout.docScrollW}, body=${mobileLayout.bodyScrollW}, innerW=${mobileLayout.innerW}`
    );
    assert(
      mobileLayout.topHud.bottom < mobileLayout.botHud.top,
      `Mobile top/bottom HUD overlap: topHud.bottom=${mobileLayout.topHud.bottom}, botHud.top=${mobileLayout.botHud.top}`
    );
    for (const b of mobileLayout.btns) {
      assert(
        b.left >= 0 && b.right <= 390 && b.top >= 0 && b.bottom <= 844 && b.w >= 28 && b.h >= 28,
        `Mobile control button clipped or undersized: ${JSON.stringify(b)}`
      );
    }

    const mob1x = await mPage.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const st = window.__turbulence.stepFrames(10, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assertFluidHealthy(mob1x.sharp, mob1x.st.stats, 'mobile-1x', { minViewLevel: 0 });
    await mPage.screenshot({ path: path.join(shotsDir, '07-mobile-1x.png') });
    report.mobile.zoom1x = { stats: mob1x.st.stats, sharpness: mob1x.sharp };

    // Mobile pinch to ~25x and verify sharp fluid
    const mobPinch = await mPage.evaluate(() => {
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const canvas = document.getElementById('sim-canvas');
      const fire = (type, id, x, y) => {
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: id,
            pointerType: 'touch',
            clientX: x,
            clientY: y,
            isPrimary: id === 201,
            bubbles: true,
            cancelable: true,
          })
        );
      };
      // Repeated pinch-out strokes centered at (195, 422) to reach >= 25x via real touch gestures
      for (let round = 0; round < 3; round++) {
        fire('pointerdown', 201, 175, 422);
        fire('pointerdown', 202, 215, 422);
        for (let s = 1; s <= 4; s++) {
          const d = 20 + s * 25;
          fire('pointermove', 201, 195 - d, 422);
          fire('pointermove', 202, 195 + d, 422);
        }
        fire('pointerup', 202, 315, 422);
        fire('pointerup', 201, 75, 422);
      }
      const pinchedZoom = window.__turbulence.state().cam.zoom;
      // Set exact 25x centered on (0, 0) for reproducible 08-mobile-pinch-25x.png
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 25 });
      const st = window.__turbulence.stepFrames(28, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { pinchedZoom, st, sharp };
    });
    assert(mobPinch.pinchedZoom > 10, `Mobile pinch rounds expected >10x, got ${mobPinch.pinchedZoom}`);
    assertFluidHealthy(mobPinch.sharp, mobPinch.st.stats, 'mobile-25x', { minViewLevel: 4, minGradEnergy: 0.012 });
    await mPage.screenshot({ path: path.join(shotsDir, '08-mobile-pinch-25x.png') });
    report.mobile.zoom25x = { pinchedZoom: mobPinch.pinchedZoom, stats: mobPinch.st.stats, sharpness: mobPinch.sharp };
    report.mobile.layout = {
      canvas: mobileLayout.canvas,
      docScrollW: mobileLayout.docScrollW,
      innerW: mobileLayout.innerW,
      buttonCount: mobileLayout.btns.length,
    };

    checkNoErrors(mErrors, 'mobile');
    await mobileCtx.close();

    console.log(JSON.stringify(report, null, 2));
    if (failures.length > 0) {
      throw new Error(`${failures.length} assertion(s) failed:\n- ${failures.join('\n- ')}`);
    }
  } finally {
    await browser.close();
    if (srv) srv.server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
