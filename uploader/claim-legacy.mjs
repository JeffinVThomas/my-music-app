import { inTransaction, withDb } from './db.mjs';

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const users = args.filter((arg) => arg !== '--apply');
  if (users.length !== 1 || users[0].startsWith('-') || args.length > 2) {
    throw new Error('Usage: npm run claim-legacy -- <existing-username> [--apply]');
  }
  const username = users[0];
  await withDb((client) => inTransaction(client, async () => {
    if (apply) await client.query('LOCK TABLE legacy_library_claim IN SHARE ROW EXCLUSIVE MODE');
    else await client.query('SET TRANSACTION READ ONLY');

    const prior = await client.query('SELECT claimed_by_username FROM legacy_library_claim WHERE id = 1');
    if (prior.rows[0]) {
      console.log('Legacy data has already been claimed; no changes were made.');
      return;
    }
    const user = await client.query('SELECT id FROM users WHERE username = $1', [username]);
    if (!user.rows[0]) throw new Error('The specified username does not exist.');
    const userId = user.rows[0].id;
    if (!apply) {
      const counts = await client.query(`
        SELECT (SELECT COUNT(*) FROM playlists WHERE user_id IS NULL) AS playlists,
               (SELECT COUNT(*) FROM tracks WHERE is_favorite AND NOT deletion_pending) AS favorites
      `);
      console.log('Preview only:', counts.rows[0], 'Add --apply to confirm this owner.');
      return;
    }
    const playlists = await client.query('UPDATE playlists SET user_id = $1 WHERE user_id IS NULL', [userId]);
    const favorites = await client.query(`
      INSERT INTO user_track_favorites (user_id, track_id)
      SELECT $1, id
      FROM tracks
      WHERE is_favorite AND NOT deletion_pending
      ON CONFLICT DO NOTHING
    `, [userId]);
    await client.query('INSERT INTO legacy_library_claim (id, claimed_by_username) VALUES (1, $1)', [username]);
    await client.query('UPDATE library_meta SET catalog_version = catalog_version + 1, updated_at = NOW() WHERE id = 1');
    console.log(`Claimed ${playlists.rowCount} playlist(s) and imported ${favorites.rowCount} favorite(s).`);
  }));
}

main().catch((error) => {
  console.error('Legacy claim failed:', error.message);
  process.exitCode = 1;
});
