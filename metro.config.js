const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

/**
 * Am PC (Browser) gibt es die iPhone-Module nicht. Dort stehen gleichnamige Ersatzmodule in src/web/shims,
 * damit die Seiten der App unverändert laufen. Auf dem iPhone ändert sich dadurch nichts.
 */
const shim = (name) => path.join(__dirname, 'src/web/shims', name);
const WEB = {
  '@maplibre/maplibre-react-native': shim('maplibre.tsx'),
  'expo-sqlite': shim('sqlite.ts'),
  'expo-file-system': shim('fileSystem.ts'),
  'expo-sharing': shim('sharing.ts'),
  'expo-document-picker': shim('documentPicker.ts'),
  'react-native-view-shot': shim('viewShot.ts'),
};

const base = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && WEB[moduleName]) return { type: 'sourceFile', filePath: WEB[moduleName] };
  return (base ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
