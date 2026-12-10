// views-note.js — Short chart/view descriptions for the pattern view selector popover.

/** What each view shows, in one or two lines. By the family of the surface (H hyperbolic, S a sphere, and the three
 *  flat kinds), then by the view's id as the page writes it in an address (chart=...). No gesture is named: in the
 *  two ink prints a drag paints until the pencil is put down. */
export const SAYS_MOST = 80;
export const VIEW_SAYS = {
  H: {
    disc: 'The hyperbolic plane in a disc. Angles are true; the rim is infinitely far.',
    uhp: 'The same plane above a line, which is its rim. Angles are true.',
    klein: 'The plane in a disc, every straight line drawn straight. Angles are not true.',
  },
  S: {
    globe: 'The sphere as a ball seen from outside: the near half of it is in sight.',
    stereo: 'The whole sphere laid flat from one of its points. Angles are true.',
    peirce: 'The whole sphere unfolded into a square, which repeats over the plane.',
  },
  wallpaper: {
    plane: 'The pattern as it lies in the plane: lengths and angles are true.',
    proj: 'The whole plane pressed into a disc: the far distance is the rim.',
    riemann: 'The whole plane wrapped onto a ball, the far distance gathered into one point.',
  },
  frieze: {
    ring: 'The strip bent round until it closes on itself. Angles are true.',
    plane: 'The strip as it lies in the plane: lengths and angles are true.',
  },
  rosette: {
    plane: 'The rosette as it lies in the plane: lengths and angles are true.',
    logpolar: 'The rosette unrolled about its point: a turn slides it across, a zoom up.',
    riemann: 'The whole plane wrapped onto a ball, the far distance gathered into one point.',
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
