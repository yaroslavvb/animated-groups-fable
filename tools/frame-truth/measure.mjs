#!/usr/bin/env node
// measure.mjs: how many frames of a page reach the screen.
//
// Opens the page in a plain Chrome window (its own profile; no automation flags beyond the
// debugging port) on the display you name, records the code strip with gtcap for N seconds,
// pulls the page's own per-frame trace, and prints what was shown, held and never shown.
//
//   node measure.mjs --url URL [--seconds 20] [--display builtin|main|other|ID] [--tag NAME]
//                    [--inject] [--pres] [--setup "js"] [--dump "js"] [--other still|anim|watch]
//                    [--flags "--enable-features=X"] [--trace] [--keep] [--json] [--no-clocks]
//                    [--drive drag|wheel] [--drive-at "x,y,r"|"js"] [--drive-turn SECONDS]
//                    [--watch-this] [--beside "none:15,move:15"] [--beside-every MS] [--with-native]
//
//   --inject   add the code strip to a page that does not draw one (code-strip.js)
//   --pres     on 120hz-sync-test-fable.html: also record Chrome's own presentationTime per frame
//   --setup    JavaScript evaluated in the page after load (start an animation, pick a mode)
//   --dump     a JavaScript expression evaluated in the page when the recording ends; its value is kept
//              in page.json as `dump` (the page's own account of its frames, to set beside the screen's)
//   --drive    a hand on the page while it is recorded, through the browser's own input: `drag` holds the mouse
//              down and goes round in circles, `wheel` sends wheel steps whose direction goes round. It starts
//              after --setup, so it is in full swing when the recording begins, and lets go when it ends.
//   --drive-at where: "x,y,r" in CSS px of the page (the middle of the circle and its radius), or a JavaScript
//              expression that gives { x, y, r } in the page. Default: the middle of the window, r = 0.18 of its
//              smaller side. --drive-turn: seconds for one round (default 2.6).
//   --other    what the other display does meanwhile: a still window over it, a 60 fps animation
//              over it, or just watch (log every update it gets, which costs the window server a little)
//   --watch-this  also log every update of the recorded display itself, with each region that changed (gt.csv.watch.csv):
//              to see what else repainted on that display when a frame was lost (not together with --other watch)
//   --beside   "none:15,repaint:15,move:15,resize:15": a second small Chrome window on the recorded display, clear
//              of the test window, and what is done to it in turn (seconds each), once every --beside-every ms
//              (default 1000): repaint (its page changes colour: a window that only redraws), move (the window goes
//              2 pt aside and back: the window server moves it, the app draws nothing), resize (2 pt wider and back:
//              the app lays out and draws again), none. What was done and when (wall clock) is kept in page.json
//              as `beside`, to set beside the refreshes the display missed (use it with --watch-this).
//   --with-native   native-strip (a plain Core Animation app, one box changing colour every refresh) in a small window
//              beside the test window, in the same recording. With --watch-this the display's log then says, for each
//              refresh at which the page's strip kept its frame, whether the native box changed: if it did, the lost
//              frame was the browser's; if nothing on the display changed, the window server passed the refresh over.
//              Where its window is: page.json, `nativeBeside`.
//   --trace    also save a Chrome trace (gpu, viz) as trace.json
//   --keep     leave the Chrome window open afterwards
//   --native   record native-strip (a plain Core Animation app drawing the same strip) instead of a page: a control
//              (--native-args "--plain --no-activate --origin 1700,150 --size 360,250": a small quiet window for a long run)
//   --no-record  open, set up and read the page's trace, but record nothing (works with the screen locked; for testing)
//   --no-clocks  do not read the displays' refresh clocks. With a second display attached they are read for
//              3 s before and 3 s after the recording (gtcap clocks), so the analysis can sort each break
//              by how the two displays' clocks were aligned and say what share of their cycle it saw.
//
// Needs: macOS 14+, Node 22+, Google Chrome, an unlocked and awake screen, Screen Recording
// permission for the app this runs from, and ./gtcap (built on first use with swiftc).
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CDP, sleep } from './cdp.mjs';
import { analyze, summaryLines } from './analyze.mjs';

const here = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2);
const arg = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && i + 1 < args.length ? args[i + 1] : dflt; };
const has = (name) => args.includes(name);
const die = (msg) => { console.error(msg); process.exit(2); };

const native = has('--native');
const url = arg('--url', native ? 'native-strip' : undefined);
if (!url || has('--help')) die('usage: node measure.mjs --url URL [--seconds 20] [--display builtin|main|other|ID] [--tag NAME] [--inject] [--pres] [--setup "js"] [--other still|anim|watch] [--flags "..."] [--trace] [--keep] [--json] [--no-clocks]');
const seconds = Number(arg('--seconds', '20'));
const warmup = Number(arg('--warmup', '4'));
const tag = arg('--tag', new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
const outDir = path.resolve(arg('--out', path.join(here, 'runs', tag)));
const chromeBin = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const cacheDir = path.join(os.homedir(), '.cache', 'frame-truth');

// ---- the recorder
const gtcap = path.join(here, 'gtcap');
if (!fs.existsSync(gtcap) || fs.statSync(gtcap).mtimeMs < fs.statSync(path.join(here, 'gtcap.swift')).mtimeMs) {
  console.error('building gtcap…');
  execFileSync('swiftc', ['-O', '-o', gtcap, path.join(here, 'gtcap.swift')], { stdio: 'inherit' });
}
const info = JSON.parse(execFileSync(gtcap, ['displays'], { encoding: 'utf8' }));
if (!info.canRecord) die('no Screen Recording permission for this process (System Settings → Privacy & Security → Screen & System Audio Recording)');
const noRecord = has('--no-record');
if (!noRecord && info.screenLocked) die('the screen is locked: the window server shows nothing to record');
if (!noRecord && info.displays.some((d) => d.asleep)) die('a display is asleep: wake the screen first');

function pickDisplay(name) {
  const ds = info.displays;
  if (name === 'builtin') return ds.find((d) => d.builtin) || ds[0];
  if (name === 'main') return ds.find((d) => d.main) || ds[0];
  return ds.find((d) => String(d.id) === String(name)) || null;
}
const wanted = arg('--display', info.displays.some((d) => d.builtin) ? 'builtin' : 'main');
const disp = wanted === 'other' ? info.displays.find((d) => !d.builtin) : pickDisplay(wanted);
if (!disp) die('no such display: ' + wanted + ' (have ' + info.displays.map((d) => d.id + ' ' + d.name).join(', ') + ')');
const otherDisp = info.displays.find((d) => d.id !== disp.id) || null;
const otherMode = arg('--other', '');
if (otherMode && !otherDisp) die('--other needs a second display');

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(cacheDir, { recursive: true });

// Whatever happens, close every window and helper this run opened.
const opened = [];
process.on('exit', () => { for (const p of opened) { try { p.kill(); } catch { /* gone */ } } });
process.on('uncaughtException', (e) => { console.error('measure.mjs failed: ' + (e && e.message)); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error('measure.mjs failed: ' + (e && e.message)); process.exit(1); });
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(143));

function launchChrome(profileName, bounds, extra, pageUrl) {
  const port = 9300 + Math.floor(Math.random() * 600);
  const proc = spawn(chromeBin, [
    '--user-data-dir=' + path.join(cacheDir, 'profile-' + profileName),
    '--remote-debugging-port=' + port,
    '--no-first-run', '--no-default-browser-check', '--disable-search-engine-choice-screen',
    '--window-position=' + bounds.x + ',' + bounds.y,
    '--window-size=' + bounds.w + ',' + bounds.h,
    ...extra,
    pageUrl,
  ], { stdio: 'ignore' });
  opened.push(proc);
  return { proc, port };
}

async function placeWindow(cdp, target, bounds) {
  const { windowId } = await cdp.send('Browser.getWindowForTarget', { targetId: target.targetId });
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left: bounds.x, top: bounds.y, width: bounds.w, height: bounds.h, windowState: 'normal' } });
  return (await cdp.send('Browser.getWindowBounds', { windowId })).bounds;
}

const stillPage = 'data:text/html,' + encodeURIComponent('<!doctype html><title>frame-truth: still cover</title><style>html,body{margin:0;height:100%;background:#0c0f14;color:#5d6b82;font:20px -apple-system,sans-serif;display:flex;align-items:center;justify-content:center}</style><div>Frame measurement in progress. This still window closes by itself.</div>');
const animPage = 'data:text/html,' + encodeURIComponent('<!doctype html><title>frame-truth: animated cover</title><style>html,body{margin:0;height:100%;background:#0c0f14;color:#5d6b82;font:20px -apple-system,sans-serif}canvas{position:fixed;left:40px;top:80px}</style><div style="padding:24px">Frame measurement in progress. This animated window closes by itself.</div><canvas id="c" width="200" height="120"></canvas><script>const x=document.getElementById("c").getContext("2d");let n=0;(function t(){n++;x.fillStyle="#123";x.fillRect(0,0,200,120);x.fillStyle="#4af";x.fillRect((n*6)%200,0,20,120);requestAnimationFrame(t)})()</' + 'script>');

// Keep the displays awake for the length of the run.
const awake = spawn('caffeinate', ['-d', '-u', '-t', String(Math.ceil(seconds + warmup + 30))], { stdio: 'ignore' });
opened.push(awake);

let cover = null;
if (otherMode === 'still' || otherMode === 'anim') {
  const b = { x: otherDisp.x, y: otherDisp.y, w: otherDisp.width, h: otherDisp.height };
  cover = launchChrome('cover', b, [], otherMode === 'still' ? stillPage : animPage);
  cover.cdp = await CDP.connect(cover.port);
  const t = await cover.cdp.attachToPage('data:');
  await placeWindow(cover.cdp, t, b);
  await sleep(1500);
}

const win = { x: disp.x + 60, y: disp.y + 50, w: Math.min(1500, disp.width - 120), h: Math.min(1000, disp.height - 100) };

// --beside: the second small window (see the head of this file)
const besidePlan = (arg('--beside', '') || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [kind, secs] = x.split(':'); return { kind, secs: Number(secs) || 10 }; });
for (const g of besidePlan) if (!['none', 'repaint', 'move', 'resize'].includes(g.kind)) die('--beside takes none, repaint, move and resize, each with its seconds: "none:15,move:15"');
let beside = null;
const besideLog = [];
if (besidePlan.length) {
  const bb = { x: disp.x + Math.min(disp.width - 420, win.x - disp.x + win.w + 140), y: disp.y + 150, w: 360, h: 260 };
  beside = launchChrome('beside', bb, [], stillPage);
  beside.cdp = await CDP.connect(beside.port);
  const t = await beside.cdp.attachToPage('data:');
  beside.S = t.sessionId;
  beside.bounds = await placeWindow(beside.cdp, t, bb);
  beside.windowId = (await beside.cdp.send('Browser.getWindowForTarget', { targetId: t.targetId })).windowId;
  beside.bb = bb;
  await sleep(1000);
}
// --with-native: the native control beside the test window (see the head of this file)
let nativeBeside = null;
if (has('--with-native') && !has('--native')) {
  const bin = path.join(here, 'native-strip');
  if (!fs.existsSync(bin) || fs.statSync(bin).mtimeMs < fs.statSync(bin + '.swift').mtimeMs) {
    console.error('building native-strip…');
    execFileSync('swiftc', ['-O', '-o', bin, bin + '.swift'], { stdio: 'inherit' });
  }
  const nb = { x: Math.min(disp.width - 420, win.x - disp.x + win.w + 140), y: besidePlan.length ? 620 : 150, w: 360, h: 250 };
  const proc = spawn(bin, ['--display', String(disp.id), '--seconds', String(Math.ceil(Number(arg('--seconds', '20')) + 60)), '--origin', nb.x + ',' + nb.y, '--size', nb.w + ',' + nb.h, '--plain', '--no-activate'], { stdio: ['ignore', 'pipe', 'pipe'] });
  opened.push(proc);
  nativeBeside = { proc, out: '', wanted: nb, bounds: null };
  proc.stdout.on('data', (d) => { nativeBeside.out += d; });
  await sleep(1500);
  try {
    const ws = JSON.parse(execFileSync(gtcap, ['windows'], { encoding: 'utf8' })).filter((w) => w.app === 'native-strip');
    if (ws.length) nativeBeside.bounds = { left: ws[0].x, top: ws[0].y, width: ws[0].w, height: ws[0].h };
  } catch { /* the list is a help, not a need */ }
  if (!nativeBeside.bounds) nativeBeside.bounds = { left: disp.x + nb.x, top: disp.y + nb.y, width: nb.w, height: nb.h + 28 };
}

/** Runs the plan from now until `until()` says stop: one act every --beside-every ms, each logged with the wall clock. */
async function runBeside(until) {
  const every = Number(arg('--beside-every', '1000'));
  const wallNow = () => performance.timeOrigin + performance.now();
  let flip = false;
  for (const g of besidePlan) {
    const end = performance.now() + g.secs * 1000;
    besideLog.push({ kind: g.kind, segment: true, atWallMs: wallNow(), secs: g.secs });
    while (performance.now() < end && !until()) {
      flip = !flip;
      const at = wallNow();
      try {
        if (g.kind === 'repaint') await beside.cdp.evaluate(beside.S, `document.body.style.background = '${flip ? '#1b2330' : '#0c0f14'}'; true`);
        else if (g.kind === 'move') await beside.cdp.send('Browser.setWindowBounds', { windowId: beside.windowId, bounds: { left: beside.bb.x + (flip ? 2 : 0) } });
        else if (g.kind === 'resize') await beside.cdp.send('Browser.setWindowBounds', { windowId: beside.windowId, bounds: { width: beside.bb.w + (flip ? 2 : 0) } });
      } catch { /* the window is gone */ }
      if (g.kind !== 'none') besideLog.push({ kind: g.kind, atWallMs: at, doneWallMs: wallNow() });
      await sleep(Math.max(1, every - (wallNow() - at)));
    }
    if (until()) break;
  }
}
let cdp = null, S = null, main = null, bounds = null, pageInfo = null, stopTrace = null, nativeProc = null, nativeOut = '';

// --drive: a hand on the page, through the browser's own input (CDP Input.dispatchMouseEvent: the events take the
// same road as a mouse's, and the browser hands them to the page with the next frame, several moves to a frame as
// a mouse gives them). Where the hand is depends on the clock alone, so its motion is even whatever the sending does.
let driving = null;
async function startDrive(mode) {
  if (mode !== 'drag' && mode !== 'wheel') die('--drive takes drag or wheel');
  const atArg = arg('--drive-at', '');
  let at = null;
  if (/^[-\d.,\s]+$/.test(atArg) && atArg.trim()) { const v = atArg.split(',').map(Number); at = { x: v[0], y: v[1], r: v[2] }; }
  else if (atArg) at = await cdp.evaluate(S, 'JSON.parse(JSON.stringify(' + atArg + '))');
  const vp = await cdp.evaluate(S, 'JSON.parse(JSON.stringify({ w: innerWidth, h: innerHeight }))');
  const cx = at && Number.isFinite(at.x) ? at.x : vp.w / 2, cy = at && Number.isFinite(at.y) ? at.y : vp.h / 2;
  const r = at && at.r > 0 ? at.r : 0.18 * Math.min(vp.w, vp.h);
  const turnMs = 1000 * Number(arg('--drive-turn', '2.6'));
  const t0 = performance.now();
  const angle = () => 2 * Math.PI * (performance.now() - t0) / turnMs;
  const mouse = (type, x, y) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1 }, S).catch(() => {});
  let stop = false, sent = 0;
  const run = (async () => {
    if (mode === 'drag') {
      let a = angle(), x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      await mouse('mouseMoved', x, y);
      await mouse('mousePressed', x, y);
      while (!stop) { a = angle(); x = cx + r * Math.cos(a); y = cy + r * Math.sin(a); mouse('mouseMoved', x, y); sent++; await sleep(8); }
      await mouse('mouseReleased', x, y);
    } else {
      // (wheel steps of about 24 px every 16 ms, a steady two-finger scroll, its direction going round)
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx, y: cy }, S).catch(() => {});
      while (!stop) { const a = angle(); cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: cx, y: cy, deltaX: 24 * Math.cos(a), deltaY: 24 * Math.sin(a) }, S).catch(() => {}); sent++; await sleep(16); }
    }
  })();
  return { mode, at: { x: cx, y: cy, r }, turnMs, end: async () => { stop = true; await run; return sent; } };
}
if (native) {
  const bin = path.join(here, 'native-strip');
  if (!fs.existsSync(bin) || fs.statSync(bin).mtimeMs < fs.statSync(bin + '.swift').mtimeMs) {
    console.error('building native-strip…');
    execFileSync('swiftc', ['-O', '-o', bin, bin + '.swift'], { stdio: 'inherit' });
  }
  nativeProc = spawn(bin, ['--display', String(disp.id), '--seconds', String(Math.ceil(seconds + warmup + 6)), ...(arg('--native-args', '') || '').split(' ').filter(Boolean)], { stdio: ['ignore', 'pipe', 'pipe'] });
  opened.push(nativeProc);
  nativeProc.stdout.on('data', (d) => { nativeOut += d; });
  await sleep(warmup * 1000);
} else {
  main = launchChrome('main', win, (arg('--flags', '') || '').split(' ').filter(Boolean), url);
  cdp = await CDP.connect(main.port);
  const target = await cdp.attachToPage(url.split('?')[0].split('#')[0]);
  S = target.sessionId;
  await cdp.send('Page.enable', {}, S);
  bounds = await placeWindow(cdp, target, win);
  await cdp.send('Page.bringToFront', {}, S);
  for (let i = 0; i < 75; i++) { if (await cdp.evaluate(S, 'document.readyState === "complete" && location.href !== "about:blank" && performance.getEntriesByType("navigation").some((n) => n.loadEventEnd > 0)')) break; await sleep(200); }
  if (has('--inject')) await cdp.evaluate(S, fs.readFileSync(path.join(here, 'code-strip.js'), 'utf8') + '\n;true');
  if (has('--pres')) await cdp.evaluate(S, 'window.__sync120 && window.__sync120.setPresProbe ? (window.__sync120.setPresProbe(true), true) : false');
  const setup = arg('--setup', '');
  if (setup) await cdp.evaluate(S, setup + '\n;true');
  if (arg('--drive', '')) driving = await startDrive(arg('--drive'));
  await sleep(warmup * 1000);
  pageInfo = await cdp.evaluate(S, 'JSON.parse(JSON.stringify({ ua: navigator.userAgent, dpr: devicePixelRatio, coi: crossOriginIsolated, screen: { w: screen.width, h: screen.height, extended: !!screen.isExtended }, title: document.title }))');
  stopTrace = has('--trace') ? await cdp.startTrace((arg('--categories', 'gpu,viz,benchmark,devtools.timeline')).split(',')) : null;
}

// Each display's refresh clock, read just before and just after the recording: with a second display
// attached the loss depends on how the two clocks are aligned, and the alignment slides all the time.
const readClocks = () => { try { return JSON.parse(execFileSync(gtcap, ['clocks', '--seconds', '3'], { encoding: 'utf8' })); } catch { return null; } };
const clocksBefore = info.displays.length > 1 && !has('--no-clocks') ? readClocks() : null;

const csv = path.join(outDir, 'gt.csv');
const gtArgs = ['record', '--display', String(disp.id), '--seconds', String(seconds), '--out', csv];
if (otherMode === 'watch' && otherDisp) gtArgs.push('--watch', String(otherDisp.id));
// (--watch-this: log every update of the recorded display itself, with each changed region: what else repainted there)
if (has('--watch-this')) gtArgs.push('--watch', String(disp.id), '--watch-width', arg('--watch-width', '752'), '--watch-no-cursor');
if (arg('--png', '')) gtArgs.push('--png', outDir);
let recDone = false;
const besideRun = beside ? runBeside(() => recDone) : null;
const rec = noRecord ? (await sleep(seconds * 1000), { code: 0, o: 'not recorded' }) : await new Promise((resolve) => {
  const p = spawn(gtcap, gtArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
  let o = '';
  p.stdout.on('data', (d) => { o += d; });
  p.stderr.on('data', (d) => { o += d; });
  p.on('close', (code) => resolve({ code, o }));
});

recDone = true;
if (besideRun) await besideRun;
let driven = null;
if (driving) { const sent = await driving.end(); driven = { mode: driving.mode, at: driving.at, turnMs: driving.turnMs, sent }; }

let trace = null;
if (cdp) try {
  trace = await cdp.evaluate(S, '(window.__sync120 && window.__sync120.trace && window.__sync120.trace()) || (window.__frameTruth && window.__frameTruth.trace()) || (window.__trace && window.__trace()) || null');
} catch (e) { console.error('page trace unavailable: ' + e.message); }
let report = null;
if (cdp) try { report = await cdp.evaluate(S, 'window.__sync120 && window.__sync120.report ? JSON.parse(JSON.stringify(window.__sync120.report())) : null'); } catch { /* not the test page */ }
// (what the page itself has to say at the end: --dump "expression", kept in page.json as `dump`)
let dump = null;
if (cdp && arg('--dump', '')) try { dump = await cdp.evaluate(S, 'JSON.parse(JSON.stringify(' + arg('--dump', '') + '))'); } catch (e) { console.error('--dump failed: ' + e.message); }
if (stopTrace) fs.writeFileSync(path.join(outDir, 'trace.json'), await stopTrace());
const clocksAfter = clocksBefore ? readClocks() : null;
fs.writeFileSync(path.join(outDir, 'page.json'), JSON.stringify({ url, tag, seconds, display: disp, other: otherMode, bounds, pageInfo, driven, beside: beside ? { plan: besidePlan, bounds: beside.bounds, log: besideLog } : null, nativeBeside: nativeBeside ? { bounds: nativeBeside.bounds, wanted: nativeBeside.wanted, out: nativeBeside.out.trim() } : null, chrome: cdp ? cdp.version : null, flags: arg('--flags', ''), clocks: clocksBefore && clocksAfter ? { before: clocksBefore, after: clocksAfter } : null, trace, report, dump }));

if (nativeProc) {
  await new Promise((resolve) => { nativeProc.on('close', resolve); setTimeout(resolve, 12000); });
  try { nativeProc.kill(); } catch { /* gone */ }
} else if (!has('--keep')) {
  try { await cdp.send('Browser.close'); } catch { /* gone */ }
  await sleep(300);
  try { main.proc.kill(); } catch { /* gone */ }
}
if (nativeBeside) { try { nativeBeside.proc.kill(); } catch { /* gone */ } }
if (beside) {
  try { await beside.cdp.send('Browser.close'); } catch { /* gone */ }
  try { beside.cdp.close(); } catch { /* gone */ }
  try { beside.proc.kill(); } catch { /* gone */ }
}
if (cover) {
  try { await cover.cdp.send('Browser.close'); } catch { /* gone */ }
  await sleep(300);
  try { cover.proc.kill(); } catch { /* gone */ }
}
try { awake.kill(); } catch { /* gone */ }
if (cdp) cdp.close();

if (rec.code !== 0) die('gtcap failed:\n' + rec.o.trim());
if (noRecord) {
  console.log('no recording made; page trace: ' + (trace ? (trace.n - (trace.base || 0) + 1) + ' frames' : 'none') + (report ? ', page status ' + report.status + ', screen check ' + (report.screen && report.screen.state) : '') + '\nsaved ' + outDir);
  process.exit(0);
}
const summary = analyze(outDir, { events: 8 });
summary.run = { url, seconds, display: disp.name, other: otherMode || 'as is', flags: arg('--flags', ''), chrome: cdp && cdp.version ? cdp.version.Browser : null, native: nativeOut.trim() || undefined };
fs.writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 1));
if (has('--json')) console.log(JSON.stringify(summary, null, 1));
else console.log(summaryLines(summary).join('\n') + (nativeOut.trim() ? '\n' + nativeOut.trim() : '') + '\nsaved ' + outDir);
process.exit(summary.error ? 1 : 0);
