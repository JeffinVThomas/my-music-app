import { NextRequest } from 'next/server';
import { getSql } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function GET(req: NextRequest) {
  return withAuth(req, async () => {
    const sql = getSql();
    const playlists = await sql`
      SELECT
        p.id,
        p.name,
        p.created_at,
        COALESCE(
          ARRAY_AGG(pt.track_id ORDER BY pt.position, pt.added_at)
          FILTER (WHERE pt.track_id IS NOT NULL),
          '{}'
        ) AS track_ids
      FROM playlists p
      LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
      GROUP BY p.id
      ORDER BY p.created_at ASC
    `;
    return jsonOk({ playlists });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(req, async () => {
    const body = await parseJsonBody(req);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) {
      return jsonError('Playlist name (1-100 chars) is required', 400);
    }

    const sql = getSql();
    const rows = (await sql`
      INSERT INTO playlists (name)
      VALUES (${name})
      RETURNING id, name, created_at
    `) as Array<{ id: number; name: string; created_at: string }>;
    return jsonOk({ playlist: { ...rows[0], track_ids: [] } }, 201);
  });
}
