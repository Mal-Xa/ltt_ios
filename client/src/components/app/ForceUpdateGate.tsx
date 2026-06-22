import { useEffect, useState } from 'react';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Download, Loader2 } from 'lucide-react';
import { api } from '@/services/api';
import { playStoreUpdatePlugin, type PlayStoreUpdateInfo } from '@/plugins/playStoreUpdate';

type UpdateState =
  | { status: 'checking' }
  | { status: 'ready' }
  | {
      status: 'required';
      currentBuild: number;
      requiredBuild: number;
      updateUrl: string;
      updateMessage: string;
      latestVersion?: string;
      playStoreInfo?: PlayStoreUpdateInfo;
    };

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.soratechtip.lushaitutorial';
const UPDATE_MESSAGE = 'A newer build is available on the Play Store. Please update to continue.';

export function ForceUpdateGate() {
  const [state, setState] = useState<UpdateState>({ status: 'checking' });
  const [openingStore, setOpeningStore] = useState(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
      setState({ status: 'ready' });
      return;
    }

    let cancelled = false;

    const checkPlayStoreVersion = async () => {
      try {
        const [appInfo, appConfig, playStoreInfo] = await Promise.all([
          App.getInfo(),
          api.getAppConfig().catch(() => null),
          playStoreUpdatePlugin?.getUpdateInfo().catch(() => null) ?? Promise.resolve(null),
        ]);

        if (cancelled) return;

        const currentBuild = Number.parseInt(appInfo.build || '0', 10);
        const normalizedBuild = Number.isFinite(currentBuild) ? currentBuild : 0;
        const minBuild = Number.parseInt(String(appConfig?.android?.minBuild ?? '0'), 10);
        const normalizedMinBuild = Number.isFinite(minBuild) ? minBuild : 0;
        const updateUrl = appConfig?.android?.updateUrl || PLAY_STORE_URL;
        const updateMessage = appConfig?.android?.updateMessage || UPDATE_MESSAGE;
        const latestVersion = appConfig?.android?.latestVersion || '';

        if (normalizedMinBuild > normalizedBuild) {
          setState({
            status: 'required',
            currentBuild: normalizedBuild,
            requiredBuild: normalizedMinBuild,
            updateUrl,
            updateMessage,
            latestVersion,
            playStoreInfo: playStoreInfo ?? undefined,
          });
          return;
        }

        if (playStoreInfo?.updateAvailable && playStoreInfo.availableVersionCode > normalizedBuild) {
          setState({
            status: 'required',
            currentBuild: normalizedBuild,
            requiredBuild: playStoreInfo.availableVersionCode,
            updateUrl,
            updateMessage,
            latestVersion,
            playStoreInfo,
          });
          return;
        }

        setState({ status: 'ready' });
      } catch (error) {
        if (!cancelled) {
          console.warn('[ForceUpdateGate] Failed to check app version requirements', error);
          setState({ status: 'ready' });
        }
      }
    };

    void checkPlayStoreVersion();

    let resumeListener: { remove: () => Promise<void> } | null = null;
    void App.addListener('resume', () => {
      void checkPlayStoreVersion();
    }).then((listener) => {
      resumeListener = listener;
    }).catch(() => {});

    return () => {
      cancelled = true;
      if (resumeListener) {
        void resumeListener.remove();
      }
    };
  }, []);

  if (state.status === 'ready') return null;

  if (state.status === 'checking') {
    return (
      <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-background px-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm font-medium text-foreground">Checking app version…</p>
        </div>
      </div>
    );
  }

  const openStore = async () => {
    setOpeningStore(true);
    try {
      window.location.href = state.updateUrl;
    } finally {
      window.setTimeout(() => setOpeningStore(false), 1500);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(37,99,235,0.14),_transparent_38%),linear-gradient(180deg,#f8fafc_0%,#e2e8f0_100%)] px-6">
      <div className="w-full max-w-md rounded-[32px] border border-border/70 bg-card p-7 shadow-2xl">
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Download className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-foreground">Update required</h2>
            <p className="mt-2 text-sm text-muted-foreground">{state.updateMessage}</p>
          </div>
          <div className="rounded-2xl border border-border/70 bg-muted/30 px-4 py-3 text-sm text-foreground">
            <p>Installed build: {state.currentBuild}</p>
            <p>Required build: {state.requiredBuild}</p>
            {state.latestVersion ? <p>Latest version: {state.latestVersion}</p> : null}
            {state.playStoreInfo ? <p>Play Store build: {state.playStoreInfo.availableVersionCode}</p> : null}
            {state.playStoreInfo ? <p>Package: {state.playStoreInfo.packageName}</p> : null}
          </div>
          <button
            type="button"
            onClick={() => void openStore()}
            disabled={openingStore}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-95 disabled:opacity-60"
          >
            {openingStore ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {openingStore ? 'Opening Play Store…' : 'Update from Play Store'}
          </button>
        </div>
      </div>
    </div>
  );
}
