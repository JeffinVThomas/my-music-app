import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { SignJWT, jwtVerify } from 'jose';

export type UserRole = 'admin' | 'user';
export const SESSION_TTL_SECONDS = 7 * 24 * 3600;
const scrypt = promisify(crypto.scrypt);

export interface AuthPayload {
  userId: number;
  username: string;
  role: UserRole;
  sessionId: string;
}

function getSecretBytes(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) throw new Error('JWT_SECRET is not configured');
  return new TextEncoder().encode(secret);
}

export async function verifyPassword(password: string, storedHash?: string): Promise<boolean> {
  const pattern = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/i.exec(storedHash ?? '');
  const actual = (await scrypt(password, pattern?.[1] ?? 'music-vault-dummy-salt', 64)) as Buffer;
  const expected = pattern ? Buffer.from(pattern[2], 'hex') : Buffer.alloc(64);
  return crypto.timingSafeEqual(actual, expected) && !!pattern;
}

export async function signAuthToken(userId: number, sessionId: string, expiresAt: number): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setJti(sessionId)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(getSecretBytes());
}

export async function verifyAuthToken(token: string): Promise<{ userId: number; sessionId: string }> {
  const { payload } = await jwtVerify(token, getSecretBytes(), {
    algorithms: ['HS256'],
    requiredClaims: ['sub', 'jti', 'iat', 'exp'],
  });
  const userId = Number(payload.sub);
  if (!Number.isInteger(userId) || userId <= 0 || !payload.jti ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(payload.jti)) {
    throw new Error('Invalid token payload');
  }
  return { userId, sessionId: payload.jti };
}
