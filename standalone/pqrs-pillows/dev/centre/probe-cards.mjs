// probe-cards.mjs — a state's three cards as the pane draws them: seals and loop, in the engine's frame.
//   node dev/centre/probe-cards.mjs [2222] [tw]
import { stateFor, withNumbers, cardsOf } from '../../src/state.js';
import { buildPatternModel } from '../../../two-features-two-handles/src/handles.js';
const sig = process.argv[2] || '2222', tw = Number(process.argv[3] || 0.1);
const st = withNumbers(stateFor(sig), { tw }), m = buildPatternModel(st, {});
const f = (p) => `(${p.slice(0, p.length > 2 ? 3 : 2).map((x) => x.toFixed(3))})`;
console.log('state', sig, 'L', st.L, 'tw', st.tw, 'perm', st.perm, 'kind', m.D.G.kind, 'model keys', Object.keys(m).join(','));
console.log('tile corners', m.D.verts.map(f).join(' '), '| middle', f(m.D.at), '| maps', m.A.maps.length);
for (const card of cardsOf(st)) console.log('card', card.key, card.active ? 'ACTIVE' : '', 'onTree', !!card.onTree, 'seg', card.seg ? card.seg.map(f).join('–') : null, 'seals', (card.seals || []).map((s) => s.map(f).join('–')).join(' ; '));
console.log('model.home', (m.home || []).map(f).join(' '), '| activeCut', m.activeCut ? m.activeCut.map(f).join('–') : null, '| cutPeriod', m.cutPeriod, '| center', m.center ? f(m.center) : null);
{
  // how far the tile's middle (where the view opens) lies from the cut's loop, and on which side
  const G = m.D.G, a = m.activeCut[0], b = m.activeCut[1];
  console.log('middle to the loop:', G.lineDist ? G.lineDist(m.D.at, a, b).toExponential(3) : 'no lineDist', '| center to the loop:', G.lineDist && m.center ? G.lineDist(m.center, a, b).toExponential(3) : '', '| G keys', Object.keys(G).join(','));
}
