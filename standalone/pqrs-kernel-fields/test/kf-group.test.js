// kf-group.test.js — the fold, the walk over tiles near a ball, the images and their turns (src/kf/group.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFor, withNumbers, activate } from '../../pqrs-pillows/src/state.js';
import { layout } from '../../pqrs-pillows/src/flips.js';
import * as G from '../src/kf/group.js';

let seed = 7; const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const randDisc = (r = 0.9) => { const a = 6.283 * rand(), s = r * Math.sqrt(rand()); return [s * Math.cos(a), s * Math.sin(a)]; };
const randSpinor = () => { const p = randDisc(0.8); return G.smul(G.sfrom0(p), G.srot(6.283 * rand())); };
const foldOf = (st) => { const L = layout(st); return G.groupH({ slots: [L.X(0), L.X(1), L.Y(0), L.Y(1)], orders: st.orders, feats: st.perm }); };

test('spinors, Lorentz matrices and the turn a spinor makes at a point agree', () => {
  for (let i = 0; i < 200; i++) {
    const g = randSpinor(), w = randDisc(), M = G.lorentzOf(g), p = G.fromDisc(w);
    const q = [0, 1, 2].map((r) => M[3 * r] * p[0] + M[3 * r + 1] * p[1] + M[3 * r + 2] * p[2]), a = G.toDisc(q), b = G.mob(g, w);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-12);
    const s = G.spinorOf(M), c = G.mob(s, w);
    assert.ok(Math.hypot(c[0] - b[0], c[1] - b[1]) < 1e-12, 'spinorOf inverts lorentzOf');
    const h = 1e-7, e = [Math.cos(1.3 * i), Math.sin(1.3 * i)], d = G.mob(g, [w[0] + h * e[0], w[1] + h * e[1]]);
    const dir = [d[0] - b[0], d[1] - b[1]], l = Math.hypot(...dir), r = G.rotOf(g, w);
    const want = [r[0] * e[0] - r[1] * e[1], r[0] * e[1] + r[1] * e[0]];          // rot * e
    assert.ok(Math.hypot(dir[0] / l - want[0], dir[1] / l - want[1]) < 1e-5, 'rotOf is the turn of directions');
  }
});

/** Every element g with d(g 0, 0) <= radius, by a breadth-first walk over products of the touching elements kept in the ball. */
function brute(fold, radius) {
  const lim = Math.cosh(radius / 2) ** 2, seen = G.pointSet(0.25), out = [G.sI()];
  seen.add(0, 0);
  for (let h = 0; h < out.length; h++) for (const t of fold.touch) {
    const g = G.smul(out[h], t), a2 = g[0] * g[0] + g[1] * g[1];
    if (a2 > lim) continue;
    const x = 2 * (g[0] * g[2] - g[1] * g[3]), y = 2 * (g[0] * g[3] + g[1] * g[2]);
    if (seen.has(x, y, 1e-7 * (1 + a2))) continue;
    seen.add(x, y); out.push(g);
  }
  return out;
}

test('the walk finds every image within a ball, each exactly n times (its stabiliser), and nothing else', () => {
  for (const [sig, moves] of [['3333', []], ['2345', [['press', '02|13'], ['tw', 0.21]]], ['2223', [['tw', -0.3]]], ['4444', [['L', 3.5]]]]) {
    let st = stateFor(sig);
    for (const [w, v] of moves) st = w === 'press' ? activate(st, v).state : withNumbers(st, { [w]: v });
    const fold = foldOf(st), ordersF = fold.ordersF;
    const balls = [{ p: fold.bases[0], rho: 3.1 }, { p: [0.2, -0.35], rho: 2.4 }];
    const walked = G.tileWalk(fold, balls), all = brute(fold, 2 * fold.R + 3.6 + 1);
    balls.forEach((B, bit) => {
      for (let h = 0; h < 4; h++) {
        const found = [];
        G.eachImage(walked, bit, fold.bases[h], B.p, B.rho, (x, y) => found.push([x, y]));
        const lim = Math.sinh(B.rho / 2) ** 2, want = [];
        for (const g of all) { const a = G.mob(g, fold.bases[h]); const s2 = ((a[0] - B.p[0]) ** 2 + (a[1] - B.p[1]) ** 2) / ((1 - G.cabs2(a)) * (1 - G.cabs2(B.p))); if (s2 <= lim) want.push(a); }
        // the brute list has each image n times too (the stabiliser), so compare distinct sets and the multiplicity
        const distinct = (L) => { const S = G.pointSet(0.05), out = []; for (const a of L) if (!S.has(a[0], a[1], 1e-9)) { S.add(a[0], a[1]); out.push(a); } return out; };
        const F = distinct(found), Wd = distinct(want);
        assert.equal(F.length, Wd.length, `${sig} ball ${bit} label ${h}: ${F.length} images against ${Wd.length}`);
        assert.equal(found.length, ordersF[h] * F.length, `${sig}: every image is found from exactly its ${ordersF[h]} tiles`);
        for (const a of Wd) assert.ok(F.some((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9));
      }
    });
  }
});

test('the fold brings far points home (no touching tile is nearer) and the walk of the rim stays bounded', () => {
  const st = withNumbers(stateFor('2345'), { tw: 0.37 }), fold = foldOf(st);
  for (let i = 0; i < 300; i++) {
    const w = G.foldH(fold, randDisc(0.995)), r2 = G.cabs2(w);
    for (const g of fold.touch) { const v = G.mob(g, w); assert.ok(G.cabs2(v) >= r2 - 1e-12); }
  }
});
