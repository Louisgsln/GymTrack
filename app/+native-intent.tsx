import { parseDeepLink } from '../src/services/personalization';
import { isValidDiaryDate } from '../src/features/nutrition/diaryOperations';

const ENTITY_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;

const ALLOWED_DIRECT_SECTIONS: Record<
  'progress' | 'history' | 'notifications' | 'meal-plan',
  ReadonlySet<string>
> = {
  progress: new Set([
    'overview',
    'body',
    'water',
    'activity',
    'fasting',
    'photos',
    'medication',
  ]),
  history: new Set(['history', 'workout', 'muscle']),
  notifications: new Set([
    'notifications',
    'feed',
    'groups',
    'sharing',
    'leaderboards',
    'profile',
  ]),
  'meal-plan': new Set(['planner', 'recipes', 'grocery', 'pantry']),
};

const ALLOWED_DIARY_SECTIONS = new Set([
  'analytics',
  'diary',
  'goals',
  'meals-recipes',
  'smart-log',
  'sharing',
]);

function sanitizeEntityId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return ENTITY_ID_RE.test(trimmed) ? trimmed : null;
}

function extractDirectEntityId(url: URL, routeName: string): string | null {
  const segments = url.pathname
    .split('/')
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    })
    .filter((segment) => segment.length > 0);
  if (
    url.protocol === 'gymtrack:' &&
    url.hostname.toLowerCase() === routeName
  ) {
    return segments.length === 1 ? sanitizeEntityId(segments[0]) : null;
  }
  return segments.length === 2 ? sanitizeEntityId(segments[1]) : null;
}

/** Resolve shortcuts before Expo Router mounts the requested screen, including cold starts. */
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string {
  const relative =
    /^\/?(today|feed|diary|workout|train|plan|profile|progress|history|notifications|meal-plan|account|water)(?:[/?#]|$)/i.test(
      path,
    );
  if (
    !relative &&
    !/^(?:gymtrack:|https:\/\/gymtrack\.app(?:\/|$))/i.test(path)
  )
    return path;
  try {
    const normalizedInput = relative
      ? 'gymtrack://' + path.replace(/^\//, '')
      : path;
    const url = new URL(normalizedInput);
    const name = (
      url.protocol === 'gymtrack:' && url.hostname
        ? url.hostname
        : (url.pathname.replace(/^\//, '').split('/')[0] ?? '')
    ).toLowerCase();

    if (name === 'account') {
      const segments = url.pathname.split('/').filter(Boolean);
      const mode = (
        url.protocol === 'gymtrack:' && url.hostname.toLowerCase() === 'account'
          ? segments[0]
          : segments[1]
      )?.toLowerCase();
      if (mode === 'recovery') {
        const code = url.searchParams.get('code');
        return (
          '/account/recovery' +
          (code ? '?code=' + encodeURIComponent(code) : '')
        );
      }
      if (mode === 'register') return '/account/register';
      if (mode === 'forgot') return '/account/forgot';
      return '/account/login';
    }

    if (name === 'water') {
      const query = new URLSearchParams();
      const rawDate = url.searchParams.get('date');
      if (rawDate && isValidDiaryDate(rawDate)) {
        query.set('date', rawDate);
      }
      query.set('section', 'water');
      return '/progress?' + query.toString();
    }

    if (name === 'feed') {
      return '/feed';
    }

    if (
      name === 'progress' ||
      name === 'history' ||
      name === 'notifications' ||
      name === 'meal-plan'
    ) {
      const query = new URLSearchParams();
      const rawDate = url.searchParams.get('date');
      if (rawDate && isValidDiaryDate(rawDate)) {
        query.set('date', rawDate);
      }
      const rawSection = url.searchParams.get('section')?.toLowerCase();
      if (rawSection && ALLOWED_DIRECT_SECTIONS[name].has(rawSection)) {
        query.set('section', rawSection);
      }
      const entityId =
        extractDirectEntityId(url, name) ??
        sanitizeEntityId(url.searchParams.get('entityId'));
      if (entityId) {
        query.set('entityId', entityId);
      }
      return '/' + name + (query.size ? '?' + query.toString() : '');
    }

    const { route, entityId, params } = parseDeepLink(normalizedInput);
    const query = new URLSearchParams();
    if (params.date && isValidDiaryDate(params.date))
      query.set('date', params.date);
    const safeEntityId =
      sanitizeEntityId(entityId) ?? sanitizeEntityId(params.entityId);

    let screen: string = route;
    if (route === 'today') {
      if (params.action === 'log-water') {
        screen = 'progress';
        query.set('section', 'water');
      } else {
        return '/';
      }
    } else if (route === 'diary') {
      if (
        params.action === 'quick-add' ||
        params.action === 'barcode' ||
        params.action === 'search'
      )
        query.set('action', params.action);
      const section = params.section?.toLowerCase();
      if (section && ALLOWED_DIARY_SECTIONS.has(section))
        query.set('section', section);
      if (safeEntityId) query.set('entityId', safeEntityId);
    } else if (route === 'train' || route === 'workout') {
      screen = 'train';
      if (safeEntityId) query.set('entityId', safeEntityId);
    } else {
      if (safeEntityId) query.set('entityId', safeEntityId);
    }
    return '/' + screen + (query.size ? '?' + query.toString() : '');
  } catch {
    return '/';
  }
}
