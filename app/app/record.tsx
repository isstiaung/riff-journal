import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useAudioRecorder,
  useAudioRecorderState,
  useAudioPlayer,
  useAudioPlayerStatus,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
} from 'expo-audio';
import { Colors, FontSize, Spacing, TAGS } from '../src/constants/theme';
import { MAX_RECORDING_SECONDS, MIN_RECORDING_SECONDS, S3_RIFFS_PREFIX } from '../src/constants/config';
import { RECORDING_OPTIONS, enterRecordingMode, enterPlaybackMode } from '../src/services/audio';
import { Riff } from '../src/services/metadata';
import { queueRiff, syncPendingUploads } from '../src/services/offlineQueue';
import { loadJournal } from '../src/services/journal';
import { getPracticeSettings } from '../src/services/practiceSettings';
import { announce } from '../src/services/celebrationStore';
import { celebrationFor } from '../src/utils/celebration';
import { findPrompt, suggestTempo } from '../../shared/practicePlan';
import { useMetronome, BEATS_PER_BAR } from '../src/hooks/useMetronome';
import { refreshReminders } from '../src/services/notifications';
import { getTodayIST } from '../src/utils/streaks';
import { deleteFileQuietly } from '../src/utils/files';
import { formatDuration } from '../src/utils/format';
import { useMachine } from '../src/state/useMachine';
import {
  MAX_RECORDING_MS,
  initialRecordState,
  readyRecordState,
  isCapturing,
  recordReducer,
  type RecordNotice,
} from '../src/state/recordMachine';
import ProgressRing from '../src/components/ProgressRing';
import Button from '../src/components/Button';

function generateId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const WAVE_BARS = 30;

const MIN_BPM = 40;
const MAX_BPM = 200;
const BPM_STEP = 2;

const TITLES = {
  starting: 'Getting ready…',
  countIn: 'Count-in',
  recording: 'Recording',
  stopping: 'Recording',
  idle: 'Record a riff',
  review: 'Your take',
  saving: 'Saving…',
} as const;

function noticeText(notice: RecordNotice | null, countIn: boolean): string {
  if (!notice) {
    return countIn
      ? `${BEATS_PER_BAR} clicks count you in, then up to ${MAX_RECORDING_SECONDS} seconds of recording.`
      : `Up to ${MAX_RECORDING_SECONDS} seconds. Recording starts as soon as you tap.`;
  }
  switch (notice.kind) {
    case 'tooShort':
      return `That was ${notice.seconds}s. Riffs need at least ${MIN_RECORDING_SECONDS} seconds.`;
    case 'permissionDenied':
      return 'Riff Journal needs the microphone to record. Allow it in Android settings.';
    case 'micUnavailable':
      return 'The microphone is busy. Close any app using it and try again.';
  }
}

export default function RecordScreen() {
  const router = useRouter();
  // The hook releases the native recorder on unmount, which also turns the mic off
  // if the screen is closed mid-recording.
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, 100);
  // Opened from Today's practice: show the exercise and its tempo first, start on tap.
  const params = useLocalSearchParams<{ promptId?: string; bpm?: string }>();
  const prompt = findPrompt(params.promptId);
  const [state, send, stateRef] = useMachine(recordReducer, prompt ? readyRecordState : initialRecordState);
  const [bpm, setBpm] = useState<number | null>(() => {
    if (!prompt || prompt.bpm === null) return null;
    const asked = Number(params.bpm);
    return Number.isInteger(asked) && asked >= MIN_BPM && asked <= MAX_BPM ? asked : prompt.bpm;
  });
  const [lastTempo, setLastTempo] = useState<string | null>(null);
  const [pulse, setPulse] = useState(-1); // beat within the bar, for the visual metronome
  const metronome = useMetronome();
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;

  const [levels, setLevels] = useState<number[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>(prompt ? [prompt.tag] : []);
  const [customTag, setCustomTag] = useState('');
  const [note, setNote] = useState('');

  const reviewUri = state.kind === 'review' || state.kind === 'saving' ? state.uri : null;
  const player = useAudioPlayer(reviewUri ? { uri: reviewUri } : null);
  const playerStatus = useAudioPlayerStatus(player);

  const aliveRef = useRef(true);
  const fileUriRef = useRef<string | null>(null); // temp file being recorded or reviewed
  const lastDurationRef = useRef(0);

  // The temp recording is always removed on exit. Saved riffs were already copied into the upload queue.
  useEffect(
    () => () => {
      aliveRef.current = false;
      deleteFileQuietly(fileUriRef.current);
    },
    []
  );

  // "Last time 64 bpm · 3 days ago", from the cached journal
  useEffect(() => {
    if (!prompt || prompt.bpm === null) return;
    loadJournal({ network: false })
      .then((j) => {
        const last = suggestTempo(prompt, j.riffs).last;
        if (!aliveRef.current || !last) return;
        const when = last.daysAgo <= 0 ? 'today' : last.daysAgo === 1 ? 'yesterday' : `${last.daysAgo} days ago`;
        setLastTempo(`Last time ${last.bpm} bpm · ${when}`);
      })
      .catch(() => undefined);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startCapture = useCallback(() => {
    recorder.record();
    deleteFileQuietly(fileUriRef.current);
    fileUriRef.current = recorder.uri || null;
    lastDurationRef.current = 0;
    setLevels([]);
    send({ type: 'STARTED' });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
  }, [recorder, send]);

  /** Runs while the machine is in `starting`: mic permission, then (count-in and) record. */
  const beginRecording = useCallback(async () => {
    // Only from `starting`: a re-run effect (e.g. Fast Refresh during review) must not start the mic again.
    if (stateRef.current.kind !== 'starting') return;
    try {
      let { granted, canAskAgain } = await getRecordingPermissionsAsync();
      if (!granted && canAskAgain) ({ granted } = await requestRecordingPermissionsAsync());
      if (!aliveRef.current) return;
      if (!granted) {
        send({ type: 'START_FAILED', reason: 'permissionDenied' });
        return;
      }
      await enterRecordingMode();
      await recorder.prepareToRecordAsync();
      if (!aliveRef.current) return;
      const tempo = bpmRef.current;
      if (!tempo) {
        startCapture();
        return;
      }
      // Count-in: one bar of clicks, and recording starts on the next beat 1.
      const { clickWhileRecording } = await getPracticeSettings();
      if (!aliveRef.current || !send({ type: 'COUNT_IN' })) return;
      metronome.start({
        bpm: tempo,
        onBeat: (beat) => {
          const kind = stateRef.current.kind;
          if (kind !== 'countIn' && kind !== 'recording') {
            metronome.stop();
            setPulse(-1);
            return;
          }
          setPulse(beat % BEATS_PER_BAR);
          if (beat > 0 && beat < BEATS_PER_BAR) send({ type: 'BEAT' });
          if (beat === BEATS_PER_BAR) {
            if (!clickWhileRecording) metronome.setAudible(false);
            try {
              startCapture();
            } catch (err) {
              console.warn('[record] start after count-in failed', err);
              metronome.stop();
              send({ type: 'START_FAILED', reason: 'micUnavailable' });
            }
          }
        },
      });
    } catch (err) {
      console.warn('[record] start failed', err);
      if (aliveRef.current) send({ type: 'START_FAILED', reason: 'micUnavailable' });
    }
  }, [recorder, send, stateRef, startCapture, metronome]);

  // One tap from Home: the screen opens in `starting` and goes straight to recording.
  // (From Today's practice it opens in `idle`, so this does nothing until Start.)
  useEffect(() => {
    beginRecording();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const retry = () => {
    if (send({ type: 'START' })) beginRecording();
  };

  const stopRecording = useCallback(async () => {
    if (!send({ type: 'STOP' })) return;
    metronome.stop();
    setPulse(-1);
    // Read the duration first: the native recorder resets it to 0 when stopped.
    const durationMs = Math.max(recorder.getStatus().durationMillis, lastDurationRef.current);
    const uri = fileUriRef.current;
    try {
      await recorder.stop();
    } catch (err) {
      // Android throws if stopped before any audio was captured.
      console.warn('[record] stop failed', err);
    }
    enterPlaybackMode().catch(() => undefined);
    if (!aliveRef.current) return;

    send({ type: 'STOPPED', uri, durationMs });
    if (stateRef.current.kind === 'review') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      deleteFileQuietly(uri);
      fileUriRef.current = null;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  }, [recorder, send, stateRef, metronome]);

  // Collect levels for the waveform while recording
  useEffect(() => {
    if (state.kind !== 'recording' || !recorderState.isRecording) return;
    lastDurationRef.current = recorderState.durationMillis;
    const level = recorderState.metering;
    if (level !== undefined) setLevels((prev) => [...prev, level].slice(-WAVE_BARS));
  }, [recorderState, state.kind]);

  // Hard stop at 30 seconds
  useEffect(() => {
    if (state.kind === 'recording' && recorderState.durationMillis >= MAX_RECORDING_MS) stopRecording();
  }, [state.kind, recorderState.durationMillis, stopRecording]);

  const leave = useCallback(async () => {
    metronome.stop();
    if (isCapturing(stateRef.current)) {
      try {
        await recorder.stop();
      } catch {
        // Nothing usable was recorded; the file is deleted on unmount anyway.
      }
    }
    if (player.playing) player.pause();
    router.back();
  }, [recorder, player, router, stateRef, metronome]);

  /** ✕, Discard and the Android back button. A finished take is only thrown away after a confirm. */
  const handleClose = useCallback(() => {
    const kind = stateRef.current.kind;
    if (kind === 'saving') return;
    if (kind !== 'review') {
      leave();
      return;
    }
    Alert.alert('Discard this take?', "It won't be saved.", [
      { text: 'Keep', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: leave },
    ]);
  }, [leave, stateRef]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleClose();
      return true;
    });
    return () => sub.remove();
  }, [handleClose]);

  const handlePlayback = async () => {
    if (playerStatus.playing) {
      player.pause();
      await player.seekTo(0);
      return;
    }
    await player.seekTo(0);
    player.play();
  };

  const toggleTag = (tag: string) => {
    Haptics.selectionAsync();
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const addCustomTag = () => {
    const trimmed = customTag.trim().toLowerCase();
    if (trimmed && !selectedTags.includes(trimmed)) setSelectedTags((prev) => [...prev, trimmed]);
    setCustomTag('');
  };

  const handleSave = async () => {
    const current = stateRef.current;
    if (current.kind !== 'review' || !send({ type: 'SAVE' })) return;
    if (player.playing) player.pause();

    // Include a custom tag that was typed but not yet submitted
    const typed = customTag.trim().toLowerCase();
    const tags = typed && !selectedTags.includes(typed) ? [...selectedTags, typed] : selectedTags;

    const now = new Date();
    const filename = `${getTodayIST()}_${Math.floor(now.getTime() / 1000)}.m4a`;
    const riff: Riff = {
      id: generateId(),
      filename,
      s3Key: `${S3_RIFFS_PREFIX}${filename}`,
      recordedAt: now.toISOString(),
      durationSeconds: Math.round(current.durationMs / 1000),
      tags,
      note: note.trim(),
      ...(prompt ? { promptId: prompt.id } : {}),
      ...(bpm ? { bpm } : {}),
    };

    // What to say on Home afterwards, from the journal as it was before this riff
    const celebration = await Promise.all([loadJournal({ network: false }), getPracticeSettings()])
      .then(([journal, settings]) =>
        celebrationFor({ before: journal.riffs, riff, storedLongest: journal.streaks.longestStreak, weeklyGoal: settings.weeklyGoal })
      )
      .catch(() => null);

    // Keep a durable copy first, so the riff survives no matter what the network does.
    try {
      await queueRiff(current.uri, riff);
    } catch (err) {
      console.warn('[save] could not queue riff', err);
      send({ type: 'SAVE_FAILED' });
      Alert.alert('Could not save', 'This riff could not be saved on your phone. Please try again.');
      return;
    }

    // The riff is safe on the phone now. Upload in the background (Home shows progress and keeps
    // retrying) and drop today's reminder, since today is done.
    syncPendingUploads().catch(() => undefined);
    refreshReminders();
    if (celebration) announce(celebration);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  const changeBpm = (delta: number) => {
    if (bpm === null) return;
    Haptics.selectionAsync();
    setBpm(Math.min(MAX_BPM, Math.max(MIN_BPM, bpm + delta)));
  };

  const capturing = isCapturing(state);
  const ready = state.kind === 'idle' && !state.notice;
  const elapsed = state.kind === 'recording' ? recorderState.durationMillis : 0;
  const remainingSecs = Math.max(0, Math.ceil((MAX_RECORDING_MS - elapsed) / 1000));
  const customSelected = selectedTags.filter((t) => !(TAGS as readonly string[]).includes(t));

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          onPress={handleClose}
          style={[styles.closeButton, state.kind === 'saving' && styles.hidden]}
          disabled={state.kind === 'saving'}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={state.kind === 'review' ? 'Discard take' : 'Close'}
        >
          <Text style={styles.closeText}>✕</Text>
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {prompt && state.kind === 'idle' && !state.notice ? "Today's practice" : TITLES[state.kind]}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {(capturing || state.kind === 'idle') && (
        <ScrollView style={styles.flex} contentContainerStyle={styles.recordingArea} bounces={false}>
          {prompt && (
            <View style={styles.exercise}>
              <Text style={styles.exerciseTitle}>{prompt.title}</Text>
              <Text style={styles.exerciseHow}>{prompt.how}</Text>
            </View>
          )}
          <ProgressRing
            size={200}
            strokeWidth={8}
            progress={elapsed / MAX_RECORDING_MS}
            color={Colors.recording}
            trackColor={Colors.surfaceLight}
          >
            {state.kind === 'countIn' ? (
              <>
                <Text style={[styles.timerText, styles.countText]}>{state.beat}</Text>
                <Text style={styles.timerUnit}>get ready</Text>
              </>
            ) : (
              <>
                <Text style={styles.timerText}>{state.kind === 'recording' ? remainingSecs : MAX_RECORDING_SECONDS}</Text>
                <Text style={styles.timerUnit}>sec left</Text>
              </>
            )}
          </ProgressRing>

          {bpm !== null && !ready && (
            <View style={styles.beatRow} accessible accessibilityLabel={`${bpm} beats per minute`}>
              {Array.from({ length: BEATS_PER_BAR }, (_, i) => (
                <View key={i} style={[styles.beatDot, i === 0 && styles.beatDotAccent, pulse === i && styles.beatDotOn]} />
              ))}
              <Text style={styles.beatLabel}>{bpm} bpm</Text>
            </View>
          )}

          {/* Fixed-height slot: bars while recording, a hint or problem otherwise */}
          <View style={styles.middleSlot}>
            {ready && bpm !== null ? (
              <View style={styles.tempo}>
                <View style={styles.stepper}>
                  <Pressable
                    style={styles.stepButton}
                    onPress={() => changeBpm(-BPM_STEP)}
                    android_ripple={{ color: Colors.ripple, borderless: true }}
                    accessibilityRole="button"
                    accessibilityLabel="Slower"
                    hitSlop={6}
                  >
                    <Text style={styles.stepText}>−</Text>
                  </Pressable>
                  <Text style={styles.tempoValue}>{bpm}</Text>
                  <Pressable
                    style={styles.stepButton}
                    onPress={() => changeBpm(BPM_STEP)}
                    android_ripple={{ color: Colors.ripple, borderless: true }}
                    accessibilityRole="button"
                    accessibilityLabel="Faster"
                    hitSlop={6}
                  >
                    <Text style={styles.stepText}>+</Text>
                  </Pressable>
                </View>
                <Text style={styles.tempoHint} numberOfLines={1}>
                  {lastTempo ?? 'Slow and clean beats fast and messy'}
                </Text>
              </View>
            ) : state.kind === 'idle' ? (
              <Text style={[styles.notice, state.notice && styles.noticeProblem]}>{noticeText(state.notice, bpm !== null)}</Text>
            ) : (
              <View style={styles.waveform}>
                {Array.from({ length: WAVE_BARS }, (_, i) => {
                  const level = levels[i - (WAVE_BARS - levels.length)];
                  // Metering is in dB: about -60 (quiet) to 0 (loudest)
                  const normalized = level === undefined ? 0 : Math.min(1, Math.max(0, (level + 60) / 60));
                  return <View key={i} style={[styles.waveBar, { height: Math.max(4, normalized * 60) }, level === undefined && styles.waveBarEmpty]} />;
                })}
              </View>
            )}
          </View>

          {state.kind === 'idle' ? (
            <View style={styles.idleActions}>
              <Button
                label={state.notice ? 'Try again' : bpm !== null ? 'Start · count-in' : prompt ? 'Start recording' : 'Record'}
                onPress={retry}
                variant="primary"
                size="large"
                style={styles.actionButton}
              />
              {state.notice?.kind === 'permissionDenied' && (
                <Button label="Open Android settings" onPress={() => Linking.openSettings()} variant="ghost" />
              )}
            </View>
          ) : (
            <Button
              label="Stop"
              onPress={stopRecording}
              variant="danger"
              size="large"
              disabled={state.kind !== 'recording'}
              style={styles.actionButton}
              accessibilityHint="Stops recording and lets you review the take"
            />
          )}
        </ScrollView>
      )}

      {reviewUri && (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScrollView style={styles.flex} contentContainerStyle={styles.reviewContent} keyboardShouldPersistTaps="handled">
            <Button
              label={`${playerStatus.playing ? '■ Stop' : '▶ Play take'} · ${formatDuration(Math.round((state.kind === 'review' || state.kind === 'saving' ? state.durationMs : 0) / 1000))}`}
              onPress={handlePlayback}
              variant="outline"
              size="large"
              style={styles.playButton}
            />

            <Text style={styles.sectionLabel}>Tags · optional</Text>
            <View style={styles.tagGrid}>
              {[...TAGS, ...customSelected].map((tag) => {
                const selected = selectedTags.includes(tag);
                return (
                  <Pressable
                    key={tag}
                    style={[styles.tagChip, selected && styles.tagChipSelected]}
                    onPress={() => toggleTag(tag)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                  >
                    <Text style={[styles.tagChipText, selected && styles.tagChipTextSelected]} numberOfLines={1}>
                      {tag}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Add your own tag"
              placeholderTextColor={Colors.textMuted}
              value={customTag}
              onChangeText={setCustomTag}
              onSubmitEditing={addCustomTag}
              submitBehavior="submit"
              returnKeyType="done"
              autoCapitalize="none"
              maxLength={40}
            />

            <Text style={styles.sectionLabel}>Note · optional</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Working on Em to C transition"
              placeholderTextColor={Colors.textMuted}
              value={note}
              onChangeText={setNote}
              returnKeyType="done"
              maxLength={200}
            />
          </ScrollView>

          <View style={styles.footer}>
            <Button label="Discard" onPress={handleClose} variant="secondary" size="large" style={styles.discard} disabled={state.kind === 'saving'} />
            <Button
              label="Save riff"
              onPress={handleSave}
              variant="primary"
              size="large"
              style={styles.save}
              loading={state.kind === 'saving'}
            />
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerSpacer: {
    width: 44,
  },
  hidden: {
    opacity: 0,
  },
  closeText: {
    fontSize: FontSize.lg,
    color: Colors.text,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.text,
  },
  recordingArea: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  exercise: {
    alignSelf: 'stretch',
    marginBottom: Spacing.lg,
    gap: Spacing.xs,
  },
  exerciseTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.accent,
    textAlign: 'center',
  },
  exerciseHow: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  countText: {
    color: Colors.accent,
  },
  beatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    height: 28,
    marginTop: Spacing.md,
  },
  beatDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.surfaceLight,
  },
  beatDotAccent: {
    width: 16,
    height: 16,
    borderRadius: 8,
  },
  beatDotOn: {
    backgroundColor: Colors.accent,
  },
  beatLabel: {
    marginLeft: Spacing.xs,
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    fontVariant: ['tabular-nums'],
    minWidth: 64,
  },
  tempo: {
    alignItems: 'center',
    gap: Spacing.xs,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  stepButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepText: {
    fontSize: FontSize.xl,
    color: Colors.text,
    lineHeight: FontSize.xl + 4,
  },
  tempoValue: {
    fontSize: FontSize.xxl,
    fontWeight: '800',
    color: Colors.text,
    fontVariant: ['tabular-nums'],
    minWidth: 72,
    textAlign: 'center',
  },
  tempoHint: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
  },
  timerText: {
    fontSize: FontSize.giant,
    fontWeight: '800',
    color: Colors.text,
    fontVariant: ['tabular-nums'],
  },
  timerUnit: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
    marginTop: -4,
  },
  middleSlot: {
    height: 96,
    marginVertical: Spacing.lg,
    alignSelf: 'stretch',
    justifyContent: 'center',
    alignItems: 'center',
  },
  waveform: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 64,
    gap: 3,
  },
  waveBar: {
    width: 6,
    borderRadius: 3,
    backgroundColor: Colors.accent,
  },
  waveBarEmpty: {
    backgroundColor: Colors.surfaceLight,
  },
  notice: {
    fontSize: FontSize.md,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  noticeProblem: {
    color: Colors.text,
  },
  idleActions: {
    alignItems: 'center',
    gap: Spacing.sm,
  },
  actionButton: {
    minWidth: 200,
  },
  reviewContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xl,
  },
  playButton: {
    alignSelf: 'center',
    marginBottom: Spacing.md,
  },
  sectionLabel: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: Spacing.sm,
    marginTop: Spacing.lg,
  },
  tagGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  tagChip: {
    paddingHorizontal: Spacing.md,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: 20,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    maxWidth: '100%',
  },
  tagChipSelected: {
    backgroundColor: Colors.accentDim,
    borderColor: Colors.accent,
  },
  tagChipText: {
    fontSize: FontSize.sm,
    color: Colors.textSecondary,
  },
  tagChipTextSelected: {
    color: Colors.white,
  },
  input: {
    backgroundColor: Colors.surface,
    color: Colors.text,
    fontSize: FontSize.md,
    padding: Spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  footer: {
    flexDirection: 'row',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
    backgroundColor: Colors.background,
  },
  // Discard keeps its natural width (never truncated); Save takes the rest.
  discard: {
    flexShrink: 0,
  },
  save: {
    flex: 1,
  },
});
