import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const moduleDir = dirname(fileURLToPath(import.meta.url));
export const BROWSER_BUNDLE_PATH = resolve(moduleDir, 'dist', 'gymtrack.js');
const BROWSER_ENTRY_PATH = resolve(moduleDir, 'browser.tsx');
export const BRAND_IMAGES = {
  icon: '/assets/cime-icon.png',
  dark: '/assets/cime-horizontal.png',
  light: '/assets/cime-horizontal-light.png',
  lake: '/assets/cime-lake.png',
} as const;
export const FAVICON_LINK = `<link rel="icon" type="image/png" href="${BRAND_IMAGES.icon}" />`;

export function getBrandImagePath(pathname: string): string | undefined {
  const image = Object.values(BRAND_IMAGES).find((url) => url === pathname);
  if (!image) return undefined;
  return resolve(
    moduleDir,
    '..',
    'assets',
    'images',
    image.slice('/assets/'.length),
  );
}

let pending: Promise<string> | undefined;

export function resetBrowserScriptCache(): void {
  pending = undefined;
}

export interface BrowserScriptOptions {
  bundlePath?: string;
  nodeEnv?: string;
}

async function loadBrowserScript(
  options: BrowserScriptOptions = {},
): Promise<string> {
  const bundlePath = options.bundlePath ?? BROWSER_BUNDLE_PATH;
  if (existsSync(bundlePath)) {
    return readFile(bundlePath, 'utf8');
  }

  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV;
  if (nodeEnv === 'production') {
    throw new Error(
      `WEB_BUNDLE_MISSING: Pre-built web bundle not found at ${bundlePath}. Run "npm run build:web" before starting in production.`,
    );
  }

  const { build } = await import('vite');
  const output = await build({
    configFile: false,
    mode: 'production',
    oxc: { jsx: { development: false } },
    publicDir: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: {
        entry: BROWSER_ENTRY_PATH,
        formats: ['iife'],
        name: 'GymTrackBrowser',
      },
      minify: true,
    },
    define: { 'process.env.NODE_ENV': '"production"' },
  });

  const bundle = Array.isArray(output) ? output[0] : output;
  if (!bundle || !('output' in bundle)) {
    throw new Error('Missing web bundle');
  }
  const script = bundle.output.find((item) => item.type === 'chunk');
  if (!script || script.type !== 'chunk') {
    throw new Error('Missing web script');
  }
  return script.code;
}

export function getBrowserScript(
  options?: BrowserScriptOptions,
): Promise<string> {
  if (options) {
    return loadBrowserScript(options);
  }
  pending ??= loadBrowserScript().catch((error) => {
    pending = undefined;
    throw error;
  });
  return pending;
}
