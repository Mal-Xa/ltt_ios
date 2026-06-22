/**
 * bunny.js — Bunny Stream API service
 *
 * All env-var reads are LAZY (inside functions, not at module top-level)
 * so they work correctly in Firebase Functions / Cloud Run where vars are
 * injected only after the cold-start onInit hook runs.
 */
const axios = require('axios');

/* ── Lazy accessors ──────────────────────────────────────────────────────── */
const key     = () => process.env.BUNNY_STREAM_API_KEY;
const libId   = () => process.env.BUNNY_LIBRARY_ID;
const baseUrl = () => `https://video.bunnycdn.com/library/${libId()}`;
const hdrs    = () => ({
  AccessKey:       key(),
  'Content-Type':  'application/json',
  accept:          'application/json',
});

/* ── URL helpers ─────────────────────────────────────────────────────────── */
const getPlaybackUrl  = (videoId) => `https://iframe.mediadelivery.net/embed/${libId()}/${videoId}`;
const getThumbnailUrl = (videoId) => `https://vz-${libId()}.b-cdn.net/${videoId}/thumbnail.jpg`;
const getHlsPlaylistUrl = (videoId) => `https://vz-${libId()}.b-cdn.net/${videoId}/playlist.m3u8`;

function buildDownloadCandidates(videoId, availableResolutions = []) {
  const cleaned = availableResolutions
    .map(value => String(value).trim())
    .filter(Boolean)
    // Bunny may return values like "480p"; normalize to numeric part.
    .map((value) => value.replace(/[^0-9]/g, ''))
    .filter(Boolean);
  const preferredOrder = ['720', '1080', '480', '360', '240'];
  const orderedResolutions = [
    ...preferredOrder.filter(resolution => cleaned.includes(resolution)),
    ...cleaned.filter(resolution => !preferredOrder.includes(resolution)),
    ...preferredOrder.filter(resolution => !cleaned.includes(resolution)),
  ];
  const base = `https://vz-${libId()}.b-cdn.net/${videoId}`;
  const mp4Urls = orderedResolutions.map(resolution => `${base}/play_${resolution}p.mp4`);
  return {
    mp4Urls,
    hlsUrl: `${base}/playlist.m3u8`,
  };
}

async function urlLooksReachable(url) {
  const requestConfig = {
    maxRedirects: 5,
    timeout: 10000,
    validateStatus: (status) => status >= 200 && status < 400,
  };

  try {
    const headResponse = await axios.head(url, requestConfig);
    return headResponse.status >= 200 && headResponse.status < 400;
  } catch (headError) {
    try {
      const rangeResponse = await axios.get(url, {
        ...requestConfig,
        headers: { Range: 'bytes=0-0' },
        responseType: 'stream',
      });
      rangeResponse.data.destroy();
      return rangeResponse.status >= 200 && rangeResponse.status < 400;
    } catch {
      return false;
    }
  }
}

async function resolveDirectDownloadUrl(videoId) {
  const video = await getVideo(videoId);
  if (!video) {
    throw new Error('Video not found in Bunny Stream');
  }
  if (video.status !== 4) {
    throw new Error(`Video is still processing (status ${video.status}, progress ${video.encodeProgress ?? 0}%)`);
  }

  const availableResolutions = String(video.availableResolutions || '')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
  const candidates = buildDownloadCandidates(videoId, availableResolutions);
  let firstMp4Candidate = null;

  for (const mp4Url of candidates.mp4Urls) {
    if (!firstMp4Candidate) firstMp4Candidate = mp4Url;
    const ok = await urlLooksReachable(mp4Url);
    if (ok) {
      return {
        downloadUrl: mp4Url,
        format: 'mp4',
        fallbackUrl: candidates.hlsUrl,
        availableResolutions,
      };
    }
  }

  const hlsOk = await urlLooksReachable(candidates.hlsUrl);
  if (hlsOk) {
    return {
      downloadUrl: candidates.hlsUrl,
      format: 'hls',
      fallbackUrl: null,
      availableResolutions,
    };
  }

  // Some Bunny pull zones reject HEAD/Range probes even though playback works
  // from native players (especially on iOS). Return deterministic URLs as a
  // last-resort fallback instead of hard-failing the client.
  return {
    downloadUrl: candidates.hlsUrl,
    format: 'hls',
    fallbackUrl: firstMp4Candidate,
    availableResolutions,
  };
}

/* ── Collections ─────────────────────────────────────────────────────────── */
const listCollections = async () => {
  const res = await axios.get(
    `${baseUrl()}/collections?page=1&itemsPerPage=1000&orderBy=date`,
    { headers: hdrs() },
  );
  return res.data.items ?? [];
};

const getCollection = async (collectionId) => {
  const res = await axios.get(`${baseUrl()}/collections/${collectionId}`, { headers: hdrs() });
  return res.data;
};

const createCollection = async (name) => {
  const res = await axios.post(`${baseUrl()}/collections`, { name }, { headers: hdrs() });
  return res.data;
};

const renameCollection = async (collectionId, name) => {
  await axios.post(`${baseUrl()}/collections/${collectionId}`, { name }, { headers: hdrs() });
};

const deleteCollection = async (collectionId) => {
  await axios.delete(`${baseUrl()}/collections/${collectionId}`, { headers: hdrs() });
};

/* ── Videos ──────────────────────────────────────────────────────────────── */
const listVideos = async ({ collectionId = '', page = 1, itemsPerPage = 200 } = {}) => {
  const params = new URLSearchParams({
    page:         String(page),
    itemsPerPage: String(itemsPerPage),
    orderBy:      'date',
  });
  // Only add collection filter when a real id is given — empty string breaks the API
  if (collectionId) params.set('collection', collectionId);

  const res = await axios.get(`${baseUrl()}/videos?${params.toString()}`, { headers: hdrs() });
  return {
    items:       res.data.items ?? [],
    totalItems:  res.data.totalItems ?? 0,
    currentPage: res.data.currentPage ?? 1,
  };
};

const getVideo = async (videoId) => {
  const res = await axios.get(`${baseUrl()}/videos/${videoId}`, { headers: hdrs() });
  return res.data;
};

const createVideoSlot = async (title, collectionId) => {
  const body = { title };
  if (collectionId) body.collectionId = collectionId;
  const res = await axios.post(`${baseUrl()}/videos`, body, { headers: hdrs() });
  return res.data.guid;
};

const uploadVideoBuffer = async (videoId, buffer) => {
  await axios.put(`${baseUrl()}/videos/${videoId}`, buffer, {
    headers: { AccessKey: key(), 'Content-Type': 'application/octet-stream' },
    maxBodyLength:    Infinity,
    maxContentLength: Infinity,
  });
};

const updateVideo = async (videoId, fields) => {
  await axios.post(`${baseUrl()}/videos/${videoId}`, fields, { headers: hdrs() });
};

const deleteVideo = async (videoId) => {
  await axios.delete(`${baseUrl()}/videos/${videoId}`, { headers: hdrs() });
};

/* ── Video download via Bunny Storage API ────────────────────────────────── */
/**
 * Downloads a transcoded MP4 directly from Bunny Storage.
 *
 * HOW BUNNY STREAM STORES FILES:
 * When you upload a video to Bunny Stream, it transcodes it and stores the
 * resulting files (HLS segments + MP4s) in a linked Bunny Storage zone.
 * The storage URL confirmed from the Bunny dashboard is:
 *   https://storage.bunnycdn.com/{BUNNY_STORAGE_ZONE}/{videoId}/play_{res}p.mp4
 *
 * The CDN pull zone URL (vz-xxx.b-cdn.net) serves HLS for the player but
 * the individual MP4 files are accessed via the Storage API with the storage key.
 *
 * Resolution priority: 1080p → 720p → 480p → 360p → original
 */
const storageKey = () => process.env.BUNNY_STORAGE_API_KEY;
const storageZone = () => process.env.BUNNY_STORAGE_ZONE;

const downloadStorageFile = async (videoId) => {
  // Step 1 — confirm video is ready and get available resolutions via Stream API
  let availableResolutions = [];
  try {
    const infoRes = await axios.get(
      `${baseUrl()}/videos/${videoId}`,
      { headers: hdrs() },
    );
    const v = infoRes.data;
    if (v.status !== 4) {
      throw new Error(`Video is still encoding (status ${v.status}, progress ${v.encodeProgress}%)`);
    }
    availableResolutions = (v.availableResolutions || '')
      .split(',')
      .map(r => r.trim())
      .filter(Boolean);
    console.log(`[bunny] Video ${videoId} ready. Resolutions: ${availableResolutions.join(',') || 'unknown'}`);
  } catch (err) {
    if (err.message.includes('encoding')) throw err;
    console.warn('[bunny] Could not fetch video info, will try 720p:', err.message);
  }

  // Step 2 — pick best available resolution
  const priority = ['1080', '720', '480', '360'];
  let resolution = '720'; // safe default
  for (const res of priority) {
    if (availableResolutions.length === 0 || availableResolutions.includes(res)) {
      resolution = res;
      break;
    }
  }

  // Step 3 — try resolutions in order via Bunny Storage API
  // Storage URL: https://storage.bunnycdn.com/{zone}/{videoId}/play_{res}p.mp4
  const zone = storageZone();
  if (!zone) throw new Error('BUNNY_STORAGE_ZONE is not set — required for video downloads');

  const storageBase = `https://storage.bunnycdn.com/${zone}/${videoId}`;
  const candidates = [
    `${storageBase}/play_${resolution}p.mp4`,
    // fallbacks in case primary resolution isn't available
    ...priority
      .filter(r => r !== resolution)
      .map(r => `${storageBase}/play_${r}p.mp4`),
    `${storageBase}/original`, // last resort — original upload
  ];

  let lastErr;
  for (const url of candidates) {
    try {
      console.log(`[bunny] Trying: ${url}`);
      const response = await axios.get(url, {
        headers: { AccessKey: storageKey() },
        responseType: 'stream',
        maxRedirects: 5,
        timeout: 0,
        validateStatus: (s) => s === 200,
      });
      console.log(`[bunny] ✅ Streaming from: ${url}`);
      return response;
    } catch (err) {
      const status = err.response?.status;
      console.warn(`[bunny] ❌ ${status} at ${url}`);
      lastErr = err;
      if (status !== 404) break; // only retry on 404, not auth errors
    }
  }

  throw lastErr || new Error('No downloadable file found in Bunny Storage');
};
/* ── Normalisers ─────────────────────────────────────────────────────────── */
const normaliseVideo = (v) => ({
  id:             v.guid,
  bunnyId:        v.guid,
  title:          v.title || 'Untitled',
  videoUrl:       getPlaybackUrl(v.guid),
  thumbnailUrl:   getThumbnailUrl(v.guid),
  folderId:       v.collectionId || null,
  views:          v.views          ?? 0,
  length:         v.length         ?? 0,
  fileSize:       v.storageSize    ?? 0,
  status:         v.status         ?? 0,   // 4 = ready
  encodeProgress: v.encodeProgress ?? 0,
  uploadedAt:     v.dateUploaded   || new Date().toISOString(),
});

const normaliseCollection = (c) => ({
  id:               c.guid,
  name:             c.name || 'Untitled',
  videoCount:       c.videoCount       ?? 0,
  totalSize:        c.totalSize        ?? 0,
  previewImageUrls: c.previewImageUrls ?? [],
  parentId:         null,
  createdAt:        new Date().toISOString(),
});

module.exports = {
  getPlaybackUrl, getThumbnailUrl, getHlsPlaylistUrl,
  listCollections, getCollection, createCollection, renameCollection, deleteCollection,
  listVideos, getVideo, createVideoSlot, uploadVideoBuffer, updateVideo, deleteVideo,
  downloadStorageFile, normaliseVideo, normaliseCollection, resolveDirectDownloadUrl,
  /* Legacy aliases kept for backward-compat */
  createBunnyVideo:         (title) => createVideoSlot(title, null).then(guid => ({ videoId: guid })),
  getBunnyPlaybackUrl:      getPlaybackUrl,
  getBunnyThumbnailUrl:     getThumbnailUrl,
  deleteBunnyVideo:         deleteVideo,
  listBunnyVideos:          () => listVideos().then(r => r.items),
  // downloadBunnyStorageFile: downloadStorageFile, // not used — Bunny Storage not enabled
};
