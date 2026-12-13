import { useState, useMemo, memo } from 'react';
import { View, Text, StyleSheet, FlatList, SectionList, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format, startOfWeek } from 'date-fns';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, FontSize, Spacing, TAGS } from '../../src/constants/theme';
import type { Riff } from '../../src/services/metadata';
import { useJournal } from '../../src/hooks/useJournal';
import { useRiffPlayer } from '../../src/hooks/useRiffPlayer';
import type { RiffPlayback } from '../../src/state/playbackMachine';
import { describeUploadStatus } from '../../src/state/uploadStatus';
import { formatRiffDate, parseRiffDate } from '../../src/utils/dates';
import { formatDuration } from '../../src/utils/format';
import { findPrompt } from '../../../shared/practicePlan';

const MAX_VISIBLE_TAGS = 6;

interface WeekSection {
  key: string;
  title: string;
  data: Riff[];
}

function groupByWeek(riffs: Riff[]): WeekSection[] {
  const sections = new Map<string, WeekSection>();
  for (const riff of riffs) {
    const date = parseRiffDate(riff.recordedAt);
    const weekStart = date ? startOfWeek(date, { weekStartsOn: 1 }) : null;
    const key = weekStart ? String(weekStart.getTime()) : 'unknown';
    let section = sections.get(key);
    if (!section) {
      section = { key, title: weekStart ? `Week of ${format(weekStart, 'MMMM d, yyyy')}` : 'Unknown date', data: [] };
      sections.set(key, section);
    }
    section.data.push(riff);
  }
  // Riffs arrive newest first, so sections are already in order; undated ones go last.
  return [...sections.values()].sort((a, b) => (a.key === 'unknown' ? 1 : b.key === 'unknown' ? -1 : 0));
}

const RiffRow = memo(function RiffRow({
  riff,
  waiting,
  playback,
  onPress,
}: {
  riff: Riff;
  waiting: boolean;
  playback: RiffPlayback;
  onPress: (riff: Riff) => void;
}) {
  const extraTags = riff.tags.length - MAX_VISIBLE_TAGS;
  const note = riff.note.trim();
  const exercise = findPrompt(riff.promptId)?.title;
  const practiceLine = [exercise, typeof riff.bpm === 'number' ? `${riff.bpm} bpm` : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      style={[styles.riffCard, (playback === 'playing' || playback === 'loading') && styles.riffCardActive]}
      onPress={() => onPress(riff)}
      android_ripple={{ color: Colors.ripple }}
      accessibilityRole="button"
      accessibilityLabel={`${formatRiffDate(riff.recordedAt, 'EEEE, MMMM d, h:mm a')}, ${formatDuration(riff.durationSeconds)}`}
      accessibilityHint={playback === 'playing' ? 'Stops playback' : 'Plays this riff'}
      accessibilityState={{ busy: playback === 'loading' }}
    >
      <View style={styles.riffHeader}>
        <Text style={styles.riffDate} numberOfLines={1}>
          {formatRiffDate(riff.recordedAt, 'EEE, MMM d · h:mm a')}
        </Text>
        <View style={styles.playPill}>
          <View style={styles.playIcon}>
            {playback === 'loading' ? (
              <ActivityIndicator size="small" color={Colors.accent} />
            ) : (
              <Ionicons name={playback === 'playing' ? 'stop' : 'play'} size={14} color={Colors.accent} />
            )}
          </View>
          <Text style={styles.riffDuration}>{formatDuration(riff.durationSeconds)}</Text>
        </View>
      </View>
      {practiceLine ? (
        <View style={styles.practiceRow}>
          <Ionicons name="musical-note" size={13} color={Colors.accent} />
          <Text style={styles.practiceLine} numberOfLines={1}>
            {practiceLine}
          </Text>
        </View>
      ) : null}
      {waiting && <Text style={styles.pendingLabel}>Waiting to upload · plays from this phone</Text>}
      {playback === 'failed' && <Text style={styles.errorLabel}>Couldn’t play this riff. Check your connection.</Text>}
      {riff.tags.length > 0 && (
        <View style={styles.riffTags}>
          {riff.tags.slice(0, MAX_VISIBLE_TAGS).map((tag) => (
            <View key={tag} style={styles.riffTagChip}>
              <Text style={styles.riffTagText} numberOfLines={1}>
                {tag}
              </Text>
            </View>
          ))}
          {extraTags > 0 && (
            <View style={styles.riffTagChip}>
              <Text style={styles.riffTagText}>+{extraTags}</Text>
            </View>
          )}
        </View>
      )}
      {note ? (
        <Text style={styles.riffNote} numberOfLines={3}>
          {note}
        </Text>
      ) : null}
    </Pressable>
  );
});

export default function TimelineScreen() {
  const view = useJournal();
  const journal = view.status === 'ready' ? view.journal : null;
  const player = useRiffPlayer(journal?.pendingLocalUris);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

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

  const sections = useMemo(
    () => groupByWeek(selectedTag ? riffs.filter((r) => r.tags.includes(selectedTag)) : riffs),
    [riffs, selectedTag]
  );

  const uploadText = view.status === 'ready' && view.upload.kind !== 'synced' ? describeUploadStatus(view.upload, { tappable: false }) : '';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Text style={styles.title}>Timeline</Text>
      {/* Reserved line, so the list doesn't jump when the status changes. */}
      <Text style={styles.statusText} numberOfLines={1}>
        {uploadText || ' '}
      </Text>

      <FlatList
        horizontal
        data={filterTags}
        keyExtractor={(item) => item}
        showsHorizontalScrollIndicator={false}
        style={styles.filterList}
        contentContainerStyle={styles.filterContent}
        renderItem={({ item }) => {
          const active = item === 'all' ? !selectedTag : selectedTag === item;
          return (
            <Pressable
              style={[styles.filterChip, active && styles.filterChipActive]}
              onPress={() => {
                player.stop();
                setSelectedTag(item === 'all' ? null : item);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.filterChipText, active && styles.filterChipTextActive]} numberOfLines={1}>
                {item}
              </Text>
            </Pressable>
          );
        }}
      />

      {view.status === 'loading' ? null : sections.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            {selectedTag ? `No riffs tagged “${selectedTag}” yet.` : 'No riffs yet. Tap Record on Home to make your first one.'}
          </Text>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          stickySectionHeadersEnabled={false}
          initialNumToRender={12}
          windowSize={7}
          renderSectionHeader={({ section }) => <Text style={styles.weekLabel}>{section.title}</Text>}
          renderItem={({ item }) => (
            <RiffRow
              riff={item}
              waiting={!!journal?.pendingLocalUris[item.id]}
              playback={player.statusOf(item.id)}
              onPress={player.toggle}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  practiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.xs,
  },
  practiceLine: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    color: Colors.accent,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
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
  },
  statusText: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.xs,
  },
  filterList: {
    flexGrow: 0,
  },
  filterContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  filterChip: {
    paddingHorizontal: Spacing.md,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    maxWidth: 240,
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
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
  },
  emptyText: {
    fontSize: FontSize.md,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 22,
  },
  listContent: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  weekLabel: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: Spacing.lg,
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
    overflow: 'hidden',
  },
  riffCardActive: {
    borderColor: Colors.accent,
  },
  riffHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  riffDate: {
    flex: 1,
    minWidth: 0,
    fontSize: FontSize.sm,
    color: Colors.text,
    fontWeight: '500',
  },
  playPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 0,
  },
  playIcon: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  riffDuration: {
    fontSize: FontSize.sm,
    color: Colors.accent,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    minWidth: 36,
    textAlign: 'right',
  },
  pendingLabel: {
    fontSize: FontSize.xs,
    color: Colors.accent,
    marginTop: Spacing.xs,
  },
  errorLabel: {
    fontSize: FontSize.xs,
    color: Colors.error,
    marginTop: Spacing.xs,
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
    maxWidth: '100%',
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
    lineHeight: 20,
  },
});
