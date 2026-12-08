const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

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
