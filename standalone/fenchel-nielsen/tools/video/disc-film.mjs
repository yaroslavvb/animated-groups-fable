#!/usr/bin/env node
// disc-film.mjs — a few surfaces' Jets in the Poincaré disc, drawn frame by frame for a video.
//
//   node disc-film.mjs <page.html> <outdir> [--fps 30] [--side 720] [--scale 1.5] [--every 1] [--scenes 26i,237,...] [--seconds 9] [--label 1]
//
// His note, Sat 5 Dec 2026, 16:59: "can you take some, uh, couple of nice animated, um, examples like two, six,
// infinity, um, being animated, the Poincaré disk, and, uh, turn it into video suitable for Twitter?"
//
// The page runs on this script's own clock (capture.mjs's way): performance.now, animation frames and timers go by
// it. The page draws at 60 a second, so every frame of the video is two steps of 1/60 s. In each scene the picture
// stands alone on the whole window (the page's own "picture alone"), the Jets run for a while before the first
// frame is kept, and a finger that is not drawn drags the picture slowly along an arc, with real mouse events.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), opt = {}, rest = [];
for (let i = 0; i < args.length; i++) { if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else rest.push(args[i]); }
const [pagePath, outDir] = rest;
if (!pagePath || !outDir) { console.log('usage: node disc-film.mjs <page.html> <outdir> [--fps 30] [--side 720] [--scale 1.5] [--every 1] [--scenes 26i,237] [--seconds 9] [--label 1]'); process.exit(2); }
const FPS = Number(opt.fps || 30), SIDE = Number(opt.side || 720), SCALE = Number(opt.scale || 1.5), EVERY = Number(opt.every || 1), SUB = 2, DT = 1000 / (FPS * SUB);
const SCENES = (opt.scenes || '26i,237,*23i').split(',').filter(Boolean), SECONDS = Number(opt.seconds || 9), ROLL = Number(opt.roll || 5), LABEL = opt.label !== '0', PRINT = opt.print || 'jets';
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { chromium } = await import(PLAYWRIGHT);
fs.mkdirSync(path.join(outDir, 'frames'), { recursive: true });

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
  const run = (f, ...a) => { try { if (typeof f === 'function') f(...a); } catch (e) { console.error('film clock: ' + (e && e.message)); } };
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
  html { overflow: hidden !important; scrollbar-gutter: auto !important; }
  #full-exit, .full-exit { display: none !important; }
  #film-veil { position: fixed; inset: 0; background: #fff; opacity: 0; pointer-events: none; z-index: 9998; }
  #film-label { position: fixed; left: 22px; bottom: 18px; z-index: 9999; pointer-events: none; font: 600 26px/1 ui-sans-serif, system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif; letter-spacing: 0.06em; color: #1a1a1f; background: rgba(255,255,255,0.86); padding: 8px 12px 9px; border-radius: 10px; }
`;
const labelOf = (sig) => sig.replace(/\*/g, '∗').replace(/i/g, '∞');

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--force-color-profile=srgb'] });
const context = await browser.newContext({ viewport: { width: SIDE, height: SIDE }, deviceScaleFactor: SCALE, colorScheme: 'light' });
await context.addInitScript(CLOCK);
const problems = [];
let frameNo = 0, saved = 0;
const ease = (u) => u * u * (3 - 2 * u);
const marks = [];

for (let si = 0; si < SCENES.length; si++) {
  const sig = SCENES[si], page = await context.newPage();
  page.on('pageerror', (e) => problems.push(sig + ': ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(sig + ': ' + m.text().slice(0, 200)); });
  await page.goto('file://' + path.resolve(pagePath) + '#k=' + encodeURIComponent(sig) + '&print=' + PRINT, { waitUntil: 'load' });
  for (let i = 0; i < 100; i++) { if (await page.evaluate(() => !!(window.fn && window.fn.state))) break; await new Promise((r) => setTimeout(r, 100)); }
  await page.addStyleTag({ content: OVERLAY_CSS });
  await page.evaluate(([text, show]) => {
    const v = document.createElement('div'); v.id = 'film-veil'; document.body.appendChild(v);
    if (show) { const l = document.createElement('div'); l.id = 'film-label'; l.textContent = text; document.body.appendChild(l); }
    window.fn.setFull(true, false);
    if (window.fn.setTopline) window.fn.setTopline(false, false);
  }, [labelOf(sig), LABEL]);
  const step = async (veil) => { await page.evaluate(([dt, n, o]) => { for (let i = 0; i < n; i++) window.__advance(dt); if (o !== null) document.getElementById('film-veil').style.opacity = String(o); }, [DT, SUB, veil === undefined ? null : veil]); };
  // the Jets run for a while unseen
  for (let i = 0; i < ROLL * FPS; i++) await step(1);
  const state = await page.evaluate(() => { const s = window.fn.state(); return { print: s.print, sig: s.sig || s.k, full: document.documentElement.dataset.full || document.body.dataset.full || null }; });
  const box = await page.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2, R = Math.min(box[2], box[3]) / 2;
  marks.push({ sig, state, box, firstFrame: saved });
  // the finger's way: an arc about the middle, a third of the disc's radius out, slowly; held from a second in to a second before the end
  const total = SECONDS * FPS, from = Math.round(1.2 * FPS), to = total - Math.round(1.4 * FPS), a0 = -2.4 + si * 1.7, sweep = 1.5 * (si % 2 ? -1 : 1), rad = 0.3 * R;
  const at = (u) => { const a = a0 + sweep * ease(u); return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)]; };
  for (let f = 0; f < total; f++) {
    if (f === from) { const p = at(0); await page.mouse.move(p[0], p[1]); await page.mouse.down(); }
    if (f > from && f <= to) { const p = at((f - from) / (to - from)); await page.mouse.move(p[0], p[1]); }
    if (f === to + 1) await page.mouse.up();
    const fade = Math.round(0.35 * FPS), veil = f < fade ? 1 - (f + 1) / fade : f >= total - fade ? (f - (total - fade) + 1) / fade : 0;
    await step(veil);
    if (frameNo % EVERY === 0) { await page.screenshot({ path: path.join(outDir, 'frames', `f_${String(saved).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 96 }); saved++; }
    frameNo++;
  }
  await page.close();
}
await browser.close();
fs.writeFileSync(path.join(outDir, 'capture.json'), JSON.stringify({ fps: FPS / EVERY, frames: saved, side: SIDE, scale: SCALE, scenes: marks, problems }, null, 1));
console.log(`${saved} frames, ${(saved / (FPS / EVERY)).toFixed(1)} s, ${SCENES.length} scenes; problems: ${problems.length ? problems.slice(0, 5).join(' | ') : 'none'}`);
