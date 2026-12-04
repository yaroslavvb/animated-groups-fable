#!/usr/bin/env node
// bench-android.mjs — Representative Fenchel–Nielsen benchmark runner for Android Chrome via ADB + raw CDP.
// Zero external npm dependencies (uses Node 26 built-in WebSocket, fetch, child_process).
//
// Usage:
//   node tools/perf/bench-android.mjs --serial <adb-serial> [--cdp-port 9229] [--http-port 8769]
//                                     [--label pixel9] [--filter <regex>] [--with-native]
//                                     [--gfxinfo] [--out <json>] [--site <dir>]

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getScenarios } from './scenarios.mjs';
import { startStaticServer, runScenario, getInPageProbeBootstrap, sleep, round2, round3 } from './probe.mjs';

const execFileAsync = promisify(execFile);

function parseArgs(argv) {
  const opt = {
    serial: null,
    cdpPort: 9229,
    httpPort: 8769,
    label: '',
    filter: null,
    withNative: false,
    gfxinfo: false,
    out: null,
    site: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    if (k === 'with-native') opt.withNative = true;
    else if (k === 'gfxinfo') opt.gfxinfo = true;
    else if (k === 'cdp-port' && argv[i + 1]) opt.cdpPort = Number(argv[++i]);
    else if (k === 'http-port' && argv[i + 1]) opt.httpPort = Number(argv[++i]);
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) opt[k] = argv[++i];
  }
  if (!opt.serial) {
    throw new Error('Missing required --serial <adb-serial>');
  }
  return opt;
}

function adbSync(serial, args, { allowFail = false } = {}) {
  try {
    return execFileSync('adb', ['-s', serial, ...args], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trim();
  } catch (err) {
    if (allowFail) return '';
    throw err;
  }
}

async function adbAsync(serial, args) {
  const { stdout } = await execFileAsync('adb', ['-s', serial, ...args], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  return stdout.trim();
}

function parseGfxInfo(raw) {
  const getNum = (rx) => {
    const m = raw.match(rx);
    return m ? Number(m[1]) : null;
  };
  const totalFrames = getNum(/Total frames rendered:\s*(\d+)/i);
  const jankMatch = raw.match(/Janky frames:\s*(\d+)\s*\(([\d.]+)%\)/i);
  return {
    totalFrames: totalFrames ?? 0,
    jankyFrames: jankMatch ? Number(jankMatch[1]) : 0,
    jankyPct: jankMatch ? Number(jankMatch[2]) : 0,
    p50Ms: getNum(/50th percentile:\s*(\d+)ms/i) ?? 0,
    p90Ms: getNum(/90th percentile:\s*(\d+)ms/i) ?? 0,
    p95Ms: getNum(/95th percentile:\s*(\d+)ms/i) ?? 0,
    p99Ms: getNum(/99th percentile:\s*(\d+)ms/i) ?? 0,
  };
}

function readDeviceInfo(serial) {
  const model = adbSync(serial, ['shell', 'getprop', 'ro.product.model'], { allowFail: true });
  const hardware = adbSync(serial, ['shell', 'getprop', 'ro.hardware'], { allowFail: true });
  const androidVersion = adbSync(serial, ['shell', 'getprop', 'ro.build.version.release'], { allowFail: true });
  const sdk = adbSync(serial, ['shell', 'getprop', 'ro.build.version.sdk'], { allowFail: true });
  const wmSize = adbSync(serial, ['shell', 'wm', 'size'], { allowFail: true });
  const wmDensity = adbSync(serial, ['shell', 'wm', 'density'], { allowFail: true });

  const pkgDump = adbSync(serial, ['shell', 'dumpsys package com.android.chrome | grep versionName | head -n 1'], { allowFail: true });
  const chromeMatch = pkgDump.match(/versionName=([^\s]+)/);
  const chromeVersion = chromeMatch ? chromeMatch[1] : '';

  const dispDump = adbSync(serial, ['shell', 'dumpsys display'], { allowFail: true });
  const dispStateMatch = dispDump.match(/Display State=([A-Z_]+)/);
  const modeMatch = dispDump.match(/mOverrideDisplayInfo=.*?real\s+(\d+\s*x\s*\d+).*?mode\s+(\d+),\s*renderFrameRate\s+([\d.]+)/);
  const activeModeMatch = !modeMatch ? dispDump.match(/renderFrameRate\s+([\d.]+)/) : null;

  const batDump = adbSync(serial, ['shell', 'dumpsys battery'], { allowFail: true });
  const batLevel = (batDump.match(/level:\s*(\d+)/) || [])[1];
  const batTemp = (batDump.match(/temperature:\s*(\d+)/) || [])[1];

  const thermDump = adbSync(serial, ['shell', 'dumpsys thermalservice'], { allowFail: true });
  const thermStatus = (thermDump.match(/Thermal Status:\s*(\d+)/) || [])[1];
  const skinMatch = thermDump.match(/mValue=([\d.-]+),\s*mType=[^,]+,\s*mName=([^\s,}]+)/g) || [];

  return {
    model,
    hardware,
    androidVersion,
    sdk,
    chromeVersion,
    wmSize: wmSize.replace(/^Physical size:\s*/i, ''),
    wmDensity: wmDensity.replace(/^Physical density:\s*/i, ''),
    displayState: dispStateMatch ? dispStateMatch[1] : '',
    activeMode: modeMatch ? { resolution: modeMatch[1].replace(/\s+/g, ''), modeId: Number(modeMatch[2]), fps: Number(modeMatch[3]) } : { fps: activeModeMatch ? Number(activeModeMatch[1]) : 0 },
    batteryLevel: batLevel ? Number(batLevel) : null,
    batteryTempC: batTemp ? Number(batTemp) / 10 : null,
    thermalStatus: thermStatus !== undefined ? Number(thermStatus) : null,
    thermalSensors: skinMatch.slice(0, 6),
  };
}

/** Minimal raw CDP client built on Node 26 global WebSocket. */
class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.eventWaiters = new Map();
  }

  connect(timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        reject(new Error(`CDP WebSocket connect timeout (${this.wsUrl})`));
      }, timeoutMs);

      ws.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      });

      ws.addEventListener('error', (ev) => {
        clearTimeout(timer);
        reject(new Error(`CDP WebSocket error: ${ev.message || 'connection failed'}`));
      });

      ws.addEventListener('close', () => {
        for (const [, p] of this.pending) {
          clearTimeout(p.timer);
          p.reject(new Error('CDP WebSocket closed'));
        }
        this.pending.clear();
      });

      ws.addEventListener('message', (ev) => {
        let msg;
        try { msg = JSON.parse(String(ev.data)); } catch { return; }
        if (msg.id !== undefined) {
          const entry = this.pending.get(msg.id);
          if (!entry) return;
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message}`));
          else entry.resolve(msg.result || {});
          return;
        }
        if (msg.method && this.eventWaiters.has(msg.method)) {
          const list = this.eventWaiters.get(msg.method);
          const keep = [];
          for (const w of list) {
            if (!w.pred || w.pred(msg.params || {})) {
              clearTimeout(w.timer);
              w.resolve(msg.params || {});
            } else {
              keep.push(w);
            }
          }
          if (keep.length) this.eventWaiters.set(msg.method, keep);
          else this.eventWaiters.delete(msg.method);
        }
      });
    });
  }

  send(method, params = {}, timeoutMs = 20000) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP socket not open for ${method}`));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout calling ${method}`));
      }, timeoutMs);
      this.pending.set(id, { method, resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  waitForEvent(method, pred = null, timeoutMs = 12000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const list = this.eventWaiters.get(method) || [];
        this.eventWaiters.set(method, list.filter((w) => w.resolve !== resolve));
        reject(new Error(`Timed out waiting for CDP event ${method}`));
      }, timeoutMs);
      const list = this.eventWaiters.get(method) || [];
      list.push({ pred, resolve, timer });
      this.eventWaiters.set(method, list);
    });
  }

  close() {
    for (const [, p] of this.pending) clearTimeout(p.timer);
    this.pending.clear();
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
  }
}

async function waitForCdpEndpoint(cdpPort, timeoutMs = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${cdpPort}/json/version`);
      if (res.ok) return await res.json();
    } catch {}
    await sleep(200);
  }
  throw new Error(`Chrome DevTools endpoint did not respond on port ${cdpPort}`);
}

async function createDedicatedTab(cdpPort, versionInfo) {
  // Prefer PUT /json/new?about:blank; fall back to Target.createTarget on 405/500 (Chrome 158 Android returns 500).
  const res = await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' });
  if (res.ok) {
    const info = await res.json();
    return { targetId: info.id, wsUrl: info.webSocketDebuggerUrl };
  }
  const browserWsUrl = versionInfo.webSocketDebuggerUrl;
  if (!browserWsUrl) throw new Error(`Failed /json/new (${res.status}) and missing browser webSocketDebuggerUrl`);
  const bCdp = new CdpClient(browserWsUrl);
  await bCdp.connect();
  try {
    const { targetId } = await bCdp.send('Target.createTarget', { url: 'about:blank' });
    const listRes = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
    const list = await listRes.json();
    const match = list.find((t) => t.id === targetId);
    const wsUrl = (match && match.webSocketDebuggerUrl) || `ws://127.0.0.1:${cdpPort}/devtools/page/${targetId}`;
    return { targetId, wsUrl };
  } finally {
    bCdp.close();
  }
}

async function closeDedicatedTab(cdpPort, versionInfo, targetId) {
  if (!targetId) return;
  try {
    const res = await fetch(`http://127.0.0.1:${cdpPort}/json/close/${targetId}`);
    if (res.ok) return;
  } catch {}
  if (versionInfo && versionInfo.webSocketDebuggerUrl) {
    const bCdp = new CdpClient(versionInfo.webSocketDebuggerUrl);
    try {
      await bCdp.connect(4000);
      await bCdp.send('Target.closeTarget', { targetId });
    } catch {} finally {
      bCdp.close();
    }
  }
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

const srv = await startStaticServer(siteDir, opt.httpPort);
const baseUrl = `http://127.0.0.1:${opt.httpPort}/index.html`;

let targetId = null;
let versionInfo = null;
let pageCdp = null;
let reverseReady = false;
let forwardReady = false;
const results = [];
let errors = 0;

try {
  // Wake device screen & bring Chrome to foreground before connecting CDP.
  adbSync(opt.serial, ['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], { allowFail: true });
  adbSync(opt.serial, ['shell', 'am', 'start', '-n', 'com.android.chrome/com.google.android.apps.chrome.Main']);
  await sleep(700);

  const deviceInfo = readDeviceInfo(opt.serial);

  adbSync(opt.serial, ['reverse', `tcp:${opt.httpPort}`, `tcp:${opt.httpPort}`]);
  reverseReady = true;
  adbSync(opt.serial, ['forward', `tcp:${opt.cdpPort}`, 'localabstract:chrome_devtools_remote']);
  forwardReady = true;

  versionInfo = await waitForCdpEndpoint(opt.cdpPort);
  const tab = await createDedicatedTab(opt.cdpPort, versionInfo);
  targetId = tab.targetId;

  pageCdp = new CdpClient(tab.wsUrl);
  await pageCdp.connect();
  await pageCdp.send('Page.enable');
  await pageCdp.send('Runtime.enable');
  await pageCdp.send('Performance.enable');
  await pageCdp.send('Page.addScriptToEvaluateOnNewDocument', { source: getInPageProbeBootstrap() });

  const evalJs = async (fnOrStr, arg) => {
    const expression = typeof fnOrStr === 'string'
      ? fnOrStr
      : `(${fnOrStr.toString()})(${arg === undefined ? '' : JSON.stringify(arg)})`;
    const resp = await pageCdp.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (resp.exceptionDetails) {
      const desc = resp.exceptionDetails.exception?.description || resp.exceptionDetails.text || 'Runtime.evaluate error';
      throw new Error(desc);
    }
    return resp.result ? resp.result.value : undefined;
  };

  // Probe WebGL2 GPU string on initial load
  {
    const loadP = pageCdp.waitForEvent('Page.loadEventFired', null, 15000).catch(() => null);
    await pageCdp.send('Page.navigate', { url: baseUrl });
    await loadP;
    await sleep(300);
  }
  const envInfo = await evalJs(() => {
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
    inputMode: 'touch',
    async navigate(url) {
      const loadP = pageCdp.waitForEvent('Page.loadEventFired', null, 15000).catch(() => null);
      await pageCdp.send('Page.navigate', { url });
      await loadP;
    },
    evalJs,
    cdpSend(method, params) {
      return pageCdp.send(method, params);
    },
    async onBeforeGesture() {
      const { metrics } = await pageCdp.send('Performance.getMetrics');
      const perfMap = {};
      for (const m of metrics || []) perfMap[m.name] = m.value;
      if (opt.gfxinfo) {
        await adbAsync(opt.serial, ['shell', 'dumpsys', 'gfxinfo', 'com.android.chrome', 'reset']).catch(() => '');
      }
      return perfMap;
    },
    async onAfterGesture(_sc, beforeMap) {
      const { metrics } = await pageCdp.send('Performance.getMetrics');
      const afterMap = {};
      for (const m of metrics || []) afterMap[m.name] = m.value;
      const out = {
        cdpMetrics: {
          LayoutCount: Math.round((afterMap.LayoutCount || 0) - (beforeMap.LayoutCount || 0)),
          RecalcStyleCount: Math.round((afterMap.RecalcStyleCount || 0) - (beforeMap.RecalcStyleCount || 0)),
          LayoutDurationMs: round3(((afterMap.LayoutDuration || 0) - (beforeMap.LayoutDuration || 0)) * 1000),
          ScriptDurationMs: round3(((afterMap.ScriptDuration || 0) - (beforeMap.ScriptDuration || 0)) * 1000),
          TaskDurationMs: round3(((afterMap.TaskDuration || 0) - (beforeMap.TaskDuration || 0)) * 1000),
          JSHeapUsedMB: round2((afterMap.JSHeapUsedSize || 0) / (1024 * 1024)),
        },
      };
      if (opt.gfxinfo) {
        const raw = await adbAsync(opt.serial, ['shell', 'dumpsys', 'gfxinfo', 'com.android.chrome']).catch(() => '');
        if (raw) out.gfxinfo = parseGfxInfo(raw);
      }
      return out;
    },
  };

  const label = opt.label || (deviceInfo.model || 'android').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  console.log(
    `Android bench (${label}: ${deviceInfo.model}, Android ${deviceInfo.androidVersion}, ` +
    `Chrome ${deviceInfo.chromeVersion}, ${envInfo.innerWidth}x${envInfo.innerHeight}@${envInfo.dpr}x, ` +
    `mode=${deviceInfo.activeMode?.fps || '?'}Hz, ${scenarios.length} scenarios) | GPU: ${envInfo.gpu}`,
  );

  for (let i = 0; i < scenarios.length; i++) {
    const sc = scenarios[i];
    const tag = `[${String(i + 1).padStart(2)}/${String(scenarios.length).padStart(2)}]`;
    try {
      const res = await runScenario(adapter, sc);
      results.push(res);
      const gfxStr = res.gfxinfo ? ` gfx=${res.gfxinfo.jankyFrames}/${res.gfxinfo.totalFrames} p99=${res.gfxinfo.p99Ms}ms` : '';
      console.log(
        `${tag} ${sc.id.padEnd(30)} | p99=${String(res.p99Fps).padStart(5)} worst=${String(res.worstFps).padStart(5)} ` +
        `skips=${res.skips}/${res.nSamples} (${res.skipPct.toFixed(1)}%) js=${res.jsP50Ms}/${res.jsMaxMs}ms ` +
        `hz=${res.hz}/${res.div} ${res.backend}${gfxStr}`,
      );
    } catch (err) {
      errors++;
      results.push({ id: sc.id, catId: sc.catId, category: sc.category, label: sc.label, error: err.message });
      console.error(`${tag} ${sc.id.padEnd(30)} | ERROR: ${err.message}`);
    }
  }

  const payload = {
    meta: {
      runner: 'bench-android',
      label,
      serial: opt.serial,
      ...deviceInfo,
      ...envInfo,
      browserVersion: versionInfo.Browser || deviceInfo.chromeVersion,
      timestamp: new Date().toISOString(),
      command: `node tools/perf/bench-android.mjs ${process.argv.slice(2).join(' ')}`.trim(),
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
  if (pageCdp) pageCdp.close();
  await closeDedicatedTab(opt.cdpPort, versionInfo, targetId);
  if (forwardReady) adbSync(opt.serial, ['forward', '--remove', `tcp:${opt.cdpPort}`], { allowFail: true });
  if (reverseReady) adbSync(opt.serial, ['reverse', '--remove', `tcp:${opt.httpPort}`], { allowFail: true });
  srv.server.close();
}

process.exit(errors ? 1 : 0);
