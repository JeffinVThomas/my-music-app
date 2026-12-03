import { deleteTrackObject } from './b2';
import type { SqlClient } from './db';

type StorageRecord = { id: string; b2_key: string };

export async function finishTrackDeletion(sql: SqlClient, track: StorageRecord) {
  await deleteTrackObject(track.b2_key);
  await sql`
    DELETE FROM tracks WHERE id = ${track.id} AND b2_key = ${track.b2_key} AND deletion_pending
  `;
}

export async function reconcileStorage(sql: SqlClient) {
  // Upload registration is disallowed after expiry. The grace also covers already-started PUTs.
  const [deletions, uploads] = await Promise.all([
    sql`SELECT id, b2_key FROM tracks WHERE deletion_pending ORDER BY id LIMIT 10`,
    sql`
      SELECT id, b2_key FROM pending_uploads WHERE expires_at < NOW() - INTERVAL '1 hour'
      ORDER BY expires_at, id LIMIT 10
    `,
  ]) as [StorageRecord[], StorageRecord[]];
  let deletionCount = 0;
  let uploadCount = 0;
  let failed = 0;
  for (const track of deletions) {
    try {
      await finishTrackDeletion(sql, track);
      deletionCount++;
    } catch {
      failed++;
    }
  }
  for (const upload of uploads) {
    try {
      await deleteTrackObject(upload.b2_key);
      await sql`DELETE FROM pending_uploads WHERE id = ${upload.id} AND b2_key = ${upload.b2_key}`;
      uploadCount++;
    } catch {
      failed++;
    }
  }
  return { completedTrackDeletes: deletionCount, clearedExpiredUploads: uploadCount, failed };
}
