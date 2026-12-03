import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, pickPalette, radius, spacing } from '../theme';
import type { Playlist } from '../types';

interface PlaylistCardProps {
  playlist: Playlist;
  isPinned: boolean;
  isPending: boolean;
  pinDisabled: boolean;
  onOpen: () => void;
  onTogglePin: () => void;
}

export function PlaylistCard({
  playlist,
  isPinned,
  isPending,
  pinDisabled,
  onOpen,
  onTogglePin,
}: PlaylistCardProps) {
  const palette = pickPalette(playlist.name + playlist.id);

  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onOpen} style={styles.wrap}>
      <LinearGradient
        colors={palette.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.card}
      >
        <View style={styles.topRow}>
          <Text numberOfLines={2} style={styles.title}>
            {playlist.name}
          </Text>
          <Ionicons name="disc" size={20} color="rgba(255,255,255,0.85)" />
        </View>

        <View style={styles.bottomRow}>
          <Text style={styles.count}>{playlist.track_ids.length} songs</Text>
          <TouchableOpacity
            disabled={pinDisabled}
            accessibilityRole="button"
            accessibilityLabel={isPinned ? 'Unpin offline playlist (keeps downloaded songs)' : 'Download this playlist'}
            onPress={(e) => {
              e.stopPropagation();
              onTogglePin();
            }}
            style={[styles.pinBtn, isPinned && styles.pinBtnActive]}
          >
            <Text style={[styles.pinText, isPinned && styles.pinTextActive]}>
              {isPending ? 'Saving…' : isPinned ? 'Offline ✓' : 'Download'}
            </Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    minWidth: 0,
  },
  card: {
    height: 126,
    borderRadius: radius.lg,
    padding: spacing.md,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: colors.white,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  count: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.9)',
  },
  pinBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  pinBtnActive: {
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  pinText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.white,
  },
  pinTextActive: {
    color: colors.spotifyGreen,
  },
});
