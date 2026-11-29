// chainmail-layer.js — the Voronoi chainmail drawn over the Pattern pane: a 2D canvas of its own, lying over the
// shared pane's two canvases (which go on working underneath: the slide of the pattern, its view), opaque where the
// pane draws. The look is PQRS weaves' "Voronoi Chainmail" on its parchment palette (docs/pqrs-weaves/
// weave-renderer.mjs, the layered mode): a pale floor; under everything the cells' own rims, thin and pale; the collars
// tier by tier, S lowest and P on top, each a soft shadow, a dark edge, its colour and a light middle line; then the
// cone points themselves in their colour and their own shape (P a disc, Q a square, R a diamond, S a triangle).
//
//   const layer = createChainmailLayer(canvas);
//   layer.draw({ kind, chain, V, cx, cy, R, dark })
//       chain        chainmail.js chainmailOf(state)
//       V            the view: the motion (row-major 9) from the engine's pair frame of that state to the pane's
//                    view frame, as the shared pane's getView().V has it
//       cx, cy, R    the pane's own layout in css px: the middle of the view and what a unit of the view is (the
//                    disc's radius; a unit of the plane)
//   layer.clear()    nothing drawn, the canvas see-through
//   layer.stats      { copies, drawn, ms } of the last draw
//
// A ribbon is as wide as the pattern is large where its collar lies (the disc thins toward its rim), never wider than
// RIBBON_PX at the pane's size.

export const CHAIN_PALETTE = {
  light: {
    floor: '#f1ede2', rim: '#7a776d', ink: '#1a1a1f', edge: '#1c1b18', cell: '#c5bfb1', halo: '#ffffff',
    cones: ['#0072B2', '#D55E00', '#009E73', '#882E72'], shadow: 'rgba(18, 16, 12, 0.24)', light: 'rgba(255, 255, 255, 0.30)',
  },
  dark: {
    floor: '#1a1d24', rim: '#6f6c64', ink: '#ece8dc', edge: '#0a0b0e', cell: '#373c4a', halo: '#14161c',
    cones: ['#3897d3', '#e67e22', '#2fb38e', '#b55ea0'], shadow: 'rgba(0, 0, 0, 0.56)', light: 'rgba(255, 255, 255, 0.22)',
  },
};
/** The cone points' colours as [r, g, b] in 0..1 (P, Q, R, S), for the Surface pane. */
export const CONE_RGB = CHAIN_PALETTE.light.cones.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
export const FLOOR_RGB = [1, 3, 5].map((i) => parseInt(CHAIN_PALETTE.light.floor.slice(i, i + 2), 16) / 255);

const TAU = 2 * Math.PI;
const W_MIN = 0.4;                      // a ribbon thinner than this (css px) is not drawn: its collar is a speck by the rim
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
/** The widest a ribbon is drawn, in css px, on a pane whose unit is R px. */
export const ribbonPx = (R, kind) => (kind === 'H' ? clamp(0.034 * R, 5, 9) : clamp(0.085 * R, 4.5, 9));

export function createChainmailLayer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const stats = { copies: 0, drawn: 0, ms: 0 };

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

  function draw({ kind, chain, V, cx, cy, R, dark = false }) {
    const t0 = performance.now();
    size();
    const pal = dark ? CHAIN_PALETTE.dark : CHAIN_PALETTE.light, isH = kind === 'H';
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
    const copies = chain.copies(focus, radius), wMax = ribbonPx(R, kind);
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

    // ---- the cells' own rims, under everything
    const rims = new Path2D();
    for (let f = 0; f < 4; f++) {
      const cone = chain.cones[f];
      if (!cone || cone.cell.length < 3) continue;
      for (const it of byF[f]) if (it.w >= 1.6) trace(rims, it.T, cone.cell, 1);
    }
    ctx.globalAlpha = 0.55; ctx.strokeStyle = pal.cell; ctx.lineWidth = 1.4; ctx.stroke(rims); ctx.globalAlpha = 1;

    // ---- the collars, tier by tier (S lowest, P on top); within a tier by width, a few strokes
    let drawn = 0;
    for (let f = 3; f >= 0; f--) {
      const cone = chain.cones[f];
      if (!cone || cone.ring.length < 3) continue;
      const buckets = new Map(), N = cone.ring.length;
      for (const it of byF[f]) {
        const b = Math.round(Math.log2(it.w) * 6), px = cone.reach * it.k;        // the collar's size on the screen
        let bucket = buckets.get(b);
        if (!bucket) { bucket = { w: Math.pow(2, b / 6), path: new Path2D() }; buckets.set(b, bucket); }
        if (px >= 70 && cone.fine && cone.fine.length > N) { trace(bucket.path, it.T, cone.fine, 1); drawn++; continue; }          // a large one: the smooth curve
        const step = px < 5 ? Math.max(1, Math.floor(N / 6)) : px < 14 ? Math.max(1, Math.floor(N / 12)) : px < 40 ? 2 : 1;
        trace(bucket.path, it.T, cone.ring, N % step === 0 ? step : 1);
        drawn++;
      }
      const list = [...buckets.values()];
      // the shadow: the ribbon again, a little down and to the right
      ctx.save(); ctx.translate(0.9, 1.4); ctx.strokeStyle = pal.shadow;
      for (const b of list) if (b.w >= 2) { ctx.lineWidth = b.w + 2.2 * clamp(b.w * 0.16, 0.9, 2.2); ctx.stroke(b.path); }
      ctx.restore();
      // the dark edge (a thin ribbon keeps a thin one, so that its colour still shows; a hairline has none)
      ctx.strokeStyle = pal.edge;
      for (const b of list) if (b.w >= 0.9) { ctx.lineWidth = b.w + 2 * clamp(b.w * 0.16, 0.3, 2.2); ctx.stroke(b.path); }
      ctx.strokeStyle = pal.cones[f];
      for (const b of list) { ctx.lineWidth = b.w; ctx.stroke(b.path); }
      ctx.strokeStyle = pal.light;
      for (const b of list) if (b.w >= 3.2) { ctx.lineWidth = Math.max(0.7, b.w * 0.25); ctx.stroke(b.path); }
    }

    // ---- the cone points: P a disc, Q a square, R a diamond, S a triangle
    const mark = (path, f, x, y, r) => {
      if (f === 0) { path.moveTo(x + 0.92 * r, y); path.arc(x, y, 0.92 * r, 0, TAU); }
      else if (f === 1) path.rect(x - 0.84 * r, y - 0.84 * r, 1.68 * r, 1.68 * r);
      else if (f === 2) { const d = 1.15 * r; path.moveTo(x, y - d); path.lineTo(x + d, y); path.lineTo(x, y + d); path.lineTo(x - d, y); path.closePath(); }
      else { const d = 1.18 * r; path.moveTo(x, y - d); path.lineTo(x + 0.866 * d, y + 0.5 * d); path.lineTo(x - 0.866 * d, y + 0.5 * d); path.closePath(); }
    };
    for (let f = 0; f < 4; f++) {
      const big = new Path2D(), small = new Path2D();
      let anyBig = false, anySmall = false;
      for (const it of byF[f]) {
        const r = 0.6 * it.w;
        if (r < 1.2) continue;
        if (r < 2.6) { mark(small, f, it.sx, it.sy, r); anySmall = true; } else { mark(big, f, it.sx, it.sy, r); anyBig = true; }
      }
      if (anySmall) { ctx.fillStyle = pal.cones[f]; ctx.fill(small); ctx.strokeStyle = pal.ink; ctx.lineWidth = 0.6; ctx.stroke(small); }
      if (anyBig) {
        ctx.strokeStyle = pal.halo; ctx.lineWidth = 2.6; ctx.stroke(big);
        ctx.fillStyle = pal.cones[f]; ctx.fill(big);
        ctx.strokeStyle = pal.ink; ctx.lineWidth = 0.85; ctx.stroke(big);
      }
    }
    ctx.restore();
    if (isH) { ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.lineWidth = 1.2; ctx.strokeStyle = pal.rim; ctx.stroke(); }
    stats.copies = copies.length; stats.drawn = drawn; stats.ms = performance.now() - t0;
  }

  return { draw, clear, stats, get size() { return [W, H]; } };
}
