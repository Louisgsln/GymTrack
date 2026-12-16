import { palettes } from '../src/theme/colors';
import { webFontFaces } from '../src/theme/webTypography';
import { BRAND_IMAGES } from './browser-assets';

function tokens(p: (typeof palettes)[keyof typeof palettes]) {
  return `
    --bg:${p.background};
    --surface:${p.surface};
    --raised:${p.raised};
    --text:${p.text};
    --muted:${p.muted};
    --border:${p.border};
    --accent:${p.accent};
    --accent-text:${p.accentText};
    --danger:${p.danger};
    --soft:${p.soft};
    --danger-bg:color-mix(in srgb,var(--danger) 9%,var(--surface));
    --audit-bg:var(--soft);
  `;
}

export const mineralCss = `
${webFontFaces()}
:root {
  --font-ui: "DM Sans", sans-serif;
  --font-value: "Manrope", sans-serif;
  ${tokens(palettes.light)}
  color-scheme: light;
}
:root[data-theme='dark'] {
  ${tokens(palettes.dark)}
  color-scheme: dark;
}
`;

export const desktopLayout = `
body { font: 1.0625rem/1.42 var(--font-ui); }
h1, h2, h3, strong, button, nav a, dd, .measurement, time, .badge-active {
  font-family: var(--font-value);
  font-weight: 700;
}
h1, h2, h3 { letter-spacing: -.025em; }
h2, [role=tabpanel] h2 { font-size: 1.625rem; line-height: 2rem; }
label, dt, th { font-size: .875rem; line-height: 1.25rem; font-weight: 400; }
.measurement, dd, input[type=number], input[type=date], time {
  font-variant-numeric: tabular-nums;
}
button, [role=tab], nav a { min-height: 44px; }
button[type=submit] { border-radius: 999px; padding-inline: 20px; }
label + select { margin-inline-start: .5rem; }
input, select { min-width: 0; max-width: 100%; }
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
header[role=banner], main[data-testid=admin-web-root] > header {
  background: transparent;
  padding-inline: 0;
  border: 0;
  border-bottom: 1px solid var(--border);
  border-radius: 0;
}
header h1 { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
header h1::before {
  content: "";
  flex: 0 0 145px;
  height: 29px;
  background: url("${BRAND_IMAGES.light}") center/contain no-repeat;
}
:root[data-theme='dark'] header h1::before {
  background-image: url("${BRAND_IMAGES.dark}");
}
.product-area {
  padding-inline-start: 16px;
  border-inline-start: 1px solid var(--border);
  font-size: 1.0625rem;
  color: var(--muted);
}
header[role=banner] p { margin-top: 12px; }
.header-controls, .diary-date-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.header-controls [role=group] {
  background: var(--raised);
  padding: 3px;
  gap: 0;
  border-radius: 999px;
}
.header-controls button { border-radius: 999px; }
.header-controls [role=group] button { border-color: transparent; }
.header-controls [role=group] button:not([aria-pressed=true]) { background: transparent; }
.diary-date-controls { gap: 8px; margin: 0 0 16px; }
nav a {
  display: flex;
  align-items: center;
  padding: 8px 14px;
  border-radius: 10px;
  text-decoration: none;
  color: var(--text);
  font-size: .95rem;
}
nav a:hover, nav a[aria-current=page] { background: var(--soft); color: var(--accent); }
[aria-labelledby=companion-login-heading] { overflow-wrap: anywhere; }
[aria-labelledby=companion-login-heading] dl {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr);
  align-items: baseline;
}
[aria-labelledby=companion-login-heading] form { max-width: none; }
@media screen and (min-width: 980px) {
  [aria-labelledby=companion-login-heading] {
    position: relative;
    padding-inline-end: calc(38% + 24px);
  }
  [aria-labelledby=companion-login-heading]::after {
    content: "";
    position: absolute;
    inset: 0 0 0 auto;
    width: 38%;
    background: url("${BRAND_IMAGES.lake}") center/cover no-repeat;
    border-radius: 12px;
  }
}
@media screen and (min-width: 850px) {
  [data-testid=web-companion-root], main[data-testid=admin-web-root]:has(nav) {
    display: grid;
    grid-template-columns: 190px minmax(0, 1fr);
    column-gap: 28px;
    max-width: 1360px;
    margin: auto;
    padding: 28px clamp(24px, 4vw, 70px);
  }
  [data-testid=web-companion-root] > header, main[data-testid=admin-web-root] > header {
    grid-column: 1/-1;
  }
  [data-testid=web-companion-root] > nav, main[data-testid=admin-web-root] > nav {
    grid-column: 1;
    align-self: start;
    position: sticky;
    top: 18px;
    border-right: 1px solid var(--border);
    padding-right: 14px;
  }
  nav ul, nav [role=tablist] { flex-direction: column; align-items: stretch; border: 0; }
  nav li > button, nav [role=tab] {
    border-color: transparent;
    text-align: left;
    width: 100%;
    background: transparent;
  }
  nav button[aria-current=page], nav [role=tab][aria-selected=true] {
    background: var(--soft);
    color: var(--accent);
  }
  [data-testid=web-companion-root] > main, main[data-testid=admin-web-root] > [role=tabpanel] {
    min-width: 0;
    grid-column: 2;
  }
}
@media (max-width: 380px) {
  header h1 { gap: 12px; }
  header h1::before { flex-basis: 120px; height: 24px; }
  .product-area { font-size: .875rem; padding-inline-start: 12px; }
}
.diary-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 24px 0;
  padding: 0;
  background: transparent;
  border: 0;
}
.diary-metrics > div {
  border-radius: 14px;
  padding: 14px;
  background: var(--raised);
  overflow-wrap: anywhere;
}
.diary-metrics > div:first-child { background: var(--soft); color: var(--accent); }
.diary-metrics dt { color: var(--muted); text-transform: none; letter-spacing: 0; }
.diary-metrics dd { margin: 4px 0 0; font-size: clamp(18px, 2vw, 32px); line-height: 1.2; }
@media (max-width: 680px) { .diary-metrics { grid-template-columns: 1fr 1fr; } }
.reports-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 14px 0;
}
.reports-charts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: 14px;
  margin: 16px 0;
}
.reports-chart-card {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 14px 16px;
  background: var(--raised);
}
.reports-chart-card h3 { margin: 0 0 8px; font-size: .95rem; }
.reports-chart-card svg { display: block; width: 100%; height: auto; }
.reports-chart-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 6px;
  font-size: .875rem;
  color: var(--muted);
}
.program-routine-list { display: grid; gap: 6px; margin: 4px 0 8px; }
.program-routine-option { display: flex; align-items: center; gap: 8px; color: var(--text); }
.badge-active {
  display: inline-block;
  margin-inline-start: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--soft);
  color: var(--accent);
  font-size: .78rem;
}
@media print {
  :root, :root[data-theme='dark'] {
    ${tokens(palettes.light)}
    --bg: #ffffff;
    --surface: #ffffff;
    color-scheme: light;
  }
  html, body, main, [role=tabpanel] {
    background: #ffffff !important;
    color: ${palettes.light.text} !important;
    border: none;
  }
  header, nav, .skip-link, .header-controls { display: none !important; }
}
`;
