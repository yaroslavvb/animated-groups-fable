#!/usr/bin/env node
// bench-ios.mjs — Representative Fenchel–Nielsen benchmark runner for wired iPadOS / iOS devices
// via `xcrun devicectl` (Safari or Chrome) + local LAN HTTP coordination server.
//
// Usage:
//   node tools/perf/bench-ios.mjs [--udid 00008132-0006315A01C3001C] [--browser safari|chrome]
//                                 [--port 8765] [--host 192.168.68.62] [--label ipad-safari]
//                                 [--filter <regex>] [--with-native] [--out <json>] [--site <dir>]

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { getScenarios } from './scenarios.mjs';
import { computeSkipStats, summarizeSamples, getInPageProbeBootstrap, round2, round3 } from './probe.mjs';

const DEFAULT_UDID = '00008132-0006315A01C3001C';

function parseArgs(argv) {
  const opt = {
    udid: DEFAULT_UDID,
    browser: 'safari',
    port: 8765,
    host: null,
    label: '',
    filter: null,
    withNative: false,
    out: null,
    site: null,
    timeoutSec: 45,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (k === 'with-native') opt.withNative = true;
    else if (k === 'port' && argv[i + 1]) opt.port = Number(argv[++i]);
    else if (k === 'timeout-sec' && argv[i + 1]) opt.timeoutSec = Number(argv[++i]);
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) opt[k] = argv[++i];
  }
  if (opt.browser !== 'safari' && opt.browser !== 'chrome') {
    throw new Error(`Invalid --browser ${opt.browser}; expected safari or chrome`);
  }
  return opt;
}

function detectHostIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(ifaces)) {
    for (const info of list || []) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      const prio = /^en0$/.test(name) ? 0
        : /^en\d+$/.test(name) ? 1
        : info.address.startsWith('192.168.') || info.address.startsWith('10.') ? 2
        : info.address.startsWith('100.') ? 3 : 4;
      candidates.push({ name, address: info.address, prio });
    }
  }
  candidates.sort((a, b) => a.prio - b.prio);
  if (!candidates.length) {
    throw new Error('Could not detect LAN/Tailscale IPv4 address; pass --host <ip>');
  }
  return candidates[0].address;
}

function readIosDeviceInfo(udid) {
  try {
    const out = execFileSync('xcrun', ['devicectl', 'list', 'devices'], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
    const line = out.split(/\r?\n/).find((l) => l.includes(udid));
    if (line) {
      return {
        udid,
        deviceLine: line.trim(),
        model: line.includes('iPad Pro 13-inch (M4)') ? 'iPad Pro 13-inch (M4)' : 'iPadOS device',
      };
    }
  } catch {}
  return { udid, model: 'iPadOS device' };
}

function launchOnDevice(udid, browser, httpUrl) {
  const bundleId = browser === 'chrome' ? 'com.google.chrome.ios' : 'com.apple.mobilesafari';
  const payloadUrl = browser === 'chrome' ? httpUrl.replace(/^http:\/\//, 'googlechrome://') : httpUrl;
  execFileSync('xcrun', [
    'devicectl', 'device', 'process', 'launch',
    '--device', udid,
    '--payload-url', payloadUrl,
    bundleId,
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function summarizeSubsystems(samples, fallbackTimes) {
  const keys = ['scene', 'paint', 'collars', 'weave', 'build', 'cones', 'bands', 'gl3Mesh', 'gl3Draw', 'gl3Label'];
  const out = {};
  for (const k of keys) {
    if (samples && samples.length) {
      const s = summarizeSamples(samples.map((x) => x[k] || 0));
      out[k] = { mean: round3(s.mean), p95: round3(s.p95), max: round3(s.max) };
    } else {
      const v = fallbackTimes && k.startsWith('gl3')
        ? (fallbackTimes.gl3 ? fallbackTimes.gl3[k.slice(3, 4).toLowerCase() + k.slice(4)] || 0 : 0)
        : ((fallbackTimes && fallbackTimes[k]) || 0);
      out[k] = { mean: round3(v), p95: round3(v), max: round3(v) };
    }
  }
  return out;
}

function detectBackend(scenario, state, discBlur) {
  if (scenario.gesture.kind === 'zip') return 'zipview-webgl2';
  if (state.main === 'surface' || scenario.tab === 'surface') return 'surface-webgl2';
  if (state.print === 'fluid') return 'fluid-webgl2';
  if (state.kind === 'S') return 'sphere-2d';
  if (state.pane) return 'pane-webgl2';
  if (['weave', 'kagome', 'pebbles', 'ripples', 'commas'].includes(state.print)) {
    return '2d-canvas+gl-blur';
  }
  if (state.chainGL) return 'chain-webgl2';
  if (state.kind === 'E') return '2d-canvas+gl-blur';
  if (discBlur && (discBlur.blurPasses > 0 || discBlur.blurTaps > 0)) return '2d-canvas+gl-blur';
  return '2d-canvas';
}

function scenarioUrl(baseUrl, runId, idx, scenario) {
  const params = new URLSearchParams();
  if (scenario.search) {
    const rawSearch = scenario.search.replace(/^\?/, '');
    for (const [k, v] of new URLSearchParams(rawSearch)) params.set(k, v);
  }
  params.set('sc', scenario.id);
  params.set('ios_run', runId);
  params.set('idx', String(idx));
  return `${baseUrl}?${params.toString()}#${scenario.hash}`;
}

function buildIosRunnerScript(runId, scenarios, baseUrl) {
  const probeBootstrap = getInPageProbeBootstrap();
  const minimalScenarios = scenarios.map((s) => ({
    id: s.id,
    catId: s.catId,
    category: s.category,
    label: s.label,
    sig: s.sig,
    chart: s.chart,
    print: s.print,
    tab: s.tab,
    dec: s.dec,
    search: s.search || '',
    hash: s.hash,
    gesture: s.gesture,
  }));

  return `// iOS / iPadOS in-page benchmark driver (injected only when ?ios_run=<id> is present)
${probeBootstrap};
(() => {
  const RUN_ID = ${JSON.stringify(runId)};
  const BASE_URL = ${JSON.stringify(baseUrl)};
  const SCENARIOS = ${JSON.stringify(minimalScenarios)};

  const qs = new URLSearchParams(location.search);
  if (qs.get('ios_run') !== RUN_ID) return;
  const idx = Number(qs.get('idx') || '0');
  if (!Number.isInteger(idx) || idx < 0 || idx >= SCENARIOS.length) return;
  const scenario = SCENARIOS[idx];

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function showBanner(msg) {
    let el = document.getElementById('__ios_bench_banner');
    if (!el && document.body) {
      el = document.createElement('div');
      el.id = '__ios_bench_banner';
      el.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:99999;background:rgba(15,23,42,0.88);color:#fff;font:600 12px/1.3 -apple-system,sans-serif;padding:6px 10px;border-radius:8px;pointer-events:none;box-shadow:0 2px 10px rgba(0,0,0,0.25);';
      document.body.appendChild(el);
    }
    if (el) el.textContent = msg;
  }

  async function waitSettle(timeoutMs = 12000) {
    const t0 = performance.now();
    while (performance.now() - t0 < timeoutMs) {
      const fn = window.fn;
      if (fn && fn.state && fn.latency && fn.motion) {
        const st = fn.state();
        if (!st.moving && !st.settling) return st;
      }
      await sleep(50);
    }
    throw new Error('Timed out waiting for page settle on iOS');
  }

  async function waitMotionDone(timeoutMs = 4000) {
    const t0 = performance.now();
    while (performance.now() - t0 < timeoutMs) {
      if (!(window.fn && window.fn.state && window.fn.state().moving)) return;
      await sleep(40);
    }
  }

  function makePtrEv(type, target, x, y, buttons) {
    const init = {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      width: 24,
      height: 24,
      pressure: buttons ? 0.5 : 0,
      clientX: x,
      clientY: y,
      screenX: x,
      screenY: y,
      buttons,
      button: 0,
    };
    let ev;
    try {
      ev = new PointerEvent(type, init);
    } catch {
      ev = document.createEvent('Event');
      ev.initEvent(type, true, true);
      Object.assign(ev, init);
    }
    target.dispatchEvent(ev);
  }

  async function runSwipe(stageEl, swipe) {
    const r0 = stageEl.getBoundingClientRect();
    if (r0.top < 0 || r0.bottom > window.innerHeight) {
      stageEl.scrollIntoView({ block: 'center', inline: 'nearest' });
      await sleep(50);
    }
    const r = stageEl.getBoundingClientRect();
    if (!r || r.width < 20 || r.height < 20) {
      throw new Error('Target stage missing or zero-sized');
    }
    const x0 = r.left + r.width * swipe.from[0];
    const y0 = r.top + r.height * swipe.from[1];
    const x1 = r.left + r.width * swipe.to[0];
    const y1 = r.top + r.height * swipe.to[1];
    const steps = swipe.steps || 16;
    const stepMs = swipe.stepMs || 12;

    const ptAt = (i) => {
      const u = i / steps;
      const arc = Math.sin(Math.PI * u) * (swipe.arc ?? 14);
      return { x: Math.round(x0 + (x1 - x0) * u), y: Math.round(y0 + (y1 - y0) * u - arc) };
    };

    const hit = document.elementFromPoint(x0, y0);
    const activeTarget = (hit && stageEl.contains(hit) && hit.tagName === 'CANVAS')
      ? hit
      : (stageEl.querySelector('#c2, #c3, canvas') || stageEl);

    makePtrEv('pointerdown', activeTarget, Math.round(x0), Math.round(y0), 1);
    const t0 = performance.now();
    for (let i = 1; i <= steps; i++) {
      const pt = ptAt(i);
      makePtrEv('pointermove', activeTarget, pt.x, pt.y, 1);
      const wait = t0 + i * stepMs - performance.now();
      if (wait > 1) await sleep(wait);
    }
    makePtrEv('pointerup', activeTarget, Math.round(x1), Math.round(y1), 0);
  }

  async function runGesture(sc) {
    const g = sc.gesture;
    if (g.kind === 'fling') {
      const sel = g.target === 'surface' ? '#stage3' : '#stage2';
      const el = document.querySelector(sel);
      if (!el) throw new Error('Missing stage ' + sel);
      await sleep(60);
      for (const sw of g.swipes) {
        await runSwipe(el, sw);
        await sleep(sw.coastMs ?? 1150);
      }
      return;
    }

    if (g.kind === 'slider') {
      const el = document.querySelector(g.selector);
      if (!el) throw new Error('Missing slider ' + g.selector);
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      await sleep(40);
      const lo = Number(el.min), hi = Number(el.max);
      const minV = Math.max(lo, g.min);
      const maxV = Math.min(hi, g.max);
      const mid = 0.5 * (minV + maxV);
      const amp = 0.5 * (maxV - minV);
      const origin = Math.max(minV, Math.min(maxV, g.origin ?? mid));
      const phase0 = amp > 1e-6 ? Math.asin(Math.max(-1, Math.min(1, (origin - mid) / amp))) : 0;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      await new Promise((resolve) => {
        let i = 0;
        const t0 = performance.now();
        function step() {
          i++;
          const u = i / g.steps;
          const v = mid + amp * Math.sin(phase0 + u * g.cycles * 2 * Math.PI);
          setter.call(el, String(v));
          el.dispatchEvent(new Event('input', { bubbles: true }));
          if (i >= g.steps) {
            el.dispatchEvent(new Event('change', { bubbles: true }));
            resolve();
            return;
          }
          const delay = Math.max(0, t0 + (i + 1) * g.intervalMs - performance.now());
          setTimeout(step, delay);
        }
        setTimeout(step, 0);
      });
      await sleep(80);
      return;
    }

    if (g.kind === 'cut-join') {
      const a = document.querySelector('#feats .feat[data-key="' + g.feats[0] + '"]');
      const b = document.querySelector('#feats .feat[data-key="' + g.feats[1] + '"]');
      const cutBtn = document.getElementById('cut');
      if (!a || !b || !cutBtn) throw new Error('Missing cut controls');
      a.click();
      b.click();
      if (cutBtn.disabled) throw new Error('#cut is disabled');
      cutBtn.click();
      await waitMotionDone(g.settleTimeoutMs || 3500);
      await sleep(60);
      const joinBtn = document.querySelector('#cards .card .join');
      if (!joinBtn) throw new Error('Missing .join button');
      joinBtn.click();
      await waitMotionDone(g.settleTimeoutMs || 3500);
      return;
    }

    if (g.kind === 'zip') {
      const openBtn = document.getElementById('zip-open');
      if (!openBtn) throw new Error('Missing #zip-open');
      openBtn.click();
      if (!window.fn || !window.fn.zip || !window.fn.zip.state().open) {
        throw new Error('Failed to open Zip view');
      }
      const fwdTarget = g.forwardSteps || 4;
      const backTarget = g.backSteps || 2;
      await new Promise((resolve) => {
        let phase = 'fwd', fwdDone = 0, backDone = 0, settledTicks = 0;
        const t0 = performance.now();
        function step() {
          const z = window.fn.zip.state();
          if (performance.now() - t0 > 3400 || !z.open) { resolve(); return; }
          if (z.busy) { settledTicks = 0; requestAnimationFrame(step); return; }
          if (phase === 'fwd') {
            if (fwdDone < fwdTarget) {
              const b = document.getElementById('zip-next');
              if (b && !b.disabled) { b.click(); fwdDone++; requestAnimationFrame(step); return; }
            }
            phase = 'back';
          }
          if (phase === 'back') {
            if (backDone < backTarget) {
              const b = document.getElementById('zip-back');
              if (b && !b.disabled) { b.click(); backDone++; requestAnimationFrame(step); return; }
            }
          }
          if (++settledTicks >= 2) { resolve(); return; }
          requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      });
      if (window.fn && window.fn.zip) window.fn.zip.close();
      return;
    }

    throw new Error('Unknown gesture ' + g.kind);
  }

  function detectGpu() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      if (!gl) return '';
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    } catch {
      return '';
    }
  }

  async function main() {
    showBanner('[' + (idx + 1) + '/' + SCENARIOS.length + '] ' + scenario.id + '…');
    let body = { idx, id: scenario.id, error: null };
    try {
      await waitSettle(12000);
      await sleep(320);

      window.fn.latency.reset();
      if (window.fn.proto && window.fn.proto.reset) window.fn.proto.reset();
      window.__perfProbe.reset();

      const preMotion = window.fn.motion.get();
      const preStageBlur = window.fn.stage.blurInfo();
      const t0 = performance.now();
      await runGesture(scenario);
      const durationMs = Math.round(performance.now() - t0);

      const probe = window.__perfProbe.stop();
      const latency = window.fn.latency.get();
      const motion = window.fn.motion.get();
      const lod = window.fn.motion.lod();
      const stageBlur = window.fn.stage.blurInfo();
      const discBlur = window.fn.motion.blurInfo();
      const state = window.fn.state();
      const times = { ...window.fn.times, gl3: window.fn.times.gl3 ? { ...window.fn.times.gl3 } : null };

      body = {
        idx,
        id: scenario.id,
        durationMs,
        probe,
        latency,
        motion,
        lod,
        stageBlur,
        discBlur,
        state,
        times,
        preDraws: (preMotion.draws || 0) + (preStageBlur.draws || 0),
        preBlurred: (preMotion.blurredDraws || 0) + (preStageBlur.smears || 0),
        env: {
          userAgent: navigator.userAgent,
          dpr: window.devicePixelRatio,
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          gpu: detectGpu(),
        },
      };
    } catch (err) {
      body = { idx, id: scenario.id, error: String(err && err.message ? err.message : err) };
    }

    const res = await fetch('/api/result?run=' + encodeURIComponent(RUN_ID), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const next = await res.json();
    if (next && next.nextUrl) {
      showBanner('[' + (idx + 1) + '/' + SCENARIOS.length + '] Next…');
      location.replace(next.nextUrl);
    } else {
      showBanner('Done (' + SCENARIOS.length + '/' + SCENARIOS.length + ')');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { setTimeout(main, 30); }, { once: true });
  } else {
    setTimeout(main, 30);
  }
})();
`;
}

function finalizeScenarioResult(scenario, body) {
  if (body.error) {
    return {
      id: scenario.id,
      catId: scenario.catId,
      category: scenario.category,
      label: scenario.label,
      error: body.error,
    };
  }
  const { probe, latency, motion, lod, stageBlur, discBlur, state, times, durationMs, preDraws, preBlurred } = body;
  const rafSummary = summarizeSamples(probe.rafDts);
  const estRafHz = rafSummary.p50 > 0 ? Math.round(1000 / rafSummary.p50) : 60;
  const hz = motion.hz || estRafHz || 60;
  const div = motion.div || (motion.rate === 'native' ? 1 : Math.max(1, Math.round(hz / 60)));

  const rafQuant = computeSkipStats(probe.rafDts, hz, 1);
  const drawQuant = computeSkipStats(probe.drawDts, hz, div);
  const cbQuant = computeSkipStats(probe.cbDts, hz, scenario.gesture.kind === 'zip' ? 1 : div);
  const jsSummary = summarizeSamples(probe.jsMsList);
  const subsystems = summarizeSubsystems(probe.timesSamples, times);

  const lat = latency || {};
  const hasNewLat = lat.n > 0 && typeof lat.skips === 'number';
  const primary = hasNewLat
    ? lat
    : (drawQuant.n >= 10 ? drawQuant : (lat.n > 0 ? { ...lat, skips: drawQuant.skips, skipPct: drawQuant.skipPct } : cbQuant));

  const longtasks = probe.longtasks || [];
  const longtaskTotalMs = longtasks.reduce((s, e) => s + (e.duration || 0), 0);
  const longtaskMaxMs = longtasks.reduce((m, e) => Math.max(m, e.duration || 0), 0);

  const drawsDelta = ((motion.draws || 0) + (stageBlur.draws || 0)) - (preDraws || 0);
  const blurredDelta = ((motion.blurredDraws || 0) + (stageBlur.smears || 0)) - (preBlurred || 0);

  return {
    id: scenario.id,
    catId: scenario.catId,
    category: scenario.category,
    label: scenario.label,
    sig: state.sig || scenario.sig,
    chart: state.kind === 'E' ? 'flat' : (state.chart || scenario.chart),
    print: state.print || scenario.print,
    tab: state.main || scenario.tab,
    dec: state.dec ? 1 : 0,
    rate: motion.rate || '60hz',
    backend: detectBackend(scenario, state, discBlur),
    durationMs,

    p99Fps: round2(primary.p99Fps),
    worstFps: round2(primary.worstFps),
    p95Fps: round2(primary.p95Fps),
    medianFps: round2(primary.medianFps),
    p99Ms: round2(primary.p99Ms),
    worstMs: round2(primary.worstMs),
    p95Ms: round2(primary.p95Ms),
    medianMs: round2(primary.medianMs),
    skips: primary.skips || 0,
    skipPct: round2(primary.skipPct || 0),
    skippedRefreshes: primary.skippedRefreshes ?? drawQuant.skippedRefreshes ?? 0,
    nSamples: primary.n || 0,

    rafP99Fps: round2(rafQuant.p99Fps),
    rafWorstMs: round2(rafQuant.worstMs),
    rafFrames: probe.rafCount,
    jsP50Ms: round2(jsSummary.p50),
    jsP95Ms: round2(jsSummary.p95),
    jsP99Ms: round2(jsSummary.p99),
    jsMaxMs: round2(jsSummary.max),
    longtasks: { count: longtasks.length, totalMs: round2(longtaskTotalMs), maxMs: round2(longtaskMaxMs) },

    hz,
    div,
    drawsDelta,
    blurredDelta,
    subsystems,
    latency: lat,
    motion,
    lod,
    stageBlur,
    discBlur,
  };
}

const opt = parseArgs(process.argv.slice(2));
const here = path.dirname(new URL(import.meta.url).pathname);
const siteDir = path.resolve(opt.site || path.join(here, '..', '..', 'site'));
const indexPath = path.join(siteDir, 'index.html');
if (!fs.existsSync(indexPath)) {
  throw new Error(`Built site not found at ${siteDir}; run npm run build first`);
}
const scenarios = getScenarios({ withNative: opt.withNative, filter: opt.filter });
if (!scenarios.length) {
  console.error(`No scenarios matched filter: ${opt.filter}`);
  process.exit(2);
}

const hostIp = opt.host || detectHostIp();
const runId = crypto.randomBytes(4).toString('hex');
const deviceInfo = readIosDeviceInfo(opt.udid);
const baseUrl = `http://${hostIp}:${opt.port}/index.html`;
const runnerJs = buildIosRunnerScript(runId, scenarios, baseUrl);
const indexHtml = fs.readFileSync(indexPath, 'utf8');

const results = new Array(scenarios.length).fill(null);
let completedCount = 0;
let errors = 0;
let envInfo = {};
let lastActivityAt = Date.now();
let currentIdx = 0;
let currentRetries = 0;
let finishResolve;
const donePromise = new Promise((r) => { finishResolve = r; });

function writeOutputFile() {
  if (!opt.out) return;
  const outPath = path.resolve(opt.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const label = opt.label || `ipad-${opt.browser}`;
  const payload = {
    meta: {
      runner: 'bench-ios',
      label,
      browser: opt.browser,
      host: hostIp,
      port: opt.port,
      ...deviceInfo,
      ...envInfo,
      timestamp: new Date().toISOString(),
      command: `node tools/perf/bench-ios.mjs ${process.argv.slice(2).join(' ')}`.trim(),
    },
    scenarios: results.filter(Boolean),
  };
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, `http://${hostIp}:${opt.port}`);
  const pathname = urlObj.pathname;

  if (pathname === '/favicon.ico') {
    res.writeHead(204).end();
    return;
  }

  if (pathname === '/ios-runner.js') {
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(runnerJs);
    return;
  }

  if (pathname === '/fenchel-nielsen-coi-sw.js') {
    const swPath = path.join(siteDir, 'fenchel-nielsen-coi-sw.js');
    fs.readFile(swPath, (err, buf) => {
      if (err) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(buf);
    });
    return;
  }

  if (pathname === '/api/result' && req.method === 'POST') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const idx = Number(body.idx);
        const sc = scenarios[idx];
        if (!sc) {
          res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Invalid idx' }));
          return;
        }
        lastActivityAt = Date.now();
        if (body.env && body.env.userAgent && !envInfo.userAgent) envInfo = body.env;
        const row = finalizeScenarioResult(sc, body);
        if (!results[idx]) completedCount++;
        results[idx] = row;
        if (row.error) errors++;

        const tag = `[${String(idx + 1).padStart(2)}/${String(scenarios.length).padStart(2)}]`;
        if (row.error) {
          console.error(`${tag} ${sc.id.padEnd(30)} | ERROR: ${row.error}`);
        } else {
          console.log(
            `${tag} ${sc.id.padEnd(30)} | p99=${String(row.p99Fps).padStart(5)} worst=${String(row.worstFps).padStart(5)} ` +
            `skips=${row.skips}/${row.nSamples} (${row.skipPct.toFixed(1)}%) js=${row.jsP50Ms}/${row.jsMaxMs}ms ` +
            `hz=${row.hz}/${row.div} ${row.backend}`,
          );
        }

        const nextIdx = results.findIndex((r) => r === null);
        currentIdx = nextIdx;
        currentRetries = 0;
        writeOutputFile();

        const nextUrl = nextIdx >= 0 ? scenarioUrl(baseUrl, runId, nextIdx, scenarios[nextIdx]) : null;
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ ok: true, nextUrl }));
        if (nextIdx < 0) finishResolve();
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  let html = indexHtml;
  if (urlObj.searchParams.get('ios_run') === runId) {
    lastActivityAt = Date.now();
    const q = urlObj.searchParams.get('idx') || '0';
    const inject = `<script src="/ios-runner.js?run=${encodeURIComponent(runId)}&idx=${encodeURIComponent(q)}"></script>\n`;
    html = html.includes('</head>') ? html.replace('</head>', `${inject}</head>`) : `${inject}${html}`;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html);
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(opt.port, '0.0.0.0', resolve);
});

const label = opt.label || `ipad-${opt.browser}`;
console.log(
  `iOS bench (${label}: ${deviceInfo.model}, browser=${opt.browser}, udid=${opt.udid}, ` +
  `url=${baseUrl}, ${scenarios.length} scenarios)`,
);

const firstUrl = scenarioUrl(baseUrl, runId, 0, scenarios[0]);
launchOnDevice(opt.udid, opt.browser, firstUrl);

const watchdog = setInterval(() => {
  const idleMs = Date.now() - lastActivityAt;
  if (idleMs < opt.timeoutSec * 1000) return;
  if (currentIdx < 0 || currentIdx >= scenarios.length) { finishResolve(); return; }
  const sc = scenarios[currentIdx];
  if (currentRetries < 2) {
    currentRetries++;
    lastActivityAt = Date.now();
    console.warn(`[watchdog] Relaunching idx=${currentIdx} (${sc.id}), attempt ${currentRetries}/2`);
    try {
      launchOnDevice(opt.udid, opt.browser, scenarioUrl(baseUrl, runId, currentIdx, sc));
    } catch (err) {
      console.warn(`[watchdog] Relaunch failed: ${err.message}`);
    }
    return;
  }
  errors++;
  results[currentIdx] = { id: sc.id, catId: sc.catId, category: sc.category, label: sc.label, error: `Timeout after ${opt.timeoutSec}s (2 retries)` };
  console.error(`[${String(currentIdx + 1).padStart(2)}/${String(scenarios.length).padStart(2)}] ${sc.id.padEnd(30)} | ERROR: timeout`);
  writeOutputFile();
  const nextIdx = results.findIndex((r) => r === null);
  currentIdx = nextIdx;
  currentRetries = 0;
  lastActivityAt = Date.now();
  if (nextIdx < 0) {
    finishResolve();
  } else {
    try {
      launchOnDevice(opt.udid, opt.browser, scenarioUrl(baseUrl, runId, nextIdx, scenarios[nextIdx]));
    } catch {}
  }
}, 2000);

await donePromise;
clearInterval(watchdog);
writeOutputFile();
if (opt.out) {
  console.log(`Wrote ${completedCount} scenario results to ${path.resolve(opt.out)}`);
}
server.close();
process.exit(errors ? 1 : 0);
