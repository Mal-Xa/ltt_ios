const crypto = require('crypto');
const express = require('express');
const { z } = require('zod');
const { db } = require('../db');
const { authenticate } = require('../middleware/auth');
const { createSignedEmbedUrl } = require('../routes/bunny');

const router = express.Router();

async function userCanAccessVideo({ requester, requestedUserId, videoId }) {
  if (requester.role === 'super_admin' || requester.role === 'admin' || requester.role === 'coach') {
    return true;
  }

  if (requester.uid !== requestedUserId) {
    return false;
  }

  const assignmentSnap = await db.collection('course_videos').where('videoId', '==', videoId).get();
  if (assignmentSnap.empty) return false;

  const userDoc = await db.collection('users').doc(requestedUserId).get();
  const batchIds = userDoc.data()?.batchIds || [];

  return assignmentSnap.docs.some((doc) => batchIds.includes(doc.data().batchId));
}

router.post('/video-url', authenticate, async (req, res) => {
  try {
    const body = z.object({
      videoId: z.string().min(1),
      userId: z.string().min(1),
    }).parse(req.body);

    const allowed = await userCanAccessVideo({
      requester: req.user,
      requestedUserId: body.userId,
      videoId: body.videoId,
    });

    if (!allowed) {
      return res.status(403).json({ error: 'You are not authorised to access this video.' });
    }

    const expires = Math.floor(Date.now() / 1000) + (60 * 60);
    const signedUrl = createSignedEmbedUrl(body.videoId, expires);

    res.json({
      url: signedUrl,
      expires,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: err.errors });
    }
    if ((err instanceof Error ? err.message : '').includes('BUNNY_EMBED_TOKEN_KEY')) {
      return res.status(500).json({ error: 'Bunny embed token authentication is not configured.' });
    }
    res.status(500).json({ error: err.message || 'Failed to generate video URL.' });
  }
});

module.exports = router;
