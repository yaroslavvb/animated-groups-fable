// unfold-lead.js — where a point of The Folding's closed surface starts on the page's figure, for the four flat
// surfaces whose figure is not a ball of cone points or a plate: the tube (**), the Möbius band (*x), the ball with a
// handle (o) and the ball with two cone points and a mirror's neck (22*). Pure: no DOM, no WebGL.
//
// His words, 10 Dec 2026: "Some of the wallpaper groups: the transition is a little clunky. Make the transition
// better." Until then these four went from the page's figure to The Folding's by a fade: two different shapes, one
// through the other, for a second and a half. Here each gets a motion, as the pillows and the plates have: every
// point of the sheet starts on the page's own figure and travels straight to where The Folding has it.
//
// Each plan answers, for unfold.js's placeOnFigure:
//   kind    the name of the motion ('tube', 'band', 'handle', 'pouch')
//   turn    how The Folding's world is to stand in the picture's plane for this figure (radians), or undefined to
//           keep the stand-in's
//   match   Map: a class of marked points -> the page's feature it is, where the plan decides it (the pouch)
//   make(sim) -> start(x, y, z, sd, out): for a point of the closed surface (The Folding's coordinates; sd: +1 the
//           leaf toward the eye, -1 the other), where it starts, in the WORLD. sim is the place (toWorld, sc).
// A plan is null where the figure is not the one it knows: the caller then fades, as before.
//
// The page's figure, as figure.js poses it and gl3.js draws it (the world's y is toward the eye at home, z is up):
//   **   pieces[0].tube: variant 'annulus', an upright cylinder of radius waistR and half height halfH about the
//        piece's middle (gl3-mesh.js, emitTube).
//   *x   variant 'mobius': the band (waistR + w cos(u/2)) (cos u, sin u), w sin(u/2), w in [-halfH, halfH], tipped
//        back by MOBIUS_TILT about the world's x (gl3-mesh.js's own number, read from there). Its half twist is left-handed. The Folding's own band is the mirror
//        image (its ring is drawn in a left-handed frame: folds/roll.js, mobiusFold), and no motion takes a band to
//        its mirror image without passing through itself: unfold.js asks The Folding for the other twist
//        (tune.twist -1), which it has always offered.
//   o    a ball with two ports and one handle: a tube of radius rho along tubes[0].path, from rim to rim.
//   22*  a ball with two spikes and a neck that ends in the mirror's rim.
// A neck's profile is gl3.js's neckRings (a Hermite curve from the ball to the rim), a spike's is spikeRings
// (R + h (1 - g / th0)^1.5 at the angle g from its axis): both are repeated here, and test/unfold-lead.test.js holds
// them to the page's own numbers.

import { MOBIUS_TILT, MOBIUS_FLARE } from './gl3-mesh.js';

export { MOBIUS_TILT, MOBIUS_FLARE };

const TAU = 2 * Math.PI;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clampNum = (x, a, b) => (x < a ? a : x > b ? b : x);
const unit3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

/**
 * A neck's profile (gl3.js, neckRings): for the angle g from the neck's axis, how far the surface is from the ball's
 * middle. R: the ball's radius; e: the end ({ thB, rimH, rimR, blend }).
 * -> { rim: the angle of the rim, foot: where the neck leaves the ball (thB), at(g) }
 * Past the foot it is the ball's own radius; inside the rim, the rim's.
 */
export function neckProfile(R, e, m = 64) {
  const thB = e.thB, p0x = R * Math.cos(thB), p0y = R * Math.sin(thB), p1x = e.rimH, p1y = e.rimR;
  const t0x = Math.sin(thB), t0y = -Math.cos(thB);
  const chx = p1x - p0x, chy = p1y - p0y, L = Math.hypot(chx, chy);
  let t1x = L > 1e-6 ? chx / L : t0x, t1y = L > 1e-6 ? chy / L : t0y;
  const blend = Number.isFinite(e.blend) ? e.blend : 0;
  t1x = t1x + (1 - t1x) * blend; t1y = t1y * (1 - blend);
  const l1 = Math.hypot(t1x, t1y) || 1; t1x /= l1; t1y /= l1;
  const G = new Float64Array(m + 1), Rd = new Float64Array(m + 1);
  for (let i = 0; i <= m; i++) {
    const t = i / m, h00 = 2 * t * t * t - 3 * t * t + 1, h10 = t * t * t - 2 * t * t + t, h01 = -2 * t * t * t + 3 * t * t, h11 = t * t * t - t * t;
    const A = h00 * p0x + h10 * t0x * L + h01 * p1x + h11 * t1x * L, B = Math.max(0, h00 * p0y + h10 * t0y * L + h01 * p1y + h11 * t1y * L);
    G[i] = Math.atan2(B, A); Rd[i] = Math.hypot(A, B);
  }
  // (the angle falls from the foot to the rim: where the curve should turn back for a moment, the table is held level)
  for (let i = 1; i <= m; i++) if (G[i] > G[i - 1]) G[i] = G[i - 1];
  const rim = G[m], foot = G[0];
  return {
    rim, foot, rimRadius: Rd[m],
    at(g) {
      if (!(g < foot)) return R;
      if (g <= rim) return Rd[m];
      let lo = 0, hi = m;                                                     // G[lo] >= g > G[hi]
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (G[mid] >= g) lo = mid; else hi = mid; }
      const d = G[lo] - G[hi], f = d > 1e-12 ? (G[lo] - g) / d : 0;
      return Rd[lo] + (Rd[hi] - Rd[lo]) * f;
    },
  };
}

/**
 * How far a ball of the page's figure reaches along a direction: its radius, with its spikes and its necks.
 * piece: a pose's piece with no shape of its own ({ c, R, ends }). -> (d: unit) => the distance from its middle, or
 * null for a ball with an end this does not know (a cross-cap, a cusp).
 */
export function ballReach(piece) {
  const R = piece.R, spikes = [], necks = [];
  for (const e of piece.ends || []) {
    if (e.kind === 'spike' && !e.cusp) spikes.push({ dir: e.dir, th0: e.th0, h: e.h });
    else if ((e.kind === 'neck' || e.kind === 'port' || e.kind === 'mirror') && Number.isFinite(e.thB) && Number.isFinite(e.rimH) && Number.isFinite(e.rimR)) necks.push({ dir: e.dir, prof: neckProfile(R, e) });
    else return null;
  }
  return (d) => {
    let r = R;
    for (const s of spikes) { const g = Math.acos(clampNum(dot(d, s.dir), -1, 1)); if (g < s.th0) r += s.h * Math.pow(1 - g / s.th0, 1.5); }
    for (const k of necks) { const g = Math.acos(clampNum(dot(d, k.dir), -1, 1)); if (g < k.prof.foot) r = k.prof.at(g); }
    return r;
  };
}

// ---- ** : the tube ---------------------------------------------------------------------------------------------------

/**
 * The tube: both are cylinders, and The Folding's stands upright on the page (STAND_TURN). A point keeps its
 * direction from the axis and its share of the length: the tube only changes its proportions.
 */
function tubePlan(scene, pose) {
  const p = pose.pieces.length === 1 ? pose.pieces[0] : null, tb = p && p.tube, P = scene.fold && scene.fold.params;
  if (!tb || tb.variant !== 'annulus' || tb.style === 'funnel' || (tb.corners || []).length || (tb.corners2 || []).length) return null;
  if (!P || !P.roll || !P.center || !(P.radius > 0) || !(tb.waistR > 0) || !(tb.halfH > 0)) return null;
  // (The Folding's tube: a circle of P.radius about the line through P.center across the roll)
  const ax = [-P.roll[1], P.roll[0]];
  let lo = Infinity, hi = -Infinity;
  for (let v = 0; v < scene.n; v++) { const h = (scene.pos[3 * v] - P.center[0]) * ax[0] + (scene.pos[3 * v + 1] - P.center[1]) * ax[1]; if (h < lo) lo = h; if (h > hi) hi = h; }
  if (!(hi > lo)) return null;
  const mid = (lo + hi) / 2, half = (hi - lo) / 2;
  return {
    kind: 'tube',
    make(sim) {
      // (the axis in the world; the page's is the world's z)
      const o = sim.toWorld([P.center[0], P.center[1], P.center[2]]), a1 = sim.toWorld([P.center[0] + ax[0], P.center[1] + ax[1], P.center[2]]);
      const aw = unit3([a1[0] - o[0], a1[1] - o[1], a1[2] - o[2]]);
      if (Math.abs(aw[2]) < 0.999) return null;                               // (not upright: no motion)
      const up = aw[2] < 0 ? -1 : 1, W = [0, 0, 0];
      return (x, y, z, sd, out) => {
        sim.toWorld([x, y, z], W);
        const h = ((x - P.center[0]) * ax[0] + (y - P.center[1]) * ax[1] - mid) / half;
        let rx = W[0] - o[0], ry = W[1] - o[1];
        const l = Math.hypot(rx, ry);
        if (l > 1e-9) { rx /= l; ry /= l; } else { rx = 0; ry = 1; }
        out[0] = p.c[0] + tb.waistR * rx; out[1] = p.c[1] + tb.waistR * ry; out[2] = p.c[2] + up * h * tb.halfH;
        return out;
      };
    },
  };
}

// ---- *x : the Möbius band --------------------------------------------------------------------------------------------

/**
 * The band: The Folding's is (R + c cos al) (cos th n + sin th d) + c sin al z, al = chi th, about its middle, with
 * n across the strip and d along it; the page's is the same band with u for th, in its own frame. With the page's
 * twist (chi < 0) and n standing where the page's band lies flat (the turn below), the two differ by the tip of the
 * page's band and by their proportions alone.
 */
function bandPlan(scene, pose) {
  const p = pose.pieces.length === 1 ? pose.pieces[0] : null, tb = p && p.tube, P = scene.fold && scene.fold.params;
  if (!tb || tb.variant !== 'mobius' || !P || !P.along || !P.across || !P.center || !(P.ringRadius > 0) || !(P.halfWidth > 0)) return null;
  if (!(P.twist < 0)) return null;                                           // (the mirror image of the page's band)
  const n = P.across, d = P.along, C = P.center, chi = P.twist / 2, flare = !!(tb.flare && tb.flare[0]);
  const ct = Math.cos(MOBIUS_TILT), st = Math.sin(MOBIUS_TILT);
  return {
    kind: 'band',
    // (n, the way the band lies flat, to the world's +x, where the page's does. The Folding's x, y stand on U, V
    // turned by `turn`, and U is the world's -x: a direction at the angle a of The Folding's plane is seen at
    // a + turn, and the world's +x at pi)
    turn: Math.PI - Math.atan2(n[1], n[0]),
    make() {
      return (x, y, z, sd, out) => {
        const X = (x - C[0]) * n[0] + (y - C[1]) * n[1], Y = (x - C[0]) * d[0] + (y - C[1]) * d[1], Z = z - C[2];
        const th = Math.atan2(Y, X), al = chi * th, c = (Math.hypot(X, Y) - P.ringRadius) * Math.cos(al) + Z * Math.sin(al);
        const s = clampNum(c / P.halfWidth, -1.5, 1.5), w = s * tb.halfH * (flare ? 1 + MOBIUS_FLARE * s * s : 1);
        const thA = th / 2, rad = tb.waistR + w * Math.cos(thA), lx = rad * Math.cos(th), ly = rad * Math.sin(th), lz = w * Math.sin(thA);
        out[0] = p.c[0] + lx; out[1] = p.c[1] + ly * ct - lz * st; out[2] = p.c[2] + ly * st + lz * ct;
        return out;
      };
    },
  };
}

// ---- o : the ball with a handle --------------------------------------------------------------------------------------

/**
 * The ball with a handle is a torus whose way round the ring goes up the handle and back through the ball, and whose
 * way round the tube goes round the handle. On the ball, the circles round the tube are the circles of the pencil
 * that holds the two rims (each a circle about a point of the plane of the handle, none meeting another): from one
 * rim, widening to the great circle half-way, to the other rim. Each circle, on the ball and on the handle, is
 * measured from its side away from the hole toward the eye, as The Folding's ring is.
 *
 * A point of the ring takes the circle whose middle is seen from the ring's middle in the same direction, so the
 * circles' middles travel straight outward or inward and nothing slides round the ring.
 */
function handlePlan(scene, pose) {
  const ball = pose.pieces.length === 1 ? pose.pieces[0] : null, tubes = pose.tubes || [], P = scene.fold && scene.fold.params;
  if (!ball || ball.shape || tubes.length !== 1 || !P || !P.center || !(P.ringRadius > 0) || !(P.tubeRadius > 0)) return null;
  const ports = (ball.ends || []).filter((e) => e.kind === 'port');
  if (ports.length !== 2 || ball.ends.length !== 2) return null;
  const tb = tubes[0], path = tb.path, rho = tb.rho, reach = ballReach(ball);
  if (!reach || !path || path.length < 3 || !(rho > 0)) return null;
  const c0 = ball.c, Y = [0, 1, 0];
  // (the handle lies in the plane y = the ball's middle: the picture's plane at home)
  if (ports.some((e) => Math.abs(e.dir[1]) > 1e-6) || path.some((q) => Math.abs(q[1] - c0[1]) > 1e-6)) return null;
  // the path from port A to port B
  const near = (q, e) => Math.hypot(q[0] - e.rimC[0], q[1] - e.rimC[1], q[2] - e.rimC[2]);
  const A = near(path[0], ports[0]) <= near(path[0], ports[1]) ? ports[0] : ports[1], B = A === ports[0] ? ports[1] : ports[0];
  const gr = Math.atan2(A.rimR, A.rimH);
  if (Math.abs(Math.atan2(B.rimR, B.rimH) - gr) > 1e-6 || Math.abs(A.rimR - rho) > 0.05 * rho) return null;
  // the frame of the plane: m between the two ports, ex from A's side to B's
  const sx = A.dir[0] + B.dir[0], sz = A.dir[2] + B.dir[2], dx = B.dir[0] - A.dir[0], dz = B.dir[2] - A.dir[2];
  const ls = Math.hypot(sx, sz), ld = Math.hypot(dx, dz);
  if (!(ls > 1e-6) || !(ld > 1e-6)) return null;
  const m = [sx / ls, 0, sz / ls], ex = [dx / ld, 0, dz / ld], delta = Math.atan2(ld / 2, ls / 2);
  if (!(delta > gr + 1e-3)) return null;
  // the pencil: its two limit points at the angles -+alpha from m, tan(alpha / 2) = k
  const zin = Math.tan((delta - gr) / 2), k = Math.sqrt(Math.tan((delta + gr) / 2) * zin), s0 = Math.log((k + zin) / (k - zin));
  const W3 = [0, 0, 0];
  /** The ball's circle at s (s0: B's rim; -s0: A's): the point at the angle f round it (0: away from the hole; pi/2: toward the eye). */
  const onBall = (s, f, out) => {
    const tin = 2 * Math.atan(k * Math.tanh(s / 2)), tout = 2 * Math.atan2(k * Math.cosh(s / 2), Math.sinh(s / 2));
    const tc = (tin + tout) / 2, g = (tout - tin) / 2, cg = Math.cos(g), sg = Math.sin(g), cf = Math.cos(f), sf = Math.sin(f);
    // (in the plane's frame: n = sin tc ex + cos tc m, e1 = cos tc ex - sin tc m)
    const a = cg * Math.sin(tc) + sg * cf * Math.cos(tc), b = cg * Math.cos(tc) - sg * cf * Math.sin(tc);
    W3[0] = a * ex[0] + b * m[0]; W3[1] = sg * sf; W3[2] = a * ex[2] + b * m[2];
    const r = reach(W3);
    out[0] = c0[0] + r * W3[0]; out[1] = c0[1] + r * W3[1]; out[2] = c0[2] + r * W3[2];
    return out;
  };
  // the handle: its line by arc length, from A's rim to B's
  const acc = [0];
  for (let i = 1; i < path.length; i++) acc.push(acc[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]));
  const total = acc[acc.length - 1];
  const fromA = near(path[0], A) <= near(path[path.length - 1], A);
  // (the line's direction at each of its points, as gl3.js's tube has it: out of the port at its first point, into the
  // other port at its last, and along its neighbours between)
  const first = fromA ? A : B, last = fromA ? B : A, nP = path.length;
  const dirAt = path.map((q, i) => (i === 0 ? unit3(first.dir) : i === nP - 1 ? unit3([-last.dir[0], -last.dir[1], -last.dir[2]]) : unit3([path[i + 1][0] - path[i - 1][0], path[i + 1][1] - path[i - 1][1], path[i + 1][2] - path[i - 1][2]])));
  const tan = [0, 0, 0], mid = [0, 0, 0];
  /** The handle's line at u (0: A's rim, 1: B's): its point (mid) and its direction from A to B (tan), in the world. */
  const onLine = (u) => {
    const s = (fromA ? u : 1 - u) * total, sg = fromA ? 1 : -1;
    let i = 1;
    while (i < acc.length - 1 && acc[i] < s) i++;
    const f = acc[i] > acc[i - 1] ? Math.max(0, Math.min(1, (s - acc[i - 1]) / (acc[i] - acc[i - 1]))) : 0, a = path[i - 1], b = path[i], ta = dirAt[i - 1], tb3 = dirAt[i];
    mid[0] = a[0] + (b[0] - a[0]) * f; mid[1] = a[1] + (b[1] - a[1]) * f; mid[2] = a[2] + (b[2] - a[2]) * f;
    const q = unit3([sg * (ta[0] + (tb3[0] - ta[0]) * f), 0, sg * (ta[2] + (tb3[2] - ta[2]) * f)]);
    tan[0] = q[0]; tan[1] = 0; tan[2] = q[2];
  };
  /** The handle's circle at u: the point at the angle f round it. Away from the hole is the line's direction turned a quarter, from ex toward m. */
  const onHandle = (u, f, out) => {
    onLine(u);
    const ta = tan[0] * ex[0] + tan[2] * ex[2], tb2 = tan[0] * m[0] + tan[2] * m[2];        // (in the plane's frame)
    const oa = -tb2, ob = ta, cf = Math.cos(f), sf = Math.sin(f);
    out[0] = mid[0] + rho * cf * (oa * ex[0] + ob * m[0]); out[1] = mid[1] + rho * sf; out[2] = mid[2] + rho * cf * (oa * ex[2] + ob * m[2]);
    return out;
  };
  return {
    kind: 'handle',
    /** Where the handle's waist is seen from: the seam round the tube opens there. (unfold.js works the turn out.) */
    waist: path[path.length >> 1].slice(),
    make(sim) {
      const Cw = sim.toWorld([P.center[0], P.center[1], P.center[2]]), Rr = sim.sc * P.ringRadius;
      const inPlane = (X) => [(X[0] - Cw[0]) * ex[0] + (X[2] - Cw[2]) * ex[2], (X[0] - Cw[0]) * m[0] + (X[2] - Cw[2]) * m[2]];
      // the way round: K steps of the handle from A to B, then K of the ball from B back to A; for each, the
      // direction its circle's middle is seen in from the ring's middle
      const K = 192, om = new Float64Array(2 * K + 1), q0 = [0, 0, 0], q1 = [0, 0, 0];
      const middle = (i) => {
        if (i <= K) { onLine(i / K); return inPlane(mid); }
        const s = s0 - ((i - K) / K) * 2 * s0;
        onBall(s, 0, q0); onBall(s, Math.PI, q1);
        return inPlane([(q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2, (q0[2] + q1[2]) / 2]);
      };
      let way = 0;
      for (let i = 0; i <= 2 * K; i++) {
        const q = middle(i), a = Math.atan2(q[1], q[0]);
        if (i === 0) { om[0] = a; continue; }
        let d = a - om[i - 1];
        d -= TAU * Math.round(d / TAU);
        om[i] = om[i - 1] + d;
        if (i === 1) way = d < 0 ? -1 : 1;
        if (!(d * way > 0)) return null;                                      // (the ring's middle does not see the way round in order)
      }
      if (Math.abs(Math.abs(om[2 * K] - om[0]) - TAU) > 1e-3) return null;
      const W = [0, 0, 0];
      return (x, y, z, sd, out) => {
        sim.toWorld([x, y, z], W);
        const q = inPlane(W), rr = Math.hypot(q[0], q[1]), f = Math.atan2(W[1] - Cw[1], rr - Rr);
        // (the ring's angle, brought into the table's span)
        let a = Math.atan2(q[1], q[0]) - om[0];
        a = way > 0 ? a - TAU * Math.floor(a / TAU) : a - TAU * Math.ceil(a / TAU);
        a += om[0];
        let lo = 0, hi = 2 * K;
        while (hi - lo > 1) { const mi = (lo + hi) >> 1; if ((om[mi] - a) * way <= 0) lo = mi; else hi = mi; }
        const dd = om[hi] - om[lo], g = lo + (Math.abs(dd) > 1e-12 ? (a - om[lo]) / dd : 0);
        if (g <= K) return onHandle(g / K, f, out);
        return onBall(s0 - ((g - K) / K) * 2 * s0, f, out);
      };
    },
  };
}

// ---- 22* : the ball with two cone points and a mirror's neck ------------------------------------------------------------

/**
 * The pouch: two leaves over one rectangle, joined along three sides (the crease, the seam, and the side folded on
 * itself between the two cone points) and open along the fourth, the mirror. On the ball the leaf toward the eye is
 * the half toward the eye less the mouth of the neck, the other leaf the other half; their common rim is the great
 * circle in the picture's plane: from the mouth round to one spike (the crease), on through the point behind the
 * neck to the other spike (the side between the cone points), and back to the mouth (the seam). A point of a leaf
 * is as far along the line from the leaf's middle to its rim as its start is from the half's pole to that rim's
 * place on the ball.
 */
function pouchPlan(scene, pose, feats) {
  const ball = pose.pieces.length === 1 ? pose.pieces[0] : null;
  if (!ball || ball.shape || (pose.tubes || []).length || scene.group.fold !== 'hinge') return null;
  const ends = ball.ends || [], spikes = ends.filter((e) => e.kind === 'spike' && !e.cusp), necks = ends.filter((e) => e.kind === 'mirror' || e.kind === 'neck');
  if (ends.length !== 3 || spikes.length !== 2 || necks.length !== 1) return null;
  const neck = necks[0], reach = ballReach(ball);
  if (!reach || ends.some((e) => Math.abs(e.dir[1]) > 1e-6)) return null;
  // the folded sheet: a rectangle, the mirror along one side, the crease along a side next to it
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let v = 0; v < scene.n; v++) { const x = scene.pos[3 * v], y = scene.pos[3 * v + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const eps = 1e-4 * Math.max(x1 - x0, y1 - y0);
  if (!(x1 - x0 > 100 * eps) || !(y1 - y0 > 100 * eps)) return null;
  const mirror = scene.edges.filter((e) => e.mirror), crease = scene.creases;
  if (mirror.length !== 1 || crease.length !== 1) return null;
  /** The side of the rectangle that every point of a line lies on: 'x0' | 'x1' | 'y0' | 'y1' | null. */
  const sideOf = (arr) => {
    const on = { x0: true, x1: true, y0: true, y1: true };
    for (let k = 0; k < arr.length; k += 3) {
      if (Math.abs(arr[k] - x0) > eps) on.x0 = false;
      if (Math.abs(arr[k] - x1) > eps) on.x1 = false;
      if (Math.abs(arr[k + 1] - y0) > eps) on.y0 = false;
      if (Math.abs(arr[k + 1] - y1) > eps) on.y1 = false;
    }
    const got = Object.keys(on).filter((s) => on[s]);
    return got.length === 1 ? got[0] : null;
  };
  const mouthSide = sideOf(mirror[0].out), creaseSide = sideOf(crease[0].out);
  if (!mouthSide || !creaseSide || mouthSide[0] === creaseSide[0]) return null;
  // p: 0 on the crease, 1 on the seam; q: 0 on the mouth, 1 on the side between the cone points
  const alongX = creaseSide[0] === 'x';
  const pOf = alongX ? (x) => (creaseSide === 'x0' ? (x - x0) / (x1 - x0) : (x1 - x) / (x1 - x0)) : (x, y) => (creaseSide === 'y0' ? (y - y0) / (y1 - y0) : (y1 - y) / (y1 - y0));
  const qOf = alongX ? (x, y) => (mouthSide === 'y0' ? (y - y0) / (y1 - y0) : (y1 - y) / (y1 - y0)) : (x) => (mouthSide === 'x0' ? (x - x0) / (x1 - x0) : (x1 - x) / (x1 - x0));
  // the two cone points: one where the crease ends, one where the seam ends
  const seen = new Map();
  for (const c of scene.cones) if (!seen.has(c.cls)) seen.set(c.cls, c);
  const cones = [...seen.values()];
  if (cones.length !== 2 || cones.some((c) => c.onMirror)) return null;
  const at = (c) => [pOf(c.p[0], c.p[1]), qOf(c.p[0], c.p[1])];
  const cc = cones.find((c) => { const a = at(c); return Math.abs(a[0]) < 1e-3 && Math.abs(a[1] - 1) < 1e-3; });
  const cs = cones.find((c) => { const a = at(c); return Math.abs(a[0] - 1) < 1e-3 && Math.abs(a[1] - 1) < 1e-3; });
  if (!cc || !cs || cc === cs) return null;
  // which way round the leaf goes, seen from the eye (The Folding's z is toward the eye): the turn from the way p
  // grows to the way q grows, +1 counter-clockwise
  const turnWay = alongX
    ? (creaseSide === 'x0' ? 1 : -1) * (mouthSide === 'y0' ? 1 : -1)
    : -(creaseSide === 'y0' ? 1 : -1) * (mouthSide === 'x0' ? 1 : -1);
  // on the ball: en the neck's axis, ep across it in the picture's plane, on the crease's side. On the half toward
  // the eye p grows against ep and q against en (from the mouth toward the pole): seen from the eye that turn is
  // (ep x en) . Y, which is to be the leaf's own, or the leaf would have to pass through itself on its way.
  const en = neck.dir, ep = [turnWay * -en[2], 0, turnWay * en[0]];
  const psiOf = (d) => Math.atan2(dot(d, ep), dot(d, en));
  const psi = spikes.map((e) => psiOf(e.dir));
  const ic = psi[0] > 0 ? 0 : 1, is = 1 - ic;
  if (!(psi[ic] > 0) || !(psi[is] < 0)) return null;                         // (both spikes on one side of the neck)
  const prof = neckProfile(ball.R, neck), gm = prof.rim, psiC = psi[ic], psiS = psi[is];
  if (!(psiC > gm + 1e-3) || !(-psiS > gm + 1e-3)) return null;
  const match = new Map();
  if (Number.isInteger(spikes[ic].f)) match.set(cc.cls, spikes[ic].f);
  if (Number.isInteger(spikes[is].f)) match.set(cs.cls, spikes[is].f);
  const c0 = ball.c, B = [0, 0, 0], D = [0, 0, 0];
  /** The rim's place on the ball for the rectangle's rim point (p, q), on the leaf sd. */
  const rimAt = (p, q, side, sd) => {
    if (side === 3) {                                                       // the mouth: the half of the neck's rim on this leaf's side
      const f = Math.PI * p, cg = Math.cos(gm), sg = Math.sin(gm);
      B[0] = cg * en[0] + sg * Math.cos(f) * ep[0]; B[1] = sd * sg * Math.sin(f); B[2] = cg * en[2] + sg * Math.cos(f) * ep[2];
      return;
    }
    const a = side === 0 ? gm + q * (psiC - gm) : side === 2 ? -gm + q * (psiS + gm) : psiC + p * (TAU + psiS - psiC);
    B[0] = Math.cos(a) * en[0] + Math.sin(a) * ep[0]; B[1] = 0; B[2] = Math.cos(a) * en[2] + Math.sin(a) * ep[2];
  };
  return {
    kind: 'pouch', match,
    /** The pouch's marks and where the figure has them, for the turn: [fold x, fold y] -> world point. */
    marks: [
      { a: [cc.p[0], cc.p[1]], b: spikes[ic].tip },
      { a: [cs.p[0], cs.p[1]], b: spikes[is].tip },
      { a: alongX ? [(x0 + x1) / 2, mouthSide === 'y0' ? y0 : y1] : [mouthSide === 'x0' ? x0 : x1, (y0 + y1) / 2], b: neck.rimC },
    ],
    make() {
      return (x, y, z, sd, out) => {
        const p = clampNum(pOf(x, y), 0, 1), q = clampNum(qOf(x, y), 0, 1), dx = p - 0.5, dy = q - 0.5, ax = Math.abs(dx), ay = Math.abs(dy);
        const u = Math.min(1, 2 * Math.max(ax, ay)), s = sd < 0 ? -1 : 1;
        if (u < 1e-9) { const r = reach([0, s, 0]); out[0] = c0[0]; out[1] = c0[1] + s * r; out[2] = c0[2]; return out; }
        if (ay >= ax) rimAt(0.5 + dx / (2 * ay), dy < 0 ? 0 : 1, dy < 0 ? 3 : 1, s); else rimAt(dx < 0 ? 0 : 1, 0.5 + dy / (2 * ax), dx < 0 ? 0 : 2, s);
        // (from the pole of this leaf's half, [0, s, 0], along the great circle to the rim's place: u of the way)
        const om = Math.acos(clampNum(s * B[1], -1, 1)), so = Math.sin(om);
        const k0 = so > 1e-9 ? Math.sin((1 - u) * om) / so : 1 - u, k1 = so > 1e-9 ? Math.sin(u * om) / so : u;
        D[0] = k1 * B[0]; D[1] = k0 * s + k1 * B[1]; D[2] = k1 * B[2];
        const l = Math.hypot(D[0], D[1], D[2]) || 1; D[0] /= l; D[1] /= l; D[2] /= l;
        const r = reach(D);
        out[0] = c0[0] + r * D[0]; out[1] = c0[1] + r * D[1]; out[2] = c0[2] + r * D[2];
        return out;
      };
    },
  };
}

/**
 * The plan of the first leg's motion for a flat surface that rolls shut or keeps a mouth, or null.
 *   scene  unfold.js's scene, mapped closed (t = 1);   pose, feats   the page's figure
 */
export function leadPlan(scene, pose, feats) {
  if (!scene || scene.hyp || !scene.group || !pose || !pose.pieces) return null;
  const fold = scene.group.fold;
  try {
    if (fold === 'cylinder') return tubePlan(scene, pose);
    if (fold === 'mobius') return bandPlan(scene, pose);
    if (fold === 'torus') return handlePlan(scene, pose);
    if (fold === 'hinge') return pouchPlan(scene, pose, feats);
  } catch { /* a figure this was not written for: no motion */ }
  return null;
}
