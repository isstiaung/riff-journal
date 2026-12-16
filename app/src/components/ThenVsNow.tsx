import { Pressable, StyleSheet, Text, View, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ThenAndNow } from '../../../shared/compare';
import type { Riff } from '../services/metadata';
import type { RiffPlayback } from '../state/playbackMachine';
import { Colors, Spacing, Type } from '../constants/theme';
import { formatRiffDate } from '../utils/dates';
import { formatDuration, plural } from '../utils/format';
import { getJournalToday, toJournalDay } from '../utils/streaks';
import Button from './Button';

interface Props {
  pair: ThenAndNow<Riff>;
  statusOf: (id: string) => RiffPlayback;
  onPlay: (riff: Riff) => void;
  /** True while the then → now run is playing */
  bothActive: boolean;
  onPlayBoth: () => void;
}

function dayLabel(riff: Riff): string {
  const t = new Date(riff.recordedAt);
  if (!Number.isNaN(t.getTime()) && toJournalDay(t) === getJournalToday()) return 'Today';
  return formatRiffDate(riff.recordedAt, 'MMM d');
}

function Side({ label, riff, status, onPress }: { label: string; riff: Riff; status: RiffPlayback; onPress: () => void }) {
  const active = status === 'playing' || status === 'loading';
  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: Colors.ripple }}
      style={[styles.side, active && styles.sideActive]}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${dayLabel(riff)}, ${formatDuration(riff.durationSeconds)}`}
      accessibilityState={{ busy: status === 'loading', selected: active }}
    >
      <View style={styles.sideIcon}>
        {status === 'loading' ? (
          <ActivityIndicator size="small" color={Colors.accent} />
        ) : (
          <Ionicons name={status === 'playing' ? 'stop' : 'play'} size={18} color={Colors.accent} />
        )}
      </View>
      <View style={styles.sideText}>
        <Text style={styles.sideLabel}>{label}</Text>
        {/* A failed load says so in place of the date, so the card never needs a spare error line. */}
        <Text style={[styles.sideMeta, status === 'failed' && styles.sideMetaError]} numberOfLines={1}>
          {status === 'failed' ? 'Couldn’t play. Tap to retry' : `${dayLabel(riff)}, ${formatDuration(riff.durationSeconds)}`}
        </Text>
      </View>
    </Pressable>
  );
}

/** Your newest riff next to one from about a month earlier. */
export default function ThenVsNow({ pair, statusOf, onPlay, bothActive, onPlayBoth }: Props) {
  const thenStatus = statusOf(pair.then.id);
  const nowStatus = statusOf(pair.now.id);

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Then and now</Text>
      <Text style={styles.subtitle}>{plural(pair.daysApart, 'day', 'days')} apart. Hear what changed.</Text>
      <View style={styles.sides}>
        <Side label="Then" riff={pair.then} status={thenStatus} onPress={() => onPlay(pair.then)} />
        <Side label="Now" riff={pair.now} status={nowStatus} onPress={() => onPlay(pair.now)} />
      </View>
      <Button label={bothActive ? 'Stop' : 'Play both in order'} onPress={onPlayBoth} variant="secondary" />
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    alignSelf: 'stretch',
    gap: Spacing.sm,
  },
  title: {
    ...Type.heading,
  },
  subtitle: {
    ...Type.small,
    marginTop: -Spacing.xs,
    marginBottom: Spacing.xs,
  },
  sides: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  side: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 72,
    paddingHorizontal: Spacing.md,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  sideActive: {
    borderColor: Colors.accent,
  },
  sideIcon: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideText: {
    flex: 1,
    minWidth: 0,
  },
  sideLabel: {
    ...Type.heading,
    fontSize: 22,
    lineHeight: 24,
  },
  sideMeta: {
    ...Type.caption,
    color: Colors.textSecondary,
  },
  sideMetaError: {
    color: Colors.error,
  },
});
