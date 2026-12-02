import 'dotenv/config';
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

const { Client } = pg;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function validateEnv() {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (!databaseUrl || databaseUrl.includes('PASTE_')) {
    throw new Error(
      'Missing DATABASE_URL in D:\\my-music-app\\uploader\\.env. Paste your Neon connection string first.'
    );
  }
  const username = (process.env.ADMIN_USERNAME || 'jeffin').trim();
  const password = (process.env.ADMIN_PASSWORD || '').trim();
  return { databaseUrl, username, password };
}

async function insertTracksBatch(client, tracks) {
  const colsPerRow = 10;
  const batchSize = 100;
  let inserted = 0;

  for (let i = 0; i < tracks.length; i += batchSize) {
    const batch = tracks.slice(i, i + batchSize);
    const values = [];
    const placeholders = batch.map((t, rowIdx) => {
      const offset = rowIdx * colsPerRow;
      values.push(
        t.id,
        t.b2_key,
        t.title,
        t.artist ?? null,
        t.album ?? null,
        t.duration_sec ?? null,
        t.bitrate_kbps ?? null,
        t.file_size,
        t.mime_type,
        t.original_filename
      );
      const params = Array.from({ length: colsPerRow }, (_, c) => `$${offset + c + 1}`);
      return `(${params.join(', ')})`;
    });

    const sql = `
      INSERT INTO tracks (
        id, b2_key, title, artist, album,
        duration_sec, bitrate_kbps, file_size, mime_type, original_filename
      )
      VALUES ${placeholders.join(',\n')}
      ON CONFLICT (id) DO NOTHING
      RETURNING id;
    `;
    const res = await client.query(sql, values);
    inserted += res.rowCount || 0;
  }

  return inserted;
}

async function main() {
  const { databaseUrl, username, password } = validateEnv();
  const manifestPath = path.resolve('manifest.json');
  const schemaPath = path.resolve('schema.sql');

  const [manifestRaw, schemaSql] = await Promise.all([
    fsp.readFile(manifestPath, 'utf8'),
    fsp.readFile(schemaPath, 'utf8'),
  ]);
  const tracks = JSON.parse(manifestRaw);

  const client = new Client({
    connectionString: databaseUrl,
    ssl: databaseUrl.includes('localhost') ? false : { rejectUnauthorized: true },
  });

  await client.connect();
  try {
    console.log('Applying Neon schema...');
    await client.query(schemaSql);

    await client.query('BEGIN');

    const insertedCount = await insertTracksBatch(client, tracks);

    if (insertedCount > 0) {
      await client.query(
        'UPDATE library_meta SET catalog_version = catalog_version + 1, updated_at = NOW() WHERE id = 1;'
      );
    }

    const existingUsers = await client.query('SELECT COUNT(*)::int AS cnt FROM users;');
    const userExists = (existingUsers.rows[0]?.cnt || 0) > 0;

    if (password && !password.startsWith('PASTE_')) {
      const passwordHash = hashPassword(password);
      await client.query(
        `INSERT INTO users (username, password_hash, role)
         VALUES ($1, $2, 'admin')
         ON CONFLICT (username) DO UPDATE
         SET password_hash = EXCLUDED.password_hash, role = 'admin';`,
        [username, passwordHash]
      );
      console.log(`Admin user "${username}" saved/updated in users table.`);
    } else if (!userExists) {
      throw new Error(
        'No users exist yet and ADMIN_PASSWORD is missing in .env. Set ADMIN_PASSWORD and re-run.'
      );
    }

    await client.query('COMMIT');

    const [totalRes, metaRes] = await Promise.all([
      client.query('SELECT COUNT(*)::int AS total FROM tracks;'),
      client.query('SELECT catalog_version FROM library_meta WHERE id = 1;'),
    ]);

    console.log('\n--- Neon DB Sync Summary ---');
    console.log(`Manifest tracks: ${tracks.length}`);
    console.log(`Newly inserted:  ${insertedCount}`);
    console.log(`Total in DB:     ${totalRes.rows[0].total}`);
    console.log(`Catalog version: ${metaRes.rows[0].catalog_version}`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('\nNeon seed failed:', err.message);
  process.exit(1);
});
