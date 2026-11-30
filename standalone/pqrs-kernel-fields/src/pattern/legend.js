// legend.js — the small fixed legend of the Pattern pane: which mark is P, Q, R, S. It stands in a corner of the pane
// and never moves, so it cannot hop (the lead's rule for labels: pills only if they never hop, else a fixed legend).
// Each entry is the cone point as the pane shows it: its mark (a lens for order 2, an n-gon otherwise, the pane's own
// blue with a white edge) on a disc of the field's colour AT that cone point (each label's rosette keeps its own ink
// in the Print style: P gold, Q moss, R dark teal, S cream in Mint), and its label, "P3".
//
// Why not pills on the copies: a pill can be carried exactly through slides of the view and through a press (pills.js,
// test/pattern-pills.test.js), but a slider step moves the copies far from the held pair by more than their spacing
// (measured: dev/pattern/measure-steps.mjs, 9999 and 4444 at the far corners of the engine's tile: a Twist step of
// 0.01 moves a copy by up to 0.36 of the spacing, a Length step of 2 % by 0.57), where no position can tell one copy
// from the next. Following the same copy there would need the group's words; not built. Pills: glue option labels: 'pills'.
//
//   const lg = createLegend(wrap);  lg.update([{ f, label, n, rgb: [r, g, b] 0..255 }]);  lg.clear();  lg.el
// (The icons are inline SVG, not canvases: a check that composites every canvas of the wrap does not meet them.)
const MARK = '#0072b2', NS = 'http://www.w3.org/2000/svg';

/** The mark's outline in a box of the given size, as SVG path data: the pane's shapes (a lens for 2, an n-gon). */
function markPath(n, size) {
  const h = size / 2, r = 0.34 * size, f = (x) => x.toFixed(2);
  if (n === 2) {
    const a1 = 1.25 * r * 0.8, w = 0.95 * r * 0.8;
    return `M${f(h + a1)} ${f(h)}Q${f(h)} ${f(h + w)} ${f(h - a1)} ${f(h)}Q${f(h)} ${f(h - w)} ${f(h + a1)} ${f(h)}Z`;
  }
  const rr = r * (n === 3 ? 1.12 : 1.0), a0 = -Math.PI / 2;
  let d = '';
  for (let k = 0; k < n; k++) { const a = a0 + (2 * Math.PI * k) / n; d += `${k ? 'L' : 'M'}${f(h + rr * Math.cos(a))} ${f(h + rr * Math.sin(a))}`; }
  return d + 'Z';
}

export function createLegend(wrap, { size = 16 } = {}) {
  const doc = wrap.ownerDocument;
  const el = doc.createElement('div');
  el.className = 'kf-legend';
  el.setAttribute('role', 'note');
  el.setAttribute('aria-label', 'which mark is which cone point');
  el.style.cssText = 'position:absolute;left:6px;top:6px;z-index:2;pointer-events:none;display:grid;grid-template-columns:auto auto;'
    + 'gap:2px 8px;padding:4px 7px;border-radius:7px;background:rgba(255,255,255,0.88);box-shadow:0 0 0 1px rgba(26,26,31,0.12);'
    + 'color:#1a1a1f;font:600 11px/16px system-ui,-apple-system,"Segoe UI",sans-serif;';
  wrap.appendChild(el);
  const items = [0, 1, 2, 3].map(() => {
    const row = doc.createElement('span');
    row.style.cssText = 'display:inline-flex;align-items:center;gap:4px;white-space:nowrap;';
    const svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('width', String(size)); svg.setAttribute('height', String(size)); svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.setAttribute('aria-hidden', 'true');
    svg.style.display = 'block';
    const disc = doc.createElementNS(NS, 'circle');
    disc.setAttribute('cx', String(size / 2)); disc.setAttribute('cy', String(size / 2)); disc.setAttribute('r', String(size / 2 - 0.5));
    disc.setAttribute('stroke', 'rgba(26,26,31,0.35)'); disc.setAttribute('stroke-width', '1');
    const mark = doc.createElementNS(NS, 'path');
    mark.setAttribute('fill', MARK); mark.setAttribute('stroke', 'rgba(255,255,255,0.95)'); mark.setAttribute('stroke-width', '1');
    svg.appendChild(disc); svg.appendChild(mark);
    const t = doc.createElement('span');
    row.appendChild(svg); row.appendChild(t); el.appendChild(row);
    return { row, disc, mark, t, key: '' };
  });
  return {
    el,
    update(entries) {
      for (const e of entries) {
        const it = items[e.f], key = `${e.label}|${e.n}|${e.rgb.join(',')}`;
        if (it.key === key) continue;
        it.key = key;
        it.t.textContent = e.label;
        it.row.title = `${e.label}: a cone point of order ${e.n}`;
        it.disc.setAttribute('fill', `rgb(${e.rgb[0]},${e.rgb[1]},${e.rgb[2]})`);
        it.mark.setAttribute('d', markPath(e.n, size));
      }
      el.hidden = false;
    },
    clear() { el.hidden = true; for (const it of items) it.key = ''; },
  };
}
