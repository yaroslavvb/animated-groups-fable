#!/usr/bin/env node
// sync-vs-screen.mjs: the page's own count of skips (the sync mark, fn.sync.get()) beside what the screen showed.
//
// His words (4 Dec 2026): "if the jerks are real and detected, they should also be shown as counted in the meter,
// this is my sanity check that you are counting the right thing." This is that check, as a command. It opens the
// built page in a plain Chrome window on the second display, starts Play, records the screen for some seconds with
// tools/frame-truth (a strip that counts frames, read back with ScreenCaptureKit), and prints the screen's skips,
// the mark's count, and which of each the other has. On the M5, with its screen unlocked. With --drive it puts a hand on
// the pattern in place of Play (a drag in circles, or the wheel).
//
//   node tools/sync-vs-screen.mjs [--url URL] [--seconds 20] [--display other] [--tag NAME] [--out DIR]
//        [--stall EVERY:MS[,MS...]]   hold up one frame in every EVERY ms, inside the browser's call, for the next of MS
//        [--toggle MS]                 switch the page between frames drawn ahead and drawn inside the call, every MS
//        [--drive drag|wheel]          a hand on the pattern in place of Play: the mouse held down and going round in
//                                      circles, or wheel steps whose direction goes round (the browser's own input)
//        [--still]                     neither Play nor a hand: for a state that moves by itself (the Jets print, with
//                                      Play already on in the address given with --url)
//        [--direct] [--probe]          open the page with sync=direct, sync=probe
//        [--screen]                    the screen's own word as well: start tools/frame-truth/present-live.mjs (unless one
//                                      answers already), open its own copy of the page (docs/, with sync=screen) and say
//                                      which of the skips it told the page of are on the recording
//        [--other still|anim]          what the other display does meanwhile
//        [--watch-this]                also log every region of the recorded display that repaints (what else did, at a lost frame)
//        [--analyze DIR]               print the comparison for a recording already made
//
// The default URL is the page of this folder on http://127.0.0.1:8947/index.html (serve site/ there first:
// python3 -m http.server 8947 --bind 127.0.0.1, in site/), in his example's state.
//
// Compare two ways of drawing only inside one recording (--toggle): from one Chrome session to the next the same
// page runs at 1.5, 2.5 or 3.5 refreshes to the screen, and loses frames at 1.5 only.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const truth = path.resolve(here, '../../../tools/frame-truth');
const argv = process.argv.slice(2);
const has = (k) => argv.includes(k);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : d; };
const HIS = '#k=22222&p=01a.a2b.b34&c=2.12255_0_0/2.12255_0_0&print=weave&eye=-0.185_0.614_1_3.006&toy=1';

// What runs in the page: a watcher stamps every frame (its time, and when the main thread was free after it), Play
// is started, the mark is cleared a second later, and its skips are gathered as they come.
const SETUP = String.raw`(() => {
  if (window.__play) return;
  // The built page as it is, with Play going. A watcher stamps every frame: its time, and when the main thread was
  // free after it (asked for before the page's own callbacks, so it comes before the page's drawing). With
  // window.__cfg = { stallEvery: ms, stallMs: [..] } one frame in every \`stallEvery\` ms is held up on purpose, inside
  // the browser's call, for the next of \`stallMs\`.
  const C = window.__cfg || {};
  const nRaf = window.requestAnimationFrame.bind(window);
  const cap = 1 << 15, ts = new Float64Array(cap), t0 = new Float64Array(cap), hand = new Float64Array(cap), held = new Float64Array(cap), drawn = new Float64Array(cap), swaps = new Float64Array(cap), done = new Float64Array(cap);
  let k = -1, cur = -1, started = false, lastStall = 0, nStall = 0;
  const stalls = [], toggles = [], all = new Map();
  const gather = () => { const f = window.fn; if (f && f.sync) for (const e of f.sync.get().events) all.set(e.at, e); };
  const mc = new MessageChannel();
  mc.port1.onmessage = (e) => { hand[e.data % cap] = performance.now(); };
  // (a second note, asked for after the page's own callbacks: it comes when the page's drawing for this frame is done)
  const mc2 = new MessageChannel();
  mc2.port1.onmessage = (e) => { drawn[e.data % cap] = performance.now(); };
  let asked2 = -1;
  const open = (t) => {
    cur = t; k++;
    const i = k % cap;
    ts[i] = t; t0[i] = performance.now(); hand[i] = 0; held[i] = 0; drawn[i] = 0;
    const f = window.fn, pl = f && f.play ? f.play() : null;
    swaps[i] = f && f.proto ? f.proto.aheadSwaps : NaN; done[i] = pl ? pl.done : NaN;
    mc.port2.postMessage(k);
    if (C.stallEvery && started && t - lastStall >= C.stallEvery) {
      lastStall = t;
      const d = C.stallMs[nStall++ % C.stallMs.length], a = performance.now();
      while (performance.now() - a < d) { /* held up on purpose */ }
      held[i] = d; stalls.push([t, d]);
    }
  };
  window.requestAnimationFrame = (cb) => nRaf((t) => { if (t !== cur) open(t); cb(t); if (asked2 !== k) { asked2 = k; mc2.port2.postMessage(k); } });
  const watch = (t) => { if (t !== cur) open(t); nRaf(watch); };
  nRaf(watch);
  window.__play = {
    dump: () => {
      const n = Math.min(k + 1, cap), rows = [];
      for (let j = k + 1 - n; j <= k; j++) { const i = j % cap; rows.push([ts[i], t0[i], hand[i], held[i], drawn[i], Number.isFinite(swaps[i]) ? swaps[i] : null, Number.isFinite(done[i]) ? done[i] : null]); }
      const m = document.getElementById('fps-meter');
      if (m) m.dispatchEvent(new Event('pointerenter'));
      gather();
      return {
        rows, stalls, toggles, allEvents: [...all.values()].sort((x, y) => x.at - y.at), cfg: C, size: [innerWidth, innerHeight, devicePixelRatio],
        sync: window.fn && window.fn.sync ? window.fn.sync.get() : null,
        face: m ? m.textContent.replace(/\s+/g, ' ').trim() : '', title: m ? m.title : '',
      };
    },
  };
  setTimeout(() => {
    const b = document.getElementById('go2');
    if (b && !C.noPlay) b.click();                 // (with a hand on the pattern, --drive, nothing is played)
    // (the count starts once Play is going: the first second is the page starting from rest)
    setTimeout(() => {
      if (window.fn && window.fn.sync && window.fn.sync.reset) window.fn.sync.reset();
      started = true; lastStall = performance.now(); window.__play.t0 = performance.now();
      all.clear(); setInterval(gather, 400);
      // window.__cfg.toggleEvery: the page's own switch between frames drawn ahead and frames drawn inside the browser's call, in turn
      if (C.toggleEvery && window.fn && window.fn.sync && window.fn.sync.set) {
        let ahead = !!window.fn.sync.get().ahead;
        toggles.push([performance.now(), ahead ? 'ahead' : 'direct']);
        setInterval(() => { ahead = !ahead; window.fn.sync.set({ ahead }); toggles.push([performance.now(), ahead ? 'ahead' : 'direct']); }, C.toggleEvery);
      }
    }, 1000);
  }, 700);
})()`;

let dir = arg('--analyze', '');
if (!dir) {
  const cfg = {};
  const stall = arg('--stall', '');
  if (stall) { const [every, list] = stall.split(':'); cfg.stallEvery = Number(every); cfg.stallMs = String(list || '12').split(',').map(Number); }
  if (arg('--toggle', '')) cfg.toggleEvery = Number(arg('--toggle'));
  if (arg('--drive', '') || has('--still')) cfg.noPlay = true;   // (--still: nothing is played or driven: a print that moves by itself, as Jets does)
  // (--screen: the helper serves the page itself, from docs/, so the page and the helper are one origin and the
  // browser has nothing to ask its user)
  let url = arg('--url', has('--screen') ? 'http://127.0.0.1:8949/fenchel-nielsen-cut.html' : 'http://127.0.0.1:8947/index.html');
  if (!url.includes('#')) url += HIS;
  if (has('--direct')) url += '&sync=direct';
  if (has('--probe')) url += '&sync=probe';
  if (has('--screen')) url += '&sync=screen';
  const tag = arg('--tag', 'sync-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
  dir = path.resolve(arg('--out', path.join(truth, 'runs', tag)));
  let helper = null;
  if (has('--screen')) {
    const up = async () => { try { return (await fetch('http://127.0.0.1:8949/status')).ok; } catch { return false; } };
    if (!(await up())) {
      fs.mkdirSync(dir, { recursive: true });
      helper = spawn(process.execPath, [path.join(truth, 'present-live.mjs'), '--quiet', '--log', path.join(dir, 'helper.jsonl')], { stdio: 'ignore' });
      for (let i = 0; i < 60 && !(await up()); i++) await new Promise((done) => setTimeout(done, 250));
      if (!(await up())) { helper.kill(); console.error('the helper did not start (tools/frame-truth/present-live.mjs)'); process.exit(1); }
    }
  }
  const args = [path.join(truth, 'measure.mjs'), '--url', url, '--inject', '--display', arg('--display', 'other'), '--seconds', arg('--seconds', '20'), '--tag', tag, '--out', dir,
    '--setup', `window.__cfg=${JSON.stringify(cfg)};\n${SETUP}`, '--dump', 'window.__play.dump()'];
  if (arg('--other', '')) args.push('--other', arg('--other'));
  if (has('--watch-this')) args.push('--watch-this');             // (also log what else repaints on that display: gt.csv.watch.csv)
  if (has('--with-native')) args.push('--with-native');          // (a native animation beside the test window: is a lost frame the browser's or the display's?)
  if (arg('--beside', '')) args.push('--beside', arg('--beside'), '--beside-every', arg('--beside-every', '1000'));   // (a second small window, repainted, moved or resized at known times: measure.mjs)
  // (a hand on the pattern: round the middle of the Pattern's stage, a circle of 0.18 of its smaller side)
  if (arg('--drive', '')) args.push('--drive', arg('--drive'), '--drive-at', arg('--drive-at', `(() => { const e = document.getElementById('stage2') || document.getElementById('c2'), r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: 0.18 * Math.min(r.width, r.height) }; })()`), '--drive-turn', arg('--drive-turn', '2.6'));
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (helper) helper.kill();
  if (!fs.existsSync(path.join(dir, 'page.json'))) { process.stdout.write((r.stdout || '') + (r.stderr || '')); console.error('the run did not record (is the screen locked?)'); process.exit(1); }
}
const { analyze } = await import(path.join(truth, 'analyze.mjs'));
const sum = analyze(dir, { perFrame: true });
const page = JSON.parse(fs.readFileSync(path.join(dir, 'page.json'), 'utf8'));
const d = page.dump, rows = d.rows, sync = d.sync || {};
if (!sum.perFrame) { console.log('no per-frame data: ' + JSON.stringify(sum).slice(0, 400)); process.exit(1); }
const k = sum.clocks || {};
const T = 1000 / (k.thisDisplayHz || 60);
const key = (t) => Math.round(t * 100);
const shown = new Map(sum.perFrame.map(([n, raf, at]) => [key(raf), at]));
const never = new Set(sum.neverShownFrames.map(([n, raf]) => key(raf)));
const tRec0 = Math.min(...sum.perFrame.map((f) => f[1])), tRec1 = Math.max(...sum.perFrame.map((f) => f[1]));
const q = (a, p) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
// the frames of the recording, in order, from the moment the page's count was reset
const tReset = sync && sync.events ? Math.max(tRec0, (rows.find((r) => r[0] >= tRec0) || [tRec0])[0]) : tRec0;
const fr = rows.filter((r) => r[0] >= tRec0 && r[0] <= tRec1);
const idx = (t) => { let best = -1, bd = 1e9; for (let i = 0; i < fr.length; i++) { const dd = Math.abs(fr[i][0] - t); if (dd < bd) { bd = dd; best = i; } } return bd < 3 * T ? best : -1; };
// what the screen did at each frame: 'lost' (never shown), 'held' (the frame before it stayed a refresh longer than its turn)
const slip = new Array(fr.length).fill('');
for (let i = 0; i < fr.length; i++) {
  const kk = key(fr[i][0]);
  if (never.has(kk)) { slip[i] = 'lost'; continue; }
  if (i > 0 && shown.has(kk)) {
    let j = i - 1;
    while (j >= 0 && !shown.has(key(fr[j][0]))) j--;
    if (j >= 0) { const ne = Math.max(1, Math.round((fr[i][0] - fr[j][0]) / T)), np = Math.round((shown.get(kk) - shown.get(key(fr[j][0]))) / T); if (np > ne) slip[i] = 'held'; }
  }
}
const screenEv = [];
for (let i = 0; i < fr.length; i++) if (slip[i]) { const e = screenEv[screenEv.length - 1]; if (e && i - e.last <= 4) { e.last = i; e.kinds.add(slip[i]); if (slip[i] === 'lost') e.lost++; } else screenEv.push({ first: i, last: i, kinds: new Set([slip[i]]), lost: slip[i] === 'lost' ? 1 : 0 }); }
const meterEv = (d.allEvents || sync.events || []).map((e) => ({ ...e, i: idx(e.at) })).filter((e) => e.at >= tRec0 && e.at <= tRec1);
const NEAR = 6;
const near = (a, e) => a.i >= e.first - NEAR && a.i <= e.last + NEAR;
let both = 0; const screenOnly = [], meterOnly = [];
for (const e of screenEv) { if (meterEv.some((m) => near(m, e))) both++; else screenOnly.push(e); }
for (const m of meterEv) if (!screenEv.some((e) => near(m, e))) meterOnly.push(m);
const secs = (tRec1 - tRec0) / 1000;
const lat = sum.latency || {};
console.log(`${page.url.replace(/#.*/, '')}${/sync=([a-z]+)/.exec(page.url) ? '  [' + /sync=[a-z]+/.exec(page.url)[0] + ']' : ''}  ${page.driven ? `a hand on the pattern (${page.driven.mode}, ${page.driven.sent} events, a round in ${(page.driven.turnMs / 1000).toFixed(1)} s)` : 'Play'}; ahead=${sync.ahead} probe=${sync.probe} by=${sync.by}; other display ${(sum.run || {}).other}; ${secs.toFixed(1)} s recorded`);
console.log(`  SCREEN: ${sum.shown.framesShown} frames shown, ${sum.shown.neverShown} never shown, ${sum.shown.heldRefreshes} refreshes that kept the old frame; ${screenEv.length} skips (events); drawn-to-screen ${lat.rafToScreenMedMs} ms (${lat.inRefreshes} refreshes)${sum.disturbed ? '; DISTURBED: ' + sum.disturbed : ''}`);
const mk = sync.mark || {};
console.log(`  METER:  shows "${mk.face || [mk.rate, mk.skips].filter(Boolean).join(' · ')}" (${mk.solid ? 'solid' : 'hollow'} dot) -> ${sync.skips} skips counted (${meterEv.length} of them inside the recording${(sync.events || []).length >= 24 ? '; its list keeps the last 24 only' : ''}); handed over ${sync.handoverMs ? sync.handoverMs.usual.toFixed(2) + ' ms after the frame time as a rule, ' + sync.handoverMs.worst.toFixed(1) + ' at worst' : 'n/a'}`);
console.log(`  MATCH:  ${both} of the screen's ${screenEv.length} skips are in the meter's count; ${screenOnly.length} on the screen only; ${meterOnly.length} in the meter only`);
const tOf = (i) => ((fr[i][0] - tRec0) / 1000).toFixed(2);
const lateOf = (i) => (fr[i][2] > 0 ? (fr[i][2] - fr[i][0]).toFixed(1) : '?');
// the screen's own word (sync=screen): what the helper told the page, what the page counted of it, and which of those
// the recording has as well. (Not every one must be there: the recorder has a row at some refreshes that kept the old
// picture: tools/frame-truth/README.md, "For a page to listen to".)
const sc = sync.screen;
if (sc && sc.asked) {
  const told = (sc.events || []).map((e) => ({ ...e, i: idx(e.at) })).filter((e) => e.at >= tRec0 && e.at <= tRec1);
  const whole = told.filter((e) => e.seen >= e.of);
  const counted = meterEv.filter((m) => m.kinds.includes('screen'));
  const onRec = counted.filter((m) => screenEv.some((e) => near(m, e)));
  const saidAt = (e) => told.some((h) => h.i >= e.first - NEAR && h.i <= e.last + NEAR);
  console.log(`  WATCH:  ${sc.state}${sc.display ? ' on ' + sc.display.name : ''}, ${sc.counters} counters, the helper's clock ${sc.clockOffsetMs === null ? 'unknown' : 'set'}; inside the recording it told of ${told.length} (${whole.length} by every counter, ${told.length - whole.length} by one alone); the mark counted ${counted.length} as the screen's, and ${onRec.length} of those are skips on the recording too`);
  if (told.length) console.log(`     told:  ${told.slice(0, 30).map((h) => `${h.i >= 0 ? tOf(h.i) : '?'}s ${h.how}${h.n > 1 ? ' x' + h.n : ''} ${h.seen}/${h.of}${h.counted ? '' : h.seen >= h.of ? ' (not counted: the page at rest)' : ' (one counter alone)'}`).join(', ')}`);
  if (screenEv.length) console.log(`     the recording's ${screenEv.length} skips: ${screenEv.filter(saidAt).length} with the helper's word beside them, ${screenEv.filter((e) => !saidAt(e)).length} without${screenEv.filter((e) => !saidAt(e)).length ? ' (' + screenEv.filter((e) => !saidAt(e)).slice(0, 20).map((e) => `${tOf(e.first)}s ${[...e.kinds].join('+')}, handed over ${lateOf(e.first)} ms after its time`).join('; ') + ')' : ''}`);
}
if (screenOnly.length) console.log(`     screen only: ${screenOnly.slice(0, 30).map((e) => `${tOf(e.first)}s ${[...e.kinds].join('+')} (handed over ${lateOf(e.first)} ms after its time; the frames around it ${[-2, -1, 1, 2].map((o) => (fr[e.first + o] ? lateOf(e.first + o) : '-')).join(' ')})`).join('; ')}`);
if (meterOnly.length) console.log(`     meter only:  ${meterOnly.slice(0, 30).map((m) => `${m.i >= 0 ? tOf(m.i) : '?'}s ${m.kinds.join('+')}${m.cause ? ' [' + m.cause.slice(0, 70) + ']' : ''}`).join('; ')}`);
if ((d.stalls || []).length) {
  const by = new Map();
  for (const [t, ms] of d.stalls) {
    const i = idx(t);
    if (i < 0) continue;
    if (!by.has(ms)) by.set(ms, { n: 0, screen: 0, meter: 0, late: [] });
    const x = by.get(ms); x.n++;
    // (a skip that a held-up frame causes begins at that frame or the next: one that began before it is not its doing)
    if (screenEv.some((e) => e.first >= i - 1 && e.first <= i + 2)) x.screen++;
    if (meterEv.some((m) => m.i >= i - 2 && m.i <= i + 2)) x.meter++;
    if (fr[i][2] > 0) x.late.push(fr[i][2] - fr[i][0]);
  }
  console.log('  STALLS put in on purpose (ms held inside the frame: how many, of them a skip on the screen, of them counted by the meter, handed over ms after the frame time):');
  for (const [ms, x] of [...by].sort((a, b) => a[0] - b[0])) console.log(`     ${String(ms).padStart(4)} ms: ${String(x.n).padStart(3)}  screen ${String(x.screen).padStart(3)}  meter ${String(x.meter).padStart(3)}   handed over ${q(x.late, 0.5).toFixed(1)} ms (${q(x.late, 0).toFixed(1)}..${q(x.late, 1).toFixed(1)})`);
}
const plain = fr.filter((r) => !r[3] && r[2] > 0).map((r) => r[2] - r[0]);
console.log(`  frames not held up: handed over ${q(plain, 0.5).toFixed(2)} ms after the frame time (90% ${q(plain, 0.9).toFixed(2)}, 99% ${q(plain, 0.99).toFixed(2)}, max ${q(plain, 1).toFixed(2)})`);
if (meterEv.length) console.log(`  the meter's events: ${meterEv.slice(0, 30).map((m) => `${m.i >= 0 ? tOf(m.i) : '?'}s ${m.kinds.join('+')}`).join(', ')}`);
if ((d.toggles || []).length) {
  console.log('  STRETCHES (the page switched between its two ways of drawing; the first half second of each left out):');
  const tot = new Map();
  for (let j = 0; j < d.toggles.length; j++) {
    const a = d.toggles[j][0] + 500, b = j + 1 < d.toggles.length ? d.toggles[j + 1][0] : tRec1, name = d.toggles[j][1];
    const lo = Math.max(a, tRec0), hi = Math.min(b, tRec1);
    if (!(hi - lo > 1000)) continue;
    let f = 0, lost = 0, heldN = 0; const late = [], lat = [];
    for (let i = 0; i < fr.length; i++) { const t = fr[i][0]; if (t < lo || t >= hi) continue; f++; if (slip[i] === 'lost') lost++; if (slip[i] === 'held') heldN++; if (fr[i][2] > 0) late.push(fr[i][2] - t); const kk = key(t); if (shown.has(kk)) lat.push(shown.get(kk) - t); }
    const s = (hi - lo) / 1000;
    if (!tot.has(name)) tot.set(name, { s: 0, f: 0, lost: 0 });
    const x = tot.get(name); x.s += s; x.f += f; x.lost += lost;
    console.log(`     ${name.padEnd(7)} ${s.toFixed(1)} s: ${String(f).padStart(4)} frames, ${String(lost).padStart(3)} never shown (${(lost / s).toFixed(2)}/s), ${heldN} held; the frame out of the way ${q(late, 0.5).toFixed(1)} ms after its time (99% ${q(late, 0.99).toFixed(1)}); strip drawn-to-screen ${(q(lat, 0.5) / T).toFixed(2)} refreshes`);
  }
  for (const [name, x] of tot) console.log(`     ${name} in all: ${x.s.toFixed(1)} s, ${x.lost} never shown (${(x.lost / x.s).toFixed(2)}/s${x.lost ? ', 1 in ' + Math.round(x.f / x.lost) : ''})`);
}
