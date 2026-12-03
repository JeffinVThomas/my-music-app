export type UserRole = 'admin' | 'user';

export interface User {
  id: number;
  username: string;
  role: UserRole;
}

export interface Track {
  id: string;
  b2_key: string;
  title: string;
  artist: string | null;
  album: string | null;
  duration_sec: number | null;
  bitrate_kbps: number | null;
  file_size: string;
  mime_type: string;
  is_favorite: boolean;
  play_count: number;
}

export interface Playlist {
  id: number;
  name: string;
  created_at: string;
  track_ids: string[];
}

export type TrackFilter = 'all' | 'fav' | 'cached';
export type SortOrder = 'asc' | 'desc';
export type RepeatMode = 'off' | 'all' | 'one';
export type CacheCapMb = 0 | 250 | 500 | 1000;
export type SleepTimerMinutes = 0 | 15 | 30 | 60;

export interface CacheStats {
  usedBytes: number;
  automaticBytes: number;
  capMb: CacheCapMb;
  cachedIds: string[];
  offlineIds: string[];
}
