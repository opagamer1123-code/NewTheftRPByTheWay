/**
 * Pure session persistence and Forum User Profile view-model helpers.
 * Keeps all role, stat, and avatar sanitization deterministic and unit-tested.
 */

import {
  deriveDefaultCharacterName,
  normalizeStaffRole,
  formatStaffRoleLabel
} from './auth-account-helpers.js';

export function resolvePersistenceMode(stayLoggedIn) {
  return stayLoggedIn ? 'local' : 'session';
}

export function sanitizeAvatarUrl(rawUrl) {
  const value = String(rawUrl || '').trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function deriveAvatarInitials(name) {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'TP';
  const parts = cleaned
    .replace(/[^a-zA-Z0-9\s_-]+/g, ' ')
    .split(/[\s_-]+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  const word = parts[0] || cleaned;
  return word.slice(0, 2).toUpperCase();
}

function toSafeCount(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

/**
 * Builds the Forum sidebar & navbar user profile view-model from authenticated
 * Firebase Auth state and trusted Firestore profile data.
 */
export function buildForumUserViewModel({ authUser, profileData = null } = {}) {
  if (!authUser || !authUser.uid) {
    return null;
  }

  const email = String(authUser.email || profileData?.email || '').trim();
  const explicitName = String(
    profileData?.username ||
    profileData?.characterName ||
    profileData?.displayName ||
    authUser.displayName ||
    ''
  ).trim();
  const username = deriveDefaultCharacterName(email, explicitName);
  const staffRoleKey = normalizeStaffRole(profileData?.staffRole);
  const roleLabel = formatStaffRoleLabel(staffRoleKey);
  const photoURL = sanitizeAvatarUrl(profileData?.photoURL || authUser.photoURL || '');

  return {
    uid: String(authUser.uid),
    email,
    username,
    photoURL,
    initials: deriveAvatarInitials(username),
    staffRoleKey,
    roleLabel,
    messagesCount: toSafeCount(profileData?.messagesCount),
    reactionScore: toSafeCount(profileData?.reactionScore),
    trophyPoints: toSafeCount(profileData?.trophyPoints)
  };
}

export function getSidebarToggleLabel(isHidden, isSignedIn) {
  const widgetName = isSignedIn ? 'Profile widget' : 'Login widget';
  return isHidden ? `Show ${widgetName}` : `Hide ${widgetName}`;
}
