// fulltwist_mirrors.mjs — fulltwist.mjs with its output in data/fulltwist_mirrors.jsonl (the surfaces with mirrors, kept apart from the main set) — a full Twist of one cut: the surface comes back, its closed geodesics carried round the cut. Does a
// band keep its colour? Every class in sight is followed by its word through 0 ... 1 turn of the cut (weave(model,
// prev): the page's own way of keeping a band while a slider moves); at the end the same surface is searched afresh,
// each followed class is found among the fresh ones by its line, and what the page's rule says of the fresh class is
// set against what it said of the followed one at the start: the colour, and the finer things (colourlab fineType:
// the sides of every feature; how often it crosses each waist).
//
//   node fulltwist.mjs <signature> [seed] [steps] [cut]      appends lines of JSON to data/fulltwist.jsonl
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { picture, modelOf, shake, refresh, stabiliserOf, fineType, nameOf, alongWaists, kindOf, apply } from './colourlab.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sig = process.argv[2] || '3333', seed = Number(process.argv[3] || 1), steps = Number(process.argv[4] || 24), CUT = Number(process.argv[5] || 3.4), FAR = Number(process.argv[6] || 5.5);
const weaveOpts = { W0: 0.055, CUT, FADE0: CUT - 0.5 }, R = 4.6;
const fresh = () => { const m = modelOf(sig); shake(m, seed); return m; };
const m0 = fresh();
const cuts = Object.entries(m0.st.cuts).filter(([, q]) => q.arc === undefined && q.mir === undefined && !q.open && q.crown === undefined).map(([id, q]) => ({ id, waist: q.o !== undefined }));
const describe = (P) => { const st = P.classes.map((c) => stabiliserOf(P, c.k)); return new Map(P.classes.map((c, i) => [c.key, { k: c.k, len: c.len, colour: c.colour, rule: c.rule, through: c.through, fine: fineType(P, c, st[i]).key, waists: alongWaists(P, c, st[i]) }])); };
const bag = (P) => P.classes.map((c) => c.len.toFixed(5) + ' ' + nameOf(c.colour)).sort().join('|');
fs.mkdirSync(path.join(HERE, 'data'), { recursive: true });
for (const cut of cuts) {
  const t0 = Date.now(), m = fresh(), tw0 = m.st.cuts[cut.id].tw || 0;
  let P = picture(m, { R, weaveOpts });
  const start = describe(P), bag0 = bag(P), lmin0 = P.W.lmin;
  let lost = 0, colourMoved = 0;
  const lens = new Map([...start].map(([key, d]) => [key, [d.len]]));
  for (let j = 1; j <= steps; j++) {
    m.st.cuts[cut.id].tw = tw0 + j / steps; refresh(m);
    P = picture(m, { R, weaveOpts, prev: P.W });
    for (const c of P.W.classes) if (lens.has(c.key)) lens.get(c.key).push(c.len);
    // (the colour the page's rule gives the followed class at every step, where it is in sight)
    for (const c of P.classes) { const s = start.get(c.key); if (s && c.colour !== s.colour) colourMoved++; }
  }
  // the same surface, searched afresh
  // (searched twice: as far as at the start, to set the two pictures side by side; and farther, to find the followed classes
  //  that the Twist has made long)
  const F0 = picture(m, { R, weaveOpts }), bag1 = bag(F0);
  const F = picture(m, { R, weaveOpts: { W0: 0.055, CUT: FAR, FADE0: FAR - 0.5, LMAX: 13.5 } }), end = describe(F), byK = new Map(F.classes.map((c) => [c.k, c]));
  let followed = 0, found = 0, sameColour = 0, sameFine = 0, moved = 0, sameThrough = 0, sameWaists = 0;
  const changes = [], lostLens = [];
  for (const [key, s] of start) {
    followed++;
    // the followed class's line, from its own motion (c.n, in the frame at the centre of a tile of its base kind), in
    // the picture: the copy that passes nearest the middle
    const c = P.W.classes.find((x) => x.key === key);
    let j = -1, best = null;
    if (c && c.n && c.base) {
      const kind = kindOf(m, c.base.y, c.base.par);
      for (const t of P.raw.tiles) { if (t.y !== c.base.y || kindOf(m, t.y, t.par) !== kind) continue; const n = apply(t.Mc, c.n); if (!best || Math.abs(n[2]) < Math.abs(best[2])) best = n; }
      if (best) j = F.index.find(best);
    }
    if (j < 0) { lost++; if (c) lostLens.push(+c.len.toFixed(3)); continue; }
    const f = j >= 0 ? byK.get(F.lines[j].k) : null;
    if (!f) { lost++; continue; }
    found++;
    const e = end.get(f.key);
    if (e.colour === s.colour) sameColour++; else changes.push({ from: nameOf(s.colour), to: nameOf(e.colour), fineFrom: s.fine, fineTo: e.fine });
    if (e.fine === s.fine) sameFine++; else if (changes.length < 12) changes.push({ fineFrom: s.fine, fineTo: e.fine, colour: nameOf(s.colour) });
    if (e.through === s.through) sameThrough++;
    if (JSON.stringify(e.waists) === JSON.stringify(s.waists)) sameWaists++;
    if (Math.abs(e.len - s.len) > 1e-6) moved++;
  }
  const out = { sig, seed, cut: cut.id, waist: cut.waist, steps, CUT, followed, found, lost, sameColour, sameFine, sameThrough, sameWaists, becameAnotherGeodesic: moved, colourMovedOnTheWay: colourMoved, sameSurface: Math.abs(F0.W.lmin - lmin0) < 1e-7, sameBag: bag0 === bag1, classesAtStart: start.size, classesAtEnd: F0.classes.length, classesSearchedFar: end.size, changes: changes.slice(0, 8), lostLengths: lostLens, farthestSearched: +(FAR * F0.W.lmin).toFixed(3), ms: Date.now() - t0 };
  fs.appendFileSync(path.join(HERE, 'data', 'fulltwist_mirrors.jsonl'), JSON.stringify(out) + '\n');
  console.log(`${sig} seed ${seed}, a full Twist of cut ${cut.id}${cut.waist ? ' (a waist)' : ''}: ${followed} classes followed, ${found} found again afresh (${lost} not: lengths ${lostLens.join(' ')}; searched to ${Math.min(13.5, FAR * F0.W.lmin).toFixed(2)}), ${moved} of them now another geodesic; colour kept ${sameColour} of ${found}; finer type kept ${sameFine}; handles run through kept ${sameThrough}; crossings of each waist kept ${sameWaists}; colour changed on the way ${colourMoved}; same surface ${out.sameSurface}, same lengths and colours in sight ${out.sameBag} (${start.size} / ${F0.classes.length} classes; ${end.size} in the far search); ${out.ms} ms`);
  for (const ch of out.changes.slice(0, 4)) console.log('    ', JSON.stringify(ch));
}
