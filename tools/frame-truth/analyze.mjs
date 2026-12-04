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
  if (page) {
    out.run = { url: page.url, seconds: page.seconds, display: page.display ? page.display.name : null, other: page.other || 'as is', flags: page.flags || '', chrome: page.chrome ? page.chrome.Browser : null };
    // The fork page's own counters: late rAF callbacks here mean the machine was busy during the run.
    if (page.report) out.pageCounters = { status: page.report.status, hardDrops: page.report.hardDrops, microJerks: page.report.microJerks, lateCommits: page.report.lateCommits, maxLagDevMs: page.report.maxLagDevMs };
  }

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

  // ---- stretches where the strip could not be followed
  // A window that is moved, covered or hidden makes the strip unreadable or stops the page drawing.
  // Such a stretch says nothing about the display, so it is cut out and listed, not counted as skips.
  // A decoded row is trusted when it continues its neighbour's count within a quarter second and
  // belongs to a run of at least eight such rows. "Continues" allows one step per refresh plus the
  // few frames a screen that fell behind can catch up at once (it is never more than a handful of
  // refreshes behind the page); a misread strip gives a value from anywhere in 0..65535.
  const CATCH_UP = 8;
  const GAP = Math.max(15, Math.round(250 / T));
  const good = [];
  {
    let chain = [], id = 0;
    const flush = () => { if (chain.length >= 8) { id++; for (const r of chain) { r.chain = id; good.push(r); } } chain = []; };
    for (const r of decoded) {
      const p = chain[chain.length - 1];
      if (p) {
        const k = Math.max(1, Math.round((r.dNs - p.dNs) / 1e6 / T));
        const dv = (r.v - p.v + 65536) % 65536;
        if (!(k <= GAP && dv <= k + CATCH_UP)) flush();
      }
      chain.push(r);
    }
    flush();
  }
  if (good.length < 20) {
    out.error = 'too few frames that follow each other (' + good.length + ' of ' + decoded.length + ' decoded): was the code strip visible and still for the whole recording?';
    return out;
  }
  const blind = [];                   // { fromNs, toNs, why }
  for (let i = 1; i < good.length; i++) {
    if (good[i].chain === good[i - 1].chain) continue;
    const a = good[i - 1].dNs, b = good[i].dNs;
    const unreadable = rows.some((r) => r.dNs > a && r.dNs < b && r.status === 0 && r.chain === undefined);
    blind.push({ fromNs: a, toNs: b, why: unreadable ? 'strip unreadable' : 'nothing new on screen' });
  }
  const blindS = blind.reduce((x, b) => x + (b.toNs - b.fromNs) / 1e9, 0);
  const inBlind = (t) => blind.some((b) => t > b.fromNs && t < b.toNs);
  const span = (good[good.length - 1].dNs - good[0].dNs) / 1e9 - blindS;
  out.capture = {
    rows: rows.length,
    newFrames: rows.filter((r) => r.status === 0).length,
    idle: rows.filter((r) => r.status === 1).length,
    undecoded: rows.filter((r) => r.status === 0 && !r.ok).length,
    refreshMs: round(T, 4),
    refreshHz: round(1000 / T, 2),
    seconds: round(span, 2),
    startedAtMs: head.startWallMs ? Math.round(Number(head.startWallMs)) : null,
  };

  // Unwrap the 16-bit counter by continuity (it never runs backwards), then against the page trace when there is one.
  const nLast = tr ? tr.n : null;
  good[0].n = good[0].v;
  for (let i = 1; i < good.length; i++) good[i].n = good[i - 1].n + ((good[i].v - good[i - 1].n) % 65536 + 65536) % 65536;
  if (nLast !== null) {
    const shift = Math.round((nLast - good[good.length - 1].n) / 65536) * 65536;
    for (const r of good) r.n += shift;
  }

  // Walk the rows in order; between two decoded frames count idle rows and missing counter values.
  const durations = new Map();        // on-screen duration in refreshes -> frames
  const skipped = [];                 // { n, proven }
  const offCadence = [];              // frames held longer than the usual duration
  let sameFrame = 0, idleBetween = 0, prev = null, provenEvents = 0, unprovenEvents = 0, breaks = 0, longestHold = 0;
  const events = [];
  const trans = [];                   // every step from one shown frame to the next: { atNs, n, dv, k }
  for (const r of rows) {
    if (r.status === 1) { idleBetween++; continue; }
    if (r.status !== 0 || r.chain === undefined) continue;
    if (prev && prev.chain !== r.chain) { prev = r; idleBetween = 0; continue; }     // across a cut-out stretch: no step to judge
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
          events.push({ after: prev.n, next: r.n, heldRefreshes: k - 1, proven, tMs: round((prev.dNs - good[0].dNs) / 1e6, 1), atNs: prev.dNs });
        }
        prev.k = k;
        trans.push({ atNs: prev.dNs, n: prev.n, dv, k });
      }
    }
    prev = r;
    idleBetween = 0;
  }
  let modeK = 1, modeCount = 0, totalShown = 0, heldRefreshes = 0;
  for (const [k, c] of durations) { totalShown += c; if (c > modeCount) { modeCount = c; modeK = k; } }
  for (const [k, c] of durations) if (k > modeK) heldRefreshes += (k - modeK) * c;
  for (const r of good) if (r.k !== undefined && r.k !== modeK) offCadence.push(r.n);
  const provenSkipped = skipped.filter((s) => s.proven).length;

  // A hitch is one visible break of the cadence: one or two neighbouring steps that are not
  // "the next frame, after the usual number of refreshes". Four kinds:
  //   keptOld  the screen kept the old frame for a refresh, and the frame due then never appeared
  //   early    the next frame appeared a refresh early in place of its predecessor, then stayed for two
  //   late     a frame arrived a refresh late; nothing was lost, everything after it is a refresh later
  //   jump     a frame was left out and nothing was held; everything after it is a refresh sooner
  const hitches = [];
  for (const a of trans) {
    if (a.dv === 1 && a.k === modeK) continue;
    const last = hitches[hitches.length - 1];
    if (last && a.atNs - last.endNs <= 1.5 * modeK * T * 1e6) { last.parts.push(a); last.endNs = a.atNs + a.k * T * 1e6; }
    else hitches.push({ atNs: a.atNs, endNs: a.atNs + a.k * T * 1e6, parts: [a] });
  }
  const kinds = { keptOld: 0, early: 0, late: 0, jump: 0, mixed: 0 };
  for (const h of hitches) {
    const lost = h.parts.reduce((x, a) => x + a.dv - 1, 0), extra = h.parts.reduce((x, a) => x + a.k - modeK, 0);
    const [a, b] = h.parts;
    h.kind = h.parts.length === 1 && a.dv >= 2 && a.k > modeK ? 'keptOld'
      : h.parts.length === 2 && a.dv >= 2 && a.k === modeK && b.dv === 1 && b.k > modeK ? 'early'
        : lost === 0 && extra > 0 ? 'late'
          : lost > 0 && extra === 0 ? 'jump' : 'mixed';
    h.lost = lost;
    h.wrongAtNs = a.atNs + modeK * T * 1e6;      // the first refresh that did not show what the cadence called for
    kinds[h.kind]++;
  }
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
    hitches: hitches.length,
    hitchesPerSec: round(hitches.length / span, 3),
    hitchKinds: kinds,
    sameFrameRecordedTwice: sameFrame,
    longestHoldRefreshes: longestHold,
  };
  // What was cut out. A little is normal with a person at the machine; a lot means the run should be repeated.
  if (blind.length) {
    const t0 = good[0].dNs;
    out.leftOut = { seconds: round(blindS, 2), stretches: blind.map((b) => ({ fromS: round((b.fromNs - t0) / 1e9, 1), toS: round((b.toNs - t0) / 1e9, 1), why: b.why })) };
  }
  const totalS = (good[good.length - 1].dNs - good[0].dNs) / 1e9;
  if (breaks > 0 || blindS > 0.1 * totalS || blind.length > 8) {
    out.disturbed = (breaks > 0 ? 'the frame counter jumped ' + breaks + ' time(s); ' : '') + (blind.length ? 'the strip could not be followed for ' + round(blindS, 1) + ' s in ' + blind.length + ' stretch(es) (window moved, covered or hidden?)' : '');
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
    const first = good[0].n, last = good[good.length - 1].n;
    // frames drawn while the strip could not be followed are left out here too
    const cut = blind.map((b) => [good.find((r) => r.dNs === b.fromNs).n - 1, good.find((r) => r.dNs === b.toNs).n + 1]);
    const inCut = (n) => cut.some(([a, b]) => n >= a && n <= b);
    const rd = [], lag = [], js = [];
    let longRaf = 0;
    for (let n = first + 1; n <= last; n++) {
      const a = at(tr.raf, n - 1), b = at(tr.raf, n);
      if (!(a > 0 && b > 0) || inCut(n)) continue;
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
    // A frame never shown although its rAF ran on time was lost after JavaScript. A recording longer
    // than the page's trace has frames the page no longer remembers: those are counted apart.
    let pageLate = 0, noData = 0;
    for (const s of skipped) {
      if (!(at(tr.raf, s.n - 1) > 0 && at(tr.raf, s.n) > 0 && at(tr.raf, s.n + 1) > 0)) { noData++; continue; }
      const d0 = at(tr.raf, s.n) - at(tr.raf, s.n - 1), d1 = at(tr.raf, s.n + 1) - at(tr.raf, s.n);
      const jsMs = tr.end ? at(tr.end, s.n) - at(tr.raf, s.n) : 0;
      if (d0 > 1.5 * T || d1 > 1.5 * T || jsMs > 0.75 * T) pageLate++;
    }
    out.attribution = { neverShownWithLateRaf: pageLate, neverShownWithCleanRaf: skipped.length - pageLate - noData, neverShownWithoutPageData: noData };

    // Latency: display time of the first appearance minus the frame's rAF timestamp.
    if (head.startWallMs && tr.timeOrigin) {
      const wallOffsetMs = Number(head.startWallMs) - Number(head.startNs) / 1e6;
      const shownAt = new Map();
      for (const r of good) if (!shownAt.has(r.n)) shownAt.set(r.n, r.dNs / 1e6 + wallOffsetMs - tr.timeOrigin);
      const lat = [], est = [], resid = [];
      for (const [n, t] of shownAt) {
        const raf = at(tr.raf, n);
        if (!(raf > 0)) continue;
        lat.push(t - raf);
        const p = at(tr.pres, n);
        if (p > 0) { est.push(p - raf); resid.push(t - p); }
      }
      out.latency = { rafToScreenMedMs: round(med(lat), 2), inRefreshes: round(med(lat) / T, 2), histogramMs: histo(lat, 1) };
      // (opts.perFrame: every frame that reached the screen, as [counter, its rAF time, the time it was first shown], on
      // the page's clock: for a recording in which the page changes its ways part way, to be split by time)
      if (opts.perFrame) out.perFrame = [...shownAt].filter(([n]) => at(tr.raf, n) > 0).map(([n, t]) => [n, round(at(tr.raf, n), 2), round(t, 2)]);
      if (opts.perFrame) out.neverShownFrames = skipped.filter((x) => at(tr.raf, x.n) > 0).map((x) => [x.n, round(at(tr.raf, x.n), 2), x.proven ? 1 : 0]);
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
    const upd = w.filter((x) => x.status === 0).map((x) => x.dNs / 1e6).filter((t) => t >= good[0].dNs / 1e6 && t <= good[good.length - 1].dNs / 1e6);
    const t0 = good[0].dNs / 1e6;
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

  // ---- the two displays' clocks (gtcap clocks, read before and after the recording)
  // With a second display attached, whether a refresh is passed over depends on where it falls
  // against the other display's refreshes, and that alignment slides all the time because the two
  // clocks differ slightly. So each refresh gets its alignment: how long before the other display's
  // next refresh it fell.
  if (page && page.clocks && page.clocks.before && page.clocks.after) {
    const b = page.clocks.before.clocks, a = page.clocks.after.clocks;
    const ownB = b.find((c) => c.id === out.display), othB = b.find((c) => c.id !== out.display);
    const ownA = a.find((c) => c.id === out.display), othA = othB && a.find((c) => c.id === othB.id);
    if (ownB && ownA && othB && othA) {
      // Periods over the whole run: a whole number of ticks lies between the two readings.
      const refine = (cb, ca) => {
        const guess = cb.residNs <= ca.residNs ? cb.periodNs : ca.periodNs;
        const n = Math.round((ca.tickNs - cb.tickNs) / guess);
        const whole = n > 0 ? (ca.tickNs - cb.tickNs) / n : guess;
        return Math.abs(whole - guess) < 300 ? whole : guess;
      };
      const Ta = refine(ownB, ownA), Tb = refine(othB, othA);
      // ScreenCaptureKit's display times sit 0.5 ms after CVDisplayLink's ticks, on both displays
      // (measured); the offset is checked for this display below.
      const LINK_TO_SCREEN_NS = 500000;
      const mod = (x, m) => ((x % m) + m) % m;
      const phaseNs = (t) => mod(othB.tickNs + LINK_TO_SCREEN_NS - t, Tb);     // t: a display time of this display
      const p = Tb >= Ta ? Math.max(1, Math.round(Tb / Ta)) : 1, q = Tb >= Ta ? 1 : Math.max(1, Math.round(Ta / Tb));
      const slipNs = Math.abs(q * Tb - p * Ta);       // how far the two grids slide against each other per q refreshes of the other display
      const cycleS = slipNs > 0 ? (Ta * Tb / slipNs) / 1e9 : Infinity;
      const binMs = 1, nb = Math.ceil(Tb / 1e6 / binMs);
      const refreshes = new Array(nb).fill(0), lost = new Array(nb).fill(0);
      const byKind = { keptOld: new Array(nb).fill(0), early: new Array(nb).fill(0), other: new Array(nb).fill(0) };
      const t0 = good[0].dNs, t1 = good[good.length - 1].dNs;
      for (let t = t0; t <= t1; t += Ta) if (!inBlind(t)) refreshes[Math.min(nb - 1, Math.floor(phaseNs(t) / 1e6 / binMs))]++;
      for (const e of events) {
        // the refresh that was passed over (the one after the frame that stayed), or, when nothing was held, the refresh that showed a later frame
        const t = e.atNs + Ta;
        const bin = Math.min(nb - 1, Math.floor(phaseNs(t) / 1e6 / binMs));
        lost[bin] += e.next - e.after - 1;
      }
      for (const h of hitches) byKind[h.kind === 'keptOld' || h.kind === 'early' ? h.kind : 'other'][Math.min(nb - 1, Math.floor(phaseNs(h.wrongAtNs) / 1e6 / binMs))]++;
      const check = [];
      for (const r of good.slice(-240)) check.push(mod(r.dNs - ownA.tickNs - LINK_TO_SCREEN_NS + Ta / 2, Ta) - Ta / 2);
      out.clocks = {
        thisDisplayHz: round(1e9 / Ta, 5), otherDisplayHz: round(1e9 / Tb, 5),
        slideUsPerSec: round(slipNs / (q * Tb) * 1e6, 2),
        realignEverySec: round(cycleS, 1),
        shareOfCycleRecorded: round((t1 - t0) / 1e9 / cycleS, 3),
        alignmentAtStartMs: round(phaseNs(t0) / 1e6, 2), alignmentAtEndMs: round(phaseNs(t1) / 1e6, 2),
        gridCheckUs: round(med(check) / 1e3, 1),
        binMs,
        refreshesByAlignment: refreshes, neverShownByAlignment: lost,
        keptOldByAlignment: byKind.keptOld, earlyByAlignment: byKind.early, otherHitchesByAlignment: byKind.other,
      };
    }
  }

  if (opts.events) out.firstEvents = events.slice(0, opts.events);
  return out;
}

export function summaryLines(s) {
  if (s.error) return ['error: ' + s.error];
  const L = [];
  const sh = s.shown, c = s.capture;
  if (s.disturbed) L.push('DISTURBED RUN: ' + s.disturbed);
  else if (s.leftOut) L.push('left out: ' + s.leftOut.seconds + ' s where the strip could not be followed (' + s.leftOut.stretches.map((x) => x.fromS + ' to ' + x.toS + ' s, ' + x.why).join('; ') + ')');
  L.push(`display ${s.display}: ${c.refreshHz} Hz, ${c.seconds} s recorded, ${sh.framesShown} frames shown (${sh.shownPerSec}/s), usual ${sh.usualRefreshesPerFrame} refresh(es) per frame`);
  L.push(`never shown: ${sh.neverShown} frames (${sh.neverShownPerSec}/s), of which with the window server's idle notice: ${sh.neverShownProven} (${sh.neverShownProvenPerSec}/s)`);
  L.push(`held refreshes: ${sh.heldRefreshes} (${sh.heldPerSec}/s); frames off cadence: ${sh.offCadenceFrames} (${sh.offCadencePerSec}/s); durations ${JSON.stringify(sh.durationHistogram)}`);
  if (sh.neverShownPer10s) L.push(`never shown in each 10 s: ${sh.neverShownPer10s.join(' ')}`);
  if (sh.hitchKinds) {
    const h = sh.hitchKinds;
    L.push(`hitches: ${sh.hitches} (${sh.hitchesPerSec}/s): ${h.keptOld} kept the old frame for a refresh, ${h.early} showed the next frame a refresh early, ${h.late} arrived a refresh late, ${h.jump} jumped a frame, ${h.mixed} other`);
  }
  if (s.page) L.push(`page: rAF ${s.page.rafHz} Hz, intervals ${s.page.rafDtMin}..${s.page.rafDtMax} ms, ${s.page.rafIntervalsOver1p5} over 1.5 refreshes, lag ${s.page.dispatchLagMedMs} ms, js ${s.page.jsMedMs} ms`);
  if (s.attribution) L.push(`of the frames never shown: ${s.attribution.neverShownWithCleanRaf} had clean rAF timing (lost after JavaScript), ${s.attribution.neverShownWithLateRaf} had a late rAF` + (s.attribution.neverShownWithoutPageData ? `, ${s.attribution.neverShownWithoutPageData} are older than the page's trace` : ''));
  if (s.latency) L.push(`rAF timestamp to screen: ${s.latency.rafToScreenMedMs} ms (${s.latency.inRefreshes} refreshes)`);
  if (s.chromeEstimate) L.push(`Chrome's presentationTime: reported ${s.chromeEstimate.skipsItReported} skips, caught ${s.chromeEstimate.realSkipsItCaught} of ${s.chromeEstimate.realSkipsItCaught + s.chromeEstimate.realSkipsItMissed} real ones, ${s.chromeEstimate.phantomSkips} phantom`);
  if (s.otherDisplay) L.push(`other display: ${s.otherDisplay.updatesPerSec} updates/s; ${s.otherDisplay.heldSlotsWithinOneRefreshOfAnUpdate} of ${s.otherDisplay.heldSlots} held slots within one refresh of one`);
  if (s.clocks) {
    const k = s.clocks;
    L.push(`clocks: this display ${k.thisDisplayHz} Hz, the other ${k.otherDisplayHz} Hz; the two realign every ${k.realignEverySec} s, and this recording saw ${Math.round(k.shareOfCycleRecorded * 100)}% of that (a refresh fell ${k.alignmentAtStartMs} ms before the other display's next one at the start, ${k.alignmentAtEndMs} ms at the end)`);
    const byAlignment = (arr) => { const parts = []; for (let i = 0; i < arr.length; i++) if (arr[i] > 0) parts.push(`${i * k.binMs}-${(i + 1) * k.binMs} ms: ${arr[i]} of ${k.refreshesByAlignment[i]}`); return parts.join('; '); };
    if (k.keptOldByAlignment && k.keptOldByAlignment.some((v) => v > 0)) L.push(`kept the old frame, by how long before the other display's next refresh: ${byAlignment(k.keptOldByAlignment)}`);
    if (k.earlyByAlignment && k.earlyByAlignment.some((v) => v > 0)) L.push(`next frame early, by the same: ${byAlignment(k.earlyByAlignment)}`);
    if (k.otherHitchesByAlignment && k.otherHitchesByAlignment.some((v) => v > 0)) L.push(`other hitches, by the same: ${byAlignment(k.otherHitchesByAlignment)}`);
    if (Math.abs(k.gridCheckUs) > 100) L.push(`clocks: the recorder's display times are ${k.gridCheckUs} µs off the clock reading; the alignment figures are that uncertain`);
  }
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
