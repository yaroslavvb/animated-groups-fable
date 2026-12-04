// tools/fig-flat.mjs — the flat panels of section 3, "A weave has two sides".
//   flat-plain, flat-basket, flat-twill22, flat-twill31, flat-satin5, flat-kagome: six fabrics, each with the centres
//       of rotation and the mirrors of its group G inside one outlined region: a filled centre or a solid mirror where
//       the symmetry keeps the two sides (eps = +1), a hollow centre or a dashed mirror where it turns the fabric over
//       (eps = -1)
//   rule-checkerboard: five strands, faces two-coloured, woven by rule R; the rule shown at one crossing
//   rule-local-1 .. 6: a cone point of order 2 on one strand; of order 2 at a crossing; of order 4 at a crossing; a
//       mirror that is a strand; a mirror that is no strand; a triple point opened the two ways
// Every sign drawn is computed, not typed: for the fabrics by lib/flat.mjs (all crossings of a period, exact
// arithmetic) and again on the crossings drawn (signOf); for the local panels by signOf on the drawn arrangement.
// Writes figures/<panel>.svg and figures/<panel>.json.
//
//   node tools/fig-flat.mjs [panel ...]
import fs from 'node:fs';
import path from 'node:path';
import {
  FABRICS, studyFabric, fabricScene, stripsSvg, lineThrough, arrangementOf, ruleR, defectsAlong, mostThrough, signOf, rotation, reflection, parityOf, dirOf, COLOURS, LOOK,
} from '../lib/flat.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname), FIG = path.join(HERE, '..', 'figures');
fs.mkdirSync(FIG, { recursive: true });
const want = process.argv.slice(2);
const wanted = (name) => !want.length || want.includes(name);
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const [BLUE, VERMILION, PURPLE] = COLOURS;
const written = [];
function write(name, svg, facts) {
  if (/\\\(/.test(svg)) throw new Error(name + ': TeX inside the SVG');
  if (/<svg[^>]*\s(width|height)=/.test(svg)) throw new Error(name + ': a fixed size on the svg element');
  const bytes = Buffer.byteLength(svg);
  if (bytes > 110 * 1024) throw new Error(name + ' weighs more than 110 KB');
  fs.writeFileSync(path.join(FIG, name + '.svg'), svg);
  fs.writeFileSync(path.join(FIG, name + '.json'), JSON.stringify({ panel: name, ...facts, bytes }, null, 1) + '\n');
  written.push({ name, bytes });
}
/** The inradius of the triangle of three crossings. */
const inradius = ([a, b, c]) => {
  const s1 = Math.hypot(b[0] - c[0], b[1] - c[1]), s2 = Math.hypot(a[0] - c[0], a[1] - c[1]), s3 = Math.hypot(a[0] - b[0], a[1] - b[1]);
  return Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / (s1 + s2 + s3);
};
/** Is the triangle of lines a, b, c woven in a cycle (each over the next)? tops: Map 'i-j' -> index on top. */
const cyclicTriple = (tops, a, b, c) => {
  const beats = (u, v) => tops.get(u < v ? `${u}-${v}` : `${v}-${u}`) === u;
  return (beats(a, b) && beats(b, c) && beats(c, a)) || (beats(b, a) && beats(c, b) && beats(a, c));
};

// ---------------------------------------------------------------------------------------------------------------
// the six fabrics
const sq = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
const HEXAGON = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const FAB = {
  // scale: px to a lattice unit (the strand spacing on the square grid; for the kagome, the distance between the
  // centres of two hexagons); half: the strands' half width in px; centre: the lattice point at the panel's middle;
  // region: where the marks are drawn (lattice coordinates)
  plain: { name: 'The plain weave', scale: 75, half: 18.75, centre: [1.5, 1.5], region: sq(0.5, 0.5, 2.5, 2.5), rule: 'design: over one, under one (the warp on top where i + j is even)', regionIs: 'one repeat of the design, two by two strand spacings, its corners at the middles of faces' },
  basket: { name: 'The basket weave', scale: 45, half: 11.25, centre: [2, 2], region: sq(0, 0, 4, 4), rule: 'design: two over two, in pairs (the warp on top where floor(i/2) + floor(j/2) is even)', regionIs: 'one repeat of the design, four by four, its corners at crossings' },
  twill22: { name: 'The 2/2 twill', scale: 45, half: 11.25, centre: [2, 2], region: sq(0, 0, 4, 4), rule: 'design: 2/2 twill (the warp on top where i - j is 0 or 1 mod 4)', regionIs: 'one repeat of the design, four by four, its corners at crossings' },
  twill31: { name: 'The 3/1 twill', scale: 45, half: 11.25, centre: [2, 2], region: sq(0, 0, 4, 4), rule: 'design: 3/1 twill (the warp on top where i - j is 0, 1 or 2 mod 4)', regionIs: 'one repeat of the design, four by four, its corners at crossings' },
  satin5: { name: 'The five-end satin', scale: 45, half: 11.25, centre: [2.5, 2.5], region: sq(0, 0, 5, 5), rule: 'design: 5-end satin with step 2 (the warp on top where j - 2i is 0 mod 5)', regionIs: 'one repeat of the design, five by five, its corners at crossings' },
  kagome: { name: 'The triaxial weave', scale: 100, half: 9.375, centre: [0, 0], region: HEXAGON, rule: 'alternating: rule R on the checkerboard of the faces (base point (13/97, 29/101) in lattice coordinates)', regionIs: 'the regular hexagon on the six lattice points round a centre of order 6 (a lattice unit is twice the side of a small triangle)' },
};
for (const [key, cfg] of Object.entries(FAB)) {
  const name = 'flat-' + key;
  if (!wanted(name)) continue;
  const sc = fabricScene(key, cfg), st = sc.study, { sh } = st._;
  const hasMirrors = sc.marks.mirrors.length > 0;
  const label = `${cfg.name} with the centres of rotation${hasMirrors ? ' and the mirrors' : ''} of its symmetry group in one region${hasMirrors ? '' : ' (the group has no mirrors)'}: filled${hasMirrors ? ' or solid' : ''} where a symmetry keeps the two sides of the fabric, hollow${hasMirrors ? ' or dashed' : ''} where it turns the fabric over.`;
  const { svg, stats } = stripsSvg(sc, { veilIn: 0.55, casing: 0, markLine: 1.4, label });
  const marks = [...sc.marks.centres, ...sc.marks.mirrors];
  const disagree = marks.filter((m) => m.check.s !== m.eps);
  if (disagree.length) throw new Error(`${name}: ${disagree.length} marks whose sign on the drawn crossings is not the group's`);
  if (marks.some((m) => m.check.notCrossing)) throw new Error(`${name}: a mark that is no symmetry of the drawn shadow`);
  if (stats.conflicts.length) throw new Error(`${name}: ${stats.conflicts.length} patches that reach a third strip`);
  const tally = new Map();
  for (const m of [...sc.marks.centres.map((c) => ({ ...c, kind: 'centre' })), ...sc.marks.mirrors.map((c) => ({ ...c, kind: 'mirror' }))]) {
    const k = `${m.kind}|${m.order || ''}|${m.where}|${m.eps}`;
    const t = tally.get(k) || { kind: m.kind, ...(m.order ? { order: m.order } : {}), where: m.where, eps: m.eps, drawnAs: m.kind === 'centre' ? (m.eps > 0 ? 'filled' : 'hollow') : (m.eps > 0 ? 'solid' : 'dashed'), drawn: 0, leastCrossingsChecked: Infinity };
    t.drawn++; t.leastCrossingsChecked = Math.min(t.leastCrossingsChecked, m.check.checked);
    tally.set(k, t);
  }
  // the clearance of every triangle of three strands in the panel (the kagome has them; two families make none)
  const tops = new Map(sc.crossings.map((x) => [`${x.i}-${x.j}`, x.over]));
  const byPair = new Map(sc.crossings.map((x) => [`${x.i}-${x.j}`, x.p]));
  let leastRho = null, triangles = 0;
  for (let a = 0; a < sc.lines.length; a++) for (let b = a + 1; b < sc.lines.length; b++) for (let c = b + 1; c < sc.lines.length; c++) {
    const pab = byPair.get(`${a}-${b}`), pbc = byPair.get(`${b}-${c}`), pac = byPair.get(`${a}-${c}`);
    if (!pab || !pbc || !pac || [pab, pbc, pac].some((p) => Math.abs(p[0]) > 180 || Math.abs(p[1]) > 180)) continue;
    triangles++;
    const rho = inradius([pab, pbc, pac]) / cfg.half, cyc = cyclicTriple(tops, a, b, c);
    if (leastRho === null || rho < leastRho.rho - 1e-9) leastRho = { rho, all: 0, cyclic: 0 };
    if (Math.abs(rho - leastRho.rho) < 1e-9) { leastRho.all++; if (cyc) leastRho.cyclic++; }
  }
  write(name, svg, {
    sig: st.group.orbifold, fabric: FABRICS[key].title, rule: cfg.rule,
    group: st.group, kernel: st.kernel, layerGroup: st.layer, layerGroupName: `${st.group.orbifold} over ${st.kernel.orbifold}`, chiral: st.chiral,
    classes: sh.fam.map((F, i) => { const l = sc.lines.find((L) => L.k === i), d = dirOf(l); return { family: F.name, colour: COLOURS[i % COLOURS.length], directionDeg: r2(((Math.atan2(d[1], d[0]) * 180) / Math.PI + 360) % 180) }; }),
    crossings: stats.crossings, woven: stats.patched, leftAsPile: 0, unresolved: stats.conflicts.length,
    defects: { bad: st.alternation.bad, pairs: st.alternation.pairs, alternating: st.alternation.alternating, note: 'neighbouring crossings along a strand where it is over at both or under at both, along every strand of one period, cyclically: ' + (st.alternation.alternating ? 'none, the fabric is alternating' : 'the design floats over or under several crossings on purpose') },
    symmetries: { modPeriod: st.symmetriesModPeriod, keepSides: st.sideKeeping, turnOver: st.sideTurning, ofTheShadowModPeriod: st.shadowSymmetriesModPeriod, candidatesTested: st.candidatesTested, period: st.period, crossingsInPeriod: st.crossingsInPeriod, translationsOfG: st.translationsG, translationsOfKernel: st.translationsKernel },
    epsEqualsDetKappa: { ...st.epsEqualsDetKappa, note: 'elements of G modulo twice the period on which eps = det * kappa (kappa = -1 iff an odd number of strands part a point from its image); all of them for an alternating fabric' },
    features: st.features,
    marks: { region: cfg.regionIs, drawn: [...tally.values()], all: marks.length, agreeWithGroup: marks.length - disagree.length, leastCrossingsChecked: Math.min(...marks.map((m) => m.check.checked)), note: 'each mark checked again on the crossings drawn: the turn about the centre (the reflection in the mirror) carries the strand on top to the top at every crossing whose image is in the panel (eps +1), or to the bottom at every one (eps -1)' },
    ...(triangles ? { triangles: { inPanel: triangles, leastRho: r3(leastRho.rho), withLeastRho: leastRho.all, ofThemCyclic: leastRho.cyclic, note: 'rho = inradius / half width of a triangle of three strands (SPEC section 4); the least are the small triangles, each woven in a cycle, harmless while rho > 1' } } : {}),
    scalePx: cfg.scale, halfWidthPx: cfg.half, edgePx: r2(LOOK.rim * cfg.half), haloPx: LOOK.halo,
    note: `${FABRICS[key].title}: G = ${st.group.orbifold} (${st.group.hm}), ker eps = ${st.kernel.orbifold} (${st.kernel.hm}), layer group No. ${st.layer.number} ${st.layer.symbol}${st.chiral ? '; chiral (eps = det on all of G)' : ''}. ${st.sideKeeping} of the ${st.symmetriesModPeriod} symmetries modulo the period keep the sides. Computed by lib/flat.mjs studyFabric, exactly (it agrees with research/sidedness-flat/weaves.py).`,
  });
}

// ---------------------------------------------------------------------------------------------------------------
// local panels: a finite arrangement in a disc, woven by rule R, its faces tinted as the rule reads them
const R = 168;                                        // the disc's radius (px)
const DISC = { kind: 'circle', centre: [0, 0], r: R };
const inDisc = (c, r) => (p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < r;
/** Lines of one family: along d, through base + k * step * (its unit normal), k in ks. */
const family = (d, ks, step, extra, base = [0, 0]) => { const L = Math.hypot(d[0], d[1]), n = [-d[1] / L, d[0] / L]; return ks.map((k) => lineThrough([base[0] + k * step * n[0], base[1] + k * step * n[1]], d, { ...extra })); };
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
const BASE = [-997.3, 611.9];                         // the checkerboard's base point: far off, on no line
const apply = (g, x) => [g.R[0][0] * x[0] + g.R[0][1] * x[1] + g.t[0], g.R[1][0] * x[0] + g.R[1][1] * x[1] + g.t[1]];
const S = 70, HW = 14;                                // strand spacing and half width in the local panels (px)
// every class of centres and mirrors of the eleven fabrics of lib/flat.mjs, by where it lies, with the fabrics where
// its eps is +1 and -1: a local rule is forced where only one sign occurs (and the argument says so), free where both do
const SEEN = new Map();
for (const key of Object.keys(FABRICS)) {
  const st = studyFabric(key);
  for (const f of st.features) {
    if (f.kind !== 'centre' && f.kind !== 'mirror') continue;
    const k = `${f.kind}${f.order ? ' of order ' + f.order : ''}, ${f.where}`;
    if (!SEEN.has(k)) SEEN.set(k, { plus: new Set(), minus: new Set() });
    SEEN.get(k)[f.eps > 0 ? 'plus' : 'minus'].add(FABRICS[key].title + (st.alternation.alternating ? ' (alternating)' : ''));
  }
}
const amongFabrics = (test) => {
  const out = [];
  for (const [k, v] of SEEN) if (test(k)) out.push({ features: k, epsPlusIn: [...v.plus], epsMinusIn: [...v.minus] });
  return { classes: out, note: 'the eleven fabrics of lib/flat.mjs FABRICS (the six of the page and five more), every class of features of this kind, with the fabrics where it keeps the sides (+1) and where it turns the fabric over (-1)' };
};
function localPanel(name, { lines, centre, mirror, label, feature, g, forced, among, alsoAmong, note }) {
  // the rule as the fabrics bear it out: forced = no fabric has the other sign; free = some fabric has both
  const seen = amongFabrics(among), sign = centre ? centre.eps : mirror.eps;
  if (!seen.classes.length) throw new Error(`${name}: no fabric has this feature`);
  const other = seen.classes.flatMap((c) => (sign > 0 ? c.epsMinusIn : c.epsPlusIn));
  if (forced.startsWith('forced') && other.length) throw new Error(`${name}: called forced, but ${other.join(', ')} has the other sign`);
  if (forced.startsWith('free') && !other.length) throw new Error(`${name}: called free, but no fabric has the other sign`);
  const xs = arrangementOf(lines, inDisc([0, 0], R + 40));
  ruleR(lines, xs, BASE, 1);
  const within = inDisc([0, 0], R - 2), shown = xs.filter((x) => within(x.p));
  const marks = { centres: centre ? [centre] : [], mirrors: mirror ? [mirror] : [] };
  const { svg, stats } = stripsSvg({ lines, crossings: xs, window: DISC, faces: { base: BASE, black: 1 }, marks }, { label, markLine: 2.2, markSize: 9, casing: 0, dash: '7 4.5', id: name });
  if (stats.conflicts.length) throw new Error(`${name}: ${stats.conflicts.length} patches that reach a third strip`);
  const chk = signOf(lines, xs, g, { within });
  if (chk.notCrossing) throw new Error(`${name}: not a symmetry of the shadow (${chk.notCrossing} crossings)`);
  const drawn = centre ? centre.eps : mirror.eps;
  if (chk.s !== drawn) throw new Error(`${name}: computed eps ${chk.s}, drawn ${drawn}`);
  const kappa = parityOf(lines, apply(g, feature.probe), BASE) === parityOf(lines, feature.probe, BASE) ? 1 : -1;
  const alt = defectsAlong(lines, shown);
  write(name, svg, {
    rule: 'alternating: rule R (faces two-coloured by the parity of the strands that part them from a far base point; the tinted ones are black)',
    feature: { what: feature.what, ...(feature.order ? { order: feature.order } : {}), eps: chk.s, crossingsChecked: chk.checked, det: g.det, kappa, detTimesKappa: g.det * kappa, epsIsDetKappa: chk.s === g.det * kappa, forAnyInterlacing: forced, drawnAs: centre ? (chk.s > 0 ? 'filled' : 'hollow') : (chk.s > 0 ? 'solid' : 'dashed') },
    amongTheElevenFabrics: seen, ...(alsoAmong ? { relatedAmongTheElevenFabrics: amongFabrics(alsoAmong) } : {}),
    classes: [...new Set(lines.map((l) => l.colour))].map((colour) => ({ colour, strands: lines.filter((l) => l.colour === colour).length })),
    lines: lines.length, crossings: shown.length, woven: shown.filter((x) => x.over !== undefined).length, patchesDrawn: stats.patched, leftAsPile: 0, unresolved: stats.conflicts.length,
    defects: alt, mostLinesThroughAPoint: mostThrough(lines, xs), halfWidthPx: HW, edgePx: r2(LOOK.rim * HW), discRadiusPx: R, note,
  });
}

// 1. a cone point of order 2 on one strand: the half turn about it is -1 for the alternating weave (free in general)
if (wanted('rule-local-1')) {
  const lines = [...family([1, 0], range(-2, 2), S, { colour: VERMILION, half: HW }), ...family([0, 1], [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5], S, { colour: BLUE, half: HW })];
  localPanel('rule-local-1', {
    lines, centre: { p: [0, 0], order: 2, eps: -1, rot: 0 }, g: rotation([0, 0], 2),
    feature: { what: 'a cone point of order 2 on one strand, half way between two crossings', order: 2, probe: [11.3, 23.7] },
    forced: 'free: eps = -1 in the alternating weave, but a design may have +1 (a half turn about the middle of a float keeps the sides: the 2/2 twill, the five-end satin)',
    among: (k) => k === 'centre of order 2, on one strand, between two crossings',
    label: 'A cone point of order two on one strand, between two crossings: the half turn about it carries over to under, so it turns the fabric over.',
    note: 'The half turn about the hollow lens keeps the horizontal strand and carries each crossing on it to the crossing on the other side of the lens: over becomes under, eps = -1. In the alternating weave it must (kappa = -1: a point beside the strand goes to the other side of it); a design that floats over both crossings next to the lens would give +1.',
  });
}
// 2. a cone point of order 2 at a crossing: both strands kept, eps = +1 forced
if (wanted('rule-local-2')) {
  const a = (64 * Math.PI) / 180, d2 = [Math.cos(a), Math.sin(a)], h = 66;
  const lines = [...family([1, 0], range(-3, 3), h, { colour: VERMILION, half: HW }), ...family(d2, range(-3, 3), h, { colour: BLUE, half: HW })];
  localPanel('rule-local-2', {
    lines, centre: { p: [0, 0], order: 2, eps: 1, rot: a / 2 }, g: rotation([0, 0], 2),
    feature: { what: 'a cone point of order 2 at a crossing (strands 64 degrees apart, so that no quarter turn is a symmetry)', order: 2, probe: [9.1, 31.7] },
    forced: 'forced: an element that fixes a crossing turns the fabric over exactly when it swaps the two strands there; a half turn keeps both',
    among: (k) => k === 'centre of order 2, at a crossing',
    label: 'A cone point of order two at a crossing: the half turn keeps both strands there and the one on top, so it keeps the two sides.',
    note: 'The half turn about the filled lens keeps each strand through it, so the strand on top at that crossing stays on top: eps = +1 for every interlacing it keeps, alternating or not.',
  });
}
// 3. a cone point of order 4 at a crossing: the quarter turn swaps the strands, eps = -1 forced (a 4-bar)
if (wanted('rule-local-3')) {
  const lines = [...family([1, 0], range(-3, 3), S, { colour: VERMILION, half: HW }), ...family([0, 1], range(-3, 3), S, { colour: BLUE, half: HW })];
  localPanel('rule-local-3', {
    lines, centre: { p: [0, 0], order: 4, eps: -1, rot: 0 }, g: rotation([0, 0], 4),
    feature: { what: 'a cone point of order 4 at a crossing', order: 4, probe: [9.1, 31.7] },
    forced: 'forced: the quarter turn swaps the two strands at the crossing it fixes',
    among: (k) => k === 'centre of order 4, at a crossing',
    label: 'A cone point of order four at a crossing: the quarter turn swaps the two strands there, so it turns the fabric over.',
    note: 'The quarter turn about the hollow square swaps the two strands through it, so the strand on top goes to the bottom: eps = -1 for every interlacing it keeps (in space it is a 4-bar rotoinversion).',
  });
}
// 4. a mirror that is a strand: eps = +1 (forced: the crossings on it are fixed and their strands kept)
if (wanted('rule-local-4')) {
  const lines = [...family([0, 1], range(-3, 3), S, { colour: BLUE, half: HW }), ...family([1, 0], [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5], S, { colour: VERMILION, half: HW })];
  localPanel('rule-local-4', {
    lines, mirror: { a: [0, -R], b: [0, R], eps: 1 }, g: reflection([0, 0], [0, 1]),
    feature: { what: 'a mirror along a strand (the strands that meet it cross it at right angles)', probe: [21.3, 9.7] },
    forced: 'forced: the reflection fixes every crossing on the mirror and keeps both strands there',
    among: (k) => k === 'mirror, along a strand',
    label: 'A mirror that is a strand: the reflection keeps that strand and every crossing on it, so it keeps the two sides.',
    note: 'The reflection in the solid line keeps the vertical strand along it and each horizontal strand, which crosses it at a right angle: at every crossing on the mirror the strand on top stays on top, eps = +1 for any interlacing it keeps. In the alternating weave det = -1 and kappa = -1 (the strand on the mirror parts a point from its image).',
  });
}
// 5. a mirror that is no strand: strands meet it in pairs that cross on it; eps = -1 forced there
if (wanted('rule-local-5')) {
  const h = 70, dA = [Math.SQRT1_2, Math.SQRT1_2], dB = [-Math.SQRT1_2, Math.SQRT1_2];
  const lines = [...family(dA, range(-3, 3), h, { colour: BLUE, half: HW }), ...family(dB, range(-3, 3), h, { colour: VERMILION, half: HW })];
  localPanel('rule-local-5', {
    lines, mirror: { a: [0, -R], b: [0, R], eps: -1 }, g: reflection([0, 0], [0, 1]),
    feature: { what: 'a mirror that is no strand: each strand meets its own image on it, at a crossing (on the orbifold the strand bounces off the mirror)', probe: [21.3, 9.7] },
    forced: 'forced when the mirror passes through crossings (the reflection swaps the two strands of each); a mirror through no crossing is -1 in the alternating weave but free in general (the basket weave has one with +1)',
    among: (k) => k.startsWith('mirror') && k.endsWith('through crossings'),
    alsoAmong: (k) => k.startsWith('mirror') && k.endsWith('through no crossing'),
    label: 'A mirror that is no strand: each strand meets its own mirror image on it, the reflection swaps the two there, so it turns the fabric over.',
    note: 'On the orbifold a strand that meets a mirror at an angle bounces off it; in the plane it crosses its own image on the mirror. The reflection in the dashed line swaps the two strands at each crossing on it, so the strand on top goes to the bottom: eps = -1 for any interlacing it keeps. In the alternating weave det = -1 and kappa = +1.',
  });
}
// 6. a triple point opened the two ways: the two opposite cyclic triangles
if (wanted('rule-local-6')) {
  const rT = 78, r = 88, hw = 9, delta = 72, WT = [0, 98], WA = [-90, -90], WB = [90, -90], far = [-997.3, 611.9];
  const dirs = [0, 60, 120].map((a) => [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)]), cols = [BLUE, VERMILION, PURPLE], NAMES = ['blue', 'vermilion', 'purple'];
  // lines 0 and 1 through Z; line 2 through Z moved by `shift` along its normal
  const linesAt = (Z, shift, half) => dirs.map((d, k) => { const n = [-d[1], d[0]], s = k === 2 ? shift : 0; return lineThrough([Z[0] + s * n[0], Z[1] + s * n[1]], d, { colour: cols[k], half }); });
  // one picture in a disc about W: the small triangle's centroid at W; the base point far off, fixed relative to Z
  const picture = (W, shift, half) => {
    const xs0 = arrangementOf(linesAt([0, 0], shift, half)), m = shift ? [xs0.reduce((s, x) => s + x.p[0], 0) / 3, xs0.reduce((s, x) => s + x.p[1], 0) / 3] : [0, 0];
    const Z = [W[0] - m[0], W[1] - m[1]], base = [Z[0] + far[0], Z[1] + far[1]], lines = linesAt(Z, shift, half), xs = arrangementOf(lines);
    if (shift) ruleR(lines, xs, base, 1);
    return { W, Z, base, lines, xs, shift };
  };
  const T = picture(WT, 0, 1.7), A = picture(WA, delta, hw), B = picture(WB, -delta, hw);
  const inner = (s) => s.svg.replace(/^<svg[^>]*>\n/, '').replace(/<\/svg>\n$/, '');
  const dot = `<circle cx="${r2(180 + T.Z[0])}" cy="${r2(180 - T.Z[1])}" r="3.6" fill="${LOOK.ink}" stroke="#ffffff" stroke-width="1.2"/>`;
  const parts = [
    stripsSvg({ lines: T.lines, crossings: [], window: { kind: 'circle', centre: T.W, r: rT }, faces: { base: T.base, black: 1 }, overlay: dot }, { id: 'tp' }),
    stripsSvg({ lines: A.lines, crossings: A.xs, window: { kind: 'circle', centre: A.W, r }, faces: { base: A.base, black: 1 } }, { id: 'oa' }),
    stripsSvg({ lines: B.lines, crossings: B.xs, window: { kind: 'circle', centre: B.W, r }, faces: { base: B.base, black: 1 } }, { id: 'ob' }),
  ];
  if (parts.some((p) => p.stats.conflicts.length)) throw new Error('rule-local-6: a patch reaches the third strip');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360" role="img" aria-label="Three strands through one point, above, where the rule cannot choose; below, the point opened into a small triangle one way or the other: the two triangles are woven in opposite cyclic orders.">\n' + parts.map(inner).join('') + '</svg>\n';
  const topsOf = (P) => new Map(P.xs.map((x) => [`${x.i}-${x.j}`, x.over]));
  const orderOf = (P) => { const t = topsOf(P), b = (u, v) => t.get(u < v ? `${u}-${v}` : `${v}-${u}`) === u; return b(0, 1) && b(1, 2) && b(2, 0) ? 'blue over vermilion over purple over blue' : b(1, 0) && b(2, 1) && b(0, 2) ? 'blue under vermilion under purple under blue' : 'not a cycle'; };
  const ta = topsOf(A), tb = topsOf(B), changed = [...ta.keys()].filter((k) => ta.get(k) !== tb.get(k));
  const sectors = range(0, 5).map((k) => { const a = Math.PI / 6 + (k * Math.PI) / 3; return parityOf(T.lines, [T.Z[0] + 30 * Math.cos(a), T.Z[1] + 30 * Math.sin(a)], T.base); });
  const opening = (P, where) => {
    const pts = P.xs.map((x) => x.p), m = [pts.reduce((s, p) => s + p[0], 0) / 3, pts.reduce((s, p) => s + p[1], 0) / 3], rin = inradius(pts);
    return { picture: where, purpleMovedPx: P.shift, crossings: P.xs.length, smallTriangle: parityOf(P.lines, m, P.base) === 1 ? 'tinted' : 'ground', order: orderOf(P), inradiusPx: r2(rin), rho: r3(rin / hw), defects: defectsAlong(P.lines, P.xs), outerSectorsAsAbove: range(0, 5).every((k) => { const a = Math.PI / 6 + (k * Math.PI) / 3; return parityOf(P.lines, [P.Z[0] + 500 * Math.cos(a), P.Z[1] + 500 * Math.sin(a)], P.base) === sectors[k]; }) };
  };
  const oa = opening(A, 'below left'), ob = opening(B, 'below right');
  if (changed.length !== 3) throw new Error('rule-local-6: expected all three crossings to change, got ' + changed.length);
  if (!oa.outerSectorsAsAbove || !ob.outerSectorsAsAbove) throw new Error('rule-local-6: the far faces changed colour');
  if (oa.order === 'not a cycle' || ob.order === 'not a cycle' || oa.order === ob.order) throw new Error(`rule-local-6: the triangles are not opposite cycles: ${oa.order} / ${ob.order}`);
  write('rule-local-6', svg, {
    rule: 'alternating: rule R, with the base point far off and in the same place relative to the strands in all three pictures, so the far faces keep their colours',
    classes: cols.map((colour, k) => ({ colour, name: NAMES[k], directionDeg: [0, 60, 120][k] })),
    triplePoint: { sectors, oppositeSectorsDiffer: [0, 1, 2].every((k) => sectors[k] !== sectors[k + 3]), mostLinesThroughAPoint: mostThrough(T.lines, T.xs), note: 'parities of the six sectors round the triple point, counterclockwise from 30 degrees: opposite sectors have opposite colours, so the rule names no strand on top there' },
    openings: [oa, ob], crossingsThatChange: changed.length,
    lines: 9, crossings: 6, woven: parts[1].stats.patched + parts[2].stats.patched, leftAsPile: 0, unresolved: 0, defects: { bad: oa.defects.bad + ob.defects.bad, pairs: oa.defects.pairs + ob.defects.pairs },
    halfWidthPx: hw, edgePx: r2(LOOK.rim * hw), discRadiusPx: { triplePoint: rT, openings: r },
    note: `Three strands through one point (above; drawn thin, the triple point dotted): opposite sectors have opposite colours and rule R has no answer. Moving the purple strand ${delta} px to one side or the other opens the point into a small triangle; the far faces keep their colours, and the two triangles are woven in opposite cyclic orders (${oa.order}; ${ob.order}): all ${changed.length} crossings change. Each cycle is harmless, its clearance rho = ${oa.rho} > 1.`,
  });
}

// ---------------------------------------------------------------------------------------------------------------
// the checkerboard rule: five strands (a tilted tic-tac-toe, whose nine faces read at once as a checkerboard, and one
// line slanting across it), faces two-coloured, woven by rule R; the rule shown at one crossing. The lines were picked
// by a search (scratch checker-grid.mjs) for well-spread crossings, all clear of the third strips
if (wanted('rule-checkerboard')) {
  const half = 9;
  const lines = [[-3.1025, 83.5], [-3.0342, -61.6], [1.5302, 84.14], [1.4602, -67.64], [2.3693, -43.89]].map(([a, c]) => ({ n: [Math.cos(a), Math.sin(a)], c, colour: BLUE, half }));
  const xs = arrangementOf(lines);                    // all ten (the two nearly parallel pairs cross far outside)
  ruleR(lines, xs, BASE, 1);
  const alt = defectsAlong(lines, xs);
  // the crossing where the rule is shown: the left upright strand with the upper level one, which has room round it
  const X = xs.find((x) => x.i === 0 && x.j === 2);
  const U = lines[X.over], L = lines[X.over === X.i ? X.j : X.i], dU = dirOf(U);
  let dL = dirOf(L);
  if (dU[0] * dL[1] - dU[1] * dL[0] < 0) dL = [-dL[0], -dL[1]];
  const H = 180, P = (p) => `${r2(H + p[0])} ${r2(H - p[1])}`, rad = 38;
  let arcs = '';
  for (const sgn of [1, -1]) {
    // from the strand on top, counterclockwise onto the one underneath, through the corner it sweeps
    const a0 = Math.atan2(sgn * dU[1], sgn * dU[0]);
    let a1 = Math.atan2(sgn * dL[1], sgn * dL[0]);
    while (a1 <= a0) a1 += 2 * Math.PI;
    const pts = range(0, 24).map((k) => { const a = a0 + ((a1 - a0) * k) / 24; return [X.p[0] + rad * Math.cos(a), X.p[1] + rad * Math.sin(a)]; });
    const end = pts[24], tang = [-Math.sin(a1), Math.cos(a1)], nrm = [Math.cos(a1), Math.sin(a1)];
    const tip = [end[0] + 4.5 * tang[0], end[1] + 4.5 * tang[1]], b1 = [end[0] - 7.5 * tang[0] + 5.2 * nrm[0], end[1] - 7.5 * tang[1] + 5.2 * nrm[1]], b2 = [end[0] - 7.5 * tang[0] - 5.2 * nrm[0], end[1] - 7.5 * tang[1] - 5.2 * nrm[1]];
    const d = 'M' + pts.slice(0, 22).map(P).join('L');
    arcs += `<path fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" stroke-opacity="0.9" d="${d}"/>\n<path fill="none" stroke="${LOOK.ink}" stroke-width="2.4" stroke-linecap="round" d="${d}"/>\n`;
    arcs += `<path fill="${LOOK.ink}" stroke="#ffffff" stroke-width="1" stroke-linejoin="round" d="M${P(tip)}L${P(b1)}L${P(b2)}Z"/>\n`;
  }
  const { svg, stats } = stripsSvg({ lines, crossings: xs, faces: { base: BASE, black: 1 }, overlay: arcs }, { label: 'Five strands with their faces coloured in two colours like a checkerboard, woven by the rule: at every crossing the strand on top is the one whose counterclockwise turn onto the other sweeps the shaded corners.' });
  if (stats.conflicts.length) throw new Error('rule-checkerboard: a patch reaches a third strip');
  // every crossing as drawn obeys the rule: the corners swept counterclockwise from the top strand are tinted
  const sweptTinted = (x) => { const a = lines[x.over], b = lines[x.over === x.i ? x.j : x.i], da = dirOf(a); let db = dirOf(b); if (da[0] * db[1] - da[1] * db[0] < 0) db = [-db[0], -db[1]]; return parityOf(lines, [x.p[0] + 1e-3 * (da[0] + db[0]), x.p[1] + 1e-3 * (da[1] + db[1])], BASE) === 1; };
  const obey = xs.filter(sweptTinted).length, inView = xs.filter((x) => Math.abs(x.p[0]) < H && Math.abs(x.p[1]) < H).length;
  write('rule-checkerboard', svg, {
    rule: 'alternating: rule R. Faces two-coloured by the parity of the strands that part them from a base point; at a crossing the strand whose counterclockwise turn onto the other (through less than a half turn) sweeps the tinted corners is on top',
    classes: [{ colour: BLUE, strands: lines.length }],
    lines: lines.length, crossings: inView, crossingsOfTheShadow: xs.length, woven: stats.patched, leftAsPile: 0, unresolved: stats.conflicts.length,
    defects: alt, obeyTheRule: obey, mostLinesThroughAPoint: mostThrough(lines, xs),
    shownAt: { crossing: X.p.map(r2), sweptCornersTinted: sweptTinted(X), arrows: 'two arcs, one in each of the two tinted corners, counterclockwise from the strand on top onto the one underneath' },
    halfWidthPx: half, edgePx: r2(LOOK.rim * half),
    note: `Five lines: a tilted tic-tac-toe and one line slanting across it (${inView} of the ${xs.length} crossings in view; the two nearly parallel pairs cross far outside). Rule R leaves ${alt.bad} defects of alternation in ${alt.pairs} neighbouring pairs along the strands, and at all ${obey} of ${xs.length} crossings the corners swept counterclockwise from the strand on top are tinted.`,
  });
}

for (const w of written) console.log(`${w.name.padEnd(20)} ${String(w.bytes).padStart(6)} bytes`);
