// the forward end of every over-piece against every collar of its mate's name: how near does it end?
import { chainmailOf } from '../../src/chainmail.js';
import * as S from '../../src/state.js';
const app = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const d = (a, b) => 2 * Math.asinh(Math.sqrt(Math.max(0, (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2) / 4));
const mid = (a, b) => { const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, z = (a[2] + b[2]) / 2, k = 1 / Math.sqrt(z * z - x * x - y * y); return [x * k, y * k, z * k]; };
const off = (p, ring) => { let best = Infinity; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; best = Math.min(best, d(p, a), d(p, mid(a, b))); } return best; };
const states = [['#k=2223&m=0132&l=1.925&tw=0.29', S.fromHash('#k=2223&m=0132&l=1.925&tw=0.29').state], ['2223 L 1.975 tw 0.4375', S.withNumbers(S.withNumbers(S.stateFor('2223'), { tw: 0.4375 }), { L: 1.975 })]];
for (const [name, st] of states) {
  const C = chainmailOf(st, { link: true });
  for (const pr of C.link.pairs) {
    const y = C.cones[pr.y], x = C.cones[pr.x];
    const rings = C.copies(y.centre, y.reach + x.reach + 0.4).filter((cp) => cp.f === pr.x).map((cp) => ({ centre: app(cp.M, x.centre), ring: x.fine.map((p) => app(cp.M, p)) }));
    console.log(`${name} ${'PQRS'[pr.x]}${'PQRS'[pr.y]}: ok ${pr.ok} clean ${pr.clean} walked fwd ${JSON.stringify(pr.walked && pr.walked[0])}; ${rings.length} collars of ${'PQRS'[pr.x]} within ${(y.reach + x.reach + 0.4).toFixed(2)} (reach ${y.reach.toFixed(2)} + ${x.reach.toFixed(2)})`);
    y.over.forEach((piece, k) => {
      const end = piece.body[piece.body.length - 1], tip = y.tips && k === 0 ? y.tips[0] : null;
      const list = rings.map((r) => ({ far: d(r.centre, y.centre), mate: d(r.centre, piece.centre) < 1e-6, end: off(end, r.ring), tip: tip ? off(tip, r.ring) : NaN })).sort((a, b) => a.end - b.end).slice(0, 4);
      console.log(`    piece ${k}: ` + list.map((l) => `${l.mate ? 'MATE' : 'other'} at ${l.far.toFixed(2)}: end ${l.end.toFixed(3)}${tip ? ' tip ' + l.tip.toFixed(3) : ''}`).join('; '));
    });
  }
}
