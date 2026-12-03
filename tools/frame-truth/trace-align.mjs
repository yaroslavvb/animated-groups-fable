// Line up a Chrome trace (measure.mjs --trace) with the recording and the page's own trace, frame by frame:
// when did Chrome hand each frame to macOS (CommitPresentedFrameToCA), and did that frame reach the screen?
// Needs a page that calls console.timeStamp('f' + frameNumber) in every rAF callback (pages/mini.html?stamp=1).
// Writes RUN_DIR/trace-detail.json.
//   node trace-align.mjs RUN_DIR [--census]
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
const page = JSON.parse(fs.readFileSync(path.join(dir, 'page.json'), 'utf8'));
const raw = JSON.parse(fs.readFileSync(path.join(dir, 'trace.json'), 'utf8'));
const evs = Array.isArray(raw) ? raw : raw.traceEvents;
const lines = fs.readFileSync(path.join(dir, 'gt.csv'), 'utf8').trim().split('\n');
const rows = lines.slice(2).map((l) => { const c = l.split(','); return { status: +c[1], dNs: Number(c[2]), recv: Number(c[4]), v: +c[5], ok: +c[6] }; });
const tr = page.trace;
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : NaN; };
const hist = (a, step, digits = 1) => { const h = {}; for (const v of a) { const k = (Math.round(v / step) * step).toFixed(digits); h[k] = (h[k] || 0) + 1; } return Object.fromEntries(Object.entries(h).sort((x, y) => +x[0] - +y[0])); };

// name census for the categories we care about
const census = {};
for (const e of evs) { if (e.cat && /gpu|viz/.test(e.cat) && e.ph !== 'M') { const k = e.cat + ' | ' + e.name; census[k] = (census[k] || 0) + 1; } }
if (process.argv.includes('--census')) {
  for (const [k, v] of Object.entries(census).sort((a, b) => b[1] - a[1]).slice(0, 70)) console.log(String(v).padStart(7), k);
}

// per-frame TimeStamp events: exact TimeTicks of each rAF callback
const stampTs = new Map();
for (const e of evs) {
  if (e.name === 'TimeStamp' && e.args && e.args.data && typeof e.args.data.message === 'string' && e.args.data.message[0] === 'f') {
    stampTs.set(parseInt(e.args.data.message.slice(1), 10), e.ts);
  }
}
// offset: TimeTicks(ms) = performance.now() + off
const offs = [];
for (const [n, ts] of stampTs) if (tr.now[n] > 0) offs.push(ts / 1000 - tr.now[n]);
const off = med(offs);
console.log('frames stamped', stampTs.size, 'clock offset spread (ms)', (pct(offs, 0.99) - pct(offs, 0.01)).toFixed(3));

const pick = (name) => evs.filter((e) => e.name === name && (e.ph === 'X' || e.ph === 'B' || e.ph === 'I' || e.ph === 'i'));
const commits = pick('CommitPresentedFrameToCA').map((e) => ({ ts: e.ts, dur: e.dur || 0, n2d: e.args ? e.args.now_to_display : undefined, pid: e.pid, tid: e.tid })).sort((a, b) => a.ts - b.ts);
const presents = pick('ImageTransportSurfaceOverlayMac::Present').sort((a, b) => a.ts - b.ts);
const vsyncGpu = pick('OnVSyncPresentation').sort((a, b) => a.ts - b.ts);
const vsyncViz = pick('ExternalBeginFrameSourceMac::OnDisplayLinkCallback').sort((a, b) => a.ts - b.ts);
const backp = pick('CALayerTreeCoordinator::ApplyBackpressure');
console.log('commits', commits.length, 'presents', presents.length, 'gpu vsync cb', vsyncGpu.length, 'viz vsync cb', vsyncViz.length, 'backpressure', backp.length);
if (vsyncViz.length) {
  console.log('viz display-link callback: callback_delay us', JSON.stringify(hist(vsyncViz.map((e) => e.args.callback_delay), 100, 0)).slice(0, 400));
  console.log('viz display-link callback: timebase_to_display us', JSON.stringify(hist(vsyncViz.map((e) => e.args.callback_timebase_to_display), 500, 0)).slice(0, 400));
}
if (backp.length) console.log('backpressure dur us: med', med(backp.map((e) => e.dur || 0)), 'p99', pct(backp.map((e) => e.dur || 0), 0.99), 'max', Math.max(...backp.map((e) => e.dur || 0)));

// ground truth per frame
const good = rows.filter((r) => r.status === 0 && r.ok === 1);
const shownAt = new Map();
for (const r of good) if (!shownAt.has(r.v)) shownAt.set(r.v, r.dNs / 1000);   // us, same clock as trace ts
const first = good[5].v, last = good[good.length - 5].v;
const dts = []; for (let i = 1; i < good.length; i++) dts.push((good[i].dNs - good[i - 1].dNs) / 1000);
const T = med(dts);

// map each commit to the page frame whose rAF callback most recently started before it
const frames = [...stampTs.entries()].sort((a, b) => a[0] - b[0]);
let fi = 0;
const perFrame = new Map();
for (const c of commits) {
  while (fi + 1 < frames.length && frames[fi + 1][1] <= c.ts) fi++;
  const [n, ts] = frames[fi];
  if (ts > c.ts) continue;
  if (!perFrame.has(n)) perFrame.set(n, []);
  perFrame.get(n).push(c);
}
let multi = 0, none = 0;
const shownLat = [], skipLat = [], shownMargin = [], skipMargin = [], shownN2d = [], skipN2d = [];
const detail = [];
for (let n = first; n <= last; n++) {
  const cs = perFrame.get(n);
  if (!cs) { none++; continue; }
  if (cs.length > 1) multi++;
  const c = cs[0];
  const rafTicksUs = (tr.raf[n] + off) * 1000;          // BeginFrame frame_time on the trace clock
  const lat = (c.ts - rafTicksUs) / 1000;               // ms from vsync timestamp to CA commit
  const est = c.ts + (c.n2d || 0);                      // Chrome's estimated display time
  const shown = shownAt.get(n & 0xffff);
  const row = { n, lat, n2d: (c.n2d || 0) / 1000, estLat: (est - rafTicksUs) / 1000, shownLat: shown !== undefined ? (shown - rafTicksUs) / 1000 : null, commitDur: c.dur / 1000 };
  detail.push(row);
  if (shown !== undefined) { shownLat.push(lat); shownN2d.push(row.n2d); shownMargin.push((shown - c.ts) / 1000); }
  else { skipLat.push(lat); skipN2d.push(row.n2d); skipMargin.push(row.n2d); }
}
console.log('T us', T, 'frames', last - first + 1, 'no commit', none, 'multi commit', multi);
console.log('commit time after vsync timestamp, ms  SHOWN:', JSON.stringify(hist(shownLat, 0.5)));
console.log('commit time after vsync timestamp, ms  SKIPPED:', JSON.stringify(hist(skipLat, 0.5)));
console.log('Chrome now_to_display, ms  SHOWN:', JSON.stringify(hist(shownN2d, 0.5)));
console.log('Chrome now_to_display, ms  SKIPPED:', JSON.stringify(hist(skipN2d, 0.5)));
console.log('actual (display time - commit time), ms  SHOWN:', JSON.stringify(hist(shownMargin, 0.5)));
const sk = detail.filter((d) => d.shownLat === null).slice(0, 8);
for (const d of sk) {
  const around = detail.filter((x) => Math.abs(x.n - d.n) <= 2);
  console.log(around.map((x) => `n=${x.n} commit+${x.lat.toFixed(2)} n2d=${x.n2d.toFixed(2)} est+${x.estLat.toFixed(2)} shown=${x.shownLat === null ? 'NEVER' : '+' + x.shownLat.toFixed(2)}`).join('\n') + '\n--');
}
fs.writeFileSync(path.join(dir, 'trace-detail.json'), JSON.stringify({ T, off, detail }));
