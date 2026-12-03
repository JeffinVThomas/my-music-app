import fsp from 'node:fs/promises';
import { inTransaction, withDb } from './db.mjs';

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
  const manifestPath = new URL('./manifest.json', import.meta.url);
  const tracks = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));
  if (!Array.isArray(tracks)) throw new Error('Expected a song array in manifest.json.');

  const result = await withDb((client) => inTransaction(client, async () => {
    const inserted = await insertTracksBatch(client, tracks);
    if (inserted > 0) {
      await client.query('UPDATE library_meta SET catalog_version = catalog_version + 1, updated_at = NOW() WHERE id = 1');
    }
    const total = await client.query('SELECT COUNT(*)::int AS total FROM tracks WHERE NOT deletion_pending');
    const version = await client.query('SELECT catalog_version FROM library_meta WHERE id = 1');
    return { inserted, total: total.rows[0].total, version: version.rows[0].catalog_version };
  }));
  console.log(`Tracks in manifest: ${tracks.length}; inserted: ${result.inserted}; active total: ${result.total}; catalog version: ${result.version}.`);
}

main().catch((error) => {
  console.error('Catalog seed failed:', error.message);
  process.exitCode = 1;
});
