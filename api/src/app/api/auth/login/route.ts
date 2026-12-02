import { NextRequest } from 'next/server';
import { signAuthToken, UserRole, verifyPassword } from '@/lib/auth';
import { getSql } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function POST(req: NextRequest) {
  try {
    const body = await parseJsonBody(req);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password) {
      return jsonError('Username and password are required', 400);
    }

    const sql = getSql();
    const rows = (await sql`
      SELECT id, username, password_hash, role
      FROM users
      WHERE username = ${username}
      LIMIT 1
    `) as Array<{ id: number; username: string; password_hash: string; role: string }>;

    const user = rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return jsonError('Invalid username or password', 401);
    }

    const role: UserRole = user.role === 'admin' ? 'admin' : 'user';
    const token = await signAuthToken({
      userId: user.id,
      username: user.username,
      role,
    });
    return jsonOk({
      token,
      user: { id: user.id, username: user.username, role },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Login failed';
    console.error('Login error:', message);
    return jsonError('Login failed', 500);
  }
}
