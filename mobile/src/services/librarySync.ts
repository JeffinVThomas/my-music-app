import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Playlist, Track } from '../types';

const libraryKey = (owner: string) => `music_vault_v2_${owner}_library`;
const playlistsKey = (owner: string) => `music_vault_v2_${owner}_playlists`;

export interface StoredLibrary {
  catalogVersion: number | null;
  tracks: Track[];
}

export async function loadLocalLibrary(owner: string): Promise<StoredLibrary | null> {
  const raw = await AsyncStorage.getItem(libraryKey(owner));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredLibrary;
  } catch {
    return null;
  }
}

export async function saveLocalLibrary(owner: string, data: StoredLibrary): Promise<void> {
  await AsyncStorage.setItem(libraryKey(owner), JSON.stringify(data));
}

export async function loadLocalPlaylists(owner: string): Promise<Playlist[]> {
  const raw = await AsyncStorage.getItem(playlistsKey(owner));
  if (!raw) return [];
  try {
    return JSON.parse(raw) as Playlist[];
  } catch {
    return [];
  }
}

export async function saveLocalPlaylists(owner: string, playlists: Playlist[]): Promise<void> {
  await AsyncStorage.setItem(playlistsKey(owner), JSON.stringify(playlists));
}
