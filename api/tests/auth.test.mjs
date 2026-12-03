import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { signAuthToken, verifyAuthToken, verifyPassword } from '../src/lib/auth.ts';

test('password verification accepts the uploader format and rejects invalid credentials', async () => {
  const salt = '0123456789abcdef0123456789abcdef';
  const digest = crypto.scryptSync('test password', salt, 64).toString('hex');
  const stored = ['scrypt', salt, digest].join('$');
  assert.equal(await verifyPassword('test password', stored), true);
  assert.equal(await verifyPassword('wrong password', stored), false);
  assert.equal(await verifyPassword('test password'), false);
  assert.equal(await verifyPassword('test password', 'not-a-hash'), false);
});

test('auth tokens identify one user and one revocable session and expire', async () => {
  const original = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'synthetic-unit-test-secret-not-for-deployment';
  try {
    const sessionId = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const token = await signAuthToken(17, sessionId, now + 60);
    assert.deepEqual(await verifyAuthToken(token), { userId: 17, sessionId });
    await assert.rejects(verifyAuthToken(await signAuthToken(17, sessionId, now - 60)));
    await assert.rejects(verifyAuthToken(await signAuthToken(17, 'malformed-session-id', now + 60)));
  } finally {
    if (original === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = original;
  }
});
