// check80.mjs — the colour facts the prose states about the page as it is today (commit 80d2ecee), recomputed from
// the worktree's own modules through the colour lab (read only). Prints to stdout; writes nothing.
//   node check80.mjs
// (copy in orbifold-weaves-in-depth/research: the colour lab beside it in research/colour, on the repo it sits in; were fixed paths)
const L = await import('../colour/colourlab.mjs');
const { picture, stabiliserOf, crossingMatrix, chromatic, nameOf, modelOf, encode, weave, linesOf, bandOf, scene, featuresOf, groupsOf, crossingsOf, partOf, rankOf, colorOf, PARTS, REPO } = L;
const W8 = await import(REPO + '/standalone/fenchel-nielsen/src/weaving.js');
console.log('repo', REPO);

// 1. four-feature spheres and 22222 as opened: classes, colours, stabilisers, crossing graph, chi
for (const sig of ['3333', '2233', '2223', '2345', 'iiii', '4444', '22222']) {
  const P = picture(sig, { R: 4.2 });
  const stabs = P.classes.map((c) => stabiliserOf(P, c.k));
  const M = crossingMatrix(P, stabs);
  const N = P.classes.length, adj = Array.from({ length: N }, () => []);
  let same = 0, pairs = 0;
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) if (M.I[a][b] > 0 || M.I[b][a] > 0) { adj[a].push(b); adj[b].push(a); pairs++; if (P.classes[a].colour === P.classes[b].colour) same++; }
  const chi = chromatic(adj);
  const cols = new Set(P.classes.map((c) => c.colour));
  console.log(`\n${sig} as opened: address ${encode(P.m)}`);
  console.log(`  classes in sight ${N}; page colours ${cols.size}; pairs that cross ${pairs} of ${N * (N - 1) / 2}; chi ${JSON.stringify(chi.chi ?? chi)}; same-coloured pairs that cross ${same}; matrix ok ${M.ok}`);
  P.classes.forEach((c, i) => console.log(`   k ${c.k} len ${c.len.toFixed(4)} ${nameOf(c.colour).padEnd(9)} rank ${c.rank} mask ${c.part ? c.part.mask : '-'} stab ${stabs[i].type}  crossings with others (top) ${M.top[i].join(' ')}`));
}

// 2. 22222: every way to part five features, its rank and the page's hue (colorOf as it is now)
console.log('\n22222: the ten ways to part, rank, hue');
const LET = 'PQRST', nF = 5, full = 31;
const bits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };
for (let m = 30; m > 0; m -= 2) { const b = bits(m); if (Math.min(b, nF - b) < 2) continue; const r = rankOf({ sep: true, mask: m }, nF), side = (x) => [...LET].filter((_, f) => x >> f & 1).join(''); console.log(`   ${side(~m & full)}|${side(m)} rank ${r} -> ${nameOf(colorOf({ sep: true, mask: m }, nF))}`); }

// 3. the page's weave colours as page.js calls groupsOf now (own: open funnels and mirrors; through: odd crossings of
//    each waist; shading by length along the ramps), on surfaces with handles or mirrors
function paints(sig) {
  const m = modelOf(sig), R = 4.2;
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
  const groups = groupsOf(W, lines, bandOf, pts, at.size, memo, { colors: pointy.map((x) => x.color), through: throughOf, plain, own, wit });
  const shown = memo.shown;
  const rows = [];
  W.classes.forEach((c, k) => { if (!c || !(bandOf(W, k).half > 0) || !lines.some((l) => l.k === k)) return; rows.push(`${c.len.toFixed(4)} ${nameOf(memo.get(c.key) || '?')} -> painted ${nameOf(shown.get(c.key) || '?')}`); });
  console.log(`\n${sig} as opened (page.js's groupsOf call at 80d2ecee): groups ${groups.map((g) => nameOf(g.color) + '@' + g.z.toFixed(3)).join(', ')}`);
  for (const r of rows) console.log('   ' + r);
}
for (const sig of ['o33', 'o3', 'oo', 'o*', '333*']) { try { paints(sig); } catch (e) { console.log(sig, 'error', e.message); } }

// 4. the ramps and the shading rule as they stand
console.log('\nRAMPS', JSON.stringify(W8.RAMPS), 'RAMP_SPAN', W8.RAMP_SPAN, 'RAMP_STEPS', W8.RAMP_STEPS);
console.log('THROUGH', JSON.stringify(W8.THROUGH));
for (const u of [0, 0.1, 0.3, 0.45, 0.6, 0.9]) console.log(`   shadeOf(1, ${u}) = ${W8.shadeOf(1, u)}   shadeOf(2, ${u}) = ${W8.shadeOf(2, u)}`);
