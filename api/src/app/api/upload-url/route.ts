import crypto from 'node:crypto';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { signUploadUrl } from '@/lib/b2';
import { corsOptions, jsonError, jsonOk, parseJsonBody, withAdmin } from '@/lib/http';

export const OPTIONS = corsOptions;

const ALLOWED_EXTENSIONS = new Set(['.mp3', '.flac', '.m4a', '.wav', '.ogg', '.opus']);

function toSafeSlug(text: string): string {
  const ascii = text
    .normalize('NFKD')
    .replace(/[^\x00-\x7F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return ascii || 'track';
}

export async function POST(req: NextRequest) {
  return withAdmin(req, async () => {
    const body = await parseJsonBody(req);
    const filename = typeof body.filename === 'string' ? body.filename.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : 'audio/mpeg';

    if (!filename) {
      return jsonError('filename is required', 400);
    }

    const ext = path.extname(filename).toLowerCase() || '.mp3';
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return jsonError('Unsupported audio file extension', 400);
    }

    const id = crypto.randomBytes(6).toString('hex');
    const slug = toSafeSlug(path.basename(filename, ext));
    const b2Key = `tracks/${slug}-${id}${ext}`;

    const uploadUrl = await signUploadUrl(b2Key, mimeType);
    return jsonOk({ id, b2Key, uploadUrl, expiresIn: 600 });
  });
}
