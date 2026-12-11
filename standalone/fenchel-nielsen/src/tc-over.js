// tc-over.js — what a generator does, drawn over the pattern ("Time + Color": the pointer on a generator's row).
//
// His words (Thu 10 Dec 2026): "Hovering over the generator should help me visualize what the generator is doing
// geometrically." What is drawn, since his note of Fri 11 Dec 2026 ("too noisy ... just highlight the mirror or the
// rotation generator"): the generator's own line or centre. Until then also the surface's own piece (the part of it
// nearer to the fluid's point p0 than to any copy of p0), a small mark in it that is not its own mirror image, the
// copy of both that the generator makes, and the way p0 goes to its copy. tcGenShapes still finds all of them.
//
// The shapes are found in the frame of the fluid's domain, as rows of points of the model (the plane, the sphere, the
// hyperboloid): tcGenShapes, pure. createTcOverlay puts them on a canvas over the picture.

import { apply3, mul3, invIso, describeIso, cellOutline } from './tc-group.js';

const TAU = 2 * Math.PI;
const mink = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const onH = (q) => [q[0], q[1], Math.hypot(1, q[0], q[1])];

/** The point a part `t` of the shortest way from a to b. */
function between(kind, a, b, t) {
  if (kind === 'E') return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), 1];
  if (kind === 'S') {
    const c = Math.max(-1, Math.min(1, dot3(a, b))), w = Math.acos(c), s = Math.sin(w);
    if (s < 1e-9) return a.slice();
    const ka = Math.sin((1 - t) * w) / s, kb = Math.sin(t * w) / s;
    return unit3([ka * a[0] + kb * b[0], ka * a[1] + kb * b[1], ka * a[2] + kb * b[2]]);
  }
  const ch = Math.max(1, -mink(a, b)), D = Math.acosh(ch), sh = Math.sinh(D);
  if (sh < 1e-9) return a.slice();
  const ka = Math.sinh((1 - t) * D) / sh, kb = Math.sinh(t * D) / sh;
  return onH([ka * a[0] + kb * b[0], ka * a[1] + kb * b[1]]);
}

/** A turn of the model about the point c by the angle `a`, as a function of points. */
function turnAbout(kind, c, a) {
  const cs = Math.cos(a), sn = Math.sin(a);
  if (kind === 'E') return (x) => { const dx = x[0] - c[0], dy = x[1] - c[1]; return [c[0] + cs * dx - sn * dy, c[1] + sn * dx + cs * dy, 1]; };
  if (kind === 'S') return (x) => { const k = dot3(c, x) * (1 - cs), w = cross3(c, x); return unit3([cs * x[0] + sn * w[0] + k * c[0], cs * x[1] + sn * w[1] + k * c[1], cs * x[2] + sn * w[2] + k * c[2]]); };
  // H: the centre is carried to the origin (a turn by −th, then a slide by −d along x), turned there, and carried back
  const r = Math.hypot(c[0], c[1]), th = Math.atan2(c[1], c[0]), d = Math.asinh(r);
  const c1 = Math.cos(th), s1 = Math.sin(th), ch = Math.cosh(d), sh = Math.sinh(d);
  const T = mul3([ch, 0, -sh, 0, 1, 0, -sh, 0, ch], [c1, s1, 0, -s1, c1, 0, 0, 0, 1]), Ti = invIso('H', T);
  const M = mul3(mul3(Ti, [cs, -sn, 0, sn, cs, 0, 0, 0, 1]), T);
  return (x) => onH(apply3(M, x));
}

/**
 * A line of the model as points along it. E: `axis` = { at, dir }; S: the unit normal of its great circle; H: the unit
 * normal n of { ⟨x, n⟩ = 0 }. `near`: the point the row is centred on (its foot on the line); `reach`: how far each way.
 */
function linePoints(kind, axis, near, reach, steps = 96) {
  const out = [];
  if (kind === 'E') {
    const u = axis.dir, s0 = (near[0] - axis.at[0]) * u[0] + (near[1] - axis.at[1]) * u[1];
    for (let k = 0; k <= steps; k++) { const s = s0 + reach * (2 * k / steps - 1); out.push([axis.at[0] + s * u[0], axis.at[1] + s * u[1], 1]); }
    return out;
  }
  if (kind === 'S') {
    const n = axis, u = unit3(Math.abs(n[0]) < 0.9 ? cross3(n, [1, 0, 0]) : cross3(n, [0, 1, 0])), v = cross3(n, u);
    for (let k = 0; k <= steps; k++) { const t = (TAU * k) / steps; out.push([Math.cos(t) * u[0] + Math.sin(t) * v[0], Math.cos(t) * u[1] + Math.sin(t) * v[1], Math.cos(t) * u[2] + Math.sin(t) * v[2]]); }
    return out;
  }
  const { c0, d } = footH(axis, near);
  for (let k = 0; k <= steps; k++) {
    const t = reach * (2 * k / steps - 1), ch = Math.cosh(t), sh = Math.sinh(t);
    out.push(onH([ch * c0[0] + sh * d[0], ch * c0[1] + sh * d[1]]));
  }
  return out;
}

/** H: the foot of the point x on the line with the unit normal n, and the line's unit direction there. */
function footH(n, x) {
  const k = mink(x, n), f = [x[0] - k * n[0], x[1] - k * n[1], x[2] - k * n[2]], l = Math.sqrt(Math.max(1e-300, -mink(f, f)));
  const c0 = [f[0] / l, f[1] / l, f[2] / l], w = cross3(c0, n), d = [w[0], w[1], -w[2]];
  const dl = Math.sqrt(Math.max(1e-300, mink(d, d)));
  return { c0, d: [d[0] / dl, d[1] / dl, d[2] / dl] };
}

/**
 * A motion in two steps: the part of it that a hand could make without lifting the piece off the surface (a turn
 * about a point, a slide along a line; `part(s)`, s from 0 to 1, is that much of it, a function of points), and then,
 * for a motion that turns the surface over, a mirror (`flips`). So a mirror is nothing and then itself; a glide is
 * its slide and then the mirror in its line.
 */
export function motionSteps(kind, M, p0) {
  const what = describeIso(kind, M), id = (x) => x.slice();
  let part = () => id, line = null, centre = null;
  if (what.type === 'turn' || what.type === 'roto') {
    centre = what.centre;
    // (on the sphere a turn has two centres: the one nearer to p0 is shown, and the turn is told about that one)
    let c = what.centre, a = what.angle;
    if (kind === 'S' && dot3(c, p0) < 0) { c = [-c[0], -c[1], -c[2]]; a = -a; }
    centre = c;
    part = (s) => turnAbout(kind, c, s * a);
    if (what.type === 'roto') line = { axis: c, near: p0 };                 // (and then the mirror in the great circle across its axis)
  } else if (what.type === 'slide' || what.type === 'glide') {
    if (kind === 'E') {
      const v = what.dir;
      part = (s) => (x) => [x[0] + s * v[0], x[1] + s * v[1], 1];
      line = { axis: what.type === 'slide' ? { at: [p0[0], p0[1]], dir: what.axis.dir } : what.axis, near: p0 };
    } else if (kind === 'H') {
      const n = what.axis, { c0 } = footH(n, p0), g0 = apply3(M, c0), L = what.length, sh = Math.sinh(L) || 1;
      // (the line's direction, the way the motion goes: c0 is carried along it by L)
      const d = [(g0[0] - Math.cosh(L) * c0[0]) / sh, (g0[1] - Math.cosh(L) * c0[1]) / sh, (g0[2] - Math.cosh(L) * c0[2]) / sh];
      part = (s) => {
        const ch = Math.cosh(s * L), shs = Math.sinh(s * L);
        return (x) => {
          const a = -mink(x, c0), b = mink(x, d), c = mink(x, n);
          return onH([a * (ch * c0[0] + shs * d[0]) + b * (shs * c0[0] + ch * d[0]) + c * n[0], a * (ch * c0[1] + shs * d[1]) + b * (shs * c0[1] + ch * d[1]) + c * n[1]]);
        };
      };
      line = { axis: n, near: p0 };
    }
  } else if (what.type === 'mirror') line = { axis: what.axis, near: p0 };
  return { what, part, flips: !!what.flip, line, centre };
}

/**
 * The shapes that show the generator M of the surface whose piece round p0 has the walls `faces` (matrices):
 *   home, image   the piece and its copy (closed rows of points)
 *   flag, flagImage   the mark in each (three points)
 *   line          the generator's own line: a mirror's, a slide's or a glide's, or null; `dashed` for a glide's
 *   centre        a turn's centre, or null
 *   path          the way p0 goes while the piece is turned or slid (a row of points; a single point for a mirror)
 *   hop           then, for a motion that turns the surface over, the straight way across the mirror to its copy
 *   what          describeIso's account of it
 * Null if the piece has no outline.
 */
export function tcGenShapes(kind, p0, faces, M) {
  const cell = cellOutline(kind, p0, faces, 10);
  if (!cell) return null;
  const st = motionSteps(kind, M, p0), fix = kind === 'H' ? onH : kind === 'S' ? unit3 : (x) => [x[0], x[1], 1];
  const g = (x) => fix(apply3(M, x));
  const path = [];
  const steps = st.what.type === 'mirror' ? 0 : 28;
  for (let k = 0; k <= steps; k++) path.push(st.part(steps ? k / steps : 0)(p0));
  const end = path[path.length - 1], to = g(p0);
  let hop = null;
  if (st.flips) { hop = []; for (let k = 0; k <= 16; k++) hop.push(between(kind, end, to, k / 16)); }
  const far = kind === 'E' ? 40 * Math.max(1e-9, Math.hypot(to[0] - p0[0], to[1] - p0[1]), ...cell.corners.map((c) => Math.hypot(c[0] - p0[0], c[1] - p0[1]))) : 7;
  return {
    what: st.what, home: cell.pts, image: cell.pts.map(g), flag: cell.flag, flagImage: cell.flag.map(g),
    line: st.line ? linePoints(kind, st.line.axis, st.line.near, far) : null, dashed: st.what.type === 'glide' || st.what.type === 'roto',
    centre: st.centre ? fix(st.centre) : null, path, hop, to,
  };
}

/**
 * The overlay. deps: { canvas, getModel(), getDomain() (the fluid's), getGroup() (tcGroup of the surface: kind, p0,
 * faces), getDisc() (toScreen), picToDom(model, domain), ink() → { home, image, halo } colours }.
 * show(M) draws the generator M (a matrix in the frame of the fluid's domain) until hide().
 */
export function createTcOverlay(deps) {
  const canvas = deps.canvas;
  if (!canvas || typeof canvas.getContext !== 'function') return { show() {}, hide() {}, isOn: () => false, carry: () => null, state: () => ({ on: false }) };
  const ctx = canvas.getContext('2d');
  let shown = null, raf = 0, last = null, t0 = 0;

  /** The symmetry (one that costs nothing) that brings the surface's own piece nearest the middle of the view. */
  function homeMotion(kind, d, grp, P, m) {
    if (kind === 'E') {
      const V = m.st.view, det = V[0] * V[4] - V[1] * V[3];
      if (!(Math.abs(det) > 1e-12) || !d.inv || d.rosette) return null;
      // (the middle of the picture, in the plane's own coordinates)
      const cx = (-V[4] * V[2] + V[1] * V[5]) / det, cy = (V[3] * V[2] - V[0] * V[5]) / det;
      const dx = cx - grp.p0[0], dy = cy - grp.p0[1];
      const i = Math.round(d.inv[0] * dx + d.inv[1] * dy), j = d.frieze ? 0 : Math.round(d.inv[2] * dx + d.inv[3] * dy);
      return [1, 0, i * d.e1[0] + j * d.e2[0], 0, 1, i * d.e1[1] + j * d.e2[1], 0, 0, 1];
    }
    if (kind === 'S') {
      const V = P.view, c = [V[6], V[7], V[8]];           // (the point of the sphere in the middle of the globe)
      let best = null, bd = -2;
      for (const k of d.group || []) { const q = apply3(k, grp.p0), v = dot3(q, c); if (v > bd) { bd = v; best = k; } }
      return best ? Array.from(best) : null;
    }
    return null;
  }

  /**
   * The maps the drawing uses between the frame of the fluid's domain and the canvas, in css pixels: `at` (a point of
   * the model to the canvas; null where the chart does not show it), `back` (the other way; null off the chart), and
   * `far` (how far a point of the canvas is from the middle of the picture, in the model's measure: on the hyperbolic
   * plane, and on a globe, where it is the angle from the point that faces the eye; 0 on the plane).
   */
  function mapsOf(m, d, grp, disc) {
    const kind = grp.kind, P = deps.picToDom(m, d);
    if (!P) return null;
    const h = homeMotion(kind, d, grp, P, m), hi = h ? invIso(kind, h) : null;
    let toPic, fromPic;
    if (kind === 'H') { const Pi = invIso('H', P.M); toPic = (x) => onH(apply3(Pi, x)); fromPic = (q) => onH(apply3(P.M, q)); }
    else if (kind === 'E') { const V = m.st.view, Vi = invIso('E', V); toPic = (x) => apply3(V, x); fromPic = (q) => apply3(Vi, q); }
    else { const V = P.view, Vi = invIso('S', V); toPic = (x) => apply3(V, x); fromPic = (q) => apply3(Vi, q); }
    const pic = (s) => { const pt = disc.toPoint(s[0], s[1]); return pt && pt.p && Number.isFinite(pt.p[0]) && Number.isFinite(pt.p[1]) && Number.isFinite(pt.p[2]) ? pt.p : null; };
    return {
      at: (x) => { const q = h ? apply3(h, x) : x; return disc.toScreen(toPic(kind === 'H' ? onH(q) : q)); },
      back: (s) => { const q = pic(s); if (!q) return null; const x = fromPic(q); return hi ? apply3(hi, x) : x; },
      far: (s) => {
        if (kind === 'E') return 0;
        const q = pic(s);
        if (!q) return Infinity;
        return kind === 'H' ? Math.acosh(Math.max(1, q[2])) : (disc.sphereChart === 'globe' ? Math.acos(Math.max(-1, Math.min(1, q[2]))) : 0);
      },
    };
  }

  /**
   * Where the generator that is drawn carries points of the canvas (css pixels; tools/tc-period.mjs measures the
   * film's symmetry with it). Null for a point the chart does not show, whose copy it does not show, or (the
   * hyperbolic plane, a globe) that lies, or whose copy lies, farther than `reach` from the middle of the picture.
   */
  function carry(pts, reach = Infinity) {
    const m = deps.getModel(), d = deps.getDomain(), grp = deps.getGroup(), disc = deps.getDisc();
    if (!shown || !Array.isArray(pts) || !m || !d || !grp || !disc || d.kind !== grp.kind || m.kind !== grp.kind) return null;
    const mp = mapsOf(m, d, grp, disc);
    if (!mp) return null;
    const kind = grp.kind, fix = kind === 'H' ? onH : kind === 'S' ? unit3 : (x) => [x[0], x[1], 1];
    return pts.map((s) => {
      if (!s || !(mp.far(s) <= reach)) return null;
      const x = mp.back(s);
      if (!x) return null;
      const y = mp.at(fix(apply3(shown.M, fix(x))));
      return y && mp.far(y) <= reach ? [y[0], y[1]] : null;
    });
  }

  function draw(now) {
    const m = deps.getModel(), d = deps.getDomain(), grp = deps.getGroup(), disc = deps.getDisc();
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    last = null;
    if (!shown || !m || !d || !grp || !disc || d.kind !== grp.kind || m.kind !== grp.kind) return;
    const kind = grp.kind;
    let shapes = shown.shapes;
    if (!shapes || shown.grp !== grp) { shapes = shown.shapes = tcGenShapes(kind, grp.p0, grp.faces, shown.M); shown.grp = grp; }
    if (!shapes) return;
    const mp = mapsOf(m, d, grp, disc);
    if (!mp) return;
    const at = mp.at;
    const jump = 0.6 * Math.max(W, H);
    /** A row of points as a path on the canvas, broken where the chart does not show it or tears it apart. */
    const trace = (pts, closed) => {
      ctx.beginPath();
      let prev = null, n = 0, first = null;
      for (const x of pts) {
        const s = at(x);
        if (!s || !(Math.abs(s[0]) < 1e5) || !(Math.abs(s[1]) < 1e5)) { prev = null; continue; }
        if (prev && Math.hypot(s[0] - prev[0], s[1] - prev[1]) < jump) ctx.lineTo(s[0], s[1]); else ctx.moveTo(s[0], s[1]);
        if (!first) first = s;
        prev = s; n++;
      }
      if (closed && prev && first && n === pts.length && Math.hypot(first[0] - prev[0], first[1] - prev[1]) < jump) ctx.closePath();
      return n;
    };
    const ink = deps.ink ? deps.ink() : { home: '#ffffff', image: '#ffd640', halo: 'rgba(0,0,0,0.6)' };
    const stroke = (pts, closed, color, width, dash = null) => {
      if (!trace(pts, closed)) return;
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.setLineDash([]); ctx.strokeStyle = ink.halo; ctx.lineWidth = width + 3; ctx.stroke();
      ctx.setLineDash(dash || []); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
      ctx.setLineDash([]);
    };
    // The generator's own line, or its centre, and nothing else: his note of Fri 11 Dec 2026, 10:20, "it's too noisy
    // so I should just highlight the mirror or the rotation generator. Don't draw the extra arrows showing ... the
    // delay that's happening". Until then the surface's piece and its copy were drawn as well, filled, a mark in
    // each, and the way the piece's point goes to its copy, with an arrow's head. (tcGenShapes still finds them:
    // `carry` and the checks use where the piece's point goes.)
    ctx.globalAlpha = 1;
    const dot = (x, r) => { const c = at(x); if (!c) return; ctx.beginPath(); ctx.arc(c[0], c[1], r + 2, 0, TAU); ctx.fillStyle = ink.halo; ctx.fill(); ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, TAU); ctx.fillStyle = ink.image; ctx.fill(); };
    if (kind === 'E' && shapes.what.type === 'slide' && shapes.path.length > 1) {
      // (a slide of the plane has no line of its own: the step it takes is shown, from the piece's point to its copy)
      stroke(shapes.path, false, ink.image, 3);
      dot(shapes.path[0], 4.5); dot(shapes.path[shapes.path.length - 1], 4.5);
    } else if (shapes.line) stroke(shapes.line, false, ink.image, 3, shapes.dashed ? [9, 7] : null);
    if (shapes.centre) {
      const c = at(shapes.centre);
      if (c) {
        // (a turn's centre: a dot, and a ring round it so that it is found on a busy picture)
        ctx.beginPath(); ctx.arc(c[0], c[1], 12.5, 0, TAU); ctx.strokeStyle = ink.halo; ctx.lineWidth = 5; ctx.stroke();
        ctx.beginPath(); ctx.arc(c[0], c[1], 12.5, 0, TAU); ctx.strokeStyle = ink.image; ctx.lineWidth = 2; ctx.stroke();
        ctx.beginPath(); ctx.arc(c[0], c[1], 7, 0, TAU); ctx.fillStyle = ink.halo; ctx.fill();
        ctx.beginPath(); ctx.arc(c[0], c[1], 5, 0, TAU); ctx.fillStyle = ink.image; ctx.fill();
      }
    }
    const o = at(grp.p0), e = at(shapes.to);
    last = { at: o, to: e, type: shapes.what.type, t: now - t0 };
  }

  const tick = (now) => { raf = 0; if (!shown) return; draw(now); raf = requestAnimationFrame(tick); };
  function show(M, look = {}) {
    if (!M) { hide(); return; }
    if (shown && shown.M.length === M.length && shown.M.every((x, i) => x === M[i]) && shown.fillHome === look.fillHome && shown.fillImage === look.fillImage) return;
    shown = { M: Array.from(M), shapes: null, grp: null, fillHome: look.fillHome, fillImage: look.fillImage };
    t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    canvas.hidden = false;
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function hide() {
    if (!shown) return;
    shown = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.hidden = true;
    last = null;
  }
  return {
    show, hide, isOn: () => !!shown, carry,
    /** For the checks: whether a generator is drawn, of what kind, and where its piece's point and that point's copy stand on the canvas. */
    state: () => ({ on: !!shown, type: last ? last.type : null, at: last && last.at ? last.at.slice() : null, to: last && last.to ? last.to.slice() : null }),
  };
}
