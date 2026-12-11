export const EXIT_SOURCE_DEDICATED = 'dedicated-exit-button';

const SCROLL_KEYS = new Set([
  'PageUp',
  'PageDown',
  'Home',
  'End',
  'ArrowUp',
  'ArrowDown',
  ' '
]);

export function getNextFocusIndex(currentIndex, total, shiftKey) {
  if (!Number.isInteger(total) || total <= 0) return -1;
  if (!Number.isInteger(currentIndex) || currentIndex < 0 || currentIndex >= total) {
    return shiftKey ? total - 1 : 0;
  }
  return shiftKey
    ? (currentIndex - 1 + total) % total
    : (currentIndex + 1) % total;
}

export function getPreviousModalStep(currentStep, lastAuthStep = 'step-register') {
  switch (currentStep) {
    case 'step-servers':
      return 'step-license';
    case 'step-register':
    case 'step-login':
      return 'step-servers';
    case 'step-launch':
      return lastAuthStep === 'step-login' ? 'step-login' : 'step-register';
    case 'step-license':
    default:
      return null;
  }
}

export function createSectionIsolationController() {
  let active = false;
  let savedState = null;

  return {
    isActive() {
      return active;
    },

    getSavedState() {
      return savedState ? { ...savedState } : null;
    },

    enter(snapshot = {}) {
      if (active) {
        return { entered: false, reason: 'already-active' };
      }
      savedState = {
        scrollX: Number.isFinite(snapshot.scrollX) ? snapshot.scrollX : 0,
        scrollY: Number.isFinite(snapshot.scrollY) ? snapshot.scrollY : 0,
        hash: typeof snapshot.hash === 'string' ? snapshot.hash : '',
        href: typeof snapshot.href === 'string' ? snapshot.href : '',
        triggerElementId: snapshot.triggerElementId || null
      };
      active = true;
      return { entered: true, savedState: { ...savedState } };
    },

    canExit(source) {
      return active && source === EXIT_SOURCE_DEDICATED;
    },

    exit(source) {
      if (!active) {
        return { exited: false, reason: 'not-active' };
      }
      if (source !== EXIT_SOURCE_DEDICATED) {
        return { exited: false, reason: 'dedicated-exit-required' };
      }
      const restore = savedState ? { ...savedState } : null;
      active = false;
      savedState = null;
      return { exited: true, restore };
    },

    shouldBlockNavigation() {
      return active;
    },

    shouldBlockKeydown(eventInfo = {}) {
      if (!active) {
        return { block: false, action: 'none' };
      }

      const {
        key = '',
        altKey = false,
        ctrlKey = false,
        metaKey = false,
        isEditableTarget = false,
        isActivatableControl = false,
        isInsideModal = false
      } = eventInfo;

      if (key === 'Escape') {
        return { block: true, action: 'block-escape' };
      }

      if (key === 'Tab') {
        return { block: false, action: 'trap-tab' };
      }

      if (
        (altKey && (key === 'ArrowLeft' || key === 'ArrowRight')) ||
        (metaKey && (key === '[' || key === ']')) ||
        (key === 'Backspace' && !isEditableTarget)
      ) {
        return { block: true, action: 'block-nav-shortcut' };
      }

      if (!isInsideModal) {
        return { block: true, action: 'block-outside-key' };
      }

      if (SCROLL_KEYS.has(key) && !isEditableTarget) {
        if (key === ' ' && isActivatableControl) {
          return { block: false, action: 'allow-control' };
        }
        return { block: true, action: 'block-scroll-key' };
      }

      if ((ctrlKey || metaKey) && (key === 'l' || key === 'L')) {
        return { block: true, action: 'block-nav-shortcut' };
      }

      return { block: false, action: 'allow' };
    }
  };
}

function isEditableElement(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return !['button', 'submit', 'reset', 'checkbox', 'radio'].includes(type);
  }
  return Boolean(el.isContentEditable);
}

function isActivatableElement(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = el.tagName;
  if (tag === 'BUTTON' || tag === 'A') return true;
  if (tag === 'INPUT') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return ['button', 'submit', 'reset', 'checkbox', 'radio'].includes(type);
  }
  return el.getAttribute('role') === 'button';
}

function getFocusableElements(container) {
  if (!container) return [];
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(', ');

  return Array.from(container.querySelectorAll(selector)).filter((el) => {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  });
}

function findScrollableAncestorInside(target, boundary) {
  let node = target;
  while (node && node !== boundary && node.nodeType === 1) {
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export function bindDomSectionIsolation({ modalEl, exitBtnEl, onAfterEnter, onAfterExit }) {
  const controller = createSectionIsolationController();
  const lockedSiblings = [];
  let previousFocusEl = null;
  let savedHtmlOverflow = '';
  let savedBodyOverflow = '';
  let savedHtmlOverscroll = '';
  let savedBodyOverscroll = '';
  let previousHistoryState = null;
  let lastHistoryLength = 0;
  let touchStartY = 0;

  if (modalEl) {
    modalEl.setAttribute('role', 'dialog');
    modalEl.setAttribute('aria-modal', 'true');
    if (!modalEl.hasAttribute('tabindex')) {
      modalEl.setAttribute('tabindex', '-1');
    }
  }

  function ensureModalTopLevel() {
    if (modalEl && modalEl.parentElement !== document.body) {
      document.body.appendChild(modalEl);
    }
  }

  function lockBackgroundSiblings() {
    lockedSiblings.length = 0;
    const children = Array.from(document.body.children);
    for (const child of children) {
      if (child === modalEl) continue;
      if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE' || child.tagName === 'LINK') continue;
      lockedSiblings.push({
        el: child,
        hadInert: child.hasAttribute('inert'),
        prevAriaHidden: child.getAttribute('aria-hidden'),
        prevPointerEvents: child.style.pointerEvents
      });
      child.inert = true;
      child.setAttribute('inert', '');
      child.setAttribute('aria-hidden', 'true');
      child.style.pointerEvents = 'none';
    }
  }

  function unlockBackgroundSiblings() {
    for (const item of lockedSiblings) {
      if (!item.hadInert) {
        item.el.inert = false;
        item.el.removeAttribute('inert');
      }
      if (item.prevAriaHidden === null) {
        item.el.removeAttribute('aria-hidden');
      } else {
        item.el.setAttribute('aria-hidden', item.prevAriaHidden);
      }
      item.el.style.pointerEvents = item.prevPointerEvents;
    }
    lockedSiblings.length = 0;
  }

  function lockScroll() {
    savedHtmlOverflow = document.documentElement.style.overflow;
    savedBodyOverflow = document.body.style.overflow;
    savedHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    savedBodyOverscroll = document.body.style.overscrollBehavior;

    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    document.body.style.overscrollBehavior = 'none';
  }

  function unlockScroll(scrollX, scrollY) {
    document.documentElement.style.overflow = savedHtmlOverflow;
    document.body.style.overflow = savedBodyOverflow;
    document.documentElement.style.overscrollBehavior = savedHtmlOverscroll;
    document.body.style.overscrollBehavior = savedBodyOverscroll;
    window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
  }

  function focusInsideModal() {
    if (!modalEl) return;
    const focusables = getFocusableElements(modalEl);
    const target = focusables.find((el) => el !== exitBtnEl) || focusables[0] || modalEl;
    if (target && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  function handleKeydown(e) {
    if (!controller.isActive()) return;
    const target = e.target;
    const isInsideModal = Boolean(modalEl && modalEl.contains(target));
    const decision = controller.shouldBlockKeydown({
      key: e.key,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      isEditableTarget: isEditableElement(target),
      isActivatableControl: isActivatableElement(target),
      isInsideModal
    });

    if (decision.action === 'trap-tab') {
      const focusables = getFocusableElements(modalEl);
      if (focusables.length === 0) {
        e.preventDefault();
        modalEl.focus({ preventScroll: true });
        return;
      }
      const currentIdx = focusables.indexOf(document.activeElement);
      const nextIdx = getNextFocusIndex(currentIdx, focusables.length, e.shiftKey);
      e.preventDefault();
      focusables[nextIdx].focus({ preventScroll: true });
      return;
    }

    if (decision.block) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') {
        e.stopImmediatePropagation();
      }
      if (!isInsideModal) {
        focusInsideModal();
      }
    }
  }

  function handleFocusIn(e) {
    if (!controller.isActive()) return;
    if (modalEl && !modalEl.contains(e.target)) {
      e.stopPropagation();
      focusInsideModal();
    }
  }

  function handleOutsidePointer(e) {
    if (!controller.isActive()) return;
    if (modalEl && !modalEl.contains(e.target)) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') {
        e.stopImmediatePropagation();
      }
    }
  }

  function handleWheel(e) {
    if (!controller.isActive()) return;
    const scrollable = findScrollableAncestorInside(e.target, modalEl);
    if (!scrollable) {
      e.preventDefault();
      return;
    }
    const atTop = scrollable.scrollTop <= 0 && e.deltaY < 0;
    const atBottom =
      scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 &&
      e.deltaY > 0;
    if (atTop || atBottom) {
      e.preventDefault();
    }
  }

  function handleTouchStart(e) {
    if (!controller.isActive()) return;
    if (e.touches && e.touches.length > 0) {
      touchStartY = e.touches[0].clientY;
    }
  }

  function handleTouchMove(e) {
    if (!controller.isActive()) return;
    const scrollable = findScrollableAncestorInside(e.target, modalEl);
    if (!scrollable) {
      e.preventDefault();
      return;
    }
    const currentY = e.touches && e.touches.length > 0 ? e.touches[0].clientY : touchStartY;
    const deltaY = touchStartY - currentY;
    const atTop = scrollable.scrollTop <= 0 && deltaY < 0;
    const atBottom =
      scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 &&
      deltaY > 0;
    if (atTop || atBottom) {
      e.preventDefault();
    }
  }

  function handlePopState(e) {
    if (!controller.isActive()) return;
    const saved = controller.getSavedState();
    const lockUrl = (saved && saved.href) || window.location.href;
    const wasForwardPush = window.history.length > lastHistoryLength;
    try {
      if (wasForwardPush) {
        // Direct hash/URL push while isolated: overwrite in-place so the blocked hash never stays in history
        window.history.replaceState({ __isolatedSection: 'gta-modal', returnUrl: lockUrl }, '', lockUrl);
      } else {
        // Browser Back/Forward attempt while isolated: re-assert the sentinel entry
        window.history.pushState({ __isolatedSection: 'gta-modal', returnUrl: lockUrl }, '', lockUrl);
      }
      lastHistoryLength = window.history.length;
    } catch {
      // Ignore restricted history environments
    }
    if (e && typeof e.stopImmediatePropagation === 'function') {
      e.stopImmediatePropagation();
    }
    focusInsideModal();
  }

  function handleHashChange(e) {
    if (!controller.isActive()) return;
    const saved = controller.getSavedState();
    if (saved && saved.href && window.location.href !== saved.href) {
      try {
        window.history.replaceState({ __isolatedSection: 'gta-modal', returnUrl: saved.href }, '', saved.href);
        lastHistoryLength = window.history.length;
      } catch {
        // Ignore restricted history environments
      }
    }
    if (e && typeof e.stopImmediatePropagation === 'function') {
      e.stopImmediatePropagation();
    }
  }

  window.addEventListener('keydown', handleKeydown, true);
  document.addEventListener('focusin', handleFocusIn, true);
  document.addEventListener('pointerdown', handleOutsidePointer, true);
  document.addEventListener('mousedown', handleOutsidePointer, true);
  document.addEventListener('click', handleOutsidePointer, true);
  window.addEventListener('wheel', handleWheel, { passive: false, capture: true });
  window.addEventListener('touchstart', handleTouchStart, { passive: true, capture: true });
  window.addEventListener('touchmove', handleTouchMove, { passive: false, capture: true });
  window.addEventListener('popstate', handlePopState, true);
  window.addEventListener('hashchange', handleHashChange, true);

  function enter(triggerEl) {
    ensureModalTopLevel();
    const result = controller.enter({
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      hash: window.location.hash,
      href: window.location.href,
      triggerElementId: triggerEl && triggerEl.id ? triggerEl.id : null
    });
    if (!result.entered) return result;

    previousFocusEl = triggerEl || document.activeElement;
    previousHistoryState = window.history.state;
    lockScroll();
    lockBackgroundSiblings();

    try {
      window.history.pushState(
        { __isolatedSection: 'gta-modal', returnUrl: result.savedState.href },
        '',
        result.savedState.href
      );
      lastHistoryLength = window.history.length;
    } catch {
      lastHistoryLength = window.history.length;
    }

    if (modalEl) {
      modalEl.style.display = 'flex';
      modalEl.dataset.isolated = 'true';
    }

    if (typeof onAfterEnter === 'function') {
      onAfterEnter();
    }

    requestAnimationFrame(() => {
      focusInsideModal();
    });

    return result;
  }

  function exit(source) {
    const result = controller.exit(source);
    if (!result.exited) return result;

    if (modalEl) {
      modalEl.style.display = 'none';
      delete modalEl.dataset.isolated;
    }

    unlockBackgroundSiblings();

    const restore = result.restore || { scrollX: 0, scrollY: 0, href: '' };

    try {
      if (restore.href) {
        window.history.replaceState(previousHistoryState, '', restore.href);
      }
    } catch {
      // Ignore restricted history environments
    }
    previousHistoryState = null;

    unlockScroll(restore.scrollX, restore.scrollY);

    if (typeof onAfterExit === 'function') {
      onAfterExit(restore);
    }

    const focusTarget =
      (previousFocusEl && document.contains(previousFocusEl) ? previousFocusEl : null) ||
      (restore.triggerElementId ? document.getElementById(restore.triggerElementId) : null);
    if (focusTarget && typeof focusTarget.focus === 'function') {
      focusTarget.focus({ preventScroll: true });
    }
    previousFocusEl = null;

    return result;
  }

  if (exitBtnEl) {
    exitBtnEl.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      exit(EXIT_SOURCE_DEDICATED);
    });
  }

  return {
    enter,
    exit,
    isActive: () => controller.isActive(),
    canExit: (source) => controller.canExit(source),
    shouldBlockNavigation: () => controller.shouldBlockNavigation()
  };
}
