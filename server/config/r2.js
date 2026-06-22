const { S3Client } = require('@aws-sdk/client-s3');

/**
 * Lazy-initialised R2 client.
 *
 * In Firebase Functions Gen2, environment variables from defineString params
 * are injected into process.env at container start-up, but module-level code
 * runs during the cold-start BEFORE those vars are guaranteed to be present.
 * Using getter functions means the client is created on first actual use
 * (i.e. inside a request handler), by which time process.env is fully
 * populated.
 */

let _client = null;

function getR2Client() {
  if (!_client) {
    const endpoint        = process.env.CLOUDFLARE_R2_ENDPOINT;
    const accessKeyId     = process.env.CLOUDFLARE_R2_ACCESS_KEY;
    const secretAccessKey = process.env.CLOUDFLARE_R2_SECRET_KEY;

    if (!endpoint || !accessKeyId || !secretAccessKey) {
      throw new Error(
        'R2 credentials not configured. ' +
        'Set CLOUDFLARE_R2_ENDPOINT, CLOUDFLARE_R2_ACCESS_KEY and CLOUDFLARE_R2_SECRET_KEY.'
      );
    }

    _client = new S3Client({
      region: 'auto',
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
    });

    console.log('✅ R2 client initialised (lazy)');
  }
  return _client;
}

function getR2Bucket() {
  const bucket = process.env.CLOUDFLARE_R2_BUCKET;
  if (!bucket) throw new Error('CLOUDFLARE_R2_BUCKET is not set');
  return bucket;
}

function getR2PublicUrl() {
  const bucket = getR2Bucket();
  return process.env.CLOUDFLARE_R2_PUBLIC_URL || `https://${bucket}.r2.dev`;
}

/** Reset the cached client (useful in tests or after env-var changes) */
function resetR2Client() {
  _client = null;
}

module.exports = { getR2Client, getR2Bucket, getR2PublicUrl, resetR2Client };
