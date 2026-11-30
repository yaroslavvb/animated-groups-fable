// pills.js — the four label pills of the Pattern pane (P3, Q3, ...: the hub's small white pills, JUDGE-visual 3.6),
// each STUCK TO ONE COPY of its cone point: it never hops to another copy while it is seen.
//
// HOW A PILL KEEPS ITS COPY (exact bookkeeping, no guessing from pixels)
//   A copy is held as a point m of the model the pane draws, in the coordinates the pane's view V maps to the screen.
//   - The pane slides the view (a drag, a coast, the wheel, keys): V <- T V. m does not change: the pill goes with
//     the pattern.
//   - The pane multiplies the view on the right by a group element (recentring, the outlined tile folded in on a
//     slider move): V <- V g. The picture does not move, and m <- g^-1 m keeps it on the same copy. The generated
//     pane reports every such g (pane.gen.js opts.onRight).
//   - A flip (another card pressed) draws nothing, so nothing moves; at the next slider move the new cut's model is
//     laid where the picture was (glue.js): m is carried by its screen point, m <- V_new^-1 V_old m.
//   - After any change of the model (a slider step) m is moved onto the nearest copy of its cone point in the new
//     model: the steps are small, the copies far apart. A step that would move a pill by more than SNAP_MAX of the
//     plane's length is not followed: that pill is hidden at once (never moved) and comes back only at rest.
//   The view starting over (a reset, another orbifold) picks afresh: for each label the copy nearest the middle.
//   A pill fades out as its copy nears the disc's rim (or the plane's pane edge) and, once gone, is put on the
//   copy nearest the middle again only when the picture has been at rest a moment (glue.js), fading in.
//
//   const T = createPillTracker();  T.reset();  T.right(g, kind);  T.carry(Vfrom, Vto, kind);
//   T.frame(frame, state, model) -> [{ f, label, x, y, alpha, lost }]  (css px of the copy; frame: the pane's onFrame)
//   T.repick(frame, state, model, which)   put the labels `which` (features) on the copy nearest the middle
//   createPillLayer(wrap) -> { update(pills, { fade }), clear(), el }
import { psuToSO21, psuInv, invH } from '../../../two-features-two-handles/src/handles.js';
import { apply, mul, inv } from '../../../classification-of-surfaces/src/sym/geom.js';
import { featureLabel } from '../../../pqrs-pillows/src/state.js';
import { featureClasses, copiesNear, nearestCopy, toScreen, viewMiddle } from './copies.js';

export const PILL = Object.freeze({ dx: 10, dy: -14, fadeFrom: 0.62, fadeTo: 0.78, edge: 28, SNAP_MAX: 0.35 });
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createPillTracker(opts = {}) {
  const P = { ...PILL, ...opts };
  let copies = [null, null, null, null], lostAt = [0, 0, 0, 0], memoModel = null, memoClasses = null;
  const stats = { picks: 0, snaps: 0, lost: 0, worstSnap: 0, rights: 0, carries: 0, resets: 0 };
  const classesOf = (state, model) => {
    if (model !== memoModel) { memoModel = model; memoClasses = featureClasses(state, model); }
    return memoClasses;
  };
  function pick(frame, state, model, f) {
    const C = classesOf(state, model), mid = viewMiddle(frame), near = copiesNear(model, C.classOf[f], mid, 2);
    copies[f] = near.length ? near[0].q : null;
    stats.picks++;
  }
  return {
    stats,
    get copies() { return copies.map((m) => (m ? m.slice() : null)); },
    reset() { copies = [null, null, null, null]; stats.resets++; },
    /** The view was multiplied on the right by g: every copy keeps its place on the screen. */
    right(g, kind) {
      const Gi = kind === 'H' ? psuToSO21(psuInv(g)) : inv(g);
      copies = copies.map((m) => (m ? apply(Gi, m) : m));
      stats.rights++;
    },
    /** The model and the view were replaced (a flip's first slider step): every copy keeps its screen point. */
    carry(Vfrom, Vto, kind) {
      const M = mul(kind === 'H' ? invH(Vto) : inv(Vto), Vfrom);
      copies = copies.map((m) => (m ? apply(M, m) : m));
      stats.carries++;
    },
    /** One frame of the pane: each copy moved onto its cone point in this model; where each pill goes. */
    frame(frame, state, model) {
      const C = classesOf(state, model), out = [];
      for (let f = 0; f < 4; f++) {
        if (!copies[f]) pick(frame, state, model, f);
        else {
          const q = nearestCopy(model, C.classOf[f], copies[f]);
          if (q && q.d <= P.SNAP_MAX) { if (q.d > stats.worstSnap) stats.worstSnap = q.d; copies[f] = q.q; stats.snaps++; }
          else { copies[f] = q ? q.q : copies[f]; lostAt[f] = 1; stats.lost++; }
        }
        const m = copies[f];
        if (!m) { out.push({ f, label: featureLabel(state, f), x: NaN, y: NaN, alpha: 0, lost: true }); continue; }
        const [x, y] = toScreen(frame, m);
        let alpha;
        if (frame.kind === 'H') {
          const r = Math.hypot(x - frame.cx, y - frame.cy) / frame.R;
          alpha = 1 - smooth(P.fadeFrom, P.fadeTo, r);
        } else {
          const e = Math.min(x, y, frame.W - x, frame.H - y);
          alpha = smooth(0, P.edge, e);
        }
        if (lostAt[f]) alpha = 0;
        out.push({ f, label: featureLabel(state, f), x, y, alpha, lost: !!lostAt[f] });
      }
      return out;
    },
    /** Labels `which` go to the copy nearest the middle of the view (only when the picture rests). */
    repick(frame, state, model, which) {
      for (const f of which) { pick(frame, state, model, f); lostAt[f] = 0; }
    },
  };
}

/** The pills as elements in the pane's wrap, over the canvases; pointer events pass through. */
export function createPillLayer(wrap) {
  const doc = wrap.ownerDocument;
  const el = doc.createElement('div');
  el.className = 'kf-pills';
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2;overflow:hidden;';
  wrap.appendChild(el);
  const spans = [0, 1, 2, 3].map((f) => {
    const s = doc.createElement('span');
    s.className = 'kf-pill';
    s.dataset.f = String(f);
    s.style.cssText = 'position:absolute;left:0;top:0;transform:translate(-999px,-999px);padding:0 5px;height:18px;line-height:18px;'
      + 'border-radius:5px;background:rgba(255,255,255,0.9);box-shadow:0 0 0 1px rgba(26,26,31,0.35);color:#1a1a1f;'
      + 'font:700 12px/18px system-ui,-apple-system,"Segoe UI",sans-serif;white-space:nowrap;opacity:0;will-change:transform,opacity;';
    el.appendChild(s);
    return s;
  });
  const shown = [{}, {}, {}, {}];
  return {
    el, spans,
    update(pills, { fade = false } = {}) {
      for (const p of pills) {
        const s = spans[p.f], was = shown[p.f];
        if (was.label !== p.label) { s.textContent = p.label; was.label = p.label; }
        const ok = Number.isFinite(p.x) && Number.isFinite(p.y) && p.alpha > 0.001;
        // centred on (x + dx, y + dy), whole device-independent px (crisp text)
        const tx = ok ? Math.round(p.x + PILL.dx) : -999, ty = ok ? Math.round(p.y + PILL.dy - 9) : -999;
        const t = `translate(${tx}px,${ty}px) translate(-50%,0)`;
        if (was.t !== t) { s.style.transform = t; was.t = t; }
        const a = ok ? (p.alpha > 0.999 ? '1' : p.alpha.toFixed(3)) : '0';
        const tr = fade ? 'opacity 0.25s ease-out' : 'none';
        if (was.tr !== tr) { s.style.transition = tr; was.tr = tr; }
        if (was.a !== a) { s.style.opacity = a; was.a = a; }
      }
    },
    clear() { for (const s of spans) { s.style.opacity = '0'; } for (const w of shown) w.a = '0'; },
  };
}
