import { StyleSheet } from 'react-native';
import { colors } from './colors';
import { radius, spacing } from './spacing';

export const sharedStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.lg,
  },
  input: {
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    color: colors.textPrimary,
    fontSize: 14,
  },
  primaryPill: {
    backgroundColor: colors.spotifyGreen,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPillText: {
    color: colors.spotifyGreenDark,
    fontWeight: '700',
    fontSize: 13,
  },
  secondaryPill: {
    backgroundColor: colors.bgElevated,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryPillText: {
    color: colors.textPrimary,
    fontWeight: '600',
    fontSize: 12,
  },
});
