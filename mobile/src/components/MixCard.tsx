import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, radius, spacing, typography } from '../theme';

interface MixCardProps {
  title: string;
  subtitle: string;
  gradient: readonly [string, string];
  onPress: () => void;
}

export function MixCard({ title, subtitle, gradient, onPress }: MixCardProps) {
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} style={styles.container}>
      <LinearGradient
        colors={gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.cover}
      >
        <Text style={styles.badge}>MIX</Text>
        <View style={styles.footer}>
          <Text numberOfLines={2} style={styles.coverTitle}>
            {title}
          </Text>
          <View style={styles.playDot}>
            <Ionicons name="play" size={14} color={colors.spotifyGreenDark} />
          </View>
        </View>
      </LinearGradient>
      <Text numberOfLines={1} style={[typography.caption, styles.title]}>
        {title}
      </Text>
      <Text numberOfLines={1} style={[typography.caption, styles.sub]}>
        {subtitle}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 132,
    marginRight: spacing.md,
  },
  cover: {
    width: 132,
    height: 132,
    borderRadius: radius.md,
    padding: spacing.sm,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: spacing.xs,
  },
  badge: {
    fontSize: 10,
    fontWeight: '800',
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 1,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
  },
  coverTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
    color: colors.white,
  },
  playDot: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.spotifyGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  sub: {
    color: colors.textMuted,
  },
});
