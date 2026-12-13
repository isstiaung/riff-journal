import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Spacing } from '../constants/theme';
import Button from './Button';
import { PRACTICE_PLAN, type TodaysPractice, type TempoSuggestion } from '../../../shared/practicePlan';

// Today's exercise from the "back to guitar" plan, so opening the app never starts with
// "what should I play?". The tempo suggestion turns progress into a number that climbs.

interface Props {
  today: TodaysPractice;
  tempo: TempoSuggestion;
  onStart: () => void;
  onAnother: () => void;
}

export default function TodayPractice({ today, tempo, onStart, onAnother }: Props) {
  const { prompt, dayInPlan, round, doneToday, next } = today;
  const tempoText =
    tempo.bpm === null
      ? 'Free time, no metronome'
      : tempo.last
        ? `${tempo.bpm} bpm · last time ${tempo.last.bpm}`
        : `${tempo.bpm} bpm to start`;
  return (
    <View style={[styles.card, doneToday && styles.cardDone]}>
      <View style={styles.header}>
        <Text style={styles.eyebrow} numberOfLines={1}>
          {doneToday ? "Today's practice ✓" : "Today's practice"} · {dayInPlan} of {PRACTICE_PLAN.length}
          {round > 1 ? ` · round ${round}` : ''}
        </Text>
        {!doneToday && (
          <Pressable
            onPress={onAnother}
            hitSlop={12}
            android_ripple={{ color: Colors.ripple, borderless: true }}
            accessibilityRole="button"
            accessibilityLabel="Show another exercise"
          >
            <Text style={styles.another}>Another</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.title}>{prompt.title}</Text>
      <Text style={styles.how} numberOfLines={3}>
        {prompt.how}
      </Text>
      <View style={styles.tempoRow}>
        <Ionicons name="musical-note" size={14} color={Colors.accent} />
        <Text style={styles.tempo}>{tempoText}</Text>
      </View>
      <Button
        label={doneToday ? 'Play it again' : tempo.bpm === null ? 'Practice this' : 'Practice with count-in'}
        onPress={onStart}
        variant={doneToday ? 'secondary' : 'outline'}
        style={styles.button}
      />
      {doneToday && (
        <Text style={styles.next} numberOfLines={1}>
          Tomorrow: {next.title}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    backgroundColor: Colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.accentDim,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  cardDone: {
    borderColor: Colors.cardBorder,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  eyebrow: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  another: {
    fontSize: FontSize.sm,
    color: Colors.accent,
    fontWeight: '600',
  },
  title: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.text,
    marginTop: Spacing.xs,
  },
  how: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
  tempoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.xs,
  },
  tempo: {
    fontSize: FontSize.sm,
    color: Colors.accent,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  button: {
    marginTop: Spacing.sm,
  },
  next: {
    fontSize: FontSize.sm,
    color: Colors.textMuted,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
});
