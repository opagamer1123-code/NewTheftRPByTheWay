/**
 * Pure domain helpers, navigation registry, validation, and RBAC rules
 * for the Grand RolePlay / Theft RP Complete User Account System.
 * Zero DOM or Firebase SDK dependencies so every rule is fast-unit-tested.
 */

import {
  normalizeStaffRole,
  formatStaffRoleLabel,
  deriveDefaultCharacterName
} from './auth-account-helpers.js';
import { sanitizeAvatarUrl, deriveAvatarInitials } from './forum-auth-session.js';

export const ALLOWED_GENDERS = Object.freeze([
  'not_specified',
  'male',
  'female',
  'non_binary',
  'other'
]);

export const ALLOWED_PRIVACY_LEVELS = Object.freeze([
  'everyone',
  'members',
  'following',
  'nobody'
]);

export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif'
]);

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_BANNER_BYTES = 5 * 1024 * 1024; // 5 MB

export const ACCOUNT_NAV_GROUPS = Object.freeze([
  {
    id: 'profile-activity',
    label: 'Account overview',
    items: [
      { slug: 'profile', label: 'Your profile' },
      { slug: 'direct-messages', label: 'Search direct messages' },
      { slug: 'news-feed', label: 'Your news feed' },
      { slug: 'latest-activity', label: 'Latest activity' }
    ]
  },
  {
    id: 'your-account',
    label: 'Your account',
    items: [
      { slug: 'overview', label: 'Your account' },
      { slug: 'alerts', label: 'Alerts' },
      { slug: 'reactions', label: 'Reactions received' },
      { slug: 'bookmarks', label: 'Bookmarks' }
    ]
  },
  {
    id: 'settings',
    label: 'Settings',
    items: [
      { slug: 'details', label: 'Account details' },
      { slug: 'security', label: 'Password and security' },
      { slug: 'privacy', label: 'Privacy' },
      { slug: 'preferences', label: 'Preferences' },
      { slug: 'signature', label: 'Signature' },
      { slug: 'following', label: 'Following' },
      { slug: 'ignoring', label: 'Ignoring' }
    ]
  }
]);

export const ADMIN_NAV_ITEM = Object.freeze({
  slug: 'admin-requests',
  label: 'Username requests'
});

const VALID_SLUGS = new Set([
  ...ACCOUNT_NAV_GROUPS.flatMap((g) => g.items.map((item) => item.slug)),
  ADMIN_NAV_ITEM.slug
]);

export function parseAccountRoute(locationLike = {}) {
  const rawHash = String(locationLike.hash || '').trim().replace(/^#/, '');
  const rawPath = String(locationLike.pathname || '').trim();
  const source = rawHash || rawPath;
  const cleaned = source.split('?')[0].replace(/^\/+|\/+$/g, '').toLowerCase();

  let sub = '';
  if (cleaned === 'forum/account' || cleaned === 'account') {
    return { isAccountRoute: true, slug: 'details' };
  }
  if (cleaned.startsWith('forum/account/')) {
    sub = cleaned.slice('forum/account/'.length).split('/')[0];
  } else if (cleaned.startsWith('account/')) {
    sub = cleaned.slice('account/'.length).split('/')[0];
  } else if (cleaned === 'forum/profile') {
    return { isAccountRoute: true, slug: 'profile' };
  } else {
    return { isAccountRoute: false, slug: null };
  }

  return {
    isAccountRoute: true,
    slug: VALID_SLUGS.has(sub) ? sub : 'details'
  };
}

export function isAdminStaffRole(staffRole) {
  const normalized = normalizeStaffRole(staffRole);
  return normalized === 'admin' || normalized === 'owner';
}

export function canReviewUsernameRequest(staffRole) {
  return isAdminStaffRole(staffRole);
}

function clamp(val, maxLen) {
  return String(val ?? '').trim().slice(0, maxLen);
}

const USERNAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9 _.-]{1,23}[a-zA-Z0-9]$/;
const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'owner',
  'staff',
  'moderator',
  'system',
  'support',
  'grandrp',
  'theftrp'
]);

export function normalizeUsernameKey(username) {
  return String(username || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

export function validateUsernameCandidate(rawUsername, currentUsername = '') {
  const candidate = String(rawUsername || '').trim().replace(/\s+/g, ' ');
  if (candidate.length < 3 || candidate.length > 25) {
    return { valid: false, error: 'Username must be between 3 and 25 characters.' };
  }
  if (!USERNAME_PATTERN.test(candidate)) {
    return {
      valid: false,
      error: 'Username must start and end with a letter or number and use only letters, numbers, spaces, _, -, or .'
    };
  }
  const key = normalizeUsernameKey(candidate);
  if (RESERVED_USERNAMES.has(key)) {
    return { valid: false, error: 'This username is reserved and cannot be requested.' };
  }
  if (currentUsername && normalizeUsernameKey(currentUsername) === key) {
    return { valid: false, error: 'Requested username must be different from your current username.' };
  }
  return { valid: true, username: candidate, usernameKey: key };
}

export function sanitizeWebsiteUrl(rawUrl) {
  const value = String(rawUrl || '').trim();
  if (!value) return { valid: true, url: '' };
  if (value.length > 256) {
    return { valid: false, error: 'Website URL must be 256 characters or fewer.' };
  }
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, error: 'Website must use http:// or https://.' };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return { valid: false, error: 'Please enter a valid website domain (e.g., https://example.com).' };
    }
    return { valid: true, url: parsed.href };
  } catch {
    return { valid: false, error: 'Please enter a valid website URL.' };
  }
}

export function validateDateOfBirth({ month, day, year } = {}, nowDate = new Date()) {
  const mStr = String(month ?? '').trim();
  const dStr = String(day ?? '').trim();
  const yStr = String(year ?? '').trim();

  if (!mStr && !dStr && !yStr) {
    return { valid: true, dob: { month: 0, day: 0, year: 0 } };
  }

  const m = Number(mStr);
  const d = Number(dStr);
  const y = yStr ? Number(yStr) : 0;

  if (!Number.isInteger(m) || m < 1 || m > 12) {
    return { valid: false, error: 'Select a valid birth month.' };
  }
  if (!Number.isInteger(d) || d < 1 || d > 31) {
    return { valid: false, error: 'Enter a valid birth day (1–31).' };
  }
  const checkYear = y || 2000;
  if (yStr) {
    const currentYear = nowDate.getUTCFullYear();
    if (!Number.isInteger(y) || y < 1900 || y > currentYear) {
      return { valid: false, error: `Enter a valid birth year between 1900 and ${currentYear}.` };
    }
  }
  const probe = new Date(Date.UTC(checkYear, m - 1, d));
  if (
    probe.getUTCFullYear() !== checkYear ||
    probe.getUTCMonth() !== m - 1 ||
    probe.getUTCDate() !== d
  ) {
    return { valid: false, error: 'That calendar date does not exist.' };
  }
  if (yStr && probe.getTime() > nowDate.getTime()) {
    return { valid: false, error: 'Date of birth cannot be in the future.' };
  }

  return { valid: true, dob: { month: m, day: d, year: y } };
}

export function formatVisibleBirthday(dob, { showBirthDate = false, showBirthYear = false } = {}) {
  if (!showBirthDate || !dob || !dob.month || !dob.day) return '';
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const monthName = months[dob.month - 1];
  if (!monthName) return '';
  if (showBirthYear && dob.year) {
    return `${monthName} ${dob.day}, ${dob.year}`;
  }
  return `${monthName} ${dob.day}`;
}

export function validateAccountDetailsInput(input = {}, nowDate = new Date()) {
  const nickname = clamp(input.nickname, 64);
  if (!nickname) {
    return { valid: false, error: 'Nickname is required.' };
  }

  const websiteCheck = sanitizeWebsiteUrl(input.website);
  if (!websiteCheck.valid) {
    return { valid: false, error: websiteCheck.error };
  }

  const dobCheck = validateDateOfBirth(
    { month: input.dobMonth, day: input.dobDay, year: input.dobYear },
    nowDate
  );
  if (!dobCheck.valid) {
    return { valid: false, error: dobCheck.error };
  }

  const rawGender = String(input.gender || 'not_specified').trim().toLowerCase();
  const gender = ALLOWED_GENDERS.includes(rawGender) ? rawGender : 'not_specified';

  return {
    valid: true,
    data: {
      characterName: nickname,
      nickname,
      customTitle: clamp(input.customTitle, 64),
      location: clamp(input.location, 96),
      website: websiteCheck.url,
      gender,
      occupation: clamp(input.occupation, 96),
      dobMonth: dobCheck.dob.month,
      dobDay: dobCheck.dob.day,
      dobYear: dobCheck.dob.year,
      showBirthDate: Boolean(input.showBirthDate),
      showBirthYear: Boolean(input.showBirthYear),
      emailOnNews: Boolean(input.emailOnNews),
      emailOnActivity: Boolean(input.emailOnActivity),
      emailOnDirectMessage: Boolean(input.emailOnDirectMessage)
    }
  };
}

export function validateImageUploadFile(file, kind = 'avatar') {
  if (!file) {
    return { valid: false, error: 'Please select an image file first.' };
  }
  const mime = String(file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(mime)) {
    return { valid: false, error: 'Only JPEG, PNG, WebP, or GIF images are allowed.' };
  }
  const maxBytes = kind === 'banner' ? MAX_BANNER_BYTES : MAX_AVATAR_BYTES;
  const maxLabel = kind === 'banner' ? '5 MB' : '2 MB';
  const size = Number(file.size || 0);
  if (!Number.isFinite(size) || size <= 0) {
    return { valid: false, error: 'Selected image file is empty.' };
  }
  if (size > maxBytes) {
    return { valid: false, error: `Image must be smaller than ${maxLabel}.` };
  }
  const extMap = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif'
  };
  return { valid: true, extension: extMap[mime] || 'png', mime };
}

export function validateSignatureInput(rawText) {
  const text = String(rawText ?? '').trim();
  if (text.length > 500) {
    return { valid: false, error: 'Signature must be 500 characters or fewer.' };
  }
  return { valid: true, signature: text };
}

function normalizePrivacyLevel(val, fallback = 'members') {
  const clean = String(val || '').trim().toLowerCase();
  return ALLOWED_PRIVACY_LEVELS.includes(clean) ? clean : fallback;
}

export function validatePrivacySettings(input = {}) {
  return {
    showOnlineStatus: Boolean(input.showOnlineStatus),
    showCurrentActivity: Boolean(input.showCurrentActivity),
    viewProfile: normalizePrivacyLevel(input.viewProfile, 'members'),
    postOnProfile: normalizePrivacyLevel(input.postOnProfile, 'members'),
    receiveDirectMessages: normalizePrivacyLevel(input.receiveDirectMessages, 'members'),
    viewIdentities: normalizePrivacyLevel(input.viewIdentities, 'members')
  };
}

export function validatePreferencesSettings(input = {}) {
  return {
    timezone: clamp(input.timezone || 'UTC', 64) || 'UTC',
    autoWatchCreated: Boolean(input.autoWatchCreated),
    autoWatchInteracted: Boolean(input.autoWatchInteracted),
    emailOnWatchedReply: Boolean(input.emailOnWatchedReply),
    showSignatures: Boolean(input.showSignatures),
    alertOnReaction: Boolean(input.alertOnReaction),
    alertOnMention: Boolean(input.alertOnMention),
    alertOnDirectMessage: Boolean(input.alertOnDirectMessage)
  };
}

export function buildUsernameRequestCreatePayload({
  uid,
  currentUsername,
  requestedUsername,
  reason = '',
  timestamp
}) {
  const check = validateUsernameCandidate(requestedUsername, currentUsername);
  if (!check.valid) {
    throw new Error(check.error);
  }
  return {
    userId: clamp(uid, 128),
    currentUsername: clamp(currentUsername, 64) || 'Player',
    requestedUsername: check.username,
    requestedUsernameLower: check.usernameKey,
    reason: clamp(reason, 240),
    status: 'pending',
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

export function buildUsernameRequestDecisionPayload({
  decision,
  reviewerUid,
  reviewNote = '',
  timestamp
}) {
  const status = decision === 'approved' ? 'approved' : decision === 'rejected' ? 'rejected' : null;
  if (!status) {
    throw new Error('Decision must be approved or rejected.');
  }
  return {
    status,
    reviewedBy: clamp(reviewerUid, 128),
    reviewNote: clamp(reviewNote, 240),
    reviewedAt: timestamp,
    updatedAt: timestamp
  };
}

export function buildPublicProfileView({ authUser, profileData = null } = {}) {
  if (!authUser || !authUser.uid) return null;
  const email = String(authUser.email || profileData?.email || '').trim();
  const username = String(
    profileData?.username ||
    profileData?.displayName ||
    profileData?.characterName ||
    authUser.displayName ||
    deriveDefaultCharacterName(email)
  ).trim();
  const nickname = String(profileData?.nickname || profileData?.characterName || username).trim();
  const staffRoleKey = normalizeStaffRole(profileData?.staffRole);

  return {
    uid: String(authUser.uid),
    username,
    nickname,
    customTitle: clamp(profileData?.customTitle, 64),
    staffRoleKey,
    roleLabel: formatStaffRoleLabel(staffRoleKey),
    photoURL: sanitizeAvatarUrl(profileData?.photoURL || authUser.photoURL || ''),
    bannerURL: sanitizeAvatarUrl(profileData?.bannerURL || ''),
    initials: deriveAvatarInitials(username),
    location: clamp(profileData?.location, 96),
    website: sanitizeWebsiteUrl(profileData?.website).url || '',
    gender: ALLOWED_GENDERS.includes(profileData?.gender) ? profileData.gender : 'not_specified',
    occupation: clamp(profileData?.occupation, 96),
    visibleBirthday: formatVisibleBirthday(
      {
        month: Number(profileData?.dobMonth || 0),
        day: Number(profileData?.dobDay || 0),
        year: Number(profileData?.dobYear || 0)
      },
      {
        showBirthDate: Boolean(profileData?.showBirthDate),
        showBirthYear: Boolean(profileData?.showBirthYear)
      }
    ),
    signature: clamp(profileData?.signature, 500),
    messagesCount: Math.max(0, Math.floor(Number(profileData?.messagesCount || 0) || 0)),
    reactionScore: Math.max(0, Math.floor(Number(profileData?.reactionScore || 0) || 0)),
    trophyPoints: Math.max(0, Math.floor(Number(profileData?.trophyPoints || 0) || 0))
  };
}

export function buildPublicProfileDocPayload({ uid, profileData = {}, timestamp }) {
  const safeUsername = clamp(
    profileData.username || profileData.displayName || profileData.characterName || 'Player',
    64
  ) || 'Player';
  const safeNickname = clamp(profileData.nickname || profileData.characterName || safeUsername, 64) || safeUsername;
  const websiteCheck = sanitizeWebsiteUrl(profileData.website);
  return {
    uid: clamp(uid, 128),
    username: safeUsername,
    usernameLower: normalizeUsernameKey(safeUsername),
    nickname: safeNickname,
    customTitle: clamp(profileData.customTitle, 64),
    photoURL: sanitizeAvatarUrl(profileData.photoURL || ''),
    bannerURL: sanitizeAvatarUrl(profileData.bannerURL || ''),
    location: clamp(profileData.location, 96),
    website: websiteCheck.valid ? websiteCheck.url : '',
    occupation: clamp(profileData.occupation, 96),
    signature: clamp(profileData.signature, 500),
    updatedAt: timestamp
  };
}
