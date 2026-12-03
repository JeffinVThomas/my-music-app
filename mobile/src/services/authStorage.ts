import * as SecureStore from 'expo-secure-store';
import type { User } from '../types';

const AUTH_STORAGE_KEY = 'music_vault_session_v1';

export interface StoredSession {
  token: string | null;
  user: User;
}

export async function saveSession(session: StoredSession): Promise<void> {
  await SecureStore.setItemAsync(AUTH_STORAGE_KEY, JSON.stringify(session));
}

export async function loadSession(): Promise<StoredSession | null> {
  const raw = await SecureStore.getItemAsync(AUTH_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredSession;
    if (Number.isInteger(parsed?.user?.id) && !!parsed?.user?.username && (typeof parsed.token === 'string' || parsed.token === null)) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(AUTH_STORAGE_KEY);
}
