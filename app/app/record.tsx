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
import { useRouter } from 'expo-router';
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
import { refreshReminders } from '../src/services/notifications';
import { getTodayIST } from '../src/utils/streaks';
import { deleteFileQuietly } from '../src/utils/files';
import { formatDuration } from '../src/utils/format';
import { useMachine } from '../src/state/useMachine';
import {
  MAX_RECORDING_MS,
  initialRecordState,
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

const TITLES = {
  starting: 'Getting ready…',
  recording: 'Recording',
  stopping: 'Recording',
  idle: 'Record a riff',
  review: 'Your take',
  saving: 'Saving…',
} as const;

function noticeText(notice: RecordNotice | null): string {
  if (!notice) return `Up to ${MAX_RECORDING_SECONDS} seconds. Recording starts as soon as you tap.`;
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
  const [state, send, stateRef] = useMachine(recordReducer, initialRecordState);

  const [levels, setLevels] = useState<number[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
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

  /** Runs while the machine is in `starting`: mic permission, then record. */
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
      recorder.record();
      deleteFileQuietly(fileUriRef.current);
      fileUriRef.current = recorder.uri || null;
      lastDurationRef.current = 0;
      setLevels([]);
      send({ type: 'STARTED' });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } catch (err) {
      console.warn('[record] start failed', err);
      if (aliveRef.current) send({ type: 'START_FAILED', reason: 'micUnavailable' });
    }
  }, [recorder, send, stateRef]);

  // One tap from Home: the screen opens in `starting` and goes straight to recording.
  useEffect(() => {
    beginRecording();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const retry = () => {
    if (send({ type: 'START' })) beginRecording();
  };

  const stopRecording = useCallback(async () => {
    if (!send({ type: 'STOP' })) return;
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
  }, [recorder, send, stateRef]);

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
    if (isCapturing(stateRef.current)) {
      try {
        await recorder.stop();
      } catch {
        // Nothing usable was recorded; the file is deleted on unmount anyway.
      }
    }
    if (player.playing) player.pause();
    router.back();
  }, [recorder, player, router, stateRef]);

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
    };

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
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.back();
  };

  const capturing = isCapturing(state);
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
          {TITLES[state.kind]}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      {(capturing || state.kind === 'idle') && (
        <View style={styles.recordingArea}>
          <ProgressRing
            size={200}
            strokeWidth={8}
            progress={elapsed / MAX_RECORDING_MS}
            color={Colors.recording}
            trackColor={Colors.surfaceLight}
          >
            <Text style={styles.timerText}>{state.kind === 'recording' ? remainingSecs : MAX_RECORDING_SECONDS}</Text>
            <Text style={styles.timerUnit}>sec left</Text>
          </ProgressRing>

          {/* Fixed-height slot: bars while recording, a hint or problem otherwise */}
          <View style={styles.middleSlot}>
            {state.kind === 'idle' ? (
              <Text style={[styles.notice, state.notice && styles.noticeProblem]}>{noticeText(state.notice)}</Text>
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
                label={state.notice ? 'Try again' : 'Record'}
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
        </View>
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
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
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
