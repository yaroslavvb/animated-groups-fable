#!/usr/bin/env node
// capture.mjs — the demo of the simplified Fenchel–Nielsen page, drawn frame by frame for a video.
//
//   node capture.mjs <page.html> <outdir> [--fps 30] [--side 720] [--scale 1.5] [--every 1]
//
// The page runs on a clock of this script's own: performance.now, requestAnimationFrame, the timers and the CSS
// animations all go by it, and it moves 1/fps for every frame drawn. So the video is even however long a frame takes
// to draw and to save. A finger (a round mark) does what a person would: it taps the surface's spikes and the Cut
// button with real mouse events, and drags the sliders, the pattern and the surface.
// --every n saves only every n-th frame (to look a run over quickly).
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), opt = {}, rest = [];
for (let i = 0; i < args.length; i++) { if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else rest.push(args[i]); }
const [pagePath, outDir] = rest;
if (!pagePath || !outDir) { console.log('usage: node capture.mjs <page.html> <outdir> [--fps 30] [--side 720] [--scale 1.5] [--every 1]'); process.exit(2); }
const FPS = Number(opt.fps || 30), SIDE = Number(opt.side || 720), SCALE = Number(opt.scale || 1.5), EVERY = Number(opt.every || 1), DT = 1000 / FPS;
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { chromium } = await import(PLAYWRIGHT);
fs.mkdirSync(path.join(outDir, 'frames'), { recursive: true });

// ---- the page's clock, and what is drawn over the page (in the page, before any of its own script runs)
const CLOCK = `(() => {
  let now = 0, next = 1, rafs = [];
  const timers = new Map(), t0 = 1796000000000, anims = new Map();
  performance.now = () => now;
  Date.now = () => t0 + now;
  window.requestAnimationFrame = (cb) => { const id = next++; rafs.push({ id, cb }); return id; };
  window.cancelAnimationFrame = (id) => { rafs = rafs.filter((r) => r.id !== id); };
  window.setTimeout = (cb, ms, ...a) => { const id = next++; timers.set(id, { at: now + Math.max(0, Number(ms) || 0), cb, a }); return id; };
  window.clearTimeout = (id) => { timers.delete(id); };
  window.setInterval = (cb, ms, ...a) => { const id = next++, every = Math.max(1, Number(ms) || 0); timers.set(id, { at: now + every, cb, a, every }); return id; };
  window.clearInterval = (id) => { timers.delete(id); };
  const run = (f, ...a) => { try { if (typeof f === 'function') f(...a); } catch (e) { console.error('demo clock: ' + (e && e.message)); } };
  /** One frame: the timers that fall due, then one round of animation frames, then the CSS animations set to the same time. */
  window.__advance = (ms) => {
    const end = now + ms;
    for (let guard = 0; guard < 10000; guard++) {
      let id = null, t = null;
      for (const [k, v] of timers) if (v.at <= end && (!t || v.at < t.at)) { id = k; t = v; }
      if (!t) break;
      if (t.every) t.at += t.every; else timers.delete(id);
      now = Math.max(now, Math.min(end, t.at));
      run(t.cb, ...t.a);
    }
    now = end;
    const due = rafs; rafs = [];
    for (const r of due) run(r.cb, now);
    for (const a of document.getAnimations()) { if (!anims.has(a)) anims.set(a, now); try { a.pause(); a.currentTime = now - anims.get(a); } catch (e) { /* one that cannot be held */ } }
    return now;
  };
})();`;
const OVERLAY_CSS = `
  #demo-finger { position: fixed; left: 0; top: 0; width: 30px; height: 30px; margin: -15px 0 0 -15px; border-radius: 50%; background: rgba(255,255,255,0.78); box-shadow: 0 0 0 2px rgba(26,26,31,0.82), 0 3px 10px rgba(0,0,0,0.28); pointer-events: none; z-index: 9999; will-change: transform; }
  #demo-finger[data-down="1"] { background: rgba(255,196,0,0.9); }
  #demo-ring { position: fixed; left: 0; top: 0; width: 30px; height: 30px; margin: -15px 0 0 -15px; border-radius: 50%; box-shadow: 0 0 0 3px rgba(255,196,0,0.95); pointer-events: none; z-index: 9998; opacity: 0; }
  .simple .top h1 { min-height: 1.2em; white-space: nowrap; overflow: hidden; text-overflow: clip; }
  .simple .more, .simple .status { visibility: hidden; }
  html { overflow: hidden !important; scrollbar-gutter: auto !important; }
`;

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--force-color-profile=srgb'] });
const context = await browser.newContext({ viewport: { width: SIDE, height: SIDE }, deviceScaleFactor: SCALE, colorScheme: 'light' });
await context.addInitScript(CLOCK);
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 200)); });
// (the surface at the page's own size, zoom 1: its framing is tight, and anything larger loses the names at the top once it is cut)
await page.goto('file://' + path.resolve(pagePath) + '#k=3333&eye=-0.32_0.2_' + (opt.zoom || '1'), { waitUntil: 'load' });
for (let i = 0; i < 100; i++) { if (await page.evaluate(() => !!(window.fn && window.fn.state))) break; await new Promise((r) => setTimeout(r, 100)); }
await page.addStyleTag({ content: OVERLAY_CSS });
await page.evaluate(() => {
  for (const id of ['demo-ring', 'demo-finger']) { const el = document.createElement('div'); el.id = id; document.body.appendChild(el); }
  window.__finger = (x, y, down, ring) => {
    const f = document.getElementById('demo-finger'), r = document.getElementById('demo-ring');
    f.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${down ? 0.84 : 1})`; f.dataset.down = down ? '1' : '0'; f.style.opacity = String(window.__fingerShown === undefined ? 1 : window.__fingerShown);
    if (ring) { r.style.transform = `translate(${ring.x.toFixed(2)}px, ${ring.y.toFixed(2)}px) scale(${(1 + 2.2 * ring.u).toFixed(3)})`; r.style.opacity = String(Math.max(0, 1 - ring.u)); } else r.style.opacity = '0';
  };
  window.__say = (text) => { document.querySelector('.top h1').textContent = text; };
});

// ---- frames
let frameNo = 0, saved = 0;
const finger = { x: SIDE * 0.52, y: SIDE * 0.86, down: false }, ring = { at: -1, x: 0, y: 0 };
async function frame() {
  const r = ring.at >= 0 && frameNo - ring.at < 14 ? { x: ring.x, y: ring.y, u: (frameNo - ring.at) / 14 } : null;
  await page.evaluate(([dt, x, y, down, rr]) => { window.__advance(dt); window.__finger(x, y, down, rr); }, [DT, finger.x, finger.y, finger.down, r]);
  if (frameNo % EVERY === 0) { await page.screenshot({ path: path.join(outDir, 'frames', `f_${String(saved).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 96 }); saved++; }
  frameNo++;
}
const frames = (seconds) => Math.max(1, Math.round(seconds * FPS));
const ease = (u) => u * u * (3 - 2 * u);
async function hold(seconds) { for (let i = 0, n = frames(seconds); i < n; i++) await frame(); }
async function moveTo(x, y, seconds = 0.6) {
  const x0 = finger.x, y0 = finger.y, n = frames(seconds);
  for (let i = 1; i <= n; i++) { const e = ease(i / n); finger.x = x0 + (x - x0) * e; finger.y = y0 + (y - y0) * e; await page.mouse.move(finger.x, finger.y); await frame(); }
}
async function tap() {
  finger.down = true; await page.mouse.down(); await frame(); await frame();
  finger.down = false; await page.mouse.up(); ring.at = frameNo; ring.x = finger.x; ring.y = finger.y;
  await frame();
}
const say = (text) => page.evaluate((t) => window.__say(t), text);
const centreOf = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
const spikeAt = (f) => page.evaluate((f) => { const S = window.fn.stage, r = S.canvas.getBoundingClientRect(); for (const p of S.pose.pieces) for (const e of p.ends) if (e.key === 'f' + f) { const q = S.project([p.c[0] + e.dir[0] * (p.R + e.h * 0.55), p.c[1] + e.dir[1] * (p.R + e.h * 0.55), p.c[2] + e.dir[2] * (p.R + e.h * 0.55)]); return q ? [r.left + q.x, r.top + q.y] : null; } return null; }, f);
/** Where the knob of a slider stands for a value. */
const knobAt = (sel, v) => page.evaluate(([sel, v]) => { const el = document.querySelector(sel), b = el.getBoundingClientRect(), lo = Number(el.min), hi = Number(el.max), u = (v - lo) / (hi - lo), W = 16; return [b.left + W / 2 + u * (b.width - W), b.top + b.height / 2]; }, [sel, v]);
const valueOf = (sel) => page.evaluate((sel) => Number(document.querySelector(sel).value), sel);
/** Drag a slider through the values given, each leg taking its own time: [[value, seconds], ...]. */
async function dragSlider(sel, legs) {
  let v0 = await valueOf(sel);
  const p = await knobAt(sel, v0);
  await moveTo(p[0], p[1], 0.55);
  finger.down = true; await frame();
  for (const [v1, seconds] of legs) {
    const n = frames(seconds);
    for (let i = 1; i <= n; i++) {
      const v = v0 + (v1 - v0) * ease(i / n);
      await page.evaluate(([sel, v]) => { const el = document.querySelector(sel); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, [sel, v]);
      const q = await knobAt(sel, await valueOf(sel));
      finger.x = q[0]; finger.y = q[1];
      await frame();
    }
    v0 = v1;
  }
  await page.evaluate((sel) => document.querySelector(sel).dispatchEvent(new Event('change', { bubbles: true })), sel);
  finger.down = false; await frame();
}
/** Drag with the mouse along a path: at(u) -> [x, y], u from 0 to 1. */
async function dragPath(at, seconds) {
  const p0 = at(0);
  await moveTo(p0[0], p0[1], 0.55);
  finger.down = true; await page.mouse.down(); await frame();
  const n = frames(seconds);
  for (let i = 1; i <= n; i++) { const p = at(ease(i / n)); finger.x = p[0]; finger.y = p[1]; await page.mouse.move(p[0], p[1]); await frame(); }
  await hold(0.12);
  finger.down = false; await page.mouse.up(); await frame();
}
const state = () => page.evaluate(() => { const s = window.fn.state(); return { sig: s.sig, cuts: s.cuts.map((c) => ({ id: c.id, len: c.len, tw: c.tw, o: c.o })), sel: s.sel, moving: s.moving }; });

// ---- the demo
await page.mouse.move(finger.x, finger.y);
await say('Cut a surface into pairs of pants');
await hold(1.1);

// 1. tap two features on the surface (S3 and R3: the two spikes that face the eye as the page opens)
let p = await spikeAt(3);
await moveTo(p[0], p[1], 0.75); await tap(); await hold(0.2);
p = await spikeAt(2);
await moveTo(p[0], p[1], 0.6); await tap();
await say('This curve parts S3 and R3 from the rest');
await hold(1.4);

// 2. Cut (and the finger gets out of the way of the figure while it parts)
p = await centreOf('#cut');
await moveTo(p[0], p[1], 0.6); await tap();
await say('Cut: they come off as a pair of pants');
await hold(0.35);
await moveTo(SIDE * 0.3, SIDE * 0.9, 0.8);
await hold(1.2);
let st = await state();
const cut1 = st.cuts[0].id;

// 3. Length, then Twist
await say('Length: how long the cut is');
await dragSlider('#len' + cut1, [[4.4, 1.1], [1.5, 1.4], [st.cuts[0].len, 0.8]]);
await hold(0.2);
await say('Twist: how its two sides are turned before gluing');
await dragSlider('#tw' + cut1, [[0.34, 1.05], [-0.3, 1.5], [0.12, 0.85]]);
await hold(0.25);

// the pattern slides (round a loop: it comes back unturned), the surface turns
await say('The pattern is the same surface, unrolled');
{
  const b = await page.locator('#c2').boundingBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2, r = Math.min(b.width, b.height) * 0.17;
  await dragPath((u) => [cx + 0.12 * b.width + r * (Math.cos(2 * Math.PI * u) - 1), cy + 0.06 * b.height + r * Math.sin(2 * Math.PI * u)], 2.2);
}
await say('Turn the surface to look round it');
{
  const b = await page.locator('#c3').boundingBox(), x0 = b.x + b.width * 0.72, y0 = b.y + b.height * 0.8;
  await dragPath((u) => [x0 - b.width * 0.34 * u, y0 - b.height * 0.1 * Math.sin(Math.PI * u)], 1.5);
}
await hold(0.2);

// a surface with a handle: the same three steps, the features tapped by their names this time
p = await centreOf('.chip[data-sig="o33"]');
await moveTo(p[0], p[1], 0.6); await tap();
await say('A handle works the same way');
await hold(0.9);
p = await centreOf('.feat[data-key="f0"]');
await moveTo(p[0], p[1], 0.5); await tap(); await hold(0.1);
p = await centreOf('.feat[data-key="f1"]');
await moveTo(p[0], p[1], 0.35); await tap(); await hold(0.45);
p = await centreOf('#cut');
await moveTo(p[0], p[1], 0.45); await tap();
await hold(0.3);
await moveTo(SIDE * 0.5, SIDE * 0.975, 0.7);
await hold(1.2);

await say('Fenchel–Nielsen coordinates: Lengths and Twists');
// (the finger goes: it fades over a third of a second)
for (let i = 1; i <= 10; i++) { await page.evaluate((o) => { window.__fingerShown = o; }, 1 - i / 10); await frame(); }
await hold(2.2);

fs.writeFileSync(path.join(outDir, 'capture.json'), JSON.stringify({ frames: saved, drawn: frameNo, fps: FPS / EVERY, side: SIDE * SCALE, seconds: frameNo / FPS, problems }, null, 1));
console.log(`${saved} frames saved of ${frameNo} drawn (${(frameNo / FPS).toFixed(1)} s at ${FPS} a second), ${SIDE * SCALE} px square; page errors: ${problems.length}${problems.length ? ' ' + problems.slice(0, 3).join(' | ') : ''}`);
await browser.close();
