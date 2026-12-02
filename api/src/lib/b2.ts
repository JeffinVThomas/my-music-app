import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getEnv } from './env';

function createS3Client(): { client: S3Client; bucket: string } {
  const env = getEnv();
  const client = new S3Client({
    region: env.b2Region,
    endpoint: env.b2Endpoint,
    credentials: {
      accessKeyId: env.b2KeyId,
      secretAccessKey: env.b2ApplicationKey,
    },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { client, bucket: env.b2Bucket };
}

export function isValidTrackKey(b2Key: string): boolean {
  return (
    typeof b2Key === 'string' &&
    b2Key.startsWith('tracks/') &&
    !b2Key.includes('..') &&
    b2Key.length <= 255
  );
}

export async function signStreamUrl(
  b2Key: string,
  expiresInSeconds = 3600
): Promise<string> {
  if (!isValidTrackKey(b2Key)) {
    throw new Error('Invalid b2_key');
  }
  const { client, bucket } = createS3Client();
  const command = new GetObjectCommand({ Bucket: bucket, Key: b2Key });
  return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}

export async function signUploadUrl(
  b2Key: string,
  contentType: string,
  expiresInSeconds = 600
): Promise<string> {
  if (!isValidTrackKey(b2Key)) {
    throw new Error('Invalid b2_key');
  }
  const { client, bucket } = createS3Client();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: b2Key,
    ContentType: contentType,
    CacheControl: 'private, max-age=604800',
  });
  return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}

export async function deleteTrackObject(b2Key: string): Promise<void> {
  if (!isValidTrackKey(b2Key)) {
    throw new Error('Invalid b2_key');
  }
  const { client, bucket } = createS3Client();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: b2Key }));
}
