import { parseDeepLink } from '../src/services/personalization';
import { isValidDiaryDate } from '../src/features/nutrition/diaryOperations';

/** Resolve shortcuts before Expo Router mounts the requested screen, including cold starts. */
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string {
  const relative =
    /^\/?(today|diary|workout|train|plan|profile)(?:[/?#]|$)/i.test(path);
  if (
    !relative &&
    !/^(?:gymtrack:|https:\/\/gymtrack\.app(?:\/|$))/i.test(path)
  )
    return path;
  try {
    const url = new URL(
      relative ? 'gymtrack://' + path.replace(/^\//, '') : path,
    );
    const name =
      url.protocol === 'gymtrack:' && url.hostname
        ? url.hostname
        : url.pathname.replace(/^\//, '').split('/')[0];
    if (name === 'account') {
      const mode = url.pathname.split('/').filter(Boolean).at(-1);
      if (mode === 'recovery') {
        const code = url.searchParams.get('code');
        return (
          '/account/recovery' +
          (code ? '?code=' + encodeURIComponent(code) : '')
        );
      }
      return '/account/login';
    }
    if (
      name === 'progress' ||
      name === 'history' ||
      name === 'notifications' ||
      name === 'meal-plan'
    )
      return '/' + name + url.search;
    const { route, params } = parseDeepLink(
      relative ? 'gymtrack://' + path.replace(/^\//, '') : path,
    );
    const query = new URLSearchParams();
    if (params.date && isValidDiaryDate(params.date))
      query.set('date', params.date);
    let screen: string = route;
    if (route === 'today') {
      if (params.action === 'log-water') {
        screen = 'progress';
        query.set('section', 'water');
      } else return '/';
    } else if (route === 'diary') {
      if (params.action === 'quick-add' || params.action === 'barcode')
        query.set('action', params.action);
      if (params.section === 'analytics') query.set('section', 'analytics');
    } else if (route === 'train' || route === 'workout') return '/train';
    else return '/' + route;
    return '/' + screen + (query.size ? '?' + query.toString() : '');
  } catch {
    return '/';
  }
}
