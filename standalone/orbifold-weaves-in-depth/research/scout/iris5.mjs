// iris5.mjs — scouting: a rule by colour for FIVE point features. A band's type is the pair {i, j} it carves off
// (an edge of K5). The "iris" rule: two types that share a feature j, {i, j} and {j, k}: {i, j} is on top iff
// i, j, k run counterclockwise round a circle on which the features stand in order 0..4. At each feature the four
// types round it are then in a linear order (a pile), and each triangle {ij, jk, ki} of K5 is cyclic.
// Types that share no feature: the lower rank on top (a fallback; such bands seldom cross).
// For random states: every small triangle of three types, what kind of triple it is, whether its three crossings
// are cyclic under the rule, and its clearance rho (rps-events.mjs).
//   node iris5.mjs <sig> [states] [seed]
import path from 'node:path';
import { weave, linesOf, bandOf, tilesNear, apply, mdot, mcross } from '../recipe/weavelab.mjs';
import { start } from './rps-events.mjs';
// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
const { setTw, setLen, refresh, encode } = await import(path.join(FN, 'model.js'));
const { partOf } = await import(path.join(FN, 'weaving.js'));
const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];
const dist = (u, v) => Math.acosh(Math.max(1, u[2] * v[2] - u[0] * v[0] - u[1] * v[1]));
const bits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };
function meet(a, b) {
  const c = mdot(a, b); if (!(Math.abs(c) < 1 - 1e-12)) return null;
  const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1]; if (!(s > 0)) return null;
  const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s); return [q[0] * k, q[1] * k, q[2] * k];
}
const sig = process.argv[2] || '33333', N = Number(process.argv[3] || 400), seed = Number(process.argv[4] || 1);
let s = (seed * 2654435761) % 4294967296; const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
const { m, ids } = start(sig), nF = m.st.orders.length, full = (1 << nF) - 1;
if (nF !== 5) throw new Error('five features');
const pairOf = (mask) => (bits(mask) === 2 ? mask : ~mask & full);                    // the two features carved off, as bits
const ccw = (i, j, k) => (i < j && j < k) || (j < k && k < i) || (k < i && i < j);
/** Is type a on top of type b (pairs as bits)? */
function over(a, b) {
  const sh = a & b;
  if (!sh) return a < b;                                                              // fallback
  const j = Math.log2(sh), i = Math.log2(a ^ sh), k = Math.log2(b ^ sh);
  return ccw(i, j, k);
}
const kindOf3 = (a, b, c) => { const u = a | b | c, n = bits(u), common = a & b & c; return common ? 'star' : n === 3 ? 'triangle' : n === 4 ? (bits(a & b) + bits(a & c) + bits(b & c) === 2 ? 'path' : 'other4') : 'other5'; };
const R = 3.0, Rx = 1.6, near = 1.2, zx = Math.cosh(Rx);
const tally = new Map(), least = new Map();
let states = 0, t0 = performance.now(), nTypes = 0;
for (let it = 0; it < N; it++) {
  for (const id of ids) { setLen(m, id, 1.3 * Math.pow(3.6, rnd()), true); setTw(m, id, rnd() - 0.5, true); }
  refresh(m);
  let W; try { W = weave(m, null, { W0: 0.055 }); } catch (e) { continue; }
  const tiles = tilesNear(m.geo, R + 0.5), lines = linesOf(m, W, tiles, R).filter((l) => bandOf(W, l.k).half > 0);
  const pts = [], seen = new Set();
  for (const t of tiles) m.st.pants[t.y].forEach((e, i) => {
    if (e.f === undefined) return;
    const end = m.geo.hex[t.y].end[i]; if (!end || !end.P) return;
    const p = apply(t.M, end.P), key = Math.round(p[0] / p[2] * 1e5) + ',' + Math.round(p[1] / p[2] * 1e5) + ',' + e.f;
    if (p[2] <= Math.cosh(R) && !seen.has(key)) { seen.add(key); pts.push({ f: e.f, p }); }
  });
  const type = new Map(), half = new Map();
  for (const k of new Set(lines.map((l) => l.k))) { const part = partOf(lines, k, pts, nF); if (part && part.sep) { type.set(k, pairOf(part.mask)); half.set(k, bandOf(W, k).half); } }
  states++; nTypes += new Set(type.values()).size;
  const L = lines.filter((l) => type.has(l.k));
  for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
    const ta = type.get(L[a].k), tb = type.get(L[b].k); if (ta === tb) continue;
    const pab = meet(L[a].n, L[b].n); if (!pab || pab[2] > zx) continue;
    for (let c = b + 1; c < L.length; c++) {
      const tc = type.get(L[c].k); if (tc === ta || tc === tb) continue;
      if (Math.abs(side(L[c].n, pab)) > Math.sinh(near)) continue;
      const pac = meet(L[a].n, L[c].n), pbc = meet(L[b].n, L[c].n); if (!pac || !pbc) continue;
      const sc = dist(pac, pbc), sa = dist(pab, pac), sb = dist(pab, pbc); if (Math.max(sa, sb, sc) > near) continue;
      const sp = (sa + sb + sc) / 2, A = Math.sqrt(Math.max(0, sp * (sp - sa) * (sp - sb) * (sp - sc)));
      const rho = 2 * A / (half.get(L[a].k) * sa + half.get(L[b].k) * sb + half.get(L[c].k) * sc);
      const ab = over(ta, tb), bc = over(tb, tc), ca = over(tc, ta), cyclic = ab === bc && bc === ca;
      const key = kindOf3(ta, tb, tc) + (cyclic ? ' cyclic' : ' piled');
      const cur = tally.get(key) || { n: 0, over: 0 }; cur.n++; if (rho <= 1) cur.over++; tally.set(key, cur);
      const lo = least.get(key); if (!lo || rho < lo.rho) least.set(key, { rho, state: encode(m), sides: [sa, sb, sc] });
    }
  }
}
console.log(`${sig}: ${states} random states in ${(performance.now() - t0).toFixed(0)} ms; types in sight per state ${(nTypes / states).toFixed(2)}`);
for (const [k, v] of [...tally].sort()) { const lo = least.get(k); console.log(`  ${k.padEnd(18)} triangles ${String(v.n).padStart(7)}  with the three overlapping (rho<=1) ${String(v.over).padStart(6)}  least rho ${lo.rho.toFixed(3)}  sides ${lo.sides.map((x) => x.toFixed(2)).join(' ')}  ${lo.state}`); }
