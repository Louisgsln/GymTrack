import { stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(scriptDir, '..');
const entryPath = resolve(projectRoot, 'web', 'browser.tsx');
const outDir = resolve(projectRoot, 'web', 'dist');
const outFile = resolve(outDir, 'gymtrack.js');

export async function buildWebAssets() {
  await build({
    configFile: false,
    root: projectRoot,
    mode: 'production',
    oxc: { jsx: { development: false } },
    publicDir: false,
    logLevel: 'error',
    build: {
      outDir,
      emptyOutDir: true,
      lib: {
        entry: entryPath,
        formats: ['iife'],
        name: 'GymTrackBrowser',
        fileName: () => 'gymtrack.js',
      },
      minify: true,
    },
    define: { 'process.env.NODE_ENV': '"production"' },
  });

  const info = await stat(outFile);
  return { outFile, bytes: info.size };
}

function isExecutedDirectly() {
  const entry = process.argv[1] ?? '';
  return /(?:^|[\\/])build-web\.mjs$/.test(entry);
}

if (isExecutedDirectly()) {
  buildWebAssets()
    .then(({ outFile: builtPath, bytes }) => {
      const kb = (bytes / 1024).toFixed(1);
      console.log(`[build:web] Built ${builtPath} (${kb} KB)`);
    })
    .catch((error) => {
      console.error('[build:web] Build failed:', error);
      process.exit(1);
    });
}
