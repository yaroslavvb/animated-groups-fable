// kf-cpu.mjs — the render prototype's arithmetic in float64, shared by node (gen-data, checks) and the page.
// It mirrors kf-glsl.js statement for statement: the fold, the atom loop, the stand-in kernel.
//
// CONVENTIONS
//   A point of the hyperbolic plane is a point w = [x, y] of the Poincare disc of a FOLD FRAME: the pair frame of a
//   state moved so that a chosen centre c is the disc's middle. A group element is a spinor g = [ar, ai, br, bi],
//   acting as w -> (a w + b) / (conj(b) w + conj(a)), |a|^2 - |b|^2 = 1 (the engine's PSU(1,1) form, handles.js).
//   2222: a point is a point [x, y] of the plane, the fold frame is the pair frame shifted so that c is the origin.

export const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const cconj = (a) => [a[0], -a[1]];
export const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
export const cabs2 = (a) => a[0] * a[0] + a[1] * a[1];

/** g(w) for a spinor g. */
export function mob(g, w) {
  const nr = g[0] * w[0] - g[1] * w[1] + g[2], ni = g[0] * w[1] + g[1] * w[0] + g[3];
  const dr = g[2] * w[0] + g[3] * w[1] + g[0], di = g[2] * w[1] - g[3] * w[0] - g[1];
  const d2 = dr * dr + di * di;
  return [(nr * dr + ni * di) / d2, (ni * dr - nr * di) / d2];
}
/** g1 after g2. */
export function smul(g1, g2) {
  const [a1r, a1i, b1r, b1i] = g1, [a2r, a2i, b2r, b2i] = g2;
  const g = [
    a1r * a2r - a1i * a2i + b1r * b2r + b1i * b2i,
    a1r * a2i + a1i * a2r + b1i * b2r - b1r * b2i,
    a1r * b2r - a1i * b2i + b1r * a2r + b1i * a2i,
    a1r * b2i + a1i * b2r + b1i * a2r - b1r * a2i,
  ];
  const s = 1 / Math.sqrt(g[0] * g[0] + g[1] * g[1] - g[2] * g[2] - g[3] * g[3]);
  return [g[0] * s, g[1] * s, g[2] * s, g[3] * s];
}
export const sinv = (g) => [g[0], -g[1], -g[2], -g[3]];
export const sI = () => [1, 0, 0, 0];
/** The spinor of the turn by th about the disc's middle, and of the slide that takes the middle to the disc point p. */
export const srot = (th) => [Math.cos(th / 2), Math.sin(th / 2), 0, 0];
export const sfrom0 = (p) => { const s = 1 / Math.sqrt(1 - p[0] * p[0] - p[1] * p[1]); return [s, 0, s * p[0], s * p[1]]; };
export const sto0 = (p) => { const s = 1 / Math.sqrt(1 - p[0] * p[0] - p[1] * p[1]); return [s, 0, -s * p[0], -s * p[1]]; };
/** Hyperbolic distance of two disc points. */
export function ddist(u, v) {
  const dx = u[0] - v[0], dy = u[1] - v[1];
  return 2 * Math.asinh(Math.sqrt((dx * dx + dy * dy) / ((1 - cabs2(u)) * (1 - cabs2(v)))));
}
export const toDisc = (p) => [p[0] / (1 + p[2]), p[1] / (1 + p[2])];
export const fromDisc = (w) => { const r2 = cabs2(w), s = 2 / (1 - r2); return [s * w[0], s * w[1], (1 + r2) / (1 - r2)]; };

// ---- the stand-in kernel (NOT the page's field: any kernel with an angular term serves the render tests) --------------
// F(w) = sum over atoms a of  c_f W(d / rho) e^(-alpha d) e^(i (phi_f + kappa d)) (a0 + a1 s(d) e^(i n_f phi))
//   d = d(w, a); phi = the angle at a from the atom's reference direction to the direction of w; f = the atom's label;
//   n_f = the order of its stabiliser (a cone point's order; 1 for a seed); W(x) = (1 - x^2)^3 on [0, 1], 0 beyond;
//   s(d) = d / (d + 0.16). Each atom carries e^(-i n theta), theta = its reference direction as seen in the disc.
export const DEFAULT_PARAMS = Object.freeze({
  alpha: 1.6, kappa: 7.0, rho: 3.0, a0: 0.52, a1: 0.78,
  amp: [1.05, 0.91, 0.80, 0.72, 0.75], phase: [0.0, 1.48, 2.92, 4.38, 5.32], labels: 4,
});

export const FOLD_MAX_IT = 48;                 // = KF_MAX_IT of kf-glsl.js (most scans seen in the sliders' ordinary range: 12)

/** The fold of the hyperbolic plane: w -> the image of w in the Dirichlet domain of the fold frame's middle.
 *  The first fold.nScan elements are scanned (fold.nTouch: the tiles that touch the home tile; elements.length: all
 *  within 2 R + delta), fold.once2 is the matching "one step is exact" radius. stats (optional): { scans, steps }. */
export function foldH(fold, w, stats = null) {
  const E = fold.elements, n = fold.nScan ?? E.length, once2 = fold.once2 ?? (n < E.length ? fold.onceTouch2 : fold.onceFull2);
  for (let it = 0; it < FOLD_MAX_IT; it++) {
    const r2 = w[0] * w[0] + w[1] * w[1];
    if (r2 <= fold.in2) break;                                   // inside the inscribed circle: home already
    let best = 1 - fold.eps, bi = -1;
    for (let i = 0; i < n; i++) {
      const g = E[i], dr = g[2] * w[0] + g[3] * w[1] + g[0], di = g[2] * w[1] - g[3] * w[0] - g[1], q = dr * dr + di * di;
      if (q < best) { best = q; bi = i; }
    }
    if (stats) stats.scans++;
    if (bi < 0) break;                                           // no tile that touches home is nearer: w is home
    w = mob(E[bi], w);
    if (stats) stats.steps++;
    if (r2 <= once2) break;                                      // it was inside the scanned tiles: this one step is exact
    if (stats && it === FOLD_MAX_IT - 1) stats.capped = (stats.capped || 0) + 1;
  }
  return w;
}
/** The fold of the plane (2222): into the cell B [-1/2, 1/2]^2 of the lattice of slides. */
export function foldE(fold, w) {
  const [b00, b01, b10, b11] = fold.B, [i00, i01, i10, i11] = fold.Binv;
  let t0 = i00 * w[0] + i01 * w[1], t1 = i10 * w[0] + i11 * w[1];
  t0 -= Math.round(t0); t1 -= Math.round(t1);
  return [b00 * t0 + b01 * t1, b10 * t0 + b11 * t1];
}

function window3(x) { if (x >= 1) return 0; const u = 1 - x * x; return u * u * u; }

/** The complex field at the fold-frame point w0 (already a disc point / plane point). opts.fold === false: no fold. */
export function kfField(kind, fold, w0, P = DEFAULT_PARAMS, opts = {}) {
  const stats = opts.stats || null;
  const w = opts.fold === false ? w0 : kind === 'E' ? foldE(fold, w0) : foldH(fold, w0, stats);
  const A = fold.atoms, start = fold.start, orders = fold.orders, rho = P.rho;
  const W1 = 1 - cabs2(w), S2 = Math.sinh(rho / 2) ** 2;
  let Fr = 0, Fi = 0, near = 0;
  const labels = Math.min(P.labels, orders.length);
  for (let f = 0; f < labels; f++) {
    const n = orders[f], cf = P.amp[f], ph0 = P.phase[f];
    for (let i = start[f]; i < start[f + 1]; i++) {
      const ax = A[4 * i], ay = A[4 * i + 1], er = A[4 * i + 2], ei = A[4 * i + 3];
      const dx = w[0] - ax, dy = w[1] - ay, num = dx * dx + dy * dy;
      let d, tr, ti;
      if (kind === 'E') {
        if (num >= rho * rho) continue;
        d = Math.sqrt(num); tr = dx; ti = dy;
      } else {
        const s2 = num / (W1 * (1 - ax * ax - ay * ay));
        if (s2 >= S2) continue;
        d = 2 * Math.asinh(Math.sqrt(s2));
        const qr = 1 - (ax * w[0] + ay * w[1]), qi = -(ax * w[1] - ay * w[0]);          // 1 - conj(a) w
        const q2 = qr * qr + qi * qi;
        tr = (dx * qr + dy * qi) / q2; ti = (dy * qr - dx * qi) / q2;
      }
      near++;
      const tl = Math.hypot(tr, ti);
      let ur = 1, ui = 0;
      if (tl > 1e-30) { ur = tr / tl; ui = ti / tl; }
      let pr = ur, pi = ui;
      for (let j = 1; j < n; j++) { const x = pr * ur - pi * ui; pi = pr * ui + pi * ur; pr = x; }
      const gr = pr * er - pi * ei, gi = pr * ei + pi * er;                              // e^(i n phi)
      const amp = cf * Math.exp(-P.alpha * d) * window3(d / rho), s = d / (d + 0.16), th = ph0 + P.kappa * d;
      const c = Math.cos(th), sn = Math.sin(th);
      const mr = P.a0 + P.a1 * s * gr, mi = P.a1 * s * gi;
      Fr += amp * (c * mr - sn * mi); Fi += amp * (c * mi + sn * mr);
    }
  }
  if (stats) stats.near = near;
  return [Fr, Fi];
}

// ---- the camera ------------------------------------------------------------------------------------------------------
/** View point (u, v) of the Poincare disc on the screen -> fold-frame point, for a camera spinor cam = (fold frame <- view). */
export const viewToFold = (cam, p) => mob(cam, p);

/** Bring a camera home: cam -> g cam with g in the group, so that the view's middle falls in the Dirichlet domain. */
export function reduceCamera(fold, cam) {
  let c = cam.slice(), w = mob(c, [0, 0]);
  const E = fold.elements;
  for (let it = 0; it < 200; it++) {
    let best = 1 - 1e-12, bi = -1;
    for (let i = 0; i < E.length; i++) {
      const g = E[i], dr = g[2] * w[0] + g[3] * w[1] + g[0], di = g[2] * w[1] - g[3] * w[0] - g[1], q = dr * dr + di * di;
      if (q < best) { best = q; bi = i; }
    }
    if (bi < 0) break;
    c = smul(E[bi], c); w = mob(c, [0, 0]);
  }
  return c;
}

// ---- the Dirichlet domain of the fold frame's middle ----------------------------------------------------------------
/**
 * From the images q_i = g_i(0) (disc points) of the middle under group elements: the polygon D of points nearer to
 * the middle than to any q_i, in the Klein disc (where bisectors are straight). Returns
 *   verts   its corners (Klein), distinct;   R   the largest distance from the middle to a corner (= the covering
 *           radius of the orbit, valid if every element that moves the middle by at most 2 R was in the list);
 *   rin     half the least displacement (the inscribed circle);
 *   touch   indices i of the elements whose tile g_i D touches D (shares a side or a corner): exactly those whose
 *           bisector passes through a corner. They certify "w is in D", and bring any point of a touching tile home
 *           in one step;
 *   ronce   half the least displacement among the elements that do not touch: a point within ronce of the middle
 *           lies in D or in a touching tile (any point of g D is at least d(g 0, 0) / 2 from the middle).
 */
export function dirichlet(images) {
  let poly = [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]];
  let least = Infinity;
  const order = images.map((q, i) => ({ q, i, r2: cabs2(q) })).sort((x, y) => x.r2 - y.r2);
  for (const { q, r2 } of order) {
    if (r2 < 1e-18) continue;
    // hyperboloid point of q: (2 q, 1 + r2) / (1 - r2); the half-plane { k : k . (qx, qy) <= qz - 1 } is { k : k . q <= r2 }
    const dd = 2 * Math.atanh(Math.sqrt(r2));
    if (dd < least) least = dd;
    const out = [];
    for (let j = 0; j < poly.length; j++) {
      const a = poly[j], b = poly[(j + 1) % poly.length];
      const fa = a[0] * q[0] + a[1] * q[1] - r2, fb = b[0] * q[0] + b[1] * q[1] - r2;
      if (fa <= 0) out.push(a);
      if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
    }
    poly = out;
  }
  const verts = [];
  for (const v of poly) if (!verts.some((u) => Math.hypot(u[0] - v[0], u[1] - v[1]) < 1e-9)) verts.push(v);
  let R = 0;
  for (const v of verts) { const r = Math.hypot(v[0], v[1]); if (r >= 1) return { verts, R: Infinity, rin: least / 2, touch: [], ronce: 0 }; R = Math.max(R, Math.atanh(r)); }
  const touch = [];
  let ronce = Infinity;
  images.forEach((q, i) => {
    const r2 = cabs2(q);
    if (r2 < 1e-18) return;
    if (verts.some((v) => Math.abs(v[0] * q[0] + v[1] * q[1] - r2) < 1e-9)) touch.push(i);
    else ronce = Math.min(ronce, Math.atanh(Math.sqrt(r2)));          // = d / 2
  });
  return { verts, R, rin: least / 2, touch, ronce };
}

// ---- the data texture --------------------------------------------------------------------------------------------------
/**
 * Everything the shader reads about one state, as ONE float array (an RGBA32F texture 256 texels wide):
 *   texels 0 .. nEl-1                 the fold's elements, spinors (ar, ai, br, bi)        (none for 2222)
 *   texels head0 .. head0 + G G - 1   a G x G grid over the home tile's box: per cell (first record's texel, records)
 *   then the records, two texels an atom:  (x, y, K, label)  and  (re, im, 0, 0) of e^(-i n theta)
 *       K = sinh^2(rho / 2) (1 - |a|^2) on the hyperbolic plane, rho^2 on the plane: "in reach" is |w - a|^2 < W K.
 * A cell lists every atom within rho + (the cell's radius) + pad of its middle: every atom a point of the cell can
 * reach. The lists are bookkeeping of the cheapest kind: an atom out of reach adds exactly 0, so a longer or shorter
 * list is the same sum. G = 1 is one list for the whole tile.
 *   opts: rho (the kernel's support), G, labels (how many of the fold's labels are on), pad
 */
export function buildData(kind, fold, { rho, G = 12, labels = 4, pad = 0.05 } = {}) {
  const flat = kind === 'E';
  const nEl = flat ? 0 : fold.elements.length;
  const nLab = Math.min(labels, fold.orders.length), nAt = fold.start[nLab], A = fold.atoms;
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  if (flat) {
    const [b00, b01, b10, b11] = fold.B, cx = (Math.abs(b00) + Math.abs(b01)) / 2, cy = (Math.abs(b10) + Math.abs(b11)) / 2;
    lo = [-cx, -cy]; hi = [cx, cy];
  } else {
    // the home tile lies inside the convex hull of its corners (its sides bow toward the middle of the disc)
    for (const k of fold.verts) {
      const s = 1 / (1 + Math.sqrt(Math.max(0, 1 - k[0] * k[0] - k[1] * k[1]))), x = k[0] * s, y = k[1] * s;
      lo[0] = Math.min(lo[0], x); lo[1] = Math.min(lo[1], y); hi[0] = Math.max(hi[0], x); hi[1] = Math.max(hi[1], y);
    }
  }
  const ex = 0.02 * (hi[0] - lo[0]) + 1e-4, ey = 0.02 * (hi[1] - lo[1]) + 1e-4;
  lo = [lo[0] - ex, lo[1] - ey]; hi = [hi[0] + ex, hi[1] + ey];
  const sx = (hi[0] - lo[0]) / G, sy = (hi[1] - lo[1]) / G;
  const S2 = Math.sinh(rho / 2) ** 2, head0 = nEl, rec0 = nEl + G * G;
  const labelOf = new Uint8Array(nAt);
  for (let f = 0; f < nLab; f++) for (let i = fold.start[f]; i < fold.start[f + 1]; i++) labelOf[i] = f;
  const a1 = new Float64Array(nAt);
  for (let i = 0; i < nAt; i++) a1[i] = 1 - A[4 * i] * A[4 * i] - A[4 * i + 1] * A[4 * i + 1];
  const head = new Float32Array(4 * G * G), recs = [];
  const rHome = flat ? Infinity : Math.tanh((fold.R + pad) / 2) + 1e-3;
  let cells = 0, sum = 0, longest = 0;
  for (let cy = 0; cy < G; cy++) for (let cx = 0; cx < G; cx++) {
    const m = [lo[0] + (cx + 0.5) * sx, lo[1] + (cy + 0.5) * sy];
    // does the cell come within the home ball at all?
    const nx = Math.max(Math.abs(m[0]) - sx / 2, 0), ny = Math.max(Math.abs(m[1]) - sy / 2, 0);
    if (Math.hypot(nx, ny) > rHome) continue;
    let rc = 0;
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const c = [m[0] + dx * sx / 2, m[1] + dy * sy / 2];
      rc = Math.max(rc, flat ? Math.hypot(c[0] - m[0], c[1] - m[1]) : cabs2(c) < 1 ? ddist(m, c) : Infinity);
    }
    const first = rec0 + recs.length / 4;
    let n = 0;
    if (flat) {
      const lim = (rho + rc + pad) ** 2;
      for (let i = 0; i < nAt; i++) {
        const dx = A[4 * i] - m[0], dy = A[4 * i + 1] - m[1];
        if (dx * dx + dy * dy > lim) continue;
        recs.push(A[4 * i], A[4 * i + 1], rho * rho, labelOf[i], A[4 * i + 2], A[4 * i + 3], 0, 0); n++;
      }
    } else {
      const lim = Number.isFinite(rc) ? Math.sinh((rho + rc + pad) / 2) ** 2 * (1 - cabs2(m)) : Infinity;
      for (let i = 0; i < nAt; i++) {
        const dx = A[4 * i] - m[0], dy = A[4 * i + 1] - m[1];
        if (dx * dx + dy * dy > lim * a1[i]) continue;
        recs.push(A[4 * i], A[4 * i + 1], S2 * a1[i], labelOf[i], A[4 * i + 2], A[4 * i + 3], 0, 0); n++;
      }
    }
    head[4 * (cy * G + cx)] = first; head[4 * (cy * G + cx) + 1] = n;
    cells++; sum += n; longest = Math.max(longest, n);
  }
  const total = rec0 + recs.length / 4, rows = Math.max(1, Math.ceil(total / 256));
  const data = new Float32Array(rows * 256 * 4);
  for (let i = 0; i < nEl; i++) data.set(fold.elements[i], 4 * i);
  data.set(head, 4 * head0);
  data.set(recs, 4 * rec0);
  return { data, rows, nEl, head0, G, grid: [lo[0], lo[1], 1 / sx, 1 / sy], S2, nAt, cells, meanList: sum / Math.max(1, cells), longest, texels: total };
}
