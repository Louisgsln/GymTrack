import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { APP_NAME } from '../src/constants/brand';
import {
  AdminWebApp,
  type AdminWebAppProps,
  type AdminWebLocale,
} from './admin/AdminWebApp';
import {
  DEFAULT_COMPANION_ROUTE,
  companionExportFilename,
  resolveCompanionPathRoute,
  resolveCompanionQueryRoute,
  type CompanionExport,
  type WebCompanionLocale,
  type WebCompanionSnapshot,
} from './companion/model';
import {
  WEB_LOCALE_STORAGE_KEY,
  WEB_THEME_STORAGE_KEY,
  WebCompanionApp,
} from './companion/WebCompanionApp';
import type {
  AdminActionType,
  AdminAuditLogRecord,
  WebCompanionRoute,
} from '../src/types/adminAudit';

type AdminStatePayload = Pick<
  AdminWebAppProps,
  | 'actorId'
  | 'actorLabel'
  | 'actorRole'
  | 'initialTab'
  | 'locale'
  | 'foods'
  | 'foodOverrides'
  | 'foodReports'
  | 'contentItems'
  | 'abuseReports'
  | 'auditLogs'
  | 'adminRoles'
>;

type WebTheme = 'light' | 'dark';

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage failures in private browsing or restricted contexts
  }
}

function parseLocaleFromUrl(url: URL): WebCompanionLocale | null {
  const raw = url.searchParams.get('lang') ?? url.searchParams.get('locale');
  if (raw === 'fr' || raw === 'en') {
    return raw;
  }
  return null;
}

function parseThemeFromUrl(url: URL): WebTheme | null {
  const raw = url.searchParams.get('theme');
  if (raw === 'dark' || raw === 'light') {
    return raw;
  }
  return null;
}

function resolveRouteFromUrl(url: URL): WebCompanionRoute {
  const fromPath = resolveCompanionPathRoute(url.pathname);
  if (fromPath) return fromPath;
  const fromQuery = resolveCompanionQueryRoute(url.searchParams.get('route'));
  if (fromQuery) return fromQuery;
  return DEFAULT_COMPANION_ROUTE;
}

function applyDocumentTheme(theme: WebTheme): void {
  document.documentElement.dataset.theme = theme;
}

async function postAdminMutation(
  endpoint: string,
  body: Record<string, unknown>,
): Promise<unknown> {
  const response = await fetch(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-GymTrack-CSRF': '1',
    },
    body: JSON.stringify(body),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error ?? `Admin mutation failed (${response.status})`,
    );
  }
  return payload;
}

function ConnectedAdminBrowser({
  initialProps,
}: {
  initialProps: AdminStatePayload;
}): React.ReactElement {
  const [state, setState] = useState<AdminStatePayload>(initialProps);

  const handleLocaleChange = useCallback((nextLocale: AdminWebLocale) => {
    setState((prev) => ({ ...prev, locale: nextLocale }));
    document.documentElement.lang = nextLocale;
    writeStorage(WEB_LOCALE_STORAGE_KEY, nextLocale);
    const target = new URL(location.href);
    target.searchParams.set('lang', nextLocale);
    history.replaceState(null, '', target);
  }, []);

  const refreshState = useCallback(async () => {
    const response = await fetch('/api/admin/state', {
      credentials: 'same-origin',
    });
    if (!response.ok) return;
    const next = (await response.json()) as Partial<AdminStatePayload>;
    setState((prev) => ({
      ...prev,
      foods: next.foods ?? prev.foods,
      foodOverrides: next.foodOverrides ?? prev.foodOverrides,
      foodReports: next.foodReports ?? prev.foodReports,
      abuseReports: next.abuseReports ?? prev.abuseReports,
      auditLogs: next.auditLogs ?? prev.auditLogs,
      adminRoles: next.adminRoles ?? prev.adminRoles,
    }));
  }, []);

  const handleFilterAuditLogs = useCallback(
    async (filter: { action?: AdminActionType; targetType?: string }) => {
      const params = new URLSearchParams();
      if (filter.action) params.set('action', filter.action);
      if (filter.targetType) params.set('targetType', filter.targetType);
      const query = params.toString();
      const response = await fetch(
        '/api/audit-logs' + (query ? `?${query}` : ''),
        { credentials: 'same-origin' },
      );
      if (!response.ok) return;
      const payload = (await response.json()) as {
        auditLogs?: AdminAuditLogRecord[];
      };
      if (Array.isArray(payload.auditLogs)) {
        setState((prev) => ({ ...prev, auditLogs: payload.auditLogs }));
      }
    },
    [],
  );

  return (
    <AdminWebApp
      {...state}
      onLocaleChange={handleLocaleChange}
      onVerifyFood={async (payload) => {
        await postAdminMutation('/api/admin/verify-food', payload);
        await refreshState();
      }}
      onDisableFood={async (payload) => {
        await postAdminMutation('/api/admin/disable-food', payload);
        await refreshState();
      }}
      onMergeDuplicateFoods={async (payload) => {
        await postAdminMutation('/api/admin/merge-foods', payload);
        await refreshState();
      }}
      onResolveFoodReport={async (payload) => {
        await postAdminMutation('/api/admin/resolve-food-report', payload);
        await refreshState();
      }}
      onRecordContentAction={async (payload) => {
        await postAdminMutation('/api/admin/content-action', payload);
        await refreshState();
      }}
      onModerateAbuseReport={async (payload) => {
        await postAdminMutation('/api/admin/moderate-report', payload);
        await refreshState();
      }}
      onSuspendUser={async (payload) => {
        await postAdminMutation('/api/admin/suspend-user', payload);
        await refreshState();
      }}
      onAssignAdminRole={async (payload) => {
        await postAdminMutation('/api/admin/assign-role', payload);
        await refreshState();
      }}
      onRevokeAdminRole={async (payload) => {
        await postAdminMutation('/api/admin/revoke-role', payload);
        await refreshState();
      }}
      onFilterAuditLogs={handleFilterAuditLogs}
    />
  );
}

interface CompanionBrowserProps {
  initialSnapshot: WebCompanionSnapshot;
  initialRoute: WebCompanionRoute;
  initialLocale: WebCompanionLocale;
  initialTheme: WebTheme;
}

function ConnectedCompanionBrowser({
  initialSnapshot,
  initialRoute,
  initialLocale,
  initialTheme,
}: CompanionBrowserProps): React.ReactElement {
  const [snapshot, setSnapshot] =
    useState<WebCompanionSnapshot>(initialSnapshot);
  const [route, setRoute] = useState<WebCompanionRoute>(initialRoute);
  const [locale, setLocale] = useState<WebCompanionLocale>(initialLocale);
  const [theme, setTheme] = useState<WebTheme>(initialTheme);

  const localeRef = useRef<WebCompanionLocale>(initialLocale);
  const themeRef = useRef<WebTheme>(initialTheme);
  const diaryDateRef = useRef<string>(initialSnapshot.diary.diaryDate);

  const fetchSnapshot = useCallback(async (searchParams: URLSearchParams) => {
    const query = searchParams.toString();
    const res = await fetch('/api/snapshot' + (query ? `?${query}` : ''), {
      credentials: 'same-origin',
    });
    if (!res.ok) return;
    const nextSnapshot = (await res.json()) as WebCompanionSnapshot;
    diaryDateRef.current = nextSnapshot.diary.diaryDate;
    setSnapshot(nextSnapshot);
  }, []);

  const handleRouteChange = useCallback((nextRoute: WebCompanionRoute) => {
    setRoute(nextRoute);
    const current = new URL(location.href);
    const target = new URL('/' + nextRoute, location.origin);
    current.searchParams.forEach((value, key) => {
      if (key !== 'route') {
        target.searchParams.set(key, value);
      }
    });
    target.searchParams.set('lang', localeRef.current);
    target.searchParams.set('theme', themeRef.current);
    history.pushState(null, '', target);
  }, []);

  const handleLocaleChange = useCallback(
    (nextLocale: WebCompanionLocale) => {
      localeRef.current = nextLocale;
      setLocale(nextLocale);
      document.documentElement.lang = nextLocale;
      writeStorage(WEB_LOCALE_STORAGE_KEY, nextLocale);
      const target = new URL(location.href);
      target.searchParams.set('lang', nextLocale);
      target.searchParams.delete('locale');
      history.replaceState(null, '', target);
      void fetchSnapshot(target.searchParams);
    },
    [fetchSnapshot],
  );

  const handleThemeChange = useCallback((nextTheme: WebTheme) => {
    themeRef.current = nextTheme;
    setTheme(nextTheme);
    applyDocumentTheme(nextTheme);
    writeStorage(WEB_THEME_STORAGE_KEY, nextTheme);
    const target = new URL(location.href);
    target.searchParams.set('theme', nextTheme);
    history.replaceState(null, '', target);
  }, []);

  const handleDateChange = useCallback(
    (nextDate: string) => {
      diaryDateRef.current = nextDate;
      const target = new URL(location.href);
      target.searchParams.set('date', nextDate);
      target.searchParams.set('lang', localeRef.current);
      target.searchParams.set('theme', themeRef.current);
      history.pushState(null, '', target);
      void fetchSnapshot(target.searchParams);
    },
    [fetchSnapshot],
  );

  useEffect(() => {
    const onPopState = () => {
      const current = new URL(location.href);
      setRoute(resolveRouteFromUrl(current));

      // Preserve active locale if popped history entry does not override it
      const urlLocale = parseLocaleFromUrl(current);
      const effectiveLocale = urlLocale ?? localeRef.current;
      localeRef.current = effectiveLocale;
      setLocale(effectiveLocale);
      document.documentElement.lang = effectiveLocale;

      const urlTheme = parseThemeFromUrl(current);
      if (urlTheme) {
        themeRef.current = urlTheme;
        setTheme(urlTheme);
        applyDocumentTheme(urlTheme);
      }

      const urlDate =
        current.searchParams.get('date') ??
        current.searchParams.get('diaryDate');
      if (
        (urlDate && urlDate !== diaryDateRef.current) ||
        (urlLocale && urlLocale !== snapshot.locale)
      ) {
        const params = new URLSearchParams(current.searchParams);
        params.set('lang', effectiveLocale);
        void fetchSnapshot(params);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [fetchSnapshot, snapshot.locale]);

  const download = useCallback(async (name: CompanionExport) => {
    const params = new URLSearchParams(location.search);
    params.set('lang', localeRef.current);
    const query = params.toString();
    const response = await fetch(
      '/api/export/' + name + (query ? `?${query}` : ''),
      { credentials: 'same-origin' },
    );
    if (!response.ok) throw new Error('Export unavailable');
    const content = await response.text();
    const href = URL.createObjectURL(
      new Blob([content], {
        type: name === 'json' ? 'application/json' : 'text/csv;charset=utf-8',
      }),
    );
    const a = document.createElement('a');
    a.href = href;
    a.download = companionExportFilename(name);
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 30000);
    return content;
  }, []);

  return (
    <WebCompanionApp
      snapshot={snapshot}
      initialRoute={route}
      locale={locale}
      theme={theme}
      onRouteChange={handleRouteChange}
      onLocaleChange={handleLocaleChange}
      onThemeChange={handleThemeChange}
      onDateChange={handleDateChange}
      onExportJson={() => download('json')}
      onExportDiaryCsv={() => download('diary.csv')}
      onExportWorkoutsCsv={() => download('workouts.csv')}
      onPrintReport={() => {
        const target = new URL('/api/export/report.html', location.origin);
        const params = new URLSearchParams(location.search);
        params.set('lang', localeRef.current);
        params.set('print', '1');
        target.search = params.toString();
        window.open(target, '_blank', 'noopener');
      }}
    />
  );
}

async function boot() {
  const host = document.getElementById('gymtrack-browser');
  if (!host) return;
  const admin = document.getElementById('gymtrack-admin-data');
  if (admin) {
    const props = JSON.parse(admin.textContent ?? '{}') as AdminStatePayload;
    createRoot(host).render(<ConnectedAdminBrowser initialProps={props} />);
    return;
  }

  const url = new URL(location.href);
  const urlTheme = parseThemeFromUrl(url);
  const storedTheme = readStorage(WEB_THEME_STORAGE_KEY);
  const docTheme = document.documentElement.dataset.theme;
  const resolvedTheme: WebTheme =
    urlTheme ??
    (storedTheme === 'dark' || storedTheme === 'light'
      ? storedTheme
      : docTheme === 'dark'
        ? 'dark'
        : 'light');
  applyDocumentTheme(resolvedTheme);

  const urlLocale = parseLocaleFromUrl(url);
  const storedLocale = readStorage(WEB_LOCALE_STORAGE_KEY);
  const docLocale = document.documentElement.lang;
  const resolvedLocale: WebCompanionLocale =
    urlLocale ??
    (docLocale === 'fr' || docLocale === 'en'
      ? docLocale
      : storedLocale === 'fr'
        ? 'fr'
        : 'en');
  document.documentElement.lang = resolvedLocale;

  const snapshotParams = new URLSearchParams(url.searchParams);
  snapshotParams.set('lang', resolvedLocale);
  const res = await fetch('/api/snapshot?' + snapshotParams.toString(), {
    credentials: 'same-origin',
  });
  if (!res.ok) return;
  const snapshot = (await res.json()) as WebCompanionSnapshot;
  const route = resolveRouteFromUrl(url);

  createRoot(host).render(
    <ConnectedCompanionBrowser
      initialSnapshot={snapshot}
      initialRoute={route}
      initialLocale={resolvedLocale}
      initialTheme={resolvedTheme}
    />,
  );
}

void boot().catch((error) =>
  console.error(
    APP_NAME,
    error instanceof Error ? error.message : 'Browser unavailable',
  ),
);
