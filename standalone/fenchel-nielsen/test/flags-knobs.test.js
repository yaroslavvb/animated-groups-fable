import test from 'node:test';
import assert from 'node:assert/strict';

import {
  defineFlag,
  flag,
  setFlags,
  resetFlags,
  getFlags,
  flagDefs,
  onFlagsChange,
} from '../src/flags.js';

import {
  defineKnob,
  knob,
  setKnob,
  setKnobs,
  forceKnobs,
  clearForcedKnobs,
  getKnobs,
  knobDefs,
  onKnobsChange,
} from '../src/knobs.js';

import {
  registerApi,
  getApi,
  attachApi,
} from '../src/api.js';

function withLocation(loc, fn) {
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'location');
  const prev = globalThis.location;
  if (loc === undefined) delete globalThis.location;
  else globalThis.location = loc;
  try {
    return fn();
  } finally {
    if (had) globalThis.location = prev;
    else delete globalThis.location;
  }
}

// ---- flags.js

test('flags.js: plain Node defaults, coercion, auto-register, and metadata', () => {
  withLocation(undefined, () => {
    resetFlags();
    assert.equal(defineFlag('f.bool', false, { desc: 'bool opt' }), false);
    assert.equal(defineFlag('f.num', 10, { min: 2, max: 20 }), 10);
    assert.equal(defineFlag('f.str', 'legacy', { values: ['legacy', 'v2'] }), 'legacy');

    assert.equal(flag('f.bool'), false);
    assert.equal(flag('f.num'), 10);
    assert.equal(flag('f.str'), 'legacy');

    // Auto-registers unseen flag on first flag(name, def) call.
    assert.equal(flag('f.auto', true), true);
    assert.equal(flag('f.auto'), true);

    const defs = flagDefs();
    assert.equal(defs['f.bool'].type, 'boolean');
    assert.equal(defs['f.bool'].def, false);
    assert.equal(defs['f.bool'].source, 'default');
    assert.equal(defs['f.bool'].desc, 'bool opt');
    assert.equal(defs['f.num'].type, 'number');
    assert.equal(defs['f.str'].type, 'string');
  });
});

test('flags.js: URL search & hash ?opt= parsing with hash precedence and type coercion', () => {
  withLocation(
    {
      search: '?opt=u.bool:1,u.off:false,u.num:7.5,u.clamped:99,u.str:v2,u.badnum:abc,u.bare,!u.neg&opt=u.multi:yes',
      hash: '#k=3333&opt=u.num:12,u.str:fast,u.hashOnly:on',
    },
    () => {
      assert.equal(defineFlag('u.bool', false), true);
      assert.equal(defineFlag('u.off', true), false);
      assert.equal(defineFlag('u.num', 4), 12);             // hash overrides search (7.5 -> 12)
      assert.equal(defineFlag('u.clamped', 5, { min: 1, max: 20 }), 20);
      assert.equal(defineFlag('u.str', 'base'), 'fast');    // hash overrides search (v2 -> fast)
      assert.equal(defineFlag('u.badnum', 42), 42);         // invalid number keeps default
      assert.equal(defineFlag('u.bare', false), true);
      assert.equal(defineFlag('u.neg', true), false);
      assert.equal(defineFlag('u.multi', false), true);
      assert.equal(defineFlag('u.hashOnly', false), true);
      assert.equal(flag('u.autoUrl', 'init'), 'init');

      const defs = flagDefs();
      assert.equal(defs['u.num'].source, 'url');
      assert.equal(defs['u.num'].value, 12);
      assert.equal(defs['u.autoUrl'].source, 'default');
    },
  );
  withLocation(undefined, () => resetFlags());
});

test('flags.js: live setFlags, onFlagsChange notifications, and resetFlags', () => {
  withLocation({ search: '?opt=live.a:1', hash: '' }, () => {
    assert.equal(defineFlag('live.a', false), true);
    assert.equal(defineFlag('live.n', 5, { min: 0, max: 10 }), 5);
    assert.equal(defineFlag('live.mode', 'base', { values: ['base', 'exp'] }), 'base');

    const events = [];
    const unsub = onFlagsChange((changed, snap) => {
      events.push({ changed: { ...changed }, snap: { ...snap } });
    });

    // Coercion on live setFlags + value validation.
    setFlags({ 'live.a': 0, 'live.n': '8', 'live.mode': 'exp' });
    assert.equal(flag('live.a'), false);
    assert.equal(flag('live.n'), 8);
    assert.equal(flag('live.mode'), 'exp');
    assert.equal(events.length, 1);
    assert.deepEqual(events[0].changed, { 'live.a': false, 'live.n': 8, 'live.mode': 'exp' });
    assert.equal(events[0].snap['live.n'], 8);
    assert.equal(flagDefs()['live.a'].source, 'live');

    // No-op update does not trigger subscriber.
    setFlags({ 'live.a': false, 'live.n': 8 });
    assert.equal(events.length, 1);

    // Invalid allowlist value falls back to def.
    setFlags({ 'live.mode': 'not-allowed' });
    assert.equal(flag('live.mode'), 'base');
    assert.equal(events.length, 2);

    // resetFlags({ keepUrl: true }) restores URL overrides while clearing live edits.
    resetFlags({ keepUrl: true });
    assert.equal(flag('live.a'), true);
    assert.equal(flag('live.n'), 5);
    assert.equal(flagDefs()['live.a'].source, 'url');
    assert.equal(events.length, 3);

    // Plain resetFlags() resets back to registered defaults.
    resetFlags();
    assert.equal(flag('live.a'), false);
    assert.equal(flag('live.n'), 5);
    assert.equal(flagDefs()['live.a'].source, 'default');
    assert.equal(events.length, 4);

    // Unsubscribe stops further notifications.
    unsub();
    setFlags({ 'live.a': true });
    assert.equal(events.length, 4);

    // Snapshot is a copy, not internal state.
    const snap = getFlags();
    snap['live.a'] = false;
    assert.equal(flag('live.a'), true);
    resetFlags();
  });
});

// ---- knobs.js

test('knobs.js: defineKnob validation, defaults, level coercion, and metadata', () => {
  withLocation(undefined, () => {
    clearForcedKnobs();
    assert.throws(() => defineKnob('bad.empty', []), TypeError);
    assert.throws(() => defineKnob('bad.def', ['a', 'b'], 'nope'), RangeError);

    assert.equal(defineKnob('fluid.pressureIters', [14, 10, 6, 4], 14), 14);
    assert.equal(defineKnob('chain.blurTaps', [12, 8, 6]), 12);
    assert.equal(defineKnob('chain.mode', ['full', 'half', 'low'], 'half'), 'half');
    assert.equal(defineKnob('fluid.bilinear', [false, true]), false);

    assert.equal(knob('fluid.pressureIters'), 14);
    assert.equal(knob('chain.blurTaps'), 12);
    assert.equal(knob('chain.mode'), 'half');
    assert.equal(knob('fluid.bilinear'), false);

    // Coercion via L-index, exact value, numeric string, nearest numeric snap, and boolean string.
    assert.equal(setKnob('fluid.pressureIters', 'L2'), 6);
    assert.equal(setKnob('fluid.pressureIters', 'l99'), 4);   // clamped to last level
    assert.equal(setKnob('fluid.pressureIters', '10'), 10);
    assert.equal(setKnob('fluid.pressureIters', 11), 10);     // nearest numeric level
    assert.equal(setKnob('fluid.pressureIters', 'bogus'), 10); // ignored invalid input
    assert.equal(setKnob('chain.mode', 'L2'), 'low');
    assert.equal(setKnob('chain.mode', 'invalid'), 'low');
    assert.equal(setKnob('fluid.bilinear', 'true'), true);
    assert.equal(setKnob('fluid.bilinear', '0'), false);

    // Defensive copy in knobDefs().
    const defs = knobDefs();
    defs['fluid.pressureIters'].levels.push(999);
    assert.deepEqual(knobDefs()['fluid.pressureIters'].levels, [14, 10, 6, 4]);
    assert.equal(defs['fluid.pressureIters'].def, 14);
    assert.equal(defs['fluid.pressureIters'].value, 10);
    assert.equal(defs['fluid.pressureIters'].isForced, false);

    // Clearing active value returns knob to default.
    assert.equal(setKnob('fluid.pressureIters', null), 14);
    assert.equal(setKnob('chain.mode', undefined), 'half');
  });
});

test('knobs.js: URL ?q= / hash q= forced overrides vs dynamic setKnob and clearForcedKnobs', () => {
  withLocation(
    {
      search: '?q=q.iters:10,q.taps:L2,q.mode:half,q.bad:nonsense',
      hash: '#k=3333&q=q.iters:L3,q.hashOnly:L1',
    },
    () => {
      assert.equal(defineKnob('q.iters', [14, 10, 6, 4], 14), 4);    // hash L3 overrides search 10
      assert.equal(defineKnob('q.taps', [12, 8, 6], 12), 6);         // search L2
      assert.equal(defineKnob('q.mode', ['full', 'half', 'low']), 'half');
      assert.equal(defineKnob('q.bad', [14, 10, 6], 14), 14);        // invalid URL value ignored
      assert.equal(defineKnob('q.hashOnly', [false, true]), true);

      assert.equal(knobDefs()['q.iters'].isForced, true);
      assert.equal(knobDefs()['q.iters'].forced, 4);
      assert.equal(knobDefs()['q.bad'].isForced, false);

      const events = [];
      const unsub = onKnobsChange((changed, snap) => {
        events.push({ changed: { ...changed }, snap: { ...snap } });
      });

      // Dynamic setKnob updates underlying active value, but forced override wins -> no change event!
      assert.equal(setKnob('q.iters', 10), 4);
      assert.equal(knob('q.iters'), 4);
      assert.equal(knobDefs()['q.iters'].active, 10);
      assert.equal(events.length, 0);

      // Selective clearForcedKnobs reveals the dynamic active value (10) and fires listener.
      clearForcedKnobs(['q.iters']);
      assert.equal(knob('q.iters'), 10);
      assert.equal(knobDefs()['q.iters'].isForced, false);
      assert.equal(events.length, 1);
      assert.deepEqual(events[0].changed, { 'q.iters': 10 });

      // forceKnobs overrides active value dynamically.
      forceKnobs({ 'q.iters': 'L0', 'q.bad': 6 });
      assert.equal(knob('q.iters'), 14);
      assert.equal(knob('q.bad'), 6);
      assert.equal(events.length, 2);
      assert.deepEqual(events[1].changed, { 'q.iters': 14, 'q.bad': 6 });

      // Passing null in forceKnobs unforces a single key.
      forceKnobs({ 'q.bad': null });
      assert.equal(knob('q.bad'), 14);
      assert.equal(knobDefs()['q.bad'].isForced, false);
      assert.equal(events.length, 3);

      // clearForcedKnobs() clears all remaining forced overrides (including URL-forced ones).
      clearForcedKnobs();
      assert.equal(knob('q.iters'), 10);   // falls back to dynamic active value
      assert.equal(knob('q.taps'), 12);    // falls back to default
      assert.equal(knob('q.mode'), 'full');
      assert.equal(knob('q.hashOnly'), false);
      assert.equal(events.length, 4);
      assert.deepEqual(events[3].changed, {
        'q.iters': 10,
        'q.taps': 12,
        'q.mode': 'full',
        'q.hashOnly': false,
      });

      // Unsubscribe works and getKnobs returns a defensive copy.
      unsub();
      setKnobs({ 'q.taps': 8 });
      assert.equal(events.length, 4);
      const snap = getKnobs();
      snap['q.taps'] = 999;
      assert.equal(knob('q.taps'), 8);
    },
  );
  withLocation(undefined, () => clearForcedKnobs());
});

// ---- api.js

test('api.js: merging slices, getters, duplicate guard, override, and attachApi', () => {
  const warnings = [];
  const origWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    let counter = 1;
    registerApi({
      alpha: () => 'a',
      get liveCount() { return counter; },
    });
    registerApi({
      beta: 42,
    });

    const api = getApi();
    assert.equal(api.alpha(), 'a');
    assert.equal(api.beta, 42);
    assert.equal(api.liveCount, 1);
    counter = 7;
    assert.equal(api.liveCount, 7, 'getter descriptor stays dynamic');
    assert.equal(warnings.length, 0);

    // Accidental duplicate warns and preserves existing property.
    registerApi({ beta: 99, gamma: 'ok' });
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /duplicate key "beta"/);
    assert.equal(api.beta, 42);
    assert.equal(api.gamma, 'ok');

    // Explicit { override: true } replaces silently (including replacing a getter or value).
    registerApi({ beta: 100, get liveCount() { return counter * 10; } }, { override: true });
    assert.equal(warnings.length, 1);
    assert.equal(api.beta, 100);
    assert.equal(api.liveCount, 70);

    // attachApi attaches the shared registry so subsequent registrations appear live.
    const fakeWin = {};
    const attached = attachApi(fakeWin, 'fn');
    assert.equal(attached, api);
    assert.equal(fakeWin.fn, api);
    registerApi({ delta: 'late' });
    assert.equal(fakeWin.fn.delta, 'late');
  } finally {
    console.warn = origWarn;
  }
});
