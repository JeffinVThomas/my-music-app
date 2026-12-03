import { NextRequest } from 'next/server';
import { getSql } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function GET(req: NextRequest) {
  return withAuth(req, async ({ userId }) => {
    const sql = getSql();
    const playlists = await sql`
      SELECT p.id, p.name, p.created_at,
        COALESCE(ARRAY_AGG(pt.track_id ORDER BY pt.position, pt.added_at, pt.track_id)
          FILTER (WHERE t.id IS NOT NULL), '{}') AS track_ids
      FROM playlists p
      LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
      LEFT JOIN tracks t ON t.id = pt.track_id AND NOT t.deletion_pending
      WHERE p.user_id = ${userId}
      GROUP BY p.id
      ORDER BY p.created_at ASC, p.id ASC
    `;
    return jsonOk({ playlists });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(req, async ({ userId }) => {
    const body = await parseJsonBody(req);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) return jsonError('Playlist name (1-100 chars) is required');
    const sql = getSql();
    const [playlist] = await sql`
      INSERT INTO playlists (name, user_id) VALUES (${name}, ${userId})
      RETURNING id, name, created_at
    `;
    return jsonOk({ playlist: { ...playlist, track_ids: [] } }, 201);
  });
}
