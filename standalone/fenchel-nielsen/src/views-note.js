// views-note.js — what each view of the pattern shows, in plain words: the note of the question mark under the picture.
//
// His note, Sun 6 Dec 2026, 22:54, on his iPad: "Maybe add a question mark to the UI, which tells me more about ...
// I basically wanna know about the different views. So put the question mark in the UI somewhere so that I can learn
// what the views are. 'Cause right now for wallpaper groups, there is now three different views, and I'm not sure
// what they are."
//
// The key at the top goes from one view to the next, and what a view is was said in that key's tooltip only, which a
// touch screen never shows. The note lists the views of the surface on the page, in the key's order: each with the
// key's own drawing of it, its name, and what it shows. A row is a key too: it puts that view in front.
//
// (He took a "?" that explained how to use the PAGE away on 3 Dec; this one is asked for by name, and says what the
// pictures are.)
//
// Pure: the page hands in the views its surface has and draws the rows.

/** What each view shows. By the family of the surface (H hyperbolic, S a sphere, and the three flat kinds), then by
 *  the view's id as the page writes it in an address (chart=...). Each says what the picture is, what is true in it
 *  (angles, lengths, straight lines), where the far distance went, and what moves where that is not the pattern
 *  sliding. No gesture is named: in the two ink prints a drag paints until the pencil is put down. */
export const VIEW_SAYS = {
  H: {
    disc: 'The whole hyperbolic plane inside a disc. Angles are true. Things are drawn smaller toward the rim, which is infinitely far away, and a straight line is an arc that meets the rim squarely.',
    uhp: 'The same plane opened out above a line, which is its rim. Angles are true. One point of the rim is sent straight up, out of sight: the lines toward it stand upright, and a slide along them is a plain zoom.',
    klein: 'The plane in a disc again, with every straight line drawn straight. Angles are not true: toward the rim things are squashed.',
  },
  S: {
    globe: 'The sphere as a ball seen from outside: the near half of it is in sight, and the ball can be turned.',
    stereo: 'The whole sphere laid flat from one of its points, which goes off to infinity. Angles are true and circles stay circles; things are drawn larger away from the middle.',
    peirce: 'The whole sphere unfolded into a square, and the squares fit together over the plane: a slide goes from one copy into the next. Angles are true except at four points of the square.',
  },
  wallpaper: {
    plane: 'The pattern as it lies in the plane: lengths and angles are true.',
    proj: 'The whole plane pressed into a disc: the far distance is the rim. Straight lines become arcs that end at opposite points of the rim. Things are drawn smaller toward the rim, and angles are not true.',
    riemann: 'The whole plane wrapped onto a ball, the far distance gathered into one point of it. Angles are true on the ball, and the ball can be turned.',
  },
  frieze: {
    ring: 'The strip bent round until it closes on itself. Angles are true; the inner edge is drawn smaller than the outer.',
    plane: 'The strip as it lies in the plane: lengths and angles are true.',
  },
  rosette: {
    plane: 'The rosette as it lies in the plane: lengths and angles are true.',
    logpolar: 'The rosette unrolled about its point: across is the angle round the point, up is the distance from it, by its logarithm. A turn becomes a slide across and a zoom a slide up; angles are true.',
    riemann: 'The whole plane wrapped onto a ball, the far distance gathered into one point of it. Angles are true on the ball, and the ball can be turned.',
  },
};

const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

/** The family a surface's views go by: 'H', 'S', or the flat kind ('wallpaper', 'frieze', 'rosette'); null where
 *  the page shows no pattern (a bad orbifold). kind: the model's kind; sub: the flat kind, as euclidSubtype says. */
export const viewFamily = (kind, sub = null) => (kind === 'H' || kind === 'S' ? kind : kind === 'E' ? (sub || 'wallpaper') : null);

/**
 * The note's rows for a surface: [{ id, name, says, now }] in the key's order.
 *   family   as viewFamily gives it
 *   ids      the surface's views, in the order the key goes through them
 *   nameOf   id -> the view's name, as the key says it
 *   now      the view in front
 */
export function viewRows(family, ids, nameOf, now) {
  const says = VIEW_SAYS[family] || {};
  return ids.filter((id) => typeof says[id] === 'string').map((id) => ({ id, name: nameOf(id), says: says[id], now: id === now }));
}

/** The note's first line: how many views the pattern has on this surface. */
export const viewsHead = (n) => `${COUNT[n] || String(n)} ${n === 1 ? 'view' : 'views'} of the pattern`;
