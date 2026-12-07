// dev/grow-print.mjs — grows the commas of each orbifold's print in its default tile, as src/patterns/paisley.js does
// for the plane: the largest comma the tile holds whole, then smaller ones in the room that is left, each keeping a
// channel from the others and from the tile's edges (so from its own copies too). Prints the rows for
// src/print.js GROWN and writes a picture of each print.
//
//   node dev/grow-print.mjs [--only 237,2223] [--out <dir>] [--write]
//
// --write puts the rows into src/print.js (between the GROWN braces). A search like this follows the last bit of the
// engine's Math; that is why its result is pinned and not run in the page.

import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ORBIFOLDS, buildOrbifold } from '../src/orbifolds.js';
import { buildDomain } from '../src/domain.js';
import { commaSpine, printDiscs, darkShare, printBox, SHAPE, STOUT } from '../src/print.js';
import { fromKlein, toDisc, apply, mul, boost, rotation, form, onSheet } from '../src/h2.js';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const only = opt('--only', '').split(',').filter(Boolean), outDir = opt('--out', join(here, 'out')), WRITE = args.includes('--write');

/** The knobs of src/patterns/paisley.js that this search keeps; lengths in tile sizes (sqrt of the tile's area). */
const KN = {
  channel: 0.07, own: 0.06, bigMargin: 0.05, tipAbs: 0.02, solidMax: 0.62, ratioNext: 0.85, floor: 0.22, headMin: 0.12,
  slenderMin: 0.2, stoutMax: 0.26, maxMarks: 4, coverStop: 0.58, coverGoal: 0.45, curlBias: 0.15, bigCurls: [0.375, 0.5, 0.625, 0.75, 0.875, 1],
};
const NS = 40;                                                  // discs of a comma while searching

const spines = new Map();
function spine(sigma, e, stout, size, n = NS) {
  const key = `${sigma.toFixed(9)}|${e}|${stout}|${n}`;
  let S = spines.get(key);
  if (!S) { S = commaSpine(sigma, e, stout, (KN.tipAbs * size) / sigma, n); spines.set(key, S); if (spines.size > 60000) spines.clear(); }
  return S;
}
/** The unit comma's area, in head radii squared: half the head's disc and the tail's strip. */
function unitArea(e, stout, tip) {
  const K = stout ? STOUT : SHAPE, L = K.L0 + (K.L1 - K.L0) * e, q = K.taper, cEnd = Math.acos(Math.pow(K.tip, 1 / q));
  const tipB = Math.min(0.6, Math.max(K.tip, tip)), lift = (1 - tipB) / (1 - K.tip);
  let s = 0;
  for (let i = 0; i < 200; i++) { const t = (i + 0.5) / 200; s += tipB + lift * (Math.pow(Math.cos(cEnd * t), q) - K.tip); }
  return Math.PI / 2 + (2 * L * s) / 200;
}

/** Does the comma S placed by B keep `margin` from the tile's edges and `channel` from the obstacle discs? */
function fits(B, S, D, margin, obstacles, channel) {
  const c = S.c, R = S.R, E = D.edges, n = S.n;
  // the tip and the head first: they fail most often
  for (let k = 0; k <= n; k++) {
    const i = k === 0 ? n : k === 1 ? 0 : k - 1;
    const x = c[3 * i], y = c[3 * i + 1], w = c[3 * i + 2];
    const px = B[0] * x + B[1] * y + B[2] * w, py = B[3] * x + B[4] * y + B[5] * w, pw = B[6] * x + B[7] * y + B[8] * w;
    const need = Math.sinh(R[i] + margin);
    for (let j = 0; j < E.length; j++) { const nn = E[j].normal; if (px * nn[0] + py * nn[1] - pw * nn[2] < need) return false; }
    for (let j = 0; j < obstacles.length; j++) {
      const o = obstacles[j], ch = -(px * o.c[0] + py * o.c[1] - pw * o.c[2]);
      if (ch >= o.far) continue;                               // farther than any disc of a comma could need
      if (ch < Math.cosh(R[i] + o.R + channel)) return false;
    }
  }
  return true;
}

/** The largest head radius (hyperbolic) at which the comma of curl e at B fits, between lo and hi; 0 when none. */
function largest(B, e, stout, size, D, margin, obstacles, channel, lo, hi, steps = 12) {
  if (!fits(B, spine(lo, e, stout, size), D, margin, obstacles, channel)) return 0;
  if (fits(B, spine(hi, e, stout, size), D, margin, obstacles, channel)) return hi;
  for (let i = 0; i < steps; i++) {
    const mid = Math.sqrt(lo * hi);
    if (fits(B, spine(mid, e, stout, size), D, margin, obstacles, channel)) lo = mid; else hi = mid;
  }
  return lo;
}

const LADDER = 1.03;
/** The same on a ladder of sizes lo · LADDER^k (the grid's search: its spines are shared between heads and turns). */
function largestOnLadder(B, e, stout, size, D, margin, obstacles, channel, lo, hi) {
  const top = Math.floor(Math.log(hi / lo) / Math.log(LADDER));
  if (top < 0) return 0;
  const at = (k) => +(lo * LADDER ** k).toPrecision(12);
  if (!fits(B, spine(at(0), e, stout, size), D, margin, obstacles, channel)) return 0;
  let a = 0, b = top + 1;                                       // fits at a, not (known) at b
  if (fits(B, spine(at(top), e, stout, size), D, margin, obstacles, channel)) return at(top);
  b = top;
  while (b - a > 1) { const m = (a + b) >> 1; if (fits(B, spine(at(m), e, stout, size), D, margin, obstacles, channel)) a = m; else b = m; }
  return at(a);
}

function clearance(p, D, margin, obstacles, channel) {
  let m = Infinity;
  for (const e of D.edges) m = Math.min(m, Math.asinh(form(p, e.normal)) - margin);
  for (const o of obstacles) m = Math.min(m, Math.acosh(Math.max(1, -form(p, o.c))) - o.R - channel);
  return m;
}

function gridOf(D, steps) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of D.poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const h = Math.max(x1 - x0, y1 - y0) / steps, out = [];
  for (let y = y0 + h / 2; y < y1; y += h) for (let x = x0 + h / 2; x < x1; x += h) {
    if (x * x + y * y >= 1) continue;
    const p = fromKlein(x, y);
    if (D.contains(p)) out.push(p);
  }
  return out;
}

const areas = new Map();
function worthOf(sigma, e, stout, size) {
  const tip = Math.round((200 * KN.tipAbs * size) / sigma) / 200, key = `${e}|${stout}|${tip}`;
  let a = areas.get(key);
  if (a === undefined) { a = unitArea(e, stout, tip); areas.set(key, a); }
  return a * sigma * sigma * (1 + KN.curlBias * (1 - e));
}
const quant = (sigma, ladder) => ladder.find((s) => s <= sigma) ?? 0;

/** One comma: the best of a grid of heads, turns and curls, then polished. -> { p, turn, sigma, e, stout } or null. */
function grow(D, size, obstacles, margin, channel, cap, curls, stouts, turns, gridSteps, first = false) {
  const heads = gridOf(D, gridSteps), lo = (first ? 0.25 : 0.5) * KN.headMin * size;
  let best = null;
  const cands = [];
  for (const p of heads) {
    const room = clearance(p, D, margin, obstacles, channel);
    if (room < lo) continue;
    const Bp = boost(p), hi = Math.min(cap, room);
    for (let a = 0; a < turns; a++) {
      const turn = (2 * Math.PI * a) / turns, B = mul(Bp, rotation(turn));
      for (const e of curls) for (const stout of stouts) {
        const sigma = largestOnLadder(B, e, stout, size, D, margin, obstacles, channel, lo, hi);
        if (!sigma) continue;
        if (!allowed(sigma, stout, size, first)) continue;
        cands.push({ p, turn, sigma, e, stout, worth: worthOf(sigma, e, stout, size) });
      }
    }
  }
  cands.sort((a, b) => b.worth - a.worth);
  // polish the best few: small moves of the head and the turn, each time the largest size
  for (const c of cands.slice(0, 6)) {
    let cur = { ...c }, stepP = 0.03 * size, stepA = 0.09;
    for (let round = 0; round < 26; round++) {
      let improved = false;
      const kp = toKleinOf(cur.p);
      const tries = [];
      for (let d = 0; d < 8; d++) tries.push({ dp: [Math.cos((d * Math.PI) / 4) * stepP, Math.sin((d * Math.PI) / 4) * stepP], da: 0 });
      tries.push({ dp: [0, 0], da: stepA }, { dp: [0, 0], da: -stepA });
      for (const t of tries) {
        // a step of the head, in the Klein picture scaled back to hyperbolic size near the head
        const sc = 1 / (cur.p[2] * cur.p[2]), q = [kp[0] + t.dp[0] * sc, kp[1] + t.dp[1] * sc];
        if (q[0] * q[0] + q[1] * q[1] >= 1) continue;
        const p = fromKlein(q[0], q[1]);
        if (!D.contains(p)) continue;
        const room = clearance(p, D, margin, obstacles, channel);
        if (room < lo) continue;
        const turn = cur.turn + t.da, B = mul(boost(p), rotation(turn));
        const sigma = largest(B, cur.e, cur.stout, size, D, margin, obstacles, channel, lo, Math.min(cap, room), 16);
        if (!sigma || !allowed(sigma, cur.stout, size, first)) continue;
        const worth = worthOf(sigma, cur.e, cur.stout, size);
        if (worth > cur.worth * (1 + 1e-6)) { cur = { p, turn, sigma, e: cur.e, stout: cur.stout, worth }; improved = true; break; }
      }
      if (!improved) { stepP *= 0.6; stepA *= 0.6; }
    }
    if (!best || cur.worth > best.worth) best = cur;
  }
  return best;
}
const toKleinOf = (p) => [p[0] / p[2], p[1] / p[2]];
/** The cut a comma of this size may have: stout when small, slender when big (KN.slenderMin, KN.stoutMax). */
function allowed(sigma, stout, size, first) {
  if (first) return true;                                       // the big comma is as big as its tile lets it be
  const across = (2 * sigma) / size;
  if (across < KN.headMin) return false;
  return stout ? across <= KN.stoutMax : across >= KN.slenderMin;
}

function obstaclesOf(marks, size) {
  const out = [], capR = marks[0].sigma;                        // no later disc is larger than the big comma's head
  for (const m of marks) {
    const S = commaSpine(m.sigma, m.e, m.stout, m.tip, 64), B = mul(boost(m.p), rotation(m.turn));
    for (let i = 0; i <= S.n; i++) {
      const c = onSheet(apply(B, [S.c[3 * i], S.c[3 * i + 1], S.c[3 * i + 2]]));
      out.push({ c, R: S.R[i], far: Math.cosh(S.R[i] + KN.channel * size + capR) });
    }
  }
  return out;
}

function spanOf(m) {
  const S = commaSpine(m.sigma, m.e, m.stout, m.tip, 48);
  let s = 0;
  for (let i = 0; i <= S.n; i += 2) for (let j = i + 2; j <= S.n; j += 2) {
    const a = [S.c[3 * i], S.c[3 * i + 1], S.c[3 * i + 2]], b = [S.c[3 * j], S.c[3 * j + 1], S.c[3 * j + 2]];
    s = Math.max(s, Math.acosh(Math.max(1, -form(a, b))) + S.R[i] + S.R[j]);
  }
  return s;
}

function growPrint(O) {
  const D = buildDomain(O, O.seedOf(O.presets[0])), size = Math.sqrt(D.area), marks = [], turn = O.turn || 0;
  const t0 = performance.now();
  const big = grow(D, size, [], KN.bigMargin * size, 0, 0.5 * KN.solidMax * size, KN.bigCurls, [0], 36, 22, true);
  if (!big) throw new Error(`${O.id}: no comma fits the tile`);
  marks.push({ ...big, tip: (KN.tipAbs * size) / big.sigma });
  for (let k = 1; k < KN.maxMarks; k++) {
    const cover = darkShare(O, D, 90, marks.map((m) => markOfRow(rowOf(m, turn), turn)));
    if (cover >= KN.coverStop) break;
    const next = grow(D, size, obstaclesOf(marks, size), 0.5 * KN.own * size, KN.channel * size, KN.ratioNext * marks[0].sigma, [0, 0.25, 0.5, 0.75, 1], [0, 1], 24, 30);
    if (!next) break;
    const m = { ...next, tip: (KN.tipAbs * size) / next.sigma };
    if (spanOf(m) < KN.floor * size) break;
    marks.push(m);
  }
  const rows = marks.map((m) => rowOf(m, turn)), cover = darkShare(O, D, 140, rows.map((r) => markOfRow(r, turn)));
  console.error(`${O.id}: ${marks.length} commas, dark share ${(100 * cover).toFixed(0)} %, heads ${marks.map((m) => ((2 * m.sigma) / size).toFixed(2)).join(' ')} tile sizes across, curls ${marks.map((m) => m.e).join(' ')}, ${(performance.now() - t0).toFixed(0)} ms`);
  return { O, D, rows, cover };
}
/** A row of GROWN: the mark in the kaleidoscope's frame before its turn `t`. */
function rowOf(m, t) {
  const d = toDisc(m.p), K = m.stout ? STOUT : SHAPE, tip = m.tip > K.tip ? m.tip : 0, co = Math.cos(t), si = Math.sin(t);
  let turn = (m.turn - t) % (2 * Math.PI);
  if (turn < 0) turn += 2 * Math.PI;
  return [co * d[0] + si * d[1], -si * d[0] + co * d[1], turn, m.sigma, m.e, m.stout, tip].map((x) => +x.toPrecision(10));
}
/** ... and back: the mark of a row, in the turned frame (as print.js marksOf). */
function markOfRow(r, t) {
  const co = Math.cos(t), si = Math.sin(t);
  return { x: co * r[0] - si * r[1], y: si * r[0] + co * r[1], turn: r[2] + t, sigma: r[3], e: r[4], stout: r[5], tip: r[6] };
}

function picture(res) {
  const { O, D, rows } = res, marks = rows.map((r) => markOfRow(r, O.turn || 0)), box = printBox(D, 0.55), S = 900, sc = S / box[2];
  const X = (x) => ((x - box[0]) * sc).toFixed(2), Y = (y) => (S - (y - box[1]) * sc).toFixed(2);
  const discs = printDiscs(O, box, 0, marks);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}"><rect width="${S}" height="${S}" fill="#9ad5cc"/>`;
  s += '<g fill="#4fa397">';
  for (let k = 0; k < discs.length; k += 3) s += `<circle cx="${X(discs[k])}" cy="${Y(discs[k + 1])}" r="${(discs[k + 2] * sc).toFixed(2)}"/>`;
  s += '</g>';
  const outline = (g, stroke, width) => {
    let d = '';
    const n = D.poly.length;
    for (let i = 0; i < n; i++) for (let k = 0; k < 16; k++) {
      const a = D.poly[i], b = D.poly[(i + 1) % n], t = k / 16, p = fromKlein(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])), q = toDisc(g ? apply(g, p) : p);
      d += `${d ? 'L' : 'M'}${X(q[0])} ${Y(q[1])}`;
    }
    return `<path d="${d}Z" fill="none" stroke="${stroke}" stroke-width="${width}"/>`;
  };
  for (const e of D.edges) s += outline(e.g, '#ffffff', 1.2);
  s += outline(null, '#1c1c22', 2.4);
  s += `<text x="12" y="26" font-family="sans-serif" font-size="18" fill="#1c1c22">${O.label}: ${rows.length} commas, dark ${(100 * res.cover).toFixed(0)} %</text></svg>`;
  return s;
}

mkdirSync(outDir, { recursive: true });
const grown = {};
for (const def of ORBIFOLDS) {
  if (only.length && !only.includes(def.id)) continue;
  const res = growPrint(buildOrbifold(def));
  grown[def.id] = res.rows;
  writeFileSync(join(outDir, `print-${def.id.replace('*', 's')}.svg`), picture(res));
}
const text = Object.entries(grown).map(([id, rows]) => `  '${id}': [\n${rows.map((r) => `    [${r.join(', ')}],`).join('\n')}\n  ],`).join('\n');
console.log(text);
if (WRITE) {
  const file = join(here, '..', 'src', 'print.js'), src = readFileSync(file, 'utf8');
  const a = src.indexOf('export const GROWN = {'), b = src.indexOf('\n};', a);
  if (a < 0 || b < 0) throw new Error('print.js: no GROWN table');
  // keep the rows of the orbifolds that were not grown this time
  const old = {};
  for (const m of src.slice(a, b).matchAll(/'([^']+)': \[\n([\s\S]*?)\n  \],/g)) old[m[1]] = m[0];
  const all = ORBIFOLDS.map((d) => (grown[d.id] ? `  '${d.id}': [\n${grown[d.id].map((r) => `    [${r.join(', ')}],`).join('\n')}\n  ],` : old[d.id] ? `  ${old[d.id].trim()}` : null)).filter(Boolean).join('\n');
  writeFileSync(file, `${src.slice(0, a)}export const GROWN = {\n${all}${src.slice(b)}`);
  console.error('written to src/print.js');
}
