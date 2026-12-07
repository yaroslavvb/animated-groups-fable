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
  fracA: [0.30, 0.70],
  macroFracA: [0.35, 0.65],
  bimodalityMin: 0.55,
  macroBimodalityMin: 0.70,
  fractalDim: [1.15, 1.65],
  macroFractalDim: [0.95, 1.45],
  spectrumSlope: [0.90, 2.25],
  kurtosisMin: 2.5,
  laminarDfMax: 1.15,
  activeLevelsMax: 7,
  maxLumaDelta: 0.05,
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
      `maxRebaseMeanLumaDelta=${smoothness.maxRebaseMeanLumaDelta.toFixed(5)}, ` +
      `maxStepMeanLumaDelta=${smoothness.maxStepMeanLumaDelta.toFixed(5)} ` +
      `(limit < ${TARGETS.maxLumaDelta})`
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
  const smoothness = {
    rebaseCount: 0,
    maxRebaseMeanLumaDelta: 0,
    maxStepMeanLumaDelta: 0,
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
    const diveStarted = await page.evaluate(() => {
      window.__turbulence.setDiveSpeed(0.85);
      return {
        diveActive: window.__turbulence.state().diveActive,
        baseOctave: window.__turbulence.state().baseOctave ?? window.__turbulence.state().cam?.baseOctave ?? 0,
        meanLuma: window.__turbulence.sampleSharpness().meanLuma,
      };
    });
    assert(diveStarted.diveActive === true, 'Clicking #btn-dive did not activate Play dive');

    let prevMeanLuma = diveStarted.meanLuma;
    let prevBaseOctave = diveStarted.baseOctave;
    const diveMilestones = [3, 6, 10, 15, 20, 30, 45, 65];
    const shotOctaves = new Set([10, 30, 65]);

    for (const targetOct of diveMilestones) {
      const seg = await page.evaluate(
        ({ target, prevLuma, prevBase }) => {
          let lastLuma = prevLuma;
          let lastBase = prevBase;
          let maxStepDelta = 0;
          let maxRebaseDelta = 0;
          const rebases = [];
          let frames = 0;
          let st = window.__turbulence.state();
          const curLog2 = () => st.log2Zoom ?? st.cam?.log2Zoom ?? 0;

          const stepAndRecord = () => {
            st = window.__turbulence.stepFrames(1, 1 / 60);
            const sharp = window.__turbulence.sampleSharpness();
            const delta = Math.abs(sharp.meanLuma - lastLuma);
            if (delta > maxStepDelta) maxStepDelta = delta;

            const curBase = st.baseOctave ?? st.cam?.baseOctave ?? 0;
            if (curBase !== lastBase) {
              if (delta > maxRebaseDelta) maxRebaseDelta = delta;
              rebases.push({
                fromBase: lastBase,
                toBase: curBase,
                log2Zoom: curLog2(),
                delta,
              });
              lastBase = curBase;
            }
            lastLuma = sharp.meanLuma;
            frames++;
          };

          while (curLog2() < target && frames < 1800) {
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
            lastBase,
            maxStepDelta,
            maxRebaseDelta,
            rebases,
            frames,
          };
        },
        { target: targetOct, prevLuma: prevMeanLuma, prevBase: prevBaseOctave }
      );

      prevMeanLuma = seg.lastLuma;
      prevBaseOctave = seg.lastBase;
      if (seg.maxStepDelta > smoothness.maxStepMeanLumaDelta) {
        smoothness.maxStepMeanLumaDelta = seg.maxStepDelta;
      }
      if (seg.maxRebaseDelta > smoothness.maxRebaseMeanLumaDelta) {
        smoothness.maxRebaseMeanLumaDelta = seg.maxRebaseDelta;
      }
      smoothness.rebases.push(...seg.rebases);
      smoothness.rebaseCount += seg.rebases.length;

      assert(seg.st.diveActive === true, `Play dive deactivated prematurely before L${targetOct}`);
      const reachedLog2 = seg.ms.log2Zoom ?? seg.st.log2Zoom ?? 0;
      assert(reachedLog2 >= targetOct, `Dive did not reach L${targetOct} (got log2Zoom=${reachedLog2})`);

      rows.push(
        validateTurbulentRow(extractMetrics(`Turb L${targetOct}`, seg.ms, seg.sharp, seg.st, seg.samples))
      );
      if (shotOctaves.has(targetOct)) {
        await saveShot(page, `L${targetOct}.png`);
      }
    }

    // Stop Play dive cleanly via #btn-dive
    await page.click('#btn-dive');
    const diveStopped = await page.evaluate(() => window.__turbulence.state().diveActive);
    assert(diveStopped === false, 'Clicking #btn-dive a second time did not stop Play dive');

    assert(smoothness.rebaseCount > 0, 'Expected at least one octave rebase during dive to L65');
    assert(
      smoothness.maxRebaseMeanLumaDelta < TARGETS.maxLumaDelta,
      `Rebase boundary pop detected: maxRebaseMeanLumaDelta=${smoothness.maxRebaseMeanLumaDelta.toFixed(4)} >= ${TARGETS.maxLumaDelta}`
    );
    assert(
      smoothness.maxStepMeanLumaDelta < TARGETS.maxLumaDelta,
      `Per-frame dive pop detected: maxStepMeanLumaDelta=${smoothness.maxStepMeanLumaDelta.toFixed(4)} >= ${TARGETS.maxLumaDelta}`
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

    await mPage.evaluate(() => {
      window.__turbulence.setConfig({ preset: 'mixing', flowSpeed: 2.15, paused: false });
      window.__turbulence.setTrackEdge(true);
      window.__turbulence.clear();
      window.__turbulence.resetView();
      window.__turbulence.stepFrames(60, 1 / 60);
    });

    await mPage.click('#btn-dive');
    const mobDive = await mPage.evaluate(() => {
      window.__turbulence.setDiveSpeed(0.85);
      let st = window.__turbulence.state();
      let frames = 0;
      const curLog2 = () => st.log2Zoom ?? st.cam?.log2Zoom ?? 0;
      while (curLog2() < 12 && frames < 1800) {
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
