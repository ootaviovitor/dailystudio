import type { UploadStore } from './uploadStore.ts';

export async function cleanupUploads(
  store: UploadStore,
  deleteBlobs: (urls: string[]) => Promise<void>,
  now: Date,
  limit = 20,
) {
  const expired = await store.takeExpiredFiles(now, limit);
  if (expired.length) {
    try {
      await deleteBlobs(expired.map((file) => file.blobUrl));
      await store.deleteFiles(expired.map((file) => file.id));
    } catch {
      // A próxima limpeza tenta novamente.
    }
  }

  const consumed = await store.takeConsumedFiles(now, limit);
  if (consumed.length) {
    try {
      await deleteBlobs(consumed.map((file) => file.blobUrl));
    } catch {
      // O blob provavelmente já foi removido no consumo.
    }
    await store.deleteFiles(consumed.map((file) => file.id));
  }

  await store.deleteExpiredSessions(now);
}
