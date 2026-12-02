// Dynamic layer over app.json (Expo passes app.json in as `config`).
//
// Release builds block plain-HTTP requests by default on both platforms;
// Expo Go doesn't, which is why "works in Expo Go, silently fails in the
// APK/IPA" happens. Plain HTTP is allowed only when the API URL the build is
// bundled with is http://, and only as narrowly as each platform allows — an
// https:// backend keeps the secure defaults.
//
// - Android: `usesCleartextTraffic` via expo-build-properties (app-wide; Android
//   has no per-host switch without a network security config).
// - iOS: an App Transport Security exception for that one host
//   (NSExceptionDomains; iOS 17+ accepts IP addresses there) plus
//   NSAllowsLocalNetworking, which covers LAN IPs on iOS 15/16 and lets a dev
//   client reach Metro. NSAllowsArbitraryLoads stays false.
//
// Keep DEFAULT_API_URL in sync with src/config.ts (config files can't import TS).
const DEFAULT_API_URL = 'http://192.168.0.117:8000';

function iosTransportSecurity(apiUrl) {
  let host;
  try {
    host = new URL(apiUrl).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return null;
  }
  if (!host) return null;
  return {
    NSAllowsArbitraryLoads: false,
    NSAllowsLocalNetworking: true,
    NSExceptionDomains: {
      [host]: { NSExceptionAllowsInsecureHTTPLoads: true },
    },
  };
}

module.exports = ({ config }) => {
  const apiUrl = (process.env.EXPO_PUBLIC_API_URL || '').trim() || DEFAULT_API_URL;
  const cleartext = apiUrl.startsWith('http://');
  const ats = cleartext ? iosTransportSecurity(apiUrl) : null;

  return {
    ...config,
    ios: {
      ...config.ios,
      infoPlist: {
        ...config.ios?.infoPlist,
        ...(ats ? { NSAppTransportSecurity: ats } : {}),
      },
    },
    plugins: [
      ...(config.plugins ?? []),
      ['expo-build-properties', { android: { usesCleartextTraffic: cleartext } }],
    ],
  };
};
