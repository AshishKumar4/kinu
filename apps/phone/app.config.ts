import type { ExpoConfig } from 'expo/config';
import native from './native.json';

/** The installed shell: everything here, and every native module in package.json, changes only by an install from the Mac.
 *  What the app shows and does is JavaScript, which reaches the phone over the air (scripts/publish.ts). */
const config: ExpoConfig = {
  name: 'Kinu',
  slug: 'kinu',
  scheme: 'kinu',
  version: '1.0.0',
  runtimeVersion: native.runtime,
  orientation: 'default',
  userInterfaceStyle: 'automatic',
  backgroundColor: '#100F0E',
  icon: './assets/icon.png',
  ios: {
    bundleIdentifier: 'run.kinu.app',
    supportsTablet: true,
    icon: { light: './assets/icon-light.png', dark: './assets/icon.png', tinted: './assets/icon-tinted.png' },
    infoPlist: {
      CADisableMinimumFrameDurationOnPhone: true,
      ITSAppUsesNonExemptEncryption: false,
      NSMicrophoneUsageDescription: 'Kinu writes what you say into the message box. The sound stays on this iPhone.',
      NSSpeechRecognitionUsageDescription: 'Kinu writes what you say into the message box. The sound stays on this iPhone.',
      NSCameraUsageDescription: 'Kinu takes a photo to send with your message.',
      NSPhotoLibraryUsageDescription: 'Kinu sends the photos you pick with your message.',
      NSPhotoLibraryAddUsageDescription: 'Kinu saves a picture to your photos when you ask it to.',
      NSLocalNetworkUsageDescription: 'Kinu connects to a Kinu you host on your own network.',
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    },
  },
  web: { bundler: 'metro', output: 'single' },
  updates: {
    url: 'https://kinu.run/api/app/update',
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
    codeSigningCertificate: './assets/update-certificate.pem',
    codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' },
  },
  plugins: [
    ['expo-build-properties', { ios: { deploymentTarget: '18.0' } }],
    'expo-router',
    'expo-sqlite',
    'expo-secure-store',
    'expo-web-browser',
    'expo-background-task',
    ['expo-splash-screen', { image: './assets/splash.png', imageWidth: 96, backgroundColor: '#F9F9F8', dark: { image: './assets/splash.png', backgroundColor: '#100F0E' } }],
    ['expo-image-picker', { microphonePermission: false }],
    // Before expo-notifications: plugins change the project last to first.
    './plugins/without-push',
    'expo-notifications',
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
};

export default config;
