import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet } from 'react-native';
import { colors, pickPalette, radius } from '../theme';

interface GradientArtProps {
  seed: string | number;
  size: number;
  icon?: keyof typeof Ionicons.glyphMap;
  iconSize?: number;
  borderRadius?: number;
  active?: boolean;
}

export function GradientArt({
  seed,
  size,
  icon = 'musical-notes',
  iconSize,
  borderRadius = radius.sm,
  active = false,
}: GradientArtProps) {
  const palette = pickPalette(seed);
  return (
    <LinearGradient
      colors={palette.gradient}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.box,
        {
          width: size,
          height: size,
          borderRadius,
          borderColor: active ? colors.spotifyGreen : colors.borderSubtle,
          borderWidth: active ? 1.5 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={iconSize ?? Math.round(size * 0.45)} color={colors.white} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
