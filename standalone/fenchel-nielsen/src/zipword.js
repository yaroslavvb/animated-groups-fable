// zipword.js — the surface as ONE patch: a polygon whose edges are zipped together in pairs.
//
// His ask, Thu 3 Dec 2026: "under "Surface", add an option launch interactive visualization to see how this surface is
// constructed using patches. IE, this visualization -- [Classification of Surfaces, Zip it up], have a simple
// forward/backward navigation that lets me go forward or backward in the zipping/unzipping process."
//
// The patch is the tile that Classification of Surfaces outlines for a signature (its Symmetries tab), with the
// page's own names on its edges. Round the polygon, in the order of the features:
//     P P-          a cone point or a cusp: two edges that meet at a corner, and the corner is the point itself
//     a b a- b-     a handle: zip a and a tube is left with two open ends, zip b and the ends meet at the waist
//     h m! h-       a mirror, an open funnel or a crown: a seam h out to a rim that is zipped to nothing (m!, once
//                   for each stretch between two corners of a crown)
// A trailing "-" turns an edge's arrow and a trailing "!" marks a free edge: the grammar of zipper/engine.js
// (fromWords) in Classification of Surfaces, whose engine and motion draw it. Pure: read off the features alone.

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const word = (n) => (n >= 0 && n < WORDS.length ? WORDS[n] : String(n));
const orderSym = (o) => (o === Infinity ? '∞' : Number.isFinite(o) ? (o >= 10 ? '(' + o + ')' : String(o)) : '');
const GREY = '#6b6b75';

/**
 * patchOf(feats) -> { words, tokens, zips, order, edges, free }
 *   feats    the features of the surface, as model.js lists them (featuresOf): { kind, name, color, o, orders }
 *   words    [one string]: the polygon, for fromWords
 *   tokens   the same, token by token
 *   zips     Map(id -> { id, kind, label, color, feat, mate, ends, order, index, of })
 *              kind   'cone' | 'cusp' | 'seam' (out to a mirror, a funnel or a crown) | 'cross' (crosscap) | 'tube' (a handle's a) | 'waist' (its b) | 'sphere'
 *              label, feat   the name of the feature it makes (the picture shows no names: a pair is told by its colour)
 *              order         a cone point's order;   index, of   a point's number among the points, and how many there are
 *   order    the ids in the order they are zipped: the points, then the seams, then crosscaps, then each handle's a and b
 *   edges    how many edges the polygon has; free: how many of them are zipped to nothing
 *   parts    the stretch of the polygon each feature has, in order round it (zippieces.js cuts the patch there):
 *              { type: 'point' | 'handle' | 'cross' | 'rim' | 'sphere', kind, t0, e, sym, color }: its e edges begin at token t0; sym is
 *              how the signature writes it (3, ∞, (13), o, ×, ∗, f, ∗23)
 */
export function patchOf(feats) {
  const list = Array.isArray(feats) ? feats : [];
  const tokens = [], zips = new Map(), points = [], seams = [], crossIds = [], handles = [], parts = [];
  let free = 0;
  const cones = list.filter((x) => x && (x.kind === 'cone' || x.kind === 'cusp'));
  const ports = list.filter((x) => x && x.kind === 'port');
  const crosses = list.filter((x) => x && x.kind === 'cross');
  const rims = list.filter((x) => x && (x.kind === 'mirror' || x.kind === 'funnel' || x.kind === 'crown' || x.kind === 'open' || x.kind === 'end')).slice();
  const corners = list.filter((x) => x && (x.kind === 'corner' || x.kind === 'halfFunnel'));
  // Pure mirror plate (only corners/half-funnels, no cones/handles/crosscaps/other rims): already one open flat disc
  if (corners.length && !rims.length && !cones.length && !ports.length && !crosses.length) {
    const stretches = Math.max(3, corners.length);
    for (let s = 0; s < stretches; s++) { tokens.push('m' + (s + 1) + '!'); free++; }
    parts.push({ type: 'rim', kind: 'plate', t0: 0, e: stretches, sym: '∗' + corners.map((c) => (c.kind === 'halfFunnel' ? '|' : orderSym(c.order))).join(''), color: corners[0].color || GREY });
    return { words: [tokens.join(' ')], tokens, zips, order: [], edges: tokens.length, free, parts };
  }
  // Plate with interior cone(s) / other features and individual corner entries (without an explicit crown feature)
  if (corners.length && !rims.some((r) => r.kind === 'crown')) {
    rims.push({
      kind: 'crown',
      orders: corners.map((c) => (c.kind === 'halfFunnel' ? Infinity : (c.order ?? 2))),
      name: '∗' + corners.map((c) => (c.kind === 'halfFunnel' ? '|' : orderSym(c.order))).join(''),
      color: corners[0].color || GREY,
    });
  }
  // (ids are plain letters and digits, so that the same word opens in Classification of Surfaces from an address)
  cones.forEach((x, i) => {
    const id = i < 26 ? 'PQRSTUVWXYZABCDEFGHIJKLMNO'[i] : 'p' + i;
    parts.push({ type: 'point', kind: x.kind, t0: tokens.length, e: 2, sym: x.kind === 'cusp' ? '∞' : orderSym(x.order), color: x.color || GREY });
    tokens.push(id, id + '-');
    zips.set(id, { id, kind: x.kind, label: x.name || id, color: x.color || GREY, feat: x.name || id, order: x.order, index: i, of: cones.length });
    points.push(id);
  });
  const H = new Set(ports.map((x) => x.o)).size;
  [...new Set(ports.map((x) => x.o))].sort((a, b) => a - b).forEach((o, j) => {
    const two = ports.filter((x) => x.o === o), n = H > 1 ? String(j + 1) : '', a = 'a' + n, b = 'b' + n;
    parts.push({ type: 'handle', kind: 'handle', t0: tokens.length, e: 4, sym: two[0] && two[0].name ? String(two[0].name).replace(/[⁺⁻]$/, '') : 'o', color: two[0] ? two[0].color : GREY });
    tokens.push(a, b, a + '-', b + '-');
    zips.set(a, { id: a, kind: 'tube', label: a, color: two[0] ? two[0].color : GREY, feat: 'o', mate: b, ends: two.map((x) => x.name) });
    zips.set(b, { id: b, kind: 'waist', label: b, color: two[1] ? two[1].color : GREY, feat: 'o', mate: a, ends: two.map((x) => x.name) });
    handles.push(a, b);
  });
  crosses.forEach((x, j) => {
    const n = crosses.length > 1 ? String(j + 1) : '', id = 'x' + n;
    parts.push({ type: 'cross', kind: 'cross', t0: tokens.length, e: 2, sym: x.name || '×', color: x.color || GREY });
    tokens.push(id, id);
    zips.set(id, { id, kind: 'cross', label: x.name || '×', color: x.color || GREY, feat: x.name || '×' });
    crossIds.push(id);
  });
  rims.forEach((x, k) => {
    const n = rims.length > 1 ? String(k + 1) : '', h = 'h' + n, stretches = x.kind === 'crown' ? Math.max(1, (x.orders || []).length) : 1;
    const rimKind = x.kind === 'open' || x.kind === 'end' ? 'funnel' : x.kind;
    parts.push({ type: 'rim', kind: rimKind, t0: tokens.length, e: 2 + stretches, sym: x.name || (rimKind === 'funnel' ? 'f' : '∗'), color: x.color || GREY });
    tokens.push(h);
    for (let s = 0; s < stretches; s++) { tokens.push('m' + n + (stretches > 1 ? 'x' + (s + 1) : '') + '!'); free++; }
    tokens.push(h + '-');
    zips.set(h, { id: h, kind: 'seam', label: h, color: x.color || GREY, feat: x.name || (rimKind === 'funnel' ? 'f' : '∗'), rim: rimKind, stretches });
    seams.push(h);
  });
  // Bare sphere '1' (no features at all): a two-edge digon zipped into a closed sphere
  if (!tokens.length) {
    parts.push({ type: 'sphere', kind: 'sphere', t0: 0, e: 2, sym: '1', color: GREY });
    tokens.push('s', 's-');
    zips.set('s', { id: 's', kind: 'sphere', label: '1', color: GREY, feat: '1' });
    points.push('s');
  }
  return { words: [tokens.join(' ')], tokens, zips, order: [...points, ...seams, ...crossIds, ...handles], edges: tokens.length, free, parts };
}

/** The address of the same patch in Classification of Surfaces, Zip it up (its viewer takes letters, digits and _ . = % & / - only). */
export function linkOf(patch, base = 'https://spacesheep.dev/@yaroslavvb/classification-of-surfaces') {
  return base + '#prove&k=tile&w=' + (patch && patch.words ? patch.words : []).map((w) => encodeURIComponent(w).replace(/!/g, '%21')).join('%7C');
}

/**
 * What the patch is, before any of its own pairs is zipped. joined: it has just been put together from its pieces
 * (zippieces.js), and what was said of them stands before this: then it is short.
 */
export function sayStart(patch, joined = false) {
  if (!patch) return 'Nothing to zip here.';
  const n = patch.edges || 0, pairs = patch.order ? patch.order.length : 0;
  if (!pairs) return patch.free ? 'One flat disc, its mirror edges open all round: nothing to zip here.' : 'Nothing to zip here.';
  if (joined) return `Now it is one patch, a polygon with ${word(n)} edges, to zip pair by pair. The bold pair is next.`;
  const rest = patch.free ? (patch.free === 1 ? 'The edge without an arrow stays open. The others' : `The ${word(patch.free)} edges without an arrow stay open. The others`) : 'They';
  return `One patch: a polygon with ${word(n)} edges. ${rest} go in ${pairs === 1 ? 'one pair' : word(pairs) + ' pairs'}, two of a colour, and each pair is zipped together, tail to tail and head to head. The bold pair is next.`;
}

/** What a zip makes, in a few words (what its button says to a screen reader). */
export function whatOf(z) {
  if (!z) return '';
  if (z.kind === 'cone') return `a cone point of order ${z.order}`;
  if (z.kind === 'cusp') return 'a cusp';
  if (z.kind === 'cross') return 'a crosscap';
  if (z.kind === 'sphere') return 'the seam that closes the sphere';
  if (z.kind === 'seam') return z.rim === 'funnel' ? 'the seam to an open funnel' : z.rim === 'crown' ? 'the seam to a crown' : 'the seam to a mirror';
  return z.kind === 'tube' ? 'the first pair of a handle' : 'the second pair of a handle';
}

/**
 * What a zip does, in a sentence or two. z: the zip (patchOf); first: the patch is flat before it (it is blown up
 * into a ball first).
 */
export function sayZip(z, first = false) {
  if (!z) return '';
  const up = first ? 'First the patch is blown up into a ball with a hole, its edges round the rim. ' : '';
  if (z.kind === 'cone') return `${up}Two edges that meet at a corner are zipped. The seam ends at that corner: a cone point of order ${z.order}.`;
  if (z.kind === 'cusp') return `${up}Two edges that meet at a corner are zipped. The seam ends at that corner: a cusp, a point infinitely far off.`;
  if (z.kind === 'cross') return `${up}Two edges with matching arrows are zipped crosswise, each point to the opposite one: a crosscap.`;
  if (z.kind === 'sphere') return `${up}The two edges are zipped together, closing the ball into a sphere.`;
  if (z.kind === 'seam') {
    const what = z.rim === 'funnel' ? 'it is the open funnel, where the surface flares out' : z.rim === 'crown' ? `its rim is the crown, a mirror with ${z.stretches === 1 ? 'a corner' : word(z.stretches) + ' corners'}` : 'its rim is the mirror';
    return `${up}Two edges are zipped into a seam. The hole at its end stays open: ${what}.`;
  }
  if (z.kind === 'tube') return `${up}Two edges are zipped. Two holes are left, each with one edge of the next pair on its rim: the two ends of a handle.`;
  return `${up}The two holes grow tubes that meet: the handle. Where they meet is its waist.`;
}

/** Once nothing is left to zip. name: the surface in words (describe.js, nameOf): its first sentence is said. */
export function sayDone(patch, name = '') {
  const head = String(name || '').split(/(?<=\.)\s+/)[0] || '';
  return `Nothing is left to zip. ${head}`.trim();
}

/** What the engine's counts of a finished surface must be for these features: { o, star, x } (handles, holes, crosscaps). */
export function countsFor(feats) {
  const list = Array.isArray(feats) ? feats : [];
  const rims = list.filter((x) => x && (x.kind === 'mirror' || x.kind === 'funnel' || x.kind === 'crown' || x.kind === 'open' || x.kind === 'end')).length;
  const hasCornerOnly = !rims && list.some((x) => x && (x.kind === 'corner' || x.kind === 'halfFunnel'));
  return {
    o: new Set(list.filter((x) => x && x.kind === 'port').map((x) => x.o)).size,
    star: rims + (hasCornerOnly ? 1 : 0),
    x: list.filter((x) => x && x.kind === 'cross').length,
  };
}
