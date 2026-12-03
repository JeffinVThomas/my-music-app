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

export function cleanTitle(rawTitle) {
  let cleaned = cleanField(rawTitle) || rawTitle.trim();
  // Strip leading numeric index like "02 - Mere Haath Mein" -> "Mere Haath Mein"
  cleaned = cleaned.replace(/^\d{1,3}\s*-\s+/, '').trim();
  return cleaned || rawTitle.trim();
}

export function cleanArtist(rawArtist) {
  const cleaned = cleanField(rawArtist);
  if (!cleaned) return null;
  if (/^(null|unknown|artist|various|none|n\/a|\*+@.*)$/i.test(cleaned)) {
    return null;
  }
  return cleaned;
}
