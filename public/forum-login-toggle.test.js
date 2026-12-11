import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOGIN_WIDGET_STORAGE_KEY,
  readLoginHiddenPreference,
  writeLoginHiddenPreference,
  getNextLoginHiddenState,
  getToggleAccessibilityState
} from './forum-login-toggle.js';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); }
  };
}

test('defaults to visible when localStorage is empty or unavailable', () => {
  assert.equal(readLoginHiddenPreference(null), false);
  assert.equal(readLoginHiddenPreference(createMemoryStorage()), false);
  assert.equal(
    readLoginHiddenPreference(createMemoryStorage({ [LOGIN_WIDGET_STORAGE_KEY]: 'false' })),
    false
  );
});

test('reads and writes hidden preference safely in localStorage', () => {
  const storage = createMemoryStorage();
  assert.equal(writeLoginHiddenPreference(storage, true), true);
  assert.equal(storage.getItem(LOGIN_WIDGET_STORAGE_KEY), 'true');
  assert.equal(readLoginHiddenPreference(storage), true);

  assert.equal(writeLoginHiddenPreference(storage, false), true);
  assert.equal(storage.getItem(LOGIN_WIDGET_STORAGE_KEY), 'false');
  assert.equal(readLoginHiddenPreference(storage), false);
});

test('handles throwing storage gracefully', () => {
  const brokenStorage = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota'); }
  };
  assert.equal(readLoginHiddenPreference(brokenStorage), false);
  assert.equal(writeLoginHiddenPreference(brokenStorage, true), false);
});

test('toggles hidden state cleanly on consecutive clicks', () => {
  const firstClick = getNextLoginHiddenState(false);
  assert.equal(firstClick, true);
  const secondClick = getNextLoginHiddenState(firstClick);
  assert.equal(secondClick, false);
});

test('returns accurate accessibility attributes for visible and hidden states', () => {
  assert.deepEqual(getToggleAccessibilityState(false), {
    ariaExpanded: 'true',
    ariaPressed: 'false',
    ariaLabel: 'Hide Login widget',
    title: 'Hide Login'
  });
  assert.deepEqual(getToggleAccessibilityState(true), {
    ariaExpanded: 'false',
    ariaPressed: 'true',
    ariaLabel: 'Show Login widget',
    title: 'Show Login'
  });
});
