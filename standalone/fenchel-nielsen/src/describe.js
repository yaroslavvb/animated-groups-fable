// describe.js — a surface in a few plain words: what it is, where it has come up, how it comes apart.
//
// His ask, Thu 3 Dec 2026: "Add an extra way for user to be able to get extra information about that orbifold, some
// short human readable description." The page shows this under the ⓘ beside the tabs. Everything here is read off the
// signature alone ({ orders, handles, mirrors, funnels }, as parseSignature and sigOf give it): no shape, no cuts.
// That evening: "in the descriptions, I don't need the area. Maybe instead of the area, mention some interesting
// facts about it, where it came up". The area is no longer said (geometryOf), and the surfaces that have a story
// have it told in a sentence or two (KNOWN, noteOf).

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const word = (n) => (Number.isInteger(n) && n >= 0 && n < WORDS.length ? WORDS[n] : String(n));
const ord = (p) => (p === Infinity ? '∞' : String(p));
/** a, b and c */
const list = (xs) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);
/** a mirror, two mirrors; an open funnel */
const some = (n, one) => (n === 1 ? (/^[aeiou]/.test(one) ? 'an ' : 'a ') + one : word(n) + ' ' + one + 's');
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
const lcm = (a, b) => (a / gcd(a, b)) * b;

/** What a signature holds, counted. */
function partsOf(sig) {
  const orders = sig.orders || [], H = sig.handles || 0, mirrors = sig.mirrors || [], F = sig.funnels || 0;
  const cones = orders.filter((p) => p !== Infinity), cusps = orders.length - cones.length;
  const crowns = mirrors.filter((c) => c.length), plain = mirrors.length - crowns.length;
  return { orders, cones, cusps, H, mirrors, crowns, plain, F, feats: orders.length + 2 * H + mirrors.length + F };
}
/** Is it the one flat surface of the page, 2222? */
const flatOf = (p) => !p.H && !p.mirrors.length && !p.F && p.orders.length === 4 && p.orders.every((q) => q === 2);

function conesText(cones) {
  if (!cones.length) return '';
  if (cones.every((p) => p === cones[0])) return cones.length === 1 ? `a cone point of order ${cones[0]}` : `${word(cones.length)} cone points of order ${cones[0]}`;
  return `cone points of orders ${list(cones.map(String))}`;
}
function cornersText(cs) {
  if (cs.length === 1) return cs[0] === Infinity ? 'one corner, at infinity' : `a corner of order ${cs[0]}`;
  if (cs.every((p) => p === cs[0])) return cs[0] === Infinity ? `${word(cs.length)} corners at infinity` : `${word(cs.length)} corners of order ${cs[0]}`;
  return `corners of orders ${list(cs.map(ord))}`;
}

/**
 * The surface in a sentence or two: the surface underneath (a sphere, a disc, a torus with a hole, ...), what lies on
 * it, and what its edges are.
 */
export function nameOf(sig) {
  const p = partsOf(sig), b = p.mirrors.length + p.F;
  const holes = b === 1 ? 'a hole' : word(b) + ' holes';
  let base, withHoles = false;
  if (p.H === 0) { base = b === 0 ? 'sphere' : b === 1 ? 'disc' : b === 2 ? 'annulus' : 'sphere'; withHoles = b > 2; }
  else { base = p.H === 1 ? 'torus' : `surface of genus ${p.H}`; withHoles = b > 0; }
  const on = [withHoles ? holes : '', conesText(p.cones), p.cusps ? some(p.cusps, 'cusp') : ''].filter(Boolean);
  let text = `${/^[aeiou]/.test(base) ? 'An' : 'A'} ${!on.length && p.H > 1 ? 'closed ' : ''}${base}${on.length ? ' with ' + list(on) : ''}.`;
  if (b) {
    const edges = [p.F ? some(p.F, 'open funnel') : '', p.plain ? some(p.plain, 'mirror') : '', ...p.crowns.map((cs) => 'a mirror with ' + cornersText(cs))].filter(Boolean);
    text += ` ${b === 1 ? 'Its edge is' : 'Its edges are'} ${list(edges)}.`;
    if (p.F) text += ` ${p.F === 1 ? 'The funnel is an end that flares' : 'A funnel is an end that flares'} out to infinity.`;
    if (p.crowns.length) text += ' A mirror with corners is a crown.';
  }
  return text;
}

/** Minus the Euler characteristic, as a fraction [n, d] in lowest terms (a funnel counts as a mirror without corners). */
export function deficitOf(sig) {
  const p = partsOf(sig);
  // every term over one denominator: 1 - 1/q for a cone point, (1 - 1/q) / 2 for a corner
  let d = 2;
  for (const q of p.cones) d = lcm(d, q);
  for (const cs of p.mirrors) for (const q of cs) if (q !== Infinity) d = lcm(d, 2 * q);
  let n = (2 * p.H + p.cusps + p.mirrors.length + p.F - 2) * d;
  for (const q of p.cones) n += d - d / q;
  for (const cs of p.mirrors) for (const q of cs) n += q === Infinity ? d / 2 : (d - d / q) / 2;
  const g = gcd(n, d);
  return [n / g, d / g];
}
const frac = ([n, d]) => (d === 1 ? String(n) : `${n}/${d}`);

/** Flat or hyperbolic, and the Euler characteristic. (No area: see the head of this file.) */
export function geometryOf(sig) {
  const p = partsOf(sig);
  if (flatOf(p)) return 'Flat: Euler characteristic 0. Its pattern fills the plane.';
  if (p.F) return `Hyperbolic: beyond ${p.F === 1 ? 'its cuff the funnel' : 'their cuffs the funnels'} widen${p.F === 1 ? 's' : ''} for ever.`;
  return `Hyperbolic: Euler characteristic −${frac(deficitOf(sig))}.`;
}

/**
 * How it comes apart: how many cuts, how many pairs of pants, and how many numbers its shape is (the Lengths and
 * Twists on the cards). { cuts, pants, numbers, held, text }: held is how many numbers more the page holds still
 * (the arcs between the corners of a crown).
 */
export function partingOf(sig) {
  const p = partsOf(sig), cuts = Math.max(0, p.feats - 3), pants = Math.max(1, p.feats - 2), K = p.crowns.length;
  const numbers = 2 * cuts + 2 * p.H + 2 * K + p.plain + p.F, held = p.crowns.reduce((s, cs) => s + cs.length - 1, 0);
  const both = [cuts ? (cuts === 1 ? 'the cut' : 'each cut') : '', p.H ? (p.H === 1 ? 'the waist of the handle' : 'the waist of each handle') : '', K ? (K === 1 ? 'the neck of the crown' : 'the neck of each crown') : ''].filter(Boolean);
  const one = [p.plain ? (p.plain === 1 ? 'the mirror' : 'each mirror') : '', p.F ? (p.F === 1 ? 'the cuff of the funnel' : 'the cuff of each funnel') : ''].filter(Boolean);
  const what = [both.length ? 'a Length and a Twist for ' + list(both) : '', one.length ? 'a Length for ' + list(one) : ''].filter(Boolean).join(', and ');
  let text = cuts
    ? `${cap(word(cuts))} cut${cuts === 1 ? ' parts' : 's part'} it into ${word(pants)} pairs of pants.`
    : 'Its three features make a single pair of pants: there is nothing to cut.';
  text += numbers
    ? ` Its shape is ${word(numbers)} number${numbers === 1 ? '' : 's'}: ${what}.`
    : ' It is rigid: no number changes its shape.';
  if (held) text += ` (The arc${held === 1 ? '' : 's'} between a crown's corners ${held === 1 ? 'is one more, which' : `are ${word(held)} more, which`} this page holds still.)`;
  return { cuts, pants, numbers, held, text };
}

/** The signature with its orders in order: handles, the cone points from the least, funnels, the mirrors. */
function keyOf(p) {
  const up = (a, b) => (a === b ? 0 : a === Infinity ? 1 : b === Infinity ? -1 : a - b);
  return 'o'.repeat(p.H) + p.orders.slice().sort(up).map(ord).join('') + 'f'.repeat(p.F) + p.mirrors.map((cs) => '*' + cs.map(ord).join('')).join('');
}
// Where a surface has come up, for the ones with a story. Each is a fact that can be looked up; the counts of
// symmetries are of those that keep the surface's handedness, and each agrees with the Riemann-Hurwitz count
// (2g - 2 = N (1 - 1/p - 1/q - 1/r): 4 = 168/42 for 237, 2 = 48/24 for 238, 6 = 120/20 for 245; test/describe.test.js).
const KNOWN = {
  2222: 'Known as the pillowcase: in its plainest shape, two copies of a rectangle sewn together along their edges. Its pattern is the wallpaper p2, whose only turns are half-turns.',
  2223: 'In its plainest shape, two copies of a quadrilateral with three right angles and one of 60° (a Lambert quadrilateral), sewn together along their edges.',
  22222: 'In its plainest shape, two right-angled pentagons sewn together along their edges.',
  '23∞': 'The modular surface: the hyperbolic plane folded up by PSL(2, ℤ). Each of its points is the shape of a flat torus (a lattice in the plane, told up to turning and scale). It came up in Gauss\'s reduction of quadratic forms, and with elliptic functions.',
  '2∞∞': 'The hyperbolic plane folded up by Γ₀(2): the matrices of PSL(2, ℤ) whose lower left entry is even. It covers the modular surface 23∞ three to one.',
  '3∞∞': 'The hyperbolic plane folded up by Γ₀(3): the matrices of PSL(2, ℤ) whose lower left entry is a multiple of 3. It covers the modular surface 23∞ four to one.',
  '33∞': 'It covers the modular surface 23∞ two to one: the cone point of order 2 is unfolded.',
  237: 'No hyperbolic surface without mirrors is smaller (Hurwitz). A closed surface of genus g has at most 84(g − 1) symmetries that keep its handedness, and one that has them all folds onto this one. The first is Klein\'s quartic, of genus 3, with 168.',
  238: 'Bolza\'s surface, the surface of genus 2 with the most symmetries (48 that keep its handedness), folds onto this one.',
  245: 'Bring\'s curve, a surface of genus 4 with 120 symmetries that keep its handedness, folds onto this one.',
  334: 'The symmetry of Escher\'s Circle Limit III, its colours aside: the fish swim round points of orders 4, 3 and 3.',
  '∞∞∞': 'The sphere with three punctures: the plane with two points taken out. It is rigid, and it covers the modular surface 23∞ six to one. Picard unrolled it onto the hyperbolic plane to show that an analytic function defined on the whole plane, unless it is constant, misses at most one value.',
  '∞∞∞∞': 'The sphere with four punctures.',
  'o∞': 'The torus with one puncture. In its most symmetric shape it covers the modular surface 23∞ six to one, and its closed curves that do not cross themselves have the lengths 2 arcosh(3m/2), m a Markov number: 1, 2, 5, 13, 29, … (Cohn).',
  222222: 'Every closed surface of genus 2 folds onto one of these, two to one, by a half-turn about six points.',
  oo: 'A half-turn about six of its points folds it, two to one, onto a sphere with six cone points of order 2: 222222. Its most symmetric shape is Bolza\'s surface, with 48 symmetries that keep its handedness.',
  ooo: 'One of its shapes is Klein\'s quartic, with 168 symmetries that keep its handedness: the most a surface of genus 3 can have.',
  fff: 'A pair of pants whose three legs flare out.',
};
/** Something more that can be said of this one, or ''. */
export function noteOf(sig) {
  const p = partsOf(sig);
  let known = KNOWN[keyOf(p)] || '';
  // (2q∞ with q above 3: a Hecke group. Its q = 3 is the modular group, which has its own words.)
  if (!known && !p.H && !p.mirrors.length && !p.F && p.orders.length === 3 && p.cusps === 1 && p.cones.includes(2) && p.cones.some((q) => q > 3)) known = 'The hyperbolic plane folded up by a Hecke group, a cousin of the modular group PSL(2, ℤ), whose surface is 23∞.';
  // (a sphere with three cone points or cusps: two copies of one triangle)
  if (!p.H && !p.mirrors.length && !p.F && p.orders.length === 3) {
    const angle = (q) => (q === Infinity ? '0' : 'π/' + q), ideal = p.cusps === 3 ? 'ideal ' : '';
    const tri = `Two copies of the ${ideal}triangle with angles ${list(p.orders.map(angle))}, sewn together along their edges.`;
    return known ? tri + ' ' + known : tri;
  }
  return known;
}

/**
 * Whose names stand in the pictures: the features (model.js, featuresOf) by kind, each group with what it is.
 * [{ names: [{ name, color }], what }]
 */
export function legendOf(feats) {
  const out = [], of = (kind) => feats.filter((x) => x.kind === kind).map((x) => ({ name: x.name, color: x.color }));
  const add = (kind, one, many) => { const names = of(kind); if (names.length) out.push({ names, what: names.length === 1 ? one : many }); };
  add('cone', 'the cone point', 'the cone points');
  add('cusp', 'the cusp', 'the cusps');
  { const names = of('port'); if (names.length) out.push({ names, what: names.length === 2 ? 'the two ends of the handle, which is open at its waist' : 'the two ends of each handle, which is open at its waist' }); }
  add('funnel', 'the open funnel', 'the open funnels');
  add('mirror', 'the mirror', 'the mirrors');
  add('crown', 'the crown', 'the crowns');
  return out;
}

/** All of it: { name, geometry, parting, note }, each a sentence or two ('' where there is nothing to say). */
export function describe(sig) {
  return { name: nameOf(sig), geometry: geometryOf(sig), parting: partingOf(sig).text, note: noteOf(sig) };
}
