import {
  AudioPlaylist,
  AudioPlaylistStatus,
  AudioSource,
  createAudioPlaylist,
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { Track } from '../types';
import { selectNativeWindow } from './playbackGuards';
import { getArtworkUrlForTrack } from './artworkLoader';

let playlistInstance: AudioPlaylist | null = null;
let lockScreenPlaylist: AudioPlaylist | null = null;
let audioInitialized = false;
let initialization: Promise<void> | null = null;

function canBindLockScreenService(): boolean {
  // Expo Go runs with __DEV__ === true and lacks the standalone foreground service
  if (__DEV__ || Constants.appOwnership === 'expo') return false;
  return true;
}

// Media3 can crash if a controller receives a new playlist index before its timeline.
// Keep Android on one native media item; the app manages Next and Previous itself.
export const supportsNativeQueue = Platform.OS !== 'android';
const LOCK_SCREEN_OPTIONS = {
  showNextTrack: true,
  showPreviousTrack: true,
};

function buildMetadata(track: Track, includeArtwork: boolean) {
  return {
    title: track.title,
    artist: track.artist || 'Music Vault',
    albumTitle: track.album || 'My Library',
    ...(includeArtwork ? { artworkUrl: getArtworkUrlForTrack(track.id) } : {}),
  };
}

export async function ensureAudioPlaylist(): Promise<AudioPlaylist> {
  const supportsLockScreen = canBindLockScreenService();

  if (!audioInitialized) {
    initialization ??= setAudioModeAsync({
      shouldPlayInBackground: true,
      playsInSilentMode: true,
      interruptionMode: 'doNotMix',
    }).then(() => {
      audioInitialized = true;
      // Do not block playback on a permission prompt.
      if (Platform.OS === 'android' && supportsLockScreen) {
        void requestNotificationPermissionsAsync().catch(() => {});
      }
    }).finally(() => {
      initialization = null;
    });
    await initialization;
  }

  if (!playlistInstance) {
    playlistInstance = createAudioPlaylist({
      sources: [],
      updateInterval: 500,
      loop: 'none',
    });
  }
  return playlistInstance;
}

export async function loadPlaylistWindow(
  sources: AudioSource[],
  startIndex: number,
  currentTrack: Track,
  loopSingle: boolean,
  shouldApply: () => boolean
): Promise<AudioPlaylist | null> {
  const playlist = await ensureAudioPlaylist();
  if (!shouldApply()) return null;
  const window = selectNativeWindow(sources, startIndex, supportsNativeQueue);
  playlist.clear();
  for (const source of window.sources) playlist.add(source);
  playlist.loop = loopSingle ? 'single' : 'none';
  if (window.index > 0) playlist.skipTo(window.index);

  if (canBindLockScreenService() && lockScreenPlaylist === playlist) {
    updateLockScreenTrack(playlist, currentTrack);
  } else if (canBindLockScreenService()) {
    try {
      playlist.setActiveForLockScreen(
        true,
        buildMetadata(currentTrack, true),
        LOCK_SCREEN_OPTIONS
      );
      lockScreenPlaylist = playlist;
    } catch {
      try {
        playlist.setActiveForLockScreen(
          true,
          buildMetadata(currentTrack, false),
          LOCK_SCREEN_OPTIONS
        );
        lockScreenPlaylist = playlist;
      } catch {
        // Lock screen service unavailable
      }
    }
  }
  if (window.sources.length > 0) playlist.play();
  return playlist;
}

export function updateLockScreenTrack(playlist: AudioPlaylist, track: Track): void {
  if (!canBindLockScreenService()) return;
  try {
    playlist.updateLockScreenMetadata(buildMetadata(track, true));
  } catch {
    try {
      playlist.updateLockScreenMetadata(buildMetadata(track, false));
    } catch {
      // Ignore outside standalone build
    }
  }
}

export function clearLockScreen(playlist: AudioPlaylist | null): void {
  if (!playlist || !canBindLockScreenService()) return;
  if (lockScreenPlaylist === playlist) lockScreenPlaylist = null;
  try {
    playlist.clearLockScreenControls();
  } catch {
    // Ignore outside standalone build
  }
}

export type RemoteSkipDirection = "next" | "previous";

type AndroidRemoteSkipEmitter = {
  addListener(
    event: "musicVaultRemoteSkip",
    listener: (event: { direction: RemoteSkipDirection }) => void
  ): { remove(): void };
};

export function subscribePlaylistEvents(
  playlist: AudioPlaylist,
  onStatus: (status: AudioPlaylistStatus) => void,
  onTrackChanged: (data: { previousIndex: number; currentIndex: number }) => void,
  onRemoteSkip: (direction: RemoteSkipDirection) => void
): () => void {
  const statusSub = playlist.addListener('playlistStatusUpdate', onStatus);
  const trackSub = playlist.addListener('trackChanged', onTrackChanged);
  // The Android config plugin adds this event to the playlist's native shared object.
  const remoteSub = !supportsNativeQueue && canBindLockScreenService()
    ? (playlist as AudioPlaylist & AndroidRemoteSkipEmitter).addListener('musicVaultRemoteSkip', ({ direction }) => {
      if (direction === 'next' || direction === 'previous') onRemoteSkip(direction);
    })
    : undefined;
  return () => {
    statusSub.remove();
    trackSub.remove();
    remoteSub?.remove();
  };
}
