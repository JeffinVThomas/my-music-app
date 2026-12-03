import { NextRequest } from 'next/server';
import { isValidTrackKey, signStreamUrl } from '@/lib/b2';
import { getSql } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;
const STREAM_URL_TTL_SECONDS = 3600;

export async function POST(req: NextRequest) {
  return withAuth(req, async () => {
    const body = await parseJsonBody(req);
    const b2Key = typeof body.b2Key === 'string' ? body.b2Key.trim() : '';
    if (!isValidTrackKey(b2Key)) return jsonError('Invalid b2Key');
    // All signed-in users may play the shared catalog; deleted or pending tracks are excluded.
    const sql = getSql();
    const [track] = await sql`SELECT b2_key FROM tracks WHERE b2_key = ${b2Key} AND NOT deletion_pending`;
    if (!track) return jsonError('Track not found', 404);
    return jsonOk({ url: await signStreamUrl(track.b2_key, STREAM_URL_TTL_SECONDS), expiresIn: STREAM_URL_TTL_SECONDS });
  });
}
