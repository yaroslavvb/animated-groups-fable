#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(TOOLS_DIR, '..');

const PLAYWRIGHT_PATH =
  process.env.PLAYWRIGHT_PATH ||
  '/Users/solid/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function argOf(flag, fallback = null) {
  const i = process.argv.indexOf(flag);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const cliUrl = argOf('--url', null);
const cliShots = argOf('--shots', null);
const shotsDir = cliShots ? path.resolve(cliShots) : null;

const TARGETS = {
  fracA: [0.18, 0.82],
  diveMeanFracA: [0.35, 0.65],
  macroFracA: [0.35, 0.65],
  bimodalityMin: 0.45,
  diveMeanBimodalityMin: 0.60,
  macroBimodalityMin: 0.70,
  fractalDim: [1.15, 1.65],
  macroFractalDim: [0.95, 1.45],
  spectrumSlope: [0.90, 2.25],
  kurtosisMin: 2.5,
  laminarDfMax: 1.15,
  activeLevelsMax: 7,
  maxStepLumaDelta: 0.025,
  maxRebaseLumaDelta: 0.015,
  maxRebaseGradDelta: 0.010,
  maxCamVel: 0.35,
  maxCamAccel: 0.85,
  maxZoomRateDelta: 0.02,
  maxRmsPhiDiff: 0.22,
  maxEdgeAppearFrac: 0.06,
};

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

async function waitForReady(page) {
  await page.waitForFunction(
    () => Boolean(window.__turbulence && window.__turbulence.state().stats.frameIndex >= 2),
    null,
    { timeout: 15000 }
  );
}

function fmtZoomFromLog2(log2Zoom) {
  if (log2Zoom < 10) return `${Math.pow(2, log2Zoom).toFixed(1)}x`;
  if (log2Zoom < 20) return `${Math.round(Math.pow(2, log2Zoom))}x`;
  const log10 = log2Zoom * Math.LOG10E * Math.LN2;
  const exp = Math.floor(log10);
  const mant = Math.pow(10, log10 - exp);
  return `${mant.toFixed(1)}e${exp}x`;
}

function computeBartlettSlope(spectra, kMin = 4, kMaxCap = 32) {
  if (!Array.isArray(spectra) || spectra.length === 0) return null;
  const kBins = spectra[0]?.kBins || [];
  const len = kBins.length;
  if (len === 0) return null;
  const avgPower = new Float64Array(len);
  let valid = 0;
  for (const sp of spectra) {
    if (!sp?.power || sp.power.length < len) continue;
    for (let i = 0; i < len; i++) avgPower[i] += sp.power[i];
    valid++;
  }
  if (valid === 0) return null;
  for (let i = 0; i < len; i++) avgPower[i] /= valid;

  const kMax = Math.min(kMaxCap, Math.floor(len / 2));
  const xs = [];
  const ys = [];
  for (let i = 0; i < len; i++) {
    const k = kBins[i];
    const p = avgPower[i];
    if (k >= kMin && k <= kMax && p > 1e-30) {
      xs.push(Math.log(k));
      ys.push(Math.log(p));
    }
  }
  if (xs.length < 2) return 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < xs.length; i++) {
    sx += xs[i];
    sy += ys[i];
  }
  const mx = sx / xs.length;
  const my = sy / ys.length;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - mx;
    sxx += dx * dx;
    sxy += dx * (ys[i] - my);
  }
  return sxx > 1e-24 ? -sxy / sxx : 0;
}

function extractMetrics(label, ms, sharp, st, samples = null) {
  let fracA = ms.split?.fracA ?? ms.fracA ?? 0;
  let bimodality = ms.split?.bimodality ?? ms.bimodality ?? 0;
  let fractalDim = ms.fractal?.dimension ?? ms.fractalDim ?? ms.dimension ?? 0;
  let kurtosis = ms.intermittency?.kurtosis ?? ms.kurtosis ?? 0;
  let activeLevels = ms.activeLevels ?? st.stats?.activeLevels ?? 0;
  let glError = ms.glError ?? st.stats?.glError ?? -1;
  let nanCount = ms.nanCount ?? sharp?.nanCount ?? 0;
  let spectrumSlope = ms.spectrum?.slope ?? ms.spectrumSlope ?? ms.slope ?? 0;

  if (Array.isArray(samples) && samples.length > 0) {
    let sFA = 0;
    let sBimod = 0;
    let sDf = 0;
    let sKurt = 0;
    let sCount = 0;
    for (const s of samples) {
      if (!s) continue;
      sFA += s.split?.fracA ?? s.fracA ?? 0;
      sBimod += s.split?.bimodality ?? s.bimodality ?? 0;
      sDf += s.fractal?.dimension ?? s.fractalDim ?? s.dimension ?? 0;
      sKurt += s.intermittency?.kurtosis ?? s.kurtosis ?? 0;
      activeLevels = Math.max(activeLevels, s.activeLevels ?? activeLevels);
      const ge = s.glError ?? 0;
      glError = glError !== 0 ? glError : ge;
      nanCount = Math.max(nanCount, s.nanCount ?? 0);
      sCount++;
    }
    if (sCount > 0) {
      fracA = sFA / sCount;
      bimodality = sBimod / sCount;
      fractalDim = sDf / sCount;
      kurtosis = sKurt / sCount;
    }
    const bartlettSlope = computeBartlettSlope(samples.map((s) => s?.spectrum));
    if (bartlettSlope !== null) spectrumSlope = bartlettSlope;
  }

  const log2Zoom = ms.log2Zoom ?? st.log2Zoom ?? st.cam?.log2Zoom ?? 0;
  const baseOctave = ms.baseOctave ?? st.baseOctave ?? st.cam?.baseOctave ?? 0;
  const viewLevel = ms.viewLevel ?? st.stats?.viewLevel ?? Math.floor(log2Zoom);

  return {
    label,
    log2Zoom,
    zoomStr: fmtZoomFromLog2(log2Zoom),
    baseOctave,
    viewLevel,
    activeLevels,
    fracA,
    bimodality,
    fractalDim,
    spectrumSlope,
    kurtosis,
    glError,
    nanCount,
    meanLuma: sharp?.meanLuma ?? null,
    gradEnergy: sharp?.gradEnergy ?? null,
  };
}

function validateTurbulentRow(row, { macro = false } = {}) {
  const errs = [];
  const fracBounds = macro ? TARGETS.macroFracA : TARGETS.fracA;
  const bimodMin = macro ? TARGETS.macroBimodalityMin : TARGETS.bimodalityMin;
  const dfBounds = macro ? TARGETS.macroFractalDim : TARGETS.fractalDim;
  if (!(row.fracA >= fracBounds[0] && row.fracA <= fracBounds[1])) {
    errs.push(`fracA=${row.fracA.toFixed(3)} outside [${fracBounds.join(', ')}]`);
  }
  if (!(row.bimodality > bimodMin)) {
    errs.push(`bimodality=${row.bimodality.toFixed(3)} <= ${bimodMin}`);
  }
  if (!(row.fractalDim >= dfBounds[0] && row.fractalDim <= dfBounds[1])) {
    errs.push(`D_f=${row.fractalDim.toFixed(3)} outside [${dfBounds.join(', ')}]`);
  }
  if (!(row.spectrumSlope >= TARGETS.spectrumSlope[0] && row.spectrumSlope <= TARGETS.spectrumSlope[1])) {
    errs.push(`slope=${row.spectrumSlope.toFixed(3)} outside [${TARGETS.spectrumSlope.join(', ')}]`);
  }
  if (!(row.kurtosis > TARGETS.kurtosisMin)) {
    errs.push(`kurtosis=${row.kurtosis.toFixed(3)} <= ${TARGETS.kurtosisMin}`);
  }
  if (!(row.activeLevels <= TARGETS.activeLevelsMax)) {
    errs.push(`activeLevels=${row.activeLevels} > ${TARGETS.activeLevelsMax}`);
  }
  if (row.glError !== 0) errs.push(`glError=${row.glError}`);
  if (row.nanCount !== 0) errs.push(`nanCount=${row.nanCount}`);
  for (const e of errs) assert(false, `${row.label}: ${e}`);
  row.ok = errs.length === 0;
  return row;
}

function validateLaminarRow(row) {
  const errs = [];
  if (!(row.fractalDim < TARGETS.laminarDfMax)) {
    errs.push(`D_f=${row.fractalDim.toFixed(3)} >= ${TARGETS.laminarDfMax}`);
  }
  if (!(row.activeLevels <= TARGETS.activeLevelsMax)) {
    errs.push(`activeLevels=${row.activeLevels} > ${TARGETS.activeLevelsMax}`);
  }
  if (row.glError !== 0) errs.push(`glError=${row.glError}`);
  if (row.nanCount !== 0) errs.push(`nanCount=${row.nanCount}`);
  for (const e of errs) assert(false, `${row.label}: ${e}`);
  row.ok = errs.length === 0;
  return row;
}

function pad(str, width, right = false) {
  const s = String(str);
  if (s.length >= width) return s;
  const fill = ' '.repeat(width - s.length);
  return right ? fill + s : s + fill;
}

function printComparisonTable(rows, smoothness) {
  console.log('\n=== Infinite-Scale Turbulence Statistics vs. Literature Targets ===');
  console.log(
    `Targets (Turbulent): fracA in [${TARGETS.fracA[0].toFixed(2)}, ${TARGETS.fracA[1].toFixed(2)}] (~0.50)` +
      ` | bimod > ${TARGETS.bimodalityMin}` +
      ` | D_f in [${TARGETS.fractalDim[0]}, ${TARGETS.fractalDim[1]}] (~4/3=1.33)` +
      ` | slope in [${TARGETS.spectrumSlope[0]}, ${TARGETS.spectrumSlope[1]}] (~5/3=1.67)` +
      ` | kurt > ${TARGETS.kurtosisMin}` +
      ` | active <= ${TARGETS.activeLevelsMax} | glErr=0 | NaN=0`
  );
  console.log(`Target  (Laminar L10): D_f < ${TARGETS.laminarDfMax} (flat interface contrast)`);

  const header = [
    pad('Stage', 15),
    pad('log2Z', 7, true),
    pad('Zoom', 10, true),
    pad('Base', 5, true),
    pad('Act', 4, true),
    pad('fracA', 7, true),
    pad('Bimod', 7, true),
    pad('D_f', 7, true),
    pad('Slope', 7, true),
    pad('Kurt', 7, true),
    pad('glE', 4, true),
    pad('NaN', 4, true),
    pad('Status', 6),
  ].join(' | ');
  console.log('-'.repeat(header.length));
  console.log(header);
  console.log('-'.repeat(header.length));

  for (const r of rows) {
    console.log(
      [
        pad(r.label, 15),
        pad(r.log2Zoom.toFixed(1), 7, true),
        pad(r.zoomStr, 10, true),
        pad(r.baseOctave, 5, true),
        pad(r.activeLevels, 4, true),
        pad(r.fracA.toFixed(3), 7, true),
        pad(r.bimodality.toFixed(3), 7, true),
        pad(r.fractalDim.toFixed(3), 7, true),
        pad(r.spectrumSlope.toFixed(3), 7, true),
        pad(r.kurtosis.toFixed(2), 7, true),
        pad(r.glError, 4, true),
        pad(r.nanCount, 4, true),
        pad(r.ok ? 'PASS' : 'FAIL', 6),
      ].join(' | ')
    );
  }
  console.log('-'.repeat(header.length));
  console.log(
    `Dive Smoothness: rebases=${smoothness.rebaseCount}, ` +
      `maxRebaseMeanLumaDelta=${smoothness.maxRebaseMeanLumaDelta.toFixed(5)} (<${TARGETS.maxRebaseLumaDelta}), ` +
      `maxStepMeanLumaDelta=${smoothness.maxStepMeanLumaDelta.toFixed(5)} (<${TARGETS.maxStepLumaDelta}), ` +
      `maxRebaseGradDelta=${smoothness.maxRebaseGradDelta.toFixed(5)} (<${TARGETS.maxRebaseGradDelta})`
  );
  console.log(
    `Dive Kinematics: maxCamVel=${smoothness.maxCamVel.toFixed(4)} vh/s (<${TARGETS.maxCamVel}), ` +
      `maxCamAccel=${smoothness.maxCamAccel.toFixed(4)} vh/s^2 (<${TARGETS.maxCamAccel}), ` +
      `maxZoomRateDelta=${smoothness.maxZoomRateDelta.toFixed(5)} oct/s (<${TARGETS.maxZoomRateDelta})`
  );
  console.log(
    `Transition Seam (${smoothness.seamSamples} blend frames): ` +
      `maxRmsPhiDiff=${smoothness.maxRmsPhiDiff.toFixed(4)} (<${TARGETS.maxRmsPhiDiff}), ` +
      `maxEdgeAppearFrac=${smoothness.maxEdgeAppearFrac.toFixed(4)} (<${TARGETS.maxEdgeAppearFrac})`
  );
  if (smoothness.rebases.length > 0) {
    console.log(
      `Rebase events (${smoothness.rebases.length}): ` +
        smoothness.rebases
          .slice(0, 12)
          .map((rb) => `${rb.fromBase}->${rb.toBase}@L${rb.log2Zoom.toFixed(2)}(d=${rb.delta.toFixed(4)})`)
          .join(', ') +
        (smoothness.rebases.length > 12 ? ', ...' : '')
    );
  }
  console.log('');
}

async function saveShot(page, name) {
  if (!shotsDir) return;
  await page.screenshot({ path: path.join(shotsDir, name) });
}

async function main() {
  if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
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

  const rows = [];
  const diveRows = [];
  const smoothness = {
    rebaseCount: 0,
    maxRebaseMeanLumaDelta: 0,
    maxStepMeanLumaDelta: 0,
    maxRebaseGradDelta: 0,
    maxCamVel: 0,
    maxCamAccel: 0,
    maxZoomRateDelta: 0,
    maxRmsPhiDiff: 0,
    maxEdgeAppearFrac: 0,
    seamSamples: 0,
    rebases: [],
  };

  try {
    // =========================================================================
    // DESKTOP 1280x800@2x: Continuous Play Dive + Deep Jumps + Laminar Contrast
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
    await page.evaluate(() => window.__turbulence.setManualClock(true));

    // L0 baseline in Turbulent regime (let macro Kelvin-Helmholtz billows roll up over 3s)
    const l0Raw = await page.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 2.15, paused: false });
      window.__turbulence.setTrackEdge(true);
      window.__turbulence.clear();
      window.__turbulence.resetView();
      const st = window.__turbulence.stepFrames(180, 1 / 60);
      const ms = window.__turbulence.measureStatistics();
      const sharp = window.__turbulence.sampleSharpness();
      return { st, ms, sharp };
    });
    rows.push(validateTurbulentRow(extractMetrics('Turb L0', l0Raw.ms, l0Raw.sharp, l0Raw.st), { macro: true }));
    await saveShot(page, 'L0.png');

    // Click #btn-dive (Play) and continuously dive across L3..L65
    await page.click('#btn-dive');
    const diveSpeedOct = 0.65;
    const diveStarted = await page.evaluate((spd) => {
      window.__turbulence.setDiveSpeed(spd);
      const st = window.__turbulence.state();
      const sharp = window.__turbulence.sampleSharpness();
      return {
        diveActive: st.diveActive,
        baseOctave: st.baseOctave ?? st.cam?.baseOctave ?? 0,
        log2Zoom: st.log2Zoom ?? st.cam?.log2Zoom ?? 0,
        velX: st.diveVel?.x ?? 0,
        velY: st.diveVel?.y ?? 0,
        meanLuma: sharp.meanLuma,
        gradEnergy: sharp.gradEnergy,
      };
    }, diveSpeedOct);
    assert(diveStarted.diveActive === true, 'Clicking #btn-dive did not activate Play dive');

    let prevMeanLuma = diveStarted.meanLuma;
    let prevGradEnergy = diveStarted.gradEnergy;
    let prevBaseOctave = diveStarted.baseOctave;
    let prevLog2 = diveStarted.log2Zoom;
    let prevVelX = diveStarted.velX;
    let prevVelY = diveStarted.velY;
    const diveMilestones = [3, 6, 10, 15, 20, 30, 45, 65];
    const shotOctaves = new Set([10, 30, 65]);

    const mergeSegSmoothness = (seg) => {
      prevMeanLuma = seg.lastLuma;
      prevGradEnergy = seg.lastGrad;
      prevBaseOctave = seg.lastBase;
      prevLog2 = seg.lastLog2;
      prevVelX = seg.lastVelX;
      prevVelY = seg.lastVelY;
      if (seg.maxStepDelta > smoothness.maxStepMeanLumaDelta) smoothness.maxStepMeanLumaDelta = seg.maxStepDelta;
      if (seg.maxRebaseDelta > smoothness.maxRebaseMeanLumaDelta) smoothness.maxRebaseMeanLumaDelta = seg.maxRebaseDelta;
      if (seg.maxRebaseGradDelta > smoothness.maxRebaseGradDelta) smoothness.maxRebaseGradDelta = seg.maxRebaseGradDelta;
      if (seg.maxCamVel > smoothness.maxCamVel) smoothness.maxCamVel = seg.maxCamVel;
      if (seg.maxCamAccel > smoothness.maxCamAccel) smoothness.maxCamAccel = seg.maxCamAccel;
      if (seg.maxZoomRateDelta > smoothness.maxZoomRateDelta) smoothness.maxZoomRateDelta = seg.maxZoomRateDelta;
      if (seg.maxRmsPhiDiff > smoothness.maxRmsPhiDiff) smoothness.maxRmsPhiDiff = seg.maxRmsPhiDiff;
      if (seg.maxEdgeAppearFrac > smoothness.maxEdgeAppearFrac) smoothness.maxEdgeAppearFrac = seg.maxEdgeAppearFrac;
      smoothness.seamSamples += seg.seamSamples;
      smoothness.rebases.push(...seg.rebases);
      smoothness.rebaseCount += seg.rebases.length;
    };

    for (const targetOct of diveMilestones) {
      const seg = await page.evaluate(
        ({ target, spd, prevLuma, prevGrad, prevBase, prevZ, prevVX, prevVY }) => {
          const dt = 1 / 60;
          let lastLuma = prevLuma;
          let lastGrad = prevGrad;
          let lastBase = prevBase;
          let lastLog2 = prevZ;
          let lastVelX = prevVX;
          let lastVelY = prevVY;
          let maxStepDelta = 0;
          let maxRebaseDelta = 0;
          let maxRebaseGradDelta = 0;
          let maxCamVel = 0;
          let maxCamAccel = 0;
          let maxZoomRateDelta = 0;
          let maxRmsPhiDiff = 0;
          let maxEdgeAppearFrac = 0;
          let seamSamples = 0;
          const rebases = [];
          let frames = 0;
          let st = window.__turbulence.state();
          const curLog2 = () => st.log2Zoom ?? st.cam?.log2Zoom ?? 0;

          const stepAndRecord = () => {
            st = window.__turbulence.stepFrames(1, dt);
            const sharp = window.__turbulence.sampleSharpness();
            const delta = Math.abs(sharp.meanLuma - lastLuma);
            const gDelta = Math.abs(sharp.gradEnergy - lastGrad);
            if (delta > maxStepDelta) maxStepDelta = delta;

            const z = curLog2();
            const vx = st.diveVel?.x ?? 0;
            const vy = st.diveVel?.y ?? 0;
            const camVel = Math.hypot(vx, vy);
            const camAccel = Math.hypot(vx - lastVelX, vy - lastVelY) / dt;
            const zRateDelta = Math.abs((z - lastLog2) / dt - spd);
            if (camVel > maxCamVel) maxCamVel = camVel;
            if (camAccel > maxCamAccel) maxCamAccel = camAccel;
            if (zRateDelta > maxZoomRateDelta) maxZoomRateDelta = zRateDelta;

            const blend = st.stats?.blend ?? 0;
            if (blend > 0.05 && blend < 0.95) {
              const seam = window.__turbulence.sampleTransitionSeam();
              if (seam.hasHi) {
                seamSamples++;
                if (seam.rmsPhiDiff > maxRmsPhiDiff) maxRmsPhiDiff = seam.rmsPhiDiff;
                if (seam.edgeAppearFrac > maxEdgeAppearFrac) maxEdgeAppearFrac = seam.edgeAppearFrac;
              }
            }

            const curBase = st.baseOctave ?? st.cam?.baseOctave ?? 0;
            if (curBase !== lastBase) {
              if (delta > maxRebaseDelta) maxRebaseDelta = delta;
              if (gDelta > maxRebaseGradDelta) maxRebaseGradDelta = gDelta;
              rebases.push({
                fromBase: lastBase,
                toBase: curBase,
                log2Zoom: z,
                delta,
              });
              lastBase = curBase;
            }
            lastLuma = sharp.meanLuma;
            lastGrad = sharp.gradEnergy;
            lastLog2 = z;
            lastVelX = vx;
            lastVelY = vy;
            frames++;
          };

          while (curLog2() < target && frames < 2400) {
            stepAndRecord();
          }

          // Collect 6-frame ensemble samples across 15 frames (spaced 3 frames apart)
          const samples = [];
          let ms = window.__turbulence.measureStatistics();
          samples.push(ms);
          for (let f = 0; f < 15; f++) {
            stepAndRecord();
            if (f % 3 === 2) {
              ms = window.__turbulence.measureStatistics();
              samples.push(ms);
            }
          }
          const sharp = window.__turbulence.sampleSharpness();
          return {
            st,
            ms,
            samples,
            sharp,
            lastLuma,
            lastGrad,
            lastBase,
            lastLog2,
            lastVelX,
            lastVelY,
            maxStepDelta,
            maxRebaseDelta,
            maxRebaseGradDelta,
            maxCamVel,
            maxCamAccel,
            maxZoomRateDelta,
            maxRmsPhiDiff,
            maxEdgeAppearFrac,
            seamSamples,
            rebases,
            frames,
          };
        },
        {
          target: targetOct,
          spd: diveSpeedOct,
          prevLuma: prevMeanLuma,
          prevGrad: prevGradEnergy,
          prevBase: prevBaseOctave,
          prevZ: prevLog2,
          prevVX: prevVelX,
          prevVY: prevVelY,
        }
      );

      mergeSegSmoothness(seg);

      assert(seg.st.diveActive === true, `Play dive deactivated prematurely before L${targetOct}`);
      const reachedLog2 = seg.ms.log2Zoom ?? seg.st.log2Zoom ?? 0;
      assert(reachedLog2 >= targetOct, `Dive did not reach L${targetOct} (got log2Zoom=${reachedLog2})`);

      const row = validateTurbulentRow(extractMetrics(`Turb L${targetOct}`, seg.ms, seg.sharp, seg.st, seg.samples));
      rows.push(row);
      diveRows.push(row);
      if (shotOctaves.has(targetOct)) {
        await saveShot(page, `L${targetOct}.png`);
      }

      if (targetOct === 10) {
        // Capture 4-frame octave-transition seam filmstrip across L10 -> L11 (blend ~ 0.0, 0.33, 0.66, 1.0)
        const filmTargets = [
          { name: 'seam-00.png', minCont: 11.0, minBlend: 0.0 },
          { name: 'seam-33.png', minCont: 11.0, minBlend: 0.30 },
          { name: 'seam-66.png', minCont: 11.0, minBlend: 0.62 },
          { name: 'seam-99.png', minCont: 11.0, minBlend: 0.96 },
        ];
        for (const ft of filmTargets) {
          const fSeg = await page.evaluate(
            ({ minCont, minBlend, spd, prevLuma, prevGrad, prevBase, prevZ, prevVX, prevVY }) => {
              const dt = 1 / 60;
              let lastLuma = prevLuma;
              let lastGrad = prevGrad;
              let lastBase = prevBase;
              let lastLog2 = prevZ;
              let lastVelX = prevVX;
              let lastVelY = prevVY;
              let maxStepDelta = 0;
              let maxRebaseDelta = 0;
              let maxRebaseGradDelta = 0;
              let maxCamVel = 0;
              let maxCamAccel = 0;
              let maxZoomRateDelta = 0;
              let maxRmsPhiDiff = 0;
              let maxEdgeAppearFrac = 0;
              let seamSamples = 0;
              const rebases = [];
              let st = window.__turbulence.state();
              let steps = 0;
              while (
                ((st.stats?.cont ?? 0) < minCont || (st.stats?.blend ?? 0) < minBlend) &&
                steps < 300
              ) {
                st = window.__turbulence.stepFrames(1, dt);
                const sharp = window.__turbulence.sampleSharpness();
                const delta = Math.abs(sharp.meanLuma - lastLuma);
                const gDelta = Math.abs(sharp.gradEnergy - lastGrad);
                if (delta > maxStepDelta) maxStepDelta = delta;
                const z = st.log2Zoom ?? st.cam?.log2Zoom ?? 0;
                const vx = st.diveVel?.x ?? 0;
                const vy = st.diveVel?.y ?? 0;
                const camVel = Math.hypot(vx, vy);
                const camAccel = Math.hypot(vx - lastVelX, vy - lastVelY) / dt;
                const zRateDelta = Math.abs((z - lastLog2) / dt - spd);
                if (camVel > maxCamVel) maxCamVel = camVel;
                if (camAccel > maxCamAccel) maxCamAccel = camAccel;
                if (zRateDelta > maxZoomRateDelta) maxZoomRateDelta = zRateDelta;
                const blend = st.stats?.blend ?? 0;
                if (blend > 0.05 && blend < 0.95) {
                  const seam = window.__turbulence.sampleTransitionSeam();
                  if (seam.hasHi) {
                    seamSamples++;
                    if (seam.rmsPhiDiff > maxRmsPhiDiff) maxRmsPhiDiff = seam.rmsPhiDiff;
                    if (seam.edgeAppearFrac > maxEdgeAppearFrac) maxEdgeAppearFrac = seam.edgeAppearFrac;
                  }
                }
                const curBase = st.baseOctave ?? st.cam?.baseOctave ?? 0;
                if (curBase !== lastBase) {
                  if (delta > maxRebaseDelta) maxRebaseDelta = delta;
                  if (gDelta > maxRebaseGradDelta) maxRebaseGradDelta = gDelta;
                  rebases.push({ fromBase: lastBase, toBase: curBase, log2Zoom: z, delta });
                  lastBase = curBase;
                }
                lastLuma = sharp.meanLuma;
                lastGrad = sharp.gradEnergy;
                lastLog2 = z;
                lastVelX = vx;
                lastVelY = vy;
                steps++;
              }
              return {
                lastLuma,
                lastGrad,
                lastBase,
                lastLog2,
                lastVelX,
                lastVelY,
                maxStepDelta,
                maxRebaseDelta,
                maxRebaseGradDelta,
                maxCamVel,
                maxCamAccel,
                maxZoomRateDelta,
                maxRmsPhiDiff,
                maxEdgeAppearFrac,
                seamSamples,
                rebases,
              };
            },
            {
              minCont: ft.minCont,
              minBlend: ft.minBlend,
              spd: diveSpeedOct,
              prevLuma: prevMeanLuma,
              prevGrad: prevGradEnergy,
              prevBase: prevBaseOctave,
              prevZ: prevLog2,
              prevVX: prevVelX,
              prevVY: prevVelY,
            }
          );
          mergeSegSmoothness(fSeg);
          await saveShot(page, ft.name);
        }
      }
    }

    // Stop Play dive cleanly via #btn-dive
    await page.click('#btn-dive');
    const diveStopped = await page.evaluate(() => window.__turbulence.state().diveActive);
    assert(diveStopped === false, 'Clicking #btn-dive a second time did not stop Play dive');

    const meanDiveFracA = diveRows.reduce((acc, r) => acc + r.fracA, 0) / Math.max(1, diveRows.length);
    const meanDiveBimod = diveRows.reduce((acc, r) => acc + r.bimodality, 0) / Math.max(1, diveRows.length);
    assert(
      meanDiveFracA >= TARGETS.diveMeanFracA[0] && meanDiveFracA <= TARGETS.diveMeanFracA[1],
      `Mean dive fracA=${meanDiveFracA.toFixed(3)} outside [${TARGETS.diveMeanFracA.join(', ')}]`
    );
    assert(
      meanDiveBimod > TARGETS.diveMeanBimodalityMin,
      `Mean dive bimodality=${meanDiveBimod.toFixed(3)} <= ${TARGETS.diveMeanBimodalityMin}`
    );

    assert(smoothness.rebaseCount > 0, 'Expected at least one octave rebase during dive to L65');
    assert(
      smoothness.maxRebaseMeanLumaDelta < TARGETS.maxRebaseLumaDelta,
      `Rebase boundary pop detected: maxRebaseMeanLumaDelta=${smoothness.maxRebaseMeanLumaDelta.toFixed(4)} >= ${TARGETS.maxRebaseLumaDelta}`
    );
    assert(
      smoothness.maxStepMeanLumaDelta < TARGETS.maxStepLumaDelta,
      `Per-frame dive pop detected: maxStepMeanLumaDelta=${smoothness.maxStepMeanLumaDelta.toFixed(4)} >= ${TARGETS.maxStepLumaDelta}`
    );
    assert(
      smoothness.maxRebaseGradDelta < TARGETS.maxRebaseGradDelta,
      `Rebase gradient pop detected: maxRebaseGradDelta=${smoothness.maxRebaseGradDelta.toFixed(4)} >= ${TARGETS.maxRebaseGradDelta}`
    );
    assert(
      smoothness.maxCamVel < TARGETS.maxCamVel,
      `Dive lateral velocity jerky: maxCamVel=${smoothness.maxCamVel.toFixed(4)} >= ${TARGETS.maxCamVel}`
    );
    assert(
      smoothness.maxCamAccel < TARGETS.maxCamAccel,
      `Dive lateral acceleration jerky: maxCamAccel=${smoothness.maxCamAccel.toFixed(4)} >= ${TARGETS.maxCamAccel}`
    );
    assert(
      smoothness.maxZoomRateDelta < TARGETS.maxZoomRateDelta,
      `Dive zoom rate uneven: maxZoomRateDelta=${smoothness.maxZoomRateDelta.toFixed(5)} >= ${TARGETS.maxZoomRateDelta}`
    );
    assert(smoothness.seamSamples >= 5, `Expected >= 5 transition seam samples, got ${smoothness.seamSamples}`);
    assert(
      smoothness.maxRmsPhiDiff < TARGETS.maxRmsPhiDiff,
      `Multi-scale transition ghosting detected: maxRmsPhiDiff=${smoothness.maxRmsPhiDiff.toFixed(4)} >= ${TARGETS.maxRmsPhiDiff}`
    );
    assert(
      smoothness.maxEdgeAppearFrac < TARGETS.maxEdgeAppearFrac,
      `New edges appearing across multi-scale transition: maxEdgeAppearFrac=${smoothness.maxEdgeAppearFrac.toFixed(4)} >= ${TARGETS.maxEdgeAppearFrac}`
    );

    // Deep jump + 120-frame evolution at log2Zoom = 120 (~10^36x)
    const l120Raw = await page.evaluate(() => {
      window.__turbulence.setTrackEdge(true);
      window.__turbulence.setLogZoom(120);
      let st = window.__turbulence.stepFrames(120, 1 / 60);
      const samples = [];
      let ms = window.__turbulence.measureStatistics();
      samples.push(ms);
      for (let i = 0; i < 5; i++) {
        st = window.__turbulence.stepFrames(3, 1 / 60);
        ms = window.__turbulence.measureStatistics();
        samples.push(ms);
      }
      const sharp = window.__turbulence.sampleSharpness();
      return { st, ms, samples, sharp };
    });
    rows.push(
      validateTurbulentRow(extractMetrics('Turb L120', l120Raw.ms, l120Raw.sharp, l120Raw.st, l120Raw.samples))
    );

    // Deep jump + 120-frame evolution at log2Zoom = 1100 (~10^331x, beyond Number.MAX_VALUE)
    const l1100Raw = await page.evaluate(() => {
      window.__turbulence.setTrackEdge(true);
      window.__turbulence.setLogZoom(1100);
      let st = window.__turbulence.stepFrames(120, 1 / 60);
      const samples = [];
      let ms = window.__turbulence.measureStatistics();
      samples.push(ms);
      for (let i = 0; i < 5; i++) {
        st = window.__turbulence.stepFrames(3, 1 / 60);
        ms = window.__turbulence.measureStatistics();
        samples.push(ms);
      }
      const sharp = window.__turbulence.sampleSharpness();
      return { st, ms, samples, sharp };
    });
    rows.push(
      validateTurbulentRow(extractMetrics('Turb L1100', l1100Raw.ms, l1100Raw.sharp, l1100Raw.st, l1100Raw.samples))
    );
    await saveShot(page, 'L1100.png');

    // Laminar contrast check at log2Zoom = 10 (flowSpeed: 0.35 -> D_f < 1.15)
    const lamL10Raw = await page.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 0.35, paused: false });
      window.__turbulence.clear();
      window.__turbulence.resetView();
      window.__turbulence.setTrackEdge(true);
      window.__turbulence.stepFrames(60, 1 / 60);
      window.__turbulence.setLogZoom(10);
      const st = window.__turbulence.stepFrames(60, 1 / 60);
      const ms = window.__turbulence.measureStatistics();
      const sharp = window.__turbulence.sampleSharpness();
      return { st, ms, sharp };
    });
    rows.push(validateLaminarRow(extractMetrics('Laminar L10', lamL10Raw.ms, lamL10Raw.sharp, lamL10Raw.st)));

    checkNoErrors(errors, 'desktop');
    await desktopCtx.close();

    // =========================================================================
    // MOBILE 390x844@2x mid-dive check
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
    await mPage.waitForTimeout(200);
    await mPage.evaluate(() => window.__turbulence.setManualClock(true));

    await mPage.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 2.15, paused: false });
      window.__turbulence.setTrackEdge(true);
      window.__turbulence.clear();
      window.__turbulence.resetView();
      window.__turbulence.stepFrames(60, 1 / 60);
    });

    await mPage.click('#btn-dive');
    const mobDive = await mPage.evaluate(() => {
      window.__turbulence.setDiveSpeed(0.65);
      let st = window.__turbulence.state();
      let frames = 0;
      const curLog2 = () => st.log2Zoom ?? st.cam?.log2Zoom ?? 0;
      while (curLog2() < 12 && frames < 2400) {
        st = window.__turbulence.stepFrames(4, 1 / 60);
        frames += 4;
      }
      const samples = [];
      let ms = window.__turbulence.measureStatistics();
      samples.push(ms);
      for (let i = 0; i < 5; i++) {
        st = window.__turbulence.stepFrames(3, 1 / 60);
        ms = window.__turbulence.measureStatistics();
        samples.push(ms);
      }
      const sharp = window.__turbulence.sampleSharpness();
      return {
        st,
        ms,
        samples,
        sharp,
        docScrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    });
    assert(mobDive.st.diveActive === true, 'Mobile Play dive did not stay active mid-dive');
    assert(
      mobDive.docScrollW <= mobDive.innerW,
      `Mobile mid-dive horizontal overflow: ${mobDive.docScrollW} > ${mobDive.innerW}`
    );
    rows.push(
      validateTurbulentRow(extractMetrics('Mob Dive L12', mobDive.ms, mobDive.sharp, mobDive.st, mobDive.samples))
    );
    await saveShot(mPage, 'mobile-mid-dive.png');

    checkNoErrors(mErrors, 'mobile');
    await mobileCtx.close();

    printComparisonTable(rows, smoothness);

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
