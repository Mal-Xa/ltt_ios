/**
 * videoEncryption.ts
 *
 * AES-256-GCM encryption / decryption for offline video files.
 *
 * Security model
 * ──────────────
 * Encryption key = SHA-256( userID + deviceID )
 *
 * This binds every encrypted file to one specific user on one specific
 * device. Copying the encrypted `.cache` / `.bin` file to another device
 * (or logging in with a different account) produces a different key →
 * decryption fails → video is unplayable outside the original context.
 *
 * Wire format stored on disk
 * ──────────────────────────
 *   [ 12-byte IV ][ ...AES-256-GCM ciphertext + 16-byte auth tag ]
 *
 * Everything is handled as base-64 strings so that Capacitor Filesystem
 * (which works with strings, not raw bytes) can write it without a plugin
 * dependency on cordova-plugin-file or similar.
 */

import { Capacitor } from '@capacitor/core';

/* ─── Device-ID helpers ──────────────────────────────────────────────────── */

const DEVICE_ID_KEY = '__lms_device_id__';

/**
 * Returns a stable per-device identifier.
 *
 * • Native (Android / iOS): delegates to @capacitor/device if available,
 *   otherwise falls back to a stored UUID persisted in localStorage.
 * • Web: stored UUID in localStorage.
 */
export async function getDeviceId(): Promise<string> {
  // Try native device plugin first
  if (Capacitor.isNativePlatform()) {
    try {
      // Dynamic import so web builds don't fail if plugin is absent
      const { Device } = await import('@capacitor/device');
      const info = await Device.getId();
      // Different Capacitor versions expose different fields
      const id = (info as { identifier?: string; uuid?: string }).identifier
              ?? (info as { identifier?: string; uuid?: string }).uuid
              ?? '';
      if (id) return id;
    } catch {
      // Plugin not installed – fall through to UUID fallback
    }
  }

  // Fallback: generate / retrieve a UUID stored in localStorage
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = generateUUID();
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

function generateUUID(): string {
  const buf = new Uint8Array(16);
  crypto.getRandomValues(buf);
  buf[6] = (buf[6] & 0x0f) | 0x40; // version 4
  buf[8] = (buf[8] & 0x3f) | 0x80; // variant
  const hex = Array.from(buf).map(b => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

/* ─── Key derivation ─────────────────────────────────────────────────────── */

// Cache the key so we don't re-derive on every chunk
const _keyCache = new Map<string, CryptoKey>();

/**
 * Derives (and caches) an AES-256 key bound to the given user + device.
 * Implementation: SHA-256( UTF-8( userID + deviceID ) ) → raw AES key.
 */
export async function deriveVideoKey(userId: string, deviceId: string): Promise<CryptoKey> {
  const cacheKey = `${userId}::${deviceId}`;
  if (_keyCache.has(cacheKey)) return _keyCache.get(cacheKey)!;

  const raw = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(userId + deviceId),
  );

  const key = await crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'AES-GCM', length: 256 },
    false,               // not extractable
    ['encrypt', 'decrypt'],
  );

  _keyCache.set(cacheKey, key);
  return key;
}

/* ─── Encrypt ────────────────────────────────────────────────────────────── */

export interface EncryptResult {
  /** base-64 encoded: [ 12-byte IV | ciphertext + 16-byte auth tag ] */
  data: string;
  /** original byte length, useful for size display */
  originalSize: number;
}

/**
 * Encrypts an ArrayBuffer with AES-256-GCM.
 * Returns a base-64 string that can be written directly by Capacitor Filesystem.
 */
export async function encryptVideo(
  plaintext: ArrayBuffer,
  key: CryptoKey,
): Promise<EncryptResult> {
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext,
  );

  // Prepend IV so it's available at decrypt time
  const combined = new Uint8Array(iv.byteLength + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.byteLength);

  return {
    data: arrayBufferToBase64(combined.buffer),
    originalSize: plaintext.byteLength,
  };
}

/* ─── Decrypt ────────────────────────────────────────────────────────────── */

/**
 * Decrypts a base-64 blob (as produced by encryptVideo) **in memory only**.
 * The plaintext ArrayBuffer is never written to disk.
 *
 * Throws if the key is wrong (different user/device) or data is corrupted.
 */
export async function decryptVideo(
  base64Data: string,
  key: CryptoKey,
): Promise<ArrayBuffer> {
  const combined = base64ToArrayBuffer(base64Data);
  const iv         = combined.slice(0, 12);
  const ciphertext = combined.slice(12);

  return crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(iv) },
    key,
    ciphertext,
  );
}

/* ─── Random filename generator ──────────────────────────────────────────── */

const EXTENSIONS = ['.cache', '.bin', '.tmp', '.dat'];

/**
 * Generates a random obfuscated filename with no video extension.
 * Example outputs: "a83f92.cache", "91bc21.bin"
 */
export function randomVideoFileName(): string {
  const buf = new Uint8Array(4);
  crypto.getRandomValues(buf);
  const hex = Array.from(buf).map(b => b.toString(16).padStart(2, '0')).join('');
  const ext = EXTENSIONS[Math.floor(Math.random() * EXTENSIONS.length)];
  return hex + ext;
}

/* ─── Base-64 utilities ──────────────────────────────────────────────────── */

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  // Process in chunks to avoid stack overflow on large buffers
  const CHUNK = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes   = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
