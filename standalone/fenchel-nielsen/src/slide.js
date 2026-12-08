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
