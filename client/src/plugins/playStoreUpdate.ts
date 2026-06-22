import { Capacitor, registerPlugin } from '@capacitor/core';

export type PlayStoreUpdateInfo = {
  packageName: string;
  updateAvailability: number;
  updateAvailable: boolean;
  availableVersionCode: number;
  immediateUpdateAllowed: boolean;
  flexibleUpdateAllowed: boolean;
  updatePriority: number;
  clientVersionStalenessDays?: number;
};

type PlayStoreUpdatePlugin = {
  getUpdateInfo(): Promise<PlayStoreUpdateInfo>;
};

export const playStoreUpdatePlugin = Capacitor.getPlatform() === 'android'
  ? registerPlugin<PlayStoreUpdatePlugin>('PlayStoreUpdate')
  : null;
