import { smoothOf } from '../../src/smooth.js';
import * as S from '../../src/state.js';
const at = (arr, i) => [arr[3 * i], arr[3 * i + 1], arr[3 * i + 2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
for (const k of ['3333', '2345', '2222', '4444']) for (const tw of [0.11, 0.13, 0.37]) {
  const st = S.withNumbers(S.stateFor(k), { tw }), cards = S.cardsOf(st), cut = cards.find((c) => c.active), M = smoothOf(st, cut, { radius: 1 });
  const loop = M.trace(cut.seg[0], cut.seg[1], 24);
  let zmax = 0;
  for (let i = 0; i < loop.length; i += 3) zmax = Math.max(zmax, Math.abs(loop[i + 2]));
  const fermi = [cut.seg[0], cut.seg[1]].map((p) => { let Y = M.chart.G.norm ? M.chart.G.norm(M.chart.toChart.length ? [0,0,0].map((_, r) => M.chart.toChart[3*r]*p[0]+M.chart.toChart[3*r+1]*p[1]+M.chart.toChart[3*r+2]*p[2]) : p) : p; return M.chart.G.fermi(Y).map((x) => x.toFixed(4)); });
  let line = `${k} tw ${tw}: cut ${cut.key} onTree ${cut.onTree} loop max |z| ${zmax.toFixed(4)} seg ends in the chart (s, th): ${JSON.stringify(fermi)} cuff ${M.cuff.toFixed(4)}`;
  for (const card of cards) {
    if (card.active || !card.seg) continue;
    const pts = M.trace(card.seg[0], card.seg[1], 48), n = pts.length / 3;
    let sharp = 0, sharpFar = 0, where = null;
    for (let i = 1; i + 1 < n; i++) {
      const a = at(pts, i - 1), b = at(pts, i), c = at(pts, i + 1), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]], lu = Math.hypot(...u), lv = Math.hypot(...v);
      if (lu < 1e-4 || lv < 1e-4) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (lu * lv))));
      const near = Math.min(...M.cones.map((cn) => Math.hypot(b[0] - cn.p[0], b[1] - cn.p[1], b[2] - cn.p[2])));
      if (ang > sharp) { sharp = ang; where = near; }
      if (near > 0.3) sharpFar = Math.max(sharpFar, ang);
    }
    line += `\n     ${card.key}: ${n} pts, sharpest ${sharp.toFixed(3)} rad (${where.toFixed(2)} from a cone point); away from cone points ${sharpFar.toFixed(3)}`;
  }
  console.log(line);
}
