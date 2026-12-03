import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MixCard } from '../components/MixCard';
import { QuickCard } from '../components/QuickCard';
import { TrackRow } from '../components/TrackRow';
import { useMusic } from '../state/MusicContext';
import { colors, radius, sharedStyles, spacing, typography } from '../theme';
import type { SortOrder, Track, TrackFilter } from '../types';

interface HomeScreenProps {
  onSelectTrackActions: (track: Track) => void;
}

export function HomeScreen({ onSelectTrackActions }: HomeScreenProps) {
  const {
    user,
    tracks,
    currentTrack,
    isPlaying,
    cachedTrackSet,
    syncing,
    syncLibrary,
    playTrack,
    toggleFavorite,
  } = useMusic();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TrackFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = tracks.filter((t) => {
      if (filter === 'fav' && !t.is_favorite) return false;
      if (filter === 'cached' && !cachedTrackSet.has(t.id)) return false;
      if (q) {
        const matchTitle = t.title.toLowerCase().includes(q);
        const matchArtist = (t.artist || '').toLowerCase().includes(q);
        if (!matchTitle && !matchArtist) return false;
      }
      return true;
    });

    return [...list].sort((a, b) =>
      sortOrder === 'asc' ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title)
    );
  }, [tracks, query, filter, sortOrder, cachedTrackSet]);

  const mixes = useMemo(() => {
    const findMatch = (kw: string) =>
      tracks.filter((t) =>
        `${t.title} ${t.artist || ''}`.toLowerCase().includes(kw.toLowerCase())
      );

    return [
      {
        title: 'Liked Vibes',
        sub: `${tracks.filter((t) => t.is_favorite).length} favorites`,
        gradient: ['#4F46E5', '#EC4899'] as const,
        list: tracks.filter((t) => t.is_favorite),
      },
      {
        title: 'Offline Ready',
        sub: `${cachedTrackSet.size} cached on phone`,
        gradient: ['#10B981', '#047857'] as const,
        list: tracks.filter((t) => cachedTrackSet.has(t.id)),
      },
      {
        title: 'A.R. Rahman Mix',
        sub: 'Classic & hits',
        gradient: ['#F97316', '#B91C1C'] as const,
        list: findMatch('rahman'),
      },
      {
        title: 'Unplugged & Chill',
        sub: 'Acoustic & melodies',
        gradient: ['#06B6D4', '#3B82F6'] as const,
        list: findMatch('unplugged'),
      },
    ];
  }, [tracks, cachedTrackSet]);

  const showShowcase = query.trim() === '' && filter === 'all';

  const handleShufflePlay = (list: Track[]) => {
    if (list.length === 0) return;
    const shuffled = [...list];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
    }
    void playTrack(shuffled[0], shuffled);
  };

  const renderHeader = () => (
    <View style={styles.headerWrap}>
      <LinearGradient
        colors={['rgba(29,185,84,0.22)', 'transparent']}
        style={styles.topGradient}
      >
        <View style={styles.topBar}>
          <View style={styles.userRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {(user?.username?.[0] || 'J').toUpperCase()}
              </Text>
            </View>
            <View>
              <Text style={typography.h1}>Your Library</Text>
              <Text style={typography.caption}>
                {tracks.length} tracks{syncing ? ' · Syncing...' : ''}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            onPress={() => handleShufflePlay(filteredTracks)}
            style={sharedStyles.primaryPill}
          >
            <Text style={sharedStyles.primaryPillText}>▶ Shuffle</Text>
          </TouchableOpacity>
        </View>

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search songs and artists…"
          placeholderTextColor={colors.textMuted}
          style={[sharedStyles.input, styles.searchBox]}
        />

        <View style={styles.chipRow}>
          {(['all', 'fav', 'cached'] as TrackFilter[]).map((f) => {
            const active = filter === f;
            const label = f === 'all' ? 'All' : f === 'fav' ? 'Liked' : 'Offline Cached';
            return (
              <TouchableOpacity
                key={f}
                onPress={() => setFilter(f)}
                style={active ? sharedStyles.primaryPill : sharedStyles.secondaryPill}
              >
                <Text
                  style={
                    active ? sharedStyles.primaryPillText : sharedStyles.secondaryPillText
                  }
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            onPress={() => setSortOrder((s) => (s === 'asc' ? 'desc' : 'asc'))}
            style={[sharedStyles.secondaryPill, { marginLeft: 'auto' }]}
          >
            <Text style={sharedStyles.secondaryPillText}>
              {sortOrder === 'asc' ? 'A–Z' : 'Z–A'}
            </Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {showShowcase && (
        <View style={styles.showcase}>
          <View style={styles.quickGridRow}>
            <QuickCard
              title="Liked Songs"
              icon="heart"
              gradient={['#4F46E5', '#EC4899']}
              onPress={() => setFilter('fav')}
            />
            <QuickCard
              title="Offline Cached"
              icon="cloud-done"
              gradient={['#10B981', '#059669']}
              onPress={() => setFilter('cached')}
            />
          </View>
          <View style={styles.quickGridRow}>
            <QuickCard
              title="Shuffle All"
              icon="shuffle"
              gradient={['#F59E0B', '#EA580C']}
              onPress={() => handleShufflePlay(tracks)}
            />
            <QuickCard
              title="Sync Library"
              icon="refresh"
              gradient={['#06B6D4', '#2563EB']}
              onPress={() => void syncLibrary(true)}
            />
          </View>

          <Text style={[typography.h2, styles.sectionTitle]}>Jump back in</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {mixes.map((mix) => (
              <MixCard
                key={mix.title}
                title={mix.title}
                subtitle={mix.sub}
                gradient={mix.gradient}
                onPress={() => handleShufflePlay(mix.list.length > 0 ? mix.list : tracks)}
              />
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.listHeader}>
        <Text style={typography.h2}>
          {filter === 'fav' ? 'Liked Songs' : filter === 'cached' ? 'Offline Cached' : 'All Songs'}
        </Text>
        <Text style={typography.caption}>{filteredTracks.length} songs</Text>
      </View>
    </View>
  );

  const handlePlayTrack = useCallback(
    (track: Track) => {
      void playTrack(track, filteredTracks);
    },
    [playTrack, filteredTracks]
  );

  const handleToggleFavorite = useCallback(
    (trackId: string) => {
      void toggleFavorite(trackId);
    },
    [toggleFavorite]
  );

  const renderTrackItem = useCallback(
    ({ item }: { item: Track }) => (
      <TrackRow
        track={item}
        isActive={currentTrack?.id === item.id}
        isPlaying={currentTrack?.id === item.id && isPlaying}
        isCached={cachedTrackSet.has(item.id)}
        onPlay={handlePlayTrack}
        onToggleFavorite={handleToggleFavorite}
        onMorePress={onSelectTrackActions}
      />
    ),
    [currentTrack?.id, isPlaying, cachedTrackSet, handlePlayTrack, handleToggleFavorite, onSelectTrackActions]
  );

  return (
    <FlatList
      data={filteredTracks}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={renderHeader()}
      contentContainerStyle={styles.listContent}
      initialNumToRender={16}
      maxToRenderPerBatch={20}
      windowSize={7}
      removeClippedSubviews
      renderItem={renderTrackItem}
      ListEmptyComponent={
        <Text style={[typography.body, styles.empty]}>
          {filter === 'cached'
            ? 'No songs cached yet. Play any song and it saves automatically.'
            : 'No matching songs found.'}
        </Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  headerWrap: {
    marginBottom: spacing.xs,
  },
  topGradient: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.md,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.spotifyGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.spotifyGreenDark,
    fontWeight: '800',
    fontSize: 16,
  },
  searchBox: {
    backgroundColor: colors.bgCard,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  showcase: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  quickGridRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  sectionTitle: {
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  listContent: {
    paddingBottom: spacing.xl,
  },
  empty: {
    textAlign: 'center',
    padding: spacing.xl,
  },
});
