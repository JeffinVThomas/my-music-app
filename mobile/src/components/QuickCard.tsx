import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors, radius, spacing, typography } from '../theme';

interface QuickCardProps {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  gradient: readonly [string, string];
  onPress: () => void;
}

export function QuickCard({ title, icon, gradient, onPress }: QuickCardProps) {
  return (
    <TouchableOpacity activeOpacity={0.8} onPress={onPress} style={styles.card}>
      <LinearGradient
        colors={gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.thumb}
      >
        <Ionicons name={icon} size={20} color={colors.white} />
      </LinearGradient>
      <View style={styles.labelWrap}>
        <Text numberOfLines={2} style={[typography.caption, styles.label]}>
          {title}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgElevated,
    borderRadius: radius.sm,
    overflow: 'hidden',
    height: 52,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  thumb: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelWrap: {
    flex: 1,
    paddingHorizontal: spacing.sm,
  },
  label: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
});
