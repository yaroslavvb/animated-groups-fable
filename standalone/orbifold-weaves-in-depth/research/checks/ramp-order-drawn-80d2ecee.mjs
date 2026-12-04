// ramp-order-drawn-80d2ecee.mjs — ramp-order-80d2ecee.mjs again, counting only what the page draws: the lines of a
// class are those the page lays (radius R as page.js weaveOf takes it, R = min(scene radius, disc.sightOf(W0 * wide)))
// and a line counts only if its band is at least BAND_MIN px wide somewhere (disc.js:349), on the live page's pattern
// canvas (524.328125 x 504 css px, as the study's tools/audit-today.mjs takes it: its discOf is imported, read only).
// Sweeps the Twist of the handle's waist on o33, o* and oo over -0.5..0.5 (201 steps), the weave followed as page.js
// follows it, and lists pairs of classes, both drawn, whose drawn lines cross within R, and whose order in the pile
// (z, weaving.js:252-253) is reversed between two such steps. Run: node ramp-order-drawn-80d2ecee.mjs
import fs from 'node:fs';
import path from 'node:path';

// (copy in orbifold-weaves-in-depth/research: the page's modules of the repo this file sits in; was a fixed path)
const FN = path.resolve(import.meta.dirname, '../../../fenchel-nielsen/src');
const { weave, linesOf, bandOf, crossingsOf } = await import(path.join(FN, 'weave.js'));
const { groupsOf, PARTS, PLAIN, rampStep, shadeOf } = await import(path.join(FN, 'weaving.js'));
const { makeModel, parseSignature, featuresOf, setTw, encode } = await import(path.join(FN, 'model.js'));
const { scene } = await import(path.join(FN, 'pattern.js'));
const { mdot, mcross } = await import(path.join(FN, 'hyp.js'));
const T = await import(path.resolve(import.meta.dirname, '../../tools/audit-today.mjs'));

const WEAVE = { W0: 0.055 }, WEAVE_NARROW = 0.032, SCENE_MAX = 7.4, STEPS = 200;
const disc = T.discOf(524.328125, 504);
const TIER = new Map([PLAIN, ...PARTS.slice().reverse()].map((c, i) => [c, i]));
const tier = (c) => (TIER.has(c) ? TIER.get(c) : 0.5);
const crossAt = (a, b) => {
  if (!(Math.abs(mdot(a, b)) < 1 - 1e-9)) return null;
  const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1];
  if (!(s > 0)) return null;
  const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s);
  return [q[0] * k, q[1] * k, q[2] * k];
};

function sweep(sig, id) {
  const m = makeModel(parseSignature(sig));
  const feats = featuresOf(m), featAt = new Map(feats.map((x) => [x.key, x]));
  const pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), pointAt = new Map(pointy.map((x, j) => [x.i, j])), colors = pointy.map((x) => x.color);
  const through = (c) => {
    if (!c.word) return 0;
    let bits = 0, n = null;
    for (const [cid, q] of Object.entries(m.st.cuts)) if (q.o !== undefined) { n = n || crossingsOf(m, c); if ((n[cid] || 0) & 1) bits |= 1 << q.o; }
    return bits;
  };
  const plain = (c) => c.cut !== undefined && !!m.st.cuts[c.cut] && m.st.cuts[c.cut].o !== undefined;
  const own = (c) => { const q = c.cut !== undefined ? m.st.cuts[c.cut] : null, x = q && (q.open || q.mir !== undefined) ? featAt.get('c' + c.cut) : null; return x ? x.color : null; };
  const memo = new Map(), frames = [];
  let W = null;
  for (let s = 0; s <= STEPS; s++) {
    const tw = -0.5 + s / STEPS;
    setTw(m, id, tw);
    W = W ? weave(m, W, WEAVE) : weave(m, null, WEAVE);
    if (W.stale >= 1) W = weave(m, null, { was: W });
    const wide = W.lmin > 0 ? Math.min(1, (WEAVE_NARROW * W.lmin) / (W.W0 || WEAVE.W0)) : 1;
    const sceneR = Math.min(SCENE_MAX, disc.radius('H')), R = Math.min(sceneR, disc.sightOf((W.W0 || WEAVE.W0) * wide));
    const raw = scene(m, sceneR), lines = linesOf(m, W, raw.tiles || [], R);
    const lim = Math.cosh(R - 0.05), pts = [], wit = [];
    for (const c of raw.cones) { const j = pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
    for (const c of raw.cusps || []) { const j = pointAt.get(c.f); if (j !== undefined && c.p[2] < lim) pts.push({ f: j, p: c.p }); }
    for (const r of raw.rows || []) if (r.p[2] < lim) wit.push({ g: r.c + ':' + r.s, p: r.p });
    groupsOf(W, lines, bandOf, pts, pointAt.size, memo, { colors, loose: false, through, plain, own, wit, grow: wide < 1 ? () => wide : null });
    const least = new Map();
    for (const c of W.classes) { if (!c || c.lost) continue; const b = memo.fam.get(c.key) || 0; if (b > 0 && !(c.len >= least.get(b))) least.set(b, c.len); }
    const byK = new Map();
    for (const l of lines) { let g = byK.get(l.k); if (!g) byK.set(l.k, g = []); g.push(l); }
    const cls = new Map();
    for (const [k, ls] of byK) {
      const c = W.classes[k], half = bandOf(W, k).half * wide;
      if (!c || !(half > 0)) continue;
      const drawn = ls.filter((l) => disc.drawn('H', l, half));
      if (!drawn.length) continue;
      const b = memo.fam.get(c.key) || 0, l0 = b > 0 ? least.get(b) : 0, u = l0 > 0 ? c.len / l0 - 1 : 0;
      cls.set(c.key, { z: tier(memo.get(c.key)) + (l0 > 0 ? 0.9 * rampStep(u) : 0), paint: memo.shown.get(c.key), len: c.len, ratio: c.len / W.lmin, b, widest: Math.max(...drawn.map((l) => disc.widestPx('H', l, half))), ns: drawn.map((l) => l.n) });
    }
    frames.push({ tw, R, cls, state: encode(m) });
  }
  const crossing = (A, B, R) => { const zmax = Math.cosh(R); for (const a of A.ns) for (const b of B.ns) { const p = crossAt(a, b); if (p && p[2] <= zmax) return true; } return false; };
  const found = [];
  const seen = new Set();
  for (let i = 0; i < frames.length; i++) {
    for (const [ka, A] of frames[i].cls) for (const [kb, B] of frames[i].cls) {
      if (!(A.z < B.z) || seen.has(ka + '|' + kb) || !crossing(A, B, frames[i].R)) continue;
      for (let j = i + 1; j < frames.length; j++) {
        const A2 = frames[j].cls.get(ka), B2 = frames[j].cls.get(kb);
        if (!A2 || !B2 || !(A2.z > B2.z) || !crossing(A2, B2, frames[j].R)) continue;
        seen.add(ka + '|' + kb);
        const pick = (F, X, Y) => ({ tw: +F.tw.toFixed(3), state: F.state, A: { len: +X.len.toFixed(4), ratio: +X.ratio.toFixed(3), z: +X.z.toFixed(4), paint: X.paint, widestPx: +X.widest.toFixed(2) }, B: { len: +Y.len.toFixed(4), ratio: +Y.ratio.toFixed(3), z: +Y.z.toFixed(4), paint: Y.paint, widestPx: +Y.widest.toFixed(2) } });
        found.push({ a: ka, b: kb, handles: [A.b, B.b], before: pick(frames[i], A, B), after: pick(frames[j], A2, B2) });
        break;
      }
    }
  }
  return { sig, cut: id, steps: frames.length, reversedPairs: found.length, pairs: found };
}

const out = [];
for (const sig of ['o33', 'o*', 'oo']) {
  const m = makeModel(parseSignature(sig));
  for (const [id, q] of Object.entries(m.st.cuts)) {
    if (q.o === undefined) continue;
    const r = sweep(sig, id);
    out.push(r);
    console.log(JSON.stringify({ sig, waist: id, steps: r.steps, reversedPairs: r.reversedPairs }));
    for (const p of r.pairs.slice(0, 2)) console.log('   ', JSON.stringify(p));
  }
}
fs.writeFileSync(new URL('./ramp-order-drawn-80d2ecee.json', import.meta.url), JSON.stringify(out, null, 1));
