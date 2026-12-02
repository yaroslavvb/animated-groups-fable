// paisley.js — the print of the Classification of Surfaces page (its Symmetries tab), on this page.
// Extended to support ideal domains (infinity-mirror orbifolds like 333∗∞, 22∗∞, o∗∞) and 3-feature crowns.

import { apply, mul, inv as inv3 } from '../../classification-of-surfaces/src/sym/geom.js';
import { analyse, tiles } from '../../classification-of-surfaces/src/sym/orbifold.js';
import { design } from '../../classification-of-surfaces/src/sym/motifs.js';
import { parse, domainOf } from '../../classification-of-surfaces/src/sym/catalog.js';
import {
  isIdealPt, parseIdeal, hasInfinity, domainOfIdeal, analyseIdeal, designIdeal, domainAreaH,
} from './ideal.js';

/** How far apart, for comparing only (no acosh): the chord on the plane, minus the Lorentz product on the hyperbolic plane. */
const apart = (G, a, b) => (G.kind === 'H' ? a[2] * b[2] - a[0] * b[0] - a[1] * b[1] : (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));
/** The index of the point of `pts` nearest to p. */
function nearest(G, pts, p) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < pts.length; i++) { const d = apart(G, pts[i], p); if (d < bd) { bd = d; best = i; } }
  return best;
}

/**
 * The line through a and b, as the plane through the origin of the ambient space that holds it (on both geometries a
 * point is [x, y, z]): scaled so that side(m, p) is the distance of p from the line on the plane, and its sinh on the
 * hyperbolic plane.
 */
export function lineOf(G, a, b) {
  const m = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const w = G.kind === 'H' ? Math.sqrt(Math.max(1e-300, m[0] * m[0] + m[1] * m[1] - m[2] * m[2])) : Math.hypot(m[0], m[1]) || 1;
  return [m[0] / w, m[1] / w, m[2] / w];
}
export const side = (m, p) => m[0] * p[0] + m[1] * p[1] + m[2] * p[2];
/** Where a point is on the pane: the Poincaré disc, or the plane itself. */
export const flatOf = (G, p) => (G.kind === 'H' ? [p[0] / (1 + p[2]), p[1] / (1 + p[2])] : [p[0], p[1]]);
/** An order of places that no machine's rounding decides: the higher on the pane first, then the further left. */
export const byPlace = (a, b) => (Math.abs(a[1] - b[1]) > 1e-7 ? b[1] - a[1] : Math.abs(a[0] - b[0]) > 1e-7 ? a[0] - b[0] : 0);
/** side() as a distance: itself on the plane, its asinh on the hyperbolic plane; and back. */
export const toDist = (G, v) => (G.kind === 'H' ? Math.asinh(v) : v), toSide = (G, d) => (G.kind === 'H' ? Math.sinh(d) : d);
/** How far apart two lines that do not meet are (on2: a point of the second). */
const lineGap = (G, m1, m2, on2) => (G.kind === 'H' ? Math.acosh(Math.max(1, Math.abs(m1[0] * m2[0] + m1[1] * m2[1] - m1[2] * m2[2]))) : Math.abs(side(m1, on2)));

function partOf(G, pts, m, sgn, lap, c = 0) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], sa = sgn * (side(m, a) - c) + lap, sb = sgn * (side(m, b) - c) + lap;
    if (sa >= 0) out.push(a);
    if ((sa > 0 && sb < 0) || (sa < 0 && sb > 0)) out.push(G.norm([(a[0] * sb - b[0] * sa) / (sb - sa), (a[1] * sb - b[1] * sa) / (sb - sa), (a[2] * sb - b[2] * sa) / (sb - sa)]));
  }
  return out;
}
const LAP = 0.004;
const CLEAR = 0.012;
const TIGHT = 0.001;
export const TURN = 0.025;

/** A point given in a feature's own frame (the feature at the origin), drawn in toward the feature by the factor s. */
export function drawnIn(G, p, s) {
  if (s === 1) return p;
  if (G.kind !== 'H') return [s * p[0], s * p[1], 1];
  const r = Math.acosh(Math.max(1, p[2])), sh = Math.sinh(r);
  if (sh < 1e-12) return p;
  const k = Math.sinh(s * r) / sh;
  return [k * p[0], k * p[1], Math.cosh(s * r)];
}
/** The middle of an outline. */
export const midOf = (G, pts) => G.norm(pts.reduce((sum, p) => [sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]], [0, 0, 0]).map((x) => x / pts.length));

export function jointOf(G, lifts, shapes, cones, others = []) {
  const l0 = lifts[0];
  let rhoA = Infinity, rhoC = Infinity, sealA = false, sealC = false;
  for (const l of lifts.slice(1).concat(others)) {
    const v0 = toDist(G, side(l0.m, l.on)), v1 = toDist(G, side(l.m, l0.on));
    if (Math.abs(v0) < 1e-5 && Math.abs(v1) < 1e-5) continue;
    const gap = lineGap(G, l0.m, l.m, l.on) / 2;
    if (v0 > 0 && v1 > 0) rhoC = Math.min(rhoC, gap); else if (v0 < 0 && v1 < 0) rhoA = Math.min(rhoA, gap);
  }
  for (const c of cones) {
    const v = toDist(G, side(l0.m, c.p));
    if (Math.abs(v) < 1e-5) { if (c.far) sealC = true; else sealA = true; } else if (v > 0) rhoC = Math.min(rhoC, v); else rhoA = Math.min(rhoA, -v);
  }
  if (sealC) rhoC = 0;
  if (sealA) rhoA = 0;
  const EDGE = 1e-3, from = sealA ? 0 : -(rhoA - EDGE), to = sealC ? 0 : rhoC - EDGE;
  const raw = [];
  for (const sh of shapes) for (const l of lifts) {
    let lo = Infinity, hi = -Infinity;
    for (const q of sh.pts) { const d = side(l.m, q); if (d < lo) lo = d; if (d > hi) hi = d; }
    lo = toDist(G, lo); hi = toDist(G, hi);
    if (hi <= from - CLEAR || lo >= to + CLEAR) continue;
    raw.push([lo, hi]);
  }
  raw.sort((x, y) => x[0] - y[0]);
  const freeAt = (margin) => {
    const out = [];
    let at = from;
    for (const [lo, hi] of raw) { if (lo - margin > at) out.push([at, Math.min(lo - margin, to)]); if (hi + margin > at) at = hi + margin; if (at >= to) break; }
    if (at < to) out.push([at, to]);
    return out;
  };
  const sealFree = (sealA || sealC) && raw.every(([lo, hi]) => !(lo < -1e-4 && hi > 1e-4));
  const widest = (list) => list.reduce((best, g) => (!best || g[1] - g[0] > best[1] - best[0] + 1e-9 ? g : best), null);
  let delta = 0, clear = true, free = [], far = null, near = null;
  for (const margin of [CLEAR, TIGHT]) {
    free = freeAt(margin);
    far = widest(free.map((g) => [Math.max(g[0], 0), g[1]]).filter((g) => g[1] - g[0] > 1e-4));
    near = widest(free.map((g) => [g[0], Math.min(g[1], 0)]).filter((g) => g[1] - g[0] > 1e-4));
    if (far || near) break;
  }
  if (sealC && sealFree) delta = 0;
  else if (far) delta = (far[0] + far[1]) / 2;
  else if (sealA && sealFree) delta = 0;
  else if (near) delta = (near[0] + near[1]) / 2;
  else {
    clear = false;
    let bestCuts = Infinity, bestDepth = Infinity;
    for (let i = 0; i <= 200; i++) {
      const d = from + ((to - from) * i) / 200;
      let cuts = 0, depth = 0;
      for (const [lo, hi] of raw) if (lo + 2 * LAP < d && d < hi - 2 * LAP) { cuts++; depth += Math.min(d - lo, hi - d); }
      if (cuts < bestCuts || (cuts === bestCuts && depth < bestDepth - 1e-9)) { bestCuts = cuts; bestDepth = depth; delta = d; }
    }
  }
  return { delta, clear, rhoA, rhoC, seal: (sealC || sealA) && delta === 0, free };
}

export function createPaisley({ families, centred, GH, GE }) {
  const cache = new Map(), busy = new Set();
  const NONE = [null, null, null, null];

  const stateOf = (k) => {
    const fam = families[k], perm = fam.defaultM.split('').map(Number);
    return { k, perm, orders: perm.map((c) => fam.baseOrders[c]), L: fam.defaultL, tw: fam.defaultTw, b: fam.defaultB ?? 0, tau: fam.defaultTau ?? 0, thetas: new Array(perm.length).fill(0) };
  };

  function frames(G, Dc, mapsC, D, A, ts, mid, reach) {
    const inv = G.inv || inv3;
    const cones = (dom, an) => an.classes.filter((c) => c.kind === 'cone' && c.n > 1 && Number.isFinite(c.n)).map((c) => ({ n: c.n, p: dom.verts[c.verts[0]] }));
    const theirs = cones(Dc, Dc.A), mine = cones(D, A);
    if (theirs.length < 2 || mine.length < 2) return [];
    let pair = null;
    for (let i = 0; i < theirs.length; i++) for (let j = i + 1; j < theirs.length; j++) { const d = G.dist(theirs[i].p, theirs[j].p); if (d > 1e-6 && (!pair || d < pair.d)) pair = { a: theirs[i], b: theirs[j], d }; }
    if (!pair) return [];
    const far = reach + Math.max(G.dist(Dc.at, pair.a.p), G.dist(Dc.at, pair.b.p)) + 1e-3;
    const lifts = [], seen = new Set();
    for (const t of ts) for (const c of mine) {
      const p = G.norm(apply(t.M, c.p)), d = G.dist(p, mid);
      if (d > far + pair.d + 1e-3) continue;
      const f = flatOf(G, p), key = c.n + ':' + Math.round(f[0] * 1e6) + ':' + Math.round(f[1] * 1e6);
      if (seen.has(key)) continue;
      seen.add(key);
      lifts.push({ n: c.n, p, near: d <= far });
    }
    const probe = D.verts.find((v) => G.kind !== 'H' || !isIdealPt(v)) || D.at;
    const cornerC = Dc.verts.find((v) => G.kind !== 'H' || !isIdealPt(v)) || Dc.at;
    const middles = ts.map((t) => apply(t.M, D.at));
    const miss = (g) => {
      const c = apply(g, D.at), i = nearest(G, middles, c);
      return i < 0 ? Infinity : Math.max(G.dist(middles[i], c), G.dist(apply(ts[i].M, probe), apply(g, probe)));
    };
    const want = G.kind === 'H' ? Math.cosh(pair.d) : pair.d * pair.d, slack = 2e-4 * (G.kind === 'H' ? Math.sinh(pair.d) : 2 * pair.d) + 1e-12;
    const out = [];
    for (const [u1, u2] of [[pair.a, pair.b], [pair.b, pair.a]]) {
      for (const w1 of lifts) {
        if (!w1.near || w1.n !== u1.n) continue;
        for (const w2 of lifts) {
          if (w2.n !== u2.n || Math.abs(apart(G, w1.p, w2.p) - want) > slack) continue;
          const F = G.fit(u1.p, u2.p, w1.p, w2.p, false), at = apply(F, Dc.at), corner = apply(F, cornerC);
          if (G.dist(at, mid) > reach) continue;
          if (out.some((c) => G.dist(c.at, at) < 1e-6 && G.dist(c.corner, corner) < 1e-6)) continue;
          const Fi = inv(F);
          let worst = 0;
          for (let e = 0; e < Dc.n && worst < 1e-3; e++) worst = Math.max(worst, miss(mul(F, mul(mapsC[e], Fi))));
          if (worst < 1e-3) out.push({ F, worst, at, corner });
        }
      }
    }
    return out;
  }

  function make(k) {
    const fam = families[k], G = fam.kind === 'E' ? GE : GH, st = stateOf(k), nf = st.perm.length;
    const inv = G.inv || inv3;
    const probePts = [G.origin, G.polar(0.5, 0), G.polar(0.5, Math.PI / 2)];
    const probe = { theta: 0, shapes: [{ pts: probePts, min: 0 }] };
    const base = centred(st, new Array(nf).fill(probe));
    const { D, A } = base;
    const frame = new Array(nf).fill(null);
    base.shapes.forEach((sh, i) => { frame[i] = G.frame(sh.pts[0], sh.pts[1]); });
    const ts = tiles(D, A, { radius: fam.kind === 'E' ? 9 : 9.5, max: 3000, ms: 60000 });

    let shapes = null, view = null, exact = false;
    const sig = parseIdeal(k);
    const idealSig = hasInfinity(sig);
    const D0 = sig ? (idealSig ? domainOfIdeal(sig) : domainOf(parse(k))) : null;
    if (D0 && D0.G.kind === G.kind && D0.n) {
      const A0 = D0.hasIdeal ? analyseIdeal(D0, D0.maps2) : analyse(D0);
      const areaD = D.hasIdeal ? domainAreaH(D, A) : Math.abs(G.area(D.verts));
      const areaD0 = D0.hasIdeal ? domainAreaH(D0, A0) : Math.abs(G.area(D0.verts));
      const z = G.kind === 'E' ? Math.sqrt(areaD / areaD0) : 1;
      const Z = [z, 0, 0, 0, z, 0, 0, 0, 1], Zi = [1 / z, 0, 0, 0, 1 / z, 0, 0, 0, 1], grow = (p) => (z === 1 ? p : apply(Z, p));
      const Dc = { G, n: D0.n, verts: D0.verts.map(grow), at: grow(D0.at), A: A0, hasIdeal: !!D0.hasIdeal };
      const mapsC = A0.maps.map((M) => (z === 1 ? M : mul(Z, mul(M, Zi))));
      const same = Math.abs(areaD0 * z * z - areaD) < 1e-4;
      const pA = base.home[0], pB = base.home[1];
      const finVerts = Dc.verts.filter((v) => G.kind !== 'H' || !isIdealPt(v));
      const reach0 = finVerts.length ? Math.max(...finVerts.map((v) => G.dist(v, Dc.at))) : 3.5;
      const found = same ? frames(G, Dc, mapsC, D, A, ts, G.mix(pA, pB, 0.5), reach0 + 0.8) : [];
      let best = null;
      for (const c of found) {
        const V = mul(G.translate(Dc.at, G.origin), inv(c.F)), a = apply(V, pA), b = apply(V, pB);
        const fa = flatOf(G, a), fb = flatOf(G, b), mid = flatOf(G, G.mix(a, b, 0.5));
        const tilt = Math.abs(Math.atan2(fb[1] - fa[1], fb[0] - fa[0]));
        const score = G.dist(G.mix(a, b, 0.5), G.origin) + 0.25 * tilt + 20 * c.worst;
        if (!best || score < best.score - 1e-7 || (Math.abs(score - best.score) <= 1e-7 && byPlace(mid, best.mid) < 0)) best = { score, F: c.F, V, mid };
      }
      if (best) {
        const rawDesign = D0.hasIdeal ? designIdeal(D0) : design(D0);
        shapes = rawDesign.map((sh) => ({ pts: sh.pts.map((p) => G.norm(apply(best.F, grow(p)))), min: sh.min }));
        view = G.fix ? G.fix(best.V, 1) : best.V;
        exact = true;
      }
    }
    if (!shapes) {
      const rawDesign = D.hasIdeal ? designIdeal(D) : design(D);
      shapes = rawDesign.map((sh) => ({ pts: sh.pts.slice(), min: sh.min }));
    }

    const tied = tie(G, fam, st.perm, base, frame, ts, shapes, null);
    const print = { k, perm: st.perm.slice(), twBase: st.tw, fit: tied.fit, specs: tied.specs };
    return { specs: tied.specs, print, view, exact, tied: tied.tied, count: shapes.length, split: tied.parts > shapes.length, joint: tied.joint };
  }

  function retie(state, pr) {
    const fam = families[state.k], G = fam.kind === 'E' ? GE : GH, nf = state.perm.length;
    const probePts = [G.origin, G.polar(0.5, 0), G.polar(0.5, Math.PI / 2)];
    const base = centred(state, Array.from({ length: nf }, (_, f) => ({ theta: state.thetas[f] || 0, shapes: [{ pts: probePts, min: 0 }] })));
    const frame = base.shapes.map((sh) => G.frame(sh.pts[0], sh.pts[1]));
    const ts = tiles(base.D, base.A, { radius: fam.kind === 'E' ? 9 : 9.5, max: 3000, ms: 60000 });
    const shown = centred(state, specsAt(pr, state) || pr.specs).shapes.map((sh) => ({ pts: sh.pts, min: sh.min }));
    const tied = tie(G, fam, state.perm, base, frame, ts, shown, state.thetas);
    return { k: state.k, perm: state.perm.slice(), twBase: state.tw, fit: tied.fit, specs: tied.specs, joint: tied.joint, tied: tied.tied };
  }

  function scaleAt(pr, state) {
    if (!pr || !(pr.fit < 1) || pr.perm.join('') !== state.perm.join('')) return 1;
    let d = Math.abs(state.tw - pr.twBase);
    d = Math.min(d, Math.abs(1 - d));
    const x = Math.min(1, d / TURN);
    return pr.fit + (1 - pr.fit) * (1 - x) * (1 - x);
  }
  function specsAt(pr, state) {
    if (!pr) return null;
    const sc = scaleAt(pr, state);
    if (sc === 1) return pr.specs;
    const G = families[state.k].kind === 'E' ? GE : GH;
    return pr.specs.map((sp) => sp && { theta: sp.theta, shapes: sp.shapes.map((sh) => ({ pts: sh.pts.map((q) => drawnIn(G, q, sc)), min: sh.min })) });
  }

  function liftsOf(G, model, ts, anchorSlots, reach) {
    const [a0, b0] = model.cutSeg, out = [], seen = new Set(), lim = toSide(G, reach);
    const put = (M) => {
      const a = M ? apply(M, a0) : a0, b = M ? apply(M, b0) : b0;
      let m = lineOf(G, a, b);
      if (M && Math.abs(side(m, G.origin)) > lim) return;
      let s = 0;
      for (const slot of anchorSlots) { const h = model.home[slot], v = side(m, M ? apply(M, h) : h); s += slot < 2 ? -v : v; }
      if (s < 0) m = [-m[0], -m[1], -m[2]];
      const key = Math.round(m[0] * 1e5) + ':' + Math.round(m[1] * 1e5) + ':' + Math.round(m[2] * 1e5);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ m, on: G.mix(a, b, 0.5) });
    };
    put(null);
    for (const t of ts) put(t.M);
    return out;
  }

  function tie(G, fam, perm, model, frame, ts, shapes, thetas) {
    const inv = G.inv || inv3;
    const nf = perm.length;
    // Anchor features that can carry commas: for 4-feature families all cone points; for 3-feature crowns also the mirror/handle anchors
    let anchorFeats;
    if (fam.mode === 'crown') anchorFeats = [0, 1, 2];
    else if (fam.mode === 'handle-crown') anchorFeats = [0, 1, 2];
    else anchorFeats = Array.from({ length: nf }, (_, f) => f).filter((f) => fam.baseOrders[f] > 1);

    const homes = anchorFeats.map((f) => { const slot = perm.indexOf(f), p = model.home[slot]; return { f, far: slot >= 2, copies: ts.map((t) => apply(t.M, p)) }; });
    const lifts = model.cutSeg && anchorFeats.length ? liftsOf(G, model, ts, anchorFeats.map((f) => perm.indexOf(f)), G.kind === 'E' ? 8 : 6) : [];
    const cones = [];
    for (const h of homes) for (const p of h.copies) cones.push({ p, far: h.far });
    const together = (x, q, c) => { for (const l of lifts) { const u = side(l.m, q) - c; if (Math.abs(u) < 1e-7 || (side(l.m, x) - c) * u < 0) return false; } return true; };

    const assign = (parts, c) => {
      for (const pc of parts) pc.mid = midOf(G, pc.pts);
      parts.sort((x, y) => x.j - y.j || byPlace(flatOf(G, x.mid), flatOf(G, y.mid)));
      const has = new Array(nf).fill(0), out = [];
      for (const pc of parts) {
        const mid = pc.mid, near = [], any = [];
        for (const h of homes) {
          const order = h.copies.map((q, i) => [apart(G, q, mid), i]).sort((x, y) => (Math.abs(x[0] - y[0]) > 1e-9 * Math.max(1, Math.abs(x[0])) ? x[0] - y[0] : byPlace(flatOf(G, h.copies[x[1]]), flatOf(G, h.copies[y[1]])) || x[1] - y[1]));
          if (order.length) any.push({ d: G.dist(h.copies[order[0][1]], mid), f: h.f, i: order[0][1], q: h.copies[order[0][1]] });
          for (let j = 0; j < Math.min(order.length, 60); j++) {
            const i = order[j][1];
            if (together(mid, h.copies[i], c)) { near.push({ d: G.dist(h.copies[i], mid), f: h.f, i, q: h.copies[i] }); break; }
          }
        }
        const pool = near.length ? near : any;
        if (!pool.length) continue;
        const dmin = Math.min(...pool.map((x) => x.d));
        const cands = pool.filter((x) => x.d <= 1.125 * dmin + 1e-6);
        cands.sort((x, y) => (has[x.f] - has[y.f]) || (Math.abs(x.d - y.d) > 1e-6 ? x.d - y.d : x.f - y.f));
        const pick = cands[0];
        has[pick.f]++;
        const fwd = mul(ts[pick.i].M, frame[pick.f]);
        out.push({ pc, f: pick.f, q: pick.q, fwd, back: inv(fwd) });
      }
      return out;
    };

    const whole = () => shapes.map((sh, j) => ({ pts: sh.pts, min: sh.min, j }));
    let joint = lifts.length ? jointOf(G, lifts, shapes, cones) : { delta: 0, clear: true, rhoA: 0, rhoC: 0, seal: false, free: [] };
    let ties = null, fit = 1;
    if (joint.clear) ties = assign(whole(), toSide(G, joint.delta));
    else {
      const loose = assign(whole(), toSide(G, joint.delta));
      const drawn = (sc) => loose.map((t) => ({ pts: t.pc.pts.map((q) => G.norm(apply(t.fwd, drawnIn(G, G.norm(apply(t.back, q)), sc)))), min: t.pc.min }));
      const fits = (sc) => {
        const sh = drawn(sc), j = jointOf(G, lifts, sh, cones);
        if (!j.clear) return null;
        const c = toSide(G, j.delta);
        for (let i = 0; i < sh.length; i++) if (!together(midOf(G, sh[i].pts), loose[i].q, c)) return null;
        return j;
      };
      let lo = 0, hi = 0, found = null;
      for (let sc = 0.96; sc >= 0.34 && !found; sc -= 0.04) { const j = fits(sc); if (j) { found = j; lo = sc; hi = sc + 0.04; } }
      if (found) {
        for (let it = 0; it < 6; it++) { const mid = (lo + hi) / 2, j = fits(mid); if (j) { lo = mid; found = j; } else hi = mid; }
        fit = lo * 0.985;
        joint = { ...(fits(fit) || found), clear: true, fitted: true };
        ties = loose;
      }
    }
    if (!ties) {
      const c = toSide(G, joint.delta);
      let parts = whole();
      for (const l of lifts) {
        let crossed = false;
        for (const pc of parts) {
          let lo = Infinity, hi = -Infinity;
          for (const p of pc.pts) { const d = side(l.m, p) - c; if (d < lo) lo = d; if (d > hi) hi = d; }
          pc.lo = lo; pc.hi = hi;
          if (lo < -2 * LAP && hi > 2 * LAP) crossed = true;
        }
        if (!crossed) continue;
        const next = [];
        for (const pc of parts) {
          if (!(pc.lo < -2 * LAP && pc.hi > 2 * LAP)) { next.push(pc); continue; }
          for (const sgn of [1, -1]) { const pts = partOf(G, pc.pts, l.m, sgn, LAP, c); if (pts.length >= 3) next.push({ pts, min: pc.min, j: pc.j }); }
        }
        parts = next;
      }
      ties = assign(parts, c);
    }

    const out = new Array(nf).fill(null), tied = [];
    for (const f of anchorFeats) out[f] = { theta: thetas ? thetas[f] || 0 : 0, shapes: [] };
    for (const t of ties) {
      out[t.f].shapes.push({ pts: t.pc.pts.map((q) => G.norm(apply(t.back, q))), min: t.pc.min });
      tied.push(t.f);
    }
    return { specs: out, tied, parts: ties.length, joint, fit };
  }

  const get = (k) => {
    if (cache.has(k)) return cache.get(k);
    if (busy.has(k)) return null;
    busy.add(k);
    let made = null;
    try { made = make(k); } catch (err) { made = { specs: NONE, print: null, view: null, exact: false, tied: [], count: 0, split: false, joint: null, error: String(err && err.message) }; }
    busy.delete(k);
    cache.set(k, made);
    return made;
  };

  return {
    specs: (k) => { const m = get(k); return m ? m.specs : NONE; },
    view: (k) => { const m = get(k); return m && m.view ? m.view.slice() : null; },
    info: (k) => { const m = get(k); return m ? { exact: m.exact, shapes: m.count, split: m.split, joint: m.joint && { delta: m.joint.delta, clear: m.joint.clear, seal: !!m.joint.seal, fitted: !!m.joint.fitted, rhoA: m.joint.rhoA, rhoC: m.joint.rhoC }, fit: m.print ? m.print.fit : 1, tied: m.tied.slice(), error: m.error || null } : null; },
    print: (k) => { const m = get(k); return m ? m.print : null; },
    retie, specsAt, scaleAt,
  };
}
