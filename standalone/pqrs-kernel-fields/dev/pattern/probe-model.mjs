import { buildPatternModel } from '../../../two-features-two-handles/src/handles.js';
import { stateFor, cardsOf, withNumbers } from '../../../pqrs-pillows/src/state.js';
for (const sig of ['3333', '2345', '2222']) {
  const st = withNumbers(stateFor(sig), { tw: 0.13 }), m = buildPatternModel(st);
  console.log(sig, 'perm', st.perm, 'orders', st.orders, 'kind', m.D.G.kind, 'n', m.D.n, 'firstV', !!m.firstV, 'center', m.center);
  console.log('  home', m.home.map((p) => p.map((x) => +x.toFixed(4))));
  console.log('  verts', m.D.verts.map((p) => p.map((x) => +x.toFixed(4))));
  console.log('  classes', m.A.classes.map((c) => ({ id: c.id, kind: c.kind, n: c.n, verts: c.verts })), 'cls', m.A.cls);
  console.log('  keys', Object.keys(m).join(','), 'A keys', Object.keys(m.A).join(','));
  const cards = cardsOf(st);
  console.log('  seals', cards.map((c) => c.key + ' ' + JSON.stringify(c.pairs) + ' ' + c.seals.map((s) => s.map((p) => p.map((x) => +x.toFixed(3)).join(',')).join(' -> ')).join(' | ')));
}
