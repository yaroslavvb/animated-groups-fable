#!/usr/bin/env node
// chart-icons.mjs — the chart key's icons for the flat charts, drawn from the charts' own geometry.
//
//   node tools/chart-icons.mjs            prints each icon's svg body (what stands in src/page.template.html)
//   node tools/chart-icons.mjs --write    writes them into src/page.template.html, each into its own <svg class="ic-...">
//   import { chartIcons, ICON } from ...  the same, for test/chart-icons.test.js
//
// His ask of Sun 6 Dec 2026, 17:09: "Another session is adding views to Rosette, and Euclidean plane. ... Once those
// changes land, can you rework the icons to make it match the style of the view icons for the hyperbolic space? I
// mean, match the style."
//
// The style of the three hyperbolic icons: the chart's frame, and one triangle as that chart draws it (the Poincaré
// disc bends its sides inward, the Klein disc keeps them straight, the half-plane stands it on its floor), in a
// 20 by 20 box with the rim 7.6 about (10, 10), a 1.5 stroke, round caps, no fill. So here:
//
//   plane      the triangle with straight sides and no rim: the flat plane has none.
//   proj       the rim, and the triangle as the projective disc draws it. (x, y) goes to (x, y) / sqrt(1 + x^2 + y^2),
//              so a line at the distance d from the middle is half of an ellipse about the middle, the rim's radius
//              long and d / sqrt(1 + d^2) of it across: the sides bulge outward. With the disc's inward sides and the
//              Klein disc's straight ones that makes three.
//   riemann    the sphere, and three lines through one point as it draws them: three great circles through a pole,
//              the pole tilted toward the eye as the page first shows it (32 degrees). Every line of the plane goes
//              through the opposite pole too, the point at infinity.
//   ring       a frieze's strip wrapped into its ring: two circles, and the eight cells' borders between them.
//   strip      the same cells in a row: a frieze's flat strip.
//   logpolar   angle across, the log of the radius up: a ray from the rosette's point is an upright line, and one side
//              of the triangle hangs between the rays to its two corners, log r = log d - log cos(angle). A second
//              triangle about the point, a third of the size, is the same curve further down: in this chart a
//              change of size is a slide up or down. The half-plane's icon has the same two uprights, with an arch
//              between them on a floor; a frieze's strip has straight rungs between two rails.

export const ICON = {
  box: 20, mid: 10, rim: 7.6,
  planeTop: 3.5, planeSide: 13.86,
  projRho: 1.5,                    // the triangle's circumradius, in the projective disc's own unit
  ballTilt: 32,                    // degrees: defaultRiemannView('wallpaper')
  ballTurn: 60,                    // degrees between the three lines through the point
  ringInner: 3.6, ringCells: 8,    // EUCLID_RING_COPIES
  stripTop: 7.6, stripBottom: 12.4, stripRungs: [5.2, 10, 14.8],
  postLeft: 5, postRight: 15, postTop: 3.2, postBottom: 16.8, hangTops: [5.2, 10.4], hangHalf: Math.PI / 3,
};

const f = (v) => String(+v.toFixed(2));
const circle = (r) => `<circle cx="10" cy="10" r="${f(r)}"/>`;
const path = (d) => `<path d="${d}"/>`;
const rad = (deg) => (deg * Math.PI) / 180;

/** The triangle with straight sides. */
export function planeTriangle() {
  const { planeTop: y0, planeSide: a } = ICON, h = (a * Math.sqrt(3)) / 2;
  return path(`M10 ${f(y0)} ${f(10 - a / 2)} ${f(y0 + h)}h${f(a)}z`);
}

/** The projective disc's triangle: corners at rim rho / sqrt(1 + rho^2), sides arcs of three ellipses about the middle. */
export function projTriangle(rho = ICON.projRho) {
  const R = ICON.rim, C = ICON.mid, v = (R * rho) / Math.hypot(1, rho), d = rho / 2, b = (R * d) / Math.hypot(1, d);
  const P = [90, 330, 210].map((a) => [C + v * Math.cos(rad(a)), C - v * Math.sin(rad(a))]);
  return { corners: P, across: b, d: `M${f(P[0][0])} ${f(P[0][1])}A${f(R)} ${f(b)} 60 0 1 ${f(P[1][0])} ${f(P[1][1])}A${f(R)} ${f(b)} 0 0 1 ${f(P[2][0])} ${f(P[2][1])}A${f(R)} ${f(b)} -60 0 1 ${f(P[0][0])} ${f(P[0][1])}z` };
}

/**
 * Three great circles through a pole that is tilted toward the eye by `tilt` degrees and stands above the middle.
 * The one in the plane of the eye is the upright diameter. Each of the other two, turned by `turn` degrees about the
 * pole's axis, is seen as half of an ellipse about the middle: the rim's radius along, rim sin(tilt) sin(turn) across.
 */
export function ball(tilt = ICON.ballTilt, turn = ICON.ballTurn) {
  const R = ICON.rim, C = ICON.mid, s = Math.sin(rad(tilt)), c = Math.cos(rad(tilt)), phi = rad(turn);
  const ax = c * Math.sin(phi), ay = Math.cos(phi), L = Math.hypot(ax, ay), dx = (ax / L) * R, dy = (ay / L) * R;
  const across = R * s * Math.sin(phi), rot = (Math.atan2(dy, dx) * 180) / Math.PI;
  let d = `M10 ${f(C - R)}v${f(2 * R)}`;
  const arcs = [];
  for (const m of [1, -1]) {
    const a = [C + m * dx, C + dy], b = [C - m * dx, C - dy];           // from the lower end, over the top, to the upper end
    arcs.push({ from: a, to: b, rot: m * rot, sweep: m === 1 ? 0 : 1 });
    d += `M${f(a[0])} ${f(a[1])}A${f(R)} ${f(across)} ${f(m * rot)} 0 ${m === 1 ? 0 : 1} ${f(b[0])} ${f(b[1])}`;
  }
  return { pole: [C, C - R * s], across, rot, arcs, d };
}

/** A frieze's cells between two circles. */
export function wheel(n = ICON.ringCells, r0 = ICON.ringInner, r1 = ICON.rim) {
  const C = ICON.mid, spokes = [];
  let d = '';
  for (let k = 0; k < n; k++) {
    const a = (2 * Math.PI * k) / n, x = Math.sin(a), y = -Math.cos(a);
    spokes.push([[C + r0 * x, C + r0 * y], [C + r1 * x, C + r1 * y]]);
    d += `M${f(C + r0 * x)} ${f(C + r0 * y)}L${f(C + r1 * x)} ${f(C + r1 * y)}`;
  }
  return { spokes, d };
}

/** The same cells in a row. */
export function strip() {
  const { stripTop: t, stripBottom: b, stripRungs } = ICON, lo = ICON.mid - ICON.rim, w = 2 * ICON.rim;
  return path(`M${f(lo)} ${f(t)}h${f(w)}M${f(lo)} ${f(b)}h${f(w)}${stripRungs.map((x) => `M${f(x)} ${f(t)}v${f(b - t)}`).join('')}`);
}

/**
 * One side of a triangle about the rosette's point, in the log-polar strip, between the rays to its two corners:
 * the angle runs from -half to half, and the side hangs by -s log cos(angle) under its ends, s being the strip's
 * scale (the same across and up: the chart keeps angles). Two cubics, fitted to the curve.
 */
export function hang(yTop = ICON.hangTops[0], xl = ICON.postLeft, xr = ICON.postRight, half = ICON.hangHalf) {
  const s = (xr - xl) / (2 * half), x0 = (xl + xr) / 2, depth = -s * Math.log(Math.cos(half));
  const at = (th) => [x0 + s * th, yTop + depth + s * Math.log(Math.cos(th))];
  const A = [xl, yTop], B = [x0, yTop + depth], tA = [Math.cos(half), Math.sin(half)], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const pts = [];
  for (let i = 1; i < 24; i++) pts.push(at(-half + (half * i) / 24));
  let best = null;
  for (let a = 0.05; a <= 0.95; a += 0.01) {
    for (let b = 0.05; b <= 0.95; b += 0.01) {
      const c1 = [A[0] + tA[0] * a * L, A[1] + tA[1] * a * L], c2 = [B[0] - b * L, B[1]];
      let err = 0;
      for (const p of pts) {
        let m = Infinity;
        for (let t = 0; t <= 1.0001; t += 0.02) {
          const u = 1 - t;
          const x = u * u * u * A[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * B[0];
          const y = u * u * u * A[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * B[1];
          m = Math.min(m, (x - p[0]) ** 2 + (y - p[1]) ** 2);
        }
        err += m;
      }
      if (!best || err < best.err) best = { err, c1, c2 };
    }
  }
  const { c1, c2 } = best, mirror = (p) => [2 * x0 - p[0], p[1]];
  return {
    scale: s, depth, at,
    d: `M${f(A[0])} ${f(A[1])}C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(B[0])} ${f(B[1])}C${f(mirror(c2)[0])} ${f(c2[1])} ${f(mirror(c1)[0])} ${f(c1[1])} ${f(xr)} ${f(yTop)}`,
  };
}

/** Each icon's svg body, by the class it has in the page (`ic-plane`, ...). */
export function chartIcons() {
  const { postLeft: xl, postRight: xr, postTop: t, postBottom: b } = ICON;
  return {
    plane: planeTriangle(),
    strip: strip(),
    proj: circle(ICON.rim) + path(projTriangle().d),
    riemann: circle(ICON.rim) + path(ball().d),
    ring: circle(ICON.rim) + circle(ICON.ringInner) + path(wheel().d),
    logpolar: path(`M${f(xl)} ${f(t)}v${f(b - t)}M${f(xr)} ${f(t)}v${f(b - t)}${ICON.hangTops.map((y) => hang(y).d).join('')}`),
  };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const icons = chartIcons();
  if (process.argv.includes('--write')) {
    const fs = await import('node:fs');
    const file = new URL('../src/page.template.html', import.meta.url);
    let html = fs.readFileSync(file, 'utf8');
    for (const [name, body] of Object.entries(icons)) {
      const re = new RegExp(`(<svg class="ic-chart ic-${name}"[^>]*>)(.*?)(</svg>)`);
      if (!re.test(html)) throw new Error(`the template has no <svg class="ic-chart ic-${name}">`);
      html = html.replace(re, (all, head, was, tail) => head + body + tail);
    }
    fs.writeFileSync(file, html);
    console.log('written into src/page.template.html');
  } else {
    for (const [name, body] of Object.entries(icons)) console.log(`${name}\n  ${body}`);
  }
}
