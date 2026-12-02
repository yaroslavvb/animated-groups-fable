// jitter-120hz-check.mjs — headless (and optional --headed) 120 Hz jitter & layout/GPU audit for mini and ProMotion Macs.
//
// Runs directly on `mini` in headless Chrome (Metal WebGL2 + EXT_disjoint_timer_query_webgl2 + CDP Performance.getMetrics
// + a virtual 120 Hz 8.3333 ms rAF pacer that advances across real frame overruns) so any 120 Hz frame skip, forced
// synchronous layout, Thomas rotation, wheel coalescing surge, 60-on-120 ripple, or unthrottled slider scrub fails fast.
//
// Usage:
//   node tools/jitter-120hz-check.mjs                    # headless 120 Hz suite against built site/index.html
//   node tools/jitter-120hz-check.mjs --url <http-url>   # test a live/Tailscale/Spacesheep URL
//   node tools/jitter-120hz-check.mjs --headed           # native VSYNC + Viz DrawAndSwap trace (e.g. on m5 120 Hz)
//   node tools/jitter-120hz-check.mjs --json             # also print raw JSON summary at the end

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i++) {
  if (!args[i].startsWith('--')) continue;
  const k = args[i].slice(2);
  opt[k] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
}

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(here, '..');
const siteHtml = path.join(root, 'site', 'index.html');
const headed = !!opt.headed;
const jsonOut = !!opt.json;

function resolvePlaywrightPath() {
  const candidates = [
    process.env.PLAYWRIGHT_MJS,
    path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs'),
    '/Users/solid/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs',
    '/Users/yaroslavvb/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return pathToFileURL(c).href;
  }
  return 'playwright';
}

const { chromium } = await import(resolvePlaywrightPath());
const chromeBin = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function startStaticServer(filePath, port = 0) {
  const html = fs.readFileSync(filePath);
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
    if (pathname === '/favicon.ico') { res.writeHead(204).end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
  });
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}/index.html` });
    });
  });
}

async function installVirtual120HzPacer(target) {
  await target.addInitScript(() => {
    const PERIOD = 1000 / 120;
    let nextId = 1;
    const pending = new Map();
    let timer = 0;
    let nextSlot = 0;
    let tickIdx = 0;
    window.__rafClockSkewMs = 0;
    window.__beforeVirtualRaf = null;
    window.__afterVirtualRaf = null;
    const schedulePump = () => {
      if (timer || !pending.size) return;
      const now = performance.now();
      if (!nextSlot || nextSlot < now - PERIOD) {
        nextSlot = now + PERIOD;
        tickIdx = 0;
      }
      const delay = Math.max(0, nextSlot - now);
      timer = setTimeout(() => {
        timer = 0;
        const now2 = performance.now();
        let slot = nextSlot;
        while (slot + 1.5 * PERIOD <= now2) slot += PERIOD;
        nextSlot = slot + PERIOD;
        if (typeof window.__beforeVirtualRaf === 'function') {
          try { window.__beforeVirtualRaf(tickIdx); } catch { /* ignore hook errors */ }
        }
        tickIdx++;
        const tsOut = Math.max(0, slot + (window.__rafClockSkewMs || 0));
        const batch = [...pending.entries()];
        pending.clear();
        for (const [, cb] of batch) cb(tsOut);
        if (typeof window.__afterVirtualRaf === 'function') {
          try { window.__afterVirtualRaf(tickIdx - 1); } catch { /* ignore hook errors */ }
        }
        if (pending.size) schedulePump();
      }, delay);
    };
    window.requestAnimationFrame = (cb) => {
      const id = nextId++;
      pending.set(id, cb);
      schedulePump();
      return id;
    };
    window.cancelAnimationFrame = (id) => { pending.delete(id); };
  });
}

async function findAppFrame(page) {
  for (let i = 0; i < 60; i++) {
    for (const f of page.frames()) {
      const has = await f.evaluate(() => Boolean(window.__handles && window.__handles.pattern)).catch(() => false);
      if (has) return f;
    }
    await page.waitForTimeout(150);
  }
  throw new Error('Timed out waiting for window.__handles in page or embedded frame');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sendWheelStream(cdp, x, y, count, intervalMs, dxFn, dyFn) {
  const t0 = performance.now();
  for (let i = 0; i < count; i++) {
    const target = t0 + i * intervalMs;
    while (performance.now() < target) {
      const rem = target - performance.now();
      if (rem > 2) await sleep(Math.floor(rem - 1));
    }
    cdp.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x,
      y,
      deltaX: dxFn(i),
      deltaY: dyFn(i),
    }).catch(() => {});
  }
}

async function cdpDragStart(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', buttons: 0 });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
}

async function cdpDragEnd(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
}

function perfMap(metricsRes) {
  return Object.fromEntries((metricsRes.metrics || []).map((m) => [m.name, m.value]));
}

const results = [];
let failed = 0;
const pageErrors = [];

function recordResult(name, pass, detail) {
  if (!pass) failed++;
  results.push({ name, pass, ...detail });
  const s = detail.summary || {};
  const tag = pass ? 'ok  ' : 'FAIL';
  const metrics = s.count !== undefined
    ? `hz=${s.hz} dt=${s.medDt}/${s.maxDt}ms drops=${s.drops120} jsP95=${s.jsP95}ms`
      + (s.gpuP95 !== null && s.gpuP95 !== undefined ? ` gpu=${s.gpuP50}/${s.gpuP95}ms` : '')
      + ` cv=${s.panCV} rot=${s.maxStepRotDeg}deg lr=${s.totalLayoutReads} dLay=${detail.dLayout ?? '-'}`
      + ` sc=[${(s.scales || []).map((v) => +Number(v).toFixed(2)).join(',')}]`
    : '';
  console.log(`${tag} ${name}${metrics ? ' | ' + metrics : ''}${detail.note ? ' (' + detail.note + ')' : ''}`);
}

let srv = null;
let browser = null;
let context = null;
let tmpDir = null;

try {
  const targetUrl = typeof opt.url === 'string'
    ? opt.url
    : (srv = await startStaticServer(siteHtml, Number(opt.port) || 0)).url;

  if (headed) {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-120hz-headed-'));
    fs.writeFileSync(path.join(tmpDir, 'Local State'), JSON.stringify({
      performance_tuning: { battery_saver_mode: { state: 0 } },
    }));
    context = await chromium.launchPersistentContext(tmpDir, {
      executablePath: chromeBin,
      headless: false,
      viewport: null,
      args: ['--window-size=1680,1040', '--window-position=20,20', '--disable-backgrounding-occluded-windows'],
    });
  } else {
    browser = await chromium.launch({
      executablePath: chromeBin,
      headless: true,
      args: [
        '--use-gl=angle',
        '--use-angle=metal',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--disable-gpu-vsync',
        '--disable-frame-rate-limit',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
      ],
    });
    context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await installVirtual120HzPacer(context);
  }

  const page = context.pages()[0] || await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e.message}`));
  if (headed) await page.bringToFront();

  await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
  const fr = await findAppFrame(page);
  await fr.waitForFunction(() => Boolean(window.__handles && window.__handles.state().pattern && window.__handles.trace));

  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');

  const box = await fr.locator('#pattern').boundingBox();
  const cx = Math.round(box.x + box.width / 2);
  const cy = Math.round(box.y + box.height / 2);

  async function measureAction(fn, opts = {}) {
    const m0 = perfMap(await cdp.send('Performance.getMetrics'));
    await fr.evaluate((maxF) => window.__handles.trace.start({ maxFrames: maxF }), opts.maxFrames || 600);
    await fn();
    const res = await fr.evaluate(() => window.__handles.trace.stop());
    const m1 = perfMap(await cdp.send('Performance.getMetrics'));
    return {
      ...res,
      dLayout: Math.round((m1.LayoutCount || 0) - (m0.LayoutCount || 0)),
      dStyle: Math.round((m1.RecalcStyleCount || 0) - (m0.RecalcStyleCount || 0)),
    };
  }

  const dropsOk = (r) => {
    if (headed) return r.summary.drops120 === 0;
    const workDrops = r.frames.filter((f) => f.dt > 12.5 && f.dt < 120 && (f.jsMs + (f.gpuMs || 0)) > 8.0).length;
    return workDrops === 0 && r.summary.drops120 <= 1 && (r.summary.p95Dt <= 10.5 || r.summary.count < 20);
  };

  // 1. Debug Pan Fast (3333 baseline)
  await fr.click('[data-tab="debug"]');
  await fr.click('[data-dbg-speed="fast"]');
  await sleep(400);
  {
    const beforeSnap = await fr.evaluate(() => window.__handles.debugSnapshot());
    const r = await measureAction(() => sleep(950));
    const afterSnap = await fr.evaluate(() => window.__handles.debugSnapshot());
    const s = r.summary;
    const deltaMicro = afterSnap.microJerks - beforeSnap.microJerks;
    const mjOk = typeof afterSnap.microJerks === 'number' && (s.drops120 > 0 || (s.panCV < 0.01 && deltaMicro === 0));
    const pass = s.count >= 80 && s.hz >= 115 && dropsOk(r) && s.jsP95 < 4 && s.totalLayoutReads === 0 && r.dLayout <= 10 && mjOk;
    r.summary.microJerks = deltaMicro;
    recordResult('1. Debug Pan Fast (3333)', pass, { ...r, note: `micro=${deltaMicro}` });
  }

  // Switch back to Play tab
  await fr.click('[data-tab="play"]');
  await sleep(250);
  await page.mouse.move(cx, cy);

  // 2. Play 3333 negative-dt first frame + 60Hz-on-120Hz straight wheel (dy=180) + settle to 1x
  {
    await fr.evaluate(() => window.__handles.set({ k: '3333' }));
    await sleep(150);
    const r = await measureAction(async () => {
      if (headed) {
        await sendWheelStream(cdp, cx, cy, 48, 16.667, () => 0, () => 180);
        await sleep(250);
      } else {
        await fr.evaluate(async ([x, y]) => {
          const c = document.getElementById('pattern');
          const fire = (dy) => c.dispatchEvent(new WheelEvent('wheel', {
            clientX: x,
            clientY: y,
            deltaX: 0,
            deltaY: dy,
            bubbles: true,
            cancelable: true,
          }));
          window.__rafClockSkewMs = -10;
          let sent = 1;
          window.__beforeVirtualRaf = (tick) => {
            if (tick >= 2 && tick % 2 === 0 && sent < 48) {
              sent++;
              fire(180);
            }
          };
          fire(180);
          await new Promise((resolve) => {
            const check = () => (sent >= 48 ? setTimeout(resolve, 250) : setTimeout(check, 20));
            check();
          });
          window.__beforeVirtualRaf = null;
          window.__rafClockSkewMs = 0;
        }, [cx, cy]);
      }
    });
    const act = r.frames.filter((f) => f.source === 'wheel' && f.dPan > 0.005);
    const firstRatio = act.length >= 2 ? act[1].dPan / Math.max(1e-6, act[0].dPan) : 99;
    await sleep(450);
    const settledScale = await fr.evaluate(() => window.__handles.pattern.state().glScale);
    const s = r.summary;
    const ratioLimit = headed ? 2.5 : 2.2;
    const cvLimit = headed ? 0.10 : 0.08;
    const pass = s.hz >= 115 && dropsOk(r) && firstRatio < ratioLimit && s.panCV < cvLimit
      && s.maxStepRotDeg < 0.05 && s.midMotionFullRes === 0 && s.totalLayoutReads === 0
      && r.dLayout === 0 && settledScale === 1;
    recordResult('2. Play 3333 60Hz-on-120Hz wheel + neg-dt', pass, {
      ...r,
      note: `r2/1=${firstRatio.toFixed(2)} settled=${settledScale}`,
    });
  }

  // 3. Play 3333 fast curved wheel + wheelPan coalescing linearity check
  {
    const r = await measureAction(async () => {
      await sendWheelStream(cdp, cx, cy, 48, 16.667, (i) => Math.round(70 * Math.sin(i * 0.25)), () => 200);
      await sleep(200);
    });
    // Coalescing check: 2 x 120px vs 1 x 240px in Play mode
    const coalesceRatio = await fr.evaluate(async () => {
      const c = document.getElementById('pattern');
      const rect = c.getBoundingClientRect();
      const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      const fire = (dy) => c.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: dy, bubbles: true, cancelable: true }));
      const panBefore1 = window.__handles.pattern.state().panDist;
      fire(120); fire(120);
      await new Promise((res) => setTimeout(res, 380));
      const dSplit = window.__handles.pattern.state().panDist - panBefore1;
      const panBefore2 = window.__handles.pattern.state().panDist;
      fire(240);
      await new Promise((res) => setTimeout(res, 380));
      const dCoal = window.__handles.pattern.state().panDist - panBefore2;
      return dSplit > 0 ? dCoal / dSplit : 0;
    });
    const s = r.summary;
    const pass = s.hz >= 115 && dropsOk(r) && s.maxStepRotDeg < 0.05 && s.midMotionFullRes === 0
      && r.dLayout === 0 && coalesceRatio >= 0.97 && coalesceRatio <= 1.03;
    recordResult('3. Play 3333 fast curved wheel + coalesce', pass, { ...r, note: `coal=${coalesceRatio.toFixed(3)}` });
  }

  // 4. Play 3333 rapid back-to-back flicks (no end-of-burst 1x GPU stall)
  {
    const r = await measureAction(async () => {
      for (let f = 0; f < 4; f++) {
        await sendWheelStream(cdp, cx, cy, 14, 12, (i) => Math.round(35 * Math.cos(i)), (i) => Math.round(240 * Math.exp(-i / 9)));
        await sleep(110);
      }
      await sleep(160);
    });
    const s = r.summary;
    const pass = s.hz >= 115 && dropsOk(r) && s.midMotionFullRes === 0 && r.dLayout === 0 && (s.gpuP95 === null || s.gpuP95 < 7.0);
    recordResult('4. Play 3333 rapid flicks (no 1x stall)', pass, r);
  }

  // 5. Play 2222 Euclidean (Canvas 2D) 60Hz-on-120Hz wheel
  {
    await fr.evaluate(() => window.__handles.set({ k: '2222' }));
    await sleep(150);
    const r = await measureAction(async () => {
      await sendWheelStream(cdp, cx, cy, 48, 16.667, (i) => Math.round(50 * Math.sin(i * 0.25)), () => 180);
      await sleep(220);
    });
    const s = r.summary;
    const pass = s.hz >= 115 && dropsOk(r) && s.totalLayoutReads === 0 && r.dLayout === 0 && s.jsP95 < 6.5;
    recordResult('5. Play 2222 Euclidean wheel (Canvas 2D)', pass, r);
  }

  // 6. Play 332 Spherical (Canvas 2D) 60Hz-on-120Hz wheel
  {
    await fr.evaluate(() => window.__handles.set({ k: '332' }));
    await sleep(150);
    const r = await measureAction(async () => {
      await sendWheelStream(cdp, cx, cy, 48, 16.667, (i) => Math.round(40 * Math.sin(i * 0.25)), () => 140);
      await sleep(220);
    });
    const s = r.summary;
    const pass = s.hz >= 115 && dropsOk(r) && s.totalLayoutReads === 0 && r.dLayout === 0 && s.jsP95 < 4.5;
    recordResult('6. Play 332 Spherical wheel (Canvas 2D)', pass, r);
  }

  // 7. Play o33, 333333, 333*i & 22*i fast curved wheel
  for (const k of ['o33', '333333', '333*i', '22*i']) {
    await fr.evaluate((kk) => window.__handles.set({ k: kk }), k);
    await sleep(150);
    const r = await measureAction(async () => {
      await sendWheelStream(cdp, cx, cy, 45, 16.667, (i) => Math.round(50 * Math.sin(i * 0.25)), () => 190);
      await sleep(200);
    });
    const s = r.summary;
    const pass = s.hz >= 115 && dropsOk(r) && s.totalLayoutReads === 0 && r.dLayout === 0 && (s.gpuP95 === null || s.gpuP95 < 7.5);
    recordResult(`7. Play ${k} fast curved wheel`, pass, r);
  }

  // 8. Play 3333 fast pointer drag + inertia coast
  {
    await fr.evaluate(() => window.__handles.set({ k: '3333' }));
    await sleep(150);
    await cdpDragStart(cdp, cx + 130, cy);
    let lastX = cx + 130;
    let lastY = cy;
    const r = await measureAction(async () => {
      const t0 = performance.now();
      for (let i = 1; i <= 55; i++) {
        const target = t0 + i * 8.333;
        while (performance.now() < target) { const rem = target - performance.now(); if (rem > 2) await sleep(Math.floor(rem - 1)); }
        const a = (i / 55) * Math.PI * 1.5;
        lastX = cx + Math.round(130 * Math.cos(a));
        lastY = cy + Math.round(130 * Math.sin(a));
        cdp.send('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: lastX,
          y: lastY,
          button: 'left',
          buttons: 1,
        }).catch(() => {});
      }
      await cdpDragEnd(cdp, lastX, lastY);
      await sleep(1300);
    });
    const s = r.summary;
    const coastDrops = r.frames.filter((f) => f.source === 'coast' && f.dt > 12.5 && f.dt < 120).length;
    const hasInteractive = s.scales.some((v) => v < 0.99);
    const endScale = r.frames.length ? r.frames[r.frames.length - 1].glScale : 0;
    const pass = s.hz >= 115 && coastDrops === 0 && s.totalLayoutReads === 0 && r.dLayout === 0 && hasInteractive && endScale === 1;
    recordResult('8. Play 3333 pointer drag + coast', pass, { ...r, note: `coastDrops=${coastDrops} end=${endScale}` });
  }

  // 9. Play 333333 Twist slider real drag (interactive scale + throttled DOM sync)
  {
    await fr.evaluate(() => window.__handles.set({ k: '333333' }));
    await sleep(150);
    const sb = (await fr.locator('#tw-scrub').boundingBox()) || (await fr.locator('#tw-range').boundingBox());
    const sy = Math.round(sb.y + sb.height / 2);
    const sx0 = Math.round(sb.x + sb.width * 0.12);
    let lastX = sx0;
    const r = await measureAction(async () => {
      if (headed) {
        await cdpDragStart(cdp, sx0, sy);
        const t0 = performance.now();
        for (let i = 1; i <= 180; i++) {
          const target = t0 + i * 4.167;
          while (performance.now() < target) { const rem = target - performance.now(); if (rem > 2) await sleep(Math.floor(rem - 1)); }
          const u = 0.12 + 0.76 * (i / 180);
          lastX = Math.round(sb.x + sb.width * u);
          cdp.send('Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: lastX,
            y: sy,
            button: 'left',
            buttons: 1,
          }).catch(() => {});
        }
        await cdpDragEnd(cdp, lastX, sy);
        await sleep(250);
      } else {
        await fr.evaluate(async () => {
          const input = document.getElementById('tw-range');
          const wrap = document.getElementById('tw-scrub') || (input && input.parentElement);
          const rect = wrap.getBoundingClientRect();
          const y = rect.top + rect.height / 2;
          const xAt = (u) => rect.left + rect.width * u;
          const firePtr = (type, u, buttons) => wrap.dispatchEvent(new PointerEvent(type, {
            pointerId: 1,
            pointerType: 'mouse',
            button: 0,
            buttons,
            clientX: xAt(u),
            clientY: y,
            bubbles: true,
            cancelable: true,
          }));
          let step = 0;
          let done = false;
          window.__afterVirtualRaf = (tick) => {
            if (tick >= 0 && step < 180) {
              for (let k = 0; k < 2 && step < 180; k++) {
                step++;
                firePtr('pointermove', 0.12 + 0.76 * (step / 180), 1);
              }
            } else if (!done && (tick >= 89 || step >= 180)) {
              done = true;
              window.__afterVirtualRaf = null;
              firePtr('pointerup', 0.88, 0);
            }
          };
          firePtr('pointerdown', 0.12, 1);
          await new Promise((resolve) => {
            const check = () => (done ? setTimeout(resolve, 250) : setTimeout(check, 20));
            check();
          });
          window.__afterVirtualRaf = null;
        });
      }
    });
    const s = r.summary;
    const hasInteractive = s.scales.some((v) => v < 0.99);
    const endScale = r.frames.length ? r.frames[r.frames.length - 1].glScale : 0;
    const dragFrames = r.frames.filter((f) => f.interactive);
    const dragDrops = dragFrames.filter((f, i) => i > 0 && f.dt > 12.5 && f.dt < 120).length;
    const dragWorkDrops = dragFrames.filter((f, i) => i > 0 && f.dt > 12.5 && f.dt < 120 && (f.jsMs + (f.gpuMs || 0)) > 8.0).length;
    const dragSmooth = dragFrames.length >= 40 && (headed ? dragDrops === 0 : dragWorkDrops === 0 && dragDrops <= 1);
    const pass = s.hz >= 115 && dragSmooth && s.totalLayoutReads === 0 && hasInteractive && endScale === 1 && r.ui.syncUI <= 3 && r.ui.readout >= 20 && r.ui.readout <= 115;
    recordResult('9. Play 333333 Twist slider drag', pass, {
      ...r,
      note: `dragDrops=${dragDrops} syncUI=${r.ui.syncUI} readout=${r.ui.readout}`,
    });
  }

  // 10. Stale pageScrollLatched expiration (>450 ms) without pointermove
  {
    await fr.evaluate(() => window.__handles.set({ k: '3333' }));
    await sleep(120);
    // Latch via document wheel outside canvas (simulate scrolling page)
    await fr.evaluate(() => {
      document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 80, bubbles: true, cancelable: true }));
    });
    const pBlocked0 = await fr.evaluate(() => window.__handles.pattern.state().panDist);
    await fr.evaluate(([x, y]) => {
      document.getElementById('pattern').dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: 120, bubbles: true, cancelable: true }));
    }, [cx, cy]);
    await sleep(50);
    const pBlocked1 = await fr.evaluate(() => window.__handles.pattern.state().panDist);
    await sleep(500);
    await fr.evaluate(([x, y]) => {
      document.getElementById('pattern').dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: 160, bubbles: true, cancelable: true }));
    }, [cx, cy]);
    await sleep(250);
    const pAfter = await fr.evaluate(() => window.__handles.pattern.state().panDist);
    const pass = Math.abs(pBlocked1 - pBlocked0) < 1e-6 && (pAfter - pBlocked1) > 0.1;
    recordResult('10. Stale pageScrollLatched expiry', pass, {
      note: `latched=${(pBlocked1 - pBlocked0).toFixed(3)} expired=${(pAfter - pBlocked1).toFixed(3)}`,
    });
  }

  // Mobile 390x844 overflow check
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(150);
  const mob = await fr.evaluate(() => ({
    vw: document.documentElement.clientWidth,
    sw: document.documentElement.scrollWidth,
    gl: window.__handles.pattern.state().gl,
  }));
  const mobPass = mob.sw <= mob.vw + 1 && mob.gl && pageErrors.length === 0;
  recordResult('11. Mobile 390x844 overflow & errors', mobPass, { note: `vw=${mob.vw} sw=${mob.sw} errs=${pageErrors.length}` });

  if (jsonOut) {
    console.log(JSON.stringify(results.map(({ name, pass, summary, dLayout, ui, note }) => ({ name, pass, summary, dLayout, ui, note })), null, 2));
  }
  console.log(`\n${results.length - failed} ok, ${failed} FAIL (${headed ? 'headed' : 'headless 120Hz pacer'})`);
  if (failed > 0 || pageErrors.length > 0) {
    if (pageErrors.length) console.error('Page errors:', pageErrors);
    process.exitCode = 1;
  }
} finally {
  if (context) await context.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  if (srv) srv.server.close();
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
}
