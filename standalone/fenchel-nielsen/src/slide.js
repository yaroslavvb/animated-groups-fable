// slide.js — one thing slides out and the next slides in beside it, as one push, with the blur of its speed.
//
// His note of Sun 6 Dec 2026, 16:19: "The swipe left and right ... should actually have a sliding motion with
// proper motion blur, because right now things just disappear and reappear, and I'm not sure if the left and right
// worked. So rebuild this animation to actually have a proper swiping motion." And of Mon 7 Dec 2026, 14:29, of the
// catalog's cards: "the left and right should be just moving, swiping animations".
//
// The rules are here, apart from any page: where each of the two stands as the push goes (slidePlan), how the push
// eases (slideEase), how much blur a speed asks for (slideBlur: the page's shutter of 0.3 of a frame, as the
// pattern's and the figure's), and whether fingers that let go have gone far enough (slideGoes). runSlide plays a
// push frame by frame on whatever it is handed.
export const SLIDE = Object.freeze({ ms: 300, shutter: 0.3, most: 16, least: 0.35, far: 0.3, drag: 0.3, through: 400, stall: 50 });

const clamp01 = (u) => Math.max(0, Math.min(1, u));
/** The push's way, 0 to 1, at the part u of its time: quick at first, slowing to its place. */
export const slideEase = (u) => 1 - Math.pow(1 - clamp01(u), 3);

/**
 * Where the two stand: the one that leaves starts at x0 (where a finger has it, or 0) and goes a whole width out,
 * away from the side the next comes from; the next starts a whole width from the first, on that side, and ends in
 * place. dir 1: the next comes from the right. At the part p of the way.
 */
export function slidePlan(x0, dir, width, p) {
  const out = x0 + (-dir * width - x0) * p;
  return { out, in: out + dir * width };
}

/**
 * One thing that goes out and comes back in as the next (slideThrough): where there is one picture and not two
 * (the page's own picture is a live canvas), it slides all the way out, away from the side the next comes from,
 * is changed for the next while it is out of sight, and slides in from that side. At the part u of the time: where
 * it stands, and whether it is the next already. It gathers speed going out and loses it coming in, and is as fast
 * on both sides of the middle.
 */
export function slideThrough(dir, width, u) {
  const t = clamp01(u);
  if (t < 0.5) return { x: -dir * width * (2 * t) * (2 * t) + 0, next: false };
  const v = 2 * t - 1;
  return { x: dir * width * (1 - v) * (1 - v) + 0, next: true };
}

/** The blur along the way, as a Gaussian's sigma in px, of something that moves pxPerFrame: a box a shutter wide. */
export function slideBlur(pxPerFrame, P = SLIDE) {
  const s = (P.shutter * Math.abs(pxPerFrame)) / Math.sqrt(12);
  return s < P.least ? 0 : Math.min(P.most, s);
}

/** How far a board follows a finger that has gone dx: all the way where there is a next that way, a part where not. */
export const slideFollow = (dx, hasNext, P = SLIDE) => (hasNext ? dx : dx * P.drag);

/** Fingers let go at dx of a board `width` wide: do they go on to the next (a sweep by the old rule, or far enough)? */
export const slideGoes = (dx, width, swept, P = SLIDE) => swept || Math.abs(dx) >= P.far * width;

/**
 * A push up or down in a room `room` px high (the catalog's step up to the kinds; his note of Mon 7 Dec 2026, 14:29):
 * how far apart the two stand all the way. A room's height, as two pages one over the other. More where the one that
 * leaves stands above the room's top (it was scrolled: `outTop`, its top from the room's, is negative), so that all
 * of it is gone at the end; and more where the one that comes is taller than the room (`inEnd`: its far edge from
 * the room's top, at rest), so that none of it is in the room when a push begins from rest.
 */
export const slideSpan = (room, outTop = 0, inEnd = 0) => Math.max(room - Math.min(0, outTop), inEnd);

/**
 * Play a push. `place(p, sigma)` puts things where they are at the part p of the way, with that blur; `done()` when
 * it is over. `still`: no motion is wanted, so it is over at once. Returns { cancel(), running() }.
 */
export function runSlide({ width, place, done = () => {}, still = false, ms = SLIDE.ms, ease = slideEase, way = null, stall = 0, raf = (f) => requestAnimationFrame(f), caf = (i) => cancelAnimationFrame(i), clock = () => performance.now(), P = SLIDE }) {
  // (stall: where it is set, a frame that came late counts for no more than so many ms: the slide takes that much
  //  longer and nothing of its way is jumped over. The page's own slide changes the surface half-way, which can take
  //  a tenth of a second: without this the next picture would be seen first half-way in.)
  let id = 0, on = true, t0 = null, pWas = 0, tWas = 0, el = 0;
  const end = () => { if (!on) return; on = false; place(1, 0); done(); };
  if (still || !(ms > 0)) { end(); return { cancel() {}, running: () => false }; }
  place(0, 0);
  const tick = () => {
    if (!on) return;
    const t = clock();
    if (t0 === null) { t0 = t; tWas = t; id = raf(tick); return; }
    el += stall > 0 ? Math.min(stall, t - tWas) : t - tWas;
    const u = el / ms;
    if (u >= 1) { end(); return; }
    const p = ease(u), dt = Math.max(1, stall > 0 ? Math.min(stall, t - tWas) : t - tWas);
    // (the speed in px a frame of sixty to the second, whatever the screen's own rate; `way(p)` says how far a
    //  thing has gone at p where that is not p of the width)
    const went = way ? way(p) - way(pWas) : (p - pWas) * width;
    place(p, slideBlur((went * (1000 / 60)) / dt, P));
    pWas = p; tWas = t;
    id = raf(tick);
  };
  id = raf(tick);
  return { cancel() { if (on) { caf(id); end(); } }, running: () => on };
}

// The glide. His note of Mon 7 Dec 2026, 22:16, with the catalog open: "If I'm in the catalog card view and I swipe
// left and right, the cards are a little bit jerky. It should be made more smooth, maybe with motion blur." What was
// measured that night is in the README ("The catalog's boards glide"): the push above (runSlide) stood still for two
// frames as the finger let go and then began at its top speed, whatever speed the finger had; its steps were uneven,
// read off a clock inside the frame; and in Safari's engine the blur, redrawn at every frame, cost every other frame.
//
// So the catalog's boards go another way. What is left of the way falls as a spring's does that is damped just
// enough not to swing (glideLeft): it begins at the pace the finger had, or from rest under a key, and slows to its
// place. The browser plays it (famous.js hands these places over as keyframes, a hundred and twenty to the second),
// so it keeps its pace where the page is busy, at the screen's own rate. And the blur is redrawn at a few strengths
// (glideBlur), a handful of times in a push; where a browser is seen to take a frame and more to redraw it (Safari's
// engine redraws it without the graphics card: 30 to 50 ms a time on a fast Mac), at one strength, put on once and
// taken off once (glideThrift).
export const GLIDE = Object.freeze({
  omega: 28,          // a second: how stiff the spring is. From rest, a hundredth of the way is left after 240 ms
  eps: 0.5,           // px: so near its place the glide is over
  grid: 1000 / 120,   // ms between the places handed to the browser
  most: 700,          // ms: no glide is longer
  fast: 8000,         // px a second: no finger is taken to be faster
  lead: 1000 / 60,    // ms: a glide that goes on from a finger begins a frame in, so no frame shows it standing
  span: 100,          // ms: a finger's pace is read over its last moves, so long
  rest: 80,           // ms: a finger that lay still so long before it let go has no pace
  turn: 300,          // px a second: a finger that lets go while it comes back faster than this is not going on
  dear: 25,           // ms: a frame in which the blur was redrawn and that took longer than this is a frame lost to it
  steps: Object.freeze([2.5, 5, 10]),   // px: the strengths the blur is drawn at (a Gaussian's sigma); none under 20 px a frame
});

// (the pace a glide begins with, in ways a second: it may begin going away from its end, no faster than the spring
//  is stiff; and where it begins faster toward its end than the spring would take it, the spring is as stiff as that)
const glideNu = (nu, P) => Math.max(-P.omega, nu);
/**
 * What is left of the way, t ms into a glide: 1 at first, 0 at the end. nu: the pace it begins with, in ways a
 * second, toward its end. A spring damped just enough: (1 + (w - nu) s) e^(-w s), s in seconds.
 */
export function glideLeft(t, nu = 0, P = GLIDE) {
  const s = Math.max(0, t) / 1000, n = glideNu(nu, P), w = Math.max(P.omega, n);
  return (1 + (w - n) * s) * Math.exp(-w * s);
}
/** How fast it goes t ms into the glide, in ways a second, toward its end. */
export function glidePace(t, nu = 0, P = GLIDE) {
  const s = Math.max(0, t) / 1000, n = glideNu(nu, P), w = Math.max(P.omega, n);
  return (n + w * (w - n) * s) * Math.exp(-w * s);
}
/**
 * A glide over `dist` px that begins at v0 px a second toward its end (negative: away from it): how long it takes,
 * and what is left of the way at every P.grid ms of it, from 1 to 0. { ms, nu, left }.
 */
export function glidePlan(dist, v0 = 0, P = GLIDE) {
  const D = Math.abs(dist);
  if (!(D > 0)) return { ms: 0, nu: 0, left: [0] };
  const nu = glideNu(Math.min(P.fast, v0) / D, P), left = [1];
  for (let k = 1; k * P.grid < P.most; k++) {
    const r = glideLeft(k * P.grid, nu, P);
    if (r * D < P.eps) break;                                                // (what is left is never under nothing: the spring does not swing)
    left.push(r);
  }
  left.push(0);
  return { ms: (left.length - 1) * P.grid, nu, left };
}
/** The strength the blur is drawn at for a blur of `sigma` px: the nearest of P.steps by ratio, or none. */
export function glideBlur(sigma, P = GLIDE) {
  let out = 0, below = P.steps[0] / 2;
  for (const s of P.steps) { if (sigma < Math.sqrt(below * s)) break; out = s; below = s; }
  return out;
}
/** The strongest blur a glide asks for on its way (plan: glidePlan's, over `dist` px), as one of P.steps or none. */
export function glideTop(plan, dist, P = GLIDE, S = SLIDE) {
  let top = 0;
  for (let i = 0; i < plan.left.length; i++) top = Math.max(top, glideBlur(slideBlur((Math.abs(glidePace(i * P.grid, plan.nu, P)) * Math.abs(dist)) / 60, S), P));
  return top;
}
/**
 * Where a redraw of the blur costs a frame, the blur is drawn at one strength in a glide: the step under the
 * strongest it asks for (`top`), on while the glide asks for that much and off otherwise. So it is redrawn once to
 * come on, while the board is fast, and once to go off, which costs nothing. `want`: what the glide asks for now.
 */
export function glideThrift(want, top, P = GLIDE) {
  const one = top > 0 ? Math.max(P.steps[0], top / 2) : 0;
  return one > 0 && want >= one ? one : 0;
}
/**
 * A finger's pace across as it lets go, px a millisecond, from its last points [{ x, t }, ...]: over the last
 * P.span ms of them, and over the last step alone where that took longer. None where the finger lay still for
 * P.rest ms before it let go (`now`: when it did).
 */
export function slidePace(points, now = null, P = GLIDE) {
  if (!points || points.length < 2) return 0;
  const last = points[points.length - 1];
  if (now !== null && now - last.t > P.rest) return 0;
  let first = points[points.length - 2];
  for (let i = points.length - 3; i >= 0; i--) { if (last.t - points[i].t > P.span) break; first = points[i]; }
  const dt = last.t - first.t;
  return dt > 0 ? (last.x - first.x) / dt : 0;
}
