import { NextRequest } from 'next/server';
import { bumpCatalogVersion, getSql } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return withAuth(req, async () => {
    const { id } = await context.params;
    const sql = getSql();

    const rows = (await sql`
      UPDATE tracks
      SET is_favorite = NOT is_favorite
      WHERE id = ${id}
      RETURNING id, is_favorite
    `) as Array<{ id: string; is_favorite: boolean }>;

    if (!rows[0]) {
      return jsonError('Track not found', 404);
    }

    const catalogVersion = await bumpCatalogVersion(sql);
    return jsonOk({ ...rows[0], catalogVersion });
  });
}
