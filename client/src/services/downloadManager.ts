/**
 * downloadManager.ts
 *
 * Orchestrates the end-to-end secure download pipeline:
 *
 *   1. Request a short-lived download token from the server.
 *   2. Fetch the raw video bytes from the server download proxy.
 *   3. Encrypt the bytes with AES-256-GCM (device-bound key).
 *   4. Write the encrypted blob to private app storage using Capacitor
 *      Filesystem (DATA directory — other apps cannot read this).
 *   5. Persist the metadata record in the local video database.
 *
 * The raw (decrypted) video bytes are NEVER written to disk.
 * Decryption happens in memory at playback time only (see SecureVideoPlayer).
 *
 * Progress reporting
 * ──────────────────
 * Progress callbacks are called with a value in [0, 1].
 *   0.0 – 0.5  →  downloading from server
 *   0.5 – 0.9  →  encrypting
 *   0.9 – 1.0  →  writing to disk
 */

import { Capacitor } from '@capacitor/core';
import { auth } from '@/config/firebase';
import { api } from '@/services/api';
import {
  deriveVideoKey,
  encryptVideo,
  randomVideoFileName,
  getDeviceId,
} from './videoEncryption';
import { videoDB } from '@/db/videoDatabase';

/* ─── Types ──────────────────────────────────────────────────────────────── */

export type DownloadProgressCallback = (progress: number) => void;

export interface DownloadOptions {
  /** Assignment ID (course_videos doc ID) */
  id: string;
  /** Bunny video GUID */
  videoId: string;
  title: string;
  playbackUrl: string;
  userId: string;
  downloadUrl?: string;
  onProgress?: DownloadProgressCallback;
}

/* ─── Filesystem backend abstraction ────────────────────────────────────── */

/** Directory key used for Capacitor Filesystem (private app data). */
const FS_DIR = 'DATA'; // Maps to Context.getFilesDir() on Android

async function writeFile(
  fileName: string,
  base64Data: string,
): Promise<{ path: string }> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const result = await Filesystem.writeFile({
        path:      `lms_videos/${fileName}`,
        data:      base64Data,
        directory: Directory.Data,
        recursive: true,
      });
      return { path: result.uri ?? `lms_videos/${fileName}` };
    } catch (err) {
      console.error('[DownloadManager] Filesystem.writeFile failed:', err);
      throw err;
    }
  }

  // Web fallback: store in IndexedDB via a base64 string
  await webIDBWrite(fileName, base64Data);
  return { path: `idb://lms_videos/${fileName}` };
}

async function deleteFile(localPath: string, localFile: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      await Filesystem.deleteFile({
        path:      `lms_videos/${localFile}`,
        directory: Directory.Data,
      });
      return;
    } catch {
      // File may already be gone — ignore
    }
  }
  // Web fallback
  await webIDBDelete(localFile);
}

export async function readFile(localPath: string, localFile: string): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const result = await Filesystem.readFile({
      path:      `lms_videos/${localFile}`,
      directory: Directory.Data,
    });
    return result.data as string;
  }
  return webIDBRead(localFile);
}

/* ─── IndexedDB helpers (web fallback only) ─────────────────────────────── */

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('lms_video_store', 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore('files', { keyPath: 'name' });
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

async function webIDBWrite(name: string, data: string): Promise<void> {
  const db   = await openIDB();
  const tx   = db.transaction('files', 'readwrite');
  tx.objectStore('files').put({ name, data });
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror    = () => reject(tx.error);
  });
}

async function webIDBRead(name: string): Promise<string> {
  const db  = await openIDB();
  const tx  = db.transaction('files', 'readonly');
  const req = tx.objectStore('files').get(name);
  return new Promise((resolve, reject) => {
    req.onsuccess = () => {
      if (req.result) resolve(req.result.data as string);
      else reject(new Error('File not found in IDB'));
    };
    req.onerror = () => reject(req.error);
  });
}

async function webIDBDelete(name: string): Promise<void> {
  const db  = await openIDB();
  const tx  = db.transaction('files', 'readwrite');
  tx.objectStore('files').delete(name);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror    = () => reject(tx.error);
  });
}

/* ─── Core download function ─────────────────────────────────────────────── */

/**
 * Downloads, encrypts and stores a video.
 * Throws on any error; caller should catch and handle UI state.
 */
export async function downloadAndEncryptVideo(
  options: DownloadOptions,
): Promise<void> {
  const { id, videoId, title, playbackUrl, userId, downloadUrl, onProgress } = options;

  const notify = (p: number) => onProgress?.(Math.min(1, Math.max(0, p)));

  // ── Step 0: Ensure DB record exists ────────────────────────────────────
  await videoDB.upsert({ id, videoId, title, remoteUrl: playbackUrl });

  // ── Step 1: Get a fresh auth token and resolve a direct media URL ───────
  // Pass `true` to force-refresh — cached tokens can be expired on Android
  // especially after the app has been backgrounded or the device was offline.
  const token = await auth.currentUser?.getIdToken(true);
  if (!token) throw new Error('Not authenticated');
  const resolvedDownloadUrl = downloadUrl || (await api.getVideoDownloadUrl(videoId)).downloadUrl;

  // ── Step 2: Fetch the actual media file/stream ──────────────────────────
  console.log(`[DownloadManager] Starting direct Bunny download for videoId=${videoId}`);
  console.log(`[DownloadManager] Resolved media URL: ${resolvedDownloadUrl}`);
  const resp = await fetch(resolvedDownloadUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!resp.ok) {
    const msg = `Download failed with HTTP ${resp.status}`;
    console.error(`[DownloadManager] Server error ${resp.status}: ${msg}`);
    throw new Error(msg);
  }

  console.log(`[DownloadManager] Media response OK, Content-Length=${resp.headers.get('Content-Length')}`);

  // Stream with progress
  const contentLength = Number(resp.headers.get('Content-Length') ?? '0');
  let received = 0;
  const chunks: Uint8Array[] = [];

  if (resp.body && contentLength > 0) {
    const reader = resp.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      notify((received / contentLength) * 0.5); // 0 – 50 %
    }
  } else {
    // Fallback: read whole body at once (no progress)
    const buf = await resp.arrayBuffer();
    chunks.push(new Uint8Array(buf));
    notify(0.5);
  }

  // Reassemble
  const totalBytes = chunks.reduce((s, c) => s + c.length, 0);
  const plaintext = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) { plaintext.set(chunk, offset); offset += chunk.length; }

  notify(0.5); // Download complete

  // ── Step 3: Derive device-bound key ────────────────────────────────────
  const deviceId = await getDeviceId();
  const key      = await deriveVideoKey(userId, deviceId);

  // ── Step 4: Encrypt ─────────────────────────────────────────────────────
  notify(0.55);
  const { data: encryptedBase64 } = await encryptVideo(plaintext.buffer, key);
  notify(0.9); // Encryption complete

  // ── Step 5: Write to private storage ───────────────────────────────────
  const fileName = randomVideoFileName();
  const { path } = await writeFile(fileName, encryptedBase64);

  notify(0.98);

  // ── Step 6: Update local database ──────────────────────────────────────
  await videoDB.markDownloaded(
    id,
    path,
    fileName,
    encryptedBase64.length, // approximate stored size
  );

  notify(1.0);
}

/* ─── Delete downloaded video ─────────────────────────────────────────────── */

/**
 * Deletes the encrypted local file and clears the DB record.
 */
export async function deleteDownloadedVideo(id: string): Promise<void> {
  const record = await videoDB.get(id);
  if (!record || !record.localFile) return;

  await deleteFile(record.localPath ?? '', record.localFile);
  await videoDB.clearDownload(id);
}
