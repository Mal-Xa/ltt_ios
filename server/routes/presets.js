/**
 * /api/presets — Video Preset System
 *
 * GET  /                     → list presets (admin: all, coach: own + admin's)
 * POST /                     → create preset
 * GET  /:id                  → get preset with folders and videos
 * PUT  /:id                  → update preset name
 * DELETE /:id                → delete preset + all folders/videos
 *
 * POST /:id/folders          → add folder to preset
 * PUT  /:id/folders/:fid     → rename folder
 * DELETE /:id/folders/:fid   → delete folder (videos move to root of preset)
 *
 * POST /:id/videos           → add video to preset
 * DELETE /:id/videos/:vid    → remove video from preset
 * PUT  /:id/reorder          → reorder folders and videos
 *
 * POST /:id/apply            → apply preset to a batch (creates course_videos entries)
 */

const express = require('express');
const { db }  = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

/* ── Helpers ─────────────────────────────────────────────────────────────── */
async function getPresetWithAuth(presetId, user) {
  const doc = await db.collection('presets').doc(presetId).get();
  if (!doc.exists) return null;
  const preset = { id: doc.id, ...doc.data() };

  if (user.role === 'super_admin') return preset; // admin can access all

  // Coach can access own presets + admin presets
  if (user.role === 'coach') {
    if (preset.createdBy === user.uid) return preset;
    // Check if creator is admin
    const creatorDoc = await db.collection('users').doc(preset.createdBy).get();
    if (creatorDoc.exists && creatorDoc.data()?.role === 'super_admin') return preset;
    return null; // not authorized
  }

  return null;
}

/* ── List presets ─────────────────────────────────────────────────────────── */
router.get('/', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    let presets = [];

    if (req.user.role === 'super_admin') {
      const snap = await db.collection('presets').get();
      presets = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      presets.sort((a, b) => {
        const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return tb - ta;
      });
    } else {
      // Coach: own presets + admin presets
      const [ownSnap, adminSnap] = await Promise.all([
        db.collection('presets').where('createdBy', '==', req.user.uid).get(),
        db.collection('presets').where('creatorRole', '==', 'super_admin').get(),
      ]);
      const seen = new Set();
      [...ownSnap.docs, ...adminSnap.docs].forEach(d => {
        if (!seen.has(d.id)) { seen.add(d.id); presets.push({ id: d.id, ...d.data() }); }
      });
      presets.sort((a, b) => {
        const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return tb - ta;
      });
    }

    res.json(presets);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Create preset ───────────────────────────────────────────────────────── */
router.post('/', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const { name } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });

    const ref = db.collection('presets').doc();
    const data = {
      name: name.trim(),
      createdBy:   req.user.uid,
      creatorRole: req.user.role,
      createdAt:   new Date(),
    };
    await ref.set(data);
    res.status(201).json({ id: ref.id, ...data });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Get single preset (with folders + videos) ───────────────────────────── */
router.get('/:id', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });

    const [foldersSnap, videosSnap, materialsSnap] = await Promise.all([
      db.collection('preset_folders').where('presetId', '==', req.params.id).get(),
      db.collection('preset_videos').where('presetId', '==', req.params.id).get(),
      db.collection('preset_materials').where('presetId', '==', req.params.id).get(),
    ]);

    const folders   = foldersSnap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
    const videos    = videosSnap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
    const materials = materialsSnap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

    res.json({ ...preset, folders, videos, materials });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Update preset name ──────────────────────────────────────────────────── */
router.put('/:id', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });

    // Only creator or admin can edit
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can edit this preset' });

    const { name } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });

    await db.collection('presets').doc(req.params.id).update({ name: name.trim() });
    res.json({ message: 'Preset updated' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Delete preset ───────────────────────────────────────────────────────── */
router.delete('/:id', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can delete this preset' });

    const batch = db.batch();

    // Delete folders
    const foldersSnap = await db.collection('preset_folders').where('presetId', '==', req.params.id).get();
    foldersSnap.docs.forEach(d => batch.delete(d.ref));

    // Delete videos
    const videosSnap = await db.collection('preset_videos').where('presetId', '==', req.params.id).get();
    videosSnap.docs.forEach(d => batch.delete(d.ref));

    // Delete preset itself
    batch.delete(db.collection('presets').doc(req.params.id));
    await batch.commit();

    res.json({ message: 'Preset deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Add folder ──────────────────────────────────────────────────────────── */
router.post('/:id/folders', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can edit this preset' });

    const { name } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });

    // Get max orderIndex
    const snap = await db.collection('preset_folders').where('presetId', '==', req.params.id).get();
    const maxOrder = snap.docs.reduce((m, d) => Math.max(m, d.data().orderIndex ?? 0), -1);

    const ref = db.collection('preset_folders').doc();
    const data = { presetId: req.params.id, name: name.trim(), orderIndex: maxOrder + 1, createdAt: new Date() };
    await ref.set(data);
    res.status(201).json({ id: ref.id, ...data });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Rename folder ───────────────────────────────────────────────────────── */
router.put('/:id/folders/:fid', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can edit this preset' });

    const { name } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });

    await db.collection('preset_folders').doc(req.params.fid).update({ name: name.trim() });
    res.json({ message: 'Folder renamed' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Delete folder (videos become root-level) ────────────────────────────── */
router.delete('/:id/folders/:fid', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can edit this preset' });

    const writeBatch = db.batch();

    // Move videos in this folder to root (folderId = null)
    const videosSnap = await db.collection('preset_videos')
      .where('presetId', '==', req.params.id)
      .where('folderId', '==', req.params.fid).get();
    videosSnap.docs.forEach(d => writeBatch.update(d.ref, { folderId: null }));

    writeBatch.delete(db.collection('preset_folders').doc(req.params.fid));
    await writeBatch.commit();

    res.json({ message: 'Folder deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Add video to preset ─────────────────────────────────────────────────── */
router.post('/:id/videos', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can edit this preset' });

    const { videoId, videoTitle, thumbnailUrl, videoUrl, folderId } = req.body;
    if (!videoId) return res.status(400).json({ error: 'videoId is required' });

    // Check for duplicate
    const existing = await db.collection('preset_videos')
      .where('presetId', '==', req.params.id)
      .where('videoId', '==', videoId).get();
    if (!existing.empty) return res.status(409).json({ error: 'Video already in preset' });

    // Get max orderIndex within folderId scope
    let query = db.collection('preset_videos').where('presetId', '==', req.params.id);
    if (folderId) query = query.where('folderId', '==', folderId);
    const snap = await query.get();
    const maxOrder = snap.docs.reduce((m, d) => Math.max(m, d.data().orderIndex ?? 0), -1);

    const ref = db.collection('preset_videos').doc();
    const data = {
      presetId: req.params.id,
      folderId:  folderId || null,
      videoId,
      videoTitle: videoTitle || '',
      thumbnailUrl: thumbnailUrl || '',
      videoUrl:  videoUrl || '',
      orderIndex: maxOrder + 1,
      addedAt:   new Date(),
    };
    await ref.set(data);
    res.status(201).json({ id: ref.id, ...data });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Remove video from preset ────────────────────────────────────────────── */
router.delete('/:id/videos/:vid', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can edit this preset' });

    await db.collection('preset_videos').doc(req.params.vid).delete();
    res.json({ message: 'Video removed from preset' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Move video to different folder ─────────────────────────────────────── */
router.patch('/:id/videos/:vid/move', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can edit this preset' });

    const { folderId } = req.body;
    await db.collection('preset_videos').doc(req.params.vid).update({
      folderId: folderId || null,
    });
    res.json({ message: 'Video moved' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Add material to preset ──────────────────────────────────────────────── */
router.post('/:id/materials', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can edit this preset' });

    const { fileKey, fileUrl, title, folderId } = req.body;
    if (!fileUrl || !title) return res.status(400).json({ error: 'fileUrl and title are required' });

    // Prevent duplicates
    const existing = await db.collection('preset_materials')
      .where('presetId', '==', req.params.id)
      .where('fileKey', '==', fileKey || fileUrl)
      .limit(1).get();
    if (!existing.empty) return res.status(409).json({ error: 'Material already in preset' });

    const countSnap = await db.collection('preset_materials').where('presetId', '==', req.params.id).get();
    const ref = db.collection('preset_materials').doc();
    const data = {
      presetId: req.params.id,
      fileKey: fileKey || fileUrl,
      fileUrl,
      title,
      folderId: folderId || null,
      orderIndex: countSnap.size,
      addedBy: req.user.uid,
      addedAt: new Date(),
    };
    await ref.set(data);
    res.status(201).json({ id: ref.id, ...data });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Remove material from preset ─────────────────────────────────────────── */
router.delete('/:id/materials/:mid', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can edit this preset' });

    await db.collection('preset_materials').doc(req.params.mid).delete();
    res.json({ message: 'Material removed' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Reorder folders and videos ──────────────────────────────────────────── */
router.put('/:id/reorder', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });
    if (req.user.role !== 'super_admin' && preset.createdBy !== req.user.uid)
      return res.status(403).json({ error: 'Only creator can edit this preset' });

    // { folders: [{ id, orderIndex }], videos: [{ id, orderIndex, folderId }] }
    const { folders = [], videos = [] } = req.body;
    const writeBatch = db.batch();

    folders.forEach(({ id, orderIndex }) => {
      writeBatch.update(db.collection('preset_folders').doc(id), { orderIndex });
    });
    videos.forEach(({ id, orderIndex, folderId }) => {
      writeBatch.update(db.collection('preset_videos').doc(id), {
        orderIndex,
        ...(folderId !== undefined ? { folderId: folderId || null } : {}),
      });
    });

    await writeBatch.commit();
    res.json({ message: 'Reordered' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ── Apply preset to batch ───────────────────────────────────────────────── */
router.post('/:id/apply', authenticate, requireRole('super_admin', 'coach'), async (req, res) => {
  try {
    const preset = await getPresetWithAuth(req.params.id, req.user);
    if (!preset) return res.status(404).json({ error: 'Preset not found or not authorised' });

    const { batchId, subjectName } = req.body;
    if (!batchId) return res.status(400).json({ error: 'batchId is required' });

    // Fetch all preset videos
    const videosSnap = await db.collection('preset_videos')
      .where('presetId', '==', req.params.id).get();
    const presetVideos = videosSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    if (presetVideos.length === 0) return res.json({ assigned: 0, skipped: 0 });

    // Fetch folder names for virtualCollectionName
    const foldersSnap = await db.collection('preset_folders')
      .where('presetId', '==', req.params.id).get();
    const folderMap = {};
    foldersSnap.docs.forEach(d => { folderMap[d.id] = d.data().name; });

    // For each preset video, assign to batch (skip duplicates)
    let assigned = 0;
    let skipped  = 0;
    const now    = new Date().toISOString();

    const writeBatch = db.batch();

    for (const pv of presetVideos) {
      const existing = await db.collection('course_videos')
        .where('videoId', '==', pv.videoId)
        .where('batchId', '==', batchId)
        .limit(1).get();

      if (!existing.empty) { skipped++; continue; }

      const ref = db.collection('course_videos').doc();
      writeBatch.set(ref, {
        videoId:               pv.videoId,
        batchId,
        subjectName:           subjectName || '',
        virtualCollectionName: pv.folderId ? (folderMap[pv.folderId] || '') : '',
        assignedAt:            now,
        assignedBy:            req.user.uid,
        fromPreset:            req.params.id,
        presetName:            preset.name,
      });
      assigned++;
    }

    await writeBatch.commit();

    // Also assign preset materials to the batch
    const materialsSnap = await db.collection('preset_materials')
      .where('presetId', '==', req.params.id).get();
    const presetMaterials = materialsSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    if (presetMaterials.length > 0) {
      const matBatch = db.batch();
      for (const pm of presetMaterials) {
        // Skip if already assigned (match by fileKey + batchId)
        const existingMat = await db.collection('materials')
          .where('ftpFileKey', '==', pm.fileKey)
          .where('batchId', '==', batchId)
          .limit(1).get();
        if (!existingMat.empty) continue;

        const matRef = db.collection('materials').doc();
        const ext = (pm.fileKey || '').split('.').pop()?.toLowerCase() || '';
        const extMap = { pdf: 'pdf', ppt: 'slides', pptx: 'slides', doc: 'notes', docx: 'notes', txt: 'notes' };
        matBatch.set(matRef, {
          title: pm.title,
          subjectId: subjectName || 'admin',
          batchId,
          folderId: null,
          fileType: extMap[ext] || 'notes',
          mediaType: 'notes',
          fileUrl: pm.fileUrl,
          fileSize: '',
          isLink: true,
          ftpFileKey: pm.fileKey,
          fromPreset: req.params.id,
          uploadedBy: req.user.uid,
          uploadedAt: now,
        });
      }
      await matBatch.commit();
    }

    res.json({ assigned, skipped, total: presetVideos.length, materialsAssigned: presetMaterials.length });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;