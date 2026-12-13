import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_CHARACTER_ROLES,
  ALLOWED_STAFF_ROLES,
  normalizeCharacterRole,
  normalizeStaffRole,
  formatStaffRoleLabel,
  deriveServerStatus,
  buildCreateProfilePayload,
  buildUpdateProfilePayload,
  buildServerSelectionWrite,
  formatFirebaseAuthError
} from './auth-account-helpers.js';

test('staffRole and character role allowlists match specification', () => {
  assert.deepEqual(ALLOWED_STAFF_ROLES, ['owner', 'admin', 'helper', 'police_leader', 'player']);
  assert.deepEqual(ALLOWED_CHARACTER_ROLES, ['civilian', 'police', 'ems', 'mechanic', 'gangster', 'business_owner']);

  assert.equal(normalizeStaffRole('police_leader'), 'police_leader');
  assert.equal(normalizeStaffRole('superadmin'), 'player');
  assert.equal(normalizeStaffRole(undefined), 'player');
  assert.equal(formatStaffRoleLabel('police_leader'), 'Police Leader');

  assert.equal(normalizeCharacterRole('mechanic'), 'mechanic');
  assert.equal(normalizeCharacterRole('owner'), 'civilian');
});

test('profile create and update payloads never include staffRole and enforce schema fields', () => {
  const ts = { __serverTimestamp: true };
  const createPayload = buildCreateProfilePayload({
    uid: 'user_123',
    email: 'player@example.com',
    characterName: '  Tony Vercetti  ',
    role: 'police',
    phone: '555-0192',
    bio: 'LSPD officer',
    timestamp: ts
  });

  assert.equal('staffRole' in createPayload, false);
  assert.equal(createPayload.uid, 'user_123');
  assert.equal(createPayload.characterName, 'Tony Vercetti');
  assert.equal(createPayload.role, 'police');
  assert.equal(createPayload.createdAt, ts);
  assert.equal(createPayload.updatedAt, ts);

  const updatePayload = buildUpdateProfilePayload({
    characterName: 'Tommy Vercetti',
    role: 'business_owner',
    phone: '555-9999',
    bio: 'Updated bio',
    timestamp: ts
  });

  assert.deepEqual(Object.keys(updatePayload).sort(), [
    'bio',
    'characterName',
    'phone',
    'role',
    'updatedAt'
  ]);
  assert.equal('staffRole' in updatePayload, false);
  assert.equal('createdAt' in updatePayload, false);
});

test('server selection sets selectedAt only on create and preserves it on update', () => {
  const ts = { __serverTimestamp: true };

  const created = buildServerSelectionWrite({
    exists: false,
    userId: 'user_123',
    serverName: 'Theft East (Priority)',
    timestamp: ts
  });
  assert.equal(created.mode, 'create');
  assert.deepEqual(created.payload, {
    userId: 'user_123',
    serverName: 'Theft East (Priority)',
    status: 'priority',
    selectedAt: ts
  });

  const updated = buildServerSelectionWrite({
    exists: true,
    userId: 'user_123',
    serverName: 'Theft West (Public)',
    timestamp: ts
  });
  assert.equal(updated.mode, 'update');
  assert.deepEqual(updated.payload, {
    serverName: 'Theft West (Public)',
    status: 'public'
  });
  assert.equal('selectedAt' in updated.payload, false);
  assert.equal(deriveServerStatus('Theft Main (Whitelist)'), 'whitelist');
});

test('formatFirebaseAuthError maps real Firebase error codes clearly', () => {
  assert.match(formatFirebaseAuthError({ code: 'auth/invalid-credential' }), /invalid email or password/i);
  assert.match(formatFirebaseAuthError({ code: 'auth/email-already-in-use' }), /already exists/i);
  assert.equal(
    formatFirebaseAuthError({ code: 'auth/custom-unknown', message: 'Firebase: Custom error.' }),
    'Firebase: Custom error.'
  );
});
