import { randomBytes, scryptSync } from 'node:crypto';
import { inTransaction, withDb } from './db.mjs';

async function main() {
  const flags = process.argv.slice(2);
  if (flags.length > 1 || (flags.length && flags[0] !== '--reset-password')) {
    throw new Error('Usage: npm run admin [-- --reset-password]');
  }
  const reset = flags.includes('--reset-password');
  const username = (process.env.ADMIN_USERNAME || '').trim();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!username || password.length < 12 || password.startsWith('PASTE_')) {
    throw new Error('Set ADMIN_USERNAME and a new ADMIN_PASSWORD of at least 12 characters.');
  }
  const salt = randomBytes(16).toString('hex');
  const hash = `scrypt$${salt}$${scryptSync(password, salt, 64).toString('hex')}`;

  await withDb((client) => inTransaction(client, async () => {
    if (!reset) {
      const result = await client.query(`
        INSERT INTO users (username, password_hash, role) VALUES ($1, $2, 'admin')
        ON CONFLICT (username) DO NOTHING
      `, [username, hash]);
      if (!result.rowCount) throw new Error('That username already exists; no account was changed.');
      console.log('Admin account created.');
      return;
    }
    const result = await client.query(`
      UPDATE users SET password_hash = $2 WHERE username = $1 AND role = 'admin' RETURNING id
    `, [username, hash]);
    if (!result.rows[0]) throw new Error('The specified account is not an existing admin.');
    await client.query('DELETE FROM auth_sessions WHERE user_id = $1', [result.rows[0].id]);
    console.log('Admin password reset and previous sessions revoked.');
  }));
}

main().catch((error) => {
  console.error('Admin operation failed:', error.message);
  process.exitCode = 1;
});
