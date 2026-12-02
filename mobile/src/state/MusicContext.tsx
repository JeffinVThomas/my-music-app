import type { AudioPlayer } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import { File, UploadType } from 'expo-file-system';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  addTrackToPlaylistRequest,
  createPlaylistRequest,
  deletePlaylistRequest,
  deleteTrackRequest,
  fetchPlaylistsRequest,
  fetchTracksRequest,
  getStreamUrlRequest,
  getUploadUrlRequest,
  loginRequest,
  registerTrackRequest,
  removeTrackFromPlaylistRequest,
  toggleFavoriteRequest,
} from '../services/apiClient';
import { playAudioUri, subscribeAudioStatus } from '../services/audioEngine';
import { clearSession, loadSession, saveSession } from '../services/authStorage';
import {
  cacheTrackFromUrl,
  clearAllCache,
  getCachedTrackUri,
  getCacheStats,
  loadPinnedPlaylistIds,
  removeCachedTrack,
  savePinnedPlaylistIds,
  setCacheCapMb,
} from '../services/cacheManager';
import {
  clearLocalLibrary,
  loadLocalLibrary,
  loadLocalPlaylists,
  saveLocalLibrary,
  saveLocalPlaylists,
} from '../services/librarySync';
import type {
  CacheCapMb,
  CacheStats,
  Playlist,
  RepeatMode,
  SleepTimerMinutes,
  Track,
  User,
} from '../types';

interface MusicContextValue {
  booting: boolean;
  user: User | null;
  token: string | null;
  tracks: Track[];
  playlists: Playlist[];
  pinnedPlaylistIds: number[];
  catalogVersion: number | null;
  syncing: boolean;
  currentTrack: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  positionSec: number;
  durationSec: number;
  shuffleOn: boolean;
  repeatMode: RepeatMode;
  sleepMinutes: SleepTimerMinutes;
  cacheStats: CacheStats;
  cachedTrackSet: Set<string>;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  syncLibrary: (force?: boolean) => Promise<void>;
  playTrack: (track: Track, queueList?: Track[]) => Promise<void>;
  togglePlayPause: () => void;
  playNext: () => Promise<void>;
  playPrev: () => Promise<void>;
  seekTo: (sec: number) => Promise<void>;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setSleepTimer: (mins: SleepTimerMinutes) => void;
  toggleFavorite: (trackId: string) => Promise<void>;
  deleteTrack: (trackId: string) => Promise<void>;
  uploadTrackFromPhone: () => Promise<string | null>;
  createPlaylist: (name: string) => Promise<Playlist | null>;
  deletePlaylist: (playlistId: number) => Promise<void>;
  addTrackToPlaylist: (playlistId: number, trackId: string) => Promise<void>;
  removeTrackFromPlaylist: (playlistId: number, trackId: string) => Promise<void>;
  togglePlaylistPin: (playlistId: number) => Promise<void>;
  cacheTrackOffline: (track: Track) => Promise<void>;
  updateCacheCap: (capMb: CacheCapMb) => Promise<void>;
  wipeCache: () => Promise<void>;
}

const MusicContext = createContext<MusicContextValue | null>(null);

export function MusicProvider({ children }: { children: React.ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [pinnedPlaylistIds, setPinnedPlaylistIds] = useState<number[]>([]);
  const [catalogVersion, setCatalogVersion] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);

  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [positionSec, setPositionSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [shuffleOn, setShuffleOn] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [sleepMinutes, setSleepMinutes] = useState<SleepTimerMinutes>(0);
  const [cacheStats, setCacheStats] = useState<CacheStats>({
    usedBytes: 0,
    capMb: 500,
    cachedIds: [],
  });

  const playerRef = useRef<AudioPlayer | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);
  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishingGuardRef = useRef(false);

  const pinnedTrackIds = useMemo(() => {
    const ids = new Set<string>();
    const pinnedSet = new Set(pinnedPlaylistIds);
    for (const pl of playlists) {
      if (pinnedSet.has(pl.id)) {
        for (const tid of pl.track_ids) ids.add(tid);
      }
    }
    return ids;
  }, [playlists, pinnedPlaylistIds]);

  const cachedTrackSet = useMemo(() => new Set(cacheStats.cachedIds), [cacheStats.cachedIds]);

  const refreshCacheStats = useCallback(async () => {
    const stats = await getCacheStats();
    setCacheStats(stats);
  }, []);

  const syncWithServer = useCallback(
    async (authToken: string, knownVersion: number | null) => {
      setSyncing(true);
      try {
        const [trackRes, plRes] = await Promise.all([
          fetchTracksRequest(authToken, knownVersion),
          fetchPlaylistsRequest(authToken),
        ]);

        if (!trackRes.upToDate && trackRes.tracks) {
          setTracks(trackRes.tracks);
          setCatalogVersion(trackRes.catalogVersion);
          await saveLocalLibrary({
            catalogVersion: trackRes.catalogVersion,
            tracks: trackRes.tracks,
          });
        }
        setPlaylists(plRes.playlists);
        await saveLocalPlaylists(plRes.playlists);
      } finally {
        setSyncing(false);
      }
    },
    []
  );

  useEffect(() => {
    (async () => {
      try {
        const [session, localLib, localPls, pinnedIds, stats] = await Promise.all([
          loadSession(),
          loadLocalLibrary(),
          loadLocalPlaylists(),
          loadPinnedPlaylistIds(),
          getCacheStats(),
        ]);
        setPinnedPlaylistIds(pinnedIds);
        setCacheStats(stats);

        if (localLib) {
          setTracks(localLib.tracks);
          setCatalogVersion(localLib.catalogVersion);
          setQueue(localLib.tracks);
        }
        if (localPls.length) {
          setPlaylists(localPls);
        }
        if (session) {
          setUser(session.user);
          setToken(session.token);
          syncWithServer(session.token, localLib?.catalogVersion ?? null).catch(() => {});
        }
      } finally {
        setBooting(false);
      }
    })();

    return () => {
      unsubRef.current?.();
      if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    };
  }, [syncWithServer]);

  const playTrackRef = useRef<(track: Track, list?: Track[]) => Promise<void>>(async () => {});

  const playNext = useCallback(async () => {
    const activeQueue = queue.length > 0 ? queue : tracks;
    if (activeQueue.length === 0) return;

    if (shuffleOn) {
      const next = activeQueue[Math.floor(Math.random() * activeQueue.length)];
      await playTrackRef.current(next, activeQueue);
      return;
    }

    const idx = currentTrack ? activeQueue.findIndex((t) => t.id === currentTrack.id) : -1;
    const nextIdx = idx + 1;
    if (nextIdx >= activeQueue.length) {
      if (repeatMode === 'all') {
        await playTrackRef.current(activeQueue[0], activeQueue);
      } else {
        playerRef.current?.pause();
        setIsPlaying(false);
      }
      return;
    }
    await playTrackRef.current(activeQueue[nextIdx], activeQueue);
  }, [queue, tracks, shuffleOn, currentTrack, repeatMode]);

  const playPrev = useCallback(async () => {
    if (positionSec > 4 && playerRef.current) {
      await playerRef.current.seekTo(0);
      return;
    }
    const activeQueue = queue.length > 0 ? queue : tracks;
    if (activeQueue.length === 0) return;
    const idx = currentTrack ? activeQueue.findIndex((t) => t.id === currentTrack.id) : 0;
    const prevIdx = (idx - 1 + activeQueue.length) % activeQueue.length;
    await playTrackRef.current(activeQueue[prevIdx], activeQueue);
  }, [positionSec, queue, tracks, currentTrack]);

  const attachStatusListener = useCallback(
    (player: AudioPlayer) => {
      unsubRef.current?.();
      unsubRef.current = subscribeAudioStatus(player, (status) => {
        setIsPlaying(status.playing);
        setIsBuffering(status.isBuffering);
        setPositionSec(status.currentTime || 0);
        if (status.duration > 0) setDurationSec(status.duration);

        if (status.didJustFinish && !finishingGuardRef.current) {
          finishingGuardRef.current = true;
          setTimeout(() => {
            finishingGuardRef.current = false;
          }, 800);

          if (repeatMode === 'one') {
            player.seekTo(0).then(() => player.play());
          } else {
            void playNext();
          }
        }
      });
    },
    [repeatMode, playNext]
  );

  const playTrack = useCallback(
    async (track: Track, queueList?: Track[]) => {
      if (!token) return;
      if (queueList) setQueue(queueList);
      setCurrentTrack(track);
      setPositionSec(0);
      setDurationSec(track.duration_sec || 0);
      setIsBuffering(true);

      let uri = await getCachedTrackUri(track);
      let signedUrl: string | null = null;
      if (!uri) {
        const res = await getStreamUrlRequest(token, track.b2_key);
        signedUrl = res.url;
        uri = signedUrl;
      }

      const player = await playAudioUri(uri, track);
      playerRef.current = player;
      attachStatusListener(player);

      if (signedUrl) {
        cacheTrackFromUrl(track, signedUrl, pinnedTrackIds).then(() => {
          void refreshCacheStats();
        });
      } else {
        void refreshCacheStats();
      }
    },
    [token, attachStatusListener, pinnedTrackIds, refreshCacheStats]
  );

  playTrackRef.current = playTrack;

  const signIn = useCallback(
    async (username: string, password: string) => {
      const res = await loginRequest(username, password);
      await saveSession({ token: res.token, user: res.user });
      setToken(res.token);
      setUser(res.user);
      await syncWithServer(res.token, null);
    },
    [syncWithServer]
  );

  const signOut = useCallback(async () => {
    playerRef.current?.pause();
    playerRef.current?.clearLockScreenControls();
    await clearSession();
    await clearLocalLibrary();
    setToken(null);
    setUser(null);
    setTracks([]);
    setPlaylists([]);
    setCurrentTrack(null);
    setIsPlaying(false);
  }, []);

  const syncLibrary = useCallback(
    async (force = false) => {
      if (!token) return;
      await syncWithServer(token, force ? null : catalogVersion);
    },
    [token, catalogVersion, syncWithServer]
  );

  const togglePlayPause = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (player.playing) {
      player.pause();
      setIsPlaying(false);
    } else {
      player.play();
      setIsPlaying(true);
    }
  }, []);

  const seekTo = useCallback(async (sec: number) => {
    if (!playerRef.current) return;
    await playerRef.current.seekTo(sec);
    setPositionSec(sec);
  }, []);

  const toggleShuffle = useCallback(() => setShuffleOn((s) => !s), []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'));
  }, []);

  const setSleepTimer = useCallback((mins: SleepTimerMinutes) => {
    if (sleepTimerRef.current) {
      clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    setSleepMinutes(mins);
    if (mins > 0) {
      sleepTimerRef.current = setTimeout(() => {
        playerRef.current?.pause();
        setIsPlaying(false);
        setSleepMinutes(0);
      }, mins * 60 * 1000);
    }
  }, []);

  const toggleFavorite = useCallback(
    async (trackId: string) => {
      if (!token) return;
      const res = await toggleFavoriteRequest(token, trackId);
      setTracks((prev) => {
        const next = prev.map((t) =>
          t.id === trackId ? { ...t, is_favorite: res.is_favorite } : t
        );
        void saveLocalLibrary({ catalogVersion: res.catalogVersion, tracks: next });
        return next;
      });
      setCurrentTrack((cur) =>
        cur && cur.id === trackId ? { ...cur, is_favorite: res.is_favorite } : cur
      );
      setCatalogVersion(res.catalogVersion);
    },
    [token]
  );

  const deleteTrack = useCallback(
    async (trackId: string) => {
      if (!token || user?.role !== 'admin') return;
      const res = await deleteTrackRequest(token, trackId);
      await removeCachedTrack(trackId);
      await refreshCacheStats();

      setTracks((prev) => {
        const next = prev.filter((t) => t.id !== trackId);
        void saveLocalLibrary({ catalogVersion: res.catalogVersion, tracks: next });
        return next;
      });
      setPlaylists((prev) => {
        const next = prev.map((pl) => ({
          ...pl,
          track_ids: pl.track_ids.filter((id) => id !== trackId),
        }));
        void saveLocalPlaylists(next);
        return next;
      });
      if (currentTrack?.id === trackId) {
        playerRef.current?.pause();
        setCurrentTrack(null);
        setIsPlaying(false);
      }
      setCatalogVersion(res.catalogVersion);
    },
    [token, user, currentTrack, refreshCacheStats]
  );

  const uploadTrackFromPhone = useCallback(async (): Promise<string | null> => {
    if (!token || user?.role !== 'admin') return null;
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['audio/*'],
      copyToCacheDirectory: true,
    });
    if (picked.canceled || !picked.assets[0]) return null;

    const asset = picked.assets[0];
    const mimeType = asset.mimeType || 'audio/mpeg';
    const fileName = asset.name || 'upload.mp3';
    const fileSize = asset.size || 0;

    const { id, b2Key, uploadUrl } = await getUploadUrlRequest(token, fileName, mimeType);
    const localFile = new File(asset.uri);
    const uploadResult = await localFile.upload(uploadUrl, {
      httpMethod: 'PUT',
      uploadType: UploadType.BINARY_CONTENT,
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'private, max-age=604800',
      },
    });
    if (uploadResult.status < 200 || uploadResult.status >= 300) {
      throw new Error(`Upload failed (${uploadResult.status})`);
    }

    const cleanTitle = fileName.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim();
    const { track, catalogVersion: nextVersion } = await registerTrackRequest(token, {
      id,
      b2_key: b2Key,
      title: cleanTitle || fileName,
      file_size: fileSize || localFile.size || 1,
      mime_type: mimeType,
      original_filename: fileName,
    });

    if (track) {
      setTracks((prev) => {
        const next = [...prev, track].sort((a, b) => a.title.localeCompare(b.title));
        void saveLocalLibrary({ catalogVersion: nextVersion, tracks: next });
        return next;
      });
      setCatalogVersion(nextVersion);
    }
    return cleanTitle;
  }, [token, user]);

  const createPlaylist = useCallback(
    async (name: string): Promise<Playlist | null> => {
      if (!token) return null;
      const { playlist } = await createPlaylistRequest(token, name);
      setPlaylists((prev) => {
        const next = [...prev, playlist];
        void saveLocalPlaylists(next);
        return next;
      });
      return playlist;
    },
    [token]
  );

  const deletePlaylist = useCallback(
    async (playlistId: number) => {
      if (!token) return;
      await deletePlaylistRequest(token, playlistId);
      setPlaylists((prev) => {
        const next = prev.filter((p) => p.id !== playlistId);
        void saveLocalPlaylists(next);
        return next;
      });
    },
    [token]
  );

  const addTrackToPlaylist = useCallback(
    async (playlistId: number, trackId: string) => {
      if (!token) return;
      await addTrackToPlaylistRequest(token, playlistId, trackId);
      setPlaylists((prev) => {
        const next = prev.map((p) =>
          p.id === playlistId && !p.track_ids.includes(trackId)
            ? { ...p, track_ids: [...p.track_ids, trackId] }
            : p
        );
        void saveLocalPlaylists(next);
        return next;
      });
    },
    [token]
  );

  const removeTrackFromPlaylist = useCallback(
    async (playlistId: number, trackId: string) => {
      if (!token) return;
      await removeTrackFromPlaylistRequest(token, playlistId, trackId);
      setPlaylists((prev) => {
        const next = prev.map((p) =>
          p.id === playlistId
            ? { ...p, track_ids: p.track_ids.filter((id) => id !== trackId) }
            : p
        );
        void saveLocalPlaylists(next);
        return next;
      });
    },
    [token]
  );

  const togglePlaylistPin = useCallback(
    async (playlistId: number) => {
      const next = pinnedPlaylistIds.includes(playlistId)
        ? pinnedPlaylistIds.filter((id) => id !== playlistId)
        : [...pinnedPlaylistIds, playlistId];
      setPinnedPlaylistIds(next);
      await savePinnedPlaylistIds(next);
    },
    [pinnedPlaylistIds]
  );

  const cacheTrackOffline = useCallback(
    async (track: Track) => {
      if (!token) return;
      const { url } = await getStreamUrlRequest(token, track.b2_key);
      await cacheTrackFromUrl(track, url, new Set([...pinnedTrackIds, track.id]));
      await refreshCacheStats();
    },
    [token, pinnedTrackIds, refreshCacheStats]
  );

  const updateCacheCap = useCallback(
    async (capMb: CacheCapMb) => {
      const stats = await setCacheCapMb(capMb, pinnedTrackIds);
      setCacheStats(stats);
    },
    [pinnedTrackIds]
  );

  const wipeCache = useCallback(async () => {
    const stats = await clearAllCache();
    setCacheStats(stats);
  }, []);

  return (
    <MusicContext.Provider
      value={{
        booting,
        user,
        token,
        tracks,
        playlists,
        pinnedPlaylistIds,
        catalogVersion,
        syncing,
        currentTrack,
        isPlaying,
        isBuffering,
        positionSec,
        durationSec,
        shuffleOn,
        repeatMode,
        sleepMinutes,
        cacheStats,
        cachedTrackSet,
        signIn,
        signOut,
        syncLibrary,
        playTrack,
        togglePlayPause,
        playNext,
        playPrev,
        seekTo,
        toggleShuffle,
        cycleRepeat,
        setSleepTimer,
        toggleFavorite,
        deleteTrack,
        uploadTrackFromPhone,
        createPlaylist,
        deletePlaylist,
        addTrackToPlaylist,
        removeTrackFromPlaylist,
        togglePlaylistPin,
        cacheTrackOffline,
        updateCacheCap,
        wipeCache,
      }}
    >
      {children}
    </MusicContext.Provider>
  );
}

export function useMusic(): MusicContextValue {
  const ctx = useContext(MusicContext);
  if (!ctx) {
    throw new Error('useMusic must be used inside MusicProvider');
  }
  return ctx;
}
