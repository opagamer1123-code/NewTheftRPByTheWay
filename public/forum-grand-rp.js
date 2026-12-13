/**
 * Pure data definitions, collapse-state persistence, and route helpers
 * for the Grand RolePlay forum category section.
 */

export const GRAND_RP_CATEGORY_ID = 'grand-roleplay';
export const GRAND_RP_COLLAPSE_STORAGE_KEY = 'theftrp_forum_cat_grand_rp_collapsed';
export const OFFICIAL_DISCORD_URL = 'https://discord.gg/Vj7VA85BUH';

export const GRAND_RP_FORUMS = Object.freeze([
  Object.freeze({
    id: 'faq',
    type: 'forum',
    slug: 'faq',
    href: '#forum/category/faq',
    title: 'Frequently asked questions (FAQ)',
    description: 'Essential guides, account setup answers, and quick references for new and returning players.',
    isNew: true,
    threadsCount: 1,
    messagesCount: 1,
    subForums: Object.freeze([]),
    latestPost: Object.freeze({
      title: 'How to connect, set up voice chat, and start playing',
      date: 'May 14, 2025',
      author: 'Alex_Vance',
      authorInitials: 'AV',
      avatarBg: '#2577c1'
    }),
    threads: Object.freeze([
      Object.freeze({
        id: 'faq-getting-started',
        title: 'How to connect, set up voice chat, and start playing',
        author: 'Alex_Vance',
        authorInitials: 'AV',
        avatarBg: '#2577c1',
        date: 'May 14, 2025',
        replies: 0,
        views: 1420,
        pinned: true,
        summary: 'Step-by-step installation of RAGE Multiplayer, voice keybind setup, character creation tips, and common first-join solutions.'
      })
    ])
  }),
  Object.freeze({
    id: 'donate-services',
    type: 'forum',
    slug: 'donate-services',
    href: '#forum/category/donate-services',
    title: 'Donate services',
    description: 'Information about supporter perks, Grand Coins packages, and donation billing assistance.',
    isNew: true,
    threadsCount: 3,
    messagesCount: 3,
    subForums: Object.freeze([]),
    latestPost: Object.freeze({
      title: 'Donation packages, VIP tiers, and delivery FAQ',
      date: 'Jun 02, 2025',
      author: 'Marcus_K',
      authorInitials: 'MK',
      avatarBg: '#7c3aed'
    }),
    threads: Object.freeze([
      Object.freeze({
        id: 'donate-packages-faq',
        title: 'Donation packages, VIP tiers, and delivery FAQ',
        author: 'Marcus_K',
        authorInitials: 'MK',
        avatarBg: '#7c3aed',
        date: 'Jun 02, 2025',
        replies: 0,
        views: 894,
        pinned: true,
        summary: 'Overview of supporter tiers, automatic in-game coin delivery timings, and how to claim bonus perks.'
      }),
      Object.freeze({
        id: 'donate-payment-methods',
        title: 'Supported payment methods and regional currencies',
        author: 'Elena_R',
        authorInitials: 'ER',
        avatarBg: '#0d9488',
        date: 'May 27, 2025',
        replies: 0,
        views: 512,
        pinned: false,
        summary: 'List of verified checkout providers and tips for resolving card verification delays.'
      }),
      Object.freeze({
        id: 'donate-receipt-help',
        title: 'How to submit a missing donation receipt ticket',
        author: 'Marcus_K',
        authorInitials: 'MK',
        avatarBg: '#7c3aed',
        date: 'May 19, 2025',
        replies: 0,
        views: 438,
        pinned: false,
        summary: 'Required transaction ID details and response windows when requesting manual credit verification.'
      })
    ])
  }),
  Object.freeze({
    id: 'technical-section',
    type: 'forum',
    slug: 'technical-section',
    href: '#forum/category/technical-section',
    title: 'Technical section',
    description: 'Report bugs, troubleshoot launcher or crash issues, and request technical account recovery.',
    isNew: true,
    threadsCount: 3,
    messagesCount: 11,
    subForums: Object.freeze([
      Object.freeze({
        id: 'bug-reports',
        title: 'Bug reports',
        href: '#forum/category/technical-section/bug-reports'
      }),
      Object.freeze({
        id: 'launcher-help',
        title: 'Launcher & connection help',
        href: '#forum/category/technical-section/launcher-help'
      }),
      Object.freeze({
        id: 'account-recovery',
        title: 'Account recovery',
        href: '#forum/category/technical-section/account-recovery'
      })
    ]),
    latestPost: Object.freeze({
      title: 'Fixing Easy Anti-Cheat & RAGE MP startup errors',
      date: 'Today at 14:22',
      author: 'Devon_Tech',
      authorInitials: 'DT',
      avatarBg: '#d97706'
    }),
    threads: Object.freeze([
      Object.freeze({
        id: 'tech-eac-startup',
        title: 'Fixing Easy Anti-Cheat & RAGE MP startup errors',
        author: 'Devon_Tech',
        authorInitials: 'DT',
        avatarBg: '#d97706',
        date: 'Today at 14:22',
        replies: 4,
        views: 1185,
        pinned: true,
        summary: 'Clean reinstall steps, Windows Defender exclusions, and resolving GTA V executable path mismatches.'
      }),
      Object.freeze({
        id: 'tech-fps-optimization',
        title: 'Recommended graphics settings for stable 60+ FPS in Los Santos',
        author: 'Kira_M',
        authorInitials: 'KM',
        avatarBg: '#2563eb',
        date: 'Yesterday at 19:05',
        replies: 3,
        views: 742,
        pinned: false,
        summary: 'Balanced texture budget, extended distance scaling, and DirectX 11 tweaks for crowded city zones.'
      }),
      Object.freeze({
        id: 'tech-2fa-recovery',
        title: 'Template for two-factor authentication & account recovery requests',
        author: 'Alex_Vance',
        authorInitials: 'AV',
        avatarBg: '#2577c1',
        date: 'Jun 04, 2025',
        replies: 1,
        views: 619,
        pinned: false,
        summary: 'Required Social Club verification details to regain access after switching authenticator devices.'
      })
    ])
  }),
  Object.freeze({
    id: 'official-discord',
    type: 'link',
    slug: 'official-discord',
    href: OFFICIAL_DISCORD_URL,
    title: 'Connect to the official channel in Discord',
    isNew: false,
    external: true
  })
]);

export function readCategoryCollapsedPreference(storage) {
  if (!storage || typeof storage.getItem !== 'function') return false;
  try {
    return storage.getItem(GRAND_RP_COLLAPSE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeCategoryCollapsedPreference(storage, collapsed) {
  if (!storage || typeof storage.setItem !== 'function') return false;
  try {
    storage.setItem(GRAND_RP_COLLAPSE_STORAGE_KEY, collapsed ? 'true' : 'false');
    return true;
  } catch {
    return false;
  }
}

export function getNextCategoryCollapsedState(currentCollapsed) {
  return !Boolean(currentCollapsed);
}

export function getCategoryToggleA11y(isCollapsed) {
  const collapsed = Boolean(isCollapsed);
  return {
    ariaExpanded: collapsed ? 'false' : 'true',
    ariaLabel: collapsed ? 'Expand Grand RolePlay category' : 'Collapse Grand RolePlay category',
    title: collapsed ? 'Expand Grand RolePlay' : 'Collapse Grand RolePlay'
  };
}

export function extractForumCategorySlug(locationLike = {}) {
  const rawHash = String(locationLike.hash || '').trim().replace(/^#/, '');
  const rawPath = String(locationLike.pathname || '').trim();
  const candidate = rawHash || rawPath;
  if (!candidate) return null;

  const [routePart] = candidate.split('?');
  const normalized = routePart.replace(/^\/+|\/+$/g, '').toLowerCase();
  const match = normalized.match(/^forum\/(?:category|categories|c)\/([^/]+)(?:\/([^/]+))?$/i);
  if (!match) return null;

  return {
    slug: match[1],
    subSlug: match[2] || null
  };
}

export function getGrandRpCategoryBySlug(slug) {
  if (!slug) return null;
  const clean = String(slug).trim().toLowerCase();
  return GRAND_RP_FORUMS.find((item) => item.type === 'forum' && item.slug === clean) || null;
}
