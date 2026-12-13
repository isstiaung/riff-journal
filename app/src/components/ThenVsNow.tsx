import { Pressable, StyleSheet, Text, View, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ThenAndNow } from '../../../shared/compare';
import type { Riff } from '../services/metadata';
import type { RiffPlayback } from '../state/playbackMachine';
import { Colors, FontSize, Spacing } from '../constants/theme';
import { formatRiffDate } from '../utils/dates';
import { formatDuration, plural } from '../utils/format';
import { getTodayIST, toISTDay } from '../utils/streaks';
import Button from './Button';

interface Props {
  pair: ThenAndNow<Riff>;
  statusOf: (id: string) => RiffPlayback;
  onPlay: (riff: Riff) => void;
  onPlayBoth: () => void;
}

function dayLabel(riff: Riff): string {
  const t = new Date(riff.recordedAt);
  if (!Number.isNaN(t.getTime()) && toISTDay(t) === getTodayIST()) return 'Today';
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
        <Text style={styles.sideMeta} numberOfLines={1}>
          {dayLabel(riff)} · {formatDuration(riff.durationSeconds)}
        </Text>
      </View>
    </Pressable>
  );
}

/** Your newest riff next to one from about a month earlier. */
export default function ThenVsNow({ pair, statusOf, onPlay, onPlayBoth }: Props) {
  const thenStatus = statusOf(pair.then.id);
  const nowStatus = statusOf(pair.now.id);
  const both = thenStatus !== 'idle' && thenStatus !== 'failed' && nowStatus !== 'idle' && nowStatus !== 'failed';
  const failed = thenStatus === 'failed' || nowStatus === 'failed';

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Then vs now</Text>
      <Text style={styles.subtitle}>Hear {plural(pair.daysApart, 'day', 'days')} of practice</Text>
      <View style={styles.sides}>
        <Side label="Then" riff={pair.then} status={thenStatus} onPress={() => onPlay(pair.then)} />
        <Side label="Now" riff={pair.now} status={nowStatus} onPress={() => onPlay(pair.now)} />
      </View>
      <Button label={both ? 'Stop' : 'Play then → now'} onPress={onPlayBoth} variant="secondary" />
      <Text style={[styles.error, !failed && styles.invisible]}>Couldn’t play that riff. Check your connection.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  title: {
    fontSize: FontSize.md,
    fontWeight: '700',
    color: Colors.text,
  },
  subtitle: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginTop: -Spacing.xs,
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
    minHeight: 56,
    paddingHorizontal: Spacing.sm,
    borderRadius: 12,
    backgroundColor: Colors.surfaceLight,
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
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.text,
  },
  sideMeta: {
    fontSize: FontSize.xs,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  error: {
    fontSize: FontSize.xs,
    color: Colors.error,
  },
  invisible: {
    opacity: 0,
  },
});
