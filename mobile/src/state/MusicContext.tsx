import type { AudioPlaylist } from 'expo-audio';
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
import {
  clearLockScreen,
  loadPlaylistWindow,
  subscribePlaylistEvents,
  updateLockScreenTrack,
} from '../services/audioEngine';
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

interface PlaybackTimeContextValue {
  positionSec: number;
  durationSec: number;
}

const MusicContext = createContext<MusicContextValue | null>(null);
const PlaybackTimeContext = createContext<PlaybackTimeContextValue>({
  positionSec: 0,
  durationSec: 0,
});

function pickAdjacentTrack(
  anchor: Track,
  activeQueue: Track[],
  direction: -1 | 1,
  shuffleOn: boolean,
  repeatMode: RepeatMode
): Track | null {
  if (activeQueue.length <= 1) return null;

  if (shuffleOn) {
    const candidates = activeQueue.filter((t) => t.id !== anchor.id);
    if (candidates.length === 0) return null;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  const idx = activeQueue.findIndex((t) => t.id === anchor.id);
  if (idx === -1) return activeQueue[0];

  const target = idx + direction;
  if (target >= 0 && target < activeQueue.length) {
    return activeQueue[target];
  }
  if (repeatMode === 'all') {
    return direction === 1 ? activeQueue[0] : activeQueue[activeQueue.length - 1];
  }
  return null;
}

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

  const playlistRef = useRef<AudioPlaylist | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);
  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const windowTracksRef = useRef<Track[]>([]);
  const suppressTransitionRef = useRef(false);

  const tokenRef = useRef(token);
  tokenRef.current = token;
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const shuffleRef = useRef(shuffleOn);
  shuffleRef.current = shuffleOn;
  const repeatRef = useRef(repeatMode);
  repeatRef.current = repeatMode;
  const positionSecRef = useRef(positionSec);
  positionSecRef.current = positionSec;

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

  const pinnedTrackIdsRef = useRef(pinnedTrackIds);
  pinnedTrackIdsRef.current = pinnedTrackIds;

  const cachedTrackSet = useMemo(() => new Set(cacheStats.cachedIds), [cacheStats.cachedIds]);

  const refreshCacheStats = useCallback(async () => {
    const stats = await getCacheStats();
    setCacheStats(stats);
  }, []);

  const resolveSource = useCallback(
    async (track: Track, authToken: string): Promise<{ uri: string; name: string; isRemote: boolean }> => {
      const cached = await getCachedTrackUri(track);
      if (cached) {
        return { uri: cached, name: track.id, isRemote: false };
      }
      const { url } = await getStreamUrlRequest(authToken, track.b2_key);
      return { uri: url, name: track.id, isRemote: true };
    },
    []
  );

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

  const handleTrackChanged = useCallback(
    async ({ currentIndex }: { previousIndex: number; currentIndex: number }) => {
      if (suppressTransitionRef.current) return;
      const pl = playlistRef.current;
      const authToken = tokenRef.current;
      if (!pl || !authToken) return;

      const sourceId = pl.sources[currentIndex]?.name;
      if (!sourceId || sourceId === currentTrackRef.current?.id) return;

      const nextTrack =
        windowTracksRef.current.find((t) => t.id === sourceId) ||
        tracksRef.current.find((t) => t.id === sourceId);
      if (!nextTrack) return;

      currentTrackRef.current = nextTrack;
      setCurrentTrack(nextTrack);
      setPositionSec(0);
      setDurationSec(nextTrack.duration_sec || 0);
      updateLockScreenTrack(pl, nextTrack);

      const activeSourceUri = pl.sources[currentIndex]?.uri;
      if (activeSourceUri && activeSourceUri.startsWith('http')) {
        void cacheTrackFromUrl(nextTrack, activeSourceUri, pinnedTrackIdsRef.current).then(() =>
          refreshCacheStats()
        );
      }

      const activeQueue = queueRef.current.length > 0 ? queueRef.current : tracksRef.current;

      // Slide the 3-slot window without disturbing the playing item
      if (currentIndex >= windowTracksRef.current.length - 1) {
        if (windowTracksRef.current.length >= 3) {
          pl.remove(0);
          windowTracksRef.current.shift();
        }
        const upcoming = pickAdjacentTrack(
          nextTrack,
          activeQueue,
          1,
          shuffleRef.current,
          repeatRef.current
        );
        if (upcoming && upcoming.id !== nextTrack.id) {
          try {
            const src = await resolveSource(upcoming, authToken);
            if (currentTrackRef.current?.id === nextTrack.id) {
              pl.add({ uri: src.uri, name: src.name });
              windowTracksRef.current.push(upcoming);
            }
          } catch {
            // Will retry on manual skip
          }
        }
      } else if (currentIndex === 0) {
        if (windowTracksRef.current.length >= 3) {
          pl.remove(windowTracksRef.current.length - 1);
          windowTracksRef.current.pop();
        }
        const preceding = pickAdjacentTrack(
          nextTrack,
          activeQueue,
          -1,
          shuffleRef.current,
          repeatRef.current
        );
        if (preceding && preceding.id !== nextTrack.id) {
          try {
            const src = await resolveSource(preceding, authToken);
            if (currentTrackRef.current?.id === nextTrack.id) {
              pl.insert({ uri: src.uri, name: src.name }, 0);
              windowTracksRef.current.unshift(preceding);
            }
          } catch {
            // Will retry on manual skip
          }
        }
      }
    },
    [resolveSource, refreshCacheStats]
  );

  const attachPlaylistListeners = useCallback(
    (pl: AudioPlaylist) => {
      unsubRef.current?.();
      unsubRef.current = subscribePlaylistEvents(
        pl,
        (status) => {
          setIsPlaying(status.playing);
          setIsBuffering(status.isBuffering);
          setPositionSec(status.currentTime || 0);
          if (status.duration > 0) setDurationSec(status.duration);
        },
        (data) => {
          void handleTrackChanged(data);
        }
      );
    },
    [handleTrackChanged]
  );

  const playTrack = useCallback(
    async (track: Track, queueList?: Track[]) => {
      const authToken = tokenRef.current;
      if (!authToken) return;

      const activeQueue = queueList ?? (queueRef.current.length > 0 ? queueRef.current : tracksRef.current);
      if (queueList) setQueue(queueList);

      currentTrackRef.current = track;
      setCurrentTrack(track);
      setPositionSec(0);
      setDurationSec(track.duration_sec || 0);
      setIsBuffering(true);

      const prevTrack = pickAdjacentTrack(
        track,
        activeQueue,
        -1,
        shuffleRef.current,
        repeatRef.current
      );
      const nextTrack = pickAdjacentTrack(
        track,
        activeQueue,
        1,
        shuffleRef.current,
        repeatRef.current
      );

      const currentSrc = await resolveSource(track, authToken);
      const [prevSrc, nextSrc] = await Promise.all([
        prevTrack ? resolveSource(prevTrack, authToken).catch(() => null) : Promise.resolve(null),
        nextTrack ? resolveSource(nextTrack, authToken).catch(() => null) : Promise.resolve(null),
      ]);

      const windowTracks: Track[] = [];
      const sources: Array<{ uri: string; name: string }> = [];
      if (prevTrack && prevSrc) {
        windowTracks.push(prevTrack);
        sources.push({ uri: prevSrc.uri, name: prevSrc.name });
      }
      const startIndex = sources.length;
      windowTracks.push(track);
      sources.push({ uri: currentSrc.uri, name: currentSrc.name });
      if (nextTrack && nextSrc) {
        windowTracks.push(nextTrack);
        sources.push({ uri: nextSrc.uri, name: nextSrc.name });
      }

      windowTracksRef.current = windowTracks;
      suppressTransitionRef.current = true;

      const pl = await loadPlaylistWindow(
        sources,
        startIndex,
        track,
        repeatRef.current === 'one'
      );
      playlistRef.current = pl;
      attachPlaylistListeners(pl);

      setTimeout(() => {
        suppressTransitionRef.current = false;
      }, 200);

      if (currentSrc.isRemote) {
        cacheTrackFromUrl(track, currentSrc.uri, pinnedTrackIdsRef.current).then(() => {
          void refreshCacheStats();
        });
      } else {
        void refreshCacheStats();
      }
    },
    [resolveSource, attachPlaylistListeners, refreshCacheStats]
  );

  const playNext = useCallback(async () => {
    const pl = playlistRef.current;
    if (pl && pl.currentIndex + 1 < pl.trackCount) {
      pl.next();
      return;
    }
    const activeQueue = queueRef.current.length > 0 ? queueRef.current : tracksRef.current;
    if (activeQueue.length === 0) return;
    if (shuffleRef.current) {
      const pick = activeQueue[Math.floor(Math.random() * activeQueue.length)];
      await playTrack(pick, activeQueue);
    } else if (repeatRef.current === 'all') {
      await playTrack(activeQueue[0], activeQueue);
    }
  }, [playTrack]);

  const playPrev = useCallback(async () => {
    const pl = playlistRef.current;
    if (!pl) return;
    if (positionSecRef.current > 4) {
      await pl.seekTo(0);
      return;
    }
    if (pl.currentIndex > 0) {
      pl.previous();
      return;
    }
    const activeQueue = queueRef.current.length > 0 ? queueRef.current : tracksRef.current;
    if (activeQueue.length > 0 && repeatRef.current === 'all') {
      await playTrack(activeQueue[activeQueue.length - 1], activeQueue);
    } else {
      await pl.seekTo(0);
    }
  }, [playTrack]);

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
    playlistRef.current?.pause();
    clearLockScreen(playlistRef.current);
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
    const pl = playlistRef.current;
    if (!pl) return;
    if (pl.playing) {
      pl.pause();
      setIsPlaying(false);
    } else {
      pl.play();
      setIsPlaying(true);
    }
  }, []);

  const seekTo = useCallback(async (sec: number) => {
    if (!playlistRef.current) return;
    await playlistRef.current.seekTo(sec);
    setPositionSec(sec);
  }, []);

  const toggleShuffle = useCallback(() => setShuffleOn((s) => !s), []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((m) => {
      const next: RepeatMode = m === 'off' ? 'all' : m === 'all' ? 'one' : 'off';
      if (playlistRef.current) {
        playlistRef.current.loop = next === 'one' ? 'single' : 'none';
      }
      return next;
    });
  }, []);

  const setSleepTimer = useCallback((mins: SleepTimerMinutes) => {
    if (sleepTimerRef.current) {
      clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
    setSleepMinutes(mins);
    if (mins > 0) {
      sleepTimerRef.current = setTimeout(() => {
        playlistRef.current?.pause();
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
        playlistRef.current?.pause();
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

  const musicValue = useMemo<MusicContextValue>(
    () => ({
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
    }),
    [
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
    ]
  );

  const timeValue = useMemo(
    () => ({ positionSec, durationSec }),
    [positionSec, durationSec]
  );

  return (
    <MusicContext.Provider value={musicValue}>
      <PlaybackTimeContext.Provider value={timeValue}>
        {children}
      </PlaybackTimeContext.Provider>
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

export function usePlaybackTime(): PlaybackTimeContextValue {
  return useContext(PlaybackTimeContext);
}
