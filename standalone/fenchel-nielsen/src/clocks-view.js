// clocks-view.js — the Clocks print on its canvas (clocks.js has what is drawn and why).
//
// A canvas of its own under the pattern's marks: every copy of the surface's piece that the picture shows gets its
// comma, laid as a polygon of points of the model and carried to the screen point by point (so a comma far out in the
// disc is the disc's picture of a comma, and one on the globe the globe's). Drawn at every frame while the print is
// up: all the empty commas in one stroke, then the full parts, one path for each kind of copy.
//
// The count of copies under an assignment is the Jets' own (tc-kernel.js): the picture is carried into the piece's
// frame with the copy the middle stands on kept count of (tcViewInto), so that a pan across many tiles, or a switch
// to the Jets and back, changes no copy's colour or time.

import { apply3, mul3, invIso } from './tc-group.js';
import { tcGroup, tcLocate, tcViewInto } from './tc-kernel.js';
import { tcInk } from './jets.js';
import { buildClocks, clockCopies, clockPhase, clockColour, wipeLine, COMMA, COMMA_COARSE, COMMA_TINY, CLOCK_PERIOD } from './clocks.js';

const MOST = 2000;          // copies drawn at most
const DOT_PX = 2.4;         // a comma smaller than this (its reach, in pixels) is a dot
const LEAST_PX = 1.1;       // and one smaller than this is not drawn, nor walked beyond
const MOVING_PX = 3.2;      // while the picture moves: nothing smaller than this (no dots), and at most MOST_MOVING copies
const MOST_MOVING = 800;
const REST_MS = 120;        // the picture has stood this long before the small copies are laid out again
const css = (c, a = 1) => `rgba(${Math.round(255 * c[0])},${Math.round(255 * c[1])},${Math.round(255 * c[2])},${a})`;
const onH = (q) => [q[0], q[1], Math.hypot(1, q[0], q[1])];

/** The colour a copy's comma fills with: the Jets' ink of that number, between its two tones. */
export function clockInk(n, c) {
  const k = tcInk(Math.max(2, n), c);
  return [0.3 * k.a[0] + 0.7 * k.b[0], 0.3 * k.a[1] + 0.7 * k.b[1], 0.3 * k.a[2] + 0.7 * k.b[2]].map((x) => Math.min(1, x));
}

/**
 * deps: { canvas, getModel(), getBase() (the surface's own piece), getPlan(model, base) → { tc } | null (the
 * assignment's plan on it), getDisc(), rawToPiece(model, base) (hyperbolic: the picture into the piece's frame,
 * unfolded), foldedToPiece(model, base) (the same, folded: where no assignment is on), dark() }.
 *   setOn(bool)   the print is up (and its pane shown): the canvas is shown and drawn at every frame
 *   sync()        the picture moved in this frame: draw again now, so that marks and commas are one picture
 *   seek(t|null)  stand at the time t (seconds); null: run again
 *   state()       for the checks
 */
export function createClocksView(deps) {
  const canvas = deps.canvas;
  const none = { setOn() {}, sync() {}, seek() {}, isOn: () => false, state: () => ({ on: false }), carryAll: () => null };
  if (!canvas || typeof canvas.getContext !== 'function') return none;
  const ctx = canvas.getContext('2d');
  let on = false, raf = 0, t0 = 0, held = null, drawnAt = -1;
  let set = null, setFor = null, copies = [], copiesKey = '', last = { copies: 0, drawn: 0, dots: 0, ms: 0, classes: [] };
  let laid = null, laidKey = '', laidSet = null;         // (the commas' places on the screen, for the view that is up)
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const time = () => (held !== null ? held : (now() - t0) / 1000);

  /** The picture's frame against the piece's: { toPic (a point of the piece's frame to the picture), toPiece }. */
  function frames(m, base, tc) {
    if (m.kind === 'H') {
      let T;
      if (tc) T = tcViewInto(tc, deps.rawToPiece(m, base)); else T = deps.foldedToPiece(m, base);
      if (!T) return null;
      const Ti = invIso('H', T);
      return { toPicM: Ti, toPieceM: T, toPic: (x) => onH(apply3(Ti, x)), toPiece: (p) => onH(apply3(T, p)) };
    }
    const V = m.st.view, Vi = invIso(m.kind === 'S' ? 'S' : 'E', V);
    return { toPicM: V, toPieceM: Vi, toPic: (x) => apply3(V, x), toPiece: (p) => apply3(Vi, p) };
  }

  /**
   * One frame. `moving`: the picture is being moved, and the commas are laid out anew at every frame: then the copies
   * under MOVING_PX across are left out and the small ones drawn with fewer points, as the pane itself draws coarser
   * while it moves; they come back with the first frame at rest.
   */
  function draw(moving = false) {
    const m = deps.getModel(), disc = deps.getDisc(), t1 = now();
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1), W = canvas.clientWidth, H = canvas.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    last = { copies: 0, drawn: 0, dots: 0, ms: 0, classes: [], kind: m ? m.kind : null, problem: '' };
    if (!on || !m || !disc || m.kind === 'B' || !(W > 2) || !(H > 2)) return;
    const base = deps.getBase();
    if (!base || base.kind !== m.kind) return;
    const grp = tcGroup(base);
    if (!grp) { last.problem = 'no generators'; return; }
    const plan = deps.getPlan(m, base), tc = plan && plan.tc ? plan.tc : null;
    if (!set || setFor !== base || set.tc !== (tc || set.tc) || (!!tc) !== set.on) {
      const flat = base.kind === 'E' ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0 } : null;
      set = buildClocks(grp, tc, flat); setFor = base; copiesKey = '';
    }
    if (!set) { last.problem = 'no room'; return; }
    const F = frames(m, base, tc);
    if (!F) return;
    const kind = set.kind, dark = deps.dark ? !!deps.dark() : true;
    // how large a comma is drawn at a place of the picture (its reach, in css pixels)
    const pxAt = (p) => { const u = disc.unitAt ? disc.unitAt(p) : 0; return u > 0 ? set.r / u : 0; };

    // -- the copies the picture shows: walked from the copy under the middle
    const key = [moving ? 1 : 0, W, H, disc.zoom || 1, disc.chart || '', disc.sphereChart || '', disc.euclidChart || '', F.toPicM.map((x) => x.toFixed(5)).join(',')].join('|');
    const leastPx = moving ? MOVING_PX : LEAST_PX;
    if (key !== copiesKey) {
      copiesKey = key;
      const pad = 30, taken = new Set();
      const wanted = (M) => {
        const c = F.toPic(apply3(M, set.q));
        if (kind === 'S') return true;
        const s = disc.toScreen(c);
        if (!s) return false;
        const px = pxAt(c);
        if (!(px >= leastPx && s[0] > -px - pad && s[0] < W + px + pad && s[1] > -px - pad && s[1] < H + px + pad)) return false;
        // (a chart that winds the plane round, as a frieze's ring does, shows many copies at one place: one of them is drawn)
        const spot = `${Math.round(s[0] * 2)},${Math.round(s[1] * 2)}`;
        if (taken.has(spot)) return false;
        taken.add(spot);
        return true;
      };
      let seed = null;
      if (kind !== 'S') {
        const mid = disc.toPoint(W / 2, H / 2);
        if (mid && mid.p) {
          const loc = tcLocate(set.tc, F.toPiece(mid.p));
          seed = { M: invIso(kind, loc.f), vi: loc.vi };
        }
      }
      copies = clockCopies(set, wanted, seed, moving ? MOST_MOVING : MOST).map((c) => ({ vi: c.vi, P: mul3(F.toPicM, c.M) }));
    }

    // -- where the commas stand on the screen: worked out once for a view, since they do not move while it stands
    const body = [set.comma, set.commaCoarse, set.commaTiny];
    const fix = kind === 'H' ? onH : (x) => x;
    if (!laid || laidKey !== key || laidSet !== set) {
      laidKey = key; laidSet = set;
      const N0 = set.N, rim = Math.max(W, H);
      laid = { path: typeof Path2D === 'function' ? new Path2D() : null, items: Array.from({ length: N0 }, () => []), dots: Array.from({ length: N0 }, () => []), drawn: 0, dotted: 0 };
      for (const c of copies) {
        const centre = fix(apply3(c.P, set.q)), sc = disc.toScreen(centre);
        if (!sc) continue;
        const px = pxAt(centre);
        if (!(px >= leastPx) || sc[0] < -px || sc[0] > W + px || sc[1] < -px || sc[1] > H + px) continue;
        if (px < DOT_PX) { laid.dots[c.vi].push(sc[0], sc[1], Math.max(0.7, px)); laid.dotted++; continue; }
        const lod = moving ? (px > 34 ? 0 : px > 13 ? 1 : 2) : (px > 22 ? 0 : px > 8 ? 1 : 2), src = body[lod], n = src.length, pts = new Float32Array(2 * n);
        // (a polygon carried to the screen; left out whole if a point of it is not shown, or it is torn by the chart)
        let ok = true;
        for (let i = 0; i < n && ok; i++) {
          const q = disc.toScreen(fix(apply3(c.P, src[i])));
          if (!q || !(Math.abs(q[0]) < 1e5) || !(Math.abs(q[1]) < 1e5) || (i && Math.hypot(q[0] - pts[2 * i - 2], q[1] - pts[2 * i - 1]) > 0.5 * rim)) ok = false;
          else { pts[2 * i] = q[0]; pts[2 * i + 1] = q[1]; }
        }
        if (!ok) continue;
        if (laid.path) { laid.path.moveTo(pts[0], pts[1]); for (let i = 1; i < n; i++) laid.path.lineTo(pts[2 * i], pts[2 * i + 1]); laid.path.closePath(); }
        laid.items[c.vi].push({ lod, pts });
        laid.drawn++;
      }
    }

    // -- what each kind of copy shows now: its colour, how far its line has come, and which points bound its full part
    const t = time(), N = set.N, cls = [], LOCAL = [COMMA, COMMA_COARSE, COMMA_TINY];
    // (the full part of a comma, as a recipe over the comma's own points: a point of it, or the point a part `t` of
    // the way from one to the next, where the line crosses that edge. On the screen the crossing is taken that part
    // of the way between the two points' places: an edge of a comma is short, and straight to within a hair.)
    const recipe = (poly, ph) => {
      const wl = wipeLine(ph), out = [], n = poly.length, inside = (q) => (wl.rising ? q[1] >= wl.y : q[1] <= wl.y);
      for (let i = 0; i < n; i++) {
        const A = poly[i], B = poly[(i + 1) % n], ia = inside(A), ib = inside(B);
        if (ia) out.push(i, -1, 0);
        if (ia !== ib) out.push(i, (i + 1) % n, (wl.y - A[1]) / (B[1] - A[1]));
      }
      return out.length >= 9 ? out : null;
    };
    for (let v = 0; v < N; v++) {
      const ph = clockPhase(set, v, t), wl = wipeLine(ph);
      cls.push({ ph, ink: clockInk(set.n, clockColour(set, v)), part: wl.rising ? (ph * 2) % 1 : 1 - ((ph * 2) % 1), colour: clockColour(set, v), rec: LOCAL.map((poly) => recipe(poly, ph)) });
    }
    // the empty commas, the full parts in each kind's colour, then every comma's outline over both
    ctx.lineJoin = 'round';
    if (laid.path) { ctx.fillStyle = dark ? 'rgba(255,255,255,0.10)' : 'rgba(20,30,45,0.09)'; ctx.fill(laid.path); }
    for (let v = 0; v < N; v++) {
      const k = cls[v], items = laid.items[v] || [], dotsV = laid.dots[v] || [];
      if (items.length) {
        ctx.beginPath();
        for (const it of items) {
          const rec = k.rec[it.lod], pts = it.pts;
          if (!rec) continue;
          for (let r = 0; r < rec.length; r += 3) {
            const i = rec[r], j = rec[r + 1];
            let x = pts[2 * i], y = pts[2 * i + 1];
            if (j >= 0) { const u = rec[r + 2]; x += u * (pts[2 * j] - x); y += u * (pts[2 * j + 1] - y); }
            if (r) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          }
          ctx.closePath();
        }
        ctx.fillStyle = css(k.ink, 1);
        ctx.fill();
      }
      if (dotsV.length) {
        ctx.fillStyle = css(k.ink, 0.25 + 0.75 * k.part);
        ctx.beginPath();
        for (let d = 0; d < dotsV.length; d += 3) { const r = dotsV[d + 2]; ctx.rect(dotsV[d] - r, dotsV[d + 1] - r, 2 * r, 2 * r); }
        ctx.fill();
      }
    }
    if (laid.path) { ctx.strokeStyle = dark ? 'rgba(255,255,255,0.42)' : 'rgba(20,30,45,0.5)'; ctx.lineWidth = 1; ctx.stroke(laid.path); }
    last = {
      copies: copies.length, drawn: laid.drawn, dots: laid.dotted, ms: now() - t1, kind, problem: '', t, period: CLOCK_PERIOD, n: set.n, m: set.m, index: N, reach: set.r,
      classes: cls.map((k, v) => ({ vi: v, colour: k.colour, phase: k.ph, ink: k.ink.map((x) => Math.round(255 * x)) })),
    };
    drawnAt = t;
  }

  // (while the picture moves the pane draws at every frame and the commas are drawn with it, in sync(): the frame's
  // own turn then draws nothing more. One drawing a frame, whichever of the two comes first in it.)
  let synced = false, movedAt = -1e9;
  const tick = () => { raf = 0; if (!on) return; if (synced) synced = false; else draw(now() - movedAt < REST_MS); raf = requestAnimationFrame(tick); };
  function setOn(want) {
    want = !!want;
    if (want === on) return;
    on = want;
    canvas.hidden = !on;
    if (on) { if (!t0) t0 = now(); copiesKey = ''; if (!raf) raf = requestAnimationFrame(tick); } else {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  return {
    setOn, isOn: () => on,
    sync: () => { if (on) { draw(true); synced = true; movedAt = now(); } },
    seek: (t) => { if (t === null || t === undefined) { if (held !== null) { t0 = now() - held * 1000; held = null; } } else held = Number(t) || 0; if (on) draw(); return time(); },
    /**
     * For the checks: what is drawn, and the commas' places. `at`: up to 400 copies as { x, y (css pixels of the
     * canvas), px (the comma's reach there), vi }.
     */
    state: () => ({
      on, held: held !== null, ...last,
      at: on && set ? copies.slice(0, 400).map((c) => {
        const disc = deps.getDisc(), p = (set.kind === 'H' ? onH : (x) => x)(apply3(c.P, set.q)), s = disc ? disc.toScreen(p) : null;
        return s ? { x: s[0], y: s[1], px: disc.unitAt ? set.r / disc.unitAt(p) : 0, vi: c.vi } : null;
      }).filter(Boolean) : [],
    }),
  };
}
