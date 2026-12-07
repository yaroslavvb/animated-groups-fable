// roots.js — the roots of an equation, followed as its coefficient a moves.
//
// Two families, both with one free number a:
//
//   'dance'    x^n - x + a = 0   At a = 0 the roots are 0 and the (n-1)-th roots of 1. There are n-1 pins: the values
//                                of a at which two roots meet, (1 - 1/n) n^(-1/(n-1)) zeta^k, each in the direction of
//                                the outer root that meets the middle one there. A loop of a round one pin makes
//                                those two roots trade places.
//   'radical'  x^n = a           The roots are the n values of the n-th root of a. One pin, a = 0. Home is a = 1.
//
// The roots are followed by continuation: a moves in small steps and every root is corrected by Newton's method from
// where it was. A step is small against the distance to the nearest pin, and is halved until every root has moved
// much less than the gap to its nearest neighbour. a itself is kept a little way off every pin: a path that would
// cross a pin's disc goes round its rim instead.
//
// For n = 2 and n = 3 the 'dance' family also carries its formula's radicals, each followed by continuity:
//   n = 2:  x = (1 + s) / 2,          s = sqrt(1 - 4a)
//   n = 3:  x = u + 1 / (3u),         u = cbrt(-a/2 + s),  s = sqrt(a^2/4 - 1/27)       (Cardano)

export const cadd = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const csub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
export const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
export const cabs = (a) => Math.hypot(a[0], a[1]);
export const cscale = (a, s) => [a[0] * s, a[1] * s];
export const cpolar = (r, t) => [r * Math.cos(t), r * Math.sin(t)];
export const cpow = (a, n) => { let r = [1, 0]; for (let i = 0; i < n; i++) r = cmul(r, a); return r; };
const cdist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// the k-th root of z nearest to `prev`
export function rootNear(z, k, prev) {
  const r = Math.pow(cabs(z), 1 / k), t = Math.atan2(z[1], z[0]) / k;
  let best = null, bd = Infinity;
  for (let j = 0; j < k; j++) { const c = cpolar(r, t + 2 * Math.PI * j / k), d = cdist(c, prev); if (d < bd) { bd = d; best = c; } }
  return best;
}

export class Roots {
  constructor(kind, n) {
    this.kind = kind;
    this.n = n;
    if (kind === 'radical') {
      this.home = [1, 0];
      this.pins = [[0, 0]];
      this.keep = 0.09;                                   // a stays this far from a pin
      this.places = Array.from({ length: n }, (_, k) => cpolar(1, 2 * Math.PI * k / n));
      this.spanA = 1.45; this.spanX = 1.45;               // half-widths of the two pictures
    } else {
      const m = n - 1, rp = (1 - 1 / n) * Math.pow(n, -1 / m);
      this.home = [0, 0];
      this.pins = Array.from({ length: m }, (_, k) => cpolar(rp, 2 * Math.PI * k / m));
      this.keep = 0.035;
      this.places = [[0, 0]].concat(Array.from({ length: m }, (_, k) => cpolar(1, 2 * Math.PI * k / m)));
      this.spanA = n <= 3 ? 0.62 : 0.95; this.spanX = 1.5;
    }
    this.reset();
  }

  reset() {
    this.a = this.home.slice();
    this.roots = this.places.map((p) => p.slice());
    this.theta = 0;                                        // 'radical': the angle of a, not wrapped
    this.dials = null;
    if (this.kind === 'dance' && this.n === 2) this.dials = { s: [1, 0] };
    if (this.kind === 'dance' && this.n === 3) {
      const s = [0, 1 / Math.sqrt(27)];
      this.dials = { s, u: rootNear(s, 3, cpolar(1 / Math.sqrt(3), Math.PI / 6)) };
    }
    this.shuffle = this.places.map((_p, i) => i);          // shuffle[root] = the place it sits at, when a is home
    this.atHome = true;
  }

  f(x, a) { return this.kind === 'radical' ? csub(cpow(x, this.n), a) : cadd(csub(cpow(x, this.n), x), a); }
  df(x) { const d = cscale(cpow(x, this.n - 1), this.n); return this.kind === 'radical' ? d : csub(d, [1, 0]); }

  // a kept off the pins: a point inside a pin's disc is put on its rim
  clear(a) {
    for (const p of this.pins) {
      const d = cdist(a, p);
      if (d < this.keep) return d < 1e-12 ? [p[0] + this.keep, p[1]] : cadd(p, cscale(csub(a, p), this.keep / d));
    }
    return a;
  }

  // the way from `from` to `to` as a list of points: straight, but round the rim of any pin's disc it would cross
  route(from, to) {
    const out = [], total = cdist(from, to), steps = Math.max(1, Math.ceil(total / 0.01));
    let last = from;
    for (let i = 1; i <= steps; i++) {
      const raw = cadd(from, cscale(csub(to, from), i / steps)), q = this.clear(raw);
      // two points in a row on one rim, far apart: go round the rim between them, the short way
      const pin = this.pins.find((p) => Math.abs(cdist(q, p) - this.keep) < 1e-9 && Math.abs(cdist(last, p) - this.keep) < 1e-6);
      if (pin && cdist(last, q) > 0.5 * this.keep) {
        const t0 = Math.atan2(last[1] - pin[1], last[0] - pin[0]);
        let dt = Math.atan2(q[1] - pin[1], q[0] - pin[0]) - t0;
        while (dt > Math.PI) dt -= 2 * Math.PI;
        while (dt <= -Math.PI) dt += 2 * Math.PI;
        const arcs = Math.ceil(Math.abs(dt) / 0.2);
        for (let j = 1; j < arcs; j++) out.push(cadd(pin, cpolar(this.keep, t0 + dt * j / arcs)));
      }
      out.push(q);
      last = q;
    }
    return out;
  }

  // move a to `target` (kept off the pins), carrying the roots and the radicals; onStep() after every small step
  moveTo(target, onStep) {
    for (const q of this.route(this.a, this.clear(target))) this.straight(q, onStep);
    this.atHome = false;
  }

  straight(to, onStep) {
    let guard = 0;
    while (cdist(this.a, to) > 1e-14 && guard++ < 100000) {
      const left = cdist(this.a, to), dPin = Math.min(...this.pins.map((p) => cdist(this.a, p)));
      let h = Math.min(left, 0.02, 0.12 * dPin);
      for (;;) {
        const next = h >= left ? to : cadd(this.a, cscale(csub(to, this.a), h / left));
        if (this.step(next)) break;
        h /= 2;
        if (h < 1e-13) throw new Error('the roots could not be followed');
      }
      if (onStep) onStep();
    }
  }

  // one small step of a; false (and nothing changed) if it was not small enough
  step(next) {
    if (this.kind === 'radical') {
      let dt = Math.atan2(next[1], next[0]) - Math.atan2(this.a[1], this.a[0]);
      while (dt > Math.PI) dt -= 2 * Math.PI;
      while (dt <= -Math.PI) dt += 2 * Math.PI;
      this.theta += dt;
      const r = Math.pow(cabs(next), 1 / this.n);
      this.roots = this.roots.map((_x, k) => cpolar(r, (this.theta + 2 * Math.PI * k) / this.n));
      this.a = next;
      return true;
    }
    let gap = Infinity;
    for (let i = 0; i < this.n; i++) for (let j = i + 1; j < this.n; j++) gap = Math.min(gap, cdist(this.roots[i], this.roots[j]));
    const moved = [];
    for (const x0 of this.roots) {
      let x = x0, ok = false;
      for (let it = 0; it < 12; it++) {
        const fx = this.f(x, next);
        if (cabs(fx) < 1e-13) { ok = true; break; }
        x = csub(x, cdiv(fx, this.df(x)));
      }
      if (!ok && cabs(this.f(x, next)) > 1e-11) return false;
      if (cdist(x, x0) > 0.25 * gap) return false;
      moved.push(x);
    }
    for (let i = 0; i < this.n; i++) for (let j = i + 1; j < this.n; j++) if (cdist(moved[i], moved[j]) < 1e-7) return false;
    this.roots = moved;
    this.a = next;
    if (this.dials) this.turnDials();
    return true;
  }

  turnDials() {
    const a = this.a, d = this.dials;
    if (this.n === 2) d.s = rootNear(csub([1, 0], cscale(a, 4)), 2, d.s);
    else {
      d.s = rootNear(csub(cscale(cmul(a, a), 0.25), [1 / 27, 0]), 2, d.s);
      d.u = rootNear(cadd(cscale(a, -0.5), d.s), 3, d.u);
    }
  }

  // the root the formula gives at this moment (n = 2, 3), and which of the followed roots it is
  formulaRoot() {
    if (!this.dials) return null;
    const d = this.dials, x = this.n === 2 ? cscale(cadd([1, 0], d.s), 0.5) : cadd(d.u, cdiv([1 / 3, 0], d.u));
    let best = -1, bd = Infinity;
    this.roots.forEach((r, i) => { const dd = cdist(r, x); if (dd < bd) { bd = dd; best = i; } });
    return { x, index: best, miss: bd };
  }

  // the square root of the discriminant, as the product of the differences of the roots in the order of their numbers
  rootOfDiscriminant() {
    let p = [1, 0];
    for (let i = 0; i < this.n; i++) for (let j = i + 1; j < this.n; j++) p = cmul(p, csub(this.roots[i], this.roots[j]));
    return p;
  }

  nearHome(a = this.a, within = 0.07) { return cdist(a, this.home) < within; }

  // bring a home along a straight way and read the shuffle: which place each root now sits at
  goHome(onStep) {
    this.moveTo(this.home, onStep);
    const taken = new Array(this.n).fill(false);
    this.shuffle = this.roots.map((r) => {
      let best = -1, bd = Infinity;
      this.places.forEach((p, j) => { const d = cdist(r, p); if (d < bd) { bd = d; best = j; } });
      if (bd > 1e-6 || taken[best]) throw new Error('a root did not come back to a place');
      taken[best] = true;
      return best;
    });
    this.roots = this.shuffle.map((j) => this.places[j].slice());
    this.a = this.home.slice();
    this.atHome = true;
    return this.shuffle;
  }

  // a loop from home round pin k and back, as a function of t in [0, 1]; dir +1 is counter-clockwise
  loop(k, dir = 1) {
    if (this.kind === 'radical') return (t) => cpolar(1, dir * 2 * Math.PI * t);
    const pin = this.pins[k], dp = cabs(pin), e = cscale(pin, 1 / dp), r = Math.min(0.13, 0.36 * dp);
    const out = dp - r, round = 2 * Math.PI * r, total = 2 * out + round, t0 = Math.atan2(-e[1], -e[0]);
    return (t) => {
      const s = t * total;
      if (s <= out) return cscale(e, s);
      if (s >= out + round) return cscale(e, Math.max(0, total - s));
      return cadd(pin, cpolar(r, t0 + dir * (s - out) / r));
    };
  }

  // walk a whole loop at once (no animation): for tests, and for a page that does not want to wait
  walk(k, dir = 1, onStep) {
    const path = this.loop(k, dir), N = 400;
    for (let i = 1; i <= N; i++) this.moveTo(path(i / N), onStep);
    return this.goHome(onStep);
  }
}
