// wheel-smooth.js — a two-finger scroll, let out evenly. Pure: no DOM.
//
// A trackpad sends its wheel events when it likes: none in one frame, three in the next. Moving the picture by each
// event as it comes makes the picture's speed jump from frame to frame, which the eye reads as jitter. So the events
// are gathered and let out by a filter that runs once a frame: two stages in a row, each letting out the share
// 1 - exp(-dt / tau) of what it holds (the report Smooth Hyperbolic Animation, 27 Nov 2026: "2-stage psuPow filter",
// WHEEL_TAU = 22 ms). Two stages, because one starts with a jump; with two the picture starts from rest and comes to
// rest. Nothing is lost: what goes in comes out, to the last pixel, and about 2 tau later on average.
//
//   const pan = createPanFilter();
//   pan.push(dx, dy)        a wheel event's deltas, in px
//   pan.step(dt)            -> [dx, dy] for a frame dt ms long
//   pan.rest()              px still to come (0: at rest)
//   pan.flush()             -> [dx, dy]: all that is still to come, at once
//   pan.clear()             drop it

export const WHEEL_TAU = 22;        // ms

export function createPanFilter(tau = WHEEL_TAU) {
  let rx = 0, ry = 0;               // asked for, not yet under way
  let lx = 0, ly = 0;               // under way
  return {
    push(dx, dy) { if (Number.isFinite(dx) && Number.isFinite(dy)) { rx += dx; ry += dy; } },
    step(dt) {
      const a = 1 - Math.exp(-Math.min(40, Math.max(4, dt)) / tau);
      const mx = a * rx, my = a * ry;
      rx -= mx; ry -= my; lx += mx; ly += my;
      const sx = a * lx, sy = a * ly;
      lx -= sx; ly -= sy;
      return [sx, sy];
    },
    rest: () => Math.hypot(rx, ry) + Math.hypot(lx, ly),
    flush() { const d = [rx + lx, ry + ly]; rx = ry = lx = ly = 0; return d; },
    clear() { rx = ry = lx = ly = 0; },
  };
}
