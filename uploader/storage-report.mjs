import { inTransaction, withDb } from './db.mjs';

async function main() {
  const flags = process.argv.slice(2);
  if (flags.length > 1 || (flags.length && flags[0] !== '--details')) {
    throw new Error('Usage: npm run storage-report [-- --details]');
  }

  await withDb((client) => inTransaction(client, async () => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const counts = await client.query(`
      SELECT
        (SELECT COUNT(*) FROM pending_uploads WHERE expires_at <= NOW()) AS expired_uploads,
        (SELECT COUNT(*) FROM pending_uploads WHERE expires_at > NOW()) AS active_uploads,
        (SELECT COUNT(*) FROM tracks WHERE deletion_pending) AS pending_deletions
    `);
    console.log('Storage recovery queue (read only):', counts.rows[0]);

    if (flags.includes('--details')) {
      const uploads = await client.query(`
        SELECT id, b2_key, expires_at
        FROM pending_uploads WHERE expires_at <= NOW()
        ORDER BY expires_at, id LIMIT 100
      `);
      const deletes = await client.query(`
        SELECT id, b2_key
        FROM tracks WHERE deletion_pending
        ORDER BY id LIMIT 100
      `);
      console.log('Expired upload records, up to 100:');
      console.table(uploads.rows);
      console.log('Pending deletion records, up to 100:');
      console.table(deletes.rows);
    }
  }));
}

main().catch((error) => {
  console.error('Storage report failed:', error.message);
  process.exitCode = 1;
});
