import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useMusic } from '../state/MusicContext';
import { colors, radius, sharedStyles, spacing, typography } from '../theme';
import type { CacheCapMb, SleepTimerMinutes } from '../types';

const CACHE_OPTIONS: readonly CacheCapMb[] = [250, 500, 1000, 0];
const SLEEP_OPTIONS: readonly SleepTimerMinutes[] = [0, 15, 30, 60];

export function SettingsScreen() {
  const {
    user,
    token,
    tracks,
    catalogVersion,
    cacheStats,
    sleepMinutes,
    syncing,
    updateCacheCap,
    wipeCache,
    setSleepTimer,
    syncLibrary,
    uploadTrackFromPhone,
    signOut,
  } = useMusic();

  const [uploading, setUploading] = useState(false);

  const usedMb = Math.round(cacheStats.automaticBytes / (1024 * 1024));
  const downloadedMb = Math.round((cacheStats.usedBytes - cacheStats.automaticBytes) / (1024 * 1024));
  const fillRatio =
    cacheStats.capMb === 0 ? 0 : Math.min(1, usedMb / cacheStats.capMb);
  const isAdmin = !!token && user?.role === 'admin';

  const handleUpload = async () => {
    setUploading(true);
    try {
      const uploadedTitle = await uploadTrackFromPhone();
      if (uploadedTitle) {
        Alert.alert('Uploaded', `"${uploadedTitle}" added to your library.`);
      }
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Could not upload file');
    } finally {
      setUploading(false);
    }
  };

  return (
    <ScrollView style={sharedStyles.screen} contentContainerStyle={styles.content}>
      <View>
        <Text style={typography.h1}>Storage & Settings</Text>
        <Text style={typography.caption}>
          Signed in as {user?.username} ({user?.role}) · {tracks.length} tracks (v{catalogVersion ?? 1})
        </Text>
      </View>

      <View style={sharedStyles.card}>
        <View style={styles.rowBetween}>
          <Text style={typography.h2}>Automatic Cache (Wi-Fi Only)</Text>
          <Text style={[typography.mono, { color: colors.spotifyGreen }]}>
            {usedMb} MB / {cacheStats.capMb === 0 ? 'Off' : `${cacheStats.capMb} MB`}
          </Text>
        </View>
        <Text style={[typography.caption, { marginTop: 4 }]}>
          {cacheStats.offlineIds.length} offline downloads ({downloadedMb} MB). Manual downloads stay until you clear them.
        </Text>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${fillRatio * 100}%` }]} />
        </View>

        <Text style={[typography.caption, styles.subLabel]}>Automatic Cache Limit</Text>
        <View style={styles.chipRow}>
          {CACHE_OPTIONS.map((cap) => {
            const active = cacheStats.capMb === cap;
            return (
              <TouchableOpacity
                key={cap}
                onPress={() => void updateCacheCap(cap)}
                style={active ? sharedStyles.primaryPill : sharedStyles.secondaryPill}
              >
                <Text
                  style={
                    active ? sharedStyles.primaryPillText : sharedStyles.secondaryPillText
                  }
                >
                  {cap === 0 ? 'Off' : cap === 1000 ? '1 GB' : `${cap} MB`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          onPress={() =>
            Alert.alert('Clear Saved Audio?', 'Removes automatic cache and offline downloads from this phone.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Clear', style: 'destructive', onPress: () => void wipeCache() },
            ])
          }
          style={styles.outlineBtn}
        >
          <Ionicons name="trash-bin-outline" size={16} color={colors.textPrimary} />
          <Text style={typography.title}>Clear Cache & Offline Downloads</Text>
        </TouchableOpacity>
      </View>

      <View style={sharedStyles.card}>
        <Text style={typography.h2}>Sleep Timer</Text>
        <Text style={[typography.caption, { marginTop: 2, marginBottom: spacing.sm }]}>
          Automatically pause playback after a set time
        </Text>
        <View style={styles.chipRow}>
          {SLEEP_OPTIONS.map((mins) => {
            const active = sleepMinutes === mins;
            return (
              <TouchableOpacity
                key={mins}
                onPress={() => setSleepTimer(mins)}
                style={active ? sharedStyles.primaryPill : sharedStyles.secondaryPill}
              >
                <Text
                  style={
                    active ? sharedStyles.primaryPillText : sharedStyles.secondaryPillText
                  }
                >
                  {mins === 0 ? 'Off' : `${mins}m`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          disabled={syncing || !token}
          onPress={() => void syncLibrary(true)}
          style={sharedStyles.primaryPill}
        >
          {syncing ? (
            <ActivityIndicator color={colors.spotifyGreenDark} />
          ) : (
            <Text style={sharedStyles.primaryPillText}>Sync Library from Cloud</Text>
          )}
        </TouchableOpacity>

        {isAdmin && (
          <TouchableOpacity
            disabled={uploading}
            onPress={handleUpload}
            style={styles.outlineBtn}
          >
            {uploading ? (
              <ActivityIndicator color={colors.spotifyGreen} />
            ) : (
              <>
                <Ionicons name="cloud-upload-outline" size={18} color={colors.spotifyGreen} />
                <Text style={typography.title}>Upload Song from Phone (Admin)</Text>
              </>
            )}
          </TouchableOpacity>
        )}

        <TouchableOpacity
          onPress={() =>
            Alert.alert('Sign Out?', 'You will need your password to sign back in.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign Out', style: 'destructive', onPress: () => { void signOut().catch(() => Alert.alert('Could not fully clear the saved session')); } },
            ])
          }
          style={styles.signOutBtn}
        >
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.bgElevated,
    overflow: 'hidden',
    marginVertical: spacing.md,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.spotifyGreen,
  },
  subLabel: {
    marginBottom: spacing.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  outlineBtn: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: 11,
    borderRadius: radius.pill,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  actions: {
    gap: spacing.md,
  },
  signOutBtn: {
    paddingVertical: 12,
    borderRadius: radius.pill,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,107,107,0.35)',
  },
  signOutText: {
    color: colors.danger,
    fontWeight: '700',
    fontSize: 13,
  },
});
