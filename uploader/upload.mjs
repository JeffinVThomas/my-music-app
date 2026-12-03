import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { parseFile } from 'music-metadata';

const AUDIO_MIME_TYPES = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
};

const isDryRun = process.argv.includes('--dry-run');

function loadConfig() {
  const songsDir = process.env.SONGS_DIR || 'D:\\My Songs';
  const concurrency = Math.max(1, Math.min(8, Math.floor(Number(process.env.CONCURRENCY) || 4)));
  const endpoint = (process.env.B2_ENDPOINT || '').trim();
  const region = (process.env.B2_REGION || '').trim();
  const bucket = (process.env.B2_BUCKET || '').trim();
  const keyId = (process.env.B2_KEY_ID || '').trim();
  const appKey = (process.env.B2_APPLICATION_KEY || '').trim();

  if (!isDryRun) {
    const missing = [];
    if (!endpoint) missing.push('B2_ENDPOINT');
    if (!region) missing.push('B2_REGION');
    if (!bucket) missing.push('B2_BUCKET');
    if (!keyId || keyId.startsWith('PASTE_')) missing.push('B2_KEY_ID');
    if (!appKey || appKey.startsWith('PASTE_')) missing.push('B2_APPLICATION_KEY');
    if (missing.length > 0) {
      throw new Error(
        `Missing or placeholder values in .env: ${missing.join(', ')}. Update D:\\my-music-app\\uploader\\.env first.`
      );
    }
  }

  return { songsDir, concurrency, endpoint, region, bucket, keyId, appKey };
}

function createB2Client(config) {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.keyId,
      secretAccessKey: config.appKey,
    },
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

function cleanDisplayTitle(filename) {
  let name = filename;
  // Strip repeated extensions like .mp3.mp3 or .3gp.mp3
  name = name.replace(/(\.(mp3|flac|m4a|wav|ogg|opus|3gp|mp4))+$/i, '');
  // Strip common download tags & bitrate suffixes
  name = name
    .replace(/\[www\.[^\]]+\]/gi, ' ')
    .replace(/\[[^\]]*(wap|jatt|raag|tamil|music)[^\]]*\]/gi, ' ')
    .replace(/\(\s*\d+\s*kbps[^)]*\)/gi, ' ')
    .replace(/\(\s*(128k|192k|256k|320k|360p|480\s*x\s*854)\s*\)/gi, ' ')
    .replace(/[-_]*(masstamilan\.com|raag\.me|tamilvix\.com|muskurahat\.com|wapmusic\.in|wapmallu\.com)[-_]*/gi, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/^[\s#\-_]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return name || filename;
}

function toSafeSlug(text) {
  const ascii = text
    .normalize('NFKD')
    .replace(/[^\x00-\x7F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return ascii || 'track';
}

function hashFilePrefix(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').slice(0, 12)));
    stream.on('error', reject);
  });
}

async function listAudioFiles(dir) {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listAudioFiles(fullPath)));
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (AUDIO_MIME_TYPES[ext]) {
      files.push({ fullPath, fileName: entry.name, ext });
    }
  }
  return files.sort((a, b) => a.fileName.localeCompare(b.fileName) || a.fullPath.localeCompare(b.fullPath));
}

async function extractTrackInfo(file) {
  const [stat, hash12] = await Promise.all([
    fsp.stat(file.fullPath),
    hashFilePrefix(file.fullPath),
  ]);

  let title = '';
  let artist = null;
  let album = null;
  let durationSec = null;
  let bitrateKbps = null;

  try {
    const meta = await parseFile(file.fullPath, {
      duration: true,
      skipCovers: true,
    });
    title = meta.common.title?.trim() || '';
    artist =
      meta.common.artist?.trim() ||
      (meta.common.artists?.length ? meta.common.artists.join(', ').trim() : null) ||
      null;
    album = meta.common.album?.trim() || null;
    if (typeof meta.format.duration === 'number' && Number.isFinite(meta.format.duration)) {
      durationSec = Math.round(meta.format.duration);
    }
    if (typeof meta.format.bitrate === 'number' && Number.isFinite(meta.format.bitrate)) {
      bitrateKbps = Math.round(meta.format.bitrate / 1000);
    }
  } catch {
    // Fall back cleanly to filename metadata if ID3 tags are malformed
  }

  const cleanedFallback = cleanDisplayTitle(file.fileName);
  const finalTitle = title || cleanedFallback;
  const slug = toSafeSlug(cleanedFallback);

  return {
    id: hash12,
    b2_key: `tracks/${slug}-${hash12}${file.ext}`,
    title: finalTitle,
    artist,
    album,
    duration_sec: durationSec,
    bitrate_kbps: bitrateKbps,
    file_size: stat.size,
    mime_type: AUDIO_MIME_TYPES[file.ext],
    original_filename: file.fileName,
  };
}

async function listExistingB2Keys(s3, bucket) {
  const existing = new Map();
  let continuationToken;

  do {
    const res = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: 'tracks/',
        ContinuationToken: continuationToken,
      })
    );
    for (const obj of res.Contents || []) {
      if (obj.Key) existing.set(obj.Key, obj.Size ?? 0);
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);

  return existing;
}

async function uploadWithRetry(s3, bucket, filePath, track, maxAttempts = 3) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: track.b2_key,
          Body: fs.createReadStream(filePath),
          ContentLength: track.file_size,
          ContentType: track.mime_type,
          CacheControl: 'private, max-age=604800',
        })
      );
      return;
    } catch (err) {
      if (attempt === maxAttempts) throw err;
      const delayMs = 1000 * 2 ** (attempt - 1);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

async function saveManifest(manifestPath, tracks) {
  const sorted = [...tracks].sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  const temporary = `${manifestPath}.${crypto.randomUUID()}.tmp`;
  try {
    await fsp.writeFile(temporary, JSON.stringify(sorted, null, 2), { encoding: 'utf8', flag: 'wx' });
    await fsp.rename(temporary, manifestPath);
  } finally {
    await fsp.rm(temporary, { force: true }).catch(() => {});
  }
}

async function runWorkers(items, concurrency, process) {
  let nextIndex = 0;
  await Promise.all(Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (nextIndex < items.length) {
        const i = nextIndex++;
        await process(items[i], i);
      }
    }
  ));
}

function keysByContentId(existing) {
  const byId = new Map();
  for (const [key, size] of [...existing].sort(([a], [b]) => a.localeCompare(b))) {
    const id = /-([a-f0-9]{12})\.[^.\/]+$/.exec(key)?.[1];
    if (!id) continue;
    const entries = byId.get(id) || [];
    entries.push({ key, size });
    byId.set(id, entries);
  }
  return byId;
}

async function main() {
  const config = loadConfig();
  const manifestPath = fileURLToPath(new URL(isDryRun ? './manifest.preview.json' : './manifest.json', import.meta.url));
  const logPath = fileURLToPath(new URL(isDryRun ? './upload-preview-errors.log' : './upload-errors.log', import.meta.url));
  const audioFiles = await listAudioFiles(config.songsDir);
  console.log(`Found ${audioFiles.length} audio file(s).`);

  const errors = [];
  function recordError(file, err) {
    const msg = err?.message || String(err);
    errors.push({ file: file.fileName, error: msg });
    console.error(`FAILED: ${file.fileName} - ${msg}`);
  }

  const scanned = new Array(audioFiles.length);
  await runWorkers(audioFiles, config.concurrency, async (file, i) => {
    try {
      scanned[i] = { file, track: await extractTrackInfo(file) };
    } catch (error) {
      recordError(file, error);
    }
  });

  // Retain the first stable filename for duplicate copies. Use an existing B2
  // key for renamed copies so the Neon catalog can keep its original identity.
  const byId = new Map();
  for (const entry of scanned) {
    if (!entry) continue;
    const { file, track } = entry;
    const previous = byId.get(track.id);
    if (!previous) byId.set(track.id, entry);
    else if (previous.track.file_size !== track.file_size) {
      recordError(file, new Error('Identical short content ID found with different size; review both files.'));
    }
  }
  function failIfErrors() {
    if (!errors.length) return;
    throw new Error(`${errors.length} file error(s); previous manifest was kept. See ${logPath}.`);
  }
  const unique = [...byId.values()];
  let uploaded = 0;
  let skipped = 0;
  try {
    failIfErrors();
    if (!isDryRun) {
      const s3 = createB2Client(config);
      const existing = await listExistingB2Keys(s3, config.bucket);
      const known = keysByContentId(existing);
      await runWorkers(unique, config.concurrency, async ({ file, track }) => {
        try {
          const sameContent = known.get(track.id)?.find((object) => object.size === track.file_size);
          if (existing.get(track.b2_key) === track.file_size) {
            skipped++;
          } else if (sameContent) {
            track.b2_key = sameContent.key;
            skipped++;
          } else {
            await uploadWithRetry(s3, config.bucket, file.fullPath, track);
            uploaded++;
          }
        } catch (error) {
          recordError(file, error);
        }
      });
    }
    failIfErrors();
    const tracks = unique.map(({ track }) => track);
    await saveManifest(manifestPath, tracks);
    console.log(`Manifest: ${manifestPath}`);
    console.log(`Unique tracks: ${tracks.length}; duplicate files skipped: ${audioFiles.length - tracks.length}.`);
    if (!isDryRun) console.log(`Uploaded: ${uploaded}; already in B2: ${skipped}.`);
  } finally {
    if (errors.length > 0) {
      await fsp.writeFile(logPath, JSON.stringify(errors, null, 2), 'utf8');
    }
  }
}

main().catch((err) => {
  console.error('Upload stopped:', err.message);
  process.exitCode = 1;
});
