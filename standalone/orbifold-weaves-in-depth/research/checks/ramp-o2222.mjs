// ramp-o2222.mjs — on surfaces with a handle and four point features, does a band through the handle take, by its
// length, a hue that also names a way of parting (vermilion PR|QS, purple PS|QR)? The page's own groupsOf, called as
// page.js:685 calls it at 80d2ecee (the call is copied from build/prose-scratch/colour/check80.mjs). Prints only.
//   node ramp-o2222.mjs
// (copy in orbifold-weaves-in-depth/research: the colour lab beside it in research/colour, on the repo it sits in; were fixed paths)
const L = await import('../colour/colourlab.mjs');
const { nameOf, modelOf, weave, linesOf, bandOf, scene, featuresOf, groupsOf, crossingsOf, shake, encode } = L;
function paints(m, label) {
  const R = 4.2;
  const W = weave(m, null, { W0: 0.055 });
  const raw = scene(m, R), lines = linesOf(m, W, raw.tiles, R);
  const feats = featuresOf(m), pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), at = new Map(pointy.map((x, j) => [x.i, j])), featAt = new Map(feats.map((x) => [x.key, x]));
  const lim = Math.cosh(R - 0.05), pts = [], wit = [];
  for (const c of raw.cones) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  const throughOf = (c) => { if (!c.word) return 0; let b = 0, n = null; for (const [id, q] of Object.entries(m.st.cuts)) if (q.o !== undefined) { n = n || crossingsOf(m, c); if ((n[id] || 0) & 1) b |= 1 << q.o; } return b; };
  const plain = (c) => c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
  const own = (c) => { const q = c.cut !== undefined ? m.st.cuts[c.cut] : null, x = q && (q.open || q.mir !== undefined) ? featAt.get('c' + c.cut) : null; return x ? x.color : null; };
  const memo = new Map();
  groupsOf(W, lines, bandOf, pts, at.size, memo, { colors: pointy.map((x) => x.color), through: throughOf, plain, own, wit });
  console.log(`\n${label}: ${encode(m)}`);
  W.classes.forEach((c, k) => {
    if (!c || !(bandOf(W, k).half > 0) || !lines.some((l) => l.k === k)) return;
    const fam = memo.fam ? memo.fam.get(c.key) : 0;
    console.log(`   ${c.len.toFixed(4)}  kind ${nameOf(memo.get(c.key) || '?').padEnd(9)} painted ${nameOf(memo.shown.get(c.key) || '?').padEnd(9)} ${fam ? 'through handle bits ' + fam : ''}`);
  });
}
for (const sig of ['o2222']) {
  paints(modelOf(sig), sig + ' as opened');
  for (const s of [1, 2, 3]) { const m = shake(modelOf(sig), s); paints(m, sig + ' shaken ' + s); }
}
