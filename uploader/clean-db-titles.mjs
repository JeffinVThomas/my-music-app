import 'dotenv/config';
import pg from 'pg';

const { Client } = pg;

const SITE_PATTERNS = [
  /:{2,}.*?:{2,}/gi,
  /®.*?®/gi,
  /\[\s*[^\]]*(?:www\.|\.com|\.me|\.in|\.org|\.net|masstamilan|raag|mastjatt|maango|wap|songs|music|jatt)[^\]]*\]/gi,
  /\(\s*[^)]*(?:www\.|\.com|\.me|\.in|\.org|\.net|mymp3singer|mastjatt|raagwap|songsmp3|royaljatt|muskurahat|masstamilan|sensongs|starmusiq|songsmini|mazzdj)[^)]*\)/gi,
  /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+\.(?:com|in|me|org|net|info|biz|mobi)\b/gi,
  /\b(?:masstamilan|songsmini|sensongs|mymp3singer|mastjatt|raagwap|songsmp3|royaljatt|starmusiq|mazzdj|wapmallu|wapmusic|musiqin|maango)\b/gi,
  /\(\s*(?:128k|192k|256k|320k|360p|480\s*x\s*854|\d+\s*kbps[^)]*)\s*\)/gi,
];

function cleanField(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let text = raw;
  for (const rx of SITE_PATTERNS) {
    text = text.replace(rx, ' ');
  }
  text = text
    .replace(/[_]+/g, ' ')
    .replace(/\|+/g, ' ')
    .replace(/\s*[-–]+\s*$/g, '')
    .replace(/^\s*[-–]+\s*/g, '')
    .replace(/\s*[:;]+\s*$/g, '')
    .replace(/^\s*[:;]+\s*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return text || null;
}

function cleanTitle(rawTitle) {
  let cleaned = cleanField(rawTitle) || rawTitle.trim();
  // Strip leading numeric index like "02 - Mere Haath Mein" -> "Mere Haath Mein"
  cleaned = cleaned.replace(/^\d{1,3}\s*-\s+/, '').trim();
  return cleaned || rawTitle.trim();
}

function cleanArtist(rawArtist) {
  const cleaned = cleanField(rawArtist);
  if (!cleaned) return null;
  if (/^(null|unknown|artist|various|none|n\/a|\*+@.*)$/i.test(cleaned)) {
    return null;
  }
  return cleaned;
}

const isDryRun = process.argv.includes('--dry-run');

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL.trim(),
    ssl: { rejectUnauthorized: true },
  });
  await client.connect();

  try {
    const { rows } = await client.query('SELECT id, title, artist FROM tracks ORDER BY title ASC');
    const updates = [];

    for (const row of rows) {
      const nextTitle = cleanTitle(row.title);
      const nextArtist = cleanArtist(row.artist);
      if (nextTitle !== row.title || nextArtist !== row.artist) {
        updates.push({
          id: row.id,
          oldTitle: row.title,
          newTitle: nextTitle,
          oldArtist: row.artist,
          newArtist: nextArtist,
        });
      }
    }

    console.log(`Total tracks: ${rows.length} | Tracks to clean: ${updates.length}`);
    console.log('Sample changes:');
    for (const u of updates.slice(0, 15)) {
      console.log(`  "${u.oldTitle}" -> "${u.newTitle}" | artist: "${u.oldArtist}" -> "${u.newArtist}"`);
    }

    if (isDryRun || updates.length === 0) {
      return;
    }

    await client.query('BEGIN');
    for (const u of updates) {
      await client.query('UPDATE tracks SET title = $1, artist = $2 WHERE id = $3', [
        u.newTitle,
        u.newArtist,
        u.id,
      ]);
    }
    const verRes = await client.query(
      'UPDATE library_meta SET catalog_version = catalog_version + 1, updated_at = NOW() WHERE id = 1 RETURNING catalog_version'
    );
    await client.query('COMMIT');
    console.log(`Updated ${updates.length} rows. New catalog_version: ${verRes.rows[0].catalog_version}`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Clean failed:', err.message);
  process.exit(1);
});
