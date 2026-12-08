import React from 'react';
import { createRoot } from 'react-dom/client';
import { WebCompanionApp } from './companion/WebCompanionApp';
import { AdminWebApp, type AdminWebAppProps } from './admin/AdminWebApp';
import { WEB_COMPANION_ROUTES } from '../src/types/adminAudit';

async function boot() {
  const host = document.getElementById('gymtrack-browser');
  if (!host) return;
  const admin = document.getElementById('gymtrack-admin-data');
  if (admin) {
    const props: AdminWebAppProps = JSON.parse(admin.textContent ?? '{}');
    createRoot(host).render(<AdminWebApp {...props} />);
    return;
  }
  const url = new URL(location.href);
  const res = await fetch('/api/snapshot' + url.search);
  if (!res.ok) return;
  const snapshot = await res.json();
  const route =
    WEB_COMPANION_ROUTES.find((r) => r === url.searchParams.get('route')) ??
    'login';
  async function download(name: string) {
    const response = await fetch('/api/export/' + name + location.search);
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
