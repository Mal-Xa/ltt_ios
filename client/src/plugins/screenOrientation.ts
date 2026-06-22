import { Capacitor, registerPlugin } from '@capacitor/core';

type WebOrientationApi = {
  lock?: (orientation: 'portrait' | 'landscape') => Promise<void>;
};

export interface ScreenOrientationPlugin {
  lockLandscape(): Promise<void>;
  lockPortrait(): Promise<void>;
  unlock(): Promise<void>;
}

async function lockBrowserOrientation(orientation: 'portrait' | 'landscape') {
  if (typeof screen === 'undefined') return;
  const orientationApi = screen.orientation as ScreenOrientation & WebOrientationApi;
  if (typeof orientationApi?.lock !== 'function') return;

  try {
    await orientationApi.lock(orientation);
  } catch {
    // Browsers can reject orientation lock when not fullscreen or unsupported.
  }
}

const WebScreenOrientation: ScreenOrientationPlugin = {
  lockLandscape: () => lockBrowserOrientation('landscape'),
  lockPortrait: () => lockBrowserOrientation('portrait'),
  unlock: async () => {
    // No-op: browsers generally do not expose an unlock API.
  },
};

export const ScreenOrientation: ScreenOrientationPlugin =
  Capacitor.getPlatform() === 'android' || Capacitor.getPlatform() === 'ios'
    ? registerPlugin<ScreenOrientationPlugin>('ScreenOrientation')
    : WebScreenOrientation;
