import { NextRequest } from 'next/server';
import { getSql } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuth(req, async () => {
    const { id } = await context.params;
    const playlistId = Number(id);
    const body = await parseJsonBody(req);
    const trackId = typeof body.trackId === 'string' ? body.trackId.trim() : '';

    if (!Number.isInteger(playlistId) || playlistId <= 0 || !trackId) {
      return jsonError('Invalid playlistId or trackId', 400);
    }

    const sql = getSql();
    await sql`
      INSERT INTO playlist_tracks (playlist_id, track_id, position)
      VALUES (
        ${playlistId},
        ${trackId},
        COALESCE((SELECT MAX(position) + 1 FROM playlist_tracks WHERE playlist_id = ${playlistId}), 0)
      )
      ON CONFLICT (playlist_id, track_id) DO NOTHING
    `;
    return jsonOk({ added: true, playlistId, trackId }, 201);
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuth(req, async () => {
    const { id } = await context.params;
    const playlistId = Number(id);
    const trackId = req.nextUrl.searchParams.get('trackId')?.trim() || '';

    if (!Number.isInteger(playlistId) || playlistId <= 0 || !trackId) {
      return jsonError('Invalid playlistId or trackId', 400);
    }

    const sql = getSql();
    await sql`
      DELETE FROM playlist_tracks
      WHERE playlist_id = ${playlistId} AND track_id = ${trackId}
    `;
    return jsonOk({ removed: true, playlistId, trackId });
  });
}
