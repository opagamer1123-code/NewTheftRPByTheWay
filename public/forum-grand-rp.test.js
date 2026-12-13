import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRAND_RP_COLLAPSE_STORAGE_KEY,
  OFFICIAL_DISCORD_URL,
  GRAND_RP_FORUMS,
  readCategoryCollapsedPreference,
  writeCategoryCollapsedPreference,
  getNextCategoryCollapsedState,
  getCategoryToggleA11y,
  extractForumCategorySlug,
  getGrandRpCategoryBySlug
} from './forum-grand-rp.js';

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    }
  };
}

test('GRAND_RP_FORUMS contains exactly 4 rows matching specification', () => {
  assert.equal(GRAND_RP_FORUMS.length, 4);

  const [faq, donate, tech, discord] = GRAND_RP_FORUMS;

  assert.equal(faq.title, 'Frequently asked questions (FAQ)');
  assert.equal(faq.isNew, true);
  assert.equal(faq.threadsCount, 1);
  assert.equal(faq.messagesCount, 1);
  assert.equal(faq.threads.length, 1);
  assert.ok(faq.latestPost.title && faq.latestPost.date && faq.latestPost.author);

  assert.equal(donate.title, 'Donate services');
  assert.equal(donate.isNew, true);
  assert.equal(donate.threadsCount, 3);
  assert.equal(donate.messagesCount, 3);
  assert.equal(donate.threads.length, 3);
  assert.ok(donate.latestPost.title && donate.latestPost.date && donate.latestPost.author);

  assert.equal(tech.title, 'Technical section');
  assert.equal(tech.isNew, true);
  assert.equal(tech.threadsCount, 3);
  assert.equal(tech.messagesCount, 11);
  assert.equal(tech.threads.length, 3);
  assert.ok(tech.subForums.length > 0);
  assert.ok(tech.latestPost.title && tech.latestPost.date && tech.latestPost.author);

  assert.equal(discord.type, 'link');
  assert.equal(discord.title, 'Connect to the official channel in Discord');
  assert.equal(discord.href, OFFICIAL_DISCORD_URL);
  assert.equal(discord.external, true);
});

test('collapse state reads, writes, toggles, and maps a11y attributes', () => {
  const storage = createMemoryStorage();
  assert.equal(readCategoryCollapsedPreference(storage), false);

  const next = getNextCategoryCollapsedState(false);
  assert.equal(next, true);
  assert.equal(writeCategoryCollapsedPreference(storage, next), true);
  assert.equal(storage.getItem(GRAND_RP_COLLAPSE_STORAGE_KEY), 'true');
  assert.equal(readCategoryCollapsedPreference(storage), true);

  const expandedA11y = getCategoryToggleA11y(false);
  assert.equal(expandedA11y.ariaExpanded, 'true');
  assert.match(expandedA11y.ariaLabel, /collapse/i);

  const collapsedA11y = getCategoryToggleA11y(true);
  assert.equal(collapsedA11y.ariaExpanded, 'false');
  assert.match(collapsedA11y.ariaLabel, /expand/i);
});

test('extractForumCategorySlug and getGrandRpCategoryBySlug resolve category routes', () => {
  assert.deepEqual(extractForumCategorySlug({ hash: '#forum/category/faq' }), {
    slug: 'faq',
    subSlug: null
  });
  assert.deepEqual(
    extractForumCategorySlug({ hash: '#forum/category/technical-section/bug-reports' }),
    {
      slug: 'technical-section',
      subSlug: 'bug-reports'
    }
  );
  assert.equal(extractForumCategorySlug({ hash: '#forum' }), null);
  assert.equal(extractForumCategorySlug({ hash: '#forum/rules' }), null);

  assert.equal(getGrandRpCategoryBySlug('faq')?.title, 'Frequently asked questions (FAQ)');
  assert.equal(getGrandRpCategoryBySlug('donate-services')?.title, 'Donate services');
  assert.equal(getGrandRpCategoryBySlug('technical-section')?.title, 'Technical section');
  assert.equal(getGrandRpCategoryBySlug('official-discord'), null);
  assert.equal(getGrandRpCategoryBySlug('unknown'), null);
});
