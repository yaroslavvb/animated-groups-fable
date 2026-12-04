// tools/three-always.mjs — "one band of each colour, at every shape" (SPEC section 8, census: three-always).
//
// With exactly one band of each type on a sphere with four point features (the shortest class of each of PQ|RS,
// PR|QS, PS|QR, found with a wide window: lib/engine.mjs sceneOf { classes: 'shortestPerType' }, the window of
// RES/scout/three-always.mjs, CUT 30, which reaches classes up to LMAX 8.6 - 0.2 lmin), over a 17 x 5 grid of the cut's
// (Length, Twist) (Lengths 0.6 to 7 evenly in log, Twists -0.5 to 0.5, the old script's grid): in how many states all
// three types are found within the engine's reach, their greatest length, and the least clearance of the three bands
// under the cyclic rule, at the page's widths and at the full half-width 0.055.
//
// The page's widths here: the narrowing min(1, 0.032 lmin / 0.055) of the page at the state (lmin: the shortest class
// the page's own window shows), and no fade (the fade belongs to the page's window; sceneOf's pageHalf in this mode).
// The clearance is exact and searched over the whole orbifold, as tools/census.mjs does (cycleClearance: every
// triangle of the three has a copy with a corner on the line of its shortest class nearest the middle); where the
// three classes are long the lines are listed farther out, until the search is complete.
//
//   node tools/three-always.mjs [--sigs 3333,3344,...] [--out data/facts/three.json] [--jsonl FILE]
//
// About 2,000 walks of the wide window: run it on the mini (SPEC section 6).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sceneOf, PAGE } from '../lib/engine.mjs';
import { linesOf } from '../../fenchel-nielsen/src/weave.js';
import { scene as patternScene } from '../../fenchel-nielsen/src/pattern.js';
import { cutSurface, stateTo, cycleClearance, STUDY, RES, W_FULL } from './census.mjs';

export const SIGS = ['3333', '3344', '3457', '4567', '9999', '2223', '2345', 'iiii'];
/** The old script's grid: node three-always.mjs <sig> 16 4 (17 Lengths 0.6 .. 7 evenly in log, 5 Twists). */
export const NL = 17, NT = 5, LA = 0.6, LB = 7;
/** Triangles looked for up to this clearance at the full width (above the census's 6: the least values here run higher). */
const RHO_MAX3 = 8;
/** Radii the lines of the three classes are listed to, in turn, until the search is complete. */
const RADII3 = [4.3, 5.5, 6.5, 7.5];
/** What RES/results/orchestrator-scouting.md section 2 reports for the old script (every band at 0.055; iiii not run). */
const OLD = {
  3333: { allThree: 82, longest: 7.71, least: 2.53 }, 3344: { allThree: 82, longest: 8.38, least: 2.33 },
  3457: { allThree: 72, longest: 7.95, least: 2.41 }, 4567: { allThree: 69, longest: 8.39, least: 3.26 },
  9999: { allThree: 42, longest: 7.31, least: 4.25 }, 2223: { allThree: 76, longest: 4.43, least: 2.41 },
  2345: { allThree: 82, longest: 7.24, least: 0.15 },
};

const r5 = (v) => Math.round(v * 1e5) / 1e5;
export function grid3() {
  const lens = Array.from({ length: NL }, (_, i) => r5(LA * Math.pow(LB / LA, i / (NL - 1))));
  const tws = Array.from({ length: NT }, (_, j) => r5(-0.5 + j / (NT - 1)));
  return { lens, tws };
}

/** W with only the chords of the classes in keep (so that linesOf lists their lines alone, far out). */
function only(W, keep) {
  const pack = new Map();
  for (const [ty, pk] of W.pack) {
    const a = [];
    for (let j = 0; j < pk.m; j++) if (keep.has(pk.a[4 * j + 3])) a.push(pk.a[4 * j], pk.a[4 * j + 1], pk.a[4 * j + 2], pk.a[4 * j + 3]);
    if (a.length) pack.set(ty, { m: a.length / 4, a: Float64Array.from(a) });
  }
  return { ...W, pack };
}

/** One state: the shortest class of each type, and the least clearance of their bands (page widths, full width). */
export function stateOf3(addr) {
  let S;
  try { S = sceneOf(addr, { classes: 'shortestPerType' }); } catch (e) { return { found: [], why: String(e && e.message).slice(0, 160) }; }
  const three = S.classes.filter((c) => c.separating && (c.type === 0 || c.type === 1 || c.type === 2));
  const found = three.map((c) => ({ type: c.type, len: c.len, k: c.k, pageHalf: c.pageHalf, colourName: c.colourName }));
  const res = { found, wide: S.wide, lmin: S.W && S.W.lmin, lens: found.map((c) => c.len) };
  if (new Set(found.map((c) => c.type)).size < 3) return res;
  // the lines of the three, as far out as the search needs
  const keep = new Set(found.map((c) => c.k)), Wk = only(S.W, keep);
  let cc = null, R = 0, capped = false;
  for (const Ri of RADII3) {
    R = Ri;
    const lines = Ri <= S.R ? S.lines.filter((l) => keep.has(l.k)) : linesOf(S.m, Wk, patternScene(S.m, Ri + 0.3).tiles, Ri);
    if (lines.capped) { capped = true; break; }
    cc = cycleClearance({ classes: found, lines, R: Ri }, RHO_MAX3);
    if (cc.incomplete === 0) break;
  }
  return { ...res, R, capped, incomplete: cc ? cc.incomplete : null, need: cc ? cc.need : null, ex: cc ? cc.ex : [Infinity, Infinity], fo: cc ? cc.fo : [Infinity, Infinity], tris: cc ? cc.tris : 0, at: cc ? cc.at : [null, null] };
}

const fix = (x, d = 5) => (Number.isFinite(x) ? +x.toFixed(d) : null);
const rhoText = (x) => (x === null ? `above ${RHO_MAX3}` : x < 5e-7 ? '0' : x.toPrecision(Math.abs(x - 1) < 0.01 ? 4 : 3));

export function surface3(sig) {
  const t0 = performance.now(), { lens, tws } = grid3(), { m, id } = cutSurface(sig);
  const out = { sig, states: 0, allThree: 0, longest: 0, longestAt: null, notAll: [], incomplete: 0, capped: 0, radii: {}, least: { page: null, full: null }, at: { page: null, full: null }, firstOrder: { page: null, full: null } };
  const least = [Infinity, Infinity], fol = [Infinity, Infinity];
  for (const len of lens) for (const tw of tws) {
    const addr = stateTo(m, id, len, tw), s = stateOf3(addr);
    out.states++;
    const types = new Set(s.found.map((c) => c.type));
    if (types.size < 3) { out.notAll.push({ state: addr, found: s.found.map((c) => [c.type, +c.len.toFixed(3)]), why: s.why || null }); continue; }
    out.allThree++;
    const mx = Math.max(...s.lens);
    if (mx > out.longest) { out.longest = mx; out.longestAt = addr; }
    if (s.incomplete) out.incomplete++;
    if (s.capped) out.capped++;
    out.radii[s.R] = (out.radii[s.R] || 0) + 1;
    for (let w = 0; w < 2; w++) {
      if (s.ex[w] < least[w]) { least[w] = s.ex[w]; const a = s.at[w]; out.at[w ? 'full' : 'page'] = { state: addr, lens: s.found.map((c) => +c.len.toFixed(4)), wide: +s.wide.toFixed(4), triangle: a ? { lens: a.lens.map((x) => +x.toFixed(4)), sides: a.sides.map((x) => +x.toFixed(4)) } : null }; }
      if (s.fo[w] < fol[w]) fol[w] = s.fo[w];
    }
  }
  out.least = { page: fix(least[0]), full: fix(least[1]), pageReady: rhoText(fix(least[0])), fullReady: rhoText(fix(least[1])) };
  out.firstOrder = { page: fix(fol[0]), full: fix(fol[1]) };
  out.longest = +out.longest.toFixed(4);
  out.longestReady = out.longest.toFixed(2);
  out.allThreeReady = `${out.allThree} of ${out.states}`;
  out.ms = Math.round(performance.now() - t0);
  return out;
}

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a.startsWith('--')) o[a.slice(2)] = i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[++i] : true; else o._.push(a); }
  return o;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const sigs = args.sigs ? String(args.sigs).split(',') : SIGS;
  const jsonl = args.jsonl || path.join(RES, 'build/census/three.jsonl');
  fs.mkdirSync(path.dirname(jsonl), { recursive: true });
  const rows = [];
  for (const sig of sigs) {
    let r;
    try { r = surface3(sig); } catch (e) { r = { sig, err: String(e && e.message).slice(0, 300) }; }
    rows.push(r);
    fs.appendFileSync(jsonl, JSON.stringify(r) + '\n');
    console.error(`${sig}: ${r.err ? 'error ' + r.err : `all three in ${r.allThreeReady}, longest ${r.longestReady}, least rho ${r.least.pageReady} (page) ${r.least.fullReady} (full), ${(r.ms / 1000).toFixed(1)} s`}`);
  }
  const { lens, tws } = grid3();
  const facts = {
    about: "With exactly one band of each type (the shortest class of each of PQ|RS, PR|QS, PS|QR, found with a wide window) on eight spheres with four point features: in how many states of a 17 x 5 grid all three types are found within the engine's reach, their greatest length, and the least exact clearance of the three bands under the cyclic rule (searched over the whole orbifold).",
    tool: 'tools/three-always.mjs',
    grid: { nL: NL, nT: NT, states: NL * NT, lengths: [LA, LB], twists: [-0.5, 0.5], lens, tws, ready: `${NL} Lengths from ${LA} to ${LB}, evenly in log, by ${NT} Twists from −0.5 to 0.5` },
    reach: "lib/engine.mjs sceneOf { classes: 'shortestPerType' }: weave.js with CUT 30 (FADE0 29), so classes up to LMAX 8.6 less 0.2 times the shortest; a type whose shortest class is longer is not found",
    widths: { page: "0.055 times the page's narrowing min(1, 0.032 lmin / 0.055) at the state (no fade)", full: W_FULL },
    rhoMax: RHO_MAX3,
    surfaces: Object.fromEntries(rows.map((r) => [r.sig, r])),
    old: { source: 'RES/results/orchestrator-scouting.md section 2 (node three-always.mjs <sig> 16 4; every band at 0.055; the window of the picture and the first-order formula)', rows: OLD },
  };
  // where the least triangle at full width has a side longer than the old script's cut (near = 1.3), it could not see it
  const side = (r, w) => (r.at && r.at[w] && r.at[w].triangle ? Math.max(...r.at[w].triangle.sides) : null);
  facts.compare = {
    oldSideCut: 1.3,
    fullLeastBeyondOldCut: rows.filter((r) => side(r, 'full') > 1.3).map((r) => [r.sig, +side(r, 'full').toFixed(3)]),
    pageLeastBeyondOldCut: rows.filter((r) => side(r, 'page') > 1.3).map((r) => [r.sig, +side(r, 'page').toFixed(3)]),
    overlapFull: rows.filter((r) => r.least && r.least.full !== null && r.least.full <= 1).map((r) => r.sig),
    overlapPage: rows.filter((r) => r.least && r.least.page !== null && r.least.page <= 1).map((r) => r.sig),
  };
  const out = args.out || path.join(STUDY, 'data/facts/three.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(facts, null, 1) + '\n');
  console.log(`-> ${out}`);
}
