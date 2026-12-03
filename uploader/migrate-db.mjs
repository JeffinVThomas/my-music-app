import fsp from 'node:fs/promises';
import { inTransaction, withDb } from './db.mjs';

async function main() {
  const schema = await fsp.readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await withDb((client) => inTransaction(client, async () => {
    await client.query(schema);
  }));
  console.log('Database schema is up to date. Legacy ownership was not changed.');
}

main().catch((error) => {
  console.error('Migration failed:', error.message);
  process.exitCode = 1;
});
