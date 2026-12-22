import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors, Spacing, Type } from '../constants/theme';
import { CHORDS, SCALES, chordNotes, describeNotes, type Note } from '../../../shared/shapes';
import { cueAt, nextChange, promptChords, stepName, type PracticePrompt, type Step } from '../../../shared/practicePlan';
import ChordDiagram from './ChordDiagram';
import Fretboard from './Fretboard';

// What an exercise looks like on the guitar: ExerciseShapes before you start, CueStage while the
// click is running (what to play now, and what comes next).

const STRUM_TEXT: Record<string, string> = { D: '↓', U: '↑', DU: '↓↑' };
const STRUM_SPOKEN: Record<string, string> = { D: 'down', U: 'up', DU: 'down up' };

/** Notes the exercise moves through, for the fretboard; none for plain chord strumming */
function useNotes(prompt: PracticePrompt): { notes: Note[]; root?: number } {
  return useMemo(() => {
    if (prompt.scale) return { notes: SCALES[prompt.scale].notes, root: SCALES[prompt.scale].root };
    const notes = (prompt.steps ?? []).flatMap((s) => s.notes ?? []);
    // Picking patterns also show the chord being held
    const held = notes.length ? (prompt.steps ?? []).flatMap((s) => (s.chord ? chordNotes(CHORDS[s.chord]) : [])) : [];
    return { notes: [...held, ...notes] };
  }, [prompt]);
}

function StrumPattern({ pattern, beat }: { pattern: string[]; beat: number | null }) {
  return (
    <View style={styles.strum} accessible accessibilityLabel={`Strumming: ${pattern.map((s) => STRUM_SPOKEN[s]).join(', ')}`}>
      {pattern.map((s, i) => (
        <View key={i} style={[styles.strumCell, beat === i && styles.strumCellOn]}>
          {/* An up-strum on its own falls between the clicks, so it sits to the right */}
          <Text style={[styles.strumText, s === 'U' && styles.strumOff, beat === i && styles.strumTextOn]}>{STRUM_TEXT[s]}</Text>
          <Text style={[styles.strumBeat, beat === i && styles.strumTextOn]}>{i + 1}</Text>
        </View>
      ))}
    </View>
  );
}

export default function ExerciseShapes({ prompt }: { prompt: PracticePrompt }) {
  const { notes, root } = useNotes(prompt);
  const chords = promptChords(prompt);
  if (!notes.length && !chords.length) return null;
  return (
    <View style={styles.block}>
      {chords.length > 0 && (
        <View style={styles.chords}>
          {chords.map((c) => (
            <ChordDiagram key={c} name={c} width={chords.length > 3 ? 76 : 92} />
          ))}
        </View>
      )}
      {notes.length > 0 && chords.length === 0 && <Fretboard notes={notes} root={root} />}
      {prompt.strum && <StrumPattern pattern={prompt.strum} beat={null} />}
    </View>
  );
}

function stepTitle(step: Step): string {
  return stepName(step) ?? (step.notes ? describeNotes(step.notes) : '');
}

/** `beat` counts from the first beat after the count-in; below 0 it shows what you'll start on. */
export function CueStage({ prompt, beat }: { prompt: PracticePrompt; beat: number }) {
  const { notes, root } = useNotes(prompt);
  const started = beat >= 0;
  const cue = cueAt(prompt, Math.max(0, beat));
  if (!cue) return null;
  const { step, next } = cue;
  const change = nextChange(prompt, Math.max(0, beat));
  const chordOnly = !!step.chord && !step.notes;

  if (chordOnly && !prompt.scale) {
    return (
      <View style={styles.block}>
        <View style={styles.cueRow}>
          <View style={styles.cueNow}>
            <Text maxFontSizeMultiplier={1.15} style={styles.cueChord} numberOfLines={1} adjustsFontSizeToFit>{step.chord}</Text>
            <ChordDiagram name={step.chord!} width={168} showName={false} />
          </View>
          {change?.step.chord && (
            <View style={styles.cueNext}>
              <Text maxFontSizeMultiplier={1.15} style={[styles.nextLabel, started && change.inBeats === 1 && styles.nextSoon]}>
                {started ? `Next in ${change.inBeats}` : 'Then'}
              </Text>
              <Text maxFontSizeMultiplier={1.15} style={styles.nextChord} numberOfLines={1} adjustsFontSizeToFit>{change.step.chord}</Text>
              <ChordDiagram name={change.step.chord} width={92} showName={false} />
            </View>
          )}
        </View>
        {prompt.strum && <StrumPattern pattern={prompt.strum} beat={started ? beat % prompt.strum.length : null} />}
      </View>
    );
  }

  const single = !!step.notes && !step.label && !step.chord;
  return (
    <View style={styles.block}>
      <View style={styles.noteHeader}>
        <Text maxFontSizeMultiplier={1.15} style={single ? styles.noteText : styles.cueLabel} numberOfLines={1} adjustsFontSizeToFit>
          {stepTitle(step)}
        </Text>
        <Text maxFontSizeMultiplier={1.15} style={styles.nextLine} numberOfLines={1}>
          {single || !change ? ' ' : `${stepTitle(change.step)} in ${change.inBeats}`}
        </Text>
      </View>
      {notes.length > 0 && <Fretboard notes={notes} root={root} now={step.notes} next={next.notes} />}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    alignSelf: 'stretch',
    gap: Spacing.md,
  },
  chords: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  strum: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  strumCell: {
    flex: 1,
    maxWidth: 84,
    height: 64,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  strumCellOn: {
    backgroundColor: Colors.accent,
  },
  strumText: {
    ...Type.heading,
    fontFamily: undefined, // the display face has no arrows
  },
  strumOff: {
    marginLeft: 24,
  },
  strumTextOn: {
    color: Colors.onAccent,
  },
  strumBeat: {
    ...Type.small,
  },
  // Fixed heights, so nothing jumps when the chord changes
  cueRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: Spacing.xl,
    height: 290,
  },
  cueNow: {
    width: 176,
    alignItems: 'center',
  },
  cueChord: {
    ...Type.display,
    color: Colors.accent,
    height: 80,
  },
  cueNext: {
    width: 100,
    alignItems: 'center',
    paddingBottom: 14,
  },
  nextLabel: {
    ...Type.bodyBold,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  nextSoon: {
    color: Colors.accent,
  },
  nextChord: {
    ...Type.title,
    height: 44,
  },
  noteHeader: {
    height: 84,
    justifyContent: 'flex-end',
  },
  noteText: {
    ...Type.title,
    height: 42,
    color: Colors.accent,
    textAlign: 'center',
  },
  cueLabel: {
    ...Type.number,
    height: 54,
    color: Colors.accent,
    textAlign: 'center',
  },
  nextLine: {
    ...Type.bodyBold,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
});
