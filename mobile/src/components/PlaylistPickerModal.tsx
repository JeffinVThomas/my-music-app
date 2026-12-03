import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { colors, radius, sharedStyles, spacing, typography } from '../theme';
import type { Playlist, Track } from '../types';

interface TrackActionsModalProps {
  track: Track | null;
  playlists: Playlist[];
  isAdmin: boolean;
  isCached: boolean;
  canEdit: boolean;
  onClose: () => void;
  onAddToPlaylist: (playlistId: number, trackId: string) => Promise<void>;
  onCreatePlaylistAndAdd: (name: string, trackId: string) => Promise<void>;
  onCacheOffline: (track: Track) => Promise<void>;
  onDeleteTrack: (trackId: string) => Promise<void>;
}

export function TrackActionsModal({
  track,
  playlists,
  isAdmin,
  isCached,
  canEdit,
  onClose,
  onAddToPlaylist,
  onCreatePlaylistAndAdd,
  onCacheOffline,
  onDeleteTrack,
}: TrackActionsModalProps) {
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [busy, setBusy] = useState(false);

  if (!track) return null;

  const handleDelete = () => {
    Alert.alert(
      'Delete Song Permanently?',
      `"${track.title}" will be removed from Backblaze B2, Neon DB, and your phone cache.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await onDeleteTrack(track.id);
              onClose();
            } catch (err) {
              Alert.alert('Delete failed', err instanceof Error ? err.message : 'Try again');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={typography.h2}>
                {track.title}
              </Text>
              <Text numberOfLines={1} style={typography.caption}>
                {track.artist || 'Unknown Artist'}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>

          {!isCached && canEdit && (
            <TouchableOpacity
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  await onCacheOffline(track);
                  onClose();
                } catch (error) {
                  Alert.alert('Download failed', error instanceof Error ? error.message : 'Try again.');
                } finally {
                  setBusy(false);
                }
              }}
              style={styles.actionRow}
            >
              <Ionicons name="download-outline" size={20} color={colors.spotifyGreen} />
              <Text style={typography.title}>Download for Offline Listening</Text>
            </TouchableOpacity>
          )}

          <Text style={[typography.caption, styles.sectionTitle]}>Add to Playlist</Text>
          <ScrollView style={styles.playlistList}>
            {playlists.map((pl) => {
              const alreadyIn = pl.track_ids.includes(track.id);
              return (
                <TouchableOpacity
                  key={pl.id}
                  disabled={busy || alreadyIn || !canEdit}
                  onPress={async () => {
                    setBusy(true);
                    try {
                      await onAddToPlaylist(pl.id, track.id);
                      onClose();
                    } catch (error) {
                      Alert.alert('Could not add song', error instanceof Error ? error.message : 'Try again.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  style={styles.actionRow}
                >
                  <Ionicons
                    name={alreadyIn ? 'checkmark-circle' : 'add-circle-outline'}
                    size={20}
                    color={alreadyIn ? colors.spotifyGreen : colors.textSecondary}
                  />
                  <Text style={typography.title}>{pl.name}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.createRow}>
            <TextInput
              value={newPlaylistName}
              onChangeText={setNewPlaylistName}
              placeholder="New playlist name..."
              placeholderTextColor={colors.textMuted}
              style={[sharedStyles.input, { flex: 1 }]}
            />
            <TouchableOpacity
              disabled={busy || !canEdit || !newPlaylistName.trim()}
              onPress={async () => {
                const name = newPlaylistName.trim();
                if (!name) return;
                setBusy(true);
                try {
                  await onCreatePlaylistAndAdd(name, track.id);
                  setNewPlaylistName('');
                  onClose();
                } catch (error) {
                  Alert.alert('Could not create playlist', error instanceof Error ? error.message : 'Try again.');
                } finally {
                  setBusy(false);
                }
              }}
              style={[sharedStyles.primaryPill, { opacity: newPlaylistName.trim() ? 1 : 0.5 }]}
            >
              <Text style={sharedStyles.primaryPillText}>Create</Text>
            </TouchableOpacity>
          </View>

          {isAdmin && (
            <TouchableOpacity
              disabled={busy}
              onPress={handleDelete}
              style={styles.deleteBtn}
            >
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
              <Text style={styles.deleteText}>Delete Song Permanently (Admin)</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  sheet: {
    backgroundColor: colors.bgSurface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '80%',
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  closeBtn: {
    padding: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.bgElevated,
  },
  sectionTitle: {
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  playlistList: {
    maxHeight: 180,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  createRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.35)',
    backgroundColor: 'rgba(255, 107, 107, 0.08)',
  },
  deleteText: {
    color: colors.danger,
    fontWeight: '700',
    fontSize: 13,
  },
});
