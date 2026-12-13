/**
 * Pure helpers for Theft RP account registration, sign-in, profile sanitization,
 * server selection writes, and Firebase Auth error formatting.
 */

export const ALLOWED_CHARACTER_ROLES = Object.freeze([
  'civilian',
  'police',
  'ems',
  'mechanic',
  'gangster',
  'business_owner'
]);

export const ALLOWED_STAFF_ROLES = Object.freeze([
  'owner',
  'admin',
  'helper',
  'police_leader',
  'player'
]);

export function normalizeCharacterRole(role) {
  const clean = String(role || '').trim().toLowerCase();
  return ALLOWED_CHARACTER_ROLES.includes(clean) ? clean : 'civilian';
}

export function normalizeStaffRole(staffRole) {
  const clean = String(staffRole || '').trim().toLowerCase();
  return ALLOWED_STAFF_ROLES.includes(clean) ? clean : 'player';
}

export function formatStaffRoleLabel(staffRole) {
  const normalized = normalizeStaffRole(staffRole);
  const labels = {
    owner: 'Owner',
    admin: 'Admin',
    helper: 'Helper',
    police_leader: 'Police Leader',
    player: 'Player'
  };
  return labels[normalized] || 'Player';
}

export function deriveServerStatus(serverName) {
  const text = String(serverName || '');
  if (/whitelist/i.test(text)) return 'whitelist';
  if (/priority/i.test(text)) return 'priority';
  return 'public';
}

function clampString(value, maxLen) {
  return String(value ?? '').trim().slice(0, maxLen);
}

export function deriveDefaultCharacterName(email, explicitName = '') {
  const cleaned = clampString(explicitName, 64);
  if (cleaned) return cleaned;
  const emailLocal = String(email || '').split('@')[0].replace(/[^a-zA-Z0-9_\- ]/g, '').trim();
  return clampString(emailLocal || 'New Citizen', 64);
}

/**
 * Builds a create payload for /users/{uid}.
 * Intentionally omits staffRole because users can never write staffRole.
 */
export function buildCreateProfilePayload({
  uid,
  email,
  characterName,
  role,
  phone = '',
  bio = '',
  timestamp
}) {
  return {
    uid: clampString(uid, 128),
    email: clampString(email, 256),
    characterName: deriveDefaultCharacterName(email, characterName),
    role: normalizeCharacterRole(role),
    phone: clampString(phone, 32),
    bio: clampString(bio, 512),
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

/**
 * Builds an update payload for /users/{uid}.
 * Only includes user-editable character fields + updatedAt.
 * Never touches createdAt, uid, email, or staffRole.
 */
export function buildUpdateProfilePayload({
  characterName,
  role,
  phone = '',
  bio = '',
  timestamp
}) {
  return {
    characterName: clampString(characterName, 64) || 'New Citizen',
    role: normalizeCharacterRole(role),
    phone: clampString(phone, 32),
    bio: clampString(bio, 512),
    updatedAt: timestamp
  };
}

/**
 * Builds create vs update write instruction for /users/{uid}/serverSelection/current
 * so selectedAt is set only on create and preserved unchanged on update.
 */
export function buildServerSelectionWrite({ exists, userId, serverName, timestamp }) {
  const cleanServer = clampString(serverName, 128) || 'Theft Main (Whitelist)';
  const status = deriveServerStatus(cleanServer);

  if (!exists) {
    return {
      mode: 'create',
      payload: {
        userId: clampString(userId, 128),
        serverName: cleanServer,
        status,
        selectedAt: timestamp
      }
    };
  }

  return {
    mode: 'update',
    payload: {
      serverName: cleanServer,
      status
    }
  };
}

export function formatFirebaseAuthError(error) {
  const code = String(error?.code || '').trim();
  const messages = {
    'auth/email-already-in-use': 'An account with this email already exists. Try signing in instead.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/weak-password': 'Password is too weak. Use at least 6 characters.',
    'auth/user-not-found': 'No account found with this email address.',
    'auth/wrong-password': 'Incorrect password. Please try again.',
    'auth/invalid-credential': 'Invalid email or password. Please check your credentials and try again.',
    'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
    'auth/user-disabled': 'This account has been disabled.',
    'auth/network-request-failed': 'Network error. Please check your internet connection and try again.',
    'auth/operation-not-allowed': 'Email/password sign-in is not enabled in Firebase Authentication.'
  };
  if (code && messages[code]) {
    return messages[code];
  }
  if (error && typeof error.message === 'string' && error.message.trim()) {
    return error.message.trim();
  }
  return 'Authentication failed. Please try again.';
}
