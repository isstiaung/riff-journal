import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Type } from '../constants/theme';
import { LEVELS, SLOT_INFO, type PracticeSession, type TempoSuggestion } from '../../../shared/practicePlan';

// Today's practice, the hero of Home: three steps (warm-up, main exercise, something fun), with the
// one you're on written out. Tap a step to jump to it. The button that starts it lives in Home's
// footer, so there's only ever one main action on screen.

export function tempoText(tempo: TempoSuggestion): string {
  if (tempo.bpm === null) return 'Free time, no metronome';
  if (!tempo.last) return `${tempo.bpm} bpm to start`;
  if (tempo.bpm > tempo.last.bpm) return `${tempo.bpm} bpm, up from ${tempo.last.bpm}`;
  return tempo.last.clean ? `${tempo.bpm} bpm, clean last time` : `${tempo.bpm} bpm again, until it's clean`;
}

interface Props {
  session: PracticeSession;
  selected: number;
  tempo: TempoSuggestion;
  onSelect: (index: number) => void;
  onAnother: () => void;
}

export default function TodayPractice({ session, selected, tempo, onSelect, onAnother }: Props) {
  const { level, levelName, progress, steps, allDone } = session;
  const { prompt, doneToday } = steps[selected];
  const finished = progress.passed >= progress.needed;
  return (
    <View style={styles.section}>
      <View>
        <Text style={styles.level}>{`Level ${level}, ${levelName}`}</Text>
        <Text style={styles.progress}>
          {finished
            ? level < LEVELS.length
              ? `Level done. Level ${level + 1} starts tomorrow`
              : 'You finished the plan'
            : `${progress.passed} of ${progress.needed} main exercises clean at full tempo`}
        </Text>
      </View>

      <View>
        {steps.map((s, i) => {
          const on = i === selected;
          const { label, minutes } = SLOT_INFO[s.slot];
          return (
            <Pressable
              key={s.slot}
              style={[styles.step, i > 0 && styles.stepLine]}
              onPress={() => onSelect(i)}
              android_ripple={{ color: Colors.ripple }}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${label}, ${minutes} minutes: ${s.prompt.title}${s.doneToday ? ', done today' : ''}`}
            >
              <Ionicons name={s.doneToday ? 'checkmark-circle' : on ? 'radio-button-on' : 'ellipse-outline'} size={24} color={s.doneToday ? Colors.success : on ? Colors.accent : Colors.textMuted} />
              <View style={styles.stepText}>
                <Text style={styles.stepLabel}>{`${label}, ${minutes} min`}</Text>
                <Text style={[styles.stepTitle, !on && styles.stepTitleOff]} numberOfLines={1}>
                  {s.prompt.title}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.title}>{prompt.title}</Text>
      <Text style={styles.how}>{prompt.how}</Text>
      <View style={styles.tempoRow}>
        <Ionicons name={tempo.bpm === null ? 'musical-notes' : 'speedometer-outline'} size={18} color={Colors.accent} />
        <Text style={styles.tempo}>{tempoText(tempo)}</Text>
        <Pressable
          onPress={onAnother}
          disabled={doneToday}
          style={[styles.anotherButton, doneToday && styles.hidden]}
          hitSlop={12}
          android_ripple={{ color: Colors.ripple, borderless: true }}
          accessibilityRole="button"
          accessibilityLabel="Show a different exercise"
        >
          <Text style={styles.another}>Something else</Text>
        </Pressable>
      </View>
      {allDone && <Text style={styles.progress}>All three done today. See you tomorrow.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    alignSelf: 'stretch',
    gap: Spacing.sm,
  },
  level: {
    ...Type.heading,
  },
  progress: {
    ...Type.small,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 60,
    paddingVertical: Spacing.sm,
  },
  stepLine: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.line,
  },
  stepText: {
    flex: 1,
  },
  stepLabel: {
    ...Type.small,
  },
  stepTitle: {
    ...Type.bodyBold,
  },
  stepTitleOff: {
    color: Colors.textSecondary,
  },
  title: {
    ...Type.title,
    fontSize: 40,
    lineHeight: 42,
    marginTop: Spacing.md,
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
    flex: 1,
  },
  anotherButton: {
    flexShrink: 0,
  },
  hidden: {
    opacity: 0,
  },
  another: {
    ...Type.smallBold,
    color: Colors.textSecondary,
  },
});
