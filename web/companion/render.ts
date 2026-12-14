import { FAVICON_LINK } from '../browser-assets';
import { mineralCss, desktopLayout } from '../mineralCss';
import { createRequire } from 'node:module';
import React from 'react';
import { APP_NAME } from '../../src/constants/brand';
import { escapeHtml } from '../../src/services/dataExport';
import {
  WEB_COMPANION_ROUTES,
  type WebCompanionRoute,
} from '../../src/types/adminAudit';
import {
  DEFAULT_COMPANION_ROUTE,
  type WebCompanionLocale,
  type WebCompanionSnapshot,
} from './model';
import {
  WebCompanionApp,
  type CompanionProgramSummary,
  type ReportRangeDays,
} from './WebCompanionApp';

interface ReactDomServerModule {
  renderToString(element: React.ReactElement): string;
}

const loadNodeModule = createRequire(import.meta.url);
const { renderToString } = loadNodeModule(
  'react-dom/server',
) as ReactDomServerModule;

export type WebCompanionTheme = 'dark' | 'light';

export interface WebCompanionRenderOptions {
  route?: WebCompanionRoute;
  locale?: WebCompanionLocale;
  theme?: WebCompanionTheme;
  rangeDays?: ReportRangeDays;
  programs?: readonly CompanionProgramSummary[];
}

const ROUTE_TITLES: Readonly<
  Record<WebCompanionLocale, Record<WebCompanionRoute, string>>
> = {
  en: {
    login: 'Login',
    diary: 'Diary',
    history: 'History',
    progress: 'Progress',
    reports: 'Reports',
    recipes: 'Recipes',
    routines: 'Routines',
    profile: 'Profile',
  },
  fr: {
    login: 'Connexion',
    diary: 'Journal',
    history: 'Historique',
    progress: 'Progrès',
    reports: 'Rapports',
    recipes: 'Recettes',
    routines: 'Routines',
    profile: 'Profil',
  },
};

const COMPANION_CSS = `
${mineralCss}

*,
*::before,
*::after {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: var(--font-ui);
  background-color: var(--bg);
  color: var(--text);
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}

[data-testid='web-companion-root'] {
  max-width: 1120px;
  margin: 0 auto;
  padding: 20px 20px 48px;
}

.skip-link {
  position: absolute;
  left: -9999px;
  top: 0;
  background: var(--accent);
  color: var(--accent-text);
  padding: 10px 16px;
  font-weight: 700;
  border-radius: 0 0 8px 0;
  text-decoration: none;
  z-index: 100;
}

.skip-link:focus {
  left: 12px;
  top: 12px;
}

header[role='banner'] {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 22px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  margin-bottom: 16px;
}

header[role='banner'] h1 {
  margin: 0 0 4px;
  font-size: 1.35rem;
  letter-spacing: -0.01em;
}

header[role='banner'] p {
  margin: 0;
  color: var(--muted);
  font-size: 0.9rem;
}

[role='group'] {
  display: inline-flex;
  gap: 8px;
}

nav {
  margin-bottom: 20px;
}

nav ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

button,
input,
select {
  font: inherit;
  color: inherit;
}

button {
  cursor: pointer;
  background: var(--raised);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 8px 14px;
  font-weight: 600;
  font-size: 0.9rem;
  transition: background-color 120ms ease, border-color 120ms ease;
}

button:hover {
  border-color: var(--accent);
}

button[aria-current='page'],
button[aria-pressed='true'],
button[type='submit'] {
  background: var(--accent);
  color: var(--accent-text);
  border-color: var(--accent);
}

button:focus-visible,
input:focus-visible,
select:focus-visible,
a:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

main {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 24px;
}

h2 {
  margin: 0 0 16px;
  font-size: 1.25rem;
}

h3 {
  margin: 22px 0 10px;
  font-size: 1.02rem;
}

[role='alert'] {
  background: var(--danger-bg);
  border: 1px solid var(--danger);
  border-left-width: 4px;
  border-radius: 10px;
  padding: 12px 16px;
  margin-bottom: 16px;
}

[role='status'] {
  background: var(--raised);
  border: 1px solid var(--border);
  border-left: 4px solid var(--accent);
  border-radius: 10px;
  padding: 12px 16px;
  margin-bottom: 16px;
}

dl {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 10px 18px;
  background: var(--raised);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px 16px;
  margin: 14px 0;
}

dt {
  color: var(--muted);
  font-size: 0.82rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

dd {
  margin: 2px 0 0;
  font-weight: 600;
}

form {
  display: grid;
  gap: 10px;
  max-width: 460px;
  margin-top: 16px;
}

label {
  font-size: 0.88rem;
  color: var(--muted);
  font-weight: 600;
}

input,
select {
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 12px;
}

table {
  width: 100%;
  border-collapse: collapse;
  margin: 14px 0 20px;
  font-size: 0.92rem;
  font-variant-numeric: tabular-nums;
}

th,
td {
  border-bottom: 1px solid var(--border);
  padding: 10px 12px;
  text-align: left;
}

th {
  background: var(--raised);
  color: var(--muted);
  font-size: 0.82rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

tbody tr:hover {
  background: var(--raised);
}

iframe {
  width: 100%;
  min-height: 460px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
}

@media (max-width: 720px) {
  [data-testid='web-companion-root'] {
    padding: 12px 12px 32px;
  }

  main {
    padding: 16px;
  }

  table {
    display: block;
    overflow-x: auto;
  }
}

@media print {
  :root,
  :root[data-theme='dark'] {
    --bg: #ffffff;
    --surface: #ffffff;
    --raised: #f6f8fc;
    --text: #09132d;
    --muted: #435275;
    --border: #d4ddeb;
    --soft: #f0f5ff;
    color-scheme: light;
  }

  header[role='banner'],
  nav,
  .skip-link,
  .header-controls {
    display: none;
  }

  html,
  body,
  main {
    background: #ffffff !important;
    color: #09132d !important;
    border: none;
  }
}
${desktopLayout}
`.trim();

export function serializeSafeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function resolveValidRoute(route?: WebCompanionRoute): WebCompanionRoute {
  if (route && WEB_COMPANION_ROUTES.includes(route)) {
    return route;
  }
  return DEFAULT_COMPANION_ROUTE;
}

function resolveValidLocale(
  locale: WebCompanionLocale | undefined,
  fallback: WebCompanionLocale,
): WebCompanionLocale {
  if (locale === 'fr' || locale === 'en') {
    return locale;
  }
  return fallback === 'fr' ? 'fr' : 'en';
}

function resolveValidTheme(theme?: WebCompanionTheme): WebCompanionTheme {
  return theme === 'dark' ? 'dark' : 'light';
}

/**
 * Render `<WebCompanionApp />` as a complete, responsive, accessible HTML5 document (§184).
 */
export function renderWebCompanionDocument(
  snapshot: WebCompanionSnapshot,
  options: WebCompanionRenderOptions = {},
): string {
  const route = resolveValidRoute(options.route);
  const locale = resolveValidLocale(options.locale, snapshot.locale);
  const theme = resolveValidTheme(options.theme);

  const rangeDays: ReportRangeDays =
    options.rangeDays === 7 || options.rangeDays === 90
      ? options.rangeDays
      : 30;
  const programs = options.programs ?? [];

  const subtitle = locale === 'fr' ? 'Compagnon Web' : 'Web Companion';
  const routeTitle = ROUTE_TITLES[locale][route];
  const documentTitle = `${APP_NAME} — ${subtitle} · ${routeTitle}`;

  const markup = renderToString(
    React.createElement(WebCompanionApp, {
      snapshot,
      programs,
      initialRoute: route,
      theme,
      locale,
      reportRangeDays: rangeDays,
    }),
  );

  const bootstrapJson = serializeSafeJsonForScript({
    route,
    locale,
    theme,
    rangeDays,
    diaryDate: snapshot.diary.diaryDate,
    startDate: snapshot.reports.startDate,
    endDate: snapshot.reports.endDate,
    displayName: snapshot.profile.profile?.displayName ?? null,
    programs,
    snapshot,
  });

  return `<!DOCTYPE html>
<html lang="${escapeHtml(locale)}" data-theme="${escapeHtml(theme)}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="${theme === 'light' ? 'light dark' : 'dark light'}" />
  <title>${escapeHtml(documentTitle)}</title>
  ${FAVICON_LINK}
  <style>
${COMPANION_CSS}
  </style>
</head>
<body>
<div id="gymtrack-browser">${markup}</div><script id="gymtrack-companion-data" type="application/json">${bootstrapJson}</script><script defer src="/assets/gymtrack.js"></script>
</body>
</html>`;
}
