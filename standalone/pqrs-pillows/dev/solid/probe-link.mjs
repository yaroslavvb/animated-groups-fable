// node dev/solid/probe-link.mjs [k ...] : the interlinked chainmail in numbers. For each orbifold, over the Lengths of
// its slider and all the way round a Twist at each: is a pillow FREE to be linked (chainmail.js freeToLink: the same
// answer at every Twist), and where it is, are its two collars linked at every Twist (they cross twice)?
import { chainmailOf } from '../../src/chainmail.js';
import * as S from '../../src/state.js';
const sigs = process.argv.slice(2).filter((a) => /^[2-9]{4}$/.test(a));
const reachArg = process.argv.slice(2).find((a) => /^1\.\d+$/.test(a)), link = reachArg ? Number(reachArg) : true;          // (a number: another reach toward the mate)
for (const k of sigs.length ? sigs : ['3333', '2345', '2223', '2222', '4444', '2229']) {
  const base = S.stateFor(k), [lo, hi] = S.cardsOf(base)[0].lRange;
  let n = 0, broken = 0, flips = 0, worst = '', ms = 0;
  const freeTo = [0, 0];
  for (let li = 0; li <= 24; li++) {
    const L = lo + (li / 24) * (hi - lo);
    let st = S.withNumbers(base, { L }, { lRange: [lo, hi] }), first = null;
    for (let i = 0; i < 32; i++) {
      st = S.turnTwist(st, 1 / 32);
      const t0 = performance.now(), C = chainmailOf(st, { link });
      ms += performance.now() - t0; n++;
      const free = C.link.pairs.map((p) => p.free), ok = C.link.pairs.map((p) => p.ok);
      if (!first) first = free; else if (free.join() !== first.join()) flips++;
      C.link.pairs.forEach((p) => { if (p.free && !p.ok) { broken++; worst = `${k} L ${st.L.toFixed(3)} tw ${st.tw.toFixed(3)}: ${'PQRS'[p.x]}${'PQRS'[p.y]} free but not linked`; } });
    }
    first.forEach((f, i) => { if (f) freeTo[i] = Math.max(freeTo[i], L); });
  }
  console.log(`${k} (opens at L ${base.L.toFixed(2)}, slider ${lo.toFixed(2)} to ${hi.toFixed(2)}): ${n} states; free to link up to L ${freeTo.map((x) => x.toFixed(2)).join(' and ')}; ${broken} free but not linked${worst ? ' (' + worst + ')' : ''}; the answer changed with the Twist ${flips} times; ${(ms / n).toFixed(1)} ms a state`);
}
