import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, pickPalette, radius, spacing, typography } from '../theme';
import type { Track } from '../types';
import { GradientArt } from './GradientArt';

interface MiniPlayerProps {
  track: Track;
  isPlaying: boolean;
  isBuffering: boolean;
  isCached: boolean;
  progressRatio: number;
  onOpenFull: () => void;
  onTogglePlay: () => void;
  onToggleFavorite: () => void;
}

export function MiniPlayer({
  track,
  isPlaying,
  isBuffering,
  isCached,
  progressRatio,
  onOpenFull,
  onTogglePlay,
  onToggleFavorite,
}: MiniPlayerProps) {
  const palette = pickPalette(track.id);
  const clamped = Math.max(0, Math.min(1, progressRatio));

  return (
    <TouchableOpacity activeOpacity={0.92} onPress={onOpenFull} style={styles.outer}>
      <LinearGradient
        colors={[palette.miniCardBg, colors.bgCard]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.inner}
      >
        <View style={styles.row}>
          <GradientArt seed={track.id} size={40} />
          <View style={styles.meta}>
            <Text numberOfLines={1} style={typography.title}>
              {track.title}
            </Text>
            <Text numberOfLines={1} style={typography.caption}>
              {(track.artist || 'Unknown Artist') +
                ' · ' +
                (isBuffering ? 'Buffering...' : isCached ? 'Cached' : 'Streaming')}
            </Text>
          </View>
          <TouchableOpacity hitSlop={8} onPress={onToggleFavorite} style={styles.favBtn}>
            <Ionicons
              name={track.is_favorite ? 'heart' : 'heart-outline'}
              size={20}
              color={track.is_favorite ? colors.spotifyGreen : colors.textSecondary}
            />
          </TouchableOpacity>
          <TouchableOpacity onPress={onTogglePlay} style={styles.playBtn}>
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={18}
              color={colors.bgBase}
            />
          </TouchableOpacity>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${clamped * 100}%` }]} />
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  outer: {
    marginHorizontal: spacing.sm,
    marginBottom: spacing.xs,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  inner: {
    paddingTop: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  meta: {
    flex: 1,
    gap: 1,
  },
  favBtn: {
    padding: 6,
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  progressFill: {
    height: 2,
    backgroundColor: colors.white,
  },
});
