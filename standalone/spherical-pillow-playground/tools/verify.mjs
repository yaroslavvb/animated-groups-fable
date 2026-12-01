#!/usr/bin/env node
// verify.mjs — headless Chrome verification and screenshot capture for Spherical pillow playground.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = path.resolve(HERE, '../site/index.html');
const SHOTS = process.argv[2] || '/Users/solid/.gemini/antigravity/brain/a80c95bf-847e-4a2d-b59c-8e142f5751d7/scratch/shots';
const PW = process.env.PLAYWRIGHT_MJS || `${process.env.HOME}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs`;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

fs.mkdirSync(SHOTS, { recursive: true });
const { chromium } = await import(pathToFileURL(PW).href);

const browser = await chromium.launch({
  executablePath: fs.existsSync(CHROME) ? CHROME : undefined,
  headless: true,
  args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
});

const fails = [];
const ok = (msg) => console.log(`  ok  ${msg}`);
const fail = (msg) => { console.log(` FAIL ${msg}`); fails.push(msg); };

async function runDesktop() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

  await page.goto(pathToFileURL(HTML).href, { waitUntil: 'load' });
  await page.waitForTimeout(300);

  // 1. Default view (Fixed circles on 3333 m=1203 L=3.85 tw=0.25)
  const st0 = await page.evaluate(() => window.__playground.state());
  if (st0.k === '3333' && st0.mode === 'fixed') ok(`default state: ${st0.hash} (${st0.mode})`);
  else fail(`unexpected default state: ${JSON.stringify(st0)}`);

  const overflowDesk = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  if (overflowDesk) ok('desktop no horizontal overflow');
  else fail('desktop horizontal overflow');

  const mono0 = await page.evaluate(() => window.__playground.monodromies());
  ok(`fixed monodromies: ${mono0.map((m) => `${m.label}=${m.type}`).join(', ')}`);
  await page.screenshot({ path: path.join(SHOTS, '01-fixed-desktop.png') });

  // 2. Cone circles (sphere + disk)
  await page.click('[data-mode="cones"]');
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__playground.setParams({ rings: 2, s0: 1.2, s3: 0.78 }));
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, '02-cones-sphere.png') });
  ok(`cones (sphere) perf: ${JSON.stringify(await page.evaluate(() => window.__playground.perf()))}`);

  await page.click('[data-set="space"][data-v="disk"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, '03-cones-disk.png') });
  ok('cones (disk) rendered');

  // 3. Voronoi (disk + sphere)
  await page.click('[data-mode="voronoi"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, '05-voronoi-disk.png') });
  await page.click('[data-set="metric"][data-v="sphere"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, '04-voronoi-sphere.png') });
  ok(`voronoi (sphere) perf: ${JSON.stringify(await page.evaluate(() => window.__playground.perf()))}`);

  // 4. Bands & rings (great circles)
  await page.click('[data-mode="bands"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, '06-bands-great.png') });
  ok(`bands (great) monodromies: ${(await page.evaluate(() => window.__playground.monodromies())).map((m) => m.type).join(', ')}`);

  // 5. Waves & spirals (tennis seam)
  await page.click('[data-mode="waves"]');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(SHOTS, '07-waves-tennis.png') });
  ok(`waves (tennis) perf: ${JSON.stringify(await page.evaluate(() => window.__playground.perf()))}`);

  // 6. Draw on sphere + interactive 3D circle editor (click to select, move handle, resize handle, rim drag!)
  await page.click('[data-mode="draw"]');
  await page.waitForTimeout(200);
  // Switch to Add circle and verify two-finger trackpad rotation works BEFORE and IMMEDIATELY AFTER clicking to place a circle
  // (even when the cursor stays directly on top of the newly spawned Move/Resize handles, on a scrollable viewport!)
  await page.click('[data-set="tool"][data-v="circle"]');
  await page.waitForTimeout(160);
  const beforeCount = await page.evaluate(() => window.__playground.state().params.strokes.length);
  const box = await page.locator('#view').boundingBox();
  const clickX = box.x + box.width * 0.52, clickY = box.y + box.height * 0.46;

  // 6a. Two-finger rotate BEFORE clicking
  await page.mouse.move(clickX, clickY);
  const vBefore = await page.evaluate(() => window.__playground.sphereView());
  const yBefore = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(48, -32);
  await page.waitForTimeout(80);
  const vRotPre = await page.evaluate(() => window.__playground.sphereView());
  const yRotPre = await page.evaluate(() => window.scrollY);
  if (Math.abs(vRotPre.az - vBefore.az) > 4 && Math.abs(yRotPre - yBefore) < 1) {
    ok(`sphere two-finger wheel rotates before placing circle (Δaz=${(vRotPre.az - vBefore.az).toFixed(1)}°, ΔscrollY=${yRotPre - yBefore}px)`);
  } else {
    fail(`sphere two-finger wheel failed before click (Δaz=${(vRotPre.az - vBefore.az).toFixed(1)}°, ΔscrollY=${yRotPre - yBefore}px)`);
  }

  // 6b. Click (without dragging) to place a circle right under the cursor -> spawns .sp-handle-move directly under cursor!
  await page.mouse.click(clickX, clickY);
  await page.waitForTimeout(150);
  const stAfterClick = await page.evaluate(() => window.__playground.state().params);
  const underCursor = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return el ? (el.closest('.sp-handle')?.dataset.handle || el.id || el.tagName) : 'none';
  }, { x: clickX, y: clickY });
  // Immediately two-finger rotate WITHOUT moving the mouse off the Move handle!
  const vAfterClick = await page.evaluate(() => window.__playground.sphereView());
  const yAfterClick = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(56, 44);
  await page.waitForTimeout(100);
  const vRotPost = await page.evaluate(() => window.__playground.sphereView());
  const yRotPost = await page.evaluate(() => window.scrollY);
  if (
    stAfterClick.strokes.length === beforeCount + 1 &&
    Math.abs(vRotPost.az - vAfterClick.az) > 4 &&
    Math.abs(vRotPost.el - vAfterClick.el) > 3 &&
    Math.abs(yRotPost - yAfterClick) < 1
  ) {
    ok(`sphere two-finger wheel still rotates right after clicking to place circle (target=${underCursor}, Δaz=${(vRotPost.az - vAfterClick.az).toFixed(1)}°, Δel=${(vRotPost.el - vAfterClick.el).toFixed(1)}°, ΔscrollY=${yRotPost - yAfterClick}px)`);
  } else {
    fail(`sphere two-finger wheel broke after click (target=${underCursor}, Δaz=${(vRotPost.az - vAfterClick.az).toFixed(1)}°, Δel=${(vRotPost.el - vAfterClick.el).toFixed(1)}°, ΔscrollY=${yRotPost - yAfterClick}px)`);
  }

  // 6c. Scroll page outside sphere (latching page scroll), then click to place another circle and immediately two-finger rotate!
  await page.mouse.move(20, 20);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(80);
  const box2 = await page.locator('#view').boundingBox();
  const c2x = box2.x + box2.width * 0.52, c2y = box2.y + box2.height * 0.46;
  await page.mouse.move(c2x, c2y);
  await page.mouse.down();
  await page.mouse.move(c2x + box2.width * 0.10, c2y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  const stAfterNew = await page.evaluate(() => window.__playground.state().params);
  if (stAfterNew.strokes.length === beforeCount + 2 && stAfterNew.selected === beforeCount + 1) {
    ok(`draw tab add-circle added & selected stroke (${beforeCount + 1} -> ${stAfterNew.strokes.length}, selected=${stAfterNew.selected})`);
  } else {
    fail(`draw tab add-circle failed (${beforeCount + 1} -> ${stAfterNew.strokes.length}, selected=${stAfterNew.selected})`);
  }
  // Immediately two-finger rotate over the newly created handle without waiting 450ms!
  const vAfterLatchClick = await page.evaluate(() => window.__playground.sphereView());
  const yAfterLatchClick = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(-48, 36);
  await page.waitForTimeout(100);
  const vRotUnlatched = await page.evaluate(() => window.__playground.sphereView());
  const yRotUnlatched = await page.evaluate(() => window.scrollY);
  if (Math.abs(vRotUnlatched.az - vAfterLatchClick.az) > 4 && Math.abs(yRotUnlatched - yAfterLatchClick) < 1) {
    ok(`placing circle immediately unlatches page scroll and rotates sphere (Δaz=${(vRotUnlatched.az - vAfterLatchClick.az).toFixed(1)}°, ΔscrollY=${yRotUnlatched - yAfterLatchClick}px)`);
  } else {
    fail(`post-scroll circle placement stayed latched (Δaz=${(vRotUnlatched.az - vAfterLatchClick.az).toFixed(1)}°, ΔscrollY=${yRotUnlatched - yAfterLatchClick}px)`);
  }
  // Scroll back to top so subsequent handle bounding boxes stay cleanly framed
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(100);

  // Verify Move handle and Resize handles are visible on the 3D sphere
  const moveBox = await page.locator('.sp-handle-move').boundingBox();
  const visibleSizeCount = await page.locator('.sp-handle-size:not([hidden])').count();
  if (moveBox && visibleSizeCount >= 2) ok(`circle editor handles visible (move + ${visibleSizeCount} resize handles)`);
  else fail(`circle editor handles missing (move=${!!moveBox}, size=${visibleSizeCount})`);

  // Screenshot active circle editor with handles!
  await page.screenshot({ path: path.join(SHOTS, '08-draw-editor.png') });

  // Drag the Move handle to move the circle's center on S^2
  const oldCenter = stAfterNew.strokes[stAfterNew.selected].center.slice();
  await page.mouse.move(moveBox.x + moveBox.width / 2, moveBox.y + moveBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(moveBox.x + moveBox.width / 2 - 42, moveBox.y + moveBox.height / 2 + 28, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(180);
  const newCenter = await page.evaluate(() => {
    const p = window.__playground.state().params;
    return p.strokes[p.selected].center;
  });
  const movedAng = Math.acos(Math.max(-1, Math.min(1, oldCenter[0] * newCenter[0] + oldCenter[1] * newCenter[1] + oldCenter[2] * newCenter[2])));
  if (movedAng > 0.12) ok(`move handle moved circle center by ${(movedAng * 180 / Math.PI).toFixed(1)} deg`);
  else fail(`move handle barely moved circle (${movedAng} rad)`);

  // Drag a visible Resize handle outward to change radiusDeg
  const oldRad = await page.evaluate(() => {
    const p = window.__playground.state().params;
    return p.strokes[p.selected].radiusDeg;
  });
  const sizeBox = await page.locator('.sp-handle-size:not([hidden])').first().boundingBox();
  const moveBox2 = await page.locator('.sp-handle-move').boundingBox();
  const dx = sizeBox.x - moveBox2.x, dy = sizeBox.y - moveBox2.y, dl = Math.hypot(dx, dy) || 1;
  await page.mouse.move(sizeBox.x + sizeBox.width / 2, sizeBox.y + sizeBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(sizeBox.x + sizeBox.width / 2 + (dx / dl) * 32, sizeBox.y + sizeBox.height / 2 + (dy / dl) * 32, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(180);
  const newRad = await page.evaluate(() => {
    const p = window.__playground.state().params;
    return p.strokes[p.selected].radiusDeg;
  });
  if (Math.abs(newRad - oldRad) > 3) ok(`resize handle changed radius (${oldRad.toFixed(1)}° -> ${newRad.toFixed(1)}°)`);
  else fail(`resize handle did not change radius (${oldRad} -> ${newRad})`);

  // Switch to Edit circle tool, deselect, then click directly ON the circle's rim to re-select!
  await page.click('[data-set="tool"][data-v="edit"]');
  await page.waitForTimeout(120);
  const rimPtBeforeDesel = await page.locator('.sp-handle-size:not([hidden])').first().boundingBox();
  await page.click('#btn-desel');
  await page.waitForTimeout(120);
  const selNone = await page.evaluate(() => window.__playground.state().params.selected);
  if (selNone === -1) ok('deselect hides circle handles cleanly');
  else fail(`expected selected=-1, got ${selNone}`);
  await page.mouse.click(rimPtBeforeDesel.x + rimPtBeforeDesel.width / 2, rimPtBeforeDesel.y + rimPtBeforeDesel.height / 2);
  await page.waitForTimeout(180);
  const selAgain = await page.evaluate(() => window.__playground.state().params.selected);
  if (selAgain >= 0) ok(`clicking circle rim on 3D sphere selected stroke #${selAgain}`);
  else fail('clicking circle rim on 3D sphere did not select it');

  // Sketch a freehand ribbon across the sphere
  const countBeforeFree = await page.evaluate(() => window.__playground.state().params.strokes.length);
  await page.click('[data-set="tool"][data-v="draw"]');
  await page.click('[data-color="1"]');
  await page.mouse.move(box.x + box.width * 0.38, box.y + box.height * 0.52);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.50, box.y + box.height * 0.36, { steps: 8 });
  await page.mouse.move(box.x + box.width * 0.64, box.y + box.height * 0.56, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const afterFree = await page.evaluate(() => window.__playground.state().params.strokes.length);
  if (afterFree === countBeforeFree + 1) ok(`draw tab freehand added stroke (${countBeforeFree} -> ${afterFree})`);
  else fail(`draw tab freehand failed (${countBeforeFree} -> ${afterFree})`);
  await page.screenshot({ path: path.join(SHOTS, '08-draw-interactive.png') });

  // 6d. Ctrl+Z / Cmd+Z Undo & Ctrl+Shift+Z Redo across freehand, delete, resize, and move!
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(100);
  const afterUndoFree = await page.evaluate(() => window.__playground.state().params.strokes.length);
  if (afterUndoFree === countBeforeFree) ok(`Ctrl+Z undid freehand stroke (${afterFree} -> ${afterUndoFree})`);
  else fail(`Ctrl+Z did not undo freehand stroke (${afterFree} -> ${afterUndoFree})`);

  await page.keyboard.press('Control+Shift+z');
  await page.waitForTimeout(100);
  const afterRedoFree = await page.evaluate(() => window.__playground.state().params.strokes.length);
  if (afterRedoFree === afterFree) ok(`Ctrl+Shift+Z redid freehand stroke (${afterUndoFree} -> ${afterRedoFree})`);
  else fail(`Ctrl+Shift+Z did not redo freehand stroke (${afterUndoFree} -> ${afterRedoFree})`);

  // Undo back through freehand, resize, and move to verify full snapshot history
  await page.keyboard.press('Meta+z'); // undoes freehand via Cmd+Z
  await page.waitForTimeout(80);
  const radBeforeUndoResize = await page.evaluate(() => {
    const p = window.__playground.state().params;
    return p.strokes[p.strokes.length - 1].radiusDeg;
  });
  await page.keyboard.press('Control+z'); // undoes resize handle drag
  await page.waitForTimeout(80);
  const radAfterUndoResize = await page.evaluate(() => {
    const p = window.__playground.state().params;
    return p.strokes[p.strokes.length - 1].radiusDeg;
  });
  if (Math.abs(radAfterUndoResize - oldRad) < 0.6 && Math.abs(radBeforeUndoResize - radAfterUndoResize) > 3) {
    ok(`Ctrl+Z restored pre-resize radius (${radBeforeUndoResize.toFixed(1)}° -> ${radAfterUndoResize.toFixed(1)}°)`);
  } else {
    fail(`Ctrl+Z did not restore pre-resize radius (was ${radBeforeUndoResize}, got ${radAfterUndoResize}, expected ~${oldRad})`);
  }

  // Delete selected circle, then Ctrl+Z restores it!
  const cntBeforeDel = await page.evaluate(() => window.__playground.state().params.strokes.length);
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(80);
  const cntAfterDel = await page.evaluate(() => window.__playground.state().params.strokes.length);
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(80);
  const cntAfterUndoDel = await page.evaluate(() => window.__playground.state().params.strokes.length);
  if (cntAfterDel === cntBeforeDel - 1 && cntAfterUndoDel === cntBeforeDel) {
    ok(`Ctrl+Z restored deleted circle (${cntBeforeDel} -> ${cntAfterDel} -> ${cntAfterUndoDel})`);
  } else {
    fail(`Ctrl+Z did not restore deleted circle (${cntBeforeDel} -> ${cntAfterDel} -> ${cntAfterUndoDel})`);
  }

  // Focus range slider (#sel-radius) and press Ctrl+Z -> still works; focus text input (#sig-in) -> left untouched
  await page.focus('#sel-radius');
  await page.keyboard.press('Control+z'); // undoes move handle drag
  await page.waitForTimeout(80);
  const centerRestored = await page.evaluate(() => {
    const p = window.__playground.state().params;
    return p.strokes[p.selected].center;
  });
  const restoreErr = Math.acos(Math.max(-1, Math.min(1, oldCenter[0] * centerRestored[0] + oldCenter[1] * centerRestored[1] + oldCenter[2] * centerRestored[2])));
  if (restoreErr < 0.02) ok(`Ctrl+Z works with range slider focused and restored circle center (err=${(restoreErr * 180 / Math.PI).toFixed(2)}°)`);
  else fail(`Ctrl+Z with range slider focused failed to restore center (err=${restoreErr})`);

  const cntBeforeTextFocus = await page.evaluate(() => window.__playground.state().params.strokes.length);
  await page.focus('#sig-in');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(60);
  const cntAfterTextFocus = await page.evaluate(() => window.__playground.state().params.strokes.length);
  if (cntAfterTextFocus === cntBeforeTextFocus) ok('Ctrl+Z inside custom orbifold text box leaves Draw strokes untouched');
  else fail(`Ctrl+Z hijacked text input (${cntBeforeTextFocus} -> ${cntAfterTextFocus})`);
  await page.evaluate(() => document.activeElement?.blur());

  // 7. Flat 2222 and degenerate 2223 orbifolds
  await page.click('[data-mode="fixed"]');
  await page.click('[data-sig="2222"]');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, '09-2222-fixed.png') });
  ok('2222 fixed rendered');

  await page.click('[data-sig="2223"]');
  await page.click('[data-mode="cones"]');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, '10-2223-cones.png') });
  ok('2223 cones rendered');

  // 8. Twist playback smoothness benchmark on 3333 Fixed circles
  await page.click('[data-sig="3333"]');
  await page.click('[data-mode="fixed"]');
  await page.waitForTimeout(200);
  await page.evaluate(() => window.__playground.playTwist());
  const samples = [];
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(45);
    samples.push(await page.evaluate(() => window.__playground.perf().lastMs));
  }
  await page.evaluate(() => window.__playground.stopTwist());
  const avgMs = samples.reduce((a, b) => a + b, 0) / samples.length;
  const maxMs = Math.max(...samples);
  if (avgMs < 25) ok(`twist playback script avg=${avgMs.toFixed(1)}ms max=${maxMs.toFixed(1)}ms`);
  else fail(`twist playback too slow: avg=${avgMs.toFixed(1)}ms max=${maxMs.toFixed(1)}ms`);

  // 8b. Two-finger trackpad scroll on Twist controls
  await page.click('[data-sig="3333"]');
  await page.waitForTimeout(200);
  const wheelCheck = async (selector, opts) => page.evaluate(({ selector, opts }) => {
    const el = document.querySelector(selector);
    const ev = new WheelEvent('wheel', {
      deltaX: opts.deltaX || 0,
      deltaY: opts.deltaY || 0,
      ctrlKey: !!opts.ctrlKey,
      bubbles: true,
      cancelable: true,
    });
    if (opts.natural !== undefined) {
      Object.defineProperty(ev, 'webkitDirectionInvertedFromDevice', { value: opts.natural });
    }
    el.dispatchEvent(ev);
    return ev.defaultPrevented;
  }, { selector, opts });

  const activeTwSel = '#cards .pq-card[data-active="true"] div.pq-srow';
  const tw0 = await page.evaluate(() => window.__playground.state().tw);
  const prevFwd = await wheelCheck(activeTwSel, { deltaX: -35, deltaY: 0 });
  await page.waitForTimeout(240);
  const twFwd = await page.evaluate(() => window.__playground.state().tw);
  if (prevFwd && twFwd > tw0 + 0.1 && twFwd < 0.5) ok(`trackpad sideways scroll moved Twist forward (${tw0.toFixed(3)} -> ${twFwd.toFixed(3)})`);
  else fail(`trackpad forward scroll failed (prev=${prevFwd}, ${tw0.toFixed(3)} -> ${twFwd.toFixed(3)})`);

  const prevBack = await wheelCheck(activeTwSel, { deltaX: 35, deltaY: 0 });
  await page.waitForTimeout(240);
  const twBack = await page.evaluate(() => window.__playground.state().tw);
  if (prevBack && Math.abs(twBack - tw0) < 0.02) ok(`trackpad sideways scroll moved Twist backward (${twFwd.toFixed(3)} -> ${twBack.toFixed(3)})`);
  else fail(`trackpad backward scroll failed (prev=${prevBack}, ${twFwd.toFixed(3)} -> ${twBack.toFixed(3)})`);

  // Wrap-around past +0.5 -> negative turns, and backward past -0.5 -> positive turns
  await wheelCheck(activeTwSel, { deltaX: -90, deltaY: 0 });
  await page.waitForTimeout(240);
  const twWrapPos = await page.evaluate(() => window.__playground.state().tw);
  if (twWrapPos < 0 && twWrapPos > -0.5) ok(`trackpad forward scroll wrapped cleanly past +0.5 (to ${twWrapPos.toFixed(3)})`);
  else fail(`trackpad forward wrap failed (tw=${twWrapPos.toFixed(3)})`);

  await wheelCheck(activeTwSel, { deltaX: 90, deltaY: 0 });
  await page.waitForTimeout(240);
  const twWrapNeg = await page.evaluate(() => window.__playground.state().tw);
  if (Math.abs(twWrapNeg - tw0) < 0.03) ok(`trackpad backward scroll wrapped cleanly past -0.5 (back to ${twWrapNeg.toFixed(3)})`);
  else fail(`trackpad backward wrap failed (tw=${twWrapNeg.toFixed(3)}, expected ~${tw0.toFixed(3)})`);

  // Respects natural=false (non-inverted Safari preference)
  await wheelCheck(activeTwSel, { deltaX: 35, deltaY: 0, natural: false });
  await page.waitForTimeout(240);
  const twNonNat = await page.evaluate(() => window.__playground.state().tw);
  if (twNonNat > twWrapNeg + 0.1 && twNonNat < 0.5) ok(`trackpad scroll respects natural=false (${twWrapNeg.toFixed(3)} -> ${twNonNat.toFixed(3)})`);
  else fail(`trackpad natural=false failed (${twWrapNeg.toFixed(3)} -> ${twNonNat.toFixed(3)})`);

  // Vertical scroll, pinch, and Length row are left alone
  const prevVert = await wheelCheck(activeTwSel, { deltaX: 0, deltaY: 60 });
  const prevPinch = await wheelCheck(activeTwSel, { deltaX: -60, deltaY: 0, ctrlKey: true });
  const prevLen = await wheelCheck('#cards .pq-card[data-active="true"] label.pq-srow', { deltaX: -60, deltaY: 0 });
  await page.waitForTimeout(220);
  const twUnchanged = await page.evaluate(() => window.__playground.state().tw);
  if (!prevVert && !prevPinch && !prevLen && Math.abs(twUnchanged - twNonNat) < 1e-6) {
    ok('vertical scroll, pinch, and Length row left untouched by Twist wheel scrub');
  } else {
    fail(`unexpected wheel capture (vert=${prevVert}, pinch=${prevPinch}, len=${prevLen}, dTw=${(twUnchanged - twNonNat).toFixed(4)})`);
  }

  // Scrolling on an inactive card activates it and scrubs its Twist; stops Play too
  const keyBefore = await page.evaluate(() => window.__playground.state().key);
  await page.evaluate(() => window.__playground.playTwist());
  await page.waitForTimeout(60);
  const prevInactive = await wheelCheck('#cards .pq-card[data-active="false"] div.pq-srow', { deltaX: -70, deltaY: 0 });
  await page.waitForTimeout(240);
  const afterInactive = await page.evaluate(() => ({
    key: window.__playground.state().key,
    playing: !!document.querySelector('#cards .pq-play[aria-pressed="true"]'),
  }));
  if (prevInactive && afterInactive.key !== keyBefore && !afterInactive.playing) {
    ok(`trackpad scroll on inactive card activated ${afterInactive.key} and halted Twist play`);
  } else {
    fail(`inactive card trackpad scroll failed (${keyBefore} -> ${afterInactive.key}, playing=${afterInactive.playing})`);
  }

  // 8c. Multi-Twister marker continuity check (Twister 1 -> Twister 2 -> Twister 3 -> back to Twister 1: zero jump!)
  await page.click('[data-sig="3333"]');
  await page.click('[data-mode="fixed"]');
  await page.waitForTimeout(200);
  const readCones = () => page.evaluate(() => window.__playground.cones());
  const maxConeAng = (a, b) => {
    let worst = 0;
    for (let f = 0; f < 4; f++) {
      const ca = a.find((x) => x.feature === f).p, cb = b.find((x) => x.feature === f).p;
      const la = Math.hypot(ca[0], ca[1], ca[2]) || 1, lb = Math.hypot(cb[0], cb[1], cb[2]) || 1;
      const dot = Math.max(-1, Math.min(1, (ca[0]*cb[0] + ca[1]*cb[1] + ca[2]*cb[2]) / (la * lb)));
      const deg = Math.acos(dot) * 180 / Math.PI;
      if (deg > worst) worst = deg;
    }
    return worst;
  };
  let prevCones = await readCones();
  // Move Twister 1 (active card)
  await wheelCheck('#cards .pq-card[data-key="03|12"] div.pq-srow', { deltaX: -25, deltaY: 0 });
  await page.waitForTimeout(220);
  prevCones = await readCones();
  // Tiny 1px step on Twister 2 (01|23): should NOT jump (was 90-170° before canonical conformal sphere)!
  await wheelCheck('#cards .pq-card[data-key="01|23"] div.pq-srow', { deltaX: -1, deltaY: 0 });
  await page.waitForTimeout(220);
  let curCones = await readCones();
  const jump12 = maxConeAng(prevCones, curCones);
  // Larger move on Twister 2
  await wheelCheck('#cards .pq-card[data-key="01|23"] div.pq-srow', { deltaX: -30, deltaY: 0 });
  await page.waitForTimeout(220);
  prevCones = await readCones();
  // Tiny 1px step on Twister 3 (02|13): should NOT jump!
  await wheelCheck('#cards .pq-card[data-key="02|13"] div.pq-srow', { deltaX: -1, deltaY: 0 });
  await page.waitForTimeout(220);
  curCones = await readCones();
  const jump23 = maxConeAng(prevCones, curCones);
  // Move Twister 3, then tiny 1px step BACK on Twister 1 (03|12): should NOT jump!
  await wheelCheck('#cards .pq-card[data-key="02|13"] div.pq-srow', { deltaX: 25, deltaY: 0 });
  await page.waitForTimeout(220);
  prevCones = await readCones();
  await wheelCheck('#cards .pq-card[data-key="03|12"] div.pq-srow', { deltaX: -1, deltaY: 0 });
  await page.waitForTimeout(220);
  curCones = await readCones();
  const jump31 = maxConeAng(prevCones, curCones);
  if (jump12 < 3 && jump23 < 3 && jump31 < 3) {
    ok(`multi-Twister marker continuity verified (switches: ${jump12.toFixed(2)}°, ${jump23.toFixed(2)}°, ${jump31.toFixed(2)}°)`);
  } else {
    fail(`multi-Twister marker jump detected (${jump12.toFixed(2)}°, ${jump23.toFixed(2)}°, ${jump31.toFixed(2)}°)`);
  }

  // 8d. Center-stationary Twist framing after sliding vertically up/down (3333 mouse drag, trackpad wheel, card flip, and 2222)
  const checkCenterHold = async (label, { sig = '3333', mode = 'fixed', slideKind = 'drag', fx = 0, fy = 0, flipKey = null, playDuringSlide = false } = {}) => {
    await page.click(`[data-sig="${sig}"]`);
    await page.click(`[data-mode="${mode}"]`);
    await page.evaluate(() => window.__playground.resetPattern());
    await page.waitForTimeout(220);

    const patLoc = page.locator('#pattern');
    await patLoc.scrollIntoViewIfNeeded();
    const pb = await patLoc.boundingBox();
    const cx = pb.x + pb.width / 2, cy = pb.y + pb.height / 2;

    if (playDuringSlide) {
      await page.evaluate(() => window.__playground.playTwist());
      await page.waitForTimeout(120);
    }

    if (slideKind === 'drag' && (fx || fy)) {
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) {
        await page.mouse.move(cx + (fx * pb.width * i) / 10, cy + (fy * pb.height * i) / 10);
        await page.waitForTimeout(18);
      }
      await page.waitForTimeout(260); // rest before releasing so it doesn't coast
      await page.mouse.up();
      await page.mouse.move(2, 2);
      await page.waitForTimeout(220);
    } else if (slideKind === 'wheel' && (fx || fy)) {
      for (let i = 0; i < 8; i++) {
        await page.evaluate(({ dx, dy }) => {
          const el = document.getElementById('pattern');
          el.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: dy, bubbles: true, cancelable: true }));
        }, { dx: (fx * pb.width) / 8, dy: (fy * pb.height) / 8 });
        await page.waitForTimeout(22);
      }
      await page.waitForTimeout(380);
    }

    if (playDuringSlide) {
      await page.evaluate(() => window.__playground.stopTwist());
      await page.waitForTimeout(120);
    }

    const r = await page.evaluate(async (flipKey) => {
      const P = window.__playground;
      const wait = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const far = (p, q) => (p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : NaN);
      if (flipKey) { P.activateCard(flipKey); await wait(); }
      P.turn(0.004); await wait();
      const first = P.held();
      if (!first || !first.ends || !first.names) return { none: true };
      const others = [0, 1, 2, 3].filter((n) => !first.names.includes(n));
      let a = first.names.map((n, k) => P.coneAt(n, first.ends[k][0], first.ends[k][1]));
      let o = others.map((n) => P.coneAt(n));
      if (a.some((p) => !p) || o.some((p) => !p)) return { none: true };
      let said = Math.max(far(a[0], first.ends[0]), far(a[1], first.ends[1]));
      let stays = 0;
      const goes = [0, 0];
      const parts = new Set([`${first.part}:${first.names.join('')}`]);
      for (let i = 0; i < 6; i++) {
        P.turn(0.004); await wait();
        const h = P.held();
        const b = first.names.map((n, k) => P.coneAt(n, a[k][0], a[k][1]));
        const o2 = others.map((n, k) => P.coneAt(n, o[k][0], o[k][1]));
        if (b.some((p) => !p) || o2.some((p) => !p)) return { none: true };
        parts.add(h ? `${h.part}:${(h.names || []).join('')}` : 'none');
        for (const k of [0, 1]) {
          stays = Math.max(stays, far(b[k], a[k]));
          goes[k] = Math.max(goes[k], far(o2[k], o[k]));
          if (h && h.ends) said = Math.max(said, far(h.ends[k], b[k]));
        }
        a = b; o = o2;
      }
      parts.delete(`${first.part}:${first.names.join('')}`);
      return { part: first.part, names: first.names, tile: first.tile, changed: [...parts], stays, said, goes };
    }, flipKey);

    if (!r || r.none) {
      fail(`center-hold (${label}): missing held/coneAt data`);
    } else if (r.changed.length || !(r.stays < 0.25) || !(r.said < 0.8) || !(Math.min(...r.goes) > 0.05)) {
      fail(`center-hold (${label}): part=${r.part} stays=${r.stays.toFixed(2)}px said=${r.said.toFixed(2)}px goes=${r.goes.map((x) => x.toFixed(2)).join(',')} changed=${JSON.stringify(r.changed)}`);
    } else {
      ok(`center-hold (${label}): ${r.part} [${r.names.join('')}] tile=${r.tile} stays=${r.stays.toFixed(3)}px, other moves ${r.goes.map((x) => x.toFixed(2)).join('/')}px`);
    }
    return r;
  };

  const rDown = await checkCenterHold('3333 drag down', { sig: '3333', mode: 'fixed', slideKind: 'drag', fx: 0.02, fy: 0.30 });
  const rFar = await checkCenterHold('3333 far drag down (multi-tile)', { sig: '3333', mode: 'voronoi', slideKind: 'drag', fx: 0.01, fy: 0.72 });
  const rUp = await checkCenterHold('3333 wheel up', { sig: '3333', mode: 'voronoi', slideKind: 'wheel', fx: 0, fy: -0.34 });
  await checkCenterHold('3333 drag down during Play', { sig: '3333', mode: 'fixed', slideKind: 'drag', fx: 0.02, fy: 0.34, playDuringSlide: true });
  await checkCenterHold('3333 wheel down during Play', { sig: '3333', mode: 'cones', slideKind: 'wheel', fx: 0, fy: 0.32, playDuringSlide: true });
  await checkCenterHold('3333 drag down + switch Twister', { sig: '3333', mode: 'fixed', slideKind: 'drag', fx: 0.04, fy: 0.30, flipKey: '01|23' });
  await checkCenterHold('2222 wheel down during Play', { sig: '2222', mode: 'fixed', slideKind: 'wheel', fx: 0, fy: 0.35, playDuringSlide: true });
  // Confirm sliding vertically actually switched between pillows / re-anchored onto another tile or part!
  if (rDown && rUp && rFar && (rDown.part === 'second' || rDown.tile || rUp.part === 'second' || rUp.tile || rFar.tile)) {
    ok(`vertical slide re-anchored reference frame (down=${rDown.part}/tile=${rDown.tile}, far=${rFar.part}/tile=${rFar.tile}, up=${rUp.part}/tile=${rUp.tile})`);
  } else {
    fail(`vertical slide did not move off origin first pillow (down=${JSON.stringify(rDown)}, far=${JSON.stringify(rFar)}, up=${JSON.stringify(rUp)})`);
  }

  // 9. Fullscreen toggle check
  await page.click('#fs2');
  await page.waitForTimeout(150);
  const fsOn = await page.evaluate(() => document.getElementById('pane2').classList.contains('pane-fs'));
  if (fsOn) ok('pattern fullscreen enters cleanly');
  else fail('pattern fullscreen did not activate');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);

  if (!errors.length) ok('desktop zero console/page errors');
  else fail(`desktop errors: ${errors.join(' | ')}`);
  await ctx.close();
}

async function runMobileAndDark() {
  // Phone 390x844
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  const mPage = await mCtx.newPage();
  const mErrs = [];
  mPage.on('console', (m) => { if (m.type() === 'error') mErrs.push(m.text()); });
  mPage.on('pageerror', (e) => mErrs.push(e.message));
  await mPage.goto(pathToFileURL(HTML).href, { waitUntil: 'load' });
  await mPage.waitForTimeout(300);
  const overflowMob = await mPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  if (overflowMob) ok('mobile (390px) no horizontal overflow');
  else fail('mobile (390px) horizontal overflow');
  await mPage.screenshot({ path: path.join(SHOTS, '11-mobile.png'), fullPage: true });
  await mPage.click('[data-mode="draw"]');
  await mPage.waitForTimeout(200);
  await mPage.evaluate(() => window.__playground.selectStroke(0));
  await mPage.waitForTimeout(200);
  const overflowMobDraw = await mPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  if (overflowMobDraw) ok('mobile (390px) circle editor no horizontal overflow');
  else fail('mobile (390px) circle editor horizontal overflow');
  await mPage.screenshot({ path: path.join(SHOTS, '11b-mobile-editor.png'), fullPage: true });
  if (!mErrs.length) ok('mobile zero console/page errors');
  else fail(`mobile errors: ${mErrs.join(' | ')}`);
  await mCtx.close();

  // Dark mode desktop (Fixed circles + Draw circle editor)
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const dPage = await dCtx.newPage();
  await dPage.goto(pathToFileURL(HTML).href + '#k=3333&m=1203&l=3.85&tw=0.25&tab=fixed', { waitUntil: 'load' });
  await dPage.waitForTimeout(300);
  await dPage.screenshot({ path: path.join(SHOTS, '12-dark.png') });
  await dPage.click('[data-mode="draw"]');
  await dPage.waitForTimeout(200);
  await dPage.evaluate(() => window.__playground.selectStroke(0));
  await dPage.waitForTimeout(200);
  await dPage.screenshot({ path: path.join(SHOTS, '12b-draw-editor-dark.png') });
  ok('dark mode rendered');
  await dCtx.close();
}

try {
  await runDesktop();
  await runMobileAndDark();
} finally {
  await browser.close();
}

if (fails.length) {
  console.error(`\nFAILED (${fails.length}):\n- ${fails.join('\n- ')}`);
  process.exit(1);
}
console.log('\nALL CHECKS PASSED');
