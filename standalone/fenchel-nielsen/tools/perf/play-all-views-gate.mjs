#!/usr/bin/env node
// play-all-views-gate.mjs — Comprehensive Wave 2 Playwright regression gate for Fenchel–Nielsen.
//
// Tests Desktop (1280x800@2x) and Mobile Touch (412x915@2.44x) across:
//   - Hyperbolic Jets Play + Zoom: 24i (z=1.0, z=3.45), 3333 (z=1.5, z=3.0), 222i (1->4), *iii UHP (1, 3), *642, oof
//   - Euclidean Jets Play + Zoom + Paint: 632 (Play + paint stroke), 3*3 (1->4), *x (1->4), 4*2 (Play 4s), 22i, o
//   - Spherical Jets Play + Zoom + Pan: *532 Peirce (z=1.0, z=6.0 curDpr/sphereZoomGL), *432 Globe+Peirce z=3.5 pan, *22 Peirce, *225 Globe
//   - Pebbles: 3*3 Pebbles (multi-color adjacency check), 4*2 Pebbles pan smoothness
//   - Gestures: held-finger drag (0 drag-cadence-jerk), fast swipe > medium swipe launch velocity
//   - Telemetry self-diagnosis: skipLog buildId, gpuMetrics, skipBreakdown, and Intel UHD 630 -> desktop_igpu
//
// Usage:
//   node tools/perf/play-all-views-gate.mjs
//   node tools/perf/play-all-views-gate.mjs --url https://spacesheep.dev/@yaroslavvb/fenchel-nielsen
//   node tools/perf/play-all-views-gate.mjs --screenshots-dir /tmp/fn-shots

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { classifyGpu, createGovernor } from '../../src/governor.js';
import { resetFlags } from '../../src/flags.js';
import { defineKnob, setKnobs, clearForcedKnobs } from '../../src/knobs.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..', '..', '..');
const defaultBundle = path.join(repoRoot, 'docs', 'fenchel-nielsen-cut.html');

const PLAYWRIGHT_PATH = process.env.PLAYWRIGHT_MJS
  || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME_BIN = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function parseArgs(argv) {
  const out = {
    url: '',
    screenshotsDir: '',
    headed: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') out.url = argv[++i] || '';
    else if (a === '--screenshots-dir') out.screenshotsDir = argv[++i] || '';
    else if (a === '--headed') out.headed = true;
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node play-all-views-gate.mjs [--url PAGE_URL] [--screenshots-dir DIR] [--headed]');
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
          && typeof window.fn.fluid === 'function'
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

// Pure-Node PNG decoder (8-bit RGB/RGBA, non-interlaced) so pixel checks work even across strict CSP iframes.
function decodePng(buf) {
  const sig = buf.subarray(0, 8);
  const expected = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!sig.equals(expected)) throw new Error('Invalid PNG signature');
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const rgba = new Uint8Array(width * height * 4);
  const prevRow = new Uint8Array(stride);
  const curRow = new Uint8Array(stride);

  const paeth = (a, b, c) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };

  let inOff = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[inOff++];
    for (let i = 0; i < stride; i++) {
      const x = raw[inOff++];
      const a = i >= bpp ? curRow[i - bpp] : 0;
      const b = prevRow[i];
      const c = i >= bpp ? prevRow[i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (x + paeth(a, b, c)) & 0xff;
      curRow[i] = val;
    }
    const rowOut = y * width * 4;
    if (bpp === 4) {
      rgba.set(curRow, rowOut);
    } else {
      for (let x = 0; x < width; x++) {
        rgba[rowOut + x * 4] = curRow[x * 3];
        rgba[rowOut + x * 4 + 1] = curRow[x * 3 + 1];
        rgba[rowOut + x * 4 + 2] = curRow[x * 3 + 2];
        rgba[rowOut + x * 4 + 3] = 255;
      }
    }
    prevRow.set(curRow);
  }
  return { width, height, rgba };
}

function imageDiffStats(bufA, bufB) {
  const a = decodePng(bufA);
  const b = decodePng(bufB);
  const n = Math.min(a.rgba.length, b.rgba.length);
  let changed = 0;
  let total = 0;
  for (let i = 0; i < n; i += 16) {
    const dr = Math.abs(a.rgba[i] - b.rgba[i]);
    const dg = Math.abs(a.rgba[i + 1] - b.rgba[i + 1]);
    const db = Math.abs(a.rgba[i + 2] - b.rgba[i + 2]);
    if (dr + dg + db > 18) changed++;
    total++;
  }
  return total > 0 ? changed / total : 0;
}

function analyzePebbleColors(pngBuf) {
  const { width, height, rgba } = decodePng(pngBuf);
  const x0 = Math.floor(width * 0.15);
  const x1 = Math.floor(width * 0.85);
  const y0 = Math.floor(height * 0.15);
  const y1 = Math.floor(height * 0.85);
  const step = Math.max(1, Math.floor(Math.min(width, height) / 260));

  // Collect saturated non-background pixels and cluster by RGB distance >= 55.
  const clusters = []; // { r, g, b, count }
  const gridW = Math.ceil((x1 - x0) / step);
  const gridH = Math.ceil((y1 - y0) / step);
  const grid = new Int16Array(gridW * gridH).fill(-1);

  for (let gy = 0, y = y0; y < y1; y += step, gy++) {
    for (let gx = 0, x = x0; x < x1; x += step, gx++) {
      const idx = (y * width + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chroma = maxC - minC;
      // Exclude background (#f3faf8 light / #0a0f0e dark) and dark/gray mirror edges.
      if (chroma < 32 || maxC < 55) continue;

      let best = -1;
      let bestDist = 1e9;
      for (let k = 0; k < clusters.length; k++) {
        const cl = clusters[k];
        const d = Math.hypot(r - cl.r, g - cl.g, b - cl.b);
        if (d < 58 && d < bestDist) {
          best = k;
          bestDist = d;
        }
      }
      if (best < 0) {
        best = clusters.length;
        clusters.push({ r, g, b, count: 1 });
      } else {
        const cl = clusters[best];
        const nextCount = cl.count + 1;
        cl.r = (cl.r * cl.count + r) / nextCount;
        cl.g = (cl.g * cl.count + g) / nextCount;
        cl.b = (cl.b * cl.count + b) / nextCount;
        cl.count = nextCount;
      }
      grid[gy * gridW + gx] = best;
    }
  }

  const totalSamples = gridW * gridH;
  const minClusterCount = Math.max(8, Math.floor(totalSamples * 0.0025));
  const majorIds = new Set();
  const majorColors = [];
  clusters.forEach((c, id) => {
    if (c.count >= minClusterCount) {
      majorIds.add(id);
      majorColors.push({
        id,
        rgb: [Math.round(c.r), Math.round(c.g), Math.round(c.b)],
        count: c.count,
      });
    }
  });

  // Check adjacent major color transitions across small seam gaps (up to 4 grid steps).
  const adjPairs = new Set();
  const recordPair = (a, b) => {
    if (a === b || !majorIds.has(a) || !majorIds.has(b)) return;
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    adjPairs.add(key);
  };
  for (let gy = 0; gy < gridH; gy++) {
    let lastId = -1;
    let gap = 0;
    for (let gx = 0; gx < gridW; gx++) {
      const id = grid[gy * gridW + gx];
      if (id >= 0 && majorIds.has(id)) {
        if (lastId >= 0 && lastId !== id && gap <= 4) recordPair(lastId, id);
        lastId = id;
        gap = 0;
      } else {
        gap++;
      }
    }
  }
  for (let gx = 0; gx < gridW; gx++) {
    let lastId = -1;
    let gap = 0;
    for (let gy = 0; gy < gridH; gy++) {
      const id = grid[gy * gridW + gx];
      if (id >= 0 && majorIds.has(id)) {
        if (lastId >= 0 && lastId !== id && gap <= 4) recordPair(lastId, id);
        lastId = id;
        gap = 0;
      } else {
        gap++;
      }
    }
  }

  return {
    distinctColors: majorColors.length,
    adjacentPairs: adjPairs.size,
    colors: majorColors,
  };
}

async function setupView(frame, { sig, print = 'jets', chart = null, zoom = 1, fluidMode = null }) {
  await frame.evaluate(({ s, p, c, z, fm }) => {
    window.fn.goOn(false);
    if (window.fn.state().dec) window.fn.setDecompose(false);
    const inp = document.getElementById('custom-in');
    if (inp) {
      inp.value = s;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.blur();
    }
    window.fn.setPrint(p);
    if (c) window.fn.setChart(c);
    if (fm && typeof window.fn.setFluidMode === 'function') window.fn.setFluidMode(fm);
    window.fn.setZoom(z);
  }, { s: sig, p: print, c: chart, z: zoom, fm: fluidMode });
  // Wait > 480ms so setZoom/setPrint fidelity suppression expires before measurement begins.
  await frame.waitForTimeout(520);
  await waitFrames(frame, 6);
  await frame.evaluate(() => {
    window.fn.sync.reset();
    window.fn.fidelity.reset();
    window.fn.skipLog.flush('manual');
  });
  await waitFrames(frame, 2);
}

async function readTelemetrySnapshot(frame) {
  return frame.evaluate(() => {
    const ep = window.fn.skipLog.flush('manual');
    const fid = window.fn.fidelity.get();
    const fl = window.fn.fluid();
    const st = window.fn.state();
    const sync = window.fn.sync.get();
    const tier = window.fn.perf.tier();
    const tierEvents = (ep && Array.isArray(ep.tierEvents)) ? ep.tierEvents : [];
    const anomalies = [];
    if (fid && Array.isArray(fid.anomalies)) anomalies.push(...fid.anomalies);
    if (ep && Array.isArray(ep.anomalies)) anomalies.push(...ep.anomalies);
    return {
      ep,
      fid,
      fl,
      st,
      sync,
      tier,
      trip: window.fn.trip(),
      play: window.fn.play(),
      painted: window.fn.painted(),
      tierEvents,
      anomalies,
    };
  });
}

function collectBadTransitions(tierEvents, { allowTier = false } = {}) {
  const bad = [];
  for (const ev of tierEvents || []) {
    if (!ev) continue;
    const k = ev.kind || '';
    if (k === 'child-drop' || k === 'quality-switch') bad.push(k);
    if (!allowTier && k === 'tier') bad.push('tierChg');
  }
  return bad;
}

function countJerks(anomalies) {
  return (anomalies || []).filter((a) => a && a.kind === 'drag-cadence-jerk').length;
}

async function runPlayCheck(page, frame, box, opts) {
  const {
    sig,
    chart = null,
    zoom = 1,
    zoomTo = null,
    durationMs = 1500,
    screenshotPath = null,
    requireSphereZoom = false,
    requireSharpGrade = false,
    requireNotBlurry = false,
    allowTier = false,
    checkPptDpr = null,
  } = opts;

  await setupView(frame, { sig, print: 'jets', chart, zoom, fluidMode: 'pan' });

  // Capture initial visual frame before resetting telemetry so screenshot IPC never stalls the measured Play window.
  const shotA = await page.screenshot({ clip: box });
  await frame.evaluate(() => {
    window.fn.sync.reset();
    window.fn.fidelity.reset();
    window.fn.skipLog.flush('manual');
  });
  await waitFrames(frame, 2);

  const before = await frame.evaluate(() => {
    const mod = window.fn.model();
    return {
      stepCount: window.fn.fluid().stepCount || 0,
      trip: window.fn.trip(),
      kind: mod?.kind || '',
      view: mod?.st?.view ? mod.st.view.slice() : null,
      peircePan: mod?.st?.peircePan ? mod.st.peircePan.slice() : null,
      frameDpr: window.devicePixelRatio || 1,
      canvasRect: (() => {
        const c = document.querySelector('#c2');
        const r = c ? c.getBoundingClientRect() : null;
        return r ? { w: r.width, h: r.height } : null;
      })(),
    };
  });

  await frame.evaluate(() => {
    window.fn.goOn(true);
  });

  const startMs = Date.now();
  const stepsHistory = [before.stepCount];
  let swept = false;
  let lastSampleAt = startMs;

  while (Date.now() - startMs < durationMs) {
    const now = Date.now();
    const elapsed = now - startMs;
    if (zoomTo !== null && !swept) {
      const frac = Math.min(1, elapsed / Math.max(600, durationMs * 0.55));
      const zCur = zoom + (zoomTo - zoom) * frac;
      await frame.evaluate((zVal) => window.fn.setZoom(zVal), zCur);
      if (frac >= 1) swept = true;
    }
    await page.waitForTimeout(zoomTo !== null && !swept ? 40 : 250);
    if (Date.now() - lastSampleAt >= 300) {
      lastSampleAt = Date.now();
      const curStep = await frame.evaluate(() => window.fn.fluid().stepCount || 0);
      stepsHistory.push(curStep);
    }
  }
  const endStep = await frame.evaluate(() => window.fn.fluid().stepCount || 0);
  stepsHistory.push(endStep);

  const snap = await readTelemetrySnapshot(frame);
  const afterView = await frame.evaluate(() => {
    const mod = window.fn.model();
    return {
      view: mod?.st?.view ? mod.st.view.slice() : null,
      peircePan: mod?.st?.peircePan ? mod.st.peircePan.slice() : null,
    };
  });
  const shotB = await page.screenshot({ clip: box });
  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath });
  }
  await frame.evaluate(() => window.fn.goOn(false));

  const stepDelta = stepsHistory[stepsHistory.length - 1] - before.stepCount;
  const tripDelta = snap.trip - before.trip;
  let viewDelta = 0;
  if (before.view && afterView.view) {
    for (let i = 0; i < Math.min(before.view.length, afterView.view.length); i++) {
      viewDelta += Math.abs(afterView.view[i] - before.view[i]);
    }
  }
  if (before.peircePan && afterView.peircePan) {
    for (let i = 0; i < Math.min(before.peircePan.length, afterView.peircePan.length); i++) {
      viewDelta += Math.abs(afterView.peircePan[i] - before.peircePan[i]);
    }
  }
  const pxDiff = imageDiffStats(shotA, shotB);
  const badTr = collectBadTransitions(snap.tierEvents, { allowTier });
  const jerks = countJerks(snap.anomalies);
  const pops = snap.fid?.pops || 0;

  const failures = [];
  if (pops > 0) {
    const ev0 = snap.fid?.events?.[0];
    const popDetail = ev0 ? ` (${ev0.kind}@${Number(ev0.score || 0).toFixed(2)})` : '';
    failures.push(`pops=${pops}${popDetail}`);
  }
  if (stepDelta < 15) failures.push(`frozen fluid stepDelta=${stepDelta}`);
  if (!(tripDelta > 0.005 || (before.kind === 'S' && viewDelta > 0.005))) {
    failures.push(`Play motion did not advance (trip=${tripDelta.toFixed(4)}, view=${viewDelta.toFixed(4)})`);
  }
  if (pxDiff < 0.004) failures.push(`frozen visual frames (pxDiff=${(pxDiff * 100).toFixed(2)}%)`);
  if (badTr.length > 0) failures.push(`transitions=[${badTr.join(',')}]`);
  if (jerks > 0) failures.push(`drag-cadence-jerk=${jerks}`);
  if (requireSphereZoom && !snap.fl?.sphereZoomActive) failures.push('sphereZoomGL inactive');
  if (requireSharpGrade && snap.fid?.grade !== 'sharp') failures.push(`grade=${snap.fid?.grade} (expected sharp)`);
  if (requireNotBlurry && snap.fid?.grade === 'blurry') failures.push('grade=blurry');
  if (checkPptDpr !== null) {
    const effExpectedDpr = Math.min(2, before.frameDpr || checkPptDpr);
    const cssW = before.canvasRect?.w || box.width;
    const obsDpr = cssW > 0 ? (snap.fid?.canvasW || 0) / cssW : 0;
    if (Math.abs(obsDpr - effExpectedDpr) > 0.15) {
      failures.push(`curDpr mismatch obs=${obsDpr.toFixed(2)} exp=${effExpectedDpr.toFixed(2)}`);
    }
    if (!(snap.fid?.ppt > 0 && snap.fid?.worstPpt > 0)) {
      failures.push(`missing ppt/worstPpt (${snap.fid?.ppt}/${snap.fid?.worstPpt})`);
    }
    if (zoom <= 1.1 && snap.fid?.worstPpt < 1.3 * effExpectedDpr) {
      failures.push(`worstPpt too low for DPR=${effExpectedDpr}: ${snap.fid?.worstPpt?.toFixed(2)}`);
    }
  }

  return {
    name: `${sig} ${chart || ''} z=${zoom}${zoomTo !== null ? `->${zoomTo}` : ''} Play ${(durationMs / 1000).toFixed(1)}s`,
    pass: failures.length === 0,
    pops,
    stepDelta,
    pxDiffPct: +(pxDiff * 100).toFixed(1),
    ppt: +(snap.fid?.ppt || 0).toFixed(2),
    worstPpt: +(snap.fid?.worstPpt || 0).toFixed(2),
    sphereZoom: !!snap.fl?.sphereZoomActive,
    hypZoom: !!snap.fl?.hypZoomActive,
    badTr,
    ep: snap.ep,
    failures,
  };
}

async function performPointerStroke(page, cdp, isMobile, box, { x0, y0, x1, y1, dtMs = 180, pauseEndMs = 0 }) {
  const sx = Math.round(box.x + box.width * x0);
  const sy = Math.round(box.y + box.height * y0);
  const ex = Math.round(box.x + box.width * x1);
  const ey = Math.round(box.y + box.height * y1);
  const stepMs = isMobile ? 14 : 8;
  const steps = Math.max(6, Math.round(dtMs / stepMs));

  if (isMobile) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: sx, y: sy, radiusX: 12, radiusY: 12, force: 1, id: 1 }],
    });
    const t0 = performance.now();
    for (let i = 1; i <= steps; i++) {
      const target = t0 + i * stepMs;
      const waitMs = target - performance.now();
      if (waitMs >= 2) await page.waitForTimeout(Math.floor(waitMs));
      const t = i / steps;
      const tx = Math.round(sx + (ex - sx) * t);
      const ty = Math.round(sy + (ey - sy) * t);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: tx, y: ty, radiusX: 12, radiusY: 12, force: 1, id: 1 }],
      });
    }
    if (pauseEndMs > 0) await page.waitForTimeout(pauseEndMs);
    else await page.waitForTimeout(8);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  } else {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: sx, y: sy });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sx, y: sy, button: 'left', clickCount: 1 });
    const t0 = performance.now();
    for (let i = 1; i <= steps; i++) {
      const target = t0 + i * stepMs;
      const waitMs = target - performance.now();
      if (waitMs >= 2) await page.waitForTimeout(Math.floor(waitMs));
      const t = i / steps;
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: Math.round(sx + (ex - sx) * t),
        y: Math.round(sy + (ey - sy) * t),
        button: 'left',
      });
    }
    if (pauseEndMs > 0) await page.waitForTimeout(pauseEndMs);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: ex, y: ey, button: 'left', clickCount: 1 });
  }
}

async function runPlayDirectionResyncCheck(page, frame, sig, zoomTo = 3.0) {
  await setupView(frame, { sig, print: 'jets', chart: 'disc', zoom: 1.0, fluidMode: 'pan' });
  await frame.evaluate(() => window.fn.goOn(true));
  await waitFrames(frame, 8);
  const t0 = await frame.evaluate(() => {
    const p = window.fn.play();
    return p && p.F ? [p.F[0], p.F[3], p.F[6]] : null;
  });
  await frame.evaluate((z) => window.fn.setZoom(z), zoomTo);
  await waitFrames(frame, 8);
  await frame.evaluate(() => window.fn.setZoom(1.0));
  await waitFrames(frame, 10);
  const after = await frame.evaluate(() => {
    const p = window.fn.play();
    return p && p.F ? [p.F[0], p.F[3], p.F[6]] : null;
  });
  await frame.evaluate(() => window.fn.goOn(false));

  const failures = [];
  let dot = 0;
  if (!t0 || !after) {
    failures.push('play frame missing during zoom resync');
  } else {
    dot = t0[0] * after[0] + t0[1] * after[1] - t0[2] * after[2];
    if (!(dot > 0.5)) failures.push(`${sig} Play reversed on zoom resync (dot=${dot.toFixed(3)})`);
  }
  return {
    name: `${sig} zoom 1->${zoomTo}->1 Play direction`,
    pass: failures.length === 0,
    pops: 0,
    stepDelta: 0,
    pxDiffPct: 0,
    ppt: 0,
    worstPpt: 0,
    extra: `dot=${dot.toFixed(3)}`,
    failures,
  };
}

async function run632PaintTest(page, frame, cdp, isMobile, box, screenshotPath = null) {
  await setupView(frame, { sig: '632', print: 'jets', zoom: 1.0, fluidMode: 'draw' });
  await frame.evaluate(() => window.fn.goOn(true));
  await waitFrames(frame, 10);

  const pre = await frame.evaluate(() => ({
    painted: window.fn.painted(),
    trip: window.fn.trip(),
    stepCount: window.fn.fluid().stepCount || 0,
    play: window.fn.play(),
  }));

  await performPointerStroke(page, cdp, isMobile, box, {
    x0: 0.30,
    y0: 0.54,
    x1: 0.70,
    y1: 0.44,
    dtMs: 220,
  });
  await waitFrames(frame, 6);

  const mid = await frame.evaluate(() => ({
    painted: window.fn.painted(),
    trip: window.fn.trip(),
    play: window.fn.play(),
  }));

  await page.waitForTimeout(900);
  const snap = await readTelemetrySnapshot(frame);
  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath });
  }
  await frame.evaluate(() => window.fn.goOn(false));

  const strokesAdded = (snap.painted?.strokes || 0) - (pre.painted?.strokes || 0);
  const splatsAdded = (snap.painted?.splats || 0) - (pre.painted?.splats || 0);
  const brushR = snap.painted?.radius || 0;
  const stepDelta = (snap.fl?.stepCount || 0) - pre.stepCount;
  const tripAfter = snap.trip - mid.trip;
  const badTr = collectBadTransitions(snap.tierEvents);
  const jerks = countJerks(snap.anomalies);
  const pops = snap.fid?.pops || 0;

  const failures = [];
  if (pops > 0) {
    const ev0 = snap.fid?.events?.[0];
    const popDetail = ev0 ? ` (${ev0.kind}@${Number(ev0.score || 0).toFixed(2)})` : '';
    failures.push(`pops=${pops}${popDetail}`);
  }
  if (strokesAdded < 1 || splatsAdded < 2) failures.push(`paint did not register (strokes=${strokesAdded}, splats=${splatsAdded})`);
  if (!(brushR > 0 && brushR <= 0.045)) failures.push(`brush radius out of crisp range: ${brushR.toFixed(4)}`);
  if (mid.play?.kind !== 'go' || snap.play?.kind !== 'go') failures.push(`Play paused by paint (${mid.play?.kind} -> ${snap.play?.kind})`);
  if (!(tripAfter > 0.005)) failures.push(`Play animation froze after paint (${tripAfter.toFixed(4)})`);
  if (stepDelta < 15) failures.push(`fluid frozen stepDelta=${stepDelta}`);
  if (badTr.length > 0) failures.push(`transitions=[${badTr.join(',')}]`);
  if (jerks > 0) failures.push(`drag-cadence-jerk=${jerks}`);

  return {
    name: `632 Play + ${isMobile ? 'touch' : 'mouse'} paint`,
    pass: failures.length === 0,
    pops,
    stepDelta,
    pxDiffPct: 0,
    ppt: +(snap.fid?.ppt || 0).toFixed(2),
    worstPpt: +(snap.fid?.worstPpt || 0).toFixed(2),
    extra: `brushR=${brushR.toFixed(4)}, splats=+${splatsAdded}, play=${snap.play?.kind}`,
    failures,
  };
}

async function runPanCheck(page, frame, cdp, isMobile, box, { sig, print, chart = null, zoom = 1.0 }) {
  await setupView(frame, { sig, print, chart, zoom, fluidMode: 'pan' });
  await performPointerStroke(page, cdp, isMobile, box, {
    x0: 0.34,
    y0: 0.56,
    x1: 0.66,
    y1: 0.42,
    dtMs: 360,
  });
  await waitFrames(frame, 18);
  const snap = await readTelemetrySnapshot(frame);
  const pops = snap.fid?.pops || 0;
  const badTr = collectBadTransitions(snap.tierEvents);
  const jerks = countJerks(snap.anomalies);
  const frames = snap.sync?.frames || 0;

  const failures = [];
  if (pops > 0) {
    const ev0 = snap.fid?.events?.[0];
    const popDetail = ev0 ? ` (${ev0.kind}@${Number(ev0.score || 0).toFixed(2)})` : '';
    failures.push(`pops=${pops}${popDetail}`);
  }
  if (badTr.length > 0) failures.push(`transitions=[${badTr.join(',')}]`);
  if (jerks > 0) failures.push(`drag-cadence-jerk=${jerks}`);
  if (frames < 5) failures.push(`too few rendered frames (${frames})`);

  return {
    name: `${sig} ${print} ${chart || ''} z=${zoom} pan`,
    pass: failures.length === 0,
    pops,
    stepDelta: frames,
    pxDiffPct: 0,
    ppt: +(snap.fid?.ppt || 0).toFixed(2),
    worstPpt: +(snap.fid?.worstPpt || 0).toFixed(2),
    extra: `jerks=${jerks}, frames=${frames}`,
    failures,
  };
}

async function run3Star3PebblesCheck(page, frame, box, screenshotPath = null) {
  await setupView(frame, { sig: '3*3', print: 'pebbles', zoom: 1.0 });
  await waitFrames(frame, 8);
  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath });
  }
  const clipBuf = await page.screenshot({ clip: box });
  const colorRes = analyzePebbleColors(clipBuf);
  const snap = await readTelemetrySnapshot(frame);
  const pops = snap.fid?.pops || 0;

  const failures = [];
  if (pops > 0) {
    const ev0 = snap.fid?.events?.[0];
    const popDetail = ev0 ? ` (${ev0.kind}@${Number(ev0.score || 0).toFixed(2)})` : '';
    failures.push(`pops=${pops}${popDetail}`);
  }
  if (colorRes.distinctColors < 3) {
    failures.push(`expected >=3 distinct pebble colors, got ${colorRes.distinctColors}`);
  }
  if (colorRes.adjacentPairs < 2) {
    failures.push(`expected >=2 adjacent distinct color pairs, got ${colorRes.adjacentPairs}`);
  }

  return {
    name: '3*3 Pebbles multi-color adjacency',
    pass: failures.length === 0,
    pops,
    stepDelta: colorRes.distinctColors,
    pxDiffPct: 0,
    ppt: 0,
    worstPpt: 0,
    extra: `colors=${colorRes.distinctColors}, adjPairs=${colorRes.adjacentPairs}`,
    failures,
  };
}

async function runHeldDragAndSwipeSpeedCheck(page, frame, cdp, isMobile, box) {
  // 1. Held-finger smooth drag (0 drag-cadence-jerk)
  await setupView(frame, { sig: '3333', print: 'jets', chart: 'disc', zoom: 1.0, fluidMode: 'pan' });
  await performPointerStroke(page, cdp, isMobile, box, {
    x0: 0.30,
    y0: 0.52,
    x1: 0.70,
    y1: 0.48,
    dtMs: 420,
  });
  await waitFrames(frame, 12);
  const heldSnap = await readTelemetrySnapshot(frame);
  const heldJerks = countJerks(heldSnap.anomalies);
  const heldPops = heldSnap.fid?.pops || 0;

  // 2. Medium swipe vs fast swipe launch velocity
  await setupView(frame, { sig: '3333', print: 'jets', chart: 'disc', zoom: 1.0, fluidMode: 'pan' });
  await performPointerStroke(page, cdp, isMobile, box, {
    x0: 0.38,
    y0: 0.54,
    x1: 0.58,
    y1: 0.50,
    dtMs: 260,
  });
  await waitFrames(frame, 14);
  const medSnap = await readTelemetrySnapshot(frame);
  const medSwipe = medSnap.ep?.swipes?.[0] || null;

  await setupView(frame, { sig: '3333', print: 'jets', chart: 'disc', zoom: 1.0, fluidMode: 'pan' });
  await performPointerStroke(page, cdp, isMobile, box, {
    x0: 0.20,
    y0: 0.54,
    x1: 0.84,
    y1: 0.46,
    dtMs: 65,
  });
  await waitFrames(frame, 14);
  const fastSnap = await readTelemetrySnapshot(frame);
  const fastSwipe = fastSnap.ep?.swipes?.[0] || null;

  const failures = [];
  if (heldPops > 0) failures.push(`held pops=${heldPops}`);
  if (heldJerks > 0) failures.push(`drag-cadence-jerk=${heldJerks}`);
  if ((medSnap.fid?.pops || 0) > 0) failures.push(`med swipe pops=${medSnap.fid.pops}`);
  if ((fastSnap.fid?.pops || 0) > 0) failures.push(`fast swipe pops=${fastSnap.fid.pops}`);
  if (!medSwipe || !fastSwipe) {
    failures.push(`missing swipe telemetry (med=${!!medSwipe}, fast=${!!fastSwipe})`);
  } else {
    if (!(fastSwipe.vRelease > medSwipe.vRelease * 1.4)) {
      failures.push(`fast vRelease (${fastSwipe.vRelease}) not > 1.4x med (${medSwipe.vRelease})`);
    }
    if (!(fastSwipe.vPeakPx > medSwipe.vPeakPx * 1.4)) {
      failures.push(`fast vPeakPx (${fastSwipe.vPeakPx}) not > 1.4x med (${medSwipe.vPeakPx})`);
    }
  }

  return {
    name: `Held drag & fast>med swipe (${isMobile ? 'touch' : 'mouse'})`,
    pass: failures.length === 0,
    pops: heldPops + (medSnap.fid?.pops || 0) + (fastSnap.fid?.pops || 0),
    stepDelta: 0,
    pxDiffPct: 0,
    ppt: 0,
    worstPpt: 0,
    extra: medSwipe && fastSwipe
      ? `jerks=${heldJerks}, vRel med=${medSwipe.vRelease}->fast=${fastSwipe.vRelease}, vPk med=${medSwipe.vPeakPx}->fast=${fastSwipe.vPeakPx}`
      : `jerks=${heldJerks}`,
    failures,
  };
}

function runIntelUhd630UnitCheck() {
  resetFlags();
  clearForcedKnobs();
  defineKnob('fluid.pressureIters', [14, 10, 8, 6, 5, 4], 14);
  defineKnob('fluid.dyeAdvect', ['maccormack', 'semilag'], 'maccormack');
  defineKnob('fluid.displayFilter', ['catmull', 'bilinear'], 'catmull');
  defineKnob('fluid.shutterTaps', [8, 6, 4, 2, 0], 8);
  defineKnob('fluid.stepRate', [1, 2], 1);
  defineKnob('fluid.drsScale', [1, 0.85, 0.75, 0.62, 0.5], 1);
  defineKnob('fluid.cuspCadence', ['auto', 'half', 'zoom', 'off'], 'auto');
  defineKnob('chain.blurPasses', [2, 1], 2);
  defineKnob('chain.blurTaps', [12, 8, 6], 12);
  defineKnob('gl3.meshLod', ['full', 'coarse'], 'full');
  setKnobs({
    'fluid.pressureIters': null,
    'fluid.dyeAdvect': null,
    'fluid.displayFilter': null,
    'fluid.shutterTaps': null,
    'fluid.stepRate': null,
    'fluid.drsScale': null,
    'fluid.cuspCadence': null,
    'chain.blurPasses': null,
    'chain.blurTaps': null,
    'gl3.meshLod': null,
  });

  const renderer = 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E92) Direct3D11 vs_5_0 ps_5_0, D3D11)';
  const cls = classifyGpu(renderer, { isPhone: false, isTouch: false });
  const gov = createGovernor({ renderer: '', isPhone: false, isTouch: false, search: '', hash: '' });
  let reclassOk = false;
  let govSnap = null;
  try {
    reclassOk = gov.reclassify(renderer);
    govSnap = gov.snapshot();
  } finally {
    gov.dispose();
    resetFlags();
    clearForcedKnobs();
  }

  const failures = [];
  if (cls.gpuClass !== 'desktop_igpu') failures.push(`classifyGpu=${cls.gpuClass}`);
  if (!reclassOk) failures.push('governor.reclassify returned false');
  if (!govSnap || govSnap.gpuClass !== 'desktop_igpu') failures.push(`govSnap.gpuClass=${govSnap?.gpuClass}`);
  if (govSnap && govSnap.tier !== 1) failures.push(`govSnap.tier=${govSnap.tier} expected 1`);

  return {
    name: 'Intel UHD 630 -> desktop_igpu unit/hook',
    pass: failures.length === 0,
    pops: 0,
    stepDelta: 0,
    pxDiffPct: 0,
    ppt: 0,
    worstPpt: 0,
    extra: `class=${govSnap?.gpuClass}, tier=${govSnap?.tier}, floor=${cls.floorTier}`,
    failures,
  };
}

function checkTelemetrySelfDiagnosis(ep, label) {
  const failures = [];
  if (!ep) {
    failures.push('skipLog.flush returned null');
  } else {
    if (typeof ep.buildId !== 'string' || !ep.buildId.trim()) failures.push('missing non-empty buildId');
    const gm = ep.gpuMetrics;
    if (!gm || typeof gm !== 'object') {
      failures.push('missing gpuMetrics');
    } else {
      if (!(gm.fboPassesMax > 0 || gm.fboPasses > 0)) failures.push(`missing fboPasses (${gm.fboPassesMax}/${gm.fboPasses})`);
      if (!(gm.drawCallsMax > 0 || gm.drawCalls > 0)) failures.push(`missing drawCalls (${gm.drawCallsMax}/${gm.drawCalls})`);
      if (!(gm.simRes > 0)) failures.push(`missing simRes (${gm.simRes})`);
      if (!(gm.dyeRes > 0)) failures.push(`missing dyeRes (${gm.dyeRes})`);
    }
    const sb = ep.diagnostics && ep.diagnostics.skipBreakdown;
    if (!sb || typeof sb !== 'object') {
      failures.push('missing diagnostics.skipBreakdown');
    } else {
      for (const k of ['displayExternal', 'shaderCompile', 'fboAlloc', 'gpuBackpressure', 'inputCadence', 'cpuJs']) {
        if (typeof sb[k] !== 'number') failures.push(`skipBreakdown.${k} not a number`);
      }
    }
  }
  return {
    name: `Telemetry self-diagnosis (${label})`,
    pass: failures.length === 0,
    pops: 0,
    stepDelta: 0,
    pxDiffPct: 0,
    ppt: 0,
    worstPpt: 0,
    extra: ep ? `buildId=${ep.buildId}, fboMax=${ep.gpuMetrics?.fboPassesMax}, dcMax=${ep.gpuMetrics?.drawCallsMax}, sim=${ep.gpuMetrics?.simRes}, dye=${ep.gpuMetrics?.dyeRes}` : 'null',
    failures,
  };
}

async function runSuiteForProfile(browser, targetUrl, profile, screenshotsDir) {
  const { label, contextOpts, isMobile, dpr } = profile;
  const ctx = await browser.newContext(contextOpts);
  const page = await ctx.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  const rows = [];
  try {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    const frame = await resolveAppFrame(page);
    await waitFrames(frame, 10);
    await frame.evaluate(() => {
      if (window.fn?.skipLog?.setEndpoint) window.fn.skipLog.setEndpoint('off');
    });

    const cdp = await ctx.newCDPSession(page);
    const box = await frame.locator('#c2').boundingBox();
    assert.ok(box && box.width > 100 && box.height > 100, `[${label}] #c2 boundingBox missing`);

    const shot = (name) => (screenshotsDir ? path.join(screenshotsDir, name) : null);

    // 1. Hyperbolic Jets Play + Zoom
    rows.push(await runPlayCheck(page, frame, box, { sig: '24i', chart: 'disc', zoom: 1.0, durationMs: 1200 }));
    const r24i = await runPlayCheck(page, frame, box, {
      sig: '24i',
      chart: 'disc',
      zoom: 3.45,
      durationMs: 3000,
      screenshotPath: !isMobile ? shot('24i-play-z345.png') : null,
    });
    rows.push(r24i);
    rows.push(await runPlayCheck(page, frame, box, {
      sig: '3333',
      chart: 'disc',
      zoom: 1.5,
      durationMs: 3000,
      screenshotPath: !isMobile ? shot('3333-play-z15.png') : null,
    }));
    rows.push(await runPlayCheck(page, frame, box, { sig: '3333', chart: 'disc', zoom: 3.0, durationMs: 1500 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: '222i', chart: 'disc', zoom: 1.0, zoomTo: 4.0, durationMs: 3000 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: '*iii', chart: 'uhp', zoom: 1.0, durationMs: 1800 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: '*iii', chart: 'uhp', zoom: 3.0, durationMs: 1800 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: '*642', chart: 'disc', zoom: 1.0, durationMs: 1200 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: 'oof', chart: 'disc', zoom: 1.0, durationMs: 1800 }));

    // 2. Euclidean Jets Play + Zoom + Paint
    rows.push(await run632PaintTest(page, frame, cdp, isMobile, box, isMobile ? shot('632-mobile-paint.png') : null));
    rows.push(await runPlayCheck(page, frame, box, { sig: '3*3', zoom: 1.0, zoomTo: 4.0, durationMs: 2200 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: '*x', zoom: 1.0, zoomTo: 4.0, durationMs: 1800 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: '4*2', zoom: 1.0, durationMs: 4000 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: '22i', zoom: 1.0, durationMs: 1200 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: 'o', zoom: 1.0, durationMs: 1200 }));

    // 3. Spherical Jets Play + Zoom + Pan
    rows.push(await runPlayCheck(page, frame, box, {
      sig: '2*2',
      chart: 'globe',
      zoom: 3.21,
      durationMs: 1800,
      requireSphereZoom: true,
      requireSharpGrade: !isMobile,
      requireNotBlurry: true,
      screenshotPath: !isMobile ? shot('2star2-globe-z321.png') : null,
    }));
    rows.push(await runPlayDirectionResyncCheck(page, frame, '*237', 3.0));
    rows.push(await runPlayDirectionResyncCheck(page, frame, '3333', 2.5));
    rows.push(await runPlayCheck(page, frame, box, { sig: '*532', chart: 'peirce', zoom: 1.0, durationMs: 1200, checkPptDpr: dpr }));
    rows.push(await runPlayCheck(page, frame, box, {
      sig: '*532',
      chart: 'peirce',
      zoom: 6.0,
      durationMs: 1500,
      requireSphereZoom: true,
      checkPptDpr: dpr,
      screenshotPath: !isMobile ? shot('star532-peirce-z6.png') : null,
    }));
    rows.push(await runPanCheck(page, frame, cdp, isMobile, box, { sig: '*432', print: 'jets', chart: 'globe', zoom: 3.5 }));
    rows.push(await runPanCheck(page, frame, cdp, isMobile, box, { sig: '*432', print: 'jets', chart: 'peirce', zoom: 3.5 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: '*22', chart: 'peirce', zoom: 1.0, durationMs: 1200 }));
    rows.push(await runPlayCheck(page, frame, box, { sig: '*225', chart: 'globe', zoom: 1.0, durationMs: 1200 }));

    // 4. Pebbles
    rows.push(await run3Star3PebblesCheck(page, frame, box, !isMobile ? shot('3star3-pebbles.png') : null));
    rows.push(await runPanCheck(page, frame, cdp, isMobile, box, { sig: '4*2', print: 'pebbles', zoom: 1.0 }));

    // 5. Held-finger drag & fast swipe
    rows.push(await runHeldDragAndSwipeSpeedCheck(page, frame, cdp, isMobile, box));

    // 6. Telemetry self-diagnosis on live page
    rows.push(checkTelemetrySelfDiagnosis(r24i.ep, label));

    // 7. Console/Page error check
    const errFailures = [];
    if (consoleErrors.length) errFailures.push(`console.error(${consoleErrors.length}): ${consoleErrors[0]}`);
    if (pageErrors.length) errFailures.push(`pageerror(${pageErrors.length}): ${pageErrors[0]}`);
    rows.push({
      name: `Zero console/page errors (${label})`,
      pass: errFailures.length === 0,
      pops: 0,
      stepDelta: 0,
      pxDiffPct: 0,
      ppt: 0,
      worstPpt: 0,
      extra: `consoleErr=${consoleErrors.length}, pageErr=${pageErrors.length}`,
      failures: errFailures,
    });
  } finally {
    await ctx.close();
  }
  return rows.map((r) => ({ profile: label, ...r }));
}

function printSummaryTable(rows) {
  const pad = (s, w) => String(s).padEnd(w).slice(0, w);
  const header = `${pad('Profile', 16)} | ${pad('Status', 6)} | ${pad('Test Case', 42)} | ${pad('Pops', 4)} | ${pad('Steps', 5)} | ${pad('Ppt/Max', 13)} | Details`;
  console.log('\n' + header);
  console.log('-'.repeat(128));
  for (const r of rows) {
    const status = r.pass ? 'PASS' : 'FAIL';
    const pptStr = r.ppt > 0 || r.worstPpt > 0 ? `${r.ppt}/${r.worstPpt}` : '-';
    const detail = r.pass ? (r.extra || (r.pxDiffPct ? `diff=${r.pxDiffPct}%` : 'ok')) : r.failures.join('; ');
    console.log(`${pad(r.profile, 16)} | ${pad(status, 6)} | ${pad(r.name, 42)} | ${pad(r.pops, 4)} | ${pad(r.stepDelta, 5)} | ${pad(pptStr, 13)} | ${detail}`);
  }
  console.log('-'.repeat(128));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.screenshotsDir) {
    fs.mkdirSync(opts.screenshotsDir, { recursive: true });
  }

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
  const browser = await chromium.launch({
    executablePath: fs.existsSync(CHROME_BIN) ? CHROME_BIN : undefined,
    headless: !opts.headed,
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const allRows = [];
  try {
    allRows.push({ profile: 'unit', ...runIntelUhd630UnitCheck() });

    const profiles = [
      {
        label: 'desktop@2x',
        isMobile: false,
        dpr: 2,
        contextOpts: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, hasTouch: false },
      },
      {
        label: 'mobile@2.44x',
        isMobile: true,
        dpr: 2.44,
        contextOpts: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.44, hasTouch: true, isMobile: true },
      },
    ];

    for (const p of profiles) {
      const profileRows = await runSuiteForProfile(browser, targetUrl, p, opts.screenshotsDir);
      allRows.push(...profileRows);
    }
  } finally {
    await browser.close();
    if (serverObj) serverObj.server.close();
  }

  printSummaryTable(allRows);
  const failed = allRows.filter((r) => !r.pass);
  const passed = allRows.length - failed.length;
  console.log(`\nplay-all-views-gate summary: ${passed}/${allRows.length} passed, ${failed.length} failed (url=${opts.url || 'local-bundle'})`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
