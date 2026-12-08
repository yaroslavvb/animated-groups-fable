#!/usr/bin/env node
// verify-telemetry-pops.mjs — End-to-end Playwright Chrome Metal verification for perceptual pop,
// ghosting, wheel-cadence, view-switch telemetry preservation, and smooth zero-false-positive baselines.
//
// Usage:
//   node tools/perf/verify-telemetry-pops.mjs
//   node tools/perf/verify-telemetry-pops.mjs --url https://spacesheep.dev/@yaroslavvb/fenchel-nielsen
//   node tools/perf/verify-telemetry-pops.mjs --headed

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..', '..', '..');
const defaultBundle = path.join(repoRoot, 'docs', 'fenchel-nielsen-cut.html');

const PLAYWRIGHT_PATH = process.env.PLAYWRIGHT_MJS
  || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;

const CHAIN_POP_KINDS = new Set(['thickness-pop', 'chroma-pop', 'luma-pop', 'flicker-pop']);
const RIM_POP_KINDS = new Set(['rim-intensity-pop', 'thickness-pop', 'chroma-pop', 'luma-pop', 'flicker-pop']);

function parseArgs(argv) {
  const out = {
    url: '',
    headed: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') out.url = argv[++i] || '';
    else if (a === '--headed') out.headed = true;
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node verify-telemetry-pops.mjs [--url PAGE_URL] [--headed]');
      process.exit(0);
    }
  }
  return out;
}

async function startLocalServer(htmlFile) {
  const html = fs.readFileSync(htmlFile, 'utf8');
  const server = http.createServer((req, res) => {
    const u = (req.url || '/').split('?')[0];
    if (u === '/' || u === '/fenchel-nielsen-cut.html' || u === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, url: `http://127.0.0.1:${port}/fenchel-nielsen-cut.html` };
}

async function resolveAppFrame(page) {
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    for (const f of page.frames()) {
      try {
        const ready = await f.evaluate(() => Boolean(
          window.fn
          && window.fn.skipLog
          && window.fn.fidelity
          && window.fn.sync
          && typeof window.fn.setPrint === 'function'
          && typeof window.fn.setChart === 'function'
          && document.getElementById('custom-in')
          && document.querySelector('#c2')
        ));
        if (ready) return f;
      } catch {
        // Ignore cross-frame load race
      }
    }
    await page.waitForTimeout(120);
  }
  throw new Error('Timed out waiting for window.fn inside page or nested iframe');
}

async function waitFrames(frame, n = 4) {
  await frame.evaluate(
    (count) => new Promise((resolve) => {
      let left = count;
      const tick = () => {
        if (--left <= 0) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }),
    n
  );
}

async function launchBrowser(chromium, headless) {
  const args = ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'];
  try {
    return await chromium.launch({
      channel: 'chrome',
      headless,
      args,
    });
  } catch (err) {
    console.warn(`[warn] channel:'chrome' launch failed (${err.message}); falling back to default chromium`);
    return await chromium.launch({
      headless,
      args,
    });
  }
}

async function setupView(frame, { sig, print, chart = null, zoom = 1, theme = 'dark' }) {
  await frame.evaluate(({ s, p, c, z, th }) => {
    window.fn.goOn(false);
    if (window.fn.state().dec) window.fn.setDecompose(false);
    if (typeof window.fn.setTheme === 'function') window.fn.setTheme(th);
    const inp = document.getElementById('custom-in');
    if (inp) {
      inp.value = s;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.blur();
    }
    if (p) window.fn.setPrint(p);
    if (c) window.fn.setChart(c);
    window.fn.setZoom(z);
  }, { s: sig, p: print, c: chart, z: zoom, th: theme });

  // Wait >550ms for suppression expiry + post-suppression baseline probe
  await frame.waitForTimeout(600);
  await waitFrames(frame, 6);
  // Wait briefly if readbacks hasn't ticked yet on non-fluid views
  const deadline = Date.now() + 500;
  while (Date.now() < deadline) {
    const rb = await frame.evaluate(() => window.fn.fidelity.get()?.readbacks || 0);
    if (rb > 0) break;
    await frame.waitForTimeout(40);
  }
  const preResetFid = await frame.evaluate(() => window.fn.fidelity.get());
  await frame.evaluate(() => {
    window.fn.fidelity.reset();
    window.fn.sync.reset();
    window.fn.skipLog.flush('manual');
  });
  await waitFrames(frame, 2);
  return preResetFid;
}

async function readAllTelemetry(frame) {
  return frame.evaluate(() => {
    const ep = window.fn.skipLog.flush('manual');
    const fid = window.fn.fidelity.get();
    const sync = window.fn.sync.get();
    const meterBtn = document.getElementById('fps-meter');
    const meterAria = meterBtn ? (meterBtn.getAttribute('aria-label') || '') : '';
    const meterFace = sync && sync.mark ? (sync.mark.face || '') : '';
    const reports = typeof window.fn.skipLog.reports === 'function'
      ? window.fn.skipLog.reports()
      : window.fn.skipLog.list();
    return { ep, fid, sync, meterFace, meterAria, reports };
  });
}

async function performDrag(page, cdp, isMobile, box, {
  x0 = 0.30,
  y0 = 0.52,
  x1 = 0.72,
  y1 = 0.48,
  steps = isMobile ? 10 : 22,
  stepMs = isMobile ? 14 : 8,
  holdBeforeUpMs = 0,
} = {}) {
  const sx = Math.round(box.x + box.width * x0);
  const sy = Math.round(box.y + box.height * y0);
  const ex = Math.round(box.x + box.width * x1);
  const ey = Math.round(box.y + box.height * y1);

  if (isMobile) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: sx, y: sy, radiusX: 12, radiusY: 12, force: 1, id: 1 }],
    });
    for (let i = 1; i <= steps; i++) {
      await page.waitForTimeout(stepMs);
      const t = i / steps;
      const tx = Math.round(sx + (ex - sx) * t);
      const ty = Math.round(sy + (ey - sy) * t);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: tx, y: ty, radiusX: 12, radiusY: 12, force: 1, id: 1 }],
      });
    }
    if (holdBeforeUpMs > 0) await page.waitForTimeout(holdBeforeUpMs);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  } else {
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      await page.waitForTimeout(stepMs);
      const t = i / steps;
      await page.mouse.move(sx + (ex - sx) * t, sy + (ey - sy) * t);
    }
    if (holdBeforeUpMs > 0) await page.waitForTimeout(holdBeforeUpMs);
    await page.mouse.up();
  }
}

function mergeAnomalies(fid, ep) {
  const out = [];
  if (fid && Array.isArray(fid.anomalies)) out.push(...fid.anomalies);
  if (ep && Array.isArray(ep.anomalies)) out.push(...ep.anomalies);
  return out;
}

function mergePopEvents(fid, ep) {
  const out = [];
  if (fid && Array.isArray(fid.events)) out.push(...fid.events);
  if (ep && Array.isArray(ep.popEvents)) out.push(...ep.popEvents);
  return out;
}

function formatSnapSummary(snap) {
  const fid = snap.fid || {};
  const ep = snap.ep || {};
  const pops = Math.max(fid.pops || 0, ep.pops || 0);
  const rb = Math.max(fid.readbacks || 0, ep.popReadbacks || 0);
  const popEvs = mergePopEvents(fid, ep).map((e) => `${e.kind}@${Number(e.score || 0).toFixed(3)}`).join(',');
  const nearMiss = (fid.nearMisses || []).map((e) => `${e.kind}@${Number(e.score || 0).toFixed(3)}(${e.reason || ''})`).join(',');
  const anoms = mergeAnomalies(fid, ep).map((a) => a.kind).join(',');
  const gMax = Math.max(fid.ghost?.maxScore || 0, ep.ghostMax || 0);
  const gFr = Math.max(fid.ghost?.ghostFrames || 0, ep.ghostFrames || 0);
  return `pops=${pops}, rb=${rb}, grade=${fid.grade}, face="${snap.meterFace}", ghost=${gMax.toFixed(3)}/${gFr}f, popEvs=[${popEvs}], near=[${nearMiss}], anoms=[${anoms}]`;
}

// Case 1: 442 chain plane drag start & stop (desktop dark & light)
async function check442ChainPlane(page, frame, cdp, box, theme) {
  const preFid = await setupView(frame, { sig: '442', print: 'chain', chart: 'plane', theme });
  await performDrag(page, cdp, false, box, {
    x0: 0.28,
    y0: 0.54,
    x1: 0.72,
    y1: 0.46,
    steps: 30,
    stepMs: 11,
  });
  await page.waitForTimeout(480);
  await waitFrames(frame, 4);

  const snap = await readAllTelemetry(frame);
  const fid = snap.fid || {};
  const ep = snap.ep || {};
  const pops = fid.pops || 0;
  const popReadbacks = Math.max(fid.readbacks || 0, ep.popReadbacks || 0);
  const popEvents = mergePopEvents(fid, ep);
  const anomalies = mergeAnomalies(fid, ep);
  const hasExpectedPop = popEvents.some((e) => e && CHAIN_POP_KINDS.has(e.kind));
  const hasCenterSeam = anomalies.some((a) => a && a.kind === 'center-seam');
  const meterHasPops = /[2-9] pops|\d{2,} pops/.test(snap.meterFace);

  const failures = [];
  if (pops < 2) failures.push(`expected pops >= 2 (pan-start + pan-stop), got ${pops}`);
  if (!(popReadbacks > 0)) failures.push(`expected popReadbacks > 0, got ${popReadbacks}`);
  if (!hasExpectedPop) failures.push(`missing thickness/chroma/luma/flicker-pop in [${popEvents.map((e) => e.kind).join(',')}]`);
  if (hasCenterSeam) failures.push('unexpected center-seam anomaly');
  if (!meterHasPops) failures.push(`meter face "${snap.meterFace}" did not match /[2-9] pops|\\d{2,} pops/`);

  return {
    name: `442 chain plane drag start+stop (desktop ${theme})`,
    pass: failures.length === 0,
    failures,
    detail: `${formatSnapSummary(snap)} | preResetRb=${preFid?.readbacks || 0}`,
  };
}

// Case 2: 238 chain disc drag start & stop (desktop dark & mobile 390x844@2.6x dark)
async function check238ChainDisc(page, frame, cdp, box, isMobile, label) {
  const preFid = await setupView(frame, { sig: '238', print: 'chain', chart: 'disc', theme: 'dark' });
  await performDrag(page, cdp, isMobile, box, {
    x0: 0.32,
    y0: 0.56,
    x1: 0.68,
    y1: 0.44,
    steps: isMobile ? 12 : 22,
    stepMs: isMobile ? 14 : 8,
    holdBeforeUpMs: 60,
  });
  await page.waitForTimeout(900);
  await waitFrames(frame, 4);

  const snap = await readAllTelemetry(frame);
  const fid = snap.fid || {};
  const ep = snap.ep || {};
  const pops = fid.pops || 0;
  const popReadbacks = Math.max(fid.readbacks || 0, ep.popReadbacks || 0);
  const popEvents = mergePopEvents(fid, ep);
  const anomalies = mergeAnomalies(fid, ep);
  const hasExpectedPop = popEvents.some((e) => e && RIM_POP_KINDS.has(e.kind));
  const hasContentVanished = anomalies.some((a) => a && a.kind === 'content-vanished');

  const failures = [];
  if (pops < 1) failures.push(`expected pops >= 1, got ${pops}`);
  if (!(popReadbacks > 0)) failures.push(`expected popReadbacks > 0, got ${popReadbacks}`);
  if (!hasExpectedPop) failures.push(`missing rim-intensity/thickness/chroma/luma/flicker-pop in [${popEvents.map((e) => e.kind).join(',')}]`);
  if (hasContentVanished) failures.push('false content-vanished anomaly');
  if (fid.grade !== 'sharp') failures.push(`expected fid.grade === 'sharp' after rest, got '${fid.grade}'`);

  return {
    name: `238 chain disc drag start+stop (${label})`,
    pass: failures.length === 0,
    failures,
    detail: `${formatSnapSummary(snap)} | preResetRb=${preFid?.readbacks || 0}`,
  };
}

// Case 3: *∞∞ chain ring drag + view switch (desktop dark, #5652)
async function checkStarInfInfChainRingSwitch(page, frame, cdp, box) {
  await setupView(frame, { sig: '*∞∞', print: 'chain', chart: 'ring', theme: 'dark' });
  const preReportsCount = await frame.evaluate(() => {
    const reps = typeof window.fn.skipLog.reports === 'function'
      ? window.fn.skipLog.reports()
      : window.fn.skipLog.list();
    return reps.length;
  });

  // Fast drag along the top/bottom of the ring so angular velocity + stepPx are high
  await performDrag(page, cdp, false, box, {
    x0: 0.22,
    y0: 0.28,
    x1: 0.80,
    y1: 0.30,
    steps: 6,
    stepMs: 14,
  });
  await waitFrames(frame, 4);

  const preSwitchFid = await frame.evaluate(() => window.fn.fidelity.get());
  await frame.evaluate(() => {
    window.fn.setPrint('jets');
  });
  await waitFrames(frame, 4);

  const post = await frame.evaluate(() => {
    const reps = typeof window.fn.skipLog.reports === 'function'
      ? window.fn.skipLog.reports()
      : window.fn.skipLog.list();
    return {
      reports: reps,
      fidAfter: window.fn.fidelity.get(),
    };
  });

  const newReports = post.reports.slice(preReportsCount);
  const preSwitchReport = newReports.length > 0
    ? newReports[newReports.length - 1]
    : (post.reports.length > 0 ? post.reports[post.reports.length - 1] : null);

  const gMax = preSwitchReport ? Number(preSwitchReport.ghostMax || 0) : 0;
  const gFr = preSwitchReport ? Number(preSwitchReport.ghostFrames || 0) : 0;

  const failures = [];
  if (!preSwitchReport) {
    failures.push('no pre-switch episode flushed to skipLog on setPrint("jets")');
  } else {
    if (!(gMax >= 0.40 && gFr > 0)) {
      failures.push(`expected pre-switch ghostMax >= 0.40 && ghostFrames > 0, got ghostMax=${gMax}, ghostFrames=${gFr} (reason=${preSwitchReport.reason}, print=${preSwitchReport.print})`);
    }
  }

  return {
    name: '*∞∞ chain ring fast drag + view switch (#5652)',
    pass: failures.length === 0,
    failures,
    detail: `preSwitchFid=(ghostMax=${(preSwitchFid?.ghost?.maxScore || 0).toFixed(3)}, frames=${preSwitchFid?.ghost?.ghostFrames || 0}), flushedEp=(print=${preSwitchReport?.print}, chart=${preSwitchReport?.chart}, reason=${preSwitchReport?.reason}, ghostMax=${gMax}, ghostFrames=${gFr}, swipes=${preSwitchReport?.swipes?.length || 0})`,
  };
}

// Case 4: ** jets plane fast mouse wheel scroll (desktop dark, 09:44:05)
async function checkStarStarJetsWheel(page, frame, box) {
  await setupView(frame, { sig: '**', print: 'jets', chart: 'plane', theme: 'dark' });
  const cx = Math.round(box.x + box.width * 0.5);
  const cy = Math.round(box.y + box.height * 0.5);
  await page.mouse.move(cx, cy);

  // Fast wheel scroll up & down
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(22);
  }
  await page.waitForTimeout(40);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(22);
  }
  await page.waitForTimeout(320);
  await waitFrames(frame, 4);

  const snap = await readAllTelemetry(frame);
  const fid = snap.fid || {};
  const ep = snap.ep || {};
  const gMax = Math.max(fid.ghost?.maxScore || 0, ep.ghostMax || 0);
  const gFr = Math.max(fid.ghost?.ghostFrames || 0, ep.ghostFrames || 0);
  const popEvents = mergePopEvents(fid, ep);
  const anomalies = mergeAnomalies(fid, ep);
  const hasGhost = gMax >= 0.40 && gFr > 0;
  const hasWheelJerk = popEvents.some((e) => e && e.kind === 'wheel-jerk-pop')
    || anomalies.some((a) => a && a.kind === 'wheel-cadence-jerk');

  const failures = [];
  if (!hasGhost && !hasWheelJerk) {
    failures.push(`expected ghostMax>=0.40&&ghostFrames>0 OR wheel-jerk-pop/wheel-cadence-jerk, got ghost=${gMax}/${gFr}, popEvs=[${popEvents.map((e) => e.kind).join(',')}], anoms=[${anomalies.map((a) => a.kind).join(',')}]`);
  }

  return {
    name: '** jets plane fast wheel scroll (desktop dark)',
    pass: failures.length === 0,
    failures,
    detail: formatSnapSummary(snap),
  };
}

// Case 5 baselines:
async function check4Star2PebblesPan(page, frame, cdp, box, isMobile, label) {
  await setupView(frame, { sig: '4*2', print: 'pebbles', chart: 'plane', theme: 'dark' });
  await performDrag(page, cdp, isMobile, box, {
    x0: 0.30,
    y0: 0.52,
    x1: 0.70,
    y1: 0.48,
    steps: isMobile ? 16 : 28,
    stepMs: isMobile ? 14 : 8,
  });
  await page.waitForTimeout(420);
  await waitFrames(frame, 4);

  const snap = await readAllTelemetry(frame);
  const pops = snap.fid?.pops || 0;
  const failures = [];
  if (pops !== 0) failures.push(`expected pops === 0, got ${pops}`);

  return {
    name: `4*2 pebbles plane drag/pan (${label})`,
    pass: failures.length === 0,
    failures,
    detail: formatSnapSummary(snap),
  };
}

async function checkJetsPlayBaseline(frame, sig, chart, label) {
  await setupView(frame, { sig, print: 'jets', chart, theme: 'dark' });
  await frame.evaluate(() => window.fn.goOn(true));
  await frame.waitForTimeout(1500);
  const snap = await readAllTelemetry(frame);
  await frame.evaluate(() => window.fn.goOn(false));

  const pops = snap.fid?.pops || 0;
  const failures = [];
  if (pops !== 0) failures.push(`expected pops === 0, got ${pops}`);

  return {
    name: `${sig} jets ${chart} Play 1.5s (${label})`,
    pass: failures.length === 0,
    failures,
    detail: formatSnapSummary(snap),
  };
}

async function check4Star2JetsZoomBaseline(frame, label) {
  await setupView(frame, { sig: '4*2', print: 'jets', chart: 'plane', zoom: 1, theme: 'dark' });
  await frame.evaluate(() => window.fn.goOn(true));
  await frame.waitForTimeout(1500);
  const snap = await readAllTelemetry(frame);
  await frame.evaluate(() => window.fn.goOn(false));

  const pops = snap.fid?.pops || 0;
  const gFr = snap.fid?.ghost?.ghostFrames || 0;
  const failures = [];
  if (pops !== 0) failures.push(`expected pops === 0, got ${pops}`);
  if (snap.fid?.grade !== 'sharp') failures.push(`expected fid.grade === 'sharp', got '${snap.fid?.grade}'`);
  if (gFr !== 0) failures.push(`expected ghostFrames === 0, got ${gFr}`);

  return {
    name: `4*2 jets plane Play 1.5s (${label})`,
    pass: failures.length === 0,
    failures,
    detail: formatSnapSummary(snap),
  };
}

async function check3Star3PebblesStaticBaseline(frame, label) {
  await setupView(frame, { sig: '3*3', print: 'pebbles', chart: 'plane', theme: 'dark' });
  await frame.waitForTimeout(800);
  await waitFrames(frame, 6);

  const snap = await readAllTelemetry(frame);
  const pops = snap.fid?.pops || 0;
  const failures = [];
  if (pops !== 0) failures.push(`expected pops === 0, got ${pops}`);

  return {
    name: `3*3 pebbles plane static (${label})`,
    pass: failures.length === 0,
    failures,
    detail: formatSnapSummary(snap),
  };
}

async function runDesktopProfile(browser, targetUrl) {
  const label = 'desktop 900x700@2x';
  const ctx = await browser.newContext({
    viewport: { width: 900, height: 700 },
    deviceScaleFactor: 2,
    hasTouch: false,
  });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const results = [];
  try {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    const frame = await resolveAppFrame(page);
    await waitFrames(frame, 8);
    await frame.evaluate(() => {
      if (window.fn?.skipLog?.setEndpoint) window.fn.skipLog.setEndpoint('off');
    });
    const cdp = await ctx.newCDPSession(page);
    const box = await frame.locator('#c2').boundingBox();
    assert.ok(box && box.width > 100 && box.height > 100, `[${label}] #c2 boundingBox missing`);

    results.push(await check4Star2JetsZoomBaseline(frame, label));
    results.push(await check442ChainPlane(page, frame, cdp, box, 'dark'));
    results.push(await check442ChainPlane(page, frame, cdp, box, 'light'));
    results.push(await check238ChainDisc(page, frame, cdp, box, false, label));
    results.push(await checkStarInfInfChainRingSwitch(page, frame, cdp, box));
    results.push(await checkStarStarJetsWheel(page, frame, box));
    results.push(await check4Star2PebblesPan(page, frame, cdp, box, false, label));
    results.push(await checkJetsPlayBaseline(frame, '3333', 'disc', label));
    results.push(await checkJetsPlayBaseline(frame, '237', 'disc', label));
    results.push(await check3Star3PebblesStaticBaseline(frame, label));

    const errFailures = [];
    if (consoleErrors.length) errFailures.push(`console.error(${consoleErrors.length}): ${consoleErrors[0]}`);
    if (pageErrors.length) errFailures.push(`pageerror(${pageErrors.length}): ${pageErrors[0]}`);
    results.push({
      name: `Zero console/page errors (${label})`,
      pass: errFailures.length === 0,
      failures: errFailures,
      detail: `consoleErr=${consoleErrors.length}, pageErr=${pageErrors.length}`,
    });
  } finally {
    await ctx.close();
  }
  return results;
}

async function runMobileProfile(browser, targetUrl) {
  const label = 'mobile 390x844@2.6x';
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2.6,
    hasTouch: true,
    isMobile: true,
  });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const results = [];
  try {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    const frame = await resolveAppFrame(page);
    await waitFrames(frame, 8);
    await frame.evaluate(() => {
      if (window.fn?.skipLog?.setEndpoint) window.fn.skipLog.setEndpoint('off');
    });
    const cdp = await ctx.newCDPSession(page);
    const box = await frame.locator('#c2').boundingBox();
    assert.ok(box && box.width > 100 && box.height > 100, `[${label}] #c2 boundingBox missing`);

    results.push(await check4Star2JetsZoomBaseline(frame, label));
    results.push(await check238ChainDisc(page, frame, cdp, box, true, label));
    results.push(await check4Star2PebblesPan(page, frame, cdp, box, true, label));
    results.push(await checkJetsPlayBaseline(frame, '3333', 'disc', label));
    results.push(await checkJetsPlayBaseline(frame, '237', 'disc', label));
    results.push(await check3Star3PebblesStaticBaseline(frame, label));

    const errFailures = [];
    if (consoleErrors.length) errFailures.push(`console.error(${consoleErrors.length}): ${consoleErrors[0]}`);
    if (pageErrors.length) errFailures.push(`pageerror(${pageErrors.length}): ${pageErrors[0]}`);
    results.push({
      name: `Zero console/page errors (${label})`,
      pass: errFailures.length === 0,
      failures: errFailures,
      detail: `consoleErr=${consoleErrors.length}, pageErr=${pageErrors.length}`,
    });
  } finally {
    await ctx.close();
  }
  return results;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  let serverObj = null;
  let targetUrl = opts.url;
  if (!targetUrl) {
    if (!fs.existsSync(defaultBundle)) {
      throw new Error(`Missing built bundle at ${defaultBundle}; run npm run build first`);
    }
    serverObj = await startLocalServer(defaultBundle);
    targetUrl = serverObj.url;
  }

  const pwUrl = fs.existsSync(PLAYWRIGHT_PATH) ? pathToFileURL(PLAYWRIGHT_PATH).href : 'playwright';
  const { chromium } = await import(pwUrl);
  const browser = await launchBrowser(chromium, !opts.headed);

  const allResults = [];
  try {
    // Run desktop and mobile sequentially to prevent Chrome CPU contention.
    allResults.push(...await runDesktopProfile(browser, targetUrl));
    allResults.push(...await runMobileProfile(browser, targetUrl));
  } finally {
    await browser.close();
    if (serverObj) serverObj.server.close();
  }

  console.log('');
  for (const r of allResults) {
    const tag = r.pass ? 'PASS' : 'FAIL';
    console.log(`[${tag}] ${r.name}`);
    console.log(`       ${r.detail}`);
    if (!r.pass) {
      for (const f of r.failures) console.log(`       FAIL: ${f}`);
    }
  }
  const failed = allResults.filter((r) => !r.pass);
  const passed = allResults.length - failed.length;
  console.log(`\nverify-telemetry-pops summary: ${passed}/${allResults.length} passed, ${failed.length} failed`);
  if (failed.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
