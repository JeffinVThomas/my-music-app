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
import { getArtworkUrlForTrack } from './artworkLoader';

let playlistInstance: AudioPlaylist | null = null;
let audioInitialized = false;
let initialization: Promise<void> | null = null;

function canBindLockScreenService(): boolean {
  // Expo Go runs with __DEV__ === true and lacks the standalone foreground service
  if (__DEV__ || Constants.appOwnership === 'expo') return false;
  return true;
}

const LOCK_SCREEN_OPTIONS = {
  showNextTrack: true,
  showPreviousTrack: true,
} as const;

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
  playlist.clear();
  for (const source of sources) {
    playlist.add(source);
  }
  playlist.loop = loopSingle ? 'single' : 'none';
  if (sources.length > 0) {
    playlist.skipTo(Math.max(0, Math.min(startIndex, sources.length - 1)));
  }

  if (canBindLockScreenService()) {
    try {
      playlist.setActiveForLockScreen(
        true,
        buildMetadata(currentTrack, true),
        LOCK_SCREEN_OPTIONS
      );
    } catch {
      try {
        playlist.setActiveForLockScreen(
          true,
          buildMetadata(currentTrack, false),
          LOCK_SCREEN_OPTIONS
        );
      } catch {
        // Lock screen service unavailable
      }
    }
  }
  if (sources.length > 0) playlist.play();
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
  try {
    playlist.clearLockScreenControls();
  } catch {
    // Ignore outside standalone build
  }
}

export function subscribePlaylistEvents(
  playlist: AudioPlaylist,
  onStatus: (status: AudioPlaylistStatus) => void,
  onTrackChanged: (data: { previousIndex: number; currentIndex: number }) => void
): () => void {
  const statusSub = playlist.addListener('playlistStatusUpdate', onStatus);
  const trackSub = playlist.addListener('trackChanged', onTrackChanged);
  return () => {
    statusSub.remove();
    trackSub.remove();
  };
}
