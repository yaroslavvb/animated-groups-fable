#!/usr/bin/env node
// bench-desktop.mjs — Representative Fenchel–Nielsen benchmark runner for Desktop Chrome (Playwright + Metal WebGL2).
//
// Usage:
//   node tools/perf/bench-desktop.mjs [--mode real|headless-120] [--viewport desktop|mobile]
//                                     [--filter <regex>] [--with-native] [--headed]
//                                     [--out <json>] [--site <dir>]
//
// Notes on --mode real (m5-mbp):
//   Empirically verified on M5 MacBook Pro: headless Chrome with Metal WebGL2 and WITHOUT
//   --disable-gpu-vsync / --disable-frame-rate-limit paces cleanly at 60.0 Hz vsync after
//   a 300ms warmup (min=16.50ms, p50=16.70ms, p99=16.80ms, 0 frames >20ms over 181 frames).
//   Use --headed to run with a visible window, or --mode headless-120 to inject the virtual
//   8.3333 ms 120 Hz pacer (with vsync disabled) to inspect raw frame budgets.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getScenarios } from './scenarios.mjs';
import { startStaticServer, runScenario, getInPageProbeBootstrap, round2, round3 } from './probe.mjs';

function parseArgs(argv) {
  const opt = {
    mode: 'real',
    viewport: 'desktop',
    filter: null,
    withNative: false,
    headed: false,
    out: null,
    site: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (k === 'with-native') opt.withNative = true;
    else if (k === 'headed') opt.headed = true;
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) opt[k] = argv[++i];
  }
  if (opt.mode !== 'real' && opt.mode !== 'headless-120') {
    throw new Error(`Invalid --mode ${opt.mode}; expected real or headless-120`);
  }
  if (opt.viewport !== 'desktop' && opt.viewport !== 'mobile') {
    throw new Error(`Invalid --viewport ${opt.viewport}; expected desktop or mobile`);
  }
  return opt;
}

function resolvePlaywrightPath() {
  const candidates = [
    process.env.PLAYWRIGHT_MJS,
    path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'),
    '/Users/solid/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs',
    '/Users/yaroslavvb/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs',
  ].filter(Boolean);
  for (const c of candidates) if (fs.existsSync(c)) return pathToFileURL(c).href;
  return 'playwright';
}

function metricsToMap(metrics) {
  const out = {};
  for (const m of metrics || []) out[m.name] = m.value;
  return out;
}

function diffCdpMetrics(before, after) {
  const countKeys = ['LayoutCount', 'RecalcStyleCount'];
  const secKeys = ['LayoutDuration', 'RecalcStyleDuration', 'ScriptDuration', 'TaskDuration'];
  const out = {};
  for (const k of countKeys) out[k] = Math.round((after[k] || 0) - (before[k] || 0));
  for (const k of secKeys) out[`${k}Ms`] = round3(((after[k] || 0) - (before[k] || 0)) * 1000);
  out.JSHeapUsedMB = round2((after.JSHeapUsedSize || 0) / (1024 * 1024));
  out.JSHeapDeltaKB = round2(((after.JSHeapUsedSize || 0) - (before.JSHeapUsedSize || 0)) / 1024);
  return out;
}

const opt = parseArgs(process.argv.slice(2));
const here = path.dirname(new URL(import.meta.url).pathname);
const siteDir = path.resolve(opt.site || path.join(here, '..', '..', 'site'));
if (!fs.existsSync(path.join(siteDir, 'index.html'))) {
  throw new Error(`Built site not found at ${siteDir}; run npm run build first`);
}

const scenarios = getScenarios({ withNative: opt.withNative, filter: opt.filter });
if (!scenarios.length) {
  console.error(`No scenarios matched filter: ${opt.filter}`);
  process.exit(2);
}

const { chromium } = await import(resolvePlaywrightPath());
const chromeBin = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const srv = await startStaticServer(siteDir, 0);
const baseUrl = `http://127.0.0.1:${srv.port}/index.html`;

const launchArgs = [
  '--use-gl=angle',
  '--use-angle=metal',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
];
if (opt.mode === 'headless-120') {
  launchArgs.push('--disable-frame-rate-limit', '--disable-gpu-vsync');
}

const browser = await chromium.launch({
  headless: opt.mode === 'headless-120' ? true : !opt.headed,
  executablePath: fs.existsSync(chromeBin) ? chromeBin : undefined,
  args: launchArgs,
});

const results = [];
let errors = 0;

try {
  const vp = opt.viewport === 'mobile'
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }
    : { viewport: { width: 1280, height: 960 }, deviceScaleFactor: 2, hasTouch: false };

  const ctx = await browser.newContext(vp);
  if (opt.mode === 'headless-120') {
    await ctx.addInitScript(() => {
      const PERIOD = 1000 / 120;
      let nextId = 1, queue = new Map(), timer = 0, vNow = performance.now();
      function pump() {
        timer = 0;
        const wall = performance.now();
        while (vNow + PERIOD <= wall + 0.25) vNow += PERIOD;
        const ts = vNow;
        const batch = [...queue.entries()];
        queue.clear();
        for (const [, cb] of batch) { try { cb(ts); } catch (e) { console.error(e); } }
        if (queue.size) schedule();
      }
      function schedule() { if (!timer) timer = setTimeout(pump, Math.max(0, (vNow + PERIOD) - performance.now())); }
      window.requestAnimationFrame = (cb) => { const id = nextId++; queue.set(id, cb); schedule(); return id; };
      window.cancelAnimationFrame = (id) => { queue.delete(id); };
    });
  }
  await ctx.addInitScript(getInPageProbeBootstrap());

  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));

  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');

  // Probe GPU renderer string on an initial blank/app load
  await page.goto(baseUrl, { waitUntil: 'load' });
  const envInfo = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    let gpu = '';
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    }
    return {
      userAgent: navigator.userAgent,
      dpr: window.devicePixelRatio,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      gpu,
    };
  });

  const adapter = {
    baseUrl,
    inputMode: opt.viewport === 'mobile' ? 'touch' : 'mouse',
    async navigate(url) {
      await page.goto(url, { waitUntil: 'load' });
    },
    async evalJs(fn, arg) {
      return typeof fn === 'string' ? page.evaluate(fn) : page.evaluate(fn, arg);
    },
    async cdpSend(method, params) {
      return cdp.send(method, params);
    },
    async onBeforeGesture() {
      const { metrics } = await cdp.send('Performance.getMetrics');
      return metricsToMap(metrics);
    },
    async onAfterGesture(_sc, beforeMap) {
      const { metrics } = await cdp.send('Performance.getMetrics');
      return { cdpMetrics: diffCdpMetrics(beforeMap, metricsToMap(metrics)) };
    },
  };

  console.log(`Desktop bench (${opt.mode}, ${opt.viewport}, ${scenarios.length} scenarios) | GPU: ${envInfo.gpu}`);

  for (let i = 0; i < scenarios.length; i++) {
    const sc = scenarios[i];
    const tag = `[${String(i + 1).padStart(2)}/${String(scenarios.length).padStart(2)}]`;
    try {
      const res = await runScenario(adapter, sc);
      results.push(res);
      const cdpStr = res.cdpMetrics ? ` lay=${res.cdpMetrics.LayoutCount}` : '';
      console.log(
        `${tag} ${sc.id.padEnd(30)} | p99=${String(res.p99Fps).padStart(5)} worst=${String(res.worstFps).padStart(5)} ` +
        `skips=${res.skips}/${res.nSamples} (${res.skipPct.toFixed(1)}%) js=${res.jsP50Ms}/${res.jsMaxMs}ms ` +
        `hz=${res.hz}/${res.div} ${res.backend}${cdpStr}`,
      );
    } catch (err) {
      errors++;
      results.push({ id: sc.id, catId: sc.catId, category: sc.category, label: sc.label, error: err.message });
      console.error(`${tag} ${sc.id.padEnd(30)} | ERROR: ${err.message}`);
    }
  }

  const payload = {
    meta: {
      runner: 'bench-desktop',
      label: opt.mode === 'headless-120' ? `m5-${opt.viewport}-120hz` : `m5-${opt.viewport}`,
      mode: opt.mode,
      viewport: opt.viewport,
      headed: opt.mode === 'real' ? opt.headed : false,
      os: `${os.platform()} ${os.release()}`,
      arch: os.arch(),
      cpu: os.cpus()[0]?.model || '',
      node: process.version,
      browserVersion: browser.version(),
      ...envInfo,
      pageErrors,
      timestamp: new Date().toISOString(),
      command: `node tools/perf/bench-desktop.mjs ${process.argv.slice(2).join(' ')}`.trim(),
    },
    scenarios: results,
  };

  if (opt.out) {
    const outPath = path.resolve(opt.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
    console.log(`Wrote ${results.length} scenario results to ${outPath}`);
  }
} finally {
  await browser.close();
  srv.server.close();
}

process.exit(errors ? 1 : 0);
