/**
 * privacyScreen.ts
 *
 * Thin wrapper around the native PrivacyScreen Capacitor plugin.
 *
 * WHY THIS EXISTS:
 * The `capacitor-privacy-screen` npm package uses `registerWebPlugin` which
 * was removed in Capacitor v4. Importing it causes a Vite/Rollup build error:
 *   "registerWebPlugin" is not exported by "@capacitor/core"
 *
 * This wrapper uses the modern `registerPlugin` API (Capacitor v4+) and
 * provides a safe no-op on web so the build always succeeds.
 *
 * USAGE:
 *   import { PrivacyScreen } from '@/plugins/privacyScreen';
 *   await PrivacyScreen.enable();
 *   await PrivacyScreen.disable();
 *
 * NATIVE SETUP (already handled by the original plugin on iOS/Android):
 *   The native layer must still have the plugin registered. If you were
 *   previously using `capacitor-privacy-screen`, its native code on
 *   iOS/Android continues to work — only the JS bridge changes.
 *   You can safely remove `capacitor-privacy-screen` from package.json.
 */

import { registerPlugin, Capacitor } from '@capacitor/core';

export interface PrivacyScreenPlugin {
  enable():  Promise<void>;
  disable(): Promise<void>;
}

/** No-op implementation used on web (screenshots are a browser concern). */
const WebPrivacyScreen: PrivacyScreenPlugin = {
  enable:  () => Promise.resolve(),
  disable: () => Promise.resolve(),
};

/**
 * On native platforms, `registerPlugin` bridges to the iOS/Android
 * implementation. On web it falls back to the no-op above so the
 * Vite build never tries to load the broken npm package.
 */
export const PrivacyScreen: PrivacyScreenPlugin = Capacitor.isNativePlatform()
  ? registerPlugin<PrivacyScreenPlugin>('PrivacyScreen')
  : WebPrivacyScreen;
