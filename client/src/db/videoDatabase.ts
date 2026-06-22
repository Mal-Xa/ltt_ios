/**
 * videoDatabase.ts
 *
 * Lightweight local database for tracking the download state of every video.
 *
 * Schema (per record)
 * ───────────────────
 * {
 *   id:          string   — course_videos assignment ID (primary key)
 *   videoId:     string   — Bunny video GUID
 *   title:       string
 *   remoteUrl:   string   — Bunny CDN streaming URL
 *   downloaded:  boolean
 *   localPath:   string | null   — path inside Capacitor DATA directory
 *   localFile:   string | null   — obfuscated filename, e.g. "a83f92.cache"
 *   encryptedAt: string | null   — ISO timestamp
 *   fileSize:    number          — encrypted file size in bytes
 * }
 *
 * Storage backend
 * ───────────────
 * • Native (Android / iOS) — @capacitor/preferences (private SQLite-backed KV)
 * • Web                    — localStorage (dev/testing only)
 *
 * All records are stored under a single JSON blob at key "lms_video_db" so
 * that we only need one read/write per operation.
 */

import { Capacitor } from '@capacitor/core';

/* ─── Types ──────────────────────────────────────────────────────────────── */

export interface VideoRecord {
  id:          string;
  videoId:     string;
  title:       string;
  remoteUrl:   string;
  downloaded:  boolean;
  localPath:   string | null;   // directory path (Capacitor Filesystem)
  localFile:   string | null;   // obfuscated filename
  encryptedAt: string | null;
  fileSize:    number;
}

export type VideoRecordMap = Record<string, VideoRecord>; // keyed by id

/* ─── Storage key ────────────────────────────────────────────────────────── */

const DB_KEY = 'lms_video_db';

/* ─── Backend abstraction ────────────────────────────────────────────────── */

async function storageGet(): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { Preferences } = await import('@capacitor/preferences');
      const result = await Preferences.get({ key: DB_KEY });
      return result.value;
    } catch {
      // Plugin not installed; fall through to localStorage
    }
  }
  return localStorage.getItem(DB_KEY);
}

async function storageSet(value: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { Preferences } = await import('@capacitor/preferences');
      await Preferences.set({ key: DB_KEY, value });
      return;
    } catch {
      // Fall through to localStorage
    }
  }
  localStorage.setItem(DB_KEY, value);
}

/* ─── Read / write helpers ───────────────────────────────────────────────── */

async function readAll(): Promise<VideoRecordMap> {
  try {
    const raw = await storageGet();
    if (raw) return JSON.parse(raw) as VideoRecordMap;
  } catch {
    // Corrupt storage — start fresh
  }
  return {};
}

async function writeAll(map: VideoRecordMap): Promise<void> {
  await storageSet(JSON.stringify(map));
}

/* ─── Public API ─────────────────────────────────────────────────────────── */

export const videoDB = {
  /** Retrieve all video records. */
  getAll: async (): Promise<VideoRecord[]> => {
    const map = await readAll();
    return Object.values(map);
  },

  /** Retrieve a single record by assignment ID. */
  get: async (id: string): Promise<VideoRecord | null> => {
    const map = await readAll();
    return map[id] ?? null;
  },

  /**
   * Upsert a record. Merges with existing data so callers can do partial
   * updates (e.g., only updating `downloaded` and `localPath`).
   */
  upsert: async (record: Partial<VideoRecord> & { id: string }): Promise<VideoRecord> => {
    const map     = await readAll();
    const existing = map[record.id] ?? {};
    const merged: VideoRecord = {
      id:          '',
      videoId:     '',
      title:       '',
      remoteUrl:   '',
      downloaded:  false,
      localPath:   null,
      localFile:   null,
      encryptedAt: null,
      fileSize:    0,
      ...existing,
      ...record,
    };
    map[record.id] = merged;
    await writeAll(map);
    return merged;
  },

  /** Mark a video as downloaded with its local storage details. */
  markDownloaded: async (
    id: string,
    localPath: string,
    localFile: string,
    fileSize: number,
  ): Promise<void> => {
    const map = await readAll();
    if (!map[id]) return;
    map[id] = {
      ...map[id],
      downloaded:  true,
      localPath,
      localFile,
      fileSize,
      encryptedAt: new Date().toISOString(),
    };
    await writeAll(map);
  },

  /** Remove download data (e.g., user deleted the offline copy). */
  clearDownload: async (id: string): Promise<void> => {
    const map = await readAll();
    if (!map[id]) return;
    map[id] = {
      ...map[id],
      downloaded:  false,
      localPath:   null,
      localFile:   null,
      encryptedAt: null,
      fileSize:    0,
    };
    await writeAll(map);
  },

  /** Delete the record entirely. */
  delete: async (id: string): Promise<void> => {
    const map = await readAll();
    delete map[id];
    await writeAll(map);
  },

  /**
   * Ensure all provided CourseVideo objects have a corresponding DB record
   * (without overwriting existing download state).
   */
  syncFromCourseVideos: async (
    videos: Array<{ id: string; videoId: string; title: string; playbackUrl: string }>,
  ): Promise<void> => {
    const map = await readAll();
    let changed = false;
    for (const v of videos) {
      if (!map[v.id]) {
        map[v.id] = {
          id:          v.id,
          videoId:     v.videoId,
          title:       v.title,
          remoteUrl:   v.playbackUrl,
          downloaded:  false,
          localPath:   null,
          localFile:   null,
          encryptedAt: null,
          fileSize:    0,
        };
        changed = true;
      }
    }
    if (changed) await writeAll(map);
  },
};
