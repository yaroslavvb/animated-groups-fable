// Turn one recording (gt.csv from gtcap, plus the page's own per-frame trace when there is one)
// into numbers.
//
//   node analyze.mjs RUN_DIR [--json] [--events 8]
//
// What is counted, per refresh of the recorded display:
//   shown        a page frame appeared for the first time
//   held         nothing new appeared although the page kept drawing ("idle" row from the window server)
//   never shown  a counter value that never appeared between two that did
// A gap in the counter whose refreshes in between all came back as idle rows is counted "with idle
// notice". For the rest the window server reported nothing at all for the refresh in between. Both
// kinds fall on the same refreshes relative to the second display (see the report), so the total is
// the figure to use; the split is kept because only the first kind is stated by the window server.
import fs from 'node:fs';
import path from 'node:path';

const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : NaN; };
const round = (v, d = 2) => (Number.isFinite(v) ? +v.toFixed(d) : null);
const histo = (a, step) => {
  const h = new Map();
  for (const v of a) { const k = Math.round(v / step) * step; h.set(k, (h.get(k) || 0) + 1); }
  return Object.fromEntries([...h.entries()].sort((x, y) => x[0] - y[0]).map(([k, n]) => [k.toFixed(step < 1 ? 1 : 0), n]));
};

export function readCsv(file) {
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
  const head = Object.fromEntries(lines[0].replace(/^# gtcap /, '').split(' ').map((kv) => kv.split('=')));
  const rows = lines.slice(2).map((l) => {
    const c = l.split(',');
    return { status: +c[1], dNs: Number(c[2]), recvNs: Number(c[4]), v: +c[5], ok: +c[6] === 1 };
  });
  return { head, rows };
}

export function analyze(dir, opts = {}) {
  const { head, rows: allRows } = readCsv(path.join(dir, 'gt.csv'));
  const pageFile = path.join(dir, 'page.json');
  const page = fs.existsSync(pageFile) ? JSON.parse(fs.readFileSync(pageFile, 'utf8')) : null;
  const tr = page && page.trace ? page.trace : null;
  // The first rows of a stream arrive in a burst while the recorder catches up: leave them out.
  const rows = allRows.slice(Math.min(60, Math.floor(allRows.length / 4)));
  const out = { dir: path.basename(dir), url: page ? page.url : null, display: head.display ? +head.display : null };

  const decoded = rows.filter((r) => r.status === 0 && r.ok);
  if (decoded.length < 20) {
    out.error = 'too few decoded frames (' + decoded.length + '): was the code strip visible for the whole recording?';
    return out;
  }
  // The display's refresh interval: from the recorder's header, else the spacing of consecutive rows
  // (the median spacing of *new frames* would be wrong for a page that draws every second refresh).
  const rowDts = [];
  for (let i = 1; i < rows.length; i++) { const d = (rows[i].dNs - rows[i - 1].dNs) / 1e6; if (d > 2 && d < 60) rowDts.push(d); }
  const T = head.refreshMs ? Number(head.refreshMs) : pct(rowDts, 0.02);
  const span = (decoded[decoded.length - 1].dNs - decoded[0].dNs) / 1e9;
  out.capture = {
    rows: rows.length,
    newFrames: rows.filter((r) => r.status === 0).length,
    idle: rows.filter((r) => r.status === 1).length,
    undecoded: rows.filter((r) => r.status === 0 && !r.ok).length,
    refreshMs: round(T, 4),
    refreshHz: round(1000 / T, 2),
    seconds: round(span, 2),
  };

  // Unwrap the 16-bit counter against the page trace when there is one, else by continuity.
  let wraps = 0, prevV = decoded[0].v;
  const nLast = tr ? tr.n : null;
  for (const r of decoded) {
    if (r.v < prevV - 32768) wraps++;
    prevV = r.v;
    r.n = r.v + wraps * 65536;
  }
  if (nLast !== null) {
    const shift = Math.round((nLast - decoded[decoded.length - 1].n) / 65536) * 65536;
    for (const r of decoded) r.n += shift;
  }

  // Walk the rows in order; between two decoded frames count idle rows and missing counter values.
  const durations = new Map();        // on-screen duration in refreshes -> frames
  const skipped = [];                 // { n, proven }
  const offCadence = [];              // frames held longer than the usual duration
  let sameFrame = 0, idleBetween = 0, prev = null, provenEvents = 0, unprovenEvents = 0, breaks = 0, longestHold = 0;
  const events = [];
  for (const r of rows) {
    if (r.status === 1) { idleBetween++; continue; }
    if (r.status !== 0 || !r.ok) continue;
    if (prev) {
      const dv = r.n - prev.n;
      const k = Math.max(1, Math.round((r.dNs - prev.dNs) / 1e6 / T));
      if (k > longestHold) longestHold = k;
      if (dv < 0 || dv > 600) {
        breaks++;            // the counter restarted or jumped: a reload, another page, or a different strip
      } else if (dv === 0) {
        sameFrame++;
      } else if (dv > 0) {
        durations.set(k, (durations.get(k) || 0) + 1);
        if (dv >= 2) {
          const proven = k >= 2 && idleBetween >= k - 1;
          if (proven) provenEvents++; else unprovenEvents++;
          for (let m = prev.n + 1; m < r.n; m++) skipped.push({ n: m, proven });
          events.push({ after: prev.n, next: r.n, heldRefreshes: k - 1, proven, tMs: round((prev.dNs - decoded[0].dNs) / 1e6, 1) });
        }
        prev.k = k;
      }
    }
    prev = r;
    idleBetween = 0;
  }
  let modeK = 1, modeCount = 0, totalShown = 0, heldRefreshes = 0;
  for (const [k, c] of durations) { totalShown += c; if (c > modeCount) { modeCount = c; modeK = k; } }
  for (const [k, c] of durations) if (k > modeK) heldRefreshes += (k - modeK) * c;
  for (const r of decoded) if (r.k !== undefined && r.k !== modeK) offCadence.push(r.n);
  const provenSkipped = skipped.filter((s) => s.proven).length;
  out.shown = {
    framesShown: totalShown,
    shownPerSec: round(totalShown / span, 2),
    usualRefreshesPerFrame: modeK,
    durationHistogram: Object.fromEntries([...durations.entries()].sort((a, b) => a[0] - b[0])),
    offCadenceFrames: offCadence.length,
    offCadencePerSec: round(offCadence.length / span, 2),
    heldRefreshes,
    heldPerSec: round(heldRefreshes / span, 2),
    neverShown: skipped.length,
    neverShownPerSec: round(skipped.length / span, 2),
    neverShownProven: provenSkipped,
    neverShownProvenPerSec: round(provenSkipped / span, 2),
    neverShownUnproven: skipped.length - provenSkipped,
    skipEvents: provenEvents + unprovenEvents,
    sameFrameRecordedTwice: sameFrame,
    longestHoldRefreshes: longestHold,
  };
  // A page whose window was covered or hidden stops drawing: that is a disturbed run, not a display that skipped.
  if (breaks > 0 || longestHold > 30) {
    out.disturbed = (breaks > 0 ? 'the frame counter jumped ' + breaks + ' time(s); ' : '') + (longestHold > 30 ? 'the page stopped drawing for ' + Math.round(longestHold * T) + ' ms (window covered or hidden?)' : '');
  }

  // The rate wanders (two displays, two clocks): frames never shown in each 10 s of the recording.
  if (span >= 25) {
    const bins = new Array(Math.ceil(span / 10)).fill(0);
    for (const e of events) { const b = Math.min(bins.length - 1, Math.floor(e.tMs / 10000)); bins[b] += Math.max(1, e.next - e.after - 1); }
    out.shown.neverShownPer10s = bins;
  }

  // Did skips fall on a coarser grid than the display's own refresh? (A second display at half the rate shows up here.)
  if (events.length >= 8) {
    const slots = events.map((e) => Math.round(e.tMs / T));
    let even = 0;
    for (const s of slots) if ((s - slots[0]) % 2 === 0) even++;
    out.shown.skipsOnOneParity = round(Math.max(even, slots.length - even) / slots.length, 3);
  }

  // ---- the page's own view
  if (tr && tr.raf) {
    const base = tr.base || 0;
    const at = (arr, n) => (arr && n - base >= 0 && n - base < arr.length ? arr[n - base] : 0);
    const first = decoded[0].n, last = decoded[decoded.length - 1].n;
    const rd = [], lag = [], js = [];
    let longRaf = 0;
    for (let n = first + 1; n <= last; n++) {
      const a = at(tr.raf, n - 1), b = at(tr.raf, n);
      if (!(a > 0 && b > 0)) continue;
      rd.push(b - a);
      if (b - a > 1.5 * T) longRaf++;
      if (tr.now) lag.push(at(tr.now, n) - b);
      if (tr.end && at(tr.end, n) > 0) js.push(at(tr.end, n) - at(tr.now, n));
    }
    out.page = {
      frames: last - first + 1,
      rafHz: round(1000 / med(rd), 2),
      rafDtMin: round(Math.min(...rd), 3), rafDtP01: round(pct(rd, 0.01), 3), rafDtP99: round(pct(rd, 0.99), 3), rafDtMax: round(Math.max(...rd), 3),
      rafIntervalsOver1p5: longRaf,
      rafIntervalsChecked: rd.length,
      dispatchLagMedMs: lag.length ? round(med(lag), 3) : null,
      jsMedMs: js.length ? round(med(js), 3) : null,
      jsP99Ms: js.length ? round(pct(js, 0.99), 3) : null,
    };
    // A frame never shown although its rAF ran on time was lost after JavaScript.
    let pageLate = 0;
    for (const s of skipped) {
      const d0 = at(tr.raf, s.n) - at(tr.raf, s.n - 1), d1 = at(tr.raf, s.n + 1) - at(tr.raf, s.n);
      const jsMs = tr.end ? at(tr.end, s.n) - at(tr.raf, s.n) : 0;
      if (d0 > 1.5 * T || d1 > 1.5 * T || jsMs > 0.75 * T) pageLate++;
    }
    out.attribution = { neverShownWithLateRaf: pageLate, neverShownWithCleanRaf: skipped.length - pageLate };

    // Latency: display time of the first appearance minus the frame's rAF timestamp.
    if (head.startWallMs && tr.timeOrigin) {
      const wallOffsetMs = Number(head.startWallMs) - Number(head.startNs) / 1e6;
      const shownAt = new Map();
      for (const r of decoded) if (!shownAt.has(r.n)) shownAt.set(r.n, r.dNs / 1e6 + wallOffsetMs - tr.timeOrigin);
      const lat = [], est = [], resid = [];
      for (const [n, t] of shownAt) {
        const raf = at(tr.raf, n);
        if (!(raf > 0)) continue;
        lat.push(t - raf);
        const p = at(tr.pres, n);
        if (p > 0) { est.push(p - raf); resid.push(t - p); }
      }
      out.latency = { rafToScreenMedMs: round(med(lat), 2), inRefreshes: round(med(lat) / T, 2), histogramMs: histo(lat, 1) };
      if (est.length > 20) {
        // Chrome's own estimate (presentationTime), frame by frame, against what the recording shows.
        const predSkip = new Set(), neverSet = new Set(skipped.map((s) => s.n));
        for (let n = first + 1; n <= last; n++) {
          const a = at(tr.pres, n - 1), b = at(tr.pres, n);
          if (a > 0 && b > 0 && b - a < 0.5 * T) predSkip.add(n - 1);
        }
        const near = (set, n) => set.has(n - 1) || set.has(n) || set.has(n + 1);
        let hit = 0, phantom = 0;
        for (const n of neverSet) if (near(predSkip, n)) hit++;
        for (const n of predSkip) if (!near(neverSet, n)) phantom++;
        out.chromeEstimate = {
          framesWithEstimate: est.length,
          estimateMinusRafMedMs: round(med(est), 2),
          screenMinusEstimateHistogramMs: histo(resid, 1),
          skipsItReported: predSkip.size,
          realSkipsItCaught: hit,
          realSkipsItMissed: neverSet.size - hit,
          phantomSkips: phantom,
        };
      }
    }
  }

  // ---- the other display, when it was watched
  const watchFile = path.join(dir, 'gt.csv.watch.csv');
  if (fs.existsSync(watchFile)) {
    const w = fs.readFileSync(watchFile, 'utf8').trim().split('\n').slice(1).map((l) => { const c = l.split(','); return { status: +c[1], dNs: Number(c[2]) }; });
    const upd = w.filter((x) => x.status === 0).map((x) => x.dNs / 1e6).filter((t) => t >= decoded[0].dNs / 1e6 && t <= decoded[decoded.length - 1].dNs / 1e6);
    const t0 = decoded[0].dNs / 1e6;
    const held = events.filter((e) => e.heldRefreshes >= 1).map((e) => t0 + e.tMs + T);
    let nearUpdate = 0;
    const diffs = [];
    for (const h of held) {
      let best = Infinity;
      for (const u of upd) { const d = u - h; if (Math.abs(d) < Math.abs(best)) best = d; }
      if (Math.abs(best) <= T) nearUpdate++;
      if (Number.isFinite(best)) diffs.push(best);
    }
    out.otherDisplay = {
      updatesPerSec: round(upd.length / span, 1),
      heldSlotsWithinOneRefreshOfAnUpdate: nearUpdate,
      heldSlots: held.length,
      updateMinusHeldSlotHistogramMs: histo(diffs.filter((d) => Math.abs(d) < 20), 1),
    };
  }

  if (opts.events) out.firstEvents = events.slice(0, opts.events);
  return out;
}

export function summaryLines(s) {
  if (s.error) return ['error: ' + s.error];
  const L = [];
  const sh = s.shown, c = s.capture;
  if (s.disturbed) L.push('DISTURBED RUN: ' + s.disturbed);
  L.push(`display ${s.display}: ${c.refreshHz} Hz, ${c.seconds} s recorded, ${sh.framesShown} frames shown (${sh.shownPerSec}/s), usual ${sh.usualRefreshesPerFrame} refresh(es) per frame`);
  L.push(`never shown: ${sh.neverShown} frames (${sh.neverShownPerSec}/s), of which with the window server's idle notice: ${sh.neverShownProven} (${sh.neverShownProvenPerSec}/s)`);
  L.push(`held refreshes: ${sh.heldRefreshes} (${sh.heldPerSec}/s); frames off cadence: ${sh.offCadenceFrames} (${sh.offCadencePerSec}/s); durations ${JSON.stringify(sh.durationHistogram)}`);
  if (sh.neverShownPer10s) L.push(`never shown in each 10 s: ${sh.neverShownPer10s.join(' ')}`);
  if (s.page) L.push(`page: rAF ${s.page.rafHz} Hz, intervals ${s.page.rafDtMin}..${s.page.rafDtMax} ms, ${s.page.rafIntervalsOver1p5} over 1.5 refreshes, lag ${s.page.dispatchLagMedMs} ms, js ${s.page.jsMedMs} ms`);
  if (s.attribution) L.push(`of the frames never shown: ${s.attribution.neverShownWithCleanRaf} had clean rAF timing (lost after JavaScript), ${s.attribution.neverShownWithLateRaf} had a late rAF`);
  if (s.latency) L.push(`rAF timestamp to screen: ${s.latency.rafToScreenMedMs} ms (${s.latency.inRefreshes} refreshes)`);
  if (s.chromeEstimate) L.push(`Chrome's presentationTime: reported ${s.chromeEstimate.skipsItReported} skips, caught ${s.chromeEstimate.realSkipsItCaught} of ${s.chromeEstimate.realSkipsItCaught + s.chromeEstimate.realSkipsItMissed} real ones, ${s.chromeEstimate.phantomSkips} phantom`);
  if (s.otherDisplay) L.push(`other display: ${s.otherDisplay.updatesPerSec} updates/s; ${s.otherDisplay.heldSlotsWithinOneRefreshOfAnUpdate} of ${s.otherDisplay.heldSlots} held slots within one refresh of one`);
  return L;
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const dir = process.argv[2];
  if (!dir) { console.error('usage: node analyze.mjs RUN_DIR [--json] [--events N]'); process.exit(2); }
  const i = process.argv.indexOf('--events');
  const s = analyze(dir, { events: i > 0 ? Number(process.argv[i + 1]) : 0 });
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(s, null, 1));
  if (process.argv.includes('--json')) console.log(JSON.stringify(s, null, 1));
  else console.log(summaryLines(s).join('\n'));
}
