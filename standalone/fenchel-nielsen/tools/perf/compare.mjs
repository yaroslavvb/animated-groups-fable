#!/usr/bin/env node
// compare.mjs — Statistical comparison of base vs candidate runs in a JSONL perf ledger.
//
// Usage:
//   node tools/perf/compare.mjs --ledger <path> --base <label|sha> --cand <label|sha>
//        [--scenario <id|csv|regex>] [--metric p50|mean|p95|p99|max]
//        [--iters 2000] [--seed 42] [--min-delta-pct 2] [--min-delta-ms 0.05] [--json]
//
// Computes median, IQR (q75 - q25), deterministic bootstrap 95% CI on median delta & % delta
// for script ms, GPU ms, combined script+GPU ms, and every per-stage ms present in the ledger,
// emitting clear verdicts: FASTER / SLOWER / NO DIFFERENCE SEEN.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_LEDGER = '/tmp/fn-perf-ledger.jsonl';

/** Deterministic 32-bit PRNG (Mulberry32) so bootstrap CIs are reproducible across runs. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function median(values) {
  if (!values || !values.length) return 0;
  const s = values.slice().sort((a, b) => a - b);
  const n = s.length;
  return (n & 1) ? s[(n - 1) >> 1] : 0.5 * (s[(n >> 1) - 1] + s[n >> 1]);
}

function quantileSorted(sorted, p) {
  const n = sorted.length;
  if (!n) return 0;
  if (n === 1) return sorted[0];
  const pos = Math.max(0, Math.min(n - 1, p * (n - 1)));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Interquartile range: { q25, q50, q75, iqr }. */
export function iqr(values) {
  if (!values || !values.length) return { q25: 0, q50: 0, q75: 0, iqr: 0 };
  const s = values.slice().sort((a, b) => a - b);
  const q25 = quantileSorted(s, 0.25);
  const q50 = quantileSorted(s, 0.5);
  const q75 = quantileSorted(s, 0.75);
  return { q25, q50, q75, iqr: q75 - q25 };
}

/**
 * Deterministic bootstrap 95% CI on (median(cand) - median(base)) in absolute units and % of base median.
 */
export function bootstrapMedianDiff(baseVals, candVals, { iters = 2000, seed = 42 } = {}) {
  const nb = baseVals.length;
  const nc = candVals.length;
  if (nb === 0 || nc === 0) {
    return { diffLo: 0, diffHi: 0, pctLo: 0, pctHi: 0, iters: 0 };
  }
  const rng = mulberry32(seed);
  const bBuf = new Float64Array(nb);
  const cBuf = new Float64Array(nc);
  const diffs = new Float64Array(iters);
  const pcts = new Float64Array(iters);

  for (let k = 0; k < iters; k++) {
    for (let i = 0; i < nb; i++) bBuf[i] = baseVals[Math.floor(rng() * nb)];
    for (let i = 0; i < nc; i++) cBuf[i] = candVals[Math.floor(rng() * nc)];
    bBuf.sort();
    cBuf.sort();
    const mb = (nb & 1) ? bBuf[(nb - 1) >> 1] : 0.5 * (bBuf[(nb >> 1) - 1] + bBuf[nb >> 1]);
    const mc = (nc & 1) ? cBuf[(nc - 1) >> 1] : 0.5 * (cBuf[(nc >> 1) - 1] + cBuf[nc >> 1]);
    const d = mc - mb;
    diffs[k] = d;
    pcts[k] = Math.abs(mb) > 1e-9 ? (100 * d) / mb : (d === 0 ? 0 : Math.sign(d) * 100);
  }

  diffs.sort();
  pcts.sort();
  return {
    diffLo: quantileSorted(diffs, 0.025),
    diffHi: quantileSorted(diffs, 0.975),
    pctLo: quantileSorted(pcts, 0.025),
    pctHi: quantileSorted(pcts, 0.975),
    iters,
  };
}

/**
 * Compare two numeric sample arrays (lower is better, e.g. ms or skips).
 * Returns median, IQR, deltaMs, deltaPct, bootstrap 95% CI, and verdict:
 *   'FASTER' | 'SLOWER' | 'NO DIFFERENCE SEEN'
 */
export function compareSamples(baseVals, candVals, {
  iters = 2000,
  seed = 42,
  minDeltaPct = 2.0,
  minDeltaMs = 0.05,
} = {}) {
  const b = (baseVals || []).filter(Number.isFinite);
  const c = (candVals || []).filter(Number.isFinite);
  if (!b.length || !c.length) {
    return {
      nBase: b.length,
      nCand: c.length,
      baseMedian: 0,
      baseIqr: 0,
      candMedian: 0,
      candIqr: 0,
      deltaMs: 0,
      deltaPct: 0,
      ci95Ms: [0, 0],
      ci95Pct: [0, 0],
      verdict: 'NO DIFFERENCE SEEN',
      note: 'missing samples',
    };
  }
  const bStat = iqr(b);
  const cStat = iqr(c);
  const deltaMs = cStat.q50 - bStat.q50;
  const deltaPct = Math.abs(bStat.q50) > 1e-9 ? (100 * deltaMs) / bStat.q50 : 0;

  if (b.length < 2 || c.length < 2) {
    return {
      nBase: b.length,
      nCand: c.length,
      baseMedian: bStat.q50,
      baseIqr: bStat.iqr,
      candMedian: cStat.q50,
      candIqr: cStat.iqr,
      deltaMs,
      deltaPct,
      ci95Ms: [deltaMs, deltaMs],
      ci95Pct: [deltaPct, deltaPct],
      verdict: 'NO DIFFERENCE SEEN',
      note: 'insufficient repeats (<2)',
    };
  }

  const boot = bootstrapMedianDiff(b, c, { iters, seed });
  let verdict = 'NO DIFFERENCE SEEN';
  if (boot.diffHi < 0 && deltaPct <= -minDeltaPct && Math.abs(deltaMs) >= minDeltaMs) {
    verdict = 'FASTER';
  } else if (boot.diffLo > 0 && deltaPct >= minDeltaPct && Math.abs(deltaMs) >= minDeltaMs) {
    verdict = 'SLOWER';
  }

  return {
    nBase: b.length,
    nCand: c.length,
    baseMedian: bStat.q50,
    baseIqr: bStat.iqr,
    candMedian: cStat.q50,
    candIqr: cStat.iqr,
    deltaMs,
    deltaPct,
    ci95Ms: [boot.diffLo, boot.diffHi],
    ci95Pct: [boot.pctLo, boot.pctHi],
    verdict,
    note: '',
  };
}

/** Parse JSONL text into an array of ledger records. */
export function parseLedgerLines(text) {
  const out = [];
  const lines = String(text || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      out.push(JSON.parse(line));
    } catch (e) {
      throw new Error(`Invalid JSONL at line ${i + 1}: ${e.message}`);
    }
  }
  return out;
}

/** Read JSONL records from a ledger file path. */
export function readLedger(ledgerPath = DEFAULT_LEDGER) {
  const abs = path.resolve(ledgerPath);
  if (!fs.existsSync(abs)) {
    throw new Error(`Ledger file not found: ${abs}`);
  }
  return parseLedgerLines(fs.readFileSync(abs, 'utf8'));
}

function matchesRef(rec, ref) {
  if (!rec || !ref) return false;
  if (rec.label === ref || rec.commit === ref) return true;
  if (typeof rec.commit === 'string' && rec.commit.length >= 4 && ref.length >= 4) {
    if (rec.commit.startsWith(ref) || ref.startsWith(rec.commit)) return true;
  }
  return false;
}

function matchesScenarioFilter(scenarioId, spec) {
  if (!spec) return true;
  const parts = String(spec).split(',').map((s) => s.trim()).filter(Boolean);
  for (const p of parts) {
    if (scenarioId === p) return true;
    try {
      if (new RegExp(p, 'i').test(scenarioId)) return true;
    } catch { /* literal compare already handled */ }
  }
  return false;
}

function extractStat(obj, metric) {
  if (!obj || typeof obj !== 'object') return NaN;
  const v = obj[metric];
  return Number.isFinite(v) ? v : NaN;
}

function overallVerdict(scriptCmp, gpuCmp, totalCmp) {
  if (totalCmp && totalCmp.verdict !== 'NO DIFFERENCE SEEN') return totalCmp.verdict;
  const sv = scriptCmp ? scriptCmp.verdict : 'NO DIFFERENCE SEEN';
  const gv = gpuCmp ? gpuCmp.verdict : 'NO DIFFERENCE SEEN';
  if (sv === 'SLOWER' && gv !== 'FASTER') return 'SLOWER';
  if (gv === 'SLOWER' && sv !== 'FASTER') return 'SLOWER';
  if (sv === 'FASTER' && gv !== 'SLOWER') return 'FASTER';
  if (gv === 'FASTER' && sv !== 'SLOWER') return 'FASTER';
  return 'NO DIFFERENCE SEEN';
}

/** Compare all matching scenarios between `base` and `cand` across ledger records. */
export function compareLedger(records, {
  base,
  cand,
  scenario = null,
  metric = 'p50',
  iters = 2000,
  seed = 42,
  minDeltaPct = 2.0,
  minDeltaMs = 0.05,
} = {}) {
  if (!base || !cand) {
    throw new Error('compareLedger requires both --base and --cand');
  }
  const baseRecs = records.filter((r) => matchesRef(r, base) && matchesScenarioFilter(r.scenario, scenario));
  const candRecs = records.filter((r) => matchesRef(r, cand) && matchesScenarioFilter(r.scenario, scenario));

  const groupByScenario = (list) => {
    const map = new Map();
    for (const r of list) {
      const k = r.scenario || 'unknown';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    return map;
  };

  const bMap = groupByScenario(baseRecs);
  const cMap = groupByScenario(candRecs);
  const allIds = [...new Set([...bMap.keys(), ...cMap.keys()])];

  const cmpOpts = { iters, seed, minDeltaPct, minDeltaMs };
  const comparisons = [];
  const onlyBase = [];
  const onlyCand = [];

  for (const id of allIds) {
    const bList = bMap.get(id) || [];
    const cList = cMap.get(id) || [];
    if (!bList.length) { onlyCand.push(id); continue; }
    if (!cList.length) { onlyBase.push(id); continue; }

    const source = cList[0].source || bList[0].source || 'stepped';
    const bScript = bList.map((r) => extractStat(r.script, metric)).filter(Number.isFinite);
    const cScript = cList.map((r) => extractStat(r.script, metric)).filter(Number.isFinite);
    const bGpu = bList.map((r) => extractStat(r.gpu, metric)).filter(Number.isFinite);
    const cGpu = cList.map((r) => extractStat(r.gpu, metric)).filter(Number.isFinite);
    const bTotal = bList.map((r) => {
      const s = extractStat(r.script, metric);
      const g = extractStat(r.gpu, metric);
      return Number.isFinite(s) && Number.isFinite(g) ? s + g : NaN;
    }).filter(Number.isFinite);
    const cTotal = cList.map((r) => {
      const s = extractStat(r.script, metric);
      const g = extractStat(r.gpu, metric);
      return Number.isFinite(s) && Number.isFinite(g) ? s + g : NaN;
    }).filter(Number.isFinite);

    const scriptCmp = bScript.length && cScript.length ? compareSamples(bScript, cScript, cmpOpts) : null;
    const gpuCmp = bGpu.length && cGpu.length ? compareSamples(bGpu, cGpu, cmpOpts) : null;
    const totalCmp = bTotal.length && cTotal.length ? compareSamples(bTotal, cTotal, cmpOpts) : null;

    // Android skips comparison if source === 'android'
    let skipsCmp = null;
    if (source === 'android') {
      const bSk = bList.map((r) => r.android && r.android.skips).filter(Number.isFinite);
      const cSk = cList.map((r) => r.android && r.android.skips).filter(Number.isFinite);
      if (bSk.length && cSk.length) {
        skipsCmp = compareSamples(bSk, cSk, { ...cmpOpts, minDeltaMs: 0.5 });
      }
    }

    // Per-stage breakdown
    const stageKeys = new Set();
    for (const r of bList) if (r.stages) for (const k of Object.keys(r.stages)) stageKeys.add(k);
    for (const r of cList) if (r.stages) for (const k of Object.keys(r.stages)) stageKeys.add(k);
    const stages = {};
    for (const st of stageKeys) {
      const bs = bList.map((r) => r.stages && extractStat(r.stages[st], metric)).filter(Number.isFinite);
      const cs = cList.map((r) => r.stages && extractStat(r.stages[st], metric)).filter(Number.isFinite);
      if (bs.length && cs.length) {
        stages[st] = compareSamples(bs, cs, cmpOpts);
      }
    }

    const verdict = source === 'android' && skipsCmp
      ? skipsCmp.verdict
      : overallVerdict(scriptCmp, gpuCmp, totalCmp);

    comparisons.push({
      scenario: id,
      source,
      metric,
      nBase: bList.length,
      nCand: cList.length,
      verdict,
      script: scriptCmp,
      gpu: gpuCmp,
      total: totalCmp,
      skips: skipsCmp,
      stages: Object.keys(stages).length ? stages : null,
    });
  }

  const counts = {
    faster: comparisons.filter((c) => c.verdict === 'FASTER').length,
    slower: comparisons.filter((c) => c.verdict === 'SLOWER').length,
    unchanged: comparisons.filter((c) => c.verdict === 'NO DIFFERENCE SEEN').length,
  };

  return {
    schema: 'fn-perf-compare/v1',
    base,
    cand,
    metric,
    matchedBaseRecords: baseRecs.length,
    matchedCandRecords: candRecs.length,
    counts,
    comparisons,
    onlyBase,
    onlyCand,
  };
}

function f2(x) { return Number.isFinite(x) ? x.toFixed(2) : '-'; }
function fPct(x) { return Number.isFinite(x) ? `${x >= 0 ? '+' : ''}${x.toFixed(1)}%` : '-'; }

function formatMetricLine(name, cmp, unit = 'ms') {
  if (!cmp) return '';
  return (
    `  ${name.padEnd(16)}`
    + ` base ${f2(cmp.baseMedian).padStart(6)} (IQR ${f2(cmp.baseIqr).padStart(5)})`
    + ` -> cand ${f2(cmp.candMedian).padStart(6)} (IQR ${f2(cmp.candIqr).padStart(5)}) ${unit}`
    + ` | ${fPct(cmp.deltaPct).padStart(7)} [95% CI ${fPct(cmp.ci95Pct[0])}, ${fPct(cmp.ci95Pct[1])}]`
    + ` | ${cmp.verdict}${cmp.note ? ` (${cmp.note})` : ''}`
  );
}

export function formatCompareReport(res) {
  const lines = [];
  lines.push(`compare: base="${res.base}" (${res.matchedBaseRecords} rec) vs cand="${res.cand}" (${res.matchedCandRecords} rec) | metric=${res.metric}`);
  lines.push(`summary: ${res.counts.faster} FASTER, ${res.counts.slower} SLOWER, ${res.counts.unchanged} NO DIFFERENCE SEEN`);
  if (!res.comparisons.length) {
    lines.push('  (no overlapping scenarios found)');
  }
  for (const c of res.comparisons) {
    lines.push(`\n${c.scenario} [${c.source}, n=${c.nBase} vs ${c.nCand}] => ${c.verdict}`);
    if (c.script) lines.push(formatMetricLine('script', c.script));
    if (c.gpu) lines.push(formatMetricLine('gpu', c.gpu));
    if (c.total) lines.push(formatMetricLine('script+gpu', c.total));
    if (c.skips) lines.push(formatMetricLine('skips', c.skips, 'sk'));
    if (c.stages) {
      for (const [stName, stCmp] of Object.entries(c.stages)) {
        lines.push(formatMetricLine(`stage:${stName}`, stCmp));
      }
    }
  }
  if (res.onlyBase.length) lines.push(`\nonly in base: ${res.onlyBase.join(', ')}`);
  if (res.onlyCand.length) lines.push(`only in cand: ${res.onlyCand.join(', ')}`);
  return lines.join('\n');
}

function parseCliArgs(argv) {
  const opts = {
    ledger: DEFAULT_LEDGER,
    base: '',
    cand: '',
    scenario: null,
    metric: 'p50',
    iters: 2000,
    seed: 42,
    minDeltaPct: 2.0,
    minDeltaMs: 0.05,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { opts.help = true; continue; }
    if (a === '--json') { opts.json = true; continue; }
    const next = argv[i + 1];
    if (a === '--ledger') { opts.ledger = next; i++; }
    else if (a === '--base') { opts.base = next; i++; }
    else if (a === '--cand') { opts.cand = next; i++; }
    else if (a === '--scenario') { opts.scenario = next; i++; }
    else if (a === '--metric') { opts.metric = next; i++; }
    else if (a === '--iters') { opts.iters = Number(next); i++; }
    else if (a === '--seed') { opts.seed = Number(next); i++; }
    else if (a === '--min-delta-pct') { opts.minDeltaPct = Number(next); i++; }
    else if (a === '--min-delta-ms') { opts.minDeltaMs = Number(next); i++; }
    else throw new Error(`Unknown option: ${a}`);
  }
  return opts;
}

const isMain = (() => {
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help || !opts.base || !opts.cand) {
    console.log(
      'Usage: node tools/perf/compare.mjs --ledger <path> --base <label|sha> --cand <label|sha>\n'
      + '       [--scenario <id|csv|regex>] [--metric p50|mean|p95|p99|max]\n'
      + '       [--iters 2000] [--seed 42] [--min-delta-pct 2] [--min-delta-ms 0.05] [--json]',
    );
    process.exit(opts.help ? 0 : 2);
  }
  const records = readLedger(opts.ledger);
  const res = compareLedger(records, opts);
  if (opts.json) {
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.log(formatCompareReport(res));
  }
  process.exit(0);
}
