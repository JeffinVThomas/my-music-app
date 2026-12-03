import { NextRequest } from 'next/server';
import { getSql, isPositiveId } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;
type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  return withAuth(req, async ({ userId }) => {
    const { id } = await params;
    if (!isPositiveId(id)) return jsonError('Invalid playlist id');
    const body = await parseJsonBody(req);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) return jsonError('Playlist name (1-100 chars) is required');

    const sql = getSql();
    const [playlist] = await sql`
      UPDATE playlists SET name = ${name} WHERE id = ${Number(id)} AND user_id = ${userId}
      RETURNING id, name, created_at
    `;
    return playlist ? jsonOk({ playlist }) : jsonError('Playlist not found', 404);
  });
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  return withAuth(req, async ({ userId }) => {
    const { id } = await params;
    if (!isPositiveId(id)) return jsonError('Invalid playlist id');
    const playlistId = Number(id);
    const sql = getSql();
    const [row] = await sql`
      DELETE FROM playlists WHERE id = ${playlistId} AND user_id = ${userId} RETURNING id
    `;
    return row ? jsonOk({ deleted: true, id: playlistId }) : jsonError('Playlist not found', 404);
  });
}
