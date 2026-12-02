import { NextRequest } from 'next/server';
import { deleteTrackObject } from '@/lib/b2';
import { bumpCatalogVersion, getSql } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, withAdmin } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAdmin(req, async () => {
    const { id } = await context.params;
    if (!id) {
      return jsonError('Track id is required', 400);
    }

    const sql = getSql();
    const rows = (await sql`
      SELECT id, b2_key
      FROM tracks
      WHERE id = ${id}
      LIMIT 1
    `) as Array<{ id: string; b2_key: string }>;

    const track = rows[0];
    if (!track) {
      return jsonError('Track not found', 404);
    }

    await deleteTrackObject(track.b2_key);

    await sql`
      DELETE FROM tracks
      WHERE id = ${id}
    `;

    const catalogVersion = await bumpCatalogVersion(sql);
    return jsonOk({ deleted: true, id, catalogVersion });
  });
}
