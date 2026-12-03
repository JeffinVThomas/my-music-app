import { NextRequest } from 'next/server';
import { getSql, isTrackId } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, withAdmin } from '@/lib/http';
import { finishTrackDeletion } from '@/lib/storageRecovery';

export const OPTIONS = corsOptions;
type Deletion = { id: string; b2_key: string; catalogVersion: number };

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withAdmin(req, async () => {
    const { id } = await params;
    if (!isTrackId(id)) return jsonError('Invalid track id');

    const sql = getSql();
    const changed = await sql`
      WITH marked AS (
        UPDATE tracks SET deletion_pending = true
        WHERE id = ${id} AND NOT deletion_pending RETURNING id, b2_key
      ), version AS (
        UPDATE library_meta SET catalog_version = catalog_version + 1, updated_at = NOW()
        WHERE id = 1 AND EXISTS (SELECT FROM marked) RETURNING catalog_version
      )
      SELECT marked.*, version.catalog_version AS "catalogVersion" FROM marked CROSS JOIN version
    ` as Deletion[];
    let [track] = changed;
    if (!track) {
      const [pending] = await sql`
        SELECT t.id, t.b2_key, m.catalog_version AS "catalogVersion"
        FROM tracks t CROSS JOIN library_meta m
        WHERE t.id = ${id} AND t.deletion_pending AND m.id = 1
      ` as Deletion[];
      if (!pending) return jsonError('Track not found', 404);
      track = pending;
    }

    let storageCleanupPending = false;
    try {
      await finishTrackDeletion(sql, track);
    } catch (err) {
      storageCleanupPending = true;
      console.error('Music Vault track delete cleanup pending', err instanceof Error ? err.name : 'UnknownError');
    }
    // The catalog already excludes the song. Cleanup can be retried without restoring the row.
    return jsonOk({ deleted: true, id, catalogVersion: track.catalogVersion, storageCleanupPending },
      storageCleanupPending ? 202 : 200);
  });
}
