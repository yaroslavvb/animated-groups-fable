#!/usr/bin/env node
// capture.mjs — the page's own film (index.html#film=1), drawn frame by frame for a video.
//
//   node capture.mjs <index.html> <outdir> [--film 1] [--fps 30] [--side 720] [--scale 2] [--every 1] [--type png]
//
// The film is in the page: window.__twist.film.at(s) puts the page where the film is s seconds in, whatever came
// before. So nothing here runs on a clock: frame i is the film at i / fps, however long a frame takes to draw and
// to save. The last frame is one step short of the first, so the video loops without a seam.
//   --film 2    the film without its captions (the heading stays the page's title)
//   --scale 2   the frames are side * scale pixels square; encode.sh brings them down to 1080
//   --every n   only every n-th frame (to look a run over quickly)
//   --type jpeg smaller frames, a little softer
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), opt = {}, rest = [];
for (let i = 0; i < args.length; i++) { if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else rest.push(args[i]); }
const [pagePath, outDir] = rest;
if (!pagePath || !outDir) { console.log('usage: node capture.mjs <index.html> <outdir> [--film 1] [--fps 30] [--side 720] [--scale 2] [--every 1] [--type png]'); process.exit(2); }
const FILM = String(opt.film || 1), FPS = Number(opt.fps || 30), SIDE = Number(opt.side || 720), SCALE = Number(opt.scale || 2), EVERY = Number(opt.every || 1), TYPE = opt.type === 'jpeg' ? 'jpeg' : 'png';
const PLAYWRIGHT = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { chromium } = await import(PLAYWRIGHT);
fs.mkdirSync(path.join(outDir, 'frames'), { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--force-color-profile=srgb'] });
const context = await browser.newContext({ viewport: { width: SIDE, height: SIDE }, deviceScaleFactor: SCALE, colorScheme: 'light' });
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 200)); });
await page.goto('file://' + path.resolve(pagePath) + '#film=' + FILM, { waitUntil: 'load' });
for (let i = 0; i < 100; i++) { if (await page.evaluate(() => !!(window.__twist && window.__twist.film))) break; await new Promise((r) => setTimeout(r, 100)); }
const film = await page.evaluate(() => { const f = window.__twist.film; f.hold(); return { length: f.length, acts: f.acts, webgl: !!document.getElementById('torus').getContext('webgl') }; });
if (!film.webgl) problems.push('no WebGL: the torus is not drawn');
const total = Math.round(film.length * FPS);
if (Math.abs(total - film.length * FPS) > 1e-6) problems.push(`the film's ${film.length} s is not a whole number of frames at ${FPS} a second: the loop has a seam`);

let saved = 0;
const began = Date.now();
for (let i = 0; i < total; i++) {
  if (i % EVERY) continue;
  // the frame, and then one turn of the browser's own frames, so that what was drawn is what is on the screen
  await page.evaluate((s) => { window.__twist.film.at(s); return new Promise((r) => requestAnimationFrame(() => r())); }, i / FPS);
  await page.screenshot({ path: path.join(outDir, 'frames', `f_${String(saved).padStart(5, '0')}.${TYPE === 'png' ? 'png' : 'jpg'}`), type: TYPE, ...(TYPE === 'jpeg' ? { quality: 97 } : {}) });
  saved++;
  if (saved % 100 === 0) console.log(`  ${saved} frames, ${((Date.now() - began) / 1000).toFixed(0)} s`);
}
fs.writeFileSync(path.join(outDir, 'capture.json'), JSON.stringify({ film: Number(FILM), frames: saved, fps: FPS / EVERY, side: SIDE * SCALE, seconds: film.length, type: TYPE, acts: film.acts, problems }, null, 1));
console.log(`${saved} frames of the film (${film.length.toFixed(2)} s at ${FPS} a second), ${SIDE * SCALE} px square, in ${((Date.now() - began) / 1000).toFixed(0)} s; problems: ${problems.length}${problems.length ? ' ' + problems.slice(0, 3).join(' | ') : ''}`);
await browser.close();
process.exit(problems.length ? 1 : 0);
