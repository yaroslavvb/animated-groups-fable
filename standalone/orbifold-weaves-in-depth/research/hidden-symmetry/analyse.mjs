// analyse.mjs — one surface at one state: the whole symmetry group of its weave's lines, the hidden centres per
// fundamental domain, and how many lines pass through each place where lines cross.
//
//   analyse(m, { CUT, Rtest, RsMax, wide })  ->  a plain object (see the fields below), and the scene it was read from
//
// How it is made sure that NO symmetry is missed: the picture is first slid so that a crossing of two lines is in the
// middle (x0). Any symmetry s of the lines carries x0 to a crossing, and some copy g s x0 of that crossing (g in the
// surface's group) lies within the surface's covering radius of x0 (the greatest distance of a point from the nearest
// copy of x0). So with Rs a little more than that radius, every coset of the surface's group in the symmetry group has
// a member that carries the flag at x0 to a flag at a crossing within Rs: and all of those are tried, each tested on
// every line within Rtest of the middle (lines are listed as far as R = 2 Rs + Rtest).

import { sceneOf, LineIndex, nearestLine, symmetriesOf, cosetsOf, hiddenTurns, orbitsOf, crossings, crossingPlaces, tilesNear, encode, partsOf, hdist, side, featuresOf, groupElements, shift, settle, toOrigin, apply, mul, describe, groupKeysOf, sameOrbit, hasMirrors } from './hslib.mjs';

const deg = (a) => (360 * a) / (2 * Math.PI);

/**
 * The covering radius of the copies of the middle under the surface's group: the greatest distance of a point from the
 * nearest copy. It is the distance of the farthest corner of the Dirichlet domain of the middle, which in Klein's model
 * is a convex polygon with straight sides: a many-sided polygon of radius `cap` is clipped by the half plane of every
 * copy. -> { radius, open (the domain reaches beyond cap: the surface is not compact, or cap is too small), corners }
 */
export function coveringRadius(m, tilesBig, cap = 3.0) {
  const G = groupElements(m, tilesBig).list.map((e) => apply(e.g, [0, 0, 1])).filter((p) => p[2] > 1 + 1e-9).sort((a, b) => a[2] - b[2]);
  const rk = Math.tanh(cap), N = 720;
  let poly = [];
  for (let i = 0; i < N; i++) poly.push([rk * Math.cos((2 * Math.PI * i) / N), rk * Math.sin((2 * Math.PI * i) / N), true]);
  const zmax = Math.cosh(2 * cap + 0.2);
  for (const p of G) {
    if (p[2] > zmax) break;
    // the points no farther from the middle than from p: k . (p0, p1) <= p2 - 1
    const c = p[2] - 1, f = (v) => v[0] * p[0] + v[1] * p[1] - c;
    if (poly.every((v) => f(v) <= 0)) continue;
    const next = [];
    for (let i = 0; i < poly.length; i++) {
      const u = poly[i], v = poly[(i + 1) % poly.length], fu = f(u), fv = f(v);
      if (fu <= 0) next.push(u);
      if ((fu < 0 && fv > 0) || (fu > 0 && fv < 0)) { const t = fu / (fu - fv); next.push([u[0] + t * (v[0] - u[0]), u[1] + t * (v[1] - u[1]), false]); }
    }
    poly = next;
    if (!poly.length) break;
  }
  let radius = 0, open = false;
  const corners = [];
  for (const v of poly) { const r = Math.hypot(v[0], v[1]); if (v[2] || r > rk - 1e-9) open = true; else { radius = Math.max(radius, Math.atanh(r)); corners.push(v); } }
  // (corners made by a cut of the first polygon's own edge are not corners of the domain: `open` says so)
  return { radius: open ? cap : radius, open, corners: corners.length, images: G };
}

/**
 * opts: CUT, wide, simple, LMAX (the page's rule and how far it goes); Rtest (every symmetry is tested on the lines
 * this near the middle); RsMax (the most the flags' search may reach); scene: (m, R) => S, another way to list the
 * lines (hslib followOf, say); pick: (S) => a Set of classes: only their lines are kept (chosen on the first picture,
 * and found again after the slide by one line each); R0, X0: the first picture's radius and how far a crossing is
 * looked for in it.
 */
export function analyse(m, { CUT = 1.9, Rtest = 2.2, RsMax = 2.7, wide = false, simple = true, LMAX, scene = null, pick = null, R0 = 3.0, X0 = 2.2 } = {}) {
  const out = { state0: encode(m) };
  const sceneAt = scene || ((mm, R) => sceneOf(mm, { R, CUT, wide, simple, LMAX }));
  // 1. slide a crossing into the middle
  let S = sceneAt(m, R0), reps = null;
  if (pick) { const set = pick(S); S.lines = S.lines.filter((l) => set.has(l.k)); reps = [...set].map((k) => { const i = nearestLine(S, k); if (i < 0) throw new Error('a picked class has no line within ' + R0); return S.lines[i].n; }); }
  let X = crossings(S.lines, X0);
  out.loose = S.loose;
  if (!X.length) { out.note = 'no two lines cross within ' + X0 + ' of the middle'; out.classes = [...new Set(S.lines.map((l) => l.k))].length; return { out, S }; }
  // (a crossing where exactly two lines meet, if there is one: the nearest; else the nearest of all)
  const pl = crossingPlaces(S.lines, X).sort((a, b) => a.p[2] - b.p[2]), x0 = (pl.find((p) => p.lines.length === 2) || pl[0]).p;
  const T0 = toOrigin(x0);
  shift(m, T0); settle(m);
  // 2. how far any point is from the nearest copy of the middle
  // (three sets of tiles: those that hold the copies of the middle as far as twice the search's reach; those that
  // hold the points whose orbits are asked for; those of the group's motions g for which g h can be a turn about a
  // point within rho of the middle, h a symmetry that moves the middle by Rs at most: as far as 3 Rs and a tile more)
  const RC = Math.min(10.4, 2 * RsMax + 2.2), tilesCov = tilesNear(m.geo, RC);
  const cov = coveringRadius(m, tilesCov, RsMax);
  const Rs = Math.min(RsMax, cov.radius + 0.06), R = 2 * Rs + Rtest + 0.05;
  const tilesKeys = tilesNear(m.geo, Rs + 0.8), RG = Math.min(10.4, 3 * Rs + 2.2), tilesBig = RG <= RC ? tilesCov : tilesNear(m.geo, RG, { max: 160000 });
  out.covering = { radius: +cov.radius.toFixed(3), open: cov.open, Rs: +Rs.toFixed(3), R: +R.toFixed(3), tiles: [tilesCov.length, tilesKeys.length, tilesBig.length], hiddenComplete: 3 * Rs + 2.2 <= RG + 1e-9 && tilesBig.length < (RG <= RC ? 60000 : 160000) && tilesCov.length < 60000 };
  // 3. the lines as far as R, and every symmetry of them
  S = sceneAt(m, R);
  if (pick) {
    // the picked classes, found again: the slide carries a line n to T0 n
    const idx = new LineIndex(S.lines), set = new Set();
    for (const n of reps) { const j = idx.find(apply(T0, n)); if (j < 0) throw new Error('a picked class was lost in the slide'); set.add(S.lines[j].k); }
    S.lines = S.lines.filter((l) => set.has(l.k));
  }
  const cls = S.W.classes, inSight = [...new Set(S.lines.map((l) => l.k))].sort((a, b) => a - b);
  out.state = encode(m);
  out.lmin = S.W.lmin;
  out.classes = inSight.map((k) => { const p = partsOf(S, k); return { k, len: +cls[k].len.toFixed(6), simple: cls[k].simple, mirror: !!cls[k].mirror, glide: !!cls[k].glide, cut: cls[k].cut, parts: p.text, sep: p.sep, segment: p.sides.includes('on') }; });
  out.lines = S.lines.length;
  X = crossings(S.lines, Rs);
  const sym = symmetriesOf(S, { Rs, X });
  const cos = cosetsOf(S, sym, tilesKeys);
  const kinds = {};
  for (const s of sym.list) { const key = (s.det < 0 ? 'reversing ' : '') + s.kind + (s.kind === 'turn' ? ' ' + deg(s.angle).toFixed(1) : ''); kinds[key] = (kinds[key] || 0) + 1; }
  const repKind = (co) => { const ks = new Set(co.map((i) => (sym.list[i].det < 0 ? 'rev-' : '') + sym.list[i].kind + (sym.list[i].kind === 'turn' ? Math.round(deg(sym.list[i].angle)) : ''))); return [...ks].join(','); };
  out.symmetries = {
    found: sym.list.length, linesTested: Math.min(...sym.list.map((s) => s.tested)), Rtest: +sym.Rtest.toFixed(2), kinds,
    index: cos.index, groupTurnsOver: hasMirrors(m), indexPreserving: hasMirrors(m) ? cos.index : cos.cosets.filter((co) => sym.list[co[0]].det > 0).length, cosets: cos.cosets.map(repKind),
    everyClassToItself: sym.list.every((s) => s.samek), conesKept: sym.list.every((s) => s.cones.ok),
  };
  // 4. the places where lines cross, per fundamental domain (every orbit of places has a copy within the covering radius)
  const places = crossingPlaces(S.lines, X), inner = places.filter((p) => p.p[2] <= Math.cosh(Math.min(Rs, cov.radius + 0.03)));
  const po = orbitsOf(m, tilesKeys, inner.map((p) => p.p));
  const perFD = {};
  const placeOrbits = po.orbits.map((o) => { const mult = Math.max(...o.map((i) => inner[i].lines.length)), rep = inner[o.reduce((a, b) => (inner[a].p[2] <= inner[b].p[2] ? a : b))]; perFD[mult] = (perFD[mult] || 0) + 1; return { mult, p: rep.p, classes: rep.classes, lines: rep.lines.length }; });
  // how far from the middle the crossing places of its own Dirichlet domain reach (on a surface with a cusp or a
  // funnel the domain is not bounded: the search is complete as long as no crossing place of the domain lies beyond Rs)
  let reach = 0;
  for (const pl of places) { let mine = true; for (const q of cov.images) { if (q[2] * pl.p[2] - q[0] * pl.p[0] - q[1] * pl.p[1] < pl.p[2] - 1e-9) { mine = false; break; } } if (mine) reach = Math.max(reach, Math.acosh(pl.p[2])); }
  out.places = { orbits: po.orbits.length, perFundamentalDomainByMultiplicity: perFD, openSurface: cov.open, reachInDomain: +reach.toFixed(3) };
  // 5. the hidden turns
  const rho = Math.min(RsMax, cov.radius + 0.05);
  const turns = hiddenTurns(S, sym, cos, { rho, tilesBig });
  // (a half turn by its angle to 2e-4 only: the angle is an arc cosine near -1, where a rounding error of 1e-12 in the trace is 1.4e-6 in the angle)
  const half = turns.filter((t) => Math.abs(t.angle - Math.PI) < 2e-4), other = turns.filter((t) => Math.abs(t.angle - Math.PI) >= 2e-4);
  const ho = orbitsOf(m, tilesKeys, half.map((t) => t.p)), feats = featuresOf(m);
  out.hidden = { rho: +rho.toFixed(3), halfTurnCentres: half.length, orbits: ho.orbits.length, otherTurns: {}, list: [] };
  const oo = orbitsOf(m, tilesKeys, other.map((t) => t.p));
  for (const o of oo.orbits) { const key = [...new Set(o.map((i) => deg(other[i].angle).toFixed(1)))].join('/'); out.hidden.otherTurns[key] = (out.hidden.otherTurns[key] || 0) + 1; }
  const centres = [];
  for (const o of ho.orbits) {
    let best = o[0];
    for (const i of o) if (half[i].p[2] < half[best].p[2]) best = i;
    const c = half[best], through = [...new Set(S.lines.filter((l) => Math.abs(side(l.n, c.p)) < 1e-7 * c.p[2]).map((l) => l.k))].sort((a, b) => a - b);
    const atCone = S.cones.find((q) => q.p && hdist(q.p, c.p) < 1e-6);
    const perm = new Map(), zc = Math.cosh(Math.max(0.3, R - 2 * Math.acosh(c.p[2]) - 0.1));
    for (const q of S.cones) { if (!q.p || q.p[2] > zc) continue; const im = apply(c.g, q.p), hit = S.cones.find((o2) => o2.p && hdist(o2.p, im) < 1e-6); if (hit) perm.set(q.f, hit.f); }
    const nLines = S.lines.filter((l) => Math.abs(side(l.n, c.p)) < 1e-7 * c.p[2]).length;
    centres.push({ p: c.p, coset: c.coset, through, perm });
    out.hidden.list.push({ disc: [+(c.p[0] / (1 + c.p[2])).toFixed(5), +(c.p[1] / (1 + c.p[2])).toFixed(5)], dist: +Math.acosh(c.p[2]).toFixed(4), coset: c.coset, classesThrough: through, linesThrough: nLines, atConePoint: atCone ? feats[atCone.f].name : null, swaps: [...perm].filter(([a, b]) => a !== b).map(([a, b]) => feats[a].name + '→' + feats[b].name).join(' ') });
  }
  // every place where lines cross: is it a hidden centre, a cone point, or neither? (all of them, and those with three lines or more)
  const tally = { hiddenCentre: 0, conePoint: 0, neither: 0 }, all = { hiddenCentre: 0, conePoint: 0, neither: 0 }, ckeys = centres.map((c) => groupKeysOf(m, tilesKeys, c.p));
  for (const p of placeOrbits) {
    const kp = groupKeysOf(m, tilesKeys, p.p);
    const what = S.cones.some((q) => q.p && hdist(q.p, p.p) < 1e-6) ? 'conePoint' : half.some((h) => hdist(h.p, p.p) < 1e-6) || ckeys.some((kc) => sameOrbit(kp, kc)) ? 'hiddenCentre' : 'neither';
    p.what = what;
    all[what]++;
    if (p.mult >= 3) tally[what]++;
  }
  out.places.multiple = tally;
  out.places.all = all;
  return { out, S, sym, cos, half, other, centres, tilesBig, Rs, cov, places, placeOrbits };
}

export function report(sig, seed, out) {
  const L = [];
  L.push(`${sig}  seed ${seed}  state ${out.state || out.state0}`);
  if (out.note) { L.push('  ' + out.note); return L.join('\n'); }
  L.push(`  covering radius ${out.covering.open ? 'more than ' + out.covering.radius + ' (the Dirichlet domain of the middle is not bounded within it; its crossing places reach to ' + out.places.reachInDomain + ')' : out.covering.radius}, flags tried within ${out.covering.Rs}, lines listed within ${out.covering.R}`);
  L.push(`  classes in sight ${out.classes.length}${out.loose ? ' (not simple: loose)' : ''}: ` + out.classes.map((c) => `${c.k}:${c.len.toFixed(3)}[${c.parts}${c.segment ? '|segment' : c.sep ? '' : '|nonsep'}${c.mirror ? '|mirror' : ''}${c.glide ? '|glide' : ''}]`).join('  '));
  L.push(`  lines ${out.lines}; places where lines cross, per fundamental domain: ${out.places.orbits} ${JSON.stringify(out.places.perFundamentalDomainByMultiplicity)} (by number of lines through); of them ${JSON.stringify(out.places.all)}; with 3 lines or more: ${JSON.stringify(out.places.multiple)}`);
  L.push(`  symmetries found ${out.symmetries.found} (each tested on >= ${out.symmetries.linesTested} lines within ${out.symmetries.Rtest}): ${JSON.stringify(out.symmetries.kinds)}`);
  L.push(`  INDEX of the surface's group in the lines' symmetry group: ${out.symmetries.index} (of its rotation subgroup in the lines' rotation group: ${out.symmetries.indexPreserving})   cosets: ${out.symmetries.cosets.join(' | ')}   every class to itself: ${out.symmetries.everyClassToItself}   cone points kept: ${out.symmetries.conesKept}`);
  if (!out.covering.hiddenComplete) L.push('  (the list of hidden centres may be short: the tiles the search may use do not reach far enough for this surface)');
  L.push(`  hidden half-turn centres per fundamental domain: ${out.hidden.orbits}; other hidden turns (degrees: orbits): ${JSON.stringify(out.hidden.otherTurns)}`);
  for (const h of out.hidden.list) L.push(`     centre (${h.disc.join(', ')}) d=${h.dist} coset ${h.coset}  classes through it [${h.classesThrough.join(',')}] (${h.linesThrough} lines)${h.atConePoint ? '  AT cone point ' + h.atConePoint : ''}  ${h.swaps}`);
  return L.join('\n');
}
