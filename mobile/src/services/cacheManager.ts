import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { addNetworkStateListener, getNetworkStateAsync, NetworkStateType } from 'expo-network';
import { isCompleteFile, selectAutomaticEvictions } from './cachePolicy';
import type { CacheCapMb, CacheStats, Track } from '../types';

interface CacheEntry {
  fileName: string;
  sizeBytes: number;
  lastPlayedAt: number;
  offline: boolean;
  sourceKey: string;
}

type CacheIndex = Record<string, CacheEntry>;
const key = (owner: string, part: string) => `music_vault_v2_${owner}_${part}`;
const directory = (owner: string) => new Directory(Paths.document, 'music-vault-v2', owner);

const indexLocks = new Map<string, Promise<void>>();
const downloads = new Map<string, { owner: string; offline: boolean; controller: AbortController; result: Promise<string | null> }>();
const clearingOwners = new Set<string>();

function withIndexLock<T>(owner: string, operation: () => Promise<T>): Promise<T> {
  const result = (indexLocks.get(owner) ?? Promise.resolve()).then(operation);
  const tail = result.then(() => {}, () => {});
  indexLocks.set(owner, tail);
  void tail.then(() => {
    if (indexLocks.get(owner) === tail) indexLocks.delete(owner);
  });
  return result;
}

async function loadIndex(owner: string): Promise<CacheIndex> {
  const raw = await AsyncStorage.getItem(key(owner, 'index'));
  try {
    return Object.assign(Object.create(null) as CacheIndex, raw ? JSON.parse(raw) : {});
  } catch {
    return Object.create(null) as CacheIndex;
  }
}

function saveIndex(owner: string, index: CacheIndex) {
  return AsyncStorage.setItem(key(owner, 'index'), JSON.stringify(index));
}

function entryFile(owner: string, entry: CacheEntry) {
  return new File(directory(owner), entry.fileName);
}

function fileNameFor(track: Track) {
  const extension = /\.(mp3|flac|m4a|wav|ogg|opus)$/i.exec(track.b2_key)?.[0] ?? '.mp3';
  return `track-${encodeURIComponent(track.id)}${extension.toLowerCase()}`;
}

function deleteFile(file: File) {
  if (file.exists) file.delete();
}

async function getCacheCapMb(owner: string): Promise<CacheCapMb> {
  const raw = await AsyncStorage.getItem(key(owner, 'cap'));
  const parsed = raw === null ? 500 : Number(raw);
  return parsed === 0 || parsed === 250 || parsed === 500 || parsed === 1000 ? parsed : 500;
}

export async function loadPinnedPlaylistIds(owner: string): Promise<number[]> {
  const raw = await AsyncStorage.getItem(key(owner, 'pinned'));
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id) => Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

export function savePinnedPlaylistIds(owner: string, ids: number[]) {
  return AsyncStorage.setItem(key(owner, 'pinned'), JSON.stringify(ids));
}

function verifiedFile(owner: string, entry: CacheEntry) {
  const file = entryFile(owner, entry);
  return file.exists && isCompleteFile(file.size, entry.sizeBytes) ? file : null;
}

export function getCachedTrackUri(owner: string, track: Track): Promise<string | null> {
  return withIndexLock(owner, async () => {
    const index = await loadIndex(owner);
    const entry = index[track.id];
    if (!entry) return null;
    const file = entry.sourceKey === track.b2_key ? verifiedFile(owner, entry) : null;
    if (!file) {
      deleteFile(entryFile(owner, entry));
      delete index[track.id];
    } else if (!entry.offline) {
      entry.lastPlayedAt = Date.now();
    }
    if (!file || !entry.offline) await saveIndex(owner, index);
    return file?.uri ?? null;
  });
}

async function scanAndTrim(owner: string, capMb: CacheCapMb, evict: boolean): Promise<CacheStats> {
  const index = await loadIndex(owner);
  let usedBytes = 0;
  let automaticBytes = 0;
  let dirty = false;
  for (const [id, entry] of Object.entries(index)) {
    if (!verifiedFile(owner, entry)) {
      deleteFile(entryFile(owner, entry));
      delete index[id];
      dirty = true;
      continue;
    }
    usedBytes += entry.sizeBytes;
    if (!entry.offline) automaticBytes += entry.sizeBytes;
  }

  if (evict) {
    for (const id of selectAutomaticEvictions(index, capMb * 1024 * 1024)) {
      const entry = index[id];
      deleteFile(entryFile(owner, entry));
      delete index[id];
      usedBytes -= entry.sizeBytes;
      automaticBytes -= entry.sizeBytes;
      dirty = true;
    }
  }

  if (dirty) await saveIndex(owner, index);
  return {
    usedBytes,
    automaticBytes,
    capMb,
    cachedIds: Object.keys(index),
    offlineIds: Object.keys(index).filter((id) => index[id].offline),
  };
}

export function setCacheCapMb(owner: string, capMb: CacheCapMb): Promise<CacheStats> {
  return withIndexLock(owner, async () => {
    await AsyncStorage.setItem(key(owner, 'cap'), String(capMb));
    return scanAndTrim(owner, capMb, true);
  });
}

export function getCacheStats(owner: string): Promise<CacheStats> {
  return withIndexLock(owner, async () => scanAndTrim(owner, await getCacheCapMb(owner), false));
}

export async function canAutoCache() {
  const state = await getNetworkStateAsync();
  return state.type === NetworkStateType.WIFI && state.isConnected === true && state.isInternetReachable !== false;
}

export function cacheTrack(
  owner: string,
  track: Track,
  getUrl: () => Promise<string>,
  offline: boolean
): Promise<string | null> {
  if (clearingOwners.has(owner)) return Promise.resolve(null);
  const id = `${owner}|${track.id}`;
  const active = downloads.get(id);
  if (active) {
    if (!offline || active.offline) return active.result;
    return active.result.catch(() => null).then(() => cacheTrack(owner, track, getUrl, true));
  }

  const controller = new AbortController();
  const result = (async () => {
    const root = directory(owner);
    const fileName = fileNameFor(track);
    const target = new File(root, fileName);
    const partial = new File(root, `${fileName}.part`);
    let networkSubscription: { remove(): void } | undefined;
    try {
      const existing = await withIndexLock(owner, async () => {
        const index = await loadIndex(owner);
        const entry = index[track.id];
        const file = entry?.sourceKey === track.b2_key ? verifiedFile(owner, entry) : null;
        if (!file) return null;
        if (!offline || entry.offline) return file.uri;
        if (controller.signal.aborted) return null;
        index[track.id] = { ...entry, offline: true };
        await saveIndex(owner, index);
        return file.uri;
      });
      if (existing) return existing;
      if (!offline) {
        const limit = (await getCacheCapMb(owner)) * 1024 * 1024;
        if (limit === 0 || Number(track.file_size) > limit || !(await canAutoCache())) return null;
        networkSubscription = addNetworkStateListener((state) => {
          if (state.type !== NetworkStateType.WIFI || !state.isConnected || state.isInternetReachable === false) {
            controller.abort();
          }
        });
      }
      const url = await getUrl();
      if (controller.signal.aborted || (!offline && !(await canAutoCache()))) return null;

      root.create({ intermediates: true, idempotent: true });
      deleteFile(partial);
      const downloaded = await File.createDownloadTask(url, partial, { signal: controller.signal }).downloadAsync();
      if (!downloaded || controller.signal.aborted) return null;
      const expected = Number(track.file_size);
      const size = downloaded.size;
      if (!isCompleteFile(size, expected)) throw new Error('Download is incomplete.');
      return await withIndexLock(owner, async () => {
        if (controller.signal.aborted) return null;
        const index = await loadIndex(owner);
        deleteFile(target);
        downloaded.move(target);
        index[track.id] = { fileName, sizeBytes: size, lastPlayedAt: Date.now(), offline, sourceKey: track.b2_key };
        await saveIndex(owner, index);
        const stats = await scanAndTrim(owner, await getCacheCapMb(owner), true);
        return stats.cachedIds.includes(track.id) ? target.uri : null;
      });
    } finally {
      networkSubscription?.remove();
      // Recreate the handle: move() may repoint the downloaded File instance at the destination.
      deleteFile(new File(root, `${fileName}.part`));
    }
  })().finally(() => {
    downloads.delete(id);
  });
  downloads.set(id, { owner, offline, controller, result });
  return result;
}

export function cancelCacheDownloads(owner: string) {
  for (const download of downloads.values()) {
    if (download.owner === owner) download.controller.abort();
  }
}

export async function removeCachedTrack(owner: string, track: Track): Promise<void> {
  const active = downloads.get(`${owner}|${track.id}`);
  active?.controller.abort();
  await active?.result.catch(() => null);
  return withIndexLock(owner, async () => {
    const index = await loadIndex(owner);
    const entry = index[track.id];
    if (entry) {
      deleteFile(entryFile(owner, entry));
      delete index[track.id];
      await saveIndex(owner, index);
    }
    deleteFile(new File(directory(owner), fileNameFor(track)));
  });
}

export async function clearAllCache(owner: string): Promise<CacheStats> {
  clearingOwners.add(owner);
  try {
    const active = [...downloads.values()].filter((download) => download.owner === owner);
    active.forEach((download) => download.controller.abort());
    await Promise.allSettled(active.map((download) => download.result));
    return await withIndexLock(owner, async () => {
      const root = directory(owner);
      if (root.exists) root.delete();
      await AsyncStorage.removeItem(key(owner, 'index'));
      await AsyncStorage.removeItem(key(owner, 'pinned'));
      return { usedBytes: 0, automaticBytes: 0, capMb: await getCacheCapMb(owner), cachedIds: [], offlineIds: [] };
    });
  } finally {
    clearingOwners.delete(owner);
  }
}
