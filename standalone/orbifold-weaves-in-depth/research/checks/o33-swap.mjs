// o33-swap.mjs — on o33 at the default Lengths, the two bands through the handle that are mirror images at Twist 0
// (length 3.0746): their length, paint, place in the pile (z) and drawn width at the waist's Twist -0.1, -0.01, 0, 0.01,
// 0.1, with the page's modules (worktree, 80d2ecee) as page.js calls them and what the page draws (disc.js BAND_MIN on
// the built page's canvas, 798 x 541, via the study's tools/audit-today.mjs discOf, read only). Also the groups groupsOf
// returns.
// Run: node o33-swap.mjs  (revise-today: the same as today/ramp-at-zero.mjs, on the built page canvas 798 x 541)
import path from 'node:path';
// (copy in orbifold-weaves-in-depth/research: the page's modules of the repo this file sits in; was a fixed path)
const FN = path.resolve(import.meta.dirname, '../../../fenchel-nielsen/src');
const { weave, linesOf, bandOf, crossingsOf } = await import(path.join(FN, 'weave.js'));
const { groupsOf } = await import(path.join(FN, 'weaving.js'));
const { makeModel, parseSignature, featuresOf, setTw, encode } = await import(path.join(FN, 'model.js'));
const { scene } = await import(path.join(FN, 'pattern.js'));
const T = await import(path.resolve(import.meta.dirname, '../../tools/audit-today.mjs'));
const disc = T.discOf(798, 541), WEAVE = { W0: 0.055 };
const m = makeModel(parseSignature('o33'));
const feats = featuresOf(m), featAt = new Map(feats.map((x) => [x.key, x]));
const pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), pointAt = new Map(pointy.map((x, j) => [x.i, j])), colors = pointy.map((x) => x.color);
const through = (c) => { if (!c.word) return 0; let bits = 0, n = null; for (const [cid, q] of Object.entries(m.st.cuts)) if (q.o !== undefined) { n = n || crossingsOf(m, c); if ((n[cid] || 0) & 1) bits |= 1 << q.o; } return bits; };
const plain = (c) => c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
const own = (c) => { const q = c.cut !== undefined ? m.st.cuts[c.cut] : null, x = q && (q.open || q.mir !== undefined) ? featAt.get('c' + c.cut) : null; return x ? x.color : null; };
const memo = new Map();
let W = weave(m, null, WEAVE);
for (const tw of [0, -0.1, -0.01, 0, 0.01, 0.1]) {
  setTw(m, '1', tw);
  W = weave(m, W, WEAVE);
  if (W.stale >= 1) W = weave(m, null, { was: W });
  const sceneR = Math.min(7.4, disc.radius('H')), R = Math.min(sceneR, disc.sightOf(0.055));
  const raw = scene(m, sceneR), lines = linesOf(m, W, raw.tiles || [], R);
  const lim = Math.cosh(R - 0.05), pts = [], wit = [];
  for (const c of raw.cones) { const j = pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  if (!globalThis.LIT) globalThis.LIT = new Set(W.classes.filter((c) => Math.abs(c.len - 3.0746) < 1e-3 && through(c) > 0).map((c) => c.key));
  const lit = globalThis.LIT;
  const groups = groupsOf(W, lines, bandOf, pts, pointAt.size, memo, { colors, loose: false, through, plain, own, wit, lit: (c) => lit.has(c.key) });
  const row = [];
  W.classes.forEach((c, k) => {
    if (!lit.has(c.key)) return;
    const half = bandOf(W, k).half, ls = lines.filter((l) => l.k === k && disc.drawn('H', l, half));
    row.push(`[${c.key}] stale ${W.stale.toFixed(2)}: len ${c.len.toFixed(4)} paint ${memo.shown.get(c.key)} drawn ${ls.length} widest ${ls.length ? Math.max(...ls.map((l) => disc.widestPx('H', l, half))).toFixed(2) : 0}px`);
  });
  // how often the drawn lines of the two cross within R of the middle
  const { mdot, mcross } = await import(path.join(FN, 'hyp.js'));
  const two = W.classes.map((c, k) => (lit.has(c.key) ? lines.filter((l) => l.k === k && disc.drawn('H', l, bandOf(W, k).half)) : null)).filter(Boolean);
  let x = 0;
  if (two.length === 2) for (const a of two[0]) for (const b of two[1]) {
    if (!(Math.abs(mdot(a.n, b.n)) < 1 - 1e-9)) continue;
    const q = mcross(a.n, b.n), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
    if (s > 0 && Math.abs(q[2]) / Math.sqrt(s) <= Math.cosh(R)) x++;
  }
  row.push(`their drawn lines cross ${x} times within R = ${R.toFixed(3)}`);
  const pile = groups.filter((g) => !g.on).map((g) => g.color + '@' + +g.z.toFixed(4)).join(' < ');
  const on = groups.filter((g) => g.on).map((g) => g.color + '@' + +g.z.toFixed(4)).join(', ');
  console.log(`tw ${tw}  ${encode(m)}\n   ${row.join('\n   ')}\n   pile ${pile}\n   the two (lit): ${on}`);
}
