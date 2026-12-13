import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCOUNT_NAV_GROUPS,
  parseAccountRoute,
  isAdminStaffRole,
  canReviewUsernameRequest,
  validateUsernameCandidate,
  sanitizeWebsiteUrl,
  validateDateOfBirth,
  formatVisibleBirthday,
  validateAccountDetailsInput,
  validateImageUploadFile,
  validateSignatureInput,
  validatePrivacySettings,
  validatePreferencesSettings,
  buildUsernameRequestCreatePayload,
  buildUsernameRequestDecisionPayload,
  buildPublicProfileView
} from './account-system-helpers.js';

test('account navigation includes every required page from reference', () => {
  const labels = ACCOUNT_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.label));
  const required = [
    'Your profile',
    'Search direct messages',
    'Your news feed',
    'Latest activity',
    'Your account',
    'Alerts',
    'Reactions received',
    'Bookmarks',
    'Account details',
    'Password and security',
    'Privacy',
    'Preferences',
    'Signature',
    'Following',
    'Ignoring'
  ];
  for (const label of required) {
    assert.ok(labels.includes(label), `Missing required nav item: ${label}`);
  }
});

test('parseAccountRoute resolves account sub-routes and defaults to details', () => {
  assert.deepEqual(parseAccountRoute({ hash: '#forum/account' }), { isAccountRoute: true, slug: 'details' });
  assert.deepEqual(parseAccountRoute({ hash: '#forum/account/security' }), { isAccountRoute: true, slug: 'security' });
  assert.deepEqual(parseAccountRoute({ hash: '#forum/account/direct-messages' }), { isAccountRoute: true, slug: 'direct-messages' });
  assert.deepEqual(parseAccountRoute({ hash: '#forum/account/unknown-page' }), { isAccountRoute: true, slug: 'details' });
  assert.deepEqual(parseAccountRoute({ hash: '#forum/profile' }), { isAccountRoute: true, slug: 'profile' });
  assert.deepEqual(parseAccountRoute({ hash: '#forum' }), { isAccountRoute: false, slug: null });
});

test('admin role checks restrict username approvals to admin and owner only', () => {
  assert.equal(isAdminStaffRole('admin'), true);
  assert.equal(isAdminStaffRole('owner'), true);
  assert.equal(canReviewUsernameRequest('admin'), true);
  assert.equal(canReviewUsernameRequest('player'), false);
  assert.equal(canReviewUsernameRequest('helper'), false);
  assert.equal(canReviewUsernameRequest('police_leader'), false);
  assert.equal(canReviewUsernameRequest(undefined), false);
});

test('validateUsernameCandidate enforces format, reserved names, and uniqueness vs current', () => {
  assert.equal(validateUsernameCandidate('ab').valid, false);
  assert.equal(validateUsernameCandidate('Admin').valid, false);
  assert.equal(validateUsernameCandidate('Jason_Duval', 'jason_duval').valid, false);
  assert.equal(validateUsernameCandidate('Bad<script>').valid, false);
  const ok = validateUsernameCandidate('Marcus_Vance', 'Jason_Duval');
  assert.equal(ok.valid, true);
  assert.equal(ok.username, 'Marcus_Vance');
  assert.equal(ok.usernameKey, 'marcus_vance');
});

test('sanitizeWebsiteUrl blocks unsafe schemes and accepts valid http(s) URLs', () => {
  assert.equal(sanitizeWebsiteUrl('').url, '');
  assert.equal(sanitizeWebsiteUrl('javascript:alert(1)').valid, false);
  assert.equal(sanitizeWebsiteUrl('data:text/html,hi').valid, false);
  const ok = sanitizeWebsiteUrl('https://theftrp.gg/profile');
  assert.equal(ok.valid, true);
  assert.equal(ok.url, 'https://theftrp.gg/profile');
});

test('validateDateOfBirth and formatVisibleBirthday enforce valid dates and privacy flags', () => {
  const now = new Date('2026-06-01T00:00:00Z');
  assert.equal(validateDateOfBirth({ month: '2', day: '30', year: '2000' }, now).valid, false);
  assert.equal(validateDateOfBirth({ month: '12', day: '25', year: '2099' }, now).valid, false);
  const ok = validateDateOfBirth({ month: '7', day: '14', year: '1998' }, now);
  assert.equal(ok.valid, true);
  assert.equal(formatVisibleBirthday(ok.dob, { showBirthDate: false, showBirthYear: true }), '');
  assert.equal(formatVisibleBirthday(ok.dob, { showBirthDate: true, showBirthYear: false }), 'July 14');
  assert.equal(formatVisibleBirthday(ok.dob, { showBirthDate: true, showBirthYear: true }), 'July 14, 1998');
});

test('validateAccountDetailsInput requires nickname and sanitizes all fields', () => {
  assert.equal(validateAccountDetailsInput({ nickname: '   ' }).valid, false);
  const res = validateAccountDetailsInput({
    nickname: 'Jason Duval',
    customTitle: 'Los Santos Veteran',
    location: 'Vinewood',
    website: 'https://grandrp.example.com',
    gender: 'male',
    occupation: 'EMS Medic',
    dobMonth: '5',
    dobDay: '20',
    dobYear: '1997',
    showBirthDate: true,
    showBirthYear: false,
    emailOnNews: true,
    emailOnActivity: false,
    emailOnDirectMessage: true
  }, new Date('2026-06-01T00:00:00Z'));
  assert.equal(res.valid, true);
  assert.equal(res.data.nickname, 'Jason Duval');
  assert.equal(res.data.gender, 'male');
  assert.equal(res.data.showBirthDate, true);
  assert.equal(res.data.showBirthYear, false);
});

test('validateImageUploadFile enforces MIME allowlist and size caps for avatar vs banner', () => {
  assert.equal(validateImageUploadFile({ type: 'image/svg+xml', size: 1024 }, 'avatar').valid, false);
  assert.equal(validateImageUploadFile({ type: 'image/png', size: 3 * 1024 * 1024 }, 'avatar').valid, false);
  assert.equal(validateImageUploadFile({ type: 'image/png', size: 3 * 1024 * 1024 }, 'banner').valid, true);
  assert.equal(validateImageUploadFile({ type: 'image/webp', size: 6 * 1024 * 1024 }, 'banner').valid, false);
});

test('username request payloads enforce pending status on create and explicit review status on decision', () => {
  const req = buildUsernameRequestCreatePayload({
    uid: 'u1',
    currentUsername: 'Jason_Duval',
    requestedUsername: 'Tommy_Vercetti',
    reason: 'RP rename',
    timestamp: 'TS'
  });
  assert.equal(req.status, 'pending');
  assert.equal(req.requestedUsernameLower, 'tommy_vercetti');

  const dec = buildUsernameRequestDecisionPayload({
    decision: 'approved',
    reviewerUid: 'admin1',
    reviewNote: 'Looks good',
    timestamp: 'TS2'
  });
  assert.equal(dec.status, 'approved');
  assert.equal(dec.reviewedBy, 'admin1');
});

test('signature, privacy, preferences, and public profile view sanitize cleanly', () => {
  assert.equal(validateSignatureInput('x'.repeat(501)).valid, false);
  assert.equal(validateSignatureInput('Los Santos EMS').signature, 'Los Santos EMS');

  const priv = validatePrivacySettings({ showOnlineStatus: true, viewProfile: 'invalid_val', postOnProfile: 'following' });
  assert.equal(priv.viewProfile, 'members');
  assert.equal(priv.postOnProfile, 'following');

  const prefs = validatePreferencesSettings({ timezone: 'America/Los_Angeles', showSignatures: true });
  assert.equal(prefs.timezone, 'America/Los_Angeles');
  assert.equal(prefs.showSignatures, true);

  const vm = buildPublicProfileView({
    authUser: { uid: 'u1', email: 'test@example.com' },
    profileData: {
      username: 'Jason_Duval',
      nickname: 'Jason',
      staffRole: 'admin',
      dobMonth: 4,
      dobDay: 10,
      dobYear: 1995,
      showBirthDate: true,
      showBirthYear: false
    }
  });
  assert.equal(vm.roleLabel, 'Admin');
  assert.equal(vm.visibleBirthday, 'April 10');
});
