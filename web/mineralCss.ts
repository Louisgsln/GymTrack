import { palettes } from '../src/theme/colors';
import { webFontFaces } from '../src/theme/webTypography';
import { BRAND_MARK_URL } from './browser-assets';

function tokens(p: (typeof palettes)[keyof typeof palettes]) {
  return (
    '--bg:' +
    p.background +
    ';--surface:' +
    p.surface +
    ';--raised:' +
    p.raised +
    ';--text:' +
    p.text +
    ';--muted:' +
    p.muted +
    ';--border:' +
    p.border +
    ';--accent:' +
    p.accent +
    ';--accent-text:' +
    p.accentText +
    ';--danger:' +
    p.danger +
    ';--soft:' +
    p.soft +
    ';--danger-bg:color-mix(in srgb,var(--danger) 9%,var(--surface));--audit-bg:' +
    p.soft +
    ';'
  );
}
export const mineralCss =
  webFontFaces() +
  '\n:root{--font-ui:"Manrope",sans-serif;--font-value:var(--font-ui);' +
  tokens(palettes.light) +
  'color-scheme:light}:root[data-theme="dark"]{' +
  tokens(palettes.dark) +
  'color-scheme:dark}';
export const desktopLayout = [
  'body{font-family:var(--font-ui)} h1,h2,h3{letter-spacing:-.035em} h2{font-size:clamp(23px,3vw,34px)}',
  '.measurement,input[type=number],input[type=date],time{font-family:var(--font-value);font-variant-numeric:tabular-nums} button,[role=tab],nav a{min-height:44px} nav a{display:flex;align-items:center;padding:8px 14px;border-radius:8px;text-decoration:none;color:var(--text);font-weight:600} nav a:hover,nav a[aria-current=page]{background:var(--soft);color:var(--accent)} .header-controls{display:flex;flex-wrap:wrap;align-items:center;gap:10px} .diary-date-controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 16px}',
  'header[role=banner],main[data-testid=admin-web-root] > header{background:transparent;padding-inline:0;border:0;border-bottom:1px solid var(--border);border-radius:0}',
  `header h1::before{content:"";display:inline-block;width:1em;height:1em;vertical-align:-.14em;margin-inline-end:.22em;background:url("${BRAND_MARK_URL}") center/contain no-repeat}`,
  '@media(min-width:850px){[data-testid=web-companion-root],main[data-testid=admin-web-root]:has(nav){display:grid;grid-template-columns:190px minmax(0,1fr);column-gap:28px;max-width:1360px;margin:auto;padding:28px clamp(24px,4vw,70px)}[data-testid=web-companion-root]>header,main[data-testid=admin-web-root]>header{grid-column:1/-1}[data-testid=web-companion-root]>nav,main[data-testid=admin-web-root]>nav{grid-column:1;align-self:start;position:sticky;top:18px;border-right:1px solid var(--border);padding-right:14px}nav ul,nav [role=tablist]{flex-direction:column;align-items:stretch;border:0}nav li>button,nav [role=tab]{border-color:transparent;text-align:left;width:100%;background:transparent}nav button[aria-current=page],nav [aria-selected=true]{background:var(--soft);color:var(--accent)}[data-testid=web-companion-root]>main,main[data-testid=admin-web-root]>[role=tabpanel]{min-width:0;grid-column:2}}',
  '.diary-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:24px 0}.diary-metrics>div{border:1px solid var(--border);border-radius:12px;padding:14px;background:var(--bg)}.diary-metrics>div:first-child{background:var(--soft)}.diary-metrics dt{font-size:.82rem;font-weight:600;color:var(--muted)}.diary-metrics dd{margin:4px 0 0;font-weight:600;font-size:clamp(16px,1.6vw,24px)}label+select{margin-inline-start:.5rem}@media(max-width:650px){.diary-metrics{grid-template-columns:1fr 1fr}}',
  '@media print{body{background:white;color:#101E44}nav{display:none}}',
].join('\n');
