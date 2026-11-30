// probe-lift-breaks.mjs — a held chain's curves, followed in the pattern of another state: is each one unbroken?
// The longest step of each lifted curve (a break shows as a step far longer than the rest), over Lengths and Twists.
//   node dev/solid/probe-lift-breaks.mjs [3333] [--linked] [--verbose]
import { stateFor, turnTwist, withNumbers, cardsOf } from '../../src/state.js';
import { fixedChain, liftChain } from '../../src/fixed.js';
import { smoothOf } from '../../src/smooth.js';
import { createLift } from '../../src/spherelift.js';
const sig = process.argv[2] && /^\d{4}$/.test(process.argv[2]) ? process.argv[2] : '3333', link = process.argv.includes('--linked'), verbose = process.argv.includes('--verbose');
const dH = (a, b) => 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4));
const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
let bad = 0, all = 0;
for (const L of sig === '2222' ? [0.7, 1, 1.5] : [1.2, 2.0, 2.634, 3.4, 4.6, 6]) {
  for (const tw0 of [0.1, -0.2]) {
    let st0 = withNumbers(stateFor(sig), { L });
    st0 = turnTwist(st0, tw0);
    const held = fixedChain(st0, cardsOf(st0).find((c) => c.active), { link });
    const row = [];
    for (const by of [0, 0.1, 0.3, 0.5, 0.8]) {
      const st = turnTwist(st0, by), card = cardsOf(st).find((c) => c.active);
      const M = smoothOf(st, card, { radius: 1 }), d = M.kind === 'E' ? dE : dH;
      const Lf = createLift(M.mesh(), M.kind, M.jumps);
      let worst = 0, where = null;
      for (const c of held.curves) {
        // (what is drawn: the curve sheet by sheet; --path: the one unbroken path instead)
        const runs = process.argv.includes('--path') ? [Lf.path(c.pts)] : Lf.pieces(c.pts);
        let longest = 0, at = -1, sum = 0, count = 0;
        for (const path of runs) for (let i = 1; i < path.length; i++) { const s = d(path[i], path[i - 1]); sum += s; count++; if (s > longest) { longest = s; at = i; } }
        const mean = sum / Math.max(1, count), ratio = longest / mean;
        if (ratio > worst) { worst = ratio; where = { kind: c.kind, f: c.f, at, pieces: runs.length, longest: +longest.toFixed(3), mean: +mean.toFixed(4), stats: { ...Lf.stats } }; }
      }
      all++;
      if (worst > 12) bad++;
      row.push(`${by}: ${worst.toFixed(1)}${worst > 12 ? ' !' : ''}`);
      if (verbose && where && where.longest > 0.45) console.log('   L', L, 'held', tw0, 'turned', by, JSON.stringify(where));
    }
    console.log(sig, 'L', L, 'held at', tw0, '| longest step / mean, by Twist turned:', row.join('  '));
  }
}
console.log(bad, 'of', all, 'states have a curve with a step more than 12 times its mean');
