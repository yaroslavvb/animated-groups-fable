// rps-events.mjs — scouting: where would a CYCLIC order of the three partition colours go wrong?
//
// The rule: at a crossing of two bands of different types the one whose type "beats" the other's is on top
// (0 over 1, 1 over 2, 2 over 0); bands of one type are one fill, as on the page. Nothing ever flips under this
// rule. What can go wrong is a place where three bands of three different types overlap in one region: there the
// cyclic order has no top. For three lines a, b, c of three types that cross pairwise in a small triangle with
// sides s_a, s_b, s_c (the side on each line) and area A, bands of half-widths w_a, w_b, w_c have a common point iff
//     rho = 2A / (w_a s_a + w_b s_b + w_c s_c) <= 1         (Euclidean, exact to first order for a small triangle)
// (rho = inradius / half-width when the three are equally wide). rho = 0: the three lines pass through one point.
//
//   node rps-events.mjs <sig> len <tw> [steps] [from] [to]      sweep the cut's Length at a fixed Twist
//   node rps-events.mjs <sig> tw <len> [steps] [from] [to]      sweep the Twist at a fixed Length
import path from 'node:path';
import { weave, linesOf, bandOf, tilesNear, modelOf, apply, mdot, mcross } from '../recipe/weavelab.mjs';
// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
const { piecesOf, doCut, setTw, setLen, refresh, encode } = await import(path.join(FN, 'model.js'));
const { partOf, rankOf } = await import(path.join(FN, 'weaving.js'));

const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];
const cosh = (u, v) => u[2] * v[2] - u[0] * v[0] - u[1] * v[1];
const dist = (u, v) => Math.acosh(Math.max(1, cosh(u, v)));
function meet(a, b) {
  const c = mdot(a, b); if (!(Math.abs(c) < 1 - 1e-12)) return null;
  const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1]; if (!(s > 0)) return null;
  const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s); return [q[0] * k, q[1] * k, q[2] * k];
}

export function start(sig) {
  const m = modelOf(sig);
  for (let k = 0; k < 8; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
  const ids = Object.entries(m.st.cuts).filter(([, c]) => c.arc === undefined).map(([id]) => id);
  return { m, ids };
}

/** The scene at the model's present state: lines in sight with type and half-width, and the worst three-type triangle. */
export function look(m, prev, { R = 3.0, Rx = 1.7, near = 1.2 } = {}) {
  const W = weave(m, prev, { W0: 0.055 });
  const tiles = tilesNear(m.geo, R + 0.5), all = linesOf(m, W, tiles, R), lines = all.filter((l) => bandOf(W, l.k).half > 0);
  const pts = [], nF = m.st.orders.length, seen = new Set();
  for (const t of tiles) m.st.pants[t.y].forEach((e, i) => {
    if (e.f === undefined) return;
    const end = m.geo.hex[t.y].end[i]; if (!end || !end.P) return;
    const p = apply(t.M, end.P), key = Math.round(p[0] / p[2] * 1e5) + ',' + Math.round(p[1] / p[2] * 1e5) + ',' + e.f;
    if (p[2] <= Math.cosh(R) && !seen.has(key)) { seen.add(key); pts.push({ f: e.f, p }); }
  });
  const type = new Map(), half = new Map();
  for (const k of new Set(lines.map((l) => l.k))) { const part = partOf(lines, k, pts, nF); type.set(k, part && part.sep ? rankOf(part, nF) : null); half.set(k, bandOf(W, k).half); }
  const by = [[], [], []];
  for (const l of lines) { const t = type.get(l.k); if (t === 0 || t === 1 || t === 2) by[t].push(l); }
  let worst = null, count = 0, over = 0;
  const zx = Math.cosh(Rx);
  for (const a of by[0]) for (const b of by[1]) {
    const pab = meet(a.n, b.n); if (!pab || pab[2] > zx) continue;
    for (const c of by[2]) {
      // c must pass near the crossing of a and b for the triangle to be small
      if (Math.abs(side(c.n, pab)) > Math.sinh(near)) continue;
      const pac = meet(a.n, c.n), pbc = meet(b.n, c.n); if (!pac || !pbc) continue;
      const sc = dist(pac, pbc), sa = dist(pab, pac), sb = dist(pab, pbc);          // the side on c, on a, on b
      if (Math.max(sa, sb, sc) > near) continue;
      const s = (sa + sb + sc) / 2, A = Math.sqrt(Math.max(0, s * (s - sa) * (s - sb) * (s - sc)));
      const wa = half.get(a.k), wb = half.get(b.k), wc = half.get(c.k), rho = 2 * A / (wa * sa + wb * sb + wc * sc);
      count++; if (rho <= 1) over++;
      if (!worst || rho < worst.rho) worst = { rho, sides: [sa, sb, sc], w: [wa, wb, wc], ks: [a.k, b.k, c.k], lens: [a.k, b.k, c.k].map((k) => W.classes[k].len) };
    }
  }
  const sight = [...type].map(([k, t]) => ({ k, t, len: W.classes[k].len, half: half.get(k) })).sort((u, v) => u.len - v.len);
  return { W, sight, worst, count, over, lmin: W.lmin };
}

if (process.argv[1].endsWith('rps-events.mjs')) {
  const sig = process.argv[2] || '3333', mode = process.argv[3] || 'tw', fixed = Number(process.argv[4] ?? (mode === 'tw' ? 2.4 : 0.1));
  const steps = Number(process.argv[5] || 120), from = Number(process.argv[6] ?? (mode === 'tw' ? -0.5 : 0.8)), to = Number(process.argv[7] ?? (mode === 'tw' ? 0.5 : 5.5));
  const { m, ids } = start(sig), id = ids[0];
  let prev = null, minRho = Infinity, at = null, overSteps = 0, zeroDips = [], last = null, tri = 0;
  const t0 = performance.now(), rows = [];
  for (let i = 0; i <= steps; i++) {
    const v = from + (to - from) * i / steps;
    if (mode === 'tw') { setLen(m, id, fixed, true); setTw(m, id, v, true); } else { setLen(m, id, v, true); setTw(m, id, fixed, true); }
    refresh(m);
    const L = look(m, prev); prev = L.W;
    const rho = L.worst ? L.worst.rho : Infinity;
    rows.push({ v, rho, n: L.sight.length, types: L.sight.map((s) => s.t).join(''), tri: L.count, over: L.over });
    if (L.over) overSteps++;
    tri += L.count;
    if (rho < minRho) { minRho = rho; at = { v, worst: L.worst, sight: L.sight, state: encode(m) }; }
  }
  // local minima of rho below 1 (candidate triple points)
  for (let i = 1; i < rows.length - 1; i++) if (rows[i].rho < 1 && rows[i].rho <= rows[i - 1].rho && rows[i].rho <= rows[i + 1].rho) zeroDips.push(rows[i]);
  console.log(`${sig} sweep ${mode} (${from}..${to}, ${steps} steps) at ${mode === 'tw' ? 'Length' : 'Twist'} ${fixed}: ${(performance.now() - t0).toFixed(0)} ms`);
  console.log(`  three-type triangles seen (all steps) ${tri}; steps with an overlap of three types (rho <= 1): ${overSteps} of ${steps + 1}; least rho ${minRho.toFixed(4)}`);
  if (at) console.log(`  least at ${mode} = ${at.v.toFixed(4)}: sides ${at.worst ? at.worst.sides.map((x) => x.toFixed(4)).join(' ') : '-'} | half-widths ${at.worst ? at.worst.w.map((x) => x.toFixed(4)).join(' ') : '-'} | lengths ${at.worst ? at.worst.lens.map((x) => x.toFixed(3)).join(' ') : '-'} | lmin ${at.sight.length ? at.sight[0].len.toFixed(3) : '-'}\n  state ${at.state}`);
  console.log('  dips below 1:', zeroDips.map((r) => `${r.v.toFixed(4)}:${r.rho.toFixed(3)}`).join(' ') || 'none');
  console.log('  classes in sight by step (count:types) ', [...new Set(rows.map((r) => r.n + ':' + r.types))].join(' | '));
}
