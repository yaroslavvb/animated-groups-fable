// f22.mjs — referee check: what the page's weave finds on 22f (and 23f, 222f for comparison) at the default state:
// the address, the cuts, and the classes of weave.js with simple: true and simple: false. Page modules at the
// worktree (80d2ecee), read only. Prints only. Run: node f22.mjs
import path from 'node:path';
// (copy in orbifold-weaves-in-depth/research: the page's modules of the repo this file sits in; was a fixed path)
const FN = path.resolve(import.meta.dirname, '../../../fenchel-nielsen/src');
const { weave, bandOf } = await import(FN + '/weave.js');
const { decode, encode, featuresOf } = await import(FN + '/model.js');
for (const sig of ['22f', '23f', '222f', '237', '23i']) {
  const m = decode('k=' + sig);
  console.log('==', sig, encode(m), 'kind', m.kind, 'cuts', JSON.stringify(m.st.cuts), 'features', featuresOf(m).map((x) => x.name + ':' + x.kind).join(' '));
  for (const [name, o] of [['simple', { W0: 0.055 }], ['loose 1.4', { W0: 0.055, simple: false, CUT: 1.4, FADE0: 1.15 }], ['wide 2.2', { W0: 0.055, simple: false, CUT: 2.2, FADE0: 2.1 }]]) {
    const W = weave(m, null, o);
    const lens = W.classes.slice(0, 8).map((c, k) => (+c.len.toFixed(4)) + (c.simple ? 's' : 'x') + (bandOf(W, k).half > 0 ? '*' : ''));
    console.log('  ', name, '| lmin', W.lmin && +W.lmin.toFixed(5), 'kept', W.classes.length, 'capped', W.capped, 'cut', W.cut && +W.cut.toFixed(3), '| first lengths (s simple, x not; * with a width):', lens.join(' '));
  }
}
