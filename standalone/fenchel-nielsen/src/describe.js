// describe.js — a surface in a few plain words: what it is, how large it is, how it comes apart.
//
// His ask, Thu 3 Dec 2026: "Add an extra way for user to be able to get extra information about that orbifold, some
// short human readable description." The page shows this under the ⓘ beside the tabs. Everything here is read off the
// signature alone ({ orders, handles, mirrors, funnels }, as parseSignature and sigOf give it): no shape, no cuts.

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
const fracPi = ([n, d]) => `${n === 1 ? '' : n}π${d === 1 ? '' : '/' + d}`;

/** Flat or hyperbolic, the Euler characteristic and the area. */
export function geometryOf(sig) {
  const p = partsOf(sig);
  if (flatOf(p)) return 'Flat: Euler characteristic 0. Its pattern fills the plane.';
  if (p.F) return `Hyperbolic, of infinite area: beyond ${p.F === 1 ? 'its cuff the funnel' : 'their cuffs the funnels'} widen${p.F === 1 ? 's' : ''} for ever.`;
  const [n, d] = deficitOf(sig), g = gcd(2 * n, d);
  return `Hyperbolic: Euler characteristic −${frac([n, d])}, area ${fracPi([(2 * n) / g, d / g])}.`;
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
const KNOWN = {
  2222: 'Known as the pillowcase: in its plainest shape, two copies of a rectangle sewn together along their edges.',
  '23∞': 'The modular surface: the hyperbolic plane folded up by PSL(2, ℤ).',
  237: 'No hyperbolic surface without mirrors is smaller (Hurwitz).',
  '∞∞∞': 'The sphere with three punctures.',
  '∞∞∞∞': 'The sphere with four punctures.',
  'o∞': 'The torus with one puncture.',
  222222: 'Every closed surface of genus 2 folds onto one of these, two to one, by a half-turn about six points.',
  oo: 'A half-turn about six of its points folds it, two to one, onto a sphere with six cone points of order 2: 222222.',
  fff: 'A pair of pants whose three legs flare out.',
};
/** Something more that can be said of this one, or ''. */
export function noteOf(sig) {
  const p = partsOf(sig), known = KNOWN[keyOf(p)] || '';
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
