import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shortcutModifierLabel } from '../src/lib/platform.ts';

const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function setNavigator(value) {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value });
}

afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'navigator', original); else delete globalThis.navigator;
});

describe('platform shortcut modifier', () => {
  it('uses ⌘ on macOS (navigator.platform)', () => {
    setNavigator({ platform: 'MacIntel' });
    assert.equal(shortcutModifierLabel(), '⌘');
  });
  it('uses ⌘ on iOS / iPadOS', () => {
    for (const platform of ['iPhone', 'iPad', 'iPod']) {
      setNavigator({ platform });
      assert.equal(shortcutModifierLabel(), '⌘', platform);
    }
  });
  it('prefers userAgentData.platform when present', () => {
    setNavigator({ platform: '', userAgentData: { platform: 'macOS' } });
    assert.equal(shortcutModifierLabel(), '⌘');
    setNavigator({ platform: 'MacIntel', userAgentData: { platform: 'Windows' } });
    assert.equal(shortcutModifierLabel(), 'Ctrl');
  });
  it('uses Ctrl on Windows and Linux', () => {
    for (const platform of ['Win32', 'Linux x86_64', 'Linux armv81', 'CrOS']) {
      setNavigator({ platform });
      assert.equal(shortcutModifierLabel(), 'Ctrl', platform);
    }
  });
  it('defaults to Ctrl when the platform is unknown or navigator is missing', () => {
    setNavigator({});
    assert.equal(shortcutModifierLabel(), 'Ctrl');
    delete globalThis.navigator;
    assert.equal(shortcutModifierLabel(), 'Ctrl');
  });
});
