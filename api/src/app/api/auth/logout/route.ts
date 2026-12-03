import { NextRequest } from 'next/server';
import { getSql } from '@/lib/db';
import { corsOptions, jsonOk, withAuth } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function POST(req: NextRequest) {
  return withAuth(req, async ({ userId, sessionId }) => {
    const sql = getSql();
    await sql`DELETE FROM auth_sessions WHERE id = ${sessionId} AND user_id = ${userId}`;
    return jsonOk({ signedOut: true });
  });
}
