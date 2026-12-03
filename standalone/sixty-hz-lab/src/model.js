// model.js — the pattern the lab moves: Two features, two handles' own model, built by that page's own code.
//
// Nothing of the page is copied here. buildPatternModel (handles.js) gives the tile, the group and what is drawn in
// it, as the page's Pattern pane gets them; the few lines below are what the pane (pattern-ext.js set / firstView /
// recentre) does before it hands a model to the WebGL renderer.

import {
  FAMILIES, GH, buildPatternModel, defaultCommas, psuI, psuInv, psuMul, psuApplyDisc, so21ToPSU,
} from '../../two-features-two-handles/src/handles.js';
import { locateTilePSU, smoothClosedPath } from '../../two-features-two-handles/src/pattern-ext.js';
import { design } from '../../classification-of-surfaces/src/sym/motifs.js';
import { designIdeal, domainAreaH, isIdealPt } from '../../two-features-two-handles/src/ideal.js';

const INK = [0.08, 0.09, 0.12];

/** The families the lab offers: hyperbolic, with one isolating cut, drawn by the page's WebGL renderer. */
export const SCENES = ['3333', '2223', '333*', '333*3', '333x', 'o33'].filter((k) => FAMILIES[k] && FAMILIES[k].kind === 'H');
export const sceneLabel = (k) => (FAMILIES[k] ? FAMILIES[k].label : k);

/** A family at its default numbers (page.js makeDefaultState). */
export function defaultState(k) {
  const fam = FAMILIES[k] || FAMILIES['3333'];
  const perm = fam.defaultM.split('').map(Number);
  return {
    k: fam.k, perm, orders: perm.map((c) => fam.baseOrders[c]), L: fam.defaultL, tw: fam.defaultTw,
    b: fam.defaultB ?? 0, tau: fam.defaultTau ?? 0, thetas: defaultCommas(fam.k).map((sp) => (sp ? sp.theta : 0)),
  };
}

/**
 * look 'page':  the pattern as the page opens it (print, tree, cut, marks).
 * look 'lines': the same tiling as bare line art: every tile's edges in dark ink, `width` CSS px wide, nothing else.
 *               Thin dark lines on a light ground are the hardest thing to move at 60 Hz.
 */
export function buildScene(k, { look = 'page', width = 1.6 } = {}) {
  const model = buildPatternModel(defaultState(k), { dark: false });
  if (look === 'lines') {
    const { D, A } = model;
    const lines = [];
    for (let i = 0; i < D.n; i++) {
      const a = D.verts[i], b = D.verts[(i + 1) % D.n];
      if ((D.ideal && (D.ideal[i] || D.ideal[(i + 1) % D.n])) || isIdealPt(a) || isIdealPt(b)) continue;
      const e = D.edges[i];
      if (!e.mirror && e.to < i) continue;                 // a glued pair of edges is one line of the pattern
      lines.push({ a, b, color: INK, width, alpha: 1, steps: 6 });
    }
    model.lines = lines;
    model.design = () => [];
    model.marks = null;
    model.A = Object.assign(Object.create(Object.getPrototypeOf(A)), A, { classes: [], glides: [] });
  }
  return model;
}

/** What pattern-ext.js set() works out before gl.setModel: the print's outlines, their middles and reach, the tile's area. */
export function glOptions(model) {
  const { D, A } = model, G = D.G;
  const area = D.hasIdeal ? domainAreaH(D, A) : (D.n ? Math.abs(G.area(D.verts)) || 1 : 1);
  const des = (model.design || (D.hasIdeal ? designIdeal : design))(D);
  const desAt = des.map((sh) => {
    if (!sh.pts || !sh.pts.length) return D.at;
    const s = [0, 0, 0];
    for (const p of sh.pts) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; }
    return G.norm(s);
  });
  const desRad = des.map((sh, i) => (sh.pts && sh.pts.length ? Math.max(...sh.pts.map((p) => G.dist(desAt[i], p))) : 0));
  return { des, desAt, desRad, area, smoothClosedPath, locateTile: locateTilePSU };
}

/** How the page opens a model (pattern-ext.js firstView), as a spinor. */
export function firstView(model) {
  const G = model.D.G;
  const V = model.firstV ? G.fix(model.firstV, 1) : G.translate(model.center || model.D.at, G.origin);
  return so21ToPSU(V, false);
}

/** Keep the tile under the middle of the view the model's own tile (pattern-ext.js recentre): the picture does not change. */
export function recentre(model, vPsu) {
  const focus = psuApplyDisc(psuInv(vPsu), [0, 0]);
  const { g } = locateTilePSU(model.D, model.A, focus);
  if (Math.abs(g[0] - 1) < 1e-12 && !g[4] && Math.hypot(g[1], g[2], g[3]) < 1e-12) return vPsu;
  return psuMul(vPsu, g);
}

export { GH, psuI, psuInv, psuMul, psuApplyDisc };
