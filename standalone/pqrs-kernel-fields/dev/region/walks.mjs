// walks.mjs — the long test of region.js: random walks of page moves (drags of the Length and the Twist of any card,
// presses, Play, the signature typed again) on 2222 2223 2229 2233 2299 3333 2345 4444 9999 and 30 random typed
// signatures, with every check after every step:
//   inside R (allowed, strict) and the cut no longer than its twin (TIE_SLACK); the cards' triangle reduced after moves;
//   continuity of the three cards' numbers: a step whose change is too large for its size is bisected down to 1e-10
//     of slider and classified: a twin exchange (the Length continues, the Twist changes; at an exact tie, or within
//     TIE_SLACK of one) or a JUMP (a failure);
//   never frozen (every 10th move): every card can move each of its sliders one way at least;
//   Play from a reached state (every 50th move): glide, then one whole turn returns the cut and the three cards, and
//     the facade's isometryBetween finds the two states one labelled orbifold.
//   node walks.mjs <chunk> <chunks> [moves = 2000]    -> S/build/region/walks/walks-<chunk>.json
// Run it remote (bash tools/remote-node.sh dev/region/walks.mjs 0 4).
import fs from 'node:fs';
import { stateFor, cardsOf, keyOf, CARD_KEYS } from '../../../pqrs-pillows/src/state.js';
import { flip } from '../../../pqrs-pillows/src/flips.js';
import * as RG from '../../src/region.js';

const FACADE = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/understand/facade.mjs';
const OUT = '/Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/build/region/walks';
let FA = null;
try { FA = await import(FACADE); } catch (err) { FA = null; }

const chunk = Number(process.argv[2] || 0), chunks = Number(process.argv[3] || 1), MOVES = Number(process.argv[4] || 2000);
const NAMED = ['2222', '2223', '2229', '2233', '2299', '3333', '2345', '4444', '9999'];
let seed0 = 20261129;
const rnd0 = () => { seed0 = (seed0 * 1664525 + 1013904223) >>> 0; return seed0 / 4294967296; };
const RANDOM = [];
while (RANDOM.length < 30) {
  const k = Array.from({ length: 4 }, () => 2 + Math.floor(rnd0() * 8)).join('');
  if (!NAMED.includes(k) && !RANDOM.includes(k)) RANDOM.push(k);
}
const SIGS = process.env.WALK_SIGS ? process.env.WALK_SIGS.split(',') : [...NAMED, ...RANDOM].filter((_, i) => i % chunks === chunk);

const press = (s, key) => (key === keyOf(s) ? s : flip(s, key).state);
const wrapDiff = (a, b) => { const d = a - b; return d - Math.round(d); };
const nearTieBound = (L, flat) => { if (flat) return 2.2 * RG.TIE_SLACK * L + 1e-9; const X = Math.cosh(L / 2); return 2.2 * RG.TIE_SLACK * (X / Math.sqrt(Math.max(1e-12, X * X - 1))) + 1e-9; };

function walk(k) {
  let seed = [...k].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const open = stateFor(k), tracks = RG.tracksOf(open), flat = open.orders.every((n) => n === 2);
  const R = {
    k, moves: 0, steps: 0, presses: 0, drags: 0, plays: 0, typed: 0, stops: { L: 0, tw: 0, region: 0 },
    outside: [], tieBad: [], unreduced: [], frozen: [], jumps: [], exchanges: { exact: 0, near: 0, worstNearL: 0, sites: [] },
    playLoops: 0, playReturned: 0, playIso: 0, playIsoNull: [], playFails: [], glides: 0, glideShort: [],
    worstRatio: 0, worstLimitMs: 0, tracks: tracks.map((t) => [t.lmin, t.lmax]),
  };
  let st = open;
  const note = (arr, what) => { if (arr.length < 8) arr.push(what); else arr.length += 0; };
  const inv = (s, label, afterMove) => {
    const m = RG.margins(s);
    if (!(m.least >= 0)) note(R.outside, `${label}: least ${m.least}`);
    if (!(m.clauses.tie >= -1e-12)) note(R.tieBad, `${label}: tie ${m.clauses.tie}`);
    if (afterMove && !m.reduced) { note(R.unreduced, `${label}: L ${s.L} tw ${s.tw}`); if (!R.unreducedState) R.unreducedState = { perm: s.perm, orders: s.orders, L: s.L, tw: s.tw, tri: s.tri, k: s.k }; }
    cardsOf(s).forEach((c, i) => { R.worstRatio = Math.max(R.worstRatio, c.L / tracks[i].lmax); });
  };
  /**
   * One step from s by `go(s, t)` (t in [0, 1]: the fraction of the step), checked for continuity of the cards.
   * Returns the new state. A step whose card change is too large is bisected to find what happened.
   */
  const checkStep = (s0, go, label, size) => {
    const s1 = go(s0, 1), c0 = cardsOf(s0), c1 = cardsOf(s1);
    const Lcut = Math.max(s0.L, s1.L), lip = 24 * (1 + Lcut);
    for (let j = 0; j < 3; j++) {
      const dL = Math.abs(c1[j].L - c0[j].L), dT = Math.abs(wrapDiff(c1[j].tw, c0[j].tw));
      if (dL <= lip * size + 1e-9 && dT <= lip * size + 1e-9) continue;
      // bisect to the place: keep the half where card j changes the most (in a scale where a Twist flip counts)
      let a = 0, b = 1, sa = s0, sb = s1;
      for (let it = 0; it < 40; it++) {
        const m = 0.5 * (a + b), sm = go(s0, m), cm = cardsOf(sm)[j], ca = cardsOf(sa)[j], cb = cardsOf(sb)[j];
        const left = Math.abs(cm.L - ca.L) + Math.abs(wrapDiff(cm.tw, ca.tw)), right = Math.abs(cb.L - cm.L) + Math.abs(wrapDiff(cb.tw, cm.tw));
        if (left >= right) { b = m; sb = sm; } else { a = m; sa = sm; }
        if ((b - a) * size < 1e-10) break;
      }
      const ca = cardsOf(sa)[j], cb = cardsOf(sb)[j], jL = Math.abs(cb.L - ca.L), jT = Math.abs(wrapDiff(cb.tw, ca.tw));
      if (jL < 1e-6 && jT < 1e-6) continue;                               // continuous after all: a fast stretch
      if (jL <= nearTieBound(ca.L, flat)) {
        if (jL < 1e-9) R.exchanges.exact++; else { R.exchanges.near++; R.exchanges.worstNearL = Math.max(R.exchanges.worstNearL, jL); }
        if (R.exchanges.sites.length < 12) R.exchanges.sites.push({ label, card: ca.key, L: +ca.L.toFixed(5), tw: [+ca.tw.toFixed(5), +cb.tw.toFixed(5)], dL: +jL.toExponential(2), cut: keyOf(sa), cutTw: +sa.tw.toFixed(6) });
      } else note(R.jumps, `${label}: card ${ca.key} L ${ca.L} -> ${cb.L}, tw ${ca.tw} -> ${cb.tw} (cut ${keyOf(sa)} at L ${sa.L} -> ${sb.L}, tw ${sa.tw} -> ${sb.tw}; tri ${JSON.stringify(sa.tri)} -> ${JSON.stringify(sb.tri)}; s0 L ${s0.L} tw ${s0.tw} tri ${JSON.stringify(s0.tri)})`);
    }
    return s1;
  };
  const frozenCheck = (s, label) => {
    for (const key of CARD_KEYS) {
      const a = press(s, key);
      for (const w of ['L', 'tw']) {
        const v = a[w], moved = [0.003, -0.003].some((d) => RG.limit(a, { [w]: v + d }).state[w] !== v);
        if (!moved) note(R.frozen, `${label}: card ${key} ${w} at ${v} (L ${a.L}, tw ${a.tw})`);
      }
    }
  };
  const playLoop = (s, label) => {
    const key = CARD_KEYS[Math.floor(rnd() * 3)];
    let x = press(s, key), p = null, frames = 0;
    // off its track as the page says (rangesOf, OFF = 1e-11 relative): a Length a rounding past an end is on it, and Play
    // starts its loop at once there (verification round, Sun 29 Nov 2026: region.js onTrack, the code verifier's F3)
    const t = tracks[CARD_KEYS.indexOf(key)], off = (L) => L > t.lmax + 1e-11 * Math.max(1, t.lmax) || L < t.lmin - 1e-11 * Math.max(1, t.lmin), wasOff = off(x.L);
    while ((p === null || p.phase === 'glide') && frames < 120) {
      const r = RG.playStep(x, p, 1 / 60), twisted = r.state.tw !== x.tw, step = twisted ? wrapDiff(r.state.tw, x.tw) : Math.abs(r.state.L - x.L) + 1e-12;
      const go = twisted ? (s0, f) => (f === 1 ? r.state : RG.turn(s0, f * step)) : (s0, f) => (f === 1 ? r.state : RG.moveTo(s0, s0.L + f * (r.state.L - s0.L), s0.tw));
      x = checkStep(x, go, `${label} ${twisted ? 'play' : 'glide'}`, step);
      p = r.play; frames++;
      inv(x, `${label} glide`, true);
    }
    if (wasOff) { R.glides++; if (off(x.L)) note(R.glideShort, `${label}: ${key} L ${x.L} off [${t.lmin}, ${t.lmax}]`); }
    const start = x, cards0 = cardsOf(x);
    let turned = 0, prev = x.tw;
    for (let f = 0; f < 4000 && turned < 1; f++) {
      const r = RG.playStep(x, p, 1 / 60), step = wrapDiff(r.state.tw, prev) + (wrapDiff(r.state.tw, prev) < 0 ? 1 : 0);
      x = checkStep(x, (s0, frac) => (frac === 1 ? r.state : RG.turn(s0, frac * step)), `${label} play`, step);
      turned += step; prev = x.tw; p = r.play;
      inv(x, `${label} play`, true);
      R.steps++;
    }
    x = RG.turn(x, -(turned - 1));
    R.playLoops++;
    const cards1 = cardsOf(x);
    // (a card that stands at a tie, as the third card does at Twist 0 or 1/2, may come back as the other of its two
    // equal loops: the same Length, the Twist of the other sign)
    const back = Math.abs(x.L - start.L) < 1e-12 && Math.abs(wrapDiff(x.tw, start.tw)) < 1e-9
      && cards1.every((c, i) => Math.abs(c.L - cards0[i].L) < 1e-8 * c.L && (Math.abs(wrapDiff(c.tw, cards0[i].tw)) < 1e-6 || Math.abs(wrapDiff(c.tw, -cards0[i].tw)) < 1e-6));
    // the shape, read without frames: the three shortest loops before and after (where the facade cannot search)
    const sh0 = RG.shortest(start), sh1 = RG.shortest(x);
    if (sh0.every((q, i) => Math.abs(q.L - sh1[i].L) < 1e-9 * q.L)) R.playShape = (R.playShape || 0) + 1;
    if (back) R.playReturned++; else note(R.playFails, `${label}: ${key} cut ${x.L} ${x.tw} vs ${start.L} ${start.tw}; cards ${cards1.map((c) => c.L.toFixed(6))} vs ${cards0.map((c) => c.L.toFixed(6))}`);
    if (FA) {
      try { const M = FA.isometryBetween(start, x); if (M) R.playIso++; else note(R.playIsoNull, `${label}: ${key} at L ${start.L} tw ${start.tw}`); } catch (err) { note(R.playIsoNull, `${label}: isometryBetween threw ${err.message}`); }
    }
    return x;
  };
  for (let n = 0; n < MOVES; n++) {
    const r = rnd(), key = CARD_KEYS[Math.floor(rnd() * 3)], label = `${k} move ${n}`;
    if (r < 0.12) { st = press(st, key); R.presses++; inv(st, `${label} press`, false); }
    else if (r < 0.80) {
      st = press(st, key);
      const i = CARD_KEYS.indexOf(key), t = tracks[i], which = rnd() < 0.5 ? 'L' : 'tw';
      const span = t.lmax - t.lmin, target = which === 'L' ? t.lmin - 0.25 * span + rnd() * 1.5 * span : -0.6 + 1.2 * rnd();
      const from = st[which], click = rnd() < 0.08, per = 0.002 + 0.008 * rnd();
      const steps = click ? 1 : Math.max(1, Math.min(500, Math.ceil(Math.abs(target - from) / per)));
      for (let s = 1; s <= steps; s++) {
        const v0 = st[which], want = from + ((target - from) * s) / steps, t0 = performance.now();
        const res = RG.limit(st, { [which]: want });
        R.worstLimitMs = Math.max(R.worstLimitMs, performance.now() - t0);
        if (res.stopped) R.stops[res.stopped]++;
        const size = Math.abs(res.state[which] - v0);
        const moved = res.state !== st;
        if (size > 0) st = checkStep(st, (s0, f) => (f === 1 ? res.state : RG.limit(s0, { [which]: v0 + f * (res.state[which] - v0) }).state), `${label} drag ${which}`, size);
        else st = res.state;
        inv(st, `${label} drag ${which}`, moved);
        R.steps++;
      }
      R.drags++;
    } else if (r < 0.99) {
      st = press(st, key);
      let p = null;
      const frames = 20 + Math.floor(rnd() * 300);
      for (let f = 0; f < frames; f++) {
        const dt = (0.5 + rnd()) / 60, res = RG.playStep(st, p, dt), prevL = st.L, glide = res.state.tw === st.tw;
        const step = glide ? Math.abs(res.state.L - prevL) + 1e-12 : wrapDiff(res.state.tw, st.tw) + (wrapDiff(res.state.tw, st.tw) < 0 ? 1 : 0);
        const go = glide ? (s0, frac) => (frac === 1 ? res.state : RG.moveTo(s0, s0.L + frac * (res.state.L - s0.L), s0.tw)) : (s0, frac) => (frac === 1 ? res.state : RG.turn(s0, frac * step));
        st = checkStep(st, go, `${label} play`, Math.max(step, 1e-12));
        p = res.play;
        inv(st, `${label} play`, true);
        R.steps++;
      }
      R.plays++;
    } else { st = stateFor(k); R.typed++; inv(st, `${label} typed`, true); }
    R.moves++;
    if (n % 10 === 0) frozenCheck(st, label);
    if (n % 50 === 25) st = playLoop(st, label);
  }
  st = playLoop(st, `${k} end`);
  return R;
}

fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now(), reports = [];
for (const k of SIGS) {
  const ta = Date.now(), r = walk(k);
  r.seconds = (Date.now() - ta) / 1000;
  reports.push(r);
  const bad = r.outside.length + r.tieBad.length + r.unreduced.length + r.frozen.length + r.jumps.length + r.playFails.length + r.playIsoNull.length + r.glideShort.length;
  console.log(`${k}: ${r.moves} moves ${r.steps} steps, stops ${JSON.stringify(r.stops)}, exchanges ${r.exchanges.exact} exact + ${r.exchanges.near} near (worst ${r.exchanges.worstNearL.toExponential(2)}), Play loops ${r.playReturned}/${r.playLoops} back, iso ${r.playIso}, worst card/top ${r.worstRatio.toFixed(3)}, limit worst ${r.worstLimitMs.toFixed(1)} ms, PROBLEMS ${bad}, ${r.seconds.toFixed(0)} s`);
  fs.writeFileSync(`${OUT}/walks-${chunk}.json`, JSON.stringify({ chunk, chunks, moves: MOVES, facade: !!FA, reports }, null, 1));
}
console.log(`chunk ${chunk}/${chunks}: ${SIGS.join(' ')} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
