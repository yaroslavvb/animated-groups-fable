#!/usr/bin/env node
// steady.mjs — does the chainmail jump anywhere along a slider?
//
//   node tools/steady.mjs '<address>' [--steps 24] [--tol 0.02] [--only Twist|Length] [--print pebbles|rings|ripples]
//
// The address is what the page shows (with or without the leading #). Every Length and every Twist of every cut that
// has a card is moved over its whole run; the rim of every feature is worked out at each step (src/pattern.js, rims),
// and wherever the chainmail at the middle of a step is not the mean of its two ends (to `tol` / 2), the step is
// halved, again and again. Where a rim changes smoothly, however fast, that ends soon; across a jump it never does,
// and the jump is printed. Made for his reports of Mon 30 Nov 2026 ("the orange things just pop out of nowhere ...
// when moving handles, I need to make sure there are no abrupt changes"), which he sends as addresses.
// Half a minute for a surface with five cuts. Exits 1 if a jump was found.
// --print (or print=... in the address): the cells another print is drawn from (src/prints.js). Pebbles, rings and
// ripples are drawn from the same measurement as the chainmail, with other factors, and follow it continuously; so
// it is that measurement which is swept.
import { decode, featuresOf, cutsOf, setTw, setLen } from '../src/model.js';
import { rims, cornerFrame, OVERLAP } from '../src/pattern.js';
import { PEBBLE } from '../src/prints.js';
import { apply, mul, inv, rot } from '../src/hyp.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const args = process.argv.slice(2), opt = {};
let addr = '';
for (let i = 0; i < args.length; i++) { if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i]; else addr = args[i]; }
addr = addr.replace(/^.*#/, '');
try { addr = decodeURIComponent(addr); } catch { /* as it is */ }
const base = decode(addr);
if (!base || base.kind !== 'H' || !addr) { console.log('usage: node tools/steady.mjs \'<address of a hyperbolic surface>\' [--steps 24] [--tol 0.02] [--only Twist|Length]'); process.exit(2); }
const steps = Number(opt.steps || 24), tol = Number(opt.tol || 0.02);
const theta = (new URLSearchParams(addr).get('a') || '').split(/[,_]/).map(Number);
const printKind = opt.print || new URLSearchParams(addr).get('print') || 'chain';
const FACTORS = { chain: [undefined, {}], commas: [undefined, {}], rings: [OVERLAP, { raw: true }], pebbles: [PEBBLE, { own: PEBBLE }], ripples: [1, { own: 1, raw: true }] };
if (!FACTORS[printKind]) { console.log('no print called ' + printKind + ' (pebbles, rings, ripples)'); process.exit(2); }

/** Every rim as numbers that do not depend on how it is laid: how far it stands off, ray by ray, or at 160 places along one turn. */
function profiles(m) {
  const F = featuresOf(m), starts = Object.fromEntries(F.map((x, i) => [x.key, theta[i] || 0])), got = rims(m, starts, FACTORS[printKind][0], FACTORS[printKind][1]), out = {};
  for (const x of F) {
    const rim = got[x.key];
    if (!rim.open) { const Fi = inv(mul(cornerFrame(m.geo, x.end.f), rot(starts[x.key]))); out[x.name] = rim.pts.map((q) => Math.acosh(Math.max(1, apply(Fi, q)[2]))); continue; }
    // (a cusp: how far its rim stands off the horocycle it is measured from, at the same places along it every time)
    if (rim.cusp) { out[x.name] = rim.off.slice(); continue; }
    const len = m.st.cuts[x.cut].len, n = rim.pts.length - 1, u0 = Math.atanh(rim.pts[0][0] / rim.pts[0][2]), rs = rim.pts.map((q) => Math.asinh(q[1])), row = [];
    for (let j = 0; j < 160; j++) { let t = (((j / 160) * len - u0) / len) % 1; if (t < 0) t += 1; const i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i; row.push(rs[i] * (1 - f) + rs[i + 1] * f); }
    out[x.name] = row;
  }
  return out;
}
function apart(M, A, B = null) {
  let worst = 0, where = '';
  for (const key of Object.keys(M)) { let d = 0; for (let k = 0; k < M[key].length; k++) d = Math.max(d, Math.abs(M[key][k] - (B ? (A[key][k] + B[key][k]) / 2 : A[key][k]))); if (d > worst) { worst = d; where = key; } }
  return { d: worst, where };
}
let jumps = 0;
const cuts = cutsOf(base);
for (let i = 0; i < cuts.length; i++) {
  const c = cuts[i];
  for (const [what, set, lo, hi] of [['Twist', setTw, -0.5, 0.5], ['Length', setLen, Math.min(0.6, c.len), Math.max(7, c.len)]]) {
    if ((what === 'Twist' && c.mir !== undefined) || (opt.only && opt.only !== what)) continue;
    const shape = (v) => { const m = decode(addr); set(m, c.id, v); return profiles(m); }, found = [];
    let looked = 0, most = 0;
    const check = (va, A, vb, B, depth) => {
      const vm = (va + vb) / 2, M = shape(vm), off = apart(M, A, B);
      looked++;
      if (off.d <= tol / 2) return;
      if (vb - va < 1e-6 || depth > 24) { found.push(`at ${vm.toFixed(5)} the rim of ${off.where} jumps by ${apart(A, B).d.toFixed(3)}`); return; }
      check(va, A, vm, M, depth + 1); check(vm, M, vb, B, depth + 1);
    };
    const t0 = Date.now();
    let va = lo, A = shape(lo);
    for (let k = 1; k <= steps; k++) { const vb = lo + ((hi - lo) * k) / steps, B = shape(vb); most = Math.max(most, apart(B, A).d); check(va, A, vb, B, 0); va = vb; A = B; }
    jumps += found.length;
    console.log(`${found.length ? 'JUMP' : 'ok  '} card ${i + 1}, ${what} ${lo.toFixed(2)} .. ${hi.toFixed(2)}: ${found.length ? found.slice(0, 5).join('; ') : 'no jump'}  (a rim moves ${most.toFixed(3)} at most in a ${steps}th of the run; ${steps + 1 + looked} shapes, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
}
console.log(jumps ? `${jumps} jump${jumps > 1 ? 's' : ''}` : 'no rim jumps anywhere along any slider');
process.exit(jumps ? 1 : 0);
