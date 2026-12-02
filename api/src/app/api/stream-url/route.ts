import { NextRequest } from 'next/server';
import { isValidTrackKey, signStreamUrl } from '@/lib/b2';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;

const STREAM_URL_TTL_SECONDS = 3600;

export async function POST(req: NextRequest) {
  return withAuth(req, async () => {
    const body = await parseJsonBody(req);
    const b2Key = typeof body.b2Key === 'string' ? body.b2Key.trim() : '';

    if (!isValidTrackKey(b2Key)) {
      return jsonError('Invalid b2Key', 400);
    }

    // Signed directly from validated JWT + b2Key without waking Neon DB
    const url = await signStreamUrl(b2Key, STREAM_URL_TTL_SECONDS);
    return jsonOk({ url, expiresIn: STREAM_URL_TTL_SECONDS });
  });
}
