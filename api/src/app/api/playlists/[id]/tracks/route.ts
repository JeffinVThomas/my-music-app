import { NextRequest } from 'next/server';
import { getSql, isPositiveId, isTrackId } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;
type RouteContext = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: RouteContext) {
  return withAuth(req, async ({ userId }) => {
    const { id } = await params;
    const { trackId } = await parseJsonBody(req);
    if (!isPositiveId(id) || !isTrackId(trackId)) return jsonError('Invalid playlistId or trackId');
    const playlistId = Number(id);

    const sql = getSql();
    const [result] = await sql`
      WITH owned AS (
        SELECT id FROM playlists WHERE id = ${playlistId} AND user_id = ${userId}
      ), available AS (
        SELECT id FROM tracks WHERE id = ${trackId} AND NOT deletion_pending
      ), added AS (
        INSERT INTO playlist_tracks (playlist_id, track_id, position)
        SELECT owned.id, available.id,
          COALESCE((SELECT MAX(position) + 1 FROM playlist_tracks WHERE playlist_id = owned.id), 0)
        FROM owned CROSS JOIN available
        ON CONFLICT (playlist_id, track_id) DO NOTHING
        RETURNING track_id
      )
      SELECT EXISTS (SELECT FROM owned) AS owned, EXISTS (SELECT FROM available) AS available,
        EXISTS (SELECT FROM added) AS inserted
    `;
    if (!result.owned) return jsonError('Playlist not found', 404);
    if (!result.available) return jsonError('Track not found', 404);
    return jsonOk({ added: true, playlistId, trackId }, result.inserted ? 201 : 200);
  });
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  return withAuth(req, async ({ userId }) => {
    const { id } = await params;
    const trackId = req.nextUrl.searchParams.get('trackId');
    if (!isPositiveId(id) || !isTrackId(trackId)) return jsonError('Invalid playlistId or trackId');
    const playlistId = Number(id);

    const sql = getSql();
    const [result] = await sql`
      WITH owned AS (
        SELECT id FROM playlists WHERE id = ${playlistId} AND user_id = ${userId}
      ), removed AS (
        DELETE FROM playlist_tracks pt USING owned
        WHERE pt.playlist_id = owned.id AND pt.track_id = ${trackId} RETURNING pt.track_id
      )
      SELECT EXISTS (SELECT FROM owned) AS owned
    `;
    return result.owned ? jsonOk({ removed: true, playlistId, trackId }) : jsonError('Playlist not found', 404);
  });
}
