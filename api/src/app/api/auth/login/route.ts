import crypto from 'node:crypto';
import { isIP } from 'node:net';
import { NextRequest } from 'next/server';
import { SESSION_TTL_SECONDS, signAuthToken, UserRole, verifyPassword } from '@/lib/auth';
import { getSql, SqlClient } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, routeError } from '@/lib/http';

export const OPTIONS = corsOptions;
const ACCOUNT_ATTEMPTS = 10;
const IP_ATTEMPTS = 40;
const WINDOW_SECONDS = 15 * 60;

function rateKey(scope: 'account' | 'ip', value: string) {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) throw new Error('JWT_SECRET is not configured');
  return crypto.createHmac('sha256', secret).update(`${scope}:${value}`).digest('hex');
}

async function reserveAttempt(sql: SqlClient, key: string, limit: number) {
  const [bucket] = await sql`
    INSERT INTO login_rate_limits (key, attempts, window_started_at)
    VALUES (${key}, 1, NOW())
    ON CONFLICT (key) DO UPDATE
    SET attempts = CASE WHEN login_rate_limits.window_started_at <= NOW() - (${WINDOW_SECONDS} * INTERVAL '1 second')
      THEN 1 ELSE LEAST(login_rate_limits.attempts + 1, ${limit + 1}) END,
        window_started_at = CASE WHEN login_rate_limits.window_started_at <= NOW() - (${WINDOW_SECONDS} * INTERVAL '1 second')
      THEN NOW() ELSE login_rate_limits.window_started_at END
    RETURNING attempts, GREATEST(1, CEIL(EXTRACT(EPOCH FROM
      (window_started_at + (${WINDOW_SECONDS} * INTERVAL '1 second') - NOW())))) AS retry_after
  `;
  return bucket.attempts > limit ? String(bucket.retry_after) : null;
}

function throttled(retryAfter: string) {
  return jsonError('Too many sign-in attempts. Try again later.', 429, { 'Retry-After': retryAfter });
}

export async function POST(req: NextRequest) {
  try {
    const body = await parseJsonBody(req);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || username.length > 128 || !password || password.length > 1024) {
      return jsonError('Valid username and password are required', 400);
    }

    const sql = getSql();
    // Only trust the platform-supplied source-IP header on Vercel.
    const ip = process.env.VERCEL === '1' ? req.headers.get('x-vercel-forwarded-for')?.trim() : undefined;
    if (ip && isIP(ip)) {
      const retry = await reserveAttempt(sql, rateKey('ip', ip), IP_ATTEMPTS);
      if (retry) return throttled(retry);
    }
    const key = rateKey('account', username.toLowerCase());
    const retry = await reserveAttempt(sql, key, ACCOUNT_ATTEMPTS);
    if (retry) return throttled(retry);

    const [user] = await sql`
      SELECT id, username, password_hash, role FROM users WHERE username = ${username} LIMIT 1
    `;
    const valid = await verifyPassword(password, user?.password_hash);
    if (!user || !valid) return jsonError('Invalid username or password', 401);

    const role: UserRole = user.role === 'admin' ? 'admin' : 'user';
    const sessionId = crypto.randomUUID();
    const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
    const token = await signAuthToken(user.id, sessionId, expiresAt);
    await sql.transaction([
      sql`DELETE FROM auth_sessions WHERE user_id = ${user.id} AND expires_at <= NOW()`,
      sql`INSERT INTO auth_sessions (id, user_id, expires_at) VALUES (${sessionId}, ${user.id}, TO_TIMESTAMP(${expiresAt}))`,
      sql`DELETE FROM login_rate_limits WHERE key = ${key}`,
    ]);
    return jsonOk({ token, user: { id: user.id, username: user.username, role } });
  } catch (err) {
    return routeError(err);
  }
}
