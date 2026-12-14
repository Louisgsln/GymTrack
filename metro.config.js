const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

// Expo Go cannot reliably load Metro lazy split chunks in --no-dev, --go, or
// --tunnel previews: any HMR disconnect or GraphNotFoundError over a tunnel
// causes Expo's async-require `registerBundleEntryPoints` to call `reload()`,
// trapping startup dynamic imports (such as `exerciseCatalog`) in an infinite
// black-screen reload loop. Ship a single unified graph in these modes.
if (
  process.argv.includes('--no-dev') ||
  process.argv.includes('--go') ||
  process.argv.includes('--tunnel')
) {
  process.env.EXPO_NO_METRO_LAZY = '1';
}

const projectRoot = __dirname;
const config = getDefaultConfig(projectRoot);

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const blockedDirs = ['Maquettes', 'artifacts', 'dist', 'web', 'supabase'];
const blockedPatterns = blockedDirs.flatMap((dir) => [
  new RegExp(`^${escapeRegex(path.join(projectRoot, dir))}(?:[\\\\/]|$)`),
  new RegExp(`^${escapeRegex(dir)}(?:[\\\\/]|$)`),
]);

const existingBlockList = config.resolver?.blockList;
const baseBlockList = Array.isArray(existingBlockList)
  ? existingBlockList
  : existingBlockList
    ? [existingBlockList]
    : [];

config.resolver = {
  ...config.resolver,
  blockList: [...baseBlockList, ...blockedPatterns],
};

module.exports = config;
