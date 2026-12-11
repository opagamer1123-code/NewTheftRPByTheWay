/**
 * Pure state and persistence helpers for toggling the Forum Login widget
 * via the existing far-right blue toggle button beside New Posts.
 */

export const LOGIN_WIDGET_STORAGE_KEY = 'theftrp_forum_login_hidden';

export function readLoginHiddenPreference(storage) {
  if (!storage || typeof storage.getItem !== 'function') {
    return false;
  }
  try {
    return storage.getItem(LOGIN_WIDGET_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeLoginHiddenPreference(storage, isHidden) {
  if (!storage || typeof storage.setItem !== 'function') {
    return false;
  }
  try {
    storage.setItem(LOGIN_WIDGET_STORAGE_KEY, isHidden ? 'true' : 'false');
    return true;
  } catch {
    return false;
  }
}

export function getNextLoginHiddenState(currentHidden) {
  return !Boolean(currentHidden);
}

export function getToggleAccessibilityState(isHidden) {
  const hidden = Boolean(isHidden);
  return {
    ariaExpanded: hidden ? 'false' : 'true',
    ariaPressed: hidden ? 'true' : 'false',
    ariaLabel: hidden ? 'Show Login widget' : 'Hide Login widget',
    title: hidden ? 'Show Login' : 'Hide Login'
  };
}
