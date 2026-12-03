import { neon } from '@neondatabase/serverless';

export function getSql() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error('DATABASE_URL is not configured');
  return neon(url);
}

export type SqlClient = ReturnType<typeof getSql>;

export function isPositiveId(id: string): boolean {
  return /^[1-9][0-9]{0,9}$/.test(id) && Number(id) <= 2147483647;
}

export function isTrackId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}
