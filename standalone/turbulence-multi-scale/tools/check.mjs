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
  const htmlPath = path.join(ROOT, 'site/index.html');
  const html = fs.readFileSync(htmlPath);
  const server = http.createServer((req, res) => {
    if (req.url === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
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
    minMaxLuma = 0.50,
    minContrast = 0.20,
    minGradEnergy = 0.0035,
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
    sharpness.maxLuma - sharpness.meanLuma > minContrast,
    `${label}: contrast=${(sharpness.maxLuma - sharpness.meanLuma).toFixed(4)} <= ${minContrast}`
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
    await page.waitForTimeout(200);

    // 1. Laminar regime (flowSpeed: 0.35) at 1x and 1000x
    const lam1x = await page.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 0.35, paused: false });
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const st = window.__turbulence.stepFrames(60, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assert(lam1x.st.preset === 'mixing', `Expected 'mixing', got '${lam1x.st.preset}'`);
    assert(lam1x.st.regime.name === 'laminar', `Expected laminar regime, got ${JSON.stringify(lam1x.st.regime)}`);
    assert(lam1x.st.regime.turbFactor === 0, `Expected turbFactor=0 at laminar speed`);
    assert(
      lam1x.sharp.vertGradEnergy > 0.006 && lam1x.sharp.horizGradEnergy < 0.002,
      `Expected sharp flat boundary at laminar 1x, got vert=${lam1x.sharp.vertGradEnergy.toFixed(5)}, horiz=${lam1x.sharp.horizGradEnergy.toFixed(5)}`
    );
    assertFluidHealthy(lam1x.sharp, lam1x.st.stats, 'desktop-laminar-1x', { minViewLevel: 0, minGradEnergy: 0.006 });
    await page.screenshot({ path: path.join(shotsDir, '01-laminar-1x.png') });
    report.desktop.laminar1x = { regime: lam1x.st.regime, stats: lam1x.st.stats, sharpness: lam1x.sharp };

    const lam1000x = await page.evaluate(() => {
      for (const z of [16, 200, 1000]) {
        const c = window.__turbulence.state().cam;
        window.__turbulence.setCamera({ cx: c.cx, cy: c.cy, zoom: z });
        window.__turbulence.focusBoundary();
        window.__turbulence.stepFrames(z === 1000 ? 20 : 8, 1 / 60);
      }
      const st = window.__turbulence.state();
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assert(
      lam1000x.sharp.vertGradEnergy > 0.002 && lam1000x.sharp.horizGradEnergy < 0.0015,
      `desktop-laminar-1000x expected crisp flat horizontal boundary, got vert=${lam1000x.sharp.vertGradEnergy.toFixed(5)}, horiz=${lam1000x.sharp.horizGradEnergy.toFixed(5)}`
    );
    assertFluidHealthy(lam1000x.sharp, lam1000x.st.stats, 'desktop-laminar-1000x', { minViewLevel: 9, minGradEnergy: 0.002 });
    await page.screenshot({ path: path.join(shotsDir, '02-laminar-1000x.png') });
    report.desktop.laminar1000x = { stats: lam1000x.st.stats, sharpness: lam1000x.sharp };

    // 2. Transitional onset (flowSpeed: 1.05, default) at 1x and 100x on edge
    const trans1x = await page.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 1.05 });
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const st = window.__turbulence.stepFrames(90, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assert(
      trans1x.st.regime.name === 'transitional' &&
        trans1x.st.regime.turbFactor > 0 &&
        trans1x.st.regime.turbFactor < 1,
      `Expected transitional regime, got ${JSON.stringify(trans1x.st.regime)}`
    );
    assertFluidHealthy(trans1x.sharp, trans1x.st.stats, 'desktop-transitional-1x', { minViewLevel: 0, minGradEnergy: 0.006 });
    await page.screenshot({ path: path.join(shotsDir, '03-transitional-1x.png') });
    report.desktop.transitional1x = { regime: trans1x.st.regime, stats: trans1x.st.stats, sharpness: trans1x.sharp };

    const trans100x = await page.evaluate(() => {
      window.__turbulence.focusBoundary();
      for (const [z, steps] of [[10, 10], [100, 28]]) {
        const c = window.__turbulence.state().cam;
        window.__turbulence.setCamera({ cx: c.cx, cy: c.cy, zoom: z });
        window.__turbulence.focusBoundary();
        window.__turbulence.stepFrames(steps, 1 / 60);
      }
      window.__turbulence.focusBoundary();
      window.__turbulence.stepFrames(4, 1 / 60);
      const st = window.__turbulence.state();
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assert(
      trans100x.sharp.horizGradEnergy > 0.001,
      `desktop-transitional-100x expected curled boundary (horizGradEnergy > 0.001), got ${trans100x.sharp.horizGradEnergy.toFixed(5)}`
    );
    assertFluidHealthy(trans100x.sharp, trans100x.st.stats, 'desktop-transitional-100x', { minViewLevel: 6, minGradEnergy: 0.0045 });
    await page.screenshot({ path: path.join(shotsDir, '04-transitional-edge-100x.png') });
    report.desktop.transitional100x = { stats: trans100x.st.stats, sharpness: trans100x.sharp };

    // 3. Turbulent breakdown (flowSpeed: 2.15) at 1x + quantitative roughness increase vs laminar
    const turb1x = await page.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 2.15 });
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const st = window.__turbulence.stepFrames(90, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assert(turb1x.st.regime.name === 'turbulent', `Expected turbulent regime, got ${JSON.stringify(turb1x.st.regime)}`);
    assert(
      turb1x.sharp.horizGradEnergy > lam1x.sharp.horizGradEnergy * 1.8,
      `Expected turbulent horizGradEnergy (${turb1x.sharp.horizGradEnergy.toFixed(5)}) > 1.8x laminar (${lam1x.sharp.horizGradEnergy.toFixed(5)})`
    );
    assertFluidHealthy(turb1x.sharp, turb1x.st.stats, 'desktop-turbulent-1x', { minViewLevel: 0, minGradEnergy: 0.012 });
    await page.screenshot({ path: path.join(shotsDir, '05-turbulent-1x.png') });
    report.desktop.turbulent1x = { regime: turb1x.st.regime, stats: turb1x.st.stats, sharpness: turb1x.sharp };

    // 4. Deep boundary zoom: 10x -> 100x -> 1k -> 10k -> 100k -> 1,000,000x (L20) + frame timing
    const z1M = await page.evaluate(() => {
      window.__turbulence.focusBoundary();
      let st10k = null;
      let focused = null;
      for (const [z, steps] of [[10, 14], [100, 14], [1000, 14], [10000, 20], [100000, 14], [1_000_000, 28]]) {
        const c = window.__turbulence.state().cam;
        window.__turbulence.setCamera({ cx: c.cx, cy: c.cy, zoom: z });
        focused = window.__turbulence.focusBoundary();
        const st = window.__turbulence.stepFrames(steps, 1 / 60);
        if (z === 10000) st10k = st;
      }
      focused = window.__turbulence.focusBoundary();
      window.__turbulence.stepFrames(4, 1 / 60);
      const st1M = window.__turbulence.state();
      const sharp = window.__turbulence.sampleSharpness();
      return { focused, st10k: st10k.stats, st1M: st1M.stats, sharp };
    });
    assert(z1M.st10k.viewLevel >= 13, `Expected 10,000x viewLevel >= 13, got ${z1M.st10k.viewLevel}`);
    assert(z1M.st1M.viewLevel === 20, `Expected 1,000,000x viewLevel === 20, got ${z1M.st1M.viewLevel}`);
    assert(z1M.focused.found === true, `Expected 1,000,000x focusBoundary found === true`);
    assert(
      z1M.sharp.horizGradEnergy > 0.001,
      `desktop-turbulent-1M expected active 2D swirling boundary (horizGradEnergy > 0.001), got ${z1M.sharp.horizGradEnergy.toFixed(5)}`
    );
    assertFluidHealthy(z1M.sharp, z1M.st1M, 'desktop-turbulent-1M', { minViewLevel: 20, minGradEnergy: 0.0045 });
    await page.screenshot({ path: path.join(shotsDir, '06-turbulent-1M.png') });
    report.desktop.turbulent1M = z1M;

    const timing1M = await page.evaluate(() => {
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
    assert(
      timing1M.avgSteppedLevels <= 5.0,
      `1,000,000x avgSteppedLevels=${timing1M.avgSteppedLevels} > 5.0`
    );
    report.desktop.timing1M = timing1M;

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

    // 7b. Inline Flow Speed chips + Boundary Zoom slider (auto Lock Edge to 1M× without focusBoundary)
    const speedSliderRes = await page.evaluate(() => {
      const s = document.getElementById('speed-slider');
      const chipLam = document.querySelector('.regime-chip[data-speed="0.35"]');
      const chipOnset = document.querySelector('.regime-chip[data-speed="1.05"]');
      const chipTurb = document.querySelector('.regime-chip[data-speed="2.15"]');
      chipLam.click();
      const rLam = window.__turbulence.state().regime;
      chipOnset.click();
      const rOnset = window.__turbulence.state().regime;
      chipTurb.click();
      const rTurb = window.__turbulence.state().regime;
      s.value = '0.35';
      s.dispatchEvent(new Event('input', { bubbles: true }));
      const rSliderLam = window.__turbulence.state().regime;
      s.value = '2.15';
      s.dispatchEvent(new Event('input', { bubbles: true }));
      const rSliderTurb = window.__turbulence.state().regime;
      return {
        exists: Boolean(s && chipLam && chipOnset && chipTurb),
        rLam,
        rOnset,
        rTurb,
        rSliderLam,
        rSliderTurb,
      };
    });
    assert(
      speedSliderRes.exists &&
        speedSliderRes.rLam.name === 'laminar' &&
        speedSliderRes.rOnset.name === 'transitional' &&
        speedSliderRes.rTurb.name === 'turbulent' &&
        speedSliderRes.rSliderLam.name === 'laminar' &&
        speedSliderRes.rSliderTurb.name === 'turbulent',
      `Speed controls failed: ${JSON.stringify(speedSliderRes)}`
    );
    report.desktop.speedSlider = speedSliderRes;

    const boundarySliderRes = await page.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 2.15, paused: false });
      window.__turbulence.setTrackEdge(true);
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      window.__turbulence.stepFrames(60, 1 / 60);
      const slider = document.getElementById('zoom-slider');
      slider.value = '1900';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      const st = window.__turbulence.stepFrames(120, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return {
        exists: Boolean(slider),
        zoom: st.cam.zoom,
        trackEdge: st.trackEdge,
        sharp,
      };
    });
    assert(
      boundarySliderRes.exists &&
        boundarySliderRes.trackEdge === true &&
        boundarySliderRes.zoom > 450_000 &&
        boundarySliderRes.sharp.maxLuma > 0.50 &&
        boundarySliderRes.sharp.gradEnergy > 0.004 &&
        boundarySliderRes.sharp.horizGradEnergy > 0.001,
      `Boundary Zoom slider with Lock Edge failed: ${JSON.stringify(boundarySliderRes)}`
    );
    report.desktop.boundaryZoomSlider = boundarySliderRes;

    // 7c. Continuous Zoom Smoothness Sweep (1.0x -> 32.0x over 90 frames) + octave filmstrip
    await page.evaluate(() => {
      window.__turbulence.setTrackEdge(false);
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 1.8 });
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      window.__turbulence.stepFrames(40, 1 / 60);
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
      const z = Math.pow(32.0, i / 89);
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
    await page.evaluate(() => {
      window.__turbulence.setTrackEdge(true);
    });
    report.desktop.smoothSweep = sweepRes;

    // 8. 1-finger / mouse stir drag in Free Draw mode
    await page.evaluate(() => {
      window.__turbulence.setConfig({ paused: false, preset: 'none' });
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      window.__turbulence.stepFrames(2, 1 / 60);
    });
    const beforeStir = await page.evaluate(() => window.__turbulence.sampleSharpness());
    assert(beforeStir.maxLuma === 0, `Expected clear canvas before Free Draw stir check, got ${beforeStir.maxLuma}`);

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

    // Restore Mixing Layer before Settings & Counter-Shear screenshots
    await page.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 1.45 });
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      window.__turbulence.stepFrames(80, 1 / 60);
    });

    // 9. Settings drawer open (05b-settings-open.png)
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
    await page.screenshot({ path: path.join(shotsDir, '05b-settings-open.png') });
    report.desktop.drawer = drawerCheck;

    // 10. Counter-Shear preset (07-counter-shear.png)
    await page.click('#preset-chips [data-preset="counter"]');
    await page.click('#btn-close-settings');
    const counterRes = await page.evaluate(() => {
      window.__turbulence.setConfig({ flowSpeed: 1.35 });
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const st = window.__turbulence.stepFrames(90, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assert(counterRes.st.preset === 'counter', `Expected preset 'counter', got '${counterRes.st.preset}'`);
    assertFluidHealthy(counterRes.sharp, counterRes.st.stats, 'desktop-counter-shear', { minViewLevel: 0 });
    await page.screenshot({ path: path.join(shotsDir, '07-counter-shear.png') });
    report.desktop.counterShear = { stats: counterRes.st.stats, sharpness: counterRes.sharp };

    // 10b. Counter-Shear outlet backflow resilience
    const counterBackflowRes = await page.evaluate(() => {
      window.__turbulence.splat(0.68, 0.14, -4.0, 0.0, { r: 0, g: 0, b: 0.35 }, 0.14);
      window.__turbulence.splat(-0.68, -0.14, 4.0, 0.0, { r: 0, g: 0, b: 0.35 }, 0.14);
      const st = window.__turbulence.stepFrames(240, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assert(counterBackflowRes.st.stats.glError === 0, `counterBackflow glError=${counterBackflowRes.st.stats.glError}`);
    assert(counterBackflowRes.sharp.nanCount === 0, `counterBackflow nanCount=${counterBackflowRes.sharp.nanCount}`);
    assert(
      counterBackflowRes.sharp.gradEnergy > 0.005,
      `counterBackflow lost interface sharpness: gradEnergy=${counterBackflowRes.sharp.gradEnergy}`
    );
    report.desktop.counterBackflow = { stats: counterBackflowRes.st.stats, sharpness: counterBackflowRes.sharp };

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
      const botHud = document.querySelector('.hud-bottom-dock').getBoundingClientRect();
      const speedRect = document.getElementById('speed-slider').getBoundingClientRect();
      const zoomRect = document.getElementById('zoom-slider').getBoundingClientRect();
      const btns = [...document.querySelectorAll('.control-dock button')].map((b) => {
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
        speedRect: { left: speedRect.left, right: speedRect.right, w: speedRect.width },
        zoomRect: { left: zoomRect.left, right: zoomRect.right, w: zoomRect.width },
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
    assert(
      mobileLayout.speedRect.w > 120 && mobileLayout.speedRect.right <= 390,
      `Mobile speed slider malformed: ${JSON.stringify(mobileLayout.speedRect)}`
    );
    assert(
      mobileLayout.zoomRect.w > 120 && mobileLayout.zoomRect.right <= 390,
      `Mobile zoom slider malformed: ${JSON.stringify(mobileLayout.zoomRect)}`
    );
    for (const b of mobileLayout.btns) {
      assert(
        b.left >= 0 && b.right <= 390 && b.top >= 0 && b.bottom <= 844 && b.w >= 28 && b.h >= 28,
        `Mobile control button clipped or undersized: ${JSON.stringify(b)}`
      );
    }

    const mob1x = await mPage.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 1.65 });
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      const st = window.__turbulence.stepFrames(80, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      return { st, sharp };
    });
    assertFluidHealthy(mob1x.sharp, mob1x.st.stats, 'mobile-1x', { minViewLevel: 0 });
    await mPage.screenshot({ path: path.join(shotsDir, '08-mobile-1x.png') });
    report.mobile.zoom1x = { stats: mob1x.st.stats, sharpness: mob1x.sharp };

    // Mobile pinch to ~100x on edge and verify sharp boundary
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
      window.__turbulence.focusBoundary();
      for (const [z, steps] of [[10, 8], [100, 28]]) {
        const c = window.__turbulence.state().cam;
        window.__turbulence.setCamera({ cx: c.cx, cy: c.cy, zoom: z });
        window.__turbulence.focusBoundary();
        window.__turbulence.stepFrames(steps, 1 / 60);
      }
      window.__turbulence.focusBoundary();
      window.__turbulence.stepFrames(4, 1 / 60);
      const st = window.__turbulence.state();
      const sharp = window.__turbulence.sampleSharpness();
      return { pinchedZoom, st, sharp };
    });
    assert(mobPinch.pinchedZoom > 10, `Mobile pinch rounds expected >10x, got ${mobPinch.pinchedZoom}`);
    assert(
      mobPinch.sharp.horizGradEnergy > 0.0008,
      `mobile-100x expected curled boundary (horizGradEnergy > 0.0008), got ${mobPinch.sharp.horizGradEnergy.toFixed(5)}`
    );
    assertFluidHealthy(mobPinch.sharp, mobPinch.st.stats, 'mobile-100x', { minViewLevel: 6, minGradEnergy: 0.0045 });
    await mPage.screenshot({ path: path.join(shotsDir, '13-mobile-pinch-100x.png') });
    report.mobile.zoom100x = { pinchedZoom: mobPinch.pinchedZoom, stats: mobPinch.st.stats, sharpness: mobPinch.sharp };

    // Mobile long-run / outlet backflow recovery regression check
    const backflowRes = await mPage.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 2.00, paused: false });
      window.__turbulence.clear();
      window.__turbulence.setCamera({ cx: 0, cy: 0, zoom: 1.0 });
      window.__turbulence.stepFrames(120, 1 / 60);
      window.__turbulence.splat(0.45, 0.1, -4.0, 0.0, { r: 0, g: 0, b: 0.35 }, 0.15);
      const st = window.__turbulence.stepFrames(600, 1 / 60);
      const sharp = window.__turbulence.sampleSharpness();
      const focused = window.__turbulence.focusBoundary();
      return { stats: st.stats, sharp, focused };
    });
    assert(backflowRes.stats.glError === 0, `backflowRecovery glError=${backflowRes.stats.glError}`);
    assert(backflowRes.sharp.nanCount === 0, `backflowRecovery nanCount=${backflowRes.sharp.nanCount}`);
    assert(
      backflowRes.sharp.meanLuma > 0.20 && backflowRes.sharp.meanLuma < 0.31,
      `backflowRecovery washout/banding suspected: meanLuma=${backflowRes.sharp.meanLuma.toFixed(4)}`
    );
    assert(
      backflowRes.sharp.gradEnergy > 0.006 && backflowRes.sharp.gradEnergy < 0.055,
      `backflowRecovery abnormal gradEnergy=${backflowRes.sharp.gradEnergy.toFixed(5)}`
    );
    assert(
      backflowRes.focused.found === true && Math.abs(backflowRes.focused.wy) < 0.40,
      `backflowRecovery boundary drifted out of band: ${JSON.stringify(backflowRes.focused)}`
    );
    await mPage.screenshot({ path: path.join(shotsDir, '14-mobile-backflow-recovery.png') });
    report.mobile.backflowRecovery = backflowRes;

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
