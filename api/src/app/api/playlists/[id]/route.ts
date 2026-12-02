import { NextRequest } from 'next/server';
import { getSql } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuth(req, async () => {
    const { id } = await context.params;
    const playlistId = Number(id);
    if (!Number.isInteger(playlistId) || playlistId <= 0) {
      return jsonError('Invalid playlist id', 400);
    }

    const body = await parseJsonBody(req);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) {
      return jsonError('Playlist name (1-100 chars) is required', 400);
    }

    const sql = getSql();
    const rows = (await sql`
      UPDATE playlists
      SET name = ${name}
      WHERE id = ${playlistId}
      RETURNING id, name, created_at
    `) as Array<{ id: number; name: string; created_at: string }>;
    if (!rows[0]) {
      return jsonError('Playlist not found', 404);
    }
    return jsonOk({ playlist: rows[0] });
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuth(req, async () => {
    const { id } = await context.params;
    const playlistId = Number(id);
    if (!Number.isInteger(playlistId) || playlistId <= 0) {
      return jsonError('Invalid playlist id', 400);
    }

    const sql = getSql();
    const rows = (await sql`
      DELETE FROM playlists
      WHERE id = ${playlistId}
      RETURNING id
    `) as Array<{ id: number }>;
    if (!rows[0]) {
      return jsonError('Playlist not found', 404);
    }
    return jsonOk({ deleted: true, id: playlistId });
  });
}
