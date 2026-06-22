/**
 * bunny.js — Bunny Stream API service
 *
 * All env-var reads are LAZY (inside functions, not at module top-level)
 * so they work correctly in Firebase Functions / Cloud Run where vars are
 * injected only after the cold-start onInit hook runs.
 */
const axios = require('axios');
const crypto = require('crypto');

/* ── Lazy accessors ──────────────────────────────────────────────────────── */
const key     = () => process.env.BUNNY_STREAM_API_KEY;
const libId   = () => process.env.BUNNY_LIBRARY_ID;
const embedTokenKey = () => process.env.BUNNY_EMBED_TOKEN_KEY;
const baseUrl = () => `https://video.bunnycdn.com/library/${libId()}`;
const hdrs    = () => ({
  AccessKey:       key(),
  'Content-Type':  'application/json',
  accept:          'application/json',
});

/* ── URL helpers ─────────────────────────────────────────────────────────── */
const getPlaybackUrl  = (videoId) => `https://iframe.mediadelivery.net/embed/${libId()}/${videoId}`;
const getThumbnailUrl = (videoId) => `https://vz-${libId()}.b-cdn.net/${videoId}/thumbnail.jpg`;
const createEmbedViewToken = (videoId, expires) => {
  if (!embedTokenKey()) {
    throw new Error('Missing BUNNY_EMBED_TOKEN_KEY');
  }
  return crypto.createHash('sha256').update(`${embedTokenKey()}${videoId}${expires}`).digest('hex');
};
const createSignedEmbedUrl = (videoId, expires) => {
  const token = createEmbedViewToken(videoId, expires);
  return `${getPlaybackUrl(videoId)}?token=${token}&expires=${expires}`;
};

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

/* ── Storage download ────────────────────────────────────────────────────── */
const downloadStorageFile = async (videoId, fileName) => {
  const storageKey  = process.env.BUNNY_STORAGE_API_KEY;
  const storageZone = process.env.BUNNY_STORAGE_ZONE;
  return axios.get(
    `https://storage.bunnycdn.com/${storageZone}/${videoId}/${fileName}`,
    { headers: { AccessKey: storageKey }, responseType: 'stream' },
  );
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
  getPlaybackUrl, getThumbnailUrl, createEmbedViewToken, createSignedEmbedUrl,
  listCollections, getCollection, createCollection, renameCollection, deleteCollection,
  listVideos, getVideo, createVideoSlot, uploadVideoBuffer, updateVideo, deleteVideo,
  downloadStorageFile, normaliseVideo, normaliseCollection,
  /* Legacy aliases kept for backward-compat */
  createBunnyVideo:         (title) => createVideoSlot(title, null).then(guid => ({ videoId: guid })),
  getBunnyPlaybackUrl:      getPlaybackUrl,
  getBunnyThumbnailUrl:     getThumbnailUrl,
  deleteBunnyVideo:         deleteVideo,
  listBunnyVideos:          () => listVideos().then(r => r.items),
  downloadBunnyStorageFile: downloadStorageFile,
};
