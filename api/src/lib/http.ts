import { NextRequest, NextResponse } from 'next/server';
import { AuthPayload, verifyAuthToken } from './auth';

function getCorsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': process.env.ALLOWED_ORIGIN?.trim() || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };
}

export function corsOptions(): NextResponse {
  return new NextResponse(null, { status: 204, headers: getCorsHeaders() });
}

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: getCorsHeaders() });
}

export function jsonError(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status, headers: getCorsHeaders() });
}

export async function parseJsonBody(req: NextRequest): Promise<Record<string, unknown>> {
  const raw: unknown = await req.json();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

export async function withAuth(
  req: NextRequest,
  handler: (auth: AuthPayload) => Promise<NextResponse>
): Promise<NextResponse> {
  const header = req.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return jsonError('Missing Bearer token', 401);
  }

  let auth: AuthPayload;
  try {
    auth = await verifyAuthToken(match[1]);
  } catch {
    return jsonError('Invalid or expired token', 401);
  }

  try {
    return await handler(auth);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error('API route error:', message);
    return jsonError(message, 500);
  }
}

export async function withAdmin(
  req: NextRequest,
  handler: (auth: AuthPayload) => Promise<NextResponse>
): Promise<NextResponse> {
  return withAuth(req, async (auth) => {
    if (auth.role !== 'admin') {
      return jsonError('Admin access required', 403);
    }
    return handler(auth);
  });
}
