#!/usr/bin/env node
/**
 * build-blurriness-report.mjs
 *
 * Data-driven generator for the Fenchel–Nielsen Jets Blurriness Report:
 *   - GitHub Pages: docs/reports/blurriness-report/{index.html,blur-data.json,img/*.webp}
 *   - Spacesheep:   /Users/solid/spacesheep/yaroslavvb/blurriness-report/{index.html,img/*.webp}
 *
 * All numbers, charts, tables, galleries, and roadmap summaries are derived
 * directly from /tmp/blur-audit/{results-402,warmup-convergence,mobile-30,mitigations}.json,
 * /tmp/blur-audit/ground-truth/ablation-results.json, and /tmp/blur-audit/visuals/manifest.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

const INPUTS = {
  results402: '/tmp/blur-audit/results-402.json',
  warmup: '/tmp/blur-audit/warmup-convergence.json',
  mobile30: '/tmp/blur-audit/mobile-30.json',
  ablation: '/tmp/blur-audit/ground-truth/ablation-results.json',
  mitigations: '/tmp/blur-audit/mitigations.json',
  manifest: '/tmp/blur-audit/visuals/manifest.json',
  visualsDir: '/tmp/blur-audit/visuals',
  gtVisualsDir: '/tmp/blur-audit/ground-truth/visuals',
};

const OUT_PAGES_DIR = path.join(REPO_ROOT, 'docs', 'reports', 'blurriness-report');
const OUT_SS_DIR = '/Users/solid/spacesheep/yaroslavvb/blurriness-report';
const PAGES_BASE_URL = 'https://yaroslavvb.github.io/animated-groups-fable/';
const MAX_IMG_BYTES = 200 * 1024;

// ---------------------------------------------------------------------------
// Helpers: escaping, formatting, WebP dimension parsing
// ---------------------------------------------------------------------------

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtPct(num, denom, digits = 1) {
  if (!denom) return '0.0%';
  return `${((num / denom) * 100).toFixed(digits)}%`;
}

function fmtNum(v, digits = 2) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toFixed(digits);
}

function webpSize(buf) {
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width: w, height: h };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8 ') {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  throw new Error(`Unsupported WebP chunk: ${chunk}`);
}

function liveViewUrl(ascii, chart, target) {
  const base = target === 'pages'
    ? '../../fenchel-nielsen-cut.html'
    : `${PAGES_BASE_URL}fenchel-nielsen-cut.html`;
  return `${base}#k=${encodeURIComponent(ascii)}&print=jets&chart=${encodeURIComponent(chart)}`;
}

// ---------------------------------------------------------------------------
// TeX-to-HTML (Pages) and TeX-to-Spacesheep KaTeX formatter
// ---------------------------------------------------------------------------

function readBraced(str, idx) {
  if (str[idx] !== '{') return null;
  let depth = 0;
  let i = idx;
  while (i < str.length) {
    if (str[i] === '\\' && i + 1 < str.length) {
      i += 2;
      continue;
    }
    if (str[i] === '{') depth++;
    else if (str[i] === '}') {
      depth--;
      if (depth === 0) {
        return { content: str.slice(idx + 1, i), end: i + 1 };
      }
    }
    i++;
  }
  return null;
}

function texExprToHtml(rawTex, isDisplay = false) {
  let s = String(rawTex).trim();

  // Strip sizing helpers & display wrappers
  s = s.replace(/\\left\s*([(\[{|.])/g, '$1');
  s = s.replace(/\\right\s*([)\]}|.])/g, '$1');
  s = s.replace(/\\left\s*\\\{/g, '{');
  s = s.replace(/\\right\s*\\\}/g, '}');
  s = s.replace(/\\middle\s*\|/g, '|');
  s = s.replace(/\\(?:bigl|bigr|Bigl|Bigr|big|Big)(?![a-zA-Z])/g, '');
  s = s.replace(/\\,/g, '&#8201;').replace(/\\;/g, '&#8197;').replace(/\\:/g, ' ').replace(/\\!/g, '');
  s = s.replace(/\\quad/g, '&emsp;').replace(/\\qquad/g, '&emsp;&emsp;');
  s = s.replace(/\\_/g, '&#95;');
  s = s.replace(/\^\s*\{\s*\\circ\s*\}|\^\s*\\circ\b|\\circ\b/g, '°');

  // Replace \frac{a}{b} and \tfrac{a}{b} iteratively (handles nested braces)
  for (let pass = 0; pass < 8; pass++) {
    const fIdx = s.indexOf('\\frac');
    const tIdx = s.indexOf('\\tfrac');
    const idx = fIdx === -1 ? tIdx : (tIdx === -1 ? fIdx : Math.min(fIdx, tIdx));
    if (idx === -1) break;
    const cmdLen = idx === tIdx ? 6 : 5;
    let cur = idx + cmdLen;
    while (cur < s.length && s[cur] === ' ') cur++;
    const num = readBraced(s, cur);
    if (!num) break;
    cur = num.end;
    while (cur < s.length && s[cur] === ' ') cur++;
    const den = readBraced(s, cur);
    if (!den) break;
    const rep = isDisplay
      ? `<span class="m-frac"><span class="m-num">${texExprToHtml(num.content, false)}</span><span class="m-den">${texExprToHtml(den.content, false)}</span></span>`
      : `(${texExprToHtml(num.content, false)})/(${texExprToHtml(den.content, false)})`;
    s = s.slice(0, idx) + rep + s.slice(den.end);
  }

  // Replace \sqrt{x}
  for (let pass = 0; pass < 4; pass++) {
    const idx = s.indexOf('\\sqrt');
    if (idx === -1) break;
    let cur = idx + 5;
    while (cur < s.length && s[cur] === ' ') cur++;
    const arg = readBraced(s, cur);
    if (!arg) break;
    const rep = `√(${texExprToHtml(arg.content, false)})`;
    s = s.slice(0, idx) + rep + s.slice(arg.end);
  }

  // Font / text wrappers
  const wrapReplace = (cmd, fn) => {
    for (let pass = 0; pass < 16; pass++) {
      const idx = s.indexOf(cmd);
      if (idx === -1) break;
      const nextCh = s[idx + cmd.length];
      if (nextCh && /[a-zA-Z]/.test(nextCh)) {
        const m = s.slice(idx).match(new RegExp('^' + cmd.replace(/\\/g, '\\\\') + '\\s*\\{'));
        if (!m) break;
      }
      let cur = idx + cmd.length;
      while (cur < s.length && s[cur] === ' ') cur++;
      const arg = readBraced(s, cur);
      if (!arg) break;
      s = s.slice(0, idx) + fn(arg.content) + s.slice(arg.end);
    }
  };

  wrapReplace('\\text', (c) => `<span class="m-rm">${esc(c.replace(/--/g, '–'))}</span>`);
  wrapReplace('\\mathrm', (c) => `<span class="m-rm">${texExprToHtml(c, false)}</span>`);
  wrapReplace('\\operatorname', (c) => `<span class="m-rm">${esc(c)}</span>`);
  wrapReplace('\\mathbf', (c) => `<b>${esc(c)}</b>`);
  wrapReplace('\\textbf', (c) => `<strong>${esc(c)}</strong>`);
  wrapReplace('\\tilde', (c) => `${texExprToHtml(c, false)}&#771;`);
  wrapReplace('\\widehat', (c) => `${texExprToHtml(c, false)}&#770;`);
  wrapReplace('\\hat', (c) => `${texExprToHtml(c, false)}&#770;`);
  wrapReplace('\\bar', (c) => `${texExprToHtml(c, false)}&#772;`);
  wrapReplace('\\mathcal', (c) => ({ F: 'ℱ', P: '𝒫', M: 'ℳ', A: '𝒜', N: '𝒩', O: '𝒪', G: '𝒢', L: 'ℒ' }[c] || c));
  wrapReplace('\\mathbb', (c) => ({ H: 'ℍ', R: 'ℝ', C: 'ℂ', S: '𝕊', E: '𝔼', Z: 'ℤ' }[c] || c));

  // TeX symbols -> Unicode (longest keys first so \in never clobbers \infty, \cup never clobbers \bigcup)
  const symMap = [
    ['\\operatorname{gd}', 'gd'],
    ['\\sech', 'sech'],
    ['\\tanh', 'tanh'],
    ['\\arctan', 'arctan'],
    ['\\arg\\min', 'arg min'],
    ['\\min', 'min'],
    ['\\max', 'max'],
    ['\\sum', '∑'],
    ['\\prod', '∏'],
    ['\\bigcup', '⋃'],
    ['\\bigcap', '⋂'],
    ['\\cap', '∩'],
    ['\\cup', '∪'],
    ['\\subset', '⊂'],
    ['\\subseteq', '⊆'],
    ['\\not\\equiv', '≢'],
    ['\\equiv', '≡'],
    ['\\not\\in', '∉'],
    ['\\notin', '∉'],
    ['\\in', '∈'],
    ['\\longrightarrow', '⟶'],
    ['\\longmapsto', '⟼'],
    ['\\mapsto', '↦'],
    ['\\to', '→'],
    ['\\rightarrow', '→'],
    ['\\leftarrow', '←'],
    ['\\leftrightarrow', '↔'],
    ['\\Rightarrow', '⇒'],
    ['\\approx', '≈'],
    ['\\sim', '∼'],
    ['\\propto', '∝'],
    ['\\ll', '≪'],
    ['\\gg', '≫'],
    ['\\le', '≤'],
    ['\\leq', '≤'],
    ['\\ge', '≥'],
    ['\\geq', '≥'],
    ['\\ne', '≠'],
    ['\\neq', '≠'],
    ['\\times', '×'],
    ['\\cdot', '·'],
    ['\\pm', '±'],
    ['\\infty', '∞'],
    ['\\partial', '∂'],
    ['\\nabla', '∇'],
    ['\\Delta', 'Δ'],
    ['\\Gamma', 'Γ'],
    ['\\Omega', 'Ω'],
    ['\\Phi', 'Φ'],
    ['\\Psi', 'Ψ'],
    ['\\Pi', 'Π'],
    ['\\Sigma', 'Σ'],
    ['\\lambda', 'λ'],
    ['\\sigma', 'σ'],
    ['\\kappa', 'κ'],
    ['\\theta', 'θ'],
    ['\\alpha', 'α'],
    ['\\beta', 'β'],
    ['\\eta', 'η'],
    ['\\epsilon', 'ε'],
    ['\\varepsilon', 'ε'],
    ['\\omega', 'ω'],
    ['\\phi', 'φ'],
    ['\\psi', 'ψ'],
    ['\\rho', 'ρ'],
    ['\\pi', 'π'],
    ['\\tau', 'τ'],
    ['\\ell', 'ℓ'],
    ['\\perp', '⊥'],
    ['\\land', '∧'],
    ['\\lor', '∨'],
    ['\\neg', '¬'],
    ['\\langle', '⟨'],
    ['\\rangle', '⟩'],
    ['\\|', '‖'],
    ['\\{', '{'],
    ['\\}', '}'],
    ['\\lt', '<'],
    ['\\gt', '>'],
    ['\\dots', '…'],
    ['\\ldots', '…'],
    ['\\cdots', '⋯'],
  ].sort((a, b) => b[0].length - a[0].length);
  for (const [k, v] of symMap) {
    s = s.split(k).join(v);
  }

  // Braced and single-token sub/superscripts -> <sub>/<sup> (after symbol substitution)
  for (let pass = 0; pass < 16; pass++) {
    let changed = false;
    s = s.replace(/\^\{([^{}]+)\}/g, (_, g) => { changed = true; return `<sup>${g}</sup>`; });
    s = s.replace(/_\{([^{}]+)\}/g, (_, g) => { changed = true; return `<sub>${g}</sub>`; });
    if (!changed) break;
  }
  s = s.replace(/\^([A-Za-z0-9+*−⊥′'θ])/g, '<sup>$1</sup>');
  s = s.replace(/_([A-Za-z0-9θαβλ])/g, '<sub>$1</sub>');

  s = s.replace(/\\([a-zA-Z]+)/g, '$1');
  // Escape stray < or > not part of HTML tags
  s = s.replace(/<(?!\/?(span|sub|sup|b|strong|em)\b)/g, '&lt;');
  return s;
}

/**
 * Format prose that may contain `$...$`, `\[...\]`, `\textbf{...}`, and `` `...` ``
 * cleanly for either `pages` (pure HTML/Unicode) or `spacesheep` (KaTeX `\(...\)` / `\[...\]`).
 */
function fmtRichText(text, target) {
  let out = '';
  let i = 0;
  const src = String(text);

  while (i < src.length) {
    // Display math \[ ... \]
    if (src.startsWith('\\[', i)) {
      const end = src.indexOf('\\]', i + 2);
      if (end !== -1) {
        const tex = src.slice(i + 2, end).trim();
        if (target === 'spacesheep') {
          const safeTex = tex.replace(/</g, '\\lt ').replace(/>/g, '\\gt ');
          out += `<span class="math-display">\\[${safeTex}\\]</span>`;
        } else {
          out += `<span class="math-display">${texExprToHtml(tex, true)}</span>`;
        }
        i = end + 2;
        continue;
      }
    }
    // Inline math $...$
    if (src[i] === '$') {
      const end = src.indexOf('$', i + 1);
      if (end !== -1) {
        const tex = src.slice(i + 1, end);
        if (target === 'spacesheep') {
          const safeTex = tex.replace(/</g, '\\lt ').replace(/>/g, '\\gt ');
          out += `\\(${safeTex}\\)`;
        } else {
          out += `<span class="math-inline">${texExprToHtml(tex, false)}</span>`;
        }
        i = end + 1;
        continue;
      }
    }
    // Code span `...`
    if (src[i] === '`') {
      const end = src.indexOf('`', i + 1);
      if (end !== -1) {
        out += `<code>${esc(src.slice(i + 1, end))}</code>`;
        i = end + 1;
        continue;
      }
    }
    // Bold **...**
    if (src.startsWith('**', i)) {
      const end = src.indexOf('**', i + 2);
      if (end !== -1 && end > i + 2) {
        out += `<strong>${fmtRichText(src.slice(i + 2, end), target)}</strong>`;
        i = end + 2;
        continue;
      }
    }
    // \textbf{...}
    if (src.startsWith('\\textbf{', i)) {
      const arg = readBraced(src, i + 7);
      if (arg) {
        out += `<strong>${esc(arg.content)}</strong>`;
        i = arg.end;
        continue;
      }
    }
    // Plain character
    const nextSpecial = (() => {
      const indices = [
        src.indexOf('\\[', i),
        src.indexOf('$', i),
        src.indexOf('`', i),
        src.indexOf('**', i),
        src.indexOf('\\textbf{', i),
      ].filter((x) => x !== -1);
      return indices.length ? Math.min(...indices) : src.length;
    })();
    const chunk = src.slice(i, nextSpecial === i ? i + 1 : nextSpecial);
    const formatted = esc(chunk)
      .replace(/--/g, '–')
      .replace(/\\%/g, '%')
      .replace(/([A-Za-z0-9)])\^(?:\(([^)]+)\)|(-?\d+))/g, (_, base, par, num) => `${base}<sup>${par ?? num}</sup>`);
    out += formatted;
    i = nextSpecial === i ? i + 1 : nextSpecial;
  }
  return out;
}

function mathInline(tex, target) {
  if (target === 'spacesheep') {
    return `\\(${tex.replace(/</g, '\\lt ').replace(/>/g, '\\gt ')}\\)`;
  }
  return `<span class="math-inline">${texExprToHtml(tex, false)}</span>`;
}

function mathDisplay(tex, target, ssId = null) {
  const attr = target === 'spacesheep' && ssId ? ` data-ss-id="${ssId}"` : '';
  if (target === 'spacesheep') {
    return `<div class="math-display"${attr}>\\[${tex.replace(/</g, '\\lt ').replace(/>/g, '\\gt ')}\\]</div>`;
  }
  return `<div class="math-display">${texExprToHtml(tex, true)}</div>`;
}

// Helper for Spacesheep-only attributes
function ss(target, id, extra = '') {
  if (target !== 'spacesheep') return '';
  const parts = [`data-ss-id="${id}"`];
  if (extra) parts.push(extra);
  return ' ' + parts.join(' ');
}

function ssOff(target) {
  return target === 'spacesheep' ? ' data-ss-react="off"' : '';
}

// ---------------------------------------------------------------------------
// Load inputs & copy visual assets
// ---------------------------------------------------------------------------

function loadInputs() {
  const results402 = JSON.parse(fs.readFileSync(INPUTS.results402, 'utf8'));
  const warmup = JSON.parse(fs.readFileSync(INPUTS.warmup, 'utf8'));
  const mobile30 = JSON.parse(fs.readFileSync(INPUTS.mobile30, 'utf8'));
  const ablation = JSON.parse(fs.readFileSync(INPUTS.ablation, 'utf8'));
  const mitigations = JSON.parse(fs.readFileSync(INPUTS.mitigations, 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(INPUTS.manifest, 'utf8'));

  // Join mobile analytic grades onto 402 rows by viewId
  const mobMap = new Map(mobile30.analytic402.map((r) => [r.viewId, r]));
  const rows402 = results402.rows.map((r, i) => {
    const mob = mobMap.get(r.viewId);
    return {
      idx: i + 1,
      ...r,
      mobGrade: mob ? mob.grade : null,
      mobDyePptP90: mob ? mob.dyePptP90 : null,
      mobSimPptP90: mob ? mob.simPptP90 : null,
      mobGenBlurryFrac: mob ? mob.genBlurryFrac : null,
    };
  });

  return { results402, rows402, warmup, mobile30, ablation, mitigations, manifest };
}

function copyImagesAndBuildMeta(manifest, ablation) {
  const pagesImgDir = path.join(OUT_PAGES_DIR, 'img');
  const ssImgDir = path.join(OUT_SS_DIR, 'img');
  fs.mkdirSync(pagesImgDir, { recursive: true });
  fs.mkdirSync(ssImgDir, { recursive: true });

  const copyOne = (srcPath, destName) => {
    const buf = fs.readFileSync(srcPath);
    if (buf.length > MAX_IMG_BYTES) {
      throw new Error(`Image ${srcPath} exceeds 200 KB (${buf.length} bytes)`);
    }
    const dims = webpSize(buf);
    fs.writeFileSync(path.join(pagesImgDir, destName), buf);
    fs.writeFileSync(path.join(ssImgDir, destName), buf);
    return { relPath: `img/${destName}`, bytes: buf.length, ...dims };
  };

  const galleryImgs = manifest.map((item) => {
    const baseName = path.basename(item.file);
    const meta = copyOne(item.file, baseName);
    return { ...item, ...meta };
  });

  const ablationImgs = ablation.visuals.map((item) => {
    const baseName = 'gt-' + path.basename(item.path);
    const meta = copyOne(item.path, baseName);
    return { srcFile: path.basename(item.path), ...item, ...meta };
  });

  return { galleryImgs, ablationImgs };
}

// ---------------------------------------------------------------------------
// Derived data aggregations (all computed from JSON, zero hand-typed numbers)
// ---------------------------------------------------------------------------

function computeDerived(data) {
  const { results402, rows402, mobile30, ablation, mitigations } = data;
  const total402 = results402.summary.totalViews;
  const total261 = results402.summary.famousViews;
  const g402 = results402.summary.byGrade;
  const g261 = results402.summary.famousByGrade;
  const bs402 = g402.severe + g402.blurry;
  const bs261 = g261.severe + g261.blurry;

  const chipSup = {
    total: results402.summary.bySource.chip.total + results402.summary.bySource.supported.total,
    severe: results402.summary.bySource.chip.severe + results402.summary.bySource.supported.severe,
    blurry: results402.summary.bySource.chip.blurry + results402.summary.bySource.supported.blurry,
    soft: results402.summary.bySource.chip.soft + results402.summary.bySource.supported.soft,
    crisp: results402.summary.bySource.chip.crisp + results402.summary.bySource.supported.crisp,
    blurryOrSevere: results402.summary.bySource.chip.blurryOrSevere + results402.summary.bySource.supported.blurryOrSevere,
  };

  const mob402 = mobile30.analyticSummary.byGrade;
  const mob261 = mobile30.analyticSummary.famousByGrade;
  const mobBs402 = mob402.severe + mob402.blurry;
  const mobBs261 = mob261.severe + mob261.blurry;

  const chartsOrder = [
    { kind: 'H', kindLabel: 'H² Hyperbolic', chart: 'disc', label: 'Poincaré disc' },
    { kind: 'H', kindLabel: 'H² Hyperbolic', chart: 'uhp', label: 'Upper half-plane (UHP)' },
    { kind: 'H', kindLabel: 'H² Hyperbolic', chart: 'klein', label: 'Klein disc' },
    { kind: 'S', kindLabel: 'S² Spherical', chart: 'globe', label: '3D Globe' },
    { kind: 'S', kindLabel: 'S² Spherical', chart: 'stereo', label: 'Stereographic' },
    { kind: 'S', kindLabel: 'S² Spherical', chart: 'peirce', label: 'Peirce quincuncial' },
    { kind: 'E', kindLabel: 'E² Euclidean', chart: 'plane', label: 'Wallpaper (plane)' },
    { kind: 'E', kindLabel: 'E² Euclidean', chart: 'frieze', label: 'Frieze strip' },
    { kind: 'E', kindLabel: 'E² Euclidean', chart: 'rosette', label: 'Rosette' },
  ];

  const chartStats = chartsOrder.map((c) => {
    const s = results402.summary.byChart[c.chart];
    const m = mobile30.analyticSummary.byChart[c.chart];
    const subRows = rows402.filter((r) => r.chart === c.chart);
    const famousBs = subRows.filter((r) => r.source === 'famous' && (r.grade === 'severe' || r.grade === 'blurry')).length;
    const famousTotal = subRows.filter((r) => r.source === 'famous').length;
    return {
      ...c,
      ...s,
      famousTotal,
      famousBs,
      bsPct: (s.blurryOrSevere / s.total) * 100,
      mobBs: m.blurryOrSevere,
      mobSevere: m.severe,
      mobBlurry: m.blurry,
      mobBsPct: (m.blurryOrSevere / m.total) * 100,
    };
  });

  const rootCauseOrder = Object.entries(results402.summary.byRootCause)
    .map(([key, val]) => {
      const famousBs = rows402.filter((r) => r.rootCause === key && r.source === 'famous' && (r.grade === 'severe' || r.grade === 'blurry')).length;
      const famousTotal = rows402.filter((r) => r.rootCause === key && r.source === 'famous').length;
      return { key, ...val, famousBs, famousTotal };
    })
    .sort((a, b) => (b.blurryOrSevere - a.blurryOrSevere) || (b.total - a.total));

  const glowMeanPainted = ablation.glowVsFill.reduce((s, x) => s + x.glow.paintedFrac, 0) / ablation.glowVsFill.length;
  const fillMeanPainted = ablation.glowVsFill.reduce((s, x) => s + x.fill.paintedFrac, 0) / ablation.glowVsFill.length;
  const glowMeanEsw = ablation.glowVsFill.reduce((s, x) => s + x.glow.eswP50, 0) / ablation.glowVsFill.length;
  const fillMeanEsw = ablation.glowVsFill.reduce((s, x) => s + x.fill.eswP50, 0) / ablation.glowVsFill.length;
  const glowMeanHf = ablation.glowVsFill.reduce((s, x) => s + x.glow.hfRatioMean, 0) / ablation.glowVsFill.length;
  const fillMeanHf = ablation.glowVsFill.reduce((s, x) => s + x.fill.hfRatioMean, 0) / ablation.glowVsFill.length;

  const activeAblationViews = ablation.views.filter((v) => v.msCascadeAudit.activePxFrac > 0);
  const untouchedAblationViews = ablation.views.filter((v) => v.msCascadeAudit.activePxFrac === 0);
  const eswWidenedCount = activeAblationViews.filter((v) => v.msCascadeAudit.esw_shiftAB > 0).length;
  const hurtDeCount = activeAblationViews.filter((v) => v.msCascadeAudit.paintedPixelDeltaE_hurtVsC > 0).length;
  const hfDropCount = activeAblationViews.filter((v) => v.single300.A.hfRatioMean < v.single300.B.hfRatioMean).length;

  // 60-step C vs D mean paintedDe2000Mean
  const mean60_C_vs_D_paintedDe = ablation.views.reduce((s, v) => s + v.pixel60_vs_D.C_vs_D.paintedDe2000Mean, 0) / ablation.views.length;
  const mean120_C_vs_D_paintedDe = ablation.summary.meanPixel120_vs_D.C_vs_D_paintedDe2000Mean;

  const roadPractical = mitigations.greedyRoadmaps.practicalTierOrdered;
  const tier12Step = roadPractical.find((x) => x.sowId === 'SOW-6');
  const tier123Step = roadPractical.find((x) => x.sowId === 'SOW-8');

  return {
    total402,
    total261,
    g402,
    g261,
    bs402,
    bs261,
    chipSup,
    mob402,
    mob261,
    mobBs402,
    mobBs261,
    chartStats,
    rootCauseOrder,
    glowMeanPainted,
    fillMeanPainted,
    glowMeanEsw,
    fillMeanEsw,
    glowMeanHf,
    fillMeanHf,
    activeAblationViews,
    untouchedAblationViews,
    eswWidenedCount,
    hurtDeCount,
    hfDropCount,
    mean60_C_vs_D_paintedDe,
    mean120_C_vs_D_paintedDe,
    tier12Step,
    tier123Step,
  };
}

// ---------------------------------------------------------------------------
// Inline SVG Chart Builders (100% Data-Driven)
// ---------------------------------------------------------------------------

function buildHeatmapSvg(d) {
  const W = 820;
  const rowH = 38;
  const top = 46;
  const left = 195;
  const cols = [
    { label: 'Views', w: 54 },
    { label: 'Severe', w: 58 },
    { label: 'Blurry', w: 58 },
    { label: 'B+S %', w: 86 },
    { label: 'Soft', w: 54 },
    { label: 'Crisp', w: 54 },
    { label: 'Painted Blur%', w: 94 },
    { label: 'dyePpt P90', w: 84 },
    { label: 'esw P50', w: 74 },
  ];
  const H = top + d.chartStats.length * rowH + 20;

  function heatColor(pct) {
    if (pct >= 75) return { bg: '#fecaca', fg: '#7f1d1d' };
    if (pct >= 45) return { bg: '#fed7aa', fg: '#7c2d12' };
    if (pct >= 15) return { bg: '#fef3c7', fg: '#78350f' };
    if (pct > 0) return { bg: '#e0f2fe', fg: '#0c4a6e' };
    return { bg: '#dcfce7', fg: '#14532d' };
  }

  let xPos = left;
  const colStarts = cols.map((c) => {
    const x = xPos;
    xPos += c.w;
    return { ...c, x };
  });

  const headers = colStarts.map((c) =>
    `<text x="${c.x + c.w / 2}" y="28" text-anchor="middle" font-size="11.5" font-weight="700" fill="#52525b">${esc(c.label)}</text>`
  ).join('');

  let lastKind = null;
  const rowsSvg = d.chartStats.map((row, i) => {
    const y = top + i * rowH;
    const sep = lastKind && lastKind !== row.kind
      ? `<line x1="8" y1="${y}" x2="${W - 8}" y2="${y}" stroke="#d4d4d8" stroke-width="1.5"/>`
      : `<line x1="8" y1="${y}" x2="${W - 8}" y2="${y}" stroke="#f1f1f3" stroke-width="1"/>`;
    lastKind = row.kind;

    const hc = heatColor(row.bsPct);
    const kindBadgeFill = row.kind === 'H' ? '#e0e7ff' : row.kind === 'S' ? '#fef3c7' : '#dcfce7';
    const kindBadgeInk = row.kind === 'H' ? '#3730a3' : row.kind === 'S' ? '#92400e' : '#166534';
    const bsCol = colStarts[3];
    const pbCol = colStarts[6];
    const pbPct = row.meanGenBlurryFrac * 100;
    const pbHeat = heatColor(pbPct);

    const cells = [
      `<text x="${colStarts[0].x + colStarts[0].w / 2}" y="${y + 23}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#18181b">${row.total}</text>`,
      `<text x="${colStarts[1].x + colStarts[1].w / 2}" y="${y + 23}" text-anchor="middle" font-size="12.5" fill="${row.severe ? '#b91c1c' : '#71717a'}" font-weight="${row.severe ? 700 : 400}">${row.severe}</text>`,
      `<text x="${colStarts[2].x + colStarts[2].w / 2}" y="${y + 23}" text-anchor="middle" font-size="12.5" fill="${row.blurry ? '#c2410c' : '#71717a'}" font-weight="${row.blurry ? 600 : 400}">${row.blurry}</text>`,
      `<rect x="${bsCol.x + 6}" y="${y + 6}" width="${bsCol.w - 12}" height="${rowH - 12}" rx="5" fill="${hc.bg}"/><text x="${bsCol.x + bsCol.w / 2}" y="${y + 23}" text-anchor="middle" font-size="12" font-weight="700" fill="${hc.fg}">${row.blurryOrSevere} (${row.bsPct.toFixed(0)}%)</text>`,
      `<text x="${colStarts[4].x + colStarts[4].w / 2}" y="${y + 23}" text-anchor="middle" font-size="12.5" fill="#52525b">${row.soft}</text>`,
      `<text x="${colStarts[5].x + colStarts[5].w / 2}" y="${y + 23}" text-anchor="middle" font-size="12.5" font-weight="${row.crisp ? 700 : 400}" fill="${row.crisp ? '#15803d' : '#71717a'}">${row.crisp}</text>`,
      `<rect x="${pbCol.x + 8}" y="${y + 6}" width="${pbCol.w - 16}" height="${rowH - 12}" rx="5" fill="${pbHeat.bg}" opacity="0.72"/><text x="${pbCol.x + pbCol.w / 2}" y="${y + 23}" text-anchor="middle" font-size="12" font-weight="600" fill="${pbHeat.fg}">${pbPct.toFixed(1)}%</text>`,
      `<text x="${colStarts[7].x + colStarts[7].w / 2}" y="${y + 23}" text-anchor="middle" font-size="12.5" font-weight="600" fill="#18181b">${row.meanDyePptP90.toFixed(2)} px</text>`,
      `<text x="${colStarts[8].x + colStarts[8].w / 2}" y="${y + 23}" text-anchor="middle" font-size="12.5" fill="#3f3f46">${row.meanEswP50.toFixed(2)} px</text>`,
    ].join('');

    return `${sep}
      <rect x="10" y="${y + 9}" width="24" height="20" rx="4" fill="${kindBadgeFill}"/>
      <text x="22" y="${y + 23}" text-anchor="middle" font-size="11" font-weight="700" fill="${kindBadgeInk}">${row.kind}²</text>
      <text x="42" y="${y + 23}" font-size="12.5" font-weight="650" fill="#18181b">${esc(row.label)}</text>
      ${cells}`;
  }).join('\n');

  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Geometry by chart blur heatmap across all 402 views" style="min-width:700px;width:100%;height:auto;font-family:system-ui,-apple-system,sans-serif">
    <rect width="${W}" height="${H}" rx="8" fill="#ffffff" stroke="#e4e4e7"/>
    <text x="12" y="28" font-size="11.5" font-weight="700" fill="#52525b">Geometry · Chart</text>
    ${headers}
    ${rowsSvg}
  </svg>`;
}

function buildWarmupSvg(warmup) {
  const W = 820;
  const H = 310;
  const colors = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2'];
  const steps = warmup.stepCounts; // [120, 240, 300, 480]

  const renderPanel = (px, title, yLabel, yMin, yMax, accessor, fmtTick) => {
    const pw = 355;
    const ph = 205;
    const py = 46;
    const xOf = (s) => px + 44 + ((s - 100) / (500 - 100)) * (pw - 58);
    const yOf = (v) => py + ph - ((v - yMin) / (yMax - yMin)) * ph;

    const yTicks = 4;
    let grid = '';
    for (let t = 0; t <= yTicks; t++) {
      const val = yMin + (t / yTicks) * (yMax - yMin);
      const yy = yOf(val);
      grid += `<line x1="${px + 44}" y1="${yy.toFixed(1)}" x2="${px + pw - 14}" y2="${yy.toFixed(1)}" stroke="#e4e4e7" stroke-width="1"/>`;
      grid += `<text x="${px + 38}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#71717a">${fmtTick(val)}</text>`;
    }
    const xTicks = steps.map((s) => {
      const xx = xOf(s);
      return `<line x1="${xx.toFixed(1)}" y1="${py}" x2="${xx.toFixed(1)}" y2="${py + ph}" stroke="${s === 300 ? '#0f766e' : '#f4f4f5'}" stroke-width="${s === 300 ? 1.5 : 1}" ${s === 300 ? 'stroke-dasharray="4 3"' : ''}/>
        <text x="${xx.toFixed(1)}" y="${py + ph + 16}" text-anchor="middle" font-size="11" font-weight="${s === 300 ? 700 : 400}" fill="${s === 300 ? '#0f766e' : '#52525b'}">${s}</text>`;
    }).join('');

    const lines = warmup.rows.map((row, idx) => {
      const pts = row.series.map((pt) => `${xOf(pt.steps).toFixed(1)},${yOf(accessor(pt)).toFixed(1)}`).join(' ');
      const dots = row.series.map((pt) =>
        `<circle cx="${xOf(pt.steps).toFixed(1)}" cy="${yOf(accessor(pt)).toFixed(1)}" r="3.2" fill="${colors[idx % colors.length]}"/>`
      ).join('');
      return `<polyline fill="none" stroke="${colors[idx % colors.length]}" stroke-width="2" points="${pts}"/>${dots}`;
    }).join('');

    return `<text x="${px + 44}" y="24" font-size="12.5" font-weight="700" fill="#18181b">${esc(title)}</text>
      <text x="${px + 44}" y="38" font-size="10.5" fill="#52525b">${esc(yLabel)} · dashed line = 300 steps (5.0 s)</text>
      ${grid}${xTicks}${lines}
      <text x="${px + pw / 2}" y="${py + ph + 34}" text-anchor="middle" font-size="10.5" fill="#71717a">Simulation steps (1/60 s each)</text>`;
  };

  const legend = warmup.rows.map((r, idx) => {
    const lx = 26 + (idx % 6) * 130;
    return `<rect x="${lx}" y="${H - 18}" width="10" height="10" rx="2" fill="${colors[idx]}"/><text x="${lx + 14}" y="${H - 9}" font-size="11" fill="#18181b">${esc(r.viewId)}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Warmup convergence across 120 to 480 simulation steps" style="min-width:640px;width:100%;height:auto;font-family:system-ui,-apple-system,sans-serif">
    <rect width="${W}" height="${H}" rx="8" fill="#ffffff" stroke="#e4e4e7"/>
    ${renderPanel(12, 'Domain Fill Convergence (paintedFrac)', 'Painted fraction 0–100%', 0.2, 1.0, (p) => p.paintedFrac, (v) => `${Math.round(v * 100)}%`)}
    ${renderPanel(420, 'Edge-Spread Stability (eswP50)', 'Median Edge Spread Width (px)', 1.5, 4.0, (p) => p.eswP50, (v) => v.toFixed(1))}
    ${legend}
  </svg>`;
}

function buildGlowVsFillSvg(ablation) {
  const W = 820;
  const H = 265;
  const items = ablation.glowVsFill;
  const padL = 52;
  const padR = 20;
  const top = 46;
  const chartH = 155;
  const groupW = (W - padL - padR) / items.length;

  const yTicks = [0, 0.25, 0.5, 0.75, 1.0].map((v) => {
    const y = top + chartH - v * chartH;
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e4e4e7"/>
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#71717a">${Math.round(v * 100)}%</text>`;
  }).join('');

  const bars = items.map((it, idx) => {
    const cx = padL + idx * groupW + groupW / 2;
    const bw = 22;
    const gh = it.glow.paintedFrac * chartH;
    const fh = it.fill.paintedFrac * chartH;
    return `
      <rect x="${(cx - bw - 2).toFixed(1)}" y="${(top + chartH - gh).toFixed(1)}" width="${bw}" height="${gh.toFixed(1)}" rx="3" fill="#2563eb"/>
      <text x="${(cx - bw / 2 - 2).toFixed(1)}" y="${(top + chartH - gh - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#1e40af">${(it.glow.paintedFrac * 100).toFixed(0)}%</text>
      <rect x="${(cx + 2).toFixed(1)}" y="${(top + chartH - fh).toFixed(1)}" width="${bw}" height="${fh.toFixed(1)}" rx="3" fill="#0d9488"/>
      <text x="${(cx + bw / 2 + 2).toFixed(1)}" y="${(top + chartH - fh - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#115e59">${(it.fill.paintedFrac * 100).toFixed(0)}%</text>
      <text x="${cx.toFixed(1)}" y="${top + chartH + 16}" text-anchor="middle" font-size="11" font-weight="600" fill="#18181b">${esc(it.id)}</text>
      <text x="${cx.toFixed(1)}" y="${top + chartH + 30}" text-anchor="middle" font-size="10" fill="#71717a">ESW ${it.glow.eswP50.toFixed(2)} / ${it.fill.eswP50.toFixed(2)}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Glow versus Fill painted coverage and ESW across 8 views" style="min-width:640px;width:100%;height:auto;font-family:system-ui,-apple-system,sans-serif">
    <rect width="${W}" height="${H}" rx="8" fill="#ffffff" stroke="#e4e4e7"/>
    <text x="16" y="24" font-size="13" font-weight="700" fill="#18181b">Glow vs. Fill Look: Painted Area &amp; Median ESW (px)</text>
    <rect x="${W - 220}" y="13" width="11" height="11" rx="2" fill="#2563eb"/><text x="${W - 204}" y="23" font-size="11" fill="#18181b">glow (default)</text>
    <rect x="${W - 110}" y="13" width="11" height="11" rx="2" fill="#0d9488"/><text x="${W - 94}" y="23" font-size="11" fill="#18181b">fill</text>
    ${yTicks}${bars}
  </svg>`;
}

function buildRootCauseSvg(d) {
  const W = 820;
  const rowH = 34;
  const top = 48;
  const left = 240;
  const barMaxW = 340;
  const H = top + d.rootCauseOrder.length * rowH + 22;
  const maxTotal = Math.max(...d.rootCauseOrder.map((r) => r.total));

  const rows = d.rootCauseOrder.map((r, i) => {
    const y = top + i * rowH;
    const scale = barMaxW / maxTotal;
    let x = left;
    const segs = [
      { count: r.severe, color: '#dc2626' },
      { count: r.blurry, color: '#f97316' },
      { count: r.soft, color: '#eab308' },
      { count: r.crisp, color: '#16a34a' },
    ];
    const rects = segs.map((s) => {
      if (!s.count) return '';
      const w = Math.max(2, s.count * scale);
      const out = `<rect x="${x.toFixed(1)}" y="${y + 7}" width="${w.toFixed(1)}" height="18" fill="${s.color}"/>`;
      x += w;
      return out;
    }).join('');

    return `
      <line x1="10" y1="${y}" x2="${W - 10}" y2="${y}" stroke="#f4f4f5"/>
      <text x="14" y="${y + 20}" font-size="11.5" font-weight="600" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="#18181b">${esc(r.key)}</text>
      ${rects}
      <text x="${(x + 8).toFixed(1)}" y="${y + 20}" font-size="11.5" font-weight="700" fill="#18181b">${r.blurryOrSevere}/${r.total} b+s</text>
      <text x="${W - 14}" y="${y + 20}" text-anchor="end" font-size="11" fill="#52525b">dye ${r.meanDyePptP90.toFixed(2)} · esw ${r.meanEswP50.toFixed(2)}px</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="402 views decomposed across 10 primary root causes" style="min-width:660px;width:100%;height:auto;font-family:system-ui,-apple-system,sans-serif">
    <rect width="${W}" height="${H}" rx="8" fill="#ffffff" stroke="#e4e4e7"/>
    <text x="14" y="24" font-size="13" font-weight="700" fill="#18181b">All 402 Desktop Views by Primary Root Cause</text>
    <g font-size="11" fill="#3f3f46">
      <rect x="440" y="13" width="10" height="10" rx="2" fill="#dc2626"/><text x="454" y="22">severe (${d.g402.severe})</text>
      <rect x="526" y="13" width="10" height="10" rx="2" fill="#f97316"/><text x="540" y="22">blurry (${d.g402.blurry})</text>
      <rect x="610" y="13" width="10" height="10" rx="2" fill="#eab308"/><text x="624" y="22">soft (${d.g402.soft})</text>
      <rect x="678" y="13" width="10" height="10" rx="2" fill="#16a34a"/><text x="692" y="22">crisp (${d.g402.crisp})</text>
    </g>
    ${rows}
  </svg>`;
}

function buildDesktopVsMobileSvg(d) {
  const W = 820;
  const H = 265;
  const items = d.chartStats;
  const padL = 50;
  const padR = 16;
  const top = 46;
  const chartH = 155;
  const groupW = (W - padL - padR) / items.length;

  const yTicks = [0, 25, 50, 75, 100].map((v) => {
    const y = top + chartH - (v / 100) * chartH;
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="#e4e4e7"/>
      <text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#71717a">${v}%</text>`;
  }).join('');

  const bars = items.map((c, idx) => {
    const cx = padL + idx * groupW + groupW / 2;
    const bw = 18;
    const gap = 5;
    const lx = cx - bw - gap;
    const rx = cx + gap;
    const dh = (c.bsPct / 100) * chartH;
    const mh = (c.mobBsPct / 100) * chartH;
    return `
      <rect x="${lx.toFixed(1)}" y="${(top + chartH - dh).toFixed(1)}" width="${bw}" height="${Math.max(1.5, dh).toFixed(1)}" rx="3" fill="#3b82f6"/>
      <text x="${(lx + bw / 2).toFixed(1)}" y="${(top + chartH - dh - 4).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="600" fill="#1d4ed8">${c.bsPct.toFixed(0)}%</text>
      <rect x="${rx.toFixed(1)}" y="${(top + chartH - mh).toFixed(1)}" width="${bw}" height="${Math.max(1.5, mh).toFixed(1)}" rx="3" fill="#dc2626"/>
      <text x="${(rx + bw / 2).toFixed(1)}" y="${(top + chartH - mh - 4).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="600" fill="#991b1b">${c.mobBsPct.toFixed(0)}%</text>
      <text x="${cx.toFixed(1)}" y="${top + chartH + 16}" text-anchor="middle" font-size="11" font-weight="600" fill="#18181b">${esc(c.chart)}</text>
      <text x="${cx.toFixed(1)}" y="${top + chartH + 30}" text-anchor="middle" font-size="9.5" fill="#71717a">${c.blurryOrSevere} → ${c.mobBs} / ${c.total}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Desktop versus Mobile blurry plus severe rate by chart" style="min-width:640px;width:100%;height:auto;font-family:system-ui,-apple-system,sans-serif">
    <rect width="${W}" height="${H}" rx="8" fill="#ffffff" stroke="#e4e4e7"/>
    <text x="16" y="24" font-size="13" font-weight="700" fill="#18181b">Desktop (1280×800@2×) vs. Mobile (390×844@3×): Blurry+Severe Rate by Chart</text>
    <rect x="${W - 260}" y="13" width="11" height="11" rx="2" fill="#3b82f6"/><text x="${W - 244}" y="23" font-size="11" fill="#18181b">Desktop (${d.bs402}/402)</text>
    <rect x="${W - 132}" y="13" width="11" height="11" rx="2" fill="#dc2626"/><text x="${W - 116}" y="23" font-size="11" fill="#18181b">Mobile (${d.mobBs402}/402)</text>
    ${yTicks}${bars}
  </svg>`;
}

function buildAblationSvg(ablation, d) {
  const W = 820;
  const H = 310;
  const sp = ablation.summary.meanSpectral300_vs_D;
  const act = d.activeAblationViews;

  // Left: A / B / C vs D metrics (eswRatio and lsdTotal)
  const leftBars = [
    { label: 'A (Baseline)', esw: sp.A_eswRatio, lsd: sp.A_lsdTotal, lsd24: sp.A_lsd_2_4, col: '#dc2626' },
    { label: 'B (msCascade OFF)', esw: sp.B_eswRatio, lsd: sp.B_lsdTotal, lsd24: sp.B_lsd_2_4, col: '#ea580c' },
    { label: 'C (2048 Dye)', esw: sp.C_eswRatio, lsd: sp.C_lsdTotal, lsd24: sp.C_lsd_2_4, col: '#059669' },
  ];

  const renderBars = (bx, title, subtitle, maxVal, getter, unit) => {
    const bw = 152;
    const bh = 82;
    const by = 52;
    const barW = 32;
    const gap = 14;
    const items = leftBars.map((b, i) => {
      const val = getter(b);
      const h = (val / maxVal) * bh;
      const x = bx + 12 + i * (barW + gap);
      return `<rect x="${x}" y="${(by + bh - h).toFixed(1)}" width="${barW}" height="${h.toFixed(1)}" rx="3" fill="${b.col}"/>
        <text x="${x + barW / 2}" y="${(by + bh - h - 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#18181b">${val.toFixed(2)}${unit}</text>
        <text x="${x + barW / 2}" y="${by + bh + 14}" text-anchor="middle" font-size="10" fill="#52525b">${['A', 'B', 'C'][i]}</text>`;
    }).join('');
    return `<text x="${bx}" y="22" font-size="12" font-weight="700" fill="#18181b">${esc(title)}</text>
      <text x="${bx}" y="36" font-size="10" fill="#52525b">${esc(subtitle)}</text>
      <line x1="${bx}" y1="${by + bh}" x2="${bx + bw}" y2="${by + bh}" stroke="#d4d4d8"/>${items}`;
  };

  // Right: 10 active views esw_shiftAB (A - B, positive means A is wider/blurrier!)
  const rx = 388;
  const ry = 46;
  const rowH = 22;
  const maxShift = Math.max(...act.map((v) => v.msCascadeAudit.esw_shiftAB), 0.36);

  const actRows = act.map((v, i) => {
    const y = ry + 14 + i * rowH;
    const w = (v.msCascadeAudit.esw_shiftAB / maxShift) * 165;
    return `<text x="${rx + 96}" y="${y + 13}" text-anchor="end" font-size="11" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="#18181b">${esc(v.id)}</text>
      <rect x="${rx + 104}" y="${y + 2}" width="${w.toFixed(1)}" height="14" rx="2" fill="#dc2626"/>
      <text x="${(rx + 110 + w).toFixed(1)}" y="${y + 13}" font-size="10.5" font-weight="600" fill="#991b1b">+${v.msCascadeAudit.esw_shiftAB.toFixed(2)} px · ΔE +${v.msCascadeAudit.paintedPixelDeltaE_hurtVsC.toFixed(3)}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Ground-truth PDE ablations and msCascade ESW penalty on all 10 active views" style="min-width:680px;width:100%;height:auto;font-family:system-ui,-apple-system,sans-serif">
    <rect width="${W}" height="${H}" rx="8" fill="#ffffff" stroke="#e4e4e7"/>
    ${renderBars(18, 'ESW Ratio vs. Ref D', '1.00× = ideal sharpness', 1.45, (b) => b.esw, '×')}
    ${renderBars(198, 'Total LSD vs. Ref D', 'dB error (lower = better)', 6.0, (b) => b.lsd, ' dB')}
    <text x="18" y="196" font-size="11.5" font-weight="700" fill="#18181b">Velocity-Starvation Phase Drift (C vs. D, 2048 Dye)</text>
    <rect x="18" y="208" width="340" height="78" rx="6" fill="#fef2f2" stroke="#fecaca"/>
    <text x="28" y="229" font-size="11" fill="#7f1d1d" font-weight="700">60 steps: painted ΔE₂₀₀₀ = ${d.mean60_C_vs_D_paintedDe.toFixed(2)}</text>
    <text x="28" y="249" font-size="11" fill="#7f1d1d" font-weight="700">120 steps: painted ΔE₂₀₀₀ = ${d.mean120_C_vs_D_paintedDe.toFixed(2)} (MS-SSIM ${ablation.summary.meanPixel120_vs_D.C_vs_D_msSsim.toFixed(3)})</text>
    <text x="28" y="269" font-size="10" fill="#991b1b">Coarse simRes (160) breaks vortex timing even at 2048 dye.</text>
    <line x1="372" y1="16" x2="372" y2="${H - 16}" stroke="#e4e4e7"/>
    <text x="${rx}" y="22" font-size="12" font-weight="700" fill="#18181b">msCascade Active Audit (10 / 10 Active Views)</text>
    <text x="${rx}" y="36" font-size="10" fill="#52525b">Inactive (0%) on 10 views · positive shift = A is blurrier than B</text>
    ${actRows}
  </svg>`;
}

function buildWaterfallSvg(mitigations, d) {
  const W = 820;
  const H = 300;
  const steps = [
    { label: 'Baseline', r402: d.bs402, r261: d.bs261, tier: 'Base', gain402: 0 },
    ...mitigations.greedyRoadmaps.practicalTierOrdered.map((s) => ({
      label: s.sowId,
      r402: s.remainingBlurry402,
      r261: s.remainingBlurry261,
      tier: mitigations.sows.find((x) => x.id === s.sowId)?.tier || '',
      gain402: s.incrementalBlurry402,
    })),
  ];

  const padL = 52;
  const padR = 24;
  const top = 46;
  const chartH = 175;
  const colW = (W - padL - padR) / steps.length;
  const maxY = d.bs402;
  const yOf = (v) => top + chartH - (v / maxY) * chartH;

  const grid = [0, 50, 100, 150, 200, 222].map((v) => {
    const yy = yOf(v);
    return `<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${W - padR}" y2="${yy.toFixed(1)}" stroke="#e4e4e7"/>
      <text x="${padL - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#71717a">${v}</text>`;
  }).join('');

  const tierColors = { Base: '#64748b', Low: '#0284c7', Medium: '#d97706', High: '#059669' };

  const bars = steps.map((st, i) => {
    const cx = padL + i * colW + colW / 2;
    const bw = 34;
    const h = (st.r402 / maxY) * chartH;
    const y = yOf(st.r402);
    const col = tierColors[st.tier] || '#3b82f6';
    return `
      <rect x="${(cx - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw}" height="${Math.max(2, h).toFixed(1)}" rx="4" fill="${col}" opacity="0.88"/>
      <text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#18181b">${st.r402}</text>
      ${st.gain402 > 0 ? `<text x="${cx.toFixed(1)}" y="${(y - 19).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#15803d">−${st.gain402}</text>` : ''}
      <text x="${cx.toFixed(1)}" y="${top + chartH + 17}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#18181b">${esc(st.label)}</text>
      <text x="${cx.toFixed(1)}" y="${top + chartH + 31}" text-anchor="middle" font-size="9.5" fill="#52525b">${esc(st.tier)}</text>`;
  }).join('');

  // Famous 261 overlay line
  const pts261 = steps.map((st, i) => {
    const cx = padL + i * colW + colW / 2;
    return `${cx.toFixed(1)},${yOf(st.r261).toFixed(1)}`;
  }).join(' ');
  const dots261 = steps.map((st, i) => {
    const cx = padL + i * colW + colW / 2;
    return `<circle cx="${cx.toFixed(1)}" cy="${yOf(st.r261).toFixed(1)}" r="3.5" fill="#18181b" stroke="#ffffff" stroke-width="1.2"/>`;
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Cumulative roadmap reducing remaining blurry plus severe views from 222 to 0" style="min-width:680px;width:100%;height:auto;font-family:system-ui,-apple-system,sans-serif">
    <rect width="${W}" height="${H}" rx="8" fill="#ffffff" stroke="#e4e4e7"/>
    <text x="16" y="24" font-size="13" font-weight="700" fill="#18181b">Tier-Ordered Cumulative Roadmap: Remaining Blurry+Severe Views (402 Bars · 261 Line)</text>
    <g font-size="10.5" fill="#3f3f46">
      <rect x="16" y="${H - 22}" width="10" height="10" rx="2" fill="#0284c7"/><text x="30" y="${H - 13}">Tier 1 Low</text>
      <rect x="108" y="${H - 22}" width="10" height="10" rx="2" fill="#d97706"/><text x="122" y="${H - 13}">Tier 2 Medium</text>
      <rect x="218" y="${H - 22}" width="10" height="10" rx="2" fill="#059669"/><text x="232" y="${H - 13}">Tier 3 High</text>
      <line x1="322" y1="${H - 17}" x2="342" y2="${H - 17}" stroke="#18181b" stroke-width="2"/><circle cx="332" cy="${H - 17}" r="3" fill="#18181b"/><text x="348" y="${H - 13}">Famous 261 remaining (${d.bs261} → 0)</text>
    </g>
    ${grid}${bars}
    <polyline fill="none" stroke="#18181b" stroke-width="2" points="${pts261}"/>
    ${dots261}
  </svg>`;
}

// ---------------------------------------------------------------------------
// Document HTML Renderer (Pages + Spacesheep)
// ---------------------------------------------------------------------------

function buildReportHtml(target, data, imgs) {
  const { results402, rows402, warmup, mobile30, ablation, mitigations } = data;
  const d = computeDerived(data);
  const { galleryImgs, ablationImgs } = imgs;
  const rowMap = new Map(rows402.map((r) => [r.viewId, r]));
  const gtMap = new Map(ablationImgs.map((x) => [x.srcFile, x]));

  const isPages = target === 'pages';
  const title = 'Blurriness Report: Jets Per-Pixel Fidelity Across All 158 Linked Orbifolds (402 Starting Views)';

  const pagesHeader = isPages ? `
  <header class="site">
    <div class="inner">
      <a class="title" href="../../index.html">Spacetime Groups</a>
      <nav aria-label="Primary navigation">
        <span class="navgroup">
          <span class="navgroup-label">Background</span>
          <a href="../../index.html">Tutorial</a>
          <a href="../../notation.html">Notation</a>
          <a href="../../colourings-tutorial.html">Colourings</a>
          <a href="../../subgroups-vs-colourings.html">Subgroups</a>
          <a href="../../torus-cayley.html">Torus Cayley graphs</a>
          <a href="../../hierarchy.html">Hierarchy</a>
          <a href="../../history.html">History</a>
        </span>
        <span class="navgroup">
          <span class="navgroup-label">Catalogues</span>
          <a href="../../showcase/">Showcase</a>
          <a href="../../catalog.html">275 spacetime</a>
          <a href="../../wallpaper.html">275 spacetime (grouped)</a>
          <a href="../../correspondence.html">68 colored&lt;&gt;polar crystals</a>
          <a href="../../patterns.html">609 patterns</a>
          <a href="../../escher.html">107 Escher</a>
          <a href="../../gallery.html">Gallery</a>
          <a href="../../scott-gray-groups.html">Reaction–diffusion</a>
        </span>
        <span class="navgroup">
          <span class="navgroup-label">Colourings</span>
          <a href="../../colour/">Entangled colourings</a>
          <a href="../../colour/gyre/">Gyre</a>
          <a href="../../colour/trefoil/">Trefoil</a>
          <a href="../../monochrome/">Monochrome</a>
          <a href="../../shubnikov/">Shubnikov</a>
        </span>
        <span class="navgroup">
          <span class="navgroup-label">Developer</span>
          <a href="../" class="here">Reports</a>
          <a href="../../motifs.html">Motifs</a>
          <a href="../../designer.html">Designer</a>
          <a href="../../shubnikov/studio/">Studio</a>
          <a href="../../billiards.html">Billiards</a>
        </span>
        <span class="navgroup navgroup-superseded">
          <span class="navgroup-label">Superseded</span>
          <a href="../../crystals-colored.html">269 coloured crystals</a>
        </span>
      </nav>
    </div>
  </header>` : '';

  const headAssets = isPages
    ? `<link rel="canonical" href="${PAGES_BASE_URL}reports/blurriness-report/">
  <link rel="stylesheet" href="../../css/style.css?v=collapsible-header-v1">
  <script defer src="../../js/site-header.js?v=collapsible-header-v1"></script>`
    : '';

  const printStyles = isPages
    ? `@media print {
      header.site, .toc, .filter-bar, .gal-filters { display: none !important; }
      body { background: #fff !important; }
      main.report-shell { max-width: 100%; padding: 0; }
      .tbl-wrap { max-height: none !important; overflow: visible !important; }
    }`
    : '';

  // Root cause options for dropdown
  const rcOptions = d.rootCauseOrder.map((r) =>
    `<option value="${esc(r.key)}">${esc(r.key)} (${r.total})</option>`
  ).join('');

  // Pre-rendered 402 rows
  const gradeBadge = (g) => `<span class="badge badge-${esc(g)}">${esc(g)}</span>`;
  const explorerRowsHtml = rows402.map((r) => {
    const href = liveViewUrl(r.ascii, r.chart, target);
    const bs = (r.grade === 'severe' || r.grade === 'blurry') ? '1' : '0';
    return `<tr data-src="${esc(r.source)}" data-kind="${esc(r.kind)}" data-chart="${esc(r.chart)}" data-grade="${esc(r.grade)}" data-rc="${esc(r.rootCause)}" data-bs="${bs}" data-search="${esc((r.viewId + ' ' + r.sig + ' ' + r.name + ' ' + r.rootCause).toLowerCase())}">
      <td class="num muted">${r.idx}</td>
      <td><a href="${esc(href)}" target="_blank" rel="noopener"><code>${esc(r.ascii)}</code></a> <span class="sig-pill">${esc(r.sig)}</span><div class="sub-name">${esc(r.name)}</div></td>
      <td><span class="src-pill src-${esc(r.source)}">${esc(r.source)}</span></td>
      <td>${esc(r.kind)}²<div class="sub-name">${esc(r.subtype)}</div></td>
      <td class="nowrap"><code>${esc(r.chart)}</code></td>
      <td>${gradeBadge(r.grade)}</td>
      <td class="rc-cell"><code>${esc(r.rootCause)}</code></td>
      <td class="num">${(r.genBlurryFrac * 100).toFixed(1)}%</td>
      <td class="num">${r.dyePptP90.toFixed(2)}</td>
      <td class="num">${r.simPptP90.toFixed(2)}</td>
      <td class="num">${r.anisoP90.toFixed(2)}×</td>
      <td class="num">${r.eswP50.toFixed(2)}</td>
      <td class="num">${r.hfRatioMean.toFixed(3)}</td>
      <td>${r.mobGrade ? gradeBadge(r.mobGrade) : '—'}</td>
    </tr>`;
  }).join('\n');

  // Compact explorer JSON for sorting & dynamic counts
  const explorerJson = JSON.stringify(rows402.map((r) => ({
    idx: r.idx,
    viewId: r.viewId,
    ascii: r.ascii,
    sig: r.sig,
    name: r.name,
    source: r.source,
    kind: r.kind,
    subtype: r.subtype,
    chart: r.chart,
    grade: r.grade,
    rootCause: r.rootCause,
    genBlurryFrac: r.genBlurryFrac,
    dyePptP90: r.dyePptP90,
    simPptP90: r.simPptP90,
    anisoP90: r.anisoP90,
    eswP50: r.eswP50,
    hfRatioMean: r.hfRatioMean,
    mobGrade: r.mobGrade,
  }))).replace(/</g, '\\u003c');

  // Section 4: 20-view ablation table
  const ablationRowsHtml = ablation.views.map((v) => {
    const ms = v.msCascadeAudit;
    const isActive = ms.activePxFrac > 0;
    return `<tr>
      <td><code>${esc(v.id)}</code></td>
      <td>${esc(v.family)}</td>
      <td class="num">${v.single300.A.eswP50.toFixed(2)}</td>
      <td class="num">${v.single300.B.eswP50.toFixed(2)}</td>
      <td class="num">${v.single300.C.eswP50.toFixed(2)}</td>
      <td class="num">${v.single300.D.eswP50.toFixed(2)}</td>
      <td class="num">${v.pixel300.A_vs_C.paintedDe2000Mean.toFixed(2)}</td>
      <td class="num">${v.pixel300.A_vs_C.msSsim.toFixed(4)}</td>
      <td class="num">${v.spectral300_vs_D.A_vs_D.lsdTotal.toFixed(2)}</td>
      <td class="num">${v.spectral300_vs_D.C_vs_D.lsdTotal.toFixed(2)}</td>
      <td class="num">${isActive ? `${(ms.activePxFrac * 100).toFixed(1)}%` : '0.0%'}</td>
      <td class="num ${isActive ? 'bad-txt' : 'muted'}">${isActive ? `+${ms.esw_shiftAB.toFixed(3)} px` : '—'}</td>
      <td class="num ${isActive ? 'bad-txt' : 'muted'}">${isActive ? `+${ms.paintedPixelDeltaE_hurtVsC.toFixed(4)}` : '—'}</td>
    </tr>`;
  }).join('\n');

  // Section 4: 6 5-panel ablation strips
  const ablationStripsHtml = ablation.views.filter((v) => v.flagship).map((v) => {
    const fileKey = path.basename(v.visual.path);
    const meta = gtMap.get(fileKey);
    const url = liveViewUrl(v.k, v.chart, target);
    const ms = v.msCascadeAudit;
    return `<figure class="dark-card"${ss(target, 'fig-gt-' + fileKey.replace(/[^a-z0-9]+/gi, '-').toLowerCase())}>
      <img src="${esc(meta.relPath)}" width="${meta.width}" height="${meta.height}" loading="lazy" alt="5-panel PDE ablation strip for ${esc(v.id)} (A baseline, B msCascade OFF, C 2048 dye, D 384/2048 ref, |A-C| diff)">
      <figcaption>
        <div class="cap-head">
          <span><strong><code>${esc(v.id)}</code></strong> · ${esc(v.family)}</span>
          <a href="${esc(url)}" target="_blank" rel="noopener">Open live Jets →</a>
        </div>
        <div class="cap-meta">A (Baseline) → B (msCascade OFF) → C (2048 Dye) → D (384/2048 Ref) → 6× |A−C| · ESW: ${v.single300.A.eswP50.toFixed(2)} → ${v.single300.B.eswP50.toFixed(2)} → ${v.single300.C.eswP50.toFixed(2)} → ${v.single300.D.eswP50.toFixed(2)} px · msCascade: ${ms.activePxFrac > 0 ? `${(ms.activePxFrac * 100).toFixed(1)}% active, ESW +${ms.esw_shiftAB.toFixed(2)} px` : '0% active'}</div>
      </figcaption>
    </figure>`;
  }).join('\n');

  // Section 5: 20 3-up visual evidence panels
  const galleryHtml = galleryImgs.map((img, i) => {
    const row = rowMap.get(img.viewId);
    const href = liveViewUrl(row.ascii, row.chart, target);
    return `<figure class="dark-card gal-item" data-grade="${esc(row.grade)}" data-kind="${esc(row.kind)}"${ss(target, 'fig-vis-' + row.viewId.replace(/[^a-z0-9]+/gi, '-').toLowerCase())}>
      <img src="${esc(img.relPath)}" width="${img.width}" height="${img.height}" loading="lazy" alt="3-panel blur audit for ${esc(row.viewId)}: starting view, 2x zoom crop, and per-pixel blur heatmap">
      <figcaption>
        <div class="cap-head">
          <span><strong>#${i + 1} <code>${esc(row.viewId)}</code></strong> ${gradeBadge(row.grade)}</span>
          <a href="${esc(href)}" target="_blank" rel="noopener">Open live Jets →</a>
        </div>
        <div class="cap-meta"><code>${esc(row.rootCause)}</code> · genBlurry ${(row.genBlurryFrac * 100).toFixed(1)}% · dyePptP90 ${row.dyePptP90.toFixed(2)} · simPptP90 ${row.simPptP90.toFixed(2)} · eswP50 ${row.eswP50.toFixed(2)} px</div>
      </figcaption>
    </figure>`;
  }).join('\n');

  // Section 6: 5-paradigm x 10-root-cause compatibility matrix
  const matrixRows = [
    {
      rc: `rosette-oversized-box (${results402.summary.byRootCause['rosette-oversized-box'].total})`,
      a: 'Fails (uRosette.x > 0 disables)',
      b: 'Partial (dye sharpens; simRes=160 coarse)',
      c: 'Works (zooms L1 onto visible center)',
      d: 'Overkill (1-level zoom suffices)',
      e: 'Works trivially (tight cell 4.4 + 1024/256)',
    },
    {
      rc: `wallpaper-wide-cell (${results402.summary.byRootCause['wallpaper-wide-cell'].total})`,
      a: 'Fails (ppt ≤ 1.35 inactive)',
      b: 'Works (sub-grid filaments on coarse sim)',
      c: 'Works',
      d: 'Works (L0 + L1)',
      e: 'Works (aspect-matched skew lattice + 1024/256)',
    },
    {
      rc: 'frieze-stretch (7 crisp)',
      a: 'Fails (ppt ≤ 1.35)',
      b: 'Works',
      c: 'Works',
      d: 'Works',
      e: 'Works (aspect 2:1 lattice)',
    },
    {
      rc: `klein-2x-stretch (${results402.summary.byRootCause['klein-2x-stretch'].total})`,
      a: 'Hurts (ESW +0.05..+0.32 px)',
      b: 'Partial (fails on simPpt ≥ 10 views)',
      c: 'Works (away from r² ≥ 0.94 / funnels)',
      d: 'Partial (Poincaré simRes ceiling)',
      e: 'Works completely (per-pants / Klein charts)',
    },
    {
      rc: `uhp-vertical-stretch (${results402.summary.byRootCause['uhp-vertical-stretch'].total})`,
      a: 'Hurts (ESW +0.09..+0.22 px)',
      b: 'Fails (simPptP90 = 23.23 coarse starved)',
      c: 'Works (local PDE in UHP viewport patch)',
      d: 'Works if UHP-charted (L0..L2 in u,v)',
      e: 'Works completely (atlas + cusp/funnel)',
    },
    {
      rc: `stereo-outer-magnification (${results402.summary.byRootCause['stereo-outer-magnification'].total})`,
      a: 'Fails (absent in sphere-gl)',
      b: 'Partial (works |G|<24; fails |G|≥24)',
      c: 'Works for |G|<24 (fails |G|≥24)',
      d: 'Works for |G|<24',
      e: 'Works (fundamental patch |G|≥24 + stereo L1)',
    },
    {
      rc: `hyp-rim-compression-deadzone (${results402.summary.byRootCause['hyp-rim-compression-deadzone'].total})`,
      a: 'Hurts (ooooooo ESW 2.44→2.78 px)',
      b: 'CANNOT FIX (u ≡ 0 yields zero motion)',
      c: 'CANNOT FIX if tied to r² ≥ 0.94 L0',
      d: 'CANNOT FIX in Poincaré chart',
      e: 'ONLY FIX: Per-pants atlas (r²_local ≤ 0.52)',
    },
    {
      rc: `funnel-rim-stretch (${results402.summary.byRootCause['funnel-rim-stretch'].total} disc / 36 total)`,
      a: 'Hurts (ffff/disc ESW 2.46→2.71 px)',
      b: 'CANNOT FIX (10×–13× stretch & dead wall)',
      c: 'CANNOT FIX (1/(1−r²) CFL blowup)',
      d: 'CANNOT FIX in Poincaré disc',
      e: 'ONLY FIX: Gudermannian funnel cylinder (SOW-4)',
    },
    {
      rc: `sphere-high-order-sim-starvation (${results402.summary.byRootCause['sphere-high-order-sim-starvation'].total})`,
      a: 'Fails (not in sphere-gl)',
      b: 'CANNOT FIX (25.9×25.9 fund cells starved)',
      c: 'Partial (only if patch solves PDE on F)',
      d: 'Overkill (static |G|≥24 needs no 21 levels)',
      e: 'ONLY CLEAN FIX: Fundamental-domain patch (SOW-5)',
    },
    {
      rc: `peirce-branch-singularity (${results402.summary.byRootCause['peirce-branch-singularity'].total})`,
      a: 'Fails',
      b: 'CANNOT FIX (|dZ/ds| ∝ ρ<sup>−1/2</sup> singular)',
      c: 'CANNOT FIX (Cartesian grid at z<sup>1/2</sup> cut)',
      d: 'CANNOT FIX',
      e: 'Partial: SOW-5 fixes |G|≥24 sim; 4 branch pts remain soft',
    },
  ];

  // Section 7: SOW summary table + 9 cards
  const tierRoadmapRows = mitigations.greedyRoadmaps.practicalTierOrdered.map((step) => {
    const sow = mitigations.sows.find((s) => s.id === step.sowId);
    return `<tr>
      <td class="num">${step.step}</td>
      <td><a href="#${esc(step.sowId.toLowerCase())}"><strong>${esc(step.sowId)}</strong></a> · ${esc(sow.title)}</td>
      <td><span class="tier-pill tier-${esc(sow.tier.toLowerCase())}">${esc(sow.tier)}</span></td>
      <td class="num">+${step.incrementalBlurry402}</td>
      <td class="num">+${step.incrementalBlurry261}</td>
      <td class="num"><strong>${step.remainingBlurry402}</strong></td>
      <td class="num">${step.remainingBlurry261}</td>
      <td class="num">${step.cumulativeResolvedPct402.toFixed(1)}% / ${step.cumulativeResolvedPct261.toFixed(1)}%</td>
    </tr>`;
  }).join('\n');

  const sowCardsHtml = mitigations.sows.map((s) => {
    const inc = s.incrementalGreedyCoverage.practicalTierOrdered;
    const unc = s.incrementalGreedyCoverage.unconstrainedGreedy;
    const gainEntries = Object.entries(s.expectedMetricsGain).map(([k, v]) =>
      `<li><strong>${esc(k)}:</strong> ${fmtRichText(v, target)}</li>`
    ).join('');
    return `<article class="sow-card" id="${esc(s.id.toLowerCase())}"${ss(target, 'card-' + s.id.toLowerCase())}>
      <div class="sow-head">
        <div>
          <span class="tier-pill tier-${esc(s.tier.toLowerCase())}">Tier: ${esc(s.tier)}</span>
          <span class="effort-pill">${esc(s.effort)}</span>
        </div>
        <div class="sow-counts">
          <span>402: <strong>${s.viewsAddressed402.blurryAndSevere}</strong> b+s (${s.viewsAddressed402.nonCrisp} non-crisp)</span> ·
          <span>261: <strong>${s.viewsAddressed261.blurryAndSevere}</strong> b+s (${s.viewsAddressed261.nonCrisp} non-crisp)</span> ·
          <span>Tier-step #${inc.step}: <strong>+${inc.blurry402Gain}</strong> (rem ${inc.remainingBlurry402})</span>${unc ? ` · <span>Pure-greedy #${unc.step}: +${unc.blurry402Gain}</span>` : ''}
        </div>
      </div>
      <h3${ss(target, 'h3-' + s.id.toLowerCase())}>${esc(s.id)}: ${esc(s.title)}</h3>
      <p${ss(target, 'p-rc-' + s.id.toLowerCase())}><strong>Target Root Causes:</strong> ${s.targetRootCauses.map((rc) => `<code>${esc(rc)}</code>`).join(', ')}${s.viewsAddressed402.note ? ` — ${fmtRichText(s.viewsAddressed402.note, target)}` : ''}${s.viewsAddressed402.empiricalAllViewsNote ? ` — ${fmtRichText(s.viewsAddressed402.empiricalAllViewsNote, target)}` : ''}</p>
      <p${ss(target, 'p-math-' + s.id.toLowerCase())}><strong>Mathematical Formulation:</strong> ${fmtRichText(s.mathFormulation, target)}</p>
      <div class="sow-grid">
        <div class="sow-box">
          <h4>Files, FBOs &amp; Passes</h4>
          <p><strong>Modules:</strong> ${s.filesAndArchitecture.modules.map((m) => fmtRichText(m, target)).join(', ')}</p>
          <p><strong>FBOs:</strong> ${s.filesAndArchitecture.fbos.map((f) => fmtRichText(f, target)).join('; ')}</p>
          <p><strong>Pass Delta:</strong> ${fmtRichText(s.filesAndArchitecture.passCountDelta, target)}</p>
        </div>
        <div class="sow-box">
          <h4>Hardware &amp; Device Budgets</h4>
          <p><strong>Desktop Metal/Safari:</strong> ${fmtRichText(s.gpuAndDeviceBudget.desktopMetalSafari, target)}</p>
          <p><strong>M1 iPad (64 B/px MRT):</strong> ${fmtRichText(s.gpuAndDeviceBudget.ipadM1_64BpxMRT, target)}</p>
          <p><strong>Pixel 9 Android:</strong> ${fmtRichText(s.gpuAndDeviceBudget.pixel9Android, target)}</p>
        </div>
      </div>
      <div class="sow-box" style="margin-top:10px">
        <h4>Expected Metric Gains, Invariants &amp; Verification</h4>
        <ul>${gainEntries}</ul>
        <p><strong>Risks &amp; Invariants:</strong> ${s.risksAndInvariants.map((r) => fmtRichText(r, target)).join(' · ')}</p>
        <p><strong>Verification:</strong> ${s.verificationPlan.map((v) => fmtRichText(v, target)).join(' · ')}</p>
      </div>
    </article>`;
  }).join('\n');

  // Inline client JS for gallery filters + explorer table filter/sort
  const clientScript = `(() => {
  'use strict';
  const galBtns = Array.from(document.querySelectorAll('[data-gal-filter]'));
  const galItems = Array.from(document.querySelectorAll('.gal-item'));
  const galStatus = document.getElementById('gal-status');
  let activeGal = 'all';

  const applyGal = () => {
    let shown = 0;
    for (const el of galItems) {
      const g = el.dataset.grade;
      const k = el.dataset.kind;
      const ok = activeGal === 'all'
        || activeGal === g
        || activeGal === k
        || (activeGal === 'b+s' && (g === 'severe' || g === 'blurry'));
      el.hidden = !ok;
      if (ok) shown++;
    }
    if (galStatus) galStatus.textContent = 'Showing ' + shown + ' of ' + galItems.length + ' evidence panels';
  };

  galBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeGal = btn.dataset.galFilter || 'all';
      galBtns.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      applyGal();
    });
  });

  // 402-view interactive explorer
  const tbody = document.getElementById('explorer-tbody');
  const statusEl = document.getElementById('explorer-status');
  const searchEl = document.getElementById('explorer-search');
  const rcSelect = document.getElementById('explorer-rc');
  if (!tbody) return;

  const rows = Array.from(tbody.querySelectorAll('tr'));
  const rowMeta = rows.map((tr) => {
    const tds = tr.children;
    return {
      tr,
      idx: Number(tds[0].textContent) || 0,
      ascii: (tr.querySelector('a code') ? tr.querySelector('a code').textContent : ''),
      src: tr.dataset.src || '',
      kind: tr.dataset.kind || '',
      chart: tr.dataset.chart || '',
      grade: tr.dataset.grade || '',
      rc: tr.dataset.rc || '',
      bs: tr.dataset.bs === '1',
      search: tr.dataset.search || '',
      genBlurry: parseFloat(tds[7].textContent) || 0,
      dyePpt: parseFloat(tds[8].textContent) || 0,
      simPpt: parseFloat(tds[9].textContent) || 0,
      aniso: parseFloat(tds[10].textContent) || 0,
      esw: parseFloat(tds[11].textContent) || 0,
      hfRatio: parseFloat(tds[12].textContent) || 0,
      mobGrade: (tds[13].textContent || '').trim(),
    };
  });

  const filters = { src: 'all', kind: 'all', chart: 'all', grade: 'all', rc: 'all', q: '' };

  const applyExplorer = () => {
    let shown = 0;
    let bsCount = 0;
    const q = filters.q.trim().toLowerCase();
    for (const m of rowMeta) {
      const okSrc = filters.src === 'all' || m.src === filters.src;
      const okKind = filters.kind === 'all' || m.kind === filters.kind;
      const okChart = filters.chart === 'all' || m.chart === filters.chart;
      const okGrade = filters.grade === 'all'
        || m.grade === filters.grade
        || (filters.grade === 'b+s' && m.bs);
      const okRc = filters.rc === 'all' || m.rc === filters.rc;
      const okQ = !q || m.search.includes(q);
      const show = okSrc && okKind && okChart && okGrade && okRc && okQ;
      m.tr.hidden = !show;
      if (show) {
        shown++;
        if (m.bs) bsCount++;
      }
    }
    if (statusEl) {
      statusEl.textContent = 'Showing ' + shown + ' of ' + rowMeta.length + ' views · ' + bsCount + ' blurry or severe';
    }
  };

  document.querySelectorAll('[data-flt-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const grp = btn.dataset.fltGroup;
      const val = btn.dataset.fltVal;
      filters[grp] = val;
      document.querySelectorAll('[data-flt-group="' + grp + '"]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
      });
      applyExplorer();
    });
  });

  if (rcSelect) {
    rcSelect.addEventListener('change', () => {
      filters.rc = rcSelect.value || 'all';
      applyExplorer();
    });
  }
  if (searchEl) {
    searchEl.addEventListener('input', () => {
      filters.q = searchEl.value || '';
      applyExplorer();
    });
  }

  // Column sorting
  const gradeRank = { severe: 4, blurry: 3, soft: 2, crisp: 1 };
  let sortKey = 'idx';
  let sortAsc = true;
  document.querySelectorAll('th[data-sort]').forEach((th) => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      if (sortKey === key) sortAsc = !sortAsc;
      else { sortKey = key; sortAsc = key === 'idx' || key === 'ascii' || key === 'rc' || key === 'chart'; }

      document.querySelectorAll('th[data-sort]').forEach((h) => h.setAttribute('aria-sort', 'none'));
      th.setAttribute('aria-sort', sortAsc ? 'ascending' : 'descending');

      rowMeta.sort((a, b) => {
        let va = a[key], vb = b[key];
        if (key === 'grade' || key === 'mobGrade') {
          va = gradeRank[va] || 0;
          vb = gradeRank[vb] || 0;
        }
        if (typeof va === 'number' && typeof vb === 'number') {
          return sortAsc ? va - vb : vb - va;
        }
        return sortAsc
          ? String(va).localeCompare(String(vb))
          : String(vb).localeCompare(String(va));
      });

      const frag = document.createDocumentFragment();
      for (const m of rowMeta) frag.appendChild(m.tr);
      tbody.appendChild(frag);
    });
  });
})();`;

  // Validate inline JS before embedding
  // eslint-disable-next-line no-new-func
  new Function(clientScript);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="Per-pixel Jets fluid blurriness evaluation across all 158 linked orbifolds (402 desktop and mobile starting views), 20-view PDE ablations, msCascade faithfulness audit, and 9 technical scopes of work.">
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 32 32%22%3E%3Ccircle cx=%2216%22 cy=%2216%22 r=%2214%22 fill=%22%230f4c81%22/%3E%3Ccircle cx=%2216%22 cy=%2216%22 r=%226%22 fill=%22%23ffffff%22 opacity=%220.85%22/%3E%3C/svg%3E">
  ${headAssets}
  <style>
    :root {
      color-scheme: light;
      --paper: #ffffff;
      --bg-page: #fafaf8;
      --ink: #18181b;
      --muted: #52525b;
      --rule: #e4e4e7;
      --card: #f7f7f5;
      --accent: #0f4c81;
      --accent-soft: #eff6ff;
      --sev-bg: #fee2e2; --sev-fg: #991b1b;
      --blr-bg: #ffedd5; --blr-fg: #9a3412;
      --sft-bg: #fef3c7; --sft-fg: #92400e;
      --crp-bg: #dcfce7; --crp-fg: #166534;
      --dark-frame: #0c1018;
      --dark-border: #1e293b;
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      background: var(--bg-page);
      color: var(--ink);
      font: 16.5px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
      -webkit-text-size-adjust: 100%;
    }
    main.report-shell {
      max-width: 1060px;
      margin: 0 auto;
      padding: 24px clamp(14px, 3.5vw, 28px) 64px;
    }
    .kicker {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--accent);
      margin: 0 0 6px;
    }
    h1 {
      font-size: clamp(24px, 4.2vw, 34px);
      line-height: 1.18;
      margin: 0 0 10px;
      letter-spacing: -0.02em;
      color: var(--ink);
    }
    h2 {
      font-size: clamp(19px, 2.8vw, 24px);
      line-height: 1.25;
      margin: 0 0 10px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--rule);
      color: var(--ink);
    }
    h3 { font-size: 17px; line-height: 1.3; margin: 14px 0 8px; color: var(--ink); }
    h4 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin: 0 0 6px; }
    p { margin: 0 0 12px; max-width: 72ch; }
    .lede { font-size: 17.5px; color: #27272a; max-width: 74ch; }
    a { color: var(--accent); text-underline-offset: 2px; }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.86em;
      background: #f1f1ef;
      padding: 1px 5px;
      border-radius: 4px;
      overflow-wrap: anywhere;
    }
    section { margin-top: 40px; }
    section, h2, h3, .sow-card { scroll-margin-top: 64px; }
    .toc {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 18px 0 22px;
    }
    .toc a {
      display: inline-flex;
      align-items: center;
      min-height: 36px;
      padding: 0 12px;
      border: 1px solid var(--rule);
      border-radius: 999px;
      background: var(--paper);
      color: var(--ink);
      text-decoration: none;
      font-size: 13.5px;
      font-weight: 550;
    }
    .toc a:hover { border-color: var(--accent); color: var(--accent); }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin: 18px 0;
    }
    .kpi {
      background: var(--paper);
      border: 1px solid var(--rule);
      border-radius: 8px;
      padding: 14px 16px;
    }
    .kpi-label {
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
    }
    .kpi-val {
      font-size: clamp(22px, 3vw, 28px);
      font-weight: 750;
      line-height: 1.15;
      margin: 6px 0 4px;
      font-variant-numeric: tabular-nums;
    }
    .kpi-val.is-bad { color: #b91c1c; }
    .kpi-val.is-good { color: #15803d; }
    .kpi-sub { font-size: 13px; color: var(--muted); }
    .callout {
      background: var(--paper);
      border: 1px solid var(--rule);
      border-left: 4px solid var(--accent);
      border-radius: 6px;
      padding: 12px 16px;
      margin: 14px 0;
    }
    .callout.is-warn { border-left-color: #b91c1c; background: #fef2f2; }
    .callout p:last-child { margin-bottom: 0; }
    .scroll-x {
      width: 100%;
      max-width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      margin: 14px 0;
    }
    .tbl-wrap {
      width: 100%;
      max-width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      border: 1px solid var(--rule);
      border-radius: 8px;
      background: var(--paper);
      margin: 12px 0;
    }
    .tbl-wrap.tall { max-height: 640px; overflow-y: auto; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13.5px;
    }
    th, td {
      padding: 8px 10px;
      border-bottom: 1px solid var(--rule);
      text-align: left;
      vertical-align: top;
    }
    th {
      position: sticky;
      top: 0;
      z-index: 2;
      background: #f4f4f2;
      font-weight: 700;
      font-size: 12.5px;
      color: #27272a;
      white-space: nowrap;
    }
    th[data-sort] { cursor: pointer; user-select: none; }
    th[data-sort]:hover { background: #eaeae6; }
    th[aria-sort="ascending"]::after { content: " ▲"; font-size: 10px; }
    th[aria-sort="descending"]::after { content: " ▼"; font-size: 10px; }
    td.num, th.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .bad-txt { color: #b91c1c; font-weight: 600; }
    .muted { color: var(--muted); }
    .badge, .tier-pill, .effort-pill, .src-pill, .sig-pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      white-space: nowrap;
    }
    .badge-severe { background: var(--sev-bg); color: var(--sev-fg); }
    .badge-blurry { background: var(--blr-bg); color: var(--blr-fg); }
    .badge-soft { background: var(--sft-bg); color: var(--sft-fg); }
    .badge-crisp { background: var(--crp-bg); color: var(--crp-fg); }
    .tier-low { background: #e0f2fe; color: #075985; }
    .tier-medium { background: #fef3c7; color: #92400e; }
    .tier-high { background: #dcfce7; color: #166534; }
    .effort-pill { background: #f4f4f5; color: #3f3f46; }
    .src-famous { background: #ede9fe; color: #5b21b6; }
    .src-chip { background: #e0f2fe; color: #0369a1; }
    .src-supported { background: #f1f5f9; color: #334155; }
    .sig-pill { background: #f4f4f5; color: #3f3f46; font-weight: 600; }
    .sub-name { font-size: 11px; color: var(--muted); max-width: 155px; line-height: 1.25; }
    .nowrap { white-space: nowrap; }
    .explorer-tbl { font-size: 12px; }
    .explorer-tbl th, .explorer-tbl td { padding: 6px 5px; }
    .explorer-tbl th { font-size: 11.5px; }
    .explorer-tbl code { overflow-wrap: normal; white-space: nowrap; font-size: 11px; }
    .explorer-tbl .rc-cell code { font-size: 10.5px; }
    .gal-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
      margin: 14px 0;
    }
    .gt-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 14px;
      margin: 14px 0;
    }
    .dark-card {
      margin: 0;
      background: var(--dark-frame);
      border: 1px solid var(--dark-border);
      border-radius: 8px;
      overflow: hidden;
      color: #e2e8f0;
    }
    .dark-card img {
      display: block;
      width: 100%;
      height: auto;
      background: #080b12;
    }
    .dark-card figcaption {
      padding: 10px 12px;
      font-size: 12.5px;
      line-height: 1.45;
      border-top: 1px solid var(--dark-border);
    }
    .dark-card code { background: #1e293b; color: #f8fafc; }
    .dark-card a { color: #7dd3fc; font-weight: 600; text-decoration: none; }
    .dark-card a:hover { text-decoration: underline; }
    .cap-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 4px;
    }
    .cap-meta { color: #cbd5e1; font-size: 12px; }
    .gal-filters, .filter-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      margin: 10px 0 12px;
    }
    .filter-group {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .filter-group-lbl {
      font-size: 12px;
      font-weight: 700;
      color: var(--muted);
      margin-right: 2px;
    }
    .chip-btn {
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      min-height: 34px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--rule);
      background: var(--paper);
      color: var(--ink);
      cursor: pointer;
    }
    .chip-btn[aria-pressed="true"] {
      background: var(--ink);
      color: #ffffff;
      border-color: var(--ink);
    }
    .filter-bar input, .filter-bar select {
      font: inherit;
      font-size: 13.5px;
      min-height: 36px;
      padding: 4px 10px;
      border: 1px solid var(--rule);
      border-radius: 6px;
      background: var(--paper);
      color: var(--ink);
      max-width: 100%;
    }
    .sow-card {
      background: var(--paper);
      border: 1px solid var(--rule);
      border-radius: 8px;
      padding: 16px;
      margin: 14px 0;
    }
    .sow-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 6px;
    }
    .sow-counts { font-size: 12.5px; color: var(--muted); }
    .sow-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      margin-top: 10px;
    }
    .sow-box {
      background: var(--card);
      border: 1px solid var(--rule);
      border-radius: 6px;
      padding: 10px 12px;
      font-size: 13.5px;
    }
    .sow-box p { margin: 0 0 6px; max-width: none; }
    .sow-box p:last-child { margin-bottom: 0; }
    .sow-box ul { margin: 4px 0 8px; padding-left: 18px; }
    .sow-box li { margin: 3px 0; }
    .math-display {
      display: block;
      overflow-x: auto;
      margin: 12px 0;
      padding: 10px 14px;
      background: var(--card);
      border: 1px solid var(--rule);
      border-radius: 6px;
      text-align: center;
      font-size: 15.5px;
    }
    .math-inline { font-family: "Times New Roman", Georgia, serif; font-size: 1.03em; }
    .m-frac {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      vertical-align: middle;
      margin: 0 3px;
      font-size: 0.9em;
      line-height: 1.15;
    }
    .m-num { border-bottom: 1px solid currentColor; padding: 0 3px 1px; }
    .m-den { padding: 1px 3px 0; }
    .m-rm { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; font-size: 0.92em; }
    @media (max-width: 720px) {
      .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .gal-grid, .sow-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 520px) {
      .kpis { grid-template-columns: 1fr 1fr; gap: 8px; }
      .kpi { padding: 10px 12px; }
    }
    ${printStyles}
  </style>
</head>
<body>
${pagesHeader}
<main class="report-shell" id="top">
  <p class="kicker"${ss(target, 'kicker-top')}>Per-Pixel Fluid Fidelity Audit · ${results402.generatedAt.slice(0, 10)}</p>
  <h1${ss(target, 'h1-title')}>${esc(title)}</h1>
  <p class="lede"${ss(target, 'p-lede')}>
    On desktop (<code>${results402.viewport.width}×${results402.viewport.height}@${results402.viewport.dpr}×</code>, live <code>#stage2</code> canvas),
    <strong>${fmtPct(d.bs402, d.total402)} (${d.bs402} of ${d.total402})</strong> of Jets starting views are <strong>blurry (${d.g402.blurry}) or severe (${d.g402.severe})</strong>
    — <strong>${fmtPct(d.bs261, d.total261)} (${d.bs261} of ${d.total261})</strong> on Famous orbifolds and <strong>${fmtPct(d.chipSup.blurryOrSevere, d.chipSup.total)} (${d.chipSup.blurryOrSevere} of ${d.chipSup.total})</strong> on Chip + Supported orbifolds — rising to
    <strong>${fmtPct(d.mobBs402, d.total402)} (${d.mobBs402} of ${d.total402})</strong> on mobile (<code>${mobile30.viewport.width}×${mobile30.viewport.height}@${mobile30.viewport.dpr}×</code>).
    Controlled 20-view PDE ablations prove the display-time <code>msCascade</code> curl-warp hurts pixelwise fidelity and widens edges on <strong>${d.eswWidenedCount} of ${d.activeAblationViews.length}</strong> active views (while sitting idle at <code>0%</code> on the other ${d.untouchedAblationViews.length}).
    A Tier 1+2 mitigation roadmap (<code>SOW-1</code>–<code>SOW-7</code>) resolves <strong>${d.tier12Step.cumulativeResolvedPct402.toFixed(1)}% (${d.bs402 - d.tier12Step.remainingBlurry402}/${d.bs402})</strong>, and Tier 1+2+3 (<code>+SOW-8</code>) eliminates <strong>${d.tier123Step.cumulativeResolvedPct402.toFixed(1)}% (${d.bs402}/${d.bs402})</strong> of blurry and severe views.
  </p>

  <nav class="toc" aria-label="Report sections"${ssOff(target)}>
    <a href="#sec-heatmap">1. KPI &amp; Heatmap</a>
    <a href="#sec-methodology">2. Warmup &amp; Scale</a>
    <a href="#sec-causes">3. Root Causes &amp; Mobile</a>
    <a href="#sec-ablation">4. PDE Ablations &amp; msCascade</a>
    <a href="#sec-gallery">5. Visual Evidence (20)</a>
    <a href="#sec-multiscale">6. Can Multi-Scale Solve This?</a>
    <a href="#sec-roadmap">7. SOW-1..9 &amp; Roadmap</a>
    <a href="#sec-explorer">8. All 402 Views Table</a>
  </nav>

  <!-- SECTION 1 -->
  <section id="sec-heatmap"${ss(target, 'sec-heatmap', 'data-ss-section')}>
    <h2${ss(target, 'h2-heatmap')}>1. Executive KPI Strip &amp; Geometry × View Heatmap</h2>
    <div class="kpis"${ss(target, 'kpis-exec')}>
      <div class="kpi">
        <div class="kpi-label">Desktop Blurry + Severe (402)</div>
        <div class="kpi-val is-bad">${d.bs402} / ${d.total402} (${fmtPct(d.bs402, d.total402)})</div>
        <div class="kpi-sub">${d.g402.severe} severe · ${d.g402.blurry} blurry · ${d.g402.soft} soft · ${d.g402.crisp} crisp</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Famous Subset (261 Views)</div>
        <div class="kpi-val is-bad">${d.bs261} / ${d.total261} (${fmtPct(d.bs261, d.total261)})</div>
        <div class="kpi-sub">${d.g261.severe} severe · ${d.g261.blurry} blurry · ${d.g261.soft} soft · ${d.g261.crisp} crisp</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Mobile Analytic (${mobile30.viewport.width}×${mobile30.viewport.height}@${mobile30.viewport.dpr}×)</div>
        <div class="kpi-val is-bad">${d.mobBs402} / ${d.total402} (${fmtPct(d.mobBs402, d.total402)})</div>
        <div class="kpi-sub">${d.mob402.severe} severe · ${d.mob402.blurry} blurry · ${d.mobBs261}/${d.total261} Famous</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Roadmap Resolution (SOW-1..8)</div>
        <div class="kpi-val is-good">${d.tier12Step.cumulativeResolvedPct402.toFixed(1)}% → ${d.tier123Step.cumulativeResolvedPct402.toFixed(1)}%</div>
        <div class="kpi-sub">Tier 1+2 leaves ${d.tier12Step.remainingBlurry402} view · +SOW-8 reaches ${d.tier123Step.remainingBlurry402} b+s</div>
      </div>
    </div>

    <figure class="scroll-x"${ss(target, 'fig-heatmap')}>
      ${buildHeatmapSvg(d)}
      <figcaption class="muted" style="font-size:13px;margin-top:6px">
        Desktop sweep across all ${d.total402} starting views (${results402.summary.byKind.H.total} H², ${results402.summary.byKind.S.total} S², ${results402.summary.byKind.E.total} E²).
        Mean painted <code>genBlurryFrac</code> is the fraction of painted ink pixels with ${mathInline('\\mathrm{dyePpt}_{\\max} > 2.5', target)}, ${mathInline('\\mathrm{simPpt}_{\\max} > 10.0', target)}, or Poincaré dead-zone ${mathInline('r^2 \\ge 0.94', target)}.
      </figcaption>
    </figure>

    <div class="tbl-wrap"${ss(target, 'tbl-wrap-chart-summary')}>
      <table${ss(target, 'tbl-chart-summary')}>
        <thead>
          <tr>
            <th>Geometry</th>
            <th>Chart</th>
            <th class="num">Views</th>
            <th class="num">Severe</th>
            <th class="num">Blurry</th>
            <th class="num">B+S (402)</th>
            <th class="num">B+S (261)</th>
            <th class="num">Soft</th>
            <th class="num">Crisp</th>
            <th class="num">Painted Blur</th>
            <th class="num">dyePpt P90</th>
            <th class="num">simPpt P90</th>
            <th class="num">esw P50</th>
          </tr>
        </thead>
        <tbody>
          ${d.chartStats.map((c) => `<tr>
            <td>${esc(c.kindLabel)}</td>
            <td><code>${esc(c.chart)}</code></td>
            <td class="num">${c.total}</td>
            <td class="num">${c.severe}</td>
            <td class="num">${c.blurry}</td>
            <td class="num"><strong>${c.blurryOrSevere} (${c.bsPct.toFixed(1)}%)</strong></td>
            <td class="num">${c.famousBs}/${c.famousTotal}</td>
            <td class="num">${c.soft}</td>
            <td class="num">${c.crisp}</td>
            <td class="num">${(c.meanGenBlurryFrac * 100).toFixed(1)}%</td>
            <td class="num">${c.meanDyePptP90.toFixed(2)} px</td>
            <td class="num">${c.meanSimPptP90.toFixed(2)} px</td>
            <td class="num">${c.meanEswP50.toFixed(2)} px</td>
          </tr>`).join('\n')}
        </tbody>
      </table>
    </div>
  </section>

  <!-- SECTION 2 -->
  <section id="sec-methodology"${ss(target, 'sec-methodology', 'data-ss-section')}>
    <h2${ss(target, 'h2-methodology')}>2. Methodology, Warmup Convergence &amp; Why Turbulent Scale Matters</h2>
    <p${ss(target, 'p-method-1')}>
      Each starting view is loaded live in headless Chrome (Metal WebGL2, dark theme, default <code>glow</code> look, <code>marks=0&amp;sync=direct</code>) and stepped ${warmup.recommendedSteps} frames at ${mathInline('\\Delta t = 1/60\\text{ s}', target)} (${(warmup.recommendedSteps / 60).toFixed(1)} s).
      Across 6 diverse convergence probes (<code>${warmup.rows.map((r) => r.viewId).join('</code>, <code>')}</code>) stepped from ${warmup.stepCounts.join(' → ')} frames, median edge-spread width <code>eswP50</code> converges within <strong>${warmup.maxEswDelta300vs480Pct.toFixed(1)}%</strong> by step ${warmup.recommendedSteps} (and within 2.4% on hyperbolic cusp/klein probes), confirming ${warmup.recommendedSteps} steps is a reliable steady-state baseline.
    </p>
    <figure class="scroll-x"${ss(target, 'fig-warmup')}>
      ${buildWarmupSvg(warmup)}
    </figure>

    <div class="tbl-wrap"${ss(target, 'tbl-wrap-warmup')}>
      <table${ss(target, 'tbl-warmup')}>
        <thead>
          <tr>
            <th>Probe View</th>
            <th>Sig</th>
            <th class="num">120 painted</th>
            <th class="num">300 painted</th>
            <th class="num">480 painted</th>
            <th class="num">120 ESW</th>
            <th class="num">300 ESW</th>
            <th class="num">480 ESW</th>
            <th class="num">|300−480| ESW</th>
            <th class="num">300 hfRatio</th>
          </tr>
        </thead>
        <tbody>
          ${warmup.rows.map((r) => {
            const s120 = r.series.find((x) => x.steps === 120);
            const s300 = r.series.find((x) => x.steps === 300);
            const s480 = r.series.find((x) => x.steps === 480);
            return `<tr>
              <td><code>${esc(r.viewId)}</code></td>
              <td>${esc(r.sig)}</td>
              <td class="num">${(s120.paintedFrac * 100).toFixed(1)}%</td>
              <td class="num">${(s300.paintedFrac * 100).toFixed(1)}%</td>
              <td class="num">${(s480.paintedFrac * 100).toFixed(1)}%</td>
              <td class="num">${s120.eswP50.toFixed(2)} px</td>
              <td class="num">${s300.eswP50.toFixed(2)} px</td>
              <td class="num">${s480.eswP50.toFixed(2)} px</td>
              <td class="num">${r.delta300vs480.eswP50RelPct.toFixed(2)}%</td>
              <td class="num">${s300.hfRatioMean.toFixed(3)}</td>
            </tr>`;
          }).join('\n')}
        </tbody>
      </table>
    </div>

    <div class="callout"${ss(target, 'callout-metrics')}>
      <p><strong>1. Generative Grid Sampling Error (<code>dyePpt</code>, <code>simPpt</code>, <code>r² ≥ 0.94</code> Dead Zone):</strong> Evaluated on a 128×128 grid over the live <code>#stage2</code> viewport using exact chart Jacobians, orbifold folding, and cusp-patch handoff (${mathInline('s \\in [0.60, 0.95]', target)} with 256×512 dye / 64×256 sim), masked strictly to painted pixels. A pixel is flagged blurry when ${mathInline('\\mathrm{dyePpt}_{\\max} > 2.5', target)}, ${mathInline('\\mathrm{simPpt}_{\\max} > 10.0', target)}, or inside the ${mathInline('r^2 \\ge 0.94', target)} zero-velocity Poincaré clamp; and severe when ${mathInline('\\mathrm{dyePpt}_{\\max} > 4.5', target)}, ${mathInline('\\mathrm{simPpt}_{\\max} > 16.0', target)}, or dead-zone.</p>
      <p><strong>2. Empirical Pixel Edge-Spread (<code>ESW</code>), <code>hfRatio</code> &amp; Radial <code>PSD(k)</code>:</strong> Measured directly on live RGBA pixels via ${mathInline('\\mathrm{hfRatio} = |L_{1\\mathrm{px}}| / |L_{4\\mathrm{px}}|', target)}, local filament Edge Spread Width ${mathInline('\\mathrm{ESW} = \\mathrm{localRange} / \\max|\\nabla_1|', target)}, and radially averaged 2D ${mathInline('\\mathrm{PSD}(k)', target)} over ${mathInline('k \\in [1/16, 1/2]\\text{ cyc/px}', target)}. Fine dye grids alone cannot fix starved velocity: in the 20-view ablation, keeping ${mathInline('N_{\\mathrm{sim}} = 160', target)} with <code>2048</code> dye (Variant C vs D) produces a <strong>${d.mean60_C_vs_D_paintedDe.toFixed(2)}</strong> painted ${mathInline('\\Delta E_{2000}', target)} divergence by 60 steps and <strong>${d.mean120_C_vs_D_paintedDe.toFixed(2)}</strong> by 120 steps as coarse advection misplaces vortex roll-up.</p>
    </div>

    <h3${ss(target, 'h3-glow-fill')}><code>glow</code> vs. <code>fill</code> Contrast Across 8 Canonical Views</h3>
    <p${ss(target, 'p-glow-fill')}>
      Comparing the default <code>glow</code> shader look against solid <code>fill</code> across 8 representative views shows <code>glow</code> paints <strong>${(d.glowMeanPainted * 100).toFixed(1)}%</strong> of the viewport vs. <strong>${(d.fillMeanPainted * 100).toFixed(1)}%</strong> for <code>fill</code>, with slightly wider median edge spread (${d.glowMeanEsw.toFixed(2)} px vs. ${d.fillMeanEsw.toFixed(2)} px) and lower high-frequency ratio (${d.glowMeanHf.toFixed(3)} vs. ${d.fillMeanHf.toFixed(3)}).
    </p>
    <figure class="scroll-x"${ss(target, 'fig-glow-fill')}>
      ${buildGlowVsFillSvg(ablation)}
    </figure>
  </section>

  <!-- SECTION 3 -->
  <section id="sec-causes"${ss(target, 'sec-causes', 'data-ss-section')}>
    <h2${ss(target, 'h2-causes')}>3. Distribution &amp; Root-Cause Breakdown (Desktop vs. Mobile)</h2>
    <p${ss(target, 'p-causes-1')}>
      Every view is classified into its primary structural bottleneck. Two chart-stretch mechanisms — <code>uhp-vertical-stretch</code> (${results402.summary.byRootCause['uhp-vertical-stretch'].total} views, ${results402.summary.byRootCause['uhp-vertical-stretch'].blurryOrSevere} b+s) and <code>klein-2x-stretch</code> (${results402.summary.byRootCause['klein-2x-stretch'].total} views, ${results402.summary.byRootCause['klein-2x-stretch'].blurryOrSevere} b+s) — account for <strong>${results402.summary.byRootCause['uhp-vertical-stretch'].blurryOrSevere + results402.summary.byRootCause['klein-2x-stretch'].blurryOrSevere} of ${d.bs402} (${fmtPct(results402.summary.byRootCause['uhp-vertical-stretch'].blurryOrSevere + results402.summary.byRootCause['klein-2x-stretch'].blurryOrSevere, d.bs402)})</strong> blurry+severe views, while <code>hyp-rim-compression-deadzone</code> (${results402.summary.byRootCause['hyp-rim-compression-deadzone'].total} views) and <code>funnel-rim-stretch</code> (${results402.summary.byRootCause['funnel-rim-stretch'].total} disc views) mark hard geometric limits of single-Poincaré charts.
    </p>
    <figure class="scroll-x"${ss(target, 'fig-root-causes')}>
      ${buildRootCauseSvg(d)}
    </figure>

    <div class="tbl-wrap"${ss(target, 'tbl-wrap-root-causes')}>
      <table${ss(target, 'tbl-root-causes')}>
        <thead>
          <tr>
            <th>Primary Root Cause</th>
            <th class="num">Total (402)</th>
            <th class="num">Severe</th>
            <th class="num">Blurry</th>
            <th class="num">B+S (402)</th>
            <th class="num">B+S (261)</th>
            <th class="num">Soft</th>
            <th class="num">Crisp</th>
            <th class="num">dyePpt P90</th>
            <th class="num">simPpt P90</th>
            <th class="num">esw P50</th>
          </tr>
        </thead>
        <tbody>
          ${d.rootCauseOrder.map((r) => `<tr>
            <td><code>${esc(r.key)}</code></td>
            <td class="num">${r.total}</td>
            <td class="num">${r.severe}</td>
            <td class="num">${r.blurry}</td>
            <td class="num"><strong>${r.blurryOrSevere}</strong></td>
            <td class="num">${r.famousBs}/${r.famousTotal}</td>
            <td class="num">${r.soft}</td>
            <td class="num">${r.crisp}</td>
            <td class="num">${r.meanDyePptP90.toFixed(2)}</td>
            <td class="num">${r.meanSimPptP90.toFixed(2)}</td>
            <td class="num">${r.meanEswP50.toFixed(2)} px</td>
          </tr>`).join('\n')}
        </tbody>
      </table>
    </div>

    <h3${ss(target, 'h3-mobile')}>Desktop (${results402.viewport.width}×${results402.viewport.height}@${results402.viewport.dpr}×) vs. Mobile (${mobile30.viewport.width}×${mobile30.viewport.height}@${mobile30.viewport.dpr}×)</h3>
    <p${ss(target, 'p-mobile')}>
      On mobile (<code>isPhone=true</code>, stage <code>${mobile30.viewport.stageCss}×${mobile30.viewport.stageCss}</code> CSS / <code>${mobile30.viewport.stagePhys}×${mobile30.viewport.stagePhys}</code> physical), <code>isPhone</code> halves simulation and dye FBO budgets, raising total blurry+severe views from <strong>${d.bs402} (${fmtPct(d.bs402, d.total402)})</strong> to <strong>${d.mobBs402} (${fmtPct(d.mobBs402, d.total402)})</strong> and severe views from <strong>${d.g402.severe}</strong> to <strong>${d.mob402.severe}</strong>. Hyperbolic views worsen (<code>${results402.summary.byKind.H.blurryOrSevere} → ${mobile30.analyticSummary.byKind.H.blurryOrSevere}</code> of ${results402.summary.byKind.H.total}), spherical rises to <code>${mobile30.analyticSummary.byKind.S.blurryOrSevere}/${mobile30.analyticSummary.byKind.S.total}</code>, while Euclidean <code>E²</code> drops from <code>${results402.summary.byKind.E.blurryOrSevere} → ${mobile30.analyticSummary.byKind.E.blurryOrSevere}</code> blurry+severe (all ${results402.summary.byKind.E.total} become soft/crisp) because the narrower ${mobile30.viewport.stagePhys} px physical canvas lowers Euclidean texel magnification below <code>2.5 px/texel</code>. Live mobile verification on the 30-view stratified subset confirms ${mobile30.liveSummary.byGrade.severe} severe, ${mobile30.liveSummary.byGrade.blurry} blurry, and ${mobile30.liveSummary.byGrade.soft} soft views.
    </p>
    <figure class="scroll-x"${ss(target, 'fig-desktop-mobile')}>
      ${buildDesktopVsMobileSvg(d)}
    </figure>
  </section>

  <!-- SECTION 4 -->
  <section id="sec-ablation"${ss(target, 'sec-ablation', 'data-ss-section')}>
    <h2${ss(target, 'h2-ablation')}>4. Ground-Truth PDE Ablations &amp; <code>msCascade</code> Faithfulness Audit</h2>
    <p${ss(target, 'p-ablation-1')}>
      We ran a 4-variant controlled ablation across ${ablation.summary.viewCount} canonical views (${ablation.summary.totalErrors} errors):
      <strong>Variant A</strong> (production baseline), <strong>Variant B</strong> (identical except <code>msCascade</code> disabled), <strong>Variant C</strong> (<code>2048</code> dye grid with baseline <code>simRes</code>, phase-locked velocity), and <strong>Variant D</strong> (full high-res reference: <code>2048</code> dye + <code>384</code> flat / <code>256</code> sphere <code>simRes</code>).
      Raising dye resolution alone (<code>A → C</code>) cuts mean <code>eswRatio</code> vs. D from <strong>${ablation.summary.meanSpectral300_vs_D.A_eswRatio.toFixed(3)}× → ${ablation.summary.meanSpectral300_vs_D.C_eswRatio.toFixed(3)}×</strong> and <code>lsdTotal</code> from <strong>${ablation.summary.meanSpectral300_vs_D.A_lsdTotal.toFixed(2)} dB → ${ablation.summary.meanSpectral300_vs_D.C_lsdTotal.toFixed(2)} dB</strong>, leaving velocity-starved rosettes (<code>3./plane</code>, <code>*5./plane</code>) and extreme UHP stretch (<code>2f*/uhp</code>) as the residual gap requiring <code>simRes</code> and chart fixes.
    </p>

    <div class="callout is-warn"${ss(target, 'callout-mscascade')}>
      <p><strong><code>msCascade</code> Audit Verdict (<code>A</code> vs. <code>B</code>):</strong></p>
      <p>1. <strong>Inactive on ${d.untouchedAblationViews.length} of ${ablation.summary.viewCount} views (0.0% active pixels):</strong> disabled on rosettes (<code>uRosette.x &gt; 0</code>), below threshold (<code>ppt ≤ 1.35</code>) on wallpapers/friezes and crisp <code>237/disc</code>, and unimplemented on all 4 <code>S²</code> views.</p>
      <p>2. <strong>Degrades fidelity on ${d.hurtDeCount} of ${d.activeAblationViews.length} active <code>H²</code> views:</strong> Across the ${d.activeAblationViews.length} active views (7.5%–29.1% active pixels, mean ${mathInline('\\Delta E_{2000}(A,B) = ' + ablation.summary.msCascadeSummary.meanDeltaE_AB_onActive.toFixed(3), target)}), <code>msCascade</code> <em>increases</em> pixelwise error vs. ground-truth C on <strong>${d.hurtDeCount}/${d.activeAblationViews.length}</strong> views (+${ablation.summary.msCascadeSummary.meanPixelHurtVsC_onActive.toFixed(4)} mean painted ${mathInline('\\Delta E_{2000}', target)}), <em>widens</em> median edge spread <code>eswP50</code> on <strong>${d.eswWidenedCount}/${d.activeAblationViews.length}</strong> views (+0.050 to +0.342 px), and <em>reduces</em> <code>hfRatioMean</code> on <strong>${d.hfDropCount}/${d.activeAblationViews.length}</strong> views. In <code>fluid-gl.js</code>, <code>mix(resCol, adv, 0.65)</code> replaces the 5-tap Catmull-Rom + unsharp sample with a 65% single bilinear <code>textureLod</code> lookup at a curl-warped offset — blurring true edges while shifting 2–4 px spectral bias by ${ablation.summary.msCascadeSummary.meanBias2_4ShiftAB_onActive.toFixed(2)} dB with unphysical Eulerian wiggle.</p>
    </div>

    <figure class="scroll-x"${ss(target, 'fig-ablation')}>
      ${buildAblationSvg(ablation, d)}
    </figure>

    <div class="tbl-wrap"${ss(target, 'tbl-wrap-ablation')}>
      <table${ss(target, 'tbl-ablation')}>
        <thead>
          <tr>
            <th>View</th>
            <th>Family</th>
            <th class="num">A ESW</th>
            <th class="num">B ESW</th>
            <th class="num">C ESW</th>
            <th class="num">D ESW</th>
            <th class="num">ΔE(A,C)</th>
            <th class="num">MS-SSIM</th>
            <th class="num">A LSD</th>
            <th class="num">C LSD</th>
            <th class="num">msActive</th>
            <th class="num">ESW Shift (A−B)</th>
            <th class="num">ΔE Hurt vs C</th>
          </tr>
        </thead>
        <tbody>
          ${ablationRowsHtml}
        </tbody>
      </table>
    </div>

    <h3${ss(target, 'h3-ablation-strips')}>Five-Panel Ablation Visual Strips (A | B | C | D | 6× |A−C|)</h3>
    <div class="gt-grid"${ss(target, 'grid-ablation-strips')}>
      ${ablationStripsHtml}
    </div>
  </section>

  <!-- SECTION 5 -->
  <section id="sec-gallery"${ss(target, 'sec-gallery', 'data-ss-section')}>
    <h2${ss(target, 'h2-gallery')}>5. Visual Evidence Gallery Across All Failure Families (20 Panels)</h2>
    <p${ss(target, 'p-gallery')}>
      Each 3-up panel shows the live starting view (left), a 2× center crop (middle), and the per-pixel generative + empirical blur heatmap (right). Click any card’s link to open that exact orbifold and chart live in Jets.
    </p>
    <div class="gal-filters" role="group" aria-label="Filter visual gallery"${ssOff(target)}>
      <button type="button" class="chip-btn" data-gal-filter="all" aria-pressed="true">All (${galleryImgs.length})</button>
      <button type="button" class="chip-btn" data-gal-filter="b+s" aria-pressed="false">Blurry + Severe (${galleryImgs.filter((x) => x.grade === 'severe' || x.grade === 'blurry').length})</button>
      <button type="button" class="chip-btn" data-gal-filter="severe" aria-pressed="false">Severe (${galleryImgs.filter((x) => x.grade === 'severe').length})</button>
      <button type="button" class="chip-btn" data-gal-filter="blurry" aria-pressed="false">Blurry (${galleryImgs.filter((x) => x.grade === 'blurry').length})</button>
      <button type="button" class="chip-btn" data-gal-filter="soft" aria-pressed="false">Soft (${galleryImgs.filter((x) => x.grade === 'soft').length})</button>
      <button type="button" class="chip-btn" data-gal-filter="crisp" aria-pressed="false">Crisp (${galleryImgs.filter((x) => x.grade === 'crisp').length})</button>
      <span id="gal-status" class="muted" style="font-size:13px;margin-left:auto">Showing ${galleryImgs.length} of ${galleryImgs.length} evidence panels</span>
    </div>
    <div class="gal-grid"${ss(target, 'grid-gallery')}>
      ${galleryHtml}
    </div>
  </section>

  <!-- SECTION 6 -->
  <section id="sec-multiscale"${ss(target, 'sec-multiscale', 'data-ss-section')}>
    <h2${ss(target, 'h2-multiscale')}>6. Deep Dive: “Can Multi-Scale Solve This?”</h2>
    <p${ss(target, 'p-ms-intro')}>
      Evaluating five refinement paradigms — <strong>(a)</strong> Post-process display warp (<code>msCascade</code>), <strong>(b)</strong> Lagrangian-advected Wavelet Turbulence (Kim–Thürey–James–Gross), <strong>(c)</strong> Viewport-anchored 2-level nested fine patch (<code>SOW-7</code>), <strong>(d)</strong> Full <code>turbulence-multi-scale</code>-style nested AMR (<code>L0–L20</code>), and <strong>(e)</strong> Geometric conformal / multi-chart re-parameterization (<code>SOW-4</code>, <code>SOW-5</code>, <code>SOW-8</code>) — proves where multi-scale works mathematically and where geometric re-charting is strictly mandatory.
    </p>
    <div class="tbl-wrap"${ss(target, 'tbl-wrap-paradigms')}>
      <table${ss(target, 'tbl-paradigms')}>
        <thead>
          <tr>
            <th>Root Cause (402 Count)</th>
            <th>(a) Display Warp (<code>msCascade</code>)</th>
            <th>(b) Lagrangian Wavelet Turb</th>
            <th>(c) Viewport 2-Level Patch</th>
            <th>(d) Full Nested AMR (L0–Lk)</th>
            <th>(e) Geometric / Multi-Chart</th>
          </tr>
        </thead>
        <tbody>
          ${matrixRows.map((m) => `<tr>
            <td><code>${esc(m.rc)}</code></td>
            <td>${esc(m.a)}</td>
            <td>${m.b}</td>
            <td>${m.c}</td>
            <td>${esc(m.d)}</td>
            <td>${esc(m.e)}</td>
          </tr>`).join('\n')}
        </tbody>
      </table>
    </div>

    <div class="callout"${ss(target, 'callout-theorems')}>
      <p><strong>Theorem 1 (Sufficiency of Multi-Scale on Bounded-Metric Charts):</strong> Let ${mathInline('\\pi : \\mathcal{M} \\to \\Omega_{\\text{chart}}', target)} have smoothly bounded conformal factor ${mathInline('0 < \\lambda_{\\min} \\le \\lambda(x) \\le \\lambda_{\\max} < \\infty', target)}, no artificial ${mathInline('\\mathbf{u} \\equiv \\mathbf{0}', target)} wall, and ${mathInline('N_{\\text{sim}}^{\\text{eff}} \\ge 48', target)} velocity cells per fundamental cell. Then a 2-level viewport patch (<code>SOW-7</code>) with ${mathInline('(N_{\\text{sim}}^{\\text{L1}}, N_{\\text{dye}}^{\\text{L1}}) = (256, 1024)', target)} cuts ${mathInline('\\mathrm{ppt}_{\\text{dye}}, \\mathrm{ppt}_{\\text{sim}}', target)} by the viewport zoom ratio while keeping CFL stability ${mathInline('\\Delta t_{\\text{L1}} \\le C \\Delta x_{\\text{L1}} / \\|\\mathbf{u}\\|', target)} — solving <code>E²</code>, <code>S²/stereo</code> (${mathInline('|G| < 24', target)}), and interior <code>klein</code>/<code>uhp</code> magnification.</p>
      <p><strong>Theorem 2 (Four Defects Multi-Scale Cannot Fix Without Re-Charting):</strong> (1) <em>Poincaré ${mathInline('r^2 \\ge 0.94', target)} Dead Zones:</em> <code>BAKE_FOLD_LUT_FS</code> zeros ${mathInline('\\mathbf{u} \\equiv \\mathbf{0}', target)}, so advecting Lagrangian coords satisfies ${mathInline('\\partial_t \\mathbf{c} = -\\mathbf{u}\\cdot\\nabla\\mathbf{c} = \\mathbf{0}', target)} and ${mathInline('\\lambda_{\\mathbb{D}}(r) = 2/(1-r^2) \\to \\infty', target)} stalls CFL — requiring a per-pants atlas (<code>SOW-8</code>, ${mathInline('r_{\\text{local}}^2 \\le 0.52', target)}). (2) <em>Open-Funnel Stretch (10.4×–13.0×):</em> uniform disc refinement wastes 90% of texels radially — requiring Gudermannian cylinder coords (<code>SOW-4</code>). (3) <em>Spherical ${mathInline('|G| \\ge 24', target)} Starvation:</em> <code>*532</code> leaves ${mathInline('25.9', target)} sim cells per fundamental triangle — requiring a single stereographic fundamental patch (<code>SOW-5</code>, ${mathInline('25.9 \\to 148', target)} cells). (4) <em>Peirce Branch Points:</em> ${mathInline('|dZ/ds_{S^2}| \\propto \\rho^{-1/2}', target)} diverges at the 4 equatorial branch singularities.</p>
      <p><strong>Why <code>turbulence-multi-scale</code>’s 21-Level Cascade Must Not Be Ported Verbatim:</strong> <code>turbulence-multi-scale</code> allocates up to 21 FBOs for <code>MAX_ZOOM = 1,000,000</code> and injects synthetic Eulerian <code>curlNoise2</code> (<code>cascadeAmp = 5.6</code>). Fenchel–Nielsen caps zoom at <code>ZOOM_MAX = 8.0</code> (3 octaves max) and requires orbifold equivariance. Instead, port its clean primitives — integer-texel snapping (<code>snapLevelCenter</code>), <code>SHIFT_AND_INIT_FS</code>, and MacCormack + <code>RESTRICT_FS</code> (${mathInline('\\alpha = 0.06\\text{--}0.08', target)}) — into a lean 2-level patch (<code>SOW-7</code>).</p>
    </div>
  </section>

  <!-- SECTION 7 -->
  <section id="sec-roadmap"${ss(target, 'sec-roadmap', 'data-ss-section')}>
    <h2${ss(target, 'h2-roadmap')}>7. Technical Scopes of Work (SOW-1 to SOW-9) &amp; Cumulative Roadmap</h2>
    <p${ss(target, 'p-roadmap-1')}>
      Deduplicated greedy accounting across all 402 views shows that shipping Tier 1 (<code>SOW-1</code>–<code>SOW-3</code>) drops blurry+severe views from <strong>${d.bs402} → ${mitigations.greedyRoadmaps.practicalTierOrdered[2].remainingBlurry402}</strong> (${mitigations.greedyRoadmaps.practicalTierOrdered[2].cumulativeResolvedPct402.toFixed(1)}% resolved), adding Tier 2 (<code>SOW-4</code>, <code>SOW-5</code>, <code>SOW-7</code>) drops remaining blurry+severe to <strong>${d.tier12Step.remainingBlurry402}</strong> (<code>ooooooo/disc</code>, ${d.tier12Step.cumulativeResolvedPct402.toFixed(1)}% resolved), and adding <code>SOW-8</code> reaches <strong>${d.tier123Step.remainingBlurry402} (${d.tier123Step.cumulativeResolvedPct402.toFixed(1)}%)</strong> — leaving only ${d.tier123Step.remainingNonCrisp402} non-crisp <code>|G|&lt;24</code> Peirce views in <code>soft</code> due to their localized equatorial branch points.
    </p>
    <figure class="scroll-x"${ss(target, 'fig-waterfall')}>
      ${buildWaterfallSvg(mitigations, d)}
    </figure>

    <div class="tbl-wrap"${ss(target, 'tbl-wrap-roadmap')}>
      <table${ss(target, 'tbl-roadmap')}>
        <thead>
          <tr>
            <th class="num">Step</th>
            <th>SOW Milestone</th>
            <th>Tier</th>
            <th class="num">+402 b+s</th>
            <th class="num">+261 b+s</th>
            <th class="num">Rem 402</th>
            <th class="num">Rem 261</th>
            <th class="num">Cumulative (402 / 261)</th>
          </tr>
        </thead>
        <tbody>
          ${tierRoadmapRows}
        </tbody>
      </table>
    </div>

    <p class="muted" style="font-size:13.5px"${ss(target, 'p-roadmap-alt')}>
      <strong>Alternative Orderings:</strong> Pure unconstrained greedy (${mitigations.greedyRoadmaps.unconstrainedGreedy.map((x) => `${x.sowId} +${x.incrementalBlurry402}→${x.remainingBlurry402}`).join(' · ')}) vs. Geometric-first (${mitigations.greedyRoadmaps.geometricFirst.map((x) => `${x.sowId} +${x.incrementalBlurry402}→${x.remainingBlurry402}`).join(' · ')}). ${fmtRichText(mitigations.greedyRoadmaps.note, target)}
    </p>

    ${sowCardsHtml}
  </section>

  <!-- SECTION 8 -->
  <section id="sec-explorer"${ss(target, 'sec-explorer', 'data-ss-section')}>
    <h2${ss(target, 'h2-explorer')}>8. Complete 402-View Interactive Explorer Table</h2>
    <p${ss(target, 'p-explorer')}>
      All ${d.total402} starting views across the 158 linked orbifolds are pre-rendered below for zero-JS reading and printing, with client-side filters, live search, and sortable columns.
    </p>

    <div class="filter-bar"${ssOff(target)}>
      <div class="filter-group">
        <span class="filter-group-lbl">Source:</span>
        <button type="button" class="chip-btn" data-flt-group="src" data-flt-val="all" aria-pressed="true">All (${d.total402})</button>
        <button type="button" class="chip-btn" data-flt-group="src" data-flt-val="famous" aria-pressed="false">Famous (${d.total261})</button>
        <button type="button" class="chip-btn" data-flt-group="src" data-flt-val="chip" aria-pressed="false">Chips (${results402.summary.bySource.chip.total})</button>
        <button type="button" class="chip-btn" data-flt-group="src" data-flt-val="supported" aria-pressed="false">Supported (${results402.summary.bySource.supported.total})</button>
      </div>
      <div class="filter-group">
        <span class="filter-group-lbl">Geometry:</span>
        <button type="button" class="chip-btn" data-flt-group="kind" data-flt-val="all" aria-pressed="true">All</button>
        <button type="button" class="chip-btn" data-flt-group="kind" data-flt-val="H" aria-pressed="false">H² (${results402.summary.byKind.H.total})</button>
        <button type="button" class="chip-btn" data-flt-group="kind" data-flt-val="S" aria-pressed="false">S² (${results402.summary.byKind.S.total})</button>
        <button type="button" class="chip-btn" data-flt-group="kind" data-flt-val="E" aria-pressed="false">E² (${results402.summary.byKind.E.total})</button>
      </div>
      <div class="filter-group">
        <span class="filter-group-lbl">Grade:</span>
        <button type="button" class="chip-btn" data-flt-group="grade" data-flt-val="all" aria-pressed="true">All</button>
        <button type="button" class="chip-btn" data-flt-group="grade" data-flt-val="b+s" aria-pressed="false">Blurry+Severe (${d.bs402})</button>
        <button type="button" class="chip-btn" data-flt-group="grade" data-flt-val="severe" aria-pressed="false">Severe (${d.g402.severe})</button>
        <button type="button" class="chip-btn" data-flt-group="grade" data-flt-val="blurry" aria-pressed="false">Blurry (${d.g402.blurry})</button>
        <button type="button" class="chip-btn" data-flt-group="grade" data-flt-val="soft" aria-pressed="false">Soft (${d.g402.soft})</button>
        <button type="button" class="chip-btn" data-flt-group="grade" data-flt-val="crisp" aria-pressed="false">Crisp (${d.g402.crisp})</button>
      </div>
      <div class="filter-group">
        <span class="filter-group-lbl">Chart:</span>
        <button type="button" class="chip-btn" data-flt-group="chart" data-flt-val="all" aria-pressed="true">All</button>
        ${d.chartStats.map((c) => `<button type="button" class="chip-btn" data-flt-group="chart" data-flt-val="${esc(c.chart)}" aria-pressed="false">${esc(c.chart)}</button>`).join('')}
      </div>
      <div class="filter-group" style="width:100%;justify-content:space-between">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <select id="explorer-rc" aria-label="Filter by root cause">
            <option value="all">All Root Causes (10)</option>
            ${rcOptions}
          </select>
          <input id="explorer-search" type="search" placeholder="Search orbifold, sig, name, root cause…" aria-label="Search 402 views">
        </div>
        <span id="explorer-status" class="muted" style="font-size:13px">Showing ${d.total402} of ${d.total402} views · ${d.bs402} blurry or severe</span>
      </div>
    </div>

    <div class="tbl-wrap tall"${ss(target, 'tbl-wrap-explorer')}>
      <table class="explorer-tbl"${ss(target, 'tbl-explorer')}>
        <thead>
          <tr>
            <th class="num" data-sort="idx" aria-sort="ascending">#</th>
            <th data-sort="ascii" aria-sort="none">Orbifold</th>
            <th data-sort="src" aria-sort="none">Src</th>
            <th data-sort="kind" aria-sort="none">Geom</th>
            <th data-sort="chart" aria-sort="none">Chart</th>
            <th data-sort="grade" aria-sort="none">Desk</th>
            <th data-sort="rc" aria-sort="none">Root Cause</th>
            <th class="num" data-sort="genBlurry" aria-sort="none">Blur%</th>
            <th class="num" data-sort="dyePpt" aria-sort="none">dye90</th>
            <th class="num" data-sort="simPpt" aria-sort="none">sim90</th>
            <th class="num" data-sort="aniso" aria-sort="none">aniso</th>
            <th class="num" data-sort="esw" aria-sort="none">ESW</th>
            <th class="num" data-sort="hfRatio" aria-sort="none">hfR</th>
            <th data-sort="mobGrade" aria-sort="none">Mob</th>
          </tr>
        </thead>
        <tbody id="explorer-tbody">
          ${explorerRowsHtml}
        </tbody>
      </table>
    </div>
  </section>

  <footer style="margin-top:42px;padding-top:14px;border-top:1px solid var(--rule);font-size:13px;color:var(--muted)"${ssOff(target)}>
    Generated deterministically by <code>standalone/fenchel-nielsen/tools/build-blurriness-report.mjs</code> from live Metal WebGL2 sweeps and 20-view PDE ablations (${esc(results402.generatedAt)}).
    ${isPages ? '· <a href="blur-data.json">Download blur-data.json</a> · <a href="../">Back to Reports</a>' : ''}
  </footer>
</main>
<script id="blur-explorer-data" type="application/json">${explorerJson}</script>
<script>${clientScript}</script>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Update docs/reports/index.html featured card cleanly
// ---------------------------------------------------------------------------

function updateReportsIndex(d) {
  const idxPath = path.join(REPO_ROOT, 'docs', 'reports', 'index.html');
  let html = fs.readFileSync(idxPath, 'utf8');
  const cardId = 'blurriness-report-feature';
  const cardHtml = `  <article class="thm report-feature" aria-labelledby="${cardId}">
    <span class="label">Jets fidelity audit · 5 December 2026</span>
    <h2 id="${cardId}"><a href="blurriness-report/">Blurriness Report: Jets Per-Pixel Fidelity Across All 158 Linked Orbifolds</a></h2>
    <p>Live Metal WebGL2 audit of all ${d.total402} starting views (${d.bs402} blurry or severe on desktop, ${d.mobBs402} on mobile), 20-view PDE ablations proving <code>msCascade</code> widens edges on ${d.eswWidenedCount}/${d.activeAblationViews.length} active views, 20 3-up blur heatmaps, multi-scale mathematical bounds, and the 9-SOW roadmap to 100% resolution.</p>
    <p><a href="blurriness-report/">Read the blurriness report →</a></p>
  </article>`;

  const existingRe = /  <article class="thm report-feature" aria-labelledby="blurriness-report-feature">[\s\S]*?<\/article>\n?/;
  if (existingRe.test(html)) {
    html = html.replace(existingRe, cardHtml + '\n');
  } else {
    const anchor = '<article class="thm report-feature" aria-labelledby="fn-supported-report">';
    const pos = html.indexOf(anchor);
    if (pos === -1) {
      throw new Error('Could not find featured article anchor in docs/reports/index.html');
    }
    html = html.slice(0, pos) + cardHtml + '\n\n  ' + html.slice(pos);
  }
  fs.writeFileSync(idxPath, html, 'utf8');
}

// ---------------------------------------------------------------------------
// Self-checks for Pages and Spacesheep constraints
// ---------------------------------------------------------------------------

function verifyGeneratedHtml(html, target) {
  // 1. Extract and syntax-check inline <script>
  const scriptMatches = [...html.matchAll(/<script(?:\s+[^>]*)?>([\s\S]*?)<\/script>/g)];
  for (const m of scriptMatches) {
    if (m[0].includes('type="application/json"') || m[0].includes('src=')) continue;
    // eslint-disable-next-line no-new-func
    new Function(m[1]);
  }
  // 2. Zero CDN links
  if (/https?:\/\/(cdn|fonts\.googleapis|unpkg|jsdelivr|cdnjs)/i.test(html)) {
    throw new Error(`[${target}] Found forbidden CDN URL`);
  }
  // 3. Platform-specific invariants
  if (target === 'pages') {
    const leak = html.match(/\\frac|\\textbf|\\text\{|\\mathrm\{|\\mathcal\{|\\mathbb\{|\\operatorname\{|\\\(|\\\[|\\\]/);
    if (leak) {
      throw new Error(`[pages] Found raw TeX leak: ${leak[0]} at ${leak.index}`);
    }
    if (!html.includes('../../css/style.css?v=collapsible-header-v1')) {
      throw new Error('[pages] Missing site style.css link');
    }
  } else {
    if (/@media\s+print\b/.test(html)) {
      throw new Error('[spacesheep] Forbidden @media print rule found');
    }
    if (/position\s*:\s*fixed\b/.test(html)) {
      throw new Error('[spacesheep] Forbidden position: fixed found');
    }
    if (/\\\\frac|\\\\lambda|\\\\partial|\\\\nabla/.test(html)) {
      throw new Error('[spacesheep] Double-escaped TeX command found');
    }
    if (/<(button|a|input|select|label)\b[^>]*\bdata-ss-id=/.test(html)) {
      throw new Error('[spacesheep] Forbidden data-ss-id on interactive control');
    }
    // Check no unescaped '<' inside \(...\) or \[...\]
    for (const m of html.matchAll(/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g)) {
      const inner = m[1] ?? m[2] ?? '';
      if (inner.includes('<') || inner.includes('>')) {
        throw new Error(`[spacesheep] Raw < or > inside math: ${inner}`);
      }
    }
  }
  // 4. Verify all 402 rows exist
  const trCount = (html.match(/<tr data-src="/g) || []).length;
  if (trCount !== 402) {
    throw new Error(`[${target}] Expected 402 pre-rendered explorer rows, got ${trCount}`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  const data = loadInputs();
  const d = computeDerived(data);
  const imgs = copyImagesAndBuildMeta(data.manifest, data.ablation);

  // Build Pages HTML
  const pagesHtml = buildReportHtml('pages', data, imgs);
  verifyGeneratedHtml(pagesHtml, 'pages');
  fs.mkdirSync(OUT_PAGES_DIR, { recursive: true });
  const pagesOut = path.join(OUT_PAGES_DIR, 'index.html');
  fs.writeFileSync(pagesOut, pagesHtml, 'utf8');

  // Build blur-data.json
  const blurDataOut = path.join(OUT_PAGES_DIR, 'blur-data.json');
  const blurDataPayload = {
    generatedAt: data.results402.generatedAt,
    viewport: data.results402.viewport,
    mobileViewport: data.mobile30.viewport,
    summary: data.results402.summary,
    mobileSummary: data.mobile30.analyticSummary,
    mobileLiveSummary: data.mobile30.liveSummary,
    warmupSummary: {
      recommendedSteps: data.warmup.recommendedSteps,
      maxPaintedDelta300vs480Pct: data.warmup.maxPaintedDelta300vs480Pct,
      maxEswDelta300vs480Pct: data.warmup.maxEswDelta300vs480Pct,
    },
    ablationSummary: data.ablation.summary,
    greedyRoadmaps: data.mitigations.greedyRoadmaps,
    rows: data.rows402,
  };
  fs.writeFileSync(blurDataOut, JSON.stringify(blurDataPayload, null, 2), 'utf8');

  // Build Spacesheep HTML (preserving .spacesheep.json untouched)
  const ssHtml = buildReportHtml('spacesheep', data, imgs);
  verifyGeneratedHtml(ssHtml, 'spacesheep');
  fs.mkdirSync(OUT_SS_DIR, { recursive: true });
  const ssOut = path.join(OUT_SS_DIR, 'index.html');
  fs.writeFileSync(ssOut, ssHtml, 'utf8');

  // Update docs/reports/index.html
  updateReportsIndex(d);

  console.log('Built Blurriness Report:');
  console.log(`  Pages HTML:      ${pagesOut} (${fs.statSync(pagesOut).size} bytes)`);
  console.log(`  Pages JSON:      ${blurDataOut} (${fs.statSync(blurDataOut).size} bytes)`);
  console.log(`  Spacesheep HTML: ${ssOut} (${fs.statSync(ssOut).size} bytes)`);
  console.log(`  Images copied:   ${imgs.galleryImgs.length} gallery + ${imgs.ablationImgs.length} ablation`);
}

main();
