// lib.mjs — the Fenchel–Nielsen page's cell prints (chainmail, rings, pebbles, ripples) read in node as CURVES,
// with their crossings. Everything is computed from standalone/fenchel-nielsen/src unchanged (read only).
//
//   modelOf(sig)                 the page's model of a signature ('3333', 'o33', '23**', '2222', '23i', '22f')
//   generic(m, seed)             cut it down to pairs of pants and move every Length and Twist at random
//   curvesOf(m, kind, R)         every curve of the print `kind` ('chain' | 'rings' | 'pebbles' | 'ripples') whose
//                                feature's copy the scene lists within R: [{ id, feat, closed, pts, z, sigma, pieces }]
//                                pts: in the Poincare disc (or the plane, for 2222); sigma: +1 if the feature's own
//                                side (the "inside") lies on the left as the points run, -1 if on the right
//   crossingsOf(curves, Ra)      every crossing between two of the curves that come within Ra of the middle
//
// A feature's curve round a cone point is closed. Beside a line (an end of a handle, a mirror, a crown's neck, a
// funnel's cuff) or round a cusp it is laid a turn at a time: the turns on one line are chained into one curve here.

import path from 'node:path';

// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
export const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');
export const P = await import(path.join(FN, 'pattern.js'));
export const PR = await import(path.join(FN, 'prints.js'));
export const M = await import(path.join(FN, 'model.js'));
export const H = await import(path.join(FN, 'hyp.js'));
export const T = await import(path.join(FN, 'tree.js'));
const { mul, inv, apply, det } = H;

export function modelOf(sig) {
  if (/=/.test(sig)) return M.decode(sig);
  const p = M.parseSignature(sig);
  if (p.error !== undefined) throw new Error(sig + ': ' + p.error);
  return M.makeModel(p);
}

export function rng(seed) {
  let s = (seed * 2654435761) % 4294967296;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

/** Cut the surface down to pairs of pants (the first two ends of every open piece), then move every Length and Twist. */
export function generic(m, seed = 1, { spread = 0.5, tw = 0.7 } = {}) {
  const rnd = rng(seed);
  if (m.kind === 'E') { M.setLen(m, 1, 1 + (rnd() - 0.5) * spread, true); M.setTw(m, 1, (rnd() - 0.5) * tw, true); M.refresh(m); return m; }
  for (let k = 0; k < 8; k++) { const open = M.piecesOf(m).find((p) => p.ends.length >= 4); if (!open) break; try { M.doCut(m, open.ends[0], open.ends[1]); } catch { break; } }
  for (const [id, cut] of Object.entries(m.st.cuts)) {
    if (cut.arc !== undefined) continue;
    M.setLen(m, id, Math.min(4.2, Math.max(1, cut.len * (1 + (rnd() - 0.5) * spread))), true);
    if (cut.mir === undefined) M.setTw(m, id, (rnd() - 0.5) * tw, true);
  }
  M.refresh(m);
  return m;
}

const startsOf = (m) => Object.fromEntries(M.featuresOf(m).map((x) => [x.key, 0]));

/** The strands of every feature in the print `kind`: [{ feat, strands: [pts with .open, .look, .level] }], by the feature's index. */
export function entriesOf(m, kind, opts = {}) {
  const feats = M.featuresOf(m);
  // (for the figures: Rings or the chainmail with another factor in place of 1.08. ringOf is prints.js's own, copied: it is not exported)
  if (opts.overlap && m.kind === 'H' && (kind === 'rings' || kind === 'chain')) {
    const least = (rs) => { let t = Infinity; for (const x of rs) if (x < t) t = x; return Number.isFinite(t) ? t : 0; };
    const ringOf = (info) => { const r = least(info.rs), n = info.open ? info.n + 1 : info.n, pts = new Array(n); for (let k = 0; k < n; k++) pts[k] = info.pt(k, r); return [Object.assign(pts, { open: info.open })]; };
    const got = kind === 'rings' ? P.rims(m, startsOf(m), opts.overlap, { raw: true, make: ringOf }) : P.rims(m, startsOf(m), opts.overlap);
    return feats.map((x) => { const r = got[x.key]; return { x, strands: !r ? [] : kind === 'rings' ? Array.from(r) : [Object.assign(r.pts.slice(), { open: r.open })] }; });
  }
  if (m.kind === 'E') {
    const got = kind === 'chain' ? P.collars(m) : PR.printOf(m, null, kind);
    return feats.map((x, f) => ({ x, strands: kind === 'chain' ? [Object.assign(got[f].slice(), { open: false })] : Array.from(got[f]) }));
  }
  if (kind === 'chain') { const got = P.rims(m, startsOf(m)); return feats.map((x) => { const r = got[x.key]; return { x, strands: r ? [Object.assign(r.pts.slice(), { open: r.open })] : [] }; }); }
  const got = PR.printOf(m, startsOf(m), kind);
  return feats.map((x) => ({ x, strands: got[x.key] ? Array.from(got[x.key]) : [] }));
}

/** Where every feature's strands are laid: [{ feat, T, p, line }] (line: what tells the turns of one curve from another's). */
export function copiesOf(m, R) {
  const feats = M.featuresOf(m), at = new Map(feats.map((x) => [x.key, x.i])), sc = P.scene(m, R), out = [];
  const r5 = (v) => Math.round(v * 1e5);
  for (const c of sc.cones) out.push({ feat: c.f, T: c.T, p: c.p, line: null });
  if (m.kind !== 'H') return { copies: out, sc };
  const onLine = (F) => { const n = [F[1], F[4], F[7]], k = 1 / Math.hypot(n[0], n[1], n[2]); return 'n' + r5(n[0] * k) + ',' + r5(n[1] * k) + ',' + r5(n[2] * k); };
  for (const r of sc.rows || []) { const i = at.get(T.keyOf(r)); if (i !== undefined) out.push({ feat: i, T: r.F, p: r.p, line: onLine(r.F) }); }
  for (const e of sc.edges || []) { const i = at.get('c' + e.c); if (i !== undefined) out.push({ feat: i, T: e.F, p: e.p, line: onLine(e.F) }); }
  for (const r of sc.cusps || []) { const X = apply(r.F, [0, -1, 1]); out.push({ feat: r.f, T: r.F, p: r.p, line: 'x' + r5(X[0] / X[2]) + ',' + r5(X[1] / X[2]) }); }
  return { copies: out, sc };
}

const toPic = (kind) => (q) => (kind === 'H' ? [q[0] / (1 + q[2]), q[1] / (1 + q[2])] : [q[0], q[1]]);

/**
 * The curves of a print. opts.looks: which looks of strand count (default: all but 'fill').
 * A closed strand at a copy is one curve. Open strands (one turn each) of one feature on one line are chained in the
 * order they lie along the line; a curve whose turns do not meet end to end is marked broken.
 */
export function curvesOf(m, kind, R, opts = {}) {
  const ents = entriesOf(m, kind, opts), { copies, sc } = copiesOf(m, R), pic = toPic(m.kind), curves = [];
  const byFeat = new Map();
  for (const c of copies) { if (!byFeat.has(c.feat)) byFeat.set(c.feat, []); byFeat.get(c.feat).push(c); }
  for (const { x, strands } of ents) {
    const at = byFeat.get(x.i) || [];
    strands.forEach((s, si) => {
      if (!s || s.length < 2 || s.look === 'fill') return;
      if (!s.open) {
        for (const c of at) {
          const w = s.map((q) => apply(c.T, q)), pts = w.map(pic);
          let area = 0, zmin = Infinity;
          for (let j = 0; j < pts.length; j++) { const a = pts[j], b = pts[(j + 1) % pts.length]; area += a[0] * b[1] - a[1] * b[0]; if (w[j][2] < zmin) zmin = w[j][2]; }
          curves.push({ feat: x.i, kindOf: x.kind, order: x.order, strand: si, level: s.level, closed: true, pts, zmin: m.kind === 'H' ? zmin : null, sigma: area > 0 ? 1 : -1, home: c.p, pieces: [{ from: 0, to: pts.length, p: c.p }] });
        }
        return;
      }
      // open strands: by line (ripples' arcs round a cone point have no line: each is a curve of its own, an open arc)
      const groups = new Map();
      for (const c of at) { const key = c.line === null ? 'c' + groups.size : c.line; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(c); }
      for (const list of groups.values()) {
        const F0 = list[0].T, F0i = m.kind === 'H' ? inv(F0) : null;
        const sorted = list.map((c) => ({ c, u: F0i ? mul(F0i, c.T)[2] : 0 })).sort((a, b) => a.u - b.u);
        const pts = [], pieces = [];
        let zmin = Infinity, broken = false, last = null;
        for (const { c } of sorted) {
          const w = s.map((q) => apply(c.T, q));
          if (last && Math.hypot(w[0][0] - last[0], w[0][1] - last[1], w[0][2] - last[2]) > 1e-5 * (1 + last[2])) broken = true;
          const from = pts.length;
          w.forEach((q, j) => { if (j === 0 && last && !broken) return; pts.push(pic(q)); if (q[2] < zmin) zmin = q[2]; });
          pieces.push({ from: Math.max(0, from - 1), to: pts.length - 1, p: c.p });
          last = w[w.length - 1];
        }
        const d = m.kind === 'H' ? det(F0) : 1;
        curves.push({ feat: x.i, kindOf: x.kind, order: x.order, strand: si, level: s.level, closed: false, arc: list[0].line === null, pts, zmin, sigma: (d > 0) === (list[0].line === null) ? 1 : -1, home: sorted[0].c.p, pieces, broken });
      }
    });
  }
  curves.forEach((c, i) => { c.id = i; });
  return { curves, sc, feats: M.featuresOf(m) };
}

/** Every crossing between two different curves, at least one of which comes within Ra of the middle (H) / of the origin (E). */
export function crossingsOf(curves, { kind = 'H', Ra = 1.6, cell = 0.03 } = {}) {
  const zA = Math.cosh(Ra), near = (c) => (kind === 'H' ? c.zmin <= zA : c.pts.some((q) => Math.hypot(q[0], q[1]) <= Ra));
  // segments within the picture's window
  const lim = kind === 'H' ? Math.tanh((Ra + 3.2) / 2) : Ra + 6, grid = new Map(), segs = [];
  const key = (i, j) => i * 100003 + j;
  for (const c of curves) {
    const n = c.pts.length, m = c.closed ? n : n - 1;
    for (let j = 0; j < m; j++) {
      const a = c.pts[j], b = c.pts[(j + 1) % n];
      if (Math.hypot(a[0], a[1]) > lim && Math.hypot(b[0], b[1]) > lim) continue;
      const id = segs.length;
      segs.push({ c, j, a, b });
      const i0 = Math.floor(Math.min(a[0], b[0]) / cell), i1 = Math.floor(Math.max(a[0], b[0]) / cell), j0 = Math.floor(Math.min(a[1], b[1]) / cell), j1 = Math.floor(Math.max(a[1], b[1]) / cell);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) continue;                 // (a segment across the picture: far out, not one of a central curve)
      for (let u = i0; u <= i1; u++) for (let v = j0; v <= j1; v++) { const k = key(u, v); let g = grid.get(k); if (!g) grid.set(k, (g = [])); g.push(id); }
    }
  }
  const out = [], seen = new Set();
  for (const g of grid.values()) {
    for (let x = 0; x < g.length; x++) for (let y = x + 1; y < g.length; y++) {
      const s = segs[g[x]], t = segs[g[y]];
      if (s.c === t.c || (!near(s.c) && !near(t.c))) continue;
      const kk = g[x] < g[y] ? g[x] * 4000003 + g[y] : g[y] * 4000003 + g[x];
      if (seen.has(kk)) continue;
      const d1x = s.b[0] - s.a[0], d1y = s.b[1] - s.a[1], d2x = t.b[0] - t.a[0], d2y = t.b[1] - t.a[1], den = d1x * d2y - d1y * d2x;
      if (Math.abs(den) < 1e-18) continue;
      const ex = t.a[0] - s.a[0], ey = t.a[1] - s.a[1], u = (ex * d2y - ey * d2x) / den, v = (ex * d1y - ey * d1x) / den;
      if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) continue;
      seen.add(kk);
      const p = [s.a[0] + u * d1x, s.a[1] + u * d1y];
      // cross(dT, dS) > 0: S, as its points run, goes to the left of T
      const cr = d2x * d1y - d2y * d1x, ang = Math.acos(Math.min(1, Math.abs(d1x * d2x + d1y * d2y) / (Math.hypot(d1x, d1y) * Math.hypot(d2x, d2y))));
      out.push({ a: s.c, b: t.c, ta: s.j + u, tb: t.j + v, p, cr, ang });
    }
  }
  return out;
}

/** The crossings seen from each curve: Map(curve id -> [{ t, other, enters (as its points run), over (entering rule: the one that enters the other's inside, run with its own inside on the left, is on top) }]), sorted along it. */
export function alongOf(X) {
  const by = new Map();
  const add = (c, t, other, cr, x) => { if (!by.has(c.id)) by.set(c.id, []); const enters = other.sigma * cr > 0; by.get(c.id).push({ t, other, enters, over: c.sigma * other.sigma * cr > 0, x }); };
  for (const x of X) { add(x.a, x.ta, x.b, x.cr, x); add(x.b, x.tb, x.a, -x.cr, x); }
  for (const l of by.values()) l.sort((p, q) => p.t - q.t);
  return by;
}

/** Hyperbolic distance between two points of the Poincare disc. */
export const discDist = (a, b) => { const d2 = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2, den = (1 - a[0] * a[0] - a[1] * a[1]) * (1 - b[0] * b[0] - b[1] * b[1]); return Math.acosh(1 + (2 * d2) / den); };

export const SURFACES = ['2222', '3333', '2233', '2223', '2345', '22222', '234567', '237', 'o33', 'o3', 'oo', 'o2222', '333*', '33*', '23**', 'o*', '33*23', '22*22', '23i', 'iiii', '22f', 'of', 'fff'];
