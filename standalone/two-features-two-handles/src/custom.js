// custom.js — a typed signature as one of this page's families (the text field after the chips). Pure: no DOM, no engine.
//
// The page cuts an orbifold between two pairs of FEATURES, so it takes four of them (or three for a crown with one
// corner at infinity: 22∗∞, 33∗∞, o∗∞). A feature is
//   a cone point          a digit 2..9 (or ∞, typed i) before any star
//   a mirror              a star, with the orders after it as its corners (2..9 or ∞)
//   a crosscap            a cross
//   one side of a handle  a ring is two features, o+ and o-
// The engine (handles.js) builds interactive families with full Fenchel–Nielsen sliders:
//   four cone points                          2345     mode 'cones'
//   three cone points and a mirror            234*     mode 'cone-star'
//   three cone points, a mirror, one corner   234*5, 333*∞  mode 'cone-star3' (finite corner or corner at infinity)
//   three cone points and a crosscap          234x     mode 'cone-x'
//   a handle and two cone points              o23      mode 'handle'
//   two cone points and an infinity crown     22*∞     mode 'crown' (Length, Twist)
//   a handle and an infinity crown            o*∞      mode 'handle-crown' (Length, Twist, Handle len, Handle shift)
// (2222 alone is flat: the page's own Euclidean family, which handles.js knows by name.)
//
// Beyond those:
//   five or six cone points                   22233    mode 'multi' (multi.js): a cut, a Length and a Twist a pair
//   any other signature that has a pattern    237, ∗2222, 33∗2∞, ∗23∞, 23∞, oo   mode 'still': pair controls off
//   the seven friezes                         22∞, 2∗∞, ∗∞∞, ∗22∞, ∞∞, ∞∗, ∞×     mode 'still' too, each a strip (frieze.js)
// What is left has no pattern (one cone point alone, two of different orders): whyNot() says so.

import { textOf, tokensOf, tokenAt, domainOf, whyNot as noPattern } from '../../classification-of-surfaces/src/sym/catalog.js';
import { multiSpec } from './multi.js';
import {
  parseIdeal, hasInfinity, orderText, sigTextAscii, sigTextPretty,
  costOfAny, isFrieze, domainOfIdeal,
} from './ideal.js';
import { fval } from '../../classification-of-surfaces/src/sym/orbifold.js';
import { FRIEZES, friezeKey } from './frieze.js';

/**
 * A signature as people type it, or null for what is none: spaces and commas anywhere; ∗ or *; × or x or X; ○ or o
 * or O or 0; ∞ or i or I or inf or infinity; and rings and crosses wherever they were put. What is left must read as
 * orders (2..9 or ∞), then stars, each with its corner orders. Nothing typed is the empty signature.
 */
export function readSignature(text) {
  return parseIdeal(text);
}

/** What was typed in canonical ASCII form ("3 3 3 ∗ ∞" is "333*i", "3 3 3 ∗ 3" is "333*3"), or null. */
export const canonText = (text) => { const sig = readSignature(text); return sig ? sigTextAscii(sig) : null; };

/** The features of a signature, in reading order: rings (two each), cone points, mirrors, crosses. */
export function featuresOf(sig) {
  const out = [];
  for (let i = 0; i < sig.o; i++) out.push({ t: 'o', side: '+' }, { t: 'o', side: '-' });
  for (const n of sig.cones) out.push({ t: 'cone', n });
  for (const corners of sig.stars) out.push({ t: 'star', corners: corners.slice() });
  for (let i = 0; i < sig.x; i++) out.push({ t: 'x' });
  return out;
}

/** A feature as the page writes it on a button: 3, ∞, ∗, ∗5, ∗∞, ×, o⁺, o⁻. */
export const featureLabel = (f) => (
  f.t === 'cone' ? orderText(f.n)
    : f.t === 'star' ? '∗' + f.corners.map(orderText).join('')
      : f.t === 'x' ? '×'
        : f.side === '+' ? 'o⁺' : 'o⁻'
);

/** A signature as the page's chips write it: 234∗5, 333∗∞, 22∗∞, 234×, o23, o∗∞. */
export const prettyOf = (sig) => sigTextPretty(sig);

/**
 * What handles.js needs to build a 4-feature pair signature, or null where it cannot:
 *   { k, label, mode, baseOrders, featLabels, featIdx?, corner? }
 * Supports finite orders 2..9 on all four-feature shapes, plus corner = Infinity on `cone-star3` (e.g. 333∗∞, 222∗∞, 234∗∞).
 */
export function specOf(sig) {
  if (!sig) return null;
  const c = sig.cones, k = sigTextAscii(sig), label = prettyOf(sig);
  if (c.some((n) => !Number.isFinite(n))) return null;
  const cuffs = sig.o + sig.stars.length + sig.x;
  if (cuffs === 0 && c.length === 4) {
    if (c.every((n) => n === 2)) return null; // flat: the Euclidean 2222
    return { k, label, mode: 'cones', baseOrders: c.slice(), featLabels: c.map(String) };
  }
  if (cuffs !== 1) return null;
  if (sig.o === 1 && c.length === 2) return { k, label, mode: 'handle', baseOrders: [0, 0, c[0], c[1]], featLabels: ['o⁺', 'o⁻', String(c[0]), String(c[1])] };
  if (c.length !== 3) return null;
  const base = { k, label, baseOrders: [c[0], 0, c[1], c[2]], featIdx: 1 };
  if (sig.x === 1) return { ...base, mode: 'cone-x', featLabels: [String(c[0]), '×', String(c[1]), String(c[2])] };
  if (sig.stars.length === 1) {
    const corners = sig.stars[0];
    if (corners.length === 0) return { ...base, mode: 'cone-star', featLabels: [String(c[0]), '∗', String(c[1]), String(c[2])] };
    if (corners.length === 1) {
      return { ...base, mode: 'cone-star3', corner: corners[0], featLabels: [String(c[0]), '∗' + orderText(corners[0]), String(c[1]), String(c[2])] };
    }
  }
  return null;
}

/**
 * Three-feature infinity-mirror crowns with exact full-dimensional Fenchel–Nielsen coordinates:
 *   p q ∗ ∞  (22∗∞, 23∗∞, 33∗∞, ...): mode 'crown' (2 params: Length L, Twist tw; sinh(L/2) sinh(wMir) = 1)
 *   o ∗ ∞    (handle + ∗∞):            mode 'handle-crown' (4 params: Length L, Twist tw, Handle len b, Handle shift tau)
 */
export function crownSpec(sig) {
  if (!sig || sig.x !== 0 || sig.stars.length !== 1) return null;
  const corners = sig.stars[0];
  if (corners.length !== 1 || corners[0] !== Infinity) return null;
  const k = sigTextAscii(sig), label = prettyOf(sig);
  if (sig.o === 0 && sig.cones.length === 2 && sig.cones.every(Number.isFinite)) {
    const [p, q] = sig.cones;
    return {
      k, label, mode: 'crown', kind: 'H', corner: Infinity, featIdx: 2,
      baseOrders: [p, q, 0], featLabels: [String(p), String(q), '∗∞'],
    };
  }
  if (sig.o === 1 && sig.cones.length === 0) {
    return {
      k, label, mode: 'handle-crown', kind: 'H', corner: Infinity, featIdx: 2,
      baseOrders: [0, 0, 0], featLabels: ['o⁺', 'o⁻', '∗∞'],
    };
  }
  return null;
}

/** The same from text as typed ("234*5", "333*∞", "2 3 4 x"); null for what is not a 4-feature pair shape. */
export const customSpec = (text) => specOf(readSignature(text));

/**
 * How many numbers an orbifold's shape has (the dimension of its space of shapes): 3 for each handle and crosscap
 * beyond a sphere, 2 for each cone point (or cusp), 1 for each corner (finite or at infinity). 0 or less: rigid.
 */
export function movesOf(sig) {
  const flat = { o: 2, xx: 1, '**': 1, '*x': 1, 2222: 2, '*2222': 1, '22*': 1, '22x': 1, '2*22': 1 }[sigTextAscii(sig)];
  if (flat !== undefined) return flat;
  const corners = sig.stars.reduce((s, c) => s + c.length, 0);
  return Math.max(0, -3 * (2 - 2 * sig.o - sig.x - sig.stars.length) + 2 * sig.cones.length + corners);
}

/**
 * A signature the page shows without pair controls: any that has a pattern (catalog.js domainOf for finite orders,
 * ideal.js domainOfIdeal for hyperbolic orbifolds with ∞) and is not handled by an interactive mode.
 */
export function stillSpec(sig) {
  if (!sig || featuresOf(sig).length === 0 || sigTextAscii(sig) === '2222' || specOf(sig) || crownSpec(sig) || multiSpec(sig)) return null;
  // A frieze (frieze.js): flat, with an end at infinity. Its one number, the period, is its size, so it is shown
  // still, as a strip. Whatever order its cone points or corners were typed in, it is the one family.
  const fz = friezeKey(sig);
  if (fz) {
    const F = FRIEZES[fz], cones = F.cones.map((n) => ({ t: 'cone', n })), stars = F.stars.map((corners) => ({ t: 'star', corners: corners.slice() }));
    const parts = [...cones, ...stars, ...Array.from({ length: F.surface.x }, () => ({ t: 'x' }))];
    const featLabels = parts.map((p) => (p.t === 'cone' ? orderText(p.n) : p.t === 'star' ? '∗' + p.corners.map(orderText).join('') : '×'));
    return {
      k: fz, label: F.label, mode: 'still', kind: 'E', featLabels, parts, moves: 0, rigid: true, frieze: fz,
      sub: 'A frieze: a strip',
      note: `${F.label} is a frieze (${F.iuc}, Conway's ${F.step}): ${F.says}. Its only number is its period, which is its size: it has no Length or Twist to move, so the pair controls are off.`,
    };
  }
  let D = null;
  try {
    D = hasInfinity(sig) ? domainOfIdeal(sig) : domainOf(sig);
  } catch {
    D = null;
  }
  if (!D) return null;
  const parts = [];
  for (let i = 0; i < sig.o; i++) parts.push({ t: 'o' });
  for (const n of sig.cones) parts.push({ t: 'cone', n });
  for (const corners of sig.stars) parts.push({ t: 'star', corners: corners.slice() });
  for (let i = 0; i < sig.x; i++) parts.push({ t: 'x' });
  const featLabels = parts.map((p) => (
    p.t === 'cone' ? orderText(p.n)
      : p.t === 'star' ? '∗' + p.corners.map(orderText).join('')
        : p.t === 'x' ? '×' : 'o'
  ));
  const moves = movesOf(sig);
  return { k: sigTextAscii(sig), label: prettyOf(sig), mode: 'still', kind: D.G.kind, featLabels, parts, moves, rigid: moves === 0 || D.G.kind === 'S' };
}

/** How the page shows a signature: 'pairs', 'crown', 'multi', 'still', or null. */
export const kindOf = (sig) => (
  !sig ? null
    : sigTextAscii(sig) === '2222' || specOf(sig) ? 'pairs'
      : crownSpec(sig) ? 'crown'
        : multiSpec(sig) ? 'multi'
          : stillSpec(sig) ? 'still'
            : null
);
/** Does the page show this signature at all? */
export const shows = (sig) => !!kindOf(sig);

/** Hyperbolic suggestions for a flat frieze or sub-$2 signature containing Infinity. */
function idealSuggestions(sig) {
  const k = sigTextAscii(sig);
  const preset = {
    '2*i': ['22*i', '3*i', '23*i', '333*i'],
    '*ii': ['*2ii', '2*ii', '*iii', '22*i'],
    '22i': ['23i', '22*i', '222i', 'iiii'],
    'ii': ['2ii', 'iii', 'i*i', '22*i'],
    '*22i': ['*23i', '2*2i', '*222i', '22*i'],
    'i*': ['2i*', 'i*i', '22*i', '333*i'],
    'ix': ['2ix', 'iix', 'ixx'],
    'i': ['23i', 'i*i', '22*i'],
    '2i': ['23i', '22*i', '222i'],
    '*i': ['22*i', '3*i', '*23i', '333*i'],
    '*2i': ['*23i', '22*i', '3*2i'],
  }[k];
  if (preset) return preset.filter((t) => shows(parseIdeal(t))).slice(0, 4);
  const cands = [];
  if (sig.stars.length) {
    const s = sig.stars[0].map(orderText).join('').replace(/∞/g, 'i');
    cands.push('22*' + s, '3*' + s, '23*' + s, '22*i');
  } else {
    cands.push('23i', '22*i', 'iiii', '333*i');
  }
  return [...new Set(cands)].filter((t) => shows(parseIdeal(t))).slice(0, 4);
}

/**
 * Why the page cannot show a signature, and the nearest ones it can:
 *   { kind, m, n, tries: [text, ...] }
 * kind: 'empty' | 'cone' | 'cones' | 'corner' | 'corners' | 'frieze' | 'none'
 */
export function whyNot(sig) {
  if (!sig || shows(sig)) return null;
  if (featuresOf(sig).length === 0) return { kind: 'empty', tries: ['2345', '22233', '237', '*2222'] };
  if (hasInfinity(sig)) {
    if (isFrieze(sig)) return { kind: 'frieze', tries: idealSuggestions(sig) };
    if (fval(costOfAny(sig)) < 2) {
      const star = sig.stars.length === 1 && sig.cones.length === 0 && sig.o === 0 && sig.x === 0;
      const list = star ? sig.stars[0] : sig.cones;
      const kind = star ? (list.length === 1 ? 'corner' : 'corners') : list.length === 1 ? 'cone' : list.length === 2 ? 'cones' : 'none';
      return { kind, m: list[0], n: list[1], tries: idealSuggestions(sig) };
    }
    return { kind: 'none', tries: idealSuggestions(sig) };
  }
  let w = null;
  try { w = noPattern(sig); } catch { w = null; }
  if (!w) return { kind: 'none', tries: [] };
  return { kind: w.kind, m: w.m, n: w.n, tries: w.tries.map((t) => t.text).filter((t) => shows(parseIdeal(t))).slice(0, 4) };
}

/**
 * Index in catalog.js `tokensOf(readSignature(text))` of the orbifold feature at the user's cursor `[selStart, selEnd]`
 * inside the loose text `text`, or `null` when empty, invalid, or spanning multiple features.
 */
export function cursorTokenIndex(text, selStart = null, selEnd = null) {
  const raw = String(text == null ? '' : text);
  if (!raw.trim()) return null;
  const sig = readSignature(raw);
  if (!sig) return null;
  const tokens = tokensOf(sig);
  if (!tokens.length) return null;

  const rawRefs = new Array(raw.length).fill(null);
  let oCount = 0, xCount = 0, coneIdx = 0, curStar = -1, cornerIdx = 0;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (/[\s,;·]/.test(ch)) continue;
    // Match multi-character 'infinity' or 'inf' as a single order token
    const rest = raw.slice(i);
    const infM = /^(?:infinity|inf)/i.exec(rest);
    if (infM) {
      const ref = curStar < 0
        ? { kind: 'cone', i: coneIdx++ }
        : { kind: 'corner', s: curStar, i: cornerIdx++ };
      for (let j = 0; j < infM[0].length; j++) rawRefs[i + j] = ref;
      i += infM[0].length - 1;
      continue;
    }
    if (/[○◦∘◯oO0]/.test(ch)) rawRefs[i] = { kind: 'o', i: oCount++ };
    else if (/[×✕✖xX]/.test(ch)) rawRefs[i] = { kind: 'x', i: xCount++ };
    else if (/[∗＊⋆✱*]/.test(ch)) {
      rawRefs[i] = { kind: 'star', s: ++curStar };
      cornerIdx = 0;
    } else if (/[2-9∞iI]/.test(ch)) {
      rawRefs[i] = curStar < 0
        ? { kind: 'cone', i: coneIdx++ }
        : { kind: 'corner', s: curStar, i: cornerIdx++ };
    } else {
      return null;
    }
  }

  let s0 = typeof selStart === 'number' && Number.isFinite(selStart) ? Math.max(0, Math.min(raw.length, selStart)) : raw.length;
  let s1 = typeof selEnd === 'number' && Number.isFinite(selEnd) ? Math.max(0, Math.min(raw.length, selEnd)) : s0;
  if (s1 < s0) [s0, s1] = [s1, s0];

  let rawIdx = -1;
  if (s1 > s0) {
    const inside = [];
    for (let i = s0; i < s1; i++) if (rawRefs[i] && (i === s0 || rawRefs[i] !== rawRefs[i - 1])) inside.push(i);
    if (inside.length > 1) return null;
    if (inside.length === 1) rawIdx = inside[0];
  }
  if (rawIdx < 0) {
    if (s0 > 0 && rawRefs[s0 - 1]) rawIdx = s0 - 1;
    else if (s0 < raw.length && rawRefs[s0]) rawIdx = s0;
    else {
      for (let i = s0 - 1; i >= 0; i--) {
        if (rawRefs[i]) { rawIdx = i; break; }
      }
      if (rawIdx < 0) {
        for (let i = s0; i < raw.length; i++) {
          if (rawRefs[i]) { rawIdx = i; break; }
        }
      }
    }
  }
  if (rawIdx < 0 || !rawRefs[rawIdx]) return null;

  let ref = rawRefs[rawIdx];
  if (oCount > 0 && xCount > 0) {
    if (ref.kind === 'o') ref = { kind: 'x', i: Math.min(sig.x - 1, 2 * ref.i) };
    else if (ref.kind === 'x') ref = { kind: 'x', i: Math.min(sig.x - 1, 2 * oCount + ref.i) };
  }
  const idx = tokenAt(tokens, ref);
  return idx >= 0 ? idx : null;
}

export { textOf };
