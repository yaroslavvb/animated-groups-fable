// three-always.mjs — scouting: "one band of each colour, always". For a sphere with four features: at each state
// the shortest class of each of the three types (searched with a wide window), their lengths, and the clearance rho
// of the triangles of those three (rps-events.mjs) with every band at the page's full half-width.
//   node three-always.mjs <sig> [nLen] [nTw]
import path from 'node:path';
import { weave, linesOf, tilesNear, apply, mdot, mcross } from '../recipe/weavelab.mjs';
import { start } from './rps-events.mjs';
// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
const { setTw, setLen, refresh, encode } = await import(path.join(FN, 'model.js'));
const { partOf, rankOf } = await import(path.join(FN, 'weaving.js'));
const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];
const dist = (u, v) => Math.acosh(Math.max(1, u[2] * v[2] - u[0] * v[0] - u[1] * v[1]));
function meet(a, b) {
  const c = mdot(a, b); if (!(Math.abs(c) < 1 - 1e-12)) return null;
  const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1]; if (!(s > 0)) return null;
  const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s); return [q[0] * k, q[1] * k, q[2] * k];
}
const sig = process.argv[2] || '3333', nL = Number(process.argv[3] || 24), nT = Number(process.argv[4] || 8);
const { m, ids } = start(sig), id = ids[0], nF = 4, R = 3.0, Rx = 1.7, near = 1.3, w = 0.055;
let states = 0, all3 = 0, minRho = Infinity, at = null, ms = 0, maxLen = 0, lost = [];
for (let i = 0; i <= nL; i++) {
  const len = 0.6 * Math.pow(7 / 0.6, i / nL);
  for (let j = 0; j <= nT; j++) {
    const tw = -0.5 + j / nT;
    setLen(m, id, len, true); setTw(m, id, tw, true); refresh(m);
    const t0 = performance.now();
    let W; try { W = weave(m, null, { W0: w, CUT: 30, FADE0: 29 }); } catch (e) { lost.push(`${len.toFixed(2)}/${tw}: ${e.message}`); continue; }
    ms += performance.now() - t0; states++;
    const tiles = tilesNear(m.geo, R + 0.5), lines = linesOf(m, W, tiles, R);
    const pts = [], seen = new Set();
    for (const t of tiles) m.st.pants[t.y].forEach((e, q) => {
      if (e.f === undefined) return;
      const end = m.geo.hex[t.y].end[q]; if (!end || !end.P) return;
      const p = apply(t.M, end.P), key = Math.round(p[0] / p[2] * 1e5) + ',' + Math.round(p[1] / p[2] * 1e5) + ',' + e.f;
      if (p[2] <= Math.cosh(R) && !seen.has(key)) { seen.add(key); pts.push({ f: e.f, p }); }
    });
    const best = [null, null, null];
    for (const k of new Set(lines.map((l) => l.k))) {
      const part = partOf(lines, k, pts, nF); if (!part || !part.sep) continue;
      const t = rankOf(part, nF); if (t < 0 || t > 2) continue;
      if (best[t] === null || W.classes[k].len < W.classes[best[t]].len) best[t] = k;
    }
    if (best.some((b) => b === null)) { lost.push(`${len.toFixed(2)}/${tw.toFixed(3)}: types found ${best.map((b) => (b === null ? '-' : W.classes[b].len.toFixed(2))).join(' ')} capped ${W.capped || ''} lmin ${W.lmin && W.lmin.toFixed(2)}`); continue; }
    all3++;
    const lens = best.map((k) => W.classes[k].len); maxLen = Math.max(maxLen, ...lens);
    const by = best.map((k) => lines.filter((l) => l.k === k)), zx = Math.cosh(Rx);
    for (const a of by[0]) for (const b of by[1]) {
      const pab = meet(a.n, b.n); if (!pab || pab[2] > zx) continue;
      for (const c of by[2]) {
        if (Math.abs(side(c.n, pab)) > Math.sinh(near)) continue;
        const pac = meet(a.n, c.n), pbc = meet(b.n, c.n); if (!pac || !pbc) continue;
        const sc = dist(pac, pbc), sa = dist(pab, pac), sb = dist(pab, pbc); if (Math.max(sa, sb, sc) > near) continue;
        const sp = (sa + sb + sc) / 2, A = Math.sqrt(Math.max(0, sp * (sp - sa) * (sp - sb) * (sp - sc))), rho = 2 * A / (w * (sa + sb + sc));
        if (rho < minRho) { minRho = rho; at = { len, tw, sides: [sa, sb, sc], lens, state: encode(m) }; }
      }
    }
  }
}
console.log(`${sig}: ${states} states (Length 0.6..7 x Twist -0.5..0.5), search ${(ms / Math.max(1, states)).toFixed(1)} ms a state; all three types found in ${all3}; longest of the three ${maxLen.toFixed(2)}`);
console.log(`  least clearance rho (all at half-width ${w}) = ${minRho === Infinity ? '-' : minRho.toFixed(3)}` + (at ? ` at Length ${at.len.toFixed(3)} Twist ${at.tw.toFixed(3)}: sides ${at.sides.map((x) => x.toFixed(3)).join(' ')}, lengths ${at.lens.map((x) => x.toFixed(2)).join(' ')}  ${at.state}` : ''));
if (lost.length) console.log(`  not all three (${lost.length}):`, lost.slice(0, 6).join(' | '));
