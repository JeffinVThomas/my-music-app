import { API_BASE_URL } from '../config/api';
import type { Playlist, Track, User } from '../types';

export class ApiResponseError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

type UnauthorizedListener = (token: string) => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();

export function onUnauthorized(listener: UnauthorizedListener) {
  unauthorizedListeners.add(listener);
  return () => { unauthorizedListeners.delete(listener); };
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 15000);
  let res: Response;
  let data: Record<string, unknown>;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { ...options, headers, signal: timeout.signal });
    data = await res.json().catch(() => ({}));
  } catch (error) {
    if (timeout.signal.aborted) throw new Error('The connection timed out. Try again.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    if (res.status === 401 && token && path !== '/api/auth/logout') {
      unauthorizedListeners.forEach((listener) => listener(token));
    }
    const msg = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new ApiResponseError(msg, res.status);
  }
  return data as T;
}

export function loginRequest(username: string, password: string) {
  return requestJson<{ token: string; user: User }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function logoutRequest(token: string) {
  return requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token);
}

export function fetchTracksRequest(token: string, knownVersion: number | null) {
  const query = knownVersion !== null ? `?version=${knownVersion}` : '';
  return requestJson<{
    upToDate: boolean;
    catalogVersion: number;
    tracks?: Track[];
  }>(`/api/tracks${query}`, { method: 'GET' }, token);
}

export function getStreamUrlRequest(token: string, b2Key: string) {
  return requestJson<{ url: string; expiresIn: number }>(
    '/api/stream-url',
    { method: 'POST', body: JSON.stringify({ b2Key }) },
    token
  );
}

export function toggleFavoriteRequest(token: string, trackId: string, isFavorite: boolean) {
  return requestJson<{ id: string; is_favorite: boolean; catalogVersion: number }>(
    `/api/tracks/${encodeURIComponent(trackId)}/favorite`,
    { method: 'POST', body: JSON.stringify({ isFavorite }) },
    token
  );
}

export function deleteTrackRequest(token: string, trackId: string) {
  return requestJson<{ deleted: boolean; id: string; catalogVersion: number }>(
    `/api/tracks/${encodeURIComponent(trackId)}`,
    { method: 'DELETE' },
    token
  );
}

export function getUploadUrlRequest(token: string, filename: string, mimeType: string) {
  return requestJson<{ id: string; b2Key: string; uploadUrl: string; expiresIn: number; mimeType?: string }>(
    '/api/upload-url',
    { method: 'POST', body: JSON.stringify({ filename, mimeType }) },
    token
  );
}

export function registerTrackRequest(
  token: string,
  payload: {
    id: string;
    b2_key: string;
    title: string;
    file_size: number;
    mime_type: string;
    original_filename: string;
  }
) {
  return requestJson<{ track: Track | null; catalogVersion: number }>(
    '/api/tracks',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}

export function fetchPlaylistsRequest(token: string) {
  return requestJson<{ playlists: Playlist[] }>('/api/playlists', { method: 'GET' }, token);
}

export function createPlaylistRequest(token: string, name: string) {
  return requestJson<{ playlist: Playlist }>(
    '/api/playlists',
    { method: 'POST', body: JSON.stringify({ name }) },
    token
  );
}

export function deletePlaylistRequest(token: string, playlistId: number) {
  return requestJson<{ deleted: boolean; id: number }>(
    `/api/playlists/${playlistId}`,
    { method: 'DELETE' },
    token
  );
}

export function addTrackToPlaylistRequest(token: string, playlistId: number, trackId: string) {
  return requestJson<{ added: boolean }>(
    `/api/playlists/${playlistId}/tracks`,
    { method: 'POST', body: JSON.stringify({ trackId }) },
    token
  );
}

export function removeTrackFromPlaylistRequest(token: string, playlistId: number, trackId: string) {
  return requestJson<{ removed: boolean }>(
    `/api/playlists/${playlistId}/tracks?trackId=${encodeURIComponent(trackId)}`,
    { method: 'DELETE' },
    token
  );
}
