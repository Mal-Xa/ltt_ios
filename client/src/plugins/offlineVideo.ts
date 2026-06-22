import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type OfflineVideoItem = {
  assignmentId: string;
  collectionId: string;
  videoId: string;
  title: string;
  playbackUrl: string;
  thumbnailUrl?: string;
  status: string;
  downloaded: boolean;
  filePath?: string | null;
  fileName?: string | null;
  fileSize?: number;
  metaPath?: string | null;
  downloadUrl?: string | null;
  storageType?: 'file' | 'hls';
  segmentCount?: number;
};

export type OfflineCollection = {
  id: string;
  name: string;
  status: string;
  progress: number;
  totalVideos: number;
  downloadedVideos: number;
  videos: OfflineVideoItem[];
};

export type OfflineSnapshot = {
  collections: OfflineCollection[];
};

export type SyncCollectionInput = {
  id: string;
  name: string;
  totalVideos: number;
  videos: Array<{
    assignmentId: string;
    videoId: string;
    title: string;
    playbackUrl: string;
    thumbnailUrl?: string;
    expiry?: number;
    updatedAt?: number;
  }>;
};

export type QueueVideoInput = {
  assignmentId: string;
  collectionId: string;
  videoId: string;
  title: string;
  playbackUrl: string;
  thumbnailUrl?: string;
  downloadUrl: string;
  authToken: string;
};

export type QueueCollectionInput = {
  id: string;
  name: string;
  videos: QueueVideoInput[];
};

type OfflineVideoPlugin = {
  syncCollections(options: { collections: SyncCollectionInput[] }): Promise<{ snapshot: OfflineSnapshot }>;
  getSnapshot(): Promise<{ snapshot: OfflineSnapshot }>;
  enqueueVideoDownload(options: { video: QueueVideoInput }): Promise<{ snapshot: OfflineSnapshot }>;
  enqueueCollectionDownload(options: { collection: QueueCollectionInput }): Promise<{ snapshot: OfflineSnapshot }>;
  downloadVideo(options: { videoId: string; m3u8Url: string; title?: string }): Promise<{ snapshot: OfflineSnapshot }>;
  getDownloadProgress(options: { videoId: string }): Promise<{ progress: { assignmentId: string; status: string; progress: number; downloaded: boolean } }>;
  getDownloadedVideos(): Promise<{ videos: OfflineVideoItem[] }>;
  pauseDownload(options: { assignmentId: string }): Promise<void>;
  resumeDownload(options: { video: QueueVideoInput }): Promise<void>;
  retryDownload(options: { video: QueueVideoInput }): Promise<void>;
  removeDownload(options: { assignmentId: string }): Promise<void>;
  playOfflineVideo(options: { assignmentId: string }): Promise<void>;
  getRootStatus(): Promise<{ rootStatus: { isProbablyRooted: boolean; mode: string; message: string } }>;
  addListener(eventName: 'snapshotChanged', listenerFunc: (event: { collections?: OfflineCollection[]; snapshot?: OfflineSnapshot }) => void): Promise<PluginListenerHandle>;
  addListener(eventName: 'progressChanged', listenerFunc: (event: { assignmentId: string; videoId: string; progress: number; status: string; bytesDownloaded: number }) => void): Promise<PluginListenerHandle>;
  addListener(eventName: 'downloadCompleted', listenerFunc: (event: { assignmentId: string; videoId: string; status: string }) => void): Promise<PluginListenerHandle>;
  addListener(eventName: 'downloadFailed', listenerFunc: (event: { assignmentId: string; videoId: string; status: string; error: string }) => void): Promise<PluginListenerHandle>;
};

export const offlineVideoPlugin = Capacitor.isNativePlatform()
  ? registerPlugin<OfflineVideoPlugin>('OfflineVideo')
  : null;

export const isNativeOfflineVideoAvailable = () => Capacitor.getPlatform() === 'android' && !!offlineVideoPlugin;
