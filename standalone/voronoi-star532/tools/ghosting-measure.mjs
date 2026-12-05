#!/usr/bin/env node
// ghosting-measure.mjs — Quantitative Perceptual Retinal Multi-Imprint Ghosting Benchmark
// for standalone/voronoi-star532.
//
// Directly measures the stroboscopic "multiple imprints of the white line on your eye" artifact
// by capturing consecutive rendered WebGL2 frames on a sample-and-hold display timeline,
// integrating them through a Kelly-Watson human retinal persistence kernel (tau0 = 15 ms, 60 ms
// window) across stationary gaze (alpha=0), partial pursuit (alpha=0.5), and smooth pursuit (alpha=1),
// and comparing against a 32x temporally supersampled continuous (~1920-3840 Hz) ground truth.
//
// Metrics reported per mode:
//   - imprints   : distinct white-line peaks on stationary retina per moving mirror line (1.0 = zero multi-imprints)
//   - valley%    : Michelson modulation between consecutive white-line imprints (0% = seamless, 100% = stark black gaps)
//   - whiteSGI%  : normalized RMS retinal ghosting error of white mirror lines vs infinite-Hz continuous motion
//   - fullSGI%   : normalized RMS retinal ghosting error of full luminance (ribbons + lines) vs continuous motion
//   - pursuit%   : smooth-pursuit (alpha=1.0) retinal RMS deviation vs continuous reference
//
// Usage:
//   node tools/ghosting-measure.mjs
//   node tools/ghosting-measure.mjs --json

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const hasJson = args.includes('--json');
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

// Exact SO(3) helpers matching src/sph.js
const mul3 = (A, B) => [
  A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
  A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
  A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
];
const rotY = (th) => {
  const c = Math.cos(th), s = Math.sin(th);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
};

// Camera orientation placing a crisp vertical white mirror great circle (x = 0) dead center
// on the equator so its horizontal velocity is pure equatorial speed v = speed * Rpx.
// Canonical P2=(0,0,1), Mirror x=0 runs vertically through (0, y, z) on screen when view = I3!
const V_VERTICAL_MIRROR = [1, 0, 0, 0, 1, 0, 0, 0, 1];

// sRGB [0..255] -> physical linear [0..1]
const SRGB_LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255;
  SRGB_LUT[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

// Kelly-Watson human visual temporal impulse response (tau0 = 15 ms, peak at 15 ms, ~60 ms window)
function eyeWeight(ageMs, tau0 = 15) {
  if (ageMs <= 0) return 0;
  return (ageMs / tau0) * Math.exp(1 - ageMs / tau0);
}

/**
 * Compute retinal persistence profile R(u; alpha) from a sequence of held frames.
 * frames: [{ startMs, endMs, lum: Float32Array(W), white: Float32Array(W) }]
 * speedPxMs: equatorial linear speed in target pixels/ms (positive = leftward motion)
 */
function simulateRetina(frames, { winStartMs, winEndMs, alpha, speedPxMs, subMs = 0.5 }) {
  const W = frames[0].lum.length;
  const outLum = new Float64Array(W);
  const outWhite = new Float64Array(W);
  let wTotal = 0;

  let fi = 0;
  for (let t = winStartMs + 0.5 * subMs; t < winEndMs; t += subMs) {
    while (fi + 1 < frames.length && t >= frames[fi].endMs) fi++;
    const f = frames[fi];
    const age = winEndMs - t;
    const w = eyeWeight(age);
    if (w <= 0) continue;
    wTotal += w;
    // Eye moves leftward by alpha * speedPxMs * (t - winMid)
    const shift = alpha * speedPxMs * (t - 0.5 * (winStartMs + winEndMs));
    const lum = f.lum, whi = f.white;
    for (let x = 0; x < W; x++) {
      const sx = x - shift;
      const x0 = Math.floor(sx);
      if (x0 < 0 || x0 + 1 >= W) continue;
      const frac = sx - x0;
      outLum[x] += w * (lum[x0] * (1 - frac) + lum[x0 + 1] * frac);
      outWhite[x] += w * (whi[x0] * (1 - frac) + whi[x0 + 1] * frac);
    }
  }
  const invW = wTotal > 0 ? 1 / wTotal : 1;
  for (let x = 0; x < W; x++) {
    outLum[x] *= invW;
    outWhite[x] *= invW;
  }
  return { lum: outLum, white: outWhite };
}

// Phase-aligned normalized RMS error (%) — removes constant sub-frame latency shift so pure
// stroboscopic / multi-imprint distortion is isolated from harmless constant phase offset.
function rmsErrorPct(disp, ref, maxLagPx = 28, margin = 56) {
  let mean = 0, n = 0;
  for (let i = margin; i < ref.length - margin; i++) { mean += ref[i]; n++; }
  mean /= Math.max(1, n);
  let den = 0;
  for (let i = margin; i < ref.length - margin; i++) {
    const r = ref[i] - mean;
    den += r * r;
  }
  if (den <= 1e-12) return 0;
  const lim = Math.min(maxLagPx, margin - 4);
  let bestNum = Infinity;
  for (let lag = -lim; lag <= lim; lag++) {
    let num = 0;
    for (let i = margin; i < ref.length - margin; i++) {
      const d = disp[i + lag] - ref[i];
      num += d * d;
    }
    if (num < bestNum) bestNum = num;
  }
  return 100 * Math.sqrt(bestNum / den);
}

/**
 * Analyze the stationary-eye retinal image of a single isolated moving white mirror line:
 * returns { imprints (local peak count), valleyPct (peak-to-valley Michelson modulation %) }.
 */
function measureWhiteLineImprints(whiteProfile, { centerX, halfSpan }) {
  const lo = Math.max(2, Math.floor(centerX - halfSpan));
  const hi = Math.min(whiteProfile.length - 3, Math.ceil(centerX + halfSpan));
  let maxV = 0;
  for (let x = lo; x <= hi; x++) if (whiteProfile[x] > maxV) maxV = whiteProfile[x];
  if (maxV < 0.015) return { imprints: 0, valleyPct: 0, maxV };

  // Find distinct local maxima above 15% of peak height
  const peaks = [];
  for (let x = lo + 1; x <= hi - 1; x++) {
    const v = whiteProfile[x];
    if (v >= 0.15 * maxV && v >= whiteProfile[x - 1] && v >= whiteProfile[x + 1]) {
      // Merge flat plateaus within 2 px
      if (!peaks.length || x - peaks[peaks.length - 1].x > 2) peaks.push({ x, v });
      else if (v > peaks[peaks.length - 1].v) peaks[peaks.length - 1] = { x, v };
    }
  }

  // Filter out tiny noise ripples (< 5% prominence relative to deeper adjacent valley)
  const strongPeaks = [];
  let maxMod = 0;
  for (let i = 0; i < peaks.length; i++) {
    const p = peaks[i];
    if (i === 0) { strongPeaks.push(p); continue; }
    const prev = strongPeaks[strongPeaks.length - 1];
    let minVal = Math.min(prev.v, p.v);
    for (let x = prev.x; x <= p.x; x++) if (whiteProfile[x] < minVal) minVal = whiteProfile[x];
    const peakAvg = 0.5 * (prev.v + p.v);
    const mod = (peakAvg - minVal) / Math.max(1e-6, peakAvg + minVal);
    if (mod >= 0.04) {
      strongPeaks.push(p);
      if (mod > maxMod) maxMod = mod;
    } else if (p.v > prev.v) {
      strongPeaks[strongPeaks.length - 1] = p;
    }
  }
  return {
    imprints: Math.max(1, strongPeaks.length),
    valleyPct: +(maxMod * 100).toFixed(1),
    maxV: +maxV.toFixed(4),
  };
}

const html = fs.readFileSync(siteHtml);
const srv = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${srv.address().port}/`;

const browser = await chromium.launch({
  headless: true,
  executablePath: fs.existsSync(chromeBin) ? chromeBin : undefined,
  args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
});

try {
  // Exact Pixel 9/10 portrait viewport @ 2x DPR, Dark Bright mode (maximum white-line contrast)
  const ctx = await browser.newContext({ viewport: { width: 448, height: 875 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(baseUrl + '#theme=dark&palette=bright', { waitUntil: 'load' });
  await page.waitForFunction(() => window.star532 && window.star532.state().frames >= 1);

  const geom = await page.evaluate(() => {
    const c = document.getElementById('gl');
    const r = c.getBoundingClientRect();
    const dpr = c.width / r.width;
    const Rpx = Math.max(10, (0.94 * Math.min(r.width, r.height)) / 2);
    return { wPx: c.width, hPx: c.height, W: r.width, H: r.height, dpr, Rpx };
  });

  // Helper to capture an equatorial strip of 8 rows around y = hPx/2 as raw sRGB bytes
  const stripX0 = Math.round(geom.wPx * 0.16);
  const stripW = Math.round(geom.wPx * 0.68);
  const stripH = 8;
  const stripY0 = Math.round(geom.hPx / 2 - stripH / 2);

  async function captureFrames(specs) {
    const rawList = await page.evaluate(({ specs, sx, sy, sw, sh }) => {
      const c = document.getElementById('gl');
      const gl = c.getContext('webgl2');
      const buf = new Uint8Array(sw * sh * 4);
      const out = [];
      for (const s of specs) {
        window.star532.renderFrame({
          view: s.view,
          omega: s.omega,
          open: s.open,
          blurKind: s.blurKind,
          blurMode: s.blurMode,
          chart: 'globe',
          palette: 'bright',
          dark: true,
          marks: true,
        });
        gl.readPixels(sx, sy, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        // Average vertically over the 8 equatorial rows in linear RGB on JS side -> return compact array
        out.push(Array.from(buf));
      }
      return out;
    }, { specs, sx: stripX0, sy: stripY0, sw: stripW, sh: stripH });

    return rawList.map((bytes, idx) => {
      const lum = new Float32Array(stripW);
      const white = new Float32Array(stripW);
      for (let x = 0; x < stripW; x++) {
        let lr = 0, lg = 0, lb = 0;
        for (let y = 0; y < stripH; y++) {
          const o = (y * stripW + x) * 4;
          lr += SRGB_LUT[bytes[o]];
          lg += SRGB_LUT[bytes[o + 1]];
          lb += SRGB_LUT[bytes[o + 2]];
        }
        lr /= stripH; lg /= stripH; lb /= stripH;
        lum[x] = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
        white[x] = Math.min(lr, lg, lb); // Pure achromatic white mirror line signal!
      }
      return { startMs: specs[idx].startMs, endMs: specs[idx].endMs, lum, white };
    });
  }

  async function evalScenario({ label, hz, speedRad, skipIndex = -1, modes }) {
    const Tms = 1000 / hz;
    const Tsec = 1 / hz;
    const winMs = 64; // 64 ms retinal persistence integration window
    const padBefore = 2; // lead frames so Tent overlaps cleanly
    const nFrames = Math.ceil(winMs / Tms) + 4;
    const totalMs = nFrames * Tms;
    const winStartMs = padBefore * Tms;
    const winEndMs = winStartMs + winMs;
    const midMs = 0.5 * (winStartMs + winEndMs);

    // At t = midMs, place the vertical white mirror line right at center (view = V_VERTICAL_MIRROR)
    // Spinning left: R_screen(t) = rotY(-speed * t), so view(t) = V0 * R_screen(t)^T = V0 * rotY(+speed * t)
    const viewAt = (tMs) => mul3(V_VERTICAL_MIRROR, rotY(speedRad * ((tMs - midMs) / 1000)));
    const omega = { wx: 0, wy: -speedRad, wz: 0 };
    const speedPxMs = (speedRad * geom.Rpx * geom.dpr) / 1000;
    const stepCssPx = speedRad * Tsec * geom.Rpx;

    // 1) Continuous infinite-Hz reference (32 sub-frames per display refresh -> 1920-3840 Hz!)
    const subN = Math.max(120, Math.round((winMs / Tms) * 16));
    const subDt = winMs / subN;
    const refSpecs = [];
    for (let i = 0; i < subN; i++) {
      const t0 = winStartMs + i * subDt;
      refSpecs.push({
        startMs: t0,
        endMs: t0 + subDt,
        view: viewAt(t0 + 0.5 * subDt),
        omega: null,
        open: 0,
        blurKind: 'off',
        blurMode: 'flow',
      });
    }
    const refFrames = await captureFrames(refSpecs);
    const refRet = {};
    for (const alpha of [0, 0.5, 1.0]) {
      refRet[alpha] = simulateRetina(refFrames, { winStartMs, winEndMs, alpha, speedPxMs });
    }

    // 2) Evaluate each rendering mode on the sample-and-hold display timeline
    const rows = [];
    for (const m of modes) {
      const specs = [];
      let prevRendered = null;
      for (let k = 0; k < nFrames; k++) {
        const startMs = k * Tms;
        const endMs = (k + 1) * Tms;
        const isSkipped = k === skipIndex;
        if (isSkipped && prevRendered) {
          // Skipped frame: display holds the previous frame's buffer for another Tms!
          specs.push({ ...prevRendered, startMs, endMs });
          continue;
        }
        const openSec = m.blurKind === '2f' ? 2 * Tsec : (m.blurKind === 'off' ? 0 : Tsec);
        // Frame k displays content ending at startMs (so blur integrates backwards [startMs - T, startMs])
        const spec = {
          startMs,
          endMs,
          view: viewAt(startMs + Tms),
          omega,
          open: openSec,
          blurKind: m.blurKind,
          blurMode: m.blurMode,
        };
        specs.push(spec);
        prevRendered = spec;
      }
      const frames = await captureFrames(specs);
      const ret0 = simulateRetina(frames, { winStartMs, winEndMs, alpha: 0.0, speedPxMs });
      const ret5 = simulateRetina(frames, { winStartMs, winEndMs, alpha: 0.5, speedPxMs });
      const ret1 = simulateRetina(frames, { winStartMs, winEndMs, alpha: 1.0, speedPxMs });

      const imp = measureWhiteLineImprints(ret0.white, {
        centerX: stripW / 2,
        halfSpan: Math.min(stripW * 0.42, Math.max(30, speedPxMs * winMs * 0.65)),
      });
      const lagLim = Math.min(48, Math.ceil(stepCssPx * geom.dpr * 1.3) + 6);
      const whiteSgi0 = rmsErrorPct(ret0.white, refRet[0].white, lagLim);
      const whiteSgi5 = rmsErrorPct(ret5.white, refRet[0.5].white, lagLim);
      const fullSgi0 = rmsErrorPct(ret0.lum, refRet[0].lum, lagLim);
      const fullSgi5 = rmsErrorPct(ret5.lum, refRet[0.5].lum, lagLim);
      const pursuitErr = rmsErrorPct(ret1.lum, refRet[1.0].lum, lagLim);

      rows.push({
        mode: m.name,
        imprints: imp.imprints,
        valleyPct: imp.valleyPct,
        whiteSGI: +((whiteSgi0 + whiteSgi5) / 2).toFixed(1),
        fullSGI: +((fullSgi0 + fullSgi5) / 2).toFixed(1),
        pursuitErr: +pursuitErr.toFixed(1),
      });
    }
    return { label, hz, speedRad, stepCssPx: +stepCssPx.toFixed(1), skipIndex, rows };
  }

  const allModes = [
    { name: 'Off (Sharp)', blurKind: 'off', blurMode: 'flow' },
    { name: '1f Exact', blurKind: '1f', blurMode: 'exact' },
    { name: '1f Flow', blurKind: '1f', blurMode: 'flow' },
    { name: 'Tent Exact', blurKind: 'tent', blurMode: 'exact' },
    { name: 'Tent Flow', blurKind: 'tent', blurMode: 'flow' },
    { name: '2f Flow', blurKind: '2f', blurMode: 'flow' },
  ];

  const report = [
    await evalScenario({ label: '60 Hz @ 2.5 r/s (Play / Fling on Pixel)', hz: 60, speedRad: 2.5, modes: allModes }),
    await evalScenario({ label: '60 Hz @ 4.5 r/s (Fast Flick on Pixel)', hz: 60, speedRad: 4.5, modes: allModes }),
    await evalScenario({ label: '120 Hz @ 4.5 r/s (Fast Touch Swipe on Pixel)', hz: 120, speedRad: 4.5, modes: allModes }),
    await evalScenario({
      label: '60 Hz @ 3.5 r/s WITH 1 SKIPPED FRAME vs 0 SKIPS',
      hz: 60,
      speedRad: 3.5,
      skipIndex: 4,
      modes: [
        { name: 'Off (1 skip)', blurKind: 'off', blurMode: 'flow' },
        { name: '1f Flow (1 skip)', blurKind: '1f', blurMode: 'flow' },
        { name: 'Tent Flow (1 skip)', blurKind: 'tent', blurMode: 'flow' },
      ],
    }),
  ];

  if (hasJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\nPerceptual Retinal Multi-Imprint Ghosting Benchmark (Pixel 9/10 ${geom.W}x${geom.H}@${geom.dpr}x, Dark Bright)\n`);
    for (const sc of report) {
      console.log(`=== ${sc.label} (step = ${sc.stepCssPx} CSS px/frame) ===`);
      console.log('  Mode                 | Imprints | Valley% | White SGI% | Full SGI% | Pursuit%');
      console.log('  ---------------------+----------+---------+------------+-----------+---------');
      for (const r of sc.rows) {
        console.log(
          `  ${r.mode.padEnd(20)} | ${String(r.imprints).padStart(8)} | ${String(r.valleyPct + '%').padStart(7)} | ${String(r.whiteSGI + '%').padStart(10)} | ${String(r.fullSGI + '%').padStart(9)} | ${String(r.pursuitErr + '%').padStart(8)}`
        );
      }
      console.log('');
    }
  }

  await ctx.close();
} finally {
  await browser.close();
  srv.close();
}
