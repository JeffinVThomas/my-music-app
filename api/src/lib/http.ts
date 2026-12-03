import { NextRequest, NextResponse } from 'next/server';
import { AuthPayload, verifyAuthToken } from './auth';
import { getSql } from './db';

function getCorsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': process.env.ALLOWED_ORIGIN?.trim() || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'private, no-store',
  };
}

export function corsOptions(): NextResponse {
  return new NextResponse(null, { status: 204, headers: getCorsHeaders() });
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: getCorsHeaders() });
}

export function jsonError(message: string, status = 400, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json({ error: message }, { status, headers: { ...getCorsHeaders(), ...headers } });
}

class InvalidBodyError extends Error {}

export async function parseJsonBody(req: NextRequest, allowEmpty = false): Promise<Record<string, unknown>> {
  try {
    const text = await req.text();
    if (allowEmpty && !text.trim()) return {};
    const raw: unknown = JSON.parse(text);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return raw as Record<string, unknown>;
    }
  } catch {
    // Return the same response for unparseable and non-object bodies.
  }
  throw new InvalidBodyError('Expected a JSON object');
}

export function routeError(err: unknown): NextResponse {
  if (err instanceof InvalidBodyError) return jsonError(err.message, 400);
  console.error('Music Vault API request failed', err instanceof Error ? err.name : 'UnknownError');
  return jsonError('Internal server error', 500);
}

export async function withAuth(
  req: NextRequest,
  handler: (auth: AuthPayload) => Promise<NextResponse>
): Promise<NextResponse> {
  const match = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i);
  if (!match) return jsonError('Missing Bearer token', 401);

  let identity: { userId: number; sessionId: string };
  try {
    identity = await verifyAuthToken(match[1]);
  } catch {
    return jsonError('Invalid or expired session', 401);
  }

  try {
    const sql = getSql();
    const [user] = await sql`
      SELECT u.username, u.role
      FROM auth_sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ${identity.sessionId} AND s.user_id = ${identity.userId}
        AND s.expires_at > NOW()
    `;
    if (!user) return jsonError('Invalid or expired session', 401);
    return await handler({
      ...identity,
      username: user.username,
      role: user.role === 'admin' ? 'admin' : 'user',
    });
  } catch (err) {
    return routeError(err);
  }
}

export async function withAdmin(
  req: NextRequest,
  handler: (auth: AuthPayload) => Promise<NextResponse>
): Promise<NextResponse> {
  return withAuth(req, async (auth) => auth.role === 'admin'
    ? handler(auth)
    : jsonError('Admin access required', 403));
}
