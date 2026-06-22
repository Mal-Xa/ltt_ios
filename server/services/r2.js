const {
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
} = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { getR2Client, getR2Bucket, getR2PublicUrl } = require('../config/r2');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

/**
 * All functions call the lazy getters at invocation time (inside a request
 * handler) rather than at module-load time, so the R2 client is guaranteed
 * to be initialised with real credentials.
 */

const uploadFileToR2 = async (fileBuffer, originalName, mimeType, folder = 'materials', docId = null) => {
  const r2Client    = getR2Client();
  const R2_BUCKET   = getR2Bucket();
  const R2_PUBLIC_URL = getR2PublicUrl();

  const ext      = path.extname(originalName);
  const baseName = docId ? docId : uuidv4();
  const key      = `${folder}/${baseName}${ext}`;

  await r2Client.send(new PutObjectCommand({
    Bucket: R2_BUCKET, Key: key, Body: fileBuffer, ContentType: mimeType,
  }));

  return `${R2_PUBLIC_URL}/${key}`;
};

const createR2Directory = async (key) => {
  const r2Client  = getR2Client();
  const R2_BUCKET = getR2Bucket();

  const dirKey = key.endsWith('/') ? key : `${key}/`;
  await r2Client.send(new PutObjectCommand({
    Bucket: R2_BUCKET, Key: dirKey, Body: Buffer.alloc(0),
    ContentType: 'application/x-directory', ContentLength: 0,
  }));
  return dirKey;
};

const deleteFileFromR2 = async (fileUrl) => {
  const r2Client    = getR2Client();
  const R2_BUCKET   = getR2Bucket();
  const R2_PUBLIC_URL = getR2PublicUrl();

  const key = fileUrl.replace(`${R2_PUBLIC_URL}/`, '');
  await r2Client.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: key }));
};

const deleteR2Directory = async (dirKey) => {
  const r2Client  = getR2Client();
  const R2_BUCKET = getR2Bucket();

  const prefix = dirKey.endsWith('/') ? dirKey : `${dirKey}/`;
  let continuationToken;
  const keysToDelete = [];

  do {
    const result = await r2Client.send(new ListObjectsV2Command({
      Bucket: R2_BUCKET, Prefix: prefix, ContinuationToken: continuationToken,
    }));
    for (const obj of result.Contents || []) {
      if (obj.Key) keysToDelete.push(obj.Key);
    }
    continuationToken = result.IsTruncated ? result.NextContinuationToken : undefined;
  } while (continuationToken);

  keysToDelete.push(prefix);
  await Promise.all(
    keysToDelete.map(key =>
      r2Client.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: key })).catch(() => null),
    ),
  );
};

const getSignedDownloadUrl = async (fileUrlOrKey, expiresIn = 900) => {
  const r2Client    = getR2Client();
  const R2_BUCKET   = getR2Bucket();
  const R2_PUBLIC_URL = getR2PublicUrl();

  const key = fileUrlOrKey.startsWith('http')
    ? fileUrlOrKey.replace(`${R2_PUBLIC_URL}/`, '')
    : fileUrlOrKey;

  const command = new GetObjectCommand({ Bucket: R2_BUCKET, Key: key });
  return getSignedUrl(r2Client, command, { expiresIn });
};

const formatFileSize = (bytes) => {
  if (bytes < 1024)        return `${bytes} B`;
  if (bytes < 1024 ** 2)   return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3)   return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
};

module.exports = {
  uploadFileToR2,
  createR2Directory,
  deleteFileFromR2,
  deleteR2Directory,
  getSignedDownloadUrl,
  formatFileSize,
};
