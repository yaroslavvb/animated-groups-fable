// support.js — what the tests share: a seeded random source and random shapes.
import { defaultState, LEN_MIN } from '../src/tree.js';

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export const SIGS = [[3, 3, 3, 3], [2, 2, 2, 3], [2, 3, 4, 5], [2, 2, 3, 3], [2, 2, 2, 2, 2], [2, 3, 2, 3, 2], [3, 3, 3, 3, 3], [2, 2, 2, 2, 2, 2], [2, 3, 4, 5, 6, 7], [4, 2, 2, 2, 3, 2, 5]];

/** The default shape of a signature with every length and twist moved at random (moderately). */
export function randomState(orders, R, { spread = 1 } = {}) {
  const st = defaultState(orders);
  for (const c of Object.keys(st.cuts)) {
    st.cuts[c].len = Math.max(LEN_MIN + 0.3, st.cuts[c].len * (1 + spread * (R() - 0.5) * 0.9));
    st.cuts[c].tw = spread * (R() - 0.5) * 0.98;
  }
  return st;
}

/** A random tree of pants on the cone points `orders` (any shape, any order of ends), with random lengths and twists. */
export function randomTree(orders, R, { lenLo = 0.8, lenHi = 4.5 } = {}) {
  const n = orders.length, st = { orders: orders.slice(), pants: [], cuts: {}, root: 0, view: [1, 0, 0, 0, 1, 0, 0, 0, 1], nextCut: 1, born: 0 };
  // grow: start with all cone points as loose ends; join two loose ends into a pair of pants with a new cut, until three are left
  let loose = orders.map((_, f) => ({ f }));
  const take = () => loose.splice(Math.floor(R() * loose.length), 1)[0];
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  while (loose.length > 3) {
    const a = take(), b = take();
    if (a.f !== undefined && b.f !== undefined && orders[a.f] === 2 && orders[b.f] === 2 && loose.length === 2 && loose.every((e) => e.f !== undefined && orders[e.f] === 2)) { loose.push(a, b); continue; }
    const id = st.nextCut++;
    st.cuts[id] = { len: lenLo + (lenHi - lenLo) * R(), tw: R() - 0.5, vis: 0 };
    st.pants.push(shuffle([a, b, { c: id }]));
    loose.push({ c: id });
  }
  st.pants.push(shuffle(loose.slice()));
  return st;
}
