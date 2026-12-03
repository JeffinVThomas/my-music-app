import { NextRequest } from 'next/server';
import { isValidTrackKey, readTrackObject } from '@/lib/b2';
import { getSql, isTrackId } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAdmin, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function GET(req: NextRequest) {
  return withAuth(req, async ({ userId }) => {
    const version = req.nextUrl.searchParams.get('version');
    const number = version ? Number(version) : null;
    const clientVersion = number !== null && Number.isInteger(number) && number > 0 && number <= 2147483647
      ? number : null;
    const sql = getSql();
    const [snapshot] = await sql`
      SELECT m.catalog_version AS "catalogVersion",
        COALESCE(m.catalog_version = ${clientVersion}::integer, false) AS "upToDate",
        CASE WHEN m.catalog_version = ${clientVersion}::integer THEN NULL ELSE (
          SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.title, t.id), '[]'::jsonb)
          FROM (
            SELECT t.id, t.b2_key, t.title, t.artist, t.album, t.duration_sec, t.bitrate_kbps,
              t.file_size::text AS file_size, t.mime_type, t.play_count,
              (f.track_id IS NOT NULL) AS is_favorite
            FROM tracks t
            LEFT JOIN user_track_favorites f ON f.track_id = t.id AND f.user_id = ${userId}
            WHERE NOT t.deletion_pending
          ) t
        ) END AS tracks
      FROM library_meta m WHERE m.id = 1
    `;
    if (!snapshot) return jsonError('Catalog not initialized', 503);
    const { upToDate, catalogVersion, tracks } = snapshot;
    return jsonOk(upToDate ? { upToDate, catalogVersion } : { upToDate, catalogVersion, tracks });
  });
}

function trimText(value: unknown): string | null {
  return typeof value === 'string' ? value.trim() || null : null;
}

function metadataNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 2147483647
    ? Math.round(value) : null;
}

export async function POST(req: NextRequest) {
  return withAdmin(req, async ({ userId }) => {
    const body = await parseJsonBody(req);
    const id = body.id;
    const b2Key = trimText(body.b2_key);
    const title = trimText(body.title);
    const originalName = trimText(body.original_filename) ?? title;
    const artist = trimText(body.artist);
    const album = trimText(body.album);
    if (!isTrackId(id) || !b2Key || !isValidTrackKey(b2Key) || !title || !originalName ||
        [title, originalName, artist, album].some((field) => (field?.length ?? 0) > 255)) {
      return jsonError('Invalid track payload');
    }

    const sql = getSql();
    const [existing] = await sql`
      SELECT t.id, t.b2_key, t.title, t.artist, t.album, t.duration_sec, t.bitrate_kbps,
        t.file_size::text AS file_size, t.mime_type, t.play_count, (f.track_id IS NOT NULL) AS is_favorite,
        m.catalog_version
      FROM tracks t CROSS JOIN library_meta m
      LEFT JOIN user_track_favorites f ON f.user_id = ${userId} AND f.track_id = ${id}
      WHERE t.id = ${id} AND t.b2_key = ${b2Key} AND NOT t.deletion_pending AND m.id = 1
    `;
    if (existing) {
      const { catalog_version, ...track } = existing;
      return jsonOk({ track, catalogVersion: catalog_version });
    }
    const [reservation] = await sql`
      SELECT mime_type FROM pending_uploads
      WHERE id = ${id} AND b2_key = ${b2Key} AND user_id = ${userId} AND expires_at > NOW()
    `;
    if (!reservation) return jsonError('Upload reservation is missing or expired', 409);

    const object = await readTrackObject(b2Key);
    if (!object || !Number.isSafeInteger(object.size) || object.size <= 0 ||
        object.mimeType?.split(';')[0].toLowerCase() !== reservation.mime_type) {
      return jsonError('Upload is not ready or has an invalid content type', 409);
    }
    const duration = metadataNumber(body.duration_sec);
    const bitrate = metadataNumber(body.bitrate_kbps);
    const [result] = await sql`
      WITH reservation AS (
        SELECT id, b2_key, mime_type FROM pending_uploads
        WHERE id = ${id} AND b2_key = ${b2Key} AND user_id = ${userId} AND expires_at > NOW()
        FOR UPDATE
      ), inserted AS (
        INSERT INTO tracks (id, b2_key, title, artist, album, duration_sec, bitrate_kbps, file_size, mime_type, original_filename)
        SELECT id, b2_key, ${title}, ${artist}, ${album}, ${duration}, ${bitrate}, ${object.size}, mime_type, ${originalName}
        FROM reservation
        ON CONFLICT DO NOTHING
        RETURNING id, b2_key, title, artist, album, duration_sec, bitrate_kbps,
          file_size::text AS file_size, mime_type, play_count, false AS is_favorite
      ), consumed AS (
        DELETE FROM pending_uploads p USING inserted i WHERE p.id = i.id RETURNING p.id
      ), version AS (
        UPDATE library_meta SET catalog_version = catalog_version + 1, updated_at = NOW()
        WHERE id = 1 AND EXISTS (SELECT FROM inserted) RETURNING catalog_version
      )
      SELECT to_jsonb(i) AS track, v.catalog_version AS "catalogVersion" FROM inserted i CROSS JOIN version v
    `;
    return result ? jsonOk(result, 201) : jsonError('Reservation expired or track already exists. Retry registration.', 409);
  });
}
