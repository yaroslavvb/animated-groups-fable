// rps-census.mjs — the cyclic order of the three partition colours on EVERY sphere with four point features the
// page reads (orders 2..9 and i for a cusp, as multisets: 495), over the (Length, Twist) plane of one cut.
//
// For each surface and each state: the classes in sight by the page's rule (up to 1.9 times the shortest), their
// types (the page's partOf / rankOf, fed as page.js feeds them: pattern.js scene), and the least clearance
//     rho = 2A / (w_a s_a + w_b s_b + w_c s_c)
// over the triangles of three lines of three different types (A the area, s the sides, w the bands' half-widths):
// rho <= 1 iff the three bands have a point in common; rho = 0 iff the three lines pass through one point.
// Also "wide": the same with every band at the page's full half-width 0.055.
//
//   node rps-census.mjs worker <nLen> <nTw> <sig> <sig> ...     one JSON line a surface
//   node rps-census.mjs all [workers] [nLen] [nTw]              every multiset, in parallel -> rps-census.jsonl
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
// (copy in orbifold-weaves-in-depth/research: the repo is the one this file sits in, four folders up; was a fixed path)
const REPO = process.env.AGF_REPO || path.resolve(import.meta.dirname, '../../../..');
const FN = path.join(REPO, 'standalone/fenchel-nielsen/src');

async function worker(nL, nT, sigs) {
  const { weave, linesOf, bandOf } = await import(path.join(FN, 'weave.js'));
  const { partOf, rankOf } = await import(path.join(FN, 'weaving.js'));
  const { makeModel, parseSignature, featuresOf, piecesOf, doCut, setTw, setLen, refresh, encode } = await import(path.join(FN, 'model.js'));
  const { scene } = await import(path.join(FN, 'pattern.js'));
  const { mdot, mcross } = await import(path.join(FN, 'hyp.js'));
  const side = (n, v) => n[0] * v[0] + n[1] * v[1] - n[2] * v[2];
  const dist = (u, v) => Math.acosh(Math.max(1, u[2] * v[2] - u[0] * v[0] - u[1] * v[1]));
  const meet = (a, b) => {
    const c = mdot(a, b); if (!(Math.abs(c) < 1 - 1e-12)) return null;
    const q = mcross(a, b), s = q[2] * q[2] - q[0] * q[0] - q[1] * q[1]; if (!(s > 0)) return null;
    const k = (q[2] < 0 ? -1 : 1) / Math.sqrt(s); return [q[0] * k, q[1] * k, q[2] * k];
  };
  const R = 3.0, Rx = 1.7, near = 1.2, W0 = 0.055, zx = Math.cosh(Rx), L0 = 0.7, L1 = 6.5;
  for (const sig of sigs) {
    const out = { sig, grid: [nL, nT], states: 0, three: 0, withTri: 0, over: 0, overWide: 0, minRho: null, minWide: null, at: null, atWide: null, failed: 0, err: null };
    try {
      const p = parseSignature(sig); if (p.error !== undefined) throw new Error(p.error);
      const m = makeModel(p);
      if (m.kind !== 'H') throw new Error('not hyperbolic');
      for (let k = 0; k < 8; k++) { const open = piecesOf(m).find((q) => q.ends.length >= 4); if (!open) break; doCut(m, open.ends[0], open.ends[1]); }
      const id = Object.entries(m.st.cuts).filter(([, c]) => c.arc === undefined).map(([i]) => i)[0];
      const feats = featuresOf(m), pointy = feats.filter((x) => x.kind === 'cone' || x.kind === 'cusp'), pointAt = new Map(pointy.map((x, j) => [x.i, j])), nF = pointAt.size;
      for (let i = 0; i <= nL; i++) {
        const len = L0 * Math.pow(L1 / L0, i / nL);
        let prev = null;
        for (let j = 0; j <= nT; j++) {
          const tw = -0.5 + j / nT;
          try {
            setLen(m, id, len, true); setTw(m, id, tw, true); refresh(m);
            const W = weave(m, prev, { W0 }); prev = W;
            const raw = scene(m, R + 0.5), lines = linesOf(m, W, raw.tiles, R).filter((l) => bandOf(W, l.k).half > 0);
            const lim = Math.cosh(R - 0.05), pts = [];
            for (const c of raw.cones) { const q = pointAt.get(c.f); if (q !== undefined && c.p[2] < lim) pts.push({ f: q, p: c.p }); }
            for (const c of raw.cusps || []) { const q = pointAt.get(c.f); if (q !== undefined && c.p[2] < lim) pts.push({ f: q, p: c.p }); }
            const type = new Map(), half = new Map();
            for (const k of new Set(lines.map((l) => l.k))) { const part = partOf(lines, k, pts, nF); type.set(k, part && part.sep ? rankOf(part, nF) : null); half.set(k, bandOf(W, k).half); }
            const by = [[], [], []];
            for (const l of lines) { const t = type.get(l.k); if (t === 0 || t === 1 || t === 2) by[t].push(l); }
            out.states++;
            if (by[0].length && by[1].length && by[2].length) out.three++;
            let worst = Infinity, wide = Infinity, tri = false, wAt = null, wideAt = null;
            for (const a of by[0]) for (const b of by[1]) {
              const pab = meet(a.n, b.n); if (!pab || pab[2] > zx) continue;
              for (const c of by[2]) {
                if (Math.abs(side(c.n, pab)) > Math.sinh(near)) continue;
                const pac = meet(a.n, c.n), pbc = meet(b.n, c.n); if (!pac || !pbc) continue;
                const sc = dist(pac, pbc), sa = dist(pab, pac), sb = dist(pab, pbc); if (Math.max(sa, sb, sc) > near) continue;
                const sp = (sa + sb + sc) / 2, A = Math.sqrt(Math.max(0, sp * (sp - sa) * (sp - sb) * (sp - sc)));
                const wa = half.get(a.k), wb = half.get(b.k), wc = half.get(c.k), rho = 2 * A / (wa * sa + wb * sb + wc * sc), rw = 2 * A / (W0 * (sa + sb + sc));
                tri = true;
                if (rho < worst) { worst = rho; wAt = { sides: [sa, sb, sc].map((x) => +x.toFixed(4)), w: [wa, wb, wc].map((x) => +x.toFixed(4)), lens: [a.k, b.k, c.k].map((k) => +W.classes[k].len.toFixed(3)) }; }
                if (rw < wide) { wide = rw; wideAt = { sides: [sa, sb, sc].map((x) => +x.toFixed(4)), lens: [a.k, b.k, c.k].map((k) => +W.classes[k].len.toFixed(3)) }; }
              }
            }
            if (!tri) continue;
            out.withTri++;
            if (worst <= 1) out.over++;
            if (wide <= 1) out.overWide++;
            if (out.minRho === null || worst < out.minRho) { out.minRho = +worst.toFixed(4); out.at = { len: +len.toFixed(4), tw: +tw.toFixed(4), ...wAt, state: encode(m) }; }
            if (out.minWide === null || wide < out.minWide) { out.minWide = +wide.toFixed(4); out.atWide = { len: +len.toFixed(4), tw: +tw.toFixed(4), ...wideAt, state: encode(m) }; }
          } catch (e) { out.failed++; prev = null; if (!out.err) out.err = String(e.message).slice(0, 160); }
        }
      }
    } catch (e) { out.err = String(e.message).slice(0, 160); }
    process.stdout.write(JSON.stringify(out) + '\n');
  }
}

async function all(workers, nL, nT) {
  const ord = ['2', '3', '4', '5', '6', '7', '8', '9', 'i'], sigs = [];
  for (let a = 0; a < 9; a++) for (let b = a; b < 9; b++) for (let c = b; c < 9; c++) for (let d = c; d < 9; d++) { const s = ord[a] + ord[b] + ord[c] + ord[d]; if (s !== '2222') sigs.push(s); }
  const chunks = Array.from({ length: workers }, () => []);
  sigs.forEach((s, i) => chunks[i % workers].push(s));
  const file = path.join(HERE, 'rps-census.jsonl'), outS = fs.createWriteStream(file);
  const t0 = Date.now();
  await Promise.all(chunks.map((ch) => new Promise((res) => {
    const pr = spawn(process.execPath, [fileURLToPath(import.meta.url), 'worker', String(nL), String(nT), ...ch], { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
    pr.stdout.on('data', (d) => outS.write(d));
    pr.on('close', res);
  })));
  outS.end();
  await new Promise((r) => outS.on('finish', r));
  const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  console.log(`${rows.length} of ${sigs.length} surfaces in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${file}`);
  const twos = (s) => s.split('').filter((c) => c === '2').length;
  for (let n = 0; n <= 3; n++) {
    const r = rows.filter((x) => twos(x.sig) === n && x.minRho !== null), e = rows.filter((x) => twos(x.sig) === n && x.minRho === null);
    if (!r.length) { console.log(`cone points of order 2: ${n}: none measured (${e.length} without a triangle of three colours)`); continue; }
    r.sort((x, y) => x.minRho - y.minRho);
    console.log(`cone points of order 2: ${n}: ${r.length} surfaces; least rho from ${r[0].minRho} (${r[0].sig}) to ${r[r.length - 1].minRho} (${r[r.length - 1].sig}); with an overlap at some state ${r.filter((x) => x.over > 0).length}; at full width ${r.filter((x) => x.overWide > 0).length}; without a triangle ${e.length}; errors ${rows.filter((x) => twos(x.sig) === n && x.err).length}`);
  }
}

const mode = process.argv[2];
if (mode === 'worker') await worker(Number(process.argv[3]), Number(process.argv[4]), process.argv.slice(5));
else if (mode === 'all') await all(Number(process.argv[3] || 8), Number(process.argv[4] || 60), Number(process.argv[5] || 50));
else console.log('usage: node rps-census.mjs all [workers] [nLen] [nTw]');
