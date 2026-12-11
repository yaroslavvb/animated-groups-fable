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
import { buildClocks, clockCopies, clockPhase, clockColour, wipePoly, wipeLine, COMMA, COMMA_COARSE, COMMA_TINY, CLOCK_PERIOD } from './clocks.js';

const MOST = 2600;          // copies drawn at most
const DOT_PX = 2.4;         // a comma smaller than this (its reach, in pixels) is a dot
const LEAST_PX = 0.9;       // and one smaller than this is not drawn, nor walked beyond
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

  function draw() {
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
    const key = [W, H, disc.zoom || 1, disc.chart || '', disc.sphereChart || '', disc.euclidChart || '', F.toPicM.map((x) => x.toFixed(5)).join(',')].join('|');
    if (key !== copiesKey) {
      copiesKey = key;
      const pad = 30, taken = new Set();
      const wanted = (M) => {
        const c = F.toPic(apply3(M, set.q));
        if (kind === 'S') return true;
        const s = disc.toScreen(c);
        if (!s) return false;
        const px = pxAt(c);
        if (!(px >= LEAST_PX && s[0] > -px - pad && s[0] < W + px + pad && s[1] > -px - pad && s[1] < H + px + pad)) return false;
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
      copies = clockCopies(set, wanted, seed, MOST).map((c) => ({ vi: c.vi, P: mul3(F.toPicM, c.M) }));
    }

    // -- what each kind of copy shows now: its colour, how far its line has come, and the full part as points
    const t = time(), N = set.N, cls = [];
    for (let v = 0; v < N; v++) {
      const ph = clockPhase(set, v, t), ink = clockInk(set.n, clockColour(set, v)), wl = wipeLine(ph);
      const part = wl.rising ? (ph * 2) % 1 : 1 - ((ph * 2) % 1);
      cls.push({
        ph, ink, part, colour: clockColour(set, v),
        full: [set.lay(wipePoly(ph, COMMA)), set.lay(wipePoly(ph, COMMA_COARSE)), set.lay(wipePoly(ph, COMMA_TINY))],
        path: [], dots: [],
      });
    }
    const body = [set.comma, set.commaCoarse, set.commaTiny];
    const fix = kind === 'H' ? onH : (x) => x;
    const bodies = [], rim = Math.max(W, H);
    let drawn = 0, dots = 0;
    const trace = (list, P, pts) => {
      // (a polygon carried to the screen; left out whole if a point of it is not shown, or it is torn by the chart)
      const out = new Array(pts.length);
      for (let i = 0; i < pts.length; i++) {
        const s = disc.toScreen(fix(apply3(P, pts[i])));
        if (!s || !(Math.abs(s[0]) < 1e5) || !(Math.abs(s[1]) < 1e5)) return false;
        if (i && Math.hypot(s[0] - out[i - 1][0], s[1] - out[i - 1][1]) > 0.5 * rim) return false;
        out[i] = s;
      }
      list.push(out);
      return true;
    };
    for (const c of copies) {
      const centre = fix(apply3(c.P, set.q)), s = disc.toScreen(centre);
      if (!s) continue;
      const px = pxAt(centre);
      if (!(px >= LEAST_PX) || s[0] < -px || s[0] > W + px || s[1] < -px || s[1] > H + px) continue;
      const k = cls[c.vi];
      if (px < DOT_PX) { k.dots.push([s[0], s[1], px]); dots++; continue; }
      const lod = px > 26 ? 0 : px > 9 ? 1 : 2;
      if (!trace(bodies, c.P, body[lod])) continue;
      if (k.full[lod].length >= 3) trace(k.path, c.P, k.full[lod]);
      drawn++;
    }
    const pathOf = (polys) => {
      ctx.beginPath();
      for (const poly of polys) {
        ctx.moveTo(poly[0][0], poly[0][1]);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
        ctx.closePath();
      }
    };
    // the empty commas, the full parts in each kind's colour, then every comma's outline over both
    ctx.lineJoin = 'round';
    pathOf(bodies);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.10)' : 'rgba(20,30,45,0.09)';
    ctx.fill();
    for (const k of cls) {
      if (k.path.length) { pathOf(k.path); ctx.fillStyle = css(k.ink, 1); ctx.fill(); }
      if (k.dots.length) {
        ctx.fillStyle = css(k.ink, 0.25 + 0.75 * k.part);
        ctx.beginPath();
        for (const d of k.dots) { const r = Math.max(0.7, d[2]); ctx.rect(d[0] - r, d[1] - r, 2 * r, 2 * r); }
        ctx.fill();
      }
    }
    pathOf(bodies);
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.42)' : 'rgba(20,30,45,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    last = {
      copies: copies.length, drawn, dots, ms: now() - t1, kind, problem: '', t, period: CLOCK_PERIOD, n: set.n, m: set.m, index: N, reach: set.r,
      classes: cls.map((k, v) => ({ vi: v, colour: k.colour, phase: k.ph, ink: k.ink.map((x) => Math.round(255 * x)) })),
    };
    drawnAt = t;
  }

  const tick = () => { raf = 0; if (!on) return; draw(); raf = requestAnimationFrame(tick); };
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
    sync: () => { if (on) draw(); },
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
