import { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Audio } from 'expo-av';
import { format, parseISO, startOfWeek, isSameWeek } from 'date-fns';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, FontSize, Spacing, TAGS } from '../../src/constants/theme';
import { fetchMetadata, Riff, Metadata } from '../../src/services/metadata';
import { getLocalMetadataCopy } from '../../src/services/offlineQueue';
import { getRiffUrl } from '../../src/services/api';

interface WeekGroup {
  weekLabel: string;
  weekStart: Date;
  riffs: Riff[];
}

export default function TimelineScreen() {
  const [metadata, setMetadata] = useState<Metadata | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

  useFocusEffect(
    useCallback(() => {
      loadData();
      return () => {
        // Stop any playing audio when leaving screen
        if (soundRef.current) {
          soundRef.current.unloadAsync();
          soundRef.current = null;
          setPlayingId(null);
        }
      };
    }, [])
  );

  const loadData = async () => {
    try {
      let data: Metadata | null = null;
      try {
        data = await fetchMetadata();
      } catch {
        data = await getLocalMetadataCopy();
      }
      setMetadata(data);
    } catch {
      // Leave metadata null
    } finally {
      setLoading(false);
    }
  };

  const handlePlay = async (riff: Riff) => {
    // Stop current playback
    if (soundRef.current) {
      await soundRef.current.unloadAsync();
      soundRef.current = null;
    }

    if (playingId === riff.id) {
      setPlayingId(null);
      return;
    }

    try {
      const url = await getRiffUrl(riff.filename);
      if (!url) return;
      const { sound } = await Audio.Sound.createAsync({ uri: url });
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          sound.unloadAsync();
          soundRef.current = null;
          setPlayingId(null);
        }
      });
      soundRef.current = sound;
      setPlayingId(riff.id);
      await sound.playAsync();
    } catch {
      setPlayingId(null);
    }
  };

  const filteredRiffs = metadata?.riffs.filter((riff) =>
    selectedTag ? riff.tags.includes(selectedTag) : true
  ) ?? [];

  // Group by week
  const weekGroups: WeekGroup[] = [];
  for (const riff of filteredRiffs) {
    const riffDate = parseISO(riff.recordedAt);
    const weekStart = startOfWeek(riffDate, { weekStartsOn: 1 });
    const existing = weekGroups.find((g) =>
      isSameWeek(g.weekStart, weekStart, { weekStartsOn: 1 })
    );
    if (existing) {
      existing.riffs.push(riff);
    } else {
      weekGroups.push({
        weekLabel: `Week of ${format(weekStart, 'MMMM d, yyyy')}`,
        weekStart,
        riffs: [riff],
      });
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color={Colors.accent} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>Timeline</Text>

      {/* Tag Filter */}
      <FlatList
        horizontal
        data={['all', ...TAGS]}
        keyExtractor={(item) => item}
        showsHorizontalScrollIndicator={false}
        style={styles.filterList}
        contentContainerStyle={styles.filterContent}
        renderItem={({ item }) => (
          <Pressable
            style={[
              styles.filterChip,
              (item === 'all' ? !selectedTag : selectedTag === item) &&
                styles.filterChipActive,
            ]}
            onPress={() => setSelectedTag(item === 'all' ? null : item)}
          >
            <Text
              style={[
                styles.filterChipText,
                (item === 'all' ? !selectedTag : selectedTag === item) &&
                  styles.filterChipTextActive,
              ]}
            >
              {item}
            </Text>
          </Pressable>
        )}
      />

      {/* Riff List */}
      {filteredRiffs.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>No riffs yet. Go record one!</Text>
        </View>
      ) : (
        <FlatList
          data={weekGroups}
          keyExtractor={(item) => item.weekLabel}
          contentContainerStyle={{ paddingBottom: Spacing.xxl }}
          renderItem={({ item: group }) => (
            <View style={styles.weekGroup}>
              <Text style={styles.weekLabel}>{group.weekLabel}</Text>
              {group.riffs.map((riff) => (
                <Pressable
                  key={riff.id}
                  style={styles.riffCard}
                  onPress={() => handlePlay(riff)}
                >
                  <View style={styles.riffHeader}>
                    <Text style={styles.riffDate}>
                      {format(parseISO(riff.recordedAt), 'EEE, MMM d · h:mm a')}
                    </Text>
                    <Text style={styles.riffDuration}>
                      {playingId === riff.id ? '⏹' : '▶️'} {riff.durationSeconds}s
                    </Text>
                  </View>
                  {riff.tags.length > 0 && (
                    <View style={styles.riffTags}>
                      {riff.tags.map((tag) => (
                        <View key={tag} style={styles.riffTagChip}>
                          <Text style={styles.riffTagText}>{tag}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                  {riff.note ? (
                    <Text style={styles.riffNote}>{riff.note}</Text>
                  ) : null}
                </Pressable>
              ))}
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  title: {
    fontSize: FontSize.xl,
    fontWeight: '700',
    color: Colors.text,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  filterList: {
    maxHeight: 50,
  },
  filterContent: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  filterChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: 20,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  filterChipActive: {
    backgroundColor: Colors.accentDim,
    borderColor: Colors.accent,
  },
  filterChipText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
  },
  filterChipTextActive: {
    color: Colors.white,
    fontWeight: '600',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: FontSize.md,
    color: Colors.textMuted,
  },
  weekGroup: {
    paddingHorizontal: Spacing.lg,
    marginTop: Spacing.lg,
  },
  weekLabel: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: Spacing.sm,
    paddingBottom: Spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: Colors.cardBorder,
  },
  riffCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  riffHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  riffDate: {
    fontSize: FontSize.sm,
    color: Colors.text,
    fontWeight: '500',
  },
  riffDuration: {
    fontSize: FontSize.sm,
    color: Colors.accent,
    fontWeight: '600',
  },
  riffTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  riffTagChip: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: Colors.surfaceLight,
  },
  riffTagText: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
  },
  riffNote: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    fontStyle: 'italic',
    marginTop: Spacing.sm,
  },
});
