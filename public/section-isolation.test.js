import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXIT_SOURCE_DEDICATED,
  createSectionIsolationController,
  getNextFocusIndex,
  getPreviousModalStep
} from './section-isolation.js';

test('isolation enters and captures previous page state', () => {
  const ctrl = createSectionIsolationController();
  assert.equal(ctrl.isActive(), false);
  assert.equal(ctrl.shouldBlockNavigation(), false);

  const res = ctrl.enter({
    scrollX: 0,
    scrollY: 950,
    hash: '#features',
    href: 'http://localhost:3000/#features',
    triggerElementId: 'nav-start-playing-btn'
  });

  assert.equal(res.entered, true);
  assert.equal(ctrl.isActive(), true);
  assert.equal(ctrl.shouldBlockNavigation(), true);
  assert.deepEqual(ctrl.getSavedState(), {
    scrollX: 0,
    scrollY: 950,
    hash: '#features',
    href: 'http://localhost:3000/#features',
    triggerElementId: 'nav-start-playing-btn'
  });
});

test('non-dedicated exit attempts are rejected while isolated', () => {
  const ctrl = createSectionIsolationController();
  ctrl.enter({ scrollY: 420, hash: '#join', href: 'http://localhost:3000/#join' });

  for (const source of ['backdrop', 'escape', 'popstate', 'hashchange', 'other-button', '']) {
    assert.equal(ctrl.canExit(source), false);
    const res = ctrl.exit(source);
    assert.equal(res.exited, false);
    assert.equal(res.reason, 'dedicated-exit-required');
    assert.equal(ctrl.isActive(), true);
  }
});

test('dedicated exit button unlocks isolation and returns exact saved state', () => {
  const ctrl = createSectionIsolationController();
  ctrl.enter({
    scrollX: 12,
    scrollY: 1340,
    hash: '#join',
    href: 'http://localhost:3000/#join',
    triggerElementId: 'start-playing-btn'
  });

  assert.equal(ctrl.canExit(EXIT_SOURCE_DEDICATED), true);
  const res = ctrl.exit(EXIT_SOURCE_DEDICATED);
  assert.equal(res.exited, true);
  assert.equal(ctrl.isActive(), false);
  assert.equal(ctrl.shouldBlockNavigation(), false);
  assert.deepEqual(res.restore, {
    scrollX: 12,
    scrollY: 1340,
    hash: '#join',
    href: 'http://localhost:3000/#join',
    triggerElementId: 'start-playing-btn'
  });
});

test('keyboard guard blocks Escape, history shortcuts, outside keys, and background scroll keys', () => {
  const ctrl = createSectionIsolationController();
  ctrl.enter({ scrollY: 500 });

  assert.equal(ctrl.shouldBlockKeydown({ key: 'Escape', isInsideModal: true }).block, true);
  assert.equal(ctrl.shouldBlockKeydown({ key: 'ArrowLeft', altKey: true, isInsideModal: true }).block, true);
  assert.equal(ctrl.shouldBlockKeydown({ key: 'ArrowRight', altKey: true, isInsideModal: true }).block, true);
  assert.equal(ctrl.shouldBlockKeydown({ key: '[', metaKey: true, isInsideModal: true }).block, true);
  assert.equal(ctrl.shouldBlockKeydown({ key: 'Backspace', isEditableTarget: false, isInsideModal: true }).block, true);
  assert.equal(ctrl.shouldBlockKeydown({ key: 'Backspace', isEditableTarget: true, isInsideModal: true }).block, false);
  assert.equal(ctrl.shouldBlockKeydown({ key: 'PageDown', isEditableTarget: false, isInsideModal: true }).block, true);
  assert.equal(ctrl.shouldBlockKeydown({ key: ' ', isEditableTarget: false, isActivatableControl: false, isInsideModal: true }).block, true);
  assert.equal(ctrl.shouldBlockKeydown({ key: ' ', isEditableTarget: false, isActivatableControl: true, isInsideModal: true }).block, false);
  assert.equal(ctrl.shouldBlockKeydown({ key: 'a', isEditableTarget: true, isInsideModal: true }).block, false);
  assert.equal(ctrl.shouldBlockKeydown({ key: 'Enter', isInsideModal: false }).block, true);
  assert.equal(ctrl.shouldBlockKeydown({ key: 'Tab', isInsideModal: true }).action, 'trap-tab');
});

test('focus trap index wraps forward and backward correctly', () => {
  assert.equal(getNextFocusIndex(0, 4, false), 1);
  assert.equal(getNextFocusIndex(3, 4, false), 0);
  assert.equal(getNextFocusIndex(0, 4, true), 3);
  assert.equal(getNextFocusIndex(2, 4, true), 1);
  assert.equal(getNextFocusIndex(-1, 4, false), 0);
  assert.equal(getNextFocusIndex(-1, 4, true), 3);
  assert.equal(getNextFocusIndex(0, 0, false), -1);
});

test('getPreviousModalStep returns the exact previous step without exiting the modal', () => {
  assert.equal(getPreviousModalStep('step-license'), null);
  assert.equal(getPreviousModalStep('step-servers'), 'step-license');
  assert.equal(getPreviousModalStep('step-register'), 'step-servers');
  assert.equal(getPreviousModalStep('step-login'), 'step-servers');
  assert.equal(getPreviousModalStep('step-launch', 'step-register'), 'step-register');
  assert.equal(getPreviousModalStep('step-launch', 'step-login'), 'step-login');
  assert.equal(getPreviousModalStep('unknown-step'), null);
});
