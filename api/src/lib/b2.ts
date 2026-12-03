import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getEnv } from './env';

let storage: { client: S3Client; bucket: string } | undefined;

function getStorage() {
  if (storage) return storage;
  const env = getEnv();
  storage = {
    bucket: env.b2Bucket,
    client: new S3Client({
      region: env.b2Region,
      endpoint: env.b2Endpoint,
      credentials: {
        accessKeyId: env.b2KeyId,
        secretAccessKey: env.b2ApplicationKey,
      },
      forcePathStyle: true,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    }),
  };
  return storage;
}

export function isValidTrackKey(b2Key: string): boolean {
  return b2Key.startsWith('tracks/') && !b2Key.includes('..') && b2Key.length <= 255;
}

function requireTrackKey(b2Key: string) {
  if (!isValidTrackKey(b2Key)) throw new Error('Invalid B2 track key');
}

export async function signStreamUrl(b2Key: string, expiresIn = 3600): Promise<string> {
  requireTrackKey(b2Key);
  const { client, bucket } = getStorage();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: b2Key }), { expiresIn });
}

export async function signUploadUrl(b2Key: string, contentType: string, expiresIn = 600): Promise<string> {
  requireTrackKey(b2Key);
  const { client, bucket } = getStorage();
  return getSignedUrl(client, new PutObjectCommand({
    Bucket: bucket,
    Key: b2Key,
    ContentType: contentType,
    CacheControl: 'private, max-age=604800',
  }), { expiresIn, signableHeaders: new Set(['content-type', 'cache-control']) });
}

function isMissingObject(error: unknown): boolean {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } } | null;
  return e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404;
}

export async function readTrackObject(b2Key: string) {
  requireTrackKey(b2Key);
  const { client, bucket } = getStorage();
  try {
    const result = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: b2Key }));
    return { size: result.ContentLength ?? 0, mimeType: result.ContentType };
  } catch (err) {
    if (isMissingObject(err)) return null;
    throw err;
  }
}

export async function deleteTrackObject(b2Key: string): Promise<void> {
  requireTrackKey(b2Key);
  const { client, bucket } = getStorage();
  try {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: b2Key }));
  } catch (err) {
    if (!isMissingObject(err)) throw err;
  }
}

export async function checkStorageReady(): Promise<void> {
  const { client, bucket } = getStorage();
  await client.send(new HeadBucketCommand({ Bucket: bucket }));
}
