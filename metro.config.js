const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

// Expo Go has no production origin for loading relative chunks in --no-dev
// previews. Ship the whole graph, including account and recovery modules.
if (process.argv.includes('--no-dev')) {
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
