import { NextRequest } from 'next/server';
import { isValidTrackKey } from '@/lib/b2';
import { bumpCatalogVersion, getCatalogVersion, getSql } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAdmin, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function GET(req: NextRequest) {
  return withAuth(req, async () => {
    const sql = getSql();
    const clientVersionParam = req.nextUrl.searchParams.get('version');
    const clientVersion = clientVersionParam ? Number(clientVersionParam) : null;
    const catalogVersion = await getCatalogVersion(sql);

    if (clientVersion !== null && Number.isInteger(clientVersion) && clientVersion === catalogVersion) {
      return jsonOk({ upToDate: true, catalogVersion });
    }

    const tracks = await sql`
      SELECT
        id,
        b2_key,
        title,
        artist,
        album,
        duration_sec,
        bitrate_kbps,
        file_size::text AS file_size,
        mime_type,
        is_favorite,
        play_count
      FROM tracks
      ORDER BY title ASC
    `;

    return jsonOk({ upToDate: false, catalogVersion, tracks });
  });
}

export async function POST(req: NextRequest) {
  return withAdmin(req, async () => {
    const body = await parseJsonBody(req);
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const b2Key = typeof body.b2_key === 'string' ? body.b2_key.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const artist = typeof body.artist === 'string' ? body.artist.trim() || null : null;
    const album = typeof body.album === 'string' ? body.album.trim() || null : null;
    const durationSec = typeof body.duration_sec === 'number' ? Math.round(body.duration_sec) : null;
    const bitrateKbps = typeof body.bitrate_kbps === 'number' ? Math.round(body.bitrate_kbps) : null;
    const fileSize = Number(body.file_size);
    const mimeType = typeof body.mime_type === 'string' ? body.mime_type.trim() : 'audio/mpeg';
    const originalFilename =
      typeof body.original_filename === 'string' ? body.original_filename.trim() : title;

    if (!id || !isValidTrackKey(b2Key) || !title || !Number.isFinite(fileSize) || fileSize <= 0) {
      return jsonError('Invalid track payload', 400);
    }

    const sql = getSql();
    const inserted = (await sql`
      INSERT INTO tracks (
        id, b2_key, title, artist, album,
        duration_sec, bitrate_kbps, file_size, mime_type, original_filename
      )
      VALUES (
        ${id}, ${b2Key}, ${title}, ${artist}, ${album},
        ${durationSec}, ${bitrateKbps}, ${fileSize}, ${mimeType}, ${originalFilename}
      )
      ON CONFLICT (id) DO NOTHING
      RETURNING id, b2_key, title, artist, album, duration_sec, bitrate_kbps, file_size::text, mime_type, is_favorite, play_count
    `) as Array<Record<string, unknown>>;

    const catalogVersion = await bumpCatalogVersion(sql);
    return jsonOk({ track: inserted[0] ?? null, catalogVersion }, 201);
  });
}
