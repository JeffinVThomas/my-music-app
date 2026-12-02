import { Ionicons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GradientArt } from '../components/GradientArt';
import { formatDuration } from '../components/TrackRow';
import { useMusic, usePlaybackTime } from '../state/MusicContext';
import { colors, pickPalette, radius, spacing, typography } from '../theme';
import type { Track } from '../types';

interface NowPlayingScreenProps {
  visible: boolean;
  onClose: () => void;
  onOpenTrackActions: (track: Track) => void;
}

export function NowPlayingScreen({
  visible,
  onClose,
  onOpenTrackActions,
}: NowPlayingScreenProps) {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    shuffleOn,
    repeatMode,
    sleepMinutes,
    cachedTrackSet,
    togglePlayPause,
    playNext,
    playPrev,
    seekTo,
    toggleShuffle,
    cycleRepeat,
    toggleFavorite,
  } = useMusic();
  const { positionSec, durationSec } = usePlaybackTime();

  const [seekingValue, setSeekingValue] = useState<number | null>(null);

  if (!currentTrack) return null;

  const palette = pickPalette(currentTrack.id);
  const totalSec = durationSec > 0 ? durationSec : currentTrack.duration_sec || 1;
  const displayPos = seekingValue ?? positionSec;
  const isCached = cachedTrackSet.has(currentTrack.id);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <LinearGradient
        colors={[palette.backdropTop, colors.bgSurface, colors.bgBase]}
        locations={[0, 0.5, 0.95]}
        style={styles.flex}
      >
        <SafeAreaView style={styles.container}>
          <View style={styles.topBar}>
            <TouchableOpacity onPress={onClose} style={styles.pillBtn}>
              <Ionicons name="chevron-down" size={22} color={colors.white} />
            </TouchableOpacity>
            <Text style={styles.headerLabel}>PLAYING FROM LIBRARY</Text>
            <TouchableOpacity
              onPress={() => onOpenTrackActions(currentTrack)}
              style={styles.pillBtn}
            >
              <Ionicons name="ellipsis-horizontal" size={20} color={colors.white} />
            </TouchableOpacity>
          </View>

          <View style={styles.artWrap}>
            <GradientArt
              seed={currentTrack.id}
              size={260}
              iconSize={92}
              borderRadius={radius.xl}
            />
            <View style={styles.badgeRow}>
              <View style={styles.badge}>
                <Text style={[styles.badgeText, isCached && { color: colors.spotifyGreen }]}>
                  {isCached ? 'Cached Offline' : isBuffering ? 'Buffering...' : 'Streaming B2'}
                </Text>
              </View>
              {currentTrack.bitrate_kbps && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{currentTrack.bitrate_kbps} kbps</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.infoRow}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text numberOfLines={1} style={typography.h1}>
                {currentTrack.title}
              </Text>
              <Text numberOfLines={1} style={typography.body}>
                {currentTrack.artist || 'Unknown Artist'}
              </Text>
            </View>
            <TouchableOpacity onPress={() => void toggleFavorite(currentTrack.id)} style={styles.favBtn}>
              <Ionicons
                name={currentTrack.is_favorite ? 'heart' : 'heart-outline'}
                size={28}
                color={currentTrack.is_favorite ? colors.spotifyGreen : colors.white}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.sliderWrap}>
            <Slider
              minimumValue={0}
              maximumValue={totalSec}
              value={Math.min(displayPos, totalSec)}
              minimumTrackTintColor={colors.white}
              maximumTrackTintColor="rgba(255,255,255,0.22)"
              thumbTintColor={colors.white}
              onValueChange={(v) => setSeekingValue(v)}
              onSlidingComplete={(v) => {
                setSeekingValue(null);
                void seekTo(v);
              }}
            />
            <View style={styles.timeRow}>
              <Text style={typography.mono}>{formatDuration(Math.floor(displayPos))}</Text>
              <Text style={typography.mono}>{formatDuration(Math.floor(totalSec))}</Text>
            </View>
          </View>

          <View style={styles.controlsRow}>
            <TouchableOpacity onPress={toggleShuffle} style={styles.sideCtrl}>
              <Ionicons
                name="shuffle"
                size={24}
                color={shuffleOn ? colors.spotifyGreen : colors.textSecondary}
              />
            </TouchableOpacity>

            <TouchableOpacity onPress={() => void playPrev()} style={styles.skipCtrl}>
              <Ionicons name="play-skip-back" size={32} color={colors.white} />
            </TouchableOpacity>

            <TouchableOpacity onPress={togglePlayPause} style={styles.playCircle}>
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={32}
                color={colors.bgBase}
              />
            </TouchableOpacity>

            <TouchableOpacity onPress={() => void playNext()} style={styles.skipCtrl}>
              <Ionicons name="play-skip-forward" size={32} color={colors.white} />
            </TouchableOpacity>

            <TouchableOpacity onPress={cycleRepeat} style={styles.sideCtrl}>
              <Ionicons
                name="repeat"
                size={24}
                color={repeatMode !== 'off' ? colors.spotifyGreen : colors.textSecondary}
              />
              {repeatMode === 'one' && <Text style={styles.repeatOne}>1</Text>}
            </TouchableOpacity>
          </View>

          <Text style={[typography.caption, styles.footerText]}>
            Lock-screen & Bluetooth controls active · Sleep Timer:{' '}
            {sleepMinutes > 0 ? `${sleepMinutes} min` : 'Off'}
          </Text>
        </SafeAreaView>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pillBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.32)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: colors.textSecondary,
  },
  artWrap: {
    alignItems: 'center',
    gap: spacing.md,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  favBtn: {
    padding: 4,
  },
  sliderWrap: {
    gap: 2,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sideCtrl: {
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipCtrl: {
    padding: 8,
  },
  playCircle: {
    width: 68,
    height: 68,
    borderRadius: radius.pill,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatOne: {
    position: 'absolute',
    bottom: 2,
    fontSize: 9,
    fontWeight: '800',
    color: colors.spotifyGreen,
  },
  footerText: {
    textAlign: 'center',
    color: colors.textMuted,
  },
});
