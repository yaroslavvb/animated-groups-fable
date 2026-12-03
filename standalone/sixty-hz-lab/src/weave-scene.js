// weave-scene.js — the Weave of the Fenchel–Nielsen page on 2222 (the pillow), as the lab's second picture.
//
// His words (Wed 2 Dec 2026), with a link to the Weave on 2222: "if I scroll fast, I just see unpleasant flickering,
// I'm guessing it's due to 60 hz stuff".
//
// The print is the page's own: its classes, their widths and their colours are asked of the page's modules
// (weave.js, weaving.js, flat.js), which are imported as they are. In the plane a class is a family of parallel
// lines a fixed step apart, so the whole print is a short list of families, and the lab's shader can draw it at any
// place and at any moment of a frame (the page itself fills paths on a 2D canvas, once a frame). What the page draws
// besides is kept: the dark edge under each band (1.34 of its width and a little), the cone points as dots, the
// ground. The names beside four of the dots are left out: they are not part of the pattern.

import { weave, linesOf, bandOf } from '../../fenchel-nielsen/src/weave.js';
import { groupsOf } from '../../fenchel-nielsen/src/weaving.js';
import { defaultFlat, modelOf, sceneFlat, move } from '../../fenchel-nielsen/src/flat.js';
import { COLORS } from '../../fenchel-nielsen/src/model.js';

const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
// as disc.js: the ground, the ink of the dots, the dark that a band's edge is mixed with (0.62 of it)
const GROUND = '#f3faf8', INK = '#22222a', EDGE = '#1d1d24', EDGE_MIX = 0.62, RIM = 1.34, RIM_PX = 0.55;
const WEAVE_OPTS = { W0: 0.055 };                    // page.js WEAVE

/**
 * The Weave of 2222 with the cut's Length `len` and Twist `tw` (the page's default, and his link: 2 and 0).
 * Returns { kind: 'plane', ground, families, rim, dots, lattice, unit(S), ... }:
 *   families the classes in sight, the lowest group first: { n: [nx, ny], step, half, rgb, last } — the lines
 *            n . q = j step (all j), each a band of half-width `half` (model units); `last`: its group (one colour:
 *            the dark of its bands' edges under all of them, then the bands) ends with it
 *   rim      the dark edge under a band: `times` its half-width and `px` css pixels more, the band's colour mixed
 *            with `rgb` by `share`
 *   dots     { color, r(unitPx) }: a dot at every point of `lattice`
 *   lattice  [e1x, e1y, e2x, e2y]: the cone points (the print repeats under these two shifts)
 *   unit(S)  css pixels to one unit of the model in a pane S css pixels across (the page's own scale)
 */
export function buildWeave({ len = 2, tw = 0 } = {}) {
  const st = defaultFlat();
  st.len = len; st.tw = tw; st.view = move(0, 0);
  const model = { kind: 'E', st };
  const W = weave(model, null, WEAVE_OPTS), m = modelOf(st);
  // the colours: by what a class parts, as the page tells them (weaving.js), from the lines near the middle
  const R = 6, lines = linesOf(model, W, null, R), raw = sceneFlat(st, R);
  const memo = new Map(), pts = raw.cones.map((c) => ({ f: c.f, p: c.p }));
  const groups = groupsOf(W, lines, bandOf, pts, 4, memo, { colors: COLORS.slice(0, 4) });
  const families = [];
  for (const g of groups) {
    const mine = [];
    W.classes.forEach((c, k) => {
      const half = bandOf(W, k).half;
      if (!(half > 0) || memo.get(c.key) !== g.color) return;
      const ux = c.v[0] / c.len, uy = c.v[1] / c.len;
      mine.push({ key: c.key, n: [-uy, ux], step: W.D / (2 * c.len), half, len: c.len, color: g.color, rgb: hex(g.color), last: false });
    });
    if (mine.length) mine[mine.length - 1].last = true;
    families.push(...mine);
  }
  return {
    kind: 'plane', key: 'weave', ground: hex(GROUND), families,
    rim: { times: RIM, px: RIM_PX, rgb: hex(EDGE), share: EDGE_MIX },
    dots: { color: hex(INK), r: (unitPx) => Math.max(0.7, Math.min(4.2, 0.045 * unitPx)) },
    lattice: [m.v1[0] / 2, m.v1[1] / 2, m.v2[0] / 2, m.v2[1] / 2],
    // the page: the disc's radius is 0.94 of half the pane, and the plane's unit is that over 2.35
    unit: (S) => (0.94 * (S / 2)) / 2.35,
    /** The print repeats every this many model units along the unit direction d (the least over its families). */
    periodAlong(d) {
      let best = Infinity;
      for (const f of families) { const a = Math.abs(f.n[0] * d[0] + f.n[1] * d[1]); if (a > 0.05) best = Math.min(best, f.step / a); }
      return best;
    },
  };
}
