import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import type { CacheCapMb, CacheStats, Track } from '../types';

const CACHE_INDEX_KEY = 'music_vault_cache_index_v1';
const CACHE_CAP_KEY = 'music_vault_cache_cap_mb_v1';
const PINNED_PLAYLISTS_KEY = 'music_vault_pinned_playlists_v1';

interface CacheEntry {
  trackId: string;
  fileName: string;
  sizeBytes: number;
  lastPlayedAt: number;
}

const cacheDir = new Directory(Paths.cache, 'music-tracks');
const activeDownloads = new Map<string, Promise<string | null>>();

function ensureCacheDir(): void {
  if (!cacheDir.exists) {
    cacheDir.create({ intermediates: true, idempotent: true });
  }
}

function fileNameForTrack(track: Pick<Track, 'id' | 'b2_key'>): string {
  const dotIdx = track.b2_key.lastIndexOf('.');
  const ext = dotIdx >= 0 ? track.b2_key.slice(dotIdx) : '.mp3';
  return `${track.id}${ext}`;
}

async function loadIndex(): Promise<Record<string, CacheEntry>> {
  const raw = await AsyncStorage.getItem(CACHE_INDEX_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, CacheEntry>;
  } catch {
    return {};
  }
}

async function saveIndex(index: Record<string, CacheEntry>): Promise<void> {
  await AsyncStorage.setItem(CACHE_INDEX_KEY, JSON.stringify(index));
}

export async function getCacheCapMb(): Promise<CacheCapMb> {
  const raw = await AsyncStorage.getItem(CACHE_CAP_KEY);
  const parsed = raw ? Number(raw) : 500;
  if (parsed === 0 || parsed === 250 || parsed === 500 || parsed === 1000) {
    return parsed;
  }
  return 500;
}

export async function setCacheCapMb(capMb: CacheCapMb, pinnedIds: Set<string>): Promise<CacheStats> {
  await AsyncStorage.setItem(CACHE_CAP_KEY, String(capMb));
  return evictToFitLimit(capMb, pinnedIds);
}

export async function loadPinnedPlaylistIds(): Promise<number[]> {
  const raw = await AsyncStorage.getItem(PINNED_PLAYLISTS_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as number[];
  } catch {
    return [];
  }
}

export async function savePinnedPlaylistIds(ids: number[]): Promise<void> {
  await AsyncStorage.setItem(PINNED_PLAYLISTS_KEY, JSON.stringify(ids));
}

export async function getCachedTrackUri(track: Track): Promise<string | null> {
  ensureCacheDir();
  const index = await loadIndex();
  const entry = index[track.id];
  if (!entry) return null;

  const file = new File(cacheDir, entry.fileName);
  if (!file.exists) {
    delete index[track.id];
    await saveIndex(index);
    return null;
  }

  entry.lastPlayedAt = Date.now();
  await saveIndex(index);
  return file.uri;
}

export async function cacheTrackFromUrl(
  track: Track,
  signedUrl: string,
  pinnedIds: Set<string>
): Promise<string | null> {
  const capMb = await getCacheCapMb();
  if (capMb === 0 && !pinnedIds.has(track.id)) {
    return null;
  }

  const inFlight = activeDownloads.get(track.id);
  if (inFlight) return inFlight;

  const job = (async () => {
    try {
      ensureCacheDir();
      const fileName = fileNameForTrack(track);
      const target = new File(cacheDir, fileName);
      if (target.exists) {
        return target.uri;
      }

      const downloaded = await File.downloadFileAsync(signedUrl, target, { idempotent: true });
      const sizeBytes = downloaded.size || Number(track.file_size) || 0;

      const index = await loadIndex();
      index[track.id] = {
        trackId: track.id,
        fileName,
        sizeBytes,
        lastPlayedAt: Date.now(),
      };
      await saveIndex(index);
      await evictToFitLimit(capMb, pinnedIds);
      return downloaded.uri;
    } catch {
      return null;
    } finally {
      activeDownloads.delete(track.id);
    }
  })();

  activeDownloads.set(track.id, job);
  return job;
}

export async function evictToFitLimit(capMb: CacheCapMb, pinnedIds: Set<string>): Promise<CacheStats> {
  ensureCacheDir();
  const index = await loadIndex();
  const entries = Object.values(index).filter((e) => {
    const f = new File(cacheDir, e.fileName);
    if (!f.exists) {
      delete index[e.trackId];
      return false;
    }
    return true;
  });

  const maxBytes = capMb * 1024 * 1024;
  let totalBytes = entries.reduce((sum, e) => sum + e.sizeBytes, 0);

  if (totalBytes > maxBytes) {
    const evictable = entries
      .filter((e) => !pinnedIds.has(e.trackId))
      .sort((a, b) => a.lastPlayedAt - b.lastPlayedAt);

    for (const item of evictable) {
      if (totalBytes <= maxBytes) break;
      const f = new File(cacheDir, item.fileName);
      if (f.exists) f.delete();
      delete index[item.trackId];
      totalBytes -= item.sizeBytes;
    }
  }

  await saveIndex(index);
  return {
    usedBytes: Math.max(0, totalBytes),
    capMb,
    cachedIds: Object.keys(index),
  };
}

export async function removeCachedTrack(trackId: string): Promise<void> {
  ensureCacheDir();
  const index = await loadIndex();
  const entry = index[trackId];
  if (entry) {
    const f = new File(cacheDir, entry.fileName);
    if (f.exists) f.delete();
    delete index[trackId];
    await saveIndex(index);
  }
}

export async function clearAllCache(): Promise<CacheStats> {
  if (cacheDir.exists) {
    cacheDir.delete();
  }
  ensureCacheDir();
  await AsyncStorage.removeItem(CACHE_INDEX_KEY);
  const capMb = await getCacheCapMb();
  return { usedBytes: 0, capMb, cachedIds: [] };
}

export async function getCacheStats(): Promise<CacheStats> {
  ensureCacheDir();
  const [index, capMb] = await Promise.all([loadIndex(), getCacheCapMb()]);
  let usedBytes = 0;
  const cachedIds: string[] = [];
  let dirty = false;

  for (const entry of Object.values(index)) {
    const f = new File(cacheDir, entry.fileName);
    if (f.exists) {
      usedBytes += entry.sizeBytes;
      cachedIds.push(entry.trackId);
    } else {
      delete index[entry.trackId];
      dirty = true;
    }
  }
  if (dirty) await saveIndex(index);

  return { usedBytes, capMb, cachedIds };
}
