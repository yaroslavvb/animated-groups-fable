// The three states three-always.mjs counts as "not all three" on 3333 (Length 7; Twist -0.5, 0, 0.5), replayed on
// its own path (start, setLen, setTw, refresh), and read with the scan's window R = 3 and with wider ones: the
// shortest class of each type that partOf can tell, and the weave's shortest classes (is any type past LMAX 8.6?).
import path from 'node:path';
// (copy in orbifold-weaves-in-depth/research: the page's modules of the repo this file sits in; was a fixed path)
const FN = path.resolve(import.meta.dirname, '../../../fenchel-nielsen/src');
const { weave, linesOf, LMAX } = await import(path.join(FN, 'weave.js'));
const { partOf, rankOf } = await import(path.join(FN, 'weaving.js'));
const { setTw, setLen, refresh, makeModel, parseSignature, piecesOf, doCut, encode } = await import(path.join(FN, 'model.js'));
const { tilesNear } = await import(path.join(FN, 'tree.js'));
const { apply } = await import(path.join(FN, 'hyp.js'));
function best(m, W, R) {
  const tiles = tilesNear(m.geo, R + 0.5), lines = linesOf(m, W, tiles, R);
  const pts = [], seen = new Set();
  for (const t of tiles) m.st.pants[t.y].forEach((e, q) => {
    if (e.f === undefined) return;
    const end = m.geo.hex[t.y].end[q]; if (!end || !end.P) return;
    const p = apply(t.M, end.P), key = Math.round(p[0] / p[2] * 1e5) + ',' + Math.round(p[1] / p[2] * 1e5) + ',' + e.f;
    if (p[2] <= Math.cosh(R) && !seen.has(key)) { seen.add(key); pts.push({ f: e.f, p }); }
  });
  const b = [null, null, null];
  for (const k of new Set(lines.map((l) => l.k))) {
    const part = partOf(lines, k, pts, 4); if (!part || !part.sep) continue;
    const t = rankOf(part, 4); if (t < 0 || t > 2) continue;
    if (b[t] === null || W.classes[k].len < W.classes[b[t]].len) b[t] = k;
  }
  return { lines: lines.length, pts: pts.length, b: b.map((k) => (k === null ? '-' : W.classes[k].len.toFixed(3))).join(' ') };
}
const m = makeModel(parseSignature('3333'));
for (let k = 0; k < 8; k++) { const open = piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
const id = Object.entries(m.st.cuts).filter(([, c]) => c.arc === undefined).map(([i]) => i)[0];
console.log('LMAX', LMAX);
for (const tw of [-0.5, 0, 0.5]) {
  setLen(m, id, 7, true); setTw(m, id, tw, true); refresh(m);
  const W = weave(m, null, { W0: 0.055, CUT: 30, FADE0: 29 });
  console.log(`Length 7 Twist ${tw}: ${encode(m)} capped ${W.capped || '-'} lmin ${W.lmin.toFixed(3)} classes ${W.classes.length}; shortest`, W.classes.slice(0, 6).map((c) => c.len.toFixed(3)).join(' '));
  for (const R of [3, 3.5, 4, 4.5]) { const r = best(m, W, R); console.log(`   R ${R}: lines ${r.lines}, feature copies ${r.pts}, shortest of type 0 1 2: ${r.b}`); }
}
