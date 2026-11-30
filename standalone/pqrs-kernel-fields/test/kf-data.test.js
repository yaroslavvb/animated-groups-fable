// kf-data.test.js — the field of src/kf/data.js is the decided one, a function of the labelled orbifold, continuous.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, withNumbers, activate } from '../../pqrs-pillows/src/state.js';
import { layout } from '../../pqrs-pillows/src/flips.js';
import * as G from '../src/kf/group.js';
import { fieldData, evalField, radiiOf, refPairOf, AMP, PHI } from '../src/kf/data.js';
import { DEFAULT_LOOK } from '../src/kf/params.js';

let seed = 11; const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const kindOf = (st) => (st.orders.every((n) => n === 2) ? 'E' : 'H');
const point = (kind, r) => { const a = 6.283 * rand(), d = r * Math.sqrt(rand()); return kind === 'E' ? [d * Math.cos(a), d * Math.sin(a), 1] : [Math.sinh(d) * Math.cos(a), Math.sinh(d) * Math.sin(a), Math.cosh(d)]; };
const apply = (M, p) => [0, 1, 2].map((r) => M[3 * r] * p[0] + M[3 * r + 1] * p[1] + M[3 * r + 2] * p[2]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const LOOK2 = { style: 'print', palette: 'mint', alpha: 1.4, omega: 1.6, beta: -2, mu: 1.6 };
const states = () => {
  const out = [];
  for (const sig of ['2222', '3333', '2223', '2345']) {
    let st = stateFor(sig); out.push(st);
    st = activate(st, '02|13').state; st = withNumbers(st, { tw: 0.13 }); out.push(st);
  }
  return out;
};

test('invariant under the group: F(gamma z) = F(z) for the four turns, at two parameter settings', () => {
  for (const st of states()) for (const look of [DEFAULT_LOOK, LOOK2]) {
    const fd = fieldData(st, look), L = layout(st), kind = kindOf(st), slots = [L.X(0), L.X(1), L.Y(0), L.Y(1)];
    for (let s = 0; s < 4; s++) {
      const n = st.orders[s], P = slots[s];
      let turn;
      if (kind === 'E') { const th = (2 * Math.PI) / n, c = Math.cos(th), si = Math.sin(th); turn = (q) => { const dx = q[0] - P[0], dy = q[1] - P[1]; return [P[0] + c * dx - si * dy, P[1] + si * dx + c * dy, 1]; }; }
      else { const w = G.toDisc(P), g = G.smul(G.sfrom0(w), G.smul(G.srot((2 * Math.PI) / n), G.sto0(w))); turn = (q) => G.fromDisc(G.mob(g, G.toDisc(q))); }
      for (let i = 0; i < 12; i++) { const z = point(kind, 2), a = evalField(fd, z), b = evalField(fd, turn(z)); assert.ok(dist(a, b) < 1e-9, `${st.k} slot ${s}: ${dist(a, b)}`); }
    }
  }
});

test('a press changes nothing: F_B(Q z) = F_A(z); Twist -1/2 and +1/2 are one picture; another fold is the same field', () => {
  for (const st of states()) {
    const fa = fieldData(st, DEFAULT_LOOK), kind = kindOf(st);
    for (const key of ['01|23', '02|13', '03|12']) {
      const r = activate(st, key), fb = fieldData(r.state, DEFAULT_LOOK);
      for (let i = 0; i < 8; i++) { const z = point(kind, 2), a = evalField(fa, z), b = evalField(fb, apply(r.Q, z)); assert.ok(dist(a, b) < 1e-9, `${st.k} press ${key}: ${dist(a, b)}`); }
    }
    const lo = fieldData(withNumbers(st, { tw: -0.5 }), DEFAULT_LOOK), hi = fieldData(withNumbers(st, { tw: 0.5 }), DEFAULT_LOOK);
    for (let i = 0; i < 8; i++) { const z = point(kind, 2); assert.ok(dist(evalField(lo, z), evalField(hi, z)) < 1e-9); }
    const other = fieldData(st, DEFAULT_LOOK, { centre: kind === 'E' ? [0.31, -0.17] : [0.23, -0.11, Math.sqrt(1 + 0.23 * 0.23 + 0.11 * 0.11)], turn: 0.7 });
    for (let i = 0; i < 8; i++) { const z = point(kind, 2.5); assert.ok(dist(evalField(fa, z), evalField(other, z)) < 1e-9, 'another fold'); }
  }
});

test('continuous through Twist 0 (where the engine re-cuts its tile and triangle) and through a Twist wrap', () => {
  for (const sig of ['2222', '3333', '2345', '2223']) {
    const st = stateFor(sig), kind = kindOf(st);
    for (const [a, b] of [[-1e-10, 1e-10], [0.4999999999, -0.4999999999]]) {
      const fa = fieldData(withNumbers(st, { tw: a }), DEFAULT_LOOK), fb = fieldData(withNumbers(st, { tw: b }), DEFAULT_LOOK);
      for (let i = 0; i < 10; i++) { const z = point(kind, 1.5); assert.ok(dist(evalField(fa, z), evalField(fb, z)) < 1e-6, `${sig} ${a}..${b}`); }
    }
  }
});

test('memoised: one fd for one (state, look); a look change keeps the texture', () => {
  const st = stateFor('3333'), a = fieldData(st, DEFAULT_LOOK), b = fieldData(st, { ...DEFAULT_LOOK });
  assert.equal(a, b);
  const c = fieldData({ ...st }, DEFAULT_LOOK);
  assert.equal(c.texKey, a.texKey); assert.equal(c.tex.data, a.tex.data);
  const d = fieldData(st, { ...DEFAULT_LOOK, mu: 1.3, style: 'glass' });
  assert.notEqual(d.key, a.key); assert.equal(d.tex.data, a.tex.data); assert.equal(d.texKey, a.texKey);
  const e = fieldData(withNumbers(st, { tw: 0.01 }), DEFAULT_LOOK);
  assert.notEqual(e.texKey, a.texKey);
  assert.equal(a.tex.width, 256); assert.equal(a.tex.data.length, 4 * 256 * a.tex.height);
});

/**
 * The decided formula evaluated LITERALLY in the pair frame: every image of every cone point from words in the four
 * turns (no fold, no tile, no carried reference), every reference summed afresh at its own atom from that atom's own
 * ball, every angle taken at the atom in the pair frame's disc.
 */
function literal(st, look, z) {
  const kind = kindOf(st), L = layout(st), slots = [L.X(0), L.X(1), L.Y(0), L.Y(1)], perm = st.perm;
  const ordersF = [0, 1, 2, 3].map((f) => st.orders[perm.indexOf(f)]), r = radiiOf(kind, ordersF);
  const H = kind === 'H', TAU = 2 * Math.PI;
  const D = r.map((rf) => Math.min(2 * (rf + (r.reduce((s, x) => s + x, 0) - rf) / 3), 7));
  const reach = Math.max(...r) * 2.5 + Math.max(...D) + (H ? Math.acosh(z[2]) : Math.hypot(z[0], z[1])) + 1.5;
  // images of each cone point within `reach` of the origin, by a walk over words in the four turns
  const images = [[], [], [], []];
  if (H) {
    const ws = slots.map((p) => G.toDisc(p)), gens = ws.flatMap((w, s) => { const g = G.smul(G.sfrom0(w), G.smul(G.srot(TAU / st.orders[s]), G.sto0(w))); return [g, G.sinv(g)]; });
    const lim = Math.cosh((reach + 2.5) / 2) ** 2, seen = G.pointSet(0.25), els = [G.sI()];
    seen.add(0, 0);
    for (let h = 0; h < els.length; h++) for (const t of gens) {
      const g = G.smul(els[h], t), a2 = g[0] * g[0] + g[1] * g[1];
      if (a2 > lim) continue;
      const x = 2 * (g[0] * g[2] - g[1] * g[3]), y = 2 * (g[0] * g[3] + g[1] * g[2]);
      if (seen.has(x, y, 1e-7 * (1 + a2))) continue;
      seen.add(x, y); els.push(g);
    }
    for (let f = 0; f < 4; f++) {
      const S = G.pointSet(0.25), b = ws[perm.indexOf(f)], lim2 = Math.tanh(reach / 2);
      for (const g of els) { const a = G.mob(g, b), k = 2 / (1 - G.cabs2(a)); if (Math.hypot(...a) > lim2 || S.has(k * a[0], k * a[1], 1e-7 * (1 + k))) continue; S.add(k * a[0], k * a[1]); images[f].push(a); }
    }
  } else {
    const c = [0, 1, 2, 3].map((f) => slots[perm.indexOf(f)]), U = [2 * (c[1][0] - c[0][0]), 2 * (c[1][1] - c[0][1])], V = [2 * (c[2][0] - c[0][0]), 2 * (c[2][1] - c[0][1])];
    for (let f = 0; f < 4; f++) for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) { const a = [c[f][0] + i * U[0] + j * V[0], c[f][1] + i * U[1] + j * V[1]]; if (Math.hypot(...a) <= reach) images[f].push(a); }
  }
  const d = (a, b) => (H ? G.ddist(a, b) : Math.hypot(a[0] - b[0], a[1] - b[1]));
  const dir = (a, b) => { let tr, ti; if (H) { const dx = b[0] - a[0], dy = b[1] - a[1], cr = 1 - (a[0] * b[0] + a[1] * b[1]), ci = a[0] * b[1] - a[1] * b[0]; tr = dx * cr - dy * ci; ti = dx * ci + dy * cr; } else { tr = b[0] - a[0]; ti = b[1] - a[1]; } const l = Math.hypot(tr, ti); return [tr / l, ti / l]; };
  const pow = (u, n) => { let p = [1, 0]; for (let k = 0; k < n; k++) p = [p[0] * u[0] - p[1] * u[1], p[0] * u[1] + p[1] * u[0]]; return p; };
  const zw = H ? G.toDisc(z) : [z[0], z[1]];
  let Fr = 0, Fi = 0;
  for (let g = 0; g < 4; g++) for (const a of images[g]) {
    const x = d(zw, a) / r[g];
    if (x >= 2.5) continue;
    const n = ordersF[g], [gp, gm] = refPairOf(ordersF, g), u = r[g] + (r.reduce((s, y) => s + y, 0) - r[g]) / 3, Dg = D[g], epsW = 1e-3 * n * Math.exp(-4.5);
    const mean = (h) => { let nr = 0, ni = 0, den = 0; for (const q of images[h]) { const dq = d(a, q); if (!(dq < Dg)) continue; const om = 1 - (dq * dq) / (Dg * Dg), w = Math.exp((-4.5 * dq) / u) * om ** 3, t = pow(dir(a, q), n); nr += w * t[0]; ni += w * t[1]; den += w; } return [nr / (epsW + den), ni / (epsW + den)]; };
    const Mp = mean(gp), Mm = mean(gm), W = [Mp[0] - Mm[0], Mp[1] - Mm[1]], N = Math.sqrt(W[0] * W[0] + W[1] * W[1] + 0.0144), A = [W[0] / N, -W[1] / N];
    const s = Math.sqrt(x * x + 0.0144) - 0.12, E = Math.exp(-look.alpha * s) * (1 - x * x / 6.25) ** 3, sg = (look.mu * x * x) / (x * x + 0.04);
    const t = x > 0 ? pow(dir(a, zw), n) : [0, 0], h2 = [t[0] * A[0] - t[1] * A[1], t[0] * A[1] + t[1] * A[0]];
    const ph = TAU * look.omega * s, pa = TAU * (look.omega + look.beta) * s;
    const m = [Math.cos(ph) + sg * (Math.cos(pa) * h2[0] - Math.sin(pa) * h2[1]), Math.sin(ph) + sg * (Math.cos(pa) * h2[1] + Math.sin(pa) * h2[0])];
    const cr = AMP[g] * Math.cos(TAU * PHI[g]), ci = AMP[g] * Math.sin(TAU * PHI[g]);
    Fr += E * (cr * m[0] - ci * m[1]); Fi += E * (cr * m[1] + ci * m[0]);
  }
  return [Fr, Fi];
}

test('the decided formula, literally: every reference summed afresh at its own atom, every image from words in the turns', () => {
  for (const [sig, moves, look] of [['3333', [], DEFAULT_LOOK], ['2222', [['tw', 0.2]], LOOK2], ['2345', [['tw', -0.17]], DEFAULT_LOOK]]) {
    let st = stateFor(sig);
    for (const [w, v] of moves) st = withNumbers(st, { [w]: v });
    const fd = fieldData(st, look);
    let worst = 0;
    for (let i = 0; i < 6; i++) { const z = point(kindOf(st), 0.8), a = evalField(fd, z), b = literal(st, { ...DEFAULT_LOOK, ...look }, z); worst = Math.max(worst, dist(a, b)); }
    assert.ok(worst < 1e-8, `${sig}: ${worst}`);
  }
});

test('a state whose group data cannot be made (far outside the region) gets a blank field, not an exception', () => {
  const st = withNumbers(stateFor('3333'), { L: 12, tw: 0.5 }, { lRange: [0.05, 16] });
  const fd = fieldData(st, DEFAULT_LOOK);
  assert.match(fd.stats.error, /kf group/);
  assert.deepEqual(evalField(fd, [0.3, 0.1, Math.sqrt(1.1)]), [0, 0]);
  assert.equal(fd.uniforms.nFold, 0); assert.equal(fd.stats.atoms, 0);
  assert.equal(fieldData(st, DEFAULT_LOOK), fd);
});
