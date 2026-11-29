import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isIosThirdPartyWebKit,
  buildCoiFlipUrl,
  stripTransientNonce,
  shouldAutoUnlockOnLoad,
  verifyLandingMeta,
  canAutoRelock,
  saveFlipState,
  consumeFlipState,
  RESTORE_KEY,
} from '../src/ios-120hz.js';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

describe('ios-120hz UA detection', () => {
  it('matches iPadOS/iOS Chrome, Firefox, and Edge WKWebView user agents', () => {
    assert.equal(
      isIosThirdPartyWebKit('Mozilla/5.0 (iPad; CPU OS 26_6_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0.8127.35 Mobile/15E148 Safari/604.1'),
      true,
    );
    assert.equal(
      isIosThirdPartyWebKit('Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/135.0 Mobile/15E148 Safari/605.1.15'),
      true,
    );
    assert.equal(
      isIosThirdPartyWebKit('Mozilla/5.0 (iPad; CPU OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/133.0.0.0 Mobile/15E148 Safari/605.1.15'),
      true,
    );
  });

  it('does not match desktop Chrome, macOS Safari, iPad Safari, or Android Chrome', () => {
    assert.equal(
      isIosThirdPartyWebKit('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36'),
      false,
    );
    assert.equal(
      isIosThirdPartyWebKit('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15'),
      false,
    );
    assert.equal(
      isIosThirdPartyWebKit('Mozilla/5.0 (iPad; CPU OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1'),
      false,
    );
    assert.equal(
      isIosThirdPartyWebKit('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Mobile Safari/537.36'),
      false,
    );
  });
});

describe('ios-120hz single-hop COOP URL & nonce helpers', () => {
  it('flips coi 0 <-> 1 while preserving full hash and unrelated params', () => {
    const base = 'https://yaroslavvb.github.io/animated-groups-fable/two-features-two-handles.html?foo=bar#k=3333&m=0123&l=2.634&tw=-0.0424&debug=1';
    const isolated = buildCoiFlipUrl(base, true, 'abc123');
    assert.equal(
      isolated,
      'https://yaroslavvb.github.io/animated-groups-fable/two-features-two-handles.html?foo=bar&coi=1&n=abc123#k=3333&m=0123&l=2.634&tw=-0.0424&debug=1',
    );
    const shared = buildCoiFlipUrl(isolated, false, 'def456');
    assert.equal(
      shared,
      'https://yaroslavvb.github.io/animated-groups-fable/two-features-two-handles.html?foo=bar&coi=0&n=def456#k=3333&m=0123&l=2.634&tw=-0.0424&debug=1',
    );
  });

  it('strips only the transient n param after landing', () => {
    const landed = 'https://yaroslavvb.github.io/animated-groups-fable/two-features-two-handles.html?coi=1&n=abc123#debug';
    assert.equal(
      stripTransientNonce(landed),
      'https://yaroslavvb.github.io/animated-groups-fable/two-features-two-handles.html?coi=1#debug',
    );
    assert.equal(stripTransientNonce('https://example.com/page.html?coi=1#debug'), null);
  });
});

describe('ios-120hz boot auto-unlock & anti-loop guards', () => {
  const baseEnv = {
    isIosWk: true,
    inCrossOriginFrame: false,
    isSecureContext: true,
    hasServiceWorker: true,
    isOnline: true,
    crossOriginIsolated: false,
    href: 'https://yaroslavvb.github.io/animated-groups-fable/two-features-two-handles.html#debug',
    meta: { flipCount: 0, lastFlipTs: 0, lastBootTs: 0, autoDisabled: false },
    now: 100_000,
  };

  it('unlocks on fresh CriOS top-level HTTPS load when not isolated', () => {
    assert.equal(shouldAutoUnlockOnLoad(baseEnv), true);
  });

  it('does NOT bounce back when intentionally landed on ?coi=0', () => {
    assert.equal(
      shouldAutoUnlockOnLoad({ ...baseEnv, href: 'https://yaroslavvb.github.io/animated-groups-fable/two-features-two-handles.html?coi=0#debug' }),
      false,
    );
  });

  it('skips when already isolated, inside cross-origin iframe, non-CriOS, offline, or within retry window', () => {
    assert.equal(shouldAutoUnlockOnLoad({ ...baseEnv, crossOriginIsolated: true }), false);
    assert.equal(shouldAutoUnlockOnLoad({ ...baseEnv, inCrossOriginFrame: true }), false);
    assert.equal(shouldAutoUnlockOnLoad({ ...baseEnv, isIosWk: false }), false);
    assert.equal(shouldAutoUnlockOnLoad({ ...baseEnv, isOnline: false }), false);
    assert.equal(shouldAutoUnlockOnLoad({ ...baseEnv, meta: { ...baseEnv.meta, lastBootTs: 95_000 } }), false);
    assert.equal(shouldAutoUnlockOnLoad({ ...baseEnv, meta: { ...baseEnv.meta, autoDisabled: true } }), false);
  });

  it('disables auto-flips if an expected COOP transition failed to isolate', () => {
    const res = verifyLandingMeta({ flipCount: 1, lastFlipTs: 99_000, lastBootTs: 99_000, expectedCoi: true }, false, 100_000);
    assert.equal(res.mismatched, true);
    assert.equal(res.meta.autoDisabled, true);

    const ok = verifyLandingMeta({ flipCount: 1, lastFlipTs: 99_000, lastBootTs: 99_000, expectedCoi: true }, true, 100_000);
    assert.equal(ok.mismatched, false);
    assert.equal(ok.meta.autoDisabled, false);
  });
});

describe('ios-120hz tab-return auto-relock & state restore', () => {
  it('blocks auto-relock while reading Tutorial, editing custom input, offline, or inside cooldown', () => {
    const ok = {
      supported: true,
      autoEnabled: true,
      autoDisabled: false,
      isOnline: true,
      tab: 'debug',
      editingCustomInput: false,
      lastFlipTs: 90_000,
      now: 100_000,
    };
    assert.equal(canAutoRelock(ok), true);
    assert.equal(canAutoRelock({ ...ok, tab: 'tutorial' }), false);
    assert.equal(canAutoRelock({ ...ok, editingCustomInput: true }), false);
    assert.equal(canAutoRelock({ ...ok, isOnline: false }), false);
    assert.equal(canAutoRelock({ ...ok, autoEnabled: false }), false);
    assert.equal(canAutoRelock({ ...ok, lastFlipTs: 99_200 }), false);
  });

  it('saves and consumes one-shot view restore state with nonce & TTL enforcement', () => {
    const store = makeMemoryStorage();
    saveFlipState(store, { nonce: 'tok1', reason: 'tab-auto', state: { debugMode: 'twist', debugScaleMode: 'half' } }, 50_000);
    // Different tab / mismatched nonce leaves snapshot untouched
    assert.equal(consumeFlipState(store, 50_500, 'other'), null);
    assert.notEqual(store.getItem(RESTORE_KEY), null);
    // Matching nonce consumes it once
    const first = consumeFlipState(store, 51_000, 'tok1');
    assert.equal(first.reason, 'tab-auto');
    assert.equal(first.state.debugMode, 'twist');
    // Second read is null (one-shot)
    assert.equal(consumeFlipState(store, 51_500, 'tok1'), null);

    // Expired entry is discarded
    saveFlipState(store, { nonce: 'tok2', reason: 'boot', state: { debugMode: 'pan' } }, 10_000);
    assert.equal(consumeFlipState(store, 50_000, 'tok2'), null);
    assert.equal(store.getItem(RESTORE_KEY), null);
  });
});
