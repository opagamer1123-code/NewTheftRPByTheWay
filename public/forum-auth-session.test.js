import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolvePersistenceMode,
  sanitizeAvatarUrl,
  deriveAvatarInitials,
  buildForumUserViewModel,
  getSidebarToggleLabel
} from './forum-auth-session.js';

test('resolvePersistenceMode maps Stay logged in checkbox to local vs session persistence', () => {
  assert.equal(resolvePersistenceMode(true), 'local');
  assert.equal(resolvePersistenceMode(false), 'session');
  assert.equal(resolvePersistenceMode(undefined), 'session');
});

test('sanitizeAvatarUrl allows only http(s) URLs and rejects unsafe schemes', () => {
  assert.equal(sanitizeAvatarUrl('https://cdn.example.com/avatar.png'), 'https://cdn.example.com/avatar.png');
  assert.equal(sanitizeAvatarUrl('http://example.com/pic.jpg'), 'http://example.com/pic.jpg');
  assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeAvatarUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeAvatarUrl(''), '');
});

test('deriveAvatarInitials extracts clean uppercase initials', () => {
  assert.equal(deriveAvatarInitials('Jason Duval'), 'JD');
  assert.equal(deriveAvatarInitials('Alex_Vance'), 'AV');
  assert.equal(deriveAvatarInitials('Maverick'), 'MA');
  assert.equal(deriveAvatarInitials(''), 'TP');
});

test('buildForumUserViewModel derives authorized role and real stats with safe defaults', () => {
  assert.equal(buildForumUserViewModel({ authUser: null }), null);

  const playerVm = buildForumUserViewModel({
    authUser: { uid: 'u1', email: 'player@example.com' },
    profileData: { characterName: 'Jason Duval', role: 'police' }
  });
  assert.equal(playerVm.username, 'Jason Duval');
  assert.equal(playerVm.staffRoleKey, 'player');
  assert.equal(playerVm.roleLabel, 'Player');
  assert.equal(playerVm.messagesCount, 0);
  assert.equal(playerVm.reactionScore, 0);
  assert.equal(playerVm.trophyPoints, 0);
  assert.equal(playerVm.initials, 'JD');

  const adminVm = buildForumUserViewModel({
    authUser: { uid: 'u2', email: 'boss@example.com', photoURL: 'https://img.example.com/boss.png' },
    profileData: {
      characterName: 'Chief Vance',
      staffRole: 'admin',
      messagesCount: 14,
      reactionScore: 29,
      trophyPoints: 50
    }
  });
  assert.equal(adminVm.staffRoleKey, 'admin');
  assert.equal(adminVm.roleLabel, 'Admin');
  assert.equal(adminVm.photoURL, 'https://img.example.com/boss.png');
  assert.equal(adminVm.messagesCount, 14);
  assert.equal(adminVm.reactionScore, 29);
  assert.equal(adminVm.trophyPoints, 50);

  // Invalid or negative stat values clamp safely to 0
  const invalidStatsVm = buildForumUserViewModel({
    authUser: { uid: 'u3', email: 'test@example.com' },
    profileData: {
      staffRole: 'super_hacker',
      messagesCount: -5,
      reactionScore: 'NaN',
      trophyPoints: 3.9
    }
  });
  assert.equal(invalidStatsVm.staffRoleKey, 'player');
  assert.equal(invalidStatsVm.roleLabel, 'Player');
  assert.equal(invalidStatsVm.messagesCount, 0);
  assert.equal(invalidStatsVm.reactionScore, 0);
  assert.equal(invalidStatsVm.trophyPoints, 3);
});

test('getSidebarToggleLabel adapts cleanly for signed-out vs signed-in sidebar widgets', () => {
  assert.equal(getSidebarToggleLabel(false, false), 'Hide Login widget');
  assert.equal(getSidebarToggleLabel(true, false), 'Show Login widget');
  assert.equal(getSidebarToggleLabel(false, true), 'Hide Profile widget');
  assert.equal(getSidebarToggleLabel(true, true), 'Show Profile widget');
});
