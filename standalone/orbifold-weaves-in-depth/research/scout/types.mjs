// types.mjs — scouting: the colour ("type") of every band as the page tells it, and what meets at each crossing point.
import path from 'node:path';
import { crossings, weave, linesOf, bandOf, tilesNear, modelOf, mdot, apply } from '../recipe/weavelab.mjs';
// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
const FN = path.join(process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..'), 'standalone/fenchel-nielsen/src');
const { piecesOf, doCut, setTw, setLen, refresh, encode, featuresOf, coneAt } = await import(path.join(FN, 'model.js'));
const { partOf, rankOf } = await import(path.join(FN, 'weaving.js'));
const { conePoint } = await import(path.join(FN, 'tree.js'));

export function build(sig, { seed = 0, R = 3.6, cutAll = true } = {}) {
  let s = (seed * 2654435761) % 4294967296; const rnd = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  const m = modelOf(sig);
  if (cutAll) for (let k = 0; k < 8; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
  if (seed) { for (const [id, cut] of Object.entries(m.st.cuts)) { if (cut.arc !== undefined) continue; setLen(m, id, Math.min(4.2, Math.max(1, cut.len * (1 + (rnd() - 0.5) * 0.5))), true); if (cut.mir === undefined) setTw(m, id, (rnd() - 0.5) * 0.7, true); } refresh(m); }
  const W = weave(m, null, { W0: 0.055 });
  const tiles = tilesNear(m.geo, R + 0.5), lines = linesOf(m, W, tiles, R).filter((l) => bandOf(W, l.k).half > 0);
  // copies of the cone points within R: every tile's ends that are features
  const pts = [], nF = m.st.orders.length, seen = new Set();
  for (const t of tiles) {
    const pp = m.st.pants[t.y];
    pp.forEach((e, i) => {
      if (e.f === undefined) return;
      const end = m.geo.hex[t.y].end[i]; if (!end || !end.P) return;
      const p = apply(t.M, end.P), key = Math.round(p[0] / p[2] * 1e5) + ',' + Math.round(p[1] / p[2] * 1e5) + ',' + e.f;
      if (p[2] <= Math.cosh(R) && !seen.has(key)) { seen.add(key); pts.push({ f: e.f, p }); }
    });
  }
  const type = new Map();
  for (const k of new Set(lines.map((l) => l.k))) { const part = partOf(lines, k, pts, nF); type.set(k, part ? (part.sep ? rankOf(part, nF) : -1) : null); }
  return { m, W, tiles, lines, pts, type, nF, state: encode(m) };
}

/** Groups of crossings that share a point: [{ p, lines: Set of line indices }]. */
export function points(lines, X, tol = 1e-9) {
  const out = [];
  for (const x of X) {
    let g = out.find((q) => q.p[2] * x.p[2] - q.p[0] * x.p[0] - q.p[1] * x.p[1] < 1 + tol);
    if (!g) out.push(g = { p: x.p, lines: new Set() });
    g.lines.add(x.i); g.lines.add(x.j);
  }
  return out;
}

if (process.argv[1].endsWith('types.mjs')) {
  const sig = process.argv[2] || '3333', seed = Number(process.argv[3] || 0), R = Number(process.argv[4] || 3.4);
  const S = build(sig, { seed, R }), X = crossings(S.lines, R - 0.3), P = points(S.lines, X);
  console.log(sig, 'seed', seed, 'state', S.state);
  console.log('classes in sight:', [...S.type].map(([k, t]) => `#${k} len ${S.W.classes[k].len.toFixed(3)} type ${t}`).join(' | '));
  const tally = new Map();
  for (const g of P) {
    const ts = [...g.lines].map((i) => S.type.get(S.lines[i].k)), kinds = [...new Set(ts)].sort(), near = S.pts.find((q) => q.p[2] * g.p[2] - q.p[0] * g.p[0] - q.p[1] * g.p[1] < 1 + 1e-8);
    const key = `${g.lines.size} lines, types {${kinds.join(',')}}${near ? ' AT cone point of order ' + S.m.st.orders[near.f] : ''}`;
    tally.set(key, (tally.get(key) || 0) + 1);
  }
  console.log('crossing points', P.length, 'from', X.length, 'pairwise crossings');
  for (const [k, v] of [...tally].sort()) console.log('  ', v, 'x', k);
}
