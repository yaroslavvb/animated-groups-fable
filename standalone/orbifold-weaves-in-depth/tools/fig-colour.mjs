// tools/fig-colour.mjs — the colour figures (SPEC work order fig-colour): one weave of 3333 in five colourings, one class
// of 4444 split in two inks that the group exchanges, 22222 in the page's hues and in stripes, and the palette chart.
//
//   node tools/fig-colour.mjs [--only colour-ink,palette,...] [--out DIR]
//
// Writes figures/<name>.svg and figures/<name>.json (the panel's facts; "bytes" is the drawing's weight) for
//   colour-ink, colour-part, colour-length, colour-sides, colour-stripes, colour-cover, colour-22222-hues,
//   colour-22222-stripes, palette.
// The palette's numbers come from tools/palette.py (run here with python3, its log and JSON written to the build's
// scratch folder, RES/build/fig-colour/palette; RES: ORBIFOLD_WEAVES_RES, default ~/drive.unsynced/artifacts/orbifold-weaves).
//
// Choices (the reasons are in the facts' "notes"):
//   - 3333 at Length 2.63392 (the page's opening Length) and Twist -0.1: there the page's window shows four classes,
//     two of them vermilion (PR|QS) and of different lengths, so that a shade by length can tell them apart (at the
//     opening state, Twist 0, they are mirror images of one length). The picture is slid to centre a point where the two
//     vermilion bands cross each other on top of a purple one.
//   - The rule: cycle(+1) between types (blue over vermilion over purple over blue) and, where two bands of one type
//     cross, the checkerboard of that type's lines alone (the cyclic rule fuses them; a fused crossing cannot carry a
//     shade or stripes). It is the same at every crossing of every 3333 panel and of 4444.
//   - Stripes need two sides: the P-side of a line (lib/engine.mjs pSide). On 3333 each band's stabiliser is ∞∞ (it
//     keeps the band's sides), so stripes that differ on the two sides are kept by the group. On 22222 the half turns at
//     a band's ends swap its sides, so its stripes are symmetric across the band.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sceneOf } from '../lib/engine.mjs';
import { cycle, pile } from '../lib/rules.mjs';
import { panel, mixHex, edgeOf, bytesOf, INK } from '../lib/draw.mjs';
import { alternateAt, basePoint, side, crossingsOf, turnAbout, apply, mul, LineIndex } from '../lib/geometry.mjs';
import { stripedPanel, samplesOf } from './colour-stripes.mjs';
import { PARTS, PLAIN, RAMP_SPAN, RAMP_STEPS, rampStep } from '../../fenchel-nielsen/src/weaving.js';
import { COLORS } from '../../fenchel-nielsen/src/model.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..');
const RES = process.env.ORBIFOLD_WEAVES_RES || path.join(os.homedir(), 'drive.unsynced/artifacts/orbifold-weaves');
const argv = process.argv.slice(2), opt = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
const OUT = opt.out ? path.resolve(opt.out) : path.join(ROOT, 'figures');
const ONLY = opt.only ? new Set(String(opt.only).split(',')) : null;
const want = (name) => !ONLY || ONLY.has(name);
fs.mkdirSync(OUT, { recursive: true });
const MADE = 'tools/fig-colour.mjs (lib/draw.mjs panel; striped bands by tools/colour-stripes.mjs)';

const LETTERS = ['P', 'Q', 'R', 'S', 'T', 'U', 'V'];
const FEATURE = Object.fromEntries(LETTERS.map((L, f) => [L, COLORS[f]]));
const NAME_OF = { '#0072B2': 'blue', '#D55E00': 'vermilion', '#882E72': 'purple', '#009E73': 'green', '#E69F00': 'amber', '#56B4E9': 'sky', '#CC79A7': 'pink', '#8C6D1F': 'ochre', '#56646f': 'grey' };
const nameOf = (hex) => NAME_OF[hex] || hex;
const NEUTRAL_EDGE = edgeOf(PLAIN);
const r4 = (v) => +v.toFixed(4);

/** cycle(sign) between types; two bands of one type by the checkerboard of that type's lines alone. */
function cycleAlt(sign = 1) {
  const cyc = cycle(sign), cache = new WeakMap();
  const f = (S, x) => {
    const a = cyc(S, x);
    if (!a.fused) return a;
    let F = cache.get(S);
    if (!F) { F = new Map(); cache.set(S, F); }
    const t = S.classes.find((c) => c.k === S.lines[x.i].k).type;
    let fam = F.get(t);
    if (!fam) {
      const ks = new Set(S.classes.filter((c) => c.type === t).map((c) => c.k));
      const idx = S.lines.map((l, i) => i).filter((i) => ks.has(S.lines[i].k)), lines = idx.map((i) => S.lines[i]), o = basePoint(lines);
      fam = { idx, at: new Map(idx.map((i, a) => [i, a])), lines, so: lines.map((l) => side(l.n, o) > 0) };
      F.set(t, fam);
    }
    const r = alternateAt(fam.lines, fam.so, { i: fam.at.get(x.i), j: fam.at.get(x.j), p: x.p }, 1);
    return r.top < 0 ? { undefined: true, why: 'three lines of one type through a point' } : { over: fam.idx[r.top] };
  };
  Object.defineProperty(f, 'name', { value: `cycle(${sign > 0 ? '+1' : '-1'}), alternating within a type` });
  f.needs = cyc.needs; f.applies = cyc.applies;
  f.words = 'woven by the cyclic rule (blue over vermilion, vermilion over purple, purple over blue), two bands of one type alternately';
  return f;
}

function write(name, svg, facts) {
  fs.writeFileSync(path.join(OUT, name + '.svg'), svg);
  const f = { file: name + '.svg', ...facts, bytes: bytesOf(svg), made: MADE };
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(f, null, 1) + '\n');
  console.log(`${name}: ${f.bytes} bytes${f.half !== undefined ? `, half ${f.half}` : ''}${f.crossings !== undefined ? `, ${f.crossings} crossings, ${f.woven} woven, ${f.unresolved} unresolved, ${f.leftAsPile} left as pile` : ''}${f.sameAsPanel !== undefined ? `, same as panel: ${f.sameAsPanel}` : ''}`);
  return f;
}
/** With --samples DIR: the points a read-back in a browser checks (tools/colour-stripes.mjs samplesOf), for a panel r of scene S. */
function samples(name, S, r, stripesOf) {
  if (!opt.samples) return;
  fs.mkdirSync(opt.samples, { recursive: true });
  const s = samplesOf(r, stripesOf, S.cones.map((q) => q.p), { gap: (r.facts && r.facts.gap) || 1.3 });
  fs.writeFileSync(path.join(opt.samples, name + '.samples.json'), JSON.stringify(s) + '\n');
  console.log(`  ${name}: ${s.samples.length} points to read (${JSON.stringify(s.tally)})`);
}
const byClass = (S, colourOfK) => (i) => [{ lo: -1, hi: 1, colour: colourOfK(S.lines[i].k) }];
/** The facts of lib/draw.mjs panel, less what only the library reads. */
const keep = (facts) => { const { elements, bytes, ...rest } = facts; void elements; void bytes; return rest; };

// ---------------------------------------------------------------------------------------------------------------
// 3333: one weave, five colourings
const ADDR3 = 'k=3333&p=01a.a23&c=2.63392_-0.1_0';
const RULE = cycleAlt(+1);
// (the layout's thresholds, the same for every 3333 panel: a band narrower than BAND_MIN px everywhere is left out, a
// crossing where a band is narrower than WEAVE_MIN px is left as the base order has it; lib/draw.mjs's own are 1 and 2.5,
// at which the striped panels weigh 130 to 210 KB)
const LAYOUT3 = { bandMin: Number(opt.bandMin || 3), weaveMin: Number(opt.weaveMin || 3.5) };
let S3 = null, view3 = null;
function scene3() {
  if (S3) return S3;
  const S0 = sceneOf(ADDR3);
  const ty = new Map(S0.classes.map((c) => [c.k, c.type]));
  const X = crossingsOf(S0.lines, 2.5);
  let pick = null;
  for (const x of X) {
    const a = S0.lines[x.i], b = S0.lines[x.j];
    if (a.k === b.k || ty.get(a.k) !== 1 || ty.get(b.k) !== 1) continue;
    const through = S0.lines.filter((l, i) => i !== x.i && i !== x.j && Math.abs(side(l.n, x.p)) < 1e-7).map((l) => ty.get(l.k));
    if (!through.includes(2)) continue;
    if (!pick || x.p[2] < pick.x.p[2]) pick = { x, through };
  }
  S3 = sceneOf(ADDR3, { centre: pick.x.p });
  // what the two vermilion classes do: every crossing of the two within the panel, and how many lines pass there
  const ty3 = new Map(S3.classes.map((c) => [c.k, c.type]));
  const vv = crossingsOf(S3.lines, 3).filter((x) => { const a = S3.lines[x.i], b = S3.lines[x.j]; return a.k !== b.k && ty3.get(a.k) === 1 && ty3.get(b.k) === 1; });
  const at = vv.map((x) => S3.lines.filter((l) => Math.abs(side(l.n, x.p)) < 1e-7).length);
  view3 = { centredAt: 'a crossing of the two vermilion classes where a purple line passes too (the nearest such point to the opening view\'s middle)', distanceFromOpeningMiddle: r4(Math.acosh(pick.x.p[2])), linesThroughCentre: 2 + pick.through.length, vermilionCrossingsWithin3: vv.length, ofThemAtTriplePoints: at.filter((n) => n >= 3).length };
  return S3;
}
function base3(extra = {}) {
  const S = scene3(), V = S.classes.filter((c) => c.type === 1).map((c) => c.len.toFixed(4));
  const notes = [
    `the state: Length 2.63392 is the page's opening Length; at Twist -0.1 the page's window shows four classes, the two vermilion ones (PR|QS) of lengths ${V.join(' and ')}; at the opening state (Twist 0) those two are mirror images of one length, 3.8497, and a shade by length could not tell them apart`,
    `the rule: the cyclic rule fuses two bands of one type; here they alternate by the checkerboard of their type's lines, so that every crossing has a band on top. Of the ${view3.vermilionCrossingsWithin3} crossings of the two vermilion classes within 3 of the middle, ${view3.ofThemAtTriplePoints} lie where a third line passes too`,
    `the layout: a band narrower than ${LAYOUT3.bandMin} px everywhere is left out and a crossing where a band is narrower than ${LAYOUT3.weaveMin} px is left as the base order has it (lib/draw.mjs's defaults are 1 and 2.5, at which the plain panels weigh 96 KB and the four-stripe one 206 KB); the same for every 3333 panel`,
    'the width: one half-width for every band, the widest with no inconsistent triple within 1.15 of the drawn reach (lib/draw.mjs panel \'auto\'): an inconsistent triple of the three types has clearance halfAuto.least at width 1',
  ];
  return { sig: S.sig, state: S.state, address: S.address, view: view3, notes, ...extra };
}
const cls3 = (S, colours) => S.classes.map((c) => ({ k: c.k, len: r4(c.len), typeName: c.typeName, pageColour: nameOf(c.colour), colour: colours ? colours(c) : c.colour, lines: c.lines, pSides: c.pSides }));

if (want('colour-ink')) {
  const S = scene3(), ink = PLAIN;
  const { svg, facts } = panel(S, RULE, { ...LAYOUT3, colours: () => ink, id: 'colour-ink', label: `3333 at Length 2.634 and Twist −0.1: the bands of its four classes woven by the cyclic rule, two bands of one type alternately, all in one grey ink, so that only the dark edges and the gaps tell the bands apart.` });
  write('colour-ink', svg, { ...base3(), colouring: 'C0 one ink: every band the page\'s grey (weaving.js PLAIN)', ink, ...keep(facts), classes: cls3(S, () => ink) });
}
if (want('colour-part')) {
  const S = scene3();
  const r = panel(S, RULE, { ...LAYOUT3, id: 'colour-part', label: `The same weave of 3333 coloured by what each band parts, as the page colours it (PQ|RS blue, PR|QS vermilion, PS|QR purple), so that the two vermilion bands share a colour where they cross.` });
  const { svg, facts } = r;
  samples('colour-part', S, r, byClass(S, (k) => S.classes.find((c) => c.k === k).colour));
  write('colour-part', svg, { ...base3(), colouring: 'C1 what the band parts: the page\'s colours (weaving.js colorOf)', ...keep(facts), classes: cls3(S) });
}
if (want('colour-length')) {
  const S = scene3();
  // the page's own shading by length (weaving.js shadeOf for bands through handles), with the type in place of the handles:
  // u = length over the shortest of the type, less 1; rampStep(u); the ramp of a hue H is rampOf's fallback, [H, H mixed
  // 35 % with #20242A, 65 %]
  const least = new Map();
  for (const c of S.classes) least.set(c.type, Math.min(least.has(c.type) ? least.get(c.type) : Infinity, c.len));
  const shade = new Map();
  for (const c of S.classes) {
    const H = c.colour, ramp = [H, mixHex(H, '#20242A', 0.35), mixHex(H, '#20242A', 0.65)];
    const u = c.len / least.get(c.type) - 1, t = rampStep(u) * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(t));
    const colour = t - i < 1e-9 ? ramp[i] : t - i > 1 - 1e-9 ? ramp[i + 1] : mixHex(ramp[i], ramp[i + 1], t - i);
    shade.set(c.k, { u: r4(u), step: rampStep(u), colour });
  }
  const V = S.classes.filter((c) => c.type === 1).sort((a, b) => a.len - b.len);
  const r = panel(S, RULE, { ...LAYOUT3, colours: (c) => shade.get(c.k).colour, id: 'colour-length', label: `The same weave of 3333, each band's hue by what it parts and its shade by its length over the shortest band of its type: the longer vermilion band, of length ${V[1].len.toFixed(3)} against ${V[0].len.toFixed(3)}, is drawn darker.` });
  const { svg, facts } = r;
  samples('colour-length', S, r, byClass(S, (k) => shade.get(k).colour));
  write('colour-length', svg, {
    ...base3(), colouring: `C2 hue by part, shade by length: u = length / shortest of the type - 1, the page's rampStep(u) (RAMP_SPAN ${RAMP_SPAN}, ${RAMP_STEPS} steps) along [hue, hue 35 % to #20242A, hue 65 % to #20242A] (weaving.js rampOf's fallback ramp; the page shades bands through handles so)`,
    ...keep(facts), classes: S.classes.map((c) => ({ k: c.k, len: r4(c.len), typeName: c.typeName, pageColour: nameOf(c.colour), ...shade.get(c.k), lines: c.lines })),
    vermilion: { lengths: V.map((c) => r4(c.len)), darker: r4(V[1].len), u: shade.get(V[1].k).u, step: shade.get(V[1].k).step, colour: shade.get(V[1].k).colour },
  });
}

/** A band's style from its sides: on 3333 each part has two features a side; the side holding P first. */
function sidesOfType(typeName) { const [A, B] = typeName.split('|'); return A.includes('P') ? [A, B] : [B, A]; }
const plainStyle = (colour) => ({ key: 'plain' + colour, edge: edgeOf(colour), stripes: [{ lo: -1, hi: 1, colour }] });
const keyOf = (stripes) => stripes.map((s) => `${s.colour}${s.lo}`).join('/');
function stripes3(kind) {
  const counts = { striped: 0, plain: 0 };
  const styleOf = (line, i, cls) => {
    const sg = line.pSide;
    if (kind === 'sides' && !(sg === 1 || sg === -1)) { counts.plain++; return plainStyle(cls.colour); }
    counts.striped++;
    const [A, B] = sidesOfType(cls.typeName);
    // a stripe from a to b of the half-width, counted from the line toward the P-side (+): flipped where the P-side is -
    const seg = (a, b, colour) => (sg > 0 ? { lo: a, hi: b, colour } : { lo: -b, hi: -a, colour });
    const stripes = kind === 'sides'
      ? [seg(0.5, 1, FEATURE[A[0]]), seg(0, 0.5, FEATURE[A[1]]), seg(-0.5, 0, FEATURE[B[0]]), seg(-1, -0.5, FEATURE[B[1]])]
      : [{ lo: -1, hi: -0.5, colour: FEATURE[A[0]] }, { lo: -0.5, hi: 0.5, colour: FEATURE[A[1]] }, { lo: 0.5, hi: 1, colour: FEATURE[A[0]] }];
    return { key: keyOf(stripes), edge: NEUTRAL_EDGE, stripes };
  };
  return { styleOf, counts };
}
const dotsByFeature = (q) => ({ fill: FEATURE[q.letter], r: 1.5 });
const namesOf = (S) => LETTERS.slice(0, S.nF || 4).map((letter) => ({ letter, fill: FEATURE[letter] }));

if (want('colour-sides')) {
  const S = scene3(), st = stripes3('sides');
  const r = stripedPanel(S, RULE, { ...LAYOUT3, styleOf: st.styleOf, dots: dotsByFeature, names: namesOf(S), id: 'colour-sides', label: `The same weave of 3333, each band in four stripes along its length: on each side of the band the two features that lie on that side, in their own colours (P blue, Q vermilion, R green, S purple), the names beside their cone points.` });
  const { svg, facts } = r;
  const again = stripes3('sides');
  samples('colour-sides', S, r, (i) => again.styleOf(r.base.lines[i], i, S.classes.find((c) => c.k === S.lines[i].k)).stripes);
  write('colour-sides', svg, { ...base3(), notesSides: 'each rim is drawn as each half of the band, rim to middle line, in the two colours of its side: the dark edges themselves (0.34 of the half-width, 2.8 units wide at the middle) are too thin to carry two colours each', colouring: 'C4 two-sided: each band cut along its length into four equal stripes; the half on the P-side of the line holds the two features of that side, the other half the other two; from the P-side rim inward the letters of the P-side in order, then those of the other side from the line outward (PQ|RS reads P, Q | R, S); features in model.js COLORS; dark edges one neutral dark (edgeOf PLAIN); cone dots in the features\' colours', stripeCounts: st.counts, ...keep(facts), classes: cls3(S) });
}
if (want('colour-stripes')) {
  const S = scene3(), st = stripes3('stripes');
  const r = stripedPanel(S, RULE, { ...LAYOUT3, styleOf: st.styleOf, dots: dotsByFeature, names: namesOf(S), id: 'colour-stripes', label: `The same weave of 3333, each band in three stripes that spell the side of it holding P: P's blue on both rims and in the middle the feature that lies with P, vermilion Q for PQ|RS, green R for PR|QS, purple S for PS|QR.` });
  const { svg, facts } = r;
  const again = stripes3('stripes');
  samples('colour-stripes', S, r, (i) => again.styleOf(r.base.lines[i], i, S.classes.find((c) => c.k === S.lines[i].k)).stripes);
  write('colour-stripes', svg, { ...base3(), colouring: 'C4 striped: each band in three stripes, symmetric across it, spelling the two features of one side: the outer quarters in the earlier letter\'s colour, the middle half in the later\'s. On four features both sides hold two; the side holding P is taken, as the page names a part from P\'s side (PQ|RS: P, Q). Two stripes with P\'s toward P\'s side were tried and dropped: they put the partner\'s colour on the side away from it. Features in model.js COLORS; dark edges one neutral dark; cone dots in the features\' colours', stripeCounts: st.counts, ...keep(facts), classes: cls3(S) });
}

// ---------------------------------------------------------------------------------------------------------------
// 4444: one class split in two inks that the group exchanges
/** The orbifold of ker φ (index 2) on a sphere with cone points of the given orders, φ given by its value on each cone point's rotation. */
function kernelOf(orders, phi) {
  let pre = 0;
  const cones = [];
  orders.forEach((m, f) => { if (phi[f]) { pre += 1; if (m / 2 > 1) cones.push(m / 2); } else { pre += 2; if (m > 1) cones.push(m, m); } });
  const chiTop = 2 * (2 - orders.length) + pre, genus = (2 - chiTop) / 2;
  const chiOrb = chiTop - cones.reduce((s, m) => s + (1 - 1 / m), 0);
  return { signature: 'o'.repeat(genus) + cones.sort((a, b) => b - a).join(''), genus, cones, chi: +chiOrb.toFixed(6) };
}
/** Colour the lines of class k by φ: BFS by the rotations about the cone copies near each line. -> { colour (Map i -> 0|1), conflicts, checks, swaps, reached, total } */
function splitLines(S, k, phiByLetter, near = 2) {
  const idx = S.lines.map((l, i) => i).filter((i) => S.lines[i].k === k), index = new LineIndex();
  for (const i of idx) index.add(S.lines[i].n, i);
  const start = idx.reduce((a, b) => (Math.abs(S.lines[a].n[2]) < Math.abs(S.lines[b].n[2]) ? a : b));
  const colour = new Map([[start, 0]]), queue = [start];
  let conflicts = 0, checks = 0;
  const swaps = {};
  const turns = S.cones.map((q) => { const g = turnAbout(q.p, (2 * Math.PI) / q.order), list = [g]; for (let m = 2; m < q.order; m++) list.push(mul(list[list.length - 1], g)); return { q, list }; });
  while (queue.length) {
    const i = queue.shift(), n = S.lines[i].n, c = colour.get(i);
    for (const { q, list } of turns) {
      if (Math.asinh(Math.abs(side(n, q.p))) > near) continue;
      list.forEach((g, m) => {
        const j = index.find(apply(g, n));
        if (j < 0) return;
        const c2 = (c + (m + 1) * phiByLetter[q.letter]) % 2;
        checks++;
        if (j !== i) { const turn = `${m + 1}/${q.order}`, s = swaps[q.letter] || (swaps[q.letter] = {}), t = s[turn] || (s[turn] = { swap: 0, keep: 0 }); if (c2 !== c) t.swap++; else t.keep++; }
        if (!colour.has(j)) { colour.set(j, c2); queue.push(j); } else if (colour.get(j) !== c2) conflicts++;
      });
    }
  }
  return { colour, conflicts, checks, swaps, reached: colour.size, total: idx.length };
}
if (want('colour-cover')) {
  // (slid to centre the copy of P nearest the middle: the class's bands round it are carried to one another by the
  // quarter turn there, and change ink)
  const S0 = sceneOf('4444'), P0 = S0.cones.filter((q) => q.letter === 'P').reduce((a, b) => (a.p[2] < b.p[2] ? a : b));
  const S = sceneOf('4444', { centre: P0.p });
  const blue = S.classes.filter((c) => c.type === 0).sort((a, b) => a.len - b.len)[0];
  const [A, B] = sidesOfType(blue.typeName), orders = LETTERS.slice(0, S.nF).map((L) => S.cones.find((q) => q.letter === L).order);
  // φ vanishes on the band's stabiliser (the loop round A's two features) iff φ is equal on A's two features, and on B's
  const phis = [[A, ''], [B, ''], [A + B, '']].map(([odd]) => Object.fromEntries(LETTERS.slice(0, S.nF).map((L) => [L, odd.includes(L) ? 1 : 0])));
  const splits = phis.map((phi) => { const r = splitLines(S, blue.k, phi); return { phi, kernel: kernelOf(orders, LETTERS.slice(0, S.nF).map((L) => phi[L])), reached: r.reached, total: r.total, conflicts: r.conflicts, checks: r.checks, swaps: r.swaps, r }; });
  const pickAt = 2, sp = splits[pickAt];
  const INKS = [PARTS[0], PARTS[5]];
  const lineColour = (l) => (l.k === blue.k ? (sp.r.colour.has(S.lines.indexOf(l)) ? INKS[sp.r.colour.get(S.lines.indexOf(l))] : PLAIN) : null);
  const styleOf = (line, i, cls) => { const c = line.k === blue.k ? lineColour(S.lines[i]) : cls.colour; return plainStyle(c); };
  const r = stripedPanel(S, RULE, { ...LAYOUT3, styleOf, names: namesOf(S).map((n) => ({ letter: n.letter, fill: INK })), id: 'colour-cover', label: `4444 woven by the cyclic rule with the class ${blue.typeName} split into two inks, blue and sky blue, that the group exchanges: a quarter turn about any cone point swaps them, so only a subgroup of index 2, of signature ${sp.kernel.signature}, keeps each ink.` });
  const { svg, facts } = r;
  samples('colour-cover', S, r, (i) => styleOf(r.base.lines[i], i, S.classes.find((c) => c.k === S.lines[i].k)).stripes);
  write('colour-cover', svg, {
    sig: S.sig, state: S.state, address: S.address,
    colouring: `C6 a class split in two inks: the lines of ${blue.typeName} (length ${blue.len.toFixed(4)}) coloured by φ: G → Z/2, φ(quarter turn about a copy of a feature) as given, so a line's ink is φ of the motion that carries a first line to it; blue ${INKS[0]} and sky ${INKS[1]} (weaving.js PARTS 0 and 5); the other classes in the page's colours`,
    split: { class: blue.typeName, len: r4(blue.len), phi: sp.phi, subgroup: `ker φ, index 2, the orbifold ${sp.kernel.signature} (genus ${sp.kernel.genus}, cone points ${sp.kernel.cones.join(', ')}, orbifold Euler characteristic ${sp.kernel.chi}, twice 4444's ${-1})`, signature: sp.kernel.signature, linesColoured: sp.reached, linesOfClass: sp.total, conflicts: sp.conflicts, checks: sp.checks, swapsByFeature: sp.swaps },
    notes: [
      `the state: the page's default state of 4444 (lib/engine.mjs sceneOf('4444'), the opening Lengths with the cut made), slid to centre the copy of P nearest the middle: the class's four bands round it are carried to one another by the quarter turn there`,
      `the check: the ink of every line of the class within the scene's radius (${sp.total}) was reached from the line nearest the middle by quarter turns about the cone copies within 2 of a line, ${sp.checks} times a line was reached, and ${sp.conflicts} times it was given the other ink than before; every quarter turn that carried a line to a listed line changed its ink and every half turn kept it (swapsByFeature)`,
      'which ink is the first line\'s is a choice: the group permutes the two',
      `the layout thresholds as the 3333 panels (bandMin ${LAYOUT3.bandMin}, weaveMin ${LAYOUT3.weaveMin}); the width, 0.11, is lib/draw.mjs panel's 'auto' (no inconsistent triple limits it)`,
    ],
    allSplitsOfThisClass: splits.map((s) => ({ phi: s.phi, signature: s.kernel.signature, chi: s.kernel.chi, linesColoured: s.reached, of: s.total, conflicts: s.conflicts })),
    why: 'φ must vanish on the band\'s stabiliser (∞∞, generated by the loop round the two features of one side): φ equal on the two features of each side, not zero: three splits, the one drawn the one where every quarter turn exchanges the inks',
    ...keep(facts), classes: S.classes.map((c) => ({ k: c.k, len: r4(c.len), typeName: c.typeName, colour: c.k === blue.k ? `${INKS[0]} / ${INKS[1]}` : c.colour, lines: c.lines })),
  });
}

// ---------------------------------------------------------------------------------------------------------------
// 22222: ten ways to part in eight hues; stripes
const ADDR5 = 'k=22222&p=01a.a2b.b34&c=2.12255_0_0/2.12255_0_0';
const HALF5 = Number(opt.half5 || 0.07);
function facts5(S) {
  const types = new Map();
  for (const c of S.classes) { if (!types.has(c.type)) types.set(c.type, { rank: c.type, typeName: c.typeName, colour: c.colour, colourName: nameOf(c.colour), classes: 0, lengths: [] }); const t = types.get(c.type); t.classes++; t.lengths.push(r4(c.len)); }
  const list = [...types.values()].sort((a, b) => a.rank - b.rank);
  const byHue = new Map();
  for (const t of list) { if (!byHue.has(t.colour)) byHue.set(t.colour, []); byHue.get(t.colour).push(t.typeName); }
  const collisions = [...byHue].filter(([, v]) => v.length > 1).map(([c, v]) => ({ colour: c, colourName: nameOf(c), types: v, pairs: v.map(pairOf) }));
  // (where bands of one hue but other classes cross, within 3 of the middle: at a cone point, or elsewhere)
  const hue = new Map(S.classes.map((c) => [c.k, c.colour]));
  const same = crossingsOf(S.lines, 3).filter((x) => { const a = S.lines[x.i].k, b = S.lines[x.j].k; return a !== b && hue.get(a) === hue.get(b); });
  const atCone = same.filter((x) => S.cones.some((q) => Math.abs(q.p[0] - x.p[0]) + Math.abs(q.p[1] - x.p[1]) + Math.abs(q.p[2] - x.p[2]) < 1e-6)).length;
  return { classes: S.classes.length, types: list.length, hues: byHue.size, collisions, sameHueCrossingsWithin3: { all: same.length, atConePoints: atCone }, typesList: list.map((t) => ({ ...t, pair: pairOf(t.typeName) })) };
}
/** One name a colour in these facts: lib/engine.mjs calls #8C6D1F brown, palette.py and the prose ochre. */
const names5 = (facts) => ({ ...facts, classes: facts.classes.map((c) => ({ ...c, colourName: nameOf(c.colour) })) });
function pairOf(typeName) { const [A, B] = typeName.split('|'); return A.length <= B.length ? A : B; }
if (want('colour-22222-hues') || want('colour-22222-stripes')) {
  const S = sceneOf(ADDR5), F = facts5(S);
  // (the names in ink, as on 4444, each dot in its feature's colour: amber T on white is 2.25:1)
  const common = { ...LAYOUT3, half: HALF5, gap: 1.3, dots: dotsByFeature, names: namesOf(S).map((n) => ({ letter: n.letter, fill: INK })) };
  const why = `the page's pile (bottom first as the page lays its colours; the classes of one hue are one layer, fused where they cross, which on 22222 is at the cone points they share); every band at one half-width, ${HALF5}, so that stripes can be seen (the page draws these at its own widths, 0.055 for the shortest, narrower as they lengthen); the layout thresholds as the 3333 panels (bandMin ${LAYOUT3.bandMin}, weaveMin ${LAYOUT3.weaveMin})`;
  if (want('colour-22222-hues')) {
    const styleOf = (line, i, cls) => plainStyle(cls.colour);
    const bl = F.collisions.map((c) => `${c.pairs.join(' and ')} both ${c.colourName}`).join(', ');
    const r = stripedPanel(S, pile(), { ...common, styleOf, id: 'colour-22222-hues', label: `22222 as the page opens it and colours it, its bands piled as the page piles them: each band is the segment between two of the five cone points, and the ${F.types} ways to part share ${F.hues} hues, so ${bl}.` });
    const { svg, facts } = r;
    samples('colour-22222-hues', S, r, (i) => styleOf(r.base.lines[i], i, S.classes.find((c) => c.k === S.lines[i].k)).stripes);
    write('colour-22222-hues', svg, { sig: S.sig, state: S.state, address: S.address, colouring: 'C1 the page\'s hue of each way to part (weaving.js PARTS[rank % 8])', interlacing: why, ...F, ...names5(keep(facts)) });
  }
  if (want('colour-22222-stripes')) {
    const patterns = new Set();
    const styleOf = (line, i, cls) => {
      const [a, b] = pairOf(cls.typeName).split('').sort();
      const stripes = [{ lo: -1, hi: -0.5, colour: FEATURE[a] }, { lo: -0.5, hi: 0.5, colour: FEATURE[b] }, { lo: 0.5, hi: 1, colour: FEATURE[a] }];
      patterns.add(a + b);
      return { key: keyOf(stripes), edge: NEUTRAL_EDGE, stripes };
    };
    const r = stripedPanel(S, pile(), { ...common, styleOf, id: 'colour-22222-stripes', label: `The same bands of 22222 in three stripes each, in the colours of the two cone points the band joins, the earlier letter on both rims and the later in the middle, so that all ${F.types} ways to part differ, in the five features' own colours.` });
    const { svg, facts } = r;
    samples('colour-22222-stripes', S, r, (i) => styleOf(r.base.lines[i], i, S.classes.find((c) => c.k === S.lines[i].k)).stripes);
    write('colour-22222-stripes', svg, { sig: S.sig, state: S.state, address: S.address, colouring: 'C4 stripes spelling the pair carved off: three stripes across the band, the outer quarters in the colour of the earlier letter of the pair, the middle half in the later (symmetric across the band: a half turn at either end swaps its sides); features in model.js COLORS', interlacing: why, distinctPatterns: patterns.size, patterns: [...patterns].sort(), ...F, ...names5(keep(facts)) });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// the palette chart
if (want('palette')) {
  const dir = path.join(RES, 'build', 'fig-colour', 'palette');
  fs.mkdirSync(dir, { recursive: true });
  const json = path.join(dir, 'palette.json');
  const log = execFileSync('python3', [path.join(HERE, 'palette.py'), json], { encoding: 'utf8' });
  fs.writeFileSync(path.join(dir, 'palette.log'), log);
  const P = JSON.parse(fs.readFileSync(json, 'utf8'));
  const kinds = ['ordinary', 'protan', 'deutan', 'tritan'];
  const names = P.colours.map((c) => c.name);
  const x0 = 98, cw = 65, sw = 50, sh = 21, y0 = 32, rh = 26, after3 = 7;
  const y = (i) => y0 + i * rh + (i >= 3 ? after3 : 0);
  const cxOf = (j) => x0 + j * cw + cw / 2;
  let body = '';
  const T = (x, yy, text, anchor = 'middle', weight = 400) => `<text x="${x}" y="${yy}" text-anchor="${anchor}"${weight !== 400 ? ` font-weight="${weight}"` : ''}>${text}</text>\n`;
  kinds.forEach((k, j) => { body += T(cxOf(j), 20, k, 'middle', 600); });
  names.forEach((nm, i) => { body += T(x0 - 8, y(i) + 15, nm, 'end'); });
  const rects = [], rings = [];
  kinds.forEach((k, j) => {
    const D = P.distance[k];
    names.forEach((nm, i) => {
      const x = cxOf(j) - sw / 2;
      rects.push(`<rect x="${x}" y="${y(i)}" width="${sw}" height="${sh}" rx="3" fill="${D.seen[nm]}"/>`);
      if (D.pair.includes(nm)) rings.push(`<rect x="${x - 2.5}" y="${y(i) - 2.5}" width="${sw + 5}" height="${sh + 5}" rx="4.5"/>`);
    });
  });
  const yF = y(names.length - 1) + sh + 22;
  body += T(x0 - 8, yF, 'nearest', 'end', 600);
  body += T(x0 - 8, yF + 19, 'of 8 hues', 'end', 600);
  body += T(x0 - 8, yF + 38, '20 apart', 'end', 600);
  kinds.forEach((k, j) => { const D = P.distance[k]; body += T(cxOf(j), yF, D.least.toFixed(1)) + T(cxOf(j), yF + 19, D.leastOfEight.toFixed(1)) + T(cxOf(j), yF + 38, String(D.setAt20)); });
  const label = `The page's eight hues and its grey, the three partition colours first, as seen in ordinary vision and as simulated for protanopes, deuteranopes and tritanopes; the nearest two in each column are ringed, with their CIEDE2000 distance, the least among the eight hues, and how many of the nine can be kept 20 apart.`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 360" role="img" aria-label="${label}">\n`
    + `<g stroke="#7d8a87" stroke-width="0.6">\n${rects.join('\n')}\n</g>\n<g fill="none" stroke="${INK}" stroke-width="1.6">\n${rings.join('\n')}\n</g>\n`
    + `<g font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="13" fill="${INK}">\n${body}</g>\n</svg>\n`;
  write('palette', svg, {
    sig: 'the page\'s colours (weaving.js PARTS and PLAIN at 80d2ecee)', colouring: 'swatches: each colour as seen (ordinary) or simulated (Machado, Oliveira and Fernandes 2009, severity 1, on linear sRGB, clamped), from tools/palette.py; ringed: the nearest pair of the nine in that column; rows under the swatches: the least CIEDE2000 distance among the nine, among the eight hues, and the size of the largest set of the nine with every pair 20 apart or more',
    palette: { colours: P.colours, distance: Object.fromEntries(kinds.map((k) => { const D = P.distance[k]; return [k, { least: D.least, pair: D.pair, leastOfEight: D.leastOfEight, pairOfEight: D.pairOfEight, setAt20: D.setAt20, oneSetAt20: D.oneSetAt20, pairsUnder20: D.under20.length, seen: D.seen }]; })), steps: P.steps },
    log: path.relative(RES, path.join(dir, 'palette.log')) + ' (under RES; the same text as RES/math/colour/logs/palette.log)',
  });
}
