import type { AudioPlaylist } from 'expo-audio';
import { Alert, AppState } from 'react-native';
import { API_BASE_URL } from '../config/api';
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
  ApiResponseError,
  createPlaylistRequest,
  deletePlaylistRequest,
  deleteTrackRequest,
  fetchPlaylistsRequest,
  fetchTracksRequest,
  getStreamUrlRequest,
  getUploadUrlRequest,
  loginRequest,
  logoutRequest,
  onUnauthorized,
  registerTrackRequest,
  removeTrackFromPlaylistRequest,
  toggleFavoriteRequest,
} from '../services/apiClient';
import {
  clearLockScreen,
  loadPlaylistWindow,
  subscribePlaylistEvents,
  supportsNativeQueue,
  updateLockScreenTrack,
  type RemoteSkipDirection,
} from '../services/audioEngine';
import { createRequestSequence } from '../services/requestSequence';
import { createManualSkipGate, createPlaybackEventGuard } from '../services/playbackGuards';
import { clearSession, loadSession, saveSession, type StoredSession } from '../services/authStorage';
import {
  cacheTrack,
  cancelCacheDownloads,
  clearAllCache,
  getCachedTrackUri,
  getCacheStats,
  loadPinnedPlaylistIds,
  removeCachedTrack,
  savePinnedPlaylistIds,
  setCacheCapMb,
} from '../services/cacheManager';
import {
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
  offlineTrackSet: Set<string>;
  pendingPlaylistIds: number[];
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

const emptyCacheStats: CacheStats = { usedBytes: 0, automaticBytes: 0, capMb: 500, cachedIds: [], offlineIds: [] };

function accountScope(user: User) {
  return `${encodeURIComponent(API_BASE_URL).replace(/%/g, '_')}-${user.id}`;
}

function showError(title: string, error: unknown) {
  Alert.alert(title, error instanceof Error ? error.message : 'Please try again.');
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
  const [pendingPlaylistIds, setPendingPlaylistIds] = useState<number[]>([]);
  const pendingPins = useRef(new Set<number>());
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
  const [cacheStats, setCacheStats] = useState<CacheStats>(emptyCacheStats);
  const sessionRef = useRef<StoredSession | null>(null);
  const syncRequest = useRef(createRequestSequence());
  const playRequest = useRef(createRequestSequence());
  const pendingPlayback = useRef<number | null>(null);
  const pinIdsRef = useRef<number[]>([]);
  const persistSession = useRef<Promise<void>>(Promise.resolve());

  const storeSession = useCallback((session: StoredSession | null) => {
    const save = persistSession.current.then(() => session ? saveSession(session) : clearSession());
    persistSession.current = save.catch(() => {});
    return save;
  }, []);

  const setPinIds = useCallback((ids: number[]) => {
    pinIdsRef.current = ids;
    setPinnedPlaylistIds(ids);
  }, []);

  const playlistRef = useRef<AudioPlaylist | null>(null);
  const unsubRef = useRef<(() => void) | null>(null);
  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const windowTracksRef = useRef<Track[]>([]);
  const suppressTransitionRef = useRef(false);
  const onQueueEnded = useRef<(() => Promise<void>) | null>(null);
  const manualSkip = useRef(createManualSkipGate());
  const onRemoteSkip = useRef<((direction: RemoteSkipDirection) => void) | null>(null);
  const playbackEvents = useRef(createPlaybackEventGuard());

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const currentTrackRef = useRef(currentTrack);
  const shuffleRef = useRef(shuffleOn);
  shuffleRef.current = shuffleOn;
  const repeatRef = useRef(repeatMode);
  repeatRef.current = repeatMode;
  const positionSecRef = useRef(positionSec);
  positionSecRef.current = positionSec;

  const cachedTrackSet = useMemo(() => new Set(cacheStats.cachedIds), [cacheStats.cachedIds]);
  const offlineTrackSet = useMemo(() => new Set(cacheStats.offlineIds), [cacheStats.offlineIds]);

  const refreshCacheStats = useCallback(async (owner: string) => {
    const stats = await getCacheStats(owner);
    if (sessionRef.current && accountScope(sessionRef.current.user) === owner) setCacheStats(stats);
  }, []);

  const resolveSource = useCallback(
    async (track: Track, owner: string, authToken: string | null): Promise<{ uri: string; name: string; isRemote: boolean }> => {
      const cached = await getCachedTrackUri(owner, track);
      if (cached) return { uri: cached, name: track.id, isRemote: false };
      if (!authToken) throw new Error('Sign in again or choose a downloaded song.');
      const { url } = await getStreamUrlRequest(authToken, track.b2_key);
      return { uri: url, name: track.id, isRemote: true };
    },
    []
  );

  const syncWithServer = useCallback(
    async (session: StoredSession, knownVersion: number | null) => {
      const authToken = session.token;
      if (!authToken || sessionRef.current !== session) return;
      const request = syncRequest.current.next();
      const owner = accountScope(session.user);
      const isCurrent = () => syncRequest.current.isCurrent(request) && sessionRef.current === session;
      setSyncing(true);
      try {
        const [trackRes, plRes] = await Promise.all([
          fetchTracksRequest(authToken, knownVersion),
          fetchPlaylistsRequest(authToken),
        ]);
        if (!isCurrent()) return;
        if (!trackRes.upToDate && trackRes.tracks) {
          tracksRef.current = trackRes.tracks;
          setTracks(trackRes.tracks);
          setCurrentTrack((current) => current
            ? trackRes.tracks?.find((t) => t.id === current.id) ?? current
            : current);
          setCatalogVersion(trackRes.catalogVersion);
          await saveLocalLibrary(owner, {
            catalogVersion: trackRes.catalogVersion,
            tracks: trackRes.tracks,
          });
        }
        if (!isCurrent()) return;
        setPlaylists(plRes.playlists);
        await saveLocalPlaylists(owner, plRes.playlists);
      } finally {
        if (isCurrent()) setSyncing(false);
      }
    },
    []
  );

  const hydrateAccount = useCallback(async (session: StoredSession) => {
    const owner = accountScope(session.user);
    const [localLib, localPls, pinnedIds, stats] = await Promise.allSettled([
      loadLocalLibrary(owner),
      loadLocalPlaylists(owner),
      loadPinnedPlaylistIds(owner),
      getCacheStats(owner),
    ]);
    if (sessionRef.current !== session) return null;
    const library = localLib.status === 'fulfilled' ? localLib.value : null;
    setTracks(library?.tracks ?? []);
    setCatalogVersion(library?.catalogVersion ?? null);
    setQueue([]);
    setPlaylists(localPls.status === 'fulfilled' ? localPls.value : []);
    setPinIds(pinnedIds.status === 'fulfilled' ? pinnedIds.value : []);
    setCacheStats(stats.status === 'fulfilled' ? stats.value : emptyCacheStats);
    return library?.catalogVersion ?? null;
  }, [setPinIds]);

  const resetPlayback = useCallback(() => {
    playRequest.current.next();
    manualSkip.current.reset();
    playbackEvents.current.reset();
    pendingPlayback.current = null;
    windowTracksRef.current = [];
    queueRef.current = [];
    currentTrackRef.current = null;
    unsubRef.current?.();
    unsubRef.current = null;
    clearLockScreen(playlistRef.current);
    playlistRef.current?.clear();
    if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    sleepTimerRef.current = null;
    setQueue([]);
    setCurrentTrack(null);
    setPositionSec(0);
    setDurationSec(0);
    setIsPlaying(false);
    setIsBuffering(false);
    setSleepMinutes(0);
  }, []);

  useEffect(() => {
    const unsubscribe = onUnauthorized((rejectedToken) => {
      const session = sessionRef.current;
      if (!session || session.token !== rejectedToken) return;
      const offlineSession = { ...session, token: null };
      sessionRef.current = offlineSession;
      cancelCacheDownloads(accountScope(session.user));
      syncRequest.current.next();
      setSyncing(false);
      setToken(null);
      void storeSession(offlineSession).catch(() => {});
    });
    let mounted = true;
    void (async () => {
      try {
        const session = await loadSession();
        if (!session || !mounted) return;
        sessionRef.current = session;
        const version = await hydrateAccount(session);
        if (!mounted || sessionRef.current !== session) return;
        setUser(session.user);
        setToken(session.token);
        if (session.token) void syncWithServer(session, version).catch(() => {});
      } catch {
        // Local storage failure must not trap the app on its splash screen.
      } finally {
        if (mounted) setBooting(false);
      }
    })();

    const appState = AppState.addEventListener('change', (state) => {
      const session = sessionRef.current;
      if (state === 'active' && session) void refreshCacheStats(accountScope(session.user)).catch(() => {});
    });

    return () => {
      mounted = false;
      appState.remove();
      unsubscribe();
      unsubRef.current?.();
      if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    };
  }, [hydrateAccount, refreshCacheStats, storeSession, syncWithServer]);

  const autoCache = useCallback((owner: string, track: Track, url: string) => {
    void cacheTrack(owner, track, async () => url, false)
      .then((uri) => uri ? refreshCacheStats(owner) : undefined)
      .catch(() => {});
  }, [refreshCacheStats]);

  const handleTrackChanged = useCallback(
    async ({ currentIndex }: { previousIndex: number; currentIndex: number }) => {
      if (!supportsNativeQueue || suppressTransitionRef.current || pendingPlayback.current !== null) return;
      const pl = playlistRef.current;
      const session = sessionRef.current;
      if (!pl || !session || pl.currentIndex !== currentIndex) return;
      const owner = accountScope(session.user);
      const revision = playRequest.current.current();
      const sourceId = pl.sources[currentIndex]?.name;
      if (!sourceId || sourceId === currentTrackRef.current?.id) return;

      const nextTrack = windowTracksRef.current.find((track) => track.id === sourceId)
        ?? tracksRef.current.find((track) => track.id === sourceId);
      if (!nextTrack) return;

      playbackEvents.current.reset();
      currentTrackRef.current = nextTrack;
      setCurrentTrack(nextTrack);
      setPositionSec(0);
      setDurationSec(nextTrack.duration_sec || 0);
      updateLockScreenTrack(pl, nextTrack);

      const activeSourceUri = pl.sources[currentIndex]?.uri;
      if (activeSourceUri?.startsWith('https://')) autoCache(owner, nextTrack, activeSourceUri);

      const activeQueue = queueRef.current.length > 0 ? queueRef.current : tracksRef.current;
      const direction = currentIndex >= windowTracksRef.current.length - 1 ? 1 : currentIndex === 0 ? -1 : 0;
      if (direction === 0) return;

      const adjacent = pickAdjacentTrack(nextTrack, activeQueue, direction, shuffleRef.current, repeatRef.current);
      if (!adjacent || adjacent.id === nextTrack.id) return;
      try {
        const source = await resolveSource(adjacent, owner, sessionRef.current?.token ?? null);
        if (!playRequest.current.isCurrent(revision) || currentTrackRef.current?.id !== nextTrack.id
            || pl.sources[pl.currentIndex]?.name !== nextTrack.id) return;
        if (direction === 1) {
          if (windowTracksRef.current.length >= 3) {
            pl.remove(0);
            windowTracksRef.current.shift();
          }
          pl.add({ uri: source.uri, name: source.name });
          windowTracksRef.current.push(adjacent);
        } else {
          if (windowTracksRef.current.length >= 3) {
            pl.remove(windowTracksRef.current.length - 1);
            windowTracksRef.current.pop();
          }
          pl.insert({ uri: source.uri, name: source.name }, 0);
          windowTracksRef.current.unshift(adjacent);
        }
      } catch {
        // An unavailable neighbor must not interrupt the current song.
      }
    },
    [resolveSource, autoCache]
  );

  const attachPlaylistListeners = useCallback(
    (pl: AudioPlaylist) => {
      unsubRef.current?.();
      unsubRef.current = subscribePlaylistEvents(
        pl,
        (status) => {
          if (pendingPlayback.current !== null || playlistRef.current !== pl || !currentTrackRef.current) return;
          if (status.currentIndex !== pl.currentIndex || pl.sources[pl.currentIndex]?.name !== currentTrackRef.current.id) return;
          if ('error' in status && status.error) {
            setIsBuffering(false);
            setIsPlaying(false);
            if (playbackEvents.current.claimError()) {
              Alert.alert('Playback failed', 'Try the song again or choose an offline download.');
            }
            return;
          }
          setIsPlaying(status.playing);
          setIsBuffering(status.isBuffering);
          setPositionSec(status.currentTime || 0);
          if (status.duration > 0) setDurationSec(status.duration);
          if (status.didJustFinish && !status.playing && repeatRef.current !== 'one'
              && pl.trackCount > 0 && status.currentIndex === pl.trackCount - 1
              && playbackEvents.current.claimEnd(status.currentTime, pl.currentTime, status.duration)) {
            void onQueueEnded.current?.();
          }
        },
        (data) => {
          void handleTrackChanged(data);
        },
        (direction) => {
          if (playlistRef.current === pl && currentTrackRef.current) onRemoteSkip.current?.(direction);
        }
      );
    },
    [handleTrackChanged]
  );

  const playTrack = useCallback(
    async (track: Track, queueList?: Track[]) => {
      const session = sessionRef.current;
      if (!session) return;
      const owner = accountScope(session.user);
      const id = playRequest.current.next();
      pendingPlayback.current = id;
      const isCurrent = () => playRequest.current.isCurrent(id);
      const activeQueue = queueList ?? (queueRef.current.length > 0 ? queueRef.current : tracksRef.current);
      setIsBuffering(true);

      try {
        const current = await resolveSource(track, owner, session.token);
        if (!isCurrent()) return;
        const pl = await loadPlaylistWindow(
          [{ uri: current.uri, name: current.name }],
          0,
          track,
          repeatRef.current === 'one',
          () => {
            if (!isCurrent()) return false;
            suppressTransitionRef.current = true;
            windowTracksRef.current = [track];
            return true;
          }
        );
        if (!pl || !isCurrent()) return;
        playlistRef.current = pl;
        queueRef.current = activeQueue;
        setQueue(activeQueue);
        playbackEvents.current.reset();
        currentTrackRef.current = track;
        setCurrentTrack(track);
        setPositionSec(0);
        setDurationSec(track.duration_sec || 0);
        setIsPlaying(pl.playing);
        attachPlaylistListeners(pl);
        pendingPlayback.current = null;
        suppressTransitionRef.current = false;
        setIsBuffering(pl.isBuffering);

        if (current.isRemote) autoCache(owner, track, current.uri);
        if (!supportsNativeQueue) return;

        // Resolve forward first in parallel with previous. Neither delays the selected song.
        const addNeighbor = async (direction: -1 | 1) => {
          const next = pickAdjacentTrack(track, activeQueue, direction, shuffleRef.current, repeatRef.current);
          if (!next) return;
          try {
            const source = await resolveSource(next, owner, sessionRef.current?.token ?? null);
            if (!isCurrent() || currentTrackRef.current?.id !== track.id
                || pl.sources[pl.currentIndex]?.name !== track.id) return;
            if (direction === 1 && pl.currentIndex === pl.trackCount - 1) {
              pl.add({ uri: source.uri, name: source.name });
              windowTracksRef.current.push(next);
            } else if (direction === -1 && pl.currentIndex === 0) {
              pl.insert({ uri: source.uri, name: source.name }, 0);
              windowTracksRef.current.unshift(next);
            }
          } catch {
            // A neighbor can still be retried on manual skip.
          }
        };
        void addNeighbor(1);
        void addNeighbor(-1);
      } catch (error) {
        if (isCurrent()) showError('Could not play song', error);
      } finally {
        if (isCurrent() && pendingPlayback.current === id) {
          pendingPlayback.current = null;
          suppressTransitionRef.current = false;
          setIsBuffering(false);
        }
      }
    },
    [resolveSource, attachPlaylistListeners, autoCache]
  );

  const nextQueue = queue.length ? queue : tracks;
  const preparedNext = useMemo(() => {
    if (supportsNativeQueue || !currentTrack) return null;
    return pickAdjacentTrack(currentTrack, nextQueue, 1, shuffleOn, repeatMode);
  }, [currentTrack, nextQueue, shuffleOn, repeatMode]);

  useEffect(() => {
    if (!preparedNext || !user || !token) return;
    const owner = accountScope(user);
    void cacheTrack(owner, preparedNext, async () => {
      const { url } = await getStreamUrlRequest(token, preparedNext.b2_key);
      return url;
    }, false).then((uri) => uri ? refreshCacheStats(owner) : undefined).catch(() => {});
  }, [preparedNext, user, token, refreshCacheStats]);

  const advanceQueue = useCallback(async () => {
    if (pendingPlayback.current !== null) return;
    const pl = playlistRef.current;
    if (supportsNativeQueue && pl && pl.currentIndex + 1 < pl.trackCount) {
      pl.next();
      return;
    }
    const activeQueue = queueRef.current.length > 0 ? queueRef.current : tracksRef.current;
    const current = currentTrackRef.current;
    if (!current) return;
    const next = preparedNext && current === currentTrack && activeQueue === nextQueue
      && shuffleOn === shuffleRef.current && repeatMode === repeatRef.current
      ? preparedNext
      : pickAdjacentTrack(current, activeQueue, 1, shuffleRef.current, repeatRef.current);
    if (next) await playTrack(next, activeQueue);
    else if (repeatRef.current === 'all') await playTrack(current, activeQueue);
  }, [playTrack, preparedNext, currentTrack, nextQueue, shuffleOn, repeatMode]);
  onQueueEnded.current = () => advanceQueue().catch((error) => showError('Could not advance playback', error));

  const previousTrack = useCallback(async () => {
    if (pendingPlayback.current !== null) return;
    const pl = playlistRef.current;
    if (!pl) return;
    if (supportsNativeQueue && positionSecRef.current > 4) {
      await pl.seekTo(0);
      return;
    }
    if (supportsNativeQueue && pl.currentIndex > 0) {
      pl.previous();
      return;
    }
    const activeQueue = queueRef.current.length > 0 ? queueRef.current : tracksRef.current;
    const current = currentTrackRef.current;
    const previous = current ? pickAdjacentTrack(current, activeQueue, -1, shuffleRef.current, repeatRef.current) : null;
    if (previous) await playTrack(previous, activeQueue);
    else await pl.seekTo(0);
  }, [playTrack]);

  const skipTrack = useCallback(async (direction: RemoteSkipDirection) => {
    if (pendingPlayback.current !== null) return;
    await manualSkip.current.run(direction === 'next' ? advanceQueue : previousTrack)
      .catch((error) => showError('Could not skip song', error));
  }, [advanceQueue, previousTrack]);

  const playNext = useCallback(() => skipTrack('next'), [skipTrack]);
  const playPrev = useCallback(() => skipTrack('previous'), [skipTrack]);

  useEffect(() => {
    onRemoteSkip.current = (direction) => { void skipTrack(direction); };
    return () => { onRemoteSkip.current = null; };
  }, [skipTrack]);

  const signIn = useCallback(
    async (username: string, password: string) => {
      const res = await loginRequest(username, password);
      const next = { token: res.token, user: res.user };
      const previous = sessionRef.current;
      const switchedAccount = !previous || accountScope(previous.user) !== accountScope(next.user);
      if (switchedAccount) {
        resetPlayback();
        setUser(null);
        setToken(null);
        pendingPins.current = new Set();
        setPendingPlaylistIds([]);
      }
      if (previous) cancelCacheDownloads(accountScope(previous.user));
      sessionRef.current = next;
      const save = storeSession(next);
      const version = switchedAccount ? await hydrateAccount(next) : null;
      await save;
      if (sessionRef.current !== next) return;
      setToken(next.token);
      setUser(next.user);
      void syncWithServer(next, version).catch((error) => {
        if (sessionRef.current === next) showError('Could not sync library', error);
      });
    },
    [hydrateAccount, resetPlayback, storeSession, syncWithServer]
  );

  const signOut = useCallback(async () => {
    const session = sessionRef.current;
    sessionRef.current = null;
    syncRequest.current.next();
    if (session) cancelCacheDownloads(accountScope(session.user));
    resetPlayback();
    pendingPins.current = new Set();
    setPendingPlaylistIds([]);
    setPinIds([]);
    setToken(null);
    setUser(null);
    setTracks([]);
    setPlaylists([]);
    setCatalogVersion(null);
    setCacheStats(emptyCacheStats);
    setSyncing(false);
    if (session?.token) void logoutRequest(session.token).catch(() => {});
    await storeSession(null);
  }, [resetPlayback, setPinIds, storeSession]);

  const syncLibrary = useCallback(
    async (force = false) => {
      const session = sessionRef.current;
      if (!session?.token) return;
      try {
        await syncWithServer(session, force ? null : catalogVersion);
      } catch (error) {
        if (sessionRef.current === session) showError('Could not sync library', error);
      }
    },
    [catalogVersion, syncWithServer]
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

  const syncAfterMutation = useCallback(async (session: StoredSession) => {
    if (sessionRef.current !== session) return;
    syncRequest.current.next();
    setCatalogVersion(null);
    try {
      await saveLocalLibrary(accountScope(session.user), { catalogVersion: null, tracks: tracksRef.current });
      if (sessionRef.current === session) await syncWithServer(session, null);
    } catch (error) {
      if (sessionRef.current === session) showError('Saved, but could not sync the library', error);
    }
  }, [syncWithServer]);

  const toggleFavorite = useCallback(async (trackId: string) => {
    const session = sessionRef.current;
    if (!session?.token) return;
    const track = tracksRef.current.find((item) => item.id === trackId);
    if (!track) return;
    try {
      const result = await toggleFavoriteRequest(session.token, trackId, !track.is_favorite);
      if (sessionRef.current !== session) return;
      const next = tracksRef.current.map((item) =>
        item.id === trackId ? { ...item, is_favorite: result.is_favorite } : item);
      tracksRef.current = next;
      setTracks(next);
      setCurrentTrack((current) =>
        current?.id === trackId ? { ...current, is_favorite: result.is_favorite } : current);
      await syncAfterMutation(session);
    } catch (error) {
      if (sessionRef.current === session) showError('Could not update favorite', error);
    }
  }, [syncAfterMutation]);

  const deleteTrack = useCallback(async (trackId: string) => {
    const session = sessionRef.current;
    if (!session?.token || session.user.role !== 'admin') return;
    await deleteTrackRequest(session.token, trackId);
    if (sessionRef.current !== session) return;

    const deleted = tracksRef.current.find((track) => track.id === trackId);
    const next = tracksRef.current.filter((track) => track.id !== trackId);
    tracksRef.current = next;
    setTracks(next);
    setPlaylists((items) => items.map((playlist) => ({
      ...playlist,
      track_ids: playlist.track_ids.filter((id) => id !== trackId),
    })));
    if (currentTrackRef.current?.id === trackId) resetPlayback();
    else {
      queueRef.current = queueRef.current.filter((track) => track.id !== trackId);
      setQueue(queueRef.current);
      const index = windowTracksRef.current.findIndex((track) => track.id === trackId);
      if (index !== -1) {
        playlistRef.current?.remove(index);
        windowTracksRef.current.splice(index, 1);
      }
    }

    const owner = accountScope(session.user);
    try {
      if (deleted) await removeCachedTrack(owner, deleted);
      await refreshCacheStats(owner);
    } finally {
      await syncAfterMutation(session);
    }
  }, [refreshCacheStats, resetPlayback, syncAfterMutation]);

  const uploadTrackFromPhone = useCallback(async (): Promise<string | null> => {
    const session = sessionRef.current;
    if (!session?.token || session.user.role !== 'admin') return null;
    const picked = await DocumentPicker.getDocumentAsync({
      type: ['audio/*'],
      copyToCacheDirectory: true,
    });
    if (picked.canceled || !picked.assets[0] || sessionRef.current !== session) return null;

    const asset = picked.assets[0];
    const originalMime = asset.mimeType || 'audio/mpeg';
    const fileName = asset.name || 'upload.mp3';
    const { id, b2Key, uploadUrl, mimeType = originalMime } = await getUploadUrlRequest(session.token, fileName, originalMime);
    if (sessionRef.current !== session) return null;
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
    if (sessionRef.current !== session) return null;

    const cleanTitle = fileName.replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim() || fileName;
    const metadata = {
      id,
      b2_key: b2Key,
      title: cleanTitle,
      file_size: asset.size || localFile.size || 1,
      mime_type: mimeType,
      original_filename: fileName,
    };
    const register = () => registerTrackRequest(session.token!, metadata);
    const { track } = await register().catch((error: unknown) => {
      if (sessionRef.current === session && (!(error instanceof ApiResponseError) || error.status === 409 || error.status >= 500)) {
        return register();
      }
      throw error;
    });
    if (sessionRef.current !== session) return null;
    if (track) {
      const next = [...tracksRef.current.filter((item) => item.id !== track.id), track]
        .sort((a, b) => a.title.localeCompare(b.title));
      tracksRef.current = next;
      setTracks(next);
    }
    await syncAfterMutation(session);
    return cleanTitle;
  }, [syncAfterMutation]);

  const syncPlaylists = useCallback(async (session: StoredSession) => {
    if (sessionRef.current !== session) return;
    try {
      await syncWithServer(session, catalogVersion);
    } catch (error) {
      if (sessionRef.current === session) showError('Saved, but could not refresh playlists', error);
    }
  }, [catalogVersion, syncWithServer]);

  const createPlaylist = useCallback(async (name: string): Promise<Playlist | null> => {
    const session = sessionRef.current;
    if (!session?.token) return null;
    const { playlist } = await createPlaylistRequest(session.token, name);
    if (sessionRef.current !== session) return null;
    setPlaylists((items) => [...items.filter((item) => item.id !== playlist.id), playlist]);
    await syncPlaylists(session);
    return playlist;
  }, [syncPlaylists]);

  const deletePlaylist = useCallback(async (playlistId: number) => {
    const session = sessionRef.current;
    if (!session?.token) return;
    await deletePlaylistRequest(session.token, playlistId);
    if (sessionRef.current !== session) return;
    const next = pinIdsRef.current.filter((id) => id !== playlistId);
    setPinIds(next);
    setPlaylists((items) => items.filter((playlist) => playlist.id !== playlistId));
    await savePinnedPlaylistIds(accountScope(session.user), next);
    await syncPlaylists(session);
  }, [setPinIds, syncPlaylists]);

  const addTrackToPlaylist = useCallback(async (playlistId: number, trackId: string) => {
    const session = sessionRef.current;
    if (!session?.token) return;
    await addTrackToPlaylistRequest(session.token, playlistId, trackId);
    if (sessionRef.current !== session) return;
    setPlaylists((items) => items.map((playlist) =>
      playlist.id === playlistId && !playlist.track_ids.includes(trackId)
        ? { ...playlist, track_ids: [...playlist.track_ids, trackId] }
        : playlist));
    await syncPlaylists(session);
  }, [syncPlaylists]);

  const removeTrackFromPlaylist = useCallback(async (playlistId: number, trackId: string) => {
    const session = sessionRef.current;
    if (!session?.token) return;
    await removeTrackFromPlaylistRequest(session.token, playlistId, trackId);
    if (sessionRef.current !== session) return;
    setPlaylists((items) => items.map((playlist) =>
      playlist.id === playlistId
        ? { ...playlist, track_ids: playlist.track_ids.filter((id) => id !== trackId) }
        : playlist));
    await syncPlaylists(session);
  }, [syncPlaylists]);

  const downloadSong = useCallback(async (session: StoredSession, track: Track) => {
    const owner = accountScope(session.user);
    const uri = await cacheTrack(owner, track, async () => {
      if (sessionRef.current !== session || !session.token) throw new Error('Sign in again to download new songs.');
      return (await getStreamUrlRequest(session.token, track.b2_key)).url;
    }, true);
    if (!uri) throw new Error('Download did not finish. Try again.');
  }, []);

  const togglePlaylistPin = useCallback(async (playlistId: number) => {
    const session = sessionRef.current;
    const playlist = playlists.find((entry) => entry.id === playlistId);
    if (!session || !playlist || pendingPins.current.size > 0) return;
    const owner = accountScope(session.user);
    const fullyOffline = playlist.track_ids.length > 0 && playlist.track_ids.every((id) => offlineTrackSet.has(id));
    if (pinIdsRef.current.includes(playlistId) && fullyOffline) {
      const next = pinIdsRef.current.filter((id) => id !== playlistId);
      await savePinnedPlaylistIds(owner, next);
      if (sessionRef.current === session) setPinIds(next);
      return;
    }
    if (!playlist.track_ids.length) throw new Error('Add songs to the playlist first.');
    const pending = pendingPins.current;
    pending.add(playlistId);
    setPendingPlaylistIds([...pending]);
    try {
      for (const id of playlist.track_ids) {
        if (sessionRef.current !== session) return;
        const track = tracksRef.current.find((item) => item.id === id);
        if (!track) throw new Error('Sync your library before downloading this playlist.');
        await downloadSong(session, track);
      }
      if (sessionRef.current !== session) return;
      const next = Array.from(new Set([...pinIdsRef.current, playlistId]));
      await savePinnedPlaylistIds(owner, next);
      if (sessionRef.current === session) setPinIds(next);
    } finally {
      pending.delete(playlistId);
      if (pendingPins.current === pending && sessionRef.current && accountScope(sessionRef.current.user) === owner) {
        setPendingPlaylistIds([...pending]);
        await refreshCacheStats(owner);
      }
    }
  }, [playlists, offlineTrackSet, downloadSong, refreshCacheStats, setPinIds]);

  const cacheTrackOffline = useCallback(async (track: Track) => {
    const session = sessionRef.current;
    if (!session) return;
    try {
      await downloadSong(session, track);
    } finally {
      await refreshCacheStats(accountScope(session.user));
    }
  }, [downloadSong, refreshCacheStats]);

  const updateCacheCap = useCallback(async (capMb: CacheCapMb) => {
    const session = sessionRef.current;
    if (!session) return;
    try {
      const stats = await setCacheCapMb(accountScope(session.user), capMb);
      if (sessionRef.current === session) setCacheStats(stats);
    } catch (error) {
      if (sessionRef.current === session) showError('Could not update cache settings', error);
    }
  }, []);

  const wipeCache = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return;
    try {
      resetPlayback();
      const stats = await clearAllCache(accountScope(session.user));
      if (sessionRef.current === session) {
        setPinIds([]);
        setCacheStats(stats);
      }
    } catch (error) {
      if (sessionRef.current === session) showError('Could not clear downloads', error);
    }
  }, [resetPlayback, setPinIds]);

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
      offlineTrackSet,
      pendingPlaylistIds,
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
      offlineTrackSet,
      pendingPlaylistIds,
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
