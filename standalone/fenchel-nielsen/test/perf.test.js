import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';

import {
  DEFAULT_RING,
  createPerf,
  parsePerfConfig,
  playTrace,
  summarizeValues,
} from '../src/perf.js';
import { TRACES, TRACE_BY_ID, resolveTraces } from '../tools/perf/traces.mjs';
import { decodePng, comparePngBuffers } from '../tools/perf/stepped-cost.mjs';
import {
  buildLedgerRecordsFromStepped,
  buildLedgerRecordsFromAndroid,
  buildLedgerRecordsFromKernels,
  buildLedgerRecordsFromIngest,
} from '../tools/perf/run.mjs';
import {
  median,
  iqr,
  bootstrapMedianDiff,
  compareSamples,
  parseLedgerLines,
  compareLedger,
  formatCompareReport,
} from '../tools/perf/compare.mjs';

// ---- Minimal PNG encoder for unit-testing decodePng / comparePngBuffers ----
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tBuf, data])), 0);
  return Buffer.concat([len, tBuf, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0; // filter 0 (None)
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4)
      .copy(raw, y * (1 + width * 4) + 1);
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// ---- src/perf.js tests ----

test('parsePerfConfig parses query and hash switches safely in Node', () => {
  assert.deepEqual(parsePerfConfig('', ''), { gpuStage: false, gpuFrame: false, trace: null, perf: false });
  assert.deepEqual(
    parsePerfConfig('?gpuStage=1&trace=jets-3333-play', '#k=3333&gpuFrame=true&perf=1'),
    { gpuStage: true, gpuFrame: true, trace: 'jets-3333-play', perf: true },
  );
});

test('createPerf default ring is 600, registerStage is idempotent and survives reset', () => {
  let t = 100;
  const p = createPerf({ now: () => t });
  assert.equal(p.getConfig().ring, DEFAULT_RING);
  assert.equal(DEFAULT_RING, 600);

  const sScene = p.registerStage('scene');
  const sPaint = p.registerStage('paint');
  assert.equal(sScene, 0);
  assert.equal(sPaint, 1);
  assert.equal(p.registerStage('scene'), 0);
  assert.deepEqual(p.stageNames(), ['scene', 'paint']);

  p.beginFrame(16.67, { print: 'jets' });
  p.startSpan(sScene);
  t += 2.5;
  p.endSpan(sScene);
  // Accumulate second span entry on same stage + re-entrant nested call
  p.startSpan(sScene);
  p.startSpan(sScene);
  t += 1.0;
  p.endSpan(sScene);
  t += 0.5;
  p.endSpan(sScene);

  p.startSpan('paint');
  t += 3.0;
  p.endSpan('paint');
  p.addCount('tiles', 42);
  p.addCount('tiles', 8);
  p.setCount('splats', 6);
  p.setMeta({ sig: '3333' });
  p.endFrame({ handoverMs: 1.8, skip: false, flags: { fastCuts: true }, knobs: { iter: 10 }, gpuTotalMs: 2.2 });

  const r = p.ring();
  assert.equal(r.length, 1);
  assert.equal(r[0].frame, 0);
  assert.equal(r[0].stages.scene, 4.0);
  assert.equal(r[0].stages.paint, 3.0);
  assert.equal(r[0].scriptTotalMs, 7.0);
  assert.equal(r[0].gpuTotalMs, 2.2);
  assert.equal(r[0].handoverMs, 1.8);
  assert.equal(r[0].skip, false);
  assert.deepEqual(r[0].counts, { tiles: 50, splats: 6 });
  assert.deepEqual(r[0].meta, { print: 'jets', sig: '3333' });

  p.reset();
  assert.equal(p.ring().length, 0);
  assert.equal(p.stageId('scene'), 0);
  assert.equal(p.registerStage('scene'), 0);
});

test('createPerf ring wraps cleanly past capacity and summary computes accurate stats', () => {
  let t = 0;
  const p = createPerf({ ring: 5, now: () => t });
  const sWork = p.registerStage('work');

  // Record 8 frames (durations 1..8 ms); ring keeps last 5 frames: 4, 5, 6, 7, 8
  for (let i = 1; i <= 8; i++) {
    p.beginFrame(i * 16.667);
    p.startSpan(sWork);
    t += i;
    p.endSpan(sWork);
    p.addCount('draws', i * 10);
    p.endFrame({
      handoverMs: i * 0.5,
      skip: i >= 7,
      lateKind: i === 7 ? 'late' : i === 8 ? 'held' : '',
      cause: i >= 7 ? `heavy ${i}` : '',
      gpuTotalMs: i * 0.25,
    });
  }

  const all = p.ring();
  assert.equal(all.length, 5);
  assert.deepEqual(all.map((f) => f.frame), [3, 4, 5, 6, 7]);
  assert.deepEqual(all.map((f) => f.scriptTotalMs), [4, 5, 6, 7, 8]);

  const last3 = p.ring(3);
  assert.deepEqual(last3.map((f) => f.scriptTotalMs), [6, 7, 8]);

  const sum = p.summary();
  assert.equal(sum.frames, 5);
  assert.equal(sum.totalFrames, 8);
  assert.equal(sum.skips, 2);
  assert.equal(sum.skipPct, 40);
  assert.deepEqual(sum.lateKinds, { late: 1, held: 1 });
  assert.equal(sum.scriptTotalMs.mean, 6);
  assert.equal(sum.scriptTotalMs.p50, 6);
  assert.equal(sum.scriptTotalMs.max, 8);
  assert.equal(sum.stages.work.p50, 6);
  assert.equal(sum.gpuTotalMs.p50, 1.5);
  assert.equal(sum.handoverMs.p50, 3.0);
  assert.equal(sum.counts.draws.sum, 300);
  assert.equal(sum.counts.draws.last, 80);

  const subSum = p.summary(3);
  assert.equal(subSum.frames, 3);
  assert.equal(subSum.scriptTotalMs.p50, 7);
});

test('createPerf gpuStage and gpuFrame hooks time WebGL contexts without polluting scriptTotalMs', () => {
  let t = 0;
  let finishes = 0;
  let reads = 0;
  const fakeGl = {
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    isContextLost: () => false,
    finish: () => { finishes++; t += 1.5; },
    readPixels: () => { reads++; t += 0.5; },
  };
  const lostGl = {
    isContextLost: () => true,
    finish: () => { throw new Error('should not call finish on lost context'); },
    readPixels: () => { throw new Error('should not call readPixels on lost context'); },
  };

  const p = createPerf({ now: () => t, gpuStage: true, gpuFrame: true });
  p.registerGl('fluid', fakeGl);
  p.registerGl('lost', lostGl);
  assert.deepEqual(p.glContexts(), ['fluid', 'lost']);

  const sSim = p.registerStage('fluidStep');
  p.beginFrame(16.67);
  p.startSpan(sSim);
  t += 2.0; // CPU work
  p.endSpan(sSim); // triggers gpuStage finish (+1.5 ms, readback=false)
  t += 1.0; // more CPU work
  p.endFrame(); // triggers gpuFrame finish+readPixels (+2.0 ms)

  assert.equal(finishes, 2);
  assert.equal(reads, 1);

  const rec = p.ring()[0];
  assert.equal(rec.stages.fluidStep, 2.0);
  assert.equal(rec.stageGpu.fluidStep, 1.5);
  assert.equal(rec.scriptTotalMs, 3.0, 'scriptTotalMs excludes gpuStage wait');
  assert.equal(rec.gpuTotalMs, 2.0);

  const sum = p.summary();
  assert.equal(sum.stages.fluidStep.gpu.p50, 1.5);
  assert.equal(sum.gpuTotalMs.p50, 2.0);

  p.unregisterGl('lost');
  assert.deepEqual(p.glContexts(), ['fluid']);
});

test('createPerf reads globalThis.__perfRealNow when performance.now is virtualized', () => {
  const prev = globalThis.__perfRealNow;
  let realT = 500;
  globalThis.__perfRealNow = () => realT;
  try {
    const p = createPerf();
    p.beginFrame(16.67);
    p.startSpan('step');
    realT += 4.25;
    p.endSpan('step');
    p.endFrame();
    assert.equal(p.ring()[0].stages.step, 4.25);
    assert.equal(p.ring()[0].scriptTotalMs, 4.25);
  } finally {
    if (prev === undefined) delete globalThis.__perfRealNow;
    else globalThis.__perfRealNow = prev;
  }
});

test('playTrace drives sliders, pointer strokes, play, and events strictly by frame index', () => {
  const log = [];
  const trace = {
    id: 'test-trace',
    frames: 10,
    actions: [
      { kind: 'play', startFrame: 0, stopFrame: 8 },
      { kind: 'slider', selector: '#len1', lo: 1, hi: 3, origin: 2, cycles: 1, startFrame: 0, endFrame: 4, wave: 'sin' },
      { kind: 'pointer', target: 'pattern', mode: 'pan', strokes: [{ startFrame: 5, endFrame: 7, from: [0.2, 0.5], to: [0.8, 0.5], arc: 0.1 }] },
    ],
    events: [{ frame: 9, type: 'click', selector: '#reset2' }],
  };
  const drivers = {
    setPlay: (on, info) => log.push(['play', info.frame, on]),
    setSlider: (sel, val, info) => log.push(['slider', info.frame, sel, Number(val.toFixed(4)), info.final]),
    pointerDown: (tgt, x, y, info) => log.push(['down', info.frame, tgt, Number(x.toFixed(3)), Number(y.toFixed(3))]),
    pointerMove: (tgt, x, y, info) => log.push(['move', info.frame, tgt, Number(x.toFixed(3)), Number(y.toFixed(3))]),
    pointerUp: (tgt, x, y, info) => log.push(['up', info.frame, tgt, Number(x.toFixed(3)), Number(y.toFixed(3))]),
    click: (sel, info) => log.push(['click', info.frame, sel]),
    onDone: () => log.push(['done']),
  };

  const player = playTrace(trace, drivers);
  assert.equal(player.totalFrames, 10);
  for (let f = 0; f < 10; f++) {
    const stepRes = player.step();
    assert.equal(stepRes.frame, f);
    assert.equal(stepRes.done, f === 9);
  }
  assert.equal(player.done(), true);
  assert.deepEqual(log[0], ['play', 0, true]);
  assert.deepEqual(log[1], ['slider', 0, '#len1', 2, false]);
  assert.deepEqual(log[2], ['slider', 1, '#len1', 3, false]);
  assert.deepEqual(log[3], ['slider', 2, '#len1', 2, false]);
  assert.deepEqual(log[4], ['slider', 3, '#len1', 1, false]);
  assert.deepEqual(log[5], ['slider', 4, '#len1', 2, true]);
  assert.deepEqual(log[6], ['down', 5, 'pattern', 0.2, 0.5]);
  assert.deepEqual(log[7], ['move', 6, 'pattern', 0.5, 0.4]); // arc = 0.1 at u=0.5 -> y = 0.5 - 0.1
  assert.deepEqual(log[8], ['move', 7, 'pattern', 0.8, 0.5]);
  assert.deepEqual(log[9], ['up', 7, 'pattern', 0.8, 0.5]);
  assert.deepEqual(log[10], ['play', 8, false]);
  assert.deepEqual(log[11], ['click', 9, '#reset2']);
  assert.deepEqual(log[12], ['done']);

  // Also test rAF-driven start() mode
  let doneCount = 0;
  const q = [];
  const p2 = playTrace(
    { id: 'mini', frames: 3, actions: [] },
    { onDone: () => { doneCount++; } },
  );
  p2.start((cb) => { q.push(cb); return q.length; });
  while (q.length) q.shift()();
  assert.equal(p2.done(), true);
  assert.equal(doneCount, 1);
});

// ---- tools/perf/traces.mjs tests ----

test('canonical traces cover all Priority 1 Jets and Priority 2 scenarios', () => {
  const required = [
    'jets-3333-play', 'jets-o33-play', 'jets-2222-play', 'jets-2star2-play',
    'jets-23i-play', 'jets-iii-play', 'jets-25i-uhp-play', 'jets-star2223-play',
    'jets-3333-pan', 'jets-star432-flicks', 'jets-3333-slider-len', 'jets-3333-slider-tw', 'jets-o33-slider-tw',
    'fluid-3333-play', 'fluid-3333-draw', 'uhp-23i-chain-play', 'uhp-22stari-chain-play',
    'play-22222-weave', 'disc-2222-commas-pan', 'disc-3333-rings-pan', 'disc-3333-pebbles-pan',
    'disc-3333-ripples-pan', 'disc-3333-kagome-pan',
    'len-3333-short', 'len-oooo-short', 'twist-oo-both', 'twist-3333-surface',
    'len-222f-surface', 'rest-idle',
    'jets-237-fast', 'jets-star238-fast', 'jets-star288-fast', 'jets-star23i-drag',
    'voronoi-star238-wheel', 'voronoi-237-drag', 'voronoi-star23i-drag', 'pebbles-4star2-scroll',
    'jets-333star-pan', 'jets-22star-inf-uhp', 'jets-star23inf-disc', 'jets-star225-sphere', 'twist-slider-3333',
  ];
  for (const id of required) {
    assert.ok(TRACE_BY_ID.has(id), `missing trace ${id}`);
    const tr = TRACE_BY_ID.get(id);
    assert.equal(tr.frames, 180);
    assert.ok(tr.hash && tr.hash.includes('k='));
  }
  assert.equal(TRACES.length, required.length);
  assert.equal(resolveTraces('jets').length, 21);
  assert.equal(resolveTraces('all').length, 42);
  assert.deepEqual(resolveTraces('jets-3333-play,len-3333-short').map((t) => t.id), ['jets-3333-play', 'len-3333-short']);
  assert.throws(() => resolveTraces('does-not-exist-xyz'), /Unknown trace/);
});

// ---- PNG Oracle decoder & comparator tests ----

test('decodePng and comparePngBuffers verify exact identity and channel diffs', () => {
  const pxA = new Uint8Array([
    10, 20, 30, 255,   40, 50, 60, 255,
    70, 80, 90, 255,  100, 110, 120, 255,
  ]);
  const pxB = new Uint8Array(pxA);
  pxB[5] += 3; // change one green channel by +3

  const pngA = encodeRgbaPng(2, 2, pxA);
  const pngB = encodeRgbaPng(2, 2, pxB);

  const dec = decodePng(pngA);
  assert.equal(dec.width, 2);
  assert.equal(dec.height, 2);
  assert.deepEqual(dec.rgba, pxA);

  const same = comparePngBuffers(pngA, pngA, { tolerance: 0 });
  assert.equal(same.ok, true);
  assert.equal(same.exactBytes, true);
  assert.equal(same.exactPixels, true);
  assert.equal(same.maxChannelDiff, 0);

  const strictDiff = comparePngBuffers(pngA, pngB, { tolerance: 0 });
  assert.equal(strictDiff.ok, false);
  assert.equal(strictDiff.exactPixels, false);
  assert.equal(strictDiff.maxChannelDiff, 3);
  assert.equal(strictDiff.diffPixels, 1);

  const tolDiff = comparePngBuffers(pngA, pngB, { tolerance: 3 });
  assert.equal(tolDiff.ok, true);
  assert.equal(tolDiff.diffPixels, 0);
  assert.equal(tolDiff.exactDiffPixels, 1);
});

// ---- tools/perf/compare.mjs & run.mjs tests ----

test('compareSamples computes median, IQR, deterministic bootstrap CI, and verdicts', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.deepEqual(iqr([1, 2, 3, 4, 5]), { q25: 2, q50: 3, q75: 4, iqr: 2 });

  const ci1 = bootstrapMedianDiff([10, 10.2, 10.4], [7.0, 7.1, 7.2], { iters: 1000, seed: 123 });
  const ci2 = bootstrapMedianDiff([10, 10.2, 10.4], [7.0, 7.1, 7.2], { iters: 1000, seed: 123 });
  assert.deepEqual(ci1, ci2, 'seeded bootstrap CI must be deterministic');

  const faster = compareSamples([10.0, 10.2, 10.4, 10.1], [7.0, 7.1, 7.2, 7.15]);
  assert.equal(faster.verdict, 'FASTER');
  assert.ok(faster.deltaPct < -25);
  assert.ok(faster.ci95Pct[1] < 0);

  const slower = compareSamples([5.0, 5.1, 5.2, 5.05], [6.5, 6.6, 6.7, 6.55]);
  assert.equal(slower.verdict, 'SLOWER');
  assert.ok(slower.deltaPct > 20);
  assert.ok(slower.ci95Pct[0] > 0);

  const same = compareSamples([10.0, 10.5, 11.0, 10.2], [10.1, 10.4, 10.9, 10.3]);
  assert.equal(same.verdict, 'NO DIFFERENCE SEEN');

  const tinyNoise = compareSamples([0.02, 0.02, 0.02], [0.03, 0.03, 0.03]);
  assert.equal(tinyNoise.verdict, 'NO DIFFERENCE SEEN', 'sub-0.05 ms idle noise is not flagged');

  const single = compareSamples([10.0], [5.0]);
  assert.equal(single.verdict, 'NO DIFFERENCE SEEN');
  assert.match(single.note, /insufficient repeats/);
});

test('run.mjs ledger builders and compareLedger compare script, GPU, stages, and ingested reports', () => {
  const baseStamp = {
    timestamp: '2026-12-05T00:00:00Z',
    label: 'base-1f9cc9d4',
    commit: '1f9cc9d4',
    branch: 'main',
    dirty: false,
    machine: { host: 'mini', platform: 'darwin', arch: 'arm64', cpu: 'Apple M4', cores: 10 },
    flags: { opt: null },
    knobs: { q: null },
    notes: null,
  };
  const candStamp = { ...baseStamp, label: 'cand-opt1', commit: 'deadbeef', flags: { opt: 'fastJets:1' } };

  const mkReport = (scriptP50s, gpuP50s, stageP50s) => ({
    schema: 'fn-stepped-cost/v1',
    meta: { html: 'site/index.html', frames: 180, software: false, gpuStage: false },
    runs: scriptP50s.map((s, i) => ({
      id: 'jets-3333-play',
      priority: 1,
      group: 'jets',
      run: i + 1,
      frames: 180,
      script: { mean: s, p50: s, p95: s + 0.3, p99: s + 0.5, max: s + 0.7 },
      gpu: { mean: gpuP50s[i], p50: gpuP50s[i], p95: gpuP50s[i] + 0.2, p99: gpuP50s[i] + 0.3, max: gpuP50s[i] + 0.4 },
      stages: {
        fluidStep: { mean: stageP50s[i], p50: stageP50s[i], p95: stageP50s[i], p99: stageP50s[i], max: stageP50s[i] },
      },
      gls: 2,
      errs: 0,
      hasPerf: true,
    })),
  });

  const baseRecs = buildLedgerRecordsFromStepped(mkReport([4.0, 4.1, 4.2], [6.0, 6.1, 6.2], [2.5, 2.6, 2.7]), baseStamp);
  const candRecs = buildLedgerRecordsFromStepped(mkReport([2.0, 2.1, 2.2], [4.0, 4.1, 4.2], [1.1, 1.2, 1.3]), candStamp);

  const jsonl = [...baseRecs, ...candRecs].map((r) => JSON.stringify(r)).join('\n') + '\n';
  const parsed = parseLedgerLines(jsonl);
  assert.equal(parsed.length, 6);

  const cmp = compareLedger(parsed, { base: '1f9c', cand: 'cand-opt1', scenario: 'jets-3333-play', metric: 'p50' });
  assert.equal(cmp.comparisons.length, 1);
  assert.equal(cmp.counts.faster, 1);
  assert.equal(cmp.comparisons[0].verdict, 'FASTER');
  assert.equal(cmp.comparisons[0].script.verdict, 'FASTER');
  assert.equal(cmp.comparisons[0].gpu.verdict, 'FASTER');
  assert.equal(cmp.comparisons[0].stages.fluidStep.verdict, 'FASTER');

  const text = formatCompareReport(cmp);
  assert.match(text, /jets-3333-play/);
  assert.match(text, /FASTER/);
  assert.match(text, /stage:fluidStep/);

  // Auto-detect ingest for sync-android.mjs and bench-kernels.mjs payloads
  const androidRecs = buildLedgerRecordsFromIngest(
    { ok: true, what: 'play', panelHz: 120, frames: 600, compared: 580, skips: 4, late: 4, lost: 0, seconds: 10, device: 'Pixel 9 Pro XL' },
    baseStamp,
    { scenario: 'jets-3333-play' },
  );
  assert.equal(androidRecs[0].source, 'android');
  assert.equal(androidRecs[0].android.skips, 4);

  const kernelRecs = buildLedgerRecordsFromIngest(
    { runtime: 'bun', results: [{ name: 'jets:3333', coldMs: 3.1, warmMedianMs: 0.42, warmP95Ms: 0.55, checksum: 'abc123' }] },
    baseStamp,
  );
  assert.equal(kernelRecs[0].source, 'kernels');
  assert.equal(kernelRecs[0].script.p50, 0.42);
  assert.equal(kernelRecs[0].meta.checksum, 'abc123');

  const safariRecs = buildLedgerRecordsFromIngest(
    {
      schema: 'fn-bench-safari/v1',
      meta: { browser: 'Safari', browserVersion: '26.6.2', gpuRenderer: 'Apple GPU', mode: 'stepped' },
      runs: [{ id: 'disc-3333-ripples-pan', priority: 2, group: 'pan', run: 1, frames: 180, scriptP50: 0.51, gpuP50: 0.74, sync: { frames: 180, skips: 0 } }],
    },
    candStamp,
  );
  assert.equal(safariRecs.length, 1);
  assert.equal(safariRecs[0].source, 'safari');
  assert.equal(safariRecs[0].script.p50, 0.51);
  assert.equal(safariRecs[0].gpu.p50, 0.74);
  assert.equal(safariRecs[0].machine.browser, 'Safari');
});

test('summarizeValues handles empty and non-finite inputs cleanly', () => {
  assert.deepEqual(summarizeValues([]), { n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 });
  const s = summarizeValues([1, NaN, 5, 3, Infinity]);
  assert.equal(s.n, 3);
  assert.equal(s.p50, 3);
  assert.equal(s.mean, 3);
  assert.equal(s.max, 5);
});
