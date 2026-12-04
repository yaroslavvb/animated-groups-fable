// kagome.test.js — the Kagome weave (src/weaving.js kagomeOf, overOf, crossOf): one band of each colour, no two of
// one colour crossing, a tie of two of one colour settled the same way every time, over and under by colour alone (on
// four point features blue over vermilion over purple over blue), and nothing that jumps while a Twist moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { weave, linesOf, crossingsOf, rateOf } from '../src/weave.js';
import { kagomeOf, overOf, crossOf, pileOf, CYCLE, KAGOME, PARTS, PLAIN } from '../src/weaving.js';
import { makeModel, parseSignature, decode, featuresOf, setTw, setLen, refresh, doCut, preview } from '../src/model.js';
import { scene } from '../src/pattern.js';
import { rng } from './support.js';

const model = (sig) => (/=/.test(sig) ? decode(sig) : makeModel(parseSignature(sig)));
const copy = (m) => refresh({ kind: m.kind, st: structuredClone(m.st) });
const BLUE = PARTS[0], VERMILION = PARTS[1], PURPLE = PARTS[2];

/** The Kagome weave of a surface as the page makes it: its groups, what it picked, and the weave. */
function kagome(m, { R = 4.6, W = null, memo = new Map(), born = null } = {}) {
  W = W ? weave(m, W) : weave(m, null, { W0: 0.055 });
  const hyp = m.kind === 'H', raw = scene(m, R), lines = hyp ? linesOf(m, W, raw.tiles, R) : linesOf(m, W, null, R);
  const feats = featuresOf(m), pointy = feats.map((x, i) => ({ x, i })).filter((q) => q.x.kind === 'cone' || q.x.kind === 'cusp'), at = new Map(pointy.map((q, j) => [q.i, j]));
  const lim = Math.cosh(R - 0.05), pts = [], wit = [];
  // (as page.js weaveOf lists them: in the flat plane every cone point of the scene)
  for (const c of raw.cones) { const j = at.get(c.f); if (j !== undefined && (!hyp || c.p[2] < lim)) pts.push({ f: j, p: c.p }); }
  for (const c of raw.cusps || []) { const j = at.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
  if (hyp) for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
  const waists = hyp ? Object.entries(m.st.cuts).filter(([, q]) => q.o !== undefined).map(([id, q]) => [id, q.o]) : [];
  const through = (c) => { if (!c.word) return 0; const n = crossingsOf(m, c); let bits = 0; for (const [id, o] of waists) if ((n[id] || 0) & 1) bits |= 1 << o; return bits; };
  const plain = (c) => hyp && c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
  const draw = m.kind === 'E' ? linesOf(m, { ...W, opt: { ...W.opt, between: true } }, null, R) : null;
  // (twice, as the page does: a class's colour is told at the first picture it is seen in)
  let groups = null;
  for (let i = 0; i < 2; i++) groups = kagomeOf(W, lines, pts, at.size, memo, { colors: pointy.map((q) => q.x.color), through, plain, wit, draw, born, rate: rateOf(m, W) });
  return { W, groups, picked: groups.picked, memo, lines, draw };
}
/** The classes drawn (more than a hair of their width), by colour. */
const drawnOf = (picked, at = 1e-3) => picked.map((p) => ({ color: p.color, classes: p.classes.filter((c) => c.drawn > at) })).filter((p) => p.classes.length);

test('overOf: the ring of colours; on four point features blue over vermilion over purple over blue', () => {
  assert.equal(CYCLE.length % 2, 1, 'an odd ring, so that of two colours exactly one lies over the other');
  assert.ok(overOf(BLUE, VERMILION) && overOf(VERMILION, PURPLE) && overOf(PURPLE, BLUE), 'the colour cycle of the study');
  assert.ok(!overOf(VERMILION, BLUE) && !overOf(PURPLE, VERMILION) && !overOf(BLUE, PURPLE));
  for (const a of CYCLE) {
    assert.equal(overOf(a, a), false, 'one colour is one fill');
    let over = 0;
    for (const b of CYCLE) if (a !== b) { assert.notEqual(overOf(a, b), overOf(b, a), `${a} and ${b}: exactly one lies over`); if (overOf(a, b)) over++; }
    assert.equal(over, (CYCLE.length - 1) / 2, `${a} lies over as many colours as it lies under`);
  }
  assert.ok(overOf(PLAIN.toLowerCase(), PARTS[1]) === overOf(PLAIN.toUpperCase(), PARTS[1]), 'colours are read whatever their case');
  // (the pile the painter uses: blue on top of vermilion on top of purple, purple then painted again over blue)
  assert.ok(pileOf(PURPLE) < pileOf(VERMILION) && pileOf(VERMILION) < pileOf(BLUE));
});

test('four point features, as a page opens them: three bands, one of each colour, woven by the cycle', () => {
  for (const sig of ['3333', '2345', '2223', 'iiii', '2222']) {
    const m = model(sig), { groups, picked } = kagome(m), drawn = drawnOf(picked);
    assert.deepEqual(drawn.map((p) => p.color).sort(), [BLUE, VERMILION, PURPLE].sort(), `${sig}: the three colours`);
    for (const p of drawn) assert.equal(p.classes.length, 1, `${sig}: one band of ${p.color} (${p.classes.map((c) => c.len.toFixed(4) + ' ' + c.drawn.toFixed(3)).join(', ')})`);
    for (const p of drawn) assert.ok(p.classes[0].drawn > 0.999, `${sig}: ${p.color} at its full width`);
    // the groups bottom first: purple, vermilion, blue; purple painted again over blue
    const order = groups.filter((g) => !g.on).map((g) => g.color);
    assert.deepEqual(order, [PURPLE, VERMILION, BLUE], `${sig}: the pile`);
    const over = groups.filter((g) => !g.on).map((g) => g.over.map((j) => groups[j].color));
    assert.deepEqual(over, [[BLUE], [], []], `${sig}: purple alone lies over a colour above it`);
  }
});

test('the tie as a page opens a four-point sphere: of the two equally long vermilion classes one is drawn in full, the one a twist along the blue band shortens', () => {
  for (const sig of ['3333', '2345', '2223', 'iiii', '2222']) {
    const m = model(sig), { W, picked } = kagome(m), red = picked.find((p) => p.color === VERMILION), blue = picked.find((p) => p.color === BLUE);
    const tied = red.classes.filter((c) => Math.abs(c.len - red.classes[0].len) < 1e-6);
    assert.equal(tied.length, 2, `${sig}: two vermilion classes of one length`);
    const kept = tied.find((c) => c.drawn > 0.5), lost = tied.find((c) => c !== kept);
    assert.ok(kept && lost && lost.drawn < 1e-6 && kept.drawn > 0.999, `${sig}: one drawn in full, the other not (${tied.map((c) => c.drawn.toFixed(3))})`);
    // (Wolpert: twisting along the blue band changes the two mirror images' lengths at opposite rates)
    const rate = rateOf(m, W), b = blue.classes.find((c) => c.drawn > 0.999), rk = rate(kept.k, b.k), rl = rate(lost.k, b.k);
    assert.ok(Number.isFinite(rk) && Math.abs(rk + rl) < 1e-6 * (1 + Math.abs(rk)) && rk < 0, `${sig}: the one drawn is the one the blue twist shortens (${rk.toFixed(4)} against ${rl.toFixed(4)})`);
  }
});

test('no two bands of one colour cross, on every surface of the list and at shaken numbers', () => {
  const R = rng(20261203);
  const sigs = ['3333', '2223', '2345', '22222', '33333', '222222', '234567', 'iiii', 'o33', 'oo', 'o2222', '333*', 'o*', '33*23', '22*i', 'of', '222f', '2222'];
  for (const sig of sigs) {
    const base = model(sig);
    for (let s = 0; s < 3; s++) {
      let m = base;
      if (s) {
        m = copy(base);
        if (m.kind === 'E') { setLen(m, 1, 1.4 + 1.2 * R(), true); setTw(m, 1, (R() - 0.5) * 0.9, true); }
        else for (const [id, cut] of Object.entries(m.st.cuts)) { if (cut.arc !== undefined) continue; setLen(m, id, Math.min(4.2, Math.max(1, cut.len * (1 + (R() - 0.5) * 0.6))), true); if (cut.mir === undefined) setTw(m, id, (R() - 0.5) * 0.9, true); }
        refresh(m);
      }
      const { W, picked } = kagome(m);
      for (const p of picked) {
        // (any width at all: but for a band narrowing to nothing at the weave's cut, below 0.15 of its width there)
        const on = p.classes.filter((c) => c.drawn > 0 && c.fade >= 0.15);
        for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
          const x = crossOf(W, W.classes[on[i].k], W.classes[on[j].k]);
          assert.notEqual(x, true, `${sig} (state ${s}): two ${p.color} bands cross, ${on[i].len.toFixed(4)} (${on[i].drawn.toFixed(3)}) and ${on[j].len.toFixed(4)} (${on[j].drawn.toFixed(3)})`);
        }
      }
    }
  }
});

test('crossOf: a cut and the band across it cross; the waists of two handles do not', () => {
  const m = model('3333'), { W } = kagome(m), cut = W.classes.find((c) => c.cut !== undefined), other = W.classes.find((c) => c.cut === undefined && Math.abs(c.len - cut.len) < 1e-6);
  assert.equal(crossOf(W, cut, other), true);
  const o = model('oo'), Wo = kagome(o).W, waists = Wo.classes.filter((c) => c.cut !== undefined && o.st.cuts[c.cut] && o.st.cuts[c.cut].o !== undefined);
  assert.equal(waists.length, 2);
  assert.equal(crossOf(Wo, waists[0], waists[1]), false);
  const two = drawnOf(kagome(o).picked).find((p) => p.color.toUpperCase() === PLAIN.toUpperCase());
  assert.equal(two && two.classes.length, 2, 'both waists are drawn: they are of one colour but do not cross');
});

// (on spheres of five or six cone points as they open, which are their own mirror images in more than one way, the
// twins cross the other colours' bands at angles whose cosines cancel, and a name the page gives the classes settles
// the tie: there a Cut may trade a band for its mirror image. README, "The Kagome weave".)
test('a Cut changes nothing on four point features and a handle: the same bands, at the same widths, before and after any first Cut', () => {
  // (the bands as the picture holds them: each line's place on the plane, by the foot of the middle on it, and its colour)
  const drawnLines = (m) => {
    const { groups } = kagome(m), out = [];
    for (const g of groups) if (!g.on) for (const l of g.lines) {
      if (l.n) { const w = Math.sqrt(1 + l.n[2] * l.n[2]); if (w < Math.cosh(2.5)) out.push({ c: g.color, x: (l.n[0] * l.n[2]) / (w * w + w), y: (l.n[1] * l.n[2]) / (w * w + w), dx: l.n[0] / w, dy: l.n[1] / w, half: l.half }); }
      else out.push({ c: g.color, x: l.p[0], y: l.p[1], dx: l.t[0], dy: l.t[1], half: l.half });
    }
    return out;
  };
  const same = (a, b) => a.c === b.c && Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6 && Math.abs(Math.abs(a.dx * b.dx + a.dy * b.dy) - 1) < 1e-6 && Math.abs(a.half - b.half) < 1e-6;
  let cuts = 0;
  for (const sig of ['2345', '3333', '2223', '2222', 'iiii', 'o2222']) {
    const n = featuresOf(model(sig)).length;
    for (let f1 = 0; f1 < n; f1++) for (let f2 = f1 + 1; f2 < n; f2++) {
      const m = model(sig);
      if (!preview(m, { f: f1 }, { f: f2 }).ok) continue;
      const before = drawnLines(m);
      doCut(m, { f: f1 }, { f: f2 });
      const after = drawnLines(m);
      // every band drawn before is drawn after at the same width, and no other
      const lost = before.filter((a) => !after.some((b) => same(a, b))), got = after.filter((b) => !before.some((a) => same(a, b)));
      assert.ok(before.length > 0 && !lost.length && !got.length, `${sig}, cut ${f1} and ${f2}: ${before.length} lines before, ${after.length} after; ${lost.length} gone, ${got.length} new (${lost.concat(got).slice(0, 3).map((l) => l.c + ' ' + l.half.toFixed(4)).join('; ')})`);
      cuts++;
    }
  }
  assert.ok(cuts >= 30, `${cuts} cuts tried`);
});

test('nothing jumps while a Twist moves: 3333 from -0.5 to 0.5 through the tie, and 2345, 2223 and 2222 across it', () => {
  for (const sig of ['3333', '2345', '2223', '2222']) {
    const m0 = model(sig), id = m0.kind === 'E' ? 1 : Object.keys(m0.st.cuts)[0], memo = new Map(), GROW = 20, bornAt = new Map();
    let W = null, prev = null, worst = 0, where = '';
    const steps = 400;
    for (let i = 0; i <= steps; i++) {
      const tw = -0.5 + i / steps, m = copy(m0);
      setTw(m, id, tw);
      // (as page.js weaveOf: the numbers read again, and a new search first where a class may have come into sight;
      // what it finds that was not kept before grows in, here over GROW steps)
      let Wn = W ? weave(m, W) : weave(m, null, { W0: 0.055 });
      if (Wn.stale >= 1) { Wn = weave(m, null, { was: Wn }); for (const c of Wn.classes) if (c.born) bornAt.set(c.key, i); }
      const born = (c) => { const t = bornAt.get(c.key); return t === undefined ? 1 : Math.min(1, (i - t) / GROW); };
      const r = kagome(m, { W: Wn, memo, born });
      W = r.W;
      const now = new Map();
      for (const p of r.picked) for (const c of p.classes) now.set(c.key, c.drawn);
      if (prev) {
        for (const [k, v] of now) { const d = Math.abs(v - (prev.has(k) ? prev.get(k) : 0)); if (d > worst) { worst = d; where = `${sig} Twist ${tw.toFixed(4)}, ${k}`; } }
        for (const [k, v] of prev) if (!now.has(k) && v > worst) { worst = v; where = `${sig} Twist ${tw.toFixed(4)}, ${k} gone`; }
      }
      prev = now;
    }
    assert.ok(worst < 0.2, `a band's drawn share changes by ${worst.toFixed(3)} in a step of 1/${steps} turn (${where})`);
  }
});

/** The worst change of any band's drawn share in one step, as the page would draw a slider's sweep from u0 to u1 in
 *  steps of 1/400 (set(m, u) puts the numbers), with the page's searches anew and the new classes grown in. */
function sweepWorst(sig, set, u0, u1) {
  const m0 = model(sig), memo = new Map(), GROW = 20, bornAt = new Map(), steps = Math.round((u1 - u0) * 400);
  let W = null, prev = null, worst = 0, where = '';
  for (let i = 0; i <= steps; i++) {
    const u = u0 + i / 400, m = copy(m0);
    set(m, u);
    let Wn = W ? weave(m, W) : weave(m, null, { W0: 0.055 });
    if (Wn.stale >= 1) { Wn = weave(m, null, { was: Wn }); for (const c of Wn.classes) if (c.born) bornAt.set(c.key, i); }
    const born = (c) => { const t = bornAt.get(c.key); return t === undefined ? 1 : Math.min(1, (i - t) / GROW); };
    const r = kagome(m, { W: Wn, memo, born });
    W = r.W;
    const now = new Map();
    for (const p of r.picked) for (const c of p.classes) now.set(c.key, c.drawn);
    if (prev) {
      for (const [k, v] of now) { const d = Math.abs(v - (prev.has(k) ? prev.get(k) : 0)); if (d > worst) { worst = d; where = `u ${u.toFixed(4)}, ${k}`; } }
      for (const [k, v] of prev) if (!now.has(k) && v > worst) { worst = v; where = `u ${u.toFixed(4)}, ${k} gone`; }
    }
    prev = now;
  }
  return { worst, where };
}

// Found on Thu 3 Dec 2026 by sweeping every slider: at Twist 0 a sphere is its own mirror image all along its Length,
// so a tie of mirror twins holds all along, and the leaning that settles it turned over in one step (0.78 of a band's
// width on 234567, where two blue classes pass one another in length; 0.67 on 222222) until KAGOME.NEAR was 3, not
// 20; and a pink class coming into the weave took a band of its colour away in two steps until KAGOME.HOLD was 1.
test('nothing jumps while a Length moves at Twist 0, where the mirror ties hold all along: 234567 and 222222', () => {
  for (const [sig, u0, u1] of [['234567', 0.05, 0.5], ['222222', 0.25, 0.45]]) {
    const id = Object.keys(model(sig).st.cuts)[0], L0 = model(sig).st.cuts[id].len;
    const { worst, where } = sweepWorst(sig, (m, u) => setLen(m, id, L0 * (0.6 + 1.2 * u)), u0, u1);
    assert.ok(worst < 0.3, `${sig}: a band's drawn share changes by ${worst.toFixed(3)} in a step of 1/400 of the Length's sweep (${where})`);
  }
});

// The leaning rests on rateOf: how fast a class's length grows as the surface is twisted along another class, per
// turn. Along a cut that is the page's own Twist, so the two must agree (on the flat pillow rateOf had the opposite
// sign until Thu 3 Dec 2026, and kept the twin a positive Twist lengthens).
test('rateOf along a cut is the rate at which the page\'s Twist changes a length (the flat 2222, and 3333)', () => {
  for (const [sig, tw0] of [['2222', 0], ['2222', 0.159], ['2222', -0.3], ['3333', 0], ['3333', 0.2]]) {
    const m = copy(model(sig)), id = m.kind === 'E' ? 1 : Object.keys(m.st.cuts)[0];
    setTw(m, id, tw0);
    const W = weave(m, null, { W0: 0.055 }), rate = rateOf(m, W), kg = W.classes.findIndex((c) => c && String(c.cut) === String(id)), H = 1e-5;
    assert.ok(kg >= 0, `${sig}: the cut's class`);
    // (the same classes read again at the nearby numbers, as the page does under a slider)
    const at = (d) => { const c = copy(m); setTw(c, id, tw0 + d); return new Map(weave(c, W).classes.filter((x) => x && !x.lost).map((x) => [x.key, x.len])); };
    const lo = at(-H), hi = at(H);
    let n = 0;
    W.classes.forEach((a, k) => {
      if (k === kg || !a || a.lost || !(a.len < 1.6 * W.lmin) || !lo.has(a.key) || !hi.has(a.key)) return;
      const fd = (hi.get(a.key) - lo.get(a.key)) / (2 * H), r = rate(k, kg);
      if (!Number.isFinite(r) || Math.abs(fd) < 1e-6) return;
      assert.ok(Math.sign(r) === Math.sign(fd), `${sig} at Twist ${tw0}: ${a.key} rateOf ${r.toFixed(4)} against d len / d Twist ${fd.toFixed(4)}`);
      n++;
    });
    assert.ok(n > 0, `${sig} at Twist ${tw0}: some class to compare`);
  }
});

test('the bands are as wide as KAGOME says, and the flat pillow lays them half way between its cone points', () => {
  assert.ok(KAGOME.W0 > 0 && KAGOME.NARROW > 0 && KAGOME.EPS > KAGOME.MU / 2, 'a tie is settled before the change begins');
  const m = model('2222'), { W, draw } = kagome(m);
  // (a line half way between two rows of cone points: its distance to the nearest cone point is a quarter of the rows' spacing)
  const cls = W.classes[0], step = W.D / (2 * cls.len);
  const through = linesOf(m, W, null, 3).filter((l) => l.k === 0), between = draw.filter((l) => l.k === 0);
  assert.ok(through.length && between.length);
  const offsetOf = (l) => { const nx = -l.t[1], ny = l.t[0]; return nx * l.p[0] + ny * l.p[1]; };
  const frac = (x) => { const u = x / step - Math.floor(x / step); return Math.min(u, 1 - u); };
  for (const l of through) assert.ok(frac(offsetOf(l) - offsetOf(through[0])) < 1e-9);
  for (const l of between) assert.ok(Math.abs(frac(offsetOf(l) - offsetOf(through[0])) - 0.5) < 1e-9, 'half a step from the lines through the cone points');
});
