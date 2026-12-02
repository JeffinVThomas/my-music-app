import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { getEnv } from './env';

export type UserRole = 'admin' | 'user';

export interface AuthPayload {
  userId: number;
  username: string;
  role: UserRole;
}

function getSecretBytes(): Uint8Array {
  return new TextEncoder().encode(getEnv().jwtSecret);
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (actual.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(actual, expected);
}

export async function signAuthToken(payload: AuthPayload): Promise<string> {
  return new SignJWT({ username: payload.username, role: payload.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(payload.userId))
    .setIssuedAt()
    .setExpirationTime('90d')
    .sign(getSecretBytes());
}

export async function verifyAuthToken(token: string): Promise<AuthPayload> {
  const { payload } = await jwtVerify(token, getSecretBytes(), {
    algorithms: ['HS256'],
  });
  const userId = Number(payload.sub);
  const username = typeof payload.username === 'string' ? payload.username : '';
  const role: UserRole = payload.role === 'admin' ? 'admin' : 'user';
  if (!Number.isInteger(userId) || !username) {
    throw new Error('Invalid token payload');
  }
  return { userId, username, role };
}
