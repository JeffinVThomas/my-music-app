import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { PlaylistCard } from '../components/PlaylistCard';
import { TrackRow } from '../components/TrackRow';
import { useMusic } from '../state/MusicContext';
import { colors, sharedStyles, spacing, typography } from '../theme';
import type { Playlist, Track } from '../types';

interface PlaylistsScreenProps {
  onSelectTrackActions: (track: Track) => void;
}

export function PlaylistsScreen({ onSelectTrackActions }: PlaylistsScreenProps) {
  const {
    tracks,
    playlists,
    pinnedPlaylistIds,
    pendingPlaylistIds,
    offlineTrackSet,
    token,
    currentTrack,
    isPlaying,
    cachedTrackSet,
    createPlaylist,
    deletePlaylist,
    togglePlaylistPin,
    playTrack,
    toggleFavorite,
  } = useMusic();

  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const activePlaylist = useMemo(
    () => (selectedPlaylist ? playlists.find((p) => p.id === selectedPlaylist.id) ?? null : null),
    [selectedPlaylist, playlists]
  );

  const activeTracks = useMemo(() => {
    if (!activePlaylist) return [];
    const byId = new Map(tracks.map((t) => [t.id, t]));
    return activePlaylist.track_ids.map((id) => byId.get(id)).filter((t): t is Track => Boolean(t));
  }, [activePlaylist, tracks]);

  if (activePlaylist) {
    return (
      <View style={sharedStyles.screen}>
        <LinearGradient
          colors={['rgba(139,92,246,0.28)', colors.bgBase]}
          style={styles.detailHeader}
        >
          <TouchableOpacity onPress={() => setSelectedPlaylist(null)} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={20} color={colors.textPrimary} />
            <Text style={typography.title}>Back</Text>
          </TouchableOpacity>
          <View style={styles.detailTitleRow}>
            <View style={{ flex: 1 }}>
              <Text style={typography.hero}>{activePlaylist.name}</Text>
              <Text style={typography.caption}>{activeTracks.length} songs</Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                if (activeTracks.length > 0) void playTrack(activeTracks[0], activeTracks);
              }}
              style={sharedStyles.primaryPill}
            >
              <Text style={sharedStyles.primaryPillText}>▶ Play</Text>
            </TouchableOpacity>
          </View>
        </LinearGradient>

        <FlatList
          data={activeTracks}
          keyExtractor={(item) => item.id}
          removeClippedSubviews
          renderItem={({ item }) => (
            <TrackRow
              track={item}
              isActive={currentTrack?.id === item.id}
              isPlaying={currentTrack?.id === item.id && isPlaying}
              isCached={cachedTrackSet.has(item.id)}
              onPlay={(t) => void playTrack(t, activeTracks)}
              onToggleFavorite={(id) => void toggleFavorite(id)}
              onMorePress={onSelectTrackActions}
            />
          )}
          ListFooterComponent={
            <TouchableOpacity
              onPress={() =>
                Alert.alert('Delete Playlist?', `Delete "${activePlaylist.name}"?`, [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      if (!token) {
                        Alert.alert('Sign in to edit playlists');
                        return;
                      }
                      try {
                        await deletePlaylist(activePlaylist.id);
                        setSelectedPlaylist(null);
                      } catch (error) {
                        Alert.alert('Could not delete playlist', error instanceof Error ? error.message : 'Try again.');
                      }
                    },
                  },
                ])
              }
              style={styles.deletePlaylistBtn}
            >
              <Text style={styles.deleteText}>Delete Playlist</Text>
            </TouchableOpacity>
          }
          ListEmptyComponent={
            <Text style={[typography.body, styles.empty]}>
              No songs in this playlist yet. Tap ⋮ on any song to add it here.
            </Text>
          }
        />
      </View>
    );
  }

  return (
    <View style={sharedStyles.screen}>
      <LinearGradient
        colors={['rgba(139,92,246,0.24)', 'transparent']}
        style={styles.topHeader}
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={typography.h1}>Your Playlists</Text>
            <Text style={typography.caption}>Pin playlists to keep them offline</Text>
          </View>
          <TouchableOpacity
            onPress={() => setCreating((v) => !v)}
            style={sharedStyles.primaryPill}
          >
            <Text style={sharedStyles.primaryPillText}>{creating ? 'Cancel' : '+ New'}</Text>
          </TouchableOpacity>
        </View>

        {creating && (
          <View style={styles.createRow}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Playlist name (e.g. Drive Mix)"
              placeholderTextColor={colors.textMuted}
              style={[sharedStyles.input, { flex: 1 }]}
            />
            <TouchableOpacity
              onPress={async () => {
                const trimmed = newName.trim();
                if (!trimmed) return;
                if (!token) {
                  Alert.alert('Sign in to edit playlists');
                  return;
                }
                try {
                  await createPlaylist(trimmed);
                  setNewName('');
                  setCreating(false);
                } catch (error) {
                  Alert.alert('Could not create playlist', error instanceof Error ? error.message : 'Try again.');
                }
              }}
              style={sharedStyles.primaryPill}
            >
              <Text style={sharedStyles.primaryPillText}>Save</Text>
            </TouchableOpacity>
          </View>
        )}
      </LinearGradient>

      <FlatList
        data={playlists}
        keyExtractor={(item) => String(item.id)}
        numColumns={2}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.gridContent}
        renderItem={({ item }) => (
          <PlaylistCard
            playlist={item}
            isPinned={pinnedPlaylistIds.includes(item.id) && item.track_ids.length > 0
              && item.track_ids.every((id) => offlineTrackSet.has(id))}
            isPending={pendingPlaylistIds.includes(item.id)}
            pinDisabled={pendingPlaylistIds.length > 0 || (!token && !item.track_ids.every((id) => offlineTrackSet.has(id)))}
            onOpen={() => setSelectedPlaylist(item)}
            onTogglePin={() => {
              const apply = () => {
                void togglePlaylistPin(item.id).catch((error) =>
                  Alert.alert('Could not save playlist offline', error instanceof Error ? error.message : 'Try again.'));
              };
              const missing = item.track_ids.filter((id) => !cachedTrackSet.has(id));
              if (!missing.length || !token) {
                apply();
                return;
              }
              const missingIds = new Set(missing);
              const mb = Math.ceil(tracks.reduce((bytes, track) => missingIds.has(track.id)
                ? bytes + (Number(track.file_size) || 0) : bytes, 0) / 1024 / 1024);
              Alert.alert('Download playlist?', `${missing.length} songs to download${mb ? ` (~${mb} MB)` : ''}. This may use mobile data.`, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Download', onPress: apply },
              ]);
            }}
          />
        )}
        ListEmptyComponent={
          <Text style={[typography.body, styles.empty]}>
            No playlists yet. Tap + New to create your first mix!
          </Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  createRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
  },
  gridContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  gridRow: {
    gap: spacing.md,
  },
  detailHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  detailTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  deletePlaylistBtn: {
    margin: spacing.lg,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,107,107,0.35)',
  },
  deleteText: {
    color: colors.danger,
    fontWeight: '700',
    fontSize: 13,
  },
  empty: {
    textAlign: 'center',
    padding: spacing.xl,
  },
});
