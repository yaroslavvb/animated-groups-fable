// event_flip.mjs — what one triple point does to the alternating interlacing of everything in sight (Thu 3 Dec 2026).
//   node event_flip.mjs <sig> <seed> <cut> <len|tw> <x> [--d 0.002] [--R 2.5]
// The slider goes from x - d to x + d (d a share of its range) in 40 steps, the classes followed by their words so
// that every line keeps its name. Before and after: the alternating interlacing of all lines in sight, normalised at
// the nearest copy of the cone point of highest order; the triangles (three lines crossing pairwise, of three
// classes) whose determinant has changed sign. Printed: how many crossings within R have another band on top, how
// many triangles turned inside out, and whether the crossings that changed are exactly the corners of those
// triangles (three a triangle).
import { surface, Follower, triangles, meet, crosses, det3, mdot, setLen, setTw, refresh, rangeOf } from './dyn.mjs';

const args = process.argv.slice(2), opt = (name, d) => { const j = args.indexOf('--' + name); if (j < 0) return d; const v = args[j + 1]; args.splice(j, 2); return v; };
const dShare = Number(opt('d', 0.002)), R = Number(opt('R', 2.5));
const [sig, seedText, cutId, kind, xText] = args, seed = Number(seedText), x = Number(xText);
const m = surface(sig, { seed }), F = new Follower(m);
const range = kind === 'len' ? rangeOf(m) : { lo: -0.5, hi: 0.5 }, d = dShare * (range.hi - range.lo);
const orders = m.st.orders.map((o) => (o === 0 || o === Infinity || o === 'i' ? 0 : Number(o))), baseF = orders.indexOf(Math.max(...orders));
const set = (v) => { if (kind === 'len') setLen(m, cutId, v, true); else setTw(m, cutId, v, true); refresh(m); F.step(); };
const sgn = (v) => (v < 0 ? -1 : 1);
function over(all, ia, ib, p0) {
  const a = all[ia].n, b = all[ib].n, X = meet(a, b), s = sgn(det3(X, a, b));
  let c = (mdot(p0, a) < 0 ? 1 : 0) ^ (-s * mdot(p0, b) < 0 ? 1 : 0);
  for (let k = 0; k < all.length; k++) { if (k === ia || k === ib) continue; const u = mdot(X, all[k].n); if (Math.abs(u) < 1e-9) return null; if (u * mdot(p0, all[k].n) < 0) c ^= 1; }
  return c;
}
function look() {
  const sight = F.inSight(), { lines } = F.lines(sight, R + 1.2);
  F.tiles.evaluate(); F.tiles.grow(R + 1.5);
  const P = F.tiles.points(R + 1).filter((q) => q.f === baseF).sort((a, b) => a.p[2] - b.p[2]), p0 = P[0].p, z = Math.cosh(R);
  const bits = new Map(), tri = new Map();
  for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
    if (lines[a].c === lines[b].c || !crosses(lines[a].n, lines[b].n)) continue;
    if (!(meet(lines[a].n, lines[b].n)[2] <= z)) continue;
    const lo = lines[a].id < lines[b].id ? a : b, hi = lo === a ? b : a;
    bits.set(lines[lo].id + ':' + lines[hi].id, over(lines, lo, hi, p0));
  }
  for (const t of triangles(lines, R + 1.2)) {
    const ids = [lines[t.a].id, lines[t.b].id, lines[t.c].id];
    tri.set(ids.join(':'), { s: sgn(t.d), ids });
  }
  let odd = 0; for (const q of P) { let c = 0; for (const l of lines) if (mdot(q.p, l.n) * mdot(p0, l.n) < 0) c ^= 1; odd += c; }
  return { sight, bits, tri, odd, nP: P.length };
}
set(x - d);
const A = look();
for (let i = 1; i <= 40; i++) set(x - d + (2 * d * i) / 40);
const B = look();
let common = 0, changed = 0; const changedKeys = new Set();
for (const [k, v] of A.bits) { const w = B.bits.get(k); if (w === undefined || v === null || w === null) continue; common++; if (v !== w) { changed++; changedKeys.add(k); } }
let turned = 0; const corners = new Set();
for (const [k, t] of A.tri) {
  const u = B.tri.get(k); if (!u || u.s === t.s) continue;
  turned++;
  const [p, q, r] = t.ids; for (const [i, j] of [[p, q], [p, r], [q, r]]) corners.add(Math.min(i, j) + ':' + Math.max(i, j));
}
const cornersIn = [...corners].filter((k) => A.bits.has(k) && B.bits.has(k));
const same = changedKeys.size === cornersIn.length && cornersIn.every((k) => changedKeys.has(k));
console.log(`${sig} seed ${seed} ${kind === 'len' ? 'Length' : 'Twist'} ${cutId} from ${(x - d).toFixed(6)} to ${(x + d).toFixed(6)}: in sight ${A.sight.length} and ${B.sight.length} classes (the same: ${A.sight.join() === B.sight.join()}); crossings within ${R} on both sides ${common}; with another band on top after: ${changed}; triangles that turned inside out: ${turned}, their corners within ${R}: ${cornersIn.length}; the crossings that changed are exactly those corners: ${same}; copies of the base cone point of the other colour before / after: ${A.odd} / ${B.odd} of ${A.nP}`);
