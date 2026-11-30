// harness.js — the Surface pane alone, driven by pillows' cards, for the checks of S/build/surface/ (jumpscan, the
// read-back of the field, the seams zoomed, frame times). Not part of the page.
// Address: #k=3333&L=..&tw=..&card=0|1|2&az=55&el=16&zoom=1&ease=1&aa=1&dpr=2&marks=1&w=560&h=520&ek=0.55 (the easing k)&look=<json>&kf=proto|real
import { stateFor, withNumbers, activate, keyOf, cardsOf, CARD_KEYS, turnTwist, lengthText, twistText } from '../../../pqrs-pillows/src/state.js';
import { createCards } from '../../../pqrs-pillows/src/cards.js';
import { createSurfaceModel } from '../../src/surface/model.js';
import { createSurfacePane, fieldDecode } from '../../src/surface/pane.js';
import { showSurface, resetSurface } from '../../src/surface/show.js';
import * as KF from '../../src/kf/data.js';
import * as PARAMS from '../../src/kf/params.js';
import { createFieldLayer } from '../../src/kf/layer.js';
import { layout } from '../../../pqrs-pillows/src/flips.js';
import { GROUND } from '../../../the-folding/src/palette.js';

const q = new URLSearchParams(location.hash.slice(1));
const num = (k, d) => (q.has(k) ? Number(q.get(k)) : d);
const $ = (id) => document.getElementById(id);
let look = PARAMS.normalizeLook(q.has('look') ? JSON.parse(q.get('look')) : PARAMS.DEFAULT_LOOK);
// the pane's size in css px (default 560 x 520; the page's at a 1280 x 900 window is about 562 x 444)
if (q.has('w')) $('surf-wrap').style.width = `${num('w', 560)}px`;
if (q.has('h')) $('surf-wrap').style.height = `${num('h', 520)}px`;
let ease = num('ease', 1) !== 0;
const sm = createSurfaceModel({ levels: 5, ease, ...(q.has('ek') ? { flat: { k: num('ek', 0.55) } } : {}) });
const pane = createSurfacePane($('view'), { labelLayer: $('labels'), view: { az: num('az', 55), el: num('el', 16), zoom: num('zoom', 1) }, antialias: num('aa', 1) !== 0, maxDpr: num('dpr', 2) });
const fdOf = (st, lk) => KF.fieldData(st, lk);
let state = stateFor(q.get('k') || '3333');
if (q.has('card')) state = activate(state, CARD_KEYS[num('card', 0)]).state;
if (q.has('L') || q.has('tw')) state = withNumbers(state, { ...(q.has('L') ? { L: num('L', 1) } : {}), ...(q.has('tw') ? { tw: num('tw', 0) } : {}) });
const log = { draws: 0, flips: 0, last: null };
let marksOn = num('marks', 1) !== 0;

const cards = createCards($('cards'), {
  onActivate: (key) => press(key),
  onInput: (key, numbers, meta) => input(key, numbers, meta),
  onPlay: () => {},
  format: { length: lengthText, twist: twistText },
});
let pending = null, raf = 0;
function draw(next, opts = {}) {
  state = next;
  const t0 = performance.now();
  const info = showSurface(pane, sm, state, fdOf, look, { ...opts, ease });
  if (!marksOn) { pane.setCurves([]); pane.setMarks([]); pane.render(); }
  log.draws += info.drawn ? 1 : 0; log.last = { ms: performance.now() - t0, ease: info.ease, drawn: info.drawn, fd: info.fd && info.fd.key };
  cards.update(cardsOf(state), state);
  $('note').textContent = `${state.k} cut ${keyOf(state)}  L ${state.L.toFixed(4)} tw ${state.tw.toFixed(4)}  ease s ${info.ease ? info.ease.s.toFixed(3) : '-'}  kf ${window.__kfProto ? 'stand-in (dev/surface/kf-proto)' : 'src/kf'}  ${log.last.ms.toFixed(1)} ms`;
  return info;
}
function press(key) {
  const r = activate(state, key);
  if (!r.changed) return false;
  log.flips++;
  draw(r.state, { flip: { invQ: r.invQ } });
  return true;
}
function input(key, numbers, meta = {}) {
  if (key !== keyOf(state)) press(key);
  const next = withNumbers(state, numbers, meta.range && Number.isFinite(numbers.L) ? { lRange: meta.range } : {});
  if (next === state) return;
  pending = { next, opts: { dragging: !!meta.dragging, moved: key } };
  state = next;
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; const p = pending; pending = null; if (p) draw(p.next, p.opts); });
}
draw(state, { cold: true });

/** The pixels of the pane's canvas as RGBA bytes, read in this task right after a render (no preserved buffer needed). */
function pixels() {
  const c = $('view'), t = document.createElement('canvas');
  t.width = c.width; t.height = c.height;
  const x = t.getContext('2d', { willReadFrequently: true });
  x.drawImage(c, 0, 0);
  return { W: c.width, H: c.height, data: x.getImageData(0, 0, c.width, c.height).data };
}
const fromDisc = (w) => { const r2 = w[0] * w[0] + w[1] * w[1], s = 2 / (1 - r2); return [s * w[0], s * w[1], (1 + r2) / (1 - r2)]; };

window.__surf = {
  ready: true,
  get proto() { return !!window.__kfProto; },
  state: () => ({ k: state.k, key: keyOf(state), L: state.L, tw: state.tw, perm: state.perm.slice(), smKey: sm.state ? keyOf(sm.state) : null }),
  log: () => ({ ...log }),
  open(sig) { state = stateFor(sig); return draw(state, { cold: true }) && this.state(); },
  set(numbers, { key = null, dragging = false } = {}) { input(key || keyOf(state), numbers, { dragging }); if (raf) { cancelAnimationFrame(raf); raf = 0; const p = pending; pending = null; if (p) draw(p.next, p.opts); } return this.state(); },
  press,
  turn(step) { draw(turnTwist(state, step), { moved: keyOf(state), steady: true }); return this.state(); },
  look(lk) { look = PARAMS.normalizeLook({ ...look, ...lk }); showSurface(pane, sm, sm.state, fdOf, look, { lookOnly: true, ease }); return look; },
  marks(on) { marksOn = !!on; draw(state, { lookOnly: true }); return marksOn; },
  view(v) { pane.setView(v); pane.render(); return pane.getView(); },
  reset() { return resetSurface(pane, sm, fdOf, look, { reducedMotion: true, ease }); },
  pane: () => pane,
  model: () => sm,
  stats: () => ({ ...pane.R.stats }),
  /**
   * The read-back check: the field the GPU puts on every k-th pixel of the solid against evalField (float64) at the
   * point the GPU says the pixel is (the normalised interpolated vector, read back too). Lines and marks are hidden
   * meanwhile; the pane must be made with aa=0 (one sample a pixel) for exact bytes. Returns the error statistics.
   */
  readback({ every = 3 } = {}) {
    const was = marksOn;
    marksOn = false; draw(state, { lookOnly: true });
    pane.R.setStyle({ background: null });                                // off the solid: alpha 0
    const planes = [];
    for (const mode of [1, 2, 3, 4]) { pane.debug(mode); pane.render(); planes.push(pixels()); }
    pane.debug(0); pane.R.setStyle({ background: GROUND }); marksOn = was; draw(state, { lookOnly: true });
    const fd = KF.fieldData(sm.state, look), flat = fd.kind === 'E', { W, H } = planes[0];
    let n = 0, worst = 0, sum2 = 0, fsum2 = 0, bad = 0, worstAt = null;
    const errs = [];
    for (let y = 0; y < H; y += every) for (let x = 0; x < W; x += every) {
      const i = 4 * (y * W + x);
      if (planes[0].data[i + 3] !== 255) continue;                      // not on the solid
      const v = planes.map((p) => [p.data[i], p.data[i + 1], p.data[i + 2]]);
      const Fg = [fieldDecode(...v[0], -8, 8), fieldDecode(...v[1], -8, 8)];
      const s = flat ? 8 : 1, w = [fieldDecode(...v[2], -s, s), fieldDecode(...v[3], -s, s)];
      if (!flat && w[0] * w[0] + w[1] * w[1] >= 1) { bad++; continue; }
      const p = flat ? [w[0], w[1], 1] : fromDisc(w), Fc = KF.evalField(fd, p);
      const e = Math.hypot(Fg[0] - Fc[0], Fg[1] - Fc[1]);
      n++; sum2 += e * e; fsum2 += Fc[0] * Fc[0] + Fc[1] * Fc[1]; errs.push(e);
      if (e > worst) { worst = e; worstAt = { x, y, Fg, Fc, w }; }
    }
    errs.sort((a, b) => a - b);
    return { pixels: n, offDisc: bad, worst, rms: Math.sqrt(sum2 / Math.max(1, n)), p99: errs[Math.floor(0.99 * (errs.length - 1))] || 0, fieldRms: Math.sqrt(fsum2 / Math.max(1, n)), worstAt, kind: fd.kind, W, H };
  },
  /**
   * Play, filmed: the cut's Twist turned by `step` turns n times (pillows' turnTwist: past +1/2 it comes in at -1/2),
   * each drawn with the steady pose as the page draws Play; the mean difference of each frame from the one before
   * (0..255, the largest channel, laid on white), as jumpscan measures it.
   */
  film(n = 500, step = 0.002) {
    let prev = null, wraps = 0;
    const means = [], tws = [];
    for (let i = 0; i <= n; i++) {
      // (frame 0 is drawn here too: without a preserved buffer a canvas read in a later task is blank)
      if (i) { const before = state.tw; draw(turnTwist(state, step), { moved: keyOf(state), steady: true }); if (state.tw < before) wraps++; } else pane.render();
      const { data } = pixels();
      if (prev) {
        let sum = 0, cnt = 0;
        for (let k = 0; k < data.length; k += 4) {
          const a = data[k + 3] / 255, b = prev[k + 3] / 255;
          let d = 0;
          for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs((data[k + c] * a + 255 * (1 - a)) - (prev[k + c] * b + 255 * (1 - b))));
          sum += d; cnt++;
        }
        means.push(sum / cnt); tws.push(state.tw);
      }
      prev = data;
    }
    const sorted = means.slice().sort((a, b) => a - b), median = sorted[sorted.length >> 1];
    let li = 0; means.forEach((m, i) => { if (m > means[li]) li = i; });
    return { frames: n, median, largest: means[li], at: tws[li], jumps: means.map((m, i) => ({ m, tw: tws[i] })).filter((x) => x.m > 3 * median + 0.5), wraps, means, tws };
  },
  /**
   * The two panes at the four cone points. (1) the Surface pane: the read-back (as readback()) on the pixels within
   * rPx device px of where each cone point is drawn; (2) the Pattern pane's field layer (src/kf/layer.js) on a canvas
   * of its own, its camera centred on the cone point (the home point, pair frame of sm.state), zoomed `zoom` times:
   * its raw field (layer.readField, float32 target) on every 4th pixel against evalField at that pixel's point. Both
   * against the same float64 function; seams.mjs / surface-seams.test.js show that function invariant under the group.
   */
  coneCheck({ rPx = 24, zoom = 6, size = 384 } = {}) {
    const fd = KF.fieldData(sm.state, look), flat = fd.kind === 'E', st = sm.state;
    const lay = layout(st), slots = [lay.X(0), lay.X(1), lay.Y(0), lay.Y(1)], home = [0, 1, 2, 3].map((f) => slots[st.perm.indexOf(f)]);
    // (1) the solid near each cone point
    const was = marksOn;
    const at = ['P', 'Q', 'R', 'S'].map((id) => pane.markAt(id));
    const dpr = $('view').width / $('view').clientWidth;
    marksOn = false; draw(state, { lookOnly: true });
    pane.R.setStyle({ background: null });
    const planes = [];
    for (const mode of [1, 2, 3, 4]) { pane.debug(mode); pane.render(); planes.push(pixels()); }
    pane.debug(0); pane.R.setStyle({ background: GROUND }); marksOn = was; draw(state, { lookOnly: true });
    const { W } = planes[0], solid = [];
    at.forEach((q, f) => {
      let n = 0, worst = 0;
      if (q && q[2]) {
        const X = q[0] * dpr, Y = q[1] * dpr;
        for (let y = Math.floor(Y - rPx); y <= Y + rPx; y++) for (let x = Math.floor(X - rPx); x <= X + rPx; x++) {
          if ((x - X) ** 2 + (y - Y) ** 2 > rPx * rPx || x < 0 || y < 0 || x >= W || y >= planes[0].H) continue;
          const i = 4 * (y * W + x);
          if (planes[0].data[i + 3] !== 255) continue;
          const v = planes.map((p) => [p.data[i], p.data[i + 1], p.data[i + 2]]);
          const Fg = [fieldDecode(...v[0], -8, 8), fieldDecode(...v[1], -8, 8)], s8 = flat ? 8 : 1, w = [fieldDecode(...v[2], -s8, s8), fieldDecode(...v[3], -s8, s8)];
          const Fc = KF.evalField(fd, flat ? [w[0], w[1], 1] : fromDisc(w));
          worst = Math.max(worst, Math.hypot(Fg[0] - Fc[0], Fg[1] - Fc[1])); n++;
        }
      }
      solid.push({ cone: 'PQRS'[f], pixels: n, worst, front: !!(q && q[2]) });
    });
    // (2) the Pattern pane's layer, centred on each cone point
    const c2 = document.createElement('canvas'); c2.width = size; c2.height = size;
    const layer = createFieldLayer(c2, { preserve: true }), pattern = [];
    for (let f = 0; f < 4; f++) {
      const P = home[f];
      const Vinv = flat ? Float64Array.from([1, 0, P[0], 0, 1, P[1], 0, 0, 1])
        : (() => { const [x, y, z] = P, k = 1 / (1 + z); return Float64Array.from([1 + x * x * k, x * y * k, x, x * y * k, 1 + y * y * k, y, x, y, z]); })();
      const R = flat ? (zoom * size) / 4 : (zoom * size) / 2, camera = { kind: fd.kind, Vinv, cx: size / 2, cy: size / 2, R };
      const raw = layer.readField(fd, look, camera);
      let n = 0, worst = 0, fr2 = 0;
      for (let y = 0; y < size; y += 4) for (let x = 0; x < size; x += 4) {
        const row = size - 1 - y, i = 4 * (row * size + x);                  // (readField's rows run bottom-up)
        const w = [(x + 0.5 - camera.cx) / R, (camera.cy - (y + 0.5)) / R];
        const v = flat ? [w[0], w[1], 1] : fromDisc(w), p = [0, 1, 2].map((r) => Vinv[3 * r] * v[0] + Vinv[3 * r + 1] * v[1] + Vinv[3 * r + 2] * v[2]);
        const Fc = KF.evalField(fd, p), e = Math.hypot(raw[i] - Fc[0], raw[i + 1] - Fc[1]);
        worst = Math.max(worst, e); n++; fr2 += Fc[0] * Fc[0] + Fc[1] * Fc[1];
      }
      pattern.push({ cone: 'PQRS'[f], pixels: n, worst, fieldRms: Math.sqrt(fr2 / n), reach: flat ? size / (2 * R) : 2 * Math.atanh(size / (2 * R)) });
    }
    layer.dispose();
    return { kind: fd.kind, solid, pattern };
  },
  /**
   * A slider frame's cost: n steps of the cut's Twist by `step` (the page's door: withNumbers, showSurface), each
   * made to finish by a one-pixel read-back. Script time (model + field data + pane) and the whole frame, median and
   * most, in ms; and the CPU part of the field data (fd.stats.cpuMs) for the states met.
   */
  sweepCost(n = 40, step = 0.003) {
    const gl = pane.R.gl, px = new Uint8Array(4), cpu = [], all = [], fdms = [];
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      const info = draw(withNumbers(state, { tw: state.tw + step }), { moved: keyOf(state), dragging: true });
      const t1 = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      all.push(performance.now() - t0); cpu.push(t1 - t0);
      if (info.fd && info.fd.stats) fdms.push(info.fd.stats.cpuMs);
    }
    const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    return { script: med(cpu), scriptMost: Math.max(...cpu), frame: med(all), frameMost: Math.max(...all), fieldData: fdms.length ? med(fdms) : null };
  },
  /** ms a frame: n renders, each made to finish by a one-pixel read-back. */
  time(n = 30, { warm = 5 } = {}) {
    const gl = pane.R.gl, px = new Uint8Array(4), one = () => { pane.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    for (let i = 0; i < warm; i++) one();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) one();
    return { ms: (performance.now() - t0) / n, W: gl.drawingBufferWidth, H: gl.drawingBufferHeight, renderer: (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })() };
  },
};
