/**
 * Pure route visibility helpers for the Theft RP Forum section
 * and the GTA V Forum Welcome Banner.
 *
 * The welcome banner appears ONLY on:
 *  - Main Forum homepage (#forum, #forum/, /forum, /forum/)
 *  - Forum category pages (#forum/category/<slug>, /forum/category/<slug>,
 *    #forum/categories/<slug>, /forum/categories/<slug>, #forum/c/<slug>,
 *    /forum/c/<slug>, or ?category=<slug> on the forum root)
 *
 * It must NEVER appear on:
 *  - Main website homepage or non-forum anchors (#home, #join, #ticket, etc.)
 *  - Individual forum discussion/thread pages (/thread/, /threads/, /topic/, /discussion/, /post/)
 *  - Members, What's New, Grand Wiki, Login, or Registration pages
 */

const CATEGORY_SEGMENT_RE = /^(?:category|categories|c)\/[^/?#]+(?:\/[^/?#]+)*$/i;

const EXCLUDED_FORUM_SUBROUTES = new Set([
  'members',
  'member',
  'whats-new',
  'whatsnew',
  'new',
  'wiki',
  'grand-wiki',
  'login',
  'signin',
  'sign-in',
  'register',
  'signup',
  'sign-up',
  'auth',
  'thread',
  'threads',
  'topic',
  'topics',
  'discussion',
  'discussions',
  'post',
  'posts',
  'search',
  'account',
  'profile'
]);

function normalizeForumRoute({ pathname = '/', hash = '', search = '' } = {}) {
  const cleanHash = String(hash || '').trim();
  const cleanPath = String(pathname || '/').trim() || '/';
  const cleanSearch = String(search || '').trim();

  // Hash-based routing takes precedence when a hash is present
  if (cleanHash && cleanHash !== '#') {
    const rawHash = cleanHash.replace(/^#/, '');
    const [hashRoutePart, hashQueryPart = ''] = rawHash.split('?');
    const normalizedHashRoute = hashRoutePart.replace(/^\/+|\/+$/g, '').toLowerCase();

    if (normalizedHashRoute === 'forum') {
      return {
        isForum: true,
        subpath: '',
        queryString: hashQueryPart || cleanSearch.replace(/^\?/, '')
      };
    }

    if (normalizedHashRoute.startsWith('forum/')) {
      return {
        isForum: true,
        subpath: normalizedHashRoute.slice('forum/'.length).replace(/\/+$/g, ''),
        queryString: hashQueryPart || cleanSearch.replace(/^\?/, '')
      };
    }

    // Explicit non-forum hash (e.g. #home, #join, #ticket, #members, #wiki)
    return {
      isForum: false,
      subpath: '',
      queryString: ''
    };
  }

  // Pathname-based fallback (e.g. /forum, /forum/category/general)
  const normalizedPath = cleanPath.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (normalizedPath === 'forum') {
    return {
      isForum: true,
      subpath: '',
      queryString: cleanSearch.replace(/^\?/, '')
    };
  }

  if (normalizedPath.startsWith('forum/')) {
    return {
      isForum: true,
      subpath: normalizedPath.slice('forum/'.length).replace(/\/+$/g, ''),
      queryString: cleanSearch.replace(/^\?/, '')
    };
  }

  return {
    isForum: false,
    subpath: '',
    queryString: ''
  };
}

export function isForumRoute(locationLike = {}) {
  return normalizeForumRoute(locationLike).isForum;
}

export function getForumViewType(locationLike = {}) {
  const { isForum, subpath, queryString } = normalizeForumRoute(locationLike);
  if (!isForum) return 'non-forum';

  const params = new URLSearchParams(queryString);
  const threadParam = params.get('thread') || params.get('topic') || params.get('discussion') || params.get('post');
  if (threadParam) return 'thread';

  const viewParam = (params.get('view') || params.get('section') || '').trim().toLowerCase();
  if (viewParam && EXCLUDED_FORUM_SUBROUTES.has(viewParam)) {
    return viewParam;
  }

  if (!subpath) {
    const categoryParam = (params.get('category') || params.get('cat') || '').trim();
    return categoryParam ? 'forum-category' : 'forum-home';
  }

  const firstSegment = subpath.split('/')[0];
  if (firstSegment === 'rules' || firstSegment === 'server-and-forum-rules') {
    return 'forum-rules';
  }

  if (EXCLUDED_FORUM_SUBROUTES.has(firstSegment)) {
    return firstSegment;
  }

  if (CATEGORY_SEGMENT_RE.test(subpath)) {
    // Reject nested thread URLs under a category path (e.g. /forum/category/news/thread/42)
    const segments = subpath.split('/');
    const hasExcludedSegment = segments.slice(1).some((seg) => EXCLUDED_FORUM_SUBROUTES.has(seg));
    if (hasExcludedSegment) return 'thread';
    return 'forum-category';
  }

  return 'other-forum';
}

export function isForumRulesRoute(locationLike = {}) {
  return getForumViewType(locationLike) === 'forum-rules';
}

export function shouldShowForumWelcomeBanner(locationLike = {}) {
  const viewType = getForumViewType(locationLike);
  return viewType === 'forum-home' || viewType === 'forum-category';
}
