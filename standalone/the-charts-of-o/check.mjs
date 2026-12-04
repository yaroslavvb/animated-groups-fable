// check.mjs — Headless Chrome verification for "The charts of o".
//
//   node standalone/the-charts-of-o/check.mjs [url]
//
// Uses Playwright from the Codex runtime or PLAYWRIGHT_MJS.

const PW = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const { chromium } = await import(PW);
const url = process.argv[2] || new URL('./index.html', import.meta.url).href;

const b = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--use-gl=angle', '--use-angle=metal'],
});
const pg = await b.newPage({ viewport: { width: 1280, height: 900 } });
const errs = [];
pg.on('pageerror', (e) => errs.push(String(e)));
pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });

await pg.goto(url, { waitUntil: 'networkidle' });
await pg.waitForTimeout(300);

let fails = 0;
const ok = (name, cond, extra = '') => {
  if (!cond) fails++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
};
const until = async (fn, ms = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await fn()) return true;
    await pg.waitForTimeout(50);
  }
  return false;
};

// 1. Mathematical invariants
const mathRes = await pg.evaluate(() => {
  const c = window.__charts;
  const HT = Math.sqrt(3) / 2;
  const close = (a, b, tol = 1e-9) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;
  const kI = c.tauToKlein(0, 1);
  const kR = c.tauToKlein(0.5, HT);
  const kL = c.tauToKlein(-0.5, HT);

  let roundTripOk = true;
  for (const [x, y] of [[0, 1], [0.5, HT], [-0.5, HT], [1.4, 2.3], [-2.1, 0.45], [0.15, 0.25]]) {
    const rt = c.kleinToTau(...c.tauToKlein(x, y), 0.9999);
    if (!close([x, y], rt, 1e-8)) roundTripOk = false;
  }

  const r1 = c.reduceTau(1, 1);
  const r2 = c.reduceTau(0, HT);
  const r3 = c.reduceTau(1, 0.5);

  const v0 = c.voronoiCell(0, 1).verts;
  const v1 = c.voronoiCell(1, 1).verts;
  const normVerts = (vs) => vs.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).sort();
  const invT = JSON.stringify(normVerts(v0)) === JSON.stringify(normVerts(v1));

  const vh = c.voronoiCell(0.5, HT).verts;
  const edgeLens = vh.map((p, i) => Math.hypot(p[0] - vh[(i + 1) % 6][0], p[1] - vh[(i + 1) % 6][1]));
  const hexEq = edgeLens.every((l) => Math.abs(l - edgeLens[0]) < 1e-9);

  // c0 invariance under T and T^-1 + vertex placement under S and ST
  const modDist = (x, y, a, b) => {
    const { e1, e2 } = c.latticeBasis(x, y);
    let best = 1e9;
    for (let k = -2; k <= 2; k++) for (let m = -2; m <= 2; m++) {
      best = Math.min(best, Math.hypot(a[0] - b[0] + m * e1[0] + k * e2[0], a[1] - b[1] + m * e1[1] + k * e2[1]));
    }
    return best;
  };
  let c0InvT = true;
  for (const [x, y] of [[0, HT], [0.5, HT], [0, 1], [0, 2], [0.2, 1.3], [-0.35, 0.72]]) {
    const a = c.voronoiCell(x, y).c0;
    const b = c.voronoiCell(x + 1, y).c0;
    const d = c.voronoiCell(x - 1, y).c0;
    if (modDist(x, y, a, b) > 1e-9 || modDist(x, y, a, d) > 1e-9) c0InvT = false;
  }
  const vertexDist = (x, y) => {
    const vc = c.voronoiCell(x, y);
    return Math.min(...vc.verts.map((v) => modDist(x, y, [0, 0], [vc.c0[0] + v[0], vc.c0[1] + v[1]])));
  };
  const cornerOnVertex = [[0, 1], [-0.5, 0.5], [0, HT], [0, 2 / Math.sqrt(3)], [0.5, HT], [1.5, HT]].every(([x, y]) => vertexDist(x, y) < 1e-9);
  const q3HashReduced = c.reduceTau(0.5, 0.866);

  return {
    kI: close(kI, [0, 0]),
    kR: close(kR, [0.5, 0]),
    kL: close(kL, [-0.5, 0]),
    roundTripOk,
    r1Ok: close([r1.x, r1.y], [0, 1]) && r1.g.join(',') === '1,1,0,1',
    r2Ok: close([r2.x, r2.y], [0, 2 / Math.sqrt(3)]) && r2.g.join(',') === '0,1,-1,0',
    r3Ok: close([r3.x, r3.y], [0, 2]) && r3.g.join(',') === '1,-1,1,0',
    invT,
    hexEq,
    c0InvT,
    cornerOnVertex,
    q3HashInFund: q3HashReduced.inFund && q3HashReduced.word === 'in ℱ',
    tileCount: c.tileCount,
    initX: c.x,
    initY: c.y,
    initInFund: c.reduced.inFund,
  };
});

ok('Klein landmark τ = i -> (0, 0)', mathRes.kI);
ok('Klein landmark Q3 -> (0.5, 0)', mathRes.kR);
ok('Klein landmark Q3\' -> (-0.5, 0)', mathRes.kL);
ok('tauToKlein <-> kleinToTau round-trip', mathRes.roundTripOk);
ok('reduceTau(1, 1) -> (0, 1) via T', mathRes.r1Ok);
ok('reduceTau(0, √3/2) -> (0, 2/√3) via S', mathRes.r2Ok);
ok('reduceTau(1, 0.5) -> (0, 2) via TS', mathRes.r3Ok);
ok('Voronoi cell invariant under T (τ=i vs τ=1+i)', mathRes.invT);
ok('Voronoi cell at Q3 is an equilateral hexagon', mathRes.hexEq);
ok('Voronoi c0 invariant under T and T^-1 across charts', mathRes.c0InvT);
ok('Tile corners sit on Voronoi vertices under S and ST', mathRes.cornerOnVertex);
ok('Rounded Q3 hash (#x=0.5&y=0.866) classifies in ℱ', mathRes.q3HashInFund);
ok('Klein modular tiling has > 200 tiles', mathRes.tileCount > 200, `count=${mathRes.tileCount}`);
ok('Opens at Hexagonal Q3 in ℱ', Math.abs(mathRes.initX - 0.5) < 1e-6 && Math.abs(mathRes.initY - Math.sqrt(3) / 2) < 1e-6 && mathRes.initInFund);

// 2. Canvas non-blank & distinct-color pixel verification
const pxCheck = await pg.evaluate(() => {
  const sample2d = (id) => {
    const cv = document.getElementById(id);
    const ctx = cv.getContext('2d');
    const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
    const cols = new Set();
    for (let i = 0; i < data.length; i += 64) {
      cols.add(`${data[i] >> 4},${data[i + 1] >> 4},${data[i + 2] >> 4}`);
    }
    return { w: cv.width, h: cv.height, distinct: cols.size };
  };
  const sampleGl = () => {
    const cv = document.getElementById('torus');
    const gl = cv.getContext('webgl');
    const buf = new Uint8Array(cv.width * cv.height * 4);
    gl.readPixels(0, 0, cv.width, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const cols = new Set();
    for (let i = 0; i < buf.length; i += 64) {
      cols.add(`${buf[i] >> 4},${buf[i + 1] >> 4},${buf[i + 2] >> 4}`);
    }
    return { w: cv.width, h: cv.height, distinct: cols.size };
  };
  return { klein: sample2d('klein'), plane: sample2d('plane'), torus: sampleGl() };
});
ok('Klein canvas rendered with rich colors', pxCheck.klein.w > 100 && pxCheck.klein.distinct > 10, JSON.stringify(pxCheck.klein));
ok('Plane canvas rendered with rich colors', pxCheck.plane.w > 100 && pxCheck.plane.distinct > 10, JSON.stringify(pxCheck.plane));
ok('Torus WebGL canvas rendered with shading', pxCheck.torus.w > 100 && pxCheck.torus.distinct > 15, JSON.stringify(pxCheck.torus));

// Save desktop screenshot before moving off Q3
if (!url.startsWith('http')) await pg.screenshot({ path: '/tmp/charts-desktop.png' });

// 3. Clicking center of #klein selects Square P2 (τ ≈ i)
const kBox = await pg.locator('#klein').boundingBox();
await pg.mouse.click(kBox.x + kBox.width / 2, kBox.y + kBox.height / 2);
await pg.waitForTimeout(120);
const p2State = await pg.evaluate(() => ({ x: window.__charts.x, y: window.__charts.y, disabled: document.getElementById('btn-reduce').disabled }));
ok('Clicking center of #klein selects Square P2 (τ ≈ i)', Math.hypot(p2State.x, p2State.y - 1) < 0.02 && p2State.disabled, JSON.stringify(p2State));

// 4. Chart moves T, S, Reduce -> F
await pg.click('#btn-T');
await until(async () => await pg.evaluate(() => !window.__charts.animating && Math.abs(window.__charts.x - 1) < 1e-6));
const afterT = await pg.evaluate(() => ({ x: window.__charts.x, y: window.__charts.y, rx: window.__charts.reduced.x, ry: window.__charts.reduced.y, inFund: window.__charts.reduced.inFund, disabled: document.getElementById('btn-reduce').disabled }));
ok('Clicking T moves x by +1 with reduced still at (0, 1)', Math.abs(afterT.x - 1) < 1e-6 && Math.abs(afterT.rx) < 1e-6 && Math.abs(afterT.ry - 1) < 1e-6 && !afterT.inFund && !afterT.disabled, JSON.stringify(afterT));

await pg.click('#btn-S');
await until(async () => await pg.evaluate(() => !window.__charts.animating && Math.abs(window.__charts.x + 0.5) < 1e-6 && Math.abs(window.__charts.y - 0.5) < 1e-6));
const afterS = await pg.evaluate(() => ({ x: window.__charts.x, y: window.__charts.y, rx: window.__charts.reduced.x, ry: window.__charts.reduced.y }));
ok('Clicking S moves τ -> -1/τ while preserving reduced shape (0, 1)', Math.abs(afterS.x + 0.5) < 1e-6 && Math.abs(afterS.y - 0.5) < 1e-6 && Math.abs(afterS.rx) < 1e-6 && Math.abs(afterS.ry - 1) < 1e-6, JSON.stringify(afterS));

await pg.click('#btn-reduce');
await until(async () => await pg.evaluate(() => !window.__charts.animating && window.__charts.reduced.inFund && Math.abs(window.__charts.x) < 1e-6));
const afterRed = await pg.evaluate(() => ({ x: window.__charts.x, y: window.__charts.y, disabled: document.getElementById('btn-reduce').disabled }));
ok('Reduce -> ℱ returns inside ℱ and disables Reduce button', Math.hypot(afterRed.x, afterRed.y - 1) < 1e-6 && afterRed.disabled, JSON.stringify(afterRed));

// 5. Drag across #klein
await pg.mouse.move(kBox.x + kBox.width * 0.5, kBox.y + kBox.height * 0.5);
await pg.mouse.down();
await pg.mouse.move(kBox.x + kBox.width * 0.65, kBox.y + kBox.height * 0.38, { steps: 6 });
await pg.mouse.up();
await pg.waitForTimeout(150);
const afterDrag = await pg.evaluate(() => ({ x: window.__charts.x, y: window.__charts.y }));
ok('Dragging across #klein updates τ', Math.hypot(afterDrag.x, afterDrag.y - 1) > 0.2, JSON.stringify(afterDrag));

// 6. Unfold play / back / reset
await pg.click('#jplay');
ok('Unfold plays 0 -> 1 and flips to reverse', await until(async () => await pg.evaluate(() => document.getElementById('jplay').dataset.state === 'back' && Math.abs(window.__charts.j - 1) < 1e-6), 6000));
await pg.click('#jreset');
await pg.waitForTimeout(100);
const afterReset = await pg.evaluate(() => ({ j: window.__charts.j, state: document.getElementById('jplay').dataset.state }));
ok('Reset returns Unfold to 0 and forward play', afterReset.j === 0 && afterReset.state === 'play', JSON.stringify(afterReset));

// 7. Pixel-level pattern invariance under full Dehn twist T (plane, tube, torus)
// Warm up #plane readback so Chromium switches to CPU rasterization consistently across all captures.
await pg.evaluate(() => {
  const ctx = document.getElementById('plane').getContext('2d');
  ctx.getImageData(0, 0, 1, 1);
  ctx.getImageData(0, 0, 1, 1);
});

const compareTwistPair = async (x0, x1, y, j) => {
  const grab = async (x) => {
    await pg.evaluate(({ x, y, j }) => {
      window.__charts.setJourney(j);
      window.__charts.setTau(x, y);
    }, { x, y, j });
    await pg.waitForTimeout(160);
    return await pg.evaluate(() => {
      const pCv = document.getElementById('plane');
      const pCtx = pCv.getContext('2d');
      const pData = Array.from(pCtx.getImageData(0, 0, pCv.width, pCv.height).data);
      const tCv = document.getElementById('torus');
      const gl = tCv.getContext('webgl');
      const tBuf = new Uint8Array(tCv.width * tCv.height * 4);
      gl.readPixels(0, 0, tCv.width, tCv.height, gl.RGBA, gl.UNSIGNED_BYTE, tBuf);
      return { pw: pCv.width, ph: pCv.height, pData, tw: tCv.width, th: tCv.height, tData: Array.from(tBuf) };
    });
  };
  const A = await grab(x0);
  const B = await grab(x1);
  const diffCanvas = (w, h, a, b, tol) => {
    const isCut = (r, g, bl) => (r - bl > 28 && r > g + 6) || (bl - g > 12);
    const isAmber = (r, g, bl) => r - bl > 60 && r > g + 15;
    const mask = new Uint8Array(w * h);
    let amberA = 0, amberMoved = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const idx = 4 * (y * w + x);
      const rA = a[idx], gA = a[idx + 1], bA = a[idx + 2];
      const rB = b[idx], gB = b[idx + 1], bB = b[idx + 2];
      if (isAmber(rA, gA, bA)) {
        amberA++;
        if (!isAmber(rB, gB, bB)) amberMoved++;
      }
      if (isCut(rA, gA, bA) || isCut(rB, gB, bB)) {
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
          const yy = y + dy, xx = x + dx;
          if (yy >= 0 && yy < h && xx >= 0 && xx < w) mask[yy * w + xx] = 1;
        }
      }
    }
    let kept = 0, matched = 0;
    for (let p = 0; p < w * h; p++) {
      if (mask[p]) continue;
      kept++;
      const i = 4 * p;
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      if (d <= tol) matched++;
    }
    return { matchRatio: matched / Math.max(1, kept), amberA, amberMoveRatio: amberMoved / Math.max(1, amberA) };
  };
  return {
    plane: diffCanvas(A.pw, A.ph, A.pData, B.pData, 10),
    torus: diffCanvas(A.tw, A.th, A.tData, B.tData, 16),
  };
};

const twistTube = await compareTwistPair(0, 1, 0.866, 0.5);
ok('Tube (j=0.5, y=0.866): pattern invariant x=0 vs x=1 (plane & tube)',
  twistTube.plane.matchRatio > 0.995 && twistTube.torus.matchRatio > 0.97 && twistTube.torus.amberA > 50 && twistTube.torus.amberMoveRatio > 0.3,
  JSON.stringify(twistTube));

const twistTorus = await compareTwistPair(0, 1, 0.866, 0);
ok('Torus (j=0, y=0.866): pattern invariant x=0 vs x=1 and amber cut moves',
  twistTorus.plane.matchRatio > 0.995 && twistTorus.torus.matchRatio > 0.97 && twistTorus.torus.amberA > 50 && twistTorus.torus.amberMoveRatio > 0.3,
  JSON.stringify(twistTorus));

const twistQ3 = await compareTwistPair(0.5, 1.5, Math.sqrt(3) / 2, 0);
ok('Q3 (j=0, x=0.5 vs x=1.5): torus pattern invariant under T',
  twistQ3.torus.matchRatio > 0.97 && twistQ3.torus.amberA > 50 && twistQ3.torus.amberMoveRatio > 0.3,
  JSON.stringify(twistQ3));

const twistP2 = await compareTwistPair(0, 1, 1, 0.5);
ok('P2 (j=0.5, x=0 vs x=1): plane & tube pattern invariant under T',
  twistP2.plane.matchRatio > 0.995 && twistP2.torus.matchRatio > 0.97 && twistP2.torus.amberMoveRatio > 0.3,
  JSON.stringify(twistP2));

// 8. Hash state restore
const hashBase = url.split('#')[0];
await pg.goto(hashBase + '#x=1.25&y=1.4&j=0.5', { waitUntil: 'networkidle' });
await pg.waitForTimeout(200);
const hashState = await pg.evaluate(() => ({ x: window.__charts.x, y: window.__charts.y, j: window.__charts.j }));
ok('URL hash restores x, y, and j', Math.abs(hashState.x - 1.25) < 1e-4 && Math.abs(hashState.y - 1.4) < 1e-4 && Math.abs(hashState.j - 0.5) < 1e-4, JSON.stringify(hashState));
if (!url.startsWith('http')) {
  await pg.evaluate(() => window.__charts.setJourney(1));
  await pg.waitForTimeout(200);
  await pg.screenshot({ path: '/tmp/charts-unfold1.png' });
}

// 9. Desktop & Mobile layout overflow checks
await pg.goto(hashBase, { waitUntil: 'networkidle' });
await pg.waitForTimeout(250);
const desktopLayout = await pg.evaluate(() => {
  const boxes = ['klein', 'plane', 'torus'].map((id) => document.getElementById(id).getBoundingClientRect());
  const sameRow = Math.abs(boxes[0].top - boxes[1].top) < 4 && Math.abs(boxes[1].top - boxes[2].top) < 4;
  return { sameRow, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
});
ok('Desktop 1280px renders 3 panes side by side with zero overflow', desktopLayout.sameRow && !desktopLayout.overflow, JSON.stringify(desktopLayout));

await pg.setViewportSize({ width: 390, height: 844 });
await pg.waitForTimeout(250);
const mobileLayout = await pg.evaluate(() => {
  const boxes = ['klein', 'plane', 'torus'].map((id) => document.getElementById(id).getBoundingClientRect());
  const stacked = boxes[1].top > boxes[0].bottom && boxes[2].top > boxes[1].bottom;
  return { stacked, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth };
});
ok('Mobile 390px stacks panes vertically with zero overflow', mobileLayout.stacked && !mobileLayout.overflow, JSON.stringify(mobileLayout));
if (!url.startsWith('http')) await pg.screenshot({ path: '/tmp/charts-mobile.png' });

ok('Zero page or console errors', errs.length === 0, errs.join(' | '));

await b.close();
console.log(`\n${fails ? 'FAILED' : 'PASSED'} (${fails} failures)`);
process.exit(fails ? 1 : 0);
