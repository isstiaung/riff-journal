import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Type } from '../constants/theme';
import { PRACTICE_PLAN, type TodaysPractice, type TempoSuggestion } from '../../../shared/practicePlan';

// Today's exercise, the hero of Home: what to play, how, and at what tempo. The button that starts
// it lives in Home's footer, so there's only ever one main action on screen.

export function tempoText(tempo: TempoSuggestion): string {
  if (tempo.bpm === null) return 'Free time, no metronome';
  return tempo.last ? `${tempo.bpm} bpm, up from ${tempo.last.bpm} last time` : `${tempo.bpm} bpm to start`;
}

export default function TodayPractice({ today, tempo, onAnother }: { today: TodaysPractice; tempo: TempoSuggestion; onAnother: () => void }) {
  const { prompt, dayInPlan, round, doneToday, next } = today;
  const position = `Day ${dayInPlan} of ${PRACTICE_PLAN.length}${round > 1 ? `, round ${round}` : ''}`;
  return (
    <View style={styles.section}>
      <View style={styles.meta}>
        <Text style={[styles.position, doneToday && styles.positionDone]}>
          {doneToday ? `${position}. Done today` : position}
        </Text>
        {!doneToday && (
          <Pressable
            onPress={onAnother}
            hitSlop={12}
            android_ripple={{ color: Colors.ripple, borderless: true }}
            accessibilityRole="button"
            accessibilityLabel="Show a different exercise"
          >
            <Text style={styles.another}>Something else</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.title}>{prompt.title}</Text>
      <Text style={styles.how}>{prompt.how}</Text>
      <View style={styles.tempoRow}>
        <Ionicons name={tempo.bpm === null ? 'musical-notes' : 'speedometer-outline'} size={18} color={Colors.accent} />
        <Text style={styles.tempo}>{tempoText(tempo)}</Text>
      </View>
      {doneToday && <Text style={styles.next}>Tomorrow: {next.title}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    alignSelf: 'stretch',
    gap: Spacing.sm,
  },
  meta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.md,
  },
  position: {
    ...Type.small,
    flexShrink: 1,
  },
  positionDone: {
    color: Colors.success,
  },
  another: {
    ...Type.smallBold,
    color: Colors.accent,
  },
  title: {
    ...Type.title,
    fontSize: 40,
    lineHeight: 42,
  },
  how: {
    ...Type.body,
    color: Colors.textSecondary,
  },
  tempoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  tempo: {
    ...Type.bodyBold,
    color: Colors.accent,
    flexShrink: 1,
  },
  next: {
    ...Type.small,
  },
});
