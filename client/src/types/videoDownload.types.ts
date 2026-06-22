/**
 * videoDownload.types.ts
 *
 * Type definitions for the secure video download system.
 * Import these into src/types/index.ts or use directly.
 */

/**
 * The core record type persisted in the local video database.
 * Tracks whether a video has been downloaded and encrypted on this device.
 */
export interface VideoDownloadRecord {
  /** course_videos assignment ID — primary key in the local DB */
  id: string;
  /** Bunny video GUID */
  videoId: string;
  /** Human-readable title */
  title: string;
  /** Remote CDN streaming URL (fallback for online play) */
  remoteUrl: string;
  /**
   * false  → not downloaded; show ⬇ download button
   * true   → encrypted file present; show ✓ downloaded badge
   */
  downloaded: boolean;
  /**
   * Absolute path to the directory in Capacitor Filesystem DATA where the
   * encrypted file lives. null when downloaded = false.
   */
  localPath: string | null;
  /**
   * Obfuscated filename (no .mp4 extension).
   * Examples: "a83f92.cache", "91bc21.bin"
   * null when downloaded = false.
   */
  localFile: string | null;
  /** ISO timestamp of when the file was encrypted and saved. */
  encryptedAt: string | null;
  /** Approximate size of the encrypted file in bytes. */
  fileSize: number;
}

/** In-memory status for the download UI. */
export type VideoDownloadStatus = 'idle' | 'downloading' | 'downloaded' | 'error';
