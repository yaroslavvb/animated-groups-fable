// flat.mjs — flat 2222 (the pillow): the symmetries of the weave's lines, with the lines THROUGH the cone points
// (the page's weave) and with the lines HALF WAY BETWEEN the rows of cone points (the engine's option `between`,
// where the page draws the pillow's cut).
//
//   node flat.mjs [L=2.3] [tw=0.17] [CUT=1.9] [--json=<file>]
//
// The lines come from the page's engine (weave.js weave / linesOf, flat.js). Every isometry of the plane that carries
// them (with their classes' lengths) to themselves is found from flags, as in the hyperbolic case, and sorted by what
// it is: a translation by a vector of the lattice L or of L/2, a half turn about a cone point (L/2) or about a point
// of L/4 that is not a cone point, or anything else. The group of the pillow is the translations by L and the half
// turns about the cone points.

import fs from 'node:fs';
import path from 'node:path';
import { REPO, weave, linesOf } from './hslib.mjs';

const FL = await import(path.join(REPO, 'standalone/fenchel-nielsen/src/flat.js'));
const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith('--')), pos = args.filter((a) => !a.startsWith('--'));
const opt = (name, dflt) => { const f = flags.find((a) => a.startsWith('--' + name + '=')); return f ? f.slice(name.length + 3) : dflt; };
const L = Number(pos[0] || 2.3), tw = Number(pos[1] || 0.17), CUT = Number(pos[2] || 1.9), R = 7.5, Rs = 3.2, Rtest = 3.0;

const st = FL.defaultFlat();
st.len = L; st.tw = tw; st.view = FL.move(0, 0);
const model = { kind: 'E', st }, M = FL.modelOf(st), v1 = M.v1, v2 = M.v2, D = v1[0] * v2[1] - v1[1] * v2[0];
// lattice coordinates of a point or a vector: x = al v1 + be v2
const lat = (x) => [(x[0] * v2[1] - x[1] * v2[0]) / D, (v1[0] * x[1] - v1[1] * x[0]) / D];
const isInt = (x, tol = 1e-7) => Math.abs(x - Math.round(x)) < tol;
const mod1 = (x) => { let r = x - Math.floor(x); if (r > 1 - 1e-7) r = 0; return r; };

function study(between) {
  const W = weave(model, null, { CUT, between, W0: 0.055 }), all = linesOf(model, W, null, R);
  const cls = W.classes, ks = [...new Set(all.map((l) => l.k))].sort((a, b) => a - b);
  // a line as its unit normal n (ny > 0, or ny = 0 and nx > 0) and its place e = n . x
  const lines = all.map((l) => { let n = [-l.t[1], l.t[0]]; if (n[1] < -1e-12 || (Math.abs(n[1]) < 1e-12 && n[0] < 0)) n = [-n[0], -n[1]]; return { n, e: n[0] * l.p[0] + n[1] * l.p[1], k: l.k, t: [n[1], -n[0]] }; });
  const find = (n, e) => { if (n[1] < -1e-9 || (Math.abs(n[1]) < 1e-9 && n[0] < 0)) { n = [-n[0], -n[1]]; e = -e; } return lines.findIndex((q) => Math.abs(q.n[0] - n[0]) + Math.abs(q.n[1] - n[1]) < 1e-7 && Math.abs(q.e - e) < 1e-7); };
  const cross = (a, b) => { const d = a.n[0] * b.n[1] - a.n[1] * b.n[0]; if (Math.abs(d) < 1e-9) return null; return [(a.e * b.n[1] - b.e * a.n[1]) / d, (a.n[0] * b.e - b.n[0] * a.e) / d]; };
  // crossing places within Rs
  const X = [];
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { const p = cross(lines[i], lines[j]); if (p && Math.hypot(p[0], p[1]) <= Rs) X.push({ i, j, p, ang: Math.acos(Math.min(1, Math.abs(lines[i].n[0] * lines[j].n[0] + lines[i].n[1] * lines[j].n[1]))) }); }
  const places = [];
  for (const x of X) { let pl = places.find((q) => Math.hypot(q.p[0] - x.p[0], q.p[1] - x.p[1]) < 1e-7); if (!pl) { pl = { p: x.p, lines: new Set() }; places.push(pl); } pl.lines.add(x.i); pl.lines.add(x.j); }
  // what a point is: a cone point (L/2), a hidden centre (L/4 and not L/2), or neither
  const what = (p) => { const [a, b] = lat(p); return isInt(2 * a) && isInt(2 * b) ? 'conePoint' : isInt(4 * a) && isInt(4 * b) ? 'hiddenCentre' : 'neither'; };
  // one name for each orbit of the pillow's group: the lattice coordinates mod 1, and x ~ -x
  const orbitKey = (p) => { const [a, b] = lat(p), u = [mod1(a), mod1(b)], w = [mod1(-a), mod1(-b)], c = u[0] < w[0] - 1e-6 || (Math.abs(u[0] - w[0]) <= 1e-6 && u[1] <= w[1] + 1e-6) ? u : w; return c.map((x) => x.toFixed(5)).join(','); };
  const orbits = new Map();
  for (const pl of places) { const key = orbitKey(pl.p); if (!orbits.has(key)) orbits.set(key, { mult: pl.lines.size, what: what(pl.p), classes: [...new Set([...pl.lines].map((i) => lines[i].k))].sort(), key }); }
  const perFD = {}, kinds = { conePoint: 0, hiddenCentre: 0, neither: 0 }, multi = { conePoint: 0, hiddenCentre: 0, neither: 0 };
  for (const o of orbits.values()) { perFD[o.mult] = (perFD[o.mult] || 0) + 1; kinds[o.what]++; if (o.mult >= 3) multi[o.what]++; }

  // every symmetry, from flags: the crossing nearest the middle, one of its two lines, a side
  const x0 = X.reduce((a, b) => (Math.hypot(a.p[0], a.p[1]) <= Math.hypot(b.p[0], b.p[1]) ? a : b)), l1 = lines[x0.i], l2 = lines[x0.j];
  const same = (a, b) => Math.abs(cls[a].len - cls[b].len) < 1e-7 * (1 + cls[a].len);
  const act = (g, q) => { // the line q under the motion g = { c, s, f (1 or -1), tx, ty }: x -> Rot (f applied to y first) x + t
    const n = [g.c * q.n[0] - g.s * g.f * q.n[1], g.s * q.n[0] + g.c * g.f * q.n[1]], at = [q.n[0] * q.e, q.n[1] * q.e], p = [g.c * at[0] - g.s * g.f * at[1] + g.tx, g.s * at[0] + g.c * g.f * at[1] + g.ty];
    return { n, e: n[0] * p[0] + n[1] * p[1] };
  };
  const found = [];
  for (const y of X) for (const [ia, ib] of [[y.i, y.j], [y.j, y.i]]) {
    const a = lines[ia], b = lines[ib];
    if (!same(a.k, l1.k) || !same(b.k, l2.k) || Math.abs(y.ang - x0.ang) > 1e-7) continue;
    for (const sgn of [1, -1]) for (const f of [1, -1]) {
      // the motion that carries x0 to y and the direction of l1 to sgn * (the direction of a), turned over or not
      const t1 = l1.t, ta = [sgn * a.t[0], sgn * a.t[1]], t1f = [t1[0], f * t1[1]];
      const c = t1f[0] * ta[0] + t1f[1] * ta[1], s = t1f[0] * ta[1] - t1f[1] * ta[0];
      const px = c * x0.p[0] - s * f * x0.p[1], py = s * x0.p[0] + c * f * x0.p[1], g = { c, s, f, tx: y.p[0] - px, ty: y.p[1] - py };
      const im2 = act(g, l2), j2 = find(im2.n, im2.e);
      if (j2 !== ib) continue;
      if (found.some((h) => h.f === f && Math.abs(h.c - c) + Math.abs(h.s - s) + Math.abs(h.tx - g.tx) + Math.abs(h.ty - g.ty) < 1e-7)) continue;
      let ok = true, tested = 0, samek = true;
      for (const q of lines) { if (Math.abs(q.e) > Rtest) continue; tested++; const im = act(g, q), j = find(im.n, im.e); if (j < 0 || !same(lines[j].k, q.k)) { ok = false; break; } if (lines[j].k !== q.k) samek = false; }
      if (ok) found.push({ ...g, tested, samek });
    }
  }
  // what each is
  const tally = {}, cosets = new Set();
  let other = 0;
  for (const g of found) {
    let name, coset = null;
    if (g.f === 1 && Math.abs(g.c - 1) < 1e-9) { const [a, b] = lat([g.tx, g.ty]); if (isInt(a) && isInt(b)) { name = Math.abs(a) + Math.abs(b) < 1e-7 ? 'the identity' : 'translation by the lattice'; coset = '00'; } else if (isInt(2 * a) && isInt(2 * b)) { name = 'translation by half the lattice (hidden)'; coset = '' + (Math.round(2 * a) & 1) + (Math.round(2 * b) & 1); } else name = 'another translation'; }
    else if (g.f === 1 && Math.abs(g.c + 1) < 1e-9) { const ctr = [g.tx / 2, g.ty / 2], [a, b] = lat(ctr); if (isInt(2 * a) && isInt(2 * b)) { name = 'half turn about a cone point'; coset = '00'; } else if (isInt(4 * a) && isInt(4 * b)) { name = 'half turn about a point of a quarter of the lattice (hidden)'; coset = '' + (Math.round(4 * a) & 1) + (Math.round(4 * b) & 1); } else name = 'another half turn'; }
    else if (g.f === 1) name = 'a turn by ' + ((Math.atan2(g.s, g.c) * 180) / Math.PI).toFixed(1);
    else name = 'a mirror or a glide';
    tally[name] = (tally[name] || 0) + 1;
    if (coset === null) other++; else cosets.add(coset);
  }
  // the hidden centres per fundamental domain (the 12 points of L/4 mod L that are not cone points, in pairs x ~ -x) and the classes through each
  const centres = [];
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
    if (a % 2 === 0 && b % 2 === 0) continue;
    const p = [(a / 4) * v1[0] + (b / 4) * v2[0], (a / 4) * v1[1] + (b / 4) * v2[1]], key = orbitKey(p);
    if (centres.some((c) => c.key === key)) continue;
    const thru = [...new Set(lines.filter((q) => Math.abs(q.n[0] * p[0] + q.n[1] * p[1] - q.e) < 1e-7).map((q) => q.k))].sort();
    centres.push({ key, type: '' + (a & 1) + (b & 1), classes: thru });
  }
  // a class's type: its vector mod 2; does it pass through the centres of its own type, of the others, through the cone points?
  const rule = { ownType: 0, otherTypes: 0, cone: 0, classes: ks.length };
  const table = ks.map((k) => {
    const [a, b] = cls[k].key.split(',').map(Number), type = '' + (Math.abs(a) & 1) + (Math.abs(b) & 1);
    const own = centres.filter((c) => c.type === type && c.classes.includes(k)).length, oth = centres.filter((c) => c.type !== type && c.classes.includes(k)).length;
    const cone = lines.some((q) => q.k === k && Math.abs(q.e) < 1e-9);          // (a cone point stands at the origin)
    if (own) rule.ownType++; if (oth) rule.otherTypes++; if (cone) rule.cone++;
    return { key: cls[k].key, len: +cls[k].len.toFixed(5), type, centresOfOwnType: own, centresOfOtherTypes: oth, throughConePoints: cone };
  });
  // where a class's lines stand: det(x, v) / (D / 2) is a whole number on the lines through the cone points, a whole number and a half half way between
  const offsets = ks.map((k) => { const [a, b] = cls[k].key.split(',').map(Number), v = [a * v1[0] + b * v2[0], a * v1[1] + b * v2[1]]; let worst = 0; const set = new Set(); for (const q of lines) { if (q.k !== k) continue; const x = [q.n[0] * q.e, q.n[1] * q.e], u = (x[0] * v[1] - x[1] * v[0]) / (D / 2), fr = u - Math.floor(u + 1e-9); set.add(Math.abs(fr - 0.5) < 1e-7 ? 'half' : Math.abs(fr) < 1e-7 || Math.abs(fr - 1) < 1e-7 ? 'whole' : fr.toFixed(4)); } return [...set].join('/'); });
  return { between, offsets, classes: table, lines: lines.length, crossingPlacesPerFD: orbits.size, perFD, kinds, multi, symmetries: tally, found: found.length, tested: Math.min(...found.map((g) => g.tested)), everyClassToItself: found.every((g) => g.samek), index: cosets.size, others: other, hiddenCentres: centres.length, rule };
}

const out = { L, tw, CUT, lattice: { v1, v2, D }, through: study(false), between: study(true) };
console.log(`flat 2222: Length ${L}, Twist ${tw} (lattice v1 = (${v1.map((x) => +x.toFixed(4))}), v2 = (${v2.map((x) => +x.toFixed(4))}), cell ${D.toFixed(4)}, the pillow's area ${(D / 2).toFixed(4)}), classes up to ${CUT} times the shortest`);
for (const name of ['through', 'between']) {
  const s = out[name];
  console.log(`\n${name === 'through' ? 'LINES THROUGH THE CONE POINTS (the page)' : 'LINES HALF WAY BETWEEN (the option between)'}`);
  console.log(`  classes in sight ${s.classes.length}: ` + s.classes.map((c) => `(${c.key}) ${c.len} type ${c.type}`).join('  '));
  console.log(`  lines ${s.lines}; crossing places per fundamental domain ${s.crossingPlacesPerFD}, by lines through: ${JSON.stringify(s.perFD)}; at ${JSON.stringify(s.kinds)}; with 3 lines or more at ${JSON.stringify(s.multi)}`);
  console.log(`  symmetries found ${s.found} (each tested on >= ${s.tested} lines): ${JSON.stringify(s.symmetries)}; every class to itself: ${s.everyClassToItself}`);
  console.log(`  INDEX of the pillow's group in the lines' symmetry group: ${s.index}${s.others ? ' (and ' + s.others + ' symmetries that are neither: a symmetric shape)' : ''}; hidden centres per fundamental domain: ${s.hiddenCentres}`);
  console.log(`  det(x, v) / (D / 2) on each class's lines: ${s.offsets.join(', ')}`);
  console.log(`  of ${s.rule.classes} classes: ${s.rule.cone} pass through the cone points, ${s.rule.ownType} through hidden centres of their own type, ${s.rule.otherTypes} through hidden centres of the other two types`);
}
const jf = opt('json', null);
if (jf) fs.writeFileSync(jf, JSON.stringify(out, null, 1));
