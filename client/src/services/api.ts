import { auth } from '@/config/firebase';
import type { FtpDirectory, FtpFile, FtpFolder, User } from '@/types';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';
const BROWSER_CACHE_PREFIX = 'fsm-browser-cache:';
const DEFAULT_VIDEO_CACHE_TTL_MS = 5 * 60 * 1000;

type CacheEnvelope<T> = {
  savedAt: number;
  data: T;
};

function getBrowserCacheKey(key: string) {
  return `${BROWSER_CACHE_PREFIX}${key}`;
}

function readBrowserCache<T>(key: string, maxAgeMs = DEFAULT_VIDEO_CACHE_TTL_MS): T | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(getBrowserCacheKey(key));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope<T>;
    if (!parsed || typeof parsed.savedAt !== 'number') return null;
    if (Date.now() - parsed.savedAt > maxAgeMs) return null;
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

function writeBrowserCache<T>(key: string, data: T) {
  if (typeof window === 'undefined') return;

  try {
    const payload: CacheEnvelope<T> = {
      savedAt: Date.now(),
      data,
    };
    window.localStorage.setItem(getBrowserCacheKey(key), JSON.stringify(payload));
  } catch {
    // Best-effort cache only.
  }
}

async function getCachedFirstResource<T>(
  cacheKey: string,
  loader: () => Promise<T>,
  onFreshData?: (data: T) => void,
  maxAgeMs = DEFAULT_VIDEO_CACHE_TTL_MS,
): Promise<T> {
  const cached = readBrowserCache<T>(cacheKey, maxAgeMs);

  if (cached !== null) {
    void loader()
      .then((fresh) => {
        writeBrowserCache(cacheKey, fresh);
        onFreshData?.(fresh);
      })
      .catch(() => {
        // Keep showing cached data if refresh fails.
      });

    return cached;
  }

  const fresh = await loader();
  writeBrowserCache(cacheKey, fresh);
  return fresh;
}

// ─── HTTP helper ──────────────────────────────────────────────────────────────
async function request<T>(
  path:    string,
  options: RequestInit = {},
): Promise<T> {
  // Attach Firebase ID token if user is logged in
  const token = await auth.currentUser?.getIdToken();
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers as Record<string, string> ?? {}),
  };

  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error ?? 'Request failed');
  }
  return res.json();
}

const get  = <T>(path: string)              => request<T>(path);
const post = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) });
const put  = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'PUT', body: JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
const del  = <T>(path: string)              => request<T>(path, { method: 'DELETE' });

// ─── API ─────────────────────────────────────────────────────────────────────
export const api = {
  // Auth
  getAppConfig: ()                 => get<{ android?: { minBuild?: number; latestVersion?: string; updateUrl?: string; updateMessage?: string } }>('/auth/app-config'),
  getMe: ()                       => get<User>('/auth/me'),
  saveFcmToken: (token: string)   => patch('/auth/fcm-token', { token }),
  removeFcmToken: ()              => del('/auth/fcm-token'),
  updateProfile: (data: { name?: string; email?: string; phone?: string; avatar?: string }) => put<User>('/auth/me', data),
  deleteAccount: ()               => del<{ message: string }>('/auth/me'),
  register: (data: unknown)       => post('/auth/register', data),
  signupRequest: (data: unknown)  => post('/auth/signup-request', data),
  getPublicBatches: ()            => get('/auth/public-batches'),
  forgotPassword: (email: string) => post('/auth/forgot-password', { email }),
  requestStudentWebOtp: ()        => post('/auth/student-web-otp/request', {}),
  verifyStudentWebOtp: (otp: string) => post('/auth/student-web-otp/verify', { otp }),
  adminForcePasswordReset: (userId: string, newPassword: string) =>
    post('/auth/admin/password-reset', { userId, newPassword }),

  // Batches
  getBatches: ()                  => get('/batches'),
  getBatchById: (id: string)      => get(`/batches/${id}`),
  updateBatch: (id: string, data: unknown) => put(`/batches/${id}`, data),
  createBatch: (data: unknown)    => post('/batches', data),
  deleteBatch: (id: string)       => request<void>(`/batches/${id}`, { method: 'DELETE' }),

  // Students
  getUsers: ()                    => get('/students'),
  getCoaches: ()                  => get('/coaches'),
  createStudent: (data: unknown)  => post('/students', data),
  deleteStudent: (id: string)     => request<void>(`/students/${id}`, { method: 'DELETE' }),
  createCoach: (data: unknown)    => post('/coaches', data),
  deleteCoach: (id: string)       => request<void>(`/coaches/${id}`, { method: 'DELETE' }),
  updateStudent: (id: string, data: unknown) => put(`/students/${id}`, data),
  updateCoach: (id: string, data: unknown) => put(`/coaches/${id}`, data),
  adminPasswordReset: (userId: string, newPassword: string) =>
    post('/auth/admin/password-reset', { userId, newPassword }),
  getPendingStudents: ()          => get('/students/pending'),
  approveStudent: (id: string, batchIds: string[]) => post(`/students/pending/${id}/approve`, { batchIds }),
  rejectStudent: (id: string, reason?: string) => post(`/students/pending/${id}/reject`, { reason }),
  assignBatch: (id: string, batchIds: string[]) => post(`/students/${id}/assign-batch`, { batchIds }),

  // Subjects
  getSubjects: (batchId?: string, courseId?: string) => {
    const params = new URLSearchParams();
    if (batchId)  params.set('batchId',  batchId);
    if (courseId) params.set('courseId', courseId);
    const qs = params.toString();
    return get(`/subjects${qs ? `?${qs}` : ''}`);
  },
  getSubjectById: (id: string)    => get(`/subjects/${id}`),
  createSubject: (data: unknown)  => post('/subjects', data),

  // Courses
  getCourses: ()                  => get('/courses'),
  createCourse: (data: unknown)   => post('/courses', data),

  // Chapters
  getChapters: (subjectId: string) => get(`/chapters/${subjectId}`),
  createChapter: (data: unknown)   => post('/chapters', data),

  // Live Classes
  getClasses: (batchId?: string)  =>
    get(`/classes${batchId ? `?batchId=${batchId}` : ''}`),
  createClass: (data: unknown)    => post('/classes', data),
  updateClass: (id: string, data: unknown) => put(`/classes/${id}`, data),
  deleteClass: (id: string)       => request<void>(`/classes/${id}`, { method: 'DELETE' }),
  updateClassStatus: (id: string, status: string) =>
    patch(`/classes/${id}/status`, { status }),

  // Lectures / Content
  getLectures: (subjectId?: string) =>
    get(`/content${subjectId ? `?subjectId=${subjectId}` : ''}`),
  uploadLecture: (formData: FormData) => post('/content', formData),

  // Materials - folders
  getMaterialFolders: (params?: { batchId?: string; subjectId?: string }) => {
    const qs = params ? Object.entries(params).filter(([,v]) => v).map(([k,v]) => `${k}=${v}`).join('&') : '';
    return get(`/materials/folders${qs ? `?${qs}` : ''}`);
  },
  createMaterialFolder: (data: unknown) => post('/materials/folders', data),
  deleteMaterialFolder: (id: string)    => request<void>(`/materials/folders/${id}`, { method: 'DELETE' }),

  // Materials - files
  getMaterials: (params?: { subjectId?: string; folderId?: string; batchId?: string }) => {
    const qs = params ? Object.entries(params).filter(([,v]) => v).map(([k,v]) => `${k}=${v}`).join('&') : '';
    return get(`/materials${qs ? `?${qs}` : ''}`);
  },
  uploadMaterial:      (formData: FormData) => post('/materials', formData),
  uploadMaterialVideo: (formData: FormData) => post('/materials/video', formData),
  getAllMaterials: ()                        => get('/materials/all'),
  linkMaterial: (data: { sourceMaterialId: string; title?: string; folderId?: string }) =>
    post('/materials/link', data),
  deleteMaterial:  (id: string)             => request<void>(`/materials/${id}`, { method: 'DELETE' }),

  // ── FTP-style virtual filesystem ─────────────────────────────────────────
  ftpList: (path = '') =>
    get<FtpDirectory>(`/ftp?path=${encodeURIComponent(path)}`),
  ftpUpload: (formData: FormData) =>
    request<FtpFile>('/ftp/upload', { method: 'POST', body: formData }),
  ftpCreateFolder: (data: { path: string; name: string }) =>
    post<FtpFolder>('/ftp/create-folder', data),
  ftpDelete: (key: string) =>
    request<void>(`/ftp/delete?key=${encodeURIComponent(key)}`, { method: 'DELETE' }),
  ftpRename: (key: string, newName: string) =>
    patch<FtpFile | FtpFolder>('/ftp/rename', { key, newName }),
  ftpSignedUrl: (key: string) =>
    get<{ url: string }>(`/ftp/signed-url?key=${encodeURIComponent(key)}`),
  ftpAssignToBatch: (data: { fileKey: string; fileUrl: string; title: string; batchId: string; subjectId?: string }) =>
    post('/ftp/assign-to-batch', data),

  // Quizzes
  getQuizzes: (subjectId?: string) =>
    get(`/quizzes${subjectId ? `?subjectId=${subjectId}` : ''}`),
  createQuiz: (data: unknown)      => post('/quizzes', data),
  deleteQuiz: (id: string)         => request<void>(`/quizzes/${id}`, { method: 'DELETE' }),
  getQuizResults: (quizId: string) =>
    get(`/quizzes/${quizId}/results`),
  submitQuiz: (quizId: string, answers: Array<number | string | null>) =>
    post('/quizzes/submit', { quizId, answers }),

  // Attendance
  getAttendance: ()                => get('/attendance/me'),
  getAttendanceByClass: (classId: string) => get(`/attendance/class/${classId}`),
  markAttendance: (classId: string, classTitle?: string, subject?: string) =>
    post('/attendance', {
      classId,
      studentId: auth.currentUser?.uid ?? '',
      classTitle,
      subject,
    }),

  // Notices
  getNotices: ()                   => get('/notices'),
  createNotice: (data: unknown)    => post('/notices', data),
  deleteNotice: (id: string)       => del(`/notices/${id}`),

  // Payments
  getPayments: ()                  => get('/payments'),
  updatePaymentStatus: (id: string, status: string) =>
    patch(`/payments/${id}`, { status }),

  // Notifications
  getNotifications: ()             => get('/notifications'),
  markNotificationRead: (id: string) => patch(`/notifications/${id}`, {}),
  markAllNotificationsRead: ()     => patch('/notifications/read-all', {}),
  clearAllNotifications: ()        => request<void>('/notifications/clear-all', { method: 'DELETE' }),

  // ── Bunny Videos ──────────────────────────────────────────────────────────
  // Admin + Coach: folder browser
  getVideos: (folderId?: string | null) =>
    get(`/videos${folderId ? `?folderId=${encodeURIComponent(folderId)}` : ''}`),
  getAllLibraryVideos: () =>
    get('/videos/library/all'),
  // Get TUS auth credentials for direct-to-Bunny upload (bypasses Firebase body limit)
  getVideoTusAuth: (data: { title: string; collectionId?: string }) =>
    post('/videos/tus-auth', data),
  uploadVideo: (formData: FormData) =>
    request('/videos', { method: 'POST', body: formData }),
  renameVideo: (id: string, title: string) =>
    patch(`/videos/${id}`, { title }),
  deleteVideo: (id: string) =>
    request<void>(`/videos/${id}`, { method: 'DELETE' }),
  assignVideoToBatch: (id: string, data: { batchId: string; subjectName?: string; virtualCollectionName?: string }) =>
    post(`/videos/${id}/assign`, data),
  getVideoAssignments: (id: string) =>
    get<Array<{ id: string; batchId: string; subjectName?: string; virtualCollectionName?: string }>>(`/videos/${id}/assignments`),
  // Folders
  createVideoFolder: (data: { name: string; parentId?: string | null }) =>
    post('/videos/folders', data),
  renameVideoFolder: (id: string, name: string) =>
    patch(`/videos/folders/${id}`, { name }),
  deleteVideoFolder: (id: string) =>
    request<void>(`/videos/folders/${id}`, { method: 'DELETE' }),
  getVideoCollectionFolderAssignments: () =>
    get<Record<string, string>>('/videos/collection-folders'),
  saveVideoCollectionFolderAssignment: (collectionId: string, virtualFolderId: string) =>
    put<{ collectionId: string; virtualFolderId: string }>(
      `/videos/collection-folders/${encodeURIComponent(collectionId)}`,
      { virtualFolderId },
    ),
  deleteVideoCollectionFolderAssignment: (collectionId: string) =>
    request<void>(`/videos/collection-folders/${encodeURIComponent(collectionId)}`, { method: 'DELETE' }),
  // Coach + Student: batch-scoped assigned videos
  getCourseVideos: () => get('/videos/course'),
  getCourseVideosCached: (onFreshData?: (data: unknown) => void, maxAgeMs?: number) =>
    getCachedFirstResource('videos:course', () => get('/videos/course'), onFreshData, maxAgeMs),
  getCourseVideosByBatch: (batchId: string) => get(`/videos/course?batchId=${encodeURIComponent(batchId)}`),
  getCourseVideosByBatchCached: (batchId: string, onFreshData?: (data: unknown) => void, maxAgeMs?: number) =>
    getCachedFirstResource(
      `videos:course:${batchId}`,
      () => get(`/videos/course?batchId=${encodeURIComponent(batchId)}`),
      onFreshData,
      maxAgeMs,
    ),
  markVideoAssignmentViewed: (assignmentId: string) =>
    post(`/videos/assignments/${assignmentId}/view`, {}),
  getVideoAssignmentViews: (assignmentId: string) =>
    get(`/videos/assignments/${assignmentId}/views`),
  getVideoDownloadUrl: (videoId: string) =>
    get<{ downloadUrl: string; format: 'mp4' | 'hls'; fallbackUrl?: string | null; expiresInSeconds?: number }>(
      `/video/download-url?videoId=${encodeURIComponent(videoId)}`
    ),
  // Get/create the coach's dedicated Bunny collection (coachname_id)
  getCoachCollection: () => get<{ id: string; name: string }>('/videos/coach-collection'),
  getAllLibraryVideosCached: (onFreshData?: (data: unknown) => void, maxAgeMs?: number) =>
    getCachedFirstResource('videos:library:all', () => get('/videos/library/all'), onFreshData, maxAgeMs),
  getSignedVideoUrl: (data: { videoId: string; userId: string }) =>
    post<{ url: string; expires: number }>('/video-url', data),
  // Remove a video assignment (unassign from batch without deleting the video)
  deleteVideoAssignment: (assignmentId: string) =>
    request<void>(`/videos/assignments/${assignmentId}`, { method: 'DELETE' }),

  // Download a video file from Bunny Storage
  downloadVideo: async (id: string, title: string) => {
    const { downloadUrl } = await api.getVideoDownloadUrl(id);
    const res = await fetch(downloadUrl);
    if (!res.ok) {
      throw new Error(`Download failed with HTTP ${res.status}`);
    }
    const blob = await res.blob();
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `${title || 'video'}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // ── Presets ───────────────────────────────────────────────────────────────
  getPresets: () => get('/presets'),
  createPreset: (data: { name: string }) => post('/presets', data),
  getPreset: (id: string) => get(`/presets/${id}`),
  updatePreset: (id: string, data: { name: string }) => put(`/presets/${id}`, data),
  deletePreset: (id: string) => request<void>(`/presets/${id}`, { method: 'DELETE' }),

  addPresetFolder: (presetId: string, data: { name: string }) =>
    post(`/presets/${presetId}/folders`, data),
  renamePresetFolder: (presetId: string, folderId: string, name: string) =>
    put(`/presets/${presetId}/folders/${folderId}`, { name }),
  deletePresetFolder: (presetId: string, folderId: string) =>
    request<void>(`/presets/${presetId}/folders/${folderId}`, { method: 'DELETE' }),

  addPresetVideo: (presetId: string, data: {
    videoId: string; videoTitle: string; thumbnailUrl: string; videoUrl: string; folderId?: string | null;
  }) => post(`/presets/${presetId}/videos`, data),
  removePresetVideo: (presetId: string, presetVideoId: string) =>
    request<void>(`/presets/${presetId}/videos/${presetVideoId}`, { method: 'DELETE' }),
  movePresetVideo: (presetId: string, presetVideoId: string, folderId: string | null) =>
    patch(`/presets/${presetId}/videos/${presetVideoId}/move`, { folderId }),
  reorderPreset: (presetId: string, data: {
    folders: { id: string; orderIndex: number }[];
    videos: { id: string; orderIndex: number; folderId?: string | null }[];
  }) => put(`/presets/${presetId}/reorder`, data),

  applyPresetToBatch: (presetId: string, data: { batchId: string; subjectName?: string }) =>
    post(`/presets/${presetId}/apply`, data),

  // ── FTP / AllMaterials batch helpers ──────────────────────────────────────
  removeMaterialFromBatch: (materialId: string) =>
    request<void>(`/ftp/batch-assignment/${materialId}`, { method: 'DELETE' }),
  bulkAssignMaterialsToBatch: (data: {
    items: { fileKey: string; fileUrl: string; title: string; folderKey?: string }[];
    batchId: string;
    subjectId?: string;
    folders?: { folderName: string; folderKey: string; parentFolderKey?: string | null }[];
  }) => post('/ftp/bulk-assign-to-batch', data),

  // ── Preset materials ───────────────────────────────────────────────────────
  addPresetMaterial: (presetId: string, data: {
    fileKey: string; fileUrl: string; title: string; folderId?: string | null;
  }) => post(`/presets/${presetId}/materials`, data),
  removePresetMaterial: (presetId: string, presetMaterialId: string) =>
    request<void>(`/presets/${presetId}/materials/${presetMaterialId}`, { method: 'DELETE' }),
};
