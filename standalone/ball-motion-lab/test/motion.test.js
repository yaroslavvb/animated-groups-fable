import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBallMotion, sampleOffsets } from '../src/motion.js';

test('evaluateBallMotion scores sharp unblurred 60Hz higher ghosting than 2-pass tent blur', () => {
  const sharp = evaluateBallMotion({ speedPxPerSec: 1200, drawHz: 60, shutterFrames: 0, filterMode: 'none' });
  const tent = evaluateBallMotion({ speedPxPerSec: 1200, drawHz: 60, shutterFrames: 1.0, filterMode: 'tent2', tapsPerPass: 12 });
  assert.equal(sharp.stepPx, 20);
  assert.ok(sharp.score > 0.7, `unblurred 20px/frame jumps score severe (${sharp.score})`);
  assert.ok(tent.effectiveTaps === 156);
  assert.ok(tent.score < sharp.score * 0.45, `2-pass tent reduces ghosting score dramatically (${tent.score} vs ${sharp.score})`);
});

test('120Hz pacing halves stepPx and cuts ghosting relative to 60Hz', () => {
  const p60 = evaluateBallMotion({ speedPxPerSec: 960, drawHz: 60, shutterFrames: 1.0, filterMode: 'tent2', tapsPerPass: 12 });
  const p120 = evaluateBallMotion({ speedPxPerSec: 960, drawHz: 120, shutterFrames: 1.0, filterMode: 'tent2', tapsPerPass: 12 });
  assert.equal(p60.stepPx, 16);
  assert.equal(p120.stepPx, 8);
  assert.ok(p120.score < p60.score);
});

test('sampleOffsets builds N*(N+1) coprime samples for tent2 and interleaved jittered samples', () => {
  const tent = sampleOffsets({ filterMode: 'tent2', tapsPerPass: 5 });
  assert.equal(tent.length, 30);
  const jitA = sampleOffsets({ filterMode: 'jitter1', tapsPerPass: 4, pixelHash: 0.1 });
  const jitB = sampleOffsets({ filterMode: 'jitter1', tapsPerPass: 4, pixelHash: 0.9 });
  assert.equal(jitA.length, 4);
  assert.notDeepEqual(jitA, jitB);
});
