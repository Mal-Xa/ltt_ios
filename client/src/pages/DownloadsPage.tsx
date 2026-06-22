import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Pause, Play, RefreshCcw, Shield, Trash2, WifiOff } from 'lucide-react';
import { auth } from '@/config/firebase';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import {
  isNativeOfflineVideoAvailable,
  offlineVideoPlugin,
  type OfflineCollection,
  type OfflineSnapshot,
  type OfflineVideoItem,
  type SyncCollectionInput,
} from '@/plugins/offlineVideo';

const statusLabel: Record<string, string> = {
  queued: 'Queued',
  downloading: 'डाउनलोड हो रहा है',
  paused: 'Paused',
  completed: 'पूरा हुआ',
  failed: 'Failed',
  synced: 'Synced',
};

function buildCollections(videos: Array<{ id: string; videoId: string; title: string; playbackUrl: string; thumbnailUrl: string; batchId: string; subjectName?: string; virtualCollectionName?: string }>): SyncCollectionInput[] {
  return Object.values(videos.reduce<Record<string, SyncCollectionInput>>((acc, video) => {
    const key = video.virtualCollectionName || video.subjectName || video.batchId || 'general';
    acc[key] = acc[key] ?? { id: key, name: key, totalVideos: 0, videos: [] };
    acc[key].videos.push({
      assignmentId: video.id,
      videoId: video.videoId || video.id,
      title: video.title,
      playbackUrl: video.playbackUrl,
      thumbnailUrl: video.thumbnailUrl,
    });
    acc[key].totalVideos = acc[key].videos.length;
    return acc;
  }, {}));
}

export default function DownloadsPage() {
  const { user } = useAuthStore();
  const [snapshot, setSnapshot] = useState<OfflineSnapshot>({ collections: [] });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [rootStatus, setRootStatus] = useState<{ isProbablyRooted: boolean; mode: string; message: string } | null>(null);

  const refreshSnapshot = useCallback(async () => {
    if (!offlineVideoPlugin) return;
    const result = await offlineVideoPlugin.getSnapshot();
    setSnapshot(result.snapshot);
  }, []);

  const syncFromBackend = useCallback(async () => {
    if (!offlineVideoPlugin || !isNativeOfflineVideoAvailable()) return;
    setSyncing(true);
    try {
      const videos = await api.getCourseVideos() as Array<{
        id: string; videoId: string; title: string; playbackUrl: string; thumbnailUrl: string; batchId: string; subjectName?: string; virtualCollectionName?: string;
      }>;
      const collections = buildCollections(videos);
      const result = await offlineVideoPlugin.syncCollections({ collections });
      setSnapshot(result.snapshot);
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (!isNativeOfflineVideoAvailable() || !offlineVideoPlugin) {
      setLoading(false);
      return;
    }

    let handle: { remove: () => Promise<void> } | null = null;
    (async () => {
      await syncFromBackend();
      const root = await offlineVideoPlugin.getRootStatus();
      setRootStatus(root.rootStatus);
      handle = await offlineVideoPlugin.addListener('snapshotChanged', (event) => {
        setSnapshot(event.snapshot ?? { collections: event.collections ?? [] });
      });
      setLoading(false);
    })();

    return () => {
      handle?.remove().catch(() => {});
    };
  }, [syncFromBackend]);

  const totals = useMemo(() => {
    const collections = snapshot.collections ?? [];
    return collections.reduce((acc, collection) => {
      acc.collections += 1;
      acc.videos += collection.totalVideos ?? 0;
      acc.completed += collection.downloadedVideos ?? 0;
      return acc;
    }, { collections: 0, videos: 0, completed: 0 });
  }, [snapshot]);

  const buildQueueVideo = useCallback(async (item: OfflineVideoItem) => {
    const authToken = await auth.currentUser?.getIdToken(true);
    if (!authToken) throw new Error('No auth token');
    const { downloadUrl } = await api.getVideoDownloadUrl(item.videoId);
    console.log(`[DownloadsPage] Resolved direct download for videoId=${item.videoId}: ${downloadUrl}`);
    return {
      assignmentId: item.assignmentId,
      collectionId: item.collectionId,
      videoId: item.videoId,
      title: item.title,
      playbackUrl: item.playbackUrl,
      thumbnailUrl: item.thumbnailUrl,
      downloadUrl,
      authToken,
    };
  }, []);

  const pause = async (item: OfflineVideoItem) => {
    if (!offlineVideoPlugin) return;
    await offlineVideoPlugin.pauseDownload({ assignmentId: item.assignmentId });
    await refreshSnapshot();
  };

  const resume = async (item: OfflineVideoItem) => {
    if (!offlineVideoPlugin) return;
    await offlineVideoPlugin.resumeDownload({ video: await buildQueueVideo(item) });
  };

  const retry = async (item: OfflineVideoItem) => {
    if (!offlineVideoPlugin) return;
    await offlineVideoPlugin.retryDownload({ video: await buildQueueVideo(item) });
  };

  const remove = async (item: OfflineVideoItem) => {
    if (!offlineVideoPlugin) return;
    await offlineVideoPlugin.removeDownload({ assignmentId: item.assignmentId });
    await refreshSnapshot();
  };

  const playOffline = async (item: OfflineVideoItem) => {
    if (!offlineVideoPlugin) return;
    await offlineVideoPlugin.playOfflineVideo({ assignmentId: item.assignmentId });
  };

  const downloadItem = async (item: OfflineVideoItem) => {
    if (!offlineVideoPlugin) return;
    await offlineVideoPlugin.enqueueVideoDownload({ video: await buildQueueVideo(item) });
    await refreshSnapshot();
  };

  const downloadCollection = async (collection: OfflineCollection) => {
    if (!offlineVideoPlugin) return;
    const videos = await Promise.all(collection.videos.map(buildQueueVideo));
    await offlineVideoPlugin.enqueueCollectionDownload({
      collection: {
        id: collection.id,
        name: collection.name,
        videos,
      },
    });
    await refreshSnapshot();
  };

  if (!isNativeOfflineVideoAvailable()) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-foreground md:text-2xl">Downloads</h1>
        <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
          Native offline downloads are available in the Android app build. The web shell keeps the existing browser-based fallback.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-foreground md:text-2xl">Downloads</h1>
          <p className="text-sm text-muted-foreground">Encrypted offline collections powered by the Android download queue.</p>
        </div>
        <button
          onClick={syncFromBackend}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground transition hover:bg-muted disabled:opacity-60"
        >
          {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCcw className="h-4 w-4" />}
          Sync
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Collections</p>
          <p className="mt-2 text-2xl font-bold text-foreground">{totals.collections}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Videos tracked</p>
          <p className="mt-2 text-2xl font-bold text-foreground">{totals.videos}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">Offline ready</p>
          <p className="mt-2 text-2xl font-bold text-foreground">{totals.completed}</p>
        </div>
      </div>

      {rootStatus && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700">
          <Shield className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">{rootStatus.isProbablyRooted ? 'Potential root detected' : 'Device security check passed'}</p>
            <p>{rootStatus.message}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-border bg-card py-16">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : snapshot.collections.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No collections synced yet.
        </div>
      ) : (
        <div className="space-y-4">
          {snapshot.collections.map((collection: OfflineCollection) => (
            <section key={collection.id} className="rounded-2xl border border-border bg-card shadow-card">
              <div className="flex flex-col gap-3 border-b border-border px-5 py-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-foreground">{collection.name}</h2>
                  <p className="text-sm text-muted-foreground">
                    {collection.downloadedVideos}/{collection.totalVideos} ready offline
                  </p>
                </div>
                <div className="min-w-[180px]">
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.round((collection.progress ?? 0) * 100)}%` }} />
                  </div>
                  <p className="mt-2 text-xs font-medium text-muted-foreground">
                    {statusLabel[collection.status] || collection.status} • {Math.round((collection.progress ?? 0) * 100)}%
                  </p>
                </div>
                <div className="md:ml-4">
                  <button
                    onClick={() => downloadCollection(collection)}
                    disabled={collection.videos.length === 0 || collection.status === 'downloading'}
                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download Collection
                  </button>
                </div>
              </div>

              <div className="divide-y divide-border">
                {collection.videos.map((item) => (
                  <div key={item.assignmentId} className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{item.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {statusLabel[item.status] || item.status}
                        {item.downloaded ? ' • Encrypted local file available' : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!item.downloaded && (item.status === 'synced' || item.status === 'queued' || item.status === 'idle') && (
                        <button
                          onClick={() => downloadItem(item)}
                          className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </button>
                      )}
                      {item.downloaded && (
                        <button
                          onClick={() => playOffline(item)}
                          className="inline-flex items-center gap-2 rounded-lg bg-green-500/10 px-3 py-2 text-xs font-semibold text-green-600 transition hover:bg-green-500/20"
                        >
                          <WifiOff className="h-3.5 w-3.5" />
                          Play Offline
                        </button>
                      )}
                      {item.status === 'downloading' && (
                        <button
                          onClick={() => pause(item)}
                          className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
                        >
                          <Pause className="h-3.5 w-3.5" />
                          Pause
                        </button>
                      )}
                      {item.status === 'paused' && (
                        <button
                          onClick={() => resume(item)}
                          className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Resume
                        </button>
                      )}
                      {item.status === 'failed' && (
                        <button
                          onClick={() => retry(item)}
                          className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-muted"
                        >
                          <RefreshCcw className="h-3.5 w-3.5" />
                          Retry
                        </button>
                      )}
                      {(item.downloaded || item.status === 'failed' || item.status === 'paused') && (
                        <button
                          onClick={() => remove(item)}
                          className="inline-flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive transition hover:bg-destructive/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
