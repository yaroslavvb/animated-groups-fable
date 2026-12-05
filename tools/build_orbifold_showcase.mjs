import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LENSES, CATEGORIES, ENTRIES } from './famous-orbifolds-data.mjs';

import { parseSignature as fnParse, makeModel as fnMakeModel } from '../standalone/fenchel-nielsen/src/model.js';
import {
  readSignature as tfRead,
  kindOf as tfKindOf,
  stillSpec as tfStillSpec,
} from '../standalone/two-features-two-handles/src/custom.js';
import { parse as flParse, classify as flClassify } from '../standalone/orbifold-through-local-flips/src/decomp.js';
import { parse as csParse, domainOf as csDomainOf } from '../standalone/classification-of-surfaces/src/sym/catalog.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const GITHUB_PAGES_BASE = 'https://yaroslavvb.github.io/animated-groups-fable/';
const SPACESHEEP_BASE = 'https://spacesheep.dev/@yaroslavvb/';

// ---- Exact rational arithmetic ----
const gcd = (a, b) => {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
};

export function frac(n, d = 1) {
  if (d === 0) throw new Error('Zero denominator');
  const sign = d < 0 ? -1 : 1;
  const g = gcd(n, d);
  return { n: (sign * n) / g, d: (sign * d) / g };
}

export const fadd = (a, b) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const fsub = (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const fmul = (a, b) => frac(a.n * b.n, a.d * b.d);

export function formatCost(c) {
  const { n, d } = c;
  if (d === 1) return `$${n}`;
  if (n > d) {
    const whole = Math.floor(n / d);
    const rem = n % d;
    return `$${whole} ${rem}/${d}`;
  }
  return `$${n}/${d}`;
}

export function formatFrac(c) {
  return c.d === 1 ? String(c.n) : `${c.n}/${c.d}`;
}

export function formatAreaPi(chi, kind) {
  if (kind === 'H_funnel') return '∞';
  if (kind === 'E_frieze' || kind === 'E_wallpaper') return '0 (flat)';
  if (kind === 'S') return 'Spherical';
  if (kind === 'bad') return 'N/A';
  const a = fmul(frac(-2, 1), chi);
  if (a.n <= 0) throw new Error(`Expected positive hyperbolic area, got ${a.n}/${a.d}`);
  if (a.d === 1) return a.n === 1 ? 'π' : `${a.n}π`;
  return `${a.n === 1 ? '' : a.n}π/${a.d}`;
}

const FLAT_DIM_T = {
  o: 2,
  2222: 2,
  xx: 1,
  '**': 1,
  '*x': 1,
  '*2222': 1,
  '22*': 1,
  '22x': 1,
  '2*22': 1,
};

export function computeInvariants(entry) {
  const { spec, kind, ascii } = entry;
  let cost = frac(2 * spec.o + spec.x + spec.stars.length + spec.funnels, 1);
  if (spec.halfFunnels > 0) {
    cost = fadd(cost, frac(spec.halfFunnels, 2));
  }
  for (const n of spec.cones) {
    cost = fadd(cost, n === '∞' ? frac(1, 1) : frac(n - 1, n));
  }
  for (const st of spec.stars) {
    for (const n of st) {
      cost = fadd(cost, n === '∞' ? frac(1, 2) : frac(n - 1, 2 * n));
    }
  }

  const chi = fsub(frac(2, 1), cost);
  const areaPi = formatAreaPi(chi, kind);

  let groupOrder = null;
  if (kind === 'S') {
    const ord = fmul(frac(2, 1), frac(chi.d, chi.n));
    if (ord.d !== 1 || ord.n <= 0) {
      throw new Error(`Spherical orbifold ${entry.id} does not have integer group order: ${ord.n}/${ord.d}`);
    }
    groupOrder = ord.n;
  }

  let dimT = 0;
  if (kind === 'E_wallpaper') {
    dimT = FLAT_DIM_T[ascii] ?? 0;
  } else if (kind === 'H_compact' || kind === 'H_cusped' || kind === 'H_funnel') {
    if (
      spec.o === 0 &&
      spec.x === 0 &&
      spec.stars.length === 0 &&
      spec.cones.length === 0 &&
      spec.funnels === 2 &&
      spec.halfFunnels === 0
    ) {
      dimT = 1; // Hyperbolic cylinder ff: one closed geodesic waist length
    } else {
      const chiU = 2 - 2 * spec.o - spec.x - spec.stars.length - spec.funnels;
      const k = spec.cones.length;
      const l = spec.stars.reduce((acc, st) => acc + st.length, 0);
      dimT = Math.max(0, -3 * chiU + 2 * k + l + 2 * spec.halfFunnels);
    }
  }

  let moduliText;
  if (kind === 'bad') {
    moduliText = 'N/A (non-geometric)';
  } else if (kind === 'S') {
    moduliText = `Rigid (order ${groupOrder})`;
  } else if (kind === 'E_frieze') {
    moduliText = '0D up to scale (1D period)';
  } else if (kind === 'E_wallpaper') {
    moduliText = dimT === 0 ? 'Rigid (0D up to scale)' : `${dimT}D moduli (up to scale)`;
  } else {
    moduliText = dimT === 0 ? 'Rigid (0D)' : `${dimT}D Teichmüller space`;
  }

  const hasMirrors = spec.stars.length > 0;
  const hasCusps = spec.cones.includes('∞') || spec.stars.some((st) => st.includes('∞'));
  const hasFunnels = spec.funnels > 0 || spec.halfFunnels > 0;
  const orientable = spec.x === 0 && !hasMirrors;
  const compact = !hasCusps && !hasFunnels;
  const closed = !hasMirrors && compact;

  return {
    cost: {
      num: cost.n,
      den: cost.d,
      text: formatCost(cost),
      decimal: Number((cost.n / cost.d).toFixed(6)),
    },
    chi: {
      num: chi.n,
      den: chi.d,
      text: formatFrac(chi),
      decimal: Number((chi.n / chi.d).toFixed(6)),
    },
    areaPi,
    groupOrder,
    dimT,
    moduliText,
    orientable,
    closed,
    compact,
    hasMirrors,
    hasCusps,
    hasFunnels,
  };
}

export function tokenizeEntry(entry) {
  const s = entry.sig;
  if (s === '1') return [{ t: '1', role: 'trivial' }];
  if (s === '∗|∗|∗') {
    return [
      { t: '*', role: 'mirror' },
      { t: 'hf', v: '|', role: 'funnel' },
      { t: '*', role: 'mirror' },
      { t: 'hf', v: '|', role: 'funnel' },
      { t: '*', role: 'mirror' },
    ];
  }
  const tokens = [];
  let inMirror = false;
  const hasCommas = s.includes(',');
  if (hasCommas) {
    for (const part of s.split(',')) {
      tokens.push({ t: 'd', v: part === '∞' ? '∞' : Number(part), role: 'cone' });
    }
    return tokens;
  }
  for (const ch of s) {
    if (ch === '○' || ch === 'o') {
      tokens.push({ t: 'o', role: 'handle' });
    } else if (ch === '×' || ch === 'x') {
      tokens.push({ t: 'x', role: 'crosscap' });
    } else if (ch === 'f') {
      tokens.push({ t: 'f', role: 'funnel' });
    } else if (ch === '∗' || ch === '*') {
      inMirror = true;
      tokens.push({ t: '*', role: 'mirror' });
    } else if (ch === '∞') {
      tokens.push({ t: 'd', v: '∞', role: inMirror ? 'corner' : 'cone' });
    } else if (/[2-9]/.test(ch)) {
      tokens.push({ t: 'd', v: Number(ch), role: inMirror ? 'corner' : 'cone' });
    } else {
      throw new Error(`Unexpected character "${ch}" in signature "${s}" (${entry.id})`);
    }
  }
  return tokens;
}

function hasOrderOver9(spec) {
  return (
    spec.cones.some((n) => typeof n === 'number' && n > 9) ||
    spec.stars.some((st) => st.some((n) => typeof n === 'number' && n > 9))
  );
}

export function probeSupport(entry, invariants) {
  const { ascii, spec } = entry;
  const { dimT, hasCusps, hasFunnels } = invariants;
  const orderOver9 = hasOrderOver9(spec);
  const hasHalfFunnels = spec.halfFunnels > 0;

  // 1. Fenchel-Nielsen (standalone/fenchel-nielsen/src/model.js)
  let fn;
  if (orderOver9) {
    fn = { status: 'none', mode: null, note: 'Orders ≥ 10 exceed the single-digit 2–9 parser.', urlKey: null };
  } else if (hasHalfFunnels) {
    fn = { status: 'none', mode: null, note: 'Half-funnels (∗|f) are not parsed; double is fff.', urlKey: null };
  } else {
    const parsed = fnParse(ascii);
    if (parsed.error) {
      fn = { status: 'none', mode: null, note: parsed.error, urlKey: null };
    } else {
      // Verify the engine actually constructs a model without throwing
      const model = fnMakeModel(parsed);
      const isDeformable = dimT > 0;
      const mode = model.kind === 'E' ? 'flat' : parsed.funnels ? 'funnel' : isDeformable ? 'pants' : 'rigid';
      fn = {
        status: isDeformable ? 'full' : 'still',
        mode,
        note: isDeformable
          ? parsed.funnels
            ? 'Interactive Fenchel–Nielsen coordinates with open funnel cuff.'
            : 'Interactive Fenchel–Nielsen cuts, lengths, and twists.'
          : 'Rigid hyperbolic pattern (0D Teichmüller space; no deformable cuts).',
        urlKey: ascii,
      };
    }
  }

  // 2. Two features, two handles (standalone/two-features-two-handles/src/custom.js)
  let tf;
  if (orderOver9) {
    tf = { status: 'none', mode: null, note: 'Orders ≥ 10 exceed the single-digit 2–9 parser.', urlKey: null };
  } else if (hasHalfFunnels || hasFunnels) {
    tf = { status: 'none', mode: null, note: 'Open funnels (f / ∗|f) are supported in Fenchel–Nielsen.', urlKey: null };
  } else {
    const tfSig = tfRead(ascii);
    const kind = tfSig ? tfKindOf(tfSig) : null;
    if (!kind) {
      tf = { status: 'none', mode: null, note: 'Not accepted by Two features, two handles.', urlKey: null };
    } else if (kind === 'still') {
      const still = tfStillSpec(tfSig);
      tf = {
        status: 'still',
        mode: still?.frieze ? 'frieze' : 'still',
        note: still?.frieze ? 'Rendered as a flat frieze strip (pair controls off).' : 'Rendered statically without pair sliders.',
        urlKey: ascii,
      };
    } else {
      tf = {
        status: 'full',
        mode: kind,
        note: `Interactive ${kind} sliders with live Poincaré/Euclidean pattern.`,
        urlKey: ascii,
      };
    }
  }

  // 3. Orbifold through local flips (standalone/orbifold-through-local-flips/src/decomp.js)
  let fl;
  if (orderOver9 || hasHalfFunnels || hasFunnels || hasCusps) {
    fl = {
      status: 'none',
      mode: null,
      note: orderOver9
        ? 'Orders ≥ 10 exceed the single-digit 2–9 parser.'
        : 'Requires finite orders without cusps ∞ or funnels f.',
      urlKey: null,
    };
  } else {
    const flSig = flParse(ascii);
    if (!flSig) {
      fl = { status: 'none', mode: null, note: 'Exceeds the 12-place / 14-character parser limit.', urlKey: null };
    } else {
      const cls = flClassify(flSig);
      if (cls.mode === 'none') {
        fl = { status: 'none', mode: null, note: 'Non-geometric bad orbifold (no tile).', urlKey: null };
      } else if (cls.mode === 'rigid') {
        fl = { status: 'still', mode: 'rigid', note: 'Rigid canonical tile (no flip/pants coordinates).', urlKey: ascii };
      } else {
        fl = {
          status: 'full',
          mode: cls.mode,
          note: cls.mode === 'flat' ? 'Interactive flat moduli.' : 'Interactive local flips across pants decompositions.',
          urlKey: ascii,
        };
      }
    }
  }

  // 4. Classification of Surfaces (standalone/classification-of-surfaces/src/sym/catalog.js)
  let cs;
  if (orderOver9 || hasHalfFunnels || hasFunnels || hasCusps) {
    cs = {
      status: 'none',
      mode: null,
      note: orderOver9
        ? 'Orders ≥ 10 exceed the single-digit 2–9 parser.'
        : 'Requires finite orders without cusps ∞ or funnels f.',
      urlKey: null,
    };
  } else {
    const csSig = csParse(ascii);
    const dom = csSig ? csDomainOf(csSig) : null;
    if (!dom) {
      cs = {
        status: 'none',
        mode: null,
        note: csSig ? 'Non-geometric bad orbifold (no pattern).' : 'Exceeds the 12-place / 14-character parser limit.',
        urlKey: null,
      };
    } else {
      cs = {
        status: 'still',
        mode: 'tile',
        note: 'Canonical fundamental domain, motif tiling, and 3D folded surface.',
        urlKey: ascii,
      };
    }
  }

  return { fn, tf, fl, cs };
}

export function loadMoreById(moreDir = path.join(ROOT, 'tools', 'famous-orbifolds-more')) {
  const moreById = Object.create(null);
  if (!fs.existsSync(moreDir)) return moreById;

  const files = fs
    .readdirSync(moreDir, { withFileTypes: true })
    .filter((ent) => ent.isFile() && ent.name.endsWith('.json'))
    .map((ent) => ent.name)
    .sort();

  for (const file of files) {
    const fullPath = path.join(moreDir, file);
    const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`Expected object map in ${fullPath}`);
    }
    for (const [id, val] of Object.entries(parsed)) {
      moreById[id] = val;
    }
  }
  return moreById;
}

export function loadEvenMoreById(evenMoreDir = path.join(ROOT, 'tools', 'famous-orbifolds-even-more')) {
  const evenMoreById = Object.create(null);
  if (!fs.existsSync(evenMoreDir)) return evenMoreById;

  const files = fs
    .readdirSync(evenMoreDir, { withFileTypes: true })
    .filter((ent) => ent.isFile() && ent.name.endsWith('.json'))
    .map((ent) => ent.name)
    .sort();

  for (const file of files) {
    const fullPath = path.join(evenMoreDir, file);
    const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`Expected object map in ${fullPath}`);
    }
    for (const [id, val] of Object.entries(parsed)) {
      evenMoreById[id] = val;
    }
  }
  return evenMoreById;
}

export function buildCatalog() {
  const moreById = loadMoreById();
  const evenMoreById = loadEvenMoreById();
  const entryMap = new Map();
  const builtEntries = ENTRIES.map((raw) => {
    if (entryMap.has(raw.id)) {
      throw new Error(`Duplicate entry id: ${raw.id}`);
    }
    const invariants = computeInvariants(raw);
    const tokens = tokenizeEntry(raw);
    const support = probeSupport(raw, invariants);
    const built = {
      id: raw.id,
      sig: raw.sig,
      ascii: raw.ascii,
      tokens,
      name: raw.name,
      aka: raw.aka,
      categoryId: raw.categoryId,
      subfamilyId: raw.subfamilyId,
      kind: raw.kind,
      spec: raw.spec,
      ...invariants,
      lenses: raw.lenses,
      summary: raw.summary,
      realWorld: raw.realWorld ?? null,
      more: moreById[raw.id] || null,
      evenMore: evenMoreById[raw.id] || null,
      references: raw.references,
      related: raw.related,
      support,
      links: raw.links || {},
    };
    entryMap.set(built.id, built);
    return built;
  });

  // Validate categories & attach entryIds to subfamilies
  const subToCat = new Map();
  const categories = CATEGORIES.map((cat) => {
    const subfamilies = cat.subfamilies.map((sub) => {
      if (subToCat.has(sub.id)) throw new Error(`Duplicate subfamily id: ${sub.id}`);
      subToCat.set(sub.id, cat.id);
      const entryIds = builtEntries
        .filter((e) => e.categoryId === cat.id && e.subfamilyId === sub.id)
        .map((e) => e.id);
      return { ...sub, entryIds };
    });
    return { ...cat, subfamilies };
  });

  for (const e of builtEntries) {
    if (subToCat.get(e.subfamilyId) !== e.categoryId) {
      throw new Error(`Entry ${e.id} has mismatched categoryId/subfamilyId (${e.categoryId}/${e.subfamilyId})`);
    }
    for (const rel of e.related) {
      if (!entryMap.has(rel.id)) {
        throw new Error(`Entry ${e.id} references unknown related id "${rel.id}"`);
      }
    }
  }

  const byGeometry = {
    S: 0,
    E_frieze: 0,
    E_wallpaper: 0,
    H_compact: 0,
    H_cusped: 0,
    H_funnel: 0,
    bad: 0,
  };
  const bySupport = {
    fn: { full: 0, still: 0, none: 0 },
    tf: { full: 0, still: 0, none: 0 },
    fl: { full: 0, still: 0, none: 0 },
    cs: { full: 0, still: 0, none: 0 },
  };
  const byLens = Object.fromEntries(LENSES.map((l) => [l.id, 0]));

  for (const e of builtEntries) {
    if (!(e.kind in byGeometry)) throw new Error(`Unknown entry kind: ${e.kind}`);
    byGeometry[e.kind] += 1;
    for (const tool of ['fn', 'tf', 'fl', 'cs']) {
      bySupport[tool][e.support[tool].status] += 1;
    }
    for (const lens of e.lenses) {
      if (!(lens in byLens)) throw new Error(`Entry ${e.id} has unknown lens "${lens}"`);
      byLens[lens] += 1;
    }
  }

  const subfamilyCount = categories.reduce((s, c) => s + c.subfamilies.length, 0);

  return {
    version: 1,
    lenses: LENSES,
    categories,
    entries: builtEntries,
    summary: {
      total: builtEntries.length,
      categories: categories.length,
      subfamilies: subfamilyCount,
      byGeometry,
      bySupport,
      byLens,
    },
  };
}

export function escapeJsonForScript(obj) {
  return JSON.stringify(obj).replace(/<\//g, '<\\/');
}

export function extractSiteHeader(indexHtmlPath = path.join(ROOT, 'docs', 'index.html')) {
  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const m = /<header class="site">[\s\S]*?<\/header>/.exec(html);
  if (!m) throw new Error(`Could not find <header class="site"> in ${indexHtmlPath}`);
  let header = m[0];
  header = header.replace('<a href="index.html" class="here">Tutorial</a>', '<a href="index.html">Tutorial</a>');
  if (header.includes('<a href="famous-orbifolds.html">Famous orbifolds</a>')) {
    header = header.replace(
      '<a href="famous-orbifolds.html">Famous orbifolds</a>',
      '<a href="famous-orbifolds.html" class="here">Famous orbifolds</a>',
    );
  } else if (!header.includes('href="famous-orbifolds.html"')) {
    header = header.replace(
      '<a href="showcase/">Showcase</a>',
      '<a href="showcase/">Showcase</a>\n        <a href="famous-orbifolds.html" class="here">Famous orbifolds</a>',
    );
  }
  return header;
}

function buildConfig(mode) {
  const baseUrl = mode === 'spacesheep' ? GITHUB_PAGES_BASE : '';
  return {
    mode,
    baseUrl,
    visualizers: {
      fn: `${baseUrl}fenchel-nielsen-cut.html`,
      tf: `${baseUrl}two-features-two-handles.html`,
      fl: `${baseUrl}orbifold-through-local-flips.html`,
      cs: `${SPACESHEEP_BASE}classification-of-surfaces`,
      orbifoldsInWorld: `${SPACESHEEP_BASE}orbifolds-in-the-world`,
    },
    pages: {
      escher: `${baseUrl}escher-orbifolds.html`,
      supportedSurfaces: `${baseUrl}fenchel-nielsen-supported-surfaces.html`,
      missingDesigns: `${baseUrl}fenchel-nielsen-missing-designs.html`,
      conway121: `${baseUrl}conway-table-12-1.html`,
    },
  };
}

const SITE_HEAD_ASSETS = [
  '<link rel="stylesheet" href="css/style.css?v=collapsible-header-v1">',
  '<script defer src="js/site-header.js?v=collapsible-header-v1"></script>',
].join('\n');

const STANDALONE_HEAD_ASSETS = `<style>
:root {
  color-scheme: light dark;
  --bg: #faf9f6;
  --panel: #ffffff;
  --ink: #1f2430;
  --muted: #6b7280;
  --accent: #3b6ea5;
  --accent2: #c0392b;
  --gold: #e0913c;
  --rule: #e3e0d8;
  --code-bg: #f1efe9;
  --shadow: 0 1px 3px rgba(30, 30, 60, 0.08), 0 4px 16px rgba(30, 30, 60, 0.05);
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font: 17px/1.65 ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
}
main { max-width: 1120px; margin: 0 auto; padding: 1.4rem 1.2rem 4rem; }
.ss-topbar {
  background: var(--panel);
  border-bottom: 1px solid var(--rule);
  font-size: 0.88rem;
  padding: 0.55rem 1.2rem;
}
.ss-topbar-in {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.2rem;
  align-items: center;
  justify-content: space-between;
}
.ss-topbar-links { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; align-items: center; }
.ss-topbar a { color: var(--muted); text-decoration: none; font-weight: 500; }
.ss-topbar a:hover { color: var(--accent); }
.ss-topbar .ss-title { color: var(--ink); font-weight: 700; }
</style>`;

const STANDALONE_HEADER_HTML = `<nav class="ss-topbar" aria-label="Companion links" data-ss-react="off">
  <div class="ss-topbar-in">
    <div class="ss-topbar-links">
      <a class="ss-title" href="${GITHUB_PAGES_BASE}">Spacetime Groups</a>
      <a href="${GITHUB_PAGES_BASE}famous-orbifolds.html">GitHub Pages mirror</a>
      <a href="${GITHUB_PAGES_BASE}fenchel-nielsen-supported-surfaces.html">Supported surfaces</a>
    </div>
    <div class="ss-topbar-links">
      <a href="${GITHUB_PAGES_BASE}fenchel-nielsen-cut.html">Fenchel–Nielsen</a>
      <a href="${GITHUB_PAGES_BASE}two-features-two-handles.html">Two features, two handles</a>
      <a href="${GITHUB_PAGES_BASE}orbifold-through-local-flips.html">Local flips</a>
      <a href="${SPACESHEEP_BASE}classification-of-surfaces">Classification of Surfaces</a>
    </div>
  </div>
</nav>`;

export function buildHtml(catalog, mode = 'site') {
  const tplPath = path.join(ROOT, 'tools', 'orbifold-showcase-template.html');
  const cssPath = path.join(ROOT, 'tools', 'orbifold-showcase.css');
  const jsPath = path.join(ROOT, 'tools', 'orbifold-showcase-app.js');

  const tpl = fs.readFileSync(tplPath, 'utf8');
  const css = fs.readFileSync(cssPath, 'utf8');
  const js = fs.readFileSync(jsPath, 'utf8');

  const headAssets = mode === 'spacesheep' ? STANDALONE_HEAD_ASSETS : SITE_HEAD_ASSETS;
  const headerHtml = mode === 'spacesheep' ? STANDALONE_HEADER_HTML : extractSiteHeader();
  const configJson = escapeJsonForScript(buildConfig(mode));
  const catalogJson = escapeJsonForScript(catalog);

  return tpl
    .replace('<!--__SITE_HEAD_ASSETS__-->', () => headAssets)
    .replace('/*__SHOWCASE_CSS__*/', () => css)
    .replace('<!--__HEADER_HTML__-->', () => headerHtml)
    .replace('/*__CONFIG_JSON__*/', () => configJson)
    .replace('/*__CATALOG_JSON__*/', () => catalogJson)
    .replace('/*__SHOWCASE_JS__*/', () => js);
}

function parseArgs(argv) {
  const opts = { jsonOnly: false, spacesheep: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json-only') opts.jsonOnly = true;
    else if (a === '--spacesheep') {
      opts.spacesheep = argv[i + 1];
      if (!opts.spacesheep) throw new Error('--spacesheep requires an output file path');
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const catalog = buildCatalog();

  const jsonPath = path.join(ROOT, 'docs', 'data', 'famous-orbifolds.json');
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  fs.writeFileSync(jsonPath, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${jsonPath} (${catalog.summary.total} entries, ${catalog.summary.categories} categories, ${catalog.summary.subfamilies} subfamilies)`);

  if (opts.jsonOnly) return;

  const tplPath = path.join(ROOT, 'tools', 'orbifold-showcase-template.html');
  const cssPath = path.join(ROOT, 'tools', 'orbifold-showcase.css');
  const jsPath = path.join(ROOT, 'tools', 'orbifold-showcase-app.js');
  for (const p of [tplPath, cssPath, jsPath]) {
    if (!fs.existsSync(p)) {
      throw new Error(`Missing frontend asset ${path.relative(ROOT, p)} (pass --json-only if building data only)`);
    }
  }

  const siteOutPath = path.join(ROOT, 'docs', 'famous-orbifolds.html');
  fs.writeFileSync(siteOutPath, buildHtml(catalog, 'site'), 'utf8');
  console.log(`Wrote ${siteOutPath} (site mode)`);

  if (opts.spacesheep) {
    const ssOutPath = path.resolve(ROOT, opts.spacesheep);
    fs.mkdirSync(path.dirname(ssOutPath), { recursive: true });
    fs.writeFileSync(ssOutPath, buildHtml(catalog, 'spacesheep'), 'utf8');
    console.log(`Wrote ${ssOutPath} (spacesheep standalone mode)`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
