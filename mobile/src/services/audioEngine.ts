import {
  AudioPlayer,
  AudioStatus,
  createAudioPlayer,
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import { Platform } from 'react-native';
import type { Track } from '../types';

let playerInstance: AudioPlayer | null = null;
let audioInitialized = false;

export async function ensureAudioSetup(): Promise<AudioPlayer> {
  if (!audioInitialized) {
    await setAudioModeAsync({
      shouldPlayInBackground: true,
      playsInSilentMode: true,
      interruptionMode: 'doNotMix',
    });
    if (Platform.OS === 'android') {
      await requestNotificationPermissionsAsync().catch(() => {});
    }
    audioInitialized = true;
  }

  if (!playerInstance) {
    playerInstance = createAudioPlayer(null, {
      updateInterval: 500,
      keepAudioSessionActive: true,
    });
  }
  return playerInstance;
}

export async function playAudioUri(uri: string, track: Track): Promise<AudioPlayer> {
  const player = await ensureAudioSetup();
  player.replace({ uri, name: track.title });
  player.play();
  player.setActiveForLockScreen(true, {
    title: track.title,
    artist: track.artist || 'Music Vault',
    albumTitle: track.album || 'My Library',
  });
  return player;
}

export function subscribeAudioStatus(
  player: AudioPlayer,
  onStatus: (status: AudioStatus) => void
): () => void {
  const sub = player.addListener('playbackStatusUpdate', onStatus);
  return () => sub.remove();
}
