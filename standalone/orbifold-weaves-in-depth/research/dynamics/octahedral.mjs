// octahedral.mjs — the 64 interlacings of the octahedral arrangement, and which of them a triple point cannot hurt.
//   node octahedral.mjs
//
// The arrangement: three great circles A: x = 0, B: y = 0, C: z = 0 on the sphere (three simple closed curves on a
// sphere with four cone points, each pair crossing twice: one curve of each of the three types). Six crossings:
//   +-ex (B and C), +-ey (C and A), +-ez (A and B),   eight triangles: the octants (sx, sy, sz).
// The four cone points sit in the octants with an even number of minus signs; the other four triangles are EMPTY
// (only an empty triangle can shrink to a point).
// An interlacing: six bits. bit(+-ex) = 1: B over C there; bit(+-ey) = 1: C over A; bit(+-ez) = 1: A over B.
// The triangle (sx, sy, sz) is CYCLIC (B over C over A over B, or the reverse) iff its three bits are equal.
// When a triangle shrinks to a point and opens again its three crossings come back in the opposite cyclic order
// with the same bits; an interlacing looks the same before and after iff the triangle is ACYCLIC (its three bits
// are those of an order of the three strands by height: the third Reidemeister move).

const CROSS = ['x+', 'x-', 'y+', 'y-', 'z+', 'z-'];
const bitOf = (w, axis, sign) => (w >> (axis * 2 + (sign > 0 ? 0 : 1))) & 1;
const octants = [];
for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) octants.push([sx, sy, sz]);
const empty = octants.filter((o) => o[0] * o[1] * o[2] < 0), cone = octants.filter((o) => o[0] * o[1] * o[2] > 0);
const cyclic = (w, o) => { const a = bitOf(w, 0, o[0]), b = bitOf(w, 1, o[1]), c = bitOf(w, 2, o[2]); return a === b && b === c; };

// what an interlacing is
function describe(w) {
  const x = [bitOf(w, 0, 1), bitOf(w, 0, -1)], y = [bitOf(w, 1, 1), bitOf(w, 1, -1)], z = [bitOf(w, 2, 1), bitOf(w, 2, -1)];
  const eq = [x[0] === x[1], y[0] === y[1], z[0] === z[1]];
  // two great circles are linked (a Hopf link) iff each is on top at one of their two crossings
  const linked = eq.map((e) => !e), nLinked = linked.filter(Boolean).length;
  if (nLinked === 0) {
    if (x[0] === y[0] && y[0] === z[0]) return { kind: 'alternating (Borromean rings)', linked: 0 };
    // a pile: B>C iff x, C>A iff y, A>B iff z
    const over = { A: (z[0] ? 1 : 0) + (y[0] ? 0 : 1), B: (x[0] ? 1 : 0) + (z[0] ? 0 : 1), C: (y[0] ? 1 : 0) + (x[0] ? 0 : 1) };
    const order = Object.keys(over).sort((p, q) => over[q] - over[p]).join(' > ');
    return { kind: 'pile', order, linked: 0 };
  }
  if (nLinked === 1) {
    // the circle that is not one of the linked two: is it over both, under both, or between them?
    // linked pair at x: B and C; the third is A, which meets B at z (bit 1: A over B) and C at y (bit 1: C over A)
    const third = linked[0] ? 'A' : linked[1] ? 'B' : 'C';
    const overFirst = linked[0] ? z[0] === 1 : linked[1] ? x[0] === 1 : y[0] === 1;      // third over the next circle in the cycle A>B>C>A
    const underLast = linked[0] ? y[0] === 1 : linked[1] ? z[0] === 1 : x[0] === 1;      // the circle before it over the third
    if (overFirst && !underLast) return { kind: 'one apart, two linked', apart: third + ' over both', linked: 1 };
    if (!overFirst && underLast) return { kind: 'one apart, two linked', apart: third + ' under both', linked: 1 };
    return { kind: 'one between, two linked', apart: third + ' between', linked: 1 };
  }
  return { kind: nLinked === 2 ? 'a chain of three (two pairs linked)' : 'all three pairs linked', linked: nLinked };
}

let stable4 = [], stable8 = 0, stableCone = 0;
const kinds = new Map();
for (let w = 0; w < 64; w++) {
  const badEmpty = empty.filter((o) => cyclic(w, o)).length, badCone = cone.filter((o) => cyclic(w, o)).length;
  const d = describe(w);
  const key = d.kind;
  const row = kinds.get(key) || { n: 0, emptyOK: 0, allOK: 0, cyclicEmpty: new Set(), cyclicAll: new Set() };
  row.n++; if (badEmpty === 0) row.emptyOK++; if (badEmpty + badCone === 0) row.allOK++;
  row.cyclicEmpty.add(badEmpty); row.cyclicAll.add(badEmpty + badCone);
  kinds.set(key, row);
  if (badEmpty === 0) stable4.push({ w, ...d });
  if (badEmpty + badCone === 0) stable8++;
  if (badCone === 0) stableCone++;
}
console.log('interlacings: 64');
console.log('acyclic on the four EMPTY triangles:', stable4.length);
console.log('acyclic on all eight triangles:', stable8, '   acyclic on the four triangles with a cone point:', stableCone);
console.log('\nby kind (n; of them acyclic on the four empty; on all eight; numbers of cyclic triangles among the empty four / among all eight):');
for (const [k, r] of kinds) console.log('  ', k.padEnd(40), String(r.n).padStart(2), String(r.emptyOK).padStart(3), String(r.allOK).padStart(3), '  {' + [...r.cyclicEmpty].sort().join(',') + '} / {' + [...r.cyclicAll].sort().join(',') + '}');
console.log('\nthe', stable4.length, 'that no triple point can hurt:');
for (const s of stable4) console.log('  ', s.w.toString(2).padStart(6, '0').split('').reverse().map((b, i) => CROSS[i] + '=' + b).join(' '), ' ', s.kind, s.order || s.apart || '');

// the hidden half turns of tttt: the turns by pi about the axes x, y, z (their six centres are the six crossings).
// The turn about x keeps +-ex and swaps +ey with -ey, +ez with -ez; each turn keeps top on top (a crossing it fixes
// would otherwise have to be its own reverse).
const turn = (w, axis) => { let v = 0; for (let a = 0; a < 3; a++) for (const s of [1, -1]) { const t = a === axis ? s : -s; if (bitOf(w, a, s)) v |= 1 << (a * 2 + (t > 0 ? 0 : 1)); } return v; };
const sym = []; for (let w = 0; w < 64; w++) if ([0, 1, 2].every((a) => turn(w, a) === w)) sym.push(w);
console.log('\nkept by the three hidden half turns:', sym.length, '=', sym.map((w) => describe(w).kind).reduce((m, k) => (m.set(k, (m.get(k) || 0) + 1), m), new Map()));

// classes under the rotations of the marked arrangement (the twelve rotations of the tetrahedron of cone points:
// the three half turns and the turns by a third that permute x, y, z in a cycle) and under turning the fabric over
const third = (w) => { let v = 0; for (let a = 0; a < 3; a++) for (const s of [1, -1]) if (bitOf(w, a, s)) v |= 1 << (((a + 1) % 3) * 2 + (s > 0 ? 0 : 1)); return v; };
// (x,y,z) -> (y,z,x) carries the crossing +-ex to +-ey and the pair (B,C) to (C,A): bit to bit
const over = (w) => w ^ 63;
function orbitsOf(list, gens) {
  const seen = new Set(), out = [];
  for (const w of list) { if (seen.has(w)) continue; const orb = [w]; seen.add(w); for (let h = 0; h < orb.length; h++) for (const g of gens) { const v = g(orb[h]); if (!seen.has(v)) { seen.add(v); orb.push(v); } } out.push(orb); }
  return out;
}
const rot = [(w) => turn(w, 0), (w) => turn(w, 1), (w) => turn(w, 2), third];
const all = [...Array(64).keys()], st = stable4.map((s) => s.w);
console.log('\nclasses of the 64 under the twelve rotations:', orbitsOf(all, rot).length, '  and with turning over:', orbitsOf(all, [...rot, over]).length);
console.log('classes of the', st.length, 'stable ones under the twelve rotations:', orbitsOf(st, rot).map((o) => o.length + ' x ' + describe(o[0]).kind).join('; '));
console.log('   and with turning over:', orbitsOf(st, [...rot, over]).map((o) => o.length + ' x ' + describe(o[0]).kind).join('; '));

// the count by the Pasch configuration: each crossing lies on exactly two empty triangles, so crossings = edges of
// the complete graph on the four empty triangles; acyclic on all four <=> no vertex has its three edges of one colour
const edgeOf = (axis, sign) => empty.map((o, i) => (o[axis] === sign ? i : -1)).filter((i) => i >= 0);
let pasch = true; const edges = new Set();
for (let a = 0; a < 3; a++) for (const s of [1, -1]) { const e = edgeOf(a, s); if (e.length !== 2) pasch = false; edges.add(e.join('-')); }
console.log('\neach crossing on exactly two empty triangles, the six pairs all different (K4):', pasch && edges.size === 6);
let count = 0; const shape = new Map();
for (let w = 0; w < 64; w++) {
  const deg = [0, 0, 0, 0];
  for (let a = 0; a < 3; a++) for (const s of [1, -1]) if (bitOf(w, a, s)) for (const v of edgeOf(a, s)) deg[v]++;
  if (deg.every((d) => d === 1 || d === 2)) { count++; const k = deg.slice().sort().join(''); shape.set(k, (shape.get(k) || 0) + 1); }
}
console.log('edge sets of K4 with every degree 1 or 2:', count, Object.fromEntries(shape), '(1111: perfect matchings, 2222: four-cycles, 1122: paths)');
