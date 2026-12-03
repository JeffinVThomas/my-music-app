import 'dotenv/config';
import pg from 'pg';

export function createDbClient() {
  const connectionString = (process.env.DATABASE_URL || '').trim();
  if (!connectionString || connectionString.includes('PASTE_')) {
    throw new Error('Set DATABASE_URL in uploader/.env first.');
  }

  const url = new URL(connectionString);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!loopback) {
    for (const name of ['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']) {
      url.searchParams.delete(name);
    }
  }
  return new pg.Client({
    connectionString: loopback ? connectionString : url.toString(),
    ssl: loopback ? false : { rejectUnauthorized: true },
    statement_timeout: 30000,
    connectionTimeoutMillis: 10000,
  });
}

export async function withDb(work) {
  const client = createDbClient();
  try {
    await client.connect();
    return await work(client);
  } finally {
    await client.end();
  }
}

export async function inTransaction(client, work) {
  await client.query('BEGIN');
  try {
    const result = await work();
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}
