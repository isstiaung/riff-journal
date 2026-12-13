import { View, Text, StyleSheet } from 'react-native';
import { Colors, Fonts, Spacing, Type } from '../constants/theme';
import type { WeekProgress } from '../../../shared/calendar';

// This week, Monday first, drawn like fret inlays: filled for days you played, a ring for today.
// The weekly goal is the forgiving target next to the strict streak.

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function WeekGoal({ week, goal }: { week: WeekProgress | null; goal: number }) {
  const done = week?.activeDays ?? 0;
  const met = done >= goal;
  const today = week?.days.find((d) => d.isToday);
  const label = `${done} of ${goal} days this week${met ? ', goal met' : ''}. ${today?.active ? 'Played today' : 'Not played yet today'}.`;
  return (
    <View style={styles.wrap} accessible accessibilityLabel={label}>
      <View style={styles.days}>
        {LETTERS.map((letter, i) => {
          const d = week?.days[i];
          return (
            <View key={i} style={styles.day}>
              <View style={[styles.dot, d?.active && styles.dotActive, d?.isToday && !d.active && styles.dotToday, d?.isFuture && styles.dotFuture]} />
              <Text style={[styles.letter, d?.isToday && styles.letterToday]}>{letter}</Text>
            </View>
          );
        })}
      </View>
      <Text style={[styles.summary, met && styles.summaryMet]}>
        {met ? `${done} days this week. Goal of ${goal} met` : `${done} of ${goal} days this week`}
      </Text>
    </View>
  );
}

const DOT = 22;

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    gap: Spacing.sm,
  },
  days: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  day: {
    alignItems: 'center',
    gap: 6,
    minWidth: 32,
  },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: Colors.surfaceLight,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  dotActive: {
    backgroundColor: Colors.accent,
  },
  dotToday: {
    backgroundColor: 'transparent',
    borderColor: Colors.accent,
  },
  dotFuture: {
    backgroundColor: Colors.surface,
  },
  letter: {
    ...Type.caption,
  },
  letterToday: {
    fontFamily: Fonts.bodyBold,
    color: Colors.text,
  },
  summary: {
    ...Type.small,
  },
  summaryMet: {
    color: Colors.success,
  },
});
