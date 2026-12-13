import { View, Text, StyleSheet } from 'react-native';
import { Colors, FontSize, Spacing } from '../constants/theme';
import type { WeekProgress } from '../../../shared/calendar';

// This week (Monday first) and the weekly goal: a forgiving target next to the strict streak.
// One missed day breaks a streak; it doesn't break "4 days this week".

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function WeekGoal({ week, goal }: { week: WeekProgress | null; goal: number }) {
  const done = week?.activeDays ?? 0;
  const met = done >= goal;
  const today = week?.days.find((d) => d.isToday);
  const label = `${done} of ${goal} days this week${met ? ', goal met' : ''}. ${today?.active ? 'Recorded today' : 'Nothing recorded yet today'}.`;
  return (
    <View style={styles.row} accessible accessibilityLabel={label}>
      <View style={styles.days}>
        {LETTERS.map((letter, i) => {
          const d = week?.days[i];
          return (
            <View key={i} style={styles.day}>
              <View style={[styles.dot, d?.active && styles.dotActive, d?.isToday && !d.active && styles.dotToday, d?.isFuture && styles.dotFuture]}>
                {d?.active && <Text style={styles.check}>✓</Text>}
              </View>
              <Text style={[styles.letter, d?.isToday && styles.letterToday]}>{letter}</Text>
            </View>
          );
        })}
      </View>
      <View style={styles.summary}>
        <Text style={[styles.count, met && styles.countMet]}>{done}</Text>
        <Text style={styles.caption} numberOfLines={1}>
          {met ? `goal ${goal} ✓` : `of ${goal} days`}
        </Text>
      </View>
    </View>
  );
}

const DOT = 28;

const styles = StyleSheet.create({
  row: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 16,
    paddingVertical: Spacing.sm + 4,
    paddingHorizontal: Spacing.md,
    gap: Spacing.md,
  },
  days: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  day: {
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: Colors.surfaceLight,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  dotActive: {
    backgroundColor: Colors.accent,
  },
  dotToday: {
    borderColor: Colors.accent,
    backgroundColor: 'transparent',
  },
  dotFuture: {
    opacity: 0.45,
  },
  check: {
    color: Colors.onAccent,
    fontSize: FontSize.sm,
    fontWeight: '800',
  },
  letter: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
  letterToday: {
    color: Colors.text,
    fontWeight: '700',
  },
  summary: {
    alignItems: 'flex-end',
    minWidth: 64,
  },
  count: {
    fontSize: FontSize.lg,
    fontWeight: '800',
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  countMet: {
    color: Colors.success,
  },
  caption: {
    fontSize: FontSize.xs,
    color: Colors.textMuted,
  },
});
