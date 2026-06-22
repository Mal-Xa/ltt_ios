const COACH_HIDDEN_BATCH_NAMES = new Set([
  'sisepsolutions',
]);

function normalizeBatchName(name) {
  return String(name || '').trim().toLowerCase();
}

function isCoachHiddenBatch(batch) {
  return COACH_HIDDEN_BATCH_NAMES.has(normalizeBatchName(batch?.name));
}

async function getHiddenBatchIds(db, batchIds) {
  if (!batchIds?.length) return [];
  const batchDocs = await Promise.all(
    batchIds.map((batchId) => db.collection('batches').doc(batchId).get())
  );
  const hiddenBatchIds = [];

  batchDocs.forEach((batchDoc) => {
    if (!batchDoc.exists) return;
    if (isCoachHiddenBatch(batchDoc.data())) hiddenBatchIds.push(batchDoc.id);
  });

  return hiddenBatchIds;
}

module.exports = {
  normalizeBatchName,
  isCoachHiddenBatch,
  getHiddenBatchIds,
};
