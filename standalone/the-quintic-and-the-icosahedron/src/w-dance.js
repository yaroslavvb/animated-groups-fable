// w-dance.js — the roots of an equation, moved by moving its coefficient a.
//
// Two square pictures: on the left the number a (a dot to drag, the pins it must go round, a ring at its home), on
// the right the roots. When a is back in its ring the page says where each root has landed. The same figure is used
// three times on the page:
//   data-family="dance"   data-degrees="5"      the quintic: the roots trade places            (with three things to try)
//   data-family="radical" data-degrees="2,3,5"  a radical: its values only ever turn together  (a dial)
//   data-family="dance"   data-degrees="3,2"    the cubic and its formula: two dials, one inside the other

import { Roots } from './roots.js';
import * as P from './perm.js';
import { PAINTS, INK, MUTED, HAIR, ACCENT, animate, ease, el, placesRow, sharp } from './ui.js';

const NAMES = { 1: ['the pin'], 2: ['east', 'west'], 3: ['east', 'north-west', 'south-west'], 4: ['east', 'north', 'west', 'south'] };

export function mountDance(root) {
  const family = root.dataset.family, degrees = root.dataset.degrees.split(',').map(Number);
  const cvA = root.querySelector('.cv-a'), cvX = root.querySelector('.cv-x'), handle = root.querySelector('.handle');
  const loopsBox = root.querySelector('.loops'), say = root.querySelector('.say'), placesBox = root.querySelector('.places');
  const met = root.querySelector('.met'), goals = [...root.querySelectorAll('[data-goal]')];
  const dialS = root.querySelector('.dial-s'), dialU = root.querySelector('.dial-u'), sayS = root.querySelector('.say-s'), sayU = root.querySelector('.say-u');
  let R, row, trails, pathA, seen, stop = null, busy = false, start = null;

  const toPx = (cv, span, z) => [cv.width / 2 + z[0] / span * cv.width / 2, cv.height / 2 - z[1] / span * cv.height / 2];

  function drawA() {
    const ctx = cvA.getContext('2d'), dpr = cvA.width / Math.max(1, cvA.clientWidth), S = R.spanA;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cvA.width, cvA.height);
    // home: a ring
    const h = toPx(cvA, S, R.home);
    ctx.beginPath(); ctx.arc(h[0], h[1], 13 * dpr, 0, 2 * Math.PI);
    ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5 * dpr; ctx.setLineDash([4 * dpr, 3 * dpr]); ctx.stroke(); ctx.setLineDash([]);
    // the way a has gone
    if (pathA.length > 1) {
      ctx.beginPath();
      pathA.forEach((z, i) => { const p = toPx(cvA, S, z); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.strokeStyle = 'rgba(15,118,110,0.55)'; ctx.lineWidth = 2 * dpr; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
    }
    // the pins
    for (const pin of R.pins) {
      const p = toPx(cvA, S, pin), r = 5.5 * dpr;
      ctx.beginPath(); ctx.arc(p[0], p[1], r * 1.7, 0, 2 * Math.PI); ctx.fillStyle = 'rgba(26,26,31,0.07)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(p[0] - r, p[1] - r); ctx.lineTo(p[0] + r, p[1] + r); ctx.moveTo(p[0] - r, p[1] + r); ctx.lineTo(p[0] + r, p[1] - r);
      ctx.strokeStyle = INK; ctx.lineWidth = 2.2 * dpr; ctx.lineCap = 'round'; ctx.stroke();
    }
    const a = toPx(cvA, S, R.a);
    handle.style.left = (a[0] / cvA.width * 100) + '%';
    handle.style.top = (a[1] / cvA.height * 100) + '%';
  }

  function drawX() {
    const ctx = cvX.getContext('2d'), dpr = cvX.width / Math.max(1, cvX.clientWidth), S = R.spanX, small = cvX.clientWidth < 240;
    const rr = (small ? 9.5 : 12) * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cvX.width, cvX.height);
    // the places: where the roots stand when a is home
    for (const z of R.places) {
      const p = toPx(cvX, S, z);
      ctx.beginPath(); ctx.arc(p[0], p[1], rr + 3.5 * dpr, 0, 2 * Math.PI); ctx.strokeStyle = HAIR; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    trails.forEach((tr, i) => {
      if (tr.length < 2) return;
      ctx.beginPath();
      tr.forEach((z, k) => { const p = toPx(cvX, S, z); if (k) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      ctx.strokeStyle = PAINTS[i].fill; ctx.globalAlpha = 0.45; ctx.lineWidth = 2.2 * dpr; ctx.stroke(); ctx.globalAlpha = 1;
    });
    const formula = R.formulaRoot();
    R.roots.forEach((z, i) => {
      const p = toPx(cvX, S, z);
      ctx.beginPath(); ctx.arc(p[0], p[1], rr, 0, 2 * Math.PI); ctx.fillStyle = PAINTS[i].fill; ctx.fill();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
      ctx.fillStyle = PAINTS[i].ink; ctx.font = `700 ${(small ? 12 : 14) * dpr}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), p[0], p[1] + 0.5 * dpr);
    });
    if (formula) {
      const p = toPx(cvX, S, formula.x);
      ctx.beginPath(); ctx.arc(p[0], p[1], rr + 5 * dpr, 0, 2 * Math.PI); ctx.strokeStyle = INK; ctx.lineWidth = 2.2 * dpr; ctx.stroke();
    }
  }

  // a dial: the k values of a radical as k dots on a ring, the one the formula holds filled
  function drawDial(cv, value, k) {
    if (!cv) return;
    const ctx = cv.getContext('2d'), dpr = cv.width / Math.max(1, cv.clientWidth), c = cv.width / 2, r = cv.width * 0.34;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.beginPath(); ctx.arc(c, c, r, 0, 2 * Math.PI); ctx.strokeStyle = HAIR; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
    const t = Math.atan2(value[1], value[0]);
    for (let j = k - 1; j >= 0; j--) {
      const x = c + r * Math.cos(t + 2 * Math.PI * j / k), y = c - r * Math.sin(t + 2 * Math.PI * j / k);
      ctx.beginPath(); ctx.arc(x, y, (j ? 4.2 : 6.2) * dpr, 0, 2 * Math.PI);
      ctx.fillStyle = j ? '#ffffff' : INK; ctx.fill();
      ctx.strokeStyle = j ? MUTED : '#ffffff'; ctx.lineWidth = 1.5 * dpr; ctx.stroke();
    }
    // the hand
    ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(c + (r - 7 * dpr) * Math.cos(t), c - (r - 7 * dpr) * Math.sin(t));
    ctx.strokeStyle = INK; ctx.lineWidth = 1.8 * dpr; ctx.lineCap = 'round'; ctx.stroke();
  }

  function drawDials() {
    if (!R.dials) return;
    drawDial(dialS, R.dials.s, 2);
    if (R.dials.u) drawDial(dialU, R.dials.u, 3);
  }

  const draw = () => { drawA(); drawX(); drawDials(); };

  function note() {
    for (const tr of trails) if (tr.length > 900) tr.splice(0, tr.length - 900);
    R.roots.forEach((z, i) => trails[i].push(z));
    pathA.push(R.a);
    if (pathA.length > 1400) pathA.splice(0, pathA.length - 1400);
  }

  // what the dials read once a is home again
  function readDials() {
    if (!R.dials || !sayS) return;
    const near = (z, w) => Math.hypot(z[0] - w[0], z[1] - w[1]) < 1e-6;
    const flipped = !near(R.dials.s, start.s);
    sayS.textContent = flipped ? 'flipped' : 'where it began';
    if (R.dials.u && sayU) {
      if (flipped) sayU.textContent = 'moved with the square root';
      else {
        const u = R.dials.u, u0 = start.u, d = u0[0] * u0[0] + u0[1] * u0[1], q = [(u[0] * u0[0] + u[1] * u0[1]) / d, (u[1] * u0[0] - u[0] * u0[1]) / d];
        const third = Math.round(Math.atan2(q[1], q[0]) / (2 * Math.PI / 3));
        sayU.textContent = third === 0 ? 'where it began' : third === 1 ? 'a third of a turn on' : 'a third of a turn back';
      }
    }
  }

  function report() {
    const home = R.atHome, s = R.shuffle;
    row.show(s, !home);
    root.classList.toggle('is-away', !home);
    if (!home) { say.textContent = 'Bring a back into its ring to see where the roots have landed.'; return; }
    const kind = P.kindOf(s), arrows = P.arrows(s);
    if (family === 'radical') {
      const k = s[0];
      say.textContent = k === 0 ? 'Every value is where it began.' : `Every value has moved ${k === 1 ? 'one corner' : k + ' corners'} on: ${k === 1 ? 'one click' : k + ' clicks'}.`;
    } else say.textContent = arrows ? `${kind[0].toUpperCase() + kind.slice(1)}: ${arrows}.` : 'Every root is back where it began.';
    seen.add(P.rank(s));
    if (met) met.textContent = `${seen.size} of ${P.factorial(R.n)}`;
    for (const g of goals) {
      const t = P.cycleType(s).join(','), moved0 = s[0] !== 0;
      const ok = g.dataset.goal === 'swap-middle' ? t === '2' && moved0 : g.dataset.goal === 'swap-outer' ? t === '2' && !moved0 : g.dataset.goal === 'three' ? t === '3' : false;
      if (ok) g.classList.add('is-done');
    }
    readDials();
  }

  function setDegree(n) {
    if (stop) { stop(); stop = null; }
    busy = false;
    R = new Roots(family, n);
    start = R.dials ? { s: R.dials.s.slice(), u: R.dials.u && R.dials.u.slice() } : null;
    row = placesRow(placesBox, n);
    trails = R.roots.map(() => []);
    pathA = [];
    seen = new Set();
    root.dataset.n = String(n);
    for (const x of root.querySelectorAll('[data-for]')) x.hidden = !x.dataset.for.split(',').includes(String(n));
    // the buttons: one loop for each pin
    loopsBox.textContent = '';
    const add = (label, title, run) => { const b = el('button', { type: 'button', class: 'btn', title }, label); b.addEventListener('click', run); loopsBox.append(b); return b; };
    if (family === 'radical') {
      add('↺ once round the pin', 'Take a once round 0, counter-clockwise', () => loops([[0, 1]]));
      add('↻ once back', 'Take a once round 0, clockwise', () => loops([[0, -1]]));
    } else {
      const names = NAMES[R.pins.length];
      R.pins.forEach((_p, k) => add(R.pins.length === 1 ? '↺ round the pin' : `↺ ${names[k]}`, `Take a round the ${names[k] === 'the pin' ? 'pin' : names[k] + ' pin'} and back`, () => loops([[k, 1]])));
      if (n === 3 && root.querySelector('.four')) add('Four loops', 'Round the east pin, round the west pin, back round the east, back round the west', () => loops([[0, 1], [1, 1], [0, -1], [1, -1]])).classList.add('btn-key');
    }
    add('Start again', 'Put a and the roots back where they began', () => setDegree(R.n)).classList.add('btn-quiet');
    if (sayS) sayS.textContent = 'where it began';
    if (sayU) sayU.textContent = 'where it began';
    for (const g of goals) g.classList.remove('is-done');
    report();
    draw();
  }

  // walk some loops, one after another: each [pin, direction]
  function loops(list) {
    if (busy) return;
    if (!R.atHome) { R.goHome(note); report(); }
    busy = true;
    root.classList.add('is-busy');
    const next = (i) => {
      if (i >= list.length) { busy = false; stop = null; root.classList.remove('is-busy'); return; }
      const path = R.loop(list[i][0], list[i][1]), ms = family === 'radical' ? 1700 : list.length > 1 ? 1500 : 2100;
      stop = animate(ms, (t) => { R.moveTo(path(ease(t)), note); root.classList.add('is-away'); draw(); }, () => { R.goHome(note); report(); draw(); next(i + 1); });
    };
    next(0);
  }

  // the dot is dragged
  const fromEvent = (e) => {
    const r = cvA.getBoundingClientRect(), S = R.spanA * 0.97;
    const x = ((e.clientX - r.left) / r.width * 2 - 1) * R.spanA, y = -((e.clientY - r.top) / r.height * 2 - 1) * R.spanA;
    return [Math.max(-S, Math.min(S, x)), Math.max(-S, Math.min(S, y))];
  };
  let held = false;
  handle.addEventListener('pointerdown', (e) => {
    if (busy || e.button) return;
    held = true;
    handle.setPointerCapture(e.pointerId);
    handle.classList.add('is-held');
    e.preventDefault();
  });
  handle.addEventListener('pointermove', (e) => {
    if (!held) return;
    R.moveTo(fromEvent(e), note);
    root.classList.add('is-away');
    draw();
  });
  const drop = () => {
    if (!held) return;
    held = false;
    handle.classList.remove('is-held');
    if (R.nearHome()) R.goHome(note);
    report();
    draw();
  };
  handle.addEventListener('pointerup', drop);
  handle.addEventListener('pointercancel', drop);
  handle.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 0.1 : 0.03, d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (busy) return;
    if (d) { R.moveTo([R.a[0] + d[0], R.a[1] + d[1]], note); if (R.nearHome(R.a, 0.02)) R.goHome(note); }
    else if (e.key === 'Home' || e.key === 'Enter') R.goHome(note);
    else return;
    e.preventDefault();
    report();
    draw();
  });

  const pick = root.querySelector('.degrees');
  if (pick) for (const b of pick.querySelectorAll('button')) b.addEventListener('click', () => {
    for (const o of pick.querySelectorAll('button')) o.setAttribute('aria-pressed', String(o === b));
    setDegree(Number(b.dataset.n));
  });
  setDegree(degrees[0]);
  sharp(cvA, draw);
  sharp(cvX, draw);
  if (dialS) sharp(dialS, drawDials);
  if (dialU) sharp(dialU, drawDials);
  // for the page's own checks
  root.__dance = { get roots() { return R; }, loops, setDegree, report, get busy() { return busy; } };
}
