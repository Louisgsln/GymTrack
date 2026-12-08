import React, { useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WebCompanionApp } from './companion/WebCompanionApp';
import { AdminWebApp, type AdminWebAppProps } from './admin/AdminWebApp';
import {
  WEB_COMPANION_ROUTES,
  type AdminActionType,
  type AdminAuditLogRecord,
} from '../src/types/adminAudit';

type AdminStatePayload = Pick<
  AdminWebAppProps,
  | 'actorId'
  | 'actorLabel'
  | 'actorRole'
  | 'initialTab'
  | 'foods'
  | 'foodOverrides'
  | 'foodReports'
  | 'contentItems'
  | 'abuseReports'
  | 'auditLogs'
  | 'adminRoles'
>;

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

async function boot() {
  const host = document.getElementById('gymtrack-browser');
  if (!host) return;
  const admin = document.getElementById('gymtrack-admin-data');
  if (admin) {
    const props: AdminStatePayload = JSON.parse(admin.textContent ?? '{}');
    createRoot(host).render(<ConnectedAdminBrowser initialProps={props} />);
    return;
  }
  const url = new URL(location.href);
  const res = await fetch('/api/snapshot' + url.search, {
    credentials: 'same-origin',
  });
  if (!res.ok) return;
  const snapshot = await res.json();
  const route =
    WEB_COMPANION_ROUTES.find((r) => r === url.searchParams.get('route')) ??
    'login';
  async function download(name: string) {
    const response = await fetch('/api/export/' + name + location.search, {
      credentials: 'same-origin',
    });
    if (!response.ok) throw new Error('Export unavailable');
    const content = await response.text();
    const href = URL.createObjectURL(
      new Blob([content], {
        type: name === 'json' ? 'application/json' : 'text/csv;charset=utf-8',
      }),
    );
    const a = document.createElement('a');
    a.href = href;
    a.download = name === 'json' ? 'gymtrack-export.json' : 'gymtrack-' + name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 30000);
    return content;
  }
  createRoot(host).render(
    <WebCompanionApp
      snapshot={snapshot}
      initialRoute={route}
      locale={document.documentElement.lang === 'fr' ? 'fr' : 'en'}
      onRouteChange={(next) => {
        const target = new URL(location.href);
        target.searchParams.set('route', next);
        history.pushState(null, '', target);
      }}
      onExportJson={() => download('json')}
      onExportDiaryCsv={() => download('diary.csv')}
      onExportWorkoutsCsv={() => download('workouts.csv')}
      onPrintReport={() => {
        const target = new URL('/api/export/report.html', location.origin);
        target.search = location.search;
        target.searchParams.set('print', '1');
        window.open(target, '_blank', 'noopener');
      }}
    />,
  );
}
void boot().catch((error) =>
  console.error(
    'GymTrack',
    error instanceof Error ? error.message : 'Browser unavailable',
  ),
);
window.addEventListener('popstate', () => location.reload());
