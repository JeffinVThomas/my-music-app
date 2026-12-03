import crypto from 'node:crypto';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { signUploadUrl } from '@/lib/b2';
import { getSql } from '@/lib/db';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAdmin } from '@/lib/http';

export const OPTIONS = corsOptions;
const UPLOAD_TTL_SECONDS = 600;
const REGISTRATION_TTL_SECONDS = 900;
const ALLOWED_TYPES = new Map([
  ['.mp3', 'audio/mpeg'], ['.flac', 'audio/flac'], ['.m4a', 'audio/mp4'],
  ['.wav', 'audio/wav'], ['.ogg', 'audio/ogg'], ['.opus', 'audio/opus'],
]);

function toSafeSlug(text: string): string {
  const ascii = text.normalize('NFKD').replace(/[^\x00-\x7F]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  return ascii || 'track';
}

export async function POST(req: NextRequest) {
  return withAdmin(req, async ({ userId }) => {
    const body = await parseJsonBody(req);
    const filename = typeof body.filename === 'string' ? body.filename.trim() : '';
    if (!filename || filename.length > 255) return jsonError('A valid filename is required');
    const ext = path.extname(filename).toLowerCase();
    const mimeType = ALLOWED_TYPES.get(ext);
    if (!mimeType) return jsonError('Unsupported audio file extension');

    const id = crypto.randomBytes(12).toString('hex');
    const slug = toSafeSlug(filename.slice(0, -ext.length));
    const b2Key = `tracks/${slug}-${id}${ext}`;
    const sql = getSql();
    // Record the reservation before creating a usable URL. Expired reservations can be reconciled.
    await sql`
      INSERT INTO pending_uploads (id, b2_key, user_id, mime_type, expires_at)
      VALUES (${id}, ${b2Key}, ${userId}, ${mimeType}, NOW() + (${REGISTRATION_TTL_SECONDS} * INTERVAL '1 second'))
    `;
    const uploadUrl = await signUploadUrl(b2Key, mimeType, UPLOAD_TTL_SECONDS);
    return jsonOk({ id, b2Key, mimeType, uploadUrl, expiresIn: UPLOAD_TTL_SECONDS });
  });
}
