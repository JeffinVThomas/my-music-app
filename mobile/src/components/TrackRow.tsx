import { Ionicons } from '@expo/vector-icons';
import React, { memo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, radius, spacing, typography } from '../theme';
import type { Track } from '../types';
import { GradientArt } from './GradientArt';

interface TrackRowProps {
  track: Track;
  isActive: boolean;
  isPlaying: boolean;
  isCached: boolean;
  onPlay: (track: Track) => void;
  onToggleFavorite: (trackId: string) => void;
  onMorePress: (track: Track) => void;
}

export function formatDuration(sec: number | null): string {
  if (!sec || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const TrackRow = memo(function TrackRow({
  track,
  isActive,
  isPlaying,
  isCached,
  onPlay,
  onToggleFavorite,
  onMorePress,
}: TrackRowProps) {
  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={() => onPlay(track)}
      style={[styles.row, isActive && styles.activeRow]}
    >
      <GradientArt
        seed={track.id}
        size={46}
        icon={isActive && isPlaying ? 'pause' : 'musical-notes'}
        active={isActive}
      />
      <View style={styles.meta}>
        <Text
          numberOfLines={1}
          style={[typography.title, isActive && { color: colors.spotifyGreen }]}
        >
          {track.title}
        </Text>
        <View style={styles.subRow}>
          {isCached && <View style={styles.cachedDot} />}
          <Text numberOfLines={1} style={typography.caption}>
            {(track.artist || 'Unknown Artist') + ' · ' + formatDuration(track.duration_sec)}
          </Text>
        </View>
      </View>

      <TouchableOpacity hitSlop={8} onPress={() => onToggleFavorite(track.id)} style={styles.iconBtn}>
        <Ionicons
          name={track.is_favorite ? 'heart' : 'heart-outline'}
          size={19}
          color={track.is_favorite ? colors.spotifyGreen : colors.textMuted}
        />
      </TouchableOpacity>
      <TouchableOpacity hitSlop={8} onPress={() => onMorePress(track)} style={styles.iconBtn}>
        <Ionicons name="ellipsis-vertical" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    gap: spacing.md,
  },
  activeRow: {
    backgroundColor: colors.bgElevated,
  },
  meta: {
    flex: 1,
    gap: 2,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cachedDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.spotifyGreen,
  },
  iconBtn: {
    padding: 4,
  },
});
