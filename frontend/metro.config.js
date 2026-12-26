// metro.config.js
const { getDefaultConfig } = require("expo/metro-config");
const path = require('path');
const { FileStore } = require('metro-cache');

const config = getDefaultConfig(__dirname);

// Use a stable on-disk store (shared across web/android)
const root = process.env.METRO_CACHE_ROOT || path.join(__dirname, '.metro-cache');
config.cacheStores = [
  new FileStore({ root: path.join(root, 'cache') }),
];


// // Exclude unnecessary directories from file watching
// config.watchFolders = [__dirname];
// config.resolver.blacklistRE = /(.*)\/(__tests__|android|ios|build|dist|.git|node_modules\/.*\/android|node_modules\/.*\/ios|node_modules\/.*\/windows|node_modules\/.*\/macos)(\/.*)?$/;

// // Alternative: use a more aggressive exclusion pattern
// config.resolver.blacklistRE = /node_modules\/.*\/(android|ios|windows|macos|__tests__|\.git|.*\.android\.js|.*\.ios\.js)$/;

// Reduce the number of workers to decrease resource usage
config.maxWorkers = 2;

// Samsung TV: run each module when it is first used, not all of them at launch; the TV's CPU
// needs over a second to run the whole bundle. The animation packages depend on their load
// order, so inside those nothing changes.
if (process.env.EXPO_PUBLIC_TIZEN) {
  const fs = require("fs");
  const blockList = {};
  const add = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((f) => {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) add(p);
    else if (/\.[jt]sx?$/.test(f.name)) blockList[p] = true;
  });
  ["react-native-worklets", "react-native-reanimated", "react-native-gesture-handler"].forEach((name) =>
    add(path.join(__dirname, "node_modules", name)));
  config.transformer.getTransformOptions = async () => ({
    transform: { experimentalImportSupport: false, inlineRequires: { blockList } },
  });
}

module.exports = config;
