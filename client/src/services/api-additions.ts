/**
 * api-additions.ts
 *
 * Add these methods to the existing `api` object in src/services/api.ts.
 * They wire the client to the new server-side download-token endpoint and
 * the updated download proxy.
 *
 * ────────────────────────────────────────────────────────────────────────
 * HOW TO INTEGRATE
 * ────────────────────────────────────────────────────────────────────────
 *
 * Open src/services/api.ts and add the following entries inside the `api`
 * object (anywhere after the existing `downloadVideo` entry):
 *
 *   // ── Secure video download (offline support) ───────────────────────
 *   getVideoDownloadToken: (videoId: string) =>
 *     post<{ token: string; expiresAt: number }>(`/videos/${videoId}/download-token`, {}),
 *
 *   downloadVideoSecure: async (videoId: string): Promise<Response> => {
 *     // 1. Obtain a short-lived HMAC token from the server
 *     const { token } = await api.getVideoDownloadToken(videoId) as { token: string };
 *     // 2. Use the token in a custom header so the video bytes are never
 *     //    mixed with the Firebase JWT in browser-visible logs
 *     const res = await fetch(`${BASE}/videos/${videoId}/download`, {
 *       headers: { 'X-Download-Token': token },
 *     });
 *     if (!res.ok) {
 *       const err = await res.json().catch(() => ({ error: res.statusText }));
 *       throw new Error((err as { error: string }).error ?? 'Download failed');
 *     }
 *     return res;
 *   },
 *
 * ────────────────────────────────────────────────────────────────────────
 * FULL REPLACEMENT (if you prefer)
 * ────────────────────────────────────────────────────────────────────────
 *
 * Alternatively replace the existing `downloadVideo` method with the
 * secure version below so all download calls go through the token flow:
 *
 *   downloadVideo: async (videoId: string, _title?: string): Promise<void> => {
 *     // Legacy — kept for AllVideosPage admin downloads
 *     await api.downloadVideoSecure(videoId);
 *   },
 *
 * ────────────────────────────────────────────────────────────────────────
 * NOTE: downloadManager.ts already calls the correct endpoint directly
 * using the Firebase auth token in Authorization: Bearer.  The token
 * endpoint is an optional extra hardening layer.
 * ────────────────────────────────────────────────────────────────────────
 */

// Paste this block inside the existing `api = { ... }` object:

export const apiVideoDownloadAdditions = {
  /**
   * Requests a short-lived (5 min) HMAC-signed download token from the
   * server for the given Bunny video GUID.
   *
   * The token confirms:
   *  • The calling user is authenticated.
   *  • The user is authorised to access the video.
   *
   * Pass the returned `token` in the `X-Download-Token` header when
   * fetching /videos/:id/download.
   */
  getVideoDownloadToken: (videoId: string) => {
    // `post` comes from the existing api.ts helpers
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (window as any).__lmsApiPost(
      `/videos/${videoId}/download-token`,
      {},
    ) as Promise<{ token: string; expiresAt: number }>;
  },
};

/*
 * ─── COMPLETE READY-TO-PASTE SNIPPET ─────────────────────────────────────
 *
 * Copy the two lines below directly into the api = { ... } object in
 * src/services/api.ts:
 *
 *
 *   // Secure offline video download
 *   getVideoDownloadToken: (videoId: string) =>
 *     post<{ token: string; expiresAt: number }>(`/videos/${videoId}/download-token`, {}),
 *
 *
 */
