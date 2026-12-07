// w-layers.js — the game: pick whole kinds of turn and see whether they make a closed family (a layer).
//
// A family is the identity and some whole kinds of turn. It is closed when one of its turns after another is again
// one of its turns. When it is not, the page shows two of its turns and the turn they make, which is outside it,
// and offers to add that kind. On the prism one family is closed, on the octahedron two, on the icosahedron none:
// there the page counts the families tried until all 14 are ruled out.

import { getSolid, dot, unit, add } from './solids.js';
import { prod, orderOf, primeChain, everything, apply3, transpose3 } from './group.js';
import { SolidView } from './draw3d.js';
import { facing } from './scene.js';
import { WITNESS, animate, ease, el, tabs } from './ui.js';

const ROOT_NAME = { 2: 'a square root', 3: 'a cube root', 5: 'a fifth root' };
const COUNT = { 2: 'two', 3: 'three', 4: 'four' };
const sizes = (chain) => chain.map((x) => x.length);

// what is to be said of the family made of the identity and the kinds in `sel`
export function judge(S, sel) {
  const G = S.G, fam = [0];
  for (const k of S.kinds) if (sel.has(k.id)) fam.push(...k.elems);
  const inFam = new Uint8Array(G.n);
  for (const x of fam) inFam[x] = 1;
  const angleBetween = (a, b) => Math.acos(Math.min(1, Math.abs(dot(S.axes[S.axisOf[a]].u, S.axes[S.axisOf[b]].u))));
  if (fam.length === 1) {
    // the identity alone: two turns that do not commute, with axes as near each other as can be
    let best = null, bd = Infinity;
    for (let a = 1; a < G.n; a++) for (let b = 1; b < G.n; b++) {
      if (prod(G, a, b) === prod(G, b, a)) continue;
      const d = angleBetween(a, b) + 0.001 * (orderOf(G, a) + orderOf(G, b));
      if (d < bd) { bd = d; best = [a, b]; }
    }
    return { type: 'alone', size: 1, a: best[0], b: best[1] };
  }
  if (fam.length === G.n) return { type: 'all', size: G.n };
  // a pair of the family whose product is outside it: on one axis if there is such a pair, else on the nearest two axes
  let best = null, bd = Infinity;
  for (const a of fam) for (const b of fam) {
    if (!a || !b) continue;
    const c = prod(G, b, a);                       // a first, then b
    if (inFam[c]) continue;
    const d = S.axisOf[a] === S.axisOf[b] ? (a === b ? -2 : -1) : angleBetween(a, b);
    if (d < bd) { bd = d; best = { a, b, c }; }
  }
  if (best) return { type: 'open', size: fam.length, ...best, missing: S.kindOf[best.c], divides: G.n % fam.length === 0 };
  const sorted = fam.slice().sort((x, y) => x - y);
  return { type: 'layer', size: fam.length, up: sizes(primeChain(G, everything(G), sorted)), down: (primeChain(G, sorted, [0]) || []).map((x) => x.length) };
}

export function mountLayers(root) {
  const canvas = root.querySelector('.cv-solid'), chips = root.querySelector('.kinds'), verdict = root.querySelector('.verdict');
  const addBtn = root.querySelector('.add'), restBtn = root.querySelector('.rest'), tally = root.querySelector('.tally'), tallyText = root.querySelector('.tally-t');
  const view = new SolidView(canvas, { yaw: -0.36, pitch: 0.36 });
  view.seam = { colour: '#b9bcc4', width: 1.1 };
  view.fill = () => '#f2f3f5';
  const states = {};
  let S, st, stopView = null;

  const maskOf = (sel) => S.kinds.reduce((m, k) => m | (sel.has(k.id) ? 1 << k.id : 0), 0);
  const name = (g) => S.kinds[S.kindOf[g]].one;

  // the pole of g's axis nearest to a direction
  function poleNear(g, toward) {
    const ps = S.poles.filter((p) => p.axis === S.axisOf[g]);
    return dot(ps[0].d, toward) >= dot(ps[1].d, toward) ? ps[0] : ps[1];
  }

  function turnViewTo(d) {
    if (stopView) stopView();
    const to = facing(unit(d)), from = { yaw: view.yaw, pitch: view.pitch };
    // keep a little of the usual three-quarter look, and take the short way round
    to.pitch = Math.max(-0.9, Math.min(0.9, to.pitch + 0.12));
    let dy = to.yaw - from.yaw;
    while (dy > Math.PI) dy -= 2 * Math.PI;
    while (dy < -Math.PI) dy += 2 * Math.PI;
    stopView = animate(520, (t) => { const e = ease(t); view.yaw = from.yaw + dy * e; view.pitch = from.pitch + (to.pitch - from.pitch) * e; view.draw(); }, () => { stopView = null; });
  }

  function paintMarks(j) {
    const marks = [], sel = st.sel;
    // every axis: by the largest turn of the family about it, or faint when the family has none there
    for (const p of S.poles) {
      let order = 0;
      for (const g of S.axes[p.axis].elems) if (sel.has(S.kindOf[g])) order = Math.max(order, orderOf(S.G, g));
      marks.push(order ? { pole: p, order, style: 'on' } : { pole: p, order: p.order, style: 'off' });
    }
    if (j && (j.type === 'open' || j.type === 'alone')) {
      // the two turns of the witness, and the turn they make: at the ends of their axes that are turned to the eye
      const eye = apply3(transpose3(view.view()), [0, 0, 1]);
      const pa = poleNear(j.a, eye), pb = poleNear(j.b, pa.d);
      const named = [[pa, 'a', WITNESS.a, j.a]];
      if (j.b !== j.a) named.push([pb, 'b', WITNESS.b, j.b]);
      let mid = add(pa.d, pb.d);
      if (j.type === 'open') { const pc = poleNear(j.c, mid); named.push([pc, 'c', WITNESS.c, j.c]); mid = add(mid, pc.d); }
      // turns about one axis share its mark, which then carries all their letters
      const byPole = new Map();
      for (const [pole, letter, colour, g] of named) {
        if (!byPole.has(pole)) byPole.set(pole, { pole, order: orderOf(S.G, g), style: colour, letters: [] });
        const m = byPole.get(pole);
        m.order = Math.max(m.order, orderOf(S.G, g));
        m.letters.push([letter, colour]);
      }
      marks.push(...byPole.values());
      st.look = unit(mid);
    } else st.look = null;
    view.marks = marks;
  }

  const strong = (text, colour) => { const b = el('b', { text }); if (colour) b.style.color = colour; return b; };

  function say(j) {
    verdict.textContent = '';
    verdict.className = 'verdict is-' + j.type;
    const N = S.G.n, p = (...kids) => { const e = el('p'); e.append(...kids); verdict.append(e); return e; };
    addBtn.hidden = true;
    if (j.type === 'alone') {
      p(strong('Doing nothing, alone, is closed. '), `But it is no layer: one dial would have to count all ${N} turns, and a dial is blind to order. These turns are not: `,
        strong('a', WITNESS.a), ' then ', strong('b', WITNESS.b), ' is not ', strong('b', WITNESS.b), ' then ', strong('a', WITNESS.a), '.');
    } else if (j.type === 'all') {
      p(strong(`That is all ${N} turns. `), 'Nothing has been set apart.');
    } else if (j.type === 'open') {
      const twice = j.a === j.b, sameAxis = S.axisOf[j.a] === S.axisOf[j.b];
      p(strong('Not closed. '), ...(twice
        ? [`${name(j.a)[0].toUpperCase() + name(j.a).slice(1)} done twice (`, strong('a', WITNESS.a), ') is ']
        : [`${name(j.a)[0].toUpperCase() + name(j.a).slice(1)} (`, strong('a', WITNESS.a), `), then ${sameAxis ? 'another about the same axis' : name(j.b)} (`, strong('b', WITNESS.b), '), make ']),
      `${name(j.c)} (`, strong('c', WITNESS.c), `), and ${S.kinds[j.missing].label} are not in the family.`);
      p(`The family has ${j.size} turns. ` + (j.divides ? '' : `A closed family's size divides ${N}, and ${j.size} does not.`)).className = 'fine';
      addBtn.hidden = false;
      addBtn.textContent = `Add the ${S.kinds[j.missing].label}`;
      addBtn.onclick = () => toggle(j.missing, true);
    } else {
      const steps = j.up.slice(1).map((x, i) => j.up[i] / x);
      // a layer of the whole group only if one dial reaches it; else a layer of a layer
      if (steps.length === 1) p(strong(`Closed: a layer of ${j.size} turns. `), `One dial with ${steps[0]} positions, ${ROOT_NAME[steps[0]]}, peels the ${N} turns down to these ${j.size}.`);
      else p(strong(`Closed, and the same from every side: ${j.size} turns. `), `No single dial reaches them from the ${N}. It takes ${COUNT[steps.length] || steps.length}: ${steps.map((s) => ROOT_NAME[s]).join(', then ')} (${j.up.join(' → ')}).`);
      if (j.down.length > 1) p(`Below it the peeling goes on: ${j.down.join(' → ')}.`).className = 'fine';
    }
  }

  function showTally() {
    const K = S.kinds.length, total = (1 << K) - 2;
    tally.textContent = '';
    let tried = 0, closed = 0;
    for (let m = 1; m < (1 << K) - 1; m++) {
      const v = st.tried.get(m), c = el('span', { class: 'try' + (v ? (v === 'layer' ? ' is-layer' : ' is-open') : '') + (m === maskOf(st.sel) ? ' is-now' : '') });
      c.textContent = v === 'layer' ? '✓' : v ? '×' : '';
      c.title = S.kinds.filter((k) => m >> k.id & 1).map((k) => k.label).join(' + ');
      tally.append(c);
      if (v) tried++;
      if (v === 'layer') closed++;
    }
    const done = tried === total;
    tallyText.textContent = !tried ? `${total} families can be made of these kinds. None tried yet.`
      : done ? (closed ? `All ${total} families tried: ${closed} ${closed === 1 ? 'is' : 'are'} closed.` : `All ${total} families tried, and not one is closed. The ${S.title.toLowerCase()} has no layer.`)
        : `Families tried: ${tried} of ${total}. Closed: ${closed}.`;
    restBtn.hidden = done;
    root.classList.toggle('is-done', done);
    root.classList.toggle('is-none', done && !closed);
  }

  function refresh(turn = true) {
    const j = judge(S, st.sel), m = maskOf(st.sel);
    if (j.type === 'open' || j.type === 'layer') st.tried.set(m, j.type);
    for (const b of chips.querySelectorAll('button[data-kind]')) b.setAttribute('aria-pressed', String(st.sel.has(Number(b.dataset.kind))));
    paintMarks(j);
    say(j);
    showTally();
    for (const x of root.querySelectorAll('[data-chain]')) x.hidden = !(x.dataset.chain === S.name && (j.type === 'layer' || [...st.tried.values()].includes('layer')));
    if (turn && st.look) turnViewTo(st.look); else view.draw();
  }

  function toggle(id, on) {
    if (on === undefined ? !st.sel.has(id) : on) st.sel.add(id); else st.sel.delete(id);
    refresh();
  }

  function show(nameOfSolid) {
    if (stopView) { stopView(); stopView = null; }
    if (S && st) { st.yaw = view.yaw; st.pitch = view.pitch; }
    S = getSolid(nameOfSolid);
    root.dataset.solid = nameOfSolid;
    if (!states[nameOfSolid]) states[nameOfSolid] = { sel: new Set(), tried: new Map(), yaw: nameOfSolid === 'prism' ? -0.5 : -0.36, pitch: nameOfSolid === 'prism' ? 0.5 : 0.36, look: null };
    st = states[nameOfSolid];
    view.yaw = st.yaw; view.pitch = st.pitch;
    view.setSolid(S);
    chips.textContent = '';
    chips.append(el('button', { type: 'button', class: 'chip', 'aria-pressed': 'true', disabled: true, title: 'The turn that does nothing is in every family' }, 'doing nothing ', el('span', { class: 'n', text: '1' })));
    for (const k of S.kinds) {
      const b = el('button', { type: 'button', class: 'chip', 'data-kind': String(k.id), 'aria-pressed': 'false' }, k.label + ' ', el('span', { class: 'n', text: String(k.count) }));
      b.addEventListener('click', () => toggle(k.id));
      chips.append(b);
    }
    for (const x of root.querySelectorAll('[data-for]')) x.hidden = !x.dataset.for.split(',').includes(nameOfSolid);
    refresh(false);
  }

  // a tap on a mark adds or takes away the kind of the least turn about that axis
  view.onTap = (pole) => { if (pole) toggle(S.kindOf[pole.turn]); };
  restBtn.addEventListener('click', () => {
    const K = S.kinds.length;
    for (let m = 1; m < (1 << K) - 1; m++) if (!st.tried.has(m)) st.tried.set(m, judge(S, new Set(S.kinds.filter((k) => m >> k.id & 1).map((k) => k.id))).type);
    refresh(false);
  });
  root.querySelector('.clear').addEventListener('click', () => { st.sel.clear(); refresh(false); });

  const pick = tabs(root.querySelector('.tabs'), show);
  pick(root.dataset.solid || 'icosahedron');
  root.__layers = { get state() { return st; }, get solid() { return S; }, toggle, judge: () => judge(S, st.sel), view };
}
