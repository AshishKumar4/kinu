const path = require('node:path');

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The part of Kinu the app uses, as scripts/bundle.ts builds it from shared/entry.ts.
config.resolver.resolveRequest = (context, name, platform) => (name === 'kinu'
  ? { type: 'sourceFile', filePath: path.join(__dirname, 'build/kinu.mjs') }
  : context.resolveRequest(context, name, platform));

module.exports = config;
