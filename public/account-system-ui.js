/**
 * Grand RolePlay — Complete User Account System Controller
 * Uses the existing Firebase Auth, Firestore, and Firebase Storage app instance
 * exposed via window.__theftFirebase (zero duplicate Firebase configs).
 */

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  limit,
  getDocs,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  verifyBeforeUpdateEmail,
  sendEmailVerification
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

import {
  ACCOUNT_NAV_GROUPS,
  ADMIN_NAV_ITEM,
  parseAccountRoute,
  isAdminStaffRole,
  canReviewUsernameRequest,
  normalizeUsernameKey,
  validateUsernameCandidate,
  validateAccountDetailsInput,
  validateImageUploadFile,
  validateSignatureInput,
  validatePrivacySettings,
  validatePreferencesSettings,
  buildUsernameRequestCreatePayload,
  buildUsernameRequestDecisionPayload,
  buildPublicProfileView,
  buildPublicProfileDocPayload,
  sanitizeWebsiteUrl
} from './account-system-helpers.js';
import { formatFirebaseAuthError } from './auth-account-helpers.js';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Moscow',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney'
];

const PAGE_TITLES = {
  profile: 'Your profile',
  'direct-messages': 'Search direct messages',
  'news-feed': 'Your news feed',
  'latest-activity': 'Latest activity',
  overview: 'Your account',
  alerts: 'Alerts',
  reactions: 'Reactions received',
  bookmarks: 'Bookmarks',
  details: 'Account details',
  security: 'Password and security',
  privacy: 'Privacy',
  preferences: 'Preferences',
  signature: 'Signature',
  following: 'Following',
  ignoring: 'Ignoring',
  'admin-requests': 'Username change requests'
};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val === undefined || val === null || val === false) continue;
    if (key === 'className') node.className = val;
    else if (key === 'text') node.textContent = String(val);
    else if (key === 'dataset') {
      for (const [dk, dv] of Object.entries(val)) node.dataset[dk] = String(dv);
    } else if (key.startsWith('on') && typeof val === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (key in node && key !== 'list' && key !== 'type' && key !== 'role') {
      node[key] = val;
    } else {
      node.setAttribute(key, val === true ? '' : String(val));
    }
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function formatTs(ts) {
  if (!ts) return 'Just now';
  try {
    const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
    if (Number.isNaN(date.getTime())) return 'Just now';
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return 'Just now';
  }
}

function sortByCreatedDesc(items) {
  return [...items].sort((a, b) => {
    const at = a.createdAt && typeof a.createdAt.toMillis === 'function' ? a.createdAt.toMillis() : 0;
    const bt = b.createdAt && typeof b.createdAt.toMillis === 'function' ? b.createdAt.toMillis() : 0;
    return bt - at;
  });
}

function randomDocId(prefix) {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

function formatRulesHint(err, context = 'Firestore') {
  const code = String(err?.code || '');
  if (code.includes('permission-denied') || code.includes('unauthorized')) {
    return `${context} blocked this write because your project's updated ${context === 'Storage' ? 'storage.rules' : 'firestore.rules'} have not been published yet.`;
  }
  return err && err.message ? err.message : `${context} operation failed.`;
}

function renderAvatarContent(container, photoURL, initials, altName) {
  container.textContent = '';
  if (photoURL) {
    const img = el('img', { src: photoURL, alt: altName || 'User avatar', referrerPolicy: 'no-referrer' });
    img.addEventListener('error', () => {
      container.textContent = initials || 'TP';
    });
    container.appendChild(img);
  } else {
    container.textContent = initials || 'TP';
  }
}

function renderBannerContent(container, bannerURL, emptyLabel = 'No profile banner set') {
  container.textContent = '';
  if (bannerURL) {
    const img = el('img', { src: bannerURL, alt: 'Profile banner', referrerPolicy: 'no-referrer' });
    img.addEventListener('error', () => {
      container.textContent = emptyLabel;
    });
    container.appendChild(img);
  } else {
    container.textContent = emptyLabel;
  }
}

export function initAccountSystem() {
  const root = document.getElementById('forum-account-page');
  if (!root) return;

  let currentSlug = 'details';
  let mobileMenuOpen = false;
  let pendingAvatarFile = null;
  let pendingAvatarObjectUrl = '';
  let pendingBannerFile = null;
  let pendingBannerObjectUrl = '';
  let unreadAlertCount = 0;

  function clearPendingMedia() {
    if (pendingAvatarObjectUrl) {
      URL.revokeObjectURL(pendingAvatarObjectUrl);
      pendingAvatarObjectUrl = '';
    }
    if (pendingBannerObjectUrl) {
      URL.revokeObjectURL(pendingBannerObjectUrl);
      pendingBannerObjectUrl = '';
    }
    pendingAvatarFile = null;
    pendingBannerFile = null;
  }

  function getFirebaseContext() {
    return window.__theftFirebase || null;
  }

  function getAuthAndProfile() {
    const ctx = getFirebaseContext();
    const authUser = ctx?.auth?.currentUser || null;
    const profileData = typeof ctx?.getProfileData === 'function' ? ctx.getProfileData() : null;
    return { ctx, authUser, profileData };
  }

  function isCurrentUserAdmin(authUser, profileData) {
    if (!authUser) return false;
    if (isAdminStaffRole(profileData?.staffRole)) return true;
    if (authUser.emailVerified && String(authUser.email || '').toLowerCase() === 'opagamer1123@gmail.com') {
      return true;
    }
    return false;
  }

  async function logActivity(action, detail) {
    const { ctx, authUser } = getAuthAndProfile();
    if (!ctx?.db || !authUser) return;
    try {
      const actId = randomDocId('act');
      await setDoc(doc(ctx.db, 'users', authUser.uid, 'activity', actId), {
        userId: authUser.uid,
        action: String(action).slice(0, 80),
        detail: String(detail).slice(0, 240),
        createdAt: serverTimestamp()
      });
    } catch {
      // Activity log is best-effort if new rules are not yet published
    }
  }

  async function syncPublicProfile(updatedFields) {
    const { ctx, authUser, profileData } = getAuthAndProfile();
    if (!ctx?.db || !authUser) return;
    const merged = { ...(profileData || {}), ...(updatedFields || {}) };
    try {
      await setDoc(
        doc(ctx.db, 'publicProfiles', authUser.uid),
        buildPublicProfileDocPayload({
          uid: authUser.uid,
          profileData: merged,
          timestamp: serverTimestamp()
        }),
        { merge: true }
      );
    } catch {
      // Best-effort until updated rules are published
    }
  }

  async function saveProfilePatch(patch) {
    const { ctx, authUser } = getAuthAndProfile();
    if (!ctx?.db || !authUser) throw new Error('You must be signed in to save account changes.');
    const userRef = doc(ctx.db, 'users', authUser.uid);
    const fullPatch = { ...patch, updatedAt: serverTimestamp() };
    await updateDoc(userRef, fullPatch);
    if (typeof ctx.applyLocalProfilePatch === 'function') {
      ctx.applyLocalProfilePatch(patch);
    }
    await syncPublicProfile(patch);
  }

  async function refreshUnreadAlertCount() {
    const { ctx, authUser } = getAuthAndProfile();
    if (!ctx?.db || !authUser) {
      unreadAlertCount = 0;
      return;
    }
    try {
      const snap = await getDocs(
        query(
          collection(ctx.db, 'users', authUser.uid, 'alerts'),
          where('userId', '==', authUser.uid),
          limit(30)
        )
      );
      unreadAlertCount = snap.docs.filter((d) => !d.data().read).length;
    } catch {
      unreadAlertCount = 0;
    }
  }

  function makeNotice() {
    return el('div', { className: 'acct-notice', hidden: true, role: 'status' });
  }

  function setNotice(node, tone, text) {
    if (!node) return;
    if (!text) {
      node.hidden = true;
      node.textContent = '';
      return;
    }
    node.dataset.tone = tone;
    node.textContent = text;
    node.hidden = false;
  }

  function buildFormRow(labelText, controlNodes, { required = false, labelFor = '' } = {}) {
    const labelEl = labelFor
      ? el('label', { htmlFor: labelFor, text: labelText })
      : el('span', { className: 'acct-row-label-title', text: labelText });
    const left = el(
      'div',
      { className: 'acct-row-label' },
      labelEl,
      required ? el('span', { className: 'acct-row-label-req', text: 'Required' }) : null
    );
    const right = el('div', { className: 'acct-row-control' }, ...controlNodes);
    return el('div', { className: 'acct-form-row' }, left, right);
  }

  /* =========================================================================
   * PAGE 1: ACCOUNT DETAILS (Username + Email Change, Avatar, Banner, Profile)
   * ========================================================================= */
  function renderAccountDetailsPage(container, authUser, profileData) {
    const vm = buildPublicProfileView({ authUser, profileData });
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Account details' });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('div', {},
          el('h2', { className: 'acct-panel-title', text: 'Account details' }),
          el('p', { className: 'acct-panel-sub', text: 'Manage your public identity, media, contact settings, and personal details.' })
        )
      )
    );

    const form = el('form', { id: 'acct-details-form', noValidate: true });
    const rows = el('div', { className: 'acct-form-rows' });

    // 1. Username + CHANGE button + inline Admin-Approval Request Panel
    const usernameStatusNotice = makeNotice();
    const pendingBanner = el('div', { className: 'acct-notice', hidden: true });
    const usernameSubform = el('div', { id: 'acct-username-subform', className: 'acct-subform', hidden: true });
    const reqUsernameInput = el('input', {
      id: 'acct-req-username',
      className: 'acct-input',
      type: 'text',
      maxLength: 25,
      placeholder: 'Enter requested new username (3–25 chars)'
    });
    const reqReasonInput = el('input', {
      id: 'acct-req-reason',
      className: 'acct-input',
      type: 'text',
      maxLength: 240,
      placeholder: 'Optional reason for administrator review'
    });
    const availNotice = makeNotice();
    let lastCheckedKey = '';
    let lastCheckedAvailable = false;

    const checkAvailBtn = el('button', {
      type: 'button',
      id: 'acct-check-username-btn',
      className: 'acct-btn acct-btn--secondary acct-btn--sm',
      text: 'Check availability',
      onClick: async () => {
        setNotice(availNotice, 'info', '');
        const check = validateUsernameCandidate(reqUsernameInput.value, vm.username);
        if (!check.valid) {
          lastCheckedAvailable = false;
          setNotice(availNotice, 'error', check.error);
          return;
        }
        checkAvailBtn.disabled = true;
        try {
          const { ctx } = getAuthAndProfile();
          let taken = false;
          try {
            const snap = await getDoc(doc(ctx.db, 'usernames', check.usernameKey));
            taken = snap.exists() && snap.data()?.uid !== authUser.uid;
          } catch (err) {
            setNotice(availNotice, 'warning', formatRulesHint(err, 'Firestore'));
            return;
          }
          if (taken) {
            lastCheckedAvailable = false;
            lastCheckedKey = '';
            setNotice(availNotice, 'error', `"${check.username}" is already taken. Try another username.`);
          } else {
            lastCheckedAvailable = true;
            lastCheckedKey = check.usernameKey;
            setNotice(availNotice, 'success', `"${check.username}" is available! You can submit your request for admin approval.`);
          }
        } finally {
          checkAvailBtn.disabled = false;
        }
      }
    });

    const submitReqBtn = el('button', {
      type: 'button',
      id: 'acct-submit-username-req-btn',
      className: 'acct-btn acct-btn--primary acct-btn--sm',
      text: 'Submit for admin approval',
      onClick: async () => {
        const check = validateUsernameCandidate(reqUsernameInput.value, vm.username);
        if (!check.valid) {
          setNotice(availNotice, 'error', check.error);
          return;
        }
        submitReqBtn.disabled = true;
        try {
          const { ctx } = getAuthAndProfile();
          if (lastCheckedKey !== check.usernameKey || !lastCheckedAvailable) {
            const snap = await getDoc(doc(ctx.db, 'usernames', check.usernameKey));
            if (snap.exists() && snap.data()?.uid !== authUser.uid) {
              setNotice(availNotice, 'error', `"${check.username}" is already taken.`);
              return;
            }
          }
          const reqId = randomDocId('ucreq');
          const payload = buildUsernameRequestCreatePayload({
            uid: authUser.uid,
            currentUsername: vm.username,
            requestedUsername: check.username,
            reason: reqReasonInput.value,
            timestamp: serverTimestamp()
          });
          await setDoc(doc(ctx.db, 'usernameChangeRequests', reqId), payload);
          await logActivity('Username change requested', `Requested change from ${vm.username} to ${check.username} (pending admin approval).`);
          reqUsernameInput.value = '';
          reqReasonInput.value = '';
          usernameSubform.hidden = true;
          setNotice(usernameStatusNotice, 'success', `Request submitted for "${check.username}". An administrator must review and approve it before your username changes.`);
          loadPendingUsernameRequest();
        } catch (err) {
          setNotice(availNotice, 'error', formatRulesHint(err, 'Firestore'));
        } finally {
          submitReqBtn.disabled = false;
        }
      }
    });

    usernameSubform.append(
      el('p', { className: 'acct-help', text: 'Username changes require administrator approval. Your current username stays active until approved.' }),
      reqUsernameInput,
      reqReasonInput,
      el('div', { className: 'acct-media-actions' }, checkAvailBtn, submitReqBtn),
      availNotice
    );

    async function loadPendingUsernameRequest() {
      const { ctx } = getAuthAndProfile();
      if (!ctx?.db) return;
      try {
        const snap = await getDocs(
          query(
            collection(ctx.db, 'usernameChangeRequests'),
            where('userId', '==', authUser.uid),
            limit(10)
          )
        );
        const docs = sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        const pending = docs.find((d) => d.status === 'pending');
        if (pending) {
          pendingBanner.dataset.tone = 'warning';
          pendingBanner.textContent = `Pending administrator review: change to "${pending.requestedUsername}" (submitted ${formatTs(pending.createdAt)}).`;
          pendingBanner.hidden = false;
        } else if (docs[0] && docs[0].status === 'rejected') {
          pendingBanner.dataset.tone = 'error';
          pendingBanner.textContent = `Most recent request for "${docs[0].requestedUsername}" was rejected${docs[0].reviewNote ? `: ${docs[0].reviewNote}` : '.'}`;
          pendingBanner.hidden = false;
        } else {
          pendingBanner.hidden = true;
        }
      } catch {
        pendingBanner.hidden = true;
      }
    }
    loadPendingUsernameRequest();

    const changeUsernameBtn = el('button', {
      type: 'button',
      id: 'acct-change-username-btn',
      className: 'acct-btn acct-btn--secondary acct-btn--sm',
      text: 'Change',
      onClick: () => {
        usernameSubform.hidden = !usernameSubform.hidden;
        if (!usernameSubform.hidden) reqUsernameInput.focus();
      }
    });

    rows.appendChild(
      buildFormRow('Username', [
        el('div', { className: 'acct-inline-value' },
          el('span', { id: 'acct-current-username', className: 'acct-value-strong', text: vm.username }),
          changeUsernameBtn
        ),
        pendingBanner,
        usernameStatusNotice,
        usernameSubform
      ])
    );

    // 2. Email + CHANGE button + inline Re-auth Verification Panel
    const emailSubform = el('div', { id: 'acct-email-subform', className: 'acct-subform', hidden: true });
    const newEmailInput = el('input', {
      id: 'acct-new-email',
      className: 'acct-input',
      type: 'email',
      placeholder: 'Enter new email address'
    });
    const emailCurPassInput = el('input', {
      id: 'acct-email-current-password',
      className: 'acct-input',
      type: 'password',
      autocomplete: 'current-password',
      placeholder: 'Confirm your current password'
    });
    const emailNotice = makeNotice();
    const submitEmailChangeBtn = el('button', {
      type: 'button',
      id: 'acct-submit-email-change-btn',
      className: 'acct-btn acct-btn--primary acct-btn--sm',
      text: 'Send verification email',
      onClick: async () => {
        const nextEmail = newEmailInput.value.trim();
        const curPass = emailCurPassInput.value;
        if (!nextEmail || !nextEmail.includes('@')) {
          setNotice(emailNotice, 'error', 'Please enter a valid new email address.');
          return;
        }
        if (!curPass) {
          setNotice(emailNotice, 'error', 'Enter your current password to verify your identity.');
          return;
        }
        submitEmailChangeBtn.disabled = true;
        try {
          const cred = EmailAuthProvider.credential(authUser.email, curPass);
          await reauthenticateWithCredential(authUser, cred);
          await verifyBeforeUpdateEmail(authUser, nextEmail);
          emailCurPassInput.value = '';
          newEmailInput.value = '';
          setNotice(emailNotice, 'success', `Verification link sent to ${nextEmail}. Your email will update after you click the link.`);
          await logActivity('Email change requested', `Verification email dispatched to ${nextEmail}.`);
        } catch (err) {
          setNotice(emailNotice, 'error', formatFirebaseAuthError(err));
        } finally {
          submitEmailChangeBtn.disabled = false;
        }
      }
    });

    emailSubform.append(
      el('p', { className: 'acct-help', text: 'For security, confirm your current password. Firebase will send a verification link to your new email before applying the change.' }),
      newEmailInput,
      emailCurPassInput,
      el('div', { className: 'acct-media-actions' }, submitEmailChangeBtn),
      emailNotice
    );

    const changeEmailBtn = el('button', {
      type: 'button',
      id: 'acct-change-email-btn',
      className: 'acct-btn acct-btn--secondary acct-btn--sm',
      text: 'Change',
      onClick: () => {
        emailSubform.hidden = !emailSubform.hidden;
        if (!emailSubform.hidden) newEmailInput.focus();
      }
    });

    rows.appendChild(
      buildFormRow('Email', [
        el('div', { className: 'acct-inline-value' },
          el('span', { id: 'acct-current-email', className: 'acct-value-strong', text: authUser.email || '' }),
          changeEmailBtn
        ),
        emailSubform
      ])
    );

    // 3. Email Options
    const cbEmailNews = el('input', { type: 'checkbox', id: 'acct-email-news', checked: Boolean(profileData?.emailOnNews) });
    const cbEmailActivity = el('input', { type: 'checkbox', id: 'acct-email-activity', checked: Boolean(profileData?.emailOnActivity) });
    const cbEmailDm = el('input', { type: 'checkbox', id: 'acct-email-dm', checked: Boolean(profileData?.emailOnDirectMessage) });
    rows.appendChild(
      buildFormRow('Email options', [
        el('div', { className: 'acct-check-list' },
          el('label', { className: 'acct-check' }, cbEmailNews, el('span', { text: 'Receive news and update emails' })),
          el('label', { className: 'acct-check' }, cbEmailActivity, el('span', { text: 'Receive activity summary emails' })),
          el('label', { className: 'acct-check' }, cbEmailDm, el('span', { text: 'Receive email when a new direct message is received' }))
        )
      ])
    );

    // 4. Avatar Management (Upload, Preview, Replace, Remove -> Firebase Storage + Firestore)
    const avatarPreview = el('div', { id: 'acct-avatar-preview', className: 'acct-avatar-preview' });
    renderAvatarContent(avatarPreview, pendingAvatarObjectUrl || vm.photoURL, vm.initials, vm.username);
    const avatarNotice = makeNotice();
    const avatarFileInput = el('input', {
      id: 'acct-avatar-file',
      className: 'acct-file-input',
      type: 'file',
      accept: 'image/jpeg,image/png,image/webp,image/gif',
      onChange: () => {
        const file = avatarFileInput.files && avatarFileInput.files[0];
        if (!file) return;
        const check = validateImageUploadFile(file, 'avatar');
        if (!check.valid) {
          setNotice(avatarNotice, 'error', check.error);
          avatarFileInput.value = '';
          return;
        }
        if (pendingAvatarObjectUrl) URL.revokeObjectURL(pendingAvatarObjectUrl);
        pendingAvatarFile = file;
        pendingAvatarObjectUrl = URL.createObjectURL(file);
        renderAvatarContent(avatarPreview, pendingAvatarObjectUrl, vm.initials, vm.username);
        saveAvatarBtn.disabled = false;
        setNotice(avatarNotice, 'info', `Preview ready (${file.name}). Click "Save avatar" to upload to Firebase Storage.`);
      }
    });

    const saveAvatarBtn = el('button', {
      type: 'button',
      id: 'acct-save-avatar-btn',
      className: 'acct-btn acct-btn--primary acct-btn--sm',
      text: 'Save avatar',
      disabled: !pendingAvatarFile,
      onClick: async () => {
        if (!pendingAvatarFile) return;
        const check = validateImageUploadFile(pendingAvatarFile, 'avatar');
        if (!check.valid) {
          setNotice(avatarNotice, 'error', check.error);
          return;
        }
        saveAvatarBtn.disabled = true;
        setNotice(avatarNotice, 'info', 'Uploading avatar to Firebase Storage...');
        try {
          const { ctx, profileData: latestProfile } = getAuthAndProfile();
          if (!ctx?.storage) throw new Error('Firebase Storage is not initialized.');
          const path = `users/${authUser.uid}/avatar/avatar_${Date.now()}.${check.extension}`;
          const sRef = storageRef(ctx.storage, path);
          await uploadBytes(sRef, pendingAvatarFile, { contentType: check.mime });
          const downloadURL = await getDownloadURL(sRef);

          const oldPath = latestProfile?.avatarStoragePath;
          await saveProfilePatch({ photoURL: downloadURL, avatarStoragePath: path });
          if (oldPath && oldPath !== path) {
            try { await deleteObject(storageRef(ctx.storage, oldPath)); } catch {}
          }
          if (pendingAvatarObjectUrl) {
            URL.revokeObjectURL(pendingAvatarObjectUrl);
            pendingAvatarObjectUrl = '';
          }
          pendingAvatarFile = null;
          avatarFileInput.value = '';
          renderAvatarContent(avatarPreview, downloadURL, vm.initials, vm.username);
          setNotice(avatarNotice, 'success', 'Avatar saved to Firebase Storage and synced across your profile.');
          await logActivity('Avatar updated', 'Uploaded a new profile avatar.');
        } catch (err) {
          setNotice(avatarNotice, 'error', formatRulesHint(err, 'Storage'));
          saveAvatarBtn.disabled = false;
        }
      }
    });

    const removeAvatarBtn = el('button', {
      type: 'button',
      id: 'acct-remove-avatar-btn',
      className: 'acct-btn acct-btn--danger acct-btn--sm',
      text: 'Remove avatar',
      onClick: async () => {
        if (pendingAvatarObjectUrl) {
          URL.revokeObjectURL(pendingAvatarObjectUrl);
          pendingAvatarObjectUrl = '';
          pendingAvatarFile = null;
          avatarFileInput.value = '';
          saveAvatarBtn.disabled = true;
        }
        const { ctx, profileData: latestProfile } = getAuthAndProfile();
        if (!latestProfile?.photoURL && !latestProfile?.avatarStoragePath) {
          renderAvatarContent(avatarPreview, '', vm.initials, vm.username);
          setNotice(avatarNotice, 'info', 'Avatar cleared.');
          return;
        }
        removeAvatarBtn.disabled = true;
        try {
          if (ctx?.storage && latestProfile?.avatarStoragePath) {
            try { await deleteObject(storageRef(ctx.storage, latestProfile.avatarStoragePath)); } catch {}
          }
          await saveProfilePatch({ photoURL: '', avatarStoragePath: '' });
          renderAvatarContent(avatarPreview, '', vm.initials, vm.username);
          setNotice(avatarNotice, 'success', 'Avatar removed.');
          await logActivity('Avatar removed', 'Cleared custom profile avatar.');
        } catch (err) {
          setNotice(avatarNotice, 'error', formatRulesHint(err, 'Firestore'));
        } finally {
          removeAvatarBtn.disabled = false;
        }
      }
    });

    rows.appendChild(
      buildFormRow('Avatar', [
        el('div', { className: 'acct-media-row' },
          avatarPreview,
          el('div', { style: 'display:grid; gap:8px;' },
            el('div', { className: 'acct-media-actions' },
              el('button', {
                type: 'button',
                id: 'acct-choose-avatar-btn',
                className: 'acct-btn acct-btn--secondary acct-btn--sm',
                text: vm.photoURL ? 'Replace avatar' : 'Upload avatar',
                onClick: () => avatarFileInput.click()
              }),
              saveAvatarBtn,
              removeAvatarBtn
            ),
            el('p', { className: 'acct-help', text: 'JPEG, PNG, WebP, or GIF up to 2 MB. Preview before saving.' })
          )
        ),
        avatarFileInput,
        avatarNotice
      ])
    );

    // 5. Profile Banner Management (Upload, Preview, Replace, Remove -> Firebase Storage + Firestore)
    const bannerPreview = el('div', { id: 'acct-banner-preview', className: 'acct-banner-preview' });
    renderBannerContent(bannerPreview, pendingBannerObjectUrl || vm.bannerURL);
    const bannerNotice = makeNotice();
    const bannerFileInput = el('input', {
      id: 'acct-banner-file',
      className: 'acct-file-input',
      type: 'file',
      accept: 'image/jpeg,image/png,image/webp,image/gif',
      onChange: () => {
        const file = bannerFileInput.files && bannerFileInput.files[0];
        if (!file) return;
        const check = validateImageUploadFile(file, 'banner');
        if (!check.valid) {
          setNotice(bannerNotice, 'error', check.error);
          bannerFileInput.value = '';
          return;
        }
        if (pendingBannerObjectUrl) URL.revokeObjectURL(pendingBannerObjectUrl);
        pendingBannerFile = file;
        pendingBannerObjectUrl = URL.createObjectURL(file);
        renderBannerContent(bannerPreview, pendingBannerObjectUrl);
        saveBannerBtn.disabled = false;
        setNotice(bannerNotice, 'info', `Banner preview ready (${file.name}). Click "Save banner" to upload to Firebase Storage.`);
      }
    });

    const saveBannerBtn = el('button', {
      type: 'button',
      id: 'acct-save-banner-btn',
      className: 'acct-btn acct-btn--primary acct-btn--sm',
      text: 'Save banner',
      disabled: !pendingBannerFile,
      onClick: async () => {
        if (!pendingBannerFile) return;
        const check = validateImageUploadFile(pendingBannerFile, 'banner');
        if (!check.valid) {
          setNotice(bannerNotice, 'error', check.error);
          return;
        }
        saveBannerBtn.disabled = true;
        setNotice(bannerNotice, 'info', 'Uploading profile banner to Firebase Storage...');
        try {
          const { ctx, profileData: latestProfile } = getAuthAndProfile();
          if (!ctx?.storage) throw new Error('Firebase Storage is not initialized.');
          const path = `users/${authUser.uid}/banner/banner_${Date.now()}.${check.extension}`;
          const sRef = storageRef(ctx.storage, path);
          await uploadBytes(sRef, pendingBannerFile, { contentType: check.mime });
          const downloadURL = await getDownloadURL(sRef);

          const oldPath = latestProfile?.bannerStoragePath;
          await saveProfilePatch({ bannerURL: downloadURL, bannerStoragePath: path });
          if (oldPath && oldPath !== path) {
            try { await deleteObject(storageRef(ctx.storage, oldPath)); } catch {}
          }
          if (pendingBannerObjectUrl) {
            URL.revokeObjectURL(pendingBannerObjectUrl);
            pendingBannerObjectUrl = '';
          }
          pendingBannerFile = null;
          bannerFileInput.value = '';
          renderBannerContent(bannerPreview, downloadURL);
          setNotice(bannerNotice, 'success', 'Profile banner saved to Firebase Storage.');
          await logActivity('Profile banner updated', 'Uploaded a new profile banner.');
        } catch (err) {
          setNotice(bannerNotice, 'error', formatRulesHint(err, 'Storage'));
          saveBannerBtn.disabled = false;
        }
      }
    });

    const removeBannerBtn = el('button', {
      type: 'button',
      id: 'acct-remove-banner-btn',
      className: 'acct-btn acct-btn--danger acct-btn--sm',
      text: 'Remove banner',
      onClick: async () => {
        if (pendingBannerObjectUrl) {
          URL.revokeObjectURL(pendingBannerObjectUrl);
          pendingBannerObjectUrl = '';
          pendingBannerFile = null;
          bannerFileInput.value = '';
          saveBannerBtn.disabled = true;
        }
        const { ctx, profileData: latestProfile } = getAuthAndProfile();
        if (!latestProfile?.bannerURL && !latestProfile?.bannerStoragePath) {
          renderBannerContent(bannerPreview, '');
          setNotice(bannerNotice, 'info', 'Profile banner cleared.');
          return;
        }
        removeBannerBtn.disabled = true;
        try {
          if (ctx?.storage && latestProfile?.bannerStoragePath) {
            try { await deleteObject(storageRef(ctx.storage, latestProfile.bannerStoragePath)); } catch {}
          }
          await saveProfilePatch({ bannerURL: '', bannerStoragePath: '' });
          renderBannerContent(bannerPreview, '');
          setNotice(bannerNotice, 'success', 'Profile banner removed.');
          await logActivity('Profile banner removed', 'Cleared custom profile banner.');
        } catch (err) {
          setNotice(bannerNotice, 'error', formatRulesHint(err, 'Firestore'));
        } finally {
          removeBannerBtn.disabled = false;
        }
      }
    });

    rows.appendChild(
      buildFormRow('Profile banner', [
        bannerPreview,
        el('div', { className: 'acct-media-actions' },
          el('button', {
            type: 'button',
            id: 'acct-choose-banner-btn',
            className: 'acct-btn acct-btn--secondary acct-btn--sm',
            text: vm.bannerURL ? 'Replace profile banner' : 'Edit profile banner',
            onClick: () => bannerFileInput.click()
          }),
          saveBannerBtn,
          removeBannerBtn
        ),
        el('p', { className: 'acct-help', text: 'Wide landscape image (JPEG, PNG, WebP, or GIF up to 5 MB).' }),
        bannerFileInput,
        bannerNotice
      ])
    );

    // 6. Custom Title
    const customTitleInput = el('input', {
      id: 'acct-custom-title',
      className: 'acct-input',
      type: 'text',
      maxLength: 64,
      value: profileData?.customTitle || '',
      placeholder: 'Optional custom title shown under your username'
    });
    rows.appendChild(
      buildFormRow('Custom title', [
        customTitleInput,
        el('p', { className: 'acct-help', text: 'If specified, this will replace the default title displayed beneath your name.' })
      ], { labelFor: 'acct-custom-title' })
    );

    // 7. Date of Birth + Birthday Visibility
    const dobMonthSelect = el('select', { id: 'acct-dob-month', className: 'acct-select', 'aria-label': 'Birth month' },
      el('option', { value: '', text: 'Month' }),
      ...MONTHS.map((m, idx) => el('option', {
        value: String(idx + 1),
        text: m,
        selected: Number(profileData?.dobMonth || 0) === idx + 1
      }))
    );
    const dobDayInput = el('input', {
      id: 'acct-dob-day',
      className: 'acct-input',
      type: 'number',
      min: 1,
      max: 31,
      placeholder: 'Day',
      'aria-label': 'Birth day',
      value: profileData?.dobDay ? String(profileData.dobDay) : ''
    });
    const dobYearInput = el('input', {
      id: 'acct-dob-year',
      className: 'acct-input',
      type: 'number',
      min: 1900,
      max: new Date().getFullYear(),
      placeholder: 'Year',
      'aria-label': 'Birth year',
      value: profileData?.dobYear ? String(profileData.dobYear) : ''
    });
    const cbShowBirthDate = el('input', {
      type: 'checkbox',
      id: 'acct-show-birth-date',
      checked: Boolean(profileData?.showBirthDate)
    });
    const cbShowBirthYear = el('input', {
      type: 'checkbox',
      id: 'acct-show-birth-year',
      checked: Boolean(profileData?.showBirthYear)
    });

    rows.appendChild(
      buildFormRow('Date of birth', [
        el('div', { className: 'acct-dob-grid' }, dobMonthSelect, dobDayInput, dobYearInput),
        el('div', { className: 'acct-check-list', style: 'margin-top:4px;' },
          el('label', { className: 'acct-check' }, cbShowBirthDate, el('span', { text: 'Show day and month of birth' })),
          el('label', { className: 'acct-check' }, cbShowBirthYear, el('span', { text: 'Show year of birth (allows people to see your age)' }))
        )
      ])
    );

    // 8. Location
    const locationInput = el('input', {
      id: 'acct-location',
      className: 'acct-input',
      type: 'text',
      maxLength: 96,
      value: profileData?.location || '',
      placeholder: 'City or region'
    });
    rows.appendChild(buildFormRow('Location', [locationInput], { labelFor: 'acct-location' }));

    // 9. Website
    const websiteInput = el('input', {
      id: 'acct-website',
      className: 'acct-input',
      type: 'url',
      maxLength: 256,
      value: profileData?.website || '',
      placeholder: 'https://example.com'
    });
    rows.appendChild(buildFormRow('Website', [websiteInput], { labelFor: 'acct-website' }));

    // 10. Nickname (Required)
    const nicknameInput = el('input', {
      id: 'acct-nickname',
      className: 'acct-input',
      type: 'text',
      maxLength: 64,
      required: true,
      value: profileData?.nickname || profileData?.characterName || vm.username,
      placeholder: 'Your RP character or display nickname'
    });
    rows.appendChild(
      buildFormRow('Nickname', [
        nicknameInput,
        el('p', { className: 'acct-help', text: 'Your in-game character nickname displayed across the community.' })
      ], { required: true, labelFor: 'acct-nickname' })
    );

    // 11. Gender
    const genderSelect = el('select', { id: 'acct-gender', className: 'acct-select' },
      ...[
        ['not_specified', 'Not specified'],
        ['male', 'Male'],
        ['female', 'Female'],
        ['non_binary', 'Non-binary'],
        ['other', 'Other']
      ].map(([val, label]) => el('option', {
        value: val,
        text: label,
        selected: (profileData?.gender || 'not_specified') === val
      }))
    );
    rows.appendChild(buildFormRow('Gender', [genderSelect], { labelFor: 'acct-gender' }));

    // 12. Occupation
    const occupationInput = el('input', {
      id: 'acct-occupation',
      className: 'acct-input',
      type: 'text',
      maxLength: 96,
      value: profileData?.occupation || '',
      placeholder: 'Occupation or RP division'
    });
    rows.appendChild(buildFormRow('Occupation', [occupationInput], { labelFor: 'acct-occupation' }));

    // Save Footer
    const saveNotice = makeNotice();
    const saveBtn = el('button', {
      type: 'submit',
      id: 'acct-details-save-btn',
      className: 'acct-btn acct-btn--primary',
      text: 'Save'
    });

    form.append(
      rows,
      el('div', { className: 'acct-form-footer' }, saveBtn, saveNotice)
    );

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      setNotice(saveNotice, 'info', '');
      const validation = validateAccountDetailsInput({
        nickname: nicknameInput.value,
        customTitle: customTitleInput.value,
        location: locationInput.value,
        website: websiteInput.value,
        gender: genderSelect.value,
        occupation: occupationInput.value,
        dobMonth: dobMonthSelect.value,
        dobDay: dobDayInput.value,
        dobYear: dobYearInput.value,
        showBirthDate: cbShowBirthDate.checked,
        showBirthYear: cbShowBirthYear.checked,
        emailOnNews: cbEmailNews.checked,
        emailOnActivity: cbEmailActivity.checked,
        emailOnDirectMessage: cbEmailDm.checked
      });
      if (!validation.valid) {
        setNotice(saveNotice, 'error', validation.error);
        return;
      }
      saveBtn.disabled = true;
      try {
        await saveProfilePatch(validation.data);
        setNotice(saveNotice, 'success', 'Account details saved successfully.');
        await logActivity('Account details updated', `Saved profile settings for ${validation.data.nickname}.`);
      } catch (err) {
        setNotice(saveNotice, 'error', formatRulesHint(err, 'Firestore'));
      } finally {
        saveBtn.disabled = false;
      }
    });

    panel.appendChild(form);
    container.appendChild(panel);
  }

  /* =========================================================================
   * PAGE 2: YOUR PROFILE (Public Profile Preview)
   * ========================================================================= */
  function renderProfilePage(container, authUser, profileData) {
    const vm = buildPublicProfileView({ authUser, profileData });
    const card = el('section', { className: 'acct-panel', 'aria-label': 'Your public profile' });

    const heroBanner = el('div', { className: 'acct-profile-hero-banner' });
    if (vm.bannerURL) {
      const bImg = el('img', { src: vm.bannerURL, alt: 'Profile banner', referrerPolicy: 'no-referrer' });
      heroBanner.appendChild(bImg);
    }

    const heroAvatar = el('div', { className: 'acct-profile-hero-avatar' });
    renderAvatarContent(heroAvatar, vm.photoURL, vm.initials, vm.username);

    const metaParts = [vm.roleLabel];
    if (vm.customTitle) metaParts.push(vm.customTitle);
    if (vm.location) metaParts.push(vm.location);

    const heroBody = el('div', { className: 'acct-profile-hero-body' },
      el('div', { className: 'acct-profile-hero-left' },
        heroAvatar,
        el('div', { style: 'padding-bottom:4px;' },
          el('h2', { style: 'margin:0; font-size:1.35rem; color:#ffffff;', text: vm.username }),
          el('div', { className: 'acct-profile-meta-line', text: metaParts.join(' · ') })
        )
      ),
      el('a', {
        href: '#forum/account/details',
        className: 'acct-btn acct-btn--secondary acct-btn--sm',
        text: 'Edit account details'
      })
    );

    const statStrip = el('div', { className: 'acct-stat-strip' },
      el('div', { className: 'acct-stat-cell' },
        el('span', { className: 'acct-stat-label', text: 'Messages' }),
        el('span', { className: 'acct-stat-value', text: String(vm.messagesCount) })
      ),
      el('div', { className: 'acct-stat-cell' },
        el('span', { className: 'acct-stat-label', text: 'Reaction score' }),
        el('span', { className: 'acct-stat-value', text: String(vm.reactionScore) })
      ),
      el('div', { className: 'acct-stat-cell' },
        el('span', { className: 'acct-stat-label', text: 'Trophy points' }),
        el('span', { className: 'acct-stat-value', text: String(vm.trophyPoints) })
      )
    );

    card.append(heroBanner, heroBody, statStrip);
    container.appendChild(card);

    const aboutPanel = el('section', { className: 'acct-panel' });
    aboutPanel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('h3', { className: 'acct-panel-title', text: 'About' })
      )
    );

    const kv = el('div', { className: 'acct-kv-grid' },
      el('div', {},
        el('div', { className: 'acct-kv-label', text: 'Nickname' }),
        el('div', { className: 'acct-kv-value', text: vm.nickname || '—' })
      ),
      el('div', {},
        el('div', { className: 'acct-kv-label', text: 'Authorized Role' }),
        el('div', { className: 'acct-kv-value', text: vm.roleLabel })
      ),
      el('div', {},
        el('div', { className: 'acct-kv-label', text: 'Location' }),
        el('div', { className: 'acct-kv-value', text: vm.location || 'Not specified' })
      ),
      el('div', {},
        el('div', { className: 'acct-kv-label', text: 'Occupation' }),
        el('div', { className: 'acct-kv-value', text: vm.occupation || 'Not specified' })
      ),
      el('div', {},
        el('div', { className: 'acct-kv-label', text: 'Birthday' }),
        el('div', { className: 'acct-kv-value', text: vm.visibleBirthday || 'Hidden' })
      ),
      el('div', {},
        el('div', { className: 'acct-kv-label', text: 'Website' }),
        vm.website
          ? el('a', {
              href: vm.website,
              target: '_blank',
              rel: 'noopener noreferrer',
              style: 'color:#7eb6f2 !important; font-weight:600; font-size:0.9rem;',
              text: vm.website
            })
          : el('div', { className: 'acct-kv-value', text: 'Not specified' })
      )
    );
    aboutPanel.appendChild(kv);

    if (vm.signature) {
      aboutPanel.appendChild(
        el('div', { className: 'acct-pad', style: 'border-top:1px solid rgba(110,144,188,0.14);' },
          el('div', { className: 'acct-kv-label', text: 'Signature' }),
          el('div', { className: 'acct-signature-preview', text: vm.signature })
        )
      );
    }

    container.appendChild(aboutPanel);
  }

  /* =========================================================================
   * PAGE 3: PASSWORD AND SECURITY
   * ========================================================================= */
  function renderSecurityPage(container, authUser) {
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Password and security' });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('div', {},
          el('h2', { className: 'acct-panel-title', text: 'Password and security' }),
          el('p', { className: 'acct-panel-sub', text: 'Update your password, verify your email address, and manage your active Firebase session.' })
        )
      )
    );

    // Change Password Form
    const pwForm = el('form', { id: 'acct-password-form', noValidate: true });
    const curPwInput = el('input', {
      id: 'acct-cur-password',
      className: 'acct-input',
      type: 'password',
      autocomplete: 'current-password',
      required: true,
      placeholder: 'Enter your current password'
    });
    const newPwInput = el('input', {
      id: 'acct-new-password',
      className: 'acct-input',
      type: 'password',
      autocomplete: 'new-password',
      required: true,
      placeholder: 'At least 8 characters'
    });
    const confirmPwInput = el('input', {
      id: 'acct-confirm-password',
      className: 'acct-input',
      type: 'password',
      autocomplete: 'new-password',
      required: true,
      placeholder: 'Re-enter your new password'
    });
    const pwNotice = makeNotice();
    const pwSaveBtn = el('button', {
      type: 'submit',
      id: 'acct-save-password-btn',
      className: 'acct-btn acct-btn--primary',
      text: 'Save password'
    });

    const rows = el('div', { className: 'acct-form-rows' },
      buildFormRow('Your existing password', [curPwInput], { required: true, labelFor: 'acct-cur-password' }),
      buildFormRow('New password', [newPwInput], { required: true, labelFor: 'acct-new-password' }),
      buildFormRow('Confirm new password', [confirmPwInput], { required: true, labelFor: 'acct-confirm-password' })
    );

    pwForm.append(rows, el('div', { className: 'acct-form-footer' }, pwSaveBtn, pwNotice));
    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      setNotice(pwNotice, 'info', '');
      const curPw = curPwInput.value;
      const nextPw = newPwInput.value;
      const confPw = confirmPwInput.value;
      if (!curPw) {
        setNotice(pwNotice, 'error', 'Please enter your current password.');
        return;
      }
      if (nextPw.length < 8) {
        setNotice(pwNotice, 'error', 'New password must be at least 8 characters long.');
        return;
      }
      if (nextPw !== confPw) {
        setNotice(pwNotice, 'error', 'New password and confirmation do not match.');
        return;
      }
      if (nextPw === curPw) {
        setNotice(pwNotice, 'error', 'New password must be different from your current password.');
        return;
      }
      pwSaveBtn.disabled = true;
      try {
        const cred = EmailAuthProvider.credential(authUser.email, curPw);
        await reauthenticateWithCredential(authUser, cred);
        await updatePassword(authUser, nextPw);
        curPwInput.value = '';
        newPwInput.value = '';
        confirmPwInput.value = '';
        setNotice(pwNotice, 'success', 'Password updated securely.');
        await logActivity('Password changed', 'Updated account password.');
      } catch (err) {
        setNotice(pwNotice, 'error', formatFirebaseAuthError(err));
      } finally {
        pwSaveBtn.disabled = false;
      }
    });

    panel.appendChild(pwForm);
    container.appendChild(panel);

    // Email Verification & Email Change Panel
    const emailPanel = el('section', { className: 'acct-panel' });
    emailPanel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('h3', { className: 'acct-panel-title', text: 'Email & Session Security' })
      )
    );

    const secEmailNotice = makeNotice();
    const secEmailInput = el('input', {
      id: 'acct-sec-new-email',
      className: 'acct-input',
      type: 'email',
      placeholder: 'New email address'
    });
    const secEmailPass = el('input', {
      id: 'acct-sec-email-pass',
      className: 'acct-input',
      type: 'password',
      autocomplete: 'current-password',
      placeholder: 'Current password to confirm'
    });
    const secEmailBtn = el('button', {
      type: 'button',
      id: 'acct-sec-email-btn',
      className: 'acct-btn acct-btn--secondary acct-btn--sm',
      text: 'Update email',
      onClick: async () => {
        const nextEmail = secEmailInput.value.trim();
        const curPw = secEmailPass.value;
        if (!nextEmail || !nextEmail.includes('@')) {
          setNotice(secEmailNotice, 'error', 'Enter a valid email address.');
          return;
        }
        if (!curPw) {
          setNotice(secEmailNotice, 'error', 'Enter your current password to confirm.');
          return;
        }
        secEmailBtn.disabled = true;
        try {
          const cred = EmailAuthProvider.credential(authUser.email, curPw);
          await reauthenticateWithCredential(authUser, cred);
          await verifyBeforeUpdateEmail(authUser, nextEmail);
          secEmailInput.value = '';
          secEmailPass.value = '';
          setNotice(secEmailNotice, 'success', `Verification link sent to ${nextEmail}. Confirm it to finish updating your email.`);
        } catch (err) {
          setNotice(secEmailNotice, 'error', formatFirebaseAuthError(err));
        } finally {
          secEmailBtn.disabled = false;
        }
      }
    });

    const verifyNotice = makeNotice();
    const resendBtn = !authUser.emailVerified
      ? el('button', {
          type: 'button',
          className: 'acct-btn acct-btn--primary acct-btn--sm',
          text: 'Resend verification email',
          onClick: async () => {
            resendBtn.disabled = true;
            try {
              await sendEmailVerification(authUser);
              setNotice(verifyNotice, 'success', 'Verification email sent! Check your inbox.');
            } catch (err) {
              setNotice(verifyNotice, 'error', formatFirebaseAuthError(err));
            } finally {
              resendBtn.disabled = false;
            }
          }
        })
      : null;

    const secRows = el('div', { className: 'acct-form-rows' },
      buildFormRow('Email verification', [
        el('div', { className: 'acct-inline-value' },
          el('span', {
            className: 'acct-value-strong',
            text: authUser.emailVerified ? `${authUser.email} (Verified)` : `${authUser.email} (Not verified)`
          }),
          resendBtn
        ),
        verifyNotice
      ]),
      buildFormRow('Change email address', [
        secEmailInput,
        secEmailPass,
        el('div', { className: 'acct-media-actions' }, secEmailBtn),
        secEmailNotice
      ]),
      buildFormRow('Active session', [
        el('p', {
          className: 'acct-help',
          text: `Last sign-in: ${authUser.metadata?.lastSignInTime || 'Current session'}. Sessions are managed exclusively by Firebase Authentication.`
        }),
        el('div', { className: 'acct-media-actions' },
          el('button', {
            type: 'button',
            className: 'acct-btn acct-btn--danger acct-btn--sm',
            text: 'Log out of this session',
            onClick: async () => {
              if (typeof window.__signOutTheftUser === 'function') {
                await window.__signOutTheftUser();
                window.location.hash = '#forum';
              }
            }
          })
        )
      ])
    );

    emailPanel.appendChild(secRows);
    container.appendChild(emailPanel);
  }

  /* =========================================================================
   * PAGE 4: PRIVACY
   * ========================================================================= */
  function renderPrivacyPage(container, authUser, profileData) {
    const priv = profileData?.privacy || {};
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Privacy settings' });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('h2', { className: 'acct-panel-title', text: 'Privacy' })
      )
    );

    const form = el('form', { id: 'acct-privacy-form' });
    const cbOnline = el('input', { type: 'checkbox', id: 'acct-priv-online', checked: priv.showOnlineStatus !== false });
    const cbActivity = el('input', { type: 'checkbox', id: 'acct-priv-activity', checked: priv.showCurrentActivity !== false });

    function makeLevelSelect(id, current) {
      return el('select', { id, className: 'acct-select' },
        ...[
          ['everyone', 'All visitors'],
          ['members', 'Members only'],
          ['following', 'People you follow'],
          ['nobody', 'Nobody']
        ].map(([v, t]) => el('option', { value: v, text: t, selected: (current || 'members') === v }))
      );
    }

    const selViewProfile = makeLevelSelect('acct-priv-view', priv.viewProfile);
    const selPostProfile = makeLevelSelect('acct-priv-post', priv.postOnProfile);
    const selDms = makeLevelSelect('acct-priv-dms', priv.receiveDirectMessages);
    const selIdentities = makeLevelSelect('acct-priv-identities', priv.viewIdentities);

    const notice = makeNotice();
    const saveBtn = el('button', { type: 'submit', className: 'acct-btn acct-btn--primary', text: 'Save' });

    form.append(
      el('div', { className: 'acct-form-rows' },
        buildFormRow('Privacy options', [
          el('div', { className: 'acct-check-list' },
            el('label', { className: 'acct-check' }, cbOnline, el('span', { text: 'Show your online status' })),
            el('label', { className: 'acct-check' }, cbActivity, el('span', { text: 'Show your current activity' }))
          )
        ]),
        buildFormRow('View your details on your profile page', [selViewProfile], { labelFor: 'acct-priv-view' }),
        buildFormRow('Post messages on your profile page', [selPostProfile], { labelFor: 'acct-priv-post' }),
        buildFormRow('Start direct messages with you', [selDms], { labelFor: 'acct-priv-dms' }),
        buildFormRow('View your identities', [selIdentities], { labelFor: 'acct-priv-identities' })
      ),
      el('div', { className: 'acct-form-footer' }, saveBtn, notice)
    );

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      saveBtn.disabled = true;
      try {
        const privacy = validatePrivacySettings({
          showOnlineStatus: cbOnline.checked,
          showCurrentActivity: cbActivity.checked,
          viewProfile: selViewProfile.value,
          postOnProfile: selPostProfile.value,
          receiveDirectMessages: selDms.value,
          viewIdentities: selIdentities.value
        });
        await saveProfilePatch({ privacy });
        setNotice(notice, 'success', 'Privacy preferences saved.');
        await logActivity('Privacy updated', 'Updated account privacy controls.');
      } catch (err) {
        setNotice(notice, 'error', formatRulesHint(err, 'Firestore'));
      } finally {
        saveBtn.disabled = false;
      }
    });

    panel.appendChild(form);
    container.appendChild(panel);
  }

  /* =========================================================================
   * PAGE 5: PREFERENCES
   * ========================================================================= */
  function renderPreferencesPage(container, authUser, profileData) {
    const prefs = profileData?.preferences || {};
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Account preferences' });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('h2', { className: 'acct-panel-title', text: 'Preferences' })
      )
    );

    const form = el('form', { id: 'acct-prefs-form' });
    const selTz = el('select', { id: 'acct-pref-tz', className: 'acct-select' },
      ...TIMEZONES.map((tz) => el('option', { value: tz, text: tz, selected: (prefs.timezone || 'UTC') === tz }))
    );
    const cbWatchCreated = el('input', { type: 'checkbox', checked: prefs.autoWatchCreated !== false });
    const cbWatchInteracted = el('input', { type: 'checkbox', checked: prefs.autoWatchInteracted !== false });
    const cbEmailWatch = el('input', { type: 'checkbox', checked: Boolean(prefs.emailOnWatchedReply) });
    const cbShowSigs = el('input', { type: 'checkbox', checked: prefs.showSignatures !== false });
    const cbAlertReaction = el('input', { type: 'checkbox', checked: prefs.alertOnReaction !== false });
    const cbAlertMention = el('input', { type: 'checkbox', checked: prefs.alertOnMention !== false });
    const cbAlertDm = el('input', { type: 'checkbox', checked: prefs.alertOnDirectMessage !== false });

    const notice = makeNotice();
    const saveBtn = el('button', { type: 'submit', className: 'acct-btn acct-btn--primary', text: 'Save' });

    form.append(
      el('div', { className: 'acct-form-rows' },
        buildFormRow('Time zone', [selTz], { labelFor: 'acct-pref-tz' }),
        buildFormRow('Content options', [
          el('div', { className: 'acct-check-list' },
            el('label', { className: 'acct-check' }, cbWatchCreated, el('span', { text: 'Automatically watch content you create' })),
            el('label', { className: 'acct-check' }, cbWatchInteracted, el('span', { text: 'Automatically watch content you interact with' })),
            el('label', { className: 'acct-check' }, cbEmailWatch, el('span', { text: 'Receive email notifications for watched discussions' })),
            el('label', { className: 'acct-check' }, cbShowSigs, el('span', { text: "Show people's signatures with their messages" }))
          )
        ]),
        buildFormRow('Receive an alert when someone...', [
          el('div', { className: 'acct-check-list' },
            el('label', { className: 'acct-check' }, cbAlertReaction, el('span', { text: 'Reacts to your message' })),
            el('label', { className: 'acct-check' }, cbAlertMention, el('span', { text: 'Mentions you in a message' })),
            el('label', { className: 'acct-check' }, cbAlertDm, el('span', { text: 'Sends you a direct message' }))
          )
        ])
      ),
      el('div', { className: 'acct-form-footer' }, saveBtn, notice)
    );

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      saveBtn.disabled = true;
      try {
        const preferences = validatePreferencesSettings({
          timezone: selTz.value,
          autoWatchCreated: cbWatchCreated.checked,
          autoWatchInteracted: cbWatchInteracted.checked,
          emailOnWatchedReply: cbEmailWatch.checked,
          showSignatures: cbShowSigs.checked,
          alertOnReaction: cbAlertReaction.checked,
          alertOnMention: cbAlertMention.checked,
          alertOnDirectMessage: cbAlertDm.checked
        });
        await saveProfilePatch({ preferences });
        setNotice(notice, 'success', 'Account preferences saved.');
        await logActivity('Preferences updated', `Saved time zone (${preferences.timezone}) and notification preferences.`);
      } catch (err) {
        setNotice(notice, 'error', formatRulesHint(err, 'Firestore'));
      } finally {
        saveBtn.disabled = false;
      }
    });

    panel.appendChild(form);
    container.appendChild(panel);
  }

  /* =========================================================================
   * PAGE 6: SIGNATURE
   * ========================================================================= */
  function renderSignaturePage(container, authUser, profileData) {
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Signature editor' });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('h2', { className: 'acct-panel-title', text: 'Signature' })
      )
    );

    const form = el('form', { id: 'acct-signature-form' });
    const textarea = el('textarea', {
      id: 'acct-signature-input',
      className: 'acct-textarea',
      maxLength: 500,
      rows: 5,
      placeholder: 'Enter your forum signature (up to 500 characters)...',
      value: profileData?.signature || ''
    });
    const counter = el('p', { className: 'acct-help', text: `${textarea.value.length} / 500 characters` });
    const previewBox = el('div', {
      className: 'acct-signature-preview',
      text: textarea.value || 'No signature configured yet.'
    });
    textarea.addEventListener('input', () => {
      counter.textContent = `${textarea.value.length} / 500 characters`;
      previewBox.textContent = textarea.value.trim() || 'No signature configured yet.';
    });

    const notice = makeNotice();
    const saveBtn = el('button', { type: 'submit', className: 'acct-btn acct-btn--primary', text: 'Save' });

    form.append(
      el('div', { className: 'acct-form-rows' },
        buildFormRow('Edit signature', [textarea, counter], { labelFor: 'acct-signature-input' }),
        buildFormRow('Preview', [previewBox])
      ),
      el('div', { className: 'acct-form-footer' }, saveBtn, notice)
    );

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const check = validateSignatureInput(textarea.value);
      if (!check.valid) {
        setNotice(notice, 'error', check.error);
        return;
      }
      saveBtn.disabled = true;
      try {
        await saveProfilePatch({ signature: check.signature });
        setNotice(notice, 'success', 'Signature saved.');
        await logActivity('Signature updated', check.signature ? 'Updated forum signature.' : 'Cleared forum signature.');
      } catch (err) {
        setNotice(notice, 'error', formatRulesHint(err, 'Firestore'));
      } finally {
        saveBtn.disabled = false;
      }
    });

    panel.appendChild(form);
    container.appendChild(panel);
  }

  /* =========================================================================
   * PAGE 7: ALERTS
   * ========================================================================= */
  async function renderAlertsPage(container, authUser) {
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Alerts' });
    const markAllBtn = el('button', {
      type: 'button',
      className: 'acct-btn acct-btn--secondary acct-btn--sm',
      text: 'Mark all read'
    });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('h2', { className: 'acct-panel-title', text: 'Alerts' }),
        markAllBtn
      )
    );

    const listEl = el('div', { className: 'acct-list' },
      el('div', { className: 'acct-empty', text: 'Loading alerts...' })
    );
    const notice = makeNotice();
    panel.append(el('div', { className: 'acct-pad', style: 'padding-bottom:0;' }, notice), listEl);
    container.appendChild(panel);

    const { ctx } = getAuthAndProfile();
    async function load() {
      try {
        const snap = await getDocs(
          query(collection(ctx.db, 'users', authUser.uid, 'alerts'), where('userId', '==', authUser.uid), limit(50))
        );
        const items = sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        unreadAlertCount = items.filter((i) => !i.read).length;
        listEl.textContent = '';
        if (!items.length) {
          listEl.appendChild(el('div', { className: 'acct-empty', text: 'You have no alerts yet. Username approval updates and account notifications appear here.' }));
          return;
        }
        items.forEach((item) => {
          const toggleBtn = el('button', {
            type: 'button',
            className: 'acct-btn acct-btn--secondary acct-btn--sm',
            text: item.read ? 'Mark unread' : 'Mark read',
            onClick: async () => {
              try {
                await updateDoc(doc(ctx.db, 'users', authUser.uid, 'alerts', item.id), { read: !item.read });
                load();
              } catch (err) {
                setNotice(notice, 'error', formatRulesHint(err, 'Firestore'));
              }
            }
          });
          listEl.appendChild(
            el('div', { className: `acct-list-item${item.read ? '' : ' is-unread'}` },
              el('div', { className: 'acct-list-main' },
                el('div', { className: 'acct-list-title', text: item.title }),
                el('div', { className: 'acct-list-desc', text: item.message }),
                el('div', { className: 'acct-list-meta', text: `${formatTs(item.createdAt)} · ${item.read ? 'Read' : 'Unread'}` })
              ),
              toggleBtn
            )
          );
        });
      } catch (err) {
        listEl.textContent = '';
        listEl.appendChild(el('div', { className: 'acct-empty', text: formatRulesHint(err, 'Firestore') }));
      }
    }

    markAllBtn.addEventListener('click', async () => {
      try {
        const snap = await getDocs(
          query(collection(ctx.db, 'users', authUser.uid, 'alerts'), where('userId', '==', authUser.uid), limit(50))
        );
        await Promise.all(
          snap.docs.filter((d) => !d.data().read).map((d) => updateDoc(d.ref, { read: true }))
        );
        load();
      } catch (err) {
        setNotice(notice, 'error', formatRulesHint(err, 'Firestore'));
      }
    });

    load();
  }

  /* =========================================================================
   * PAGE 8: REACTIONS RECEIVED
   * ========================================================================= */
  async function renderReactionsPage(container, authUser, profileData) {
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Reactions received' });
    const score = Math.max(0, Math.floor(Number(profileData?.reactionScore || 0) || 0));
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('div', {},
          el('h2', { className: 'acct-panel-title', text: 'Reactions received' }),
          el('p', { className: 'acct-panel-sub', text: `Total reaction score: ${score}` })
        )
      )
    );

    const listEl = el('div', { className: 'acct-list' },
      el('div', { className: 'acct-empty', text: 'Loading reactions...' })
    );
    panel.appendChild(listEl);
    container.appendChild(panel);

    const { ctx } = getAuthAndProfile();
    try {
      const snap = await getDocs(
        query(collection(ctx.db, 'users', authUser.uid, 'reactions'), where('userId', '==', authUser.uid), limit(50))
      );
      const items = sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      listEl.textContent = '';
      if (!items.length) {
        listEl.appendChild(el('div', { className: 'acct-empty', text: 'No reactions received yet. When members react to your posts, they will be listed here.' }));
        return;
      }
      items.forEach((item) => {
        listEl.appendChild(
          el('div', { className: 'acct-list-item' },
            el('div', { className: 'acct-list-main' },
              el('div', { className: 'acct-list-title', text: `${item.fromUsername} reacted (${item.reactionType})` }),
              el('div', { className: 'acct-list-desc', text: item.contentTitle }),
              el('div', { className: 'acct-list-meta', text: formatTs(item.createdAt) })
            )
          )
        );
      });
    } catch (err) {
      listEl.textContent = '';
      listEl.appendChild(el('div', { className: 'acct-empty', text: formatRulesHint(err, 'Firestore') }));
    }
  }

  /* =========================================================================
   * PAGE 9: BOOKMARKS
   * ========================================================================= */
  async function renderBookmarksPage(container, authUser) {
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Bookmarks' });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('h2', { className: 'acct-panel-title', text: 'Bookmarks' })
      )
    );

    const titleInput = el('input', { id: 'acct-bm-title', className: 'acct-input', placeholder: 'Discussion title (e.g., Server & Forum Rules)', maxLength: 140 });
    const urlInput = el('input', { id: 'acct-bm-url', className: 'acct-input', placeholder: '#forum/rules or https://...', maxLength: 256 });
    const labelInput = el('input', { id: 'acct-bm-label', className: 'acct-input', placeholder: 'Optional label (e.g., Rules, Guides)', maxLength: 40 });
    const noteInput = el('input', { id: 'acct-bm-note', className: 'acct-input', placeholder: 'Optional note', maxLength: 240 });
    const notice = makeNotice();
    const addBtn = el('button', { type: 'submit', id: 'acct-bm-add-btn', className: 'acct-btn acct-btn--primary acct-btn--sm', text: 'Save bookmark' });

    const addForm = el('form', { className: 'acct-pad', style: 'border-bottom:1px solid rgba(110,144,188,0.14);' },
      el('div', { style: 'display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:10px;' },
        titleInput, urlInput, labelInput, noteInput
      ),
      el('div', { className: 'acct-media-actions' }, addBtn),
      notice
    );

    const listEl = el('div', { className: 'acct-list' }, el('div', { className: 'acct-empty', text: 'Loading bookmarks...' }));
    panel.append(addForm, listEl);
    container.appendChild(panel);

    const { ctx } = getAuthAndProfile();
    async function load() {
      try {
        const snap = await getDocs(
          query(collection(ctx.db, 'users', authUser.uid, 'bookmarks'), where('userId', '==', authUser.uid), limit(50))
        );
        const items = sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        listEl.textContent = '';
        if (!items.length) {
          listEl.appendChild(el('div', { className: 'acct-empty', text: 'You have not added any bookmarks yet.' }));
          return;
        }
        items.forEach((item) => {
          const safeHref = item.url.startsWith('#') ? item.url : (sanitizeWebsiteUrl(item.url).url || '#forum');
          listEl.appendChild(
            el('div', { className: 'acct-list-item' },
              el('div', { className: 'acct-list-main' },
                el('a', {
                  href: safeHref,
                  target: safeHref.startsWith('#') ? undefined : '_blank',
                  rel: safeHref.startsWith('#') ? undefined : 'noopener noreferrer',
                  className: 'acct-list-title',
                  style: 'color:#7eb6f2 !important; text-decoration:none;',
                  text: item.title
                }),
                item.note ? el('div', { className: 'acct-list-desc', text: item.note }) : null,
                el('div', { className: 'acct-list-meta', text: [item.label || 'General', formatTs(item.createdAt)].join(' · ') })
              ),
              el('button', {
                type: 'button',
                className: 'acct-btn acct-btn--danger acct-btn--sm',
                text: 'Delete',
                onClick: async () => {
                  try {
                    await deleteDoc(doc(ctx.db, 'users', authUser.uid, 'bookmarks', item.id));
                    load();
                  } catch (err) {
                    setNotice(notice, 'error', formatRulesHint(err, 'Firestore'));
                  }
                }
              })
            )
          );
        });
      } catch (err) {
        listEl.textContent = '';
        listEl.appendChild(el('div', { className: 'acct-empty', text: formatRulesHint(err, 'Firestore') }));
      }
    }

    addForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = titleInput.value.trim();
      const rawUrl = urlInput.value.trim();
      if (!title || !rawUrl) {
        setNotice(notice, 'error', 'Enter both a title and a forum link or URL.');
        return;
      }
      const isHash = rawUrl.startsWith('#forum') || rawUrl.startsWith('#home');
      const finalUrl = isHash ? rawUrl : sanitizeWebsiteUrl(rawUrl).url;
      if (!finalUrl) {
        setNotice(notice, 'error', 'Enter a valid #forum route or https:// URL.');
        return;
      }
      addBtn.disabled = true;
      try {
        const bmId = randomDocId('bm');
        await setDoc(doc(ctx.db, 'users', authUser.uid, 'bookmarks', bmId), {
          userId: authUser.uid,
          title: title.slice(0, 140),
          url: finalUrl.slice(0, 256),
          label: labelInput.value.trim().slice(0, 40),
          note: noteInput.value.trim().slice(0, 240),
          createdAt: serverTimestamp()
        });
        titleInput.value = '';
        urlInput.value = '';
        labelInput.value = '';
        noteInput.value = '';
        setNotice(notice, 'success', 'Bookmark saved.');
        await logActivity('Bookmark saved', `Bookmarked "${title}".`);
        load();
      } catch (err) {
        setNotice(notice, 'error', formatRulesHint(err, 'Firestore'));
      } finally {
        addBtn.disabled = false;
      }
    });

    load();
  }

  /* =========================================================================
   * PAGE 10 & 11: FOLLOWING & IGNORING
   * ========================================================================= */
  async function renderRelationPage(container, authUser, { collectionName, title, actionLabel, emptyText }) {
    const panel = el('section', { className: 'acct-panel', 'aria-label': title });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('h2', { className: 'acct-panel-title', text: title })
      )
    );

    const memberInput = el('input', {
      id: `acct-${collectionName}-input`,
      className: 'acct-input',
      style: 'max-width:300px;',
      placeholder: 'Enter member username',
      maxLength: 25
    });
    const addBtn = el('button', { type: 'submit', className: 'acct-btn acct-btn--primary acct-btn--sm', text: actionLabel });
    const notice = makeNotice();

    const form = el('form', { className: 'acct-inline-toolbar' }, memberInput, addBtn);
    const listEl = el('div', { className: 'acct-list' }, el('div', { className: 'acct-empty', text: 'Loading...' }));
    panel.append(form, el('div', { className: 'acct-pad', style: 'padding-top:10px; padding-bottom:0;' }, notice), listEl);
    container.appendChild(panel);

    const { ctx } = getAuthAndProfile();
    async function load() {
      try {
        const snap = await getDocs(
          query(collection(ctx.db, 'users', authUser.uid, collectionName), where('userId', '==', authUser.uid), limit(50))
        );
        const items = sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        listEl.textContent = '';
        if (!items.length) {
          listEl.appendChild(el('div', { className: 'acct-empty', text: emptyText }));
          return;
        }
        items.forEach((item) => {
          listEl.appendChild(
            el('div', { className: 'acct-list-item' },
              el('div', { className: 'acct-list-main' },
                el('div', { className: 'acct-list-title', text: item.targetUsername }),
                el('div', { className: 'acct-list-meta', text: `Added ${formatTs(item.createdAt)}` })
              ),
              el('button', {
                type: 'button',
                className: 'acct-btn acct-btn--secondary acct-btn--sm',
                text: collectionName === 'following' ? 'Unfollow' : 'Unignore',
                onClick: async () => {
                  try {
                    await deleteDoc(doc(ctx.db, 'users', authUser.uid, collectionName, item.id));
                    load();
                  } catch (err) {
                    setNotice(notice, 'error', formatRulesHint(err, 'Firestore'));
                  }
                }
              })
            )
          );
        });
      } catch (err) {
        listEl.textContent = '';
        listEl.appendChild(el('div', { className: 'acct-empty', text: formatRulesHint(err, 'Firestore') }));
      }
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const raw = memberInput.value.trim();
      const key = normalizeUsernameKey(raw);
      if (raw.length < 3 || !/^[a-z0-9_.-]{3,32}$/.test(key)) {
        setNotice(notice, 'error', 'Enter a valid member username (3–25 letters, numbers, _, -, or .).');
        return;
      }
      addBtn.disabled = true;
      try {
        await setDoc(doc(ctx.db, 'users', authUser.uid, collectionName, key), {
          userId: authUser.uid,
          targetUsername: raw.slice(0, 64),
          createdAt: serverTimestamp()
        });
        memberInput.value = '';
        setNotice(notice, 'success', `Updated ${title.toLowerCase()} list with "${raw}".`);
        await logActivity(`${title} updated`, `${actionLabel}: ${raw}`);
        load();
      } catch (err) {
        setNotice(notice, 'error', formatRulesHint(err, 'Firestore'));
      } finally {
        addBtn.disabled = false;
      }
    });

    load();
  }

  /* =========================================================================
   * PAGE 12: SEARCH DIRECT MESSAGES
   * ========================================================================= */
  async function renderDirectMessagesPage(container, authUser) {
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Search direct messages' });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('h2', { className: 'acct-panel-title', text: 'Search direct messages' })
      )
    );

    const searchInput = el('input', {
      id: 'acct-dm-search',
      className: 'acct-input',
      style: 'max-width:340px;',
      placeholder: 'Search by participant, subject, or message...'
    });
    const composeToggle = el('button', {
      type: 'button',
      className: 'acct-btn acct-btn--primary acct-btn--sm',
      text: 'New direct message'
    });

    const composeForm = el('form', { className: 'acct-pad', hidden: true, style: 'border-bottom:1px solid rgba(110,144,188,0.14);' });
    const dmRecipient = el('input', { className: 'acct-input', placeholder: 'Recipient username', maxLength: 64, required: true });
    const dmSubject = el('input', { className: 'acct-input', placeholder: 'Subject', maxLength: 140, required: true });
    const dmBody = el('textarea', { className: 'acct-textarea', placeholder: 'Write your message...', maxLength: 1000, rows: 3, required: true });
    const dmNotice = makeNotice();
    const dmSendBtn = el('button', { type: 'submit', className: 'acct-btn acct-btn--primary acct-btn--sm', text: 'Send message' });
    composeForm.append(dmRecipient, dmSubject, dmBody, el('div', { className: 'acct-media-actions' }, dmSendBtn), dmNotice);
    composeToggle.addEventListener('click', () => { composeForm.hidden = !composeForm.hidden; });

    const listEl = el('div', { className: 'acct-list' }, el('div', { className: 'acct-empty', text: 'Loading direct messages...' }));
    panel.append(
      el('div', { className: 'acct-inline-toolbar' }, searchInput, composeToggle),
      composeForm,
      listEl
    );
    container.appendChild(panel);

    const { ctx } = getAuthAndProfile();
    let allMessages = [];

    function renderFiltered() {
      const q = searchInput.value.trim().toLowerCase();
      const filtered = q
        ? allMessages.filter((m) =>
            String(m.participant || '').toLowerCase().includes(q) ||
            String(m.subject || '').toLowerCase().includes(q) ||
            String(m.body || '').toLowerCase().includes(q)
          )
        : allMessages;
      listEl.textContent = '';
      if (!filtered.length) {
        listEl.appendChild(el('div', {
          className: 'acct-empty',
          text: q ? `No direct messages match "${q}".` : 'No direct messages yet. Start a conversation above.'
        }));
        return;
      }
      filtered.forEach((m) => {
        listEl.appendChild(
          el('div', { className: `acct-list-item${m.read ? '' : ' is-unread'}` },
            el('div', { className: 'acct-list-main' },
              el('div', { className: 'acct-list-title', text: m.subject }),
              el('div', { className: 'acct-list-desc', text: m.body }),
              el('div', { className: 'acct-list-meta', text: `${m.direction === 'sent' ? 'To' : 'From'} ${m.participant} · ${formatTs(m.createdAt)}` })
            ),
            el('button', {
              type: 'button',
              className: 'acct-btn acct-btn--danger acct-btn--sm',
              text: 'Delete',
              onClick: async () => {
                try {
                  await deleteDoc(doc(ctx.db, 'users', authUser.uid, 'directMessages', m.id));
                  load();
                } catch (err) {
                  setNotice(dmNotice, 'error', formatRulesHint(err, 'Firestore'));
                }
              }
            })
          )
        );
      });
    }

    searchInput.addEventListener('input', renderFiltered);

    async function load() {
      try {
        const snap = await getDocs(
          query(collection(ctx.db, 'users', authUser.uid, 'directMessages'), where('userId', '==', authUser.uid), limit(50))
        );
        allMessages = sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        renderFiltered();
      } catch (err) {
        listEl.textContent = '';
        listEl.appendChild(el('div', { className: 'acct-empty', text: formatRulesHint(err, 'Firestore') }));
      }
    }

    composeForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const participant = dmRecipient.value.trim();
      const subject = dmSubject.value.trim();
      const body = dmBody.value.trim();
      if (!participant || !subject || !body) {
        setNotice(dmNotice, 'error', 'Recipient, subject, and message body are required.');
        return;
      }
      dmSendBtn.disabled = true;
      try {
        const msgId = randomDocId('dm');
        await setDoc(doc(ctx.db, 'users', authUser.uid, 'directMessages', msgId), {
          userId: authUser.uid,
          participant: participant.slice(0, 64),
          subject: subject.slice(0, 140),
          body: body.slice(0, 1000),
          direction: 'sent',
          read: true,
          createdAt: serverTimestamp()
        });
        dmRecipient.value = '';
        dmSubject.value = '';
        dmBody.value = '';
        setNotice(dmNotice, 'success', `Direct message sent to ${participant}.`);
        await logActivity('Direct message sent', `Messaged ${participant}: "${subject}".`);
        load();
      } catch (err) {
        setNotice(dmNotice, 'error', formatRulesHint(err, 'Firestore'));
      } finally {
        dmSendBtn.disabled = false;
      }
    });

    load();
  }

  /* =========================================================================
   * PAGE 13 & 14: YOUR NEWS FEED & LATEST ACTIVITY
   * ========================================================================= */
  async function renderActivityFeedPage(container, authUser, { title, subtitle, emptyText }) {
    const panel = el('section', { className: 'acct-panel', 'aria-label': title });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('div', {},
          el('h2', { className: 'acct-panel-title', text: title }),
          el('p', { className: 'acct-panel-sub', text: subtitle })
        )
      )
    );

    const listEl = el('div', { className: 'acct-list' }, el('div', { className: 'acct-empty', text: 'Loading activity...' }));
    panel.appendChild(listEl);
    container.appendChild(panel);

    const { ctx } = getAuthAndProfile();
    try {
      const snap = await getDocs(
        query(collection(ctx.db, 'users', authUser.uid, 'activity'), where('userId', '==', authUser.uid), limit(50))
      );
      const items = sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      listEl.textContent = '';
      if (!items.length) {
        listEl.appendChild(el('div', { className: 'acct-empty', text: emptyText }));
        return;
      }
      items.forEach((item) => {
        listEl.appendChild(
          el('div', { className: 'acct-list-item' },
            el('div', { className: 'acct-list-main' },
              el('div', { className: 'acct-list-title', text: item.action }),
              el('div', { className: 'acct-list-desc', text: item.detail }),
              el('div', { className: 'acct-list-meta', text: formatTs(item.createdAt) })
            )
          )
        );
      });
    } catch (err) {
      listEl.textContent = '';
      listEl.appendChild(el('div', { className: 'acct-empty', text: formatRulesHint(err, 'Firestore') }));
    }
  }

  /* =========================================================================
   * PAGE 15: YOUR ACCOUNT OVERVIEW
   * ========================================================================= */
  function renderOverviewPage(container, authUser, profileData) {
    const vm = buildPublicProfileView({ authUser, profileData });
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Your account overview' });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('div', {},
          el('h2', { className: 'acct-panel-title', text: 'Your account' }),
          el('p', { className: 'acct-panel-sub', text: 'Summary of your Grand RolePlay account status and quick actions.' })
        )
      )
    );

    panel.appendChild(
      el('div', { className: 'acct-kv-grid' },
        el('div', {}, el('div', { className: 'acct-kv-label', text: 'Username' }), el('div', { className: 'acct-kv-value', text: vm.username })),
        el('div', {}, el('div', { className: 'acct-kv-label', text: 'Email' }), el('div', { className: 'acct-kv-value', text: authUser.email || '' })),
        el('div', {}, el('div', { className: 'acct-kv-label', text: 'Authorized Role' }), el('div', { className: 'acct-kv-value', text: vm.roleLabel })),
        el('div', {}, el('div', { className: 'acct-kv-label', text: 'Email Verification' }), el('div', { className: 'acct-kv-value', text: authUser.emailVerified ? 'Verified' : 'Pending verification' })),
        el('div', {}, el('div', { className: 'acct-kv-label', text: 'Nickname' }), el('div', { className: 'acct-kv-value', text: vm.nickname })),
        el('div', {}, el('div', { className: 'acct-kv-label', text: 'Member Since' }), el('div', { className: 'acct-kv-value', text: authUser.metadata?.creationTime || 'Active member' }))
      )
    );

    panel.appendChild(
      el('div', { className: 'acct-form-footer', style: 'padding-left:20px;' },
        el('a', { href: '#forum/account/details', className: 'acct-btn acct-btn--primary acct-btn--sm', text: 'Edit account details' }),
        el('a', { href: '#forum/account/security', className: 'acct-btn acct-btn--secondary acct-btn--sm', text: 'Password & security' }),
        el('a', { href: '#forum/account/profile', className: 'acct-btn acct-btn--secondary acct-btn--sm', text: 'View public profile' })
      )
    );

    container.appendChild(panel);
  }

  /* =========================================================================
   * PAGE 16: ADMIN USERNAME CHANGE APPROVAL QUEUE (Admin / Owner ONLY)
   * ========================================================================= */
  async function renderAdminRequestsPage(container, authUser, profileData) {
    const panel = el('section', { className: 'acct-panel', 'aria-label': 'Admin username change requests' });
    panel.appendChild(
      el('div', { className: 'acct-panel-head' },
        el('div', {},
          el('h2', { className: 'acct-panel-title', text: 'Username change requests' }),
          el('p', { className: 'acct-panel-sub', text: 'Administrator review queue. Only authorized Admins/Owners can approve or reject username changes.' })
        )
      )
    );

    if (!isCurrentUserAdmin(authUser, profileData) && !canReviewUsernameRequest(profileData?.staffRole)) {
      panel.appendChild(el('div', { className: 'acct-empty', text: 'Administrator privileges are required to review username change requests.' }));
      container.appendChild(panel);
      return;
    }

    const notice = makeNotice();
    const listEl = el('div', { className: 'acct-list' }, el('div', { className: 'acct-empty', text: 'Loading username change requests...' }));
    panel.append(el('div', { className: 'acct-pad', style: 'padding-bottom:0;' }, notice), listEl);
    container.appendChild(panel);

    const { ctx } = getAuthAndProfile();

    async function handleDecision(reqItem, decision, noteText) {
      try {
        const decisionPayload = buildUsernameRequestDecisionPayload({
          decision,
          reviewerUid: authUser.uid,
          reviewNote: noteText,
          timestamp: serverTimestamp()
        });

        await updateDoc(doc(ctx.db, 'usernameChangeRequests', reqItem.id), decisionPayload);

        if (decision === 'approved') {
          await setDoc(doc(ctx.db, 'usernames', reqItem.requestedUsernameLower), {
            uid: reqItem.userId,
            username: reqItem.requestedUsername,
            reservedAt: serverTimestamp()
          });
          await updateDoc(doc(ctx.db, 'users', reqItem.userId), {
            username: reqItem.requestedUsername,
            displayName: reqItem.requestedUsername,
            updatedAt: serverTimestamp()
          });
          await setDoc(doc(ctx.db, 'publicProfiles', reqItem.userId), {
            uid: reqItem.userId,
            username: reqItem.requestedUsername,
            usernameLower: reqItem.requestedUsernameLower,
            updatedAt: serverTimestamp()
          }, { merge: true });
          await setDoc(doc(ctx.db, 'users', reqItem.userId, 'alerts', randomDocId('alert')), {
            userId: reqItem.userId,
            type: 'username_approved',
            title: 'Username change approved',
            message: `Your username has been updated from ${reqItem.currentUsername} to ${reqItem.requestedUsername}.`,
            read: false,
            createdAt: serverTimestamp()
          });
          setNotice(notice, 'success', `Approved rename to "${reqItem.requestedUsername}" and notified user.`);
        } else {
          await setDoc(doc(ctx.db, 'users', reqItem.userId, 'alerts', randomDocId('alert')), {
            userId: reqItem.userId,
            type: 'username_rejected',
            title: 'Username change rejected',
            message: `Your request to change your username to "${reqItem.requestedUsername}" was rejected${noteText ? `: ${noteText}` : '. Your existing username remains active.'}`,
            read: false,
            createdAt: serverTimestamp()
          });
          setNotice(notice, 'warning', `Rejected request for "${reqItem.requestedUsername}" and notified user.`);
        }
        load();
      } catch (err) {
        setNotice(notice, 'error', formatRulesHint(err, 'Firestore'));
      }
    }

    async function load() {
      try {
        const snap = await getDocs(query(collection(ctx.db, 'usernameChangeRequests'), limit(50)));
        const items = sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        listEl.textContent = '';
        if (!items.length) {
          listEl.appendChild(el('div', { className: 'acct-empty', text: 'No username change requests have been submitted yet.' }));
          return;
        }
        items.forEach((reqItem) => {
          const isPending = reqItem.status === 'pending';
          const noteInput = isPending
            ? el('input', {
                className: 'acct-input',
                style: 'max-width:260px; padding:6px 10px; font-size:0.82rem;',
                placeholder: 'Optional review note',
                maxLength: 240
              })
            : null;
          const actions = isPending
            ? el('div', { style: 'display:grid; gap:8px; justify-items:end;' },
                noteInput,
                el('div', { className: 'acct-media-actions' },
                  el('button', {
                    type: 'button',
                    className: 'acct-btn acct-btn--primary acct-btn--sm',
                    text: 'Approve',
                    onClick: () => handleDecision(reqItem, 'approved', noteInput.value.trim())
                  }),
                  el('button', {
                    type: 'button',
                    className: 'acct-btn acct-btn--danger acct-btn--sm',
                    text: 'Reject',
                    onClick: () => handleDecision(reqItem, 'rejected', noteInput.value.trim())
                  })
                )
              )
            : el('span', {
                className: 'acct-list-meta',
                text: `${reqItem.status.toUpperCase()}${reqItem.reviewNote ? ` · ${reqItem.reviewNote}` : ''}`
              });

          listEl.appendChild(
            el('div', { className: `acct-list-item${isPending ? ' is-unread' : ''}` },
              el('div', { className: 'acct-list-main' },
                el('div', { className: 'acct-list-title', text: `${reqItem.currentUsername} → ${reqItem.requestedUsername}` }),
                reqItem.reason ? el('div', { className: 'acct-list-desc', text: `Reason: ${reqItem.reason}` }) : null,
                el('div', { className: 'acct-list-meta', text: `Status: ${reqItem.status} · Submitted ${formatTs(reqItem.createdAt)}` })
              ),
              actions
            )
          );
        });
      } catch (err) {
        listEl.textContent = '';
        listEl.appendChild(el('div', { className: 'acct-empty', text: formatRulesHint(err, 'Firestore') }));
      }
    }

    load();
  }

  /* =========================================================================
   * MAIN ACCOUNT PAGE RENDERER
   * ========================================================================= */
  let renderSeq = 0;

  async function renderAccountPage(slug) {
    const seq = ++renderSeq;
    currentSlug = slug || 'details';
    clearPendingMedia();

    const { authUser, profileData } = getAuthAndProfile();

    // Require authentication
    if (!authUser) {
      root.textContent = '';
      root.appendChild(
        el('div', { className: 'acct-signedout-gate' },
          el('h1', { className: 'acct-page-title', text: 'Sign in to manage your account' }),
          el('p', { className: 'acct-help', text: 'You need to be logged into your Grand RolePlay account to view account details, security settings, and messages.' }),
          el('div', { className: 'acct-media-actions' },
            el('a', { href: '#forum/login', className: 'acct-btn acct-btn--primary', text: 'Log in' }),
            el('a', { href: '#forum', className: 'acct-btn acct-btn--secondary', text: 'Back to Forum' })
          )
        )
      );
      return;
    }

    await refreshUnreadAlertCount();
    if (seq !== renderSeq) return;

    root.textContent = '';

    const pageTitle = PAGE_TITLES[currentSlug] || 'Account details';
    const isAdmin = isCurrentUserAdmin(authUser, profileData);

    // Breadcrumbs
    root.appendChild(
      el('nav', { className: 'acct-breadcrumb', 'aria-label': 'Account breadcrumb' },
        el('a', { href: '#forum', text: 'Forum' }),
        el('span', { className: 'acct-breadcrumb-sep', 'aria-hidden': 'true', text: '›' }),
        el('a', { href: '#forum/account/overview', text: 'Your account' }),
        el('span', { className: 'acct-breadcrumb-sep', 'aria-hidden': 'true', text: '›' }),
        el('span', { className: 'acct-breadcrumb-current', text: pageTitle })
      )
    );

    // Page Header + Mobile Menu Button
    const mobileToggleBtn = el('button', {
      type: 'button',
      id: 'acct-mobile-nav-toggle',
      className: 'acct-mobile-nav-toggle',
      'aria-expanded': mobileMenuOpen ? 'true' : 'false',
      text: mobileMenuOpen ? 'Hide account menu' : 'Account menu',
      onClick: () => {
        mobileMenuOpen = !mobileMenuOpen;
        sidebarEl.classList.toggle('is-mobile-collapsed', !mobileMenuOpen);
        mobileToggleBtn.setAttribute('aria-expanded', mobileMenuOpen ? 'true' : 'false');
        mobileToggleBtn.textContent = mobileMenuOpen ? 'Hide account menu' : 'Account menu';
      }
    });

    root.appendChild(
      el('div', { className: 'acct-page-header' },
        el('h1', { id: 'acct-active-page-title', className: 'acct-page-title', text: pageTitle }),
        mobileToggleBtn
      )
    );

    // Left Navigation Sidebar
    const sidebarEl = el('aside', {
      id: 'acct-sidebar-nav',
      className: `acct-sidebar${mobileMenuOpen ? '' : ' is-mobile-collapsed'}`,
      'aria-label': 'Account navigation'
    });

    ACCOUNT_NAV_GROUPS.forEach((group) => {
      const list = el('ul', { className: 'acct-nav-list' });
      group.items.forEach((item) => {
        const isActive = item.slug === currentSlug;
        const countNode = item.slug === 'alerts' && unreadAlertCount > 0
          ? el('span', { className: 'acct-nav-count', text: String(unreadAlertCount) })
          : null;
        list.appendChild(
          el('li', {},
            el('a', {
              href: `#forum/account/${item.slug}`,
              className: `acct-nav-link${isActive ? ' is-active' : ''}`,
              'aria-current': isActive ? 'page' : undefined,
              onClick: () => { mobileMenuOpen = false; }
            }, el('span', { text: item.label }), countNode)
          )
        );
      });
      sidebarEl.appendChild(
        el('div', { className: 'acct-nav-group' },
          el('div', { className: 'acct-nav-group-title', text: group.label }),
          list
        )
      );
    });

    if (isAdmin) {
      const adminActive = currentSlug === ADMIN_NAV_ITEM.slug;
      sidebarEl.appendChild(
        el('div', { className: 'acct-nav-group' },
          el('div', { className: 'acct-nav-group-title', text: 'Administration' }),
          el('ul', { className: 'acct-nav-list' },
            el('li', {},
              el('a', {
                href: `#forum/account/${ADMIN_NAV_ITEM.slug}`,
                className: `acct-nav-link${adminActive ? ' is-active' : ''}`,
                'aria-current': adminActive ? 'page' : undefined,
                onClick: () => { mobileMenuOpen = false; }
              }, el('span', { text: ADMIN_NAV_ITEM.label }))
            )
          )
        )
      );
    }

    // Log out group
    sidebarEl.appendChild(
      el('div', { className: 'acct-nav-group' },
        el('ul', { className: 'acct-nav-list' },
          el('li', {},
            el('button', {
              type: 'button',
              id: 'acct-sidebar-logout-btn',
              className: 'acct-nav-link acct-nav-link--danger',
              onClick: async () => {
                if (typeof window.__signOutTheftUser === 'function') {
                  await window.__signOutTheftUser();
                  window.location.hash = '#forum';
                }
              }
            }, el('span', { text: 'Log out' }))
          )
        )
      )
    );

    // Right Main Content Area
    const mainEl = el('div', { id: 'acct-main-content', className: 'acct-main' });

    switch (currentSlug) {
      case 'profile':
        renderProfilePage(mainEl, authUser, profileData);
        break;
      case 'direct-messages':
        renderDirectMessagesPage(mainEl, authUser);
        break;
      case 'news-feed':
        renderActivityFeedPage(mainEl, authUser, {
          title: 'Your news feed',
          subtitle: 'Recent updates from your account and followed community activity.',
          emptyText: 'Your news feed is currently empty. Follow members or update your profile to see activity here.'
        });
        break;
      case 'latest-activity':
        renderActivityFeedPage(mainEl, authUser, {
          title: 'Latest activity',
          subtitle: 'Chronological log of your account changes and forum actions.',
          emptyText: 'No recent activity recorded yet.'
        });
        break;
      case 'overview':
        renderOverviewPage(mainEl, authUser, profileData);
        break;
      case 'alerts':
        renderAlertsPage(mainEl, authUser);
        break;
      case 'reactions':
        renderReactionsPage(mainEl, authUser, profileData);
        break;
      case 'bookmarks':
        renderBookmarksPage(mainEl, authUser);
        break;
      case 'security':
        renderSecurityPage(mainEl, authUser);
        break;
      case 'privacy':
        renderPrivacyPage(mainEl, authUser, profileData);
        break;
      case 'preferences':
        renderPreferencesPage(mainEl, authUser, profileData);
        break;
      case 'signature':
        renderSignaturePage(mainEl, authUser, profileData);
        break;
      case 'following':
        renderRelationPage(mainEl, authUser, {
          collectionName: 'following',
          title: 'Following',
          actionLabel: 'Follow member',
          emptyText: 'You are not following any members yet.'
        });
        break;
      case 'ignoring':
        renderRelationPage(mainEl, authUser, {
          collectionName: 'ignoring',
          title: 'Ignoring',
          actionLabel: 'Ignore member',
          emptyText: 'You are not ignoring any members.'
        });
        break;
      case 'admin-requests':
        renderAdminRequestsPage(mainEl, authUser, profileData);
        break;
      case 'details':
      default:
        renderAccountDetailsPage(mainEl, authUser, profileData);
        break;
    }

    root.appendChild(el('div', { className: 'acct-shell' }, sidebarEl, mainEl));
  }

  // Expose mount hook for handleRoute() in index.html
  window.__renderForumAccountPage = (slug) => {
    renderAccountPage(slug);
  };

  // Re-render automatically if auth/profile state changes while on an account route
  window.addEventListener('theft-auth-changed', () => {
    const parsed = parseAccountRoute({ hash: window.location.hash, pathname: window.location.pathname });
    if (parsed.isAccountRoute && !root.hidden) {
      renderAccountPage(parsed.slug);
    }
  });
}
