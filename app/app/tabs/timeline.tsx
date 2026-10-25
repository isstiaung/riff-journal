import { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { format, startOfWeek } from 'date-fns';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, FontSize, Spacing, TAGS } from '../../src/constants/theme';
import { Riff } from '../../src/services/metadata';
import { loadJournal, Journal } from '../../src/services/journal';
import { getRiffUrl } from '../../src/services/api';
import { enterPlaybackMode } from '../../src/services/audio';
import { fileExists } from '../../src/utils/files';
import { formatRiffDate, parseRiffDate } from '../../src/utils/dates';
import { subscribeToQueue } from '../../src/services/offlineQueue';

interface WeekGroup {
  weekLabel: string;
  weekStart: Date;
  riffs: Riff[];
}

export default function TimelineScreen() {
  const [journal, setJournal] = useState<Journal | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const playerRef = useRef<AudioPlayer | null>(null);
  // Bumped on every play/stop so a slow URL fetch can't start audio after the user moved on.
  const playTokenRef = useRef(0);

  const stopPlayback = useCallback(() => {
    playTokenRef.current++;
    const player = playerRef.current;
    playerRef.current = null;
    if (player) {
      try {
        player.remove();
      } catch {
        // already released
      }
    }
    setPlayingId(null);
  }, []);

  const loadData = useCallback(async (network = true) => {
    try {
      setJournal(await loadJournal({ network }));
    } catch {
      // Keep whatever was shown before
    } finally {
      setLoading(false);
    }
  }, []);

  // Redraw from the cached copy (no network) when the upload queue changes.
  useEffect(() => subscribeToQueue(() => loadData(false)), [loadData]);

  useFocusEffect(
    useCallback(() => {
      loadData();
      // Stop any playing audio when leaving screen
      return stopPlayback;
    }, [loadData, stopPlayback])
  );

  const handlePlay = async (riff: Riff) => {
    const wasPlaying = playingId === riff.id;
    stopPlayback();
    if (wasPlaying) return;

    const token = playTokenRef.current;
    setPlayingId(riff.id);
    try {
      // Riffs that haven't uploaded yet play from the copy on this phone.
      const localUri = journal?.pendingLocalUris[riff.id];
      const uri = localUri && fileExists(localUri) ? localUri : await getRiffUrl(riff.filename);
      if (token !== playTokenRef.current) return;
      if (!uri) {
        setPlayingId(null);
        Alert.alert('Can\'t play this riff', 'Check your connection and try again.');
        return;
      }

      await enterPlaybackMode();
      if (token !== playTokenRef.current) return;

      const player = createAudioPlayer({ uri });
      playerRef.current = player;
      player.addListener('playbackStatusUpdate', (status) => {
        if (status.didJustFinish && playerRef.current === player) {
          setTimeout(stopPlayback, 0);
        }
      });
      player.play();
    } catch {
      if (token === playTokenRef.current) setPlayingId(null);
    }
  };

  const riffs = journal?.riffs ?? [];

  // Built-in tags first, then any custom tags used on riffs.
  const filterTags = useMemo(() => {
    const custom = new Set<string>();
    for (const riff of riffs) {
      for (const tag of riff.tags) {
        if (!(TAGS as readonly string[]).includes(tag)) custom.add(tag);
      }
    }
    return ['all', ...TAGS, ...[...custom].sort()];
  }, [riffs]);

  const filteredRiffs = riffs.filter((riff) =>
    selectedTag ? riff.tags.includes(selectedTag) : true
  );

  // Group by week
  const weekGroups: WeekGroup[] = [];
  for (const riff of filteredRiffs) {
    const date = parseRiffDate(riff.recordedAt);
    const weekStart = date ? startOfWeek(date, { weekStartsOn: 1 }) : new Date(0);
    const existing = weekGroups.find((g) => g.weekStart.getTime() === weekStart.getTime());
    if (existing) {
      existing.riffs.push(riff);
    } else {
      weekGroups.push({
        weekLabel: date ? `Week of ${format(weekStart, 'MMMM d, yyyy')}` : 'Unknown date',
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
      {journal?.offline && (
        <Text style={styles.offlineText}>Offline · showing your last synced data</Text>
      )}

      {/* Tag Filter */}
      <FlatList
        horizontal
        data={filterTags}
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
          <Text style={styles.emptyText}>
            {selectedTag ? `No riffs tagged "${selectedTag}" yet.` : 'No riffs yet. Go record one!'}
          </Text>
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
                      {formatRiffDate(riff.recordedAt, 'EEE, MMM d · h:mm a')}
                    </Text>
                    <Text style={styles.riffDuration}>
                      {playingId === riff.id ? '⏹' : '▶️'} {riff.durationSeconds}s
                    </Text>
                  </View>
                  {journal?.pendingLocalUris[riff.id] && (
                    <Text style={styles.pendingLabel}>⏳ Waiting to upload</Text>
                  )}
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
  offlineText: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  pendingLabel: {
    fontSize: FontSize.xs,
    color: Colors.accent,
    marginTop: Spacing.xs,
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
