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

let playlistInstance: AudioPlaylist | null = null;
let audioInitialized = false;

function canBindLockScreenService(): boolean {
  // Expo Go runs with __DEV__ === true and lacks the standalone foreground service
  if (__DEV__ || Constants.appOwnership === 'expo') return false;
  return true;
}

export async function ensureAudioPlaylist(): Promise<AudioPlaylist> {
  const supportsLockScreen = canBindLockScreenService();

  if (!audioInitialized) {
    await setAudioModeAsync({
      // Keep true everywhere so Expo Go also keeps playing when backgrounded
      shouldPlayInBackground: true,
      playsInSilentMode: true,
      interruptionMode: 'doNotMix',
    }).catch(() => {});

    if (Platform.OS === 'android' && supportsLockScreen) {
      await requestNotificationPermissionsAsync().catch(() => {});
    }
    audioInitialized = true;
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
  loopSingle: boolean
): Promise<AudioPlaylist> {
  const playlist = await ensureAudioPlaylist();
  playlist.clear();
  for (const source of sources) {
    playlist.add(source);
  }
  playlist.loop = loopSingle ? 'single' : 'none';
  if (sources.length > 0) {
    playlist.skipTo(Math.max(0, Math.min(startIndex, sources.length - 1)));
    playlist.play();
  }

  if (canBindLockScreenService()) {
    try {
      playlist.setActiveForLockScreen(
        true,
        {
          title: currentTrack.title,
          artist: currentTrack.artist || 'Music Vault',
          albumTitle: currentTrack.album || 'My Library',
        },
        {
          showNextTrack: true,
          showPreviousTrack: true,
        }
      );
    } catch {
      // Lock screen service requires standalone/dev build
    }
  }
  return playlist;
}

export function updateLockScreenTrack(playlist: AudioPlaylist, track: Track): void {
  if (!canBindLockScreenService()) return;
  try {
    playlist.updateLockScreenMetadata({
      title: track.title,
      artist: track.artist || 'Music Vault',
      albumTitle: track.album || 'My Library',
    });
  } catch {
    // Ignore outside standalone build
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
