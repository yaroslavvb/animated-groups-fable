// w-paint.js — a painted solid that is turned onto itself, and the shuffle of its paints each turn makes.
//
// A tap on a corner, an edge or a face turns the solid about the axis through it, by the least turn that brings the
// solid onto itself. Under the solid: which paint now sits in which place; and a board with one square for every
// way of ordering the paints, lit as the turns find them. On the icosahedron only half of the board can light.

import { getSolid } from './solids.js';
import { rotation, mul3, axisAngle, prod } from './group.js';
import * as P from './perm.js';
import { SolidView } from './draw3d.js';
import { PAINTS, INK, animate, ease, el, placesRow, tabs } from './ui.js';

export function mountPaint(root) {
  const canvas = root.querySelector('.cv-solid'), placesBox = root.querySelector('.places'), say = root.querySelector('.say');
  const board = root.querySelector('.board'), count = root.querySelector('.count');
  const view = new SolidView(canvas, { yaw: -0.36, pitch: 0.36 });
  const states = {};
  let S, st, busy = false, stop = null, auto = false;

  const paintFill = (f) => { const p = S.paintOf[f]; return p < 0 ? '#e6e7ea' : PAINTS[p].fill; };
  const paintDigit = (f) => { const p = S.paintOf[f]; return p < 0 ? null : { text: String(p + 1), ink: PAINTS[p].ink }; };

  function makeBoard() {
    const n = S.nPaints, all = P.all(n), even = all.filter((p) => P.sign(p) === 1), odd = all.filter((p) => P.sign(p) === -1);
    board.textContent = '';
    const cells = new Map();
    const block = (list, cls, title) => {
      const b = el('div', { class: 'block ' + cls }), grid = el('div', { class: 'cells' });
      list.forEach((p) => { const c = el('span', { class: 'cell' }); cells.set(P.rank(p), c); grid.append(c); });
      b.append(el('div', { class: 'block-t', text: title }), grid);
      board.append(b);
    };
    block(even, 'even', `${even.length} even shuffles`);
    block(odd, 'odd', `${odd.length} odd shuffles`);
    return cells;
  }

  function report() {
    const s = S.shuffles[st.pose];
    st.row.show(s);
    const kind = P.kindOf(s), arrows = P.arrows(s);
    say.textContent = arrows ? `${kind[0].toUpperCase() + kind.slice(1)}: ${arrows}.` : 'Every paint is in its own place.';
    st.seen.add(st.pose);
    for (const c of st.cells.values()) c.classList.remove('is-now');
    for (const g of st.seen) st.cells.get(P.rank(S.shuffles[g])).classList.add('is-seen');
    st.cells.get(P.rank(s)).classList.add('is-now');
    const total = P.factorial(S.nPaints);
    count.textContent = S.G.n < total
      ? `Turns found: ${st.seen.size} of ${S.G.n}. Of the other ${total - S.G.n} orderings: 0.`
      : `Turns found: ${st.seen.size} of ${S.G.n}.` + (st.seen.size === S.G.n ? ` That is every ordering of the ${S.nPaints} paints.` : '');
    root.classList.toggle('is-all', st.seen.size === S.G.n);
  }

  // turn the solid by the member g of its group, about g's own axis; then done()
  function turn(g, ms, done) {
    const m = S.G.elems[g], { axis, angle } = axisAngle(m), from = S.G.elems[st.pose];
    busy = true;
    view.hover = null;
    view.stick = { d: axis, colour: INK };
    stop = animate(ms == null ? 360 + 420 * angle / Math.PI : ms, (t) => { view.model = mul3(rotation(axis, angle * ease(t)), from); view.draw(); }, () => {
      st.pose = prod(S.G, g, st.pose);
      view.model = S.G.elems[st.pose];
      view.stick = null;
      busy = false;
      stop = null;
      report();
      view.draw();
      if (done) done();
    });
  }

  view.onTap = (pole) => {
    if (!pole || busy || auto) return;
    st.history.push(pole.turn);
    turn(pole.turn);
  };

  function show(name) {
    if (stop) { stop(); stop = null; }
    busy = false; auto = false;
    root.classList.remove('is-auto');
    if (S && st) { st.yaw = view.yaw; st.pitch = view.pitch; }
    S = getSolid(name);
    root.dataset.solid = name;
    if (!states[name]) states[name] = { pose: 0, seen: new Set(), history: [], yaw: name === 'prism' ? -0.5 : -0.36, pitch: name === 'prism' ? 0.5 : 0.36 };
    st = states[name];
    st.row = placesRow(placesBox, S.nPaints);
    st.cells = makeBoard();
    view.yaw = st.yaw; view.pitch = st.pitch;
    view.setSolid(S);
    view.fill = paintFill;
    view.digit = paintDigit;
    view.model = S.G.elems[st.pose];
    for (const x of root.querySelectorAll('[data-for]')) x.hidden = !x.dataset.for.split(',').includes(name);
    report();
    view.draw();
  }

  root.querySelector('.undo').addEventListener('click', () => {
    if (busy || auto || !st.history.length) return;
    turn(S.G.inv[st.history.pop()]);
  });
  root.querySelector('.home').addEventListener('click', () => {
    if (busy || auto || st.pose === 0) return;
    st.history = [];
    turn(S.G.inv[st.pose]);
  });
  // every turn not yet found, one after another: from any pose every other is a single turn away
  root.querySelector('.all').addEventListener('click', () => {
    if (busy || auto) return;
    auto = true;
    root.classList.add('is-auto');
    st.history = [];
    const next = () => {
      let g = -1;
      for (let i = 0; i < S.G.n; i++) if (!st.seen.has(i)) { g = i; break; }
      if (g < 0 || !auto) { auto = false; root.classList.remove('is-auto'); return; }
      turn(prod(S.G, g, S.G.inv[st.pose]), 170, next);
    };
    next();
  });

  const pick = tabs(root.querySelector('.tabs'), show);
  pick(root.dataset.solid || 'icosahedron');
  root.__paint = { get state() { return st; }, get solid() { return S; }, view, turn, get busy() { return busy || auto; } };
}
