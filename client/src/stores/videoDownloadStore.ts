/**
 * videoDownloadStore.ts
 *
 * Zustand store that tracks every video's download state in memory.
 *
 * State per video (keyed by assignment ID)
 * ────────────────────────────────────────
 *  'idle'        — not downloaded, no activity
 *  'downloading' — actively downloading / encrypting
 *  'downloaded'  — encrypted file exists on device
 *  'error'       — last download attempt failed
 *
 * On app start the store is hydrated from the local video database so the
 * UI immediately reflects which videos are already offline-available.
 */

import { create } from 'zustand';
import { Capacitor } from '@capacitor/core';
import { auth } from '@/config/firebase';
import { videoDB, type VideoRecord } from '@/db/videoDatabase';
import { api } from '@/services/api';
import {
  downloadAndEncryptVideo,
  deleteDownloadedVideo,
} from '@/services/downloadManager';
import {
  isNativeOfflineVideoAvailable,
  offlineVideoPlugin,
  type OfflineSnapshot,
  type SyncCollectionInput,
} from '@/plugins/offlineVideo';

/* ─── Types ──────────────────────────────────────────────────────────────── */

export type DownloadStatus = 'idle' | 'downloading' | 'downloaded' | 'error';

export interface VideoDownloadState {
  status:   DownloadStatus;
  progress: number;          // 0 – 1 during download
  error:    string | null;
  record:   VideoRecord | null;
}

interface VideoDownloadStoreState {
  /** Map from assignment ID → per-video state */
  videos: Record<string, VideoDownloadState>;

  /** Load DB records into memory. Call once after fetching the video list. */
  hydrate: (
    courseVideos: Array<{
      id: string;
      videoId: string;
      title: string;
      playbackUrl: string;
    }>,
  ) => Promise<void>;

  syncNativeCollections: (collections: SyncCollectionInput[]) => Promise<void>;

  refreshNativeSnapshot: () => Promise<void>;

  /** Start downloading a video. */
  startDownload: (opts: {
    id:         string;
    videoId:    string;
    title:      string;
    playbackUrl: string;
    userId:     string;
    collectionId?: string;
    thumbnailUrl?: string;
  }) => Promise<void>;

  /** Delete the encrypted local copy. */
  deleteDownload: (id: string) => Promise<void>;

  /** Returns the current state for a given video ID. */
  getState: (id: string) => VideoDownloadState;
}

/* ─── Default per-video state ────────────────────────────────────────────── */

const DEFAULT_STATE: VideoDownloadState = {
  status:   'idle',
  progress: 0,
  error:    null,
  record:   null,
};

let nativeListenerRegistered = false;

function buildStateFromSnapshot(snapshot: OfflineSnapshot): Record<string, VideoDownloadState> {
  const videos: Record<string, VideoDownloadState> = {};
  for (const collection of snapshot.collections ?? []) {
    for (const item of collection.videos ?? []) {
      const status =
        item.downloaded || item.status === 'completed' ? 'downloaded'
        : item.status === 'downloading' || item.status === 'queued' ? 'downloading'
        : item.status === 'failed' ? 'error'
        : item.status === 'paused' ? 'idle'
        : 'idle';
      videos[item.assignmentId] = {
        status,
        progress: collection.progress ?? 0,
        error: status === 'error' ? 'Download failed' : null,
        record: {
          id: item.assignmentId,
          videoId: item.videoId,
          title: item.title,
          remoteUrl: item.playbackUrl,
          downloaded: !!item.downloaded,
          localPath: item.filePath ?? null,
          localFile: item.fileName ?? null,
          encryptedAt: null,
          fileSize: item.fileSize ?? 0,
        },
      };
    }
  }
  return videos;
}

/* ─── Store ──────────────────────────────────────────────────────────────── */

export const useVideoDownloadStore = create<VideoDownloadStoreState>(
  (set, get) => ({
    videos: {},

    syncNativeCollections: async (collections) => {
      if (!isNativeOfflineVideoAvailable() || !offlineVideoPlugin) return;
      const result = await offlineVideoPlugin.syncCollections({ collections });
      set({ videos: buildStateFromSnapshot(result.snapshot) });
    },

    refreshNativeSnapshot: async () => {
      if (!isNativeOfflineVideoAvailable() || !offlineVideoPlugin) return;
      const result = await offlineVideoPlugin.getSnapshot();
      set({ videos: buildStateFromSnapshot(result.snapshot) });
    },

    // ── hydrate ─────────────────────────────────────────────────────────────
    hydrate: async (courseVideos) => {
      if (isNativeOfflineVideoAvailable() && offlineVideoPlugin) {
        if (!nativeListenerRegistered) {
          nativeListenerRegistered = true;
          await offlineVideoPlugin.addListener('snapshotChanged', (event) => {
            const snapshot = event.snapshot ?? { collections: event.collections ?? [] };
            set({ videos: buildStateFromSnapshot(snapshot) });
          });
        }
        const result = await offlineVideoPlugin.getSnapshot();
        const nativeVideos = buildStateFromSnapshot(result.snapshot);
        for (const courseVideo of courseVideos) {
          nativeVideos[courseVideo.id] = nativeVideos[courseVideo.id] ?? {
            ...DEFAULT_STATE,
            record: {
              id: courseVideo.id,
              videoId: courseVideo.videoId,
              title: courseVideo.title,
              remoteUrl: courseVideo.playbackUrl,
              downloaded: false,
              localPath: null,
              localFile: null,
              encryptedAt: null,
              fileSize: 0,
            },
          };
        }
        set({ videos: nativeVideos });
        return;
      }

      // 1. Sync metadata records into DB (won't overwrite existing download state)
      await videoDB.syncFromCourseVideos(courseVideos);

      // 2. Read all records and build in-memory state
      const records = await videoDB.getAll();
      const videos: Record<string, VideoDownloadState> = {};

      for (const rec of records) {
        videos[rec.id] = {
          status:   rec.downloaded ? 'downloaded' : 'idle',
          progress: rec.downloaded ? 1 : 0,
          error:    null,
          record:   rec,
        };
      }

      set({ videos });
    },

    // ── startDownload ────────────────────────────────────────────────────────
    startDownload: async ({ id, videoId, title, playbackUrl, userId, collectionId, thumbnailUrl }) => {
      // Guard: don't re-download
      const current = get().videos[id];
      if (current?.status === 'downloading') return;
      if (current?.status === 'downloaded') return;

      if (Capacitor.getPlatform() === 'android' && offlineVideoPlugin) {
        const token = await auth.currentUser?.getIdToken(true);
        if (!token) return;
        const nativeCollectionId = collectionId ?? 'default';
        const { downloadUrl } = await api.getVideoDownloadUrl(videoId);
        console.log(`[VideoDownloadStore] Queueing direct download for videoId=${videoId}: ${downloadUrl}`);
        set(state => ({
          videos: {
            ...state.videos,
            [id]: { status: 'downloading', progress: 0, error: null, record: current?.record ?? null },
          },
        }));
        await offlineVideoPlugin.enqueueVideoDownload({
          video: {
            assignmentId: id,
            collectionId: nativeCollectionId,
            videoId,
            title,
            playbackUrl,
            thumbnailUrl,
            downloadUrl,
            authToken: token,
          },
        });
        await get().refreshNativeSnapshot();
        return;
      }

      // Set to downloading immediately
      set(state => ({
        videos: {
          ...state.videos,
          [id]: { status: 'downloading', progress: 0, error: null, record: current?.record ?? null },
        },
      }));

      try {
        await downloadAndEncryptVideo({
          id,
          videoId,
          title,
          playbackUrl,
          userId,
          downloadUrl: (await api.getVideoDownloadUrl(videoId)).downloadUrl,
          onProgress: (p) => {
            set(state => ({
              videos: {
                ...state.videos,
                [id]: { ...state.videos[id], progress: p },
              },
            }));
          },
        });

        // Reload record from DB
        const record = await videoDB.get(id);
        set(state => ({
          videos: {
            ...state.videos,
            [id]: { status: 'downloaded', progress: 1, error: null, record },
          },
        }));
      } catch (err) {
        const msg = (err as Error).message ?? 'Download failed';
        console.error(`[VideoDownloadStore] Download failed for id=${id}:`, msg);
        set(state => ({
          videos: {
            ...state.videos,
            [id]: { status: 'error', progress: 0, error: msg, record: current?.record ?? null },
          },
        }));
      }
    },

    // ── deleteDownload ───────────────────────────────────────────────────────
    deleteDownload: async (id) => {
      if (Capacitor.getPlatform() === 'android' && offlineVideoPlugin) {
        await offlineVideoPlugin.removeDownload({ assignmentId: id });
        await get().refreshNativeSnapshot();
        return;
      }
      await deleteDownloadedVideo(id);
      set(state => ({
        videos: {
          ...state.videos,
          [id]: { status: 'idle', progress: 0, error: null, record: null },
        },
      }));
    },

    // ── getState ─────────────────────────────────────────────────────────────
    getState: (id) => get().videos[id] ?? DEFAULT_STATE,
  }),
);
