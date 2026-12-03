import 'dotenv/config';
import pg from 'pg';
import { cleanArtist, cleanTitle } from './clean-title.mjs';

const { Client } = pg;

const args = process.argv.slice(2);
if (args.length > 1 || args.some((arg) => arg !== '--dry-run' && arg !== '--apply')) {
  console.error('Usage: node clean-db-titles.mjs [--dry-run | --apply]');
  process.exit(1);
}
const isDryRun = !args.includes('--apply');

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL.trim(),
    ssl: { rejectUnauthorized: true },
  });
  await client.connect();

  try {
    const { rows } = await client.query('SELECT id, title, artist FROM tracks ORDER BY title ASC');
    const updates = [];

    for (const row of rows) {
      const nextTitle = cleanTitle(row.title);
      const nextArtist = cleanArtist(row.artist);
      if (nextTitle !== row.title || nextArtist !== row.artist) {
        updates.push({
          id: row.id,
          oldTitle: row.title,
          newTitle: nextTitle,
          oldArtist: row.artist,
          newArtist: nextArtist,
        });
      }
    }

    console.log(`Total tracks: ${rows.length} | Tracks to clean: ${updates.length}`);
    console.log('Sample changes:');
    for (const u of updates.slice(0, 15)) {
      console.log(`  "${u.oldTitle}" -> "${u.newTitle}" | artist: "${u.oldArtist}" -> "${u.newArtist}"`);
    }

    if (isDryRun || updates.length === 0) {
      return;
    }

    await client.query('BEGIN');
    for (const u of updates) {
      await client.query('UPDATE tracks SET title = $1, artist = $2 WHERE id = $3', [
        u.newTitle,
        u.newArtist,
        u.id,
      ]);
    }
    const verRes = await client.query(
      'UPDATE library_meta SET catalog_version = catalog_version + 1, updated_at = NOW() WHERE id = 1 RETURNING catalog_version'
    );
    await client.query('COMMIT');
    console.log(`Updated ${updates.length} rows. New catalog_version: ${verRes.rows[0].catalog_version}`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Clean failed:', err.message);
  process.exit(1);
});
