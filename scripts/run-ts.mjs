import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

async function main() {
  const [, , entryArg, ...entryArgs] = process.argv;

  if (!entryArg) {
    console.error('Usage: node scripts/run-ts.mjs <entry-file.ts> [...args]');
    process.exit(1);
  }

  const projectRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
  );
  const cwdCandidate = path.resolve(process.cwd(), entryArg);
  const rootCandidate = path.resolve(projectRoot, entryArg);
  const entryPath = existsSync(cwdCandidate) ? cwdCandidate : rootCandidate;

  if (!existsSync(entryPath)) {
    console.error(`[run-ts] Entry file not found: ${entryArg}`);
    process.exit(1);
  }

  const relativeToRoot = path.relative(projectRoot, entryPath);
  const moduleId =
    !relativeToRoot.startsWith('..') && !path.isAbsolute(relativeToRoot)
      ? `/${relativeToRoot.replace(/\\/g, '/')}`
      : `/@fs/${entryPath.replace(/\\/g, '/')}`;

  const vite = await createServer({
    configFile: false,
    root: projectRoot,
    appType: 'custom',
    logLevel: 'error',
    server: {
      middlewareMode: true,
      watch: null,
      ws: false,
    },
    optimizeDeps: {
      noDiscovery: true,
    },
  });

  let mod;
  try {
    mod = await vite.ssrLoadModule(moduleId);
  } finally {
    await vite.close();
  }

  if (typeof mod.runCli === 'function') {
    await mod.runCli(entryArgs);
  }
}

main().catch((error) => {
  console.error('[run-ts] Execution failed:', error);
  process.exit(1);
});
