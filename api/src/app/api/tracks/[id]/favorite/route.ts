import { NextRequest } from 'next/server';
import { getSql, isTrackId } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withAuth(req, async ({ userId }) => {
    const { id } = await params;
    if (!isTrackId(id)) return jsonError('Invalid track id');
    // Existing APKs send an empty body; new clients should send the desired state for safe retries.
    const body = await parseJsonBody(req, true);
    if (body.isFavorite !== undefined && typeof body.isFavorite !== 'boolean') {
      return jsonError('isFavorite must be a boolean');
    }
    const desired = typeof body.isFavorite === 'boolean' ? body.isFavorite : null;
    const sql = getSql();
    const [row] = await sql`
      WITH requested AS (
        SELECT t.id,
          COALESCE(${desired}::boolean, NOT EXISTS (
            SELECT 1 FROM user_track_favorites f WHERE f.track_id = t.id AND f.user_id = ${userId}
          )) AS desired
        FROM tracks t WHERE t.id = ${id} AND NOT t.deletion_pending
      ), added AS (
        INSERT INTO user_track_favorites (user_id, track_id)
        SELECT ${userId}, id FROM requested WHERE desired
        ON CONFLICT (user_id, track_id) DO NOTHING RETURNING track_id
      ), removed AS (
        DELETE FROM user_track_favorites f USING requested r
        WHERE f.user_id = ${userId} AND f.track_id = r.id AND NOT r.desired RETURNING f.track_id
      ), version AS (
        UPDATE library_meta SET catalog_version = catalog_version + 1, updated_at = NOW()
        WHERE id = 1 AND (EXISTS (SELECT FROM added) OR EXISTS (SELECT FROM removed))
        RETURNING catalog_version
      )
      SELECT r.id, r.desired AS is_favorite,
        COALESCE((SELECT catalog_version FROM version), m.catalog_version) AS "catalogVersion"
      FROM requested r CROSS JOIN library_meta m WHERE m.id = 1
    `;
    return row ? jsonOk(row) : jsonError('Track not found', 404);
  });
}
