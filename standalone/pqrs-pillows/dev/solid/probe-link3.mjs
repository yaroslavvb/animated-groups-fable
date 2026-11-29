// node dev/solid/probe-link3.mjs [reach] [k ...] : for each orbifold and each pillow of its opening cut, the longest
// Length at which the pillow's two collars stay linked ALL THE WAY ROUND a Twist (16 Twists tried), and what the
// pillow looks like there: the seal, the heights.
import { chainmailOf } from '../../src/chainmail.js';
import * as S from '../../src/state.js';
import { hgt } from '../../../two-features-two-handles/src/handles.js';
const reach = Number(process.argv[2]) > 1 ? Number(process.argv[2]) : 1.4;
const sigs = process.argv.slice(3).filter((a) => /^[2-9]{4}$/.test(a));
const TW = Array.from({ length: 16 }, (_, i) => -0.5 + (i + 0.5) / 16);
function linkedAll(base, L) {
  const st0 = S.withNumbers(base, { L }, { lRange: [0.05, 16] });
  const ok = [true, true];
  for (const tw of TW) {
    let C;
    try { C = chainmailOf(S.withNumbers(st0, { tw }), { link: reach }); } catch (e) { return [false, false]; }
    for (const pr of C.link.pairs) { const first = pr.x === Math.min(st0.perm[0], st0.perm[1]); if (!pr.ok) ok[first ? 0 : 1] = false; }
    if (!ok[0] && !ok[1]) break;
  }
  return ok;
}
for (const k of sigs.length ? sigs : ['3333', '2345', '2223', '4444', '2229', '2346']) {
  const base = S.stateFor(k), o = base.orders;
  const out = [];
  for (const which of [0, 1]) {
    let lo = 0.6, hi = 9;
    if (!linkedAll(base, lo)[which]) { out.push(`pillow ${which}: not linked even at ${lo}`); continue; }
    if (linkedAll(base, hi)[which]) { out.push(`pillow ${which}: linked up to ${hi}`); continue; }
    for (let it = 0; it < 9; it++) { const mid = (lo + hi) / 2; if (linkedAll(base, mid)[which]) lo = mid; else hi = mid; }
    const [p, q, r, s] = which === 0 ? o : [o[2], o[3], o[0], o[1]], L = lo, c = L / 2;
    const hA = hgt(p, q, L), hB = hgt(q, p, L), hC = hgt(r, s, L), hD = hgt(s, r, L);
    const coshS = Math.cosh(hA) * Math.cosh(hB) * Math.cosh(c) - Math.sinh(hA) * Math.sinh(hB), seal = Math.acosh(coshS);
    out.push(`pillow ${which} (${p},${q}): linked up to L ${L.toFixed(2)}; there seal ${seal.toFixed(2)}, heights ${hA.toFixed(2)} ${hB.toFixed(2)}, far heights ${hC.toFixed(2)} ${hD.toFixed(2)}; seal/2 over (least own + least far height) ${(seal / 2 / (Math.min(hA, hB) + Math.min(hC, hD))).toFixed(2)}`);
  }
  console.log(`${k} (reach ${reach}, opening L ${base.L.toFixed(2)}): ${out.join(' | ')}`);
}
