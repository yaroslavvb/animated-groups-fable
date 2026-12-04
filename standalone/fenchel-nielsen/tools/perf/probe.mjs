// probe.mjs — Shared static server, in-page rAF/timing probe, percentile/skip math,
// and unified scenario execution driver for desktop (Playwright CDP) and Android (raw CDP).

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Compute sorted percentile (0..1) using ceiling-index convention matching latency.js. */
export function percentile(sorted, p) {
  if (!sorted.length) return 0;
  if (p <= 0) return sorted[0];
  if (p >= 1) return sorted[sorted.length - 1];
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1));
  return sorted[idx];
}

export function medianOf(sorted) {
  const n = sorted.length;
  if (!n) return 0;
  return (n & 1) ? sorted[(n - 1) >> 1] : 0.5 * (sorted[(n >> 1) - 1] + sorted[n >> 1]);
}

export function summarizeSamples(values) {
  if (!values || !values.length) {
    return { n: 0, min: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  }
  const s = [...values].sort((a, b) => a - b);
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += s[i];
  return {
    n: s.length,
    min: s[0],
    mean: sum / s.length,
    p50: medianOf(s),
    p95: percentile(s, 0.95),
    p99: percentile(s, 0.99),
    max: s[s.length - 1],
  };
}

/**
 * Compute skip-quantized frame statistics from raw inter-frame intervals (ms),
 * matching src/latency.js skip-slot quantization for consistent cross-version comparison.
 */
export function computeSkipStats(dts, hz = 60, div = 1) {
  const clean = dts.filter((d) => Number.isFinite(d) && d > 0.5 && d <= 5000);
  if (!clean.length) {
    return {
      n: 0,
      worstMs: 0, p99Ms: 0, p95Ms: 0, medianMs: 0,
      worstFps: 0, p99Fps: 0, p95Fps: 0, medianFps: 0,
      skips: 0, skipPct: 0, skippedRefreshes: 0,
    };
  }
  const safeHz = Number.isFinite(hz) && hz > 0 ? hz : 60;
  const safeDiv = Math.max(1, Math.round(div || 1));
  const gridHz = safeHz < 100 ? safeHz * 2 : safeHz;
  const gridDiv = safeHz < 100 ? safeDiv * 2 : safeDiv;
  const slotMs = 1000 / gridHz;
  const eff = new Array(clean.length);
  let skips = 0;
  let skippedRefreshes = 0;

  for (let i = 0; i < clean.length; i++) {
    const rawTicks = Math.max(1, Math.round(clean[i] / slotMs));
    const effTicks = Math.max(gridDiv, rawTicks);
    eff[i] = (effTicks * 1000) / gridHz;
    const slots = Math.max(0, rawTicks - gridDiv);
    if (slots > 0) {
      skips++;
      skippedRefreshes += slots;
    }
  }

  const rawS = [...clean].sort((a, b) => a - b);
  const effS = [...eff].sort((a, b) => a - b);
  const worstMs = rawS[rawS.length - 1];
  const p99Ms = percentile(rawS, 0.99);
  const p95Ms = percentile(rawS, 0.95);
  const medianMs = medianOf(rawS);

  const worstEffMs = effS[effS.length - 1];
  const p99EffMs = percentile(effS, 0.99);
  const p95EffMs = percentile(effS, 0.95);
  const medianEffMs = medianOf(effS);

  return {
    n: clean.length,
    worstMs,
    p99Ms,
    p95Ms,
    medianMs,
    worstFps: 1000 / worstEffMs,
    p99Fps: 1000 / p99EffMs,
    p95Fps: 1000 / p95EffMs,
    medianFps: 1000 / medianEffMs,
    skips,
    skipPct: (100 * skips) / clean.length,
    skippedRefreshes,
  };
}

/** Start a minimal static HTTP server serving siteDir on 127.0.0.1:<port>. */
export function startStaticServer(siteDir, port = 0) {
  const absDir = path.resolve(siteDir);
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
    let file = path.join(absDir, 'index.html');
    let type = 'text/html; charset=utf-8';
    if (pathname.endsWith('fenchel-nielsen-coi-sw.js')) {
      file = path.join(absDir, 'fenchel-nielsen-coi-sw.js');
      type = 'text/javascript; charset=utf-8';
    } else if (pathname.endsWith('simple.html') || pathname.endsWith('fenchel-nielsen-simple.html')) {
      file = path.join(absDir, 'simple.html');
    }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

/**
 * In-page probe installed lazily (compatible with real vsync rAF, virtual 120 Hz pacer,
 * and frame-clock.js). Captures:
 *   - raw rAF inter-frame timestamps (heartbeat rAF)
 *   - per-rAF-turn JS callback duration (jsMs)
 *   - draw-frame timestamps and window.fn.times samples (scene, paint, collars, weave, build, cones, gl3.*)
 *   - PerformanceObserver('longtask') entries when supported
 */
export function getInPageProbeBootstrap() {
  return `(() => {
    if (window.__perfProbe && window.__perfProbe.__installed) return;

    const p = {
      __installed: true,
      active: false,
      rafHooked: false,
      heartbeatId: 0,
      rafTs: [],
      rafWall: [],
      cbFrames: [],
      drawWalls: [],
      drawRafTs: [],
      timesSamples: [],
      longtasks: [],
      _obs: null,
      _curTs: NaN,
      _curIdx: -1,
      _origRaf: null,
      _origCancel: null,
      _prevDraws: -1,

      _readDraws() {
        const fn = window.fn;
        if (!fn) return 0;
        const mDraws = fn.motion && fn.motion.get ? (fn.motion.get().draws || 0) : 0;
        const sDraws = fn.stage && fn.stage.blurInfo ? (fn.stage.blurInfo().draws || 0) : 0;
        return mDraws + sDraws;
      },

      _ensureHook() {
        if (this.rafHooked) return;
        this.rafHooked = true;
        const origRaf = window.requestAnimationFrame.bind(window);
        const origCancel = window.cancelAnimationFrame.bind(window);
        this._origRaf = origRaf;
        this._origCancel = origCancel;
        const self = this;

        window.requestAnimationFrame = function (cb) {
          if (!self.active || typeof cb !== 'function') return origRaf(cb);
          return origRaf(function (ts) {
            if (!self.active) return cb(ts);
            const t0 = performance.now();
            const d0 = self._readDraws();
            try {
              return cb(ts);
            } finally {
              const dur = performance.now() - t0;
              const d1 = self._readDraws();
              const drew = d1 !== d0;
              self._recordCb(ts, t0, dur, drew);
            }
          });
        };
      },

      _recordCb(ts, wall, dur, drew) {
        if (this._curIdx >= 0 && Math.abs(this._curTs - ts) < 0.05) {
          const f = this.cbFrames[this._curIdx];
          f.jsMs += dur;
          f.callbacks++;
          if (drew) f.drew = true;
        } else {
          this._curTs = ts;
          this._curIdx = this.cbFrames.length;
          this.cbFrames.push({ ts, wall, jsMs: dur, callbacks: 1, drew });
        }
        if (drew) {
          this.drawWalls.push(wall);
          this.drawRafTs.push(ts);
          const tm = window.fn && window.fn.times ? window.fn.times : null;
          if (tm) {
            const g3 = tm.gl3 || null;
            this.timesSamples.push({
              scene: tm.scene || 0,
              paint: tm.paint || 0,
              collars: tm.collars || 0,
              weave: tm.weave || 0,
              build: tm.build || 0,
              cones: tm.cones || 0,
              bands: tm.bands || 0,
              gl3Mesh: g3 ? (g3.meshMs || 0) : 0,
              gl3Draw: g3 ? (g3.drawMs || 0) : 0,
              gl3Label: g3 ? (g3.labelMs || 0) : 0,
            });
          }
        }
      },

      _tickHeartbeat(ts) {
        if (!this.active) { this.heartbeatId = 0; return; }
        this.rafTs.push(ts);
        this.rafWall.push(performance.now());
        this.heartbeatId = this._origRaf((t) => this._tickHeartbeat(t));
      },

      reset() {
        this._ensureHook();
        if (this.heartbeatId) {
          try { this._origCancel(this.heartbeatId); } catch {}
          this.heartbeatId = 0;
        }
        if (this._obs) {
          try { this._obs.disconnect(); } catch {}
          this._obs = null;
        }
        this.rafTs = [];
        this.rafWall = [];
        this.cbFrames = [];
        this.drawWalls = [];
        this.drawRafTs = [];
        this.timesSamples = [];
        this.longtasks = [];
        this._curTs = NaN;
        this._curIdx = -1;
        this._prevDraws = this._readDraws();
        this.active = true;

        if (typeof PerformanceObserver === 'function') {
          try {
            const supported = PerformanceObserver.supportedEntryTypes || [];
            if (supported.includes('longtask')) {
              this._obs = new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  this.longtasks.push({ startTime: entry.startTime, duration: entry.duration });
                }
              });
              this._obs.observe({ type: 'longtask', buffered: false });
            }
          } catch {}
        }

        this.heartbeatId = this._origRaf((t) => this._tickHeartbeat(t));
      },

      stop() {
        this.active = false;
        if (this.heartbeatId) {
          try { this._origCancel(this.heartbeatId); } catch {}
          this.heartbeatId = 0;
        }
        if (this._obs) {
          try {
            for (const entry of this._obs.takeRecords()) {
              this.longtasks.push({ startTime: entry.startTime, duration: entry.duration });
            }
            this._obs.disconnect();
          } catch {}
          this._obs = null;
        }

        const rafDts = [];
        for (let i = 1; i < this.rafTs.length; i++) {
          const dt = this.rafTs[i] - this.rafTs[i - 1];
          if (dt > 0.5 && dt <= 5000) rafDts.push(dt);
        }
        const drawDts = [];
        for (let i = 1; i < this.drawRafTs.length; i++) {
          const dt = this.drawRafTs[i] - this.drawRafTs[i - 1];
          if (dt > 0.5 && dt <= 5000) drawDts.push(dt);
        }
        const cbDts = [];
        for (let i = 1; i < this.cbFrames.length; i++) {
          const dt = this.cbFrames[i].ts - this.cbFrames[i - 1].ts;
          if (dt > 0.5 && dt <= 500) cbDts.push(dt);
        }
        return {
          rafCount: this.rafTs.length,
          rafDts,
          drawCount: this.drawRafTs.length,
          drawDts,
          cbDts,
          jsMsList: this.cbFrames.map((f) => f.jsMs),
          timesSamples: this.timesSamples,
          longtasks: this.longtasks,
        };
      },
    };

    window.__perfProbe = p;
  })()`;
}

function summarizeSubsystems(samples, fallbackTimes) {
  const keys = ['scene', 'paint', 'collars', 'weave', 'build', 'cones', 'bands', 'gl3Mesh', 'gl3Draw', 'gl3Label'];
  const out = {};
  for (const k of keys) {
    if (samples.length) {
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

export const round2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
export const round3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : 0);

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

async function waitForSettle(adapter, timeoutMs = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ready = await adapter.evalJs(() => {
      const fn = window.fn;
      if (!fn || !fn.state || !fn.latency || !fn.motion) return null;
      const st = fn.state();
      const mo = fn.motion.get();
      return { moving: st.moving, settling: st.settling, known: mo.known };
    });
    if (ready && !ready.moving && !ready.settling) return ready;
    await sleep(50);
  }
  throw new Error('Timed out waiting for page settle');
}

async function waitForMotionDone(adapter, timeoutMs = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const moving = await adapter.evalJs(() => !!(window.fn && window.fn.state && window.fn.state().moving));
    if (!moving) return;
    await sleep(40);
  }
}

async function dispatchSwipe(adapter, rect, swipe, inputMode) {
  const x0 = rect.left + rect.width * swipe.from[0];
  const y0 = rect.top + rect.height * swipe.from[1];
  const x1 = rect.left + rect.width * swipe.to[0];
  const y1 = rect.top + rect.height * swipe.to[1];
  const steps = swipe.steps || 16;
  const stepMs = swipe.stepMs || 12;

  const ptAt = (i) => {
    const u = i / steps;
    const arc = Math.sin(Math.PI * u) * (swipe.arc ?? 14);
    return {
      x: Math.round(x0 + (x1 - x0) * u),
      y: Math.round(y0 + (y1 - y0) * u - arc),
    };
  };

  if (inputMode === 'touch') {
    await adapter.cdpSend('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: Math.round(x0), y: Math.round(y0), id: 0 }],
    });
    const t0 = performance.now();
    for (let i = 1; i <= steps; i++) {
      const pt = ptAt(i);
      await adapter.cdpSend('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: pt.x, y: pt.y, id: 0 }],
      });
      const wait = t0 + i * stepMs - performance.now();
      if (wait > 1) await sleep(wait);
    }
    await adapter.cdpSend('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  } else {
    await adapter.cdpSend('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: Math.round(x0),
      y: Math.round(y0),
    });
    await adapter.cdpSend('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: Math.round(x0),
      y: Math.round(y0),
      button: 'left',
      clickCount: 1,
    });
    const t0 = performance.now();
    for (let i = 1; i <= steps; i++) {
      const pt = ptAt(i);
      await adapter.cdpSend('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: pt.x,
        y: pt.y,
        buttons: 1,
      });
      const wait = t0 + i * stepMs - performance.now();
      if (wait > 1) await sleep(wait);
    }
    await adapter.cdpSend('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: Math.round(x1),
      y: Math.round(y1),
      button: 'left',
      clickCount: 1,
    });
  }
}

async function runGesture(adapter, scenario, inputMode) {
  const g = scenario.gesture;

  if (g.kind === 'fling') {
    const sel = g.target === 'surface' ? '#stage3' : '#stage2';
    const rect = await adapter.evalJs((selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r0 = el.getBoundingClientRect();
      if (r0.top < 0 || r0.bottom > window.innerHeight) {
        el.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }, sel);
    if (!rect || rect.width < 20 || rect.height < 20) {
      throw new Error(`Target stage ${sel} missing or zero-sized`);
    }
    await sleep(60);
    for (const swipe of g.swipes) {
      await dispatchSwipe(adapter, rect, swipe, inputMode);
      await sleep(swipe.coastMs ?? 1150);
    }
    return;
  }

  if (g.kind === 'slider') {
    const ok = await adapter.evalJs((cfg) => {
      const el = document.querySelector(cfg.selector);
      if (!el) return { ok: false, err: `Missing slider ${cfg.selector}` };
      const lo = Number(el.min), hi = Number(el.max);
      const minV = Math.max(lo, cfg.min);
      const maxV = Math.min(hi, cfg.max);
      const mid = 0.5 * (minV + maxV);
      const amp = 0.5 * (maxV - minV);
      const origin = Math.max(minV, Math.min(maxV, cfg.origin ?? mid));
      const phase0 = amp > 1e-6 ? Math.asin(Math.max(-1, Math.min(1, (origin - mid) / amp))) : 0;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      return new Promise((resolve) => {
        let i = 0;
        const t0 = performance.now();
        function step() {
          i++;
          const u = i / cfg.steps;
          const v = mid + amp * Math.sin(phase0 + u * cfg.cycles * 2 * Math.PI);
          setter.call(el, String(v));
          el.dispatchEvent(new Event('input', { bubbles: true }));
          if (i >= cfg.steps) {
            el.dispatchEvent(new Event('change', { bubbles: true }));
            resolve({ ok: true, steps: i });
            return;
          }
          const delay = Math.max(0, t0 + (i + 1) * cfg.intervalMs - performance.now());
          setTimeout(step, delay);
        }
        setTimeout(step, 0);
      });
    }, g);
    if (!ok || !ok.ok) throw new Error((ok && ok.err) || 'Slider scrub failed');
    await sleep(80);
    return;
  }

  if (g.kind === 'cut-join') {
    const started = await adapter.evalJs((feats) => {
      const a = document.querySelector(`#feats .feat[data-key="${feats[0]}"]`);
      const b = document.querySelector(`#feats .feat[data-key="${feats[1]}"]`);
      const cutBtn = document.getElementById('cut');
      if (!a || !b || !cutBtn) return false;
      a.click();
      b.click();
      if (cutBtn.disabled) return false;
      cutBtn.click();
      return true;
    }, g.feats);
    if (!started) throw new Error('Failed to start cut transition');
    await waitForMotionDone(adapter, g.settleTimeoutMs || 3500);
    await sleep(60);
    const joined = await adapter.evalJs(() => {
      const btn = document.querySelector('#cards .card .join');
      if (!btn) return false;
      btn.click();
      return true;
    });
    if (!joined) throw new Error('Missing .join button after cut');
    await waitForMotionDone(adapter, g.settleTimeoutMs || 3500);
    return;
  }

  if (g.kind === 'zip') {
    const ok = await adapter.evalJs((cfg) => {
      const openBtn = document.getElementById('zip-open');
      if (!openBtn) return { ok: false, err: 'Missing #zip-open' };
      openBtn.click();
      if (!window.fn || !window.fn.zip || !window.fn.zip.state().open) {
        return { ok: false, err: 'Failed to open Zip view' };
      }
      const fwdTarget = cfg.forwardSteps || 4;
      const backTarget = cfg.backSteps || 2;
      return new Promise((resolve) => {
        let phase = 'fwd';
        let fwdDone = 0;
        let backDone = 0;
        let settledTicks = 0;
        const t0 = performance.now();

        function step() {
          const z = window.fn.zip.state();
          if (performance.now() - t0 > 3400 || (!z.open)) {
            resolve({ ok: true, fwdDone, backDone });
            return;
          }
          if (z.busy) {
            settledTicks = 0;
            requestAnimationFrame(step);
            return;
          }
          // Trigger next step immediately after zip settles (no IPC polling gap).
          if (phase === 'fwd') {
            if (fwdDone < fwdTarget) {
              const b = document.getElementById('zip-next');
              if (b && !b.disabled) {
                b.click();
                fwdDone++;
                requestAnimationFrame(step);
                return;
              }
            }
            phase = 'back';
          }
          if (phase === 'back') {
            if (backDone < backTarget) {
              const b = document.getElementById('zip-back');
              if (b && !b.disabled) {
                b.click();
                backDone++;
                requestAnimationFrame(step);
                return;
              }
            }
          }
          if (++settledTicks >= 2) {
            resolve({ ok: true, fwdDone, backDone });
            return;
          }
          requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      });
    }, g);
    if (!ok || !ok.ok) throw new Error((ok && ok.err) || 'Zip transition failed');
    return;
  }

  throw new Error(`Unknown gesture kind: ${g.kind}`);
}

/**
 * Execute one scenario end-to-end against `adapter`:
 *   adapter = { baseUrl, inputMode: 'mouse'|'touch', navigate(url), evalJs(fn, arg), cdpSend(method, params), onBeforeGesture?(sc), onAfterGesture?(sc) }
 */
export async function runScenario(adapter, scenario) {
  const q = scenario.search
    ? `${scenario.search}&sc=${encodeURIComponent(scenario.id)}`
    : `?sc=${encodeURIComponent(scenario.id)}`;
  const url = `${adapter.baseUrl}${q}#${scenario.hash}`;
  await adapter.navigate(url);

  // Wait for app settle + initial probeDisplayHz(14) (~233ms at 60Hz)
  await waitForSettle(adapter, 12000);
  await sleep(320);

  // Ensure probe bootstrap is present and reset latency/proto/probe
  await adapter.evalJs(getInPageProbeBootstrap());
  const preState = await adapter.evalJs(() => {
    window.fn.latency.reset();
    if (window.fn.proto && window.fn.proto.reset) window.fn.proto.reset();
    window.__perfProbe.reset();
    return {
      motion: window.fn.motion.get(),
      stageBlur: window.fn.stage.blurInfo(),
    };
  });

  let extraBefore = null;
  if (adapter.onBeforeGesture) extraBefore = await adapter.onBeforeGesture(scenario);

  const wall0 = Date.now();
  await runGesture(adapter, scenario, adapter.inputMode);
  const durationMs = Date.now() - wall0;

  let extraAfter = null;
  if (adapter.onAfterGesture) extraAfter = await adapter.onAfterGesture(scenario, extraBefore);

  const raw = await adapter.evalJs(() => {
    const probe = window.__perfProbe.stop();
    const latency = window.fn.latency.get();
    const motion = window.fn.motion.get();
    const lod = window.fn.motion.lod();
    const stageBlur = window.fn.stage.blurInfo();
    const discBlur = window.fn.motion.blurInfo();
    const state = window.fn.state();
    const times = { ...window.fn.times, gl3: window.fn.times.gl3 ? { ...window.fn.times.gl3 } : null };
    return { probe, latency, motion, lod, stageBlur, discBlur, state, times };
  });

  if (scenario.gesture.kind === 'zip') {
    await adapter.evalJs(() => { if (window.fn && window.fn.zip) window.fn.zip.close(); });
  }

  const rafSummary = summarizeSamples(raw.probe.rafDts);
  const estRafHz = rafSummary.p50 > 0 ? Math.round(1000 / rafSummary.p50) : 60;
  const hz = raw.motion.hz || estRafHz || 60;
  const div = raw.motion.div || (raw.motion.rate === 'native' ? 1 : Math.max(1, Math.round(hz / 60)));

  const rafQuant = computeSkipStats(raw.probe.rafDts, hz, 1);
  const drawQuant = computeSkipStats(raw.probe.drawDts, hz, div);
  const cbQuant = computeSkipStats(raw.probe.cbDts, hz, scenario.gesture.kind === 'zip' ? 1 : div);
  const jsSummary = summarizeSamples(raw.probe.jsMsList);
  const subsystems = summarizeSubsystems(raw.probe.timesSamples, raw.times);

  const lat = raw.latency || {};
  const hasNewLat = lat.n > 0 && typeof lat.skips === 'number';
  const primary = hasNewLat
    ? lat
    : (drawQuant.n >= 10 ? drawQuant : (lat.n > 0 ? { ...lat, skips: drawQuant.skips, skipPct: drawQuant.skipPct } : cbQuant));

  const longtasks = raw.probe.longtasks || [];
  const longtaskTotalMs = longtasks.reduce((s, e) => s + (e.duration || 0), 0);
  const longtaskMaxMs = longtasks.reduce((m, e) => Math.max(m, e.duration || 0), 0);

  const drawsDelta = (raw.motion.draws - preState.motion.draws)
    + ((raw.stageBlur.draws || 0) - (preState.stageBlur.draws || 0));
  const blurredDelta = (raw.motion.blurredDraws - preState.motion.blurredDraws)
    + ((raw.stageBlur.smears || 0) - (preState.stageBlur.smears || 0));

  return {
    id: scenario.id,
    catId: scenario.catId,
    category: scenario.category,
    label: scenario.label,
    sig: raw.state.sig || scenario.sig,
    chart: raw.state.kind === 'E' ? 'flat' : (raw.state.chart || scenario.chart),
    print: raw.state.print || scenario.print,
    tab: raw.state.main || scenario.tab,
    dec: raw.state.dec ? 1 : 0,
    rate: raw.motion.rate || '60hz',
    backend: detectBackend(scenario, raw.state, raw.discBlur),
    durationMs,

    // Canonical motion FPS & skip metrics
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

    // Raw display rAF & JS callback timing
    rafP99Fps: round2(rafQuant.p99Fps),
    rafWorstMs: round2(rafQuant.worstMs),
    rafFrames: raw.probe.rafCount,
    jsP50Ms: round2(jsSummary.p50),
    jsP95Ms: round2(jsSummary.p95),
    jsP99Ms: round2(jsSummary.p99),
    jsMaxMs: round2(jsSummary.max),
    longtasks: { count: longtasks.length, totalMs: round2(longtaskTotalMs), maxMs: round2(longtaskMaxMs) },

    // Pacer, LOD, blur & subsystems
    hz,
    div,
    drawsDelta,
    blurredDelta,
    subsystems,
    latency: lat,
    motion: raw.motion,
    lod: raw.lod,
    stageBlur: raw.stageBlur,
    discBlur: raw.discBlur,
    ...(extraAfter || {}),
  };
}
