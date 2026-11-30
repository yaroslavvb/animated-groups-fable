// chainmail-layer.js — the Voronoi chainmail drawn over the Pattern pane: a 2D canvas of its own, lying over the
// shared pane's two canvases (which go on working underneath: the slide of the pattern, its view), opaque where the
// pane draws. The look is PQRS weaves' "Voronoi Chainmail" on its parchment palette (docs/pqrs-weaves/
// weave-renderer.mjs, the layered mode): a pale floor; under everything the cells' own rims, thin and pale; the collars
// tier by tier, S lowest and P on top, each a soft shadow, a dark edge, its colour and a light middle line; then the
// cone points themselves in their colour and their own shape (P a disc, Q a square, R a diamond, S a triangle),
// EMBOSSED in the collars' own style (his ask, Sun 29 Nov 2026: "add a slight three-dimensional embossing to the
// markers of the orbifold centers. To match the style of the braids"): the collars' soft shadow down and to the right,
// their dark edge, the colour, and a bevel inside the edge, light on the upper left and dark on the lower right.
//
//   const layer = createChainmailLayer(canvas);
//   layer.draw({ kind, chain, V, cx, cy, R, dark })
//       chain        chainmail.js chainmailOf(state), or chainmailOf(state, { link: true }): INTERLINKED, the two
//                    collars of each pillow of the cut linked (each goes under, then over, its mate), the pillow of P
//                    lying over the other one
//       V            the view: the motion (row-major 9) from the engine's pair frame of that state to the pane's
//                    view frame, as the shared pane's getView().V has it
//       cx, cy, R    the pane's own layout in css px: the middle of the view and what a unit of the view is (the
//                    disc's radius; a unit of the plane)
//       fixed        (the "fix" box; fixed.js liftChain) [{ kind: 'ring' | 'piece', f, pieces, edges? }]: curves of the
//                    pair frame drawn IN PLACE OF the collars, each under every motion of the pattern in sight
//                    (chain.tiles; on the hyperbolic plane cut tile by tile first, chain.pieces), in the order
//                    given; the cone points' marks are the present state's
//   layer.clear()    nothing drawn, the canvas see-through
//   layer.stats      { copies, drawn, pieces, ms } of the last draw (pieces: the over-pieces of an interlinked one)
//
// A ribbon is as wide as the pattern is large where its collar lies (the disc thins toward its rim), 5 to 14 px at
// the middle of the pane, in step with the pane's size (ribbonPx; till the pane had its full-screen button the widest
// was 9 px, which is what a disc of 530 px takes: over the whole screen the collars looked thin).

export const CHAIN_PALETTE = {
  light: {
    floor: '#f1ede2', rim: '#7a776d', ink: '#1a1a1f', edge: '#1c1b18', cell: '#c5bfb1', halo: '#ffffff',
    cones: ['#0072B2', '#D55E00', '#009E73', '#882E72'], shadow: 'rgba(18, 16, 12, 0.24)', light: 'rgba(255, 255, 255, 0.30)',
    lit: 'rgba(255, 255, 255, 0.58)', shade: 'rgba(0, 0, 0, 0.30)',
  },
  dark: {
    floor: '#1a1d24', rim: '#6f6c64', ink: '#ece8dc', edge: '#0a0b0e', cell: '#373c4a', halo: '#14161c',
    cones: ['#3897d3', '#e67e22', '#2fb38e', '#b55ea0'], shadow: 'rgba(0, 0, 0, 0.56)', light: 'rgba(255, 255, 255, 0.22)',
    lit: 'rgba(255, 255, 255, 0.46)', shade: 'rgba(0, 0, 0, 0.42)',
  },
};
/**
 * The four marks' shapes, in units of a mark's half size (y up, counter-clockwise): P a disc (its radius), Q a square,
 * R a lozenge, S a triangle (their corners). One place for the chainmail's marks, the page's symbols and the round
 * sphere's studs (symbols.js). The lozenge is narrower than it is tall (it was a square on its corner till the studs
 * came, Sun 29 Nov 2026): lying on a sphere, seen from any side, a square on its corner IS a square.
 */
export const MARK_DISC = 0.92;
export const MARK_CORNERS = [null, [[-0.84, -0.84], [0.84, -0.84], [0.84, 0.84], [-0.84, 0.84]], [[0, -1.32], [0.88, 0], [0, 1.32], [-0.88, 0]], [[0, 1.18], [-1.022, -0.59], [1.022, -0.59]]];
/** The cone points' colours as [r, g, b] in 0..1 (P, Q, R, S), for the Surface pane. */
/** A see-through colour laid over an opaque one, as one opaque colour: 'rgba(r, g, b, a)' over '#rrggbb'. */
const laidOver = (rgba, hex) => {
  const v = rgba.slice(rgba.indexOf('(') + 1, rgba.indexOf(')')).split(',').map(Number), a = Number.isFinite(v[3]) ? v[3] : 1;
  return `rgb(${[1, 3, 5].map((i, k) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - a) + v[k] * a)).join(', ')})`;
};
// A ribbon's light middle line, as an opaque colour: the palette's `light` over the ribbon's own colour. It is the
// same line to the eye, and two stretches of one ribbon that overlap where they meet (a held curve is drawn stretch
// by stretch) show no brighter spot there.
const GLINT = { light: CHAIN_PALETTE.light.cones.map((c) => laidOver(CHAIN_PALETTE.light.light, c)), dark: CHAIN_PALETTE.dark.cones.map((c) => laidOver(CHAIN_PALETTE.dark.light, c)) };
export const CONE_RGB = CHAIN_PALETTE.light.cones.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
export const FLOOR_RGB = [1, 3, 5].map((i) => parseInt(CHAIN_PALETTE.light.floor.slice(i, i + 2), 16) / 255);

const TAU = 2 * Math.PI;
// In the disc a held curve is laid as strips, not stroked: a step of a strip is STRIP_STEP_PX long or more (where
// the curve's own points are farther apart), and the curve is taken in stretches no longer than CHUNK (a distance of
// the pattern), each drawn or left out as a whole
const STRIP_STEP_PX = 2.5, CHUNK = 0.5;
const RING_LAYERS = [0, 1, 2, 3], BODY_LAYERS = [2, 3], EDGE_LAYERS = [1];
const SX = [], SY = [], SW = [], NX = [], NY = [], LX = [], LY = [], RX = [], RY = [];          // (a part's points on the screen, its widths and normals there, its two sides)
const W_MIN = 0.4;                      // a ribbon thinner than this (css px) is not drawn: its collar is a speck by the rim
const FINE_PX = 30;                     // a collar reaching this far on the screen (css px) is drawn as its smooth curve
// INTERLINKED: a collar this large already is drawn as its smooth curve, because the pieces that lie over its mates
// are stretches of that curve. (With the 30 px above, a phone's pane of 170 px drew no piece at all on 2223 at
// Length 1.925, whose collars reach 29 px there: its rings lay on one another, linked nowhere. tools/check.mjs
// "linked crossings" found it, Sun 29 Nov 2026.)
const FINE_LINKED_PX = 9;
const MARK = 0.76;                      // a cone point's mark: its half size, as a share of its collar's ribbon width
const MARK_STUD = 3;                    // a mark this large (css px) or larger is an embossed stud; a smaller one is flat
const BEVEL = 0.27;                     // the bevel's width at its widest, as a share of the mark's half size
/** The light comes from the upper left, as the collars' shadow says (it falls 0.9 right, 1.4 down). */
const LIGHT = [0.54, 0.84];
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
/** The widest a ribbon is drawn, in css px, on a pane whose unit is R px. */
export const ribbonPx = (R, kind) => (kind === 'H' ? clamp(0.034 * R, 5, 14) : clamp(0.085 * R, 4.5, 14));

export function createChainmailLayer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const stats = { copies: 0, drawn: 0, pieces: 0, ms: 0 };

  function size() {
    const r = canvas.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (w !== W || h !== H || d !== dpr || canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      W = w; H = h; dpr = d;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
  }

  function clear() {
    size();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
  }

  function draw({ kind, chain, V, cx, cy, R, dark = false, fixed = null }) {
    const t0 = performance.now();
    size();
    const pal = dark ? CHAIN_PALETTE.dark : CHAIN_PALETTE.light, glint = dark ? GLINT.dark : GLINT.light, isH = kind === 'H';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    if (isH) ctx.arc(cx, cy, R + 0.75, 0, TAU); else ctx.rect(0, 0, W, H);
    ctx.fillStyle = pal.floor; ctx.fill();
    ctx.clip();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // the copies in sight: round the point of the pair frame that is at the middle of the view
    let focus, radius;
    if (isH) {
      // V^-1 of the origin: the third column of J V^T J
      focus = [-V[6], -V[7], V[8]];
      radius = Math.min(6.4, Math.acosh(Math.max(1.5, (2 * ribbonPx(R, kind)) / W_MIN - 1)));          // (where a ribbon is W_MIN wide)
    } else {
      // V is a motion of the plane: x -> A x + t; the point that goes to the origin is -A^T t
      focus = [-(V[0] * V[2] + V[3] * V[5]), -(V[1] * V[2] + V[4] * V[5]), 1];
      let far = 0;
      for (const c of chain.cones) if (c) far = Math.max(far, c.reach);
      radius = Math.hypot(W, H) / (2 * R) + far + 0.02;
    }
    const copies = chain.copies(focus, radius), wMax = ribbonPx(R, kind), fineAt = chain.link ? FINE_LINKED_PX : FINE_PX;
    // every copy: where its centre is in the view, and how large the pattern is there (css px a unit)
    const byF = [[], [], [], []];
    for (const cp of copies) {
      const M = cp.M, T = [
        V[0] * M[0] + V[1] * M[3] + V[2] * M[6], V[0] * M[1] + V[1] * M[4] + V[2] * M[7], V[0] * M[2] + V[1] * M[5] + V[2] * M[8],
        V[3] * M[0] + V[4] * M[3] + V[5] * M[6], V[3] * M[1] + V[4] * M[4] + V[5] * M[7], V[3] * M[2] + V[4] * M[5] + V[5] * M[8],
        V[6] * M[0] + V[7] * M[3] + V[8] * M[6], V[6] * M[1] + V[7] * M[4] + V[8] * M[7], V[6] * M[2] + V[7] * M[5] + V[8] * M[8],
      ];
      const c = chain.cones[cp.f].centre, x = T[0] * c[0] + T[1] * c[1] + T[2] * c[2], y = T[3] * c[0] + T[4] * c[1] + T[5] * c[2], z = isH ? T[6] * c[0] + T[7] * c[1] + T[8] * c[2] : 1;
      const k = isH ? R / (1 + z) : R, sx = isH ? cx + x * k : cx + R * x, sy = isH ? cy - y * k : cy - R * y;
      // (the disc thins as 2 / (1 + z) of its middle; on the plane a ribbon is 0.85 of the widest, as on PQRS weaves)
      const w = isH ? (wMax * 2) / (1 + z) : wMax * 0.85;
      if (isH && w < W_MIN) continue;                                      // a speck
      byF[cp.f].push({ T, k, sx, sy, w });
    }
    const X = (T, p) => { const x = T[0] * p[0] + T[1] * p[1] + T[2] * p[2]; if (!isH) return cx + R * x; return cx + (R * x) / (1 + T[6] * p[0] + T[7] * p[1] + T[8] * p[2]); };
    const Y = (T, p) => { const y = T[3] * p[0] + T[4] * p[1] + T[5] * p[2]; if (!isH) return cy - R * y; return cy - (R * y) / (1 + T[6] * p[0] + T[7] * p[1] + T[8] * p[2]); };
    const trace = (path, T, pts, step) => {
      const n = pts.length;
      path.moveTo(X(T, pts[0]), Y(T, pts[0]));
      for (let i = step; i < n; i += step) path.lineTo(X(T, pts[i]), Y(T, pts[i]));
      path.closePath();
    };

    // ---- the cells' own rims, under everything (not under a chain that is held still: the cells are the present
    // state's, and that chain is another state's)
    if (!fixed) {
      const rims = new Path2D();
      for (let f = 0; f < 4; f++) {
        const cone = chain.cones[f];
        if (!cone || cone.cell.length < 3) continue;
        for (const it of byF[f]) if (it.w >= 1.6) trace(rims, it.T, cone.cell, 1);
      }
      ctx.globalAlpha = 0.55; ctx.strokeStyle = pal.cell; ctx.lineWidth = 1.4; ctx.stroke(rims); ctx.globalAlpha = 1;
    }

    // ---- the collars, one cone point's at a time; within one by width, a few strokes
    let drawn = 0, pieces = 0, wides = 0;
    /** One layer of ribbons: [{ w, path }] in the colour of f: a soft shadow, the dark edge, the colour, a light middle line. */
    // wide: the same four layers as filled paths, [shadow, edge, colour, light] (a held curve's strips; see there)
    const ribbons = (list, f, shadow, wide = null) => {
      if (shadow) {                                                  // the ribbon again, a little down and to the right
        ctx.save(); ctx.translate(0.9, 1.4); ctx.strokeStyle = pal.shadow;
        for (const b of list) if (b.w >= 2) { ctx.lineWidth = b.w + 2.2 * clamp(b.w * 0.16, 0.9, 2.2); ctx.stroke(b.path); }
        if (wide) { ctx.fillStyle = pal.shadow; ctx.fill(wide[0]); }
        ctx.restore();
      }
      // the dark edge (a thin ribbon keeps a thin one, so that its colour still shows; a hairline has none)
      ctx.strokeStyle = pal.edge;
      for (const b of list) if (b.w >= 0.9) { ctx.lineWidth = b.w + 2 * clamp(b.w * 0.16, 0.3, 2.2); ctx.stroke(b.path); }
      if (wide) { ctx.fillStyle = pal.edge; ctx.fill(wide[1]); }
      // (a piece's colour runs a little past its edge at both ends: `body`)
      ctx.strokeStyle = pal.cones[f];
      for (const b of list) { ctx.lineWidth = b.w; ctx.stroke(b.body || b.path); }
      if (wide) { ctx.fillStyle = pal.cones[f]; ctx.fill(wide[2]); }
      ctx.strokeStyle = glint[f];
      for (const b of list) if (b.w >= 3.2) { ctx.lineWidth = Math.max(0.7, b.w * 0.25); ctx.stroke(b.body || b.path); }
      if (wide) { ctx.fillStyle = glint[f]; ctx.fill(wide[3]); }
    };
    const bucketOf = (buckets, w) => {
      const b = Math.round(Math.log2(w) * 6);
      let bucket = buckets.get(b);
      if (!bucket) { bucket = { w: Math.pow(2, b / 6), path: new Path2D() }; buckets.set(b, bucket); }
      return bucket;
    };
    /** Every copy of f's collar, whole. */
    const collars = (f) => {
      const cone = chain.cones[f];
      if (!cone || cone.ring.length < 3) return;
      const buckets = new Map(), N = cone.ring.length;
      for (const it of byF[f]) {
        const bucket = bucketOf(buckets, it.w), px = cone.reach * it.k;        // the collar's size on the screen
        if (px >= fineAt && cone.fine && cone.fine.length > N) { trace(bucket.path, it.T, cone.fine, 1); drawn++; continue; }          // a large one: the smooth curve
        const step = px < 5 ? Math.max(1, Math.floor(N / 6)) : px < 12 ? Math.max(1, Math.floor(N / 12)) : px < 20 ? 2 : 1;
        trace(bucket.path, it.T, cone.ring, N % step === 0 ? step : 1);
        drawn++;
      }
      ribbons([...buckets.values()], f, true);
    };
    /**
     * INTERLINKED: the pieces of f's collars that lie OVER its mates' (chainmail.js: cones[f].over), drawn again on
     * top of the mate's collar, each ONLY ON THAT MATE'S RIBBON (the region its ribbon, dark edge and shadow took:
     * `band`, one quad a step). So a piece shows nowhere but at its own crossing, whatever other collars pass near,
     * and it is drawn there as any collar lying over another: its shadow on the mate, its dark edge, its colour, its
     * light line. (His report, Sun 29 Nov 2026: "You can see blue and mauve links intersecting each other": a piece
     * laid down whole, cut square, showed its cut wherever another collar of the mate's name had come over it.)
     */
    const overs = (f) => {
      const cone = chain.cones[f];
      if (!cone || !cone.over || !cone.over.length) return;
      const snap = (w) => Math.pow(2, Math.round(Math.log2(w) * 6) / 6);          // (the width its collar is drawn with: bucketOf)
      ctx.lineCap = 'butt';
      for (const it of byF[f]) {
        // (only where the collar itself is drawn as its smooth curve: a piece is a stretch of that curve)
        if (cone.reach * it.k < fineAt || it.w < 1.6) continue;
        const w = snap(it.w);
        for (const piece of cone.over) {
          const pts = piece.full || piece.body, band = piece.band;
          if (!pts || pts.length < 2 || !band || band.length < 2) continue;
          // the mate's own ribbon is as wide as the pattern is large where IT stands
          let wm = w;
          if (piece.centre) { const c = piece.centre, z = isH ? it.T[6] * c[0] + it.T[7] * c[1] + it.T[8] * c[2] : 1; wm = snap(isH ? (wMax * 2) / (1 + z) : wMax * 0.85); }
          const h = wm / 2 + clamp(wm * 0.16, 0.3, 2.2) + 3, region = new Path2D();
          let px = 0, py = 0;
          for (let i = 0; i < band.length; i++) {
            const x = X(it.T, band[i]), y = Y(it.T, band[i]);
            if (i) {
              const dx = x - px, dy = y - py, l = Math.hypot(dx, dy);
              if (l > 1e-6) {
                const ux = dx / l, uy = dy / l, nx = -uy * h, ny = ux * h, ex = 0.5 * ux, ey = 0.5 * uy;
                region.moveTo(px - ex + nx, py - ey + ny); region.lineTo(x + ex + nx, y + ey + ny); region.lineTo(x + ex - nx, y + ey - ny); region.lineTo(px - ex - nx, py - ey - ny); region.closePath();
              }
            }
            px = x; py = y;
          }
          const path = new Path2D();
          path.moveTo(X(it.T, pts[0]), Y(it.T, pts[0]));
          for (let i = 1; i < pts.length; i++) path.lineTo(X(it.T, pts[i]), Y(it.T, pts[i]));
          ctx.save();
          ctx.clip(region);
          if (w >= 2) { ctx.save(); ctx.translate(0.9, 1.4); ctx.strokeStyle = pal.shadow; ctx.lineWidth = w + 2.2 * clamp(w * 0.16, 0.9, 2.2); ctx.stroke(path); ctx.restore(); }
          if (w >= 0.9) { ctx.strokeStyle = pal.edge; ctx.lineWidth = w + 2 * clamp(w * 0.16, 0.3, 2.2); ctx.stroke(path); }
          ctx.strokeStyle = pal.cones[f]; ctx.lineWidth = w; ctx.stroke(path);
          if (w >= 3.2) { ctx.strokeStyle = glint[f]; ctx.lineWidth = Math.max(0.7, w * 0.25); ctx.stroke(path); }
          ctx.restore();
          pieces++;
        }
      }
      ctx.lineCap = 'round';
    };
    if (fixed) {
      // THE CHAIN HELD STILL ON THE SPHERE (the "fix" box): its curves as the pattern has them now, each under every
      // motion of the pattern in sight, in the order they have on the sphere. A curve is no ring round a cone point
      // here (the cone points have moved on under it): it is a stretch from a point to a copy of that point, and its
      // copies join end to end.
      //
      // On the hyperbolic plane a curve is first CUT tile by tile and each part brought home (chainmail.js pieces):
      // the tiles in sight are then all it takes, however far the curve runs (drawn whole, a held ring that reaches
      // 3.5 from where it began asked for every tile within 7 of the middle: thousands, each frame). A part is as
      // wide as the pattern is large where IT lies. On the plane a curve is one part, under the lattice's slides.
      const cut = typeof chain.pieces === 'function';
      /** The part of `parts` a point lies on (the nearest of their points). */
      const partAt = (parts, p) => {
        let best = parts[0], near = Infinity;
        for (const part of parts) for (const q of part.pts) {
          const d = isH ? (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 - (q[2] - p[2]) ** 2 : (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
          if (d < near) { near = d; best = part; }
        }
        return best;
      };
      /**
       * A piece of a curve in stretches no longer than CHUNK (a distance of the pattern), each sharing a step with the
       * next: [{ pts, first, last }]. A stretch is in sight or not as a whole, and is as fine as where it is nearest.
       */
      const stretches = (piece) => {
        const pts = piece.pts, out = [];
        let a = 0, len = 0;
        for (let i = 1; i < pts.length - 1; i++) {
          const p = pts[i - 1], q = pts[i];
          len += 2 * Math.asinh(Math.sqrt(Math.max(0, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 - (p[2] - q[2]) ** 2) / 4));
          if (len >= CHUNK) { out.push({ pts: pts.slice(a, i + 1), first: false, last: false }); a = i - 1; len = 0; }
        }
        out.push({ pts: pts.slice(a), first: false, last: false });
        out[0].first = !!piece.first; out[out.length - 1].last = !!piece.last;
        return out;
      };
      let reach = cut ? 0 : 2.5;
      for (const c of fixed) {
        if (!c.pieces || !c.pieces.length) { c.parts = null; continue; }
        if (c.cutBy !== chain) {
          // (once for a state: the curves and the chain are that state's, and stay while only the view slides)
          c.cutBy = chain; c.reach = cut ? 0 : 2.5;
          /** A curve's pieces (sheet by sheet) as the parts that are drawn, in order; its own two ends marked. */
          const bring = (runs) => {
            const out = [];
            for (const run of runs) {
              if (!run || run.length < 2) continue;
              if (!cut) { out.push({ pts: run, first: false, last: false }); continue; }
              const got = chain.pieces(run);
              if (got.reach > c.reach) c.reach = got.reach;
              for (const piece of got.list) for (const part of stretches(piece)) out.push(part);
            }
            out.forEach((part, i) => { part.first = i === 0; part.last = i === out.length - 1; });
            return out;
          };
          c.parts = bring(c.pieces).map((part) => ({ pts: part.pts, first: part.first, last: part.last, edges: [] }));
          // (a piece's dark edge is a stretch of the same curve: each of its parts goes with the part it lies on)
          if (c.kind === 'piece' && c.parts.length) for (const e of bring(c.edges && c.edges.length ? c.edges : c.pieces)) partAt(c.parts, e.pts[e.pts.length >> 1]).edges.push(e.pts);
          if (!c.parts.length) c.parts = null;
        }
        if (c.parts && c.reach > reach) reach = c.reach;
      }
      const tiles = typeof chain.tiles === 'function' ? chain.tiles(focus, radius + reach) : [];
      const lay = (target, T, pts, step) => {
        const m = pts.length;
        if (m < 2) return;
        target.moveTo(X(T, pts[0]), Y(T, pts[0]));
        for (let i = step; i < m - 1; i += step) target.lineTo(X(T, pts[i]), Y(T, pts[i]));
        target.lineTo(X(T, pts[m - 1]), Y(T, pts[m - 1]));
      };
      // In the disc a held curve is not stroked. A stroke has one width, and a held curve runs across the disc, from
      // where the pattern is large to where it is small: stroked part by part it stepped in width where two parts
      // met, and the steps crept along it while a Twist moved the tiles. It is laid as a STRIP: at each of its points
      // as wide as the pattern is large THERE, so that it tapers as everything in the disc does and its parts meet
      // without a step. A part's strip is one outline for each of a ribbon's four layers, and all of a curve's are
      // one path a layer: where strips overlap they are one area (all are laid the same way round), so nothing shows
      // twice, a shadow or a light line least of all. (Where a tight bend folds a strip over itself, that part is
      // laid step by step instead, a folded step as its two triangles: an outline that crosses itself would leave a
      // hole.) Strips are also the cheaper drawing: with the thin parts stroked, a Twist frame of 3333 took 80 ms
      // from one frame to the next in headless Chrome on the Intel, with every part a strip 33 ms (2223: 128, 57).
      const halfOf = [
        (w) => (w >= 2 ? (w + 2.2 * clamp(w * 0.16, 0.9, 2.2)) / 2 : 0),          // the shadow
        (w) => (w >= 0.9 ? (w + 2 * clamp(w * 0.16, 0.3, 2.2)) / 2 : 0),          // the dark edge
        (w) => w / 2,                                                              // the colour
        (w) => (w >= 3.2 ? Math.max(0.7, w * 0.25) / 2 : 0),                       // the light middle line
      ];
      const tri = (path, ax, ay, bx, by, qx, qy) => {
        path.moveTo(ax, ay);
        if ((bx - ax) * (qy - ay) - (qx - ax) * (by - ay) >= 0) { path.lineTo(bx, by); path.lineTo(qx, qy); } else { path.lineTo(qx, qy); path.lineTo(bx, by); }
      };
      /**
       * pts under T as a strip, for the layers named (places in halfOf), into wide[layer]; capA, capB: a round end.
       * (Every stride-th point is looked at; one less than STRIP_STEP_PX from the one before it on the screen is left
       * out, the two ends never. A path that is filled needs no closing: each of its outlines is closed as it is.)
       */
      const strips = (wide, layers, T, pts, stride, capA, capB) => {
        const m = pts.length;
        let n = 0;
        for (let i = 0; i < m; i = i === m - 1 ? m : Math.min(m - 1, i + stride)) {
          const q = pts[i], s = R / (1 + T[6] * q[0] + T[7] * q[1] + T[8] * q[2]);
          const x = cx + (T[0] * q[0] + T[1] * q[1] + T[2] * q[2]) * s, y = cy - (T[3] * q[0] + T[4] * q[1] + T[5] * q[2]) * s;
          if (n && i < m - 1 && Math.abs(x - SX[n - 1]) < STRIP_STEP_PX && Math.abs(y - SY[n - 1]) < STRIP_STEP_PX && Math.hypot(x - SX[n - 1], y - SY[n - 1]) < STRIP_STEP_PX) continue;
          SX[n] = x; SY[n] = y; SW[n] = (2 * wMax * s) / R; n++;
        }
        if (n < 2) return;
        for (let j = 0; j < n; j++) {
          const a = j ? j - 1 : 0, b = j < n - 1 ? j + 1 : j, tx = SX[b] - SX[a], ty = SY[b] - SY[a], l = Math.hypot(tx, ty) || 1;
          NX[j] = -ty / l; NY[j] = tx / l;
        }
        for (const layer of layers) {
          const half = halfOf[layer], path = wide[layer];
          let any = false, way = 0, folded = false;
          for (let j = 0; j < n; j++) {
            const h = half(SW[j]);
            if (h > 0) any = true;
            LX[j] = SX[j] + NX[j] * h; LY[j] = SY[j] + NY[j] * h; RX[j] = SX[j] - NX[j] * h; RY[j] = SY[j] - NY[j] * h;
            if (j && !folded) {
              // the way round of this step's two halves (a disc's is the positive one)
              const a1 = (LX[j] - LX[j - 1]) * (RY[j] - LY[j - 1]) - (RX[j] - LX[j - 1]) * (LY[j] - LY[j - 1]);
              const a2 = (RX[j] - LX[j - 1]) * (RY[j - 1] - LY[j - 1]) - (RX[j - 1] - LX[j - 1]) * (RY[j] - LY[j - 1]);
              if (a1 * a2 < 0) folded = true;
              else if (a1 + a2 !== 0) { const sg = a1 + a2 > 0 ? 1 : -1; if (!way) way = sg; else if (sg !== way) folded = true; }
            }
          }
          if (!any) continue;
          if (!folded) {
            // one outline: along one side and back along the other, the positive way round
            path.moveTo(LX[0], LY[0]);
            if (way >= 0) { for (let j = 1; j < n; j++) path.lineTo(LX[j], LY[j]); for (let j = n - 1; j >= 0; j--) path.lineTo(RX[j], RY[j]); }
            else { for (let j = 0; j < n; j++) path.lineTo(RX[j], RY[j]); for (let j = n - 1; j >= 1; j--) path.lineTo(LX[j], LY[j]); }
          } else for (let j = 1; j < n; j++) {
            tri(path, LX[j - 1], LY[j - 1], LX[j], LY[j], RX[j], RY[j]); tri(path, LX[j - 1], LY[j - 1], RX[j], RY[j], RX[j - 1], RY[j - 1]);
          }
          if (capA) { const h = half(SW[0]); if (h > 0) { path.moveTo(SX[0] + h, SY[0]); path.arc(SX[0], SY[0], h, 0, TAU); } }
          if (capB) { const h = half(SW[n - 1]); if (h > 0) { path.moveTo(SX[n - 1] + h, SY[n - 1]); path.arc(SX[n - 1], SY[n - 1], h, 0, TAU); } }
        }
      };
      for (const c of fixed) {
        if (!c.parts) continue;
        const buckets = new Map(), piece = c.kind === 'piece';
        let wide = null;
        for (const M of tiles) {
          const T = [
            V[0] * M[0] + V[1] * M[3] + V[2] * M[6], V[0] * M[1] + V[1] * M[4] + V[2] * M[7], V[0] * M[2] + V[1] * M[5] + V[2] * M[8],
            V[3] * M[0] + V[4] * M[3] + V[5] * M[6], V[3] * M[1] + V[4] * M[4] + V[5] * M[7], V[3] * M[2] + V[4] * M[5] + V[5] * M[8],
            V[6] * M[0] + V[7] * M[3] + V[8] * M[6], V[6] * M[1] + V[7] * M[4] + V[8] * M[7], V[6] * M[2] + V[7] * M[5] + V[8] * M[8],
          ];
          for (const part of c.parts) {
            const pts = part.pts, mid = pts[pts.length >> 1];
            const z = isH ? T[6] * mid[0] + T[7] * mid[1] + T[8] * mid[2] : 1, k = isH ? R / (1 + z) : R, w = isH ? (wMax * 2) / (1 + z) : wMax * 0.85;
            // (a part may run from the middle of the disc to its rim: where it is nearest says whether it is in sight,
            // and whether it is wide)
            let zNear = z;
            if (isH) { const a = pts[0], b = pts[pts.length - 1]; zNear = Math.min(z, T[6] * a[0] + T[7] * a[1] + T[8] * a[2], T[6] * b[0] + T[7] * b[1] + T[8] * b[2]); }
            const wNear = isH ? (wMax * 2) / (1 + zNear) : w;
            if (isH ? wNear < W_MIN : Math.abs(X(T, mid) - cx) > W / 2 + 3 * R || Math.abs(Y(T, mid) - cy) > H / 2 + 3 * R) continue;          // a speck; off the pane
            if (piece && (k < FINE_LINKED_PX || w < 1.6)) continue;
            if (isH) {
              if (!wide) wide = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
              const kNear = R / (1 + zNear), stride = kNear < 10 ? 8 : kNear < 24 ? 4 : kNear < 60 ? 2 : 1;
              if (piece) { strips(wide, BODY_LAYERS, T, pts, stride, false, false); for (const e of part.edges) strips(wide, EDGE_LAYERS, T, e, stride, false, false); }
              else strips(wide, RING_LAYERS, T, pts, stride, part.first, part.last);
              drawn++; wides++;
              continue;
            }
            const step = k < 10 ? 8 : k < 24 ? 4 : k < 60 ? 2 : 1, bucket = bucketOf(buckets, Math.max(w, W_MIN));
            if (piece) { if (!bucket.body) bucket.body = new Path2D(); lay(bucket.body, T, pts, step); for (const e of part.edges) lay(bucket.path, T, e, step); } else lay(bucket.path, T, pts, step);
            drawn++;
          }
        }
        if (piece) { ctx.lineCap = 'butt'; ribbons([...buckets.values()], c.f, false, wide); ctx.lineCap = 'round'; } else ribbons([...buckets.values()], c.f, true, wide);
      }
      stats.tiles = tiles.length; stats.wide = wides;
    } else if (chain.link) {
      // each pillow of the cut is a layer: its two collars linked (the second name's first, then the first name's on
      // top, then the pieces of the second that lie over it); the pillow of P last, over the other one everywhere
      for (const pr of chain.link.pairs) { collars(pr.y); collars(pr.x); if (pr.ok) overs(pr.y); }
    } else for (let f = 3; f >= 0; f--) collars(f);           // tier by tier, S lowest, P on top

    // ---- the cone points: P a disc, Q a square, R a lozenge, S a triangle (MARK_DISC, MARK_CORNERS)
    const mark = (path, f, x, y, r) => {
      if (f === 0) { path.moveTo(x + MARK_DISC * r, y); path.arc(x, y, MARK_DISC * r, 0, TAU); return; }
      const cs = MARK_CORNERS[f];
      path.moveTo(x + r * cs[0][0], y - r * cs[0][1]);
      for (let i = 1; i < cs.length; i++) path.lineTo(x + r * cs[i][0], y - r * cs[i][1]);
      path.closePath();
    };
    for (let f = 0; f < 4; f++) {
      const small = new Path2D(), studs = new Map();          // studs: by size, [{ r, path, around }]
      let anySmall = false;
      for (const it of byF[f]) {
        const r = MARK * it.w;
        if (r < 1.2) continue;
        if (r < MARK_STUD) { mark(small, f, it.sx, it.sy, r); anySmall = true; continue; }
        const b = Math.round(Math.log2(r) * 4);
        let stud = studs.get(b);
        if (!stud) { stud = { r: Math.pow(2, b / 4), path: new Path2D(), around: new Path2D() }; stud.around.rect(-1e4, -1e4, 2e4, 2e4); studs.set(b, stud); }
        mark(stud.path, f, it.sx, it.sy, r); mark(stud.around, f, it.sx, it.sy, r);
      }
      if (anySmall) { ctx.fillStyle = pal.cones[f]; ctx.fill(small); ctx.strokeStyle = pal.ink; ctx.lineWidth = 0.6; ctx.stroke(small); }
      for (const stud of studs.values()) {
        const edge = clamp(0.22 * stud.r, 0.7, 1.5), d = clamp(BEVEL * stud.r, 0.8, 2);
        // the shadow: the stud again, a little down and to the right (as a collar's)
        ctx.save(); ctx.translate(0.9, 1.4); ctx.fillStyle = pal.shadow; ctx.strokeStyle = pal.shadow; ctx.lineWidth = 2 * edge; ctx.fill(stud.path); ctx.stroke(stud.path); ctx.restore();
        // its dark edge and its colour
        ctx.strokeStyle = pal.edge; ctx.lineWidth = 2 * edge; ctx.stroke(stud.path);
        ctx.fillStyle = pal.cones[f]; ctx.fill(stud.path);
        // the bevel: what of the stud is not covered by the stud moved away from the light is lit, and what is not
        // covered by the stud moved toward the light is in shade (widest on the diagonal, nothing at the sides)
        ctx.save(); ctx.clip(stud.path);
        ctx.translate(LIGHT[0] * d, LIGHT[1] * d); ctx.fillStyle = pal.lit; ctx.fill(stud.around, 'evenodd');
        ctx.translate(-2 * LIGHT[0] * d, -2 * LIGHT[1] * d); ctx.fillStyle = pal.shade; ctx.fill(stud.around, 'evenodd');
        ctx.restore();
      }
    }
    ctx.restore();
    if (isH) { ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.lineWidth = 1.2; ctx.strokeStyle = pal.rim; ctx.stroke(); }
    stats.copies = copies.length; stats.drawn = drawn; stats.pieces = pieces; stats.ms = performance.now() - t0;
  }

  return { draw, clear, stats, get size() { return [W, H]; } };
}
