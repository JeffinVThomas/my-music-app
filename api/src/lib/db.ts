import { neon } from '@neondatabase/serverless';
import { getEnv } from './env';

export type SqlClient = ReturnType<typeof neon>;

export function getSql(): SqlClient {
  return neon(getEnv().databaseUrl);
}

export async function getCatalogVersion(sql: SqlClient): Promise<number> {
  const rows = (await sql`
    SELECT catalog_version FROM library_meta WHERE id = 1 LIMIT 1
  `) as Array<{ catalog_version: number }>;
  return rows[0]?.catalog_version ?? 1;
}

export async function bumpCatalogVersion(sql: SqlClient): Promise<number> {
  const rows = (await sql`
    UPDATE library_meta
    SET catalog_version = catalog_version + 1, updated_at = NOW()
    WHERE id = 1
    RETURNING catalog_version
  `) as Array<{ catalog_version: number }>;
  return rows[0]?.catalog_version ?? 1;
}
