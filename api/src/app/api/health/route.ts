import { NextRequest } from 'next/server';
import { checkStorageReady } from '@/lib/b2';
import { getSql } from '@/lib/db';
import { corsOptions, jsonOk, withAdmin } from '@/lib/http';

export const OPTIONS = corsOptions;

export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get('ready') !== '1') return jsonOk({ ok: true });
  return withAdmin(req, async () => {
    const checkDb = async () => {
      const sql = getSql();
      const [row] = await sql`SELECT id FROM library_meta WHERE id = 1`;
      if (!row) throw new Error('Catalog not initialized');
    };
    const [db, storage] = await Promise.allSettled([checkDb(), checkStorageReady()]);
    const ready = db.status === 'fulfilled' && storage.status === 'fulfilled';
    return jsonOk({
      ok: ready,
      dependencies: { db: db.status === 'fulfilled', storage: storage.status === 'fulfilled' },
    }, ready ? 200 : 503);
  });
}
