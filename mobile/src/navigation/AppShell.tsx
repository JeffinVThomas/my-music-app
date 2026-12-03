import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MiniPlayer } from '../components/MiniPlayer';
import { TrackActionsModal } from '../components/PlaylistPickerModal';
import { HomeScreen } from '../screens/HomeScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { NowPlayingScreen } from '../screens/NowPlayingScreen';
import { PlaylistsScreen } from '../screens/PlaylistsScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { useMusic, usePlaybackTime } from '../state/MusicContext';
import { colors, sharedStyles, spacing } from '../theme';
import type { Track } from '../types';

type TabKey = 'home' | 'playlists' | 'settings';

export function AppShell() {
  const {
    booting,
    user,
    token,
    playlists,
    currentTrack,
    isPlaying,
    isBuffering,
    cachedTrackSet,
    offlineTrackSet,
    togglePlayPause,
    toggleFavorite,
    addTrackToPlaylist,
    createPlaylist,
    cacheTrackOffline,
    deleteTrack,
  } = useMusic();
  const { positionSec, durationSec } = usePlaybackTime();

  const [reauthOpen, setReauthOpen] = useState(false);
  const [tab, setTab] = useState<TabKey>('home');
  const [fullPlayerOpen, setFullPlayerOpen] = useState(false);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);

  if (booting) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={colors.spotifyGreen} />
      </View>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  const totalSec = durationSec > 0 ? durationSec : currentTrack?.duration_sec || 1;

  return (
    <SafeAreaView style={sharedStyles.screen} edges={['top', 'bottom']}>
      {!token && (
        <TouchableOpacity onPress={() => setReauthOpen(true)} style={styles.sessionNotice} accessibilityRole="button">
          <Text style={styles.sessionNoticeText}>Offline access only. Tap to sign in again.</Text>
        </TouchableOpacity>
      )}
      <Modal visible={!token && reauthOpen} onRequestClose={() => setReauthOpen(false)}>
        <LoginScreen initialUsername={user.username} onCancel={() => setReauthOpen(false)} />
      </Modal>
      <View style={styles.body}>
        {tab === 'home' && <HomeScreen onSelectTrackActions={setActionTrack} />}
        {tab === 'playlists' && <PlaylistsScreen onSelectTrackActions={setActionTrack} />}
        {tab === 'settings' && <SettingsScreen />}
      </View>

      {currentTrack && (
        <MiniPlayer
          track={currentTrack}
          isPlaying={isPlaying}
          isBuffering={isBuffering}
          isCached={cachedTrackSet.has(currentTrack.id)}
          progressRatio={positionSec / totalSec}
          onOpenFull={() => setFullPlayerOpen(true)}
          onTogglePlay={togglePlayPause}
          onToggleFavorite={() => void toggleFavorite(currentTrack.id)}
        />
      )}

      <View style={styles.tabBar}>
        {(
          [
            { key: 'home', label: 'Home', icon: 'home', iconOff: 'home-outline' },
            { key: 'playlists', label: 'Playlists', icon: 'albums', iconOff: 'albums-outline' },
            { key: 'settings', label: 'Settings', icon: 'settings', iconOff: 'settings-outline' },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => setTab(item.key)}
              style={styles.tabBtn}
            >
              <Ionicons
                name={active ? item.icon : item.iconOff}
                size={22}
                color={active ? colors.white : colors.textMuted}
              />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <NowPlayingScreen
        visible={fullPlayerOpen}
        onClose={() => setFullPlayerOpen(false)}
        onOpenTrackActions={setActionTrack}
      />

      <TrackActionsModal
        track={actionTrack}
        playlists={playlists}
        isAdmin={!!token && user.role === 'admin'}
        isCached={actionTrack ? offlineTrackSet.has(actionTrack.id) : false}
        canEdit={!!token}
        onClose={() => setActionTrack(null)}
        onAddToPlaylist={addTrackToPlaylist}
        onCreatePlaylistAndAdd={async (name, trackId) => {
          const created = await createPlaylist(name);
          if (created) {
            await addTrackToPlaylist(created.id, trackId);
          }
        }}
        onCacheOffline={cacheTrackOffline}
        onDeleteTrack={deleteTrack}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loader: {
    flex: 1,
    backgroundColor: colors.bgBase,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionNotice: { padding: spacing.sm, alignItems: 'center', backgroundColor: colors.bgElevated },
  sessionNoticeText: { color: colors.textPrimary, fontSize: 12 },
  body: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    backgroundColor: colors.bgBase,
    paddingVertical: spacing.sm,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  tabLabelActive: {
    color: colors.white,
  },
});
