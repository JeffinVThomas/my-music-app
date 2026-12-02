import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Playlist, Track } from '../types';

const LIBRARY_KEY = 'music_vault_library_v1';
const PLAYLISTS_KEY = 'music_vault_playlists_v1';

export interface StoredLibrary {
  catalogVersion: number;
  tracks: Track[];
}

export async function loadLocalLibrary(): Promise<StoredLibrary | null> {
  const raw = await AsyncStorage.getItem(LIBRARY_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredLibrary;
  } catch {
    return null;
  }
}

export async function saveLocalLibrary(data: StoredLibrary): Promise<void> {
  await AsyncStorage.setItem(LIBRARY_KEY, JSON.stringify(data));
}

export async function loadLocalPlaylists(): Promise<Playlist[]> {
  const raw = await AsyncStorage.getItem(PLAYLISTS_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as Playlist[];
  } catch {
    return [];
  }
}

export async function saveLocalPlaylists(playlists: Playlist[]): Promise<void> {
  await AsyncStorage.setItem(PLAYLISTS_KEY, JSON.stringify(playlists));
}

export async function clearLocalLibrary(): Promise<void> {
  await AsyncStorage.multiRemove([LIBRARY_KEY, PLAYLISTS_KEY]);
}
