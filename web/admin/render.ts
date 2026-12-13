import { FAVICON_LINK } from '../browser-assets';
import { mineralCss, desktopLayout } from '../mineralCss';
import { createRequire } from 'node:module';
import React from 'react';
import { APP_NAME } from '../../src/constants/brand';
import { escapeHtml } from '../../src/services/dataExport';
import {
  AdminWebApp,
  type AdminWebLocale,
  type AdminWebAppProps,
} from './AdminWebApp';

interface ReactDomServerModule {
  renderToStaticMarkup(element: React.ReactElement): string;
}

const loadNodeModule = createRequire(import.meta.url);
const { renderToStaticMarkup } = loadNodeModule(
  'react-dom/server',
) as ReactDomServerModule;

export type AdminWebTheme = 'dark' | 'light';

export interface AdminWebRenderOptions {
  theme?: AdminWebTheme;
  locale?: AdminWebLocale;
  title?: string;
}

export function serializeSafeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const ADMIN_CSS = `
${mineralCss}

*,
*::before,
*::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: var(--font-ui);
  background: var(--bg);
  color: var(--text);
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

main[data-testid='admin-web-root'] {
  max-width: 1280px;
  margin: 0 auto;
  padding: 24px 32px 56px;
}

header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 24px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  margin-bottom: 18px;
}

header h1 {
  margin: 0;
  font-size: 1.45rem;
  letter-spacing: -0.01em;
}

[data-testid='admin-actor-badge'] {
  margin: 0;
  padding: 6px 12px;
  background: var(--raised);
  border: 1px solid var(--border);
  border-radius: 999px;
  font-size: 0.88rem;
  color: var(--muted);
}

[data-testid='admin-actor-badge'] strong {
  color: var(--accent);
}

[role='group'] {
  display: inline-flex;
  gap: 8px;
}

header button {
  cursor: pointer;
  background: var(--raised);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 8px 12px;
  font-weight: 600;
  font-size: 0.85rem;
}

header button[aria-pressed='true'] {
  background: var(--accent);
  color: var(--accent-text);
  border-color: var(--accent);
}

[data-testid='admin-access-denied'] {
  background: var(--danger-bg);
  border: 1px solid var(--danger);
  border-left: 6px solid var(--danger);
  border-radius: 14px;
  padding: 24px 28px;
  max-width: 680px;
}

[data-testid='admin-access-denied'] h2 {
  margin: 0 0 8px;
  color: var(--danger);
  font-size: 1.25rem;
}

[data-testid='admin-access-denied'] p {
  margin: 0;
  color: var(--text);
}

nav {
  margin-bottom: 18px;
}

[role='tablist'] {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 12px;
}

button,
input,
select {
  font: inherit;
  color: inherit;
}

[role='tab'] {
  cursor: pointer;
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 9px 16px;
  font-weight: 600;
  font-size: 0.9rem;
}

[role='tab'][aria-selected='true'] {
  background: var(--accent);
  color: var(--accent-text);
  border-color: var(--accent);
}

[role='tabpanel'] {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 24px;
}

[role='tabpanel'] h2 {
  margin: 0 0 14px;
  font-size: 1.25rem;
}

[role='tabpanel'] h3 {
  margin: 24px 0 10px;
  font-size: 1.05rem;
}

[data-testid='audit-log-immutable-badge'] {
  background: var(--audit-bg);
  border: 1px solid var(--accent);
  border-left: 5px solid var(--accent);
  border-radius: 10px;
  padding: 12px 16px;
  margin: 0 0 18px;
  font-size: 0.92rem;
}

[data-testid='food-readonly-badge'],
[data-testid='admin-status'] {
  background: var(--raised);
  border: 1px solid var(--border);
  border-left: 4px solid var(--accent);
  border-radius: 10px;
  padding: 10px 14px;
  margin-bottom: 14px;
  font-size: 0.9rem;
}

[data-testid='admin-error'] {
  background: var(--danger-bg);
  border: 1px solid var(--danger);
  border-left: 4px solid var(--danger);
  border-radius: 10px;
  padding: 10px 14px;
  margin-bottom: 14px;
  color: var(--danger);
}

form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px 16px;
  background: var(--raised);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px;
  margin-bottom: 18px;
  align-items: end;
}

form > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

label {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--muted);
}

input,
select {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 0.9rem;
}

button[type='submit'],
td button {
  cursor: pointer;
  background: var(--raised);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 7px 12px;
  font-weight: 600;
  font-size: 0.85rem;
}

button[type='submit'] {
  background: var(--accent);
  color: var(--accent-text);
  border-color: var(--accent);
}

button:focus-visible,
input:focus-visible,
select:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

table {
  width: 100%;
  border-collapse: collapse;
  margin: 12px 0 20px;
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}

th,
td {
  border-bottom: 1px solid var(--border);
  padding: 10px 12px;
  text-align: left;
  vertical-align: top;
}

th {
  background: var(--raised);
  color: var(--muted);
  font-size: 0.8rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

tbody tr:hover {
  background: var(--raised);
}

@media (max-width: 900px) {
  main[data-testid='admin-web-root'] {
    padding: 16px;
  }

  table {
    display: block;
    overflow-x: auto;
  }
}
${desktopLayout}
`.trim();

/**
 * Render `<AdminWebApp />` as a desktop-friendly, RBAC-gated HTML5 document (§185–§188).
 */
export function renderAdminWebDocument(
  props: AdminWebAppProps,
  options: AdminWebRenderOptions = {},
): string {
  const theme: AdminWebTheme = options.theme === 'dark' ? 'dark' : 'light';
  const locale: AdminWebLocale =
    (options.locale ?? props.locale) === 'fr' ? 'fr' : 'en';
  const hydratedProps: AdminWebAppProps = {
    ...props,
    locale,
  };
  const defaultTitle =
    locale === 'fr'
      ? props.actorRole
        ? `Console Admin ${APP_NAME} — ${props.actorRole}`
        : `Console Admin ${APP_NAME} — Accès refusé`
      : props.actorRole
        ? `${APP_NAME} Admin Console — ${props.actorRole}`
        : `${APP_NAME} Admin Console — Access Denied`;
  const title = options.title ?? defaultTitle;

  const markup = renderToStaticMarkup(
    React.createElement(AdminWebApp, hydratedProps),
  );

  return `<!DOCTYPE html>
<html lang="${escapeHtml(locale)}" data-theme="${escapeHtml(theme)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="${theme === 'light' ? 'light dark' : 'dark light'}" />
  <title>${escapeHtml(title)}</title>
  ${FAVICON_LINK}
  <style>
${ADMIN_CSS}
  </style>
</head>
<body>
<div id="gymtrack-browser">${markup}</div>
${props.actorRole ? '<script id="gymtrack-admin-data" type="application/json">' + serializeSafeJsonForScript(hydratedProps) + '</script><script defer src="/assets/gymtrack.js"></script>' : ''}
</body>
</html>`;
}
