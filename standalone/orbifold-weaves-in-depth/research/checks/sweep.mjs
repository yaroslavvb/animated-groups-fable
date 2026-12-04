// sweep.mjs — from data/facts/today.json (read only): the eight sweeps' totals (one colour, no band, one colour at the
// two shortest Lengths) and the states with no band (Length, Twist, lmin), as the section "The weave today" cites them.
// Run: node sweep.mjs
import { readFileSync } from 'node:fs';
// (copy in orbifold-weaves-in-depth/research: the study's data/facts/today.json, two folders up; was a fixed path)
const T = JSON.parse(readFileSync(new URL('../../data/facts/today.json', import.meta.url), 'utf8'));
const sw = Object.values(T.sweep);
let one = 0, none = 0, short2 = 0, states = 0;
for (const s of sw) {
  one += s.oneColour; none += s.noBand; short2 += s.oneColourByLength[0] + s.oneColourByLength[1]; states += s.states;
  console.log(s.sig.padEnd(6), 'oneColour', s.oneColour, 'noBand', s.noBand, 'byLength', s.oneColourByLength.join(' '));
}
console.log('surfaces', sw.length, 'states', states, 'one colour', one, 'no band', none, 'one colour at the two shortest Lengths', short2);
const first = sw[0].stateList;
console.log('a stateList entry:', JSON.stringify(first[0]).slice(0, 600));
const lm = [];
for (const s of sw) for (const st of s.stateList) {
  const n = st.colours !== undefined ? (Array.isArray(st.colours) ? st.colours.length : st.colours) : st.nColours;
  if (st.noBand || n === 0) { lm.push(st.lmin); console.log('no band:', s.sig, JSON.stringify(st).slice(0, 300)); }
}
console.log('lmin of the no-band states', Math.min(...lm).toFixed(4), 'to', Math.max(...lm).toFixed(4));
