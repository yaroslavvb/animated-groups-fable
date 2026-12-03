#!/usr/bin/env node
// test-analyze.mjs: the analysis, checked against recordings made up for the purpose.
// Needs no screen and no browser: it writes small gt.csv / page.json files to a temporary folder,
// with hitches of each kind planted at known refreshes, and checks what analyze.mjs reports.
//
//   node tools/frame-truth/test-analyze.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { analyze, summaryLines } from './analyze.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'frame-truth-analyze-'));
let failures = 0;
const check = (name, ok, detail = '') => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); if (!ok) failures++; };

const T0 = 1000000000000;       // mach ns of the first refresh
// screen: one entry per refresh. A number is the counter value on screen (a repeat becomes an idle
// row, as the window server reports it); 'bad' an unreadable frame; 'none' no row at all;
// { junk: v } a wrong value that passes the check bits.
function writeRun(name, { Tns, screen, clocks = null, trace = null }) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir);
  const rows = [];
  let prev = null;
  screen.forEach((s, i) => {
    const t = Math.round(T0 + i * Tns);
    if (s === 'none') return;
    if (s === 'bad') { rows.push(`${rows.length},0,${t},${t},${t},0,0,10,1`); prev = null; return; }
    if (typeof s === 'object') { rows.push(`${rows.length},0,${t},${t},${t},${s.junk},1,10,1`); prev = null; return; }
    if (s === prev) rows.push(`${rows.length},1,${t},${t},${t},-1,0,0,0`);
    else rows.push(`${rows.length},0,${t},${t},${t},${s & 0xffff},1,60,1`);
    prev = s;
  });
  const head = `# gtcap display=1 scale=2.0 rectPx=0,0,382,30 refreshMs=${(Tns / 1e6).toFixed(4)} startNs=${T0} startWallMs=1796320000000.000 endNs=${Math.round(T0 + screen.length * Tns)} cell=14.0`;
  fs.writeFileSync(path.join(dir, 'gt.csv'), head + '\nidx,status,displayNs,ptsNs,recvNs,value,checkOk,margin,dirtyRects\n' + rows.join('\n') + '\n');
  if (clocks || trace) fs.writeFileSync(path.join(dir, 'page.json'), JSON.stringify({ url: 'made-up', seconds: screen.length * Tns / 1e9, display: { name: 'test' }, other: '', clocks, trace }));
  return analyze(dir);
}

const T60 = 16666642, TDELL = 16667581;
const plain = (n, first = 100) => Array.from({ length: n }, (_, i) => first + i);

// 1. a clean recording
{
  const s = writeRun('clean', { Tns: T60, screen: plain(900) });
  check('clean run: no hitches, nothing lost', s.shown.hitches === 0 && s.shown.neverShown === 0 && s.shown.heldRefreshes === 0 && !s.disturbed && !s.leftOut, JSON.stringify(s.shown.hitchKinds));
  check('clean run: one refresh per frame at 60 Hz', s.shown.usualRefreshesPerFrame === 1 && Math.abs(s.capture.refreshHz - 60) < 0.01);
}

// 2. one hitch of each kind, with the two displays' clocks
{
  const o = plain(1000);
  const scr = o.slice();
  scr[300] = o[299];                                   // kept the old frame; frame o[300] never appears
  scr[400] = o[401];                                   // next frame early: o[400] never appears, o[401] stays for two
  for (let i = 500; i < scr.length; i++) scr[i] = o[i - 1];   // late: o[499] twice, everything after one refresh later
  for (let i = 600; i < scr.length; i++) scr[i] = o[i];       // jump: o[599] is left out, nothing held
  const link = T0 - 500000;                            // CVDisplayLink ticks sit 0.5 ms before ScreenCaptureKit's display times
  const clocks = {
    before: { clocks: [{ id: 1, periodNs: T60 + 3, tickNs: link, residNs: 30 }, { id: 2, periodNs: TDELL - 2, tickNs: link + 5000000, residNs: 30 }] },
    after: { clocks: [{ id: 1, periodNs: T60 - 4, tickNs: link + 1100 * T60, residNs: 30 }, { id: 2, periodNs: TDELL + 1, tickNs: link + 5000000 + 1100 * TDELL, residNs: 30 }] },
  };
  const s = writeRun('kinds', { Tns: T60, screen: scr, clocks });
  const k = s.shown.hitchKinds;
  check('four hitches, one of each kind', s.shown.hitches === 4 && k.keptOld === 1 && k.early === 1 && k.late === 1 && k.jump === 1 && k.mixed === 0, JSON.stringify(k));
  check('three frames never shown, three refreshes held', s.shown.neverShown === 3 && s.shown.heldRefreshes === 3, s.shown.neverShown + ' / ' + s.shown.heldRefreshes);
  check('idle notice counted for the kept frame', s.shown.neverShownProven === 1, String(s.shown.neverShownProven));
  const c = s.clocks;
  check('clocks: rates and the time to realign', c && Math.abs(c.thisDisplayHz - 1e9 / T60) < 1e-4 && Math.abs(c.otherDisplayHz - 1e9 / TDELL) < 1e-4 && Math.abs(c.realignEverySec - T60 * TDELL / (TDELL - T60) / 1e9) < 0.5, c && (c.thisDisplayHz + ' ' + c.otherDisplayHz + ' ' + c.realignEverySec));
  check('clocks: recorder times agree with the clock reading', c && Math.abs(c.gridCheckUs) < 1, c && String(c.gridCheckUs));
  // refresh i falls 5 ms + i x (TDELL - T60) before the other display's next one
  const bin = (i) => Math.floor((5e6 + i * (TDELL - T60)) / 1e6);
  check('clocks: hitches land in the right alignment', c && c.keptOldByAlignment[bin(300)] === 1 && c.earlyByAlignment[bin(400)] === 1 && c.otherHitchesByAlignment.reduce((a, b) => a + b, 0) === 2, c && JSON.stringify([c.keptOldByAlignment, c.earlyByAlignment]));
  check('clocks: every refresh has an alignment', c && Math.abs(c.refreshesByAlignment.reduce((a, b) => a + b, 0) - (s.capture.rows + 1)) <= 2, c && String(c.refreshesByAlignment.reduce((a, b) => a + b, 0)) + ' of ' + s.capture.rows);
  check('summary lines print', summaryLines(s).some((l) => l.startsWith('hitches: 4')) && summaryLines(s).some((l) => l.startsWith('clocks:')));
}

// 3. the strip unreadable for two seconds (a window dragged across it), the page paused meanwhile
{
  const o = plain(2400);
  const scr = o.slice();
  for (let i = 700; i < 760; i++) scr[i] = 'bad';
  for (let i = 760; i < 780; i++) scr[i] = { junk: i % 2 ? 65535 : 2 * o[i] + 1 };
  for (let i = 780; i < 820; i++) scr[i] = 'none';
  for (let i = 820; i < scr.length; i++) scr[i] = o[i] - 30;          // the page drew 30 frames fewer while hidden
  scr[900] = scr[899];                                                // and one real hitch afterwards
  const s = writeRun('covered', { Tns: T60, screen: scr });
  check('covered strip: cut out, not counted', s.leftOut && Math.abs(s.leftOut.seconds - 121 * T60 / 1e9) < 0.05 && s.leftOut.stretches.length === 1 && s.leftOut.stretches[0].why === 'strip unreadable' && !s.disturbed, JSON.stringify(s.leftOut));
  check('covered strip: the real hitch after it is still found', s.shown.hitches === 1 && s.shown.hitchKinds.keptOld === 1 && s.shown.neverShown === 1, JSON.stringify(s.shown.hitchKinds) + ' never ' + s.shown.neverShown);
  check('covered strip: seconds recorded exclude the cut', Math.abs(s.capture.seconds - (2399 - 60 - 121) * T60 / 1e9) < 0.1, String(s.capture.seconds));
}

// 4. a recording that is mostly unreadable is a disturbed run
{
  const scr = plain(600);
  for (let i = 200; i < 420; i++) scr[i] = 'bad';
  const s = writeRun('mostly-covered', { Tns: T60, screen: scr });
  check('long cover: marked disturbed', !!s.disturbed, s.disturbed || '');
}

// 5. a page drawing every second refresh of a 120 Hz display
{
  const T120 = 8333321;
  const scr = Array.from({ length: 1200 }, (_, i) => 100 + (i >> 1));
  const s = writeRun('half-rate', { Tns: T120, screen: scr });
  check('60 fps on 120 Hz: two refreshes per frame is the cadence, not a hitch', s.shown.usualRefreshesPerFrame === 2 && s.shown.hitches === 0 && s.shown.heldRefreshes === 0, JSON.stringify(s.shown.durationHistogram));
}

// 6. the counter wraps at 65536
{
  const s = writeRun('wrap', { Tns: T60, screen: plain(900, 65536 - 400) });
  check('counter wrap: no hitch, no break', s.shown.hitches === 0 && s.shown.neverShown === 0 && !s.disturbed && !s.leftOut, JSON.stringify(s.shown.hitchKinds));
}

// 7. the screen falls two refreshes behind the page, then catches up at once: two frames lost, nothing cut out
{
  const o = plain(900);
  const scr = o.slice();
  for (let i = 400; i < 420; i++) scr[i] = o[i - 1];      // o[399] stays a second refresh; one frame behind from here
  for (let i = 420; i < 450; i++) scr[i] = o[i - 2];      // o[418] stays a second refresh; two behind
  // at refresh 450 the screen shows o[450] straight after o[447]: o[448] and o[449] never appear
  const s = writeRun('catch-up', { Tns: T60, screen: scr });
  const k = s.shown.hitchKinds;
  check('catch-up of two frames in one refresh: counted, not cut out', s.shown.neverShown === 2 && !s.leftOut && !s.disturbed && k.late === 2 && k.jump === 1, 'never ' + s.shown.neverShown + ' ' + JSON.stringify(k) + ' ' + JSON.stringify(s.leftOut || null));
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(failures ? failures + ' FAILED' : 'ALL OK');
process.exit(failures ? 1 : 0);
