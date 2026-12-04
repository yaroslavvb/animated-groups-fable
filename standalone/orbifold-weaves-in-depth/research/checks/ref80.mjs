// ref80.mjs — referee checks of the colour section at commit 80d2ecee (worktree, read only). Prints; writes nothing.
//   node ref80.mjs
// 1. 23** and 22*22 as opened: the bands that leave one point feature alone, their fine type and the colour the
//    page's groupsOf gives them as page.js calls it at 80d2ecee (own colour for mirrors that are cuts, tint by length).
// 2. 2223 and 2233 as opened: for each pair of classes, the crossing number of crossingMatrix (the formula's count)
//    against the number of distinct crossing points along one period (alongOne hits), and where they fall.
// (copy in orbifold-weaves-in-depth/research: the colour lab beside it in research/colour, on the repo it sits in; were fixed paths)
const L = await import('../colour/colourlab.mjs');
const { picture, stabiliserOf, crossingMatrix, alongOne, centreKind, nameOf, encode, fineType, featuresOf, groupsOf, bandOf, COLORS } = L;

function pageColours(P) {
  // page.js 80d2ecee line 685: own = open funnel or mirror that is a cut -> the feature's colour
  const m = P.m, feats = featuresOf(m), featAt = new Map(feats.map((x) => [x.key, x]));
  const pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp');
  const own = (c) => { const q = c.cut !== undefined ? m.st.cuts[c.cut] : null, x = q && (q.open || q.mir !== undefined) ? featAt.get('c' + c.cut) : null; return x ? x.color : null; };
  const plain = (c) => c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
  const memo = new Map();
  groupsOf(P.W, P.lines, bandOf, P.pts, P.nF, memo, { colors: pointy.map((x) => x.color), through: () => 0, plain, own, wit: P.wit });
  return { memo, pointy };
}

for (const sig of ['23**', '22*22']) {
  const P = picture(sig, { R: 4.2 });
  const { memo, pointy } = pageColours(P);
  console.log(`\n${sig} as opened (${encode(P.m)}): point features ${pointy.map((x, j) => 'f' + j + '=' + x.name + ' ' + nameOf(x.color)).join(', ')}`);
  for (const c of P.classes) {
    const st = stabiliserOf(P, c.k), ft = fineType(P, c, st);
    console.log(`   len ${c.len.toFixed(3)} ${st.type.padEnd(4)} rule ${c.rule.padEnd(9)} mask ${c.part ? c.part.mask : '-'}  page colour ${nameOf(memo.get(c.key) || '?').padEnd(9)} fine ${ft.key}`);
  }
}

for (const sig of ['2223', '2233', '3333']) {
  const P = picture(sig, { R: 4.4 });
  const stabs = P.classes.map((c) => stabiliserOf(P, c.k));
  const X = crossingMatrix(P, stabs);
  console.log(`\n${sig} as opened: classes ${P.classes.map((c, i) => i + ':' + c.len.toFixed(4) + ' ' + nameOf(c.colour) + ' ' + stabs[i].type).join(', ')}; matrix whole ${X.ok}`);
  // I[a][b]: crossings of a and b that one copy of the surface holds (lines of b met along a fundamental stretch of a);
  // top[a][b]: the count of the rims (a segment's crossings counted twice), the count the formula 2|ps-qr| is about
  P.classes.forEach((c, a) => {
    const r = alongOne(P, c.k, stabs[a]);
    const where = new Map();
    for (const h of r.hits) { const b = X.ks.indexOf(h.k); if (b < 0 || b === a) continue; let e = where.get(b); if (!e) where.set(b, e = {}); const kd = centreKind(P, h.p) || 'plain'; e[kd] = (e[kd] || 0) + 1; }
    for (let b = a + 1; b < X.ks.length; b++) console.log(`   pair ${a}-${b} (${nameOf(c.colour)}/${nameOf(P.classes[b].colour)}): rims (top) ${X.top[a][b]}; points in one copy (I) ${X.I[a][b]} / ${X.I[b][a]} ${JSON.stringify(where.get(b) || {})}`);
  });
}
