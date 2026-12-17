import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { APP_NAME } from '../src/constants/brand';
import {
  AdminWebApp,
  type AdminWebAppProps,
  type AdminWebLocale,
  type AdminWebTheme,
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
  type CompanionGoalsUpdatePayload,
  type CompanionProgramSavePayload,
  type CompanionProgramSummary,
  type CompanionRecipeCreatePayload,
  type CompanionRoutineSavePayload,
  type ReportRangeDays,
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
  | 'theme'
  | 'foods'
  | 'foodOverrides'
  | 'foodReports'
  | 'contentItems'
  | 'abuseReports'
  | 'auditLogs'
  | 'adminRoles'
>;

type WebTheme = 'light' | 'dark';

type HydratedCompanionSnapshot = WebCompanionSnapshot & {
  programs?: CompanionProgramSummary[];
  reportRangeDays?: ReportRangeDays;
};

interface CompanionBootstrapPayload {
  route?: WebCompanionRoute;
  locale?: WebCompanionLocale;
  theme?: WebTheme;
  rangeDays?: ReportRangeDays;
  programs?: CompanionProgramSummary[];
  snapshot?: WebCompanionSnapshot;
}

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

function parseRangeFromUrl(url: URL): ReportRangeDays | null {
  const raw = url.searchParams.get('range');
  if (raw === '7') return 7;
  if (raw === '30') return 30;
  if (raw === '90') return 90;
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
  initialTheme,
}: {
  initialProps: AdminStatePayload;
  initialTheme: AdminWebTheme;
}): React.ReactElement {
  const [state, setState] = useState<AdminStatePayload>({
    ...initialProps,
    theme: initialTheme,
  });

  const handleLocaleChange = useCallback((nextLocale: AdminWebLocale) => {
    setState((prev) => ({ ...prev, locale: nextLocale }));
    document.documentElement.lang = nextLocale;
    writeStorage(WEB_LOCALE_STORAGE_KEY, nextLocale);
    const target = new URL(location.href);
    target.searchParams.set('lang', nextLocale);
    history.replaceState(null, '', target);
  }, []);

  const handleThemeChange = useCallback((nextTheme: AdminWebTheme) => {
    setState((prev) => ({ ...prev, theme: nextTheme }));
    applyDocumentTheme(nextTheme);
    writeStorage(WEB_THEME_STORAGE_KEY, nextTheme);
    const target = new URL(location.href);
    target.searchParams.set('theme', nextTheme);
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
      onThemeChange={handleThemeChange}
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
  initialPrograms: CompanionProgramSummary[];
  initialRoute: WebCompanionRoute;
  initialLocale: WebCompanionLocale;
  initialTheme: WebTheme;
  initialRangeDays: ReportRangeDays;
  preferredTheme?: WebTheme;
}

async function postCompanionMutation(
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
      payload.error ?? `Companion mutation failed (${response.status})`,
    );
  }
  return payload;
}

export function resolvePopStateDiaryDate(
  urlDate: string | null,
  initialDiaryDate: string,
): string {
  return urlDate ?? initialDiaryDate;
}

export function ConnectedCompanionBrowser({
  initialSnapshot,
  initialPrograms,
  initialRoute,
  initialLocale,
  initialTheme,
  initialRangeDays,
  preferredTheme,
}: CompanionBrowserProps): React.ReactElement {
  const [snapshot, setSnapshot] =
    useState<WebCompanionSnapshot>(initialSnapshot);
  const [programs, setPrograms] =
    useState<CompanionProgramSummary[]>(initialPrograms);
  const [route, setRoute] = useState<WebCompanionRoute>(initialRoute);
  const [locale, setLocale] = useState<WebCompanionLocale>(initialLocale);
  const [theme, setTheme] = useState<WebTheme>(initialTheme);
  const [rangeDays, setRangeDays] = useState<ReportRangeDays>(initialRangeDays);

  const localeRef = useRef<WebCompanionLocale>(initialLocale);
  const themeRef = useRef<WebTheme>(initialTheme);
  const initialDiaryDateRef = useRef<string>(initialSnapshot.diary.diaryDate);
  const diaryDateRef = useRef<string>(initialSnapshot.diary.diaryDate);
  const rangeDaysRef = useRef<ReportRangeDays>(initialRangeDays);

  useEffect(() => {
    if (preferredTheme && preferredTheme !== themeRef.current) {
      themeRef.current = preferredTheme;
      setTheme(preferredTheme);
      applyDocumentTheme(preferredTheme);
    }
  }, [preferredTheme]);

  const fetchSnapshot = useCallback(async (searchParams: URLSearchParams) => {
    const query = searchParams.toString();
    const res = await fetch('/api/snapshot' + (query ? `?${query}` : ''), {
      credentials: 'same-origin',
    });
    if (!res.ok) return;
    const payload = (await res.json()) as HydratedCompanionSnapshot;
    diaryDateRef.current = payload.diary.diaryDate;
    if (
      payload.reportRangeDays === 7 ||
      payload.reportRangeDays === 30 ||
      payload.reportRangeDays === 90
    ) {
      rangeDaysRef.current = payload.reportRangeDays;
      setRangeDays(payload.reportRangeDays);
    }
    if (Array.isArray(payload.programs)) {
      setPrograms(payload.programs);
    }
    setSnapshot(payload);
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

  const handleReportRangeChange = useCallback(
    (nextRange: ReportRangeDays) => {
      rangeDaysRef.current = nextRange;
      setRangeDays(nextRange);
      const target = new URL(location.href);
      target.searchParams.set('range', String(nextRange));
      target.searchParams.delete('startDate');
      target.searchParams.set('lang', localeRef.current);
      target.searchParams.set('theme', themeRef.current);
      history.replaceState(null, '', target);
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

      const urlRange = parseRangeFromUrl(current);
      const rangeChanged =
        urlRange !== null && urlRange !== rangeDaysRef.current;
      if (urlRange !== null) {
        rangeDaysRef.current = urlRange;
        setRangeDays(urlRange);
      }

      const urlDate =
        current.searchParams.get('date') ??
        current.searchParams.get('diaryDate');
      const targetDate = resolvePopStateDiaryDate(
        urlDate,
        initialDiaryDateRef.current,
      );
      if (
        rangeChanged ||
        targetDate !== diaryDateRef.current ||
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

  const refreshCurrentSnapshot = useCallback(async () => {
    const params = new URLSearchParams(location.search);
    params.set('lang', localeRef.current);
    params.set('date', diaryDateRef.current);
    params.set('range', String(rangeDaysRef.current));
    await fetchSnapshot(params);
  }, [fetchSnapshot]);

  const handleSaveRoutine = useCallback(
    async (payload: CompanionRoutineSavePayload) => {
      await postCompanionMutation('/api/companion/routines', {
        ...(payload.id ? { id: payload.id } : {}),
        name: payload.name,
        ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
        ...(payload.folderId !== undefined
          ? { folderId: payload.folderId }
          : {}),
      });
      await refreshCurrentSnapshot();
    },
    [refreshCurrentSnapshot],
  );

  const handleSaveProgram = useCallback(
    async (payload: CompanionProgramSavePayload) => {
      await postCompanionMutation('/api/companion/programs', {
        ...(payload.id ? { id: payload.id } : {}),
        name: payload.name,
        ...(payload.notes !== undefined ? { notes: payload.notes } : {}),
        ...(payload.routineIds !== undefined
          ? { routineIds: payload.routineIds }
          : {}),
        ...(payload.setActive !== undefined
          ? { setActive: payload.setActive }
          : {}),
      });
      await refreshCurrentSnapshot();
    },
    [refreshCurrentSnapshot],
  );

  const handleCreateRecipe = useCallback(
    async (payload: CompanionRecipeCreatePayload) => {
      await postCompanionMutation('/api/companion/recipes', {
        name: payload.name,
        ...(payload.description ? { description: payload.description } : {}),
        totalServings: payload.totalServings,
        ...(payload.tags ? { tags: payload.tags } : {}),
        ingredients: payload.ingredients,
      });
      await refreshCurrentSnapshot();
    },
    [refreshCurrentSnapshot],
  );

  const handleUpdateGoals = useCallback(
    async (payload: CompanionGoalsUpdatePayload) => {
      await postCompanionMutation('/api/companion/goals', {
        mode: payload.mode,
        targetCalories: payload.targetCalories,
        proteinG: payload.proteinG,
        carbsG: payload.carbsG,
        fatG: payload.fatG,
      });
      await refreshCurrentSnapshot();
    },
    [refreshCurrentSnapshot],
  );

  return (
    <WebCompanionApp
      snapshot={snapshot}
      programs={programs}
      initialRoute={route}
      locale={locale}
      theme={theme}
      reportRangeDays={rangeDays}
      onRouteChange={handleRouteChange}
      onLocaleChange={handleLocaleChange}
      onThemeChange={handleThemeChange}
      onDateChange={handleDateChange}
      onReportRangeChange={handleReportRangeChange}
      onSaveRoutine={handleSaveRoutine}
      onSaveProgram={handleSaveProgram}
      onCreateRecipe={handleCreateRecipe}
      onUpdateGoals={handleUpdateGoals}
      onExportJson={() => download('json')}
      onExportDiaryCsv={() => download('diary.csv')}
      onExportWorkoutsCsv={() => download('workouts.csv')}
      onPrintReport={() => {
        const target = new URL('/api/export/report.html', location.origin);
        const params = new URLSearchParams(location.search);
        params.set('lang', localeRef.current);
        params.set('range', String(rangeDaysRef.current));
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

  const admin = document.getElementById('gymtrack-admin-data');
  if (admin) {
    const props = JSON.parse(admin.textContent ?? '{}') as AdminStatePayload;
    applyDocumentTheme(resolvedTheme);
    createRoot(host).render(
      <ConnectedAdminBrowser
        initialProps={props}
        initialTheme={resolvedTheme}
      />,
    );
    return;
  }

  // Reuse the SSR-hydrated payload directly to eliminate double /api/snapshot fetch & createRoot flash (P2-20).
  const companionScript = document.getElementById('gymtrack-companion-data');
  if (companionScript?.textContent) {
    try {
      const bootstrap = JSON.parse(
        companionScript.textContent,
      ) as CompanionBootstrapPayload;
      if (bootstrap.snapshot) {
        const ssrRoute = bootstrap.route ?? resolveRouteFromUrl(url);
        const ssrLocale: WebCompanionLocale =
          bootstrap.locale === 'fr' || bootstrap.locale === 'en'
            ? bootstrap.locale
            : bootstrap.snapshot.locale;
        const ssrTheme: WebTheme =
          bootstrap.theme === 'dark' ? 'dark' : 'light';
        const ssrRange: ReportRangeDays =
          bootstrap.rangeDays === 7 || bootstrap.rangeDays === 90
            ? bootstrap.rangeDays
            : 30;
        const ssrPrograms = Array.isArray(bootstrap.programs)
          ? bootstrap.programs
          : [];
        document.documentElement.lang = ssrLocale;
        hydrateRoot(
          host,
          <ConnectedCompanionBrowser
            initialSnapshot={bootstrap.snapshot}
            initialPrograms={ssrPrograms}
            initialRoute={ssrRoute}
            initialLocale={ssrLocale}
            initialTheme={ssrTheme}
            initialRangeDays={ssrRange}
            preferredTheme={resolvedTheme}
          />,
        );
        return;
      }
    } catch {
      // Fall through to network bootstrap if embedded SSR payload is malformed
    }
  }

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
  const payload = (await res.json()) as HydratedCompanionSnapshot;
  const route = resolveRouteFromUrl(url);
  const fallbackRange: ReportRangeDays =
    payload.reportRangeDays === 7 || payload.reportRangeDays === 90
      ? payload.reportRangeDays
      : (parseRangeFromUrl(url) ?? 30);

  createRoot(host).render(
    <ConnectedCompanionBrowser
      initialSnapshot={payload}
      initialPrograms={Array.isArray(payload.programs) ? payload.programs : []}
      initialRoute={route}
      initialLocale={resolvedLocale}
      initialTheme={resolvedTheme}
      initialRangeDays={fallbackRange}
    />,
  );
}

if (typeof document !== 'undefined') {
  void boot().catch((error) =>
    console.error(
      APP_NAME,
      error instanceof Error ? error.message : 'Browser unavailable',
    ),
  );
}
