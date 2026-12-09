// quintic.js — Brioschi's quintic, its roots followed as its one number B moves, and the article's algorithm.
//
//     P_B(x) = x^5 + 10 B x^3 + 45 B^2 x + B^2
//
// Two values of B are pins: at B = 0 all five roots sit at 0, and at B = -1/1728 three of them sit on one point. (At
// B = oo two pairs meet; the page does not go there.) The page shows B in the unit 1/1728: w = 1728 B, so the pins are
// w = 0 and w = -1.
//
// The numbering of the roots is the article's (its Figure 1): as B comes down to 0 through positive numbers the roots
// run to a regular pentagon about 0, and at the angles 36, 108, 180, 252, 324 degrees sit x3, x1, x5, x4, x2.
// Home is w = 1/2.
//
// The roots are followed by continuation: w moves in small steps, and every root is corrected by Newton's method
// from where it was. w is kept a little way off the pins.

import { add, sub, mul, div, scale, neg, abs, dist, polar, polyRoots, inv } from './complex.js';
import { tauOfJ } from './agm.js';
import { reduce, rr } from './modular.js';
import { at, atZ, atPoint, fromZ, apply3, GROUP } from './ico.js';

export const UNIT = 1 / 1728;
export const P = (x, B) => {
  const x2 = mul(x, x), B2 = mul(B, B);
  return add(add(mul(mul(x2, x2), x), scale(mul(B, mul(x2, x)), 10)), add(scale(mul(B2, x), 45), B2));
};
export const dP = (x, B) => {
  const x2 = mul(x, x), B2 = mul(B, B);
  return add(add(scale(mul(x2, x2), 5), scale(mul(B, x2), 30)), scale(B2, 45));
};
export const coeffs = (B) => { const B2 = mul(B, B); return [B2, scale(B2, 45), [0, 0], scale(B, 10), [0, 0], [1, 0]]; };
export const rootsDirect = (B) => polyRoots(coeffs(B));

function newton(x, B) {
  for (let it = 0; it < 40; it++) {
    const f = P(x, B), step = div(f, dP(x, B));
    x = sub(x, step);
    if (abs(step) <= 1e-16 * abs(x)) break;
  }
  return x;
}

// the five roots at w, numbered as in the article, for w on the positive real axis: carried up from the pentagon
// near w = 0. Index 0..4 holds x1..x5.
const PENTAGON = [108, 324, 36, 252, 180];             // the angle, in degrees, where x1, x2, x3, x4, x5 start
export function numberedRootsOnAxis(w) {
  let B = 1e-18;
  let x = PENTAGON.map((deg) => newton(polar(Math.pow(B, 0.4), deg * Math.PI / 180), [B, 0]));
  const target = w * UNIT;
  while (B < target) {
    B = Math.min(target, B * 1.08);
    x = x.map((xi) => newton(xi, [B, 0]));
  }
  return x;
}

export const HOME_W = 0.5;

export class Dance {
  constructor() {
    this.pins = [[0, 0], [-1, 0]];
    this.keep = 0.07;                                   // w stays this far from a pin
    this.home = [HOME_W, 0];
    this.places = numberedRootsOnAxis(HOME_W);
    this.reset();
  }

  reset() {
    this.w = this.home.slice();
    this.roots = this.places.map((p) => p.slice());
    this.shuffle = [0, 1, 2, 3, 4];                      // shuffle[root] = the place it sits at, when w is home
    this.atHome = true;
  }

  get B() { return scale(this.w, UNIT); }

  clear(w) {
    for (const p of this.pins) {
      const d = dist(w, p);
      if (d < this.keep) return d < 1e-12 ? [p[0] + this.keep, p[1]] : add(p, scale(sub(w, p), this.keep / d));
    }
    return w;
  }

  // the way from `from` to `to`: straight, but round the rim of any pin's disc it would cross
  route(from, to) {
    const out = [], total = dist(from, to), steps = Math.max(1, Math.ceil(total / 0.01));
    let last = from;
    for (let i = 1; i <= steps; i++) {
      const raw = add(from, scale(sub(to, from), i / steps)), q = this.clear(raw);
      const pin = this.pins.find((p) => Math.abs(dist(q, p) - this.keep) < 1e-9 && Math.abs(dist(last, p) - this.keep) < 1e-6);
      if (pin && dist(last, q) > 0.5 * this.keep) {
        const t0 = Math.atan2(last[1] - pin[1], last[0] - pin[0]);
        let dt = Math.atan2(q[1] - pin[1], q[0] - pin[0]) - t0;
        while (dt > Math.PI) dt -= 2 * Math.PI;
        while (dt <= -Math.PI) dt += 2 * Math.PI;
        const arcs = Math.ceil(Math.abs(dt) / 0.2);
        for (let j = 1; j < arcs; j++) out.push(add(pin, polar(this.keep, t0 + dt * j / arcs)));
      }
      out.push(q);
      last = q;
    }
    return out;
  }

  moveTo(target, onStep) {
    for (const q of this.route(this.w, this.clear(target))) this.straight(q, onStep);
    this.atHome = false;
  }

  straight(to, onStep) {
    let guard = 0;
    while (dist(this.w, to) > 1e-14 && guard++ < 100000) {
      const left = dist(this.w, to), dPin = Math.min(...this.pins.map((p) => dist(this.w, p)));
      let h = Math.min(left, 0.03, 0.15 * dPin);
      for (;;) {
        const next = h >= left ? to : add(this.w, scale(sub(to, this.w), h / left));
        if (this.step(next)) break;
        h /= 2;
        if (h < 1e-13) throw new Error('the roots could not be followed');
      }
      if (onStep) onStep();
    }
  }

  // one small step of w; false (and nothing changed) if it was not small enough
  step(next) {
    const B = scale(next, UNIT);
    let gap = Infinity;
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) gap = Math.min(gap, dist(this.roots[i], this.roots[j]));
    const moved = [];
    for (const x0 of this.roots) {
      let x = x0, ok = false;
      for (let it = 0; it < 14; it++) {
        const step = div(P(x, B), dP(x, B));
        x = sub(x, step);
        if (abs(step) < 1e-15 * (abs(x) + 1e-300)) { ok = true; break; }
      }
      if (!ok && abs(P(x, B)) > 1e-12 * Math.pow(abs(x), 5)) return false;
      if (dist(x, x0) > 0.2 * gap) return false;
      moved.push(x);
    }
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) if (dist(moved[i], moved[j]) < 1e-9) return false;
    this.roots = moved;
    this.w = next;
    return true;
  }

  nearHome(w = this.w, within = 0.09) { return dist(w, this.home) < within; }

  // bring w home along a straight way and read the shuffle: which place each root now sits at
  goHome(onStep) {
    this.moveTo(this.home, onStep);
    const taken = new Array(5).fill(false);
    this.shuffle = this.roots.map((r) => {
      let best = -1, bd = Infinity;
      this.places.forEach((p, j) => { const d = dist(r, p); if (d < bd) { bd = d; best = j; } });
      if (bd > 1e-7 || taken[best]) throw new Error('a root did not come back to a place');
      taken[best] = true;
      return best;
    });
    this.roots = this.shuffle.map((j) => this.places[j].slice());
    this.w = this.home.slice();
    this.atHome = true;
    return this.shuffle;
  }

  // walk a whole loop at once (no animation)
  walk(path, onStep, N = 600) {
    for (let i = 1; i <= N; i++) this.moveTo(path(i / N), onStep);
    return this.goHome(onStep);
  }
}

// ---------- the two loops of the article's Figure 1, as w(t), t from 0 to 1 ----------
// sigma: once round w = 0, counter-clockwise
export const loopSigma = (t) => polar(HOME_W, 2 * Math.PI * t);
// gamma: over the top of 0, once round w = -1 counter-clockwise, and back over the top of 0
export function loopGamma(t) {
  // out along a wide arc above both pins to the far side of -1, down, back under -1, up between the pins, and home
  // along a lower arc above 0: a closed curve through these points (Catmull–Rom), all of it clear of the pins
  const pts = GAMMA_PTS, n = pts.length, s = t * n, i = Math.floor(s) % n, f = s - Math.floor(s);
  const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
  const h = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
  return [h(p0[0], p1[0], p2[0], p3[0]), h(p0[1], p1[1], p2[1], p3[1])];
}
const GAMMA_PTS = [
  [0.5, 0], [0.42, 0.34], [0.1, 0.6], [-0.45, 0.72], [-1.0, 0.7], [-1.5, 0.45], [-1.66, 0], [-1.45, -0.42], [-1.0, -0.56],
  [-0.62, -0.3], [-0.42, 0.08], [-0.2, 0.36], [0.1, 0.42], [0.36, 0.26],
];

// ---------- the algorithm ----------
// The roots of P_B, in the article's order up to an even shuffle, by way of an elliptic curve:
//   j = 1728 + 1/B;   the curve y^2 = 4x^3 - g2 x - g3 with that j;   its periods by Gauss's mean;   tau;
//   z = r(tau), the Rogers–Ramanujan fraction;   x_i(z).
export function solve(B) {
  const j = add([1728, 0], inv(B));
  const m = tauOfJ(j);
  const red = reduce(m.tau);
  const z = rr(red.tau);
  const here = atZ(z);
  const x = here.x;
  let residual = 0, size = 0;
  for (const xi of x) { residual = Math.max(residual, abs(P(xi, B))); size = Math.max(size, abs(xi)); }
  return { B, j, g2: m.g2, g3: m.g3, e: m.e, w1: m.w1, w2: m.w2, steps: m.steps, tauRaw: m.tau, tau: red.tau, q: [Math.exp(-2 * Math.PI * red.tau[1]) * Math.cos(2 * Math.PI * red.tau[0]), Math.exp(-2 * Math.PI * red.tau[1]) * Math.sin(2 * Math.PI * red.tau[0])], z, Bback: here.B, x, residual: residual / Math.pow(size, 5) };
}

// ---------- the sphere over the plane of B ----------
// the point of the sphere over home whose five numbers x_1..x_5 carry the numbering of Figure 1
export function homePoint() {
  const places = numberedRootsOnAxis(HOME_W), p0 = fromZ(solve([HOME_W * UNIT, 0]).z);
  for (const g of GROUP.elems) {
    const p = apply3(g, p0), x = atPoint(p).x;
    if (x.every((xi, i) => dist(xi, places[i]) < 1e-9)) return p;
  }
  throw new Error('no point with the numbering of Figure 1');
}

// follow a point of the sphere as B moves: the point near p whose B is the given one (Newton's method in the chart
// z on the southern half and 1/z on the northern)
export function liftTo(p, B) {
  const south = p[2] <= 0;
  let c = south ? [p[0] / (1 - p[2]), p[1] / (1 - p[2])] : [p[0] / (1 + p[2]), -p[1] / (1 + p[2])];
  const val = (x) => (south ? at(x, [1, 0]).B : at([1, 0], x).B);
  for (let it = 0; it < 40; it++) {
    const b = val(c), h = 1e-7, d = scale(sub(val([c[0] + h, c[1]]), b), 1 / h), step = div(sub(b, B), d);
    c = sub(c, step);
    if (abs(step) < 1e-15) break;
  }
  return south ? fromZ(c) : fromZ(inv(c));
}
