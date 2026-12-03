import { NextRequest } from 'next/server';
import { getSql } from '@/lib/db';
import { corsOptions, jsonOk, withAdmin } from '@/lib/http';
import { reconcileStorage } from '@/lib/storageRecovery';

export const OPTIONS = corsOptions;

export async function POST(req: NextRequest) {
  return withAdmin(req, async () => jsonOk(await reconcileStorage(getSql())));
}
