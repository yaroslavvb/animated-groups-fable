#!/usr/bin/env node
// report-gen.mjs — Self-contained HTML performance report generator for Fenchel–Nielsen.
//
// Usage:
//   node tools/perf/report-gen.mjs --m5 <json> [--m5-mobile <json>] [--m5-120 <json>]
//                                  [--pixel9 <json>] [--pixel6 <json>] [--notes <json>]
//                                  --out <html-path>

import fs from 'node:fs';
import path from 'node:path';
import { CATEGORIES, HIQ_COMPLAINTS, ALL_SCENARIOS } from './scenarios.mjs';

function parseArgs(argv) {
  const opt = {
    m5: null,
    m5Mobile: null,
    m5120: null,
    pixel9: null,
    pixel6: null,
    notes: null,
    out: null,
    extra: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : null;
    if (k === 'm5') opt.m5 = v;
    else if (k === 'm5-mobile') opt.m5Mobile = v;
    else if (k === 'm5-120') opt.m5120 = v;
    else if (k === 'pixel9') opt.pixel9 = v;
    else if (k === 'pixel6') opt.pixel6 = v;
    else if (k === 'notes') opt.notes = v;
    else if (k === 'out') opt.out = v;
    else if (k === 'extra' && v) opt.extra.push(v);
  }
  if (!opt.out) {
    throw new Error('Missing required --out <html-path>');
  }
  return opt;
}

function loadDataset(filePath, fallbackLabel) {
  if (!filePath) return null;
  const abs = path.resolve(filePath);
  const raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const meta = raw.meta || {};
  const byId = new Map();
  for (const s of raw.scenarios || []) byId.set(s.id, s);
  return {
    key: fallbackLabel,
    label: meta.label || fallbackLabel,
    meta,
    scenarios: raw.scenarios || [],
    byId,
    sourcePath: filePath,
  };
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmtNum = (v, digits = 1) => (Number.isFinite(v) && v > 0 ? v.toFixed(digits) : '—');
const fmtInt = (v) => (Number.isFinite(v) ? String(Math.round(v)) : '—');

function fpsTone(fps, targetHz = 60) {
  if (!(fps > 0)) return 'tone-na';
  const ratio = fps / Math.max(60, targetHz);
  if (ratio >= 0.96 || fps >= 58) return 'tone-good';
  if (fps >= 45) return 'tone-warn';
  if (fps >= 30) return 'tone-poor';
  return 'tone-bad';
}

function targetFpsFor(ds, sc) {
  if (sc && sc.rate === 'native' && sc.hz > 60) return sc.hz;
  if (ds.meta && ds.meta.mode === 'headless-120') return sc && sc.hz ? sc.hz : 120;
  return 60;
}

function buildScenarioList(datasets) {
  const seen = new Set();
  const ordered = [];
  for (const sc of ALL_SCENARIOS) {
    if (datasets.some((d) => d.byId.has(sc.id))) {
      seen.add(sc.id);
      ordered.push(sc);
    }
  }
  for (const d of datasets) {
    for (const sc of d.scenarios) {
      if (!seen.has(sc.id)) {
        seen.add(sc.id);
        ordered.push(sc);
      }
    }
  }
  return ordered;
}

function summarizeDataset(ds) {
  const valid = ds.scenarios.filter((s) => !s.error && s.p99Fps > 0);
  const atTarget = valid.filter((s) => s.p99Fps >= Math.min(58, targetFpsFor(ds, s) * 0.95));
  const totalSkips = valid.reduce((a, s) => a + (s.skips || 0), 0);
  const totalSamples = valid.reduce((a, s) => a + (s.nSamples || 0), 0);
  const sortedP99 = valid.map((s) => s.p99Fps).sort((a, b) => a - b);
  const worstSc = valid.slice().sort((a, b) => a.p99Fps - b.p99Fps)[0] || null;
  const medJs = valid.map((s) => s.jsP50Ms || 0).sort((a, b) => a - b);
  return {
    total: ds.scenarios.length,
    ok: valid.length,
    errors: ds.scenarios.length - valid.length,
    atTarget: atTarget.length,
    minP99Fps: sortedP99.length ? sortedP99[0] : 0,
    medP99Fps: sortedP99.length ? sortedP99[Math.floor(sortedP99.length / 2)] : 0,
    totalSkips,
    totalSamples,
    skipPct: totalSamples ? (100 * totalSkips) / totalSamples : 0,
    worstSc,
    medJsMs: medJs.length ? medJs[Math.floor(medJs.length / 2)] : 0,
  };
}

function renderReport({ datasets, notes, generatedAt, reproCommand }) {
  const scenarios = buildScenarioList(datasets);

  const summaryCards = datasets.map((ds) => {
    const st = summarizeDataset(ds);
    const m = ds.meta || {};
    const hw = m.model || m.cpu || m.runner || '';
    const vp = m.innerWidth && m.innerHeight ? `${m.innerWidth}×${m.innerHeight}@${m.dpr || 1}x` : (m.viewport || '');
    const modeNote = m.activeMode?.fps ? `${Math.round(m.activeMode.fps)} Hz display` : (m.mode || '');
    const gpu = m.gpu ? String(m.gpu).replace(/ANGLE \((.*)\)/, '$1') : '';
    const worstStr = st.worstSc ? `${st.worstSc.id} (${fmtNum(st.worstSc.p99Fps)} fps)` : '—';
    return `
      <div class="card">
        <div class="card-head">
          <h3>${esc(ds.label)}</h3>
          <span class="pill">${st.atTarget}/${st.ok} ≥ 58 fps</span>
        </div>
        <div class="meta-line">${esc([hw, vp, modeNote].filter(Boolean).join(' · '))}</div>
        ${gpu ? `<div class="meta-line muted">${esc(gpu)}</div>` : ''}
        <div class="kpi-grid">
          <div><span class="k-lbl">Min 1% FPS</span><strong class="${fpsTone(st.minP99Fps)}">${fmtNum(st.minP99Fps)}</strong></div>
          <div><span class="k-lbl">Med 1% FPS</span><strong>${fmtNum(st.medP99Fps)}</strong></div>
          <div><span class="k-lbl">Total Skips</span><strong>${st.totalSkips} (${st.skipPct.toFixed(1)}%)</strong></div>
          <div><span class="k-lbl">Med JS/frame</span><strong>${fmtNum(st.medJsMs, 2)} ms</strong></div>
        </div>
        <div class="meta-line worst-line">Worst: <code>${esc(worstStr)}</code></div>
      </div>`;
  }).join('\n');

  // Heatmap table grouped by category
  const catOrder = new Map(CATEGORIES.map((c, i) => [c.id, i]));
  const grouped = new Map();
  for (const sc of scenarios) {
    const k = sc.catId || 'other';
    if (!grouped.has(k)) grouped.set(k, []);
    grouped.get(k).push(sc);
  }
  const sortedCats = [...grouped.keys()].sort((a, b) => (catOrder.get(a) ?? 99) - (catOrder.get(b) ?? 99));

  const heatmapRows = sortedCats.map((catId) => {
    const catMeta = CATEGORIES.find((c) => c.id === catId) || { name: catId, about: '' };
    const list = grouped.get(catId);
    const headerRow = `<tr class="cat-row" data-cat="${esc(catId)}"><td colspan="${2 + datasets.length}"><strong>${esc(catMeta.name)}</strong> <span class="muted">${esc(catMeta.about)}</span></td></tr>`;
    const bodyRows = list.map((sc) => {
      const sample = datasets.map((d) => d.byId.get(sc.id)).find(Boolean) || sc;
      const backend = sample.backend || '—';
      const cells = datasets.map((ds) => {
        const r = ds.byId.get(sc.id);
        if (!r) return '<td class="hm-cell tone-na">—</td>';
        if (r.error) return `<td class="hm-cell tone-bad" title="${esc(r.error)}">ERR</td>`;
        const cls = fpsTone(r.p99Fps, targetFpsFor(ds, r));
        const title = `${ds.label} · ${sc.id}: p99=${r.p99Fps} fps, worst=${r.worstFps} fps, p99Ms=${r.p99Ms} ms, skips=${r.skips}/${r.nSamples} (${r.skipPct}%), js50=${r.jsP50Ms}ms, jsMax=${r.jsMaxMs}ms, hz=${r.hz}/div=${r.div}`;
        return `<td class="hm-cell ${cls}" title="${esc(title)}" data-fps="${r.p99Fps}">
          <div class="hm-main">${fmtNum(r.p99Fps, 1)}</div>
          <div class="hm-sub">w ${fmtNum(r.worstFps, 1)} · ${r.skipPct.toFixed(1)}%</div>
        </td>`;
      }).join('');
      return `<tr class="sc-row" data-cat="${esc(catId)}" data-id="${esc(sc.id)}">
        <td class="sc-name">
          <code>${esc(sc.id)}</code>
          <div class="sc-lbl">${esc(sc.label || '')}</div>
        </td>
        <td class="sc-be"><span class="badge">${esc(backend)}</span></td>
        ${cells}
      </tr>`;
    }).join('\n');
    return headerRow + '\n' + bodyRows;
  }).join('\n');

  // Hi-Q complaint correlation rows
  const hiqRows = HIQ_COMPLAINTS.map((item) => {
    const devCells = datasets.map((ds) => {
      const matches = item.scenarios.map((id) => ds.byId.get(id)).filter((r) => r && !r.error);
      if (!matches.length) return '<td class="hm-cell tone-na">—</td>';
      const minR = matches.slice().sort((a, b) => a.p99Fps - b.p99Fps)[0];
      const cls = fpsTone(minR.p99Fps, targetFpsFor(ds, minR));
      return `<td class="hm-cell ${cls}">
        <div class="hm-main">${fmtNum(minR.p99Fps, 1)} fps</div>
        <div class="hm-sub">${esc(minR.id.replace(/-(chain|commas)-fling$/, ''))} · ${minR.skipPct.toFixed(1)}% sk</div>
      </td>`;
    }).join('');
    return `<tr>
      <td><strong>${esc(item.complaint)}</strong><div class="muted">${item.scenarios.map((s) => `<code>${esc(s)}</code>`).join(' ')}</div></td>
      ${devCells}
      <td class="hyp">${esc(item.hypothesis)}</td>
    </tr>`;
  }).join('\n');

  // Subsystem bottleneck breakdown: collect all rows sorted by jsP95Ms or worst p99Fps
  const primaryDs = datasets[0];
  const bottleneckRows = datasets.flatMap((ds) =>
    ds.scenarios
      .filter((s) => !s.error)
      .map((s) => ({ ds, s }))
  )
    .sort((a, b) => (b.s.jsP95Ms - a.s.jsP95Ms) || (a.s.p99Fps - b.s.p99Fps))
    .slice(0, 40)
    .map(({ ds, s }) => {
      const sub = s.subsystems || {};
      const parts = [
        ['scene', sub.scene?.p95 || 0, '#2563eb'],
        ['paint', sub.paint?.p95 || 0, '#0ea5e9'],
        ['collars', sub.collars?.p95 || 0, '#8b5cf6'],
        ['weave', sub.weave?.p95 || 0, '#ec4899'],
        ['build', sub.build?.p95 || 0, '#f59e0b'],
        ['gl3Mesh', sub.gl3Mesh?.p95 || 0, '#10b981'],
        ['gl3Draw', sub.gl3Draw?.p95 || 0, '#14b8a6'],
        ['gl3Label', sub.gl3Label?.p95 || 0, '#84cc16'],
      ];
      const totalSub = parts.reduce((acc, p) => acc + p[1], 0) || 1;
      const bar = parts
        .filter(([, v]) => v > 0.05)
        .map(([k, v, col]) => `<span style="width:${((100 * v) / Math.max(totalSub, s.jsP95Ms || 1)).toFixed(1)}%;background:${col}" title="${k}: p95=${v.toFixed(2)}ms"></span>`)
        .join('');
      return `<tr>
        <td><span class="badge">${esc(ds.label)}</span></td>
        <td><code>${esc(s.id)}</code></td>
        <td>${esc(s.backend)}</td>
        <td class="${fpsTone(s.p99Fps, targetFpsFor(ds, s))} num">${fmtNum(s.p99Fps)}</td>
        <td class="num">${fmtNum(s.jsP50Ms, 2)} / ${fmtNum(s.jsP95Ms, 2)} / ${fmtNum(s.jsMaxMs, 2)}</td>
        <td class="num">${fmtNum(sub.scene?.p95 || 0, 2)}</td>
        <td class="num">${fmtNum(sub.paint?.p95 || 0, 2)}</td>
        <td class="num">${fmtNum(sub.collars?.p95 || 0, 2)}</td>
        <td class="num">${fmtNum((sub.gl3Mesh?.p95 || 0) + (sub.gl3Draw?.p95 || 0), 2)}</td>
        <td class="num">${fmtInt(sub.cones?.max || 0)}</td>
        <td class="bar-cell"><div class="stack-bar">${bar}</div></td>
      </tr>`;
    }).join('\n');

  // Raw ms & skip stats table
  const rawRows = datasets.flatMap((ds) =>
    ds.scenarios.map((s) => {
      if (s.error) {
        return `<tr><td>${esc(ds.label)}</td><td><code>${esc(s.id)}</code></td><td colspan="10" class="tone-bad">ERROR: ${esc(s.error)}</td></tr>`;
      }
      const gfx = s.gfxinfo ? `${s.gfxinfo.jankyFrames}/${s.gfxinfo.totalFrames} (${s.gfxinfo.p99Ms}ms)` : '—';
      const lt = s.longtasks ? `${s.longtasks.count} (${fmtNum(s.longtasks.maxMs, 1)}ms)` : '—';
      return `<tr>
        <td>${esc(ds.label)}</td>
        <td><code>${esc(s.id)}</code></td>
        <td>${esc(s.backend)}</td>
        <td class="num">${s.hz}/${s.div}</td>
        <td class="num ${fpsTone(s.p99Fps, targetFpsFor(ds, s))}">${fmtNum(s.p99Fps)}</td>
        <td class="num">${fmtNum(s.worstFps)}</td>
        <td class="num">${fmtNum(s.medianFps)}</td>
        <td class="num">${fmtNum(s.p99Ms, 1)} / ${fmtNum(s.worstMs, 1)}</td>
        <td class="num">${s.skips}/${s.nSamples} (${s.skipPct.toFixed(1)}%)</td>
        <td class="num">${fmtNum(s.rafP99Fps)} / ${fmtNum(s.rafWorstMs, 1)}ms</td>
        <td class="num">${lt}</td>
        <td class="num">${esc(gfx)}</td>
      </tr>`;
    })
  ).join('\n');

  const notesHtml = notes
    ? `<section class="panel">
        <h2>Evaluation Notes</h2>
        ${Array.isArray(notes) ? `<ul>${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : `<pre>${esc(JSON.stringify(notes, null, 2))}</pre>`}
      </section>`
    : '';

  const reproList = datasets
    .map((ds) => ds.meta?.command || `node tools/perf/bench-${ds.meta?.runner === 'bench-android' ? 'android' : 'desktop'}.mjs ... # ${ds.label}`)
    .concat([reproCommand]);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fenchel–Nielsen Cross-Device Performance Evaluation</title>
<style>
  :root {
    --bg: #f8fafc; --card: #ffffff; --ink: #0f172a; --muted: #64748b; --line: #e2e8f0;
    --accent: #0f766e; --good-bg: #dcfce7; --good-fg: #166534;
    --warn-bg: #fef3c7; --warn-fg: #92400e; --poor-bg: #ffedd5; --poor-fg: #9a3412;
    --bad-bg: #fee2e2; --bad-fg: #991b1b; --na-bg: #f1f5f9; --na-fg: #64748b;
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--ink); }
  .wrap { max-width: 1440px; margin: 0 auto; padding: 20px 18px 48px; }
  header { margin-bottom: 18px; }
  h1 { margin: 0 0 6px; font-size: 24px; letter-spacing: -0.02em; }
  h2 { margin: 0 0 12px; font-size: 18px; }
  .sub { color: var(--muted); font-size: 13px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin-bottom: 18px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 14px; }
  .card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
  .card-head h3 { margin: 0; font-size: 16px; }
  .pill { font-size: 12px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: #ccfbf1; color: #115e59; }
  .meta-line { font-size: 12px; margin-bottom: 4px; }
  .muted { color: var(--muted); }
  .kpi-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin: 10px 0 8px; }
  .kpi-grid > div { background: var(--bg); border-radius: 6px; padding: 6px 8px; }
  .k-lbl { display: block; font-size: 11px; color: var(--muted); }
  .kpi-grid strong { font-size: 15px; }
  .worst-line { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .panel { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 16px; margin-bottom: 18px; }
  .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
  .toolbar input, .toolbar select { height: 32px; padding: 0 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); font: inherit; }
  .tbl-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 7px 9px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: middle; }
  th { position: sticky; top: 0; background: #f1f5f9; font-weight: 650; white-space: nowrap; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .cat-row td { background: #f8fafc; font-size: 13px; padding-top: 12px; }
  .sc-name code { font-size: 12.5px; font-weight: 600; }
  .sc-lbl { font-size: 11.5px; color: var(--muted); }
  .badge { display: inline-block; padding: 2px 6px; border-radius: 5px; background: #e2e8f0; color: #334155; font-size: 11.5px; font-weight: 600; white-space: nowrap; }
  .hm-cell { text-align: center; border-left: 1px solid #fff; min-width: 92px; }
  .hm-main { font-weight: 700; font-size: 13.5px; font-variant-numeric: tabular-nums; }
  .hm-sub { font-size: 11px; opacity: 0.85; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .tone-good { background: var(--good-bg); color: var(--good-fg); }
  .tone-warn { background: var(--warn-bg); color: var(--warn-fg); }
  .tone-poor { background: var(--poor-bg); color: var(--poor-fg); }
  .tone-bad { background: var(--bad-bg); color: var(--bad-fg); }
  .tone-na { background: var(--na-bg); color: var(--na-fg); }
  .hyp { max-width: 380px; font-size: 12px; color: #334155; }
  .bar-cell { min-width: 140px; }
  .stack-bar { display: flex; height: 10px; width: 100%; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
  .stack-bar span { display: block; height: 100%; }
  .legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: 12px; margin-bottom: 10px; }
  .legend span { display: inline-flex; align-items: center; gap: 4px; }
  .dot { width: 10px; height: 10px; border-radius: 2px; display: inline-block; }
  pre.repro { background: #0f172a; color: #e2e8f0; padding: 12px 14px; border-radius: 8px; overflow-x: auto; font-size: 12px; line-height: 1.5; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  @media (max-width: 720px) {
    .wrap { padding: 12px 10px 36px; }
    h1 { font-size: 20px; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>Fenchel–Nielsen Cross-Device Performance Evaluation</h1>
    <div class="sub">Generated ${esc(generatedAt)} · ${scenarios.length} scenarios across ${datasets.length} device/mode target${datasets.length === 1 ? '' : 's'} · Skip-quantized 1% (p99) FPS</div>
  </header>

  <section class="cards">
    ${summaryCards}
  </section>

  ${notesHtml}

  <section class="panel">
    <h2>1% FPS Heatmap Across Devices</h2>
    <div class="toolbar">
      <input id="flt-text" type="search" placeholder="Filter scenario id, signature, print...">
      <select id="flt-cat">
        <option value="all">All categories</option>
        ${CATEGORIES.filter((c) => grouped.has(c.id)).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
      </select>
    </div>
    <div class="tbl-wrap">
      <table id="hm-table">
        <thead>
          <tr>
            <th>Scenario</th>
            <th>Backend (${esc(primaryDs?.label || 'ref')})</th>
            ${datasets.map((d) => `<th style="text-align:center">${esc(d.label)}<br><small class="muted">1% fps · worst · skip%</small></th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${heatmapRows}
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <h2>Hi-Q Complaint Correlation</h2>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Reported Issue / Hi-Q Note</th>
            ${datasets.map((d) => `<th style="text-align:center">${esc(d.label)}</th>`).join('')}
            <th>Root-Cause Hypothesis</th>
          </tr>
        </thead>
        <tbody>
          ${hiqRows}
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <h2>Subsystem Bottleneck Breakdown (Top 40 by JS p95)</h2>
    <div class="legend">
      <span><i class="dot" style="background:#2563eb"></i>scene</span>
      <span><i class="dot" style="background:#0ea5e9"></i>paint</span>
      <span><i class="dot" style="background:#8b5cf6"></i>collars</span>
      <span><i class="dot" style="background:#ec4899"></i>weave</span>
      <span><i class="dot" style="background:#f59e0b"></i>pane build</span>
      <span><i class="dot" style="background:#10b981"></i>gl3 mesh</span>
      <span><i class="dot" style="background:#14b8a6"></i>gl3 draw</span>
      <span><i class="dot" style="background:#84cc16"></i>gl3 labels</span>
    </div>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Target</th>
            <th>Scenario</th>
            <th>Backend</th>
            <th class="num">1% FPS</th>
            <th class="num">JS p50 / p95 / max (ms)</th>
            <th class="num">scene p95</th>
            <th class="num">paint p95</th>
            <th class="num">collars p95</th>
            <th class="num">gl3 p95</th>
            <th class="num">cones max</th>
            <th>Budget share</th>
          </tr>
        </thead>
        <tbody>
          ${bottleneckRows}
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <h2>Raw Frame Interval &amp; Skip Statistics</h2>
    <div class="tbl-wrap">
      <table>
        <thead>
          <tr>
            <th>Target</th>
            <th>Scenario</th>
            <th>Backend</th>
            <th class="num">hz/div</th>
            <th class="num">1% FPS</th>
            <th class="num">Worst FPS</th>
            <th class="num">Med FPS</th>
            <th class="num">p99 / max (ms)</th>
            <th class="num">Skips (pct)</th>
            <th class="num">rAF 1% / max</th>
            <th class="num">Longtasks</th>
            <th class="num">gfxinfo</th>
          </tr>
        </thead>
        <tbody>
          ${rawRows}
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel">
    <h2>Reproduction Commands</h2>
    <pre class="repro">${esc(reproList.join('\n'))}</pre>
  </section>
</div>
<script>
(() => {
  const txt = document.getElementById('flt-text');
  const cat = document.getElementById('flt-cat');
  const rows = [...document.querySelectorAll('#hm-table tbody tr.sc-row')];
  const cats = [...document.querySelectorAll('#hm-table tbody tr.cat-row')];
  function apply() {
    const q = (txt.value || '').trim().toLowerCase();
    const c = cat.value;
    const visByCat = new Set();
    for (const r of rows) {
      const okCat = c === 'all' || r.dataset.cat === c;
      const okTxt = !q || r.textContent.toLowerCase().includes(q);
      const show = okCat && okTxt;
      r.style.display = show ? '' : 'none';
      if (show) visByCat.add(r.dataset.cat);
    }
    for (const h of cats) h.style.display = visByCat.has(h.dataset.cat) ? '' : 'none';
  }
  txt.addEventListener('input', apply);
  cat.addEventListener('change', apply);
})();
</script>
</body>
</html>`;
}

const opt = parseArgs(process.argv.slice(2));
const datasets = [
  loadDataset(opt.m5, 'm5-desktop'),
  loadDataset(opt.m5Mobile, 'm5-mobile'),
  loadDataset(opt.m5120, 'm5-120hz'),
  loadDataset(opt.pixel9, 'pixel9'),
  loadDataset(opt.pixel6, 'pixel6'),
  ...opt.extra.map((p, idx) => loadDataset(p, `extra-${idx + 1}`)),
].filter(Boolean);

if (!datasets.length) {
  throw new Error('Provide at least one dataset JSON via --m5, --m5-mobile, --m5-120, --pixel9, or --pixel6');
}

const notes = opt.notes ? JSON.parse(fs.readFileSync(path.resolve(opt.notes), 'utf8')) : null;
const reproCommand = `node tools/perf/report-gen.mjs ${process.argv.slice(2).join(' ')}`.trim();
const html = renderReport({
  datasets,
  notes,
  generatedAt: new Date().toISOString(),
  reproCommand,
});

const outPath = path.resolve(opt.out);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html);
console.log(`Generated HTML report (${datasets.length} datasets) at ${outPath}`);
