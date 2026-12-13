import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isForumRoute,
  isForumRulesRoute,
  getForumViewType,
  shouldShowForumWelcomeBanner
} from './forum-banner-visibility.js';

test('shows welcome banner on main Forum homepage routes', () => {
  const forumHomeCases = [
    { pathname: '/', hash: '#forum' },
    { pathname: '/', hash: '#forum/' },
    { pathname: '/forum', hash: '' },
    { pathname: '/forum/', hash: '' },
    { pathname: '/forum', hash: '#forum' }
  ];

  for (const loc of forumHomeCases) {
    assert.equal(isForumRoute(loc), true, `Expected forum route for ${JSON.stringify(loc)}`);
    assert.equal(isForumRulesRoute(loc), false);
    assert.equal(getForumViewType(loc), 'forum-home');
    assert.equal(shouldShowForumWelcomeBanner(loc), true);
  }
});

test('recognizes dedicated Server and Forum Rules routes without showing welcome banner', () => {
  const rulesCases = [
    { pathname: '/', hash: '#forum/rules' },
    { pathname: '/', hash: '#forum/rules/' },
    { pathname: '/forum/rules', hash: '' },
    { pathname: '/', hash: '#forum/server-and-forum-rules' },
    { pathname: '/forum/server-and-forum-rules', hash: '' }
  ];

  for (const loc of rulesCases) {
    assert.equal(isForumRoute(loc), true, `Expected forum route for ${JSON.stringify(loc)}`);
    assert.equal(isForumRulesRoute(loc), true, `Expected forum rules route for ${JSON.stringify(loc)}`);
    assert.equal(getForumViewType(loc), 'forum-rules');
    assert.equal(shouldShowForumWelcomeBanner(loc), false);
  }
});

test('shows welcome banner on Forum category routes', () => {
  const categoryCases = [
    { pathname: '/', hash: '#forum/category/announcements' },
    { pathname: '/', hash: '#forum/categories/roleplay-stories' },
    { pathname: '/', hash: '#forum/c/general-discussion' },
    { pathname: '/forum/category/server-rules', hash: '' },
    { pathname: '/forum/categories/factions/lspd', hash: '' },
    { pathname: '/forum/c/support', hash: '' },
    { pathname: '/', hash: '#forum?category=announcements' },
    { pathname: '/forum', hash: '', search: '?category=events' }
  ];

  for (const loc of categoryCases) {
    assert.equal(isForumRoute(loc), true, `Expected forum route for ${JSON.stringify(loc)}`);
    assert.equal(getForumViewType(loc), 'forum-category');
    assert.equal(shouldShowForumWelcomeBanner(loc), true);
  }
});

test('hides welcome banner on main website homepage and non-forum sections', () => {
  const nonForumCases = [
    { pathname: '/', hash: '' },
    { pathname: '/', hash: '#home' },
    { pathname: '/', hash: '#join' },
    { pathname: '/', hash: '#about' },
    { pathname: '/', hash: '#ticket' },
    { pathname: '/', hash: '#rules' },
    { pathname: '/', hash: '#faq' },
    { pathname: '/', hash: '#members' },
    { pathname: '/', hash: '#whats-new' },
    { pathname: '/', hash: '#wiki' },
    { pathname: '/login', hash: '' },
    { pathname: '/register', hash: '' },
    { pathname: '/forum', hash: '#home' }
  ];

  for (const loc of nonForumCases) {
    assert.equal(isForumRoute(loc), false, `Expected non-forum route for ${JSON.stringify(loc)}`);
    assert.equal(shouldShowForumWelcomeBanner(loc), false);
  }
});

test('hides welcome banner on forum threads, members, whats-new, wiki, login, and register', () => {
  const excludedForumCases = [
    { pathname: '/', hash: '#forum/thread/123-welcome-post' },
    { pathname: '/', hash: '#forum/threads/456' },
    { pathname: '/', hash: '#forum/topic/server-update' },
    { pathname: '/', hash: '#forum/discussion/gang-wars' },
    { pathname: '/', hash: '#forum/post/999' },
    { pathname: '/forum/thread/42', hash: '' },
    { pathname: '/forum/category/news/thread/42', hash: '' },
    { pathname: '/', hash: '#forum?category=news&thread=42' },
    { pathname: '/', hash: '#forum/members' },
    { pathname: '/forum/members', hash: '' },
    { pathname: '/', hash: '#forum/whats-new' },
    { pathname: '/forum/whats-new', hash: '' },
    { pathname: '/', hash: '#forum/wiki' },
    { pathname: '/', hash: '#forum/grand-wiki' },
    { pathname: '/forum/wiki', hash: '' },
    { pathname: '/', hash: '#forum/login' },
    { pathname: '/', hash: '#forum/register' },
    { pathname: '/', hash: '#forum/signup' },
    { pathname: '/', hash: '#forum?view=members' },
    { pathname: '/', hash: '#forum?view=whats-new' }
  ];

  for (const loc of excludedForumCases) {
    assert.equal(isForumRoute(loc), true, `Expected forum route for ${JSON.stringify(loc)}`);
    assert.equal(
      shouldShowForumWelcomeBanner(loc),
      false,
      `Banner must be hidden for ${JSON.stringify(loc)}`
    );
  }
});
