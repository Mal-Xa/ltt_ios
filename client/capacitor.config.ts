import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.sisepsolutions.lushaitutorial',
  appName: 'Lushai Tutorial',
  webDir: 'dist',
  server: {
    // Avoid exposing the default "capacitor://localhost" scheme in iOS media
    // fullscreen UI (it leaks the bundle's internal scheme to the user).
    iosScheme: 'lushai',
    hostname: 'app',
    // Required for WKWebView to allow external iframe/media navigation to the
    // Bunny CDN endpoints used for video streaming and thumbnails.
    allowNavigation: [
      '*.mediadelivery.net',
      '*.b-cdn.net',
      'video.bunnycdn.com',
      'iframe.mediadelivery.net',
    ],
  },
};

export default config;
